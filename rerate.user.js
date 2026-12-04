// ==UserScript==
// @name            Rerate
// @namespace       https://github.com/NellleT/rerate
// @version         1.0.0
// @description     Moves ratings between Letterboxd and IMDb right on imdb.com: ★★★½ = 7/10.
// @description:ru  Переносит оценки между Letterboxd и IMDb прямо на imdb.com: ★★★½ = 7/10.
// @homepageURL     https://github.com/NellleT/rerate
// @updateURL       https://raw.githubusercontent.com/NellleT/rerate/main/userscript/rerate.user.js
// @downloadURL     https://raw.githubusercontent.com/NellleT/rerate/main/userscript/rerate.user.js
// @match           https://www.imdb.com/*
// @match           https://m.imdb.com/*
// @grant           GM.xmlHttpRequest
// @grant           GM_xmlhttpRequest
// @grant           GM.getValue
// @grant           GM.setValue
// @connect         letterboxd.com
// @connect         boxd.it
// @connect         v3.sg.media-imdb.com
// @run-at          document-end
// @inject-into     content
// @noframes
// ==/UserScript==

// Built from userscript/src and extension/src by `npm run build:userscript`.
// Edit those files, not this one.

(() => {
'use strict';

// ── extension/src/lib/http.js ───────────────────────────────────
const __extension_src_lib_http_js = (() => {
class HttpError extends Error {
  constructor(status, url) {
    super(`HTTP ${status}${url ? ` for ${url}` : ''}`);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** Rate limits, server hiccups and dropped connections are worth another try. */
function isTransient(error) {
  if (error instanceof HttpError) return error.status === 429 || error.status >= 500;
  return error?.name === 'TypeError'; // fetch() network failure
}
return { HttpError, isTransient };
})();

// ── extension/src/letterboxd.js ─────────────────────────────────
const __extension_src_letterboxd_js = (() => {
const { HttpError } = __extension_src_lib_http_js;
// Every Letterboxd film page links to IMDb: href="http://www.imdb.com/title/tt1160419/maindetails"
const IMDB_LINK = /imdb\.com\/title\/(tt\d{7,10})\//;
// Diary/review URIs resolve to letterboxd.com/<user>/film/<slug>/…
const USER_ENTRY = /^https:\/\/letterboxd\.com\/[^/]+\/film\/([^/?#]+)/;

const extractImdbId = (html) => IMDB_LINK.exec(html)?.[1] ?? null;

function filmPageFor(url) {
  const slug = USER_ENTRY.exec(url)?.[1];
  return slug ? `https://letterboxd.com/film/${slug}/` : null;
}

/**
 * Streams a page and stops reading as soon as the IMDb link shows up,
 * so we don't download the whole (heavy) film page for each title.
 */
async function scanPage(url, { signal, fetchImpl = fetch } = {}) {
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
async function resolveFromLetterboxd(uri, options) {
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
function buildLetterboxdImport(items, { maxBytes = LETTERBOXD_MAX_BYTES * 0.95 } = {}) {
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
return { extractImdbId, filmPageFor, scanPage, resolveFromLetterboxd, buildLetterboxdImport };
})();

// ── extension/src/lib/async.js ──────────────────────────────────
const __extension_src_lib_async_js = (() => {
const isAbort = (error) => error?.name === 'AbortError';

const abortError = () => new DOMException('Aborted', 'AbortError');

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? abortError());
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Runs `worker` over `items` with at most `concurrency` in flight.
 * The worker is expected to handle its own errors; anything it throws
 * (cancellation included) stops the whole run.
 */
async function runPool(items, worker, { concurrency = 4, signal, onProgress } = {}) {
  let cursor = 0;
  let done = 0;

  const lane = async () => {
    while (cursor < items.length) {
      signal?.throwIfAborted();
      const index = cursor++;
      await worker(items[index], index);
      onProgress?.(++done, items.length);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane));
}

/** Retries `fn` with jittered exponential backoff while `isRetryable(error)` holds. */
async function withRetry(fn, { retries = 3, baseMs = 1000, signal, isRetryable = () => false } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (isAbort(error) || attempt >= retries || !isRetryable(error)) throw error;
      await sleep(baseMs * 2 ** attempt * (0.8 + Math.random() * 0.4), signal);
    }
  }
}
return { isAbort, sleep, runPool, withRetry };
})();

// ── extension/src/strings.js ────────────────────────────────────
const __extension_src_strings_js = (() => {
// Every string the user reads, in Russian and English side by side.
// t() fills in `{name}`; an entry with plural forms is picked by `n`
// (Russian: one / few / many / other, English: one / other).

const STRINGS = {
  // ── Common ───────────────────────────────────────────
  next: { ru: 'Далее', en: 'Next' },
  back: { ru: 'Назад', en: 'Back' },
  retry: { ru: 'Повторить', en: 'Try again' },
  startOver: { ru: 'Начать заново', en: 'Start over' },
  close: { ru: 'Закрыть', en: 'Close' },
  openImdb: { ru: 'Открыть IMDb', en: 'Open IMDb' },
  ratings: {
    ru: { one: '{n} оценка', few: '{n} оценки', many: '{n} оценок', other: '{n} оценки' },
    en: { one: '{n} rating', other: '{n} ratings' },
  },

  // ── 1. Direction ─────────────────────────────────────
  'direction.title': { ru: 'Куда переносим оценки?', en: 'Where should your ratings go?' },
  'direction.sub': {
    // \u00a0 keeps "★★★½ on Letterboxd" and "7 on IMDb" from breaking across lines.
    ru: 'Оценки пересчитаются сами: ★★★½\u00a0на\u00a0Letterboxd — это 7\u00a0на\u00a0IMDb.',
    en: 'Ratings convert on their own: ★★★½\u00a0on\u00a0Letterboxd is a 7\u00a0on\u00a0IMDb.',
  },
  'direction.toImdb': { ru: 'Из Letterboxd в IMDb', en: 'From Letterboxd to IMDb' },
  'direction.toLetterboxd': { ru: 'Из IMDb в Letterboxd', en: 'From IMDb to Letterboxd' },
  'direction.showHow': { ru: 'Как это работает', en: 'How it works' },
  'direction.hideHow': { ru: 'Скрыть', en: 'Hide' },
  'direction.how': {
    ru: 'Всё происходит в этом браузере, пароли не нужны. На IMDb оценки ставятся от аккаунта, в который вы уже вошли, а в Letterboxd попадают через их штатный импорт CSV.',
    en: 'Everything happens in this browser, no passwords needed. On IMDb, ratings are set from the account you’re already signed in to; Letterboxd gets them through its own CSV import.',
  },

  // ── 2. File ──────────────────────────────────────────
  'file.title.letterboxd': { ru: 'Загрузите экспорт Letterboxd', en: 'Upload your Letterboxd export' },
  'file.title.imdb': { ru: 'Загрузите экспорт IMDb', en: 'Upload your IMDb export' },
  'file.howto.letterboxd': {
    ru: 'На Letterboxd откройте {link} и нажмите Export your data. Подойдёт весь ZIP или ratings.csv из него.',
    en: 'On Letterboxd, open {link} and choose Export your data. The whole ZIP works, or just ratings.csv from it.',
  },
  'file.howto.imdb': {
    ru: 'На IMDb откройте {link} и нажмите Export. Готовый CSV появится в разделе Exports.',
    en: 'On IMDb, open {link} and choose Export. The CSV shows up under Exports when it’s ready.',
  },
  'file.reading': { ru: 'Читаем файл…', en: 'Reading the file…' },
  'file.chooseOther': { ru: 'выбрать другой файл', en: 'choose another file' },
  'file.pick': { ru: 'Выбрать файл', en: 'Choose a file' },
  'file.pick.zipCsv': { ru: 'ZIP или CSV из Файлов', en: 'ZIP or CSV from Files' },
  'file.pick.csv': { ru: 'CSV из Файлов', en: 'CSV from Files' },
  'file.drop': { ru: 'Перетащите файл сюда', en: 'Drop the file here' },
  'file.drop.zipCsv': { ru: 'или нажмите, чтобы выбрать ZIP или CSV', en: 'or click to choose a ZIP or CSV' },
  'file.drop.csv': { ru: 'или нажмите, чтобы выбрать CSV', en: 'or click to choose a CSV' },
  'file.empty': { ru: 'В файле не нашлось ни одной оценки.', en: 'There are no ratings in this file.' },
  'file.unreadable': { ru: 'Не удалось прочитать файл.', en: 'Couldn’t read the file.' },
  'file.switched.imdb': {
    ru: 'Это экспорт IMDb — переключили направление: из IMDb в Letterboxd.',
    en: 'That’s an IMDb export, so the direction is now IMDb → Letterboxd.',
  },
  'file.switched.letterboxd': {
    ru: 'Это экспорт Letterboxd — переключили направление: из Letterboxd в IMDb.',
    en: 'That’s a Letterboxd export, so the direction is now Letterboxd → IMDb.',
  },

  // Reading exports (readers.js)
  'read.badZip': {
    ru: 'Не удалось открыть архив. Попробуйте загрузить ratings.csv из него.',
    en: 'Couldn’t open the archive. Try uploading ratings.csv from it instead.',
  },
  'read.noRatingsCsv': {
    ru: 'В архиве нет ratings.csv — это точно экспорт Letterboxd?',
    en: 'There’s no ratings.csv in this archive. Is it really a Letterboxd export?',
  },
  'read.imdbList': {
    ru: 'В этом списке IMDb нет ваших оценок. Нужен экспорт со страницы Your ratings.',
    en: 'This IMDb list has none of your ratings. Export from the Your ratings page instead.',
  },
  'read.letterboxdNoRatings': {
    ru: 'В этом файле нет оценок. Нужен ratings.csv или весь ZIP-архив экспорта.',
    en: 'This file has no ratings. Use ratings.csv or the whole export ZIP.',
  },
  'read.unknown': { ru: 'Не похоже на экспорт Letterboxd или IMDb.', en: 'This doesn’t look like a Letterboxd or IMDb export.' },

  // ── 3. Review ────────────────────────────────────────
  'review.title': {
    ru: {
      one: '{n} оценка готова к переносу',
      few: '{n} оценки готовы к переносу',
      many: '{n} оценок готовы к переносу',
      other: '{n} оценки готовы к переносу',
    },
    en: { one: '{n} rating ready to move', other: '{n} ratings ready to move' },
  },
  'review.nothing': { ru: 'Нечего переносить', en: 'Nothing to move' },
  'review.sub.toImdb': { ru: 'Каждая оценка умножается на 2: ★★★½ → 7.', en: 'Every rating is doubled: ★★★½ → 7.' },
  'review.sub.toLetterboxd': { ru: 'Каждая оценка делится на 2: 7 → ★★★½.', en: 'Every rating is halved: 7 → ★★★½.' },
  'review.keepExisting': { ru: 'Не перезаписывать оценки IMDb', en: 'Don’t overwrite IMDb ratings' },
  'review.films': { ru: 'Фильмы', en: 'Films' },
  'review.series': { ru: 'Сериалы', en: 'TV shows' },
  'review.seriesHint': {
    ru: 'Letterboxd знает не все сериалы — ненайденные он покажет при импорте.',
    en: 'Letterboxd doesn’t have every TV show; it lists the ones it can’t find during import.',
  },
  'review.otherHint': {
    ru: 'Эпизоды и игры пропустим: на Letterboxd их нет ({n}).',
    en: 'Episodes and games are skipped: Letterboxd doesn’t have them ({n}).',
  },
  'review.more': { ru: 'и ещё {n}', en: 'and {n} more' },
  'review.transfer': { ru: 'Перенести', en: 'Move ratings' },
  'review.save': { ru: 'Сохранить файл', en: 'Save file' },
  'review.download': { ru: 'Скачать файл', en: 'Download file' },

  // ── 4a. Letterboxd → IMDb ────────────────────────────
  'transfer.title': { ru: 'Переносим на IMDb', en: 'Moving to IMDb' },
  'transfer.count': { ru: '{done} из {total}', en: '{done} of {total}' },
  'transfer.stop': { ru: 'Остановить', en: 'Stop' },
  'transfer.stopping': { ru: 'Останавливаем…', en: 'Stopping…' },
  'phase.auth': { ru: 'Проверяем вход в IMDb…', en: 'Checking your IMDb sign-in…' },
  'phase.resolve': { ru: 'Ищем фильмы на IMDb', en: 'Finding films on IMDb' },
  'phase.check': { ru: 'Сверяем с оценками, которые уже есть на IMDb', en: 'Comparing with ratings already on IMDb' },
  'phase.rate': { ru: 'Ставим оценки', en: 'Adding ratings' },

  // Hints a platform may replace with its own
  'hint.transfer': {
    ru: 'В фоне откроется вкладка IMDb — через неё ставятся оценки. Она закроется сама, а эту страницу пока не закрывайте.',
    en: 'An IMDb tab opens in the background to set the ratings. It closes by itself; keep this page open until then.',
  },
  'hint.transfer.page': {
    ru: 'Оценки ставятся прямо с этой страницы. Пока идёт перенос, не закрывайте её и не уходите на другие вкладки.',
    en: 'Ratings are set right from this page. Keep it open and stay on this tab until it’s done.',
  },
  'hint.access': {
    ru: 'Откройте меню расширений справа от адресной строки и разрешите Rerate доступ к сайтам.',
    en: 'Open the extensions menu next to the address bar and let Rerate access the sites.',
  },
  'hint.access.safariTouch': {
    ru: 'В адресной строке Safari нажмите на значок «аА» или ⧉, выберите Rerate и разрешите доступ ко всем сайтам. Или: Настройки → Приложения → Safari → Расширения → Rerate → «Другие веб-сайты» → «Разрешить».',
    en: 'In Safari’s address bar, tap “aA” or ⧉, choose Rerate and allow it on all websites. Or go to Settings → Apps → Safari → Extensions → Rerate → Other Websites → Allow.',
  },
  'hint.access.safariMac': {
    ru: 'Нажмите на значок Rerate слева от адресной строки Safari и разрешите доступ ко всем сайтам.',
    en: 'Click the Rerate icon next to Safari’s address bar and allow it on all websites.',
  },
  'hint.access.userscripts': {
    ru: 'Userscripts не может открыть letterboxd.com. Разрешите ему все сайты: Настройки → Приложения → Safari → Расширения → Userscripts → «Другие веб-сайты» → «Разрешить».',
    en: 'Userscripts can’t reach letterboxd.com. Allow it on all websites: Settings → Apps → Safari → Extensions → Userscripts → Other Websites → Allow.',
  },
  'hint.access.manager': {
    ru: '{manager} не пускает скрипт на letterboxd.com. Разрешите ему этот сайт в настройках {manager} и нажмите «Повторить».',
    en: '{manager} is keeping the script off letterboxd.com. Allow that site in the {manager} settings, then press “Try again”.',
  },

  'access.title': { ru: 'Разрешите доступ к сайтам', en: 'Allow access to the sites' },
  'access.sub': {
    ru: 'Расширению нужны imdb.com и letterboxd.com: на первом оно ставит оценки, на втором ищет фильмы. Другие сайты оно не трогает.',
    en: 'Rerate needs imdb.com and letterboxd.com: it sets ratings on the first and looks up films on the second. It doesn’t touch any other site.',
  },
  'login.title': { ru: 'Войдите в IMDb', en: 'Sign in to IMDb' },
  'login.sub': {
    ru: 'Оценки ставятся от вашего аккаунта, поэтому нужен вход на imdb.com в {browser}. Войдите и нажмите «Повторить».',
    en: 'Ratings are set from your own account, so you need to be signed in to imdb.com in {browser}. Sign in, then press “Try again”.',
  },
  'login.thisBrowser': { ru: 'этом браузере', en: 'this browser' },
  'error.title': { ru: 'Не получилось', en: 'Something went wrong' },
  'error.hint': {
    ru: 'Уже перенесённое не потеряется: при повторе одинаковые оценки пропускаются.',
    en: 'Nothing already moved is lost: on retry, matching ratings are skipped.',
  },
  'error.unknown': { ru: 'Неизвестная ошибка.', en: 'Unknown error.' },

  'done.title': { ru: 'Готово', en: 'Done' },
  'done.stopped': { ru: 'Остановлено', en: 'Stopped' },
  'done.sub.stopped': {
    ru: 'Можно продолжить с того же места: одинаковые оценки пропустим.',
    en: 'You can pick up where you left off: matching ratings are skipped.',
  },
  'done.sub.problems': {
    ru: 'Почти всё на месте. Что не получилось — ниже: нажмите на название, чтобы оценить вручную.',
    en: 'Almost everything made it. The rest is below: open a title to rate it by hand.',
  },
  'done.sub.kept': {
    ru: 'Где на IMDb уже стояла другая оценка, её оставили — список ниже.',
    en: 'Where IMDb already had a different rating, it was kept. They’re listed below.',
  },
  'done.sub.ok': { ru: 'Все оценки на IMDb.', en: 'All your ratings are on IMDb.' },
  'done.rated': { ru: 'Перенесено', en: 'Moved' },
  'done.unchanged': { ru: 'Уже совпадали', en: 'Already matched' },
  'done.kept': { ru: 'Оставили как на IMDb', en: 'Kept as on IMDb' },
  'done.notFound': { ru: 'Не нашли на IMDb', en: 'Not found on IMDb' },
  'done.failed': { ru: 'Не удалось поставить', en: 'Couldn’t be set' },
  'done.continue': { ru: 'Продолжить', en: 'Continue' },

  // IMDb (imdb.js)
  'imdb.network': { ru: 'IMDb не отвечает. Проверьте подключение к интернету.', en: 'IMDb isn’t responding. Check your internet connection.' },
  'imdb.auth': { ru: 'Нужно войти в IMDb.', en: 'You need to sign in to IMDb.' },
  'imdb.busy': { ru: 'IMDb временно ограничил запросы (HTTP {status}).', en: 'IMDb is limiting requests for now (HTTP {status}).' },
  'imdb.unexpected': { ru: 'Неожиданный ответ IMDb (HTTP {status}).', en: 'Unexpected response from IMDb (HTTP {status}).' },
  'imdb.slow': { ru: 'IMDb слишком долго открывается.', en: 'IMDb is taking too long to open.' },
  'imdb.tabClosed': { ru: 'Вкладку IMDb закрыли.', en: 'The IMDb tab was closed.' },
  'imdb.noTab': { ru: 'Не удалось открыть вкладку IMDb.', en: 'Couldn’t open an IMDb tab.' },
  'imdb.rejected': { ru: 'IMDb не принял оценку.', en: 'IMDb didn’t accept the rating.' },

  // ── 4b. IMDb → Letterboxd ────────────────────────────
  'export.title.one': { ru: 'Файл готов', en: 'Your file is ready' },
  'export.title.many': { ru: 'Файлы готовы', en: 'Your files are ready' },
  'export.sub.one': {
    ru: 'Загрузите его на странице импорта Letterboxd. Перед сохранением там будет видно, что нашлось.',
    en: 'Upload it on Letterboxd’s import page. You’ll see what matched before anything is saved.',
  },
  'export.sub.many': {
    ru: 'У Letterboxd лимит 1 МБ на файл, поэтому получилось {parts}. Загрузите их по очереди на странице импорта.',
    en: 'Letterboxd takes files up to 1 MB, so this is split into {parts}. Upload them one at a time on the import page.',
  },
  parts: {
    ru: { one: '{n} часть', few: '{n} части', many: '{n} частей', other: '{n} части' },
    en: { one: '{n} part', other: '{n} parts' },
  },
  'export.save': { ru: 'Сохранить', en: 'Save' },
  'export.download': { ru: 'Скачать', en: 'Download' },
  'export.openImport': { ru: 'Открыть импорт', en: 'Open import' },

  // ── Toast ────────────────────────────────────────────
  'toast.onImdb': { ru: '{titles} — оценки уже на IMDb.', en: '{titles} — now rated on IMDb.' },
  'toast.fileReady': { ru: '{titles} — файл для Letterboxd готов.', en: '{titles} — ready for Letterboxd.' },
  'titles.quote': { ru: '«{title}»', en: '“{title}”' },
  'titles.two': { ru: '{a} и {b}', en: '{a} and {b}' },
  'titles.more': { ru: '{a}, {b} и ещё {n}', en: '{a}, {b} and {n} more' },

  // ── The website (site/web.js) ────────────────────────
  'web.title': { ru: 'Это делается на imdb.com', en: 'This part happens on imdb.com' },
  'web.sub': {
    ru: 'Сайт не может ставить оценки на IMDb: открытого API для этого нет. Их ставит юзерскрипт прямо на imdb.com, от вашего аккаунта, — с той же карточкой, что здесь. Поставить его — пара минут.',
    en: 'A website can’t add ratings to IMDb: there’s no public API for it. A userscript does it right on imdb.com, from your account, with the same card as here. Installing it takes a couple of minutes.',
  },
  'web.hint': { ru: 'Уже поставили? Откройте {link} и нажмите ⇄.', en: 'Already installed? Open {link} and tap ⇄.' },
  'web.install': { ru: 'Как поставить', en: 'How to install' },

  // ── Outside the card ─────────────────────────────────
  'demo.badge': { ru: 'демо', en: 'demo' },
  'demo.title': {
    ru: 'Страница открыта вне расширения: IMDb и Letterboxd имитируются',
    en: 'Opened outside the extension: IMDb and Letterboxd are simulated',
  },
  'launcher.label': { ru: 'Перенести оценки (Rerate)', en: 'Move ratings (Rerate)' },
};
return { STRINGS };
})();

// ── extension/src/i18n.js ───────────────────────────────────────
const __extension_src_i18n_js = (() => {
const { STRINGS } = __extension_src_strings_js;
// Russian or English: the first of the browser's preferred languages that we
// have, English if neither is there. All the wording lives in strings.js.


const LANGUAGES = ['ru', 'en'];

/** ['de-DE', 'ru-RU', 'en'] → 'ru' */
function pickLanguage(preferred = []) {
  for (const tag of preferred) {
    const base = String(tag ?? '').toLowerCase().split(/[-_]/)[0];
    if (LANGUAGES.includes(base)) return base;
  }
  return 'en';
}

let current = 'en';
let rules = null;

function setLanguage(lang) {
  current = LANGUAGES.includes(lang) ? lang : 'en';
  rules = new Intl.PluralRules(current);
}

setLanguage(pickLanguage(globalThis.navigator?.languages ?? [globalThis.navigator?.language]));

const language = () => current;

/** 1234 → "1 234" / "1,234" */
const formatNumber = (n) => n.toLocaleString(current);

const show = (value) => (typeof value === 'number' ? formatNumber(value) : value);

function template(key, n) {
  const entry = STRINGS[key]?.[current] ?? STRINGS[key]?.en;
  if (entry == null) return key; // a missing string shows its key rather than breaking the page
  if (typeof entry === 'string') return entry;
  return entry[rules.select(n)] ?? entry.other;
}

/** t('ratings', { n: 5 }) → "5 оценок" / "5 ratings" */
function t(key, vars = {}) {
  return template(key, vars.n).replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(show(vars[name])) : match));
}

/** Like t(), but a placeholder may be a DOM node (a link inside a sentence). Returns children for h(). */
function tNodes(key, vars = {}) {
  return template(key, vars.n)
    .split(/(\{\w+\})/)
    .filter(Boolean)
    .map((part) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1];
      return name && name in vars ? show(vars[name]) : part;
    });
}
return { LANGUAGES, pickLanguage, setLanguage, language, formatNumber, t, tNodes };
})();

// ── extension/src/lib/dom.js ────────────────────────────────────
const __extension_src_lib_dom_js = (() => {
/**
 * Tiny element factory. Text children are always inserted as text nodes, so
 * titles coming from user files can never inject markup.
 */
function h(tag, props, ...children) {
  const el = document.createElement(tag);

  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }

  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === '') continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Same idea as h(), for inline SVG icons (no innerHTML, so it is safe on any page). */
function svg(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs ?? {})) el.setAttribute(key, String(value));
  el.append(...children.flat());
  return el;
}

/** The thin × used on close buttons. */
const crossIcon = (size = 10) =>
  svg(
    'svg',
    { viewBox: '0 0 12 12', width: size, height: size, 'aria-hidden': 'true' },
    svg('path', { d: 'M1.5 1.5l9 9m0-9l-9 9', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }),
  );
return { h, svg, crossIcon };
})();

// ── extension/src/lib/text.js ───────────────────────────────────
const __extension_src_lib_text_js = (() => {
const { t } = __extension_src_i18n_js;
/** «Дюна», «Матрица» и ещё 410 · “Dune”, “The Matrix” and 410 more */
function titlesPhrase(items) {
  const [a, b] = items.slice(0, 2).map((item) => t('titles.quote', { title: item.title }));
  const rest = items.length - 2;
  if (rest > 0) return t('titles.more', { a, b, n: rest });
  return b ? t('titles.two', { a, b }) : (a ?? '');
}
return { titlesPhrase };
})();

// ── extension/src/rating.js ─────────────────────────────────────
const __extension_src_rating_js = (() => {
// Letterboxd: 0.5–5 stars in half-star steps. IMDb: integers 1–10.
// The two scales map one-to-one: IMDb = stars × 2, stars = IMDb ÷ 2.

/** "3.5" → 7. Returns null for anything that is not a valid star rating. */
function starsToTen(stars) {
  const value = Number(stars) * 2;
  return Number.isInteger(value) && value >= 1 && value <= 10 ? value : null;
}

/** 7 → 3.5. Returns null for anything that is not a valid IMDb rating. */
function tenToStars(ten) {
  const value = Number(ten);
  return Number.isInteger(value) && value >= 1 && value <= 10 ? value / 2 : null;
}

/** 3.5 → "★★★½" */
function formatStars(stars) {
  return '★'.repeat(Math.floor(stars)) + (stars % 1 ? '½' : '');
}
return { starsToTen, tenToStars, formatStars };
})();

// ── extension/src/lib/csv.js ────────────────────────────────────
const __extension_src_lib_csv_js = (() => {
/**
 * RFC 4180 CSV parser: quoted fields, "" escapes, commas and newlines inside
 * quotes, CRLF or LF line endings, optional UTF-8 BOM.
 * @returns {string[][]}
 */
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];

    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
      continue;
    }

    if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }

  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.length > 1 || r[0] !== '');
}

/**
 * Parses CSV with a header row into records keyed by column name.
 * @returns {{ headers: string[], records: Record<string, string>[] }}
 */
function parseCsvRecords(text) {
  const [head = [], ...rows] = parseCsv(text);
  const headers = head.map((h) => h.trim());
  const records = rows.map((row) =>
    Object.fromEntries(headers.map((h, i) => [h, (row[i] ?? '').trim()])),
  );
  return { headers, records };
}
return { parseCsv, parseCsvRecords };
})();

// ── extension/src/lib/zip.js ────────────────────────────────────
const __extension_src_lib_zip_js = (() => {
// Minimal ZIP reader — just enough for Letterboxd's export archive.
// Supports "stored" and "deflate" entries; inflating is done by the browser's
// native DecompressionStream, so there is no third-party dependency.

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** @returns {{ name: string, method: number, size: number, offset: number }[]} */
function listZip(buffer) {
  const view = new DataView(buffer);
  const minEnd = Math.max(0, buffer.byteLength - 22 - 0xffff);

  let end = -1;
  for (let i = buffer.byteLength - 22; i >= minEnd; i--) {
    if (view.getUint32(i, true) === EOCD) { end = i; break; }
  }
  if (end < 0) throw new Error('Not a ZIP archive');

  const count = view.getUint16(end + 10, true);
  const names = new TextDecoder();
  const entries = [];

  let p = view.getUint32(end + 16, true);
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== CENTRAL) throw new Error('Corrupted ZIP directory');
    const nameLength = view.getUint16(p + 28, true);
    entries.push({
      method: view.getUint16(p + 10, true),
      size: view.getUint32(p + 20, true),
      offset: view.getUint32(p + 42, true),
      name: names.decode(new Uint8Array(buffer, p + 46, nameLength)),
    });
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return entries;
}

/** @returns {Promise<Uint8Array>} */
async function readZipEntry(buffer, entry) {
  const view = new DataView(buffer);
  const o = entry.offset;
  if (view.getUint32(o, true) !== LOCAL) throw new Error('Corrupted ZIP entry');

  const start = o + 30 + view.getUint16(o + 26, true) + view.getUint16(o + 28, true);
  const data = new Uint8Array(buffer, start, entry.size);

  if (entry.method === 0) return data;
  if (entry.method === 8) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error(`Unsupported ZIP compression method ${entry.method}`);
}
return { listZip, readZipEntry };
})();

// ── extension/src/readers.js ────────────────────────────────────
const __extension_src_readers_js = (() => {
const { t } = __extension_src_i18n_js;
const { parseCsvRecords } = __extension_src_lib_csv_js;
const { listZip, readZipEntry } = __extension_src_lib_zip_js;
const { starsToTen, tenToStars } = __extension_src_rating_js;
// Turns a Letterboxd or IMDb export file into a common list of rated titles.
//
// Item shape:
//   { key, title, year, stars, ten, imdbId, letterboxdUri, kind, date }
//   kind: 'film' | 'series' | 'other' (episodes, games — Letterboxd has none)


/** An error whose message is safe and useful to show to the user as-is. */
class ReadError extends Error {}

/** @returns {Promise<{ source: 'letterboxd' | 'imdb', items: object[] }>} */
async function readExportFile(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  return isZip ? readLetterboxdZip(buffer) : parseExportText(decodeText(bytes));
}

/** Current exports are UTF-8; very old IMDb exports were Windows-1252. */
function decodeText(bytes) {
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
    throw new ReadError(t('read.badZip'));
  }

  // The archive also has deleted/ and orphaned/ folders with their own CSVs.
  const ratings = entries
    .filter((e) => e.name === 'ratings.csv' || e.name.endsWith('/ratings.csv'))
    .filter((e) => !/(^|\/)(deleted|orphaned)\//.test(e.name))
    .sort((a, b) => a.name.length - b.name.length)[0];

  if (!ratings) throw new ReadError(t('read.noRatingsCsv'));
  return parseExportText(decodeText(await readZipEntry(buffer, ratings)));
}

function parseExportText(text) {
  const { headers, records } = parseCsvRecords(text);
  const has = (name) => headers.includes(name);

  if (has('Const') && has('Your Rating')) return { source: 'imdb', items: fromImdb(records) };
  if (has('Const')) throw new ReadError(t('read.imdbList'));
  if (has('Letterboxd URI') && has('Rating')) {
    return { source: 'letterboxd', items: fromLetterboxd(records, has('Watched Date')) };
  }
  if (has('Letterboxd URI')) throw new ReadError(t('read.letterboxdNoRatings'));
  throw new ReadError(t('read.unknown'));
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
function imdbKind(type = '') {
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
return { ReadError, readExportFile, decodeText, parseExportText, imdbKind };
})();

// ── extension/src/transfer.js ───────────────────────────────────
const __extension_src_transfer_js = (() => {
const { isAbort, runPool, sleep, withRetry } = __extension_src_lib_async_js;
const RESOLVE_CONCURRENCY = 4;
const RATE_CONCURRENCY = 2;
const RATE_GAP_MS = 150; // be a polite client: ~10 ratings per second at most

/**
 * Letterboxd → IMDb.
 *   1. find the IMDb ID of every film,
 *   2. read the ratings already on IMDb (skip identical ones, optionally keep different ones),
 *   3. set the rest.
 * Safe to run again after a stop or failure: identical ratings are skipped.
 *
 * @param {object[]} items   rated titles from readers.js
 * @param {object}   deps
 * @param {(item, signal) => Promise<string|null>} deps.resolve   item → IMDb ID
 * @param {{ getMyRatings: Function, rate: Function }} deps.imdb
 */
async function transferToImdb(items, { resolve, imdb, keepExisting = true, signal, onPhase, onProgress }) {
  const report = { rated: [], unchanged: [], kept: [], notFound: [], failed: [], stopped: false };

  try {
    onPhase?.('resolve', items.length);
    const byImdbId = new Map();
    const position = new Map();
    await runPool(
      items,
      async (item, index) => {
        const imdbId = await resolve(item, signal).catch((e) => {
          if (isAbort(e)) throw e;
          return null;
        });
        if (!imdbId) {
          report.notFound.push(item);
        } else if (!position.has(imdbId) || index > position.get(imdbId)) {
          // Two entries for one IMDb title: the one further down the file wins,
          // whichever lookup happened to finish first.
          position.set(imdbId, index);
          byImdbId.set(imdbId, { ...item, imdbId });
        }
      },
      { concurrency: RESOLVE_CONCURRENCY, signal, onProgress },
    );

    const resolved = [...byImdbId.values()];
    onPhase?.('check', resolved.length);
    const current = await imdb.getMyRatings(
      resolved.map((it) => it.imdbId),
      { signal, onProgress },
    );

    const todo = [];
    for (const item of resolved) {
      const now = current.get(item.imdbId) ?? null;
      if (now === item.ten) report.unchanged.push(item);
      else if (now !== null && keepExisting) report.kept.push({ ...item, current: now });
      else todo.push(item);
    }

    onPhase?.('rate', todo.length);
    await runPool(
      todo,
      async (item) => {
        try {
          await withRetry(() => imdb.rate(item.imdbId, item.ten), {
            signal,
            retries: 4,
            isRetryable: (e) => e?.code === 'busy' || e?.code === 'network',
          });
          report.rated.push(item);
        } catch (e) {
          if (isAbort(e) || e?.code === 'auth') throw e;
          report.failed.push({ ...item, error: e?.message ?? String(e) });
        }
        await sleep(RATE_GAP_MS, signal);
      },
      { concurrency: RATE_CONCURRENCY, signal, onProgress },
    );
  } catch (e) {
    if (!isAbort(e)) throw e;
    report.stopped = true;
  }

  return report;
}
return { transferToImdb };
})();

// ── extension/src/app.js ────────────────────────────────────────
const __extension_src_app_js = (() => {
const { buildLetterboxdImport } = __extension_src_letterboxd_js;
const { isAbort } = __extension_src_lib_async_js;
const { formatNumber, language, t, tNodes } = __extension_src_i18n_js;
const { crossIcon, h } = __extension_src_lib_dom_js;
const { titlesPhrase } = __extension_src_lib_text_js;
const { formatStars } = __extension_src_rating_js;
const { readExportFile, ReadError } = __extension_src_readers_js;
const { transferToImdb } = __extension_src_transfer_js;
// The whole interface: four steps in one card. It knows nothing about where it
// runs; everything that does (network, storage, wording) comes from `platform`:
// the extension (platform.js), the demo (demo.js) or the userscript.


// One interface per page, set by mountApp().
let platform = null;
let els = null;

const LINKS = {
  letterboxdExport: 'https://letterboxd.com/settings/data/',
  letterboxdImport: 'https://letterboxd.com/import/',
  imdbRatings: 'https://www.imdb.com/list/ratings/',
  imdbSignIn: 'https://www.imdb.com/registration/signin/',
  imdbSearch: (item) => `https://www.imdb.com/find/?q=${encodeURIComponent(`${item.title} ${item.year ?? ''}`.trim())}`,
};

// Wording that depends on where the app runs: a platform can replace these hints.
const hint = (key) => platform.hints?.[key] ?? t(`hint.${key}`);

const initialState = () => ({
  step: 1,
  showHow: false,
  loading: false,
  fileName: '',
  data: null, // { source, items } from readers.js
  error: '',
  run: null, // Letterboxd → IMDb progress / result
  exported: null, // IMDb → Letterboxd files
});

const state = {
  ...initialState(),
  direction: 'lb2imdb', // 'lb2imdb' | 'imdb2lb'
  keepExisting: true,
  include: { film: true, series: true },
};

// Phones and tablets: no drag and drop, files go through the share sheet.
const touch = matchMedia('(pointer: coarse)').matches;

const toLetterboxd = () => state.direction === 'imdb2lb';
const expectedSource = () => (toLetterboxd() ? 'imdb' : 'letterboxd');

function selectedItems() {
  const items = state.data?.items ?? [];
  return toLetterboxd() ? items.filter((it) => it.kind !== 'other' && state.include[it.kind]) : items;
}

// ── Rendering ──────────────────────────────────────────

let shownStep = 0;

function render() {
  const screens = { 1: directionStep, 2: fileStep, 3: reviewStep, 4: toLetterboxd() ? exportStep : transferStep };
  const screen = screens[state.step]();
  const isNewStep = shownStep !== state.step;

  els.dots.forEach((dot, i) => dot.classList.toggle('on', i === state.step - 1));
  if (isNewStep) screen.classList.add('enter');
  els.view.replaceChildren(screen);

  if (isNewStep) {
    shownStep = state.step;
    screen.querySelector('h1')?.focus({ preventScroll: true });
  }
}

function go(step) {
  state.step = step;
  render();
}

function restart() {
  Object.assign(state, initialState());
  render();
}

const heading = (text) => h('h1', { tabindex: -1 }, text);
const footer = (left, right) => h('div', { class: 'footer' }, left ?? h('span'), right);
const textLink = (text, onclick) => h('button', { type: 'button', class: 'link', onclick }, text);
const extLink = (text, href, className = 'link') =>
  h('a', { class: className, href, target: '_blank', rel: 'noreferrer' }, text);
const button = (text, onclick, { disabled = false, ghost = false } = {}) =>
  h('button', { type: 'button', class: ghost ? 'btn ghost' : 'btn', disabled, onclick }, text);

function option({ type = 'checkbox', name, checked, label, count, onChange }) {
  return h(
    'label',
    { class: 'option' },
    h('input', { type, name, checked, onchange: (e) => onChange(e.target.checked) }),
    label,
    count != null ? h('span', { class: 'count' }, formatNumber(count)) : null,
  );
}

const titleWithYear = (item) => [item.title, item.year ? h('span', { class: 'y' }, item.year) : null];

// ── 1. Direction ───────────────────────────────────────

function directionStep() {
  const choose = (direction) => () => {
    state.direction = direction;
    if (state.data && state.data.source !== expectedSource()) Object.assign(state, { data: null, fileName: '' });
  };

  return h(
    'div',
    {},
    heading(t('direction.title')),
    h('p', { class: 'sub' }, t('direction.sub')),
    h(
      'div',
      { class: 'options', role: 'radiogroup' },
      option({ type: 'radio', name: 'direction', checked: !toLetterboxd(), label: t('direction.toImdb'), onChange: choose('lb2imdb') }),
      option({ type: 'radio', name: 'direction', checked: toLetterboxd(), label: t('direction.toLetterboxd'), onChange: choose('imdb2lb') }),
    ),
    state.showHow
      ? h('p', { class: 'note' }, t('direction.how'))
      : null,
    footer(
      textLink(t(state.showHow ? 'direction.hideHow' : 'direction.showHow'), () => {
        state.showHow = !state.showHow;
        render();
      }),
      button(t('next'), () => go(2)),
    ),
  );
}

// ── 2. File ────────────────────────────────────────────

function fileStep() {
  const lb = !toLetterboxd();
  if (lb && platform.ratesImdb === false) return imdbOnlyScreen();

  const input = h('input', {
    type: 'file',
    class: 'sr-only',
    accept: lb ? '.zip,.csv' : '.csv',
    onchange: () => {
      const file = input.files[0];
      input.value = '';
      if (file) loadFile(file);
    },
  });

  let content;
  if (state.loading) content = [h('strong', {}, t('file.reading'))];
  else if (state.data) content = [h('strong', {}, state.fileName), h('span', {}, `${t('ratings', { n: state.data.items.length })} · ${t('file.chooseOther')}`)];
  else if (touch) content = [h('strong', {}, t('file.pick')), h('span', {}, t(lb ? 'file.pick.zipCsv' : 'file.pick.csv'))];
  else content = [h('strong', {}, t('file.drop')), h('span', {}, t(lb ? 'file.drop.zipCsv' : 'file.drop.csv'))];

  const zone = h(
    'label',
    {
      class: `drop${state.data ? ' ok' : ''}${state.loading ? ' busy' : ''}`,
      ondragenter: () => zone.classList.add('over'),
      ondragover: () => zone.classList.add('over'),
      ondragleave: () => zone.classList.remove('over'),
      ondrop: () => zone.classList.remove('over'),
    },
    input,
    content,
  );

  const howTo = lb
    ? tNodes('file.howto.letterboxd', { link: extLink('Settings → Data', LINKS.letterboxdExport) })
    : tNodes('file.howto.imdb', { link: extLink('Your ratings', LINKS.imdbRatings) });

  return h(
    'div',
    {},
    heading(t(lb ? 'file.title.letterboxd' : 'file.title.imdb')),
    h('p', { class: 'sub' }, howTo),
    zone,
    state.error ? h('p', { class: 'error', role: 'alert' }, state.error) : null,
    footer(textLink(t('back'), () => go(1)), button(t('next'), () => go(3), { disabled: !state.data || state.loading })),
  );
}

/** On the website: rating on IMDb only works from imdb.com itself, so point there. */
function imdbOnlyScreen() {
  const imdb = h('a', { class: 'link', href: platform.links.imdb }, 'imdb.com');
  return h(
    'div',
    {},
    heading(t('web.title')),
    h('p', { class: 'sub' }, t('web.sub')),
    h('p', { class: 'hint' }, tNodes('web.hint', { link: imdb })),
    footer(textLink(t('back'), () => go(1)), h('a', { class: 'btn', href: platform.links.install }, t('web.install'))),
  );
}

async function loadFile(file) {
  Object.assign(state, { loading: true, error: '', data: null, fileName: file.name, step: 2 });
  render();

  try {
    const data = await readExportFile(file);
    if (!data.items.length) throw new ReadError(t('file.empty'));

    const switched = data.source !== expectedSource();
    if (switched) state.direction = data.source === 'imdb' ? 'imdb2lb' : 'lb2imdb';
    Object.assign(state, { data, loading: false });
    render();

    if (switched) {
      showToast(t(data.source === 'imdb' ? 'file.switched.imdb' : 'file.switched.letterboxd'));
    }
  } catch (error) {
    if (!(error instanceof ReadError)) console.error(error);
    Object.assign(state, {
      loading: false,
      data: null,
      fileName: '',
      error: error instanceof ReadError ? error.message : t('file.unreadable'),
    });
    render();
  }
}

// ── 3. Review ──────────────────────────────────────────

function reviewStep() {
  const lb = !toLetterboxd();
  const items = selectedItems();
  const n = items.length;
  const kinds = { film: 0, series: 0, other: 0 };
  for (const it of state.data.items) kinds[it.kind]++;

  const toggle = (kind) => (checked) => {
    state.include[kind] = checked;
    render();
  };

  let options = [];
  const hints = [];
  if (lb) {
    options = [
      option({
        checked: state.keepExisting,
        label: t('review.keepExisting'),
        onChange: (checked) => (state.keepExisting = checked),
      }),
    ];
  } else {
    if (kinds.film && kinds.series) {
      options = [
        option({ checked: state.include.film, label: t('review.films'), count: kinds.film, onChange: toggle('film') }),
        option({ checked: state.include.series, label: t('review.series'), count: kinds.series, onChange: toggle('series') }),
      ];
    }
    if (kinds.series && state.include.series) hints.push(t('review.seriesHint'));
    if (kinds.other) hints.push(t('review.otherHint', { n: kinds.other }));
  }

  return h(
    'div',
    {},
    heading(n ? t('review.title', { n }) : t('review.nothing')),
    h('p', { class: 'sub' }, t(lb ? 'review.sub.toImdb' : 'review.sub.toLetterboxd')),
    options.length ? h('div', { class: 'options' }, options) : null,
    hints.length ? h('p', { class: 'hint' }, hints.join(' ')) : null,
    previewList(items, lb),
    footer(
      textLink(t('back'), () => go(2)),
      lb
        ? button(t('review.transfer'), startTransfer, { disabled: !n })
        : button(t(touch ? 'review.save' : 'review.download'), exportForLetterboxd, { disabled: !n }),
    ),
  );
}

function previewList(items, lb) {
  const LIMIT = 300;
  const rows = items.slice(0, LIMIT).map((item) =>
    h(
      'div',
      { class: 'row' },
      h('span', { class: 't', title: item.title }, titleWithYear(item)),
      h(
        'span',
        { class: 'r' },
        lb
          ? [formatStars(item.stars), h('i', {}, '→'), h('b', {}, item.ten)]
          : [item.ten, h('i', {}, '→'), h('b', {}, formatStars(item.stars))],
      ),
    ),
  );
  if (items.length > LIMIT) rows.push(h('div', { class: 'row more' }, t('review.more', { n: items.length - LIMIT })));
  return items.length ? h('div', { class: 'list' }, rows) : null;
}

// ── 4a. Letterboxd → IMDb ──────────────────────────────

let progress = null; // live DOM refs, updated without re-rendering

async function startTransfer() {
  // Must be the first await: Safari only shows its prompt during a click.
  if (!(await platform.requestAccess())) {
    state.run = { phase: 'access' };
    go(4);
    return;
  }

  const controller = new AbortController();
  state.run = { phase: 'auth', done: 0, total: 0, controller };
  go(4);

  const imdb = platform.createImdb();
  try {
    await imdb.checkAuth();
    const report = await transferToImdb(selectedItems(), {
      resolve: platform.resolve,
      imdb,
      keepExisting: state.keepExisting,
      signal: controller.signal,
      onPhase: (phase, total) => updateProgress({ phase, total, done: 0 }),
      onProgress: (done, total) => updateProgress({ done, total }),
    });
    state.run = { phase: 'done', report };
    if (!report.stopped) celebrate([...report.rated, ...report.unchanged], 'toast.onImdb');
  } catch (error) {
    if (error?.code === 'auth') state.run = { phase: 'login' };
    else if (isAbort(error)) state.run = null;
    else {
      console.error(error);
      state.run = { phase: 'error', message: error?.message || t('error.unknown') };
    }
  } finally {
    await Promise.allSettled([imdb.close(), platform.flush()]);
  }

  if (!state.run) go(3);
  else if (state.step === 4) render();
}

function updateProgress(patch) {
  Object.assign(state.run, patch);
  if (!progress) return;
  const { phase, done, total } = state.run;
  progress.label.textContent = phase ? t(`phase.${phase}`) : '';
  progress.track.classList.toggle('wait', !total);
  progress.bar.style.width = total ? `${(done / total) * 100}%` : '';
  progress.count.textContent = total ? t('transfer.count', { done, total }) : '';
}

function transferStep() {
  progress = null;
  const { phase } = state.run;
  if (phase === 'access') return accessScreen();
  if (phase === 'login') return loginScreen();
  if (phase === 'error') return errorScreen(state.run.message);
  if (phase === 'done') return doneScreen(state.run.report);

  const stop = button(
    t('transfer.stop'),
    () => {
      stop.disabled = true;
      stop.textContent = t('transfer.stopping');
      state.run.controller.abort();
    },
    { ghost: true },
  );
  progress = { label: h('p', { class: 'sub' }), bar: h('i'), count: h('div', { class: 'progress-meta' }) };
  progress.track = h('div', { class: 'progress' }, progress.bar);

  const screen = h(
    'div',
    {},
    heading(t('transfer.title')),
    progress.label,
    progress.track,
    progress.count,
    h('p', { class: 'hint' }, hint('transfer')),
    footer(null, stop),
  );
  updateProgress({});
  return screen;
}

function accessScreen() {
  return h(
    'div',
    {},
    heading(t('access.title')),
    h('p', { class: 'sub' }, t('access.sub')),
    h('p', { class: 'hint' }, hint('access')),
    footer(textLink(t('back'), () => go(3)), button(t('retry'), startTransfer)),
  );
}

function loginScreen() {
  return h(
    'div',
    {},
    heading(t('login.title')),
    h('p', { class: 'sub gap' }, t('login.sub', { browser: platform.safari ? 'Safari' : t('login.thisBrowser') })),
    footer(extLink(t('openImdb'), LINKS.imdbSignIn), button(t('retry'), startTransfer)),
  );
}

function errorScreen(message) {
  return h(
    'div',
    {},
    heading(t('error.title')),
    h('p', { class: 'sub' }, message),
    h('p', { class: 'hint' }, t('error.hint')),
    footer(textLink(t('back'), () => go(3)), button(t('retry'), startTransfer)),
  );
}

function stat(label, list, renderItem) {
  if (!list.length) return null;
  const head = [h('span', {}, label), h('b', {}, formatNumber(list.length))];
  if (!renderItem) return h('div', { class: 'stat' }, head);
  return h('details', {}, h('summary', { class: 'stat' }, head), h('ul', { class: 'mini' }, list.map(renderItem)));
}

function doneScreen(report) {
  const problems = report.notFound.length + report.failed.length;
  let sub;
  if (report.stopped) sub = t('done.sub.stopped');
  else if (problems) sub = t('done.sub.problems');
  else if (report.kept.length) sub = t('done.sub.kept');
  else sub = t('done.sub.ok');

  const rows = [
    stat(t('done.rated'), report.rated),
    stat(t('done.unchanged'), report.unchanged),
    stat(t('done.kept'), report.kept, (it) =>
      h('li', {}, h('span', { class: 't' }, titleWithYear(it)), h('span', { class: 'r' }, `IMDb ${it.current} · LB ${formatStars(it.stars)}`)),
    ),
    stat(t('done.notFound'), report.notFound, (it) =>
      h('li', {}, h('a', { class: 't', href: LINKS.imdbSearch(it), target: '_blank', rel: 'noreferrer' }, titleWithYear(it)), h('span', { class: 'r' }, formatStars(it.stars))),
    ),
    stat(t('done.failed'), report.failed, (it) =>
      h('li', {}, h('a', { class: 't', href: `https://www.imdb.com/title/${it.imdbId}/`, target: '_blank', rel: 'noreferrer' }, titleWithYear(it)), h('span', { class: 'r' }, it.ten)),
    ),
  ].filter(Boolean);

  return h(
    'div',
    {},
    heading(t(report.stopped ? 'done.stopped' : 'done.title')),
    h('p', { class: 'sub' }, sub),
    rows.length ? h('div', { class: 'stats' }, rows) : null,
    footer(
      textLink(t('startOver'), restart),
      report.stopped ? button(t('done.continue'), startTransfer) : extLink(t('openImdb'), LINKS.imdbRatings, 'btn'),
    ),
  );
}

// ── 4b. IMDb → Letterboxd ──────────────────────────────

function exportForLetterboxd() {
  const items = selectedItems();
  const parts = buildLetterboxdImport(items);
  state.exported = parts.map((part, i) => ({
    ...part,
    name: parts.length > 1 ? `letterboxd-import-${i + 1}.csv` : 'letterboxd-import.csv',
  }));
  saveFiles(state.exported);
  go(4);
  celebrate(items, 'toast.fileReady');
}

const asFile = ({ name, text }) => new File([text], name, { type: 'text/csv' });

/**
 * On a phone a "download" lands somewhere hard to find, so the share sheet
 * goes first: it has Save to Files. Must run inside the click handler.
 */
function saveFiles(files) {
  const shared = files.map(asFile);
  if (touch && navigator.canShare?.({ files: shared })) {
    navigator.share({ files: shared }).catch((error) => {
      if (error?.name !== 'AbortError') files.forEach(download);
    });
  } else {
    files.forEach(download);
  }
}

function download({ name, text }) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function exportStep() {
  const files = state.exported;
  const many = files.length > 1;
  return h(
    'div',
    {},
    heading(t(many ? 'export.title.many' : 'export.title.one')),
    h('p', { class: 'sub' }, many ? t('export.sub.many', { parts: t('parts', { n: files.length }) }) : t('export.sub.one')),
    h(
      'div',
      { class: 'files' },
      files.map((file) =>
        h(
          'div',
          { class: 'file' },
          h('span', { class: 't' }, file.name),
          h('span', { class: 'r' }, t('ratings', { n: file.count })),
          textLink(t(touch ? 'export.save' : 'export.download'), () => saveFiles([file])),
        ),
      ),
    ),
    footer(textLink(t('startOver'), restart), extLink(t('export.openImport'), LINKS.letterboxdImport, 'btn')),
  );
}

// ── Toast ──────────────────────────────────────────────

let toastTimer = 0;
let toastId = 0;

function showToast(text) {
  const id = ++toastId;
  const posters = els.toast.querySelector('.toast-posters');
  posters.replaceChildren();
  els.toast.querySelector('.toast-text').textContent = text;
  els.toast.hidden = false;
  requestAnimationFrame(() => els.toast.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 12_000);

  return {
    setPosters(urls) {
      if (id !== toastId) return;
      posters.replaceChildren(...urls.map((src) => h('img', { src, alt: '', onerror: (e) => e.target.remove() })));
    },
  };
}

function hideToast() {
  clearTimeout(toastTimer);
  els.toast.classList.remove('show');
  setTimeout(() => {
    if (!els.toast.classList.contains('show')) els.toast.hidden = true;
  }, 200);
}

async function celebrate(items, messageKey) {
  if (!items.length) return;
  const top = [...items].sort((a, b) => b.ten - a.ten);
  const toast = showToast(t(messageKey, { titles: titlesPhrase(top) }));
  toast.setPosters(await platform.fetchPosters(top.slice(0, 3).map((it) => it.imdbId).filter(Boolean)));
}

// ── Boot ───────────────────────────────────────────────

/**
 * Builds the card inside `container` and shows step 1.
 * @returns {{ card: HTMLElement, refresh: () => void }} the card, for the host page's own
 *   controls, and refresh() to redraw after setLanguage()
 */
function mountApp(container, appPlatform) {
  platform = appPlatform;

  const card = h(
    'section',
    { class: 'card' },
    h('div', { class: 'steps', 'aria-hidden': 'true' }, [1, 2, 3, 4].map(() => h('i'))),
    h('div', { id: 'view' }),
  );
  const toast = h(
    'aside',
    { class: 'toast', role: 'status', hidden: true },
    h('div', { class: 'toast-posters' }),
    h('p', { class: 'toast-text' }),
    h('button', { type: 'button', class: 'toast-close', 'aria-label': t('close'), onclick: hideToast }, crossIcon(10)),
  );
  container.append(h('main', { class: 'stage' }, h('div', { class: 'band', 'aria-hidden': 'true' }), card, toast));
  els = { card, toast, view: card.querySelector('#view'), dots: [...card.querySelectorAll('.steps i')] };

  const badge = platform.demo ? h('span', { class: 'badge' }) : null;
  if (badge) card.append(badge);

  // Dropping a file anywhere on the first three steps just works.
  container.addEventListener('dragover', (e) => e.preventDefault());
  container.addEventListener('drop', (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file && state.step <= 3 && !state.loading) loadFile(file);
  });
  container.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideToast();
  });
  addEventListener('beforeunload', (e) => {
    if (state.run?.controller && !state.run.controller.signal.aborted) e.preventDefault();
  });

  /** Redraws everything in the current language (the website has a switch); state stays. */
  function refresh() {
    container.lang = language();
    toast.querySelector('.toast-close').setAttribute('aria-label', t('close'));
    badge?.replaceChildren(t('demo.badge'));
    badge?.setAttribute('title', t('demo.title'));
    render();
  }

  refresh();
  return { card, refresh };
}
return { mountApp };
})();

// ── extension/src/imdb.js ───────────────────────────────────────
const __extension_src_imdb_js = (() => {
const { t } = __extension_src_i18n_js;
const { withRetry } = __extension_src_lib_async_js;
const { HttpError } = __extension_src_lib_http_js;
// IMDb has no public write API and no import. Ratings are set with the same
// GraphQL mutation the "Rate" button on imdb.com sends, executed from inside
// an imdb.com tab — so the request carries the user's own login session and
// we never see or need a password.


const ENDPOINT = 'https://api.graphql.imdb.com/';
const HOME = 'https://www.imdb.com/';
const BATCH = 25;

const RATE_TITLE = `mutation UpdateTitleRating($rating: Int!, $titleId: ID!) {
  rateTitle(input: { rating: $rating, titleId: $titleId }) { rating { value } }
}`;
const MY_RATINGS = `query MyRatings($ids: [ID!]!) {
  titles(ids: $ids) { id userRating { value } }
}`;
const POSTERS = `query Posters($ids: [ID!]!) {
  titles(ids: $ids) { id primaryImage { url } }
}`;

class ImdbError extends Error {
  /** @param {'auth' | 'busy' | 'network' | 'api'} code */
  constructor(code, message) {
    super(message);
    this.name = 'ImdbError';
    this.code = code;
  }
}

const retryable = (e) => e?.code === 'busy' || e?.code === 'network';

/**
 * Sends one GraphQL request from an imdb.com page. Must be self-contained: the
 * extension serializes it into an imdb.com tab, the userscript calls it as is.
 * Either way it runs on imdb.com, so the request goes out with the page's
 * origin and cookies, exactly like the site's own.
 */
async function requestFromImdbPage(body) {
  const sessionId = document.cookie
    .split(';')
    .map((c) => c.trim().split('='))
    .find(([name]) => name === 'session-id')?.[1];

  const headers = { 'content-type': 'application/json', 'x-imdb-client-name': 'imdb-web-next' };
  if (sessionId) headers['x-amzn-sessionid'] = sessionId;

  try {
    const res = await fetch('https://api.graphql.imdb.com/', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(body),
    });
    const text = await res.text();
    try {
      return { status: res.status, json: JSON.parse(text) };
    } catch {
      return { status: res.status, json: null };
    }
  } catch (error) {
    return { status: 0, error: String(error) };
  }
}

const isAuthError = (e) =>
  /authenticat|not logged in|unauthori[sz]ed/i.test(e?.message ?? '') ||
  ['UNAUTHENTICATED', 'UNAUTHORIZED'].includes(e?.extensions?.code);

/** Maps a raw GraphQL response to data or a typed ImdbError. */
function interpretResponse(response) {
  if (!response || response.status === 0) {
    throw new ImdbError('network', t('imdb.network'));
  }
  const { status, json } = response;
  const errors = json?.errors ?? [];

  if (errors.some(isAuthError) || status === 401) throw new ImdbError('auth', t('imdb.auth'));
  if (status === 429 || status >= 500 || (status === 403 && !json)) {
    throw new ImdbError('busy', t('imdb.busy', { status: String(status) }));
  }
  if (!json?.data) throw new ImdbError('api', errors[0]?.message ?? t('imdb.unexpected', { status: String(status) }));
  return { data: json.data, errors };
}

function waitForLoad(tabId, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      error ? reject(error) : resolve();
    };
    const onUpdated = (id, info) => {
      if (id === tabId && info.status === 'complete') finish();
    };
    const timer = setTimeout(() => finish(new ImdbError('network', t('imdb.slow'))), timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId).then(
      (tab) => tab.status === 'complete' && finish(),
      () => finish(new ImdbError('network', t('imdb.tabClosed'))),
    );
  });
}

/**
 * The user's ratings on IMDb, over any `call(query, variables, operationName)`
 * that returns interpretResponse() output.
 */
function ratingsClient(call) {
  async function getMyRatings(ids, { signal, onProgress } = {}) {
    const ratings = new Map();
    for (let i = 0; i < ids.length; i += BATCH) {
      signal?.throwIfAborted();
      const { data } = await withRetry(
        () => call(MY_RATINGS, { ids: ids.slice(i, i + BATCH) }, 'MyRatings'),
        { signal, isRetryable: retryable },
      );
      for (const title of data.titles ?? []) {
        if (title?.id) ratings.set(title.id, title.userRating?.value ?? null);
      }
      onProgress?.(Math.min(i + BATCH, ids.length), ids.length);
    }
    return ratings;
  }

  return {
    getMyRatings,

    /** Throws ImdbError('auth') when the browser isn't signed in to IMDb. */
    async checkAuth() {
      await getMyRatings(['tt0111161']);
    },

    async rate(imdbId, value) {
      const { data, errors } = await call(RATE_TITLE, { rating: value, titleId: imdbId }, 'UpdateTitleRating');
      if (data?.rateTitle?.rating?.value !== value) {
        throw new ImdbError('api', errors[0]?.message ?? t('imdb.rejected'));
      }
    },
  };
}

/** For code that already runs on imdb.com (the userscript): requests go straight from the page. */
function createPageImdbSession() {
  const call = async (query, variables, operationName) =>
    interpretResponse(await requestFromImdbPage({ query, variables, operationName }));
  return {
    ...ratingsClient(call),
    async close() {},
  };
}

/** A background imdb.com tab used as the "client" for authenticated requests. */
function createImdbSession() {
  let tabId = null;

  async function ensureTab() {
    if (tabId !== null) {
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (tab?.url?.startsWith(HOME)) {
        if (tab.status !== 'complete') await waitForLoad(tabId);
        return tabId;
      }
      tabId = null; // closed or navigated away — it's the user's tab now
    }
    const tab = await chrome.tabs.create({ url: HOME, active: false });
    tabId = tab.id;
    await waitForLoad(tabId);
    return tabId;
  }

  async function call(query, variables, operationName) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const target = { tabId: await ensureTab() };
      let injected;
      try {
        injected = await chrome.scripting.executeScript({
          target,
          func: requestFromImdbPage,
          args: [{ query, variables, operationName }],
        });
      } catch {
        tabId = null; // tab was closed/discarded mid-flight: open a fresh one
        continue;
      }
      return interpretResponse(injected?.[0]?.result);
    }
    throw new ImdbError('network', t('imdb.noTab'));
  }

  return {
    ...ratingsClient(call),

    async close() {
      if (tabId !== null) await chrome.tabs.remove(tabId).catch(() => {});
      tabId = null;
    },
  };
}

// ---------------------------------------------------------------------------
// Anonymous lookups — plain fetches from the extension page.

const NOT_RATEABLE_HERE = new Set(['tvEpisode', 'videoGame', 'podcastSeries', 'podcastEpisode', 'musicVideo']);

const normalizeTitle = (s = '') =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Picks a suggestion only on an exact title match with the same year (±1). */
function pickSuggestion(candidates, title, year) {
  const wanted = normalizeTitle(title);
  const matches = candidates.filter(
    (c) => /^tt\d+$/.test(c.id) && !NOT_RATEABLE_HERE.has(c.qid) && normalizeTitle(c.l) === wanted,
  );
  const within = (delta) =>
    matches.find((c) => year == null || (c.y != null && Math.abs(c.y - year) <= delta));
  return (within(0) ?? within(1))?.id ?? null;
}

/** Fallback when a Letterboxd page can't be read: IMDb's own search suggestions. */
async function searchImdb(title, year, { signal, fetchImpl = fetch } = {}) {
  const query = `${normalizeTitle(title)} ${year ?? ''}`.trim();
  const url = `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(query)}.json`;
  const res = await fetchImpl(url, { signal });
  if (!res.ok) throw new HttpError(res.status, url);
  const { d = [] } = await res.json();
  return pickSuggestion(d, title, year);
}

const resizeImdbImage = (url, width = 96) =>
  url.replace(/\._V1_.*?\.(jpg|jpeg|png|webp)$/i, `._V1_UX${width}_.$1`);

/** Poster thumbnails for the toast. Purely cosmetic: never throws. */
async function fetchPosters(ids, fetchImpl = fetch) {
  if (!ids.length) return [];
  try {
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-imdb-client-name': 'imdb-web-next' },
      body: JSON.stringify({ query: POSTERS, variables: { ids }, operationName: 'Posters' }),
    });
    const { data } = await res.json();
    return (data?.titles ?? [])
      .map((t) => t?.primaryImage?.url)
      .filter(Boolean)
      .map((url) => resizeImdbImage(url));
  } catch {
    return [];
  }
}
return { ImdbError, requestFromImdbPage, interpretResponse, createPageImdbSession, createImdbSession, normalizeTitle, pickSuggestion, searchImdb, resizeImdbImage, fetchPosters };
})();

// ── extension/src/platform.js ───────────────────────────────────
const __extension_src_platform_js = (() => {
const { t } = __extension_src_i18n_js;
const { createImdbSession, fetchPosters, searchImdb } = __extension_src_imdb_js;
const { resolveFromLetterboxd } = __extension_src_letterboxd_js;
const { isAbort, withRetry } = __extension_src_lib_async_js;
const { isTransient } = __extension_src_lib_http_js;
// Everything that touches the network or chrome.* lives behind this seam,
// so the UI can also run outside the extension (see demo.js and userscript/).


const CACHE_KEY = 'imdbIdByLetterboxdUri';

const isExtension = () => Boolean(globalThis.chrome?.scripting);

/** Safari (Mac, iPhone, iPad) serves extension pages from safari-web-extension:// */
const isSafari = () => location.protocol === 'safari-web-extension:';

/**
 * Chrome grants host permissions at install, Safari only once the user allows
 * the sites. permissions.request() resolves at once when access is already
 * there and otherwise shows the browser's own prompt, so it is called first
 * thing in a click handler, while the click still counts as a user gesture.
 */
async function requestSiteAccess() {
  const origins = chrome.runtime.getManifest().host_permissions ?? [];
  try {
    return await chrome.permissions.request({ origins });
  } catch {
    // Some browsers refuse the request outright; then just look.
    return chrome.permissions.contains({ origins }).catch(() => false);
  }
}

/**
 * Item → IMDb ID: the export's own ID, else the Letterboxd film page, else
 * IMDb search. Letterboxd URI → IMDb ID never changes, so answers are kept in
 * `storage` ({ get(): Promise<object|undefined>, set(object): Promise }) and
 * a re-run skips the lookups.
 */
function createCachedResolver({ storage, fetchImpl = (...args) => fetch(...args) }) {
  let cache = null;
  let unsaved = 0;

  async function loadCache() {
    if (!cache) cache = new Map(Object.entries((await storage.get().catch(() => null)) ?? {}));
    return cache;
  }

  async function flush() {
    if (!cache || !unsaved) return;
    unsaved = 0;
    await storage.set(Object.fromEntries(cache));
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
    if (uri) imdbId = await attempt(() => resolveFromLetterboxd(uri, { signal, fetchImpl }), signal);
    if (!imdbId) imdbId = await attempt(() => searchImdb(item.title, item.year, { signal, fetchImpl }), signal);

    if (imdbId && uri) {
      known.set(uri, imdbId);
      if (++unsaved >= 25) await flush();
    }
    return imdbId;
  }

  return { resolve, flush };
}

const safariAccessHint = () => t(matchMedia('(pointer: coarse)').matches ? 'hint.access.safariTouch' : 'hint.access.safariMac');

function createExtensionPlatform() {
  const safari = isSafari();
  const { resolve, flush } = createCachedResolver({
    storage: {
      get: async () => (await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY],
      set: (value) => chrome.storage.local.set({ [CACHE_KEY]: value }),
    },
  });

  return {
    demo: false,
    safari,
    hints: safari ? { access: safariAccessHint() } : {},
    requestAccess: requestSiteAccess,
    resolve,
    flush,
    createImdb: createImdbSession,
    fetchPosters: (ids) => fetchPosters(ids),
  };
}
return { isExtension, isSafari, requestSiteAccess, createCachedResolver, createExtensionPlatform };
})();

// ── userscript/src/platform.js ──────────────────────────────────
const __userscript_src_platform_js = (() => {
const { t } = __extension_src_i18n_js;
const { createPageImdbSession, fetchPosters } = __extension_src_imdb_js;
const { createCachedResolver } = __extension_src_platform_js;
// The userscript runs on imdb.com itself (Safari on iPhone through the
// Userscripts app, or Tampermonkey / Violentmonkey on a computer):
//   - IMDb requests go straight from the page, with the user's own session;
//   - Letterboxd and IMDb search are other sites, so they go through the
//     manager's GM.xmlHttpRequest, which CORS doesn't apply to.

/* global GM, GM_xmlhttpRequest */


const CACHE_KEY = 'rerate:imdbIdByLetterboxdUri';
const TIMEOUT_MS = 30_000;

const hasGM = () => typeof GM !== 'undefined';

function gmRequest() {
  if (hasGM() && typeof GM.xmlHttpRequest === 'function') return (details) => GM.xmlHttpRequest(details);
  if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest;
  return null;
}

/** The parts of a fetch() Response that letterboxd.js and imdb.js use. */
function asResponse(raw, url) {
  const text = raw.responseText ?? (typeof raw.response === 'string' ? raw.response : '');
  return {
    ok: raw.status >= 200 && raw.status < 300,
    status: raw.status,
    url: raw.finalUrl || url,
    text: async () => text,
    json: async () => JSON.parse(text),
    // GM requests aren't streamed: the whole page arrives as one chunk.
    body: {
      getReader() {
        let sent = false;
        return {
          read: async () => (sent ? { done: true } : ((sent = true), { done: false, value: new TextEncoder().encode(text) })),
          cancel: async () => {},
        };
      },
    },
  };
}

/** fetch() for other sites, through the userscript manager. Plain fetch() if there is none. */
function gmFetch(url, { signal, method = 'GET', headers, body, timeout = TIMEOUT_MS } = {}) {
  const send = gmRequest();
  if (!send) return fetch(url, { signal, method, headers, body });

  return new Promise((resolve, reject) => {
    const aborted = () => signal.reason ?? new DOMException('Aborted', 'AbortError');
    if (signal?.aborted) return reject(aborted());

    let request = null;
    const onAbort = () => {
      request?.abort?.();
      reject(aborted());
    };
    const settle = (fn) => (arg) => {
      signal?.removeEventListener('abort', onAbort);
      fn(arg);
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    // Network failures are TypeErrors, like fetch(): lib/http.js retries those.
    request = send({
      url,
      method,
      headers,
      data: body,
      timeout,
      onload: settle((raw) => resolve(asResponse(raw, url))),
      onerror: settle(() => reject(new TypeError(`Network error for ${url}`))),
      ontimeout: settle(() => reject(new TypeError(`Timed out: ${url}`))),
    });
  });
}

/** Letterboxd URI → IMDb ID cache, in the manager's storage (or this site's localStorage). */
const storage = {
  async get() {
    const raw = hasGM() && GM.getValue ? await GM.getValue(CACHE_KEY) : localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : undefined;
  },
  async set(value) {
    const raw = JSON.stringify(value);
    if (hasGM() && GM.setValue) await GM.setValue(CACHE_KEY, raw);
    else localStorage.setItem(CACHE_KEY, raw);
  },
};

/** Any answer at all (even Cloudflare's 403) means the manager may reach letterboxd.com. */
async function canReachLetterboxd() {
  try {
    await gmFetch('https://letterboxd.com/', { method: 'HEAD', timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

function accessHint() {
  const manager = hasGM() ? GM.info?.scriptHandler : undefined;
  if (manager && manager !== 'Userscripts') return t('hint.access.manager', { manager });
  return t('hint.access.userscripts');
}

function createUserscriptPlatform() {
  const { resolve, flush } = createCachedResolver({ storage, fetchImpl: gmFetch });
  return {
    demo: false,
    safari: false,
    hints: {
      transfer: t('hint.transfer.page'),
      access: accessHint(),
    },
    requestAccess: canReachLetterboxd,
    resolve,
    flush,
    createImdb: createPageImdbSession,
    fetchPosters: (ids) => fetchPosters(ids),
  };
}
return { gmFetch, createUserscriptPlatform };
})();

// ── userscript/src/main.js ──────────────────────────────────────
const __userscript_src_main_js = (() => {
const appCss = `:root, :host {
  --bg: #f1f3fa;
  --band: #e4e6f1;
  --card: #ffffff;
  --text: #14141f;
  --muted: #3e404d;
  --faint: #8a8c9d;
  --line: #ecedf3;
  --control: #c8cad8;
  --accent: #1b1a2a;
  --accent-hover: #2c2b40;
  --on-accent: #ffffff;
  --link: #4338ca;
  --danger: #c0392b;
  --wash: #f6f7fb;
  --shadow: 0 24px 48px -16px rgba(32, 36, 84, 0.14), 0 2px 6px rgba(32, 36, 84, 0.04);
  color-scheme: light;
}

@media (prefers-color-scheme: dark) {
  :root, :host {
    --bg: #0e0f14;
    --band: #15161e;
    --card: #1a1b24;
    --text: #ececf3;
    --muted: #b3b5c3;
    --faint: #7d7f91;
    --line: #272834;
    --control: #4a4c5d;
    --accent: #ececf3;
    --accent-hover: #ffffff;
    --on-accent: #14141c;
    --link: #a7a1ff;
    --danger: #ff8a7a;
    --wash: #20212b;
    --shadow: 0 24px 48px -16px rgba(0, 0, 0, 0.6);
    color-scheme: dark;
  }
}

* { box-sizing: border-box; }

/* Classes below set display, which would otherwise beat the hidden attribute
   (an invisible toast would then still catch taps at the bottom of a phone screen). */
[hidden] { display: none !important; }

html, body { margin: 0; }

body, .page {
  min-height: 100vh;
  display: grid;
  grid-template-columns: minmax(0, 380px);
  place-content: center;
  padding: 48px 16px 124px;
  overflow-x: clip;
  background: var(--bg);
  color: var(--text);
  font: 14px/1.45 "Inter", "Segoe UI", system-ui, -apple-system, "Noto Sans", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

a { color: inherit; }

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* ── Layout ─────────────────────────────────────────── */

.stage {
  position: relative;
  min-width: 0;
}

.band {
  position: absolute;
  left: 55%;
  width: 138px;
  top: -120px;
  bottom: -112px;
  background: var(--band);
}

.card {
  position: relative;
  z-index: 1;
  padding: 44px 46px 42px;
  background: var(--card);
  border-radius: 16px;
  box-shadow: var(--shadow);
}

.badge {
  position: absolute;
  top: 16px;
  right: 18px;
  padding: 2px 8px;
  border-radius: 99px;
  background: var(--wash);
  color: var(--faint);
  font-size: 11px;
  font-weight: 600;
}

.steps {
  display: flex;
  gap: 4px;
  margin-bottom: 18px;
}

.steps i {
  width: 3px;
  height: 3px;
  border-radius: 2px;
  background: var(--control);
  transition: width 0.25s ease, background 0.25s ease;
}

.steps i.on {
  width: 12px;
  background: var(--accent);
}

.enter { animation: enter 0.22s ease-out; }

@keyframes enter {
  from { opacity: 0; transform: translateY(4px); }
}

/* ── Type ───────────────────────────────────────────── */

h1 {
  margin: 0 0 10px;
  font-size: 17px;
  line-height: 1.35;
  font-weight: 700;
  letter-spacing: -0.005em;
  text-wrap: balance;
}

h1:focus { outline: none; }

.sub {
  margin: 0 0 18px;
  font-size: 12.5px;
  color: var(--muted);
}

.sub.gap { margin-bottom: 30px; }

.sub a, .hint a { color: var(--link); font-weight: 600; text-underline-offset: 2px; }

.hint {
  margin: -16px 0 26px;
  font-size: 12px;
  color: var(--faint);
}

.note {
  margin: -14px 0 28px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--wash);
  font-size: 12.5px;
  color: var(--muted);
}

.error {
  margin: -16px 0 26px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--danger);
}

/* ── Controls ───────────────────────────────────────── */

.options {
  display: grid;
  gap: 10px;
  margin: 0 0 30px;
}

.option {
  display: flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  user-select: none;
}

.option input {
  appearance: none;
  flex: none;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  margin: 0;
  border: 1.5px solid var(--control);
  border-radius: 6px;
  background: var(--card);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.option:hover input:not(:checked) { border-color: var(--faint); }

.option input::after {
  content: "";
  width: 9px;
  height: 5px;
  border: solid var(--on-accent);
  border-width: 0 0 2px 2px;
  transform: translate(0, -1px) rotate(-45deg);
  opacity: 0;
}

.option input:checked {
  background: var(--accent);
  border-color: var(--accent);
}

.option input:checked::after { opacity: 1; }

.option input:focus-visible,
.btn:focus-visible,
.link:focus-visible,
.drop:focus-within {
  outline: 2px solid var(--link);
  outline-offset: 2px;
}

.option .count {
  color: var(--faint);
  font-weight: 500;
}

.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--link);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.btn {
  display: inline-grid;
  place-items: center;
  min-width: 86px;
  height: 42px;
  padding: 0 22px;
  border: 0;
  border-radius: 10px;
  background: var(--accent);
  color: var(--on-accent);
  font: inherit;
  font-size: 13.5px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18), inset 0 0 0 1px rgba(255, 255, 255, 0.06);
  transition: background 0.15s, transform 0.1s, opacity 0.15s;
}

.btn:hover { background: var(--accent-hover); }
.btn:active { transform: translateY(1px); }

.btn:disabled {
  opacity: 0.3;
  cursor: default;
  transform: none;
}

.btn.ghost {
  background: transparent;
  color: var(--text);
  box-shadow: inset 0 0 0 1.5px var(--control);
}

.btn.ghost:hover { box-shadow: inset 0 0 0 1.5px var(--faint); }

/* ── File drop ──────────────────────────────────────── */

.drop {
  display: grid;
  gap: 2px;
  margin: 0 0 30px;
  padding: 22px 16px;
  border: 1.5px dashed var(--control);
  border-radius: 12px;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}

.drop:hover, .drop.over {
  border-color: var(--accent);
  background: var(--wash);
}

.drop strong {
  font-size: 13.5px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.drop span {
  font-size: 12px;
  color: var(--faint);
}

.drop.ok {
  border-style: solid;
  border-color: var(--line);
  text-align: left;
  padding: 14px 16px;
}

.drop.busy { cursor: progress; }

/* ── Preview list ───────────────────────────────────── */

.list {
  max-height: 204px;
  margin: -6px -14px 28px;
  padding: 0 14px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--control) transparent;
}

.row, .mini li {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
  font-size: 12.5px;
}

.row:last-child, .mini li:last-child { border-bottom: 0; }

.row .t, .mini .t {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}

.row .y, .mini .y {
  margin-left: 5px;
  color: var(--faint);
  font-weight: 500;
}

.row .r, .mini .r {
  flex: none;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.row .r i {
  margin: 0 5px;
  color: var(--faint);
  font-style: normal;
}

.row .r b { color: var(--text); }

.row.more {
  justify-content: center;
  color: var(--faint);
}

/* ── Progress & results ─────────────────────────────── */

.progress {
  height: 4px;
  margin: 4px 0 8px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--line);
}

.progress i {
  display: block;
  height: 100%;
  width: 0;
  border-radius: 2px;
  background: var(--accent);
  transition: width 0.25s ease;
}

.progress.wait i {
  width: 30%;
  animation: wait 1.1s ease-in-out infinite;
}

@keyframes wait {
  from { transform: translateX(-100%); }
  to { transform: translateX(340%); }
}

.progress-meta {
  min-height: 18px;
  margin-bottom: 26px;
  font-size: 12px;
  color: var(--faint);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.stats {
  margin: 0 0 28px;
  border-top: 1px solid var(--line);
}

.stat {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
  font-weight: 600;
}

.stat b { font-variant-numeric: tabular-nums; }

details > summary.stat {
  list-style: none;
  cursor: pointer;
}

details > summary.stat::-webkit-details-marker { display: none; }

details > summary.stat b::after {
  content: "";
  display: inline-block;
  width: 5px;
  height: 5px;
  margin: 0 2px 2px 10px;
  border: solid var(--faint);
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
  transition: transform 0.15s;
}

details[open] > summary.stat b::after { transform: rotate(-135deg) translate(-2px, -2px); }

.mini {
  max-height: 180px;
  margin: 0;
  padding: 2px 0 6px;
  overflow-y: auto;
  list-style: none;
  border-bottom: 1px solid var(--line);
  scrollbar-width: thin;
}

.mini li { font-weight: 500; }
.mini a { color: var(--link); text-decoration: none; }
.mini a:hover { text-decoration: underline; }

.files { margin: 0 0 28px; }

.file {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  font-size: 12.5px;
}

.file + .file { margin-top: 8px; }
.file .t { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
.file .r { color: var(--faint); white-space: nowrap; }

/* ── Toast ──────────────────────────────────────────── */

.toast {
  position: absolute;
  z-index: 2;
  left: 67%;
  top: calc(100% + 30px);
  width: 396px;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 16px 16px 18px;
  background: var(--card);
  border-radius: 12px;
  box-shadow: var(--shadow);
  opacity: 0;
  transform: translateY(8px);
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.toast.show {
  opacity: 1;
  transform: none;
}

.toast-posters { display: flex; flex: none; }
.toast-posters:empty { display: none; }

.toast-posters img {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--wash);
  box-shadow: 0 0 0 2px var(--card);
}

.toast-posters img + img { margin-left: -8px; }

.toast-text {
  flex: 1;
  margin: 0;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.4;
}

.toast-close {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  align-self: flex-start;
  margin: -4px -2px 0 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--wash);
  color: var(--text);
  cursor: pointer;
}

.toast-close:hover { background: var(--line); }

/* ── Small screens ──────────────────────────────────── */

@media (max-width: 900px) {
  .toast {
    position: fixed;
    left: 16px;
    right: 16px;
    top: auto;
    bottom: 16px;
    width: auto;
    max-width: 420px;
    margin: 0 auto;
  }
}

@media (max-width: 420px) {
  body, .page { padding-top: 32px; }
  .card { padding: 34px 24px 30px; }
  .band { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
`;
const { mountApp } = __extension_src_app_js;
const { t } = __extension_src_i18n_js;
const { crossIcon, h, svg } = __extension_src_lib_dom_js;
const { createUserscriptPlatform } = __userscript_src_platform_js;
const ownCss = `/* Userscript only. It comes before app.css: \`all: initial\` cuts off whatever
   IMDb's page passes down, and app.css then sets everything up again. */

:host { all: initial; }

/* ⇄ in the corner of every IMDb page, drawn like the app icon. */
.launcher {
  position: fixed;
  right: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  z-index: 2147483646;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 13px;
  background: #1b1a2a;
  color: #fff;
  box-shadow: 0 10px 24px -8px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.18);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: transform 0.15s ease;
}

.launcher:active { transform: scale(0.94); }

/* The card over the page: the same layout app.html has in its own tab. */
.overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  background: var(--bg);
  animation: enter 0.2s ease-out;
}

.overlay > .page { min-height: 100%; }

/* × in the card's corner, the same as on the toast. */
.close {
  position: absolute;
  top: 14px;
  right: 14px;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--wash);
  color: var(--text);
  cursor: pointer;
}

.close:hover { background: var(--line); }
`;
// Rerate as a userscript: a small ⇄ button on imdb.com opens the same card as
// the extension, over the page. Everything lives in a shadow root, so IMDb's
// styles don't leak in and ours don't leak out. imdb.com/#rerate opens it directly.


const HOST_ID = 'rerate-userscript';
const OPEN_HASH = '#rerate';

// The app icon: ⇄ on a dark rounded square.
const arrowsIcon = () =>
  svg(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: 20,
      height: 20,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 2.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    },
    svg('path', { d: 'M5 8h14M15 4l4 4-4 4' }),
    svg('path', { d: 'M19 16H5M9 12l-4 4 4 4' }),
  );

/**
 * IMDb's pages are a React app; if a re-render throws foreign nodes out of
 * <body> (or swaps <body> itself), put ours back. Only direct children are
 * watched, so this costs nothing on a busy page.
 */
function keepAttached(host) {
  let watchedBody = null;
  const observer = new MutationObserver(check);
  function check() {
    if (!host.isConnected) (document.body ?? document.documentElement).append(host);
    if (document.body && document.body !== watchedBody) {
      watchedBody = document.body;
      observer.observe(watchedBody, { childList: true });
    }
  }
  observer.observe(document.documentElement, { childList: true });
  check();
}

function start() {
  if (document.getElementById(HOST_ID)) return; // the script is installed twice

  // A tag of our own, so no `div { … }` rule of IMDb's can match the host.
  const host = h('rerate-root', { id: HOST_ID });
  const shadow = host.attachShadow({ mode: 'open' });
  // Own styles first: they reset what the page would pass down, then app.css builds on top.
  shadow.append(h('style', {}, ownCss, appCss));

  const launcher = h('button', { type: 'button', class: 'launcher', title: 'Rerate', 'aria-label': t('launcher.label') }, arrowsIcon());
  const overlay = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Rerate', hidden: true });
  shadow.append(launcher, overlay);
  keepAttached(host);

  let mounted = false;
  let pageOverflow = '';

  function open() {
    if (!overlay.hidden) return;
    if (!mounted) {
      // Built on first open: a page that never shows the card costs one button.
      const page = h('div', { class: 'page' });
      overlay.append(page);
      const { card } = mountApp(page, createUserscriptPlatform());
      card.append(h('button', { type: 'button', class: 'close', 'aria-label': t('close'), onclick: close }, crossIcon(10)));
      mounted = true;
    }
    overlay.hidden = false;
    launcher.hidden = true;
    pageOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden'; // IMDb underneath shouldn't scroll
    overlay.querySelector('h1')?.focus({ preventScroll: true });
  }

  // Closing only hides the card: a transfer keeps going and is there when it's reopened.
  function close() {
    overlay.hidden = true;
    launcher.hidden = false;
    document.documentElement.style.overflow = pageOverflow;
    if (location.hash === OPEN_HASH) history.replaceState(null, '', location.pathname + location.search);
  }

  launcher.addEventListener('click', open);
  const openFromHash = () => location.hash === OPEN_HASH && open();
  addEventListener('hashchange', openFromHash);
  openFromHash();
}

start();
return {  };
})();
})();
