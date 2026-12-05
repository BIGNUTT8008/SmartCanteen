import { useRef, useState } from 'react';
import { ChevronRight, RotateCcw } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { SCENARIO_PRESETS, type ScenarioInput } from './data/catalog';
import { SimulatorTab } from './components/SimulatorTab';
import { AcademicLifecycleTab } from './components/AcademicLifecycleTab';
import { type DailyTimelinePoint } from './utils/datasetGenerator';
import {
  MOTION_TOKENS,
  RevealLine,
  SlidingPill,
  useInViewOnce,
  useReducedMotion,
  useSubtleParallax,
} from './utils/motion';

type ActiveTab = 'forecaster' | 'calendar';

const NAV_TABS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'forecaster', label: 'Demand Forecaster' },
  { id: 'calendar', label: 'Campus Calendar' },
];

const HERO_IMAGE_SRC = '/src/assets/images/culinary_slate_flatlay_hero_1796469404667.jpg';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('forecaster');
  const [scenario, setScenario] = useState<ScenarioInput>(
    SCENARIO_PRESETS[0].input
  );
  const [heroImgError, setHeroImgError] = useState(false);

  const reducedMotion = useReducedMotion();
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroParallaxY = useSubtleParallax(heroSectionRef, 14);
  const [editorialRef, editorialInView] = useInViewOnce<HTMLElement>();
  const [footerRef, footerInView] = useInViewOnce<HTMLElement>(0.1);

  const handleChangeScenario = (next: ScenarioInput) => {
    setScenario(next);
  };

  const scrollToWorkspace = () => {
    const el = document.getElementById('workspace-section');
    if (el) {
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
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
    scrollToWorkspace();
  };

  const handleResetToDefault = () => {
    setScenario({ ...SCENARIO_PRESETS[0].input });
    setActiveTab('forecaster');
  };

  const handleHeroPrimaryAction = () => {
    setActiveTab('forecaster');
    scrollToWorkspace();
  };

  const handleEditorialAction = () => {
    setActiveTab((prev) => (prev === 'forecaster' ? 'calendar' : 'forecaster'));
    scrollToWorkspace();
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#000000] text-white flex flex-col">
        {/* Sticky Transparent-to-Pitch-Black 3-Zone Top Bar */}
        <motion.header
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: MOTION_TOKENS.easeEntrance }}
          className="sticky top-0 z-30 bg-black/88 backdrop-blur-md border-b border-[#1F2420]"
        >
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Single-line Brand Wordmark */}
            <button
              type="button"
              onClick={() => setActiveTab('forecaster')}
              className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer sc-pill-tactile"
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
                    onClick={() => {
                      setActiveTab(tab.id);
                      scrollToWorkspace();
                    }}
                    className={`relative h-full inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'text-white'
                        : 'text-[#A6ABA7] hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {isSelected && (
                      <SlidingPill
                        layoutId="nav-active-underline"
                        duration={MOTION_TOKENS.duration.state}
                        className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#728538]"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: 1 Secondary Pill Action */}
            <div className="shrink-0">
              <button
                type="button"
                onClick={handleResetToDefault}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-transparent hover:bg-[#171B18] border border-[#2E342F] text-[11px] font-semibold uppercase tracking-[0.09em] text-white whitespace-nowrap shrink-0 cursor-pointer sc-btn-tactile"
              >
                <RotateCcw
                  className="w-3.5 h-3.5 text-[#8FA844] sc-icon-reset"
                  aria-hidden="true"
                />
                <span>Reset Forecast</span>
              </button>
            </div>
          </div>

          {/* Compact Mobile Tab Bar (visible only below md) */}
          <nav
            aria-label="Mobile sections"
            className="md:hidden border-t border-[#1F2420] px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto bg-black/95"
          >
            {NAV_TABS.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    scrollToWorkspace();
                  }}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer sc-pill-tactile ${
                    isSelected
                      ? 'text-white font-semibold'
                      : 'text-[#A6ABA7] hover:text-white'
                  }`}
                >
                  {isSelected && (
                    <SlidingPill
                      layoutId="mobile-nav-pill"
                      duration={MOTION_TOKENS.duration.state}
                      className="absolute inset-0 rounded-full bg-[#728538]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </motion.header>

        {/* Full-Width Moody Culinary Hero Banner */}
        <section
          ref={heroSectionRef}
          aria-label="SmartCanteen Overview"
          className="relative w-full overflow-hidden bg-[#0F1212] border-b border-[#1F2420]"
        >
          {/* Overhead Culinary Flat-Lay Background with Styled Fallback & Subtle Scroll Parallax */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#131715] via-[#0F1212] to-[#000000]"
          >
            {!heroImgError && (
              <div
                className="w-full h-full"
                style={
                  reducedMotion
                    ? undefined
                    : {
                        transform: `translate3d(0, ${heroParallaxY}px, 0) scale(1.04)`,
                        willChange: 'transform',
                      }
                }
              >
                <motion.img
                  src={HERO_IMAGE_SRC}
                  alt="Overhead dark slate culinary ingredients flat-lay"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  initial={{ opacity: 0, scale: 1.03 }}
                  animate={{ opacity: 0.55, scale: 1 }}
                  transition={{ duration: 0.9, ease: MOTION_TOKENS.easeEntrance }}
                  className="w-full h-full object-cover object-center opacity-55"
                />
              </div>
            )}
            {/* Radial Dark Vignette + Seamless Bottom Transition to Pitch Black */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 75% 70% at 50% 48%, rgba(10, 12, 11, 0.72) 0%, rgba(5, 7, 6, 0.86) 65%, rgba(0, 0, 0, 0.94) 100%)',
              }}
            />
            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#000000] to-transparent" />
          </div>

          {/* Centered Vertical Stack — Choreographed Hero Entrance (~900ms) */}
          <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 py-20 sm:py-28 lg:py-32 text-center flex flex-col items-center">
            <motion.span
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.52,
                delay: 0.08,
                ease: MOTION_TOKENS.easeEntrance,
              }}
              className="inline-block rounded-md bg-[#728538] px-4 py-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.12em] text-white"
            >
              Campus Kitchen Intelligence
            </motion.span>

            <h1 className="mt-6 font-display text-3xl sm:text-5xl lg:text-[56px] leading-[1.08] tracking-[-0.025em] text-white max-w-3xl">
              <RevealLine inline delay={0.12} className="font-normal">
                Precision Forecasting for
              </RevealLine>{' '}
              <RevealLine inline delay={0.22} className="font-extrabold">
                Zero-Waste Kitchens
              </RevealLine>
            </h1>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.58,
                delay: 0.34,
                ease: MOTION_TOKENS.easeEntrance,
              }}
              className="mt-5 text-sm sm:text-base text-[#A6ABA7] max-w-2xl leading-relaxed"
            >
              Calibrated XGBoost meal demand predictions, safety prep buffers, and Bengaluru academic calendar analytics—designed to protect service fill rates while cutting daily kitchen waste.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.6,
                delay: 0.44,
                ease: MOTION_TOKENS.easeEntrance,
              }}
              className="mt-8 flex flex-wrap items-center justify-center gap-3"
            >
              <button
                type="button"
                onClick={handleHeroPrimaryAction}
                className="inline-flex items-center gap-2 rounded-full bg-[#728538] hover:bg-[#849942] active:bg-[#5E6E2E] px-7 py-3 text-xs font-semibold uppercase tracking-[0.1em] text-white whitespace-nowrap cursor-pointer sc-btn-tactile"
              >
                <span>Run Demand Forecast</span>
                <ChevronRight
                  className="w-4 h-4 sc-arrow-right"
                  aria-hidden="true"
                />
              </button>
            </motion.div>
          </div>
        </section>

        {/* Editorial Two-Column Feature Overview Band (Pitch Black) */}
        <section
          ref={editorialRef}
          aria-label="Editorial Highlights"
          className="w-full bg-[#000000] border-b border-[#1F2420]"
        >
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-16 sm:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              {/* Left Column: Bold Stacked White Headline + Short Muted Summary */}
              <div className="lg:col-span-6 space-y-4">
                <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-[-0.025em] leading-[1.12] text-white">
                  <RevealLine visible={editorialInView} delay={0}>
                    Prep Every Plate with
                  </RevealLine>
                  <RevealLine
                    visible={editorialInView}
                    delay={MOTION_TOKENS.stagger.headlineLine}
                    className="text-white"
                  >
                    Measured Confidence.
                  </RevealLine>
                </h2>
                <motion.p
                  initial={{ opacity: 0, y: 10 }}
                  animate={
                    editorialInView
                      ? { opacity: 1, y: 0 }
                      : { opacity: 0, y: 10 }
                  }
                  transition={{
                    duration: 0.58,
                    delay: 0.22,
                    ease: MOTION_TOKENS.easeEntrance,
                  }}
                  className="text-sm sm:text-base text-[#A6ABA7] max-w-xl leading-relaxed"
                >
                  From monsoon snack surges to pre-holiday commuter dips, SmartCanteen turns historical campus meal data into clear plate counts before kitchen prep begins.
                </motion.p>
              </div>

              {/* Right Column: Supporting Copy + Compact Olive Pill CTA */}
              <div className="lg:col-span-6 lg:pt-2 space-y-6">
                <motion.p
                  initial={{ opacity: 0, y: 12 }}
                  animate={
                    editorialInView
                      ? { opacity: 1, y: 0 }
                      : { opacity: 0, y: 12 }
                  }
                  transition={{
                    duration: 0.6,
                    delay: 0.16,
                    ease: MOTION_TOKENS.easeEntrance,
                  }}
                  className="text-sm sm:text-base text-[#A6ABA7] leading-relaxed"
                >
                  Adjust meal slot, service date, Bengaluru weather, academic phase, and campus events in real time to compare median demand, cost-optimal prep, and safety-buffered batch quantities—backed by a live holdout confusion matrix.
                </motion.p>
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={
                    editorialInView
                      ? { opacity: 1, y: 0 }
                      : { opacity: 0, y: 12 }
                  }
                  transition={{
                    duration: 0.56,
                    delay: 0.26,
                    ease: MOTION_TOKENS.easeEntrance,
                  }}
                >
                  <button
                    type="button"
                    onClick={handleEditorialAction}
                    className="inline-flex items-center gap-2 rounded-full bg-[#728538] hover:bg-[#849942] active:bg-[#5E6E2E] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.1em] text-white whitespace-nowrap cursor-pointer sc-btn-tactile"
                  >
                    <span>
                      {activeTab === 'forecaster' ? 'Explore Campus Calendar' : 'Open Demand Forecaster'}
                    </span>
                    <ChevronRight
                      className="w-3.5 h-3.5 sc-arrow-right"
                      aria-hidden="true"
                    />
                  </button>
                </motion.div>
              </div>
            </div>
          </div>
        </section>

        {/* Main Interactive Workspace Viewport */}
        <main
          id="workspace-section"
          className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-10 sm:py-12 scroll-mt-16"
        >
          <AnimatePresence mode="wait">
            {activeTab === 'forecaster' ? (
              <motion.div
                key="forecaster"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{
                  duration: MOTION_TOKENS.duration.state,
                  ease: MOTION_TOKENS.easeMicro,
                }}
              >
                <SimulatorTab
                  scenario={scenario}
                  onChangeScenario={handleChangeScenario}
                  onReset={handleResetToDefault}
                />
              </motion.div>
            ) : (
              <motion.div
                key="calendar"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{
                  duration: MOTION_TOKENS.duration.state,
                  ease: MOTION_TOKENS.easeMicro,
                }}
              >
                <AcademicLifecycleTab onLoadDayInSimulator={handleLoadDayInForecaster} />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Quiet Pitch-Black Footer */}
        <motion.footer
          ref={footerRef}
          initial={{ opacity: 0 }}
          animate={footerInView ? { opacity: 1 } : { opacity: 0 }}
          transition={{ duration: 0.5, ease: MOTION_TOKENS.easeEntrance }}
          className="border-t border-[#1F2420] bg-[#000000] mt-8"
        >
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6F7571]">
            <span>SmartCanteen — Bengaluru Campus Meal Demand &amp; Prep Forecasting</span>
            <span className="font-mono tabular-nums text-[#6F7571]">
              Breakfast · Lunch · Snacks
            </span>
          </div>
        </motion.footer>
      </div>
    </MotionConfig>
  );
}
