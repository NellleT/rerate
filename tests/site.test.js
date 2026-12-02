// The website as GitHub Pages will serve it: built into a temporary folder,
// then every page checked for broken links, anchors and missing translations.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';

import { buildSite } from '../tools/build-site.js';

const out = buildSite(mkdtempSync(join(tmpdir(), 'rerate-site-')));
after(() => rmSync(out, { recursive: true, force: true }));

const root = resolve(import.meta.dirname, '..');
const pages = readdirSync(out).filter((f) => f.endsWith('.html'));
const read = (file) => readFileSync(join(out, file), 'utf8');
const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

test('site: the pages are there, with the card and the userscript next to them', () => {
  assert.deepEqual(pages.sort(), ['app.html', 'guide.html', 'index.html']);
  for (const file of ['app.css', 'site.css', 'lang.js', 'web.js', 'src/app.js', 'icons/32.png', '.nojekyll']) {
    assert.ok(existsSync(join(out, file)), file);
  }
  assert.equal(read('rerate.user.js'), readFileSync(join(root, 'userscript/rerate.user.js'), 'utf8'));
});

test('site: every link, script, stylesheet and anchor leads somewhere', () => {
  for (const page of pages) {
    const html = read(page);
    for (const [, url] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:)/.test(url)) continue;
      const [path, anchor] = url.split('#');
      const target = path === '' ? page : path === './' ? 'index.html' : path.replace(/^\.\//, '');
      assert.ok(existsSync(join(out, target)), `${page}: ${url} points nowhere`);
      if (anchor) assert.ok(ids(read(target)).includes(anchor), `${page}: no #${anchor} in ${target}`);
    }
  }
});

test('site: web.js imports only files the build puts next to it', () => {
  const web = read('web.js');
  for (const [, spec] of web.matchAll(/from '([^']+)'/g)) {
    assert.ok(existsSync(resolve(dirname(join(out, 'web.js')), spec)), spec);
  }
});

test('site: every piece of text comes in both languages; ids are unique', () => {
  for (const page of pages) {
    const html = read(page);
    const count = (lang) => html.match(new RegExp(`class="[^"]*\\bonly\\b[^"]*" lang="${lang}"`, 'g'))?.length ?? 0;
    assert.ok(count('ru') > 0, `${page} has no Russian`);
    assert.equal(count('ru'), count('en'), `${page}: Russian and English blocks don't pair up`);
    assert.match(html, /data-title-ru="[^"]+" data-title-en="[^"]+"/, `${page}: title in both languages`);
    const all = ids(html);
    assert.deepEqual(all, [...new Set(all)], `${page}: duplicate ids`);
  }
});
