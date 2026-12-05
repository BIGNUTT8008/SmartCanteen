import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACADEMIC_PHASES,
  ACADEMIC_PHASE_DEFAULT_ATTENDANCE,
  BASE_SLOT_FOOTFALL,
  DEFAULT_AVERAGE_INPUTS,
  MENU_CATALOG,
  SCENARIO_PRESETS,
  getHolidayForDate,
  type ScenarioInput,
} from './data/catalog';
import {
  computeSlotFootfall,
  computeSlotShares,
  forecastScenario,
} from './mlEngine';
import {
  DATASET_COLUMNS,
  generateAcademicYearTimeline,
  generateSyntheticDataset,
  serializeDatasetToCsv,
} from './utils/datasetGenerator';

const BASE_MONDAY_LUNCH: ScenarioInput = {
  date: '2026-03-09',
  dayOfWeek: 'Monday',
  mealSlot: 'Lunch',
  menuItem: 'South Indian Meals',
  rotatingSpecialInSlot: 'Veg Biryani & Raita',
  weather: 'Clear',
  temperatureC: 26.0,
  academicPhase: 'Regular_Semester',
  daysToSemesterEnd: 40,
  semesterAttendanceIndex: 1.0,
  holidayName: 'None',
  isBridgeOrPreHoliday: false,
  eventScale: 'None',
  serviceLevel: 0.8,
};

test('menu catalog contains exact 17 items across 3 slots and exact base footfalls', () => {
  assert.equal(MENU_CATALOG.length, 17);
  assert.equal(BASE_SLOT_FOOTFALL.Breakfast, 240);
  assert.equal(BASE_SLOT_FOOTFALL.Lunch, 420);
  assert.equal(BASE_SLOT_FOOTFALL.Snacks, 300);

  const breakfast = MENU_CATALOG.filter((i) => i.slot === 'Breakfast');
  const lunch = MENU_CATALOG.filter((i) => i.slot === 'Lunch');
  const snacks = MENU_CATALOG.filter((i) => i.slot === 'Snacks');
  assert.equal(breakfast.length, 5);
  assert.equal(lunch.length, 6);
  assert.equal(snacks.length, 6);
});

test('footfall multipliers match domain mechanics: weather x slot, Friday heavy rain, exams, bridge, holiday, events', () => {
  const clearLunch = computeSlotFootfall(BASE_MONDAY_LUNCH);
  const heavyRainMonLunch = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    weather: 'Heavy Rain',
  });
  // Heavy Rain drops Mon Lunch by -18%
  assert.ok(Math.abs(heavyRainMonLunch / clearLunch - 0.82) < 0.01);

  const clearFriLunch = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    dayOfWeek: 'Friday',
  });
  const heavyRainFriLunch = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    dayOfWeek: 'Friday',
    weather: 'Heavy Rain',
  });
  // Friday Heavy Rain Lunch drops by -32% vs Clear Friday Lunch
  assert.ok(Math.abs(heavyRainFriLunch / clearFriLunch - 0.68) < 0.01);

  const clearSnacks = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    mealSlot: 'Snacks',
    weather: 'Clear',
  });
  const heavyRainSnacks = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    mealSlot: 'Snacks',
    weather: 'Heavy Rain',
  });
  // Heavy Rain boosts Snacks by +26%
  assert.ok(Math.abs(heavyRainSnacks / clearSnacks - 1.26) < 0.01);

  const holidayLunch = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    holidayName: 'Deepavali',
  });
  // Holiday drops weekday demand by -78%
  assert.ok(Math.abs(holidayLunch / clearLunch - 0.22) < 0.01);

  const bridgeLunch = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    isBridgeOrPreHoliday: true,
  });
  // Bridge day drops Lunch by -22%
  assert.ok(Math.abs(bridgeLunch / clearLunch - 0.78) < 0.01);

  const largeEventLunch = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    eventScale: 'Large',
  });
  // Large event boosts by +55%
  assert.ok(Math.abs(largeEventLunch / clearLunch - 1.55) < 0.01);
});

test('exam week drops Lunch/Snacks by -18% while Breakfast holds steady (+3%)', () => {
  const regBreakfast = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    mealSlot: 'Breakfast',
    academicPhase: 'Regular_Semester',
    semesterAttendanceIndex: 0.94,
  });
  const midExamBreakfast = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    mealSlot: 'Breakfast',
    academicPhase: 'Mid_Sem_Exams',
    semesterAttendanceIndex: 0.94,
  });
  assert.ok(midExamBreakfast > regBreakfast * 0.99);

  const regLunch = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    mealSlot: 'Lunch',
    academicPhase: 'Regular_Semester',
    semesterAttendanceIndex: 0.94,
  });
  const midExamLunch = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    mealSlot: 'Lunch',
    academicPhase: 'Mid_Sem_Exams',
    semesterAttendanceIndex: 0.94,
  });
  assert.ok(midExamLunch < regLunch * 0.86);
});

test('softmax item shares sum to 1 and capture cannibalization, heat boost, and end-of-month budget shift', () => {
  const sharesWithCannib = computeSlotShares('Lunch', 'Veg Biryani & Raita', {
    weather: 'Clear',
    temperatureC: 26,
    dayOfMonth: 10,
    applyCannibalization: true,
  });
  const sharesWithoutCannib = computeSlotShares('Lunch', 'Veg Biryani & Raita', {
    weather: 'Clear',
    temperatureC: 26,
    dayOfMonth: 10,
    applyCannibalization: false,
  });
  const sum = Array.from(sharesWithCannib.values()).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1.0) < 1e-6);

  const southWith = sharesWithCannib.get('South Indian Meals')!;
  const southWithout = sharesWithoutCannib.get('South Indian Meals')!;
  const relDrop = (southWithout - southWith) / southWithout;
  assert.ok(relDrop >= 0.14 && relDrop <= 0.25, `Expected 15-20% cannibalization, got ${relDrop}`);

  // Hot temperature (>31°C) boosts Curd Rice & Sabzi
  const mildShares = computeSlotShares('Lunch', 'Veg Biryani & Raita', {
    weather: 'Clear',
    temperatureC: 24,
    dayOfMonth: 10,
    applyCannibalization: true,
  });
  const hotShares = computeSlotShares('Lunch', 'Veg Biryani & Raita', {
    weather: 'Clear',
    temperatureC: 34,
    dayOfMonth: 10,
    applyCannibalization: true,
  });
  assert.ok(hotShares.get('Curd Rice & Sabzi')! > mildShares.get('Curd Rice & Sabzi')!);

  // End of month boosts <= ₹55 items and reduces >= ₹90 items
  const midMonth = computeSlotShares('Lunch', 'Veg Biryani & Raita', {
    weather: 'Clear',
    temperatureC: 26,
    dayOfMonth: 10,
    applyCannibalization: true,
  });
  const endMonth = computeSlotShares('Lunch', 'Veg Biryani & Raita', {
    weather: 'Clear',
    temperatureC: 26,
    dayOfMonth: 28,
    applyCannibalization: true,
  });
  assert.ok(endMonth.get('Curd Rice & Sabzi')! > midMonth.get('Curd Rice & Sabzi')!);
  assert.ok(endMonth.get('Veg Biryani & Raita')! < midMonth.get('Veg Biryani & Raita')!);
});

test('forecastScenario produces ordered quantiles, monotonic service level prep, and SHAP top drivers for all presets', () => {
  for (const preset of SCENARIO_PRESETS) {
    const res = forecastScenario(preset.input);
    assert.ok(res.q50 <= res.q75 && res.q75 <= res.q85 && res.q85 <= res.q90);
    assert.ok(res.shapDrivers.length >= 3 && res.shapDrivers.length <= 5);
    const expectedSlotCount = preset.input.mealSlot === 'Breakfast' ? 4 : 5;
    assert.equal(res.slotBreakdown.length, expectedSlotCount);

    const lowSl = forecastScenario({ ...preset.input, serviceLevel: 0.55 });
    const highSl = forecastScenario({ ...preset.input, serviceLevel: 0.92 });
    assert.ok(highSl.recommendedPrepQty >= lowSl.recommendedPrepQty);
  }
});

test('365-day academic lifecycle timeline and 5,110-row 24-column CSV dataset generate deterministically', () => {
  const timeline = generateAcademicYearTimeline();
  assert.equal(timeline.length, 365);
  const holidays = timeline.filter((d) => d.holidayName !== 'None');
  assert.ok(holidays.length >= 8);
  assert.ok(holidays.some((h) => h.holidayName === 'Deepavali'));
  assert.ok(holidays.some((h) => h.holidayName === 'Ugadi'));
  assert.ok(holidays.some((h) => h.holidayName === 'Ganesh Chaturthi'));

  const dataset = generateSyntheticDataset();
  assert.equal(dataset.length, 5110);
  assert.equal(DATASET_COLUMNS.length, 24);

  const csv = serializeDatasetToCsv(dataset.slice(0, 5));
  const lines = csv.split('\n');
  assert.equal(lines.length, 6);
  assert.equal(lines[0].split(',').length, 24);
});

test('getHolidayForDate resolves Karnataka holidays only on actual holiday dates across years', () => {
  assert.equal(getHolidayForDate('2026-01-26'), 'Republic Day');
  assert.equal(getHolidayForDate('2026-09-14'), 'Ganesh Chaturthi');
  assert.equal(getHolidayForDate('2026-11-08'), 'Deepavali');
  assert.equal(getHolidayForDate('2028-08-15'), 'Independence Day');
  assert.equal(getHolidayForDate('2028-10-17'), 'Deepavali');
  assert.equal(getHolidayForDate('2028-09-02'), null);
  assert.equal(getHolidayForDate('2026-08-19'), null);
  assert.equal(getHolidayForDate('2028-01-14'), null);
  assert.equal(getHolidayForDate('2028-01-15'), 'Makara Sankranti');
});

test('forecastScenario derives dayOfWeek automatically from service date', () => {
  const wednesday = forecastScenario({ ...BASE_MONDAY_LUNCH, date: '2026-08-19' }); // Wednesday
  const sunday = forecastScenario({ ...BASE_MONDAY_LUNCH, date: '2026-08-23' }); // Sunday
  assert.ok(sunday.slotFootfall < wednesday.slotFootfall * 0.3);
});

test('academic phases are strictly consolidated to 4 phases across catalog, model, and dataset', () => {
  assert.deepEqual(ACADEMIC_PHASES, [
    'Regular_Semester',
    'Mid_Sem_Exams',
    'End_Sem_Exams',
    'Vacation_Break',
  ]);
  assert.equal(ACADEMIC_PHASE_DEFAULT_ATTENDANCE.Regular_Semester, 1.01);
  assert.equal(ACADEMIC_PHASE_DEFAULT_ATTENDANCE.Vacation_Break, 0.47);

  const allowed = new Set<string>(ACADEMIC_PHASES);
  const timeline = generateAcademicYearTimeline();
  assert.ok(timeline.every((d) => allowed.has(d.academicPhase)));

  const dataset = generateSyntheticDataset();
  assert.ok(dataset.every((r) => allowed.has(r.academic_phase)));

  const regularFootfall = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    academicPhase: 'Regular_Semester',
    semesterAttendanceIndex: ACADEMIC_PHASE_DEFAULT_ATTENDANCE.Regular_Semester,
  });
  const vacationFootfall = computeSlotFootfall({
    ...BASE_MONDAY_LUNCH,
    academicPhase: 'Vacation_Break',
    semesterAttendanceIndex: ACADEMIC_PHASE_DEFAULT_ATTENDANCE.Vacation_Break,
  });
  assert.ok(vacationFootfall < regularFootfall * 0.52);
});

test('forecastScenario defaults removed inputs to exact range averages when omitted', () => {
  assert.equal(DEFAULT_AVERAGE_INPUTS.serviceLevel, 0.725);
  assert.equal(DEFAULT_AVERAGE_INPUTS.temperatureC, 26.25);
  assert.equal(DEFAULT_AVERAGE_INPUTS.semesterAttendanceIndex, 0.74);
  assert.equal(DEFAULT_AVERAGE_INPUTS.daysToSemesterEnd, 45);

  const {
    serviceLevel: _sl,
    temperatureC: _t,
    semesterAttendanceIndex: _a,
    daysToSemesterEnd: _d,
    ...stripped
  } = BASE_MONDAY_LUNCH;
  const fromDefaults = forecastScenario(stripped);
  const explicitAvg = forecastScenario({
    ...stripped,
    serviceLevel: DEFAULT_AVERAGE_INPUTS.serviceLevel,
    temperatureC: DEFAULT_AVERAGE_INPUTS.temperatureC,
    semesterAttendanceIndex: DEFAULT_AVERAGE_INPUTS.semesterAttendanceIndex,
    daysToSemesterEnd: DEFAULT_AVERAGE_INPUTS.daysToSemesterEnd,
  });
  assert.equal(fromDefaults.predictedDemand, explicitAvg.predictedDemand);
  assert.equal(fromDefaults.recommendedPrepQty, explicitAvg.recommendedPrepQty);
  assert.equal(fromDefaults.slotFootfall, explicitAvg.slotFootfall);
});
