import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import {
  ACADEMIC_PHASES,
  ACADEMIC_PHASE_LABELS,
  type AcademicPhase,
} from '../data/catalog';
import {
  generateAcademicYearTimeline,
  type DailyTimelinePoint,
} from '../utils/datasetGenerator';

interface AcademicLifecycleTabProps {
  onLoadDayInSimulator: (day: DailyTimelinePoint) => void;
}

interface CalendarApiResponse {
  sourceCsv: string;
  rangeLabel: string;
  timeline: DailyTimelinePoint[];
}

const KEY_MARKER_HOLIDAYS = new Set([
  'Makara Sankranti',
  'Ugadi',
  'Ganesh Chaturthi',
  'Dussehra',
  'Vijayadashami (Dussehra)',
  'Deepavali',
]);

const PHASE_NOTES: Record<AcademicPhase, string> = {
  Regular_Semester: 'Full teaching weeks including term opening; watch Friday dips and monsoon snack spikes.',
  Mid_Sem_Exams: 'Breakfast stays resilient (+3%) while Lunch & Snacks contract −18%.',
  End_Sem_Exams: 'Attendance tapers smoothly as batches wrap exams; trim Lunch prep early.',
  Vacation_Break: 'Post-exam hostel checkout through semester break (~0.47x); scale down to lean prep.',
};

export function AcademicLifecycleTab({ onLoadDayInSimulator }: AcademicLifecycleTabProps) {
  const [selectedPhase, setSelectedPhase] = useState<'ALL' | AcademicPhase>('ALL');
  const [viewMode, setViewMode] = useState<'attendance' | 'slots'>('attendance');
  const [csvTimeline, setCsvTimeline] = useState<DailyTimelinePoint[] | null>(null);
  const [rangeLabel, setRangeLabel] = useState<string>('Dec 2025 – Nov 2026');

  const fallbackTimeline = useMemo(() => generateAcademicYearTimeline(), []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetch('/api/calendar', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CalendarApiResponse | null) => {
        if (active && data && Array.isArray(data.timeline) && data.timeline.length > 0) {
          setCsvTimeline(data.timeline);
          if (data.rangeLabel) {
            setRangeLabel(data.rangeLabel);
          }
        }
      })
      .catch(() => {
        // Ignore abort errors or transient network hiccups
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const timeline = csvTimeline ?? fallbackTimeline;

  const filteredTimeline = useMemo(() => {
    if (selectedPhase === 'ALL') return timeline;
    return timeline.filter((d) => d.academicPhase === selectedPhase);
  }, [timeline, selectedPhase]);

  const holidayMarkers = useMemo(
    () => filteredTimeline.filter((d) => KEY_MARKER_HOLIDAYS.has(d.holidayName)),
    [filteredTimeline]
  );

  const holidayAndBridgeRows = useMemo(
    () => timeline.filter((d) => d.holidayName !== 'None' || d.isBridgeOrPreHoliday),
    [timeline]
  );

  const phaseSummaries = useMemo(() => {
    return ACADEMIC_PHASES.map((phase) => {
      const days = timeline.filter((d) => d.academicPhase === phase);
      const count = days.length;
      const avgAtt =
        count > 0
          ? days.reduce((s, d) => s + d.semesterAttendanceIndex, 0) / count
          : 0;
      const avgFootfall =
        count > 0
          ? Math.round(days.reduce((s, d) => s + d.totalDailyFootfall, 0) / count)
          : 0;
      return {
        phase,
        label: ACADEMIC_PHASE_LABELS[phase],
        days: count,
        avgAttendance: avgAtt,
        avgFootfall,
        note: PHASE_NOTES[phase],
      };
    });
  }, [timeline]);

  return (
    <div className="space-y-6">
      {/* Header + Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-50">
            Academic Lifecycle &amp; Karnataka Holiday Explorer
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            365-day trajectory of semester attendance index, daily canteen footfall, festival closures, and bridge-day spillovers.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('attendance')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'attendance'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Footfall &amp; Attendance
          </button>
          <button
            type="button"
            onClick={() => setViewMode('slots')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'slots'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Breakfast / Lunch / Snacks
          </button>
        </div>
      </div>

      {/* Phase Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedPhase('ALL')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
            selectedPhase === 'ALL'
              ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
              : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          Full 365 Days
        </button>
        {ACADEMIC_PHASES.map((phase) => (
          <button
            key={phase}
            type="button"
            onClick={() => setSelectedPhase(phase)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
              selectedPhase === phase
                ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {ACADEMIC_PHASE_LABELS[phase]}
          </button>
        ))}
      </div>

      {/* 365-Day Interactive Timeline Chart */}
      <section
        data-source={csvTimeline ? 'csv' : 'fallback'}
        className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              {selectedPhase === 'ALL'
                ? `Full-Year Campus Footfall & Attendance Curve (${rangeLabel})`
                : `${ACADEMIC_PHASE_LABELS[selectedPhase]} Window (${filteredTimeline.length} days)`}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Hover any day to inspect weather, holiday markers, and meal-slot footfalls. Key Karnataka festivals marked in crimson.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-400 shrink-0">
            {viewMode === 'attendance' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-sky-400/70" aria-hidden="true" />
                  Daily Footfall
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-0.5 bg-amber-400" aria-hidden="true" />
                  Attendance Index
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" aria-hidden="true" />
                  Karnataka Holiday
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" aria-hidden="true" />
                  Lunch
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" aria-hidden="true" />
                  Snacks
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-sky-400" aria-hidden="true" />
                  Breakfast
                </span>
              </>
            )}
          </div>
        </div>

        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={filteredTimeline}
              margin={{ top: 14, right: 16, left: 4, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
              <XAxis
                dataKey="monthLabel"
                minTickGap={28}
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={{ stroke: '#334155' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="left"
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
              />
              {viewMode === 'attendance' && (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0.3, 1.15]}
                  tick={{ fill: '#F59E0B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Number(v).toFixed(2)}x`}
                />
              )}
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const pt = payload[0].payload as DailyTimelinePoint;
                  return (
                    <div className="bg-[#0F172A] border border-slate-700 rounded-lg p-3 text-xs space-y-1.5 shadow-xl max-w-[260px]">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-mono font-semibold text-slate-100">
                          {pt.date} ({pt.dayOfWeek.slice(0, 3)})
                        </span>
                        <span className="text-amber-400 font-mono tabular-nums">
                          {pt.semesterAttendanceIndex.toFixed(2)}x
                        </span>
                      </div>
                      <p className="text-slate-300">
                        {ACADEMIC_PHASE_LABELS[pt.academicPhase]} · {pt.weather} ({pt.temperatureC}°C)
                      </p>
                      {pt.holidayName !== 'None' && (
                        <p className="text-rose-400 font-medium">Holiday: {pt.holidayName}</p>
                      )}
                      {pt.isBridgeOrPreHoliday && pt.holidayName === 'None' && (
                        <p className="text-amber-300 font-medium">Pre-Holiday / Bridge Travel Day</p>
                      )}
                      {pt.eventScale !== 'None' && (
                        <p className="text-emerald-400 font-medium">Campus Event: {pt.eventScale}</p>
                      )}
                      <div className="pt-1.5 border-t border-slate-800 grid grid-cols-3 gap-2 font-mono tabular-nums">
                        <div>
                          <span className="block text-[10px] text-slate-500">Bkfst</span>
                          <span className="text-sky-300">{pt.breakfastFootfall}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-500">Lunch</span>
                          <span className="text-amber-300">{pt.lunchFootfall}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-slate-500">Snacks</span>
                          <span className="text-emerald-300">{pt.snacksFootfall}</span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />

              {viewMode === 'attendance' ? (
                <>
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="totalDailyFootfall"
                    stroke="#38BDF8"
                    fill="#38BDF8"
                    fillOpacity={0.14}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="semesterAttendanceIndex"
                    stroke="#F59E0B"
                    strokeWidth={2.2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  {holidayMarkers.map((hm) => (
                    <ReferenceDot
                      key={hm.date}
                      yAxisId="left"
                      x={hm.monthLabel}
                      y={hm.totalDailyFootfall}
                      r={5}
                      fill="#F43F5E"
                      stroke="#0F172A"
                      strokeWidth={1.5}
                    />
                  ))}
                </>
              ) : (
                <>
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="lunchFootfall"
                    stackId="1"
                    stroke="#F59E0B"
                    fill="#F59E0B"
                    fillOpacity={0.28}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="snacksFootfall"
                    stackId="1"
                    stroke="#10B981"
                    fill="#10B981"
                    fillOpacity={0.28}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="breakfastFootfall"
                    stackId="1"
                    stroke="#38BDF8"
                    fill="#38BDF8"
                    fillOpacity={0.28}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Key Karnataka Holiday Callout Strip */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-slate-800/80 text-xs">
          <span className="text-slate-400 font-medium">Highlighted Festivals:</span>
          {timeline
            .filter((d) => KEY_MARKER_HOLIDAYS.has(d.holidayName))
            .map((h) => (
              <button
                key={h.date}
                type="button"
                onClick={() => onLoadDayInSimulator(h)}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-amber-300 transition-colors cursor-pointer"
              >
                <span className="font-mono text-rose-400">{h.monthLabel}</span>
                <span>{h.holidayName}</span>
              </button>
            ))}
        </div>
      </section>

      {/* Bottom 2-Column Split: Academic Phase Dynamics + Holiday & Bridge Calendar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-100">
              Four-Phase Academic Lifecycle Mechanics
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Mean attendance index and total daily footfall across Even &amp; Odd semesters.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400 bg-[#0D1422]">
                  <th className="py-2.5 px-5">Academic Phase</th>
                  <th className="py-2.5 px-3 text-right">Days</th>
                  <th className="py-2.5 px-3 text-right">Mean Index</th>
                  <th className="py-2.5 px-3 text-right">Avg Footfall</th>
                  <th className="py-2.5 px-5">Kitchen Guidance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {phaseSummaries.map((row) => (
                  <tr
                    key={row.phase}
                    onClick={() =>
                      setSelectedPhase(selectedPhase === row.phase ? 'ALL' : row.phase)
                    }
                    className={`cursor-pointer transition-colors ${
                      selectedPhase === row.phase
                        ? 'bg-amber-500/10 text-slate-100'
                        : 'hover:bg-slate-800/35 text-slate-300'
                    }`}
                  >
                    <td className="py-3 px-5 font-medium text-slate-100 whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{row.days}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-300">
                      {row.avgAttendance.toFixed(2)}x
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-sky-300">
                      {row.avgFootfall}
                    </td>
                    <td className="py-3 px-5 text-slate-400 leading-relaxed">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-5 bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-100">
              Karnataka Holidays &amp; Bridge-Day Spillovers
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Holidays drop weekday volume −78%; adjacent bridge travel days cut Lunch/Snacks −22%.
            </p>
          </div>
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-800/70">
            {holidayAndBridgeRows.map((day) => {
              const isHoliday = day.holidayName !== 'None';
              return (
                <div
                  key={day.date}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-800/35 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono tabular-nums text-slate-200">{day.date}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-400">{day.dayOfWeek.slice(0, 3)}</span>
                      <span className="text-slate-500">·</span>
                      <span className={isHoliday ? 'text-rose-400 font-medium' : 'text-amber-300 font-medium'}>
                        {isHoliday ? day.holidayName : 'Bridge / Pre-Holiday'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      Total footfall: {day.totalDailyFootfall} (Lunch {day.lunchFootfall} · Snacks {day.snacksFootfall})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLoadDayInSimulator(day)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-700 hover:border-amber-500/60 text-[11px] font-medium text-slate-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Forecast</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
