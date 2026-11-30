import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isAbort, runPool, sleep, withRetry } from '../extension/src/lib/async.js';
import { parseCsv, parseCsvRecords } from '../extension/src/lib/csv.js';
import { plural, titlesPhrase } from '../extension/src/lib/text.js';
import { listZip, readZipEntry } from '../extension/src/lib/zip.js';
import { makeZip } from './helpers/make-zip.js';

test('csv: quotes, escaped quotes, commas and newlines inside fields', () => {
  const text = '﻿a,b,c\r\n1,"Paris, Texas","The ""Burbs"""\r\n2,"two\nlines",\r\n';
  assert.deepEqual(parseCsv(text), [
    ['a', 'b', 'c'],
    ['1', 'Paris, Texas', 'The "Burbs"'],
    ['2', 'two\nlines', ''],
  ]);
});

test('csv: records keep headers even with no rows, and skip blank lines', () => {
  assert.deepEqual(parseCsvRecords('Name,Rating\n'), { headers: ['Name', 'Rating'], records: [] });
  const { records } = parseCsvRecords('Name,Rating\n\nDune,4\n\n');
  assert.deepEqual(records, [{ Name: 'Dune', Rating: '4' }]);
});

test('zip: reads deflated entries with data descriptors', async () => {
  const buffer = makeZip({ 'ratings.csv': 'Name,Rating\nAmélie,3.5\n', 'lists/x.csv': 'x' });
  const entries = listZip(buffer);
  assert.deepEqual(entries.map((e) => e.name), ['ratings.csv', 'lists/x.csv']);
  const text = new TextDecoder().decode(await readZipEntry(buffer, entries[0]));
  assert.equal(text, 'Name,Rating\nAmélie,3.5\n');
});

test('zip: rejects non-zip data', () => {
  assert.throws(() => listZip(new TextEncoder().encode('not a zip at all, just text').buffer));
});

test('text: Russian plurals and title phrases', () => {
  assert.equal(plural(1, ['оценка', 'оценки', 'оценок']), '1 оценка');
  assert.equal(plural(3, ['оценка', 'оценки', 'оценок']), '3 оценки');
  assert.equal(plural(11, ['оценка', 'оценки', 'оценок']), '11 оценок');
  assert.equal(plural(21, ['оценка', 'оценки', 'оценок']), '21 оценка');
  const items = ['Дюна', 'Матрица', 'Чужой', 'Жара'].map((title) => ({ title }));
  assert.equal(titlesPhrase(items), '«Дюна», «Матрица» и ещё 2');
  assert.equal(titlesPhrase(items.slice(0, 2)), '«Дюна» и «Матрица»');
  assert.equal(titlesPhrase(items.slice(0, 1)), '«Дюна»');
});

test('async: pool respects concurrency and reports progress', async () => {
  let active = 0;
  let peak = 0;
  const progress = [];
  await runPool(
    [1, 2, 3, 4, 5, 6, 7],
    async () => {
      peak = Math.max(peak, ++active);
      await sleep(5);
      active--;
    },
    { concurrency: 3, onProgress: (done, total) => progress.push(`${done}/${total}`) },
  );
  assert.equal(peak, 3);
  assert.equal(progress.at(-1), '7/7');
});

test('async: pool stops on abort', async () => {
  const controller = new AbortController();
  let calls = 0;
  const run = runPool(
    Array.from({ length: 50 }, (_, i) => i),
    async () => {
      if (++calls === 5) controller.abort();
      await sleep(1);
    },
    { concurrency: 1, signal: controller.signal },
  );
  await assert.rejects(run, (e) => isAbort(e));
  assert.ok(calls < 10);
});

test('async: retry only retries retryable errors', async () => {
  let n = 0;
  const value = await withRetry(
    async () => {
      if (++n < 3) throw Object.assign(new Error('busy'), { code: 'busy' });
      return 'ok';
    },
    { baseMs: 1, isRetryable: (e) => e.code === 'busy' },
  );
  assert.equal(value, 'ok');
  assert.equal(n, 3);

  let m = 0;
  await assert.rejects(
    withRetry(
      async () => {
        m++;
        throw new Error('fatal');
      },
      { baseMs: 1, isRetryable: () => false },
    ),
  );
  assert.equal(m, 1);
});
