// Russian or English: the first of the browser's preferred languages that we
// have, English if neither is there. All the wording lives in strings.js.

import { STRINGS } from './strings.js';

export const LANGUAGES = ['ru', 'en'];

/** ['de-DE', 'ru-RU', 'en'] → 'ru' */
export function pickLanguage(preferred = []) {
  for (const tag of preferred) {
    const base = String(tag ?? '').toLowerCase().split(/[-_]/)[0];
    if (LANGUAGES.includes(base)) return base;
  }
  return 'en';
}

let current = 'en';
let rules = null;

export function setLanguage(lang) {
  current = LANGUAGES.includes(lang) ? lang : 'en';
  rules = new Intl.PluralRules(current);
}

setLanguage(pickLanguage(globalThis.navigator?.languages ?? [globalThis.navigator?.language]));

export const language = () => current;

/** 1234 → "1 234" / "1,234" */
export const formatNumber = (n) => n.toLocaleString(current);

const show = (value) => (typeof value === 'number' ? formatNumber(value) : value);

function template(key, n) {
  const entry = STRINGS[key]?.[current] ?? STRINGS[key]?.en;
  if (entry == null) return key; // a missing string shows its key rather than breaking the page
  if (typeof entry === 'string') return entry;
  return entry[rules.select(n)] ?? entry.other;
}

/** t('ratings', { n: 5 }) → "5 оценок" / "5 ratings" */
export function t(key, vars = {}) {
  return template(key, vars.n).replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(show(vars[name])) : match));
}

/** Like t(), but a placeholder may be a DOM node (a link inside a sentence). Returns children for h(). */
export function tNodes(key, vars = {}) {
  return template(key, vars.n)
    .split(/(\{\w+\})/)
    .filter(Boolean)
    .map((part) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1];
      return name && name in vars ? show(vars[name]) : part;
    });
}
