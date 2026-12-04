// Russian or English for the website: the visitor's own choice if they made
// one, otherwise the first of the two in the browser's languages, English if
// neither (the same rule as the card, extension/src/i18n.js).
// A classic script in <head>, so the page is drawn in the right language at once.
(() => {
  const KEY = 'rerate:lang';
  const root = document.documentElement;

  function initial() {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === 'ru' || saved === 'en') return saved;
    } catch {
      // storage can be off (private mode); the browser's languages still work
    }
    for (const tag of navigator.languages ?? [navigator.language]) {
      const base = String(tag ?? '').toLowerCase().split(/[-_]/)[0];
      if (base === 'ru' || base === 'en') return base;
    }
    return 'en';
  }

  function apply(lang) {
    root.lang = lang;
    root.dataset.lang = lang; // site.css shows .only[lang] blocks of this language
    const title = root.dataset[lang === 'ru' ? 'titleRu' : 'titleEn'];
    if (title) document.title = title;
    for (const button of document.querySelectorAll('[data-set-lang]')) {
      button.setAttribute('aria-pressed', String(button.dataset.setLang === lang));
    }
  }

  apply(initial());
  document.addEventListener('DOMContentLoaded', () => apply(root.dataset.lang));

  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-set-lang]');
    if (!button) return;
    const lang = button.dataset.setLang;
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      // not remembered, but switched for this page
    }
    apply(lang);
    document.dispatchEvent(new CustomEvent('rerate:lang', { detail: lang }));
  });
})();
