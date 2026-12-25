import { ClampToEdgeWrapping, ExternalTexture, FloatType, HalfFloatType, LinearFilter, NearestFilter, NoColorSpace, type Texture, UnsignedByteType, UnsignedIntType } from 'three/webgpu';

const wrapped = new WeakMap<GPUTexture, Texture>();
/** Lets three.js read a texture we own. three never destroys it. The same texture has one wrapper, however often a world asks; `own` makes another one, to set up and dispose of oneself. */
export function wrapTexture(t: GPUTexture, own = false): Texture {
  const known = own ? undefined : wrapped.get(t); if (known) return known;
  const w = new (ExternalTexture as any)(t), f = t.format;
  w.image = { width: t.width, height: t.height, depth: t.depthOrArrayLayers };
  w.type = /uint$/.test(f) ? UnsignedIntType : /32float/.test(f) ? FloatType : /16float|ufloat/.test(f) ? HalfFloatType : UnsignedByteType;
  w.minFilter = w.magFilter = /uint$|32float/.test(f) ? NearestFilter : LinearFilter;
  w.wrapS = w.wrapT = ClampToEdgeWrapping;
  w.generateMipmaps = false; w.flipY = false; w.colorSpace = NoColorSpace;
  if (t.dimension === '3d') w.is3DTexture = true;
  else if (t.depthOrArrayLayers > 1) w.isArrayTexture = true;
  w.needsUpdate = true; if (!own) wrapped.set(t, w);
  return w;
}
