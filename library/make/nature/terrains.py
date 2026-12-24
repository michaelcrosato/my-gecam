"""Real country for g.place.wilderness (maintainers only; needs rasterio, numpy, scipy, opencv, Pillow 11.3+).
   python library/make/nature/terrains.py CACHE_DIR [name ...]     writes library/nature/terrain/* and prints the index entries
Heights: USGS 3DEP (public domain) or Copernicus DEM GLO-30. Colour: NASA Landsat WELD 1999 (public domain) or Sentinel-2
cloudless 2016/2017 by EOX (CC BY 4.0; later years are not free for commercial use). Cover: ESA WorldCover 2021 (CC BY 4.0)."""
import io, json, math, os, sys, time, zlib, urllib.request
from concurrent.futures import ThreadPoolExecutor
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='2')
import numpy as np, cv2, rasterio
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from pyproj import Transformer
from scipy import ndimage as ndi
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../nature/terrain'); CACHE = sys.argv[1]; os.makedirs(CACHE, exist_ok=True); os.makedirs(OUT, exist_ok=True)
# name: lat, lon, km across, heights from, colour from, what it is
PLACES = {
  'alaska_valley': (61.215, -152.42, 36, 'usgs', 's2016', 'Alaskan mountain valley: a long glacial lake, hanging glaciers, spruce flats, a braided river with gravel bars', ['alaska', 'bush', 'glacier', 'lake', 'river', 'snow', 'mountains']),
  'alps': (46.47, 9.86, 32, 'cop', 's2017', 'Swiss Alps: high valley with a chain of lakes, larch forest, meadows, bare rock and glaciers', ['alpine', 'mountains', 'lake', 'glacier', 'europe', 'meadow']),
  'desert_basin': (36.50, -117.02, 36, 'usgs', 'landsat', 'Desert basin in the American West: salt flat, dunes, alluvial fans and bare mountains', ['desert', 'salt', 'dunes', 'valley', 'arid', 'war']),
  'forest_hills': (38.80, -79.35, 32, 'usgs', 'landsat', 'Appalachian ridges and hollows: endless broadleaf forest with farms on the valley floors', ['forest', 'hills', 'appalachia', 'farms', 'woods']),
  'japan_mountains': (35.285, 138.895, 36, 'cop', 'landsat', 'Steep green mountains of central Japan with a great volcano, crater lake, forest and towns below', ['japan', 'volcano', 'fuji', 'touge', 'forest', 'mountains']),
  'island_coast': (22.06, -159.53, 52, 'usgs', 'landsat', 'Tropical island in the Pacific: sea cliffs, jungle valleys, beaches, red canyon, open sea all round', ['coast', 'sea', 'island', 'jungle', 'tropical', 'beach', 'pacific', 'war']),
}
N = 1200; RN = 384; RING = 4.5
TILES = {'s2016': ('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', 13, 2048), 's2017': ('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2017_3857/default/g/{z}/{y}/{x}.jpg', 13, 2048),
  'landsat': ('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/1999-12-01/GoogleMapsCompatible_Level12/{z}/{y}/{x}.jpg', 12, 1344)}
UA = {'User-Agent': 'terrain-maker/1.0'}

def crs(lat, lon): return f'+proj=aeqd +lat_0={lat} +lon_0={lon} +datum=WGS84 +units=m +no_defs'
def grid(size, n): return from_origin(-size / 2, size / 2, size / n, size / n)
def corners(lat, lon, size):
    t = Transformer.from_crs(crs(lat, lon), 'EPSG:4326', always_xy=True); g = np.linspace(-size / 2, size / 2, 9); x, y = np.meshgrid(g, g); lo, la = t.transform(x.ravel(), y.ravel()); return lo.min(), la.min(), lo.max(), la.max()
def warp(url, lat, lon, size, n, how):
    # Copernicus files do not say that the 0 outside a tile means nothing: tell it here, or the first tile wins with zeros.
    for k in range(4):
        try:
            with rasterio.open(url) as d, WarpedVRT(d, crs=crs(lat, lon), transform=grid(size, n), width=n, height=n, resampling=how, nodata=0 if 'copernicus-dem' in url else d.nodata, warp_mem_limit=256) as v: return v.read(1, masked=True)
        except rasterio.errors.RasterioIOError as e:
            if '404' in str(e) or 'does not exist' in str(e) or 'not recognized' in str(e): return None
            time.sleep(3 * (k + 1))
    return None
def mosaic(urls, lat, lon, size, n, how, fill, dtype=np.float32):
    out = np.full((n, n), np.nan, np.float32)
    with ThreadPoolExecutor(6) as ex:
        for a in ex.map(lambda u: warp(u, lat, lon, size, n, how), urls):
            if a is None: continue
            a = np.ma.filled(a.astype(np.float32), np.nan); a[a < -1000] = np.nan; out = np.where(np.isnan(out), a, out)
    return np.where(np.isnan(out), fill, out).astype(dtype)
ns = lambda la: f"{'N' if la >= 0 else 'S'}{abs(la):02d}"; ew = lambda lo: f"{'E' if lo >= 0 else 'W'}{abs(lo):03d}"
def cop(b): return [f'/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{ns(la)}_00_{ew(lo)}_00_DEM/Copernicus_DSM_COG_10_{ns(la)}_00_{ew(lo)}_00_DEM.tif' for la in range(math.floor(b[1]), math.floor(b[3]) + 1) for lo in range(math.floor(b[0]), math.floor(b[2]) + 1)]
def usgs(b): return [f'/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n{la + 1:02d}w{-lo:03d}/USGS_13_n{la + 1:02d}w{-lo:03d}.tif' for la in range(math.floor(b[1]), math.floor(b[3]) + 1) for lo in range(math.floor(b[0]), math.floor(b[2]) + 1)]
def cover(b): return [f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{ns(la)}{ew(lo)}_Map.tif' for la in range(math.floor(b[1] / 3) * 3, math.floor(b[3] / 3) * 3 + 1, 3) for lo in range(math.floor(b[0] / 3) * 3, math.floor(b[2] / 3) * 3 + 1, 3)]
def fetch(u):
    f = os.path.join(CACHE, u.split('//')[1].replace('/', '_'))
    if not os.path.exists(f):
        for k in range(5):
            try: d = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read(); open(f + '.part', 'wb').write(d); os.replace(f + '.part', f); break
            except Exception as e:
                if k == 4: raise
                time.sleep(2 * (k + 1))
    return f
def photo(lat, lon, size, n, z, url):
    """Web-mercator tiles resampled onto the local grid."""
    t = Transformer.from_crs(crs(lat, lon), 'EPSG:3857', always_xy=True); s = (np.arange(n) + .5) / n * size - size / 2; x, y = np.meshgrid(s, -s); X, Y = t.transform(x, y); W = 40075016.6856 / 2 ** z; px = (X + 20037508.3428) / W * 256; py = (20037508.3428 - Y) / W * 256
    x0, x1, y0, y1 = int(px.min() // 256), int(px.max() // 256), int(py.min() // 256), int(py.max() // 256); big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, 3), np.uint8); jobs = [(i, j) for j in range(y0, y1 + 1) for i in range(x0, x1 + 1)]
    def one(ij): i, j = ij; big[(j - y0) * 256:(j - y0 + 1) * 256, (i - x0) * 256:(i - x0 + 1) * 256] = np.asarray(Image.open(fetch(url.format(z=z, x=i, y=j))).convert('RGB'))
    with ThreadPoolExecutor(8) as ex: list(ex.map(one, jobs))
    k = (px[0, 1] - px[0, 0])
    if k > 1.5: big = cv2.GaussianBlur(big, (0, 0), k * .45)
    return cv2.remap(big, (px - x0 * 256 - .5).astype(np.float32), (py - y0 * 256 - .5).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)
def unlit(rgb, h, cell, forest):
    """Takes the sun out of the picture (C correction per kind of ground), so our own sun can shine on it."""
    n = rgb.shape[0]; H = cv2.resize(h, (n, n), interpolation=cv2.INTER_CUBIC); c = cell * h.shape[0] / n; gy, gx = np.gradient(cv2.GaussianBlur(H, (0, 0), 1.2), c); L = lin(rgb.astype(np.float32) / 255); lum = L @ np.float32([.2126, .7152, .0722]); best = None
    inv = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1); out = L.copy()
    for az in range(110, 200, 10):                       # which morning sun explains the shading best?
        for el in (30, 40, 50): s = (math.sin(math.radians(az)) * math.cos(math.radians(el)), math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))); ci = (-gx * s[0] + gy * s[1] + s[2]) * inv; m = (lum > .004) & (lum < .5); r = np.corrcoef(ci[m][::17], lum[m][::17])[0, 1]; best = max(best or (-9, 0, 0), (float(np.nan_to_num(r)), az, el))
    r, az, el = best; s = (math.sin(math.radians(az)) * math.cos(math.radians(el)), math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))); ci = (-gx * s[0] + gy * s[1] + s[2]) * inv
    f = cv2.resize(forest.astype(np.float32), (n, n), interpolation=cv2.INTER_LINEAR) > .5
    for sel in (f, ~f):
        m = sel & (lum > .004) & (lum < .6)
        if m.sum() < 5000: continue
        A = np.stack([ci[m][::7], np.ones(len(ci[m][::7]))], 1); b, a = np.linalg.lstsq(A, lum[m][::7], rcond=None)[0]
        if b <= 0: continue
        C = max(.15, a / b); k = np.clip((s[2] + C) / (np.clip(ci, 0, None) + C), .55, 2.2)[..., None]; out = np.where(sel[..., None], L * k, out)
    print(f'   sun in the picture: azimuth {az}, height {el}, r {r:.2f}'); return np.clip(out, 0, 1)
def still_water(h, wet, cell):
    """Lakes become level, rivers smooth, and the banks meet them."""
    lab, n = ndi.label(wet); lv = np.zeros_like(h); idx = np.arange(1, n + 1); area = ndi.sum_labels(wet, lab, idx); objs = ndi.find_objects(lab); level = np.full_like(h, np.nan); kinds = []
    soft = cv2.GaussianBlur(np.where(wet, h, 0).astype(np.float32), (0, 0), 5) / np.maximum(cv2.GaussianBlur(wet.astype(np.float32), (0, 0), 5), 1e-3)
    for i in range(n):
        if area[i] < 5: wet[objs[i]][lab[objs[i]] == i + 1] = False; continue
        o = objs[i]; m = lab[o] == i + 1; v = h[o][m]; lo, hi = np.percentile(v, [10, 80])
        if hi - lo < 5: level[o] = np.where(m, np.float32(np.percentile(v, 30)), level[o]); kinds.append(('lake', float(area[i]) * cell * cell / 1e6))
        else: level[o] = np.where(m, soft[o] - .6, level[o]); kinds.append(('river', float(area[i]) * cell * cell / 1e6))
    d, (iy, ix) = ndi.distance_transform_edt(~wet, return_indices=True); inside = ndi.distance_transform_edt(wet); near = level[iy, ix]; sd = np.where(wet, -(inside - .5), d - .5) * cell
    beach = near + .15 + np.clip(d - 1, 0, None) * cell * .03; k = np.clip((d - 1.6) / 3.2, 0, 1); k = k * k * (3 - 2 * k); close = (d < 5) & ~np.isnan(near)       # only the banks: far below a mountain lake its level means nothing
    land = np.where(close, np.maximum(beach * (1 - k) + h * k, near + .1), h); return np.where(wet, level, land).astype(np.float32), wet, sd.astype(np.float32), kinds
def pack(h, step):
    """Heights as whole steps, second differences, low and high bytes apart, deflated."""
    q = np.round(h / step).astype(np.int32); base = int(q.min()); q -= base; p = q.copy(); p[:, 1:] -= q[:, :-1]; r = p.copy(); r[1:] -= p[:-1]; z = np.where(r >= 0, r * 2, -r * 2 - 1).astype(np.uint16); return zlib.compress((z & 255).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes(), 9), base * step
def avif(a, f, q, sub='4:2:0'): Image.fromarray(a).save(f, quality=q, speed=4, subsampling=sub); return os.path.getsize(f)

def strips(h, sd, tree, ice, bare, cell, size):
    """Places a bush plane can land: straight, smooth, open. Best of each kind, well apart."""
    n = h.shape[0]; out = []; sm = cv2.GaussianBlur(h, (0, 0), 1); hx = np.arange(n); rough = np.abs(h - cv2.GaussianBlur(h, (0, 0), 2)); gy, gx = np.gradient(sm, cell); slope = np.hypot(gx, gy); valley = cv2.GaussianBlur(h, (0, 0), 40); low = cv2.erode(cv2.GaussianBlur(h, (0, 0), 3), np.ones((61, 61)))
    water = cv2.GaussianBlur((sd < 0).astype(np.float32), (0, 0), 12)
    kinds = {'lake_shore': dict(L=560, w=lambda: (sd > 12) & (sd < 80) & (water > .12), slope=.05), 'gravel_bar': dict(L=480, w=lambda: (sd > 18) & (sd < 220) & (bare > .35) & (water > .02), slope=.03), 'ledge': dict(L=380, w=lambda: (h > low + 260) & (ice < .2) & (tree < .4) & (sd > 60), slope=.12), 'snowfield': dict(L=620, w=lambda: (ice > .75) & (sd > 60), slope=.12), 'meadow': dict(L=520, w=lambda: (tree < .15) & (ice < .1) & (sd > 60) & (h < low + 200), slope=.05)}
    edge = int(3000 / cell); r = np.random.default_rng(7)
    for kind, K in kinds.items():
        m = K['w']() & (slope < K['slope']) & (tree < .45); m[:edge] = m[-edge:] = 0; m[:, :edge] = m[:, -edge:] = 0; ys, xs = np.nonzero(m)
        if len(ys) < 20: continue
        pick = r.choice(len(ys), min(len(ys), 6000), replace=False); best = []
        for y, x in zip(ys[pick], xs[pick]):
            for a in range(0, 180, 15):
                dx, dz = math.sin(math.radians(a)), -math.cos(math.radians(a)); t = np.linspace(-.5, .5, 21) * K['L'] / cell; X, Y = x + dx * t, y + dz * t; P = ndi.map_coordinates(sm, [Y, X], order=1); S = ndi.map_coordinates(sd, [Y, X], order=1); T = ndi.map_coordinates(tree, [Y, X], order=1); fit = np.polyfit(t * cell, P, 1); off = np.abs(P - np.polyval(fit, t * cell)).max(); grade = abs(fit[0])
                tilt = abs(ndi.map_coordinates(sm, [Y + dx * 1, X - dz * 1], order=1) - ndi.map_coordinates(sm, [Y - dx * 1, X + dz * 1], order=1)).mean() / (2 * cell); s = -off * 1.0 - grade * 60 - tilt * 30 - T.mean() * 14 - 100 * (S.min() < 8)
                far = 700 / cell; ends = [ndi.map_coordinates(sm, [[y + dz * far * q], [x + dx * far * q]], order=1)[0] - sm[y, x] for q in (1, -1)]; s -= max(0, min(ends) - 25) * .25; best.append((s, x, y, a, grade, off))
        best.sort(reverse=True); got = []
        for s, x, y, a, grade, off in best:
            if s < -16 or len(got) >= 3: break
            if all(math.hypot(x - g[1], y - g[2]) * cell > 4500 for g in got): got.append((s, x, y, a, grade, off))
        for s, x, y, a, grade, off in got: out.append(dict(kind=kind, at=[round((x + .5) * cell - size / 2), round((y + .5) * cell - size / 2)], heading=int(a), length=K['L'], width=26 if kind != 'snowfield' else 40)); print(f'   strip {kind:11s} score {s:6.1f} grade {grade * 100:4.1f}% bumps {off:4.1f} m at {out[-1]["at"]} heading {a}')
    return out

entries = {}
for name in (sys.argv[2:] or PLACES):
    lat, lon, km, src, tint, about, tags = PLACES[name]; url, z, CPX = TILES[tint]; size = km * 1000.; cell = size / N; t0 = time.time(); print(name, flush=True)
    key = os.path.join(CACHE, f'{name}_{lat}_{lon}_{km}.npz')
    if os.path.exists(key): d = np.load(key); h, wc, col, rh, rcol, rwc = (d[k] for k in ('h', 'wc', 'col', 'rh', 'rcol', 'rwc'))
    else:
        b = corners(lat, lon, size); B = corners(lat, lon, size * RING); h = mosaic(usgs(b) if src == 'usgs' else cop(b), lat, lon, size, N, Resampling.average, np.nan)
        if np.isnan(h).any(): h2 = mosaic(cop(b), lat, lon, size, N, Resampling.bilinear, 0); print(f'   filled {np.isnan(h).mean() * 100:.1f}% of the heights from Copernicus'); h = np.where(np.isnan(h), h2, h)
        rh = mosaic(cop(B), lat, lon, size * RING, RN, Resampling.average, 0); wc = mosaic(cover(b), lat, lon, size, N * 3, Resampling.nearest, 0, np.uint8); rwc = mosaic(cover(B), lat, lon, size * RING, RN * 3, Resampling.nearest, 0, np.uint8); col = photo(lat, lon, size, CPX, z, url); rcol = photo(lat, lon, size * RING, RN * 2, 10, url)
        np.savez_compressed(key, h=h, wc=wc, col=col, rh=rh, rcol=rcol, rwc=rwc)
    print(f'   data after {time.time() - t0:.0f} s; heights {h.min():.0f} to {h.max():.0f} m', flush=True)
    share = lambda c, k=wc, n=N: (np.isin(k, c).reshape(n, 3, n, 3).mean((1, 3))).astype(np.float32); sea = (h < .4) if name == 'island_coast' else np.zeros_like(h, bool)
    water = np.where(sea, 1, share([80])); water = np.where((share([0]) > .5) & (h < 1), 1, water); tree, ice, bare, built = share([10, 95]), share([70]), share([60]), share([50]); wet = ndi.binary_opening(water > .5, iterations=1) | (water > .85)
    flat, wet, sd, kinds = still_water(h.astype(np.float32), wet, cell); sd += np.where(np.abs(sd) < cell * 1.2, (.5 - water) * cell * .8, 0); print('   water:', ', '.join(f'{k} {a:.1f} km2' for k, a in sorted(kinds, key=lambda x: -x[1])[:5]))
    alb = unlit(col, flat, cell, tree > .5); alb = np.clip(srgb(alb) * 255 + .5, 0, 255).astype(np.uint8)
    step = .2; hz, base = pack(flat, step); rwater = np.isin(rwc, [80]).reshape(RN, 3, RN, 3).mean((1, 3)); ralb = np.clip(srgb(unlit(rcol, rh, size * RING / RN, np.isin(rwc, [10]).reshape(RN, 3, RN, 3).mean((1, 3)))) * 255 + .5, 0, 255).astype(np.uint8); rz, rbase = pack(rh, 1.)
    mask = np.stack([np.clip(tree * 255, 0, 255), np.clip(128 + sd * 1.0, 0, 255), np.clip(ice * 255, 0, 255)], -1).round().astype(np.uint8); mask.tofile(os.path.join(CACHE, f'{name}.mask'))   # for rounds.mjs
    f = lambda e: os.path.join(OUT, f'{name}{e}'); open(f('.h'), 'wb').write(hz); open(f('.far.h'), 'wb').write(rz); sizes = dict(h=len(hz), far=len(rz), color=avif(alb, f('.avif'), 48), mask=avif(mask, f('.mask.avif'), 62, '4:4:4'), farcolor=avif(ralb, f('.far.avif'), 45)); print('   bytes', sizes, sum(sizes.values()))
    lands = strips(flat, sd, tree, ice, bare, cell, size); who = ('USGS 3DEP (public domain)' if src == 'usgs' else 'Copernicus DEM GLO-30 (c) DLR e.V. 2010-2014, (c) Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA')
    paint = {'landsat': 'NASA Landsat WELD 1999 (public domain)', 's2016': 'Sentinel-2 cloudless 2016 by EOX IT Services GmbH, contains modified Copernicus Sentinel data 2016 (CC BY 4.0)', 's2017': 'Sentinel-2 cloudless 2017 by EOX IT Services GmbH, contains modified Copernicus Sentinel data 2017 (CC BY 4.0)'}[tint]
    entries[name] = dict(kind='terrain', about=f'{about}. Real country, {km} km across, {round(float(flat.min()))} to {round(float(flat.max()))} m.', tags=tags, files={k: f'nature/terrain/{name}{e}' for k, e in dict(heights='.h', far='.far.h', color='.avif', mask='.mask.avif', farColor='.far.avif').items()},
        data=dict(size=size, n=N, step=step, base=round(base, 2), ring=RING, farN=RN, farStep=1., farBase=round(rbase, 2), min=round(float(flat.min()), 1), max=round(float(flat.max()), 1), where=[lat, lon], strips=lands), bytes=sum(sizes.values()), licence='CC-BY-4.0', author=f'Land cover: ESA WorldCover 2021, contains modified Copernicus Sentinel data 2021 (CC BY 4.0). Colour: {paint}. Heights: {who}',
        source='https://esa-worldcover.org ' + ('https://www.usgs.gov/3d-elevation-program ' if src == 'usgs' else 'https://spacedata.copernicus.eu ') + ('https://www.earthdata.nasa.gov/data/tools/gibs' if tint == 'landsat' else 'https://s2maps.eu'))
    # A picture to judge it by.
    gy, gx = np.gradient(flat, cell); sh = np.clip((-gx * -.55 + gy * .45 + .7) / np.sqrt(gx ** 2 + gy ** 2 + 1), 0, 1.2); im = cv2.resize(alb, (N, N), interpolation=cv2.INTER_AREA) / 255. * (.35 + .9 * sh[..., None]); im[sd < 0] = im[sd < 0] * .5 + np.array([.1, .2, .35]) * .5
    P = Image.fromarray((np.clip(im * 1.35, 0, 1) * 255).astype(np.uint8)); from PIL import ImageDraw; D = ImageDraw.Draw(P)
    for s in lands: x, y = [(q + size / 2) / cell for q in s['at']]; q = math.radians(s['heading']); l = 14; D.line([(x - math.sin(q) * l, y + math.cos(q) * l), (x + math.sin(q) * l, y - math.cos(q) * l)], fill=(255, 40, 40), width=3); D.text((x + 8, y), s['kind'], fill=(255, 255, 80))
    P.save(os.path.join(CACHE, name + '_look.png')); json.dump(entries, open(os.path.join(CACHE, 'entries_' + name + '.json'), 'w'), indent=1); print(f'   {time.time() - t0:.0f} s', flush=True); entries = {}
