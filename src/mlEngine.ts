import {
  ACADEMIC_PHASE_DEFAULT_ATTENDANCE,
  BASE_SLOT_FOOTFALL,
  DEFAULT_AVERAGE_INPUTS,
  type AcademicPhase,
  type DayOfWeek,
  type EventScale,
  type MealSlot,
  type MenuItemSpec,
  type ScenarioInput,
  type WeatherCondition,
  getMenuItemByName,
  getSlotSpecials,
  getSlotStaples,
} from './data/catalog';

export interface ShapDriver {
  id: string;
  feature: string;
  label: string;
  plates: number;
  category: 'Calendar' | 'Academic' | 'Weather' | 'Menu' | 'Event';
}

export interface SlotMenuItemForecast {
  item: MenuItemSpec;
  isFocusItem: boolean;
  sharePct: number;
  predictedDemand: number;
  recommendedPrepQty: number;
  costOptimalPrepQty: number;
  cannibalizationDeltaPct: number;
  cannibalizationNote: string | null;
}

export interface ForecastResult {
  slotFootfall: number;
  baseSlotFootfall: number;
  itemSharePct: number;
  baseExpectedDemand: number;
  predictedDemand: number;
  sigma: number;
  q50: number;
  q75: number;
  q85: number;
  q90: number;
  recommendedPrepQty: number;
  costOptimalPrepQty: number;
  newsvendorCriticalFractile: number;
  naiveManagerPrepQty: number;
  expectedWasteMlPlates: number;
  expectedWasteNaivePlates: number;
  platesSavedVsNaive: number;
  rupeesSavedVsNaive: number;
  foodSavedKgVsNaive: number;
  stockoutsPreventedVsNaive: number;
  stockoutValueProtectedInr: number;
  fillRateEstimatePct: number;
  shapDrivers: ShapDriver[];
  slotBreakdown: SlotMenuItemForecast[];
  focusItem: MenuItemSpec;
}

const DOW_MULTIPLIER: Record<DayOfWeek, number> = {
  Monday: 1.03,
  Tuesday: 1.02,
  Wednesday: 1.02,
  Thursday: 1.01,
  Friday: 0.86,
  Saturday: 0.46,
  Sunday: 0.22,
};

const EVENT_MULTIPLIER: Record<EventScale, number> = {
  None: 1.0,
  Small: 1.15,
  Medium: 1.3,
  Large: 1.55,
};

const CANNIBALIZED_LUNCH_ITEMS = new Set(['South Indian Meals', 'Curd Rice & Sabzi']);
const BLOCKBUSTER_LUNCH_SPECIALS = new Set(['Veg Biryani & Raita', 'Chole Bhature']);

/**
 * Standard normal PDF & CDF + Acklam inverse normal approximation for exact quantile & Newsvendor math.
 */
function normalPdf(z: number): number {
  return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
}

function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const prob =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - prob : prob;
}

export function inverseNormalCdf(p: number): number {
  const clamped = Math.min(0.999, Math.max(0.001, p));
  if (Math.abs(clamped - 0.5) < 1e-9) return 0;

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
  const pHigh = 1 - pLow;

  if (clamped < pLow) {
    const q = Math.sqrt(-2 * Math.log(clamped));
    return (
      (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
    );
  }
  if (clamped <= pHigh) {
    const q = clamped - 0.5;
    const r = q * q;
    return (
      ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - clamped));
  return -(
    (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
    ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
  );
}

/**
 * Expected leftover waste plates E[max(0, prep - D)] for D ~ N(mu, sigma^2).
 */
export function expectedOverstockPlates(prepQty: number, meanDemand: number, sigma: number): number {
  if (sigma <= 0.001) return Math.max(0, prepQty - meanDemand);
  const z = (prepQty - meanDemand) / sigma;
  return Math.max(0, (prepQty - meanDemand) * normalCdf(z) + sigma * normalPdf(z));
}

/**
 * Expected unmet demand (stockout plates) E[max(0, D - prep)] for D ~ N(mu, sigma^2).
 */
export function expectedUnderstockPlates(prepQty: number, meanDemand: number, sigma: number): number {
  if (sigma <= 0.001) return Math.max(0, meanDemand - prepQty);
  const z = (prepQty - meanDemand) / sigma;
  return Math.max(0, (meanDemand - prepQty) * (1 - normalCdf(z)) + sigma * normalPdf(z));
}

export function getDayOfMonth(dateStr: string): number {
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const d = Number(parts[2]);
    if (Number.isFinite(d) && d >= 1 && d <= 31) return d;
  }
  return 15;
}

export function getDayOfWeekFromDate(dateStr: string): DayOfWeek {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 'Monday';
  const dt = new Date(Date.UTC(y, m - 1, d));
  const map: DayOfWeek[] = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  return map[dt.getUTCDay()];
}

export function getAcademicMultiplier(
  phase: AcademicPhase,
  attendanceIndex: number,
  daysToSemesterEnd: number
): number {
  const phaseBase = ACADEMIC_PHASE_DEFAULT_ATTENDANCE[phase];
  // Blend phase anchor (40%) with explicit semesterAttendanceIndex (60%) so both controls have direct impact
  const blended = 0.4 * phaseBase + 0.6 * attendanceIndex;
  // Subtle attendance fatigue in the final 10 days before semester ends (non-vacation)
  const endTaper =
    phase !== 'Vacation_Break' && daysToSemesterEnd < 10
      ? 1 - ((10 - daysToSemesterEnd) / 10) * 0.04
      : 1.0;
  return Math.max(0.28, Math.min(1.18, blended * endTaper));
}

export function getExamSlotMultiplier(phase: AcademicPhase, slot: MealSlot): number {
  if (phase !== 'Mid_Sem_Exams' && phase !== 'End_Sem_Exams') return 1.0;
  return slot === 'Breakfast' ? 1.03 : 0.82;
}

export function getBridgeMultiplier(
  isBridgeOrPreHoliday: boolean,
  holidayName: string,
  slot: MealSlot
): number {
  if (!isBridgeOrPreHoliday || holidayName !== 'None') return 1.0;
  return slot === 'Breakfast' ? 0.87 : 0.78;
}

export function getHolidayMultiplier(holidayName: string, dayOfWeek: DayOfWeek): number {
  if (holidayName === 'None') return 1.0;
  const isWeekend = dayOfWeek === 'Saturday' || dayOfWeek === 'Sunday';
  return isWeekend ? 0.55 : 0.22;
}

export function getWeatherSlotMultiplier(
  weather: WeatherCondition,
  slot: MealSlot,
  dayOfWeek: DayOfWeek
): number {
  if (weather === 'Clear') return 1.0;
  if (weather === 'Cloudy') {
    return slot === 'Snacks' ? 1.05 : 1.0;
  }
  if (weather === 'Rain') {
    if (slot === 'Snacks') return 1.18;
    if (slot === 'Lunch') return dayOfWeek === 'Friday' ? 0.88 : 0.93;
    return 0.96;
  }
  // Heavy Rain
  if (slot === 'Snacks') return 1.26;
  if (slot === 'Lunch') {
    return dayOfWeek === 'Friday' ? 0.68 : 0.82;
  }
  return 0.91;
}

export function computeSlotFootfall(input: Pick<
  ScenarioInput,
  | 'mealSlot'
  | 'dayOfWeek'
  | 'academicPhase'
  | 'semesterAttendanceIndex'
  | 'daysToSemesterEnd'
  | 'holidayName'
  | 'isBridgeOrPreHoliday'
  | 'weather'
  | 'eventScale'
>): number {
  const base = BASE_SLOT_FOOTFALL[input.mealSlot];
  const dowMult = DOW_MULTIPLIER[input.dayOfWeek];
  const acadMult = getAcademicMultiplier(
    input.academicPhase,
    input.semesterAttendanceIndex,
    input.daysToSemesterEnd
  );
  const examMult = getExamSlotMultiplier(input.academicPhase, input.mealSlot);
  const bridgeMult = getBridgeMultiplier(
    input.isBridgeOrPreHoliday,
    input.holidayName,
    input.mealSlot
  );
  const holidayMult = getHolidayMultiplier(input.holidayName, input.dayOfWeek);
  const weatherMult = getWeatherSlotMultiplier(input.weather, input.mealSlot, input.dayOfWeek);
  const eventMult = EVENT_MULTIPLIER[input.eventScale];

  return Math.max(
    18,
    base * dowMult * acadMult * examMult * bridgeMult * holidayMult * weatherMult * eventMult
  );
}

interface ShareContext {
  weather: WeatherCondition;
  temperatureC: number;
  dayOfMonth: number;
  rotatingSpecialInSlot: string;
  applyCannibalization: boolean;
}

function computeItemUtility(item: MenuItemSpec, ctx: ShareContext): number {
  let u = 0.62 * item.popularityScore;

  // Rain / Heavy Rain hot comfort boost
  if (ctx.weather === 'Rain' || ctx.weather === 'Heavy Rain') {
    const isHeavy = ctx.weather === 'Heavy Rain';
    if (
      item.name === 'Maggi & Coffee' ||
      item.name === 'Samosa & Chai' ||
      item.name === 'Bread Pakora'
    ) {
      u += isHeavy ? 0.38 : 0.25;
    } else if (item.isHotComfort) {
      u += isHeavy ? 0.14 : 0.09;
    } else if (item.isCooling) {
      u -= isHeavy ? 0.2 : 0.12;
    }
  }

  // Hot temperature (> 31°C) cooling boost & fried reduction
  if (ctx.temperatureC > 31.0) {
    const heatScale = Math.min(1.25, 0.75 + ((ctx.temperatureC - 31.0) / 4.0) * 0.5);
    if (item.name === 'Curd Rice & Sabzi') {
      u += 0.34 * heatScale;
    } else if (item.name === 'Idli Vada') {
      u += 0.18 * heatScale;
    }
    if (item.isFried) {
      u -= 0.2 * heatScale;
    }
  }

  // Menu cannibalization on Lunch staples when Veg Biryani & Raita or Chole Bhature is the active special
  if (
    ctx.applyCannibalization &&
    item.slot === 'Lunch' &&
    BLOCKBUSTER_LUNCH_SPECIALS.has(ctx.rotatingSpecialInSlot)
  ) {
    if (CANNIBALIZED_LUNCH_ITEMS.has(item.name)) {
      u -= ctx.rotatingSpecialInSlot === 'Veg Biryani & Raita' ? 0.24 : 0.2;
    } else if (item.name === ctx.rotatingSpecialInSlot) {
      u += 0.08;
    }
  }

  // End-of-month student budget cycle (days 24–31)
  if (ctx.dayOfMonth >= 24) {
    if (item.priceInr <= 55) {
      u += 0.18;
    } else if (item.priceInr >= 90) {
      u -= 0.22;
    }
  }

  return u;
}

export function computeSlotShares(
  slot: MealSlot,
  rotatingSpecialInSlot: string,
  ctx: Omit<ShareContext, 'rotatingSpecialInSlot'>
): Map<string, number> {
  const staples = getSlotStaples(slot);
  const specials = getSlotSpecials(slot);
  const activeSpecial =
    specials.find((s) => s.name === rotatingSpecialInSlot) ?? specials[0];
  const activeItems = [...staples, activeSpecial];

  const utilities = activeItems.map((item) =>
    computeItemUtility(item, {
      ...ctx,
      rotatingSpecialInSlot: activeSpecial.name,
    })
  );
  const maxU = Math.max(...utilities);
  const exps = utilities.map((u) => Math.exp(u - maxU));
  const sumExp = exps.reduce((acc, v) => acc + v, 0);

  const shares = new Map<string, number>();
  activeItems.forEach((item, idx) => {
    shares.set(item.name, exps[idx] / sumExp);
  });
  return shares;
}

export type ForecastScenarioInput = Omit<
  ScenarioInput,
  'serviceLevel' | 'temperatureC' | 'semesterAttendanceIndex' | 'daysToSemesterEnd'
> &
  Partial<
    Pick<
      ScenarioInput,
      'serviceLevel' | 'temperatureC' | 'semesterAttendanceIndex' | 'daysToSemesterEnd'
    >
  >;

export function forecastScenario(rawInput: ForecastScenarioInput): ForecastResult {
  const specials = getSlotSpecials(rawInput.mealSlot);
  const staples = getSlotStaples(rawInput.mealSlot);

  // Ensure rotatingSpecialInSlot belongs to the slot
  const validSpecial =
    specials.find((s) => s.name === rawInput.rotatingSpecialInSlot) ?? specials[0];

  // If user chose the other rotating special as menuItem, automatically align rotatingSpecialInSlot
  const requestedItem = getMenuItemByName(rawInput.menuItem);
  const activeSpecial =
    requestedItem &&
    requestedItem.slot === rawInput.mealSlot &&
    requestedItem.role === 'Rotating Special'
      ? requestedItem
      : validSpecial;

  const activeItems = [...staples, activeSpecial];
  const focusItem =
    activeItems.find((i) => i.name === rawInput.menuItem) ?? activeItems[0];

  const input: ScenarioInput = {
    ...rawInput,
    serviceLevel: rawInput.serviceLevel ?? DEFAULT_AVERAGE_INPUTS.serviceLevel,
    temperatureC: rawInput.temperatureC ?? DEFAULT_AVERAGE_INPUTS.temperatureC,
    semesterAttendanceIndex:
      rawInput.semesterAttendanceIndex ?? DEFAULT_AVERAGE_INPUTS.semesterAttendanceIndex,
    daysToSemesterEnd:
      rawInput.daysToSemesterEnd ?? DEFAULT_AVERAGE_INPUTS.daysToSemesterEnd,
    dayOfWeek: getDayOfWeekFromDate(rawInput.date),
    rotatingSpecialInSlot: activeSpecial.name,
    menuItem: focusItem.name,
  };

  const dayOfMonth = getDayOfMonth(input.date);
  const slotFootfallRaw = computeSlotFootfall(input);
  const slotFootfall = Math.round(slotFootfallRaw);

  const shares = computeSlotShares(input.mealSlot, activeSpecial.name, {
    weather: input.weather,
    temperatureC: input.temperatureC,
    dayOfMonth,
    applyCannibalization: true,
  });

  // Reference shares without blockbuster cannibalization (to measure exact cannibalization delta)
  const sharesWithoutCannib = computeSlotShares(input.mealSlot, activeSpecial.name, {
    weather: input.weather,
    temperatureC: input.temperatureC,
    dayOfMonth,
    applyCannibalization: false,
  });

  const focusShare = shares.get(focusItem.name) ?? 0.2;
  const rawDemand = Math.max(1, slotFootfallRaw * focusShare);
  const predictedDemand = Math.max(1, Math.round(rawDemand));

  // Uncertainty sigma (~8.5% of demand, slightly wider on heavy rain or large events)
  const volatilityBump =
    (input.weather === 'Heavy Rain' ? 0.012 : 0) +
    (input.eventScale === 'Large' ? 0.015 : input.eventScale === 'Medium' ? 0.008 : 0);
  const sigma = Math.max(1.8, rawDemand * (0.085 + volatilityBump));

  const q50 = Math.max(1, Math.round(rawDemand));
  const q75 = Math.max(q50, Math.round(rawDemand + inverseNormalCdf(0.75) * sigma));
  const q85 = Math.max(q75, Math.round(rawDemand + inverseNormalCdf(0.85) * sigma));
  const q90 = Math.max(q85, Math.round(rawDemand + inverseNormalCdf(0.9) * sigma));

  const clampedSL = Math.min(0.95, Math.max(0.5, input.serviceLevel));
  const recommendedPrepQty = Math.max(
    1,
    Math.round(rawDemand + inverseNormalCdf(clampedSL) * sigma)
  );

  // Newsvendor Cost-Optimal Prep:
  // Waste ingredient cost c_o = 55% of price; stockout penalty c_u = 45% of price
  // Critical fractile = c_u / (c_u + c_o) = 0.45
  const newsvendorCriticalFractile = 0.45;
  const costOptimalPrepQty = Math.max(
    1,
    Math.round(rawDemand + inverseNormalCdf(newsvendorCriticalFractile) * sigma)
  );

  // Naive Manager Heuristic: Historical 7-day rolling average + 10% buffer
  // Reflects lagging reaction to sudden rain, holidays, bridge days, Friday dips, or exam transitions
  const baseFootfall = BASE_SLOT_FOOTFALL[input.mealSlot];
  const neutralShares = computeSlotShares(input.mealSlot, activeSpecial.name, {
    weather: 'Clear',
    temperatureC: 26,
    dayOfMonth: 15,
    applyCannibalization: false,
  });
  const neutralItemShare = neutralShares.get(focusItem.name) ?? focusShare;
  // Average 7-day campus footfall factor (~0.88 of peak weekday, lagged 30% toward current phase)
  const laggedPhaseFactor =
    0.7 * 0.95 + 0.3 * ACADEMIC_PHASE_DEFAULT_ATTENDANCE[input.academicPhase];
  const naiveRolling7Avg = baseFootfall * 0.92 * laggedPhaseFactor * neutralItemShare;
  const naiveManagerPrepQty = Math.max(2, Math.round(naiveRolling7Avg * 1.1));

  // Expected waste plates & stockout prevention (Gaussian Newsvendor overage/underage)
  const expectedWasteMlPlates = expectedOverstockPlates(recommendedPrepQty, rawDemand, sigma);
  const expectedWasteNaivePlates = expectedOverstockPlates(naiveManagerPrepQty, rawDemand, sigma);
  const expectedUnderMlPlates = expectedUnderstockPlates(recommendedPrepQty, rawDemand, sigma);
  const expectedUnderNaivePlates = expectedUnderstockPlates(naiveManagerPrepQty, rawDemand, sigma);

  const platesSavedVsNaive = Math.round(
    Math.max(0, expectedWasteNaivePlates - expectedWasteMlPlates)
  );
  const ingredientCostPerPlate = focusItem.priceInr * 0.55;
  const stockoutPenaltyPerPlate = focusItem.priceInr * 0.45;
  const rupeesSavedVsNaive = Math.round(platesSavedVsNaive * ingredientCostPerPlate);
  const foodSavedKgVsNaive = Number(
    ((platesSavedVsNaive * focusItem.servingWeightGrams) / 1000).toFixed(1)
  );
  const stockoutsPreventedVsNaive = Math.round(
    Math.max(0, expectedUnderNaivePlates - expectedUnderMlPlates)
  );
  const stockoutValueProtectedInr = Math.round(
    stockoutsPreventedVsNaive * stockoutPenaltyPerPlate
  );

  const fillRateEstimatePct = Number(
    (normalCdf((recommendedPrepQty - rawDemand) / sigma) * 100).toFixed(1)
  );

  // Dynamic Local SHAP Waterfall Decomposition (plates relative to neutral slot average item)
  const baseExpectedDemand = baseFootfall / activeItems.length;
  const shapDrivers = computeLocalShapDrivers({
    input,
    focusItem,
    activeItemsCount: activeItems.length,
    baseExpectedDemand,
    rawDemand,
    neutralItemShare,
    actualShare: focusShare,
    sharesWithoutCannib: sharesWithoutCannib.get(focusItem.name) ?? focusShare,
  });

  // Full Slot Simultaneous Menu Breakdown
  const slotBreakdown: SlotMenuItemForecast[] = activeItems.map((item) => {
    const sh = shares.get(item.name) ?? 0;
    const shNoCannib = sharesWithoutCannib.get(item.name) ?? sh;
    const itemRawDemand = Math.max(1, slotFootfallRaw * sh);
    const itemSigma = Math.max(1.8, itemRawDemand * (0.085 + volatilityBump));
    const itemPred = Math.max(1, Math.round(itemRawDemand));
    const itemPrep = Math.max(1, Math.round(itemRawDemand + inverseNormalCdf(clampedSL) * itemSigma));
    const itemCostOpt = Math.max(
      1,
      Math.round(itemRawDemand + inverseNormalCdf(newsvendorCriticalFractile) * itemSigma)
    );

    const cannibDeltaPct =
      shNoCannib > 0.0001 ? Number((((sh - shNoCannib) / shNoCannib) * 100).toFixed(1)) : 0;

    let cannibalizationNote: string | null = null;
    if (
      item.slot === 'Lunch' &&
      BLOCKBUSTER_LUNCH_SPECIALS.has(activeSpecial.name) &&
      CANNIBALIZED_LUNCH_ITEMS.has(item.name) &&
      cannibDeltaPct < -5
    ) {
      cannibalizationNote = `${cannibDeltaPct}% share pulled by ${activeSpecial.name}`;
    } else if (item.slot === 'Lunch' && item.name === activeSpecial.name && BLOCKBUSTER_LUNCH_SPECIALS.has(item.name)) {
      cannibalizationNote = 'Blockbuster pull on Lunch staples';
    }

    return {
      item,
      isFocusItem: item.name === focusItem.name,
      sharePct: Number((sh * 100).toFixed(1)),
      predictedDemand: itemPred,
      recommendedPrepQty: itemPrep,
      costOptimalPrepQty: itemCostOpt,
      cannibalizationDeltaPct: cannibDeltaPct,
      cannibalizationNote,
    };
  });

  return {
    slotFootfall,
    baseSlotFootfall: baseFootfall,
    itemSharePct: Number((focusShare * 100).toFixed(1)),
    baseExpectedDemand: Number(baseExpectedDemand.toFixed(1)),
    predictedDemand,
    sigma: Number(sigma.toFixed(2)),
    q50,
    q75,
    q85,
    q90,
    recommendedPrepQty,
    costOptimalPrepQty,
    newsvendorCriticalFractile,
    naiveManagerPrepQty,
    expectedWasteMlPlates: Number(expectedWasteMlPlates.toFixed(1)),
    expectedWasteNaivePlates: Number(expectedWasteNaivePlates.toFixed(1)),
    platesSavedVsNaive,
    rupeesSavedVsNaive,
    foodSavedKgVsNaive,
    stockoutsPreventedVsNaive,
    stockoutValueProtectedInr,
    fillRateEstimatePct,
    shapDrivers,
    slotBreakdown,
    focusItem,
  };
}

interface LocalShapArgs {
  input: ScenarioInput;
  focusItem: MenuItemSpec;
  activeItemsCount: number;
  baseExpectedDemand: number;
  rawDemand: number;
  neutralItemShare: number;
  actualShare: number;
  sharesWithoutCannib: number;
}

function computeLocalShapDrivers(args: LocalShapArgs): ShapDriver[] {
  const {
    input,
    focusItem,
    activeItemsCount,
    baseExpectedDemand,
    rawDemand,
    neutralItemShare,
    actualShare,
    sharesWithoutCannib,
  } = args;

  const baseFootfall = BASE_SLOT_FOOTFALL[input.mealSlot];
  const dayOfMonth = getDayOfMonth(input.date);

  // Evaluate sequential multiplicative path from neutral baseline -> actual rawDemand
  const step0 = baseExpectedDemand; // Equal share, neutral weekday

  // 1. Item popularity vs slot mean (neutral conditions, no cannibalization)
  const step1 = baseFootfall * neutralItemShare;
  const popDelta = step1 - step0;

  // 2. Day of Week effect
  const dowMult = DOW_MULTIPLIER[input.dayOfWeek];
  const step2 = step1 * dowMult;
  const dowDelta = step2 - step1;

  // 3. Academic Phase & Attendance Index
  const acadMult = getAcademicMultiplier(
    input.academicPhase,
    input.semesterAttendanceIndex,
    input.daysToSemesterEnd
  );
  const step3 = step2 * acadMult;
  const acadDelta = step3 - step2;

  // 4. Exam Week Slot Shift
  const examMult = getExamSlotMultiplier(input.academicPhase, input.mealSlot);
  const step4 = step3 * examMult;
  const examDelta = step4 - step3;

  // 5. Holiday or Bridge/Pre-Holiday Travel Effect
  const holidayMult = getHolidayMultiplier(input.holidayName, input.dayOfWeek);
  const bridgeMult = getBridgeMultiplier(
    input.isBridgeOrPreHoliday,
    input.holidayName,
    input.mealSlot
  );
  const step5 = step4 * holidayMult * bridgeMult;
  const holidayBridgeDelta = step5 - step4;

  // 6. Campus Event Surge
  const eventMult = EVENT_MULTIPLIER[input.eventScale];
  const step6 = step5 * eventMult;
  const eventDelta = step6 - step5;

  // 7. Weather x Slot footfall + comfort/heat share shift
  const weatherFootfallMult = getWeatherSlotMultiplier(
    input.weather,
    input.mealSlot,
    input.dayOfWeek
  );
  const shareRatioNoCannib = neutralItemShare > 0 ? sharesWithoutCannib / neutralItemShare : 1;
  const step7 = step6 * weatherFootfallMult * shareRatioNoCannib;
  const weatherTempBudgetDelta = step7 - step6;

  // 8. Menu Cannibalization (difference between actualShare and sharesWithoutCannib)
  const cannibDelta = rawDemand - step7;

  const candidates: ShapDriver[] = [];

  // Popularity driver
  if (Math.abs(popDelta) >= 0.3) {
    const label =
      popDelta >= 8
        ? `Blockbuster Popularity (${focusItem.popularityScore.toFixed(1)} vs Slot Mean)`
        : popDelta > 0
          ? `Above-Average Item Popularity (${focusItem.popularityScore.toFixed(1)})`
          : `Lower Item Popularity vs ${activeItemsCount}-Item Slot Mean`;
    candidates.push({
      id: 'popularity',
      feature: 'popularity_vs_slot_mean',
      label,
      plates: Number(popDelta.toFixed(1)),
      category: 'Menu',
    });
  }

  // Day of Week driver
  if (Math.abs(dowDelta) >= 0.3) {
    const label =
      input.dayOfWeek === 'Sunday' || input.dayOfWeek === 'Saturday'
        ? `${input.dayOfWeek} Weekend Campus Drop`
        : input.dayOfWeek === 'Friday'
          ? 'Friday Early-Departure Commuter Dip'
          : `${input.dayOfWeek} Peak Weekday Footfall`;
    candidates.push({
      id: 'dow',
      feature: 'day_of_week',
      label,
      plates: Number(dowDelta.toFixed(1)),
      category: 'Calendar',
    });
  }

  // Academic Phase driver
  if (Math.abs(acadDelta) >= 0.3) {
    const labelMap: Record<AcademicPhase, string> = {
      Regular_Semester: 'Regular Semester Attendance Index',
      Mid_Sem_Exams: 'Mid-Sem Attendance Adjustment',
      End_Sem_Exams: 'End-Sem Attendance Contraction',
      Vacation_Break: 'Vacation Break & Post-Exam Lull',
    };
    candidates.push({
      id: 'academic',
      feature: 'semester_attendance_index',
      label: labelMap[input.academicPhase],
      plates: Number(acadDelta.toFixed(1)),
      category: 'Academic',
    });
  }

  // Exam week slot shift
  if (Math.abs(examDelta) >= 0.3) {
    candidates.push({
      id: 'exam_slot',
      feature: 'exam_week_slot_effect',
      label:
        examDelta > 0
          ? 'Exam Morning Breakfast Resilience'
          : 'Exam Week Lunch/Snacks Study Drop (-18%)',
      plates: Number(examDelta.toFixed(1)),
      category: 'Academic',
    });
  }

  // Holiday or Pre-Holiday Bridge
  if (Math.abs(holidayBridgeDelta) >= 0.3) {
    candidates.push({
      id: 'holiday_bridge',
      feature: input.holidayName !== 'None' ? 'is_holiday' : 'is_bridge_day',
      label:
        input.holidayName !== 'None'
          ? input.holidayName === 'Public Holiday'
            ? 'Public Holiday Campus Closure'
            : `${input.holidayName} Public Holiday Closure`
          : 'Pre-Holiday Travel Exodus (Bridge Day)',
      plates: Number(holidayBridgeDelta.toFixed(1)),
      category: 'Calendar',
    });
  }

  // Event scale
  if (Math.abs(eventDelta) >= 0.3) {
    candidates.push({
      id: 'event',
      feature: 'event_scale',
      label: `${input.eventScale} Campus Event Footfall Surge`,
      plates: Number(eventDelta.toFixed(1)),
      category: 'Event',
    });
  }

  // Weather / Temp / Budget
  if (Math.abs(weatherTempBudgetDelta) >= 0.3) {
    let label = `${input.weather} Weather Interaction`;
    if (
      input.dayOfWeek === 'Friday' &&
      input.weather === 'Heavy Rain' &&
      input.mealSlot === 'Lunch'
    ) {
      label = 'Friday + Heavy Rain Lunch Slump (-32%)';
    } else if (
      (input.weather === 'Heavy Rain' || input.weather === 'Rain') &&
      input.mealSlot === 'Snacks'
    ) {
      label = `${input.weather} Comfort Snacks Boost`;
    } else if (input.weather === 'Heavy Rain' && input.mealSlot === 'Lunch') {
      label = 'Heavy Rain Lunch Footfall Slump (-18%)';
    } else if (input.temperatureC > 31.0 && focusItem.isCooling) {
      label = `Hot Weather (${input.temperatureC.toFixed(1)}°C) Cooling Boost`;
    } else if (input.temperatureC > 31.0 && focusItem.isFried) {
      label = `Hot Weather (${input.temperatureC.toFixed(1)}°C) Fried Item Dip`;
    } else if (dayOfMonth >= 24) {
      label =
        focusItem.priceInr <= 55
          ? 'End-of-Month Student Budget Boost'
          : 'End-of-Month High-Price Pullback';
    }
    candidates.push({
      id: 'weather_temp',
      feature: 'weather_x_slot',
      label,
      plates: Number(weatherTempBudgetDelta.toFixed(1)),
      category: 'Weather',
    });
  }

  // Cannibalization
  if (Math.abs(cannibDelta) >= 0.3) {
    candidates.push({
      id: 'cannibalization',
      feature: 'menu_cannibalization',
      label:
        cannibDelta < 0
          ? `${input.rotatingSpecialInSlot} Special Cannibalization`
          : 'Blockbuster Special Share Capture',
      plates: Number(cannibDelta.toFixed(1)),
      category: 'Menu',
    });
  }

  // Sort by absolute plate impact and return top 5
  const top5 = candidates
    .sort((a, b) => Math.abs(b.plates) - Math.abs(a.plates))
    .slice(0, 5);

  // Guarantee at least 3 rows for clean waterfall visualization even on completely neutral inputs
  if (top5.length < 3) {
    const existingIds = new Set(top5.map((d) => d.id));
    if (!existingIds.has('dow')) {
      top5.push({
        id: 'dow',
        feature: 'day_of_week',
        label: `${input.dayOfWeek} Baseline Rhythm`,
        plates: Number(dowDelta.toFixed(1)),
        category: 'Calendar',
      });
    }
    if (!existingIds.has('weather_temp')) {
      top5.push({
        id: 'weather_temp',
        feature: 'weather_x_slot',
        label: `${input.weather} (${input.temperatureC.toFixed(1)}°C) Baseline`,
        plates: Number(weatherTempBudgetDelta.toFixed(1)),
        category: 'Weather',
      });
    }
    if (!existingIds.has('academic')) {
      top5.push({
        id: 'academic',
        feature: 'semester_attendance_index',
        label: 'Regular Semester Attendance Stability',
        plates: Number(acadDelta.toFixed(1)),
        category: 'Academic',
      });
    }
  }

  return top5.slice(0, 5);
}
