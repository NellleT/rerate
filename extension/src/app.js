// The whole interface: four steps in one card. It knows nothing about where it
// runs; everything that does (network, storage, wording) comes from `platform`:
// the extension (platform.js), the demo (demo.js) or the userscript.

import { buildLetterboxdImport } from './letterboxd.js';
import { isAbort } from './lib/async.js';
import { crossIcon, h } from './lib/dom.js';
import { isOne, plural, titlesPhrase } from './lib/text.js';
import { formatStars } from './rating.js';
import { readExportFile, ReadError } from './readers.js';
import { transferToImdb } from './transfer.js';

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

const RATINGS = ['оценка', 'оценки', 'оценок'];
const PARTS = ['часть', 'части', 'частей'];

const PHASES = {
  auth: 'Проверяем вход в IMDb…',
  resolve: 'Ищем фильмы на IMDb',
  check: 'Сверяем с оценками, которые уже есть на IMDb',
  rate: 'Ставим оценки',
};

// Wording that depends on where the app runs; a platform can override any of it.
const DEFAULT_HINTS = {
  transfer: 'В фоне откроется вкладка IMDb — через неё ставятся оценки. Она закроется сама, а эту страницу пока не закрывайте.',
  access: 'Откройте меню расширений справа от адресной строки и разрешите Rerate доступ к сайтам.',
};
const hint = (key) => platform.hints?.[key] ?? DEFAULT_HINTS[key];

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
    count != null ? h('span', { class: 'count' }, count.toLocaleString('ru')) : null,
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
    heading('Куда переносим оценки?'),
    h('p', { class: 'sub' }, 'Оценки пересчитаются сами: ★★★½ на Letterboxd — это 7 на IMDb.'),
    h(
      'div',
      { class: 'options', role: 'radiogroup' },
      option({ type: 'radio', name: 'direction', checked: !toLetterboxd(), label: 'Из Letterboxd в IMDb', onChange: choose('lb2imdb') }),
      option({ type: 'radio', name: 'direction', checked: toLetterboxd(), label: 'Из IMDb в Letterboxd', onChange: choose('imdb2lb') }),
    ),
    state.showHow
      ? h(
          'p',
          { class: 'note' },
          'Всё происходит в этом браузере, пароли не нужны. На IMDb оценки ставятся от аккаунта, в который вы уже вошли, ' +
            'а в Letterboxd попадают через их штатный импорт CSV.',
        )
      : null,
    footer(
      textLink(state.showHow ? 'Скрыть' : 'Как это работает', () => {
        state.showHow = !state.showHow;
        render();
      }),
      button('Далее', () => go(2)),
    ),
  );
}

// ── 2. File ────────────────────────────────────────────

function fileStep() {
  const lb = !toLetterboxd();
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
  if (state.loading) content = [h('strong', {}, 'Читаем файл…')];
  else if (state.data) content = [h('strong', {}, state.fileName), h('span', {}, `${plural(state.data.items.length, RATINGS)} · выбрать другой файл`)];
  else if (touch) content = [h('strong', {}, 'Выбрать файл'), h('span', {}, lb ? 'ZIP или CSV из Файлов' : 'CSV из Файлов')];
  else content = [h('strong', {}, 'Перетащите файл сюда'), h('span', {}, lb ? 'или нажмите, чтобы выбрать ZIP или CSV' : 'или нажмите, чтобы выбрать CSV')];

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
    ? ['На Letterboxd откройте ', extLink('Settings → Data', LINKS.letterboxdExport), ' и нажмите Export your data. Подойдёт весь ZIP или ratings.csv из него.']
    : ['На IMDb откройте ', extLink('Your ratings', LINKS.imdbRatings), ' и нажмите Export. Готовый CSV появится в разделе Exports.'];

  return h(
    'div',
    {},
    heading(lb ? 'Загрузите экспорт Letterboxd' : 'Загрузите экспорт IMDb'),
    h('p', { class: 'sub' }, howTo),
    zone,
    state.error ? h('p', { class: 'error', role: 'alert' }, state.error) : null,
    footer(textLink('Назад', () => go(1)), button('Далее', () => go(3), { disabled: !state.data || state.loading })),
  );
}

async function loadFile(file) {
  Object.assign(state, { loading: true, error: '', data: null, fileName: file.name, step: 2 });
  render();

  try {
    const data = await readExportFile(file);
    if (!data.items.length) throw new ReadError('В файле не нашлось ни одной оценки.');

    const switched = data.source !== expectedSource();
    if (switched) state.direction = data.source === 'imdb' ? 'imdb2lb' : 'lb2imdb';
    Object.assign(state, { data, loading: false });
    render();

    if (switched) {
      showToast(
        data.source === 'imdb'
          ? 'Это экспорт IMDb — переключили направление: из IMDb в Letterboxd.'
          : 'Это экспорт Letterboxd — переключили направление: из Letterboxd в IMDb.',
      );
    }
  } catch (error) {
    if (!(error instanceof ReadError)) console.error(error);
    Object.assign(state, {
      loading: false,
      data: null,
      fileName: '',
      error: error instanceof ReadError ? error.message : 'Не удалось прочитать файл.',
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
        label: 'Не перезаписывать оценки IMDb',
        onChange: (checked) => (state.keepExisting = checked),
      }),
    ];
  } else {
    if (kinds.film && kinds.series) {
      options = [
        option({ checked: state.include.film, label: 'Фильмы', count: kinds.film, onChange: toggle('film') }),
        option({ checked: state.include.series, label: 'Сериалы', count: kinds.series, onChange: toggle('series') }),
      ];
    }
    if (kinds.series && state.include.series) hints.push('Letterboxd знает не все сериалы — ненайденные он покажет при импорте.');
    if (kinds.other) hints.push(`Эпизоды и игры пропустим: на Letterboxd их нет (${kinds.other.toLocaleString('ru')}).`);
  }

  return h(
    'div',
    {},
    heading(n ? `${plural(n, RATINGS)} ${isOne(n) ? 'готова' : 'готовы'} к переносу` : 'Нечего переносить'),
    h('p', { class: 'sub' }, lb ? 'Каждая оценка умножается на 2: ★★★½ → 7.' : 'Каждая оценка делится на 2: 7 → ★★★½.'),
    options.length ? h('div', { class: 'options' }, options) : null,
    hints.length ? h('p', { class: 'hint' }, hints.join(' ')) : null,
    previewList(items, lb),
    footer(
      textLink('Назад', () => go(2)),
      lb ? button('Перенести', startTransfer, { disabled: !n }) : button(touch ? 'Сохранить файл' : 'Скачать файл', exportForLetterboxd, { disabled: !n }),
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
  if (items.length > LIMIT) rows.push(h('div', { class: 'row more' }, `и ещё ${(items.length - LIMIT).toLocaleString('ru')}`));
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
    if (!report.stopped) celebrate([...report.rated, ...report.unchanged], '— оценки уже на IMDb.');
  } catch (error) {
    if (error?.code === 'auth') state.run = { phase: 'login' };
    else if (isAbort(error)) state.run = null;
    else {
      console.error(error);
      state.run = { phase: 'error', message: error?.message || 'Неизвестная ошибка.' };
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
  progress.label.textContent = PHASES[phase] ?? '';
  progress.track.classList.toggle('wait', !total);
  progress.bar.style.width = total ? `${(done / total) * 100}%` : '';
  progress.count.textContent = total ? `${done.toLocaleString('ru')} из ${total.toLocaleString('ru')}` : '';
}

function transferStep() {
  progress = null;
  const { phase } = state.run;
  if (phase === 'access') return accessScreen();
  if (phase === 'login') return loginScreen();
  if (phase === 'error') return errorScreen(state.run.message);
  if (phase === 'done') return doneScreen(state.run.report);

  const stop = button(
    'Остановить',
    () => {
      stop.disabled = true;
      stop.textContent = 'Останавливаем…';
      state.run.controller.abort();
    },
    { ghost: true },
  );
  progress = { label: h('p', { class: 'sub' }), bar: h('i'), count: h('div', { class: 'progress-meta' }) };
  progress.track = h('div', { class: 'progress' }, progress.bar);

  const screen = h(
    'div',
    {},
    heading('Переносим на IMDb'),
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
    heading('Разрешите доступ к сайтам'),
    h('p', { class: 'sub' }, 'Расширению нужны imdb.com и letterboxd.com: на первом оно ставит оценки, на втором ищет фильмы. Другие сайты оно не трогает.'),
    h('p', { class: 'hint' }, hint('access')),
    footer(textLink('Назад', () => go(3)), button('Повторить', startTransfer)),
  );
}

function loginScreen() {
  return h(
    'div',
    {},
    heading('Войдите в IMDb'),
    h('p', { class: 'sub gap' }, `Оценки ставятся от вашего аккаунта, поэтому нужен вход на imdb.com в ${platform.safari ? 'Safari' : 'этом браузере'}. Войдите и нажмите «Повторить».`),
    footer(extLink('Открыть IMDb', LINKS.imdbSignIn), button('Повторить', startTransfer)),
  );
}

function errorScreen(message) {
  return h(
    'div',
    {},
    heading('Не получилось'),
    h('p', { class: 'sub' }, message),
    h('p', { class: 'hint' }, 'Уже перенесённое не потеряется: при повторе одинаковые оценки пропускаются.'),
    footer(textLink('Назад', () => go(3)), button('Повторить', startTransfer)),
  );
}

function stat(label, list, renderItem) {
  if (!list.length) return null;
  const head = [h('span', {}, label), h('b', {}, list.length.toLocaleString('ru'))];
  if (!renderItem) return h('div', { class: 'stat' }, head);
  return h('details', {}, h('summary', { class: 'stat' }, head), h('ul', { class: 'mini' }, list.map(renderItem)));
}

function doneScreen(report) {
  const problems = report.notFound.length + report.failed.length;
  let sub;
  if (report.stopped) sub = 'Можно продолжить с того же места: одинаковые оценки пропустим.';
  else if (problems) sub = 'Почти всё на месте. Что не получилось — ниже: нажмите на название, чтобы оценить вручную.';
  else if (report.kept.length) sub = 'Где на IMDb уже стояла другая оценка, её оставили — список ниже.';
  else sub = 'Все оценки на IMDb.';

  const rows = [
    stat('Перенесено', report.rated),
    stat('Уже совпадали', report.unchanged),
    stat('Оставили как на IMDb', report.kept, (it) =>
      h('li', {}, h('span', { class: 't' }, titleWithYear(it)), h('span', { class: 'r' }, `IMDb ${it.current} · LB ${formatStars(it.stars)}`)),
    ),
    stat('Не нашли на IMDb', report.notFound, (it) =>
      h('li', {}, h('a', { class: 't', href: LINKS.imdbSearch(it), target: '_blank', rel: 'noreferrer' }, titleWithYear(it)), h('span', { class: 'r' }, formatStars(it.stars))),
    ),
    stat('Не удалось поставить', report.failed, (it) =>
      h('li', {}, h('a', { class: 't', href: `https://www.imdb.com/title/${it.imdbId}/`, target: '_blank', rel: 'noreferrer' }, titleWithYear(it)), h('span', { class: 'r' }, it.ten)),
    ),
  ].filter(Boolean);

  return h(
    'div',
    {},
    heading(report.stopped ? 'Остановлено' : 'Готово'),
    h('p', { class: 'sub' }, sub),
    rows.length ? h('div', { class: 'stats' }, rows) : null,
    footer(
      textLink('Начать заново', restart),
      report.stopped ? button('Продолжить', startTransfer) : extLink('Открыть IMDb', LINKS.imdbRatings, 'btn'),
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
  celebrate(items, '— файл для Letterboxd готов.');
}

const asFile = ({ name, text }) => new File([text], name, { type: 'text/csv' });

/**
 * On a phone a "download" lands somewhere hard to find, so the share sheet
 * goes first: it has «Сохранить в Файлы». Must run inside the click handler.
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
    heading(many ? 'Файлы готовы' : 'Файл готов'),
    h(
      'p',
      { class: 'sub' },
      many
        ? `У Letterboxd лимит 1 МБ на файл, поэтому получилось ${plural(files.length, PARTS)}. Загрузите их по очереди на странице импорта.`
        : 'Загрузите его на странице импорта Letterboxd. Перед сохранением там будет видно, что нашлось.',
    ),
    h(
      'div',
      { class: 'files' },
      files.map((file) =>
        h('div', { class: 'file' }, h('span', { class: 't' }, file.name), h('span', { class: 'r' }, plural(file.count, RATINGS)), textLink(touch ? 'Сохранить' : 'Скачать', () => saveFiles([file]))),
      ),
    ),
    footer(textLink('Начать заново', restart), extLink('Открыть импорт', LINKS.letterboxdImport, 'btn')),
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

async function celebrate(items, tail) {
  if (!items.length) return;
  const top = [...items].sort((a, b) => b.ten - a.ten);
  const toast = showToast(`${titlesPhrase(top)} ${tail}`);
  toast.setPosters(await platform.fetchPosters(top.slice(0, 3).map((it) => it.imdbId).filter(Boolean)));
}

// ── Boot ───────────────────────────────────────────────

/**
 * Builds the card inside `container` and shows step 1.
 * @returns {{ card: HTMLElement }} so the host page can add its own controls
 */
export function mountApp(container, appPlatform) {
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
    h('button', { type: 'button', class: 'toast-close', 'aria-label': 'Закрыть', onclick: hideToast }, crossIcon(10)),
  );
  container.append(h('main', { class: 'stage' }, h('div', { class: 'band', 'aria-hidden': 'true' }), card, toast));
  els = { card, toast, view: card.querySelector('#view'), dots: [...card.querySelectorAll('.steps i')] };

  if (platform.demo) {
    card.append(h('span', { class: 'badge', title: 'Страница открыта вне расширения: IMDb и Letterboxd имитируются' }, 'демо'));
  }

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

  render();
  return { card };
}
