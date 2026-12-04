import { isAbort, runPool, sleep, withRetry } from './lib/async.js';

const RESOLVE_CONCURRENCY = 4;
const RATE_CONCURRENCY = 2;
const RATE_GAP_MS = 150; // be a polite client: ~10 ratings per second at most

/**
 * Letterboxd → IMDb.
 *   1. find the IMDb ID of every film,
 *   2. read the ratings already on IMDb (skip identical ones, optionally keep different ones),
 *   3. set the rest.
 * Safe to run again after a stop or failure: identical ratings are skipped.
 *
 * @param {object[]} items   rated titles from readers.js
 * @param {object}   deps
 * @param {(item, signal) => Promise<string|null>} deps.resolve   item → IMDb ID
 * @param {{ getMyRatings: Function, rate: Function }} deps.imdb
 */
export async function transferToImdb(items, { resolve, imdb, keepExisting = true, signal, onPhase, onProgress }) {
  const report = { rated: [], unchanged: [], kept: [], notFound: [], failed: [], stopped: false };

  try {
    onPhase?.('resolve', items.length);
    const byImdbId = new Map();
    const position = new Map();
    await runPool(
      items,
      async (item, index) => {
        const imdbId = await resolve(item, signal).catch((e) => {
          if (isAbort(e)) throw e;
          return null;
        });
        if (!imdbId) {
          report.notFound.push(item);
        } else if (!position.has(imdbId) || index > position.get(imdbId)) {
          // Two entries for one IMDb title: the one further down the file wins,
          // whichever lookup happened to finish first.
          position.set(imdbId, index);
          byImdbId.set(imdbId, { ...item, imdbId });
        }
      },
      { concurrency: RESOLVE_CONCURRENCY, signal, onProgress },
    );

    const resolved = [...byImdbId.values()];
    onPhase?.('check', resolved.length);
    const current = await imdb.getMyRatings(
      resolved.map((it) => it.imdbId),
      { signal, onProgress },
    );

    const todo = [];
    for (const item of resolved) {
      const now = current.get(item.imdbId) ?? null;
      if (now === item.ten) report.unchanged.push(item);
      else if (now !== null && keepExisting) report.kept.push({ ...item, current: now });
      else todo.push(item);
    }

    onPhase?.('rate', todo.length);
    await runPool(
      todo,
      async (item) => {
        try {
          await withRetry(() => imdb.rate(item.imdbId, item.ten), {
            signal,
            retries: 4,
            isRetryable: (e) => e?.code === 'busy' || e?.code === 'network',
          });
          report.rated.push(item);
        } catch (e) {
          if (isAbort(e) || e?.code === 'auth') throw e;
          report.failed.push({ ...item, error: e?.message ?? String(e) });
        }
        await sleep(RATE_GAP_MS, signal);
      },
      { concurrency: RATE_CONCURRENCY, signal, onProgress },
    );
  } catch (e) {
    if (!isAbort(e)) throw e;
    report.stopped = true;
  }

  return report;
}
