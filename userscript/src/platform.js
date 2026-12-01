// The userscript runs on imdb.com itself (Safari on iPhone through the
// Userscripts app, or Tampermonkey / Violentmonkey on a computer):
//   - IMDb requests go straight from the page, with the user's own session;
//   - Letterboxd and IMDb search are other sites, so they go through the
//     manager's GM.xmlHttpRequest, which CORS doesn't apply to.

/* global GM, GM_xmlhttpRequest */

import { createPageImdbSession, fetchPosters } from '../../extension/src/imdb.js';
import { createCachedResolver } from '../../extension/src/platform.js';

const CACHE_KEY = 'rerate:imdbIdByLetterboxdUri';
const TIMEOUT_MS = 30_000;

const hasGM = () => typeof GM !== 'undefined';

function gmRequest() {
  if (hasGM() && typeof GM.xmlHttpRequest === 'function') return (details) => GM.xmlHttpRequest(details);
  if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest;
  return null;
}

/** The parts of a fetch() Response that letterboxd.js and imdb.js use. */
function asResponse(raw, url) {
  const text = raw.responseText ?? (typeof raw.response === 'string' ? raw.response : '');
  return {
    ok: raw.status >= 200 && raw.status < 300,
    status: raw.status,
    url: raw.finalUrl || url,
    text: async () => text,
    json: async () => JSON.parse(text),
    // GM requests aren't streamed: the whole page arrives as one chunk.
    body: {
      getReader() {
        let sent = false;
        return {
          read: async () => (sent ? { done: true } : ((sent = true), { done: false, value: new TextEncoder().encode(text) })),
          cancel: async () => {},
        };
      },
    },
  };
}

/** fetch() for other sites, through the userscript manager. Plain fetch() if there is none. */
export function gmFetch(url, { signal, method = 'GET', headers, body, timeout = TIMEOUT_MS } = {}) {
  const send = gmRequest();
  if (!send) return fetch(url, { signal, method, headers, body });

  return new Promise((resolve, reject) => {
    const aborted = () => signal.reason ?? new DOMException('Aborted', 'AbortError');
    if (signal?.aborted) return reject(aborted());

    let request = null;
    const onAbort = () => {
      request?.abort?.();
      reject(aborted());
    };
    const settle = (fn) => (arg) => {
      signal?.removeEventListener('abort', onAbort);
      fn(arg);
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    // Network failures are TypeErrors, like fetch(): lib/http.js retries those.
    request = send({
      url,
      method,
      headers,
      data: body,
      timeout,
      onload: settle((raw) => resolve(asResponse(raw, url))),
      onerror: settle(() => reject(new TypeError(`Network error for ${url}`))),
      ontimeout: settle(() => reject(new TypeError(`Timed out: ${url}`))),
    });
  });
}

/** Letterboxd URI → IMDb ID cache, in the manager's storage (or this site's localStorage). */
const storage = {
  async get() {
    const raw = hasGM() && GM.getValue ? await GM.getValue(CACHE_KEY) : localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : undefined;
  },
  async set(value) {
    const raw = JSON.stringify(value);
    if (hasGM() && GM.setValue) await GM.setValue(CACHE_KEY, raw);
    else localStorage.setItem(CACHE_KEY, raw);
  },
};

/** Any answer at all (even Cloudflare's 403) means the manager may reach letterboxd.com. */
async function canReachLetterboxd() {
  try {
    await gmFetch('https://letterboxd.com/', { method: 'HEAD', timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

function accessHint() {
  const manager = hasGM() ? GM.info?.scriptHandler : undefined;
  if (manager && manager !== 'Userscripts') {
    return `${manager} не пускает скрипт на letterboxd.com. Разрешите ему этот сайт в настройках ${manager} и нажмите «Повторить».`;
  }
  return (
    'Userscripts не может открыть letterboxd.com. Разрешите ему все сайты: ' +
    'Настройки → Приложения → Safari → Расширения → Userscripts → «Другие веб-сайты» → «Разрешить».'
  );
}

export function createUserscriptPlatform() {
  const { resolve, flush } = createCachedResolver({ storage, fetchImpl: gmFetch });
  return {
    demo: false,
    safari: false,
    hints: {
      transfer: 'Оценки ставятся прямо с этой страницы. Пока идёт перенос, не закрывайте её и не уходите на другие вкладки.',
      access: accessHint(),
    },
    requestAccess: canReachLetterboxd,
    resolve,
    flush,
    createImdb: createPageImdbSession,
    fetchPosters: (ids) => fetchPosters(ids),
  };
}
