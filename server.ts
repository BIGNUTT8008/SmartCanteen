import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  NativeXGBoostEngine,
  type ValidatedForecastScenario,
} from './ml/xgboostEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ARTIFACTS_DIR = path.resolve(__dirname, 'ml', 'artifacts');
const CALENDAR_JSON_PATH = path.resolve(ARTIFACTS_DIR, 'calendar.json');
const CSV_PATH = path.resolve(
  __dirname,
  'public',
  'assets',
  'aistudio',
  'canteen_meal_history__3__a1df8d37.csv'
);

const ALLOWED_MEAL_SLOTS = new Set(['Breakfast', 'Lunch', 'Snacks']);
const ALLOWED_WEATHER = new Set(['Clear', 'Cloudy', 'Rain', 'Heavy Rain']);
const ALLOWED_PHASES = new Set([
  'Regular_Semester',
  'Mid_Sem_Exams',
  'End_Sem_Exams',
  'Vacation_Break',
]);
const ALLOWED_EVENTS = new Set(['None', 'Small', 'Medium', 'Large']);
const ALLOWED_MENU_ITEMS = new Set([
  'Masala Dosa',
  'Idli Vada',
  'Aloo Paratha',
  'Poha',
  'Upma',
  'North Indian Thali',
  'Rajma Chawal',
  'South Indian Meals',
  'Curd Rice & Sabzi',
  'Veg Biryani & Raita',
  'Chole Bhature',
  'Samosa & Chai',
  'Maggi & Coffee',
  'Veg Puff',
  'Biscuits & Tea',
  'Bread Pakora',
  'Paneer Roll',
]);

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function parseFiniteNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function validateForecastPayload(
  body: unknown
): { ok: true; scenario: ValidatedForecastScenario } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const raw = body as Record<string, unknown>;

  if (!isValidIsoDate(raw.date)) {
    return { ok: false, error: 'Invalid date. Expected YYYY-MM-DD.' };
  }
  if (typeof raw.mealSlot !== 'string' || !ALLOWED_MEAL_SLOTS.has(raw.mealSlot)) {
    return { ok: false, error: 'Invalid mealSlot.' };
  }
  if (typeof raw.menuItem !== 'string' || !ALLOWED_MENU_ITEMS.has(raw.menuItem)) {
    return { ok: false, error: 'Invalid menuItem.' };
  }
  if (typeof raw.weather !== 'string' || !ALLOWED_WEATHER.has(raw.weather)) {
    return { ok: false, error: 'Invalid weather.' };
  }
  if (
    typeof raw.academicPhase !== 'string' ||
    !ALLOWED_PHASES.has(raw.academicPhase)
  ) {
    return { ok: false, error: 'Invalid academicPhase.' };
  }
  if (typeof raw.eventScale !== 'string' || !ALLOWED_EVENTS.has(raw.eventScale)) {
    return { ok: false, error: 'Invalid eventScale.' };
  }

  const holidayRaw =
    typeof raw.holidayName === 'string' ? raw.holidayName.trim().slice(0, 80) : 'None';

  return {
    ok: true,
    scenario: {
      date: raw.date,
      mealSlot: raw.mealSlot,
      menuItem: raw.menuItem,
      weather: raw.weather,
      academicPhase: raw.academicPhase,
      daysToSemesterEnd: parseFiniteNumber(raw.daysToSemesterEnd, 45, 0, 120),
      holidayName: holidayRaw || 'None',
      isBridgeOrPreHoliday: Boolean(raw.isBridgeOrPreHoliday),
      eventScale: raw.eventScale,
      serviceLevel: parseFiniteNumber(raw.serviceLevel, 0.725, 0.5, 0.99),
      temperatureC: parseFiniteNumber(raw.temperatureC, 26.25, 10, 45),
      semesterAttendanceIndex: parseFiniteNumber(
        raw.semesterAttendanceIndex,
        0.74,
        0.2,
        1.3
      ),
    },
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  const engine = new NativeXGBoostEngine(ARTIFACTS_DIR);

  let cachedCalendar: unknown = null;
  let cachedAccuracy: unknown = null;

  const loadCalendar = () => {
    if (!cachedCalendar) {
      const raw = fs.readFileSync(CALENDAR_JSON_PATH, 'utf-8');
      cachedCalendar = JSON.parse(raw);
    }
    return cachedCalendar;
  };

  const loadAccuracy = () => {
    if (!cachedAccuracy) {
      cachedAccuracy = engine.computeConfusionMatrix(CSV_PATH);
    }
    return cachedAccuracy;
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, engine: 'xgboost', modelReady: engine.ready });
  });

  app.get('/api/model-info', (_req, res) => {
    try {
      const meta = engine.meta;
      res.json({
        engine: meta.engine,
        xgboostVersion: meta.xgboostVersion,
        csvFile: meta.csvFile,
        totalRows: meta.totalRows,
        dateRange: meta.dateRange,
        metrics: meta.metrics,
      });
    } catch {
      res.status(503).json({ error: 'Model metadata is not available.' });
    }
  });

  app.get('/api/model-accuracy', (_req, res) => {
    try {
      res.json(loadAccuracy());
    } catch (err) {
      console.error('[GET /api/model-accuracy] error:', err);
      res.status(503).json({ error: 'Model accuracy report is not available.' });
    }
  });

  app.get('/api/calendar', (_req, res) => {
    try {
      res.json(loadCalendar());
    } catch {
      res.status(503).json({ error: 'Calendar dataset is not available.' });
    }
  });

  app.post('/api/forecast', (req, res) => {
    const validated = validateForecastPayload(req.body);
    if (validated.ok === false) {
      res.status(400).json({ error: validated.error });
      return;
    }

    try {
      const prediction = engine.predict(validated.scenario);
      res.json(prediction);
    } catch (err) {
      console.error('[POST /api/forecast] error:', err);
      res.status(500).json({ error: 'Failed to generate XGBoost forecast.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartCanteen XGBoost server running at http://localhost:${PORT}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
