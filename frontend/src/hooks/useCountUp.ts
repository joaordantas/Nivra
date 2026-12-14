import { useEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "../utils/motion";

/**
 * Eases a number from where it was to `target` (first time: from 0) so a
 * figure "settles" instead of popping in. Returns the target at once when
 * the person asked for less motion, and always ends exactly on the target.
 */
export function useCountUp(target: number, { duration = 700, enabled = true } = {}): number {
  const [value, setValue] = useState(() => (enabled && !prefersReducedMotion() ? 0 : target));
  const fromRef = useRef(value);

  useEffect(() => {
    if (!enabled || prefersReducedMotion() || !Number.isFinite(target)) {
      fromRef.current = target;
      setValue(target);
      return;
    }
    const from = fromRef.current;
    if (from === target) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = progress < 1 ? from + (target - from) * eased : target;
      fromRef.current = next;
      setValue(next);
      if (progress < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [target, duration, enabled]);

  return value;
}
