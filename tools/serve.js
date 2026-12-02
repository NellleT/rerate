// Serves a folder over http, so pages open in a normal tab (ES modules don't
// load from file://).
//   npm run demo   extension/: the card in demo mode — IMDb and Letterboxd simulated
//   npm run site   _site/: the website, as GitHub Pages serves it
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const [dir] = process.argv.slice(2);
const root = resolve(dir ?? join(import.meta.dirname, '..', 'extension'));
const port = Number(process.env.PORT) || (dir ? 5179 : 5178);
const home = existsSync(join(root, 'index.html')) ? 'index.html' : 'app.html';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += home;
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  try {
    if (!statSync(file).isFile()) throw new Error();
  } catch {
    return res.writeHead(404).end('Not found');
  }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`Serving ${root} at http://localhost:${port}`));
