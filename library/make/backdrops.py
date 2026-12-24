"""Turns .hdr panoramas into backdrops (maintainers only; needs numpy, opencv-python, Pillow 11.3+).
   python library/make/backdrops.py in.hdr out.avif [--lux 80000]   prints the data block for the index.
--lux is the light on level ground when it was taken: sun in clear sky 80000-100000, overcast 8000-20000, dusk 100, city night 10."""
import sys, json, numpy as np, cv2
from PIL import Image
src, out = sys.argv[1:3]; lux = float(sys.argv[sys.argv.index('--lux') + 1]) if '--lux' in sys.argv else 20000
h = cv2.imread(src, cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float64); H, W = h.shape[:2]
L = h @ [.2126, .7152, .0722]; el = (0.5 - (np.arange(H) + .5) / H) * np.pi; dw = np.cos(el)[:, None] * (np.pi / H) * (2 * np.pi / W); up = np.clip(np.sin(el), 0, None)[:, None]
E = (L * dw * up).sum(); k = lux / E                                  # picture units -> cd/m2
y, x = np.unravel_index(np.argmax(cv2.GaussianBlur(np.minimum(L, 1e7), (0, 0), 3)), L.shape); peak = L[y, x] * k; sun = None
if peak > 40 * np.percentile(L * k, 99) and el[y] > 0:                # a real sun: take it out of the picture, make it a light
    yy, xx = np.mgrid[0:H, 0:W]; dx = (xx - x + W / 2) % W - W / 2; disc = np.hypot(dx * np.cos(el[y]), yy - y) < H * .02
    lit = float((L * dw * k)[disc].sum()); sun = dict(azimuth=round((x / W * 360 - 180) % 360, 1), altitude=round(float(np.degrees(el[y])), 1), lux=round(lit))
nits = float(np.percentile((L * k)[: H // 2], 90 if sun else 97)); a = np.clip(h * k / nits, 0, 1); a = np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
im = Image.fromarray((a * 255 + .5).astype(np.uint8)); im = im.resize((min(W, 3072), min(W, 3072) // 2), Image.LANCZOS); im.save(out, quality=50, speed=6)
print(json.dumps(dict(nits=round(nits, 2), **({'sun': sun} if sun else {}))))
