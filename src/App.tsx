import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { SCENARIO_PRESETS, type ScenarioInput } from './data/catalog';
import { SimulatorTab } from './components/SimulatorTab';
import { AcademicLifecycleTab } from './components/AcademicLifecycleTab';
import { type DailyTimelinePoint } from './utils/datasetGenerator';

type ActiveTab = 'forecaster' | 'calendar';

const NAV_TABS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'forecaster', label: 'Demand Forecaster' },
  { id: 'calendar', label: 'Campus Calendar' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('forecaster');
  const [scenario, setScenario] = useState<ScenarioInput>(
    SCENARIO_PRESETS[0].input
  );

  const handleChangeScenario = (next: ScenarioInput) => {
    setScenario(next);
  };

  const handleLoadDayInForecaster = (day: DailyTimelinePoint) => {
    setScenario((prev) => ({
      ...prev,
      date: day.date,
      dayOfWeek: day.dayOfWeek,
      academicPhase: day.academicPhase,
      daysToSemesterEnd: day.daysToSemesterEnd,
      semesterAttendanceIndex: day.semesterAttendanceIndex,
      holidayName: day.holidayName,
      isBridgeOrPreHoliday: day.isBridgeOrPreHoliday,
      weather: day.weather,
      temperatureC: day.temperatureC,
      eventScale: day.eventScale,
      mealSlot: 'Lunch',
      rotatingSpecialInSlot: 'Veg Biryani & Raita',
      menuItem: 'North Indian Thali',
    }));
    setActiveTab('forecaster');
  };

  const handleResetToDefault = () => {
    setScenario({ ...SCENARIO_PRESETS[0].input });
    setActiveTab('forecaster');
  };

  return (
    <div className="min-h-screen bg-[#0B101B] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0B101B]/95 backdrop-blur border-b border-slate-800/90">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('forecaster')}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            SmartCanteen
          </button>

          {/* Zone 2: Clean Single-Line Navigation */}
          <nav
            role="tablist"
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-8 h-full"
          >
            {NAV_TABS.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-full inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'text-amber-400'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <span>{tab.label}</span>
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleResetToDefault}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Reset Forecast</span>
            </button>
          </div>
        </div>

        {/* Compact Mobile Tab Bar (visible only below md) */}
        <nav
          aria-label="Mobile sections"
          className="md:hidden border-t border-slate-800/80 px-3 py-1.5 flex items-center gap-1 overflow-x-auto"
        >
          {NAV_TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'forecaster' && (
          <SimulatorTab
            scenario={scenario}
            onChangeScenario={handleChangeScenario}
            onReset={handleResetToDefault}
          />
        )}
        {activeTab === 'calendar' && (
          <AcademicLifecycleTab onLoadDayInSimulator={handleLoadDayInForecaster} />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-800/80 mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>SmartCanteen — Bengaluru Campus Meal Demand &amp; Prep Forecasting</span>
        </div>
      </footer>
    </div>
  );
}
