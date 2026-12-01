import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import { pickLanguage, setLanguage, t, tNodes } from '../extension/src/i18n.js';
import { STRINGS } from '../extension/src/strings.js';

const root = resolve(import.meta.dirname, '..');
const CYRILLIC = /[А-Яа-яЁё]/;
const PLURAL_FORMS = { ru: ['few', 'many', 'one', 'other'], en: ['one', 'other'] };

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const variants = (entry) => (typeof entry === 'string' ? [entry] : Object.values(entry));

// ── The dictionary ─────────────────────────────────────

test('i18n: every string is there in Russian and English, with the same placeholders', () => {
  for (const [key, entry] of Object.entries(STRINGS)) {
    assert.deepEqual(Object.keys(entry).sort(), ['en', 'ru'], key);
    const expected = placeholders(variants(entry.ru)[0]);
    for (const lang of ['ru', 'en']) {
      const forms = entry[lang];
      if (typeof forms !== 'string') assert.deepEqual(Object.keys(forms).sort(), PLURAL_FORMS[lang], `${key} plural forms (${lang})`);
      for (const text of variants(forms)) assert.deepEqual(placeholders(text), expected, `${key} (${lang}): ${text}`);
    }
    for (const text of variants(entry.en)) assert.doesNotMatch(text, CYRILLIC, `${key} has Russian in its English text`);
  }
});

test('i18n: plurals and numbers follow the language', () => {
  setLanguage('ru');
  assert.deepEqual([1, 3, 11, 21, 1234].map((n) => t('ratings', { n })), ['1 оценка', '3 оценки', '11 оценок', '21 оценка', '1 234 оценки']);
  assert.equal(t('review.title', { n: 1 }), '1 оценка готова к переносу');
  assert.equal(t('review.title', { n: 5 }), '5 оценок готовы к переносу');

  setLanguage('en');
  assert.deepEqual([1, 3, 1234].map((n) => t('ratings', { n })), ['1 rating', '3 ratings', '1,234 ratings']);
  assert.equal(t('transfer.count', { done: 1200, total: 3400 }), '1,200 of 3,400');
});

test('i18n: placeholders can be nodes; unknown keys show the key instead of breaking', () => {
  setLanguage('en');
  const link = { tagName: 'A' };
  const parts = tNodes('file.howto.imdb', { link });
  assert.equal(parts[0], 'On IMDb, open ');
  assert.equal(parts[1], link);
  assert.equal(t('no.such.key'), 'no.such.key');
  assert.equal(t('titles.quote', { title: 'Who is {n}?' }), '“Who is {n}?”', 'values are inserted as is');
});

test('i18n: Russian only for Russian-speaking browsers, English otherwise', () => {
  assert.equal(pickLanguage(['ru-RU', 'en-US']), 'ru');
  assert.equal(pickLanguage(['de-DE', 'ru']), 'ru', 'first language we have wins');
  assert.equal(pickLanguage(['en-GB', 'ru-RU']), 'en');
  assert.equal(pickLanguage(['uk-UA']), 'en');
  assert.equal(pickLanguage(['RU_ru']), 'ru');
  assert.equal(pickLanguage([]), 'en');
  assert.equal(pickLanguage([undefined]), 'en');
});

// ── Nothing left behind ────────────────────────────────

function sources(dir) {
  return readdirSync(dir, { recursive: true })
    .filter((f) => f.endsWith('.js'))
    .map((f) => join(dir, f));
}

test('i18n: no Russian text in code outside strings.js (comments aside)', () => {
  const files = [...sources(join(root, 'extension/src')), ...sources(join(root, 'userscript/src'))].filter(
    (f) => !f.endsWith('strings.js'),
  );
  for (const file of files) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        const code = line.trim();
        if (/^(\/\/|\/?\*)/.test(code)) return;
        assert.doesNotMatch(code, CYRILLIC, `${file}:${i + 1} should use t()`);
      });
  }
});

test('i18n: manifests and the Safari popup only use messages both _locales have', () => {
  const messages = (lang) => JSON.parse(readFileSync(join(root, `extension/_locales/${lang}/messages.json`), 'utf8'));
  const en = messages('en');
  const ru = messages('ru');
  assert.deepEqual(Object.keys(ru).sort(), Object.keys(en).sort());

  const used = [
    ...['extension/manifest.json', 'ios/RerateSafari/manifest.json'].flatMap((f) =>
      [...readFileSync(join(root, f), 'utf8').matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]),
    ),
    ...[...readFileSync(join(root, 'ios/RerateSafari/popup.html'), 'utf8').matchAll(/data-i18n="(\w+)"/g)].map((m) => m[1]),
  ];
  assert.ok(used.length >= 4);
  for (const key of used) assert.ok(en[key] && ru[key], `${key} is missing from _locales`);
});

// ── The iOS app ────────────────────────────────────────
// Swift has no t(): each text is tr("по-русски", "in English") in place.
// These checks read the Swift sources: every tr() has an English half, and no
// Russian is left outside tr() and the plural tables in Words.swift.

/** Index of the closing quote of the Swift string literal opening at `i`; skips \(…) with nested strings. */
function skipSwiftString(src, i) {
  for (let j = i + 1; j < src.length; j++) {
    if (src[j] === '\\' && src[j + 1] === '(') {
      let depth = 0;
      for (j += 1; j < src.length; j++) {
        if (src[j] === '"') j = skipSwiftString(src, j);
        else if (src[j] === '(') depth++;
        else if (src[j] === ')' && --depth === 0) break;
      }
    } else if (src[j] === '\\') j++;
    else if (src[j] === '"') return j;
  }
  throw new Error(`Unterminated string at ${i}`);
}

/** Top-level arguments of the call whose `(` is at `open`, and where the call ends. */
function swiftCallArgs(src, open) {
  const args = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open + 1; i < src.length; i++) {
    const c = src[i];
    if (c === '"') i = skipSwiftString(src, i);
    else if (c === '(') depth++;
    else if (c === ')' && depth-- === 0) return { args: [...args, src.slice(start, i)], end: i };
    else if (c === ',' && depth === 0) {
      args.push(src.slice(start, i));
      start = i + 1;
    }
  }
  throw new Error(`Unbalanced call at ${open}`);
}

test('ios: every text has an English version, nothing Russian outside tr()', () => {
  const dir = join(root, 'ios/Rerate');
  const files = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.swift'));
  let calls = 0;

  for (const file of files) {
    let src = readFileSync(join(dir, file), 'utf8');
    // tr(ru, en) and the Russian plural tables: count(n, ru: (…), en: (…))
    for (const match of [...src.matchAll(/(?<!func )\b(tr|count)\(/g)].reverse()) {
      const open = match.index + match[0].length - 1;
      const { args, end } = swiftCallArgs(src, open);
      if (match[1] === 'tr') {
        calls++;
        assert.ok(args.length >= 2, `${file}: tr() needs Russian and English`);
        assert.notEqual(args[0].trim(), args[1].trim(), `${file}: tr() with the same text twice: ${args[0]}`);
        assert.doesNotMatch(args[1], CYRILLIC, `${file}: English half of tr() has Russian in it: ${args[1]}`);
      } else if (!args.some((a) => a.trim().startsWith('ru:'))) {
        continue;
      }
      src = src.slice(0, match.index) + ' '.repeat(end + 1 - match.index) + src.slice(end + 1);
    }

    src.split('\n').forEach((line, i) => {
      if (line.trim().startsWith('//')) return;
      assert.doesNotMatch(line, CYRILLIC, `${file}:${i + 1} has Russian outside tr()`);
    });
  }
  assert.ok(calls > 80, `only ${calls} tr() calls found`);
});
