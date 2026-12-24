// Canonical raw clip I/O and small quaternion/FK helpers (Node side).
import fs from 'fs';
export function readRaw(base){const j=JSON.parse(fs.readFileSync(base+'.json'));const b=fs.readFileSync(base+'.bin');const f=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));let o=0;const t=n=>{const a=f.subarray(o,o+n);o+=n;return a};
  const n=j.frames,B=j.bones.length,F=(j.face||[]).length;return {...j,n,rot:t(n*B*4),hips:t(n*3),root:t(n*3),faceD:F?t(n*F*3):new Float32Array(0)}}
export function writeRaw(base,c){const {rot,hips,root,faceD,n,...h}=c;fs.writeFileSync(base+'.bin',Buffer.concat([rot,hips,root,faceD||new Float32Array(0)].map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength))));fs.writeFileSync(base+'.json',JSON.stringify({...h,frames:n}))}
export const qmul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
export const qinv=q=>[-q[0],-q[1],-q[2],q[3]];
export const qrot=(q,v)=>{const [x,y,z,w]=q;const tx=2*(y*v[2]-z*v[1]),ty=2*(z*v[0]-x*v[2]),tz=2*(x*v[1]-y*v[0]);return [v[0]+w*tx+y*tz-z*ty,v[1]+w*ty+z*tx-x*tz,v[2]+w*tz+x*ty-y*tx]};
export const qlog=q=>{let [x,y,z,w]=q;if(w<0){x=-x;y=-y;z=-z;w=-w}const s=Math.hypot(x,y,z);const k=s<1e-8?2:2*Math.atan2(s,w)/s;return [x*k,y*k,z*k]};
export const qexp=r=>{const a=Math.hypot(...r);const k=a<1e-8?.5:Math.sin(a/2)/a;return [r[0]*k,r[1]*k,r[2]*k,Math.cos(a/2)]};
export const qnorm=q=>{const l=Math.hypot(...q)||1;return q.map(v=>v/l)};
export const qang=(a,b)=>2*Math.acos(Math.min(1,Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3])))*180/Math.PI;
// average by accumulating with sign alignment
export function qmean(get,n){const r=get(0).slice();for(let i=1;i<n;i++){const q=get(i);const s=(q[0]*r[0]+q[1]*r[1]+q[2]*r[2]+q[3]*r[3])<0?-1:1;for(let k=0;k<4;k++)r[k]+=s*q[k]}return qnorm(r)}
