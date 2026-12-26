"""The photographs. A picture of the body is drawn from several sides as a guide, and an image model turns it into photographs of a real person who
stands exactly there. Codex makes them if it is installed; any other image generator will do: put its picture where the message says."""
import ctypes
import fcntl
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from body import Camera, unit

AREA = 1.57e6  # pixels an image model gives us at most
FINGERS = ('Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')


class Missing(Exception):
    """something is not there that only the person at the keyboard can bring"""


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


ABOVE = 'from behind and above'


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


# ---------------------------------------------------------------- what is asked for

SNAP = '''Amateur snapshot photos, 1991, disposable camera, muted colours, flat overcast daylight that comes from everywhere: no sun, no flash, no hard shadows, no bright and no dark side.'''
END = '''Nothing may look rendered, smooth, painted, retouched, posed or like a game or an advertisement. No brand marks, no logos, no lettering that is not in the guide; the back pockets of jeans are plain, without a line stitched across them.'''
SAVE = '''Use your image generation tool once, {how}. Then save the resulting picture, unchanged and at its full original resolution, as photo.png in the current folder. Do nothing else; answer with its pixel size only.'''


FOLDS = '''half a size too large, and they hang with weight. Broad soft folds, two to five centimetres wide and deep enough to be seen from ten metres away, run across the chest and the back, from the armpits down and across the belly; the sleeves are bunched at the elbows and above the wrists, the top sags over the belt, the trousers are pulled sideways at the hips and stacked above the shoes. Seams pucker, the collar does not lie flat, the hem is not straight. The outline of the clothes is uneven, nowhere smooth, tight or round like a balloon'''
CLOTHES = {'suit': f'worn all day and sat in for hours, {FOLDS}.', 'uniform': f'worn through a long shift and washed many times, {FOLDS}.'}
WORN = f'slept in, washed out, with faded and slightly stained places, {FOLDS}.'


def ask_sides(who, dressed, wear='civil'):
    same = 'The same clothes with the same pattern at the same places' if dressed else 'The clothes are those of the description, not those of the guide; their hems, collar, belt and cuffs may lie elsewhere, but the body in them has the size, build and pose of the guide'
    return f'''{SAVE.format(how='with the attached picture as the reference to edit')}

The attached picture is a crude computer model of one person seen from four sides (front, the person's left side, back, right side). It is a guide for pose, framing, build{' and clothing' if dressed else ''}. Turn each of the four views into a REAL PHOTOGRAPH of a real, ordinary, invented person (nobody famous, no likeness of any existing person): {who}

Exactly the same person in all four, photographed from exactly these four sides at the same moment, standing in exactly the same place, pose, size and framing as in the guide: top of the head, chin, shoulders, elbows, hands, every finger, waist, knees and soles at the same pixels, so that each photo could be laid over its guide. {same}, the same creases, the same light in all four.

{SNAP} Plain pale grey wall and pale grey floor.

A tired, ordinary, clean face, not handsome, with pores and uneven skin, but without anything that catches the eye: no moles, spots, pimples, scratches, freckles or dirt; eyes open, looking straight ahead, mouth closed; real hair of single strands. Hands open and relaxed as in the guide, all fingers visible and apart.

What matters most is the cloth, for it decides whether anybody believes the picture. The clothes are real ones, {CLOTHES.get(wear, WORN)}

{END}

Landscape format with the proportions of the guide, the four views side by side at the same places as in the guide, no borders, no text, the highest resolution and quality the tool offers.
'''


def ask_corners(who):
    return f'''{SAVE.format(how='with the first attached picture as the picture to edit and the second as reference')}

The second attached picture shows four real snapshots of one invented person: {who} The first attached picture is a computer reconstruction made from those snapshots, seen from the four diagonal directions. Most of it is right, but some zones are smeared, blurred, grey or have a wrong pattern, because no snapshot showed them: the sides of the trunk under the arms, the insides of the arms and legs, the palms, the inner sides of the shoes, the ears and the sides of hair and headgear.

Turn each of the four views of the first picture into the REAL PHOTOGRAPH that a camera would have taken from there at the same moment: the same person, face, hair, clothes, creases and pattern as in the snapshots. Keep everything that is sharp exactly as it is and exactly where it is: outline, pose, every finger, every line of a pattern, every pocket, seam and crease at the same pixels, so that the photo could be laid over the reconstruction. Replace every smeared or blurred zone by what real cloth, skin, hair and leather look like there, with the pattern and the creases running on across it without a break.

{SNAP} The same plain pale grey wall and pale grey floor as in the snapshots.

{END}

Landscape format with the proportions of the first picture, the four views side by side at the same places as there, no borders, no text, the highest resolution and quality the tool offers.
'''


def ask_head(who):
    return f'''{SAVE.format(how='with the first attached picture as the picture to edit and the second as reference')}

The second attached picture shows four real snapshots of one invented person: {who} The first attached picture is a computer reconstruction of the head made from those snapshots, blurred because it is enlarged, seen from six sides: top row front, half left, left; bottom row half right, right, and {ABOVE}, where the camera looks down on the crown.

Turn each of the six fields into the REAL CLOSE-UP PHOTOGRAPH that a camera would have taken from there at the same moment: exactly the same person, one and the same face in all six fields, same hair, headgear and collar. Keep everything at the same pixels as in the reconstruction, so that each photo could be laid over it: outline of the head, face, nose, ear and neck, eyes, eyebrows, nostrils, line of the lips, edge of hair, beard and headgear, collar, buttons, lines of a pattern.

What the close-ups show: a tired, ordinary person, not handsome, slightly asymmetric; real skin with pores, faint lines, uneven colour, a little redness, but without anything that catches the eye: no moles, spots, pimples, scratches, freckles or dirt, even if the reconstruction shows some; eyes open, looking straight ahead (in the front field at the camera), mouth closed, relaxed; real hair of single strands with thin places and stray hairs at its edge; in the last field the crown with its whorl or parting, or the top of the headgear, and the shoulders below; a real ear; cloth and headgear with their real weave, fuzz and wear.

{SNAP} No catchlights from lamps. Plain pale grey wall behind, evenly lit.

{END}

Landscape format 3:2, a grid of 3 by 2 equal square fields with the same content at the same places as in the first picture, no borders, no lines between the fields, no text, the highest resolution and quality the tool offers.
'''


def ask_hand(who):
    return f'''{SAVE.format(how='with the first attached picture as the picture to edit and the second as reference')}

The second attached picture shows four real snapshots of one invented person: {who} The first attached picture is a rough computer reconstruction of this person's left hand with the end of the sleeve or forearm, hanging down, seen from six sides: top row thumb side, half back of the hand, back of the hand; bottom row half palm, palm, little finger side.

Turn each of the six fields into the REAL CLOSE-UP PHOTOGRAPH that a camera would have taken from there: one and the same real left hand in all six fields, in exactly the same pose. Keep everything at the same pixels as in the reconstruction, so that each photo could be laid over it: outline, every finger, its length, bend and tip, the thumb, the wrist, the edge of the sleeve and its pattern.

An ordinary hand of this person's age and work: real skin with fine lines, knuckle creases, veins, short natural fingernails, slightly red knuckles and fingertips, a lighter palm with its lines, no wounds, spots or dirt, no rings; the same skin colour as in the snapshots. All five fingers complete. If the snapshots show gloves, the same gloves with their seams and wear.

{SNAP} The palm is as bright as the back of the hand. Plain pale grey wall behind it, evenly lit.

{END}

Landscape format 3:2, a grid of 3 by 2 equal square fields with the same content at the same places as in the first picture, no borders, no lines between the fields, no text, the highest resolution and quality the tool offers.
'''


# ---------------------------------------------------------------- asking

TURN = Path.home() / '.cache' / 'gecam-person.lock'
_turn = None


def take(log=print):
    """One person at a time on the processor, from the first photograph on; the next one may be with Codex meanwhile. Who came first is served first."""
    global _turn
    line = TURN.with_suffix('.line')
    line.mkdir(parents=True, exist_ok=True)
    mine = line / f'{time.time_ns()}-{os.getpid()}'
    mine.touch()
    told = False
    try:
        while True:
            ahead = [f for f in line.iterdir() if f.name < mine.name]
            for f in ahead:
                if not Path(f'/proc/{f.name.split("-")[1]}').exists() and Path('/proc').exists():  # whoever stood there is gone
                    f.unlink(missing_ok=True)
            if not ahead:
                _turn = open(TURN, 'w')
                try:
                    fcntl.flock(_turn, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    return
                except BlockingIOError:
                    _turn.close()
            if not told:
                told = log('  (waiting: somebody else is just being made on this machine)') or True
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
    """guide and text into `folder`, the finished photo.png back as bytes, h x w x 3. A photo that is already there is taken as it is."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    photo = folder / 'photo.png'
    if not photo.exists():
        Image.fromarray(guide).save(folder / 'guide.png')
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
