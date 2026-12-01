// Stand-in platform for opening app.html outside the extension (npm run demo):
// same UI and flow, but IMDb and Letterboxd are simulated. Nothing is sent anywhere.

import { t } from './i18n.js';
import { sleep } from './lib/async.js';

const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

export function createDemoPlatform() {
  return {
    demo: true,
    safari: false,

    async requestAccess() {
      return true;
    },

    async resolve(item, signal) {
      await sleep(20 + Math.random() * 60, signal);
      if (item.imdbId) return item.imdbId;
      const h = hash(item.title);
      return h % 23 === 0 ? null : `tt${(h % 8_999_999) + 1_000_000}`;
    },

    async flush() {},

    createImdb() {
      return {
        async checkAuth() {
          await sleep(500);
        },
        async getMyRatings(ids, { signal, onProgress } = {}) {
          await sleep(400, signal);
          onProgress?.(ids.length, ids.length);
          return new Map(ids.map((id) => [id, hash(id) % 7 === 0 ? (hash(id) % 10) + 1 : null]));
        },
        async rate(id) {
          await sleep(30 + Math.random() * 60);
          if (hash(id) % 61 === 0) throw Object.assign(new Error(t('imdb.rejected')), { code: 'api' });
        },
        async close() {},
      };
    },

    async fetchPosters() {
      return [];
    },
  };
}
