// Minimal TGA reader (types 2 and 10, 24/32 bit) -> {w,h,data RGBA, alpha:boolean}, rows top-down.
import fs from 'fs';
export function readTGA(file){
  const b=fs.readFileSync(file);const idl=b[0],type=b[2],w=b.readUInt16LE(12),h=b.readUInt16LE(14),bpp=b[16],desc=b[17],n=bpp>>3;
  if((type!==2&&type!==10)||(n!==3&&n!==4))throw new Error(`TGA type ${type} bpp ${bpp} not supported: ${file}`);
  let o=18+idl;const out=Buffer.alloc(w*h*4,255);const top=!!(desc&0x20);let src=b;
  if(type===10){const px=Buffer.alloc(w*h*n);let p=0;while(p<px.length){const c=b[o++],k=(c&127)+1;if(c&128){for(let i=0;i<k;i++){b.copy(px,p,o,o+n);p+=n}o+=n}else{b.copy(px,p,o,o+k*n);p+=k*n;o+=k*n}}src=px;o=0}
  for(let y=0;y<h;y++){const ry=top?y:h-1-y;let q=ry*w*4;let s=o+y*w*n;for(let x=0;x<w;x++,q+=4,s+=n){out[q]=src[s+2];out[q+1]=src[s+1];out[q+2]=src[s];if(n===4)out[q+3]=src[s+3]}}
  return {w,h,data:out,alpha:n===4};
}
