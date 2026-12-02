// Assembles the website for GitHub Pages in _site/: the pages from site/, the
// card from extension/ (app.css, src/, icons/) and the userscript, laid out so
// that site/web.js can import ./src/app.js. Nothing is copied into the repo.
//   npm run site      build and serve at http://localhost:5179
//   CI (pages.yml)    build and publish to the gh-pages branch

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '..');
export const SITE_OUT = join(root, '_site');

export function buildSite(out = SITE_OUT) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'site'), out, { recursive: true });
  cpSync(join(root, 'extension/app.css'), join(out, 'app.css'));
  cpSync(join(root, 'extension/src'), join(out, 'src'), { recursive: true });
  cpSync(join(root, 'extension/icons'), join(out, 'icons'), { recursive: true });
  // Userscripts on iOS offers to install any page whose path ends in .user.js.
  cpSync(join(root, 'userscript/rerate.user.js'), join(out, 'rerate.user.js'));
  writeFileSync(join(out, '.nojekyll'), ''); // serve files as they are
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`Built ${relative(root, buildSite())}/`);
}
