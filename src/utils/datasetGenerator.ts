import {
  type AcademicPhase,
  type DayOfWeek,
  type EventScale,
  type MealSlot,
  type WeatherCondition,
  MEAL_SLOTS,
  getHolidayForDate,
  getSlotSpecials,
  getSlotStaples,
} from '../data/catalog';
import { computeSlotFootfall, forecastScenario, getDayOfWeekFromDate } from '../mlEngine';

export interface DailyTimelinePoint {
  dayIndex: number;
  date: string;
  monthLabel: string;
  dayOfWeek: DayOfWeek;
  academicPhase: AcademicPhase;
  daysToSemesterEnd: number;
  semesterAttendanceIndex: number;
  holidayName: string;
  isBridgeOrPreHoliday: boolean;
  weather: WeatherCondition;
  temperatureC: number;
  eventScale: EventScale;
  totalDailyFootfall: number;
  breakfastFootfall: number;
  lunchFootfall: number;
  snacksFootfall: number;
}

export interface CanteenDatasetRow {
  date: string;
  day_of_week: DayOfWeek;
  is_weekend: number;
  meal_slot: MealSlot;
  menu_item: string;
  item_role: string;
  rotating_special_in_slot: string;
  menu_popularity_score: number;
  popularity_vs_slot_mean: number;
  price_inr: number;
  weather: WeatherCondition;
  temperature_c: number;
  academic_phase: AcademicPhase;
  days_to_semester_end: number;
  semester_attendance_index: number;
  is_holiday: number;
  holiday_name: string;
  is_bridge_or_pre_holiday: number;
  event_scale: EventScale;
  rolling_7_mean: number;
  same_dow_rolling_4_mean: number;
  slot_footfall_est: number;
  true_uncensored_demand: number;
  recommended_prep_q80: number;
}

export const DATASET_COLUMNS: Array<keyof CanteenDatasetRow> = [
  'date',
  'day_of_week',
  'is_weekend',
  'meal_slot',
  'menu_item',
  'item_role',
  'rotating_special_in_slot',
  'menu_popularity_score',
  'popularity_vs_slot_mean',
  'price_inr',
  'weather',
  'temperature_c',
  'academic_phase',
  'days_to_semester_end',
  'semester_attendance_index',
  'is_holiday',
  'holiday_name',
  'is_bridge_or_pre_holiday',
  'event_scale',
  'rolling_7_mean',
  'same_dow_rolling_4_mean',
  'slot_footfall_est',
  'true_uncensored_demand',
  'recommended_prep_q80',
];

const BRIDGE_DATES_2026 = new Set([
  '2026-01-13',
  '2026-01-15',
  '2026-03-18',
  '2026-03-20',
  '2026-04-02',
  '2026-08-14',
  '2026-09-11',
  '2026-10-19',
  '2026-10-21',
  '2026-11-06',
  '2026-11-07',
  '2026-12-24',
]);

// Deterministic PRNG (Mulberry32) so timeline & CSV are 100% reproducible
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function formatDateFromDayOfYear(year: number, dayIndex: number): { iso: string; monthLabel: string; month: number } {
  const dt = new Date(Date.UTC(year, 0, 1 + dayIndex));
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const d = dt.getUTCDate();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return {
    iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    monthLabel: `${monthNames[m - 1]} ${String(d).padStart(2, '0')}`,
    month: m,
  };
}

/**
 * Models a realistic Bengaluru engineering college 2-semester academic calendar over 365 days:
 * Even Semester: Jan 5 – May 24 | Summer Vacation: May 25 – Jul 19
 * Odd Semester: Jul 20 – Dec 13 | Winter Vacation: Dec 14 – Dec 31
 */
function getAcademicPhaseForDay(dayIndex: number): {
  phase: AcademicPhase;
  daysToSemesterEnd: number;
  baseAttendance: number;
} {
  // Jan 1 - Jan 4: Winter break tail
  if (dayIndex < 4) {
    return { phase: 'Vacation_Break', daysToSemesterEnd: 0, baseAttendance: 0.43 + dayIndex * 0.03 };
  }
  // Even Semester (day 4 to day 143 -> Jan 5 to May 24)
  if (dayIndex <= 21) {
    const p = (dayIndex - 4) / 17;
    return {
      phase: 'Regular_Semester',
      daysToSemesterEnd: Math.min(60, 143 - dayIndex),
      baseAttendance: 0.94 + 0.14 * Math.sin(p * Math.PI * 0.7),
    };
  }
  if (dayIndex <= 67) {
    const p = (dayIndex - 22) / 45;
    return {
      phase: 'Regular_Semester',
      daysToSemesterEnd: Math.min(60, 143 - dayIndex),
      baseAttendance: 1.03 - 0.04 * p,
    };
  }
  if (dayIndex <= 77) {
    return {
      phase: 'Mid_Sem_Exams',
      daysToSemesterEnd: Math.min(60, 143 - dayIndex),
      baseAttendance: 0.95 - ((dayIndex - 68) / 10) * 0.03,
    };
  }
  if (dayIndex <= 118) {
    const p = (dayIndex - 78) / 40;
    return {
      phase: 'Regular_Semester',
      daysToSemesterEnd: Math.min(60, 143 - dayIndex),
      baseAttendance: 0.99 - 0.06 * p,
    };
  }
  if (dayIndex <= 133) {
    const p = (dayIndex - 119) / 14;
    return {
      phase: 'End_Sem_Exams',
      daysToSemesterEnd: Math.max(0, 134 - dayIndex),
      baseAttendance: 0.89 - 0.08 * p,
    };
  }
  if (dayIndex <= 145) {
    const p = (dayIndex - 134) / 11;
    return {
      phase: 'Vacation_Break',
      daysToSemesterEnd: 0,
      baseAttendance: 0.72 - 0.24 * p,
    };
  }
  // Summer Vacation (day 146 to day 199 -> May 26 to Jul 19)
  if (dayIndex <= 199) {
    const midDist = Math.abs(dayIndex - 173) / 27;
    return {
      phase: 'Vacation_Break',
      daysToSemesterEnd: 0,
      baseAttendance: 0.39 + 0.07 * midDist,
    };
  }
  // Odd Semester (day 200 to day 347 -> Jul 20 to Dec 14)
  if (dayIndex <= 218) {
    const p = (dayIndex - 200) / 18;
    return {
      phase: 'Regular_Semester',
      daysToSemesterEnd: Math.min(60, 345 - dayIndex),
      baseAttendance: 0.96 + 0.12 * Math.sin(p * Math.PI * 0.75),
    };
  }
  if (dayIndex <= 264) {
    const p = (dayIndex - 219) / 45;
    return {
      phase: 'Regular_Semester',
      daysToSemesterEnd: Math.min(60, 345 - dayIndex),
      baseAttendance: 1.04 - 0.05 * p,
    };
  }
  if (dayIndex <= 274) {
    return {
      phase: 'Mid_Sem_Exams',
      daysToSemesterEnd: Math.min(60, 345 - dayIndex),
      baseAttendance: 0.94 - ((dayIndex - 265) / 10) * 0.02,
    };
  }
  if (dayIndex <= 318) {
    const p = (dayIndex - 275) / 43;
    return {
      phase: 'Regular_Semester',
      daysToSemesterEnd: Math.min(60, 345 - dayIndex),
      baseAttendance: 0.98 - 0.07 * p,
    };
  }
  if (dayIndex <= 334) {
    const p = (dayIndex - 319) / 15;
    return {
      phase: 'End_Sem_Exams',
      daysToSemesterEnd: Math.max(0, 335 - dayIndex),
      baseAttendance: 0.88 - 0.09 * p,
    };
  }
  if (dayIndex <= 346) {
    const p = (dayIndex - 335) / 11;
    return {
      phase: 'Vacation_Break',
      daysToSemesterEnd: 0,
      baseAttendance: 0.69 - 0.22 * p,
    };
  }
  return {
    phase: 'Vacation_Break',
    daysToSemesterEnd: 0,
    baseAttendance: 0.4,
  };
}

function generateBengaluruWeather(month: number, rand: () => number): {
  weather: WeatherCondition;
  temperatureC: number;
} {
  // Bengaluru seasons: Cool dry (Dec-Feb), Hot summer (Mar-May), SW Monsoon (Jun-Sep), NE Monsoon (Oct-Nov)
  let baseTemp = 26;
  let rainProb = 0.1;
  let heavyRainProb = 0.03;
  let cloudyProb = 0.2;

  if (month === 1 || month === 2 || month === 12) {
    baseTemp = 23.5;
    rainProb = 0.04;
    heavyRainProb = 0.01;
    cloudyProb = 0.18;
  } else if (month >= 3 && month <= 5) {
    baseTemp = 31.5;
    rainProb = 0.14;
    heavyRainProb = 0.05;
    cloudyProb = 0.22;
  } else if (month >= 6 && month <= 9) {
    baseTemp = 24.0;
    rainProb = 0.34;
    heavyRainProb = 0.18;
    cloudyProb = 0.28;
  } else {
    baseTemp = 25.0;
    rainProb = 0.28;
    heavyRainProb = 0.13;
    cloudyProb = 0.26;
  }

  const r = rand();
  let weather: WeatherCondition = 'Clear';
  if (r < heavyRainProb) weather = 'Heavy Rain';
  else if (r < heavyRainProb + rainProb) weather = 'Rain';
  else if (r < heavyRainProb + rainProb + cloudyProb) weather = 'Cloudy';

  const tempOffset =
    weather === 'Heavy Rain' ? -3.0 : weather === 'Rain' ? -1.8 : weather === 'Cloudy' ? -0.8 : 0.9;
  const temperatureC = Number(
    Math.min(35.0, Math.max(17.5, baseTemp + tempOffset + (rand() - 0.5) * 3.4)).toFixed(1)
  );
  return { weather, temperatureC };
}

let cachedTimeline: DailyTimelinePoint[] | null = null;

export function generateAcademicYearTimeline(): DailyTimelinePoint[] {
  if (cachedTimeline) return cachedTimeline;
  const rand = mulberry32(20260419);
  const points: DailyTimelinePoint[] = [];

  for (let i = 0; i < 365; i++) {
    const { iso, monthLabel, month } = formatDateFromDayOfYear(2026, i);
    const dayOfWeek = getDayOfWeekFromDate(iso);
    const { phase, daysToSemesterEnd, baseAttendance } = getAcademicPhaseForDay(i);
    const holidayName = getHolidayForDate(iso) ?? 'None';
    const isBridgeOrPreHoliday = BRIDGE_DATES_2026.has(iso);
    const { weather, temperatureC } = generateBengaluruWeather(month, rand);

    // Occasional campus events during active semesters
    let eventScale: EventScale = 'None';
    if (
      phase === 'Regular_Semester' &&
      holidayName === 'None' &&
      dayOfWeek !== 'Sunday'
    ) {
      const er = rand();
      if (i === 52 || i === 53 || i === 288 || i === 289) {
        eventScale = 'Large'; // Annual tech fest & cultural fest
      } else if (er < 0.04) {
        eventScale = 'Medium';
      } else if (er < 0.11) {
        eventScale = 'Small';
      }
    }

    const noise = (rand() - 0.5) * 0.03;
    const semesterAttendanceIndex = Number(
      Math.min(1.1, Math.max(0.38, baseAttendance + noise)).toFixed(2)
    );

    const common = {
      dayOfWeek,
      academicPhase: phase,
      semesterAttendanceIndex,
      daysToSemesterEnd,
      holidayName,
      isBridgeOrPreHoliday,
      weather,
      eventScale,
    };

    const breakfastFootfall = Math.round(computeSlotFootfall({ ...common, mealSlot: 'Breakfast' }));
    const lunchFootfall = Math.round(computeSlotFootfall({ ...common, mealSlot: 'Lunch' }));
    const snacksFootfall = Math.round(computeSlotFootfall({ ...common, mealSlot: 'Snacks' }));

    points.push({
      dayIndex: i,
      date: iso,
      monthLabel,
      dayOfWeek,
      academicPhase: phase,
      daysToSemesterEnd,
      semesterAttendanceIndex,
      holidayName,
      isBridgeOrPreHoliday,
      weather,
      temperatureC,
      eventScale,
      breakfastFootfall,
      lunchFootfall,
      snacksFootfall,
      totalDailyFootfall: breakfastFootfall + lunchFootfall + snacksFootfall,
    });
  }

  cachedTimeline = points;
  return points;
}

let cachedFullDataset: CanteenDatasetRow[] | null = null;

/**
 * Generates the complete 5,110-row (365 days x 14 active item-slots/day), 24-column
 * debiased dataset (`canteen_meal_history.csv`).
 */
export function generateSyntheticDataset(): CanteenDatasetRow[] {
  if (cachedFullDataset) return cachedFullDataset;
  const timeline = generateAcademicYearTimeline();
  const rand = mulberry32(8842109);
  const rows: CanteenDatasetRow[] = [];

  // Rolling history trackers per menu item
  const itemHistory = new Map<string, number[]>();
  const itemDowHistory = new Map<string, number[]>();

  for (const day of timeline) {
    const isWeekend = day.dayOfWeek === 'Saturday' || day.dayOfWeek === 'Sunday' ? 1 : 0;

    for (const slot of MEAL_SLOTS) {
      const specials = getSlotSpecials(slot);
      const staples = getSlotStaples(slot);
      // Alternate rotating specials cleanly by dayIndex + slot offset
      const specialIdx = (day.dayIndex + (slot === 'Lunch' ? 1 : 0)) % specials.length;
      const activeSpecial = specials[specialIdx];
      const activeItems = [...staples, activeSpecial];
      const slotMeanPop =
        activeItems.reduce((sum, item) => sum + item.popularityScore, 0) / activeItems.length;

      // Run one slot forecast for the first item to get simultaneous breakdown for all items in the slot
      const result = forecastScenario({
        date: day.date,
        dayOfWeek: day.dayOfWeek,
        mealSlot: slot,
        menuItem: activeItems[0].name,
        rotatingSpecialInSlot: activeSpecial.name,
        weather: day.weather,
        temperatureC: day.temperatureC,
        academicPhase: day.academicPhase,
        daysToSemesterEnd: day.daysToSemesterEnd,
        semesterAttendanceIndex: day.semesterAttendanceIndex,
        holidayName: day.holidayName,
        isBridgeOrPreHoliday: day.isBridgeOrPreHoliday,
        eventScale: day.eventScale,
        serviceLevel: 0.8,
      });

      for (const entry of result.slotBreakdown) {
        const key = entry.item.name;
        const dowKey = `${entry.item.name}__${day.dayOfWeek}`;

        const prev7 = itemHistory.get(key) ?? [];
        const prev4Dow = itemDowHistory.get(dowKey) ?? [];

        // Small realistic Gaussian-like demand noise around predictedDemand
        const jitter = (rand() + rand() - 1) * Math.max(1.5, entry.predictedDemand * 0.06);
        const trueDemand = Math.max(1, Math.round(entry.predictedDemand + jitter));

        const rolling7Mean =
          prev7.length > 0
            ? Number((prev7.reduce((a, b) => a + b, 0) / prev7.length).toFixed(1))
            : entry.predictedDemand;
        const sameDowMean =
          prev4Dow.length > 0
            ? Number((prev4Dow.reduce((a, b) => a + b, 0) / prev4Dow.length).toFixed(1))
            : entry.predictedDemand;

        rows.push({
          date: day.date,
          day_of_week: day.dayOfWeek,
          is_weekend: isWeekend,
          meal_slot: slot,
          menu_item: entry.item.name,
          item_role: entry.item.role,
          rotating_special_in_slot: activeSpecial.name,
          menu_popularity_score: entry.item.popularityScore,
          popularity_vs_slot_mean: Number((entry.item.popularityScore - slotMeanPop).toFixed(2)),
          price_inr: entry.item.priceInr,
          weather: day.weather,
          temperature_c: day.temperatureC,
          academic_phase: day.academicPhase,
          days_to_semester_end: day.daysToSemesterEnd,
          semester_attendance_index: day.semesterAttendanceIndex,
          is_holiday: day.holidayName !== 'None' ? 1 : 0,
          holiday_name: day.holidayName,
          is_bridge_or_pre_holiday: day.isBridgeOrPreHoliday ? 1 : 0,
          event_scale: day.eventScale,
          rolling_7_mean: rolling7Mean,
          same_dow_rolling_4_mean: sameDowMean,
          slot_footfall_est: result.slotFootfall,
          true_uncensored_demand: trueDemand,
          recommended_prep_q80: entry.recommendedPrepQty,
        });

        const next7 = [...prev7.slice(-6), trueDemand];
        itemHistory.set(key, next7);
        const next4Dow = [...prev4Dow.slice(-3), trueDemand];
        itemDowHistory.set(dowKey, next4Dow);
      }
    }
  }

  cachedFullDataset = rows;
  return rows;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializeDatasetToCsv(rows: CanteenDatasetRow[]): string {
  const header = DATASET_COLUMNS.join(',');
  const lines = rows.map((row) =>
    DATASET_COLUMNS.map((col) => escapeCsvCell(row[col])).join(',')
  );
  return [header, ...lines].join('\n');
}
