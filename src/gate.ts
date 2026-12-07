/**
 * FIFO concurrency gate: at most `limit` jobs run at once, the rest wait in
 * arrival order. Bounds how many requests the local model server receives.
 */
export type Gate = {
  run<T>(job: () => Promise<T>): Promise<T>;
  stats(): { running: number; queued: number; limit: number };
};

export function createGate(limit: number): Gate {
  const max = Math.max(1, Math.floor(limit));
  let running = 0;
  const waiting: Array<() => void> = [];

  const acquire = (): Promise<void> => {
    if (running < max) {
      running++;
      return Promise.resolve();
    }
    // The releasing job hands its slot over, so `running` stays unchanged.
    return new Promise((resolve) => waiting.push(resolve));
  };

  const release = (): void => {
    const next = waiting.shift();
    if (next) next();
    else running--;
  };

  return {
    async run(job) {
      await acquire();
      try {
        return await job();
      } finally {
        release();
      }
    },
    stats: () => ({ running, queued: waiting.length, limit: max }),
  };
}
