import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import vm from 'node:vm';

import { createPageImdbSession, ImdbError } from '../extension/src/imdb.js';
import { resolveFromLetterboxd } from '../extension/src/letterboxd.js';
import { isTransient } from '../extension/src/lib/http.js';
import { createCachedResolver } from '../extension/src/platform.js';
import { buildUserscript, OUTPUT } from '../tools/build-userscript.js';
import { gmFetch } from '../userscript/src/platform.js';

const saved = { GM: globalThis.GM, fetch: globalThis.fetch, document: globalThis.document };
afterEach(() => Object.assign(globalThis, saved));

// ── The built file ─────────────────────────────────────

test('userscript: rerate.user.js is up to date (npm run build:userscript)', () => {
  assert.equal(readFileSync(OUTPUT, 'utf8'), buildUserscript());
});

test('userscript: parses as a classic script with a metadata block', () => {
  const code = buildUserscript();
  assert.doesNotThrow(() => new vm.Script(code));
  assert.match(code, /^\/\/ ==UserScript==\n/);
  assert.match(code, /^\/\/ @match +https:\/\/www\.imdb\.com\/\*$/m);
  assert.match(code, /^\/\/ @grant +GM\.xmlHttpRequest$/m);
  assert.doesNotMatch(code, /^\s*(import|export)\b/m);
});

// ── GM.xmlHttpRequest as fetch() ───────────────────────

/** Fake userscript manager: answers from `pages`, follows one level of redirect like XHR does. */
function fakeGM(pages) {
  const calls = [];
  globalThis.GM = {
    xmlHttpRequest(details) {
      calls.push(details);
      const page = pages[details.url];
      setTimeout(() => {
        if (!page) return details.onerror({ status: 0 });
        details.onload({ status: page.status ?? 200, responseText: page.html ?? '', finalUrl: page.finalUrl ?? details.url });
      }, 1);
      return { abort: () => calls.push('abort') };
    },
  };
  return calls;
}

test('userscript: Letterboxd lookups work over GM requests, redirects included', async () => {
  fakeGM({
    'https://boxd.it/abc': {
      finalUrl: 'https://letterboxd.com/someone/film/dune-2021/',
      html: '<p>diary entry, no IMDb link</p>',
    },
    'https://letterboxd.com/film/dune-2021/': { html: '<a href="http://www.imdb.com/title/tt1160419/maindetails">IMDb</a>' },
  });
  assert.equal(await resolveFromLetterboxd('https://boxd.it/abc', { fetchImpl: gmFetch }), 'tt1160419');
});

test('userscript: GM network errors are retryable TypeErrors, aborts cancel the request', async () => {
  fakeGM({});
  const error = await gmFetch('https://letterboxd.com/').catch((e) => e);
  assert.equal(error.name, 'TypeError');
  assert.ok(isTransient(error));

  const calls = fakeGM({ 'https://letterboxd.com/': { html: 'ok' } });
  const controller = new AbortController();
  const pending = gmFetch('https://letterboxd.com/', { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.ok(calls.includes('abort'), 'the GM request itself is aborted');
});

test('userscript: HTTP errors come back as responses, like fetch()', async () => {
  fakeGM({ 'https://letterboxd.com/': { status: 403, html: 'Cloudflare' } });
  const res = await gmFetch('https://letterboxd.com/');
  assert.equal(res.ok, false);
  assert.equal(res.status, 403);
  assert.equal(await res.text(), 'Cloudflare');
});

// ── IMDb from the page itself ──────────────────────────

function fakeImdbPage(answer) {
  const sent = [];
  globalThis.document = { cookie: 'ubid-main=1; session-id=123-4567890-1234567' };
  globalThis.fetch = async (url, init) => {
    sent.push({ url, init, body: JSON.parse(init.body) });
    const { status = 200, json } = answer(JSON.parse(init.body));
    return { status, text: async () => JSON.stringify(json) };
  };
  return sent;
}

test('userscript: rates from the page with the session cookie and credentials', async () => {
  const sent = fakeImdbPage(({ variables }) => ({ json: { data: { rateTitle: { rating: { value: variables.rating } } } } }));
  await createPageImdbSession().rate('tt0111161', 7);

  const [request] = sent;
  assert.equal(request.url, 'https://api.graphql.imdb.com/');
  assert.equal(request.init.credentials, 'include');
  assert.equal(request.init.headers['x-amzn-sessionid'], '123-4567890-1234567');
  assert.equal(request.body.operationName, 'UpdateTitleRating');
  assert.deepEqual(request.body.variables, { rating: 7, titleId: 'tt0111161' });
});

test('userscript: a signed-out page reports auth, so the login screen shows', async () => {
  fakeImdbPage(() => ({ json: { data: null, errors: [{ message: 'User is not authenticated' }] } }));
  const error = await createPageImdbSession().checkAuth().catch((e) => e);
  assert.ok(error instanceof ImdbError);
  assert.equal(error.code, 'auth');
});

// ── Shared resolver ────────────────────────────────────

test('resolver: export ID first, then cache, and saves what it learned', async () => {
  let stored = { 'https://boxd.it/known': 'tt0000001' };
  const fetched = [];
  const { resolve, flush } = createCachedResolver({
    storage: { get: async () => stored, set: async (value) => (stored = value) },
    fetchImpl: async (url) => {
      fetched.push(url);
      const html = '<a href="https://www.imdb.com/title/tt7654321/">IMDb</a>';
      return { ok: true, status: 200, url, body: { getReader: () => readerOf(html) } };
    },
  });

  assert.equal(await resolve({ imdbId: 'tt0000009' }), 'tt0000009');
  assert.equal(await resolve({ letterboxdUri: 'https://boxd.it/known' }), 'tt0000001');
  assert.equal(await resolve({ letterboxdUri: 'https://boxd.it/new', title: 'X' }), 'tt7654321');
  assert.deepEqual(fetched, ['https://boxd.it/new']);

  await flush();
  assert.equal(stored['https://boxd.it/new'], 'tt7654321');
});

function readerOf(text) {
  let sent = false;
  return {
    read: async () => (sent ? { done: true } : ((sent = true), { done: false, value: new TextEncoder().encode(text) })),
    cancel: async () => {},
  };
}
