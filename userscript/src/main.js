// Rerate as a userscript: a small ⇄ button on imdb.com opens the same card as
// the extension, over the page. Everything lives in a shadow root, so IMDb's
// styles don't leak in and ours don't leak out. imdb.com/#rerate opens it directly.

import appCss from '../../extension/app.css';
import { mountApp } from '../../extension/src/app.js';
import { t } from '../../extension/src/i18n.js';
import { crossIcon, h, svg } from '../../extension/src/lib/dom.js';
import { createUserscriptPlatform } from './platform.js';
import ownCss from './userscript.css';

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
