/** Several recordings in one file, as engine/src/people/clips.ts reads them: [count], then for each [length of the head][head as JSON][length of the data][data]. */
export function join(list) {
  const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; }, parts = [u32(list.length)]; for (const { head, data } of list) { const h = Buffer.from(JSON.stringify(head)); parts.push(u32(h.length), h, u32(data.length), Buffer.from(data)); } return Buffer.concat(parts);
}
