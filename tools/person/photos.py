"""The photographs. A picture of the body is drawn from several sides as a guide, and an image model turns it into photographs of a real person who
stands exactly there. Codex makes them if it is installed; any other image generator will do: put its picture where the message says."""
import ctypes
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from adults import Missing, sent
from ask import ABOVE
from body import Camera, unit

try:
    import fcntl
except ImportError:  # Windows: there nobody waits for anybody
    fcntl = None

AREA = 1.57e6  # pixels an image model gives us at most
FINGERS = ('Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')


class Spoilt(Exception):
    """a photograph that cannot be used"""


# ---------------------------------------------------------------- from where

class Sheet:
    """Several cameras whose pictures lie side by side in one."""

    def __init__(self, name, cameras, names, columns, only=None):
        self.name, self.cameras, self.names, self.columns, self.only = name, cameras, names, columns, only

    def join(self, pictures):
        rows = [np.hstack(pictures[i:i + self.columns]) for i in range(0, len(pictures), self.columns)]
        return np.vstack(rows)

    def cut(self, picture, boxes=None, person=None):
        """the fields of a finished picture, each as large as its camera says.
        boxes: where the figure is in each field of the guide (x0, y0, x1, y1); person: how much of each pixel of the picture is somebody. With both the figures
        are looked for, because an image model likes to move them closer together."""
        cs, k = self.cameras, self.columns
        w, h = sum(c.w for c in cs[:k]), sum(cs[i].h for i in range(0, len(cs), k))
        H, W = picture.shape[:2]
        if boxes is not None and person is not None and k == len(cs):
            n, label, stats, _ = cv2.connectedComponentsWithStats((person > 0.5).astype(np.uint8))
            big = [i for i in range(1, n) if stats[i, 3] > 0.5 * H]
            if len(big) == len(cs):
                big.sort(key=lambda i: stats[i, 0])
                size = np.median([stats[i, 3] / (b[3] - b[1]) for i, b in zip(big, boxes)])  # the picture's pixels for one of the guide's
                out = []
                for i, b, c in zip(big, boxes, cs):
                    x, y, bw, bh = stats[i, :4]
                    M = np.array([[size, 0, x + bw / 2 - size * (b[0] + b[2]) / 2], [0, size, y + bh - size * b[3]]])  # the soles stay where they are
                    alone = np.where((label == i)[..., None] | ~np.isin(label, big)[..., None], picture, np.median(picture[:20], (0, 1)).astype(np.uint8))
                    out.append(cv2.warpAffine(alone, M, (c.w, c.h), flags=cv2.WARP_INVERSE_MAP | (cv2.INTER_CUBIC if size < 1.3 else cv2.INTER_AREA), borderMode=cv2.BORDER_REPLICATE))
                return out
        if abs((W / H) / (w / h) - 1) > 0.04:
            raise Spoilt(f'the picture is {W} x {H}, its guide has the proportions {w} x {h}, and there are not {len(cs)} figures side by side in it')
        picture = cv2.resize(picture, (w, h), interpolation=cv2.INTER_CUBIC if W < w else cv2.INTER_AREA)
        out, x, y = [], 0, 0
        for i, c in enumerate(cs):
            out.append(picture[y:y + c.h, x:x + c.w])
            x += c.w
            if (i + 1) % k == 0:
                x, y = 0, y + c.h
        return out


def _span(s, turn, up=(0, 1, 0)):
    """how far the body reaches left and right of its middle, seen from there"""
    c = Camera(turn, 100, 100, 100, middle=(0, 0.9, 0), up=up)
    v = (s.X - [0, 0.9, 0]) @ c.R.T
    return v[:, 0].min(), v[:, 0].max()


def body_sheet(s, name, turns, names):
    """the whole figure from four sides, in a row"""
    lo, hi = s.X[:, 1].min(), s.X[:, 1].max()
    tall = (hi - lo) + 0.13
    wide = [max(-a, b) * 2 + 0.13 for a, b in (_span(s, t) for t in turns)]
    scale = np.sqrt(AREA / (tall * sum(wide)))
    even = lambda v: int(round(v * scale / 2)) * 2
    return Sheet(name, [Camera(t, even(w), even(tall), scale, middle=(0, (lo + hi) / 2, 0)) for t, w in zip(turns, wide)], names, len(turns))


def lifted(folder, above=58):
    """from how many degrees above the sixth field of the head shows it: `above` for a new photograph, else as the one that is there was taken"""
    note, asked = folder / 'lift.txt', folder / 'ask.txt'
    if (folder / 'photo.png').exists():
        return float(note.read_text()) if note.exists() else 42 if asked.exists() and ABOVE in asked.read_text() else 0
    folder.mkdir(parents=True, exist_ok=True)
    note.write_text(str(above))
    return above


def head_sheet(s, above):
    """the head from five sides and from behind and above, so that one photo sees the crown"""
    b = s.body
    part = np.array(s.names)[s.V['part']]
    P = s.points()[np.isin(part, ('head', 'hair', 'glasses', 'eyes'))]
    neck = s.joints[b.J['neck']]
    P = P[P[:, 1] > neck[1] - 0.12]
    lo, hi = np.maximum(P.min(0), neck - [1, 0.02, 1]), P.max(0)
    size = max((hi - lo).max() * 1.2, 0.36)
    mid = (lo + hi) / 2
    mid[0] = 0
    turns = ((0, 0), (45, 0), (90, 0), (315, 0), (270, 0), (180, above))
    return Sheet('head', [Camera(t, 512, 512, 512 / size, middle=mid, lift=l) for t, l in turns], ('head front', 'head half left', 'head left', 'head half right', 'head right', 'head back'), 3)


def _hand(s, side):
    """how far each vertex lies up the arm from the wrist, how much it belongs to that hand and that forearm, and which way the arm goes"""
    J, P = s.body.J, s.joints
    up = unit(P[J[side + 'LowerArm']] - P[J[side + 'Hand']])
    fingers = [k for n, k in J.items() if n.startswith(side) and any(t in n for t in FINGERS)]
    return (s.points() - P[J[side + 'Hand']]) @ up, (np.isin(s.V['J'], fingers) * s.V['W']).sum(1), ((s.V['J'] == J[side + 'LowerArm']) * s.V['W']).sum(1), up


def hand_only(s, side):
    """the triangles of one hand and the end of its sleeve"""
    along, hand, arm, _ = _hand(s, side)
    return ((along < 0.085) & (hand + arm > 0.5))[s.I].all(1)


def hand_sheet(s):
    """the left hand from six sides, hanging down, alone"""
    along, hand, _, up = _hand(s, 'left')
    size = (0.062 - along[hand > 0.5].min()) * 1.12
    mid = s.joints[s.body.J['leftHand']] + up * (0.062 - size / 2)
    turns = (0, 45, 90, 315, 270, 180)
    names = ('thumb side', 'half back of the hand', 'back of the hand', 'half palm', 'palm', 'little finger side')
    return Sheet('hand', [Camera(t, 512, 512, 512 / size, middle=mid, up=up) for t in turns], names, 3, hand_only(s, 'left'))


# ---------------------------------------------------------------- asking

TURN = Path(os.environ.get('GECAM_TURN', Path.home() / '.cache' / 'gecam-person.lock'))  # another name: another one beside it, for machines with room for two
_turn = None


def alive(process):
    try:
        os.kill(process, 0)
    except ProcessLookupError:
        return False
    except PermissionError:  # somebody else's
        pass
    return True


def take(log=print):
    """One person at a time on the processor, from the first photograph on; the next one may be with Codex meanwhile. Who came first is served first."""
    global _turn
    if not fcntl:
        return
    line = TURN.with_suffix('.line')
    line.mkdir(parents=True, exist_ok=True)
    mine = line / f'{time.time_ns()}-{os.getpid()}'
    mine.touch()
    told = False
    try:
        while True:
            ahead = [f for f in line.iterdir() if f.name < mine.name]
            for f in ahead:
                if not alive(int(f.name.split('-')[1])):  # whoever stood there is gone
                    f.unlink(missing_ok=True)
            if not ahead:
                _turn = open(TURN, 'w')
                try:
                    fcntl.flock(_turn, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    return
                except BlockingIOError:
                    _turn.close()
            if not told:  # those in line, and the one who has the processor
                n = len(ahead) + 1
                told = log(f'  (waiting: {n} other{"s" if n > 1 else ""} before this one on the processor of this machine, each some minutes; it goes on by itself)') or True
            time.sleep(1)
    finally:
        mine.unlink(missing_ok=True)


def give():
    """lets the next one have the processor, and gives back the memory that is free"""
    global _turn
    if _turn:
        _turn.close()
        _turn = None
    try:
        ctypes.CDLL('libc.so.6').malloc_trim(0)
    except OSError:
        pass


def photograph(folder, text, guide, others=(), log=print, tries=2):
    """text and the picture that guide() draws into `folder`, the finished photo.png back as bytes, h x w x 3. A photo that is already there is taken as it is."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    photo = folder / 'photo.png'
    if not photo.exists():
        text = sent(text)  # only grown-ups
        Image.fromarray(guide()).save(folder / 'guide.png')
        files = ['guide.png']
        for k, o in enumerate(others):
            shutil.copyfile(o, folder / f'before{k + 1}.png')
            files.append(f'before{k + 1}.png')
        (folder / 'ask.txt').write_text(text)
        by_hand = f'''Or make the picture with any image generator: the request is {folder / "ask.txt"}, the pictures to attach are {", ".join(str(folder / f) for f in files)}. Save what comes back as {photo} and run the same command again: it goes on from there.'''
        if not shutil.which('codex'):
            raise Missing(f'Codex is not installed, and it takes the photographs (https://github.com/openai/codex, then `codex login`). {by_hand}')
        give()
        for k in range(tries):
            t = time.time()
            lock = Path.home() / '.cache' / 'gecam-codex.lock'  # two at once spoil each other's login
            lock.parent.mkdir(exist_ok=True)
            with open(lock, 'w') as l:
                if fcntl:
                    fcntl.flock(l, fcntl.LOCK_EX)
                cmd = ['codex', 'exec', '--skip-git-repo-check', '-s', 'workspace-write', '--ephemeral', '-C', str(folder.resolve())]
                for f in files:
                    cmd += ['-i', f]
                try:
                    r = subprocess.run([*cmd, '-'], input=text, text=True, capture_output=True, cwd=folder, timeout=900)
                    said = r.stdout + r.stderr
                except subprocess.TimeoutExpired as e:
                    said = f'no answer after 15 minutes\n{e.stdout or ""}'
            (folder / 'log.txt').write_text(said)
            if photo.exists():
                log(f'  photographed in {time.time() - t:.0f} s: {photo}')
                break
            log(f'  no picture came back ({said.strip().splitlines()[-1][:200] if said.strip() else "no word from Codex"})')
        else:
            why = 'Codex wants a new login: `codex login`.' if re.search(r'log ?in|401|unauthori', said, re.I) else 'Codex may have reached its limit of pictures; its last words are in ' + str(folder / 'log.txt') + '.'
            raise Missing(f'Codex gave no picture. {why} {by_hand}')
    if _turn is None:
        take(log)
    return np.asarray(Image.open(photo).convert('RGB'))
