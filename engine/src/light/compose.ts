/** Tiny WGSL composer: `#include "name"`, `#if NAME` / `#if !NAME` / `#else` / `#endif`, and `$NAME` constants. */
export type Defs = Record<string, string | number | boolean>;

export function compose(files: Record<string, string>, entry: string, defs: Defs = {}): string {
  const once = new Set<string>();
  const run = (name: string): string => {
    const src = files[name];
    if (src === undefined) throw new Error(`shader part "${name}" does not exist. Known: ${Object.keys(files).join(', ')}`);
    const out: string[] = [], on: boolean[] = [];
    src.split('\n').forEach((line, i) => {
      const t = line.trim();
      let m: RegExpMatchArray | null;
      if ((m = t.match(/^#if\s+(!?)(\w+)$/))) { const v = !!defs[m[2]]; on.push(m[1] ? !v : v); return; }
      if (t === '#else') { on.push(!on.pop()); return; }
      if (t === '#endif') { if (!on.length) throw new Error(`${name}:${i + 1}: #endif without #if`); on.pop(); return; }
      if (on.includes(false)) return;
      if ((m = t.match(/^#include\s+"([^"]+)"$/))) { if (!once.has(m[1])) { once.add(m[1]); out.push(run(m[1])); } return; }
      out.push(line.replace(/\$([A-Z][A-Z0-9_]*)/g, (_, k) => { if (!(k in defs)) throw new Error(`${name}:${i + 1}: constant $${k} is not defined`); return String(defs[k]); }));
    });
    if (on.length) throw new Error(`${name}: #if without #endif`);
    return out.join('\n');
  };
  return run(entry);
}
