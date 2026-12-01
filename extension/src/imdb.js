// IMDb has no public write API and no import. Ratings are set with the same
// GraphQL mutation the "Rate" button on imdb.com sends, executed from inside
// an imdb.com tab — so the request carries the user's own login session and
// we never see or need a password.

import { withRetry } from './lib/async.js';
import { HttpError } from './lib/http.js';

const ENDPOINT = 'https://api.graphql.imdb.com/';
const HOME = 'https://www.imdb.com/';
const BATCH = 25;

const RATE_TITLE = `mutation UpdateTitleRating($rating: Int!, $titleId: ID!) {
  rateTitle(input: { rating: $rating, titleId: $titleId }) { rating { value } }
}`;
const MY_RATINGS = `query MyRatings($ids: [ID!]!) {
  titles(ids: $ids) { id userRating { value } }
}`;
const POSTERS = `query Posters($ids: [ID!]!) {
  titles(ids: $ids) { id primaryImage { url } }
}`;

export class ImdbError extends Error {
  /** @param {'auth' | 'busy' | 'network' | 'api'} code */
  constructor(code, message) {
    super(message);
    this.name = 'ImdbError';
    this.code = code;
  }
}

const retryable = (e) => e?.code === 'busy' || e?.code === 'network';

/**
 * Sends one GraphQL request from an imdb.com page. Must be self-contained: the
 * extension serializes it into an imdb.com tab, the userscript calls it as is.
 * Either way it runs on imdb.com, so the request goes out with the page's
 * origin and cookies, exactly like the site's own.
 */
export async function requestFromImdbPage(body) {
  const sessionId = document.cookie
    .split(';')
    .map((c) => c.trim().split('='))
    .find(([name]) => name === 'session-id')?.[1];

  const headers = { 'content-type': 'application/json', 'x-imdb-client-name': 'imdb-web-next' };
  if (sessionId) headers['x-amzn-sessionid'] = sessionId;

  try {
    const res = await fetch('https://api.graphql.imdb.com/', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(body),
    });
    const text = await res.text();
    try {
      return { status: res.status, json: JSON.parse(text) };
    } catch {
      return { status: res.status, json: null };
    }
  } catch (error) {
    return { status: 0, error: String(error) };
  }
}

const isAuthError = (e) =>
  /authenticat|not logged in|unauthori[sz]ed/i.test(e?.message ?? '') ||
  ['UNAUTHENTICATED', 'UNAUTHORIZED'].includes(e?.extensions?.code);

/** Maps a raw GraphQL response to data or a typed ImdbError. */
export function interpretResponse(response) {
  if (!response || response.status === 0) {
    throw new ImdbError('network', 'IMDb не отвечает. Проверьте подключение к интернету.');
  }
  const { status, json } = response;
  const errors = json?.errors ?? [];

  if (errors.some(isAuthError) || status === 401) throw new ImdbError('auth', 'Нужно войти в IMDb.');
  if (status === 429 || status >= 500 || (status === 403 && !json)) {
    throw new ImdbError('busy', `IMDb временно ограничил запросы (HTTP ${status}).`);
  }
  if (!json?.data) throw new ImdbError('api', errors[0]?.message ?? `Неожиданный ответ IMDb (HTTP ${status}).`);
  return { data: json.data, errors };
}

function waitForLoad(tabId, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      error ? reject(error) : resolve();
    };
    const onUpdated = (id, info) => {
      if (id === tabId && info.status === 'complete') finish();
    };
    const timer = setTimeout(() => finish(new ImdbError('network', 'IMDb слишком долго открывается.')), timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId).then(
      (tab) => tab.status === 'complete' && finish(),
      () => finish(new ImdbError('network', 'Вкладку IMDb закрыли.')),
    );
  });
}

/**
 * The user's ratings on IMDb, over any `call(query, variables, operationName)`
 * that returns interpretResponse() output.
 */
function ratingsClient(call) {
  async function getMyRatings(ids, { signal, onProgress } = {}) {
    const ratings = new Map();
    for (let i = 0; i < ids.length; i += BATCH) {
      signal?.throwIfAborted();
      const { data } = await withRetry(
        () => call(MY_RATINGS, { ids: ids.slice(i, i + BATCH) }, 'MyRatings'),
        { signal, isRetryable: retryable },
      );
      for (const title of data.titles ?? []) {
        if (title?.id) ratings.set(title.id, title.userRating?.value ?? null);
      }
      onProgress?.(Math.min(i + BATCH, ids.length), ids.length);
    }
    return ratings;
  }

  return {
    getMyRatings,

    /** Throws ImdbError('auth') when the browser isn't signed in to IMDb. */
    async checkAuth() {
      await getMyRatings(['tt0111161']);
    },

    async rate(imdbId, value) {
      const { data, errors } = await call(RATE_TITLE, { rating: value, titleId: imdbId }, 'UpdateTitleRating');
      if (data?.rateTitle?.rating?.value !== value) {
        throw new ImdbError('api', errors[0]?.message ?? 'IMDb не принял оценку.');
      }
    },
  };
}

/** For code that already runs on imdb.com (the userscript): requests go straight from the page. */
export function createPageImdbSession() {
  const call = async (query, variables, operationName) =>
    interpretResponse(await requestFromImdbPage({ query, variables, operationName }));
  return {
    ...ratingsClient(call),
    async close() {},
  };
}

/** A background imdb.com tab used as the "client" for authenticated requests. */
export function createImdbSession() {
  let tabId = null;

  async function ensureTab() {
    if (tabId !== null) {
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (tab?.url?.startsWith(HOME)) {
        if (tab.status !== 'complete') await waitForLoad(tabId);
        return tabId;
      }
      tabId = null; // closed or navigated away — it's the user's tab now
    }
    const tab = await chrome.tabs.create({ url: HOME, active: false });
    tabId = tab.id;
    await waitForLoad(tabId);
    return tabId;
  }

  async function call(query, variables, operationName) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const target = { tabId: await ensureTab() };
      let injected;
      try {
        injected = await chrome.scripting.executeScript({
          target,
          func: requestFromImdbPage,
          args: [{ query, variables, operationName }],
        });
      } catch {
        tabId = null; // tab was closed/discarded mid-flight: open a fresh one
        continue;
      }
      return interpretResponse(injected?.[0]?.result);
    }
    throw new ImdbError('network', 'Не удалось открыть вкладку IMDb.');
  }

  return {
    ...ratingsClient(call),

    async close() {
      if (tabId !== null) await chrome.tabs.remove(tabId).catch(() => {});
      tabId = null;
    },
  };
}

// ---------------------------------------------------------------------------
// Anonymous lookups — plain fetches from the extension page.

const NOT_RATEABLE_HERE = new Set(['tvEpisode', 'videoGame', 'podcastSeries', 'podcastEpisode', 'musicVideo']);

export const normalizeTitle = (s = '') =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Picks a suggestion only on an exact title match with the same year (±1). */
export function pickSuggestion(candidates, title, year) {
  const wanted = normalizeTitle(title);
  const matches = candidates.filter(
    (c) => /^tt\d+$/.test(c.id) && !NOT_RATEABLE_HERE.has(c.qid) && normalizeTitle(c.l) === wanted,
  );
  const within = (delta) =>
    matches.find((c) => year == null || (c.y != null && Math.abs(c.y - year) <= delta));
  return (within(0) ?? within(1))?.id ?? null;
}

/** Fallback when a Letterboxd page can't be read: IMDb's own search suggestions. */
export async function searchImdb(title, year, { signal, fetchImpl = fetch } = {}) {
  const query = `${normalizeTitle(title)} ${year ?? ''}`.trim();
  const url = `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(query)}.json`;
  const res = await fetchImpl(url, { signal });
  if (!res.ok) throw new HttpError(res.status, url);
  const { d = [] } = await res.json();
  return pickSuggestion(d, title, year);
}

export const resizeImdbImage = (url, width = 96) =>
  url.replace(/\._V1_.*?\.(jpg|jpeg|png|webp)$/i, `._V1_UX${width}_.$1`);

/** Poster thumbnails for the toast. Purely cosmetic: never throws. */
export async function fetchPosters(ids, fetchImpl = fetch) {
  if (!ids.length) return [];
  try {
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-imdb-client-name': 'imdb-web-next' },
      body: JSON.stringify({ query: POSTERS, variables: { ids }, operationName: 'Posters' }),
    });
    const { data } = await res.json();
    return (data?.titles ?? [])
      .map((t) => t?.primaryImage?.url)
      .filter(Boolean)
      .map((url) => resizeImdbImage(url));
  } catch {
    return [];
  }
}
