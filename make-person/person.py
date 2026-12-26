"""One photo of a whole person -> a photoreal 3D person on a skeleton.   (run setup.py once first)

    python person.py all  photo.png man      every step below, about 3 minutes on two processor cores (add moves.json at the end to pack movements too)
    python person.py cut  photo.png man      cuts the person out of the photo   -> out/man/cut.png   LOOK AT IT before going on
    python person.py body man                looks at the whole body (Sapiens 1B)
    python person.py head man                looks at the head (DINOv2)
    python person.py make man                40,000 soft blobs on the SMPL-X skeleton (LHM 500M)  -> out/man/person.npz
    python person.py look man                pictures of the result from all sides                -> out/man/look.png
    python person.py pack man [moves.json]   the small file the page plays                        -> out/man/man.bin + man.json

The network is LHM (https://github.com/aigc3d/LHM), run here without its training code, its renderer or a graphics card.
A graphics card is used when torch sees one. That path has not been tried."""
import gzip, json, os, subprocess, sys, time, types
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
WEIGHTS = Path(os.environ.get('PEOPLE_WEIGHTS', HERE / 'weights'))
OUT = Path(os.environ.get('PEOPLE_OUT', HERE / 'out'))
HEAD, NECK, JAW, EYES, FEET = 15, 12, 22, (23, 24), (7, 8, 10, 11)


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def torch_():
    import torch
    torch.set_grad_enabled(False)
    return torch, 'cuda' if torch.cuda.is_available() else 'cpu'


# ---------------------------------------------------------------- 1. cut the person out

def cut(photo, out):
    import cv2
    torch, dev = torch_()
    from torchvision.models.segmentation import deeplabv3_resnet101, DeepLabV3_ResNet101_Weights as W
    image = cv2.imread(str(photo))
    h, w = image.shape[:2]
    net = deeplabv3_resnet101(weights=W.COCO_WITH_VOC_LABELS_V1).eval().to(dev)
    x = torch.from_numpy(image[:, :, ::-1].copy()).permute(2, 0, 1).float() / 255
    x = (x - torch.tensor([0.485, 0.456, 0.406])[:, None, None]) / torch.tensor([0.229, 0.224, 0.225])[:, None, None]
    p = torch.softmax(net(x[None].to(dev))['out'][0], 0)[15].cpu().numpy()  # 15 = person
    # the network says roughly where; GrabCut finds the exact edge
    near = cv2.dilate((p > 0.35).astype(np.uint8), np.ones((25, 25), np.uint8))
    sure = cv2.erode((p > 0.9).astype(np.uint8), np.ones((19, 19), np.uint8))
    m = np.full((h, w), cv2.GC_BGD, np.uint8)
    m[near > 0], m[p > 0.5], m[sure > 0] = cv2.GC_PR_BGD, cv2.GC_PR_FGD, cv2.GC_FGD
    cv2.grabCut(image, m, None, np.zeros((1, 65)), np.zeros((1, 65)), 5, cv2.GC_INIT_WITH_MASK)
    a = cv2.morphologyEx(((m == 1) | (m == 3)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    _, label, stats, _ = cv2.connectedComponentsWithStats(a)
    a = (label == 1 + np.argmax(stats[1:, 4])).astype(np.float32)
    a = cv2.GaussianBlur(a, (0, 0), 1.5) > 0.55
    show = image.copy()
    show[~a] = (255, 0, 255)
    cv2.imwrite(str(out / 'photo.png'), image)
    cv2.imwrite(str(out / 'mask.png'), a.astype(np.uint8) * 255)
    cv2.imwrite(str(out / 'cut.png'), show)
    log(f'the person covers {a.mean():.0%} of the photo; check {out / "cut.png"}')


# ---------------------------------------------------------------- 2. what the networks see

def crops(out):
    """the person on white, 1024 square; and the head, 448 square"""
    import cv2
    image = cv2.cvtColor(cv2.imread(str(out / 'photo.png')), cv2.COLOR_BGR2RGB)
    a = cv2.imread(str(out / 'mask.png'), 0) > 127
    ys, xs = np.where(a)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb = np.where(a[..., None], image, 255).astype(np.uint8)[y0:y1, x0:x1]
    s = max(rgb.shape[:2])
    square = np.full((s, s, 3), 255, np.uint8)
    dy, dx = (s - rgb.shape[0]) // 2, (s - rgb.shape[1]) // 2
    square[dy:dy + rgb.shape[0], dx:dx + rgb.shape[1]] = rgb
    body = cv2.resize(square, (1024, 1024), interpolation=cv2.INTER_CUBIC if s < 1024 else cv2.INTER_AREA)
    tall = y1 - y0
    side = int(tall * float(os.environ.get('HEAD_SHARE', '0.155')))  # the head's square, as a share of the height
    cx = int(np.where(a[y0:y0 + tall // 8].any(0))[0].mean())
    hx, hy = max(0, cx - side // 2), max(0, y0 - side // 14)
    head = cv2.resize(image[hy:hy + side, hx:hx + side], (448, 448), interpolation=cv2.INTER_CUBIC)
    cv2.imwrite(str(out / 'crops.png'), cv2.cvtColor(np.hstack([body, cv2.copyMakeBorder(head, 0, 576, 0, 0, cv2.BORDER_CONSTANT)]), cv2.COLOR_RGB2BGR))
    return body, head


def body(out):
    torch, dev = torch_()
    rgb, _ = crops(out)
    x = torch.from_numpy(rgb).permute(2, 0, 1)[None].float() / 255
    x = (x - torch.tensor([0.4844, 0.4570, 0.4062])[None, :, None, None]) / torch.tensor([0.2295, 0.2236, 0.2256])[None, :, None, None]
    log('reading Sapiens (4.7 GB)')
    net = torch.jit.load(str(WEIGHTS / 'sapiens_1b.pt2'), map_location=dev).eval()
    log('looking at the body')
    with torch.autocast(dev, dtype=torch.bfloat16):
        (f,) = net(x.to(dev))
    f = f.float().permute(0, 2, 3, 1).flatten(1, 2).cpu()
    torch.save(f, out / 'body.pt')
    log('body', tuple(f.shape))


def lhm():
    """LHM's own modules, without everything its packages import on the way"""
    root = WEIGHTS / 'LHM-code' / 'LHM'
    for name, path in (('LHM', root), ('LHM.models', root / 'models'), ('LHM.models.encoders', root / 'models' / 'encoders')):
        module = types.ModuleType(name)
        module.__path__ = [str(path)]
        sys.modules[name] = module
    from safetensors import safe_open
    return safe_open(str(WEIGHTS / 'lhm' / 'model.safetensors'), 'pt')


def head(out):
    torch, dev = torch_()
    import torch.nn.functional as F
    sf = lhm()
    from LHM.models.encoders.dinov2.hub.backbones import dinov2_vitl14_reg
    _, rgb = crops(out)
    net = dinov2_vitl14_reg(pretrained=False)
    pre = 'encoder.model.'
    net.load_state_dict({k[len(pre):]: sf.get_tensor(k) for k in sf.keys() if k.startswith(pre)}, strict=False)
    x = torch.from_numpy(rgb).permute(2, 0, 1)[None].float() / 255  # LHM feeds it plain 0..1, no normalising
    layers = net.eval().to(dev).get_intermediate_layers(x.to(dev), [4, 11, 17, 23], return_class_token=True)
    g = lambda k: sf.get_tensor('encoder.fusion_head.' + k).to(dev)
    y = [F.conv2d(t[0].permute(0, 2, 1).reshape(1, 1024, 32, 32), g(f'projects.{i}.weight'), g(f'projects.{i}.bias')) for i, t in enumerate(layers)]
    y = F.conv2d(torch.cat(y, 1), g('output_conv.weight'), g('output_conv.bias')).permute(0, 2, 3, 1).flatten(1, 2).cpu()
    torch.save(y, out / 'head.pt')
    log('head', tuple(y.shape))


# ---------------------------------------------------------------- 3. the person

def read_points(path):
    b = path.read_bytes()
    i = b.index(b'end_header') + 11
    n = int(next(l for l in b[:i].decode().splitlines() if l.startswith('element vertex')).split()[2])
    return np.frombuffer(b[i:i + 12 * n], '<f4').reshape(n, 3).copy()


def make(out):
    torch, dev = torch_()
    import torch.nn.functional as F
    sf = lhm()
    from LHM.models.transformer_dit import SD3BodyHeadMMJointTransformerBlock as Block
    g = lambda k: sf.get_tensor(k).to(dev)
    S, X = 'renderer.smplx_model.', 'renderer.smplx_model.smplx_layer.'
    layers = json.loads((WEIGHTS / 'lhm' / 'config.json').read_text())['transformer_layers']
    eye3 = torch.eye(3, device=dev)

    def matrix(v):  # axis-angle -> rotation
        t = v.norm(dim=-1, keepdim=True).clamp(min=1e-8)
        k, K = v / t, torch.zeros(*v.shape[:-1], 3, 3, device=dev)
        K[..., 0, 1], K[..., 0, 2], K[..., 1, 0], K[..., 1, 2], K[..., 2, 0], K[..., 2, 1] = -k[..., 2], k[..., 1], k[..., 2], -k[..., 0], -k[..., 1], k[..., 0]
        return eye3 + torch.sin(t)[..., None] * K + (1 - torch.cos(t)[..., None]) * K @ K

    def rigid(R, J, parents):  # how each joint's space moves, and where the joints end up
        G = []
        for j, up in enumerate(parents):
            T = torch.eye(4, device=dev)
            T[:3, :3], T[:3, 3] = R[j], J[j] - (J[up] if j else 0)
            G.append(G[up] @ T if j else T)
        G = torch.stack(G)
        P = G[:, :3, 3].clone()
        G[:, :3, 3] -= (G[:, :3, :3] @ J[..., None])[..., 0]
        return G, P

    def skin(w, G, x):
        A = torch.einsum('nj,jab->nab', w, G)
        return torch.einsum('nab,nb->na', A[:, :3, :3], x) + A[:, :3, 3], A

    w, parents = g(S + 'skinning_weight'), sf.get_tensor(X + 'parents').tolist()
    template, regress = g(X + 'v_template'), g(X + 'J_regressor')
    joints = regress @ template
    points = torch.from_numpy(read_points(WEIGHTS / 'points.ply')).to(dev)
    # LHM thinks about people who stand with their legs 20 degrees apart: go there, and remember the way back to the T-pose
    apart = torch.zeros(55, 3, device=dev)
    apart[1, 2], apart[2, 2] = np.pi / 9, -np.pi / 9
    G, at = rigid(matrix(apart), joints, parents)
    query, _ = skin(w, G, points)
    back, _ = rigid(matrix(-apart), at, parents)

    seen_body, seen_head = (torch.load(out / f'{k}.pt').to(dev) for k in ('body', 'head'))
    half = torch.bfloat16
    u = query @ g('pcl_embed.basis')
    x = torch.cat([u.sin(), u.cos(), query], 1)[None]
    x = F.linear(x, g('pcl_embed.mlp.weight'), g('pcl_embed.mlp.bias'))
    x = F.layer_norm(x, (1024,), g('pcl_embed.norm.weight'), g('pcl_embed.norm.bias'))
    cond = torch.cat([seen_body, F.pad(seen_head, (0, seen_body.shape[-1] - seen_head.shape[-1]))], 1)
    tone = F.silu(F.linear(seen_body.mean(1), g('motion_embed_mlp.0.weight'), g('motion_embed_mlp.0.bias')))
    tone = F.linear(tone, g('motion_embed_mlp.2.weight'), g('motion_embed_mlp.2.bias')).to(half)
    cond = F.linear(cond, g('transformer.linear_cond_proj.weight'), g('transformer.linear_cond_proj.bias')).to(half)
    x, keys, t0 = x.to(half), list(sf.keys()), time.time()
    for i in range(layers):  # one layer in memory at a time
        pre = f'transformer.layers.{i}.'
        block = Block(dim=1024, num_heads=16, eps=1e-6, context_pre_only=i == layers - 1, qk_norm='rms_norm')
        lost = block.load_state_dict({k[len(pre):]: sf.get_tensor(k) for k in keys if k.startswith(pre)}, strict=False)
        if lost.missing_keys or lost.unexpected_keys:
            raise SystemExit(f'the weights do not fit layer {i}: {lost}')
        x, cond = block.to(dev, half).eval()(x, cond, tone)
        del block
    log(f'{layers} layers in {time.time() - t0:.0f} s')
    x = F.layer_norm(x.float(), (1024,), g('transformer.norm.weight'), g('transformer.norm.bias'), 1e-6)[0]
    for i in (0, 2, 4):
        x = F.linear(x, g(f'renderer.mlp_net.layers.{i}.weight'), g(f'renderer.mlp_net.layers.{i}.bias'))
        x = F.silu(x) if i < 4 else x
    raw = {k: F.linear(x, g(f'renderer.gs_net.out_layers.{k}.weight'), g(f'renderer.gs_net.out_layers.{k}.bias')) for k in ('xyz', 'scaling', 'rotation', 'opacity', 'shs')}
    size = torch.exp(raw['scaling']).clamp(max=0.05)
    upper = g(S + 'is_upper_body')
    size[upper] = size[upper].clamp(max=0.02)
    zero, A = skin(w, back, query + torch.sigmoid(raw['xyz']) - 0.5)  # offsets of up to half a metre from the body: coats, hair, hats
    n = lambda t: t.cpu().numpy()
    np.savez(out / 'person.npz',
             zero=n(zero), A0=n(A[:, :3, :3]), rot=n(F.normalize(raw['rotation'], dim=-1)), scale=n(size),  # blobs in the T-pose; rot is w,x,y,z
             alpha=n(torch.sigmoid(raw['opacity'])[:, 0]), rgb=n(torch.sigmoid(raw['shs'])), w=n(w), parents=np.array(parents),
             J=n(joints), body=n(template), faces=n(g(X + 'faces_tensor')), expr=n(g(S + 'expr_dirs')).astype(np.float16)[:, :, :10])
    log('made', out / 'person.npz')


# ---------------------------------------------------------------- 4. looking at it, and packing it

def quat(q):
    w, x, y, z = q.T
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(-1, 3, 3)


class Person:
    """T-pose, Y up, faces +Z, his left is +X, metres, origin at the middle of the body as in SMPL-X (soles about 1.33 m below)"""

    def __init__(self, npz):
        z = np.load(npz)
        self.x, self.alpha, self.rgb, self.w, self.J, self.scale = z['zero'], z['alpha'], z['rgb'].astype(np.float32), z['w'], z['J'], z['scale']
        self.parents, self.body, self.faces, self.expr = z['parents'].tolist(), z['body'], z['faces'], z['expr']
        U, _, V = np.linalg.svd(z['A0'])
        self.R = (U @ V) @ quat(z['rot'])
        self.part = np.zeros(len(self.x), np.uint8)  # 1 goes dark as the mouth opens, 2 is only there while it is open, 3 becomes eyelid in a blink
        self.lid = [0.6, 0.45, 0.4]

    def pose(self, turns, face=()):
        """turns: 55 x 3, axis-angle per joint.  face: up to 10 expression numbers.  -> places, shapes (3x3), joints"""
        t = np.linalg.norm(turns, axis=1, keepdims=True)
        k, K = turns / np.maximum(t, 1e-9), np.zeros((55, 3, 3))
        K[:, 0, 1], K[:, 0, 2], K[:, 1, 0], K[:, 1, 2], K[:, 2, 0], K[:, 2, 1] = -k[:, 2], k[:, 1], k[:, 2], -k[:, 0], -k[:, 1], k[:, 0]
        R = np.eye(3) + np.sin(t)[..., None] * K + (1 - np.cos(t)[..., None]) * K @ K
        G = []
        for j, up in enumerate(self.parents):
            T = np.eye(4)
            T[:3, :3], T[:3, 3] = R[j], self.J[j] - (self.J[up] if j else 0)
            G.append(G[up] @ T if j else T)
        G = np.stack(G)
        P = G[:, :3, 3].copy()
        G[:, :3, 3] -= np.einsum('nab,nb->na', G[:, :3, :3], self.J)
        A = np.einsum('nj,jab->nab', self.w, G)
        x = self.x + (self.expr[:, :, :len(face)] @ np.array(face) if len(face) else 0)
        x = np.einsum('nab,nb->na', A[:, :3, :3], x) + A[:, :3, 3]
        U, _, V = np.linalg.svd(A[:, :3, :3])
        M = ((U @ V) @ self.R) * self.scale[:, None, :]
        return x, M @ M.transpose(0, 2, 1), P


def picture(x, C, alpha, rgb, eye, at, fov, w, h, paper=0.62):
    """draws the blobs back to front on the processor: slow, simple, and the definition of what right looks like"""
    eye, at = np.array(eye, float), np.array(at, float)
    f = (at - eye) / np.linalg.norm(at - eye)
    r = np.cross(f, (0, 1, 0))
    r /= np.linalg.norm(r)
    W, focal = np.stack([r, np.cross(f, r), f]), 0.5 * h / np.tan(np.radians(fov) / 2)
    v, V = (x - eye) @ W.T, np.einsum('ab,nbc,dc->nad', W, C, W)
    out = np.full((h, w, 3), paper, np.float32)
    for i in np.argsort(-v[:, 2]):
        X, Y, Z = v[i]
        if Z < 0.05 or alpha[i] < 0.004:
            continue
        J = np.array([[focal / Z, 0, -focal * X / Z ** 2], [0, focal / Z, -focal * Y / Z ** 2]])
        c = J @ V[i] @ J.T + np.eye(2) * 0.15  # a little of the pixel's own size
        cx, cy, rx, ry = w / 2 + focal * X / Z, h / 2 + focal * Y / Z, 3 * np.sqrt(c[0, 0]), 3 * np.sqrt(c[1, 1])
        x0, x1, y0, y1 = max(0, int(cx - rx)), min(w, int(cx + rx) + 2), max(0, int(cy - ry)), min(h, int(cy + ry) + 2)
        if x0 >= x1 or y0 >= y1:
            continue
        dx, dy, q = np.arange(x0, x1) + 0.5 - cx, (np.arange(y0, y1) + 0.5 - cy)[:, None], np.linalg.inv(c)
        a = (alpha[i] * np.exp(-0.5 * (q[0, 0] * dx * dx + 2 * q[0, 1] * dx * dy + q[1, 1] * dy * dy)))[..., None]
        part = out[y0:y1, x0:x1]
        part += a * (rgb[i] - part)
    return (np.clip(out, 0, 1) * 255).astype(np.uint8)


def middle(p, v, at, half, n=200):
    """a small picture of the face from straight ahead, `half` metres to each side of `at`, of whatever number `v` each blob has"""
    x, C, _ = p.pose(np.zeros((55, 3)))
    lo, hi = float(v.min()), float(v.max()) + 1e-6
    g = np.repeat(((v - lo) / (hi - lo))[:, None], 3, 1).astype(np.float32)
    im = picture(x, C, p.alpha, g, np.array(at) + (0, 0, 0.6), at, 2 * np.degrees(np.arctan(half / 0.6)), n, n, paper=0.0)[..., 0]
    return im / 255 * (hi - lo) + lo


def alive(p):
    """LHM's faces are masks. This gives them a mouth that opens and eyes that blink: turn the jaw (joint 22, up to 0.2 rad), and tell the shader."""
    import cv2
    ease = lambda t: (lambda u: u * u * (3 - 2 * u))(np.clip(t, 0, 1))
    h, n, half = p.J[HEAD], 240, 0.036
    front, ax, hy = p.x[:, 2] > h[2] + 0.03, np.abs(p.x[:, 0]), h[1] - 0.024
    side = lambda i: (i + 0.5 - n / 2) * 2 * half / n
    # where the lips meet: the darkest line across the middle of the mouth, as the picture has it. It may slope or curve
    light = middle(p, p.rgb @ np.array([0.3, 0.59, 0.11], np.float32), (0, hy, h[2] + 0.09), half, n)
    light = np.apply_along_axis(lambda r: np.convolve(r, np.ones(9) / 9, 'same'), 1, light)
    dark = light - np.apply_along_axis(lambda c: np.convolve(c, np.ones(41) / 41, 'same'), 0, light)
    ys, xs = hy - side(np.arange(n)), side(np.arange(n))
    dark[(ys > h[1] - 0.006) | (ys < h[1] - 0.042)] = 1e9
    c = np.abs(xs) < 0.016
    fit = np.polyfit(xs[c], ys[np.argmin(dark[:, c], 0)], 2, w=np.maximum(0.1, -dark.min(0)[c]))
    line = np.polyval(fit, np.clip(p.x[:, 0], -0.024, 0.024))
    # above that line everything belongs to the head, below it to the jaw. At the corners of the mouth the change is soft
    soft = 0.0012 + np.clip(ax - 0.0225, 0, 1) * 1.1
    jaw = ease(0.5 + (line - p.x[:, 1]) / (2 * soft))
    near = ease((0.055 - np.abs(p.x[:, 1] - line)) / 0.02) * ease((0.062 - ax) / 0.02) * front
    j = p.w[:, JAW] + (jaw - p.w[:, JAW]) * near
    rest = p.w.copy()
    rest[:, JAW] = 0
    rest *= ((1 - j) / (rest.sum(1) + 1e-9))[:, None]
    rest[:, JAW] = j
    p.w = rest
    # how far forward the lips are, at every place along them
    deep, us = middle(p, p.x[:, 2].astype(np.float32), (0, hy, h[2] + 0.09), half, n), np.linspace(-0.022, 0.022, 23)
    px = lambda v: int(round(v / (2 * half / n) + n / 2 - 0.5))
    zs = [np.median(deep[px(hy - np.polyval(fit, u)) - 9:px(hy - np.polyval(fit, u)) + 10, px(u) - 3:px(u) + 4]) for u in us]
    z = np.polyfit(us, zs, 2)
    # hands that were in a pocket took its colour: whatever on them is not like the skin of the face becomes it
    face = front & (np.abs(p.x[:, 1] - h[1] - 0.02) < 0.02) & (ax > 0.02) & (ax < 0.05) & (p.alpha > 0.4)
    tone = np.median(p.rgb[face], 0)
    hand = p.w[:, [20, 21, *range(25, 55)]].sum(1) > 0.6
    off = np.abs(p.rgb / (p.rgb.sum(1, keepdims=True) + 1e-6) - tone / tone.sum()).sum(1)
    wrong = np.clip((off - 0.10) / 0.10, 0, 1)[:, None] * hand[:, None]
    p.rgb = (p.rgb * (1 - wrong) + np.clip(tone * 0.92, 0, 1) * wrong).astype(np.float32)
    # what lies behind the lips was never seen; it turns into the inside of the mouth
    behind = np.polyval(z, np.clip(p.x[:, 0], -0.022, 0.022)) - p.x[:, 2]
    p.part[((ax / 0.0175) ** 2 + ((p.x[:, 1] - line + 0.002) / 0.0115) ** 2 < 1) & (behind > 0.0045) & (behind < 0.05)] = 1
    add = []
    for u in np.linspace(-0.0165, 0.0165, 12):
        r = np.sqrt(max(0.05, 1 - (u / 0.019) ** 2))
        for v in np.linspace(-0.012 * r, 0.007 * r, 7):
            add.append(((u, np.polyval(fit, u) + v, np.polyval(z, u) - 0.0105), (0.0026, 0.0026, 0.002), (0.12, 0.04, 0.035), np.clip(0.5 - v / 0.018, 0, 1)))
    for u in np.linspace(-0.0115, 0.0115, 8):  # upper teeth
        add.append(((u, np.polyval(fit, u) + 0.0024, np.polyval(z, u) - 0.0072), (0.0014, 0.0021, 0.001), (0.60, 0.54, 0.46), 0.0))
    k, w = len(add), np.zeros((len(add), 55))
    w[:, JAW] = [a[3] for a in add]
    w[:, HEAD] = 1 - w[:, JAW]
    # the eyes: whatever is within them takes the colour of the skin above when he blinks
    lids = []
    for e in EYES:
        ex, ey, _ = p.J[e]
        # nobody's eyes are quite where the average body has them: the darkest spot near there is one
        im, off = middle(p, p.rgb @ np.array([0.3, 0.59, 0.11], np.float32), (ex, ey, h[2] + 0.08), 0.02, 120), (np.arange(120) - 59.5) / 30
        im = cv2.GaussianBlur(im, (0, 0), 6) - cv2.GaussianBlur(im, (0, 0), 24) + 0.06 * (off[None] ** 2 + off[:, None] ** 2) + 9.0 * (off < -0.7)[:, None]
        row, col = np.unravel_index(np.argmin(im), im.shape)
        ex, ey = ex + (col - 59.5) / 3000, ey - (row - 59.5) / 3000
        d = ((p.x[:, 0] - ex) / 0.0165) ** 2 + ((p.x[:, 1] - ey - 0.0015) / 0.0085) ** 2
        p.part[(d < 1) & front] = 3
        above = (np.abs(p.x[:, 0] - ex) < 0.012) & (np.abs(p.x[:, 1] - ey - 0.0125) < 0.003) & front & (p.alpha > 0.4)
        lids.append(np.median(p.rgb[above], 0) if above.sum() > 2 else p.lid)
    p.lid = [round(float(v), 3) for v in np.mean(lids, 0)]
    p.x, p.scale = np.concatenate([p.x, [a[0] for a in add]]), np.concatenate([p.scale, [a[1] for a in add]])
    p.rgb, p.alpha = np.concatenate([p.rgb, np.array([a[2] for a in add], np.float32)]), np.concatenate([p.alpha, np.full(k, 0.96)])
    p.R, p.w = np.concatenate([p.R, np.repeat(np.eye(3)[None], k, 0)]), np.concatenate([p.w, w])
    p.expr, p.part = np.concatenate([p.expr, np.zeros((k, 3, p.expr.shape[2]), p.expr.dtype)]), np.concatenate([p.part, np.full(k, 2, np.uint8)])
    log(f'lips {1000 * (np.polyval(fit, 0) - h[1]):.0f} mm from the head joint, {int((p.part == 1).sum())} blobs behind them, {int((p.part == 3).sum())} in the eyes, lids {p.lid}')
    return p


def look(out):
    from PIL import Image
    p, turns = alive(Person(out / 'person.npz')), np.zeros((55, 3))
    turns[16], turns[17], turns[18], turns[19] = (0, 0, -1.15), (0, 0, 1.15), (0, -0.25, 0), (0, 0.25, 0)  # arms down
    x, C, P = p.pose(turns)
    mid, face = (0, -0.35, 0), P[HEAD] + (0, 0.07, 0.04)
    views = [((0, -0.3, 3.4), mid, 34), ((2.5, -0.3, 2.3), mid, 34), ((0, -0.3, -3.4), mid, 34), (face + (0.12, 0.02, 0.95), face, 26)]
    shut = np.where(p.part == 2, 0, p.alpha)
    all_ = [picture(x, C, shut, p.rgb, e, a, f, 420, 630) for e, a, f in views]
    turns[JAW] = (0.13, 0, 0)  # and saying something, with his eyes closed
    x, C, P = p.pose(turns)
    rgb = np.where((p.part == 1)[:, None], (0.12, 0.04, 0.035), np.where((p.part == 3)[:, None], p.lid, p.rgb)).astype(np.float32)
    Image.fromarray(np.hstack([*all_, picture(x, C, p.alpha, rgb, *views[3], 420, 630)])).save(out / 'look.png')
    log('look at', out / 'look.png')


def facing(p):
    """which way every blob's surface looks, so that lamps can light it: the body underneath, plus the blob's own thin side for the folds in clothes"""
    from scipy.spatial import cKDTree
    v, f = p.body, p.faces
    flat, n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), np.zeros_like(v)
    for k in range(3):
        np.add.at(n, f[:, k], flat)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    # eyeballs and the inside of the mouth look the wrong way: on the head, only what points away from its middle counts
    out = v - (p.J[HEAD] + (0, 0.075, 0.02))
    far = np.linalg.norm(out, axis=1)
    good = (far > 0.19) | ((n * out).sum(1) / (far + 1e-9) > 0.45)
    d, i = cKDTree(v[good]).query(p.x, k=48)
    base = (n[good][i] / (d + 0.015)[..., None]).sum(1)
    base /= np.linalg.norm(base, axis=1, keepdims=True) + 1e-9
    thin = p.R[np.arange(len(p.x)), :, np.argmin(p.scale, 1)]
    thin = thin * np.sign((thin * base).sum(1, keepdims=True) + 1e-9)
    thin = thin[cKDTree(p.x).query(p.x, k=16)[1]].mean(1)
    skin = np.clip(p.w[:, [NECK, HEAD, JAW, *EYES]].sum(1), 0, 1)[:, None]
    n = base + 0.55 * (1 - skin) * thin
    return n / np.linalg.norm(n, axis=1, keepdims=True)


def pack(out, moves=None):
    """gzip of plain columns, one byte plane after another; the .json says which.  Read by unpack() in demo/src/splats.js"""
    p, half = alive(Person(out / 'person.npz')), lambda a: np.asarray(a).astype(np.float16).view(np.uint16)
    M = p.R * p.scale[:, None, :]
    C = M @ M.transpose(0, 2, 1)
    keep = np.where((p.alpha > 0.02) & (np.linalg.norm(p.x, axis=1) < 2))[0]
    # neighbours next to each other in the file: packs smaller
    q, code = ((np.clip(p.x[keep], -1.2, 1.2) + 1.2) / 2.4 * 1023).astype(np.int64), np.zeros(len(keep), np.int64)
    for b in range(10):
        for j in range(3):
            code |= ((q[:, j] >> b) & 1) << (3 * b + j)
    o = keep[np.argsort(code, kind='stable')]
    top = np.argsort(-p.w, 1)[:, :4]
    share = np.take_along_axis(p.w, top, 1)
    share = np.floor(share / share.sum(1, keepdims=True) * 255 + 0.5).astype(int)
    share[:, 0] += 255 - share.sum(1)
    L = np.linalg.cholesky(C[o] + np.eye(3)[None] * 1e-9)
    byte = lambda a: np.round(a * 255).astype(np.uint8)
    columns = [('pos', np.round((p.x[o] / 1.5 * 0.5 + 0.5) * 65535).clip(0, 65535).astype(np.uint16)),
               ('chol', half(np.stack([L[:, 0, 0], L[:, 1, 0], L[:, 1, 1], L[:, 2, 0], L[:, 2, 1], L[:, 2, 2]], 1))),
               ('a', byte(p.alpha[o])), ('c0', byte(p.rgb[o])), ('bi', top[o].astype(np.uint8)), ('bw', share[o].astype(np.uint8)),
               ('nor', np.round(facing(p)[o].clip(-1, 1) * 127).astype(np.int8).view(np.uint8)), ('part', p.part[o])]
    raw, layout = b'', []
    for name, a in columns:
        a = a.reshape(len(a), -1)
        for v in a.T:
            if v.dtype == np.uint16:
                v = np.diff(v, prepend=np.uint16(0)).astype(np.uint16) if name == 'pos' else v
                raw += (v & 255).astype(np.uint8).tobytes() + (v >> 8).astype(np.uint8).tobytes()
            else:
                raw += v.tobytes()
        layout.append([name, a.shape[1], 2 if a.dtype == np.uint16 else 1, int(name == 'pos')])
    clips, blob, at = {}, [], 0
    for k, m in (json.loads(Path(moves).read_text()) if moves else {}).items():  # rotations, 30 a second, as differences
        q = np.array(m['q'], np.float32).reshape(m['n'], 55, 4)
        sign = np.sign((q[1:] * q[:-1]).sum(-1))
        sign[sign == 0] = 1
        q[1:] *= np.cumprod(sign, 0)[..., None]
        q = np.round(q * 32767).clip(-32767, 32767).astype(np.int16)
        d = np.diff(q, axis=0, prepend=np.zeros((1, 55, 4), np.int16)).astype(np.int16).view(np.uint16).transpose(1, 2, 0).reshape(-1)
        blob.append(np.concatenate([(d & 255).astype(np.uint8), (d >> 8).astype(np.uint8)]))
        clips[k] = dict(n=m['n'], at=at, speed=m['speed'], hip=m['hip'], h=[round(v, 4) for i in range(m['n']) for v in m['h'][i * 6:i * 6 + 3]])
        at += len(blob[-1])
    person = gzip.compress(raw, 9)
    data = gzip.compress(raw + b''.join(b.tobytes() for b in blob), 9)
    sole = float(np.percentile(p.x[p.w[:, FEET].sum(1) > 0.6, 1], 1))
    (out / 'man.bin').write_bytes(data)
    (out / 'man.json').write_text(json.dumps(dict(n=len(o), layout=layout, box=1.5, moves=len(raw), clips=clips, J=np.round(p.J, 5).ravel().tolist(), parents=p.parents, sole=round(sole, 4), lid=p.lid)))
    log(f'{len(o)} blobs, {len(person) / 1e6:.2f} MB; with {len(clips)} movements {len(data) / 1e6:.2f} MB  ->  {out / "man.bin"}')


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    step, rest = sys.argv[1], sys.argv[2:]
    photo = rest.pop(0) if step in ('all', 'cut') else None
    out = OUT / rest[0]
    out.mkdir(parents=True, exist_ok=True)
    if step == 'all':  # each step in a process of its own, so that 8 GB of memory are enough
        for s in (['cut', photo], ['body'], ['head'], ['make'], ['look'], ['pack']):
            subprocess.check_call([sys.executable, __file__, *s, *rest[:1], *(rest[1:] if s == ['pack'] else [])])
    elif step == 'cut':
        cut(photo, out)
    elif step == 'pack':
        pack(out, *rest[1:])
    else:
        {'body': body, 'head': head, 'make': make, 'look': look}[step](out)


if __name__ == '__main__':
    main()
