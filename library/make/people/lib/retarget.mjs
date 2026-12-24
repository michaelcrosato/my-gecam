// Any skeleton -> canonical humanoid raw clip.
// Rule: N_i(t) = W_i(t) * W_i(ref)^-1 * N_i(ref).  N_i(ref) is known from geometry: limbs are swung from their T-pose direction to the
// direction they have in the reference frame; trunk, head, hands and feet are taken as upright and facing the body's heading.
import fs from 'fs';import {qmul,qinv,qrot,qnorm,qexp,qlog} from './rawclip.mjs';
const ID=[0,0,0,1];const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s],len=a=>Math.hypot(...a),nrm=a=>mul(a,1/(len(a)||1)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export function swing(a,b){a=nrm(a);b=nrm(b);const c=cross(a,b),d=dot(a,b);if(d<-.9999)return [0,0,1,0];return qnorm([...c,1+d])}
const yawQ=a=>[0,Math.sin(a/2),0,Math.cos(a/2)];
// ---------------------------------------------------------------- readers: -> {fps,n,J:[names],par:[...],W:[frame][joint]=quat,P:[frame][joint]=vec}
export function readBVH(file,scale){const L=fs.readFileSync(file,'utf8').split(/\r?\n/);const J=[],par=[],off=[],ch=[];const st=[];let i=0,end=false;for(;i<L.length;i++){const s=L[i].trim().split(/\s+/);if(s[0]==='ROOT'||s[0]==='JOINT'){J.push(s[1]);par.push(st.length?st[st.length-1]:-1);off.push([0,0,0]);ch.push([]);st.push(J.length-1);end=false}else if(s[0]==='End'){st.push(-9);end=true}else if(s[0]==='OFFSET'){if(st[st.length-1]!==-9)off[st[st.length-1]]=s.slice(1,4).map(Number)}else if(s[0]==='CHANNELS')ch[st[st.length-1]]=s.slice(2);else if(s[0]==='}')st.pop();else if(s[0]==='MOTION')break}
  const n=+L[i+1].split(/\s+/).pop(),dt=+L[i+2].trim().split(/\s+/).pop();const W=[],P=[];const R=Math.PI/180;const ax={X:0,Y:1,Z:2};
  const pose=v=>{let k=0;const w=[],p=[];J.forEach((_,j)=>{let q=ID,t=off[j].slice(),hasPos=false;for(const c of ch[j]){const x=+v[k++];if(c.endsWith('position')){if(!hasPos){t=[0,0,0];hasPos=true}t[ax[c[0]]]=x}else{const h=x*R/2;const r=[0,0,0,Math.cos(h)];r[ax[c[0]]]=Math.sin(h);q=qmul(q,r)}}const a=par[j];if(a<0){w.push(q);p.push(mul(t,scale))}else{w.push(qmul(w[a],q));p.push(add(p[a],qrot(w[a],mul(t,scale))))}});return [w,p]};
  for(let f=0;f<n;f++){const v=L[i+3+f].trim().split(/\s+/);const [w,p]=pose(v);W.push(w);P.push(p)}
  const nc=ch.reduce((a,c)=>a+c.length,0);return {fps:Math.round(1/dt),n,J,par,W,P,zero:pose(new Array(nc).fill(0))}}
export function readGLTF(file,anim,fps=30){const b=fs.readFileSync(file);const jl=b.readUInt32LE(12),j=JSON.parse(b.toString('utf8',20,20+jl));const bin=b.subarray(20+jl+8);const nc={SCALAR:1,VEC3:3,VEC4:4};
  const acc=i=>{const a=j.accessors[i],v=j.bufferViews[a.bufferView],c=nc[a.type];const o=(v.byteOffset||0)+(a.byteOffset||0);return new Float32Array(bin.buffer.slice(bin.byteOffset+o,bin.byteOffset+o+a.count*c*4))};
  const A=j.animations.find(a=>a.name===anim);if(!A)throw new Error('no animation '+anim);const par=new Array(j.nodes.length).fill(-1);j.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>par[c]=i));const order=[];const vis=i=>{order.push(i);(j.nodes[i].children||[]).forEach(vis)};par.forEach((p,i)=>{if(p<0)vis(i)});
  const tr={};let dur=0;for(const c of A.channels){const s=A.samplers[c.sampler];const t=acc(s.input),v=acc(s.output);dur=Math.max(dur,t[t.length-1]);(tr[c.target.node]??={})[c.target.path]={t,v,step:s.interpolation==='STEP',c:c.target.path==='rotation'?4:3}}
  const at=(k,x)=>{const {t,v,c,step}=k;let i=0;while(i<t.length-2&&t[i+1]<=x)i++;const d=t[i+1]-t[i]||1;let f=t.length<2?0:Math.max(0,Math.min(1,(x-t[i])/d));if(step)f=0;const a=[...v.subarray(i*c,i*c+c)],e=t.length<2?a:[...v.subarray((i+1)*c,(i+1)*c+c)];if(c===4&&a[0]*e[0]+a[1]*e[1]+a[2]*e[2]+a[3]*e[3]<0)for(let k=0;k<4;k++)e[k]=-e[k];const r=a.map((x,k)=>x+(e[k]-x)*f);return c===4?qnorm(r):r};
  const n=Math.max(1,Math.round(dur*fps)+1),W=[],P=[];for(let f=0;f<n;f++){const x=Math.min(dur,f/fps),w=[],p=[];for(const i of order){const N=j.nodes[i],T=tr[i]||{};const q=T.rotation?at(T.rotation,x):N.rotation||ID,t=T.translation?at(T.translation,x):N.translation||[0,0,0];const a=par[i];const s=N.scale?.[0]??1;if(a<0){w[i]=q;p[i]=t}else{w[i]=qmul(w[a],q);p[i]=add(p[a],qrot(w[a],mul(t,j.nodes[a].scale?.[0]??1)))}}W.push(w);P.push(p)}
  return {fps,n,J:j.nodes.map(x=>x.name),par,W,P}}
// ---------------------------------------------------------------- name maps
const both=(o)=>{const r={};for(const k in o){const v=o[k];if(k.includes('left')||/^left/.test(k)){r[k]=v[0];r[k.replace('left','right')]=v[1]}else r[k]=v}return r};
export const MAPS={
 cmu:both({hips:'Hips',spine:'LowerBack',chest:'Spine',upperChest:'Spine1',neck:'Neck',head:'Head',leftShoulder:['LeftShoulder','RightShoulder'],leftUpperArm:['LeftArm','RightArm'],leftLowerArm:['LeftForeArm','RightForeArm'],leftHand:['LeftHand','RightHand'],leftUpperLeg:['LeftUpLeg','RightUpLeg'],leftLowerLeg:['LeftLeg','RightLeg'],leftFoot:['LeftFoot','RightFoot'],leftToes:['LeftToeBase','RightToeBase']}),
 accad:both({hips:'Hips',spine:'ToSpine',chest:'Spine',upperChest:'Spine1',neck:'Neck',head:'Head',leftShoulder:['LeftShoulder','RightShoulder'],leftUpperArm:['LeftArm','RightArm'],leftLowerArm:['LeftForeArm','RightForeArm'],leftHand:['LeftHand','RightHand'],leftUpperLeg:['LeftUpLeg','RightUpLeg'],leftLowerLeg:['LeftLeg','RightLeg'],leftFoot:['LeftFoot','RightFoot'],leftToes:['LeftToeBase','RightToeBase']}),
 style:both({hips:'Hips',spine:'Chest',chest:'Chest2',upperChest:'Chest4',neck:'Neck',head:'Head',leftShoulder:['LeftCollar','RightCollar'],leftUpperArm:['LeftShoulder','RightShoulder'],leftLowerArm:['LeftElbow','RightElbow'],leftHand:['LeftWrist','RightWrist'],leftUpperLeg:['LeftHip','RightHip'],leftLowerLeg:['LeftKnee','RightKnee'],leftFoot:['LeftAnkle','RightAnkle'],leftToes:['LeftToe','RightToe']}),
};
{const f=(F,S)=>{const o={hips:S('hips'),spine:S('spine1'),chest:S('spine2'),upperChest:S('spine3'),neck:S('neck'),head:S('head')};for(const [s,x] of [['left','l'],['right','r']]){const A={Shoulder:'clav',UpperArm:'uarm',LowerArm:'larm',Hand:'hand',UpperLeg:'thigh',LowerLeg:'shin',Foot:'foot',Toes:'toe'};for(const k in A)o[s+k]=F(A[k],x);[['Thumb',['Metacarpal','Proximal','Distal'],'thumb'],['Index',0,'index'],['Middle',0,'middle'],['Ring',0,'ring'],['Little',0,'pinky']].forEach(([n,seg,b])=>(seg||['Proximal','Intermediate','Distal']).forEach((g,i)=>o[s+n+g]=F(b+(i+1),x)))}return o};
 MAPS.ual1=f((k,s)=>{const S=s.toUpperCase();const m=/^(thumb|index|middle|ring|pinky)(\d)$/.exec(k);return m?`DEF-${m[1]==='thumb'?'thumb':'f_'+m[1]}.0${m[2]}.${S}`:'DEF-'+{clav:'shoulder',uarm:'upper_arm',larm:'forearm',hand:'hand',thigh:'thigh',shin:'shin',foot:'foot',toe:'toe'}[k]+'.'+S},k=>({hips:'DEF-hips',spine1:'DEF-spine.001',spine2:'DEF-spine.002',spine3:'DEF-spine.003',neck:'DEF-neck',head:'DEF-head'}[k]));
 MAPS.ual2=f((k,s)=>{const m=/^(thumb|index|middle|ring|pinky)(\d)$/.exec(k);return m?`${m[1]}_0${m[2]}_${s}`:({clav:'clavicle',uarm:'upperarm',larm:'lowerarm',hand:'hand',thigh:'thigh',shin:'calf',foot:'foot',toe:'ball'}[k])+'_'+s},k=>({hips:'pelvis',spine1:'spine_01',spine2:'spine_02',spine3:'spine_03',neck:'neck_01',head:'Head'}[k]))}
// ---------------------------------------------------------------- calibration from one reference frame
export function calibrate(src,map,ref){ // ref={W,P,stand?:bool}; returns N(ref) per canonical bone
  const ix={};for(const c in map){const i=src.J.indexOf(map[c]);if(i>=0)ix[c]=i}const P=c=>ref.P[ix[c]];
  const lat=nrm(sub(P('leftUpperLeg'),P('rightUpperLeg'))),lat2=nrm(sub(P('leftUpperArm'),P('rightUpperArm')));const l=nrm([lat[0]+lat2[0],0,lat[2]+lat2[2]]);const head=Math.atan2(-l[2],l[0]);const Y=yawQ(head);const N={};
  const toLocal=v=>qrot(qinv(Y),v);
  for(const c in ix){let q=ID;const s=c.startsWith('left')?1:-1,side=c.startsWith('left')?'left':'right';
    if(/UpperArm$/.test(c))q=swing([s,0,0],toLocal(sub(P(side+'LowerArm'),P(c))));
    else if(/LowerArm$/.test(c)){const up=swing([s,0,0],toLocal(sub(P(c),P(side+'UpperArm'))));const d=qrot(qinv(up),toLocal(sub(P(side+'Hand'),P(c))));q=qmul(up,swing([s,0,0],d))}
    else if(/UpperLeg$/.test(c))q=swing([0,-1,0],toLocal(sub(P(side+'LowerLeg'),P(c))));
    else if(/LowerLeg$/.test(c)){const up=swing([0,-1,0],toLocal(sub(P(c),P(side+'UpperLeg'))));const d=qrot(qinv(up),toLocal(sub(P(side+'Foot'),P(c))));q=qmul(up,swing([0,-1,0],d))}
    N[c]=qmul(Y,q)}
  for(const s of ['left','right']){if(N[s+'Hand'])N[s+'Hand']=N[s+'LowerArm'];for(const c in ix)if(c.startsWith(s)&&/Index|Middle|Ring|Little/.test(c))N[c]=N[s+'Hand'];
    if(ref.stand&&ix[s+'Toes']){const f=toLocal(sub(P(s+'Toes'),P(s+'Foot')));const y=yawQ(Math.atan2(f[0],f[2]));N[s+'Foot']=N[s+'Toes']=qmul(Y,y)}}
  return {ix,N,heading:head}}
export const FINGERS=/Thumb|Index|Middle|Ring|Little/;
// ---------------------------------------------------------------- canonical skeleton FK
export function skeleton(rawAvatarJson){const j=JSON.parse(fs.readFileSync(rawAvatarJson));const by=Object.fromEntries(j.joints.map(x=>[x.name,x]));const S={bones:[],hip:j.hipHeight};for(const x of j.joints){const p=x.parent&&by[x.parent];S.bones.push({name:x.name,parent:x.parent,off:p?qrot(qinv(p.N),sub(x.pos,p.pos)):x.pos})}S.by=Object.fromEntries(S.bones.map(b=>[b.name,b]));S.leg=len(S.by.leftLowerLeg.off)+len(S.by.leftFoot.off);return S}
export function fk(S,local,hips){const W={},P={};for(const b of S.bones){const q=local[b.name]||ID;if(!b.parent){W[b.name]=q;P[b.name]=hips}else{W[b.name]=qmul(W[b.parent],q);P[b.name]=add(P[b.parent],qrot(W[b.parent],b.off))}}return {W,P}}
export function soles(f){const r=[];for(const s of ['left','right']){const a=f.P[s+'Foot'],w=f.W[s+'Foot'];r.push(add(a,qrot(w,[0,-.10,-.055])),f.P[s+'Toes'],add(f.P[s+'Toes'],qrot(f.W[s+'Toes'],[0,.0,.075])))}return r}
export {qmul,qinv,qrot,qnorm,qexp,qlog,sub,add,mul,len,nrm,cross,dot,yawQ,ID};
