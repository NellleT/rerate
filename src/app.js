// The whole interface: four steps in one card. It knows nothing about where it
// runs; everything that does (network, storage, wording) comes from `platform`:
// the extension (platform.js), the demo (demo.js) or the userscript.

import { buildLetterboxdImport } from './letterboxd.js';
import { isAbort } from './lib/async.js';
import { formatNumber, language, t, tNodes } from './i18n.js';
import { crossIcon, h } from './lib/dom.js';
import { titlesPhrase } from './lib/text.js';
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
