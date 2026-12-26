"""Finds eyes, lips, nose and chin in a picture of a face, drawn or photographed: 478 places, the same ones in every face.

The network is MediaPipe's face landmarker (Google, Apache licence 2.0), a small file that runs on the processor in a few milliseconds."""
import zipfile

import cv2
import numpy as np

_net = None
# places that mean something for our skeleton: the rims of the eyes, the lips, brows, nose, outline
LIPS_OUT = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
LIPS_IN = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]
EYE_R = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246]
EYE_L = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466]
IRIS_R, IRIS_L = [468, 469, 470, 471, 472], [473, 474, 475, 476, 477]
BROWS = [70, 63, 105, 66, 107, 46, 53, 52, 65, 55, 300, 293, 334, 296, 336, 276, 283, 282, 295, 285]
NOSE = [1, 2, 4, 5, 6, 19, 94, 97, 98, 115, 129, 164, 168, 195, 197, 220, 326, 327, 344, 358, 440, 48, 278, 64, 294]


def net(path):
    global _net
    if _net is None:
        from ai_edge_litert.interpreter import Interpreter
        with zipfile.ZipFile(path) as z:
            _net = Interpreter(model_content=z.read('face_landmarks_detector.tflite'), num_threads=4)
        _net.allocate_tensors()
    return _net


def find(path, rgb, middle, side, rounds=3):
    """rgb: a picture, bytes; middle, side: roughly where the face is and how wide a square round it (pixels)
    ->  478 x 2 places in pixels (0 = left edge of the first), how sure it is that this is a face (0..1)"""
    n = net(path)
    cx, cy = middle
    for _ in range(rounds):
        k = 256 / side
        M = np.array([[k, 0, 128 - k * cx], [0, k, 128 - k * cy]])
        im = cv2.warpAffine(rgb, M, (256, 256), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        n.set_tensor(n.get_input_details()[0]['index'], im[None].astype(np.float32) / 255)
        n.invoke()
        out = [n.get_tensor(d['index']) for d in n.get_output_details()]
        p = next(o for o in out if o.size == 1434).reshape(478, 3)[:, :2]
        sure = max(float(o.ravel()[0]) for o in out if o.size == 1)
        p = (p - [M[0, 2], M[1, 2]]) / k
        lo, hi = p[:468].min(0), p[:468].max(0)
        (cx, cy), side = (lo + hi) / 2, (hi - lo).max() * 1.5
    return p, (1 / (1 + np.exp(-sure)) if sure > 1 or sure < 0 else sure)


class Marks:
    """The places of a face on the body's own mesh, and where a photo has them. Both are found by the same network, in a drawing of the library's
    body and in the photo from the same side, so that what the network gets wrong it gets wrong twice."""

    def __init__(self, path, s, log=print):
        self.path, self.s, self.log = path, s, log
        self.first = s.X.copy()  # as the library has it: that is what the drawings show
        b = s.body
        self.head = s.joints[b.J['head']]
        self.rows = []  # view, three places of the mesh, where between them, where in the photo, trust in millimetres
        self.known = {}
        self.weight = np.zeros(len(s.X))

    def _square(self, c):
        a = np.radians(c.turn)
        x, y = c((self.head + [0.05 * np.sin(a), 0.075, 0.05 * np.cos(a)])[None])[0, :2]
        return (x, y), 0.26 * c.f / c.far

    def _drawing(self, turn):
        """the library's face from that side: which bit of the mesh each place lies on"""
        if turn not in self.known:
            from body import Camera, drawn, unit
            s = self.s
            c = Camera(turn, 700, 700, 2300, middle=self.head + [0, 0.075, 0.03])
            im = drawn(s, c, X=self.first, fine=1)[0]
            p, sure = find(self.path, im, *self._square(c))
            self.known[turn] = None
            if sure > 0.6:
                skin = np.isin(s.V['part'][s.I[:, 0]], [k for k, n in enumerate(s.names) if n == 'head'])
                face, bary, _ = s.seen(c, self.first, skin)
                x, y = np.clip(np.round(p - 0.5).astype(int), 0, 699).T
                f, w = face[y, x], bary[y, x]
                ok = f >= 0
                # the rims of the eyes lie beside a hole: the nearest skin will do
                yy, xx = np.nonzero(face >= 0)
                from scipy.spatial import cKDTree
                d, i = cKDTree(np.stack([xx, yy], 1)).query(p - 0.5)
                near = ~ok & (d < 12)
                f[near], w[near] = face[yy[i[near]], xx[i[near]]], bary[yy[i[near]], xx[i[near]]]
                ok |= near
                t = s.place[s.I[np.maximum(f, 0)]]
                n = unit((s.normals(self.first)[t] * w[..., None]).sum(1))
                look = -(n @ c.R[2])
                self.known[turn] = (t, w, ok & (look > 0.35))
        return self.known[turn]

    def add(self, view):
        """reads the face in a photo. Says whether there is one"""
        c = view.c
        turn = (c.turn + 180) % 360 - 180
        if abs(turn) > 60:
            return False
        d = self._drawing(c.turn)
        if d is None:
            return False
        (x, y), side = self._square(c)
        p, sure = find(self.path, (np.clip(view.rgb, 0, 1) * 255).astype(np.uint8), (x, y), side)
        if sure < 0.6:
            self.log(f'   no face found in "{view.name}"')
            return False
        t, w, ok = d
        fine = np.full(478, 1.8)
        fine[[*LIPS_IN, *EYE_L, *EYE_R]] = 0.7
        fine[[*LIPS_OUT, *NOSE]] = 1.0
        ok = ok.copy()
        ok[468:] = False
        coarse = max(1.0, 5.0 / view.per)  # small pictures are read less exactly
        i = np.nonzero(ok)[0]
        self.rows = [r for r in self.rows if r[0] is not view]
        self.rows.append((view, t[i], w[i], p[i], fine[i] * coarse))
        from scipy.spatial import cKDTree
        at = (self.first[t[i]] * w[i][..., None]).sum(1)
        far = cKDTree(at).query(self.first)[0]
        head = np.zeros(len(self.first), bool)
        head[self.s.place[np.isin(self.s.V['part'], [k for k, n in enumerate(self.s.names) if n in ('head', 'eyes')])]] = True
        self.weight = np.maximum(self.weight, np.clip(1.6 - far / 0.012, 0, 1) * head)
        return True
