import assert from 'node:assert/strict';
import { test } from 'node:test';

import { transferToImdb } from '../extension/src/transfer.js';

const item = (title, stars, uri = `https://boxd.it/${title}`) => ({ title, year: 2000, stars, ten: stars * 2, letterboxdUri: uri, imdbId: null });

const IDS = { A: 'tt0000001', B: 'tt0000002', C: 'tt0000003', D: 'tt0000004', E: 'tt0000005' };

function fakeImdb(existing = {}, { failFor = [], busyTimes = 0, authFailAt = null } = {}) {
  const rated = new Map();
  let busy = busyTimes;
  let calls = 0;
  return {
    rated,
    async getMyRatings(ids, { onProgress } = {}) {
      onProgress?.(ids.length, ids.length);
      return new Map(ids.map((id) => [id, existing[id] ?? null]));
    },
    async rate(id, value) {
      calls++;
      if (authFailAt === calls) throw Object.assign(new Error('auth'), { code: 'auth' });
      if (busy-- > 0) throw Object.assign(new Error('busy'), { code: 'busy' });
      if (failFor.includes(id)) throw Object.assign(new Error('IMDb не принял оценку.'), { code: 'api' });
      rated.set(id, value);
    },
  };
}

const resolve = async (it) => IDS[it.title] ?? null;

test('transfer: rates new, skips identical, keeps different existing, reports missing', async () => {
  const imdb = fakeImdb({ [IDS.B]: 8, [IDS.C]: 3 });
  const phases = [];
  const report = await transferToImdb([item('A', 3.5), item('B', 4), item('C', 5), item('Z', 1)], {
    resolve,
    imdb,
    keepExisting: true,
    onPhase: (phase, total) => phases.push(`${phase}:${total}`),
  });

  assert.deepEqual(phases, ['resolve:4', 'check:3', 'rate:1']);
  assert.deepEqual([...imdb.rated], [[IDS.A, 7]]);
  assert.deepEqual(report.rated.map((it) => it.title), ['A']);
  assert.deepEqual(report.unchanged.map((it) => it.title), ['B']);
  assert.deepEqual(report.kept.map((it) => [it.title, it.current]), [['C', 3]]);
  assert.deepEqual(report.notFound.map((it) => it.title), ['Z']);
  assert.equal(report.stopped, false);
});

test('transfer: keepExisting=false overwrites different ratings', async () => {
  const imdb = fakeImdb({ [IDS.C]: 3 });
  const report = await transferToImdb([item('C', 5)], { resolve, imdb, keepExisting: false });
  assert.equal(imdb.rated.get(IDS.C), 10);
  assert.equal(report.rated.length, 1);
});

test('transfer: transient IMDb errors are retried, hard ones are reported per title', async () => {
  const imdb = fakeImdb({}, { busyTimes: 1, failFor: [IDS.B] });
  const report = await transferToImdb([item('A', 2), item('B', 2)], { resolve, imdb });
  assert.deepEqual(report.rated.map((it) => it.title), ['A']);
  assert.deepEqual(report.failed.map((it) => [it.title, it.error]), [['B', 'IMDb не принял оценку.']]);
});

test('transfer: lost IMDb login aborts the run instead of failing every title', async () => {
  const imdb = fakeImdb({}, { authFailAt: 1 });
  await assert.rejects(transferToImdb([item('A', 2), item('B', 2)], { resolve, imdb }), { code: 'auth' });
});

test('transfer: stop returns a partial report marked as stopped', async () => {
  const controller = new AbortController();
  const imdb = fakeImdb();
  const report = await transferToImdb([item('A', 1), item('B', 1), item('C', 1), item('D', 1), item('E', 1)], {
    resolve,
    imdb,
    signal: controller.signal,
    onPhase: (phase) => phase === 'rate' && setTimeout(() => controller.abort(), 20),
  });
  assert.equal(report.stopped, true);
  assert.ok(report.rated.length < 5);
});

test('transfer: two Letterboxd entries for one IMDb title are rated once', async () => {
  const imdb = fakeImdb();
  const twice = [item('A', 2, 'https://boxd.it/1'), item('A', 4, 'https://boxd.it/2')];
  const report = await transferToImdb(twice, { resolve, imdb });
  assert.equal(report.rated.length, 1);
  assert.equal(imdb.rated.get(IDS.A), 8);
});
