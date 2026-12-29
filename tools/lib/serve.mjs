// A tiny static file server for pages that must be tested over http:// instead of file://.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2' };

/** What a page has asked for, without its %20. A name with a % of its own, "100% sure.avif", is one as well. */
export const asked = (url) => url.pathname.replace(/(?:%[\da-f]{2})+/gi, (x) => { try { return decodeURIComponent(x); } catch { return x; } });
/** Does this path lie in that folder, whatever .. there are in it? */
export const inside = (file, dir) => resolve(file).startsWith(resolve(dir) + sep);

/** serve(directory, { isolated, headers, port, handler }) → { url, close }. Listens on this machine only. Whatever a request brings, the answer may be an error, but the command that serves goes on; and it ends when it is done, whether anybody has closed this or not. */
export async function serve(root, { isolated = false, headers = {}, port = 0, handler } = {}) {
  const base = resolve(root), answer = async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (handler && (await handler(req, res, url))) return;
    if (url.pathname === '/favicon.ico') { res.writeHead(204).end(); return; } // else every page logs a 404
    let file = join(base, normalize(asked(url)));
    if (file !== base && !inside(file, base)) { res.writeHead(403).end(); return; }
    let st;
    try { st = statSync(file); if (st.isDirectory()) { file = join(file, 'index.html'); st = statSync(file); } } catch { res.writeHead(404).end('not found'); return; }
    const h = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes', ...(isolated ? { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' } : {}), ...headers };
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''), send = (o) => createReadStream(file, o).on('error', () => res.destroy()).pipe(res);
    if (range) {
      const from = +range[1], to = Math.min(range[2] ? +range[2] : st.size - 1, st.size - 1);
      if (from > to) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }).end(); return; }
      res.writeHead(206, { ...h, 'content-range': `bytes ${from}-${to}/${st.size}`, 'content-length': to - from + 1 });
      send({ start: from, end: to });
    } else { res.writeHead(200, { ...h, 'content-length': st.size }); if (req.method === 'HEAD') res.end(); else send(); }
  };
  const server = createServer((req, res) => answer(req, res).catch((e) => { if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); res.end(String(e?.message ?? e)); }));
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); }); server.unref();
  return { url: `http://127.0.0.1:${server.address().port}/`, server, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}
