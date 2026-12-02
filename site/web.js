// The card on the website. IMDb → Letterboxd only reads one file and writes
// another, so it works right here; Letterboxd → IMDb has to run on imdb.com
// itself, so the card sends people to the userscript for that.
// Paths are those of the built site (tools/build-site.js): src/ is the extension's.

import { mountApp } from './src/app.js';
import { setLanguage } from './src/i18n.js';
import { fetchPosters } from './src/imdb.js';

const webPlatform = {
  demo: false,
  safari: false,
  ratesImdb: false,
  links: { install: './#install', imdb: 'https://www.imdb.com/#rerate' },
  // Only Letterboxd → IMDb uses these, and on the website it never gets that far.
  requestAccess: async () => false,
  resolve: async () => null,
  flush: async () => {},
  createImdb() {
    throw new Error('IMDb ratings are set from imdb.com');
  },
  fetchPosters: (ids) => fetchPosters(ids),
};

setLanguage(document.documentElement.dataset.lang); // lang.js picked it already
const page = document.querySelector('.page');
const app = mountApp(page, webPlatform);
page.append(document.getElementById('s-private'));

// The header's RU / EN switch: redraw in place, whatever step the card is on.
document.addEventListener('rerate:lang', (event) => {
  setLanguage(event.detail);
  app.refresh();
});
