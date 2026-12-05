import 'dotenv/config';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import express from 'express';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ARTIFACTS_DIR = path.resolve(__dirname, 'ml', 'artifacts');
const CALENDAR_JSON_PATH = path.resolve(ARTIFACTS_DIR, 'calendar.json');
const METADATA_JSON_PATH = path.resolve(ARTIFACTS_DIR, 'metadata.json');
const WORKER_SCRIPT_PATH = path.resolve(__dirname, 'ml', 'predict_worker.py');
const VENV_PYTHON_PATH = path.resolve(__dirname, '.venv', 'bin', 'python');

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

interface ValidatedForecastScenario {
  date: string;
  mealSlot: string;
  menuItem: string;
  weather: string;
  academicPhase: string;
  daysToSemesterEnd: number;
  holidayName: string;
  isBridgeOrPreHoliday: boolean;
  eventScale: string;
  serviceLevel: number;
  temperatureC: number;
  semesterAttendanceIndex: number;
}

interface PendingPrediction {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: NodeJS.Timeout;
}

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

class PythonXGBoostWorker {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private isReady = false;
  private nextId = 1;
  private pending = new Map<number, PendingPrediction>();

  private resolvePythonBinary(): string {
    if (fs.existsSync(VENV_PYTHON_PATH)) {
      return VENV_PYTHON_PATH;
    }
    return 'python3';
  }

  public start(): Promise<void> {
    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      const pyBin = this.resolvePythonBinary();
      const child = spawn(pyBin, ['-u', WORKER_SCRIPT_PATH], {
        cwd: __dirname,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.proc = child;

      let settled = false;
      const startupTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Python XGBoost worker timed out during startup.'));
        }
      }, 60_000);

      const rl = readline.createInterface({ input: child.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const msg = JSON.parse(trimmed) as {
            ready?: boolean;
            id?: number;
            ok?: boolean;
            data?: unknown;
            error?: string;
          };

          if (msg.ready) {
            this.isReady = true;
            if (!settled) {
              settled = true;
              clearTimeout(startupTimer);
              resolve();
            }
            return;
          }

          if (typeof msg.id === 'number') {
            const entry = this.pending.get(msg.id);
            if (!entry) return;
            this.pending.delete(msg.id);
            clearTimeout(entry.timer);
            if (msg.ok) {
              entry.resolve(msg.data);
            } else {
              entry.reject(new Error(msg.error || 'XGBoost prediction failed.'));
            }
          }
        } catch (err) {
          console.error('[XGBoostWorker] Failed to parse stdout line:', err);
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8').trim();
        if (text) {
          console.error('[XGBoostWorker stderr]', text);
        }
      });

      child.on('exit', (code, signal) => {
        this.isReady = false;
        this.proc = null;
        this.readyPromise = null;
        clearTimeout(startupTimer);
        const err = new Error(
          `Python XGBoost worker exited (code=${code}, signal=${signal}).`
        );
        if (!settled) {
          settled = true;
          reject(err);
        }
        for (const [id, entry] of this.pending.entries()) {
          clearTimeout(entry.timer);
          entry.reject(err);
          this.pending.delete(id);
        }
      });
    });

    return this.readyPromise;
  }

  public get ready(): boolean {
    return this.isReady;
  }

  public async predict(scenario: ValidatedForecastScenario): Promise<unknown> {
    await this.start();
    if (!this.proc || !this.proc.stdin.writable) {
      throw new Error('XGBoost worker stdin is not writable.');
    }

    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('XGBoost forecast request timed out.'));
      }, 10_000);

      this.pending.set(id, { resolve, reject, timer });
      const payload = JSON.stringify({ id, scenario }) + '\n';
      this.proc!.stdin.write(payload);
    });
  }

  public stop(): void {
    if (this.proc) {
      this.proc.kill('SIGTERM');
      this.proc = null;
      this.isReady = false;
      this.readyPromise = null;
    }
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  const worker = new PythonXGBoostWorker();
  await worker.start();

  let cachedCalendar: unknown = null;
  let cachedMetadata: unknown = null;

  const loadCalendar = () => {
    if (!cachedCalendar) {
      const raw = fs.readFileSync(CALENDAR_JSON_PATH, 'utf-8');
      cachedCalendar = JSON.parse(raw);
    }
    return cachedCalendar;
  };

  const loadMetadata = () => {
    if (!cachedMetadata) {
      const raw = fs.readFileSync(METADATA_JSON_PATH, 'utf-8');
      cachedMetadata = JSON.parse(raw);
    }
    return cachedMetadata;
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, engine: 'xgboost', modelReady: worker.ready });
  });

  app.get('/api/model-info', (_req, res) => {
    try {
      const meta = loadMetadata() as Record<string, unknown>;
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

  app.get('/api/calendar', (_req, res) => {
    try {
      res.json(loadCalendar());
    } catch {
      res.status(503).json({ error: 'Calendar dataset is not available.' });
    }
  });

  app.post('/api/forecast', async (req, res) => {
    const validated = validateForecastPayload(req.body);
    if (validated.ok === false) {
      res.status(400).json({ error: validated.error });
      return;
    }

    try {
      const prediction = await worker.predict(validated.scenario);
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
    worker.stop();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
