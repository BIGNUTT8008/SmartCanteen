#!/usr/bin/env python3
"""
Persistent JSON-over-stdio XGBoost inference worker spawned by server.ts.
Loads trained XGBoost quantile models from ml/artifacts/ (training automatically
if artifacts are missing or older than the CSV) and answers forecast queries
over stdin/stdout in milliseconds.
"""

from __future__ import annotations

import datetime as dt
import json
import math
import os
import sys
from pathlib import Path
from typing import Any

import numpy as np
import xgboost as xgb

from train_xgboost import (
    ARTIFACTS_DIR,
    CSV_PATH,
    DAYS_OF_WEEK,
    ITEM_SERVING_GRAMS,
    build_feature_vector,
    consolidate_phase,
    train_and_save,
)

# Newsvendor cost parameters matching canteen economics (55% waste vs 45% stockout)
UNIT_OVERAGE_COST = 0.55
UNIT_UNDERAGE_COST = 0.45
NEWSVENDOR_CRITICAL_FRACTILE = UNIT_UNDERAGE_COST / (
    UNIT_OVERAGE_COST + UNIT_UNDERAGE_COST
)


def normal_pdf(z: float) -> float:
    return math.exp(-0.5 * z * z) / math.sqrt(2.0 * math.pi)


def normal_cdf(z: float) -> float:
    return 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))


def inverse_normal_cdf(p: float) -> float:
    clamped = min(0.999, max(0.001, p))
    if abs(clamped - 0.5) < 1e-9:
        return 0.0
    # Acklam rational approximation
    a1 = -3.969683028665376e01
    a2 = 2.209460984245205e02
    a3 = -2.759285104469687e02
    a4 = 1.383577518672690e02
    a5 = -3.066479806614716e01
    a6 = 2.506628277459239e00

    b1 = -5.447609879822406e01
    b2 = 1.615858368580409e02
    b3 = -1.556989798598866e02
    b4 = 6.680131188771972e01
    b5 = -1.328068155288572e01

    c1 = -7.784894002430293e-03
    c2 = -3.223964580411365e-01
    c3 = -2.400758277161838e00
    c4 = -2.549732539343734e00
    c5 = 4.374664141464968e00
    c6 = 2.938163982698783e00

    d1 = 7.784695709041462e-03
    d2 = 3.224671290700398e-01
    d3 = 2.445134137142996e00
    d4 = 3.754408661907416e00

    p_low = 0.02425
    p_high = 1.0 - p_low

    if clamped < p_low:
        q = math.sqrt(-2.0 * math.log(clamped))
        return (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) / (
            (((d1 * q + d2) * q + d3) * q + d4) * q + 1.0
        )
    if clamped <= p_high:
        q = clamped - 0.5
        r = q * q
        return (
            (((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6)
            * q
            / (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1.0)
        )
    q = math.sqrt(-2.0 * math.log(1.0 - clamped))
    return -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) / (
        (((d1 * q + d2) * q + d3) * q + d4) * q + 1.0
    )


def ensure_artifacts() -> dict[str, Any]:
    meta_path = ARTIFACTS_DIR / "metadata.json"
    cal_path = ARTIFACTS_DIR / "calendar.json"
    model_paths = [
        ARTIFACTS_DIR / f"xgb_{q}.json" for q in ("q50", "q725", "q85", "q90")
    ]

    needs_train = not (
        meta_path.exists()
        and cal_path.exists()
        and all(p.exists() for p in model_paths)
    )
    if not needs_train and CSV_PATH.exists():
        try:
            with meta_path.open("r", encoding="utf-8") as f:
                existing = json.load(f)
            if abs(existing.get("csvMtime", 0) - os.path.getmtime(CSV_PATH)) > 1.0:
                needs_train = True
        except Exception:
            needs_train = True

    if needs_train:
        return train_and_save()

    with meta_path.open("r", encoding="utf-8") as f:
        return json.load(f)


class XGBoostForecastEngine:
    def __init__(self) -> None:
        self.meta = ensure_artifacts()
        self.models: dict[str, xgb.Booster] = {}
        for key in ("q50", "q725", "q85", "q90"):
            booster = xgb.Booster()
            booster.load_model(str(ARTIFACTS_DIR / f"xgb_{key}.json"))
            self.models[key] = booster

    def predict(self, scenario: dict[str, Any]) -> dict[str, Any]:
        date_str = str(scenario["date"])
        parsed = dt.date.fromisoformat(date_str)
        day_of_week = DAYS_OF_WEEK[parsed.weekday()]
        is_weekend = 1 if day_of_week in ("Saturday", "Sunday") else 0

        meal_slot = str(scenario["mealSlot"])
        menu_item = str(scenario["menuItem"])
        weather = str(scenario["weather"])
        academic_phase = consolidate_phase(str(scenario["academicPhase"]))
        event_scale = str(scenario["eventScale"])
        holiday_name = str(scenario.get("holidayName", "None"))
        is_holiday = 1 if holiday_name != "None" else 0
        is_bridge = 1 if bool(scenario.get("isBridgeOrPreHoliday", False)) else 0
        days_to_semester_end = float(scenario.get("daysToSemesterEnd", 45))

        # Use supplied average defaults (matching frontend DEFAULT_AVERAGE_INPUTS)
        service_level = float(scenario.get("serviceLevel", 0.725))
        temperature_c = float(scenario.get("temperatureC", 26.25))
        attendance_index = float(scenario.get("semesterAttendanceIndex", 0.74))

        item_info = self.meta["itemMeta"].get(
            menu_item,
            {
                "name": menu_item,
                "slot": meal_slot,
                "popularityScore": 4.0,
                "priceInr": 50,
                "servingWeightGrams": ITEM_SERVING_GRAMS.get(menu_item, 250),
            },
        )
        popularity = float(item_info["popularityScore"])
        price_inr = int(item_info["priceInr"])
        serving_grams = int(item_info.get("servingWeightGrams", 250))

        global_mean = float(self.meta["globalMeanDemand"])
        item_mean = float(self.meta["itemMeanDemand"].get(menu_item, global_mean))
        item_dow_mean = float(
            self.meta["itemDowMeanDemand"].get(f"{menu_item}||{day_of_week}", item_mean)
        )
        slot_mean = float(self.meta["slotMeanDemand"].get(meal_slot, global_mean))

        vec = build_feature_vector(
            date_str=date_str,
            day_of_week=day_of_week,
            meal_slot=meal_slot,
            menu_item=menu_item,
            popularity=popularity,
            price_inr=float(price_inr),
            weather=weather,
            temperature_c=temperature_c,
            is_weekend=is_weekend,
            is_holiday=is_holiday,
            is_bridge=is_bridge,
            academic_phase=academic_phase,
            days_to_semester_end=days_to_semester_end,
            attendance_index=attendance_index,
            event_scale=event_scale,
            item_mean_demand=item_mean,
            item_dow_mean=item_dow_mean,
            slot_mean_demand=slot_mean,
        )
        dmat = xgb.DMatrix(np.asarray([vec], dtype=np.float32))

        raw_q50 = max(1.0, float(self.models["q50"].predict(dmat)[0]))
        raw_q725 = max(raw_q50, float(self.models["q725"].predict(dmat)[0]))
        raw_q85 = max(raw_q725, float(self.models["q85"].predict(dmat)[0]))
        raw_q90 = max(raw_q85, float(self.models["q90"].predict(dmat)[0]))

        # Demand volatility sigma derived from both quantile spread and item out-of-sample residuals
        quantile_sigma = (raw_q90 - raw_q50) / max(1e-6, inverse_normal_cdf(0.90))
        emp_ratio = float(self.meta["itemSigmaRatio"].get(menu_item, 0.11))
        emp_sigma = max(1.2, raw_q50 * emp_ratio)
        sigma = max(1.2, 0.5 * quantile_sigma + 0.5 * emp_sigma)

        predicted_demand = max(1, int(round(raw_q50)))
        q50 = predicted_demand

        if abs(service_level - 0.725) < 0.005:
            min_sl_prep = raw_q50 + inverse_normal_cdf(0.725) * sigma * 0.55
            recommended_prep_qty = max(
                predicted_demand + 1, int(round(max(raw_q725, min_sl_prep)))
            )
        else:
            z_sl = inverse_normal_cdf(service_level)
            recommended_prep_qty = max(
                1, int(round(raw_q50 + z_sl * sigma))
            )

        q75 = max(recommended_prep_qty, int(round(raw_q50 + inverse_normal_cdf(0.75) * sigma)))
        q85 = max(q75, int(round(raw_q85)))
        q90 = max(q85, int(round(raw_q90)))

        # Cost-optimal prep via Newsvendor critical fractile
        z_nv = inverse_normal_cdf(NEWSVENDOR_CRITICAL_FRACTILE)
        cost_optimal_prep_qty = max(1, int(round(raw_q50 + z_nv * sigma)))

        # Analytical expected leftover risk & fill rate at recommended_prep_qty
        z_prep = (recommended_prep_qty - raw_q50) / max(1e-6, sigma)
        expected_waste_plates = max(
            0.1, sigma * (z_prep * normal_cdf(z_prep) + normal_pdf(z_prep))
        )
        expected_shortage_plates = max(
            0.0, sigma * (normal_pdf(z_prep) - z_prep * (1.0 - normal_cdf(z_prep)))
        )
        fill_rate_pct = min(
            99.9,
            max(
                50.0,
                (1.0 - expected_shortage_plates / max(1.0, raw_q50)) * 100.0,
            ),
        )

        return {
            "engine": "xgboost",
            "xgboostVersion": self.meta["xgboostVersion"],
            "predictedDemand": predicted_demand,
            "recommendedPrepQty": recommended_prep_qty,
            "costOptimalPrepQty": cost_optimal_prep_qty,
            "sigma": round(sigma, 2),
            "q50": q50,
            "q75": q75,
            "q85": q85,
            "q90": q90,
            "expectedWasteMlPlates": round(expected_waste_plates, 1),
            "fillRateEstimatePct": round(fill_rate_pct, 1),
            "focusItem": {
                "name": menu_item,
                "slot": meal_slot,
                "popularityScore": popularity,
                "priceInr": price_inr,
                "servingWeightGrams": serving_grams,
            },
            "metrics": self.meta["metrics"],
        }


def main() -> None:
    engine = XGBoostForecastEngine()
    # Signal ready to parent Node server
    sys.stdout.write(
        json.dumps({"ready": True, "metrics": engine.meta["metrics"]}) + "\n"
    )
    sys.stdout.flush()

    for line in sys.stdin:
        raw = line.strip()
        if not raw:
            continue
        req_id: Any = None
        try:
            payload = json.loads(raw)
            req_id = payload.get("id")
            scenario = payload.get("scenario", {})
            result = engine.predict(scenario)
            sys.stdout.write(
                json.dumps({"id": req_id, "ok": True, "data": result}) + "\n"
            )
        except Exception as exc:
            sys.stdout.write(
                json.dumps({"id": req_id, "ok": False, "error": str(exc)}) + "\n"
            )
        sys.stdout.flush()


if __name__ == "__main__":
    main()
