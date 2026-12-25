// What node's test runner reports, plus how long each file took: the parts of `gecam test --part` are cut by these times (tests/times.json).
import { spec } from 'node:test/reporters'; import { Transform } from 'node:stream'; import path from 'node:path'; import fs from 'node:fs';

const inner = new spec(), took = new Map(), failed = new Set();
export default new Transform({
  writableObjectMode: true,
  construct(done) { inner.on('data', (d) => this.push(d)); done(); },
  transform(event, _, done) {
    const { type, data } = event; if ((type === 'test:pass' || type === 'test:fail') && data.nesting === 0 && data.file) { const f = path.basename(data.file); took.set(f, (took.get(f) ?? 0) + (data.details?.duration_ms ?? 0) / 1000); }
    if (type === 'test:fail' && data.file) failed.add(data.file);
    inner.write(event, done);
  },
  flush(done) {
    inner.end(() => {
      const list = [...took].sort((a, b) => b[1] - a[1]); this.push(`\nSeconds per file: ${list.map(([f, s]) => `${f.replace('.test.ts', '')} ${Math.round(s)}`).join(', ')}\n`);
      if (process.env.GC_FAILED) fs.writeFileSync(process.env.GC_FAILED, [...failed].join('\n'));
      if (process.env.GC_TIMES) fs.writeFileSync(process.env.GC_TIMES, JSON.stringify(Object.fromEntries(list.map(([f, s]) => [f, Math.max(1, Math.round(s))]).sort()), null, 1) + '\n'); done();
    });
  },
});
