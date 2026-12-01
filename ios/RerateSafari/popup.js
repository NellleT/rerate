// Safari on iPhone has no toolbar button to click, only this popup, so it
// opens the full-tab UI straight away (a transfer outlives any popup).
// The button stays as a fallback in case the tab could not be opened.

document.documentElement.lang = chrome.i18n.getUILanguage();
for (const el of document.querySelectorAll('[data-i18n]')) {
  el.textContent = chrome.i18n.getMessage(el.dataset.i18n) || el.textContent;
}

const open = () =>
  chrome.tabs
    .create({ url: chrome.runtime.getURL('app.html') })
    .then(() => window.close())
    .catch(() => {});

document.getElementById('open').addEventListener('click', open);
open();
