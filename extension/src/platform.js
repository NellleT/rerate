// Everything that touches the network or chrome.* lives behind this seam,
// so the UI can also run outside the extension (see demo.js).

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

export function createExtensionPlatform() {
  // Letterboxd URI → IMDb ID never changes, so a re-run skips the lookups.
  let cache = null;
  let unsaved = 0;

  async function loadCache() {
    if (!cache) {
      const stored = await chrome.storage.local.get(CACHE_KEY);
      cache = new Map(Object.entries(stored[CACHE_KEY] ?? {}));
    }
    return cache;
  }

  async function flush() {
    if (!cache || !unsaved) return;
    unsaved = 0;
    await chrome.storage.local.set({ [CACHE_KEY]: Object.fromEntries(cache) });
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
    if (uri) imdbId = await attempt(() => resolveFromLetterboxd(uri, { signal }), signal);
    if (!imdbId) imdbId = await attempt(() => searchImdb(item.title, item.year, { signal }), signal);

    if (imdbId && uri) {
      known.set(uri, imdbId);
      if (++unsaved >= 25) await flush();
    }
    return imdbId;
  }

  return {
    demo: false,
    safari: isSafari(),
    requestAccess: requestSiteAccess,
    resolve,
    flush,
    createImdb: createImdbSession,
    fetchPosters: (ids) => fetchPosters(ids),
  };
}
