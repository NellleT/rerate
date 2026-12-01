// Everything that touches the network or chrome.* lives behind this seam,
// so the UI can also run outside the extension (see demo.js and userscript/).

import { createImdbSession, fetchPosters, searchImdb } from './imdb.js';
import { resolveFromLetterboxd } from './letterboxd.js';
import { isAbort, withRetry } from './lib/async.js';
import { isTransient } from './lib/http.js';

const CACHE_KEY = 'imdbIdByLetterboxdUri';

export const isExtension = () => Boolean(globalThis.chrome?.scripting);

/** Safari (Mac, iPhone, iPad) serves extension pages from safari-web-extension:// */
export const isSafari = () => location.protocol === 'safari-web-extension:';

/**
 * Chrome grants host permissions at install, Safari only once the user allows
 * the sites. permissions.request() resolves at once when access is already
 * there and otherwise shows the browser's own prompt, so it is called first
 * thing in a click handler, while the click still counts as a user gesture.
 */
export async function requestSiteAccess() {
  const origins = chrome.runtime.getManifest().host_permissions ?? [];
  try {
    return await chrome.permissions.request({ origins });
  } catch {
    // Some browsers refuse the request outright; then just look.
    return chrome.permissions.contains({ origins }).catch(() => false);
  }
}

/**
 * Item → IMDb ID: the export's own ID, else the Letterboxd film page, else
 * IMDb search. Letterboxd URI → IMDb ID never changes, so answers are kept in
 * `storage` ({ get(): Promise<object|undefined>, set(object): Promise }) and
 * a re-run skips the lookups.
 */
export function createCachedResolver({ storage, fetchImpl = (...args) => fetch(...args) }) {
  let cache = null;
  let unsaved = 0;

  async function loadCache() {
    if (!cache) cache = new Map(Object.entries((await storage.get().catch(() => null)) ?? {}));
    return cache;
  }

  async function flush() {
    if (!cache || !unsaved) return;
    unsaved = 0;
    await storage.set(Object.fromEntries(cache));
  }

  const attempt = (fn, signal) =>
    withRetry(fn, { signal, isRetryable: isTransient }).catch((e) => {
      if (isAbort(e)) throw e;
      return null;
    });

  async function resolve(item, signal) {
    if (item.imdbId) return item.imdbId;

    const known = await loadCache();
    const uri = item.letterboxdUri;
    if (uri && known.has(uri)) return known.get(uri);

    let imdbId = null;
    if (uri) imdbId = await attempt(() => resolveFromLetterboxd(uri, { signal, fetchImpl }), signal);
    if (!imdbId) imdbId = await attempt(() => searchImdb(item.title, item.year, { signal, fetchImpl }), signal);

    if (imdbId && uri) {
      known.set(uri, imdbId);
      if (++unsaved >= 25) await flush();
    }
    return imdbId;
  }

  return { resolve, flush };
}

function safariAccessHint() {
  if (matchMedia('(pointer: coarse)').matches) {
    return (
      'В адресной строке Safari нажмите на значок «аА» или ⧉, выберите Rerate и разрешите доступ ко всем сайтам. ' +
      'Или: Настройки → Приложения → Safari → Расширения → Rerate → «Другие веб-сайты» → «Разрешить».'
    );
  }
  return 'Нажмите на значок Rerate слева от адресной строки Safari и разрешите доступ ко всем сайтам.';
}

export function createExtensionPlatform() {
  const safari = isSafari();
  const { resolve, flush } = createCachedResolver({
    storage: {
      get: async () => (await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY],
      set: (value) => chrome.storage.local.set({ [CACHE_KEY]: value }),
    },
  });

  return {
    demo: false,
    safari,
    hints: safari ? { access: safariAccessHint() } : {},
    requestAccess: requestSiteAccess,
    resolve,
    flush,
    createImdb: createImdbSession,
    fetchPosters: (ids) => fetchPosters(ids),
  };
}
