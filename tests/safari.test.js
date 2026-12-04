// The Safari extension (ios/RerateSafari) reuses the Chrome extension's files;
// only the manifest and the popup are its own. These checks catch the two
// drifting apart.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const root = resolve(import.meta.dirname, '..');
const chromeDir = join(root, 'extension');
const safariDir = join(root, 'ios', 'RerateSafari');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));

const chrome = json(join(chromeDir, 'manifest.json'));
const safari = json(join(safariDir, 'manifest.json'));
const project = readFileSync(join(root, 'ios', 'Rerate.xcodeproj', 'project.pbxproj'), 'utf8');

// Files only the Chrome side needs: its own manifest and the READMEs (any language).
const isChromeOnly = (name) => name === 'manifest.json' || /^README(\.\w+)?\.md$/.test(name);

test('safari: same version and permissions as the Chrome extension', () => {
  assert.equal(safari.version, chrome.version);
  assert.deepEqual(safari.permissions, chrome.permissions);
  assert.deepEqual(safari.host_permissions, chrome.host_permissions);
});

test('safari: every file the manifest points to is in the bundle', () => {
  // The app extension bundle is ios/RerateSafari + extension/, side by side.
  const inBundle = (file) => existsSync(join(safariDir, file)) || existsSync(join(chromeDir, file));
  const files = [
    ...Object.values(safari.icons),
    ...Object.values(safari.action.default_icon),
    safari.action.default_popup,
    ...safari.background.scripts,
  ];
  for (const file of files) assert.ok(inBundle(file), file);
});

test('safari: Xcode copies every shared file into the extension', () => {
  for (const entry of readdirSync(chromeDir)) {
    if (isChromeOnly(entry)) continue;
    assert.match(project, new RegExp(`/\\* ${entry.replace('.', '\\.')} in Resources \\*/`), `${entry} is not in the RerateSafari Resources phase`);
  }
  for (const entry of readdirSync(safariDir)) {
    if (/\.(json|html|js)$/.test(entry)) assert.match(project, new RegExp(`/\\* ${entry.replace('.', '\\.')} in Resources \\*/`), entry);
  }
});
