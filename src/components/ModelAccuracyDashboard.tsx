import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AnimatedNumber,
  MOTION_TOKENS,
  useInViewOnce,
} from '../utils/motion';

interface ConfusionMatrixReport {
  totalSamples: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  accuracyPct: number;
  precisionPct: number;
  recallPct: number;
  f1Pct: number;
}

export function ModelAccuracyDashboard() {
  const [sectionRef, sectionInView] = useInViewOnce<HTMLElement>();
  const [data, setData] = useState<ConfusionMatrixReport | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/model-accuracy', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((json: ConfusionMatrixReport) => setData(json))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') setError(true);
      });
    return () => controller.abort();
  }, []);

  return (
    <motion.section
      ref={sectionRef}
      aria-label="Model Accuracy — Confusion Matrix"
      data-testid="confusion-matrix-box"
      initial={{ opacity: 0, y: 16 }}
      animate={sectionInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
      transition={{ duration: MOTION_TOKENS.duration.reveal, ease: MOTION_TOKENS.easeEntrance }}
      className="bg-[#111412] border border-[#242925] rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-[#1F2420] bg-[#171B18] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">
          Model Accuracy — Confusion Matrix
        </h3>
        <div className="text-xs text-[#A6ABA7] font-mono tabular-nums whitespace-nowrap">
          {data ? (
            <>
              <AnimatedNumber
                value={data.totalSamples}
                initialStartRatio={0.6}
                format={(v) => Math.round(v).toLocaleString('en-IN')}
              />{' '}
              validation records · High vs. Standard demand
            </>
          ) : (
            'High vs. Standard demand'
          )}
        </div>
      </div>

      {!data && !error && (
        <div className="p-5 h-[196px] animate-pulse bg-[#111412]" aria-busy="true" />
      )}

      {error && !data && (
        <div className="p-5 text-xs text-[#A6ABA7]">
          Unable to load confusion matrix metrics.
        </div>
      )}

      {data && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.28, ease: MOTION_TOKENS.easeMicro }}
          className="divide-y divide-[#1E231F]"
        >
          {/* 2x2 Confusion Matrix */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E231F] bg-[#0F1210] text-[11px] font-semibold uppercase tracking-[0.09em] text-[#6F7571]">
                  <th className="py-3 px-5">Actual \ Predicted</th>
                  <th className="py-3 px-5 text-right">Predicted High</th>
                  <th className="py-3 px-5 text-right">Predicted Standard</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E231F]">
                <motion.tr
                  initial={{ opacity: 0, y: 8 }}
                  animate={sectionInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
                  transition={{
                    duration: 0.48,
                    delay: 0.05,
                    ease: MOTION_TOKENS.easeEntrance,
                  }}
                  className="hover:bg-[#171B18]/60 transition-colors"
                >
                  <th
                    scope="row"
                    className="py-3.5 px-5 font-medium text-white whitespace-nowrap"
                  >
                    Actual High
                  </th>
                  <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                    <span className="text-base font-bold text-[#8FA844]">
                      <AnimatedNumber
                        value={data.tp}
                        initialStartRatio={0.6}
                        format={(v) => Math.round(v).toLocaleString('en-IN')}
                      />
                    </span>
                    <span className="ml-2 text-[11px] uppercase tracking-[0.08em] text-[#6F7571]">
                      TP
                    </span>
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                    <span className="text-base font-semibold text-[#D44732]">
                      <AnimatedNumber
                        value={data.fn}
                        initialStartRatio={0.6}
                        format={(v) => Math.round(v).toLocaleString('en-IN')}
                      />
                    </span>
                    <span className="ml-2 text-[11px] uppercase tracking-[0.08em] text-[#6F7571]">
                      FN
                    </span>
                  </td>
                </motion.tr>
                <motion.tr
                  initial={{ opacity: 0, y: 8 }}
                  animate={sectionInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
                  transition={{
                    duration: 0.48,
                    delay: 0.05 + MOTION_TOKENS.stagger.row,
                    ease: MOTION_TOKENS.easeEntrance,
                  }}
                  className="hover:bg-[#171B18]/60 transition-colors"
                >
                  <th
                    scope="row"
                    className="py-3.5 px-5 font-medium text-white whitespace-nowrap"
                  >
                    Actual Standard
                  </th>
                  <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                    <span className="text-base font-semibold text-[#E5A924]">
                      <AnimatedNumber
                        value={data.fp}
                        initialStartRatio={0.6}
                        format={(v) => Math.round(v).toLocaleString('en-IN')}
                      />
                    </span>
                    <span className="ml-2 text-[11px] uppercase tracking-[0.08em] text-[#6F7571]">
                      FP
                    </span>
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                    <span className="text-base font-bold text-[#8FA844]">
                      <AnimatedNumber
                        value={data.tn}
                        initialStartRatio={0.6}
                        format={(v) => Math.round(v).toLocaleString('en-IN')}
                      />
                    </span>
                    <span className="ml-2 text-[11px] uppercase tracking-[0.08em] text-[#6F7571]">
                      TN
                    </span>
                  </td>
                </motion.tr>
              </tbody>
            </table>
          </div>

          {/* Derived Confusion Matrix Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:gap-px bg-[#1E231F]">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={sectionInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
              transition={{
                duration: 0.52,
                delay: 0.08,
                ease: MOTION_TOKENS.easeEntrance,
              }}
              className="bg-[#111412] px-5 py-4 space-y-1"
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#6F7571]">
                Accuracy
              </p>
              <p className="font-mono tabular-nums text-xl font-bold text-[#8FA844]">
                <AnimatedNumber
                  value={data.accuracyPct}
                  initialStartRatio={0.65}
                  format={(v) => `${v.toFixed(1)}%`}
                />
              </p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={sectionInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
              transition={{
                duration: 0.52,
                delay: 0.08 + MOTION_TOKENS.stagger.card,
                ease: MOTION_TOKENS.easeEntrance,
              }}
              className="bg-[#111412] px-5 py-4 space-y-1"
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#6F7571]">
                Precision
              </p>
              <p className="font-mono tabular-nums text-xl font-bold text-white">
                <AnimatedNumber
                  value={data.precisionPct}
                  initialStartRatio={0.65}
                  format={(v) => `${v.toFixed(1)}%`}
                />
              </p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={sectionInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
              transition={{
                duration: 0.52,
                delay: 0.08 + MOTION_TOKENS.stagger.card * 2,
                ease: MOTION_TOKENS.easeEntrance,
              }}
              className="bg-[#111412] px-5 py-4 space-y-1"
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#6F7571]">
                Recall
              </p>
              <p className="font-mono tabular-nums text-xl font-bold text-white">
                <AnimatedNumber
                  value={data.recallPct}
                  initialStartRatio={0.65}
                  format={(v) => `${v.toFixed(1)}%`}
                />
              </p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={sectionInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
              transition={{
                duration: 0.52,
                delay: 0.08 + MOTION_TOKENS.stagger.card * 3,
                ease: MOTION_TOKENS.easeEntrance,
              }}
              className="bg-[#111412] px-5 py-4 space-y-1"
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#6F7571]">
                F1 Score
              </p>
              <p className="font-mono tabular-nums text-xl font-bold text-[#E5A924]">
                <AnimatedNumber
                  value={data.f1Pct}
                  initialStartRatio={0.65}
                  format={(v) => `${v.toFixed(1)}%`}
                />
              </p>
            </motion.div>
          </div>
        </motion.div>
      )}
    </motion.section>
  );
}
