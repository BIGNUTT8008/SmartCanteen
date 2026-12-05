import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  ACADEMIC_PHASES,
  ACADEMIC_PHASE_LABELS,
  EVENT_SCALES,
  MEAL_SLOTS,
  WEATHER_CONDITIONS,
  type AcademicPhase,
  type MealSlot,
  type ScenarioInput,
  getMenuItemByName,
  getSlotItems,
} from '../data/catalog';
import { getDayOfWeekFromDate } from '../mlEngine';

interface ForecastInputDeckProps {
  scenario: ScenarioInput;
  onReset: () => void;
  onUpdateField: <K extends keyof ScenarioInput>(key: K, value: ScenarioInput[K]) => void;
  onMealSlotChange: (slot: MealSlot) => void;
  onSelectMenuItem: (itemName: string) => void;
  onDateChange: (dateStr: string) => void;
  onToggleHoliday: (isHoliday: boolean) => void;
  onPhaseChange: (phase: AcademicPhase) => void;
}

export function ForecastInputDeck({
  scenario,
  onReset,
  onUpdateField,
  onMealSlotChange,
  onSelectMenuItem,
  onDateChange,
  onToggleHoliday,
  onPhaseChange,
}: ForecastInputDeckProps) {
  const dayOfMonth = Number(scenario.date.split('-')[2] ?? 15);
  const isEndOfMonthBudget = Number.isFinite(dayOfMonth) && dayOfMonth >= 24;
  const derivedDayOfWeek = getDayOfWeekFromDate(scenario.date);
  const isHolidayActive = scenario.holidayName !== 'None';
  const selectedItem = getMenuItemByName(scenario.menuItem);

  return (
    <section
      aria-label="Forecast Input Menu"
      className="bg-[#111412] border border-[#242925] rounded-xl p-4 sm:p-5 space-y-4"
    >
      {/* Top Bar: Title + Reset */}
      <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#1F2420]">
        <div className="flex items-center gap-2.5 text-white">
          <SlidersHorizontal className="w-4 h-4 text-[#8FA844] shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight text-white">
            Forecast Input Menu
          </h2>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#2E342F] hover:border-[#728538] bg-transparent hover:bg-[#171B18] text-[11px] font-semibold uppercase tracking-[0.08em] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3 text-[#8FA844]" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Row 1: Structured 4-Column Attribute Menu */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 01. Meal & Menu */}
        <div className="bg-[#171B18] border border-[#242925] rounded-xl p-3.5 space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#A6ABA7]">
            01. Meal &amp; Menu
          </h3>

          <div className="space-y-1.5">
            <span className="block text-[11px] uppercase tracking-[0.08em] text-[#6F7571]">
              Meal Slot
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0A0C0B] border border-[#282E29] rounded-lg">
              {MEAL_SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => onMealSlotChange(slot)}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    scenario.mealSlot === slot
                      ? 'bg-[#728538] text-white font-semibold'
                      : 'text-[#A6ABA7] hover:text-white'
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="sim-item"
                className="text-[11px] uppercase tracking-[0.08em] text-[#6F7571]"
              >
                Menu Item
              </label>
              {selectedItem && (
                <span className="font-mono tabular-nums text-[10px] text-[#A6ABA7]">
                  ₹{selectedItem.priceInr} · {selectedItem.servingWeightGrams}g/plate
                </span>
              )}
            </div>
            <select
              id="sim-item"
              value={scenario.menuItem}
              onChange={(e) => onSelectMenuItem(e.target.value)}
              className="w-full bg-[#0A0C0B] border border-[#282E29] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#728538] focus:ring-1 focus:ring-[#728538]/50"
            >
              {getSlotItems(scenario.mealSlot).map((item) => (
                <option key={item.id} value={item.name}>
                  {item.name} (₹{item.priceInr})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 02. Calendar */}
        <div className="bg-[#171B18] border border-[#242925] rounded-xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#A6ABA7]">
              02. Calendar
            </h3>
            {isEndOfMonthBudget && (
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#E5A924]">
                Month-end budget
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="sim-date"
                className="text-[11px] uppercase tracking-[0.08em] text-[#6F7571]"
              >
                Service Date
              </label>
              <span
                data-testid="derived-dow"
                className="text-[11px] font-medium text-white"
              >
                {derivedDayOfWeek}
              </span>
            </div>
            <input
              id="sim-date"
              type="date"
              value={scenario.date}
              onChange={(e) => onDateChange(e.target.value)}
              className="w-full bg-[#0A0C0B] border border-[#282E29] rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#728538] focus:ring-1 focus:ring-[#728538]/50"
            />
          </div>

          <div className="space-y-1.5">
            <span
              id="holiday-toggle-label"
              className="block text-[11px] uppercase tracking-[0.08em] text-[#6F7571]"
            >
              Holiday
            </span>
            <div
              role="group"
              aria-labelledby="holiday-toggle-label"
              className="grid grid-cols-2 gap-1 p-1 bg-[#0A0C0B] border border-[#282E29] rounded-lg"
            >
              <button
                type="button"
                data-testid="holiday-no-btn"
                aria-pressed={!isHolidayActive}
                onClick={() => onToggleHoliday(false)}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  !isHolidayActive
                    ? 'bg-[#728538] text-white font-semibold'
                    : 'text-[#A6ABA7] hover:text-white'
                }`}
              >
                No
              </button>
              <button
                type="button"
                data-testid="holiday-yes-btn"
                aria-pressed={isHolidayActive}
                onClick={() => onToggleHoliday(true)}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  isHolidayActive
                    ? 'bg-[#D44732]/25 text-[#F6A396] border border-[#D44732]/60 font-semibold'
                    : 'text-[#A6ABA7] hover:text-white border border-transparent'
                }`}
              >
                Yes
              </button>
            </div>
          </div>
        </div>

        {/* 03. Weather */}
        <div className="bg-[#171B18] border border-[#242925] rounded-xl p-3.5 space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#A6ABA7]">
            03. Weather
          </h3>

          <div className="space-y-1.5">
            <span className="block text-[11px] uppercase tracking-[0.08em] text-[#6F7571]">
              Bengaluru Weather
            </span>
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#0A0C0B] border border-[#282E29] rounded-lg">
              {WEATHER_CONDITIONS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onUpdateField('weather', w)}
                  className={`py-1.5 px-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    scenario.weather === w
                      ? 'bg-[#728538] text-white font-semibold'
                      : 'text-[#A6ABA7] hover:text-white'
                  }`}
                >
                  {w === 'Heavy Rain' ? 'Heavy' : w}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 04. Academic & Campus Events */}
        <div className="bg-[#171B18] border border-[#242925] rounded-xl p-3.5 space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#A6ABA7]">
            04. Academic &amp; Events
          </h3>

          <div className="space-y-1.5">
            <label
              htmlFor="sim-phase"
              className="block text-[11px] uppercase tracking-[0.08em] text-[#6F7571]"
            >
              Academic Phase
            </label>
            <select
              id="sim-phase"
              value={scenario.academicPhase}
              onChange={(e) => onPhaseChange(e.target.value as AcademicPhase)}
              className="w-full bg-[#0A0C0B] border border-[#282E29] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#728538] focus:ring-1 focus:ring-[#728538]/50"
            >
              {ACADEMIC_PHASES.map((phase) => (
                <option key={phase} value={phase}>
                  {ACADEMIC_PHASE_LABELS[phase]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] uppercase tracking-[0.08em] text-[#6F7571]">
              Campus Event Scale
            </span>
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#0A0C0B] border border-[#282E29] rounded-lg">
              {EVENT_SCALES.map((scale) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => onUpdateField('eventScale', scale)}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    scenario.eventScale === scale
                      ? 'bg-[#728538] text-white font-semibold'
                      : 'text-[#A6ABA7] hover:text-white'
                  }`}
                >
                  {scale}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
