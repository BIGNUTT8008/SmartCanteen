#!/usr/bin/env python3
"""
Trains real XGBoost quantile & mean demand models on the uploaded
canteen_meal_history CSV and builds the CSV-backed 365-day Campus Calendar.

Artifacts saved to ml/artifacts/:
  - xgb_q50.json   (median expected demand, quantile alpha = 0.50)
  - xgb_q725.json  (recommended prep at 72.5% service level, alpha = 0.725)
  - xgb_q85.json   (high-confidence quantile, alpha = 0.85)
  - xgb_q90.json   (peak quantile, alpha = 0.90)
  - metadata.json  (encoders, item/slot stats, residual sigmas, metrics)
  - calendar.json  (365-day Campus Calendar aggregated directly from CSV)
"""

from __future__ import annotations

import collections
import csv
import datetime as dt
import json
import math
import os
from pathlib import Path
from typing import Any

import numpy as np
import xgboost as xgb

ROOT_DIR = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT_DIR / "public" / "assets" / "aistudio" / "canteen_meal_history__3__a1df8d37.csv"
ARTIFACTS_DIR = ROOT_DIR / "ml" / "artifacts"

MEAL_SLOTS = ["Breakfast", "Lunch", "Snacks"]
DAYS_OF_WEEK = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
]
WEATHER_CONDITIONS = ["Clear", "Cloudy", "Rain", "Heavy Rain"]
ACADEMIC_PHASES = [
    "Regular_Semester",
    "Mid_Sem_Exams",
    "End_Sem_Exams",
    "Vacation_Break",
]
EVENT_SCALES = ["None", "Small", "Medium", "Large"]

MENU_ITEMS = [
    "Masala Dosa",
    "Idli Vada",
    "Aloo Paratha",
    "Poha",
    "Upma",
    "North Indian Thali",
    "Rajma Chawal",
    "South Indian Meals",
    "Curd Rice & Sabzi",
    "Veg Biryani & Raita",
    "Chole Bhature",
    "Samosa & Chai",
    "Maggi & Coffee",
    "Veg Puff",
    "Biscuits & Tea",
    "Bread Pakora",
    "Paneer Roll",
]

ITEM_SERVING_GRAMS = {
    "Masala Dosa": 280,
    "Idli Vada": 260,
    "Aloo Paratha": 290,
    "Poha": 230,
    "Upma": 240,
    "North Indian Thali": 460,
    "Rajma Chawal": 420,
    "South Indian Meals": 480,
    "Curd Rice & Sabzi": 360,
    "Veg Biryani & Raita": 440,
    "Chole Bhature": 410,
    "Samosa & Chai": 220,
    "Maggi & Coffee": 260,
    "Veg Puff": 160,
    "Biscuits & Tea": 170,
    "Bread Pakora": 210,
    "Paneer Roll": 250,
}

PHASE_CONSOLIDATION = {
    "Regular_Semester": "Regular_Semester",
    "Semester_Start": "Regular_Semester",
    "Mid_Sem_Exams": "Mid_Sem_Exams",
    "End_Sem_Exams": "End_Sem_Exams",
    "Vacation_Break": "Vacation_Break",
    "Post_Exam_Transition": "Vacation_Break",
}

MONTH_NAMES = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
]


def consolidate_phase(raw_phase: str) -> str:
    return PHASE_CONSOLIDATION.get(raw_phase, "Regular_Semester")


def build_feature_vector(
    *,
    date_str: str,
    day_of_week: str,
    meal_slot: str,
    menu_item: str,
    popularity: float,
    price_inr: float,
    weather: str,
    temperature_c: float,
    is_weekend: int,
    is_holiday: int,
    is_bridge: int,
    academic_phase: str,
    days_to_semester_end: float,
    attendance_index: float,
    event_scale: str,
    item_mean_demand: float,
    item_dow_mean: float,
    slot_mean_demand: float,
) -> list[float]:
    parsed = dt.date.fromisoformat(date_str)
    month = parsed.month
    day_of_month = parsed.day
    is_end_of_month = 1.0 if day_of_month >= 25 else 0.0
    is_exam_week = 1.0 if academic_phase in ("Mid_Sem_Exams", "End_Sem_Exams") else 0.0
    is_campus_event = 0.0 if event_scale == "None" else 1.0

    slot_idx = MEAL_SLOTS.index(meal_slot) if meal_slot in MEAL_SLOTS else 0
    dow_idx = DAYS_OF_WEEK.index(day_of_week) if day_of_week in DAYS_OF_WEEK else 0
    item_idx = MENU_ITEMS.index(menu_item) if menu_item in MENU_ITEMS else 0
    weather_idx = WEATHER_CONDITIONS.index(weather) if weather in WEATHER_CONDITIONS else 0
    phase_idx = ACADEMIC_PHASES.index(academic_phase) if academic_phase in ACADEMIC_PHASES else 0
    event_idx = EVENT_SCALES.index(event_scale) if event_scale in EVENT_SCALES else 0

    vec: list[float] = [
        float(slot_idx),
        float(dow_idx),
        float(item_idx),
        float(weather_idx),
        float(phase_idx),
        float(event_idx),
        float(popularity),
        float(price_inr),
        float(temperature_c),
        float(is_weekend),
        float(is_holiday),
        float(is_bridge),
        float(is_exam_week),
        float(days_to_semester_end),
        float(attendance_index),
        float(is_campus_event),
        float(month),
        float(day_of_month),
        float(is_end_of_month),
        float(item_mean_demand),
        float(item_dow_mean),
        float(slot_mean_demand),
    ]

    # One-hot encodings for clean tree splits across categorical interactions
    vec.extend(1.0 if i == slot_idx else 0.0 for i in range(len(MEAL_SLOTS)))
    vec.extend(1.0 if i == dow_idx else 0.0 for i in range(len(DAYS_OF_WEEK)))
    vec.extend(1.0 if i == item_idx else 0.0 for i in range(len(MENU_ITEMS)))
    vec.extend(1.0 if i == weather_idx else 0.0 for i in range(len(WEATHER_CONDITIONS)))
    vec.extend(1.0 if i == phase_idx else 0.0 for i in range(len(ACADEMIC_PHASES)))
    vec.extend(1.0 if i == event_idx else 0.0 for i in range(len(EVENT_SCALES)))
    return vec


def build_calendar_from_csv(rows: list[dict[str, str]]) -> dict[str, Any]:
    """Aggregate trailing 365 days directly from the uploaded CSV."""
    by_date: dict[str, dict[str, Any]] = {}
    for r in rows:
        d = r["date"]
        if d not in by_date:
            by_date[d] = {
                "date": d,
                "dayOfWeek": r["day_of_week"],
                "academicPhase": consolidate_phase(r["academic_phase"]),
                "daysToSemesterEnd": int(round(float(r["days_to_semester_end"]))),
                "semesterAttendanceIndex": round(float(r["semester_attendance_index"]), 3),
                "holidayName": r["holiday_name"],
                "isBridgeOrPreHoliday": bool(int(r["is_bridge_or_pre_holiday"])),
                "weather": r["weather"],
                "temperatureC": round(float(r["temperature_c"]), 1),
                "eventScale": r["event_scale"],
                "breakfastFootfall": 0,
                "lunchFootfall": 0,
                "snacksFootfall": 0,
                "totalActualServed": 0,
                "totalFoodWaste": 0,
            }
        entry = by_date[d]
        demand = int(round(float(r["actual_demand"])))
        slot = r["meal_slot"]
        if slot == "Breakfast":
            entry["breakfastFootfall"] += demand
        elif slot == "Lunch":
            entry["lunchFootfall"] += demand
        elif slot == "Snacks":
            entry["snacksFootfall"] += demand
        entry["totalActualServed"] += int(round(float(r["actual_meals_served"])))
        entry["totalFoodWaste"] += int(round(float(r["food_waste_plates"])))

    all_dates = sorted(by_date.keys())
    window_dates = all_dates[-365:] if len(all_dates) >= 365 else all_dates

    timeline = []
    for idx, d in enumerate(window_dates):
        rec = by_date[d]
        parsed = dt.date.fromisoformat(d)
        month_label = f"{MONTH_NAMES[parsed.month - 1]} {parsed.day:02d}"
        total_footfall = (
            rec["breakfastFootfall"] + rec["lunchFootfall"] + rec["snacksFootfall"]
        )
        timeline.append(
            {
                "dayIndex": idx,
                "date": d,
                "monthLabel": month_label,
                "dayOfWeek": rec["dayOfWeek"],
                "academicPhase": rec["academicPhase"],
                "daysToSemesterEnd": rec["daysToSemesterEnd"],
                "semesterAttendanceIndex": rec["semesterAttendanceIndex"],
                "holidayName": rec["holidayName"],
                "isBridgeOrPreHoliday": rec["isBridgeOrPreHoliday"],
                "weather": rec["weather"],
                "temperatureC": rec["temperatureC"],
                "eventScale": rec["eventScale"],
                "totalDailyFootfall": total_footfall,
                "breakfastFootfall": rec["breakfastFootfall"],
                "lunchFootfall": rec["lunchFootfall"],
                "snacksFootfall": rec["snacksFootfall"],
            }
        )

    start_date = dt.date.fromisoformat(window_dates[0])
    end_date = dt.date.fromisoformat(window_dates[-1])
    range_label = (
        f"{MONTH_NAMES[start_date.month - 1]} {start_date.year} – "
        f"{MONTH_NAMES[end_date.month - 1]} {end_date.year}"
    )

    return {
        "sourceCsv": CSV_PATH.name,
        "totalCsvRows": len(rows),
        "totalUniqueDates": len(all_dates),
        "windowStart": window_dates[0],
        "windowEnd": window_dates[-1],
        "rangeLabel": range_label,
        "timeline": timeline,
    }


def train_and_save() -> dict[str, Any]:
    if not CSV_PATH.exists():
        raise FileNotFoundError(f"Training CSV not found at {CSV_PATH}")

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    with CSV_PATH.open("r", newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    # Chronological 80/20 split for honest out-of-sample evaluation
    rows.sort(key=lambda r: (r["date"], r["meal_slot"], r["menu_item"]))
    unique_dates = sorted({r["date"] for r in rows})
    split_idx = int(len(unique_dates) * 0.8)
    split_date = unique_dates[split_idx]

    train_rows = [r for r in rows if r["date"] < split_date]
    val_rows = [r for r in rows if r["date"] >= split_date]

    # Compute item & slot empirical priors strictly from training split (no leakage)
    item_demands: dict[str, list[float]] = collections.defaultdict(list)
    item_dow_demands: dict[tuple[str, str], list[float]] = collections.defaultdict(list)
    slot_demands: dict[str, list[float]] = collections.defaultdict(list)
    item_meta: dict[str, dict[str, Any]] = {}

    for r in train_rows:
        item = r["menu_item"]
        slot = r["meal_slot"]
        dow = r["day_of_week"]
        y = float(r["actual_demand"])
        item_demands[item].append(y)
        item_dow_demands[(item, dow)].append(y)
        slot_demands[slot].append(y)
        if item not in item_meta:
            item_meta[item] = {
                "name": item,
                "slot": slot,
                "popularityScore": float(r["menu_popularity_score"]),
                "priceInr": int(round(float(r["item_price_inr"]))),
                "servingWeightGrams": ITEM_SERVING_GRAMS.get(item, 250),
            }

    global_mean = float(np.mean([float(r["actual_demand"]) for r in train_rows]))
    item_mean_map = {k: float(np.mean(v)) for k, v in item_demands.items()}
    item_dow_mean_map = {
        f"{k[0]}||{k[1]}": float(np.mean(v)) for k, v in item_dow_demands.items()
    }
    slot_mean_map = {k: float(np.mean(v)) for k, v in slot_demands.items()}

    # Full dataset means for reference & defaults
    csv_avg_temp = float(np.mean([float(r["temperature_c"]) for r in rows]))
    csv_avg_attendance = float(
        np.mean([float(r["semester_attendance_index"]) for r in rows])
    )
    phase_avg_attendance: dict[str, float] = {}
    for ph in ACADEMIC_PHASES:
        vals = [
            float(r["semester_attendance_index"])
            for r in rows
            if consolidate_phase(r["academic_phase"]) == ph
        ]
        phase_avg_attendance[ph] = float(np.mean(vals)) if vals else csv_avg_attendance

    def rows_to_xy(subset: list[dict[str, str]]) -> tuple[np.ndarray, np.ndarray]:
        X_list = []
        y_list = []
        for r in subset:
            item = r["menu_item"]
            slot = r["meal_slot"]
            dow = r["day_of_week"]
            phase = consolidate_phase(r["academic_phase"])
            X_list.append(
                build_feature_vector(
                    date_str=r["date"],
                    day_of_week=dow,
                    meal_slot=slot,
                    menu_item=item,
                    popularity=float(r["menu_popularity_score"]),
                    price_inr=float(r["item_price_inr"]),
                    weather=r["weather"],
                    temperature_c=float(r["temperature_c"]),
                    is_weekend=int(r["is_weekend"]),
                    is_holiday=int(r["is_holiday"]),
                    is_bridge=int(r["is_bridge_or_pre_holiday"]),
                    academic_phase=phase,
                    days_to_semester_end=float(r["days_to_semester_end"]),
                    attendance_index=float(r["semester_attendance_index"]),
                    event_scale=r["event_scale"],
                    item_mean_demand=item_mean_map.get(item, global_mean),
                    item_dow_mean=item_dow_mean_map.get(
                        f"{item}||{dow}", item_mean_map.get(item, global_mean)
                    ),
                    slot_mean_demand=slot_mean_map.get(slot, global_mean),
                )
            )
            y_list.append(float(r["actual_demand"]))
        return np.asarray(X_list, dtype=np.float32), np.asarray(y_list, dtype=np.float32)

    X_train, y_train = rows_to_xy(train_rows)
    X_val, y_val = rows_to_xy(val_rows)
    X_all, y_all = rows_to_xy(rows)

    dtrain = xgb.DMatrix(X_train, label=y_train)
    dval = xgb.DMatrix(X_val, label=y_val)
    dall = xgb.DMatrix(X_all, label=y_all)

    # 1. Evaluate out-of-sample on chronological validation split using reg:quantileerror (alpha=0.50)
    eval_params = {
        "objective": "reg:quantileerror",
        "quantile_alpha": 0.50,
        "tree_method": "hist",
        "max_depth": 6,
        "learning_rate": 0.06,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "min_child_weight": 5,
        "reg_lambda": 1.5,
        "seed": 42,
        "nthread": 4,
    }
    eval_model = xgb.train(eval_params, dtrain, num_boost_round=240)
    val_preds = np.maximum(1.0, eval_model.predict(dval))
    residuals = y_val - val_preds

    mae = float(np.mean(np.abs(residuals)))
    rmse = float(np.sqrt(np.mean(residuals ** 2)))
    ss_res = float(np.sum(residuals ** 2))
    ss_tot = float(np.sum((y_val - np.mean(y_val)) ** 2))
    r2 = 1.0 - ss_res / max(1e-9, ss_tot)

    # Empirical residual volatility ratio (sigma / predicted) per item from out-of-sample residuals
    item_rel_errors: dict[str, list[float]] = collections.defaultdict(list)
    for r, res, pred in zip(val_rows, residuals, val_preds):
        item_rel_errors[r["menu_item"]].append(abs(float(res)) / max(4.0, float(pred)))
    item_sigma_ratio = {
        k: round(max(0.06, min(0.28, float(np.mean(v)) * 1.2533)), 4)
        for k, v in item_rel_errors.items()
    }

    # 2. Fit final production XGBoost quantile models on all 15,008 rows
    quantiles = {
        "q50": 0.50,
        "q725": 0.725,
        "q85": 0.85,
        "q90": 0.90,
    }
    for key, alpha in quantiles.items():
        params = {
            **eval_params,
            "quantile_alpha": alpha,
        }
        booster = xgb.train(params, dall, num_boost_round=260)
        booster.save_model(str(ARTIFACTS_DIR / f"xgb_{key}.json"))

    # Also compute exact slot daily demand totals by date for reference
    calendar_payload = build_calendar_from_csv(rows)
    with (ARTIFACTS_DIR / "calendar.json").open("w", encoding="utf-8") as f:
        json.dump(calendar_payload, f)

    metadata = {
        "engine": "xgboost",
        "xgboostVersion": xgb.__version__,
        "csvFile": CSV_PATH.name,
        "csvMtime": os.path.getmtime(CSV_PATH),
        "totalRows": len(rows),
        "trainRows": len(train_rows),
        "valRows": len(val_rows),
        "dateRange": [unique_dates[0], unique_dates[-1]],
        "metrics": {
            "mae": round(mae, 3),
            "rmse": round(rmse, 3),
            "r2": round(r2, 4),
        },
        "defaults": {
            "csvAvgTempC": round(csv_avg_temp, 2),
            "csvAvgAttendance": round(csv_avg_attendance, 3),
            "phaseAvgAttendance": {
                k: round(v, 3) for k, v in phase_avg_attendance.items()
            },
        },
        "globalMeanDemand": round(global_mean, 3),
        "itemMeanDemand": {k: round(v, 3) for k, v in item_mean_map.items()},
        "itemDowMeanDemand": {k: round(v, 3) for k, v in item_dow_mean_map.items()},
        "slotMeanDemand": {k: round(v, 3) for k, v in slot_mean_map.items()},
        "itemSigmaRatio": item_sigma_ratio,
        "itemMeta": item_meta,
    }
    with (ARTIFACTS_DIR / "metadata.json").open("w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    return metadata


if __name__ == "__main__":
    meta = train_and_save()
    print(
        json.dumps(
            {
                "status": "trained",
                "xgboostVersion": meta["xgboostVersion"],
                "totalRows": meta["totalRows"],
                "dateRange": meta["dateRange"],
                "metrics": meta["metrics"],
            }
        )
    )
