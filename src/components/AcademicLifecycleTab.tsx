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
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-[#1F2420]">
        <div className="space-y-1.5">
          <span className="inline-block rounded-md bg-[#728538]/20 border border-[#728538]/40 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#8FA844]">
            365-Day Analytics
          </span>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-[-0.02em] text-white">
            Academic Lifecycle &amp; Karnataka Holiday Explorer
          </h2>
          <p className="text-xs sm:text-sm text-[#A6ABA7]">
            365-day trajectory of semester attendance index, daily canteen footfall, festival closures, and bridge-day spillovers.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#111412] border border-[#242925] rounded-full self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('attendance')}
            className={`px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] rounded-full transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'attendance'
                ? 'bg-[#728538] text-white'
                : 'text-[#A6ABA7] hover:text-white'
            }`}
          >
            Footfall &amp; Attendance
          </button>
          <button
            type="button"
            onClick={() => setViewMode('slots')}
            className={`px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] rounded-full transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'slots'
                ? 'bg-[#728538] text-white'
                : 'text-[#A6ABA7] hover:text-white'
            }`}
          >
            Breakfast / Lunch / Snacks
          </button>
        </div>
      </div>

      {/* Phase Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedPhase('ALL')}
          className={`px-4 py-1.5 rounded-full text-[11px] font-semibold uppercase tracking-[0.08em] border transition-colors whitespace-nowrap cursor-pointer ${
            selectedPhase === 'ALL'
              ? 'bg-[#728538] border-[#728538] text-white'
              : 'bg-transparent border-[#2E342F] text-[#A6ABA7] hover:text-white hover:border-[#728538]/60'
          }`}
        >
          Full 365 Days
        </button>
        {ACADEMIC_PHASES.map((phase) => (
          <button
            key={phase}
            type="button"
            onClick={() => setSelectedPhase(phase)}
            className={`px-4 py-1.5 rounded-full text-[11px] font-semibold uppercase tracking-[0.08em] border transition-colors whitespace-nowrap cursor-pointer ${
              selectedPhase === phase
                ? 'bg-[#728538] border-[#728538] text-white'
                : 'bg-transparent border-[#2E342F] text-[#A6ABA7] hover:text-white hover:border-[#728538]/60'
            }`}
          >
            {ACADEMIC_PHASE_LABELS[phase]}
          </button>
        ))}
      </div>

      {/* 365-Day Interactive Timeline Chart */}
      <section
        data-source={csvTimeline ? 'csv' : 'fallback'}
        className="bg-[#111412] border border-[#242925] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">
              {selectedPhase === 'ALL'
                ? `Full-Year Campus Footfall & Attendance Curve (${rangeLabel})`
                : `${ACADEMIC_PHASE_LABELS[selectedPhase]} Window (${filteredTimeline.length} days)`}
            </h3>
            <p className="text-xs text-[#A6ABA7] mt-0.5">
              Hover any day to inspect weather, holiday markers, and meal-slot footfalls. Key Karnataka festivals marked in roasted red.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#A6ABA7] shrink-0">
            {viewMode === 'attendance' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#728538]" aria-hidden="true" />
                  Daily Footfall
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-0.5 bg-[#E5A924]" aria-hidden="true" />
                  Attendance Index
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D44732]" aria-hidden="true" />
                  Karnataka Holiday
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#728538]" aria-hidden="true" />
                  Lunch
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#E5A924]" aria-hidden="true" />
                  Snacks
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#6B7280]" aria-hidden="true" />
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
              <CartesianGrid strokeDasharray="3 3" stroke="#1F2420" vertical={false} />
              <XAxis
                dataKey="monthLabel"
                minTickGap={28}
                tick={{ fill: '#A6ABA7', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={{ stroke: '#242925' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="left"
                tick={{ fill: '#A6ABA7', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
              />
              {viewMode === 'attendance' && (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0.3, 1.15]}
                  tick={{ fill: '#E5A924', fontSize: 11, fontFamily: 'JetBrains Mono' }}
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
                    <div className="bg-[#161A17] border border-[#2D332E] rounded-lg p-3 text-xs space-y-1.5 max-w-[260px]">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-mono font-semibold text-white">
                          {pt.date} ({pt.dayOfWeek.slice(0, 3)})
                        </span>
                        <span className="text-[#E5A924] font-mono tabular-nums">
                          {pt.semesterAttendanceIndex.toFixed(2)}x
                        </span>
                      </div>
                      <p className="text-[#A6ABA7]">
                        {ACADEMIC_PHASE_LABELS[pt.academicPhase]} · {pt.weather} ({pt.temperatureC}°C)
                      </p>
                      {pt.holidayName !== 'None' && (
                        <p className="text-[#D44732] font-medium">Holiday: {pt.holidayName}</p>
                      )}
                      {pt.isBridgeOrPreHoliday && pt.holidayName === 'None' && (
                        <p className="text-[#E5A924] font-medium">Pre-Holiday / Bridge Travel Day</p>
                      )}
                      {pt.eventScale !== 'None' && (
                        <p className="text-[#8FA844] font-medium">Campus Event: {pt.eventScale}</p>
                      )}
                      <div className="pt-1.5 border-t border-[#242925] grid grid-cols-3 gap-2 font-mono tabular-nums">
                        <div>
                          <span className="block text-[10px] text-[#6F7571]">Bkfst</span>
                          <span className="text-[#A6ABA7]">{pt.breakfastFootfall}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-[#6F7571]">Lunch</span>
                          <span className="text-[#8FA844]">{pt.lunchFootfall}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-[#6F7571]">Snacks</span>
                          <span className="text-[#E5A924]">{pt.snacksFootfall}</span>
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
                    stroke="#728538"
                    fill="#728538"
                    fillOpacity={0.2}
                    strokeWidth={1.75}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="semesterAttendanceIndex"
                    stroke="#E5A924"
                    strokeWidth={2}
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
                      fill="#D44732"
                      stroke="#111412"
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
                    stroke="#728538"
                    fill="#728538"
                    fillOpacity={0.34}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="snacksFootfall"
                    stackId="1"
                    stroke="#E5A924"
                    fill="#E5A924"
                    fillOpacity={0.26}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="breakfastFootfall"
                    stackId="1"
                    stroke="#6B7280"
                    fill="#6B7280"
                    fillOpacity={0.26}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Key Karnataka Holiday Callout Strip */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3.5 border-t border-[#1F2420] text-xs">
          <span className="text-[#6F7571] text-[11px] font-semibold uppercase tracking-[0.09em]">
            Highlighted Festivals:
          </span>
          {timeline
            .filter((d) => KEY_MARKER_HOLIDAYS.has(d.holidayName))
            .map((h) => (
              <button
                key={h.date}
                type="button"
                onClick={() => onLoadDayInSimulator(h)}
                className="inline-flex items-center gap-1.5 text-[#A6ABA7] hover:text-white transition-colors cursor-pointer"
              >
                <span className="font-mono text-[#D44732]">{h.monthLabel}</span>
                <span>{h.holidayName}</span>
              </button>
            ))}
        </div>
      </section>

      {/* Bottom 2-Column Split: Academic Phase Dynamics + Holiday & Bridge Calendar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-[#111412] border border-[#242925] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#1F2420] bg-[#171B18]">
            <h3 className="text-sm font-semibold text-white">
              Four-Phase Academic Lifecycle Mechanics
            </h3>
            <p className="text-xs text-[#A6ABA7] mt-0.5">
              Mean attendance index and total daily footfall across Even &amp; Odd semesters.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E231F] text-[11px] font-semibold uppercase tracking-[0.09em] text-[#6F7571] bg-[#0F1210]">
                  <th className="py-3 px-5">Academic Phase</th>
                  <th className="py-3 px-3 text-right">Days</th>
                  <th className="py-3 px-3 text-right">Mean Index</th>
                  <th className="py-3 px-3 text-right">Avg Footfall</th>
                  <th className="py-3 px-5">Kitchen Guidance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E231F]">
                {phaseSummaries.map((row) => (
                  <tr
                    key={row.phase}
                    onClick={() =>
                      setSelectedPhase(selectedPhase === row.phase ? 'ALL' : row.phase)
                    }
                    className={`cursor-pointer transition-colors ${
                      selectedPhase === row.phase
                        ? 'bg-[#728538]/15 text-white'
                        : 'hover:bg-[#171B18] text-[#A6ABA7]'
                    }`}
                  >
                    <td className="py-3.5 px-5 font-medium text-white whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-white">
                      {row.days}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#E5A924]">
                      {row.avgAttendance.toFixed(2)}x
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#8FA844]">
                      {row.avgFootfall}
                    </td>
                    <td className="py-3.5 px-5 text-[#A6ABA7] leading-relaxed">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-5 bg-[#111412] border border-[#242925] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#1F2420] bg-[#171B18]">
            <h3 className="text-sm font-semibold text-white">
              Karnataka Holidays &amp; Bridge-Day Spillovers
            </h3>
            <p className="text-xs text-[#A6ABA7] mt-0.5">
              Holidays drop weekday volume −78%; adjacent bridge travel days cut Lunch/Snacks −22%.
            </p>
          </div>
          <div className="max-h-[380px] overflow-y-auto divide-y divide-[#1E231F]">
            {holidayAndBridgeRows.map((day) => {
              const isHoliday = day.holidayName !== 'None';
              return (
                <div
                  key={day.date}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#171B18] transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono tabular-nums text-white">{day.date}</span>
                      <span className="text-[#6F7571]">·</span>
                      <span className="text-[#A6ABA7]">{day.dayOfWeek.slice(0, 3)}</span>
                      <span className="text-[#6F7571]">·</span>
                      <span
                        className={
                          isHoliday
                            ? 'text-[#D44732] font-medium'
                            : 'text-[#E5A924] font-medium'
                        }
                      >
                        {isHoliday ? day.holidayName : 'Bridge / Pre-Holiday'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6F7571] font-mono tabular-nums">
                      Total footfall: {day.totalDailyFootfall} (Lunch {day.lunchFootfall} · Snacks {day.snacksFootfall})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLoadDayInSimulator(day)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#2E342F] hover:border-[#728538] hover:bg-[#728538] text-[11px] font-semibold uppercase tracking-[0.07em] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
