import json
import unittest
from pathlib import Path

from predict_worker import XGBoostForecastEngine
from train_xgboost import ACADEMIC_PHASES, ARTIFACTS_DIR, MENU_ITEMS


class TestXGBoostService(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = XGBoostForecastEngine()
        with (ARTIFACTS_DIR / "calendar.json").open("r", encoding="utf-8") as f:
            cls.calendar = json.load(f)

    def test_training_metadata_and_accuracy(self) -> None:
        meta = self.engine.meta
        self.assertEqual(meta["engine"], "xgboost")
        self.assertEqual(meta["totalRows"], 15008)
        self.assertGreater(meta["metrics"]["r2"], 0.90)
        self.assertLess(meta["metrics"]["mae"], 8.0)

    def test_quantiles_and_domain_sensitivity(self) -> None:
        base = {
            "date": "2026-08-19",
            "mealSlot": "Snacks",
            "menuItem": "Maggi & Coffee",
            "weather": "Heavy Rain",
            "academicPhase": "Regular_Semester",
            "daysToSemesterEnd": 42,
            "holidayName": "None",
            "isBridgeOrPreHoliday": False,
            "eventScale": "None",
            "serviceLevel": 0.725,
            "temperatureC": 26.25,
            "semesterAttendanceIndex": 0.74,
        }
        res = self.engine.predict(base)
        self.assertEqual(res["engine"], "xgboost")
        self.assertGreater(res["recommendedPrepQty"], res["predictedDemand"])
        self.assertLessEqual(res["q50"], res["recommendedPrepQty"])
        self.assertLessEqual(res["recommendedPrepQty"], res["q75"])
        self.assertLessEqual(res["q75"], res["q85"])
        self.assertLessEqual(res["q85"], res["q90"])

        hol = self.engine.predict({**base, "holidayName": "Public Holiday"})
        self.assertLess(hol["predictedDemand"], res["predictedDemand"])

        evt = self.engine.predict({**base, "eventScale": "Large"})
        self.assertGreater(evt["predictedDemand"], res["predictedDemand"])

    def test_all_17_menu_items_predict_cleanly(self) -> None:
        for item in MENU_ITEMS:
            slot = self.engine.meta["itemMeta"][item]["slot"]
            res = self.engine.predict(
                {
                    "date": "2026-09-09",
                    "mealSlot": slot,
                    "menuItem": item,
                    "weather": "Clear",
                    "academicPhase": "Regular_Semester",
                    "daysToSemesterEnd": 30,
                    "holidayName": "None",
                    "isBridgeOrPreHoliday": False,
                    "eventScale": "None",
                    "serviceLevel": 0.725,
                    "temperatureC": 26.25,
                    "semesterAttendanceIndex": 0.74,
                }
            )
            self.assertGreaterEqual(res["predictedDemand"], 1)
            self.assertGreater(res["recommendedPrepQty"], res["predictedDemand"])

    def test_calendar_derived_from_csv_365_days(self) -> None:
        self.assertEqual(self.calendar["totalCsvRows"], 15008)
        timeline = self.calendar["timeline"]
        self.assertEqual(len(timeline), 365)
        phases_seen = {d["academicPhase"] for d in timeline}
        self.assertEqual(phases_seen, set(ACADEMIC_PHASES))
        for d in timeline:
            self.assertEqual(
                d["totalDailyFootfall"],
                d["breakfastFootfall"] + d["lunchFootfall"] + d["snacksFootfall"],
            )


if __name__ == "__main__":
    unittest.main()
