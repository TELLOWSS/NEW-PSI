import React, { useEffect, useRef, useState } from 'react';

interface AnimatedNumberProps {
  value: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  className?: string;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  suffix = '',
  prefix = '',
  durationMs = 360,
  className = '',
}) => {
  const safeTarget = Number.isFinite(value) ? Math.round(value) : 0;
  const [displayValue, setDisplayValue] = useState(safeTarget);
  const prevRef = useRef(safeTarget);

  useEffect(() => {
    const start = prevRef.current;
    prevRef.current = safeTarget;
    if (start === safeTarget) {
      setDisplayValue(safeTarget);
      return;
    }

    if (typeof window === 'undefined') {
      setDisplayValue(safeTarget);
      return;
    }

    const reduced =
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ||
      document.documentElement.dataset.psiMotionPaused === 'true' ||
      document.documentElement.dataset.psiSunlight === 'true';

    if (reduced) {
      setDisplayValue(safeTarget);
      return;
    }

    let rafId = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - t0) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(start + (safeTarget - start) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [safeTarget, durationMs]);

  return (
    <span className={`tabular-nums ${className}`.trim()}>
      {prefix}
      {displayValue.toLocaleString('ko-KR')}
      {suffix}
    </span>
  );
};
