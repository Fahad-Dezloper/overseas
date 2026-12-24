/**
 * Calls `onStuck` when a worker makes no progress for `limit` checks in a row, for example because a
 * server never answered. It counts checks instead of reading the clock, so a computer that slept is not
 * mistaken for a stuck one.
 */
export function watchdog(workers: Record<string, () => number>, onStuck: (name: string) => void, limit = 10) {
  const seen = new Map<string, { steps: number; still: number }>();
  return () => {
    for (const [name, read] of Object.entries(workers)) {
      const steps = read();
      const last = seen.get(name);
      const still = last?.steps === steps ? last.still + 1 : 0;
      seen.set(name, { steps, still });
      if (still === limit) onStuck(name);
    }
  };
}
