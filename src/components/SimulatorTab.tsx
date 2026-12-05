import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ACADEMIC_PHASE_LABELS,
  DEFAULT_AVERAGE_INPUTS,
  type AcademicPhase,
  type MealSlot,
  type ScenarioInput,
  getHolidayForDate,
  getMenuItemByName,
  getSlotSpecials,
  getSlotStaples,
} from '../data/catalog';
import { forecastScenario, getDayOfWeekFromDate } from '../mlEngine';
import { ForecastInputDeck } from './ForecastInputDeck';
import { ModelAccuracyDashboard } from './ModelAccuracyDashboard';
import {
  AnimatedNumber,
  MOTION_TOKENS,
  useInViewOnce,
} from '../utils/motion';

interface BackendForecastResponse {
  engine: 'xgboost';
  xgboostVersion: string;
  predictedDemand: number;
  recommendedPrepQty: number;
  costOptimalPrepQty: number;
  sigma: number;
  q50: number;
  q75: number;
  q85: number;
  q90: number;
  expectedWasteMlPlates: number;
  fillRateEstimatePct: number;
  focusItem: {
    name: string;
    slot: MealSlot;
    popularityScore: number;
    priceInr: number;
    servingWeightGrams: number;
  };
}

interface SimulatorTabProps {
  scenario: ScenarioInput;
  onChangeScenario: (next: ScenarioInput) => void;
  onReset: () => void;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function SimulatorTab({
  scenario,
  onChangeScenario,
  onReset,
}: SimulatorTabProps) {
  const [headerRef, headerInView] = useInViewOnce<HTMLDivElement>();
  const [kpiSectionRef, kpiInView] = useInViewOnce<HTMLElement>();
  const [prepSheetRef, prepSheetInView] = useInViewOnce<HTMLElement>();

  const effectiveScenario = useMemo<ScenarioInput>(
    () => ({
      ...scenario,
      serviceLevel: DEFAULT_AVERAGE_INPUTS.serviceLevel,
      temperatureC: DEFAULT_AVERAGE_INPUTS.temperatureC,
      semesterAttendanceIndex: DEFAULT_AVERAGE_INPUTS.semesterAttendanceIndex,
      daysToSemesterEnd: DEFAULT_AVERAGE_INPUTS.daysToSemesterEnd,
    }),
    [scenario]
  );

  const [backendForecast, setBackendForecast] =
    useState<BackendForecastResponse | null>(null);

  const fallbackForecast = useMemo(
    () => forecastScenario(effectiveScenario),
    [effectiveScenario]
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetch('/api/forecast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(effectiveScenario),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BackendForecastResponse | null) => {
        if (active && data && data.engine === 'xgboost') {
          setBackendForecast(data);
        }
      })
      .catch(() => {
        // Ignore abort errors or transient network hiccups
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [effectiveScenario]);

  const forecast = useMemo(() => {
    if (
      backendForecast &&
      backendForecast.focusItem.name === effectiveScenario.menuItem
    ) {
      return {
        ...fallbackForecast,
        predictedDemand: backendForecast.predictedDemand,
        recommendedPrepQty: backendForecast.recommendedPrepQty,
        costOptimalPrepQty: backendForecast.costOptimalPrepQty,
        sigma: backendForecast.sigma,
        q50: backendForecast.q50,
        q75: backendForecast.q75,
        q85: backendForecast.q85,
        q90: backendForecast.q90,
        expectedWasteMlPlates: backendForecast.expectedWasteMlPlates,
        fillRateEstimatePct: backendForecast.fillRateEstimatePct,
        focusItem: {
          ...fallbackForecast.focusItem,
          popularityScore: backendForecast.focusItem.popularityScore,
          priceInr: backendForecast.focusItem.priceInr,
          servingWeightGrams: backendForecast.focusItem.servingWeightGrams,
        },
      };
    }
    return fallbackForecast;
  }, [backendForecast, fallbackForecast, effectiveScenario.menuItem]);

  const updateField = <K extends keyof ScenarioInput>(key: K, value: ScenarioInput[K]) => {
    onChangeScenario({ ...scenario, [key]: value });
  };

  const handleMealSlotChange = (nextSlot: MealSlot) => {
    const nextSpecials = getSlotSpecials(nextSlot);
    const nextStaples = getSlotStaples(nextSlot);
    onChangeScenario({
      ...scenario,
      mealSlot: nextSlot,
      rotatingSpecialInSlot: nextSpecials[0].name,
      menuItem: nextStaples[0].name,
    });
  };

  const handleDateChange = (nextDate: string) => {
    const derivedDow = getDayOfWeekFromDate(nextDate);
    const detectedHoliday = getHolidayForDate(nextDate);
    onChangeScenario({
      ...scenario,
      date: nextDate,
      dayOfWeek: derivedDow,
      holidayName: detectedHoliday ?? 'None',
      isBridgeOrPreHoliday: false,
    });
  };

  const handleToggleHoliday = (isHoliday: boolean) => {
    const detectedHoliday = getHolidayForDate(scenario.date);
    onChangeScenario({
      ...scenario,
      holidayName: isHoliday ? (detectedHoliday ?? 'Public Holiday') : 'None',
    });
  };

  const handlePhaseChange = (nextPhase: AcademicPhase) => {
    onChangeScenario({
      ...scenario,
      academicPhase: nextPhase,
      semesterAttendanceIndex: DEFAULT_AVERAGE_INPUTS.semesterAttendanceIndex,
    });
  };

  const handleMenuItemChange = (nextItemName: string) => {
    const item = getMenuItemByName(nextItemName);
    if (!item) return;
    const targetSlotSpecials = getSlotSpecials(item.slot);
    const nextSpecial =
      item.role === 'Rotating Special'
        ? item.name
        : targetSlotSpecials.some((s) => s.name === scenario.rotatingSpecialInSlot)
          ? scenario.rotatingSpecialInSlot
          : targetSlotSpecials[0].name;

    onChangeScenario({
      ...scenario,
      mealSlot: item.slot,
      rotatingSpecialInSlot: nextSpecial,
      menuItem: item.name,
    });
  };

  const projectedRevenueInr = forecast.predictedDemand * forecast.focusItem.priceInr;
  const servingKg = forecast.focusItem.servingWeightGrams / 1000;
  const bufferPlates = Math.max(0, forecast.recommendedPrepQty - forecast.predictedDemand);
  const bufferKg = Number((bufferPlates * servingKg).toFixed(1));
  const leftoverKg = Number((forecast.expectedWasteMlPlates * servingKg).toFixed(1));
  const leftoverPct = Math.round(
    (forecast.expectedWasteMlPlates / Math.max(1, forecast.recommendedPrepQty)) * 100
  );

  return (
    <div className="space-y-6 min-w-0">
      {/* Context Header */}
      <div
        ref={headerRef}
        className="pb-4 border-b border-[#1F2420] flex flex-col sm:flex-row sm:items-end justify-between gap-2"
      >
        <div className="space-y-1.5 min-w-0">
          <motion.span
            initial={{ opacity: 0, y: 8 }}
            animate={headerInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
            transition={{ duration: 0.45, ease: MOTION_TOKENS.easeEntrance }}
            className="inline-block rounded-md bg-[#728538]/20 border border-[#728538]/40 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8FA844]"
          >
            Active Forecast
          </motion.span>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-[-0.02em] text-white truncate">
            <AnimatePresence mode="wait">
              <motion.span
                key={forecast.focusItem.name}
                initial={{ opacity: 0.12, y: 12 }}
                animate={headerInView ? { opacity: 1, y: 0 } : { opacity: 0.12, y: 12 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{
                  duration: 0.32,
                  ease: MOTION_TOKENS.easeEntrance,
                }}
                className="inline-block"
              >
                {forecast.focusItem.name}
              </motion.span>
            </AnimatePresence>
          </h2>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={headerInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
            transition={{
              duration: 0.54,
              delay: MOTION_TOKENS.stagger.subtitleOffset,
              ease: MOTION_TOKENS.easeEntrance,
            }}
            className="text-xs sm:text-sm text-[#A6ABA7] flex flex-wrap items-center gap-x-2 gap-y-0.5"
          >
            <span>{scenario.mealSlot}</span>
            <span aria-hidden="true" className="text-[#6F7571]">·</span>
            <span className="font-mono tabular-nums text-white">{scenario.date}</span>
            <span>({getDayOfWeekFromDate(scenario.date)})</span>
            {scenario.holidayName !== 'None' && (
              <>
                <span aria-hidden="true" className="text-[#6F7571]">·</span>
                <span className="text-[#D44732] font-medium">{scenario.holidayName}</span>
              </>
            )}
            <span aria-hidden="true" className="text-[#6F7571]">·</span>
            <span>{effectiveScenario.weather}</span>
            <span aria-hidden="true" className="text-[#6F7571]">·</span>
            <span>{ACADEMIC_PHASE_LABELS[effectiveScenario.academicPhase]}</span>
          </motion.p>
        </div>
      </div>

      {/* Main-Interface Input Menu — Directly Above Displayed Forecast Values */}
      <ForecastInputDeck
        scenario={scenario}
        onReset={onReset}
        onUpdateField={updateField}
        onMealSlotChange={handleMealSlotChange}
        onSelectMenuItem={handleMenuItemChange}
        onDateChange={handleDateChange}
        onToggleHoliday={handleToggleHoliday}
        onPhaseChange={handlePhaseChange}
      />

      {/* 4 Prediction Output Cards — XGBoost Backend Model */}
      <section
        ref={kpiSectionRef}
        aria-label="Prediction Output"
        data-engine={
          backendForecast &&
          backendForecast.focusItem.name === effectiveScenario.menuItem
            ? 'xgboost'
            : 'fallback'
        }
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={
            kpiInView
              ? { opacity: 1, y: 0, scale: 1 }
              : { opacity: 0, y: 18, scale: 0.985 }
          }
          transition={{
            duration: MOTION_TOKENS.duration.reveal,
            delay: 0,
            ease: MOTION_TOKENS.easeEntrance,
          }}
          whileHover={{
            y: -2,
            transition: { duration: MOTION_TOKENS.duration.micro, ease: MOTION_TOKENS.easeMicro },
          }}
          className="bg-[#111412] border border-[#728538]/70 rounded-xl px-5 py-4 flex flex-col justify-between space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8FA844]">
              Recommended Prep
            </p>
            <span className="rounded-full bg-[#728538]/20 px-2 py-0.5 text-[10px] font-semibold font-mono tabular-nums text-[#8FA844]">
              <AnimatedNumber
                value={bufferPlates}
                initialStartRatio={0}
                format={(v) => `+${Math.round(v)} buf`}
              />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="kpi-recommended-prep"
              className="font-mono tabular-nums text-3xl sm:text-4xl font-bold leading-none text-white"
            >
              <AnimatedNumber
                value={forecast.recommendedPrepQty}
                initialStartRatio={0.62}
                format={(v) => String(Math.round(v))}
              />
            </span>
            <span className="text-xs text-[#A6ABA7]">plates</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={
            kpiInView
              ? { opacity: 1, y: 0, scale: 1 }
              : { opacity: 0, y: 18, scale: 0.985 }
          }
          transition={{
            duration: MOTION_TOKENS.duration.reveal,
            delay: MOTION_TOKENS.stagger.card,
            ease: MOTION_TOKENS.easeEntrance,
          }}
          whileHover={{
            y: -2,
            transition: { duration: MOTION_TOKENS.duration.micro, ease: MOTION_TOKENS.easeMicro },
          }}
          className="bg-[#111412] border border-[#242925] rounded-xl px-5 py-4 flex flex-col justify-between space-y-2.5"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#A6ABA7]">
            Expected Demand
          </p>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="kpi-predicted-demand"
              className="font-mono tabular-nums text-3xl sm:text-4xl font-bold leading-none text-white"
            >
              <AnimatedNumber
                value={forecast.predictedDemand}
                initialStartRatio={0.62}
                format={(v) => String(Math.round(v))}
              />
            </span>
            <span className="text-xs text-[#A6ABA7]">plates</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={
            kpiInView
              ? { opacity: 1, y: 0, scale: 1 }
              : { opacity: 0, y: 18, scale: 0.985 }
          }
          transition={{
            duration: MOTION_TOKENS.duration.reveal,
            delay: MOTION_TOKENS.stagger.card * 2,
            ease: MOTION_TOKENS.easeEntrance,
          }}
          whileHover={{
            y: -2,
            transition: { duration: MOTION_TOKENS.duration.micro, ease: MOTION_TOKENS.easeMicro },
          }}
          className="bg-[#111412] border border-[#242925] rounded-xl px-5 py-4 flex flex-col justify-between space-y-2.5"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#A6ABA7]">
            Cost-Optimal Prep
          </p>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="kpi-cost-optimal"
              className="font-mono tabular-nums text-3xl sm:text-4xl font-bold leading-none text-[#E5A924]"
            >
              <AnimatedNumber
                value={forecast.costOptimalPrepQty}
                initialStartRatio={0.62}
                format={(v) => String(Math.round(v))}
              />
            </span>
            <span className="text-xs text-[#A6ABA7]">plates</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={
            kpiInView
              ? { opacity: 1, y: 0, scale: 1 }
              : { opacity: 0, y: 18, scale: 0.985 }
          }
          transition={{
            duration: MOTION_TOKENS.duration.reveal,
            delay: MOTION_TOKENS.stagger.card * 3,
            ease: MOTION_TOKENS.easeEntrance,
          }}
          whileHover={{
            y: -2,
            transition: { duration: MOTION_TOKENS.duration.micro, ease: MOTION_TOKENS.easeMicro },
          }}
          className="bg-[#111412] border border-[#242925] rounded-xl px-5 py-4 flex flex-col justify-between space-y-2.5"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#A6ABA7]">
            Projected Item Revenue
          </p>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="kpi-projected-revenue"
              className="font-mono tabular-nums text-3xl sm:text-4xl font-bold leading-none text-[#8FA844]"
            >
              <AnimatedNumber
                value={projectedRevenueInr}
                initialStartRatio={0.62}
                format={(v) => formatInr(Math.round(v))}
              />
            </span>
          </div>
        </motion.div>
      </section>

      {/* Single-Item Kitchen Prep Sheet */}
      <motion.section
        ref={prepSheetRef}
        aria-label="Item Prep Details"
        data-testid="item-prep-sheet"
        initial={{ opacity: 0, y: 16 }}
        animate={prepSheetInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
        transition={{ duration: MOTION_TOKENS.duration.reveal, ease: MOTION_TOKENS.easeEntrance }}
        className="bg-[#111412] border border-[#242925] rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#1F2420] flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#171B18]">
          <h3 className="text-sm font-semibold text-white">
            Kitchen Prep Sheet — {forecast.focusItem.name}
          </h3>
          <div className="text-xs text-[#A6ABA7] font-mono tabular-nums whitespace-nowrap">
            Popularity:{' '}
            <span className="text-white font-semibold">
              <AnimatedNumber
                value={forecast.focusItem.popularityScore}
                initialStartRatio={0.7}
                format={(v) => v.toFixed(1)}
              />{' '}
              / 5.0
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-px bg-[#1E231F]">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={prepSheetInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
            transition={{
              duration: 0.54,
              delay: 0.08,
              ease: MOTION_TOKENS.easeEntrance,
            }}
            className="bg-[#111412] p-5 space-y-1.5"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6F7571]">
              Safety Buffer Added
            </p>
            <p className="font-mono tabular-nums text-xl font-bold text-white">
              +<AnimatedNumber value={bufferPlates} initialStartRatio={0} /> plates (+
              <AnimatedNumber
                value={bufferKg}
                initialStartRatio={0}
                format={(v) => v.toFixed(1)}
              />{' '}
              kg)
            </p>
            <p className="text-xs text-[#A6ABA7]">
              Demand spread σ ={' '}
              <AnimatedNumber
                value={forecast.sigma}
                initialStartRatio={0.6}
                format={(v) =>
                  Number.isInteger(forecast.sigma)
                    ? String(Math.round(v))
                    : v.toFixed(1)
                }
              />{' '}
              plates to absorb sudden rush volatility.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={prepSheetInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
            transition={{
              duration: 0.54,
              delay: 0.16,
              ease: MOTION_TOKENS.easeEntrance,
            }}
            className="bg-[#111412] p-5 space-y-1.5"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6F7571]">
              Expected Leftover Risk
            </p>
            <p className="font-mono tabular-nums text-xl font-bold text-white">
              ~<AnimatedNumber value={forecast.expectedWasteMlPlates} initialStartRatio={0} />{' '}
              plates (~
              <AnimatedNumber
                value={leftoverKg}
                initialStartRatio={0}
                format={(v) => v.toFixed(1)}
              />{' '}
              kg)
            </p>
            <p className="text-xs text-[#A6ABA7]">
              Roughly{' '}
              <span className="text-[#E5A924] font-medium">
                <AnimatedNumber
                  value={leftoverPct}
                  initialStartRatio={0}
                  format={(v) => `${Math.round(v)}%`}
                />
              </span>{' '}
              of prepared batch at{' '}
              <span className="text-[#8FA844] font-medium">
                <AnimatedNumber
                  value={forecast.fillRateEstimatePct}
                  initialStartRatio={0.75}
                  format={(v) =>
                    Number.isInteger(forecast.fillRateEstimatePct)
                      ? `${Math.round(v)}%`
                      : `${v.toFixed(1)}%`
                  }
                />
              </span>{' '}
              expected fill rate.
            </p>
          </motion.div>
        </div>
      </motion.section>

      {/* Model Accuracy — Confusion Matrix */}
      <ModelAccuracyDashboard />
    </div>
  );
}
