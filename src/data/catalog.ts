export type MealSlot = 'Breakfast' | 'Lunch' | 'Snacks';

export type DayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export type WeatherCondition = 'Clear' | 'Cloudy' | 'Rain' | 'Heavy Rain';

export type AcademicPhase =
  | 'Regular_Semester'
  | 'Mid_Sem_Exams'
  | 'End_Sem_Exams'
  | 'Vacation_Break';

export type EventScale = 'None' | 'Small' | 'Medium' | 'Large';

export interface MenuItemSpec {
  id: string;
  name: string;
  slot: MealSlot;
  role: 'Daily Staple' | 'Rotating Special';
  popularityScore: number;
  priceInr: number;
  isHotComfort?: boolean;
  isFried?: boolean;
  isCooling?: boolean;
  isBlockbusterSpecial?: boolean;
  servingWeightGrams: number;
}

export const BASE_SLOT_FOOTFALL: Record<MealSlot, number> = {
  Breakfast: 240,
  Lunch: 420,
  Snacks: 300,
};

export const MENU_CATALOG: MenuItemSpec[] = [
  // Breakfast (3 Daily Staples + 2 Rotating Specials)
  {
    id: 'masala-dosa',
    name: 'Masala Dosa',
    slot: 'Breakfast',
    role: 'Daily Staple',
    popularityScore: 4.7,
    priceInr: 60,
    isHotComfort: true,
    servingWeightGrams: 280,
  },
  {
    id: 'idli-vada',
    name: 'Idli Vada',
    slot: 'Breakfast',
    role: 'Daily Staple',
    popularityScore: 4.1,
    priceInr: 45,
    isCooling: true,
    servingWeightGrams: 260,
  },
  {
    id: 'aloo-paratha',
    name: 'Aloo Paratha',
    slot: 'Breakfast',
    role: 'Daily Staple',
    popularityScore: 4.5,
    priceInr: 55,
    isHotComfort: true,
    isFried: true,
    servingWeightGrams: 290,
  },
  {
    id: 'poha',
    name: 'Poha',
    slot: 'Breakfast',
    role: 'Rotating Special',
    popularityScore: 3.2,
    priceInr: 35,
    servingWeightGrams: 230,
  },
  {
    id: 'upma',
    name: 'Upma',
    slot: 'Breakfast',
    role: 'Rotating Special',
    popularityScore: 2.4,
    priceInr: 30,
    servingWeightGrams: 240,
  },

  // Lunch (4 Daily Staples + 2 Rotating Specials)
  {
    id: 'north-indian-thali',
    name: 'North Indian Thali',
    slot: 'Lunch',
    role: 'Daily Staple',
    popularityScore: 4.3,
    priceInr: 95,
    servingWeightGrams: 460,
  },
  {
    id: 'rajma-chawal',
    name: 'Rajma Chawal',
    slot: 'Lunch',
    role: 'Daily Staple',
    popularityScore: 4.4,
    priceInr: 80,
    isHotComfort: true,
    servingWeightGrams: 420,
  },
  {
    id: 'south-indian-meals',
    name: 'South Indian Meals',
    slot: 'Lunch',
    role: 'Daily Staple',
    popularityScore: 3.9,
    priceInr: 85,
    servingWeightGrams: 480,
  },
  {
    id: 'curd-rice-sabzi',
    name: 'Curd Rice & Sabzi',
    slot: 'Lunch',
    role: 'Daily Staple',
    popularityScore: 2.8,
    priceInr: 50,
    isCooling: true,
    servingWeightGrams: 360,
  },
  {
    id: 'veg-biryani-raita',
    name: 'Veg Biryani & Raita',
    slot: 'Lunch',
    role: 'Rotating Special',
    popularityScore: 4.8,
    priceInr: 110,
    isBlockbusterSpecial: true,
    servingWeightGrams: 440,
  },
  {
    id: 'chole-bhature',
    name: 'Chole Bhature',
    slot: 'Lunch',
    role: 'Rotating Special',
    popularityScore: 4.7,
    priceInr: 90,
    isFried: true,
    isBlockbusterSpecial: true,
    servingWeightGrams: 410,
  },

  // Snacks (4 Daily Staples + 2 Rotating Specials)
  {
    id: 'samosa-chai',
    name: 'Samosa & Chai',
    slot: 'Snacks',
    role: 'Daily Staple',
    popularityScore: 4.6,
    priceInr: 35,
    isHotComfort: true,
    isFried: true,
    servingWeightGrams: 220,
  },
  {
    id: 'maggi-coffee',
    name: 'Maggi & Coffee',
    slot: 'Snacks',
    role: 'Daily Staple',
    popularityScore: 4.8,
    priceInr: 55,
    isHotComfort: true,
    servingWeightGrams: 260,
  },
  {
    id: 'veg-puff',
    name: 'Veg Puff',
    slot: 'Snacks',
    role: 'Daily Staple',
    popularityScore: 3.6,
    priceInr: 30,
    isFried: true,
    servingWeightGrams: 160,
  },
  {
    id: 'biscuits-tea',
    name: 'Biscuits & Tea',
    slot: 'Snacks',
    role: 'Daily Staple',
    popularityScore: 2.5,
    priceInr: 25,
    servingWeightGrams: 170,
  },
  {
    id: 'bread-pakora',
    name: 'Bread Pakora',
    slot: 'Snacks',
    role: 'Rotating Special',
    popularityScore: 4.1,
    priceInr: 40,
    isHotComfort: true,
    isFried: true,
    servingWeightGrams: 210,
  },
  {
    id: 'paneer-roll',
    name: 'Paneer Roll',
    slot: 'Snacks',
    role: 'Rotating Special',
    popularityScore: 4.5,
    priceInr: 70,
    servingWeightGrams: 250,
  },
];

export const MEAL_SLOTS: MealSlot[] = ['Breakfast', 'Lunch', 'Snacks'];

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const WEATHER_CONDITIONS: WeatherCondition[] = [
  'Clear',
  'Cloudy',
  'Rain',
  'Heavy Rain',
];

export const ACADEMIC_PHASES: AcademicPhase[] = [
  'Regular_Semester',
  'Mid_Sem_Exams',
  'End_Sem_Exams',
  'Vacation_Break',
];

export const ACADEMIC_PHASE_LABELS: Record<AcademicPhase, string> = {
  Regular_Semester: 'Regular Semester',
  Mid_Sem_Exams: 'Mid-Sem Exams',
  End_Sem_Exams: 'End-Sem Exams',
  Vacation_Break: 'Vacation Break',
};

export const ACADEMIC_PHASE_DEFAULT_ATTENDANCE: Record<AcademicPhase, number> = {
  Regular_Semester: 1.01,
  Mid_Sem_Exams: 0.94,
  End_Sem_Exams: 0.85,
  Vacation_Break: 0.47,
};

/**
 * Average default values used automatically in predictions for inputs removed from the manual menu:
 * - serviceLevel: average of 50%–95% range (72.5%)
 * - temperatureC: average of 17.5°C–35.0°C range (26.25°C)
 * - semesterAttendanceIndex: average of 0.38x–1.10x range (0.74x)
 */
export const DEFAULT_AVERAGE_INPUTS = {
  serviceLevel: 0.725,
  temperatureC: 26.25,
  semesterAttendanceIndex: 0.74,
  daysToSemesterEnd: 45,
} as const;

export const EVENT_SCALES: EventScale[] = ['None', 'Small', 'Medium', 'Large'];

export const KARNATAKA_HOLIDAYS = [
  'None',
  'Makara Sankranti',
  'Republic Day',
  'Ugadi',
  'Good Friday',
  'Independence Day',
  'Ganesh Chaturthi',
  'Gandhi Jayanti',
  'Dussehra',
  'Kannada Rajyotsava',
  'Deepavali',
  'Christmas',
] as const;

export type HolidayName = (typeof KARNATAKA_HOLIDAYS)[number];

const FIXED_ANNUAL_HOLIDAYS: Record<string, Exclude<HolidayName, 'None'>> = {
  '01-26': 'Republic Day',
  '08-15': 'Independence Day',
  '10-02': 'Gandhi Jayanti',
  '11-01': 'Kannada Rajyotsava',
  '12-25': 'Christmas',
};

const EXACT_HOLIDAY_DATES: Record<string, Exclude<HolidayName, 'None'>> = {
  // 2024
  '2024-01-15': 'Makara Sankranti',
  '2024-03-29': 'Good Friday',
  '2024-04-09': 'Ugadi',
  '2024-09-07': 'Ganesh Chaturthi',
  '2024-10-12': 'Dussehra',
  '2024-10-31': 'Deepavali',
  // 2025
  '2025-01-14': 'Makara Sankranti',
  '2025-03-30': 'Ugadi',
  '2025-04-18': 'Good Friday',
  '2025-08-27': 'Ganesh Chaturthi',
  '2025-10-20': 'Deepavali',
  // 2026
  '2026-01-14': 'Makara Sankranti',
  '2026-03-19': 'Ugadi',
  '2026-04-03': 'Good Friday',
  '2026-09-14': 'Ganesh Chaturthi',
  '2026-10-20': 'Dussehra',
  '2026-11-08': 'Deepavali',
  // 2027
  '2027-01-15': 'Makara Sankranti',
  '2027-03-26': 'Good Friday',
  '2027-04-07': 'Ugadi',
  '2027-09-04': 'Ganesh Chaturthi',
  '2027-10-10': 'Dussehra',
  '2027-10-29': 'Deepavali',
  // 2028
  '2028-01-15': 'Makara Sankranti',
  '2028-03-27': 'Ugadi',
  '2028-04-14': 'Good Friday',
  '2028-08-23': 'Ganesh Chaturthi',
  '2028-09-28': 'Dussehra',
  '2028-10-17': 'Deepavali',
  // 2029
  '2029-01-14': 'Makara Sankranti',
  '2029-03-16': 'Ugadi',
  '2029-03-30': 'Good Friday',
  '2029-09-11': 'Ganesh Chaturthi',
  '2029-10-17': 'Dussehra',
  '2029-11-05': 'Deepavali',
  // 2030
  '2030-01-14': 'Makara Sankranti',
  '2030-04-03': 'Ugadi',
  '2030-04-19': 'Good Friday',
  '2030-09-01': 'Ganesh Chaturthi',
  '2030-10-06': 'Dussehra',
  '2030-10-26': 'Deepavali',
};

/**
 * Returns the Karnataka public holiday occurring on an ISO YYYY-MM-DD date,
 * or null when no holiday takes place on that date.
 */
export function getHolidayForDate(isoDate: string): Exclude<HolidayName, 'None'> | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  if (EXACT_HOLIDAY_DATES[isoDate]) {
    return EXACT_HOLIDAY_DATES[isoDate];
  }
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const monthDay = `${monthStr}-${dayStr}`;
  if (FIXED_ANNUAL_HOLIDAYS[monthDay]) {
    return FIXED_ANNUAL_HOLIDAYS[monthDay];
  }
  const year = Number(yearStr);
  if ((year < 2024 || year > 2030) && monthDay === '01-14') {
    return 'Makara Sankranti';
  }
  return null;
}

export interface ScenarioInput {
  date: string;
  dayOfWeek: DayOfWeek;
  mealSlot: MealSlot;
  menuItem: string;
  rotatingSpecialInSlot: string;
  weather: WeatherCondition;
  temperatureC: number;
  academicPhase: AcademicPhase;
  daysToSemesterEnd: number;
  semesterAttendanceIndex: number;
  holidayName: string;
  isBridgeOrPreHoliday: boolean;
  eventScale: EventScale;
  serviceLevel: number;
}

export interface ScenarioPreset {
  id: string;
  name: string;
  shortTag: string;
  description: string;
  input: ScenarioInput;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'rainy-wed-snacks',
    name: 'Rainy Wednesday Snacks Surge',
    shortTag: 'Monsoon Surge',
    description: 'Heavy Bengaluru evening rain spikes hot comfort snacks demand.',
    input: {
      date: '2026-08-19',
      dayOfWeek: 'Wednesday',
      mealSlot: 'Snacks',
      menuItem: 'Maggi & Coffee',
      rotatingSpecialInSlot: 'Bread Pakora',
      weather: 'Heavy Rain',
      temperatureC: 21.5,
      academicPhase: 'Regular_Semester',
      daysToSemesterEnd: 42,
      semesterAttendanceIndex: 1.02,
      holidayName: 'None',
      isBridgeOrPreHoliday: false,
      eventScale: 'None',
      serviceLevel: 0.8,
    },
  },
  {
    id: 'clear-mon-biryani',
    name: 'Clear Monday Biryani Blockbuster',
    shortTag: 'Cannibalization',
    description: 'Peak Monday lunch with Veg Biryani cannibalizing South Indian Meals.',
    input: {
      date: '2026-02-09',
      dayOfWeek: 'Monday',
      mealSlot: 'Lunch',
      menuItem: 'Veg Biryani & Raita',
      rotatingSpecialInSlot: 'Veg Biryani & Raita',
      weather: 'Clear',
      temperatureC: 27.5,
      academicPhase: 'Regular_Semester',
      daysToSemesterEnd: 54,
      semesterAttendanceIndex: 1.05,
      holidayName: 'None',
      isBridgeOrPreHoliday: false,
      eventScale: 'Small',
      serviceLevel: 0.8,
    },
  },
  {
    id: 'heavy-rain-fri-lunch',
    name: 'Heavy Rain Friday Lunch Slump',
    shortTag: 'Compound Slump',
    description: 'Friday early departures compounded by heavy rain cut lunch demand.',
    input: {
      date: '2026-09-11',
      dayOfWeek: 'Friday',
      mealSlot: 'Lunch',
      menuItem: 'South Indian Meals',
      rotatingSpecialInSlot: 'Chole Bhature',
      weather: 'Heavy Rain',
      temperatureC: 22.0,
      academicPhase: 'Regular_Semester',
      daysToSemesterEnd: 35,
      semesterAttendanceIndex: 0.98,
      holidayName: 'None',
      isBridgeOrPreHoliday: false,
      eventScale: 'None',
      serviceLevel: 0.8,
    },
  },
  {
    id: 'pre-deepavali-bridge',
    name: 'Pre-Deepavali Travel Bridge Day',
    shortTag: 'Travel Exodus',
    description: 'Hostel & day-scholar exodus ahead of Deepavali long weekend.',
    input: {
      date: '2026-11-06',
      dayOfWeek: 'Friday',
      mealSlot: 'Lunch',
      menuItem: 'North Indian Thali',
      rotatingSpecialInSlot: 'Veg Biryani & Raita',
      weather: 'Clear',
      temperatureC: 26.0,
      academicPhase: 'Regular_Semester',
      daysToSemesterEnd: 18,
      semesterAttendanceIndex: 0.88,
      holidayName: 'None',
      isBridgeOrPreHoliday: true,
      eventScale: 'None',
      serviceLevel: 0.75,
    },
  },
  {
    id: 'end-sem-transition',
    name: 'End-Sem Exam Transition',
    shortTag: 'Exam Shift',
    description: 'Breakfast holds steady for morning papers while lunch & snacks drop.',
    input: {
      date: '2026-05-14',
      dayOfWeek: 'Thursday',
      mealSlot: 'Breakfast',
      menuItem: 'Masala Dosa',
      rotatingSpecialInSlot: 'Poha',
      weather: 'Clear',
      temperatureC: 32.5,
      academicPhase: 'End_Sem_Exams',
      daysToSemesterEnd: 7,
      semesterAttendanceIndex: 0.84,
      holidayName: 'None',
      isBridgeOrPreHoliday: false,
      eventScale: 'None',
      serviceLevel: 0.8,
    },
  },
];

// Verified Year-2 Out-of-Sample Benchmarks (5,110 item-slot rows)
export interface ModelBenchmark {
  model: string;
  tier: string;
  mae: number;
  rmse: number;
  r2: number;
  maeReductionVsBaselineB: string;
  isWinner?: boolean;
}

export const YEAR2_MODEL_BENCHMARKS: ModelBenchmark[] = [
  {
    model: 'Baseline A — Manager Heuristic',
    tier: 'Rule of Thumb (+10% buffer)',
    mae: 20.26,
    rmse: 27.96,
    r2: 0.3401,
    maeReductionVsBaselineB: '-7.1%',
  },
  {
    model: 'Baseline B — 7-Day Moving Avg',
    tier: 'Time-Series Baseline',
    mae: 18.91,
    rmse: 25.82,
    r2: 0.4373,
    maeReductionVsBaselineB: '0.0% (Ref)',
  },
  {
    model: 'XGBoost Regressor',
    tier: 'Gradient Boosted Trees',
    mae: 4.68,
    rmse: 6.85,
    r2: 0.9603,
    maeReductionVsBaselineB: '-75.3%',
  },
  {
    model: 'LightGBM Quantile (Winner)',
    tier: 'Multi-Quantile GBDT',
    mae: 4.64,
    rmse: 6.78,
    r2: 0.9612,
    maeReductionVsBaselineB: '-75.5%',
    isWinner: true,
  },
];

export interface PolicyImpactMetric {
  policy: string;
  shortLabel: string;
  wastePlates: number;
  wasteReductionPct: number;
  foodSavedKg: number;
  rupeesSaved: number;
  fillRatePct: number;
  recommended?: boolean;
}

export const YEAR2_POLICY_IMPACTS: PolicyImpactMetric[] = [
  {
    policy: 'Manager Heuristic',
    shortLabel: 'Manager Baseline',
    wastePlates: 73654,
    wasteReductionPct: 0,
    foodSavedKg: 0,
    rupeesSaved: 0,
    fillRatePct: 89.4,
  },
  {
    policy: 'ML Quantile @ 50%',
    shortLabel: 'ML q50',
    wastePlates: 11833,
    wasteReductionPct: -83.9,
    foodSavedKg: 21637,
    rupeesSaved: 788040,
    fillRatePct: 95.8,
  },
  {
    policy: 'ML Quantile @ 75%',
    shortLabel: 'ML q75',
    wastePlates: 17848,
    wasteReductionPct: -75.8,
    foodSavedKg: 19532,
    rupeesSaved: 711173,
    fillRatePct: 97.8,
    recommended: true,
  },
  {
    policy: 'ML Quantile @ 85%',
    shortLabel: 'ML q85',
    wastePlates: 21546,
    wasteReductionPct: -70.7,
    foodSavedKg: 18238,
    rupeesSaved: 663832,
    fillRatePct: 98.5,
  },
];

export interface GlobalShapFeature {
  feature: string;
  label: string;
  meanAbsShap: number;
  group: 'Calendar' | 'History' | 'Academic' | 'Menu' | 'Context';
}

export const GLOBAL_TOP_10_SHAP: GlobalShapFeature[] = [
  { feature: 'day_of_week', label: 'Day of Week', meanAbsShap: 13.08, group: 'Calendar' },
  { feature: 'same_dow_rolling_4_mean', label: 'Same-DOW 4-Wk Mean', meanAbsShap: 7.62, group: 'History' },
  { feature: 'semester_attendance_index', label: 'Semester Attendance Index', meanAbsShap: 6.96, group: 'Academic' },
  { feature: 'popularity_vs_slot_mean', label: 'Popularity vs Slot Mean', meanAbsShap: 5.57, group: 'Menu' },
  { feature: 'menu_popularity_score', label: 'Menu Popularity Score', meanAbsShap: 4.12, group: 'Menu' },
  { feature: 'is_holiday', label: 'Public Holiday Flag', meanAbsShap: 3.95, group: 'Calendar' },
  { feature: 'meal_slot', label: 'Meal Slot', meanAbsShap: 3.43, group: 'Context' },
  { feature: 'rolling_7_mean', label: '7-Day Rolling Mean', meanAbsShap: 2.49, group: 'History' },
  { feature: 'weather', label: 'Weather Condition', meanAbsShap: 2.12, group: 'Context' },
  { feature: 'event_scale', label: 'Campus Event Scale', meanAbsShap: 1.84, group: 'Context' },
];

export function getSlotItems(slot: MealSlot): MenuItemSpec[] {
  return MENU_CATALOG.filter((item) => item.slot === slot);
}

export function getSlotStaples(slot: MealSlot): MenuItemSpec[] {
  return MENU_CATALOG.filter((item) => item.slot === slot && item.role === 'Daily Staple');
}

export function getSlotSpecials(slot: MealSlot): MenuItemSpec[] {
  return MENU_CATALOG.filter((item) => item.slot === slot && item.role === 'Rotating Special');
}

export function getMenuItemByName(name: string): MenuItemSpec | undefined {
  return MENU_CATALOG.find((item) => item.name === name);
}
