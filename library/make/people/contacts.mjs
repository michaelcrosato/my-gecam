// Raw clips -> when each foot stands on the ground, and which clips loop by themselves. pack_motions.mjs reads the result.
//   node <repo>/library/make/people/contacts.mjs tmp/rawclips,tmp/rawfinal out/contacts.json
import fs from 'node:fs'; import path from 'node:path'; import { qang, readRaw } from './lib/rawclip.mjs'; import * as R from './lib/retarget.mjs';
const [dirs, out] = process.argv.slice(2), SK = { m: R.skeleton('tmp/raw/Police_Male_03.json'), f: R.skeleton('tmp/raw/Female_Adult_08.json') }, index = {}, wanted = Object.values(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'motions.json'), 'utf8'))).flatMap((p) => Object.keys(p.clips));
/** Intervals [start, end, ...] in frames: the lowest point of the sole is near the floor and hardly moves. */
function contacts(c,q){const s=SK[c.sex==='f'?'f':'m'],k=s.hip/c.hipHeight,n=c.n,pts=[];for(let i=0;i<n;i++){const loc={};c.bones.forEach((b,j)=>{loc[b]=Array.from(q(i,j))});const y=R.yawQ(c.root[i*3+2]);let h=R.qrot(y,[c.hips[i*3]*k,c.hips[i*3+1]*k,c.hips[i*3+2]*k]);h=[h[0]+c.root[i*3]*k,h[1],h[2]+c.root[i*3+1]*k];loc.hips=R.qmul(y,loc.hips);pts.push(R.soles(R.fk(s,loc,h)))}
 const rise=c.info?.rises;const v=Math.hypot(c.root[(n-1)*3]-c.root[0],c.root[(n-1)*3+1]-c.root[1])/((n-1)/c.fps)*k;const lim=.28+v*.32;return [0,3].map(f=>{const on=[];for(let i=0;i<n;i++){const a=Math.max(0,i-1),b=Math.min(n-1,i+1);let sp=9,y=9;for(let j=f;j<f+3;j++){const d=Math.hypot(pts[b][j][0]-pts[a][j][0],pts[b][j][2]-pts[a][j][2],rise?pts[b][j][1]-pts[a][j][1]:0)/((b-a)/c.fps);y=Math.min(y,pts[i][j][1]);if(pts[i][j][1]<.045||rise)sp=Math.min(sp,d)}on.push(sp<lim&&(y<.045||rise))}
  for(let i=1;i<n-1;i++)if(!on[i]&&on[i-1]&&(on[i+1]||on[i+2]))on[i]=true;const r=[];for(let i=0;i<n;i++)if(on[i]){let e=i;while(e+1<n&&on[e+1])e++;if(e-i>=2||i===0||e===n-1)r.push(i,e);i=e}return r})}
for (const name of wanted) {
  const dir = dirs.split(',').find((d) => fs.existsSync(`${d}/${name}.json`)); if (!dir) { console.log('missing', name); continue; }
  const c = readRaw(`${dir}/${name}`), B = c.bones.length, q = (i, b) => c.rot.subarray((i * B + b) * 4, (i * B + b) * 4 + 4); let gap = 0; c.bones.forEach((b, k) => { if (!/Toes|Thumb|Index|Middle|Ring|Little|Eye|jaw/.test(b)) gap = Math.max(gap, qang(q(0, k), q(c.n - 1, k))); });
  const e = (c.n - 1) * 3, drop = Math.hypot(...[0, 1, 2].map((k) => c.hips[k] - c.hips[e + k])), turn = ((c.root[e + 2] - c.root[2]) * 180) / Math.PI, loop = c.loop ?? (gap < 4 && drop < 0.03 && Math.abs(turn) < 10 && !/_(in|out|start|stop)$|sit_down|stand_up|_to_|turn_/.test(name)), [cl, cr] = contacts(c, q);
  index[name] = { loop, cl, cr };
}
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(index)); console.log(Object.keys(index).length, 'clips measured');
