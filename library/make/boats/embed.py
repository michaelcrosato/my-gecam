# Puts the pictures into a .glb of build.py, so that it is a whole model that any program opens: for looking at it, and for things that go the way of library/make/models.
#   python embed.py <work folder> <out.glb> [quality]
import io, json, os, struct, sys
from PIL import Image
def embed(work, out, quality=90, drop=()):
    b = open(f'{work}/raw.glb', 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + n]); buf = bytearray(b[28 + n:]); js['images'], js['textures'], js['samplers'] = [], [], [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]
    def tex(f, **k):
        while len(buf) % 4: buf.append(0)
        s = io.BytesIO(); Image.open(f).convert('RGB').save(s, 'WEBP', quality=quality, method=4, **k); js['bufferViews'].append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': s.tell()}); buf.extend(s.getvalue()); js['images'].append({'mimeType': 'image/webp', 'bufferView': len(js['bufferViews']) - 1}); js['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(js['images']) - 1}}}); return {'index': len(js['textures']) - 1}
    ext = {'EXT_texture_webp'}
    for m in js['materials']:
        s = m['name']
        if os.path.exists(f'{work}/{s}.color.png'): o = tex(f'{work}/{s}.orm.png'); m['pbrMetallicRoughness'] = {'baseColorTexture': tex(f'{work}/{s}.color.png'), 'metallicRoughnessTexture': o}; m['occlusionTexture'] = o; m['normalTexture'] = tex(f'{work}/{s}.normal.png')
        elif s == 'glass': m['pbrMetallicRoughness'] = {'baseColorFactor': [.92, .95, .94, 1], 'metallicFactor': 0, 'roughnessFactor': .06}; m['extensions'] = {'KHR_materials_transmission': {'transmissionFactor': 1}}; m['doubleSided'] = True; ext.add('KHR_materials_transmission')
        elif s == 'lamp': m['pbrMetallicRoughness'] = {'baseColorFactor': [.75, .75, .7, 1], 'metallicFactor': 0, 'roughnessFactor': .2}
    js['extensionsUsed'] = sorted(ext); js['extensionsRequired'] = ['EXT_texture_webp']; buf += b'\0' * (-len(buf) % 4); js['buffers'][0]['byteLength'] = len(buf); j = json.dumps(js).encode(); j += b' ' * (-len(j) % 4); open(out, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(buf)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
if __name__ == '__main__': embed(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 90)
