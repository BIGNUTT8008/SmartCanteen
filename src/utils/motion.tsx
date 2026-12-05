import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { motion } from 'motion/react';

/**
 * Centralized Motion Language & Timing Tokens
 * Calm, weighted, hardware-editorial motion curves.
 */
export const MOTION_TOKENS = {
  easeEntrance: [0.22, 1, 0.36, 1] as const,
  easeMicro: [0.25, 1, 0.5, 1] as const,
  duration: {
    micro: 0.2,
    state: 0.22,
    pill: 0.28,
    scaleIndicator: 0.35,
    reveal: 0.62,
    headline: 0.64,
    chart: 0.85,
    countInitialMs: 900,
    countUpdateMs: 520,
  },
  stagger: {
    headlineLine: 0.1,
    subtitleOffset: 0.12,
    card: 0.09,
    step: 0.1,
    row: 0.055,
  },
  viewport: {
    threshold: 0.18,
  },
} as const;

/**
 * Cubic-bezier-inspired smooth deceleration curve for rAF numeric interpolation.
 * Closely tracks cubic-bezier(0.22, 1, 0.36, 1).
 */
function easeOutEditorial(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3.2);
}

/**
 * Reactive hook tracking `(prefers-reduced-motion: reduce)`.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * One-shot IntersectionObserver reveal hook.
 * Triggers once when an element crosses ~18% into the viewport (or immediately if
 * already in view on load or when reduced motion is enabled). Never strands elements invisible.
 */
export function useInViewOnce<T extends Element>(
  threshold: number = MOTION_TOKENS.viewport.threshold
): [RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const reducedMotion = useReducedMotion();
  const [inView, setInView] = useState<boolean>(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      setInView(true);
      return;
    }
    if (inView) return;

    const node = ref.current;
    if (!node) return;

    // Immediate viewport presence check so elements visible on load never stall
    const rect = node.getBoundingClientRect();
    const viewportHeight =
      window.innerHeight || document.documentElement.clientHeight || 800;
    if (rect.top < viewportHeight * 0.94 && rect.bottom > 0) {
      setInView(true);
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    // Clamp threshold for very tall elements so they always trigger cleanly
    const effectiveThreshold =
      rect.height > viewportHeight * 0.85 ? Math.min(threshold, 0.08) : threshold;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.intersectionRatio >= effectiveThreshold) {
            setInView(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        threshold: [effectiveThreshold],
        rootMargin: '0px 0px -4% 0px',
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [inView, reducedMotion, threshold]);

  return [ref, inView];
}

/**
 * Ultra-subtle scroll parallax offset (±maxOffsetPx) driven via passive scroll + rAF.
 * Disabled automatically under prefers-reduced-motion.
 */
export function useSubtleParallax(
  containerRef: RefObject<HTMLElement | null>,
  maxOffsetPx: number = 14
): number {
  const reducedMotion = useReducedMotion();
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined') {
      setOffset(0);
      return;
    }

    let frameId = 0;

    const update = () => {
      frameId = 0;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      // Normalized progress [-1, 1] as section travels through viewport
      const centerRatio = (rect.top + rect.height * 0.5 - vh * 0.5) / (vh + rect.height);
      const clamped = Math.max(-1, Math.min(1, centerRatio));
      setOffset(Number((clamped * -maxOffsetPx).toFixed(2)));
    };

    const onScroll = () => {
      if (!frameId) {
        frameId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [containerRef, maxOffsetPx, reducedMotion]);

  return offset;
}

interface AnimatedNumberProps {
  value: number;
  format?: (value: number) => string;
  /** Fraction of target to start initial scroll count-up from (0 = count from 0, 0.7 = count from 70%) */
  initialStartRatio?: number;
  initialDurationMs?: number;
  updateDurationMs?: number;
  className?: string;
}

/**
 * Smooth rolling numeric counter:
 * - On initial viewport entry: rolls from `value * initialStartRatio` -> `value` over 900ms.
 * - On live updates: smoothly interpolates from previous displayed value -> new value over 520ms.
 * - Enforces tabular-nums to prevent horizontal digit jitter.
 */
export function AnimatedNumber({
  value,
  format = (v) => String(Math.round(v)),
  initialStartRatio = 0.65,
  initialDurationMs = MOTION_TOKENS.duration.countInitialMs,
  updateDurationMs = MOTION_TOKENS.duration.countUpdateMs,
  className,
}: AnimatedNumberProps) {
  const reducedMotion = useReducedMotion();
  const [spanRef, inView] = useInViewOnce<HTMLSpanElement>(0.15);
  const [displayValue, setDisplayValue] = useState<number>(() =>
    reducedMotion ? value : value * initialStartRatio
  );

  const currentValRef = useRef<number>(displayValue);
  const hasEnteredRef = useRef<boolean>(false);

  useEffect(() => {
    currentValRef.current = displayValue;
  }, [displayValue]);

  useEffect(() => {
    if (reducedMotion) {
      setDisplayValue(value);
      currentValRef.current = value;
      hasEnteredRef.current = true;
      return;
    }

    if (!inView) {
      // Keep baseline aligned if value changes before the element scrolls into view
      const baseline = value * initialStartRatio;
      setDisplayValue(baseline);
      currentValRef.current = baseline;
      return;
    }

    const isInitialReveal = !hasEnteredRef.current;
    hasEnteredRef.current = true;

    const from = isInitialReveal ? value * initialStartRatio : currentValRef.current;
    const to = value;

    if (Math.abs(to - from) < 1e-4) {
      setDisplayValue(to);
      currentValRef.current = to;
      return;
    }

    const duration = isInitialReveal ? initialDurationMs : updateDurationMs;
    const startTime = performance.now();
    let frameId = 0;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = easeOutEditorial(progress);
      const next = from + (to - from) * eased;
      currentValRef.current = next;
      setDisplayValue(next);

      if (progress < 1) {
        frameId = window.requestAnimationFrame(step);
      } else {
        currentValRef.current = to;
        setDisplayValue(to);
      }
    };

    frameId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameId);
  }, [value, inView, reducedMotion, initialStartRatio, initialDurationMs, updateDurationMs]);

  return (
    <span
      ref={spanRef}
      className={className ? `tabular-nums ${className}` : 'tabular-nums'}
    >
      {format(displayValue)}
    </span>
  );
}

interface RevealProps {
  children: ReactNode;
  delay?: number;
  duration?: number;
  y?: number;
  scale?: number;
  initialOpacity?: number;
  immediate?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Scroll-triggered entrance wrapper (GPU transform + opacity only).
 */
export function Reveal({
  children,
  delay = 0,
  duration = MOTION_TOKENS.duration.reveal,
  y = 16,
  scale = 1,
  initialOpacity = 0,
  immediate = false,
  className,
  style,
}: RevealProps) {
  const reducedMotion = useReducedMotion();
  const [ref, inView] = useInViewOnce<HTMLDivElement>();
  const isVisible = immediate || inView;

  if (reducedMotion) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: initialOpacity, y, scale }}
      animate={
        isVisible
          ? { opacity: 1, y: 0, scale: 1 }
          : { opacity: initialOpacity, y, scale }
      }
      transition={{
        duration,
        delay,
        ease: MOTION_TOKENS.easeEntrance,
      }}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  );
}

interface RevealLineProps {
  children: ReactNode;
  delay?: number;
  visible?: boolean;
  inline?: boolean;
  className?: string;
}

/**
 * Progressive typography line/phrase reveal:
 * Transitions smoothly from opacity 0.12 + translateY(14px) to opacity 1 + translateY(0).
 */
export function RevealLine({
  children,
  delay = 0,
  visible = true,
  inline = false,
  className,
}: RevealLineProps) {
  const reducedMotion = useReducedMotion();

  if (reducedMotion) {
    return <span className={className}>{children}</span>;
  }

  return (
    <motion.span
      initial={{ opacity: 0.12, y: 14 }}
      animate={visible ? { opacity: 1, y: 0 } : { opacity: 0.12, y: 14 }}
      transition={{
        duration: MOTION_TOKENS.duration.headline,
        delay,
        ease: MOTION_TOKENS.easeEntrance,
      }}
      className={
        inline
          ? `inline-block ${className ?? ''}`.trim()
          : `block ${className ?? ''}`.trim()
      }
    >
      {children}
    </motion.span>
  );
}

interface SlidingPillProps {
  layoutId: string;
  className: string;
  duration?: number;
}

/**
 * Shared-layout GPU pill/underline indicator for segmented controls, nav tabs, and scale bars.
 */
export function SlidingPill({
  layoutId,
  className,
  duration = MOTION_TOKENS.duration.pill,
}: SlidingPillProps) {
  return (
    <motion.span
      layoutId={layoutId}
      aria-hidden="true"
      transition={{
        duration,
        ease: MOTION_TOKENS.easeMicro,
      }}
      className={className}
    />
  );
}
