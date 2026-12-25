import { useEffect, useState } from 'react';
import { useReduceMotion } from '../hooks/useReduceMotion';

const STEP_MS = 180;

/** Slow brightness for each star group (FR-GA-08). Stays at 1 with reduce motion. */
export function useTwinkle(groups: number): number[] {
  const reduceMotion = useReduceMotion();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (reduceMotion || groups === 0) return undefined;
    const timer = setInterval(() => setTick((value) => value + 1), STEP_MS);
    return () => clearInterval(timer);
  }, [reduceMotion, groups]);
  return Array.from({ length: groups }, (_, i) =>
    reduceMotion ? 1 : 0.78 + 0.22 * Math.cos((tick * STEP_MS) / (700 + i * 210) + i * 2),
  );
}
