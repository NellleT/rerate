export const isAbort = (error) => error?.name === 'AbortError';

const abortError = () => new DOMException('Aborted', 'AbortError');

export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? abortError());
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Runs `worker` over `items` with at most `concurrency` in flight.
 * The worker is expected to handle its own errors; anything it throws
 * (cancellation included) stops the whole run.
 */
export async function runPool(items, worker, { concurrency = 4, signal, onProgress } = {}) {
  let cursor = 0;
  let done = 0;

  const lane = async () => {
    while (cursor < items.length) {
      signal?.throwIfAborted();
      const index = cursor++;
      await worker(items[index], index);
      onProgress?.(++done, items.length);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane));
}

/** Retries `fn` with jittered exponential backoff while `isRetryable(error)` holds. */
export async function withRetry(fn, { retries = 3, baseMs = 1000, signal, isRetryable = () => false } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (isAbort(error) || attempt >= retries || !isRetryable(error)) throw error;
      await sleep(baseMs * 2 ** attempt * (0.8 + Math.random() * 0.4), signal);
    }
  }
}
