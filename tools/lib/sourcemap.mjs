// Turns places in the bundled game.js back into the lines the author wrote.
import path from 'node:path';
const B64 = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((c, i) => [c, i]));
export function sourceMapper(code, root) {
  const at = code.lastIndexOf('sourceMappingURL=data:application/json;base64,'); let map = null, lines = null;
  const load = () => {
    if (lines || at < 0) return; map = JSON.parse(Buffer.from(code.slice(at + 46).trim(), 'base64').toString());
    let src = 0, sl = 0, sc = 0;
    lines = map.mappings.split(';').map((l) => { let col = 0; return l ? l.split(',').map((seg) => { const v = []; let n = 0, s = 0; for (const ch of seg) { const d = B64[ch]; n |= (d & 31) << s; if (d & 32) s += 5; else { v.push(n & 1 ? -(n >> 1) : n >> 1); n = s = 0; } } col += v[0]; if (v.length > 1) { src += v[1]; sl += v[2]; sc += v[3]; } return [col, src, sl, sc]; }) : []; });
  };
  /** { file, line, column } for a 1-based line and column of the bundle, or null. */
  return (line, column) => {
    load(); const l = lines?.[line - 1]; if (!l?.length) return null; let best = l[0]; for (const s of l) if (s[0] <= column - 1) best = s; else break;
    return { file: path.resolve(root, map.sources[best[1]]), line: best[2] + 1, column: best[3] + 1 };
  };
}
