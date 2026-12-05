# SmartCanteen

**Campus Meal Demand & Food-Waste Forecasting System** for Bengaluru engineering college canteens.

SmartCanteen pairs a **Python XGBoost quantile regression backend** (trained on 3 years of historical canteen demand data) with an interactive **React + TypeScript** dashboard to deliver per-item preparation targets, safety buffers, cost-optimal quantities, and 365-day academic lifecycle analytics.

---

## Features

- **Demand Forecaster**
  - Predicts per-item meal demand across **3 meal slots** (`Breakfast`, `Lunch`, `Snacks`) and **17 menu items**.
  - Reacts live to **Service Date** (auto-deriving day of week and Karnataka public holidays), **Holiday toggle**, **Bengaluru Weather** (`Clear`, `Cloudy`, `Rain`, `Heavy`), **Academic Phase** (`Regular Semester`, `Mid-Sem Exams`, `End-Sem Exams`, `Vacation Break`), and **Campus Event Scale** (`None`, `Small`, `Medium`, `Large`).
  - Displays **Recommended Prep**, **Expected Demand**, **Cost-Optimal Prep** (Newsvendor optimum balancing 55% waste cost vs. 45% stockout cost), **Projected Item Revenue**, plus a **Kitchen Prep Sheet** with **Safety Buffer Added** and **Expected Leftover Risk**.
  - Automatically applies calibrated defaults for hidden parameters (`serviceLevel = 72.5%`, `temperatureC = 26.25°C`, `semesterAttendanceIndex = 0.74x`, `daysToSemesterEnd = 45`).
- **Campus Calendar**
  - Interactive **365-day** academic lifecycle explorer (`Dec 2025 – Nov 2026`) aggregated directly from the historical CSV dataset.
  - Toggle between **Footfall & Attendance** and stacked **Breakfast / Lunch / Snacks** views, filter by academic phase, inspect key Karnataka festival markers, and click **Forecast** on any holiday or bridge day to load it straight into the Demand Forecaster.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide React |
| **Backend Server** | Node.js, Express (`server.ts`), `tsx` |
| **Machine Learning** | Python 3.11, XGBoost (`xgboost-cpu`), NumPy, SciPy |
| **Testing & Linting** | Node built-in test runner (`node:test`), Python `unittest`, `tsc --noEmit` |

---

## Machine Learning Pipeline & Performance

- **Dataset**: `public/assets/aistudio/canteen_meal_history__3__a1df8d37.csv`
  - **15,008 rows** spanning **1,072 dates** (`2023-12-25` to `2026-11-30`), 3 meal slots, and 17 menu items.
- **Model**: 4 XGBoost quantile regression models (`objective="reg:quantileerror"`) trained for `q50`, `q725`, `q85`, and `q90` using calendar, weather, academic phase, holiday/bridge, campus event, item metadata, and historical prior features.
- **Chronological 80/20 Validation Metrics** (trained on 11,998 rows, evaluated on the unseen final 3,010 rows):
  - **R²**: `0.9498` (94.98% variance explained)
  - **MAE**: `5.33` plates
  - **RMSE**: `8.89` plates
- **Low-Latency Serving**: Express spawns a persistent Python worker (`ml/predict_worker.py`) that loads trained model artifacts from `ml/artifacts/` once at startup and answers validated JSON requests over stdin/stdout in milliseconds.

---

## Project Structure

```text
├── server.ts                         # Express server, input validation, Python worker bridge & Vite/SPA serving
├── ml/
│   ├── train_xgboost.py              # Trains XGBoost quantile models & builds 365-day calendar.json from CSV
│   ├── predict_worker.py             # Persistent Python inference worker communicating over stdio
│   ├── test_xgboost_service.py       # Python unit tests for model metrics, quantiles & calendar aggregation
│   └── artifacts/                    # Saved XGBoost JSON models, metadata.json & calendar.json
├── public/assets/aistudio/
│   └── canteen_meal_history__3__a1df8d37.csv  # 15,008-row historical canteen demand dataset
├── src/
│   ├── App.tsx                       # Top-level navigation (Demand Forecaster & Campus Calendar)
│   ├── components/
│   │   ├── SimulatorTab.tsx          # Demand Forecaster view wired to POST /api/forecast
│   │   ├── ForecastInputDeck.tsx     # 4-card input controls
│   │   └── AcademicLifecycleTab.tsx  # 365-day Campus Calendar wired to GET /api/calendar
│   ├── data/catalog.ts               # 17 menu items, 4 academic phases, Karnataka holidays & default averages
│   ├── mlEngine.ts                   # Client-side statistical engine & fallback utilities
│   ├── mlEngine.test.ts              # TypeScript unit tests
│   └── utils/datasetGenerator.ts     # Timeline & dataset type definitions and utilities
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Returns server health and XGBoost worker readiness (`{ ok, engine, modelReady }`). |
| `GET` | `/api/model-info` | Returns dataset row count, date range, XGBoost version, and validation metrics. |
| `GET` | `/api/calendar` | Returns the 365-day Campus Calendar aggregated from the historical CSV. |
| `POST` | `/api/forecast` | Validates inputs and returns live XGBoost quantile predictions, safety buffer metrics, and prep targets. |

---

## Getting Started

### Prerequisites

- **Node.js** 20+ and **npm**
- **Python** 3.10+ (3.11 recommended)

### 1. Install Node Dependencies

```bash
npm install
```

### 2. Set Up the Python XGBoost Environment

```bash
python3 -m venv .venv
.venv/bin/pip install xgboost-cpu
```

### 3. Train the XGBoost Models & Build Calendar Artifacts

*(Optional — the worker automatically trains on first boot if `ml/artifacts/` is missing or older than the CSV.)*

```bash
.venv/bin/python ml/train_xgboost.py
```

### 4. Run in Development

```bash
npm run dev
```

Open **http://localhost:3000** in your browser.

### 5. Build & Run in Production

```bash
npm run build
NODE_ENV=production npm start
```

---

## Running Tests & Type Checks

```bash
# TypeScript type check
npm run lint

# TypeScript unit tests
npx tsx --test src/mlEngine.test.ts

# Python XGBoost & calendar unit tests
PYTHONPATH=ml .venv/bin/python -m unittest ml/test_xgboost_service.py -v
```
