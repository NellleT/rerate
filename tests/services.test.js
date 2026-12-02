import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ImdbError, interpretResponse, normalizeTitle, pickSuggestion, resizeImdbImage } from '../extension/src/imdb.js';
import { buildLetterboxdImport, extractImdbId, filmPageFor, resolveFromLetterboxd } from '../extension/src/letterboxd.js';
import { parseCsv } from '../extension/src/lib/csv.js';

// ── Letterboxd ─────────────────────────────────────────

test('letterboxd: IMDb ID from a film page link', () => {
  const html = '<a href="http://www.imdb.com/title/tt1160419/maindetails" class="micro-button track-event" data-track-action="IMDb">IMDb</a>';
  assert.equal(extractImdbId(html), 'tt1160419');
  assert.equal(extractImdbId('<a href="https://www.themoviedb.org/movie/438631/">TMDB</a>'), null);
  assert.equal(extractImdbId('imdb.com/title/tt11604'), null, 'a cut-off ID is not a match');
});

test('letterboxd: user diary/review URL → film page URL', () => {
  assert.equal(filmPageFor('https://letterboxd.com/someone/film/dune-2021/'), 'https://letterboxd.com/film/dune-2021/');
  assert.equal(filmPageFor('https://letterboxd.com/someone/film/dune-2021/2/'), 'https://letterboxd.com/film/dune-2021/');
  assert.equal(filmPageFor('https://letterboxd.com/film/dune-2021/'), null);
});

/** Fake fetch serving pages in small chunks, so the ID straddles chunk boundaries. */
function fakeFetch(pages) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const page = pages[url];
    if (!page) return { ok: false, status: 404 };
    const bytes = new TextEncoder().encode(page.html);
    let pos = 0;
    return {
      ok: true,
      url: page.finalUrl ?? url,
      body: {
        getReader: () => ({
          read: async () => (pos >= bytes.length ? { done: true } : { done: false, value: bytes.slice(pos, (pos += 7)) }),
          cancel: async () => {},
        }),
      },
    };
  };
  return { impl, calls };
}

test('letterboxd: short URI redirects to film page; ID found mid-stream', async () => {
  const filler = 'x'.repeat(500);
  const { impl } = fakeFetch({
    'https://boxd.it/hPPc': {
      finalUrl: 'https://letterboxd.com/film/dune-2021/',
      html: `${filler}<a href="http://www.imdb.com/title/tt1160419/maindetails">IMDb</a>${filler}`,
    },
  });
  assert.equal(await resolveFromLetterboxd('https://boxd.it/hPPc', { fetchImpl: impl }), 'tt1160419');
});

test('letterboxd: diary entry page without the link falls back to the film page', async () => {
  const { impl, calls } = fakeFetch({
    'https://boxd.it/entry1': { finalUrl: 'https://letterboxd.com/me/film/heat/', html: '<p>my review</p>' },
    'https://letterboxd.com/film/heat/': { html: '<a href="http://www.imdb.com/title/tt0113277/maindetails">' },
  });
  assert.equal(await resolveFromLetterboxd('https://boxd.it/entry1', { fetchImpl: impl }), 'tt0113277');
  assert.equal(calls.length, 2);
});

test('letterboxd: HTTP errors surface with status for the retry logic', async () => {
  const { impl } = fakeFetch({});
  await assert.rejects(resolveFromLetterboxd('https://boxd.it/none', { fetchImpl: impl }), { status: 404 });
});

test('letterboxd import CSV: documented columns, stars, backslash-escaped quotes', () => {
  const [part] = buildLetterboxdImport([
    { imdbId: 'tt0118799', title: 'Life Is Beautiful', year: 1997, stars: 3.5 },
    { imdbId: 'tt0087884', title: 'Paris, Texas', year: 1984, stars: 4 },
    { imdbId: 'tt0098150', title: 'The "Burbs"', year: 1989, stars: 0.5 },
    { imdbId: 'tt0000001', title: 'No year', year: null, stars: 5 },
  ]);
  assert.equal(part.count, 4);
  assert.equal(
    part.text,
    'imdbID,Title,Year,Rating\n' +
      'tt0118799,Life Is Beautiful,1997,3.5\n' +
      'tt0087884,"Paris, Texas",1984,4\n' +
      'tt0098150,"The \\"Burbs\\"",1989,0.5\n' +
      'tt0000001,No year,,5\n',
  );
});

test('letterboxd import CSV: TV shows by IMDb ID only, so Letterboxd cannot swap in a lookalike film', () => {
  const [part] = buildLetterboxdImport([
    { imdbId: 'tt0903747', title: 'Breaking Bad', year: 2008, stars: 5, kind: 'series' },
    { imdbId: 'tt14164730', title: 'Dexter: New Blood', year: 2021, stars: 4, kind: 'series' },
    { imdbId: 'tt0816692', title: 'Interstellar', year: 2014, stars: 5, kind: 'film' },
  ]);
  assert.equal(part.text, 'imdbID,Title,Year,Rating\ntt0903747,,,5\ntt14164730,,,4\ntt0816692,Interstellar,2014,5\n');
});

test('letterboxd import CSV: split under the size limit, header in every part', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ imdbId: `tt${1000000 + i}`, title: `Film ${i}`, year: 2000, stars: 3 }));
  const parts = buildLetterboxdImport(items, { maxBytes: 400 });
  assert.ok(parts.length > 1);
  assert.equal(parts.reduce((n, p) => n + p.count, 0), 100);
  for (const p of parts) {
    assert.ok(new TextEncoder().encode(p.text).length <= 400);
    assert.ok(p.text.startsWith('imdbID,Title,Year,Rating\n'));
    assert.equal(parseCsv(p.text).length - 1, p.count);
  }
});

// ── IMDb ───────────────────────────────────────────────

// Captured from api.graphql.imdb.com for a signed-out browser.
const SIGNED_OUT = {
  status: 200,
  json: {
    errors: [
      {
        message: 'FORBIDDEN exception code while fetching data (/_entities[0]/userRating) : Authentication required but not provided',
        path: ['title', 'userRating'],
        extensions: { code: 'FORBIDDEN', errorType: 'CLIENT', isRetryable: false },
      },
    ],
    data: { titles: [{ id: 'tt0111161', userRating: null }] },
  },
};

const codeOf = (fn) => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof ImdbError);
    return e.code;
  }
  return 'ok';
};

test('imdb: responses map to typed errors', () => {
  assert.equal(codeOf(() => interpretResponse(SIGNED_OUT)), 'auth');
  assert.equal(codeOf(() => interpretResponse({ status: 0, error: 'TypeError' })), 'network');
  assert.equal(codeOf(() => interpretResponse({ status: 429, json: null })), 'busy');
  assert.equal(codeOf(() => interpretResponse({ status: 403, json: null })), 'busy');
  assert.equal(codeOf(() => interpretResponse({ status: 200, json: { errors: [{ message: 'Bad input' }] } })), 'api');

  const ok = interpretResponse({ status: 200, json: { data: { rateTitle: { rating: { value: 7 } } } } });
  assert.equal(ok.data.rateTitle.rating.value, 7);
});

test('imdb search: only exact title + year (±1) matches, never episodes', () => {
  const candidates = [
    { id: 'tt0365467', l: "Making 'The Matrix'", y: 1999, qid: 'tvShort' },
    { id: 'tt9999999', l: 'The Matrix', y: 1999, qid: 'tvEpisode' },
    { id: 'tt0133093', l: 'The Matrix', y: 1999, qid: 'movie' },
    { id: 'tt10838180', l: 'The Matrix Resurrections', y: 2021, qid: 'movie' },
  ];
  assert.equal(pickSuggestion(candidates, 'The Matrix', 1999), 'tt0133093');
  assert.equal(pickSuggestion(candidates, 'The Matrix', 2000), 'tt0133093');
  assert.equal(pickSuggestion(candidates, 'The Matrix', 2005), null);
  assert.equal(pickSuggestion(candidates, 'Matrix', 1999), null);
  assert.equal(normalizeTitle('Amélie & Co.: Part II'), 'amelie and co part ii');
});

test('imdb: poster URLs are resized', () => {
  assert.equal(
    resizeImdbImage('https://m.media-amazon.com/images/M/MV5BMDAy@._V1_.jpg'),
    'https://m.media-amazon.com/images/M/MV5BMDAy@._V1_UX96_.jpg',
  );
});
