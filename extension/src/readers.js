// Turns a Letterboxd or IMDb export file into a common list of rated titles.
//
// Item shape:
//   { key, title, year, stars, ten, imdbId, letterboxdUri, kind, date }
//   kind: 'film' | 'series' | 'other' (episodes, games — Letterboxd has none)

import { parseCsvRecords } from './lib/csv.js';
import { listZip, readZipEntry } from './lib/zip.js';
import { starsToTen, tenToStars } from './rating.js';

/** An error whose message is safe and useful to show to the user as-is. */
export class ReadError extends Error {}

/** @returns {Promise<{ source: 'letterboxd' | 'imdb', items: object[] }>} */
export async function readExportFile(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  return isZip ? readLetterboxdZip(buffer) : parseExportText(decodeText(bytes));
}

/** Current exports are UTF-8; very old IMDb exports were Windows-1252. */
export function decodeText(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

async function readLetterboxdZip(buffer) {
  let entries;
  try {
    entries = listZip(buffer);
  } catch {
    throw new ReadError('Не удалось открыть архив. Попробуйте загрузить ratings.csv из него.');
  }

  // The archive also has deleted/ and orphaned/ folders with their own CSVs.
  const ratings = entries
    .filter((e) => e.name === 'ratings.csv' || e.name.endsWith('/ratings.csv'))
    .filter((e) => !/(^|\/)(deleted|orphaned)\//.test(e.name))
    .sort((a, b) => a.name.length - b.name.length)[0];

  if (!ratings) throw new ReadError('В архиве нет ratings.csv — это точно экспорт Letterboxd?');
  return parseExportText(decodeText(await readZipEntry(buffer, ratings)));
}

export function parseExportText(text) {
  const { headers, records } = parseCsvRecords(text);
  const has = (name) => headers.includes(name);

  if (has('Const') && has('Your Rating')) return { source: 'imdb', items: fromImdb(records) };
  if (has('Const')) throw new ReadError('В этом списке IMDb нет ваших оценок. Нужен экспорт со страницы Your ratings.');
  if (has('Letterboxd URI') && has('Rating')) {
    return { source: 'letterboxd', items: fromLetterboxd(records, has('Watched Date')) };
  }
  if (has('Letterboxd URI')) throw new ReadError('В этом файле нет оценок. Нужен ratings.csv или весь ZIP-архив экспорта.');
  throw new ReadError('Не похоже на экспорт Letterboxd или IMDb.');
}

function fromLetterboxd(records, isDiary) {
  const items = [];
  for (const r of records) {
    const ten = starsToTen(r['Rating']);
    if (!ten || !r['Name']) continue;
    items.push({
      key: r['Letterboxd URI'] || `${r['Name']}|${r['Year']}`,
      title: r['Name'],
      year: toYear(r['Year']),
      stars: ten / 2,
      ten,
      imdbId: null,
      letterboxdUri: r['Letterboxd URI'] || null,
      kind: 'film',
      date: r['Watched Date'] || r['Date'] || '',
    });
  }
  // A diary has one row per viewing; keep the latest rating of each film.
  return latestBy(items, isDiary ? (it) => `${it.title}|${it.year}` : (it) => it.key);
}

function fromImdb(records) {
  const items = [];
  for (const r of records) {
    const imdbId = /^tt\d+$/.test(r['Const']) ? r['Const'] : null;
    const ten = Number.parseInt(r['Your Rating'], 10);
    const stars = tenToStars(ten);
    if (!imdbId || !stars) continue;
    items.push({
      key: imdbId,
      title: r['Title'] || r['Original Title'] || imdbId,
      year: toYear(r['Year']),
      stars,
      ten,
      imdbId,
      letterboxdUri: null,
      kind: imdbKind(r['Title Type']),
      date: r['Date Rated'] || '',
    });
  }
  return latestBy(items, (it) => it.key);
}

const SERIES = new Set(['tvseries', 'tvminiseries']);
const NOT_ON_LETTERBOXD = new Set(['tvepisode', 'videogame', 'musicvideo', 'podcastseries', 'podcastepisode']);

/** Handles both "TV Mini Series" (current exports) and "tvMiniSeries" (old ones). */
export function imdbKind(type = '') {
  const t = type.toLowerCase().replace(/[^a-z]/g, '');
  if (SERIES.has(t)) return 'series';
  if (NOT_ON_LETTERBOXD.has(t)) return 'other';
  return 'film';
}

function toYear(value) {
  const year = Number.parseInt(value, 10);
  return Number.isFinite(year) ? year : null;
}

function latestBy(items, keyOf) {
  const byKey = new Map();
  for (const item of items) {
    const key = keyOf(item);
    const seen = byKey.get(key);
    if (!seen || item.date >= seen.date) byKey.set(key, item);
  }
  return [...byKey.values()];
}
