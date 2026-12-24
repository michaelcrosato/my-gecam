// A tiny static file server for pages that must be tested over http:// instead of file://.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2' };

/** serve(directory, { isolated, headers, port, handler }) → { url, close }. Listens on this machine only. */
export async function serve(root, { isolated = false, headers = {}, port = 0, handler } = {}) {
  const base = resolve(root);
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (handler && (await handler(req, res, url))) return;
    if (url.pathname === '/favicon.ico') { res.writeHead(204).end(); return; } // else every page logs a 404
    let file = join(base, normalize(decodeURIComponent(url.pathname)));
    if (file !== base && !file.startsWith(base + sep)) { res.writeHead(403).end(); return; }
    let st;
    try { st = statSync(file); if (st.isDirectory()) { file = join(file, 'index.html'); st = statSync(file); } } catch { res.writeHead(404).end('not found'); return; }
    const h = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes', ...(isolated ? { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' } : {}), ...headers };
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (range) {
      const from = +range[1], to = Math.min(range[2] ? +range[2] : st.size - 1, st.size - 1);
      res.writeHead(206, { ...h, 'content-range': `bytes ${from}-${to}/${st.size}`, 'content-length': to - from + 1 });
      createReadStream(file, { start: from, end: to }).pipe(res);
    } else { res.writeHead(200, { ...h, 'content-length': st.size }); if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  return { url: `http://127.0.0.1:${server.address().port}/`, server, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}
