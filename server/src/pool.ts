export interface PoolItemOutcome<R> {
  status: 'fulfilled' | 'rejected';
  value?: R;
  error?: string;
}

/**
 * Bounded-concurrency async worker pool that preserves exact input ordering
 * and isolates individual task errors so one failed image does not abort a batch.
 */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<PoolItemOutcome<R>[]> {
  if (items.length === 0) return [];
  const cap = Math.max(1, Math.min(concurrency, items.length));
  const results: PoolItemOutcome<R>[] = new Array(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) return;
      try {
        const value = await worker(items[idx], idx);
        results[idx] = { status: 'fulfilled', value };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        results[idx] = { status: 'rejected', error: message };
      }
    }
  }

  await Promise.all(Array.from({ length: cap }, () => runWorker()));
  return results;
}
