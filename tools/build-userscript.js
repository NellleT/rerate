// Bundles userscript/src/main.js and everything it imports (mostly the Chrome
// extension's own modules) into one file a userscript manager can install:
// userscript/rerate.user.js. Run: npm run build:userscript
//
// No bundler dependency: the sources only use
//   import { a, b as c } from './x.js';   import css from './x.css';
//   export function | async function | class | const | let
// and anything else stops the build rather than slipping through.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const ENTRY = resolve(root, 'userscript/src/main.js');
export const OUTPUT = resolve(root, 'userscript/rerate.user.js');

const REPO = 'https://github.com/NellleT/rerate';
const RAW = 'https://raw.githubusercontent.com/NellleT/rerate/main/userscript/rerate.user.js';

const IMPORT = /^import (?:\{([^}]*)\}|(\w+)) from '([^']+)';\n/gm;
const EXPORT = /^export (?:async function|function|class|const|let) (\w+)/gm;

function header(version) {
  const meta = [
    ['name', 'Rerate'],
    ['namespace', REPO],
    ['version', version],
    ['description', 'Moves ratings between Letterboxd and IMDb right on imdb.com: ★★★½ = 7/10.'],
    ['description:ru', 'Переносит оценки между Letterboxd и IMDb прямо на imdb.com: ★★★½ = 7/10.'],
    ['homepageURL', REPO],
    ['updateURL', RAW],
    ['downloadURL', RAW],
    ['match', 'https://www.imdb.com/*'],
    ['match', 'https://m.imdb.com/*'],
    ['grant', 'GM.xmlHttpRequest'],
    ['grant', 'GM_xmlhttpRequest'],
    ['grant', 'GM.getValue'],
    ['grant', 'GM.setValue'],
    ['connect', 'letterboxd.com'],
    ['connect', 'boxd.it'],
    ['connect', 'v3.sg.media-imdb.com'],
    ['run-at', 'document-end'],
    ['inject-into', 'content'],
    ['noframes', ''],
  ];
  const width = Math.max(...meta.map(([key]) => key.length)) + 2;
  return ['// ==UserScript==', ...meta.map(([k, v]) => `// @${k.padEnd(width)}${v}`.trimEnd()), '// ==/UserScript=='].join('\n');
}

// CSS goes in as a template literal, readable in the installed script.
const asTemplate = (text) => `\`${text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\``;

export function buildUserscript() {
  const ids = new Map(); // absolute path → module variable
  const chunks = [];

  function load(path, trail = []) {
    if (ids.has(path)) return ids.get(path);
    if (trail.includes(path)) throw new Error(`Import cycle: ${[...trail, path].map((p) => relative(root, p)).join(' → ')}`);

    const name = relative(root, path);
    let code = readFileSync(path, 'utf8');
    const lines = [];

    code = code.replace(IMPORT, (_, names, defaultName, spec) => {
      const target = resolve(dirname(path), spec);
      if (!spec.startsWith('.')) throw new Error(`${name}: only relative imports are bundled (${spec})`);
      if (defaultName) {
        if (!target.endsWith('.css')) throw new Error(`${name}: default import of ${spec}`);
        lines.push(`const ${defaultName} = ${asTemplate(readFileSync(target, 'utf8'))};`);
      } else {
        const binding = names.split(',').map((n) => n.trim()).filter(Boolean).map((n) => n.replace(/^(\w+) as (\w+)$/, '$1: $2'));
        lines.push(`const { ${binding.join(', ')} } = ${load(target, [...trail, path])};`);
      }
      return '';
    });

    const exported = [];
    code = code.replace(EXPORT, (match, id) => {
      exported.push(id);
      return match.slice('export '.length);
    });
    const leftover = /^\s*(import|export)\b.*$/m.exec(code);
    if (leftover) throw new Error(`${name}: unsupported syntax: ${leftover[0].trim()}`);

    const id = `__${name.replace(/\W+/g, '_')}`;
    ids.set(path, id);
    chunks.push(
      [`// ── ${name} ${'─'.repeat(Math.max(3, 60 - name.length))}`, `const ${id} = (() => {`, ...lines, code.trim(), `return { ${exported.join(', ')} };`, '})();'].join('\n'),
    );
    return id;
  }

  load(ENTRY);
  const { version } = JSON.parse(readFileSync(resolve(root, 'extension/manifest.json'), 'utf8'));

  return `${header(version)}

// Built from userscript/src and extension/src by \`npm run build:userscript\`.
// Edit those files, not this one.

(() => {
'use strict';

${chunks.join('\n\n')}
})();
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(OUTPUT, buildUserscript());
  console.log(`Wrote ${relative(root, OUTPUT)}`);
}
