// Static server for tests in the Playwright container, with byte ranges
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join, normalize, extname } from 'node:path';
const [dir, port] = [process.argv[2], +process.argv[3] || 8080];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.pdf': 'application/pdf',
  '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.yaml': 'text/yaml; charset=utf-8' };
createServer((req, res) => {
  let url, path;
  try {
    url = new URL((req.url || '/').replace(/^\/+/, '/'), 'http://x');
    path = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain' }).end('Bad request');
    return;
  }
  const file = join(dir, normalize(path));
  if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
  let f = file, st; try { st = statSync(f); } catch { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
  if (st.isDirectory()) {
    if (!path.endsWith('/')) { res.writeHead(301, { location: path + '/' + url.search }).end(); return; }
    f = join(f, 'index.html'); try { st = statSync(f); } catch { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
  }
  const type = TYPES[extname(f)] || 'application/octet-stream', range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (range && +range[1] >= st.size) {
    res.writeHead(416, { 'content-range': 'bytes */' + st.size }).end();
    return;
  }
  if (range) {
    const start = +range[1], end = Math.min(range[2] ? +range[2] : st.size - 1, st.size - 1);
    res.writeHead(206, { 'content-type': type, 'content-length': end - start + 1, 'content-range': 'bytes ' + start + '-' + end + '/' + st.size, 'cache-control': 'no-cache' });
    createReadStream(f, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': 'no-cache' });
  createReadStream(f).pipe(res);
}).listen(port, '127.0.0.1', () => console.error(`serving ${dir} on 127.0.0.1:${port}`));
