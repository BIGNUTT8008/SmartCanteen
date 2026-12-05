import fs from 'fs';
import path from 'path';

export interface ValidatedForecastScenario {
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

interface ItemMeta {
  name: string;
  slot: string;
  popularityScore: number;
  priceInr: number;
  servingWeightGrams: number;
}

export interface XGBoostMetadata {
  engine: string;
  xgboostVersion: string;
  csvFile: string;
  csvMtime?: number;
  totalRows: number;
  trainRows: number;
  valRows: number;
  dateRange: [string, string];
  metrics: {
    mae: number;
    rmse: number;
    r2: number;
  };
  globalMeanDemand: number;
  itemMeanDemand: Record<string, number>;
  itemDowMeanDemand: Record<string, number>;
  slotMeanDemand: Record<string, number>;
  itemSigmaRatio: Record<string, number>;
  itemMeta: Record<string, ItemMeta>;
}

interface XGBoostJsonTree {
  left_children: number[];
  right_children: number[];
  split_indices: number[];
  split_conditions: number[];
  default_left: number[];
}

interface XGBoostJsonModel {
  learner: {
    learner_model_param: {
      base_score: string | number;
    };
    gradient_booster: {
      model: {
        trees: XGBoostJsonTree[];
      };
    };
  };
}

interface LoadedBooster {
  baseScore: number;
  trees: XGBoostJsonTree[];
}

const MEAL_SLOTS = ['Breakfast', 'Lunch', 'Snacks'] as const;
const DAYS_OF_WEEK = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;
const WEATHER_CONDITIONS = ['Clear', 'Cloudy', 'Rain', 'Heavy Rain'] as const;
const ACADEMIC_PHASES = [
  'Regular_Semester',
  'Mid_Sem_Exams',
  'End_Sem_Exams',
  'Vacation_Break',
] as const;
const EVENT_SCALES = ['None', 'Small', 'Medium', 'Large'] as const;

const MENU_ITEMS = [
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
] as const;

const ITEM_SERVING_GRAMS: Record<string, number> = {
  'Masala Dosa': 280,
  'Idli Vada': 260,
  'Aloo Paratha': 290,
  Poha: 230,
  Upma: 240,
  'North Indian Thali': 460,
  'Rajma Chawal': 420,
  'South Indian Meals': 480,
  'Curd Rice & Sabzi': 360,
  'Veg Biryani & Raita': 440,
  'Chole Bhature': 410,
  'Samosa & Chai': 220,
  'Maggi & Coffee': 260,
  'Veg Puff': 160,
  'Biscuits & Tea': 170,
  'Bread Pakora': 210,
  'Paneer Roll': 250,
};

const PHASE_CONSOLIDATION: Record<string, string> = {
  Regular_Semester: 'Regular_Semester',
  Semester_Start: 'Regular_Semester',
  Mid_Sem_Exams: 'Mid_Sem_Exams',
  End_Sem_Exams: 'End_Sem_Exams',
  Vacation_Break: 'Vacation_Break',
  Post_Exam_Transition: 'Vacation_Break',
};

const UNIT_OVERAGE_COST = 0.55;
const UNIT_UNDERAGE_COST = 0.45;
const NEWSVENDOR_CRITICAL_FRACTILE =
  UNIT_UNDERAGE_COST / (UNIT_OVERAGE_COST + UNIT_UNDERAGE_COST);

function consolidatePhase(rawPhase: string): string {
  return PHASE_CONSOLIDATION[rawPhase] ?? 'Regular_Semester';
}

function normalPdf(z: number): number {
  return Math.exp(-0.5 * z * z) / Math.sqrt(2.0 * Math.PI);
}

function erfApprox(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1.0 / (1.0 + 0.3275911 * ax);
  const y =
    1.0 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

function normalCdf(z: number): number {
  return 0.5 * (1.0 + erfApprox(z / Math.SQRT2));
}

function inverseNormalCdf(p: number): number {
  const clamped = Math.min(0.999, Math.max(0.001, p));
  if (Math.abs(clamped - 0.5) < 1e-9) {
    return 0.0;
  }

  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239;

  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;

  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838;
  const c4 = -2.549732539343734;
  const c5 = 4.374664141464968;
  const c6 = 2.938163982698783;

  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;

  const pLow = 0.02425;
  const pHigh = 1.0 - pLow;

  if (clamped < pLow) {
    const q = Math.sqrt(-2.0 * Math.log(clamped));
    return (
      (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1.0)
    );
  }
  if (clamped <= pHigh) {
    const q = clamped - 0.5;
    const r = q * q;
    return (
      ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1.0)
    );
  }
  const q = Math.sqrt(-2.0 * Math.log(1.0 - clamped));
  return (
    -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
    ((((d1 * q + d2) * q + d3) * q + d4) * q + 1.0)
  );
}

function parseBaseScore(raw: string | number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0.5;
  }
  const cleaned = String(raw).trim().replace(/^\[|\]$/g, '').split(',')[0];
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0.5;
}

function loadBooster(filePath: string): LoadedBooster {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsed = JSON.parse(raw) as XGBoostJsonModel;
  return {
    baseScore: parseBaseScore(parsed.learner.learner_model_param.base_score),
    trees: parsed.learner.gradient_booster.model.trees,
  };
}

function predictBooster(booster: LoadedBooster, features: Float32Array): number {
  let sum = booster.baseScore;
  const trees = booster.trees;
  for (let t = 0; t < trees.length; t++) {
    const tree = trees[t];
    const left = tree.left_children;
    const right = tree.right_children;
    const splitIdx = tree.split_indices;
    const splitCond = tree.split_conditions;
    const defaultLeft = tree.default_left;

    let node = 0;
    while (left[node] !== -1) {
      const fVal = features[splitIdx[node]];
      if (Number.isNaN(fVal)) {
        node = defaultLeft[node] ? left[node] : right[node];
      } else if (fVal < splitCond[node]) {
        node = left[node];
      } else {
        node = right[node];
      }
    }
    sum += splitCond[node];
  }
  return sum;
}

function buildFeatureVector(params: {
  dateStr: string;
  dayOfWeek: string;
  mealSlot: string;
  menuItem: string;
  popularity: number;
  priceInr: number;
  weather: string;
  temperatureC: number;
  isWeekend: number;
  isHoliday: number;
  isBridge: number;
  academicPhase: string;
  daysToSemesterEnd: number;
  attendanceIndex: number;
  eventScale: string;
  itemMeanDemand: number;
  itemDowMean: number;
  slotMeanDemand: number;
}): Float32Array {
  const [, monthStr, dayStr] = params.dateStr.split('-');
  const month = Number(monthStr);
  const dayOfMonth = Number(dayStr);
  const isEndOfMonth = dayOfMonth >= 25 ? 1.0 : 0.0;
  const isExamWeek =
    params.academicPhase === 'Mid_Sem_Exams' ||
    params.academicPhase === 'End_Sem_Exams'
      ? 1.0
      : 0.0;
  const isCampusEvent = params.eventScale === 'None' ? 0.0 : 1.0;

  const slotIdx = Math.max(
    0,
    MEAL_SLOTS.indexOf(params.mealSlot as (typeof MEAL_SLOTS)[number])
  );
  const dowIdx = Math.max(
    0,
    DAYS_OF_WEEK.indexOf(params.dayOfWeek as (typeof DAYS_OF_WEEK)[number])
  );
  const itemIdx = Math.max(
    0,
    MENU_ITEMS.indexOf(params.menuItem as (typeof MENU_ITEMS)[number])
  );
  const weatherIdx = Math.max(
    0,
    WEATHER_CONDITIONS.indexOf(
      params.weather as (typeof WEATHER_CONDITIONS)[number]
    )
  );
  const phaseIdx = Math.max(
    0,
    ACADEMIC_PHASES.indexOf(
      params.academicPhase as (typeof ACADEMIC_PHASES)[number]
    )
  );
  const eventIdx = Math.max(
    0,
    EVENT_SCALES.indexOf(params.eventScale as (typeof EVENT_SCALES)[number])
  );

  const vec: number[] = [
    slotIdx,
    dowIdx,
    itemIdx,
    weatherIdx,
    phaseIdx,
    eventIdx,
    params.popularity,
    params.priceInr,
    params.temperatureC,
    params.isWeekend,
    params.isHoliday,
    params.isBridge,
    isExamWeek,
    params.daysToSemesterEnd,
    params.attendanceIndex,
    isCampusEvent,
    month,
    dayOfMonth,
    isEndOfMonth,
    params.itemMeanDemand,
    params.itemDowMean,
    params.slotMeanDemand,
  ];

  for (let i = 0; i < MEAL_SLOTS.length; i++) vec.push(i === slotIdx ? 1.0 : 0.0);
  for (let i = 0; i < DAYS_OF_WEEK.length; i++) vec.push(i === dowIdx ? 1.0 : 0.0);
  for (let i = 0; i < MENU_ITEMS.length; i++) vec.push(i === itemIdx ? 1.0 : 0.0);
  for (let i = 0; i < WEATHER_CONDITIONS.length; i++) {
    vec.push(i === weatherIdx ? 1.0 : 0.0);
  }
  for (let i = 0; i < ACADEMIC_PHASES.length; i++) {
    vec.push(i === phaseIdx ? 1.0 : 0.0);
  }
  for (let i = 0; i < EVENT_SCALES.length; i++) {
    vec.push(i === eventIdx ? 1.0 : 0.0);
  }

  return Float32Array.from(vec);
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export class NativeXGBoostEngine {
  public readonly meta: XGBoostMetadata;
  private readonly models: Record<'q50' | 'q725' | 'q85' | 'q90', LoadedBooster>;
  public readonly ready: boolean;

  constructor(artifactsDir: string) {
    const metaPath = path.resolve(artifactsDir, 'metadata.json');
    this.meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as XGBoostMetadata;
    this.models = {
      q50: loadBooster(path.resolve(artifactsDir, 'xgb_q50.json')),
      q725: loadBooster(path.resolve(artifactsDir, 'xgb_q725.json')),
      q85: loadBooster(path.resolve(artifactsDir, 'xgb_q85.json')),
      q90: loadBooster(path.resolve(artifactsDir, 'xgb_q90.json')),
    };
    this.ready = true;
  }

  public predict(scenario: ValidatedForecastScenario) {
    const [y, m, d] = scenario.date.split('-').map(Number);
    const utcDate = new Date(Date.UTC(y, m - 1, d));
    const pythonWeekday = (utcDate.getUTCDay() + 6) % 7;
    const dayOfWeek = DAYS_OF_WEEK[pythonWeekday];
    const isWeekend = dayOfWeek === 'Saturday' || dayOfWeek === 'Sunday' ? 1 : 0;

    const mealSlot = scenario.mealSlot;
    const menuItem = scenario.menuItem;
    const weather = scenario.weather;
    const academicPhase = consolidatePhase(scenario.academicPhase);
    const eventScale = scenario.eventScale;
    const holidayName = scenario.holidayName || 'None';
    const isHoliday = holidayName !== 'None' ? 1 : 0;
    const isBridge = scenario.isBridgeOrPreHoliday ? 1 : 0;
    const daysToSemesterEnd = scenario.daysToSemesterEnd;

    const serviceLevel = scenario.serviceLevel;
    const temperatureC = scenario.temperatureC;
    const attendanceIndex = scenario.semesterAttendanceIndex;

    const itemInfo: ItemMeta = this.meta.itemMeta[menuItem] ?? {
      name: menuItem,
      slot: mealSlot,
      popularityScore: 4.0,
      priceInr: 50,
      servingWeightGrams: ITEM_SERVING_GRAMS[menuItem] ?? 250,
    };

    const popularity = itemInfo.popularityScore;
    const priceInr = itemInfo.priceInr;
    const servingGrams = itemInfo.servingWeightGrams ?? 250;

    const globalMean = this.meta.globalMeanDemand;
    const itemMean = this.meta.itemMeanDemand[menuItem] ?? globalMean;
    const itemDowMean =
      this.meta.itemDowMeanDemand[`${menuItem}||${dayOfWeek}`] ?? itemMean;
    const slotMean = this.meta.slotMeanDemand[mealSlot] ?? globalMean;

    const features = buildFeatureVector({
      dateStr: scenario.date,
      dayOfWeek,
      mealSlot,
      menuItem,
      popularity,
      priceInr,
      weather,
      temperatureC,
      isWeekend,
      isHoliday,
      isBridge,
      academicPhase,
      daysToSemesterEnd,
      attendanceIndex,
      eventScale,
      itemMeanDemand: itemMean,
      itemDowMean,
      slotMeanDemand: slotMean,
    });

    const rawQ50 = Math.max(1.0, predictBooster(this.models.q50, features));
    const rawQ725 = Math.max(rawQ50, predictBooster(this.models.q725, features));
    const rawQ85 = Math.max(rawQ725, predictBooster(this.models.q85, features));
    const rawQ90 = Math.max(rawQ85, predictBooster(this.models.q90, features));

    const quantileSigma =
      (rawQ90 - rawQ50) / Math.max(1e-6, inverseNormalCdf(0.9));
    const empRatio = this.meta.itemSigmaRatio[menuItem] ?? 0.11;
    const empSigma = Math.max(1.2, rawQ50 * empRatio);
    const sigma = Math.max(1.2, 0.5 * quantileSigma + 0.5 * empSigma);

    const predictedDemand = Math.max(1, Math.round(rawQ50));
    const q50 = predictedDemand;

    let recommendedPrepQty: number;
    if (Math.abs(serviceLevel - 0.725) < 0.005) {
      const minSlPrep = rawQ50 + inverseNormalCdf(0.725) * sigma * 0.55;
      recommendedPrepQty = Math.max(
        predictedDemand + 1,
        Math.round(Math.max(rawQ725, minSlPrep))
      );
    } else {
      const zSl = inverseNormalCdf(serviceLevel);
      recommendedPrepQty = Math.max(1, Math.round(rawQ50 + zSl * sigma));
    }

    const q75 = Math.max(
      recommendedPrepQty,
      Math.round(rawQ50 + inverseNormalCdf(0.75) * sigma)
    );
    const q85 = Math.max(q75, Math.round(rawQ85));
    const q90 = Math.max(q85, Math.round(rawQ90));

    const zNv = inverseNormalCdf(NEWSVENDOR_CRITICAL_FRACTILE);
    const costOptimalPrepQty = Math.max(1, Math.round(rawQ50 + zNv * sigma));

    const zPrep = (recommendedPrepQty - rawQ50) / Math.max(1e-6, sigma);
    const expectedWastePlates = Math.max(
      0.1,
      sigma * (zPrep * normalCdf(zPrep) + normalPdf(zPrep))
    );
    const expectedShortagePlates = Math.max(
      0.0,
      sigma * (normalPdf(zPrep) - zPrep * (1.0 - normalCdf(zPrep)))
    );
    const fillRatePct = Math.min(
      99.9,
      Math.max(
        50.0,
        (1.0 - expectedShortagePlates / Math.max(1.0, rawQ50)) * 100.0
      )
    );

    return {
      engine: 'xgboost' as const,
      xgboostVersion: this.meta.xgboostVersion,
      predictedDemand,
      recommendedPrepQty,
      costOptimalPrepQty,
      sigma: roundTo(sigma, 2),
      q50,
      q75,
      q85,
      q90,
      expectedWasteMlPlates: roundTo(expectedWastePlates, 1),
      fillRateEstimatePct: roundTo(fillRatePct, 1),
      focusItem: {
        name: menuItem,
        slot: mealSlot,
        popularityScore: popularity,
        priceInr,
        servingWeightGrams: servingGrams,
      },
      metrics: this.meta.metrics,
    };
  }

  public computeConfusionMatrix(csvPath: string): ConfusionMatrixReport {
    const csvText = fs.readFileSync(csvPath, 'utf-8').trim();
    const lines = csvText.split(/\r?\n/);
    const header = lines[0].split(',');
    const idx: Record<string, number> = {};
    header.forEach((col, i) => {
      idx[col.trim()] = i;
    });

    interface ParsedRow {
      date: string;
      mealSlot: string;
      menuItem: string;
      weather: string;
      academicPhase: string;
      daysToSemesterEnd: number;
      holidayName: string;
      isBridgeOrPreHoliday: boolean;
      eventScale: string;
      temperatureC: number;
      semesterAttendanceIndex: number;
      actual: number;
    }

    const allRows: ParsedRow[] = [];
    const dateSet = new Set<string>();

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const c = line.split(',');
      const date = c[idx.date];
      if (!date) continue;
      dateSet.add(date);
      allRows.push({
        date,
        mealSlot: c[idx.meal_slot],
        menuItem: c[idx.menu_item],
        weather: c[idx.weather],
        academicPhase: consolidatePhase(c[idx.academic_phase]),
        daysToSemesterEnd: Number(c[idx.days_to_semester_end]) || 0,
        holidayName: c[idx.holiday_name] || 'None',
        isBridgeOrPreHoliday: c[idx.is_bridge_or_pre_holiday] === '1',
        eventScale: c[idx.event_scale] || 'None',
        temperatureC: Number(c[idx.temperature_c]) || 26.25,
        semesterAttendanceIndex: Number(c[idx.semester_attendance_index]) || 0.74,
        actual: Number(c[idx.actual_demand]) || 0,
      });
    }

    const uniqueDates = Array.from(dateSet).sort();
    const splitDate =
      uniqueDates[Math.floor(uniqueDates.length * 0.8)] ?? uniqueDates[0];
    const valRows = allRows.filter((r) => r.date >= splitDate);

    let tp = 0;
    let fp = 0;
    let fn = 0;
    let tn = 0;

    for (const r of valRows) {
      const pred = this.predict({
        date: r.date,
        mealSlot: r.mealSlot,
        menuItem: r.menuItem,
        weather: r.weather,
        academicPhase: r.academicPhase,
        daysToSemesterEnd: r.daysToSemesterEnd,
        holidayName: r.holidayName,
        isBridgeOrPreHoliday: r.isBridgeOrPreHoliday,
        eventScale: r.eventScale,
        serviceLevel: 0.725,
        temperatureC: r.temperatureC,
        semesterAttendanceIndex: r.semesterAttendanceIndex,
      });

      const threshold =
        this.meta.itemMeanDemand[r.menuItem] ?? this.meta.globalMeanDemand;
      const actualHigh = r.actual >= threshold;
      const predictedHigh = pred.predictedDemand >= threshold;

      if (actualHigh && predictedHigh) tp++;
      else if (!actualHigh && predictedHigh) fp++;
      else if (actualHigh && !predictedHigh) fn++;
      else tn++;
    }

    const total = Math.max(1, tp + fp + fn + tn);
    const accuracyPct = roundTo(((tp + tn) / total) * 100, 1);
    const precisionPct = roundTo((tp / Math.max(1, tp + fp)) * 100, 1);
    const recallPct = roundTo((tp / Math.max(1, tp + fn)) * 100, 1);
    const f1Pct = roundTo(
      (2 * precisionPct * recallPct) / Math.max(1e-6, precisionPct + recallPct),
      1
    );

    return {
      totalSamples: tp + fp + fn + tn,
      tp,
      fp,
      fn,
      tn,
      accuracyPct,
      precisionPct,
      recallPct,
      f1Pct,
    };
  }
}

export interface ConfusionMatrixReport {
  totalSamples: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  accuracyPct: number;
  precisionPct: number;
  recallPct: number;
  f1Pct: number;
}
