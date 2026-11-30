import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { formatStars, starsToTen, tenToStars } from '../extension/src/rating.js';
import { imdbKind, parseExportText, ReadError, readExportFile } from '../extension/src/readers.js';
import { makeZip } from './helpers/make-zip.js';

const fixture = (path) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url), 'utf8');

test('rating: stars × 2 = IMDb, and back — for every value on both scales', () => {
  for (let ten = 1; ten <= 10; ten++) {
    assert.equal(tenToStars(ten), ten / 2);
    assert.equal(starsToTen(tenToStars(ten)), ten);
  }
  assert.equal(starsToTen('3.5'), 7);
  assert.equal(starsToTen('0.5'), 1);
  assert.equal(starsToTen('5'), 10);
  for (const bad of ['', '0', '5.5', '3.3', 'abc', null]) assert.equal(starsToTen(bad), null, String(bad));
  for (const bad of [0, 11, 7.5, '', null]) assert.equal(tenToStars(bad), null, String(bad));
  assert.equal(formatStars(3.5), '★★★½');
  assert.equal(formatStars(0.5), '½');
  assert.equal(formatStars(5), '★★★★★');
});

test('letterboxd: full export ZIP → ratings.csv (not deleted/ratings.csv)', async () => {
  const zip = makeZip({
    'deleted/ratings.csv': fixture('letterboxd/deleted/ratings.csv'),
    'ratings.csv': fixture('letterboxd/ratings.csv'),
    'watched.csv': fixture('letterboxd/watched.csv'),
  });
  const { source, items } = await readExportFile(new File([zip], 'letterboxd-user-2026.zip'));

  assert.equal(source, 'letterboxd');
  assert.deepEqual(
    items.map((it) => [it.title, it.year, it.stars, it.ten]),
    [
      ['Dune', 2021, 4, 8],
      ['Paris, Texas', 1984, 4.5, 9],
      ['The "Burbs"', 1989, 3, 6],
      ['Amélie', 2001, 3.5, 7],
      ['Cats', 2019, 0.5, 1],
      ['Parasite', 2019, 5, 10],
    ],
  );
  assert.equal(items[0].letterboxdUri, 'https://boxd.it/hPPc');
  assert.equal(items[0].imdbId, null);
});

test('letterboxd: ZIP without ratings.csv gives a readable error', async () => {
  const zip = makeZip({ 'watched.csv': fixture('letterboxd/watched.csv') });
  await assert.rejects(readExportFile(new File([zip], 'x.zip')), ReadError);
});

test('letterboxd: diary keeps the latest rating per film and skips unrated rows', () => {
  const { items } = parseExportText(fixture('letterboxd-diary.csv'));
  assert.deepEqual(
    items.map((it) => [it.title, it.stars]),
    [
      ['Heat', 4.5],
      ['Aliens', 5],
    ],
  );
});

test('letterboxd: watched.csv has no ratings → explains what file is needed', () => {
  assert.throws(() => parseExportText(fixture('letterboxd/watched.csv')), /ratings\.csv/);
});

test('imdb: ratings export → items with kinds; episodes marked, unrated rows dropped', () => {
  const { source, items } = parseExportText(fixture('imdb-ratings.csv'));
  assert.equal(source, 'imdb');
  assert.deepEqual(
    items.map((it) => [it.imdbId, it.ten, it.stars, it.kind]),
    [
      ['tt0111161', 10, 5, 'film'],
      ['tt0903747', 9, 4.5, 'series'],
      ['tt7366338', 8, 4, 'series'],
      ['tt0959621', 10, 5, 'other'],
      ['tt0118799', 7, 3.5, 'film'],
      ['tt1375666', 1, 0.5, 'film'],
    ],
  );
  assert.equal(items[4].title, 'Life Is Beautiful');
});

test('imdb: old export type names are understood too', () => {
  assert.equal(imdbKind('tvMiniSeries'), 'series');
  assert.equal(imdbKind('TV Mini Series'), 'series');
  assert.equal(imdbKind('tvEpisode'), 'other');
  assert.equal(imdbKind('Video Game'), 'other');
  assert.equal(imdbKind('TV Movie'), 'film');
  assert.equal(imdbKind('Short'), 'film');
  assert.equal(imdbKind(undefined), 'film');
});

test('imdb: Windows-1252 encoded file (old exports) is decoded', async () => {
  const csv = 'Const,Your Rating,Title,Title Type,Year\ntt0211915,8,Le Fabuleux Destin d\'Amélie Poulain,movie,2001\n';
  const bytes = Uint8Array.from(csv, (c) => c.charCodeAt(0)); // é → 0xE9, invalid as UTF-8
  const { items } = await readExportFile(new File([bytes], 'ratings.csv'));
  assert.equal(items[0].title, "Le Fabuleux Destin d'Amélie Poulain");
});

test('imdb: watchlist export (no ratings) and random CSVs are rejected clearly', () => {
  assert.throws(() => parseExportText('Const,Title\ntt1,X\n'), /Your ratings/);
  assert.throws(() => parseExportText('foo,bar\n1,2\n'), ReadError);
});
