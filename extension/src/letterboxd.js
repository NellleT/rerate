import { HttpError } from './lib/http.js';

// Every Letterboxd film page links to IMDb: href="http://www.imdb.com/title/tt1160419/maindetails"
const IMDB_LINK = /imdb\.com\/title\/(tt\d{7,10})\//;
// Diary/review URIs resolve to letterboxd.com/<user>/film/<slug>/…
const USER_ENTRY = /^https:\/\/letterboxd\.com\/[^/]+\/film\/([^/?#]+)/;

export const extractImdbId = (html) => IMDB_LINK.exec(html)?.[1] ?? null;

export function filmPageFor(url) {
  const slug = USER_ENTRY.exec(url)?.[1];
  return slug ? `https://letterboxd.com/film/${slug}/` : null;
}

/**
 * Streams a page and stops reading as soon as the IMDb link shows up,
 * so we don't download the whole (heavy) film page for each title.
 */
export async function scanPage(url, { signal, fetchImpl = fetch } = {}) {
  const res = await fetchImpl(url, { signal, credentials: 'include' });
  if (!res.ok) throw new HttpError(res.status, url);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  let scanned = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
      const imdbId = extractImdbId(html.slice(Math.max(0, scanned - 80)));
      if (imdbId) return { imdbId, url: res.url };
      scanned = html.length;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return { imdbId: null, url: res.url };
}

/** Letterboxd URI (https://boxd.it/…) → IMDb ID, or null if the film has no IMDb link. */
export async function resolveFromLetterboxd(uri, options) {
  const page = await scanPage(uri, options);
  if (page.imdbId) return page.imdbId;
  const film = filmPageFor(page.url);
  return film ? (await scanPage(film, options)).imdbId : null;
}

// ---------------------------------------------------------------------------
// Import file for https://letterboxd.com/import/
// Format: https://letterboxd.com/about/importing-data/

const COLUMNS = ['imdbID', 'Title', 'Year', 'Rating'];
const LETTERBOXD_MAX_BYTES = 1_000_000;

// Letterboxd's importer documents backslash-escaped quotes inside quoted fields.
function field(value) {
  const s = String(value ?? '').replace(/[\r\n]+/g, ' ');
  return /[",]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s;
}

/**
 * Builds one or more CSV files (Letterboxd rejects files over 1 MB).
 * Letterboxd matches on imdbID. When it doesn't know an ID it falls back to
 * Title + Year, which is fine for films but turns TV shows into lookalike films
 * (seen in a real import: Breaking Bad → El Camino, True Detective → True Crime,
 * 1995). So TV shows go by ID alone: Letterboxd finds the ones it has and lists
 * the rest as not found.
 * @returns {{ text: string, count: number }[]}
 */
export function buildLetterboxdImport(items, { maxBytes = LETTERBOXD_MAX_BYTES * 0.95 } = {}) {
  const encoder = new TextEncoder();
  const header = `${COLUMNS.join(',')}\n`;
  const headerBytes = encoder.encode(header).length;

  const parts = [];
  let body = '';
  let bytes = headerBytes;
  let count = 0;

  for (const item of items) {
    const byIdOnly = item.kind === 'series';
    const cells = [item.imdbId, byIdOnly ? '' : item.title, byIdOnly ? '' : item.year, item.stars];
    const line = `${cells.map(field).join(',')}\n`;
    const size = encoder.encode(line).length;
    if (count > 0 && bytes + size > maxBytes) {
      parts.push({ text: header + body, count });
      body = '';
      bytes = headerBytes;
      count = 0;
    }
    body += line;
    bytes += size;
    count++;
  }
  if (count > 0) parts.push({ text: header + body, count });
  return parts;
}
