// Writes the head of an MP4 file for media data that already lies in segments. The segments themselves are not touched
// or copied, so a file of any length is ready in a few milliseconds: new Blob([mp4Head(...), ...segments]).
//
// Each segment holds first its video packets, then its audio packets, back to back.
//   segments: [{ video: { sizes, times, keys }, audio: { sizes, times, lag } }]   times in seconds, ascending;
//             lag: [take, seconds] per sound packet, a correction that settles during each unbroken take
//   video: { codec: 'avc1…' | 'vp09…', width, height, description }          description: avcC as WebCodecs gives it
//   audio: { codec: 'opus' | 'mp4a.40.2', sampleRate, channels, description } or null

const enc = new TextEncoder();
const u8 = (...v) => new Uint8Array(v);
const u16 = (v) => u8(v >> 8, v);
const u32 = (v) => u8(v >>> 24, v >>> 16, v >>> 8, v);
const u64 = (v) => { const o = new Uint8Array(8); new DataView(o.buffer).setBigUint64(0, BigInt(v)); return o; };
const list32 = (a) => { const o = new Uint8Array(a.length * 4), d = new DataView(o.buffer); for (let i = 0; i < a.length; i++) d.setUint32(i * 4, a[i]); return o; };
const concat = (parts) => { let n = 0; for (const p of parts) n += p.length; const o = new Uint8Array(n); n = 0; for (const p of parts) { o.set(p, n); n += p.length; } return o; };
const box = (type, ...parts) => { const body = concat(parts); return concat([u32(body.length + 8), enc.encode(type), body]); };
const full = (type, version, flags, ...parts) => box(type, u32((version << 24) | flags), ...parts);
const MATRIX = list32([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]);
const MOVIE = 1000, VIDEO = 90000;

// [1, 1, 1, 2] → [[3, 1], [1, 2]]
const runs = (values) => { const r = []; for (const v of values) r.length && r.at(-1)[1] === v ? r.at(-1)[0]++ : r.push([1, v]); return r; };
const table = (rows) => concat([u32(rows.length), list32(rows.flat())]);

function sampleEntryVideo(v) {
  const kind = v.codec.slice(0, 4); let config;
  if (kind === 'avc1') { if (!v.description) throw new Error('mp4: H.264 needs the avcC description from the encoder (configure it with avc: { format: "avc" })'); config = box('avcC', new Uint8Array(v.description)); }
  else if (kind === 'vp09') { const [, profile, level, depth] = v.codec.split('.').map(Number); config = full('vpcC', 1, 0, u8(profile, level, ((depth || 8) << 4) | (1 << 1), 1, 1, 1), u16(0)); }
  else throw new Error(`mp4: video codec ${v.codec} is not supported, only avc1 and vp09`);
  return box(kind, new Uint8Array(6), u16(1), new Uint8Array(16), u16(v.width), u16(v.height), u32(0x480000), u32(0x480000), u32(0), u16(1), new Uint8Array(32), u16(24), u16(0xffff),
    config, box('colr', enc.encode('nclx'), u16(1), u16(1), u16(1), u8(0)), box('pasp', u32(1), u32(1)));
}
function opusHead(a) { // what WebCodecs calls description is the "OpusHead" of Ogg files, with little-endian numbers
  const d = a.description ? new Uint8Array(a.description) : null, ogg = d && d.length >= 19 && String.fromCharCode(...d.subarray(0, 8)) === 'OpusHead';
  return { preSkip: ogg ? d[10] | (d[11] << 8) : 312, rate: a.sampleRate };
}
function sampleEntryAudio(a) {
  const head = concat([new Uint8Array(6), u16(1), new Uint8Array(8), u16(a.channels), u16(16), u32(0), u32(a.sampleRate * 65536)]);
  if (a.codec === 'opus') { const h = opusHead(a); return box('Opus', head, box('dOps', u8(0, a.channels), u16(h.preSkip), u32(h.rate), u16(0), u8(0))); }
  if (a.codec.startsWith('mp4a.40')) {
    const asc = new Uint8Array(a.description), tag = (t, ...p) => { const b = concat(p), n = b.length; return concat([u8(t, 0x80 | (n >> 21), 0x80 | ((n >> 14) & 127), 0x80 | ((n >> 7) & 127), n & 127), b]); };
    return box('mp4a', head, full('esds', 0, 0, tag(3, u16(0), u8(0), tag(4, u8(0x40, 0x15, 0, 0, 0), u32(0), u32(0), tag(5, asc)), tag(6, u8(2)))));
  }
  throw new Error(`mp4: audio codec ${a.codec} is not supported, only opus and mp4a.40.2`);
}

/** Returns the bytes that go before the segments, and { duration }. */
export function mp4Head({ segments, video, audio = null, end }) {
  const v = { sizes: [], times: [], keys: [], chunks: [] }, a = { sizes: [], times: [], takes: [], chunks: [] }; let at = 0;
  for (const s of segments) {
    if (s.video.sizes.length) { v.chunks.push([at, s.video.sizes.length]); s.video.keys.forEach((k, i) => k && v.keys.push(v.sizes.length + i + 1)); v.sizes.push(...s.video.sizes); v.times.push(...s.video.times); for (const n of s.video.sizes) at += n; }
    if (s.audio?.sizes.length) { if (audio) { a.chunks.push([at, s.audio.sizes.length]); a.sizes.push(...s.audio.sizes); const best = new Map((s.audio.lag ?? []).map(([take, off]) => [take, off])); // the last value of a take is the best one
      s.audio.times.forEach((t, i) => { const take = s.audio.lag?.[i][0] ?? 0; a.takes.push(take); a.times.push(t + (best.get(take) ?? 0)); }); }
      for (const n of s.audio.sizes) at += n; }
  }
  if (!v.sizes.length) throw new Error('mp4: there are no pictures to save yet');
  if (v.keys[0] !== 1) throw new Error('mp4: the first picture must be a key frame');
  const start = v.times[0], last = v.times.length > 1 ? (v.times.at(-1) - start) / (v.times.length - 1) : 1 / 30; // the last picture lasts as long as the average one
  const stop = Math.max(end ?? 0, v.times.at(-1) + last), duration = stop - start, big = at > 0xf0000000;
  const track = ({ id, kind, timescale, ticks, sizes, chunks, keys, entry, header, handler, name, edit, dims }) => {
    const total = ticks.at(-1), deltas = []; for (let i = 1; i < ticks.length; i++) deltas.push(ticks[i] - ticks[i - 1]);
    const stsc = []; chunks.forEach(([, n], i) => { if (!stsc.length || stsc.at(-1)[1] !== n) stsc.push([i + 1, n, 1]); });
    const make = (base) => box('trak',
      full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(Math.round(duration * MOVIE)), new Uint8Array(8), u16(0), u16(0), u16(kind === 'audio' ? 0x100 : 0), u16(0), MATRIX, u32(dims[0] * 65536), u32(dims[1] * 65536)),
      ...(edit ? [box('edts', full('elst', 0, 0, table(edit)))] : []),
      box('mdia', full('mdhd', 1, 0, u64(0), u64(0), u32(timescale), u64(total), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), enc.encode(handler), new Uint8Array(12), enc.encode(name + '\0')),
        box('minf', header, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl', full('stsd', 0, 0, u32(1), entry), full('stts', 0, 0, table(runs(deltas))), ...(keys ? [full('stss', 0, 0, u32(keys.length), list32(keys))] : []), full('stsc', 0, 0, table(stsc)), full('stsz', 0, 0, u32(0), u32(sizes.length), list32(sizes)),
            big ? full('co64', 0, 0, u32(chunks.length), ...chunks.map(([o]) => u64(o + base))) : full('stco', 0, 0, u32(chunks.length), list32(chunks.map(([o]) => o + base)))))));
    return make;
  };
  const tracks = [track({ id: 1, kind: 'video', timescale: VIDEO, ticks: [...v.times, stop].map((t) => Math.round((t - start) * VIDEO)), sizes: v.sizes, chunks: v.chunks, keys: v.keys, entry: sampleEntryVideo(video), header: full('vmhd', 0, 1, new Uint8Array(8)), handler: 'vide', name: 'video', dims: [video.width, video.height] })];
  if (audio && a.sizes.length) {
    // The sound starts a little before or after the first picture. Before: the edit list skips it. After: an empty edit waits.
    const rate = audio.sampleRate, delay = audio.codec === 'opus' ? opusHead(audio).preSkip * (rate / 48000) : 0, lead = a.times[0] - start, per = audio.packet ?? (audio.codec === 'opus' ? 0.02 : 1024 / rate);
    // Packets follow each other without gaps, except for the small corrections: at most 1 ms per packet inside a take, at
    // once where a new take begins, because there is silence before it.
    let shift = 0; const ticks = a.sizes.map((_, i) => { const want = a.times[i] - a.times[0] - i * per, step = i && a.takes[i] !== a.takes[i - 1] ? per * 0.9 : 0.001; shift += Math.max(-step, Math.min(step, want - shift)); return Math.round((i * per + shift) * rate); }); ticks.push(ticks.at(-1) + Math.round(per * rate));
    const skip = Math.max(0, Math.round(delay - lead * rate)), wait = Math.max(0, lead - delay / rate), len = Math.round(Math.min(duration - wait, a.sizes.length * per - skip / rate) * MOVIE);
    tracks.push(track({ id: 2, kind: 'audio', timescale: rate, ticks, sizes: a.sizes, chunks: a.chunks, entry: sampleEntryAudio(audio), header: full('smhd', 0, 0, u32(0)), handler: 'soun', name: 'sound', dims: [0, 0], edit: [...(wait > 0.0005 ? [[Math.round(wait * MOVIE), 0xffffffff, 0x10000]] : []), [Math.max(1, len), skip, 0x10000]] }));
  }
  const ftyp = box('ftyp', enc.encode('isom'), u32(0x200), enc.encode('isomiso2avc1mp41')), mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(MOVIE), u32(Math.round(duration * MOVIE)), u32(0x10000), u16(0x100), new Uint8Array(10), MATRIX, new Uint8Array(24), u32(tracks.length + 1));
  const moov = (base) => box('moov', mvhd, ...tracks.map((t) => t(base))), mdat = big ? concat([u32(1), enc.encode('mdat'), u64(at + 16)]) : concat([u32(at + 8), enc.encode('mdat')]);
  const size = ftyp.length + moov(0).length + mdat.length; // offsets have a fixed width, so the size does not depend on them
  return { head: concat([ftyp, moov(size), mdat]), duration, bytes: size + at, soundLead: audio && a.sizes.length ? a.times[0] - start : null };
}
