"""What every mage is made of: painting, sculpting, the shared parts of the figure, and the writer for the game's models.

A mage is one file in art/cast/. Build with art/build.py.
Space is the game's: y up, the mage faces +z, left is +x, metres. Bones are those of src/scene/mage.ts.
"""
import json
import math
import os
import struct

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

PI = math.pi
HIPS, CHEST, HEAD, ARM, FOREARM, THIGH, SHIN, FOOT, HAND, STAFF, CRYSTAL, EYES = 0, 1, 2, 3, 5, 7, 9, 11, 13, 14, 15, 16
HEAD_Y, EYE_Y, CRYSTAL_Y = 1.52, 0.158, 1.0
ATLAS, OVERSAMPLE = 512, 4
LOG = None  # set by build.py


def log(text):
    with open(LOG, 'a', encoding='utf8') as f:
        f.write(f'{text}\n')


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, at, width):
    return np.exp(-((x - at) / width) ** 2)


def lerp(a, b, t):
    return a + (b - a) * t


def rgb(code):
    return np.array([code >> 16 & 255, code >> 8 & 255, code & 255], float) / 255


def mix(a, b, t):
    """Blend two colours in linear light, as the game does."""
    return lerp(rgb(a) ** 2.2, rgb(b) ** 2.2, t) ** (1 / 2.2)


def place(x, y, z, rx=0, ry=0, rz=0):
    (sx, cx), (sy, cy), (sz, cz) = [(math.sin(a), math.cos(a)) for a in (rx, ry, rz)]
    m = np.eye(4)
    m[:3, :3] = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    m[:3, 3] = x, y, z
    return m


def arm_space(s):
    y = np.array([-s * 0.64, 0.77, 0]) / math.hypot(0.64, 0.77)
    z = np.array([0, 0, -1.0])
    m = np.eye(4)
    m[:3, :3] = np.stack([np.cross(y, z), y, z], 1)
    m[:3, 3] = s * 0.165, 1.405, 0
    return m


# ---- painting: one 512 px atlas per mage. Plain parts point at a swatch, dressed parts have a region ----
# x, y, width, height in the atlas, then the size of the drawing in the units its painter uses.
REGIONS = {
    'face': (0, 16, 128, 176, 144, 192), 'torso': (128, 16, 160, 112, 192, 128), 'crown': (288, 16, 224, 176, 110, 176), 'cuff': (128, 128, 160, 56, 96, 40),
    'coat0': (0, 192, 192, 192, 176, 160), 'coat1': (192, 192, 192, 192, 176, 160), 'brim': (384, 192, 128, 56, 160, 40), 'under': (384, 248, 128, 32, 160, 32),
    'scarf': (384, 280, 128, 40, 160, 40), 'loop': (384, 320, 96, 24, 96, 48), 'lining': (480, 320, 32, 24, 64, 48), 'collar': (384, 344, 128, 40, 96, 40),
    'cape': (0, 384, 256, 72, 256, 72), 'mantle': (0, 456, 256, 56, 256, 48), 'hair': (256, 384, 64, 80, 64, 80), 'underhair': (320, 384, 48, 80, 64, 72),
    'boot': (368, 384, 64, 80, 64, 80), 'metal': (432, 384, 32, 80, 32, 80), 'shaft': (464, 384, 16, 80, 16, 80), 'book': (256, 464, 64, 48, 64, 48), 'belt': (320, 464, 128, 24, 128, 24),
}
SWATCHES = ['skin', 'shade', 'coat', 'jacket', 'trousers', 'trim', 'trimdark', 'accent', 'lining', 'leather', 'boot', 'glove', 'wood', 'ink', 'hair', 'hairdark', 'page', 'night', 'white']


class Sheet:
    """A region of the atlas, painted in its own units at 4x and averaged down."""

    def __init__(self, atlas, name, base):
        self.atlas, (self.x, self.y, self.width, self.height, self.w, self.h) = atlas, REGIONS[name]
        columns, rows = self.width * OVERSAMPLE, self.height * OVERSAMPLE
        self.X, self.Y = np.meshgrid((np.arange(columns) + 0.5) / columns * self.w, (np.arange(rows) + 0.5) / rows * self.h)
        self.pixels = np.empty((*self.X.shape, 3))
        self.pixels[:] = base

    def fill(self, mask, colour, strength=1.0):
        on_ = np.asarray(mask, float) > 0
        k = (np.asarray(mask, float) * strength)[on_][:, None]
        self.pixels[on_] = self.pixels[on_] * (1 - k) + colour * k

    def line(self, points, width):
        """Mask of a stroke through points, tapering to its ends when width is a pair (middle, end)."""
        hit = np.zeros(self.X.shape, bool)
        mid, end = width if isinstance(width, tuple) else (width, width)
        n = len(points) - 1
        for i, ((ax, ay), (bx, by)) in enumerate(zip(points, points[1:])):
            dx, dy = bx - ax, by - ay
            t = np.clip(((self.X - ax) * dx + (self.Y - ay) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
            w = lerp(end, mid, np.sin(PI * (i + t) / n) ** 0.7)
            hit |= np.hypot(self.X - ax - dx * t, self.Y - ay - dy * t) < w / 2
        return hit

    def disc(self, x, y, r):
        return np.hypot(self.X - x, self.Y - y) < r

    def ring(self, x, y, r, w):
        return abs(np.hypot(self.X - x, self.Y - y) - r) < w / 2

    def star(self, x, y, r, points, sharp=0.42, turn=0.0):
        a = np.arctan2(self.Y - y, self.X - x) + turn
        k = abs(((a / (2 * PI) * points) % 1) - 0.5) * 2
        return np.hypot(self.X - x, self.Y - y) < r * lerp(sharp, 1, k ** 1.6)

    def done(self):
        small = self.pixels.reshape(self.height, OVERSAMPLE, self.width, OVERSAMPLE, 3).mean((1, 3))
        self.atlas[self.y:self.y + self.height, self.x:self.x + self.width] = small

    def motifs(self, petals, y, size, step, colour, start=0.0):
        """A row of embroidered stars and dots."""
        fx = (self.X - start) % step - step / 2
        a, r = np.arctan2(self.Y - y, fx), np.hypot(fx, self.Y - y)
        k = abs(((a / (2 * PI) * petals) % 1) - 0.5) * 2
        self.fill(r < size * lerp(0.36, 1, k ** 2), colour)
        self.fill(np.hypot((self.X - start + step / 2) % step - step / 2, self.Y - y) < size * 0.24, colour)


def paint_clothes(look, c):
    """The usual clothes. A mage's own paint(atlas, c) goes over it, region by region."""
    points, petals = look['points'], look['petals']
    atlas = np.zeros((ATLAS, ATLAS, 3))
    for i, name in enumerate(SWATCHES):
        atlas[0:16, i * 16:i * 16 + 16] = c[name]

    # Face. The brim's shadow is painted, with the crisp curved edge an animator would give it.
    s = Sheet(atlas, 'face', c['skin'])
    x, y = (s.X / s.w - 0.5) * 0.26, (1 - s.Y / s.h) * 0.36
    s.fill(np.hypot((abs(x) - 0.056) / 0.02, (y - 0.108) / 0.009) < 1, c['blush'], 0.55)
    edge = 0.127 - 0.9 * x * x
    s.fill(y > edge, c['shade'])
    s.fill((y > edge - 0.003) & (y < edge), mix(0xd97a6a, 0x53304f, 0.15))
    s.fill(y < 0.028 + 0.25 * abs(x) ** 1.2, c['skinshade'])  # under the jaw
    px = lambda mx, my: ((mx / 0.26 + 0.5) * s.w, (1 - my / 0.36) * s.h)
    s.fill(s.line([px(0.004, 0.121), px(0.011, 0.107), px(0.002, 0.1015)], (1.7, 0.8)), c['skinshade'])
    s.fill(s.line([px(*p) for p in look['mouth']], (2.0, 0.9)), mix(0x7a2f38, 0x140f28, 0.25))
    s.fill(s.line([px(-0.007, 0.0555), px(0.007, 0.0555)], (1.3, 0.5)), c['skinshade'])
    s.done()

    # Jacket. u runs around from the back, with the front given most of the width.
    s = Sheet(atlas, 'torso', c['jacket'])
    mid = s.w / 2
    s.fill(s.Y < 6, c['skin'])
    s.fill((abs(s.X - mid) < 25 - (s.Y - 18) * 0.42) & (s.Y > 14) & (s.Y < 70), c['shirt'])
    for k in range(4):
        s.fill(s.line([(mid - 24 + k * 6, 30 + k * 12), (mid, 36 + k * 12), (mid + 24 - k * 6, 30 + k * 12)], 0.9), c['jacketdark'])
    for d in (-1, 1):
        lapel = [(mid + d * 29, 12), (mid + d * 14, 48), (mid + d * 2, 78)]
        s.fill(s.line([(px_ + d * 6, py) for px_, py in lapel], 11), c['coat'])
        s.fill(s.line(lapel, 2.6), c['trim'])
        s.fill(s.line([(px_ + d * 12, py - 1) for px_, py in lapel], 1.6), c['trim'])
        s.fill(s.line([(mid + d * 44, 20), (mid + d * 36, 60), (mid + d * 30, 118)], 1.1), c['jacketdark'])
        s.fill((abs(s.X - mid - d * 36) < 11) & (abs(s.Y - 92 + d * (s.X - mid - d * 36) * 0.15) < 1.6), c['trim'])
        s.fill(s.line([(mid + d * 80, 12), (mid + d * 74, 60), (mid + d * 78, 120)], 1.1), c['jacketdark'])
    s.fill(s.line([(mid + 2, 76), (mid + 2, 128)], 2.4), c['trim'])
    for k in range(3):
        s.fill(s.disc(mid - 7, 82 + k * 11, 3), c['trimdark'])
        s.fill(s.disc(mid - 7, 81.4 + k * 11, 2.2), c['trim'])
    s.done()

    # Hat
    s = Sheet(atlas, 'crown', c['coat'])
    s.fill(s.Y > 158, c['coatdark'], 0.6)
    for k, (sx, sy, r) in enumerate([(12, 140, 10), (46, 126, 8), (84, 142, 11), (106, 116, 8), (24, 104, 9), (66, 96, 10), (4, 74, 8), (40, 64, 9), (88, 70, 9), (20, 36, 8), (64, 38, 8)]):
        s.fill(s.star(sx, sy, r, petals, 0.26, k * 0.7), c['trim'])
    for sx, sy in [(30, 146), (64, 144), (28, 122), (84, 116), (44, 100), (8, 96), (98, 94), (22, 72), (62, 74), (46, 42), (90, 40), (36, 18)]:
        s.fill(s.disc(sx, sy, 1.7), c['trim'])
    s.done()
    s = Sheet(atlas, 'brim', c['coat'])
    s.fill(s.Y < 6.5, c['trim'])
    s.fill((s.Y > 5) & (s.Y < 6.5), c['trimdark'])
    s.motifs(petals, 14, 4.6, 16, c['trim'])
    s.fill((s.Y > 21) & (s.Y < 22), c['trim'])
    s.fill(s.Y > 34, c['coatdark'])
    s.done()
    s = Sheet(atlas, 'under', c['brimshade'])
    s.fill(s.Y < 5.5, c['trim'])
    for k in range(1, 4):
        s.fill((abs(s.Y - 5 - k * 6.5) < 0.5) & (s.X % 5 < 3), c['underline'])
    s.done()

    # Coat tails: 0 is the plain left one, 1 the bright right one. u from the front edge to the split behind, v down.
    for i in (0, 1):
        s = Sheet(atlas, f'coat{i}', c['coat'] if i == 0 else c['lining'])
        w, h = s.w, s.h
        s.fill(s.Y > h * 0.45, c['coatdark'] if i == 0 else c['accentdark'], 0.25)
        for k in range(1, 5):
            s.fill(s.line([(w * k / 5, 0), (w * (k / 5 + 0.01), h * 0.8)], 0.9), c['coatdark'] if i == 0 else c['accentdark'])
        gold, r = c['trim'], np.hypot(s.X - w, s.Y - h)
        # a rising sun, or a frost star, in the long back corner
        a = np.arctan2(h - s.Y, w - s.X)
        rays = abs(((a / (PI / 2) * points) % 1) - 0.5) * 2
        s.fill(r < 44, gold)
        s.fill(r < 40, c['accent'] if i == 0 else c['coat'])
        s.fill((r > 48) & (r < 50 + 24 * rays ** look['rays']), gold)
        s.fill(r < 28, gold)
        s.fill(r < 24, c['coat'] if i == 0 else c['lining'])
        inset = np.minimum(np.minimum(s.X, w - s.X), h - s.Y)
        s.fill((inset > 13) & (inset < 14.6), gold)
        s.fill(inset < 9.5, gold)
        s.fill((inset > 7.4) & (inset < 9.5), c['trimdark'])
        s.motifs(petals, h - 23, 5, 18, gold)
        s.done()
    s = Sheet(atlas, 'lining', c['lining'])
    s.fill(s.Y > 42, c['trimdark'])
    s.fill((s.X % 16 < 1), c['accentdark'])
    s.done()

    # Cape and mantle: u from the middle of the back round to the front edge, mirrored.
    s = Sheet(atlas, 'cape', c['cloak'])
    s.fill(s.star(0, 46, 25, points * 2, 0.62), c['trim'])
    s.fill(s.disc(0, 46, 14), c['cloak'])
    s.fill(s.disc(0, 46, 11.5), c['accent'])
    s.fill(s.star(0, 46, 9, points, 0.4), c['trim'])
    fx = np.where(s.X > 34, s.X, 1e3)
    keep = s.X
    s.X = fx
    s.motifs(petals, 51, 5, 20, c['trim'], 34)
    s.X = keep
    s.fill((s.Y > 58) & (s.Y < 59.6), c['trim'])
    s.fill((s.Y > 63) | (s.X > 249), c['trim'])
    s.fill((s.Y > 61.5) & (s.Y < 63.5), c['trimdark'])
    s.done()
    s = Sheet(atlas, 'mantle', c['mantle'])
    s.fill((s.Y > 26) & (s.Y < 27.4), c['trim'])
    s.fill(abs(s.Y - 32 - 2.4 * np.sin(s.X * 2 * PI / 12)) < 0.9, c['trim'])
    s.fill((s.Y > 38) | (s.X > 249), c['trim'])
    s.fill((s.Y > 36.6) & (s.Y < 38.6), c['trimdark'])
    s.done()

    s = Sheet(atlas, 'collar', c['cloak'])
    s.fill((s.Y < 7) | (s.X < 4) | (s.X > 92), c['trim'])
    s.fill((s.Y > 6) & (s.Y < 8), c['trimdark'])
    s.motifs(petals, 16, 4.5, 16, c['trim'])
    s.done()
    s = Sheet(atlas, 'cuff', c['cloak'])
    s.fill(s.Y > 29, c['trim'])
    s.fill((s.Y > 27.4) & (s.Y < 29.4), c['trimdark'])
    s.motifs(petals, 20, 5, 19.2, c['trim'])
    s.fill((s.Y > 10.5) & (s.Y < 12), c['trim'])
    s.done()

    # Scarf tail: u along it, v across
    s = Sheet(atlas, 'scarf', c['accent'])
    s.fill(abs(s.Y - 20) > 17.5, c['accentdark'])
    for a, b in [(112, 116), (120, 134), (138, 142), (152, 160)]:
        s.fill((s.X > a) & (s.X < b), c['trim'])
    for k in range(3):
        s.fill(s.star(127, 7 + k * 13, 5.4, petals, 0.4), c['accent'])
    for k in range(5):
        s.fill(s.star(12 + k * 21, 20, 5, petals, 0.35), c['accentdark'])
    s.done()
    s = Sheet(atlas, 'loop', c['accent'])
    s.fill(np.sin(s.X * 0.55 + s.Y * 0.35) > 0.82, c['accentdark'])
    s.done()

    # Hair: strands along v, with the crisp zigzag highlight of a cel
    for name, base, dark, bright in [('hair', c['hair'], c['hairdark'], c['hairlight']), ('underhair', c['hairdark'], c['hairdeep'], c['hair'])]:
        s = Sheet(atlas, name, base)
        v, u = s.Y / s.h, s.X / s.w
        s.fill(v < 0.16 + 0.05 * abs(((u * 5) % 1) * 2 - 1), dark)
        for k, (sx, a, b) in enumerate([(0.2, 0.1, 0.72), (0.43, 0.3, 0.95), (0.66, 0.1, 0.62), (0.83, 0.4, 0.9)]):
            s.fill((abs(u - sx - 0.03 * np.sin(v * 5 + k)) < 0.028 * np.sin(PI * np.clip((v - a) / (b - a), 0, 1))), dark)
        zig = 0.07 * abs(((u * 4) % 1) * 2 - 1)
        if name == 'hair':
            s.fill((v > 0.33 + zig) & (v < 0.42 - zig * 0.4), bright)
        s.fill(v > 0.86 - 0.1 * abs(((u * 3) % 1) * 2 - 1), bright, 0.35)
        s.done()

    # Staff, boots, belt, book
    s = Sheet(atlas, 'shaft', c['wood'])
    s.fill(((s.X / s.w + s.Y / 16) % 1) < 0.14, c['trim'])
    s.fill((((s.X * 3 / s.w) - s.Y / 40) % 1) < 0.2, c['wooddark'])
    s.done()
    s = Sheet(atlas, 'metal', c['trim'])
    s.fill(abs(s.X - 16) > 12, c['trimdark'])
    s.fill((abs(s.X - 16) < 5) & (s.Y % 10 > 1.6), c['trimdark'])
    s.fill((abs(s.X - 16) < 3.4) & (s.Y % 10 > 3.2), c['trimlight'])
    s.done()
    s = Sheet(atlas, 'boot', c['boot'])
    s.fill(s.Y < 17, c['leather'])
    s.fill(s.Y < 5, c['trim'])
    s.fill((s.Y > 15.6) & (s.Y < 17.4), c['trimdark'])
    for y0 in (30, 50):
        s.fill((s.Y > y0) & (s.Y < y0 + 6), c['leather'])
        s.fill((abs(s.X - 32) < 3.6) & (abs(s.Y - y0 - 3) < 4.2), c['trim'])
        s.fill((abs(s.X - 32) < 1.8) & (abs(s.Y - y0 - 3) < 2.2), c['boot'])
    for x0 in (14, 50):
        s.fill(abs(s.X - x0) < 0.6, c['night'])
    s.done()
    s = Sheet(atlas, 'belt', c['leather'])
    s.fill((abs(s.Y - 12) > 9.5), c['trimdark'])
    s.fill((abs(s.Y - 12) < 1.4) & (s.X % 8 < 3), c['trim'])
    s.done()
    s = Sheet(atlas, 'book', c[look['book']])
    s.fill((s.X < 5) | (s.X > 59) | (s.Y < 5) | (s.Y > 43), c['trim'])
    s.fill(s.star(32, 24, 15, points, 0.45), c['trim'])
    s.fill(s.disc(32, 24, 4), c['accentdark'])
    s.done()
    return atlas


def at_swatch(name):
    x = SWATCHES.index(name) * 16 + 8
    return lambda u, v: (np.full_like(u, x), np.full_like(v, 8.0))


def on(name, fu=lambda u, v: u, fv=lambda u, v: v):
    """Map a surface's u and v into a region, kept a little inside it so neighbours never bleed in."""
    x, y, w, h = REGIONS[name][:4]
    return lambda u, v: (x + 1 + np.clip(fu(u, v), 0, 1) * (w - 2), y + 1 + np.clip(fv(u, v), 0, 1) * (h - 2))


# ---- sculpting ----
def sample(rows, t):
    """Catmull-Rom curve through rows of numbers."""
    rows = np.asarray(rows, float)
    f = np.clip(np.asarray(t, float), 0, 1) * (len(rows) - 1)
    i = np.minimum(f.astype(int), len(rows) - 2)
    k = (f - i)[..., None]
    a, b, c, d = rows[np.maximum(i - 1, 0)], rows[i], rows[i + 1], rows[np.minimum(i + 2, len(rows) - 1)]
    m0, m1 = (c - a) / 2, (d - b) / 2
    return (2 * k**3 - 3 * k**2 + 1) * b + (k**3 - 2 * k**2 + k) * m0 + (3 * k**2 - 2 * k**3) * c + (k**3 - k**2) * m1


class Mesh:
    """Collects finished pieces: positions, normals, atlas position, bones, sway, colour."""

    def __init__(self):
        self.parts = []

    def add(self, points, tris, corner_uv, bind, at=None, sway=0.0, rest=None, soften=None, shade=None, flip=True):
        """points (n,3), tris (m,3), corner_uv (m,3,2) in atlas pixels. rest places the piece on the standing mage, for occlusion."""
        points = np.asarray(points, float)
        keep = np.linalg.norm(np.cross(points[tris[:, 1]] - points[tris[:, 0]], points[tris[:, 2]] - points[tris[:, 0]]), axis=1) > 1e-9
        tris, corner_uv = tris[keep], corner_uv[keep]
        if flip:
            p = points - points[tris].reshape(-1, 3).mean(0)
            if np.einsum('ij,ij->i', p[tris[:, 0]], np.cross(p[tris[:, 1]], p[tris[:, 2]])).sum() < 0:
                tris, corner_uv = tris[:, ::-1], corner_uv[:, ::-1]
        # Normals are shared by every vertex at the same place, so the ink outline has no gaps at seams.
        _, spot = np.unique(np.round(points, 4), axis=0, return_inverse=True)
        spot = spot.ravel()
        normal = np.zeros((spot.max() + 1, 3))
        corners = points[tris]
        face = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
        face /= np.linalg.norm(face, axis=1, keepdims=True)
        for k in range(3):
            a, b = corners[:, (k + 1) % 3] - corners[:, k], corners[:, (k + 2) % 3] - corners[:, k]
            cos = np.einsum('ij,ij->i', a, b) / (np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1))
            np.add.at(normal, spot[tris[:, k]], face * np.arccos(np.clip(cos, -1, 1))[:, None])
        normal = normal[spot]
        normal /= np.linalg.norm(normal, axis=1, keepdims=True) + 1e-12
        if soften is not None:
            centre, amount = soften
            round_ = points - np.array(centre)
            normal = lerp(normal, round_ / np.linalg.norm(round_, axis=1, keepdims=True), amount)
            normal /= np.linalg.norm(normal, axis=1, keepdims=True)
        n = len(points)
        first, second, share = bind(points) if callable(bind) else (bind, 0, 0.0)
        joints = np.stack([np.broadcast_to(first, n), np.broadcast_to(second, n)], 1)
        share = np.broadcast_to(share, n).astype(float)
        sways = np.broadcast_to(sway(points) if callable(sway) else sway, n).astype(float)
        tint = np.broadcast_to(1.0 if shade is None else shade, n).astype(float)
        if at is not None:
            points, normal = points @ at[:3, :3].T + at[:3, 3], normal @ at[:3, :3].T
        world = points if rest is None else points @ rest[:3, :3].T + rest[:3, 3]
        world_normal = normal if rest is None else normal @ rest[:3, :3].T
        # Split where the painting has a seam
        wedge = np.concatenate([tris.reshape(-1, 1), np.round(corner_uv.reshape(-1, 2) * 8)], 1).astype(int)
        unique, index, inverse = np.unique(wedge, axis=0, return_index=True, return_inverse=True)
        v = unique[:, 0]
        self.parts.append(dict(position=points[v], normal=normal[v], uv=corner_uv.reshape(-1, 2)[index], joints=joints[v], share=share[v],
                               sway=sways[v], tint=tint[v], world=world[v], world_normal=world_normal[v], tris=inverse.reshape(-1, 3), solid=rest is not False))

    def grid(self, points, paint_at, bind, wrap=True, us=None, vs=None, **more):
        """points (rows, columns, 3). wrap joins the last column to the first."""
        rows, cols = points.shape[:2]
        n = cols if wrap else cols - 1
        us = np.linspace(0, 1, n + 1) if us is None else us
        vs = np.linspace(0, 1, rows) if vs is None else vs
        j, i = np.meshgrid(np.arange(rows - 1), np.arange(n), indexing='ij')
        j, i = j.ravel(), i.ravel()
        corner = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
        ids = np.stack([a * cols + b % cols for a, b in corner], 1)
        x, y = paint_at(np.stack([us[b] for _, b in corner], 1), np.stack([vs[a] for a, _ in corner], 1))
        uv = np.stack([x, y], 2)
        tris = np.concatenate([ids[:, [0, 1, 2]], ids[:, [0, 2, 3]]])
        self.add(points.reshape(-1, 3), tris, np.concatenate([uv[:, [0, 1, 2]], uv[:, [0, 2, 3]]]), bind, **more)

    def loft(self, rows, around, up, paint_at, bind, cap=True, shape=None, **more):
        """Rings stacked along y: [y, radius x, radius z, centre x, centre z]. shape(points, angle, v) bends the result."""
        rows = [list(r) + [0] * (5 - len(r)) for r in rows]
        v = np.linspace(0, 1, up + 1)
        s = sample(rows, v)
        a = np.arange(around) / around * 2 * PI
        points = np.stack([s[:, 3:4] + np.sin(a) * s[:, 1:2], np.repeat(s[:, :1], around, 1), s[:, 4:5] + np.cos(a) * s[:, 2:3]], 2)
        if shape:
            points = shape(points, a[None], v[:, None])
        self._capped(points, v, cap, paint_at, bind, **more)

    def tube(self, rows, out, around, along, paint_at, bind, cap=True, shape=None, **more):
        """A bent, tapered tube: [x, y, z, radius a, radius b]. Radius b points along out."""
        rows = [list(r) + [r[3]] * (5 - len(r)) for r in rows]
        v = np.linspace(0, 1, along + 1)
        s = sample(rows, v)
        centre, side, up = frames(s[:, :3], out)
        a = np.arange(around) / around * 2 * PI
        points = centre[:, None] + side[:, None] * (np.cos(a) * np.maximum(s[:, 3:4], 1e-4))[..., None] + up[:, None] * (np.sin(a) * np.maximum(s[:, 4:5], 1e-4))[..., None]
        if shape:
            points = shape(points, a[None], v[:, None])
        self._capped(points, v, cap, paint_at, bind, **more)

    def _capped(self, points, v, cap, paint_at, bind, **more):
        if cap:
            ends = [np.repeat(points[k].mean(0)[None, None], points.shape[1], 1) for k in (0, -1)]
            points, v = np.concatenate([ends[0], points, ends[1]]), np.concatenate([[0], v, [1]])
        self.grid(points, paint_at, bind, vs=v, **more)

    def cloth(self, at_, nu, nv, outer, inner, bind, thick=0.009, rim=None, us=None, facing=1, **more):
        """Cloth with two faces and a rim. at_(u, v) gives the middle surface; facing -1 turns it over."""
        us = np.linspace(0, 1, nu + 1) if us is None else us
        u, v = np.meshgrid(us, np.linspace(0, 1, nv + 1))
        e, p = 0.004, at_(u, v)
        du = at_(np.minimum(u + e, 1), v) - at_(np.maximum(u - e, 0), v)
        dv = at_(u, np.minimum(v + e, 1)) - at_(u, np.maximum(v - e, 0))
        n = np.cross(dv, du) * facing
        n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-12
        front, back = p + n * thick / 2, p - n * thick / 2
        cols = u.shape[1]
        size = u.size
        j, i = [k.ravel() for k in np.meshgrid(np.arange(nv), np.arange(cols - 1), indexing='ij')]
        ids = np.stack([j * cols + i, j * cols + i + 1, (j + 1) * cols + i + 1, (j + 1) * cols + i], 1)
        fu, fv = u.ravel()[ids], v.ravel()[ids]
        quads = [ids, ids[:, ::-1] + size]
        uvs = [np.stack(outer(fu, fv), 2), np.stack(inner(fu, fv), 2)[:, ::-1]]
        loop = [k for k in range(cols - 1)] + [k * cols + cols - 1 for k in range(nv)] + [nv * cols + k for k in range(cols - 1, 0, -1)] + [k * cols for k in range(nv, 0, -1)]
        a, b = np.array(loop), np.roll(loop, -1)
        quads.append(np.stack([b, a, a + size, b + size], 1))
        edge = rim or at_swatch('trim')
        uvs.append(np.stack(edge(np.zeros((len(a), 4)), np.zeros((len(a), 4))), 2))
        quads, uv = np.concatenate(quads), np.concatenate(uvs)
        tris = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
        self.add(np.concatenate([front.reshape(-1, 3), back.reshape(-1, 3)]), tris, np.concatenate([uv[:, [0, 1, 2]], uv[:, [0, 2, 3]]]), bind, **more)

    def solid(self, points, faces, paint_at, bind, **more):
        tris = np.asarray(faces)
        self.add(points, tris, np.stack(paint_at(np.zeros(tris.shape), np.zeros(tris.shape)), 2), bind, **more)


def frames(centre, out):
    tangent = np.gradient(centre, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1, keepdims=True) + 1e-12
    side = np.cross(np.broadcast_to(np.asarray(out, float), tangent.shape), tangent)
    side /= np.linalg.norm(side, axis=1, keepdims=True) + 1e-12
    return centre, side, np.cross(tangent, side)


def fuse(meshes, voxel, target, melt=2):
    """Melt overlapping solids into one skin with Blender's voxel remesh, then thin it out."""
    points, faces, base = [], [], 0
    for part in meshes.parts:
        points.append(part['position'])
        faces.append(part['tris'] + base)
        base += len(part['position'])
    data = bpy.data.meshes.new('fuse')
    data.from_pydata(np.concatenate(points).tolist(), [], np.concatenate(faces).tolist())
    obj = bpy.data.objects.new('fuse', data)
    bpy.context.scene.collection.objects.link(obj)
    remesh = obj.modifiers.new('remesh', 'REMESH')
    remesh.mode, remesh.voxel_size = 'VOXEL', voxel
    relax = obj.modifiers.new('relax', 'SMOOTH')
    relax.factor, relax.iterations = 0.5, melt
    count = lambda: sum(len(p.vertices) - 2 for p in obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)
    dense = count()
    thin = obj.modifiers.new('thin', 'DECIMATE')
    thin.ratio = target / dense
    done = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    done.calc_loop_triangles()
    result = np.array([v.co for v in done.vertices]), np.array([t.vertices for t in done.loop_triangles])
    log(f'  fused {dense} -> {len(result[1])}')
    bpy.data.objects.remove(obj)
    return result


def bevelled_box(size, bevel):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    mod = obj.modifiers.new('bevel', 'BEVEL')
    mod.width, mod.segments = bevel, 1
    data = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    data.calc_loop_triangles()
    result = np.array([v.co for v in data.vertices]), np.array([t.vertices for t in data.loop_triangles])
    bpy.data.objects.remove(obj)
    return result


# ---- the figure ----
TORSO = [[0.88, 0.108, 0.084], [0.94, 0.128, 0.098], [1.0, 0.13, 0.1], [1.09, 0.107, 0.084], [1.17, 0.12, 0.094, 0, 0.004], [1.27, 0.15, 0.113, 0, 0.012],
         [1.36, 0.166, 0.108, 0, 0.004], [1.43, 0.14, 0.086, 0, -0.006], [1.48, 0.062, 0.058, 0, -0.008], [1.57, 0.047, 0.047, 0, 0.004]]
SKULL = np.array([[0.02, 0.016, 0.014, 0.088], [0.034, 0.038, 0.034, 0.074], [0.055, 0.058, 0.058, 0.055], [0.08, 0.077, 0.078, 0.04], [0.11, 0.095, 0.098, 0.022],
                  [0.14, 0.107, 0.112, 0.01], [0.17, 0.114, 0.12, 0.004], [0.24, 0.12, 0.128, 0], [0.31, 0.106, 0.114, 0]])


def face_depth(x, y):
    """How far the face sticks out at x, y: a skull, plus the planes that make it a face."""
    rx, rz, cz = [np.interp(y, SKULL[:, 0], SKULL[:, k]) for k in (1, 2, 3)]
    z = cz + rz * np.sqrt(np.clip(1 - (x / rx) ** 2, 0, 1))
    z = z + 0.021 * bump(x, 0, 0.0115) * bump(y, 0.110, 0.017) + 0.009 * bump(x, 0, 0.012) * bump(y, 0.135, 0.022)
    z = z + 0.005 * bump(x, 0, 0.026) * bump(y, 0.066, 0.012) + 0.005 * bump(x, 0, 0.02) * bump(y, 0.036, 0.013)
    for s in (-1, 1):
        z = z - 0.009 * bump(x, s * 0.046, 0.026) * bump(y, 0.158, 0.021) + 0.006 * bump(x, s * 0.058, 0.02) * bump(y, 0.115, 0.018)
    return z


trim, ink = at_swatch('trim'), at_swatch('ink')
head_rest, front = place(0, HEAD_Y, 0), (0, 0, 1)
HAT = place(0, 0.268, -0.012, -0.1, 0, 0.06)
TURNED = place(0, CRYSTAL_Y, 0, 0, 0.6, 0)  # the staff's head, turned towards the viewer


class Figure:
    """Two meshes: the painted body, and light, which glows in one colour. Call the parts a mage wears, and add your own."""

    def __init__(self):
        self.body, self.light = Mesh(), Mesh()

    def gem(self, at, radius, height, bone, rest=None, sides=6):
        light = self.light
        rows = [[-height, 0.001, 0.001], [-height * 0.25, radius, radius], [height * 0.35, radius * 0.9, radius * 0.9], [height, 0.001, 0.001]]
        a = np.arange(sides) / sides * 2 * PI
        tone = [1, 0.32, 0.72, 0.24, 0.85, 0.45]
        for k in range(sides):  # every facet on its own, so each keeps a flat tone
            points = np.array([[math.sin(b) * r[1], r[0], math.cos(b) * r[2]] for r in rows for b in (a[k], a[k] + 2 * PI / sides)])
            tris = np.array([[0, 3, 2], [2, 3, 5], [2, 5, 4], [4, 5, 6]])
            light.add(points, tris, np.zeros((4, 3, 2)), bone, at=at, rest=rest, shade=np.where(points[:, 1] > 0, min(1, tone[k % 6] * 1.15), tone[k % 6]), flip=False)

    def torso(self):
        body, light = self.body, self.light
        spine = lambda p: (np.where(p[:, 1] < 1.2, HIPS, CHEST), CHEST, np.where(p[:, 1] < 1.2, smooth(1.0, 1.2, p[:, 1]), 0))
        around = lambda u, v: 0.5 + np.sign(u - 0.5) * (abs(u - 0.5) * 2) ** 0.72 / 2
        a = np.radians([0, 9, 19, 31, 46, 64, 84, 106, 130, 155])
        angles = np.concatenate([a, [PI], 2 * PI - a[:0:-1]]) - PI  # starts at the back, dense in front
        v = np.linspace(0, 1, 12)
        s = sample([list(r) + [0] * (5 - len(r)) for r in TORSO], v)
        points = np.stack([np.sin(angles) * s[:, 1:2] * 1.0, np.repeat(s[:, :1], len(angles), 1), s[:, 4:5] + np.cos(angles) * s[:, 2:3]], 2)
        us = np.concatenate([(angles + PI) / (2 * PI), [1]])
        body.grid(points, on('torso', around, lambda u, v: 1 - v), spine, us=us)

    def belt(self):
        body, light = self.body, self.light
        body.loft([[-0.031, 0.121, 0.097], [-0.022, 0.13, 0.106], [0.022, 0.128, 0.104], [0.031, 0.118, 0.095]], 16, 3, on('belt', lambda u, v: (u * 2) % 1.0001), HIPS, cap=False, at=place(0, 1.075, 0))
        square = [[math.sin(k * PI / 2 + PI / 4) * 0.04, math.cos(k * PI / 2 + PI / 4) * 0.036, 0, 0.0085, 0.008] for k in range(5)]
        body.tube(square, front, 5, 8, trim, HIPS, cap=False, at=place(0, 1.075, 0.111))
        body.tube([[-0.004, 0.0, 0, 0.004], [0.03, 0, 0, 0.004]], (0, 1, 0), 4, 1, trim, HIPS, at=place(0, 1.075, 0.113))

    def book(self):
        """A second belt slung low on the hip, with a spell book and a charm."""
        body, light = self.body, self.light
        body.loft([[-0.013, 0.139, 0.113], [0.013, 0.141, 0.116]], 16, 1, at_swatch('leather'), HIPS, cap=False, at=place(0, 1.035, 0, 0.03, 0, 0.2))
        book_at = place(0.158, 1.0, 0.03, 0, PI / 2 + 0.25, 0.12)
        cover, faces = bevelled_box((0.105, 0.135, 0.044), 0.007)
        x0, y0, w0, h0 = REGIONS['book'][:4]
        uv = np.stack([x0 + (cover[faces][:, :, 0] / 0.112 + 0.5) * w0, y0 + (0.5 - cover[faces][:, :, 1] / 0.142) * h0], 2)
        edges = np.ptp(cover[faces][:, :, 2], axis=1) > 1e-4
        uv[edges] = SWATCHES.index('lining') * 16 + 8, 8
        body.add(cover, faces, uv, HIPS, at=book_at)
        pages, faces = bevelled_box((0.1, 0.14, 0.03), 0.003)
        body.solid(pages + [0.007, 0, 0], faces, at_swatch('page'), HIPS, at=book_at)
        swing = lambda p: smooth(1.02, 0.8, p[:, 1]) * 0.25
        body.tube([[-0.075, 1.02, 0.115, 0.004], [-0.085, 0.95, 0.135, 0.004], [-0.085, 0.9, 0.14, 0.004]], front, 4, 3, trim, HIPS, sway=swing, cap=False)
        body.tube([[-0.085 + math.sin(a) * 0.034, 0.862 - math.cos(a) * 0.034, 0.142, 0.012 * math.cos(a / 2) + 0.001] for a in (-2.5, -1.2, 0, 1.2, 2.5)], front, 5, 9, trim, HIPS, sway=swing)

    def coat(self, drops=(1.12, 0.94)):
        """Coat tails: cut away in front, long and pointed behind. Folds are deep and sharp, so the cel bands follow them."""
        body, light = self.body, self.light
        for i, s in enumerate((1, -1)):
            drop = drops[i]
            def tail(u, v, s=s, drop=drop):
                a = s * lerp(0.42 + 0.5 * v, PI - 0.05 - 0.1 * v, u)
                flare = v ** 1.15
                wave = np.cos(u * PI * 6 + 0.5)
                fold = 1 + v * (0.13 * np.sign(wave) * abs(wave) ** 0.75 + 0.03 * np.cos(u * PI * 13 + v * 2))
                length = drop * (0.36 + 0.38 * u ** 1.6)
                return np.stack([np.sin(a) * (0.12 + 0.175 * flare) * fold, 1.085 - v * length - 0.01 * v * wave, np.cos(a) * (0.098 + 0.2 * flare) * fold - 0.05 * v * v], -1)
            body.cloth(tail, 18, 5, on(f'coat{i}'), on('lining') if i == 0 else at_swatch('coat'), lambda p, i=i: (HIPS, THIGH + i, smooth(1.0, 0.55, p[:, 1]) * 0.55),
                       sway=lambda p: smooth(1.05, 0.35, p[:, 1]) * 0.45, facing=s)

    def legs(self):
        body, light = self.body, self.light
        for i, s in enumerate((1, -1)):
            # Trousers: folds gather above the boot
            leg = lambda p, i=i: (np.where(p[:, 1] > 0.7, HIPS, THIGH + i), np.where(p[:, 1] > 0.7, THIGH + i, SHIN + i), np.where(p[:, 1] > 0.7, smooth(0.99, 0.86, p[:, 1]), smooth(0.57, 0.43, p[:, 1])))
            body.tube([[s * 0.08, 0.97, 0, 0.062], [s * 0.08, 0.91, 0, 0.083], [s * 0.08, 0.8, 0.006, 0.081], [s * 0.08, 0.68, 0.01, 0.068], [s * 0.08, 0.58, 0.012, 0.064], [s * 0.08, 0.52, 0.01, 0.058], [s * 0.08, 0.46, 0, 0.066], [s * 0.08, 0.4, -0.004, 0.055]],
                      front, 8, 9, at_swatch('trousers'), leg, cap=False)
            # Boots: a turned-down cuff that dips behind, creases at the ankle, a sole and a heel
            boot_rows = [[0.085, 0.04, 0.05, s * 0.08, 0.004], [0.12, 0.043, 0.049, s * 0.08, 0.0], [0.15, 0.04, 0.045, s * 0.08, -0.002], [0.18, 0.046, 0.05, s * 0.08, -0.006], [0.21, 0.045, 0.05, s * 0.08, -0.008],
                         [0.3, 0.056, 0.063, s * 0.08, -0.012], [0.39, 0.062, 0.067, s * 0.08, -0.006], [0.41, 0.064, 0.069, s * 0.08, -0.004], [0.415, 0.078, 0.082, s * 0.08, -0.002], [0.475, 0.09, 0.096, s * 0.08, 0.004]]
            dip = lambda p, a, v: p + np.stack([0 * p[..., 0], -0.035 * smooth(0.8, 1, v) * (0.5 - 0.5 * np.cos(a)) + 0.012 * smooth(0.8, 1, v) * np.cos(a), 0 * p[..., 0]], 2)
            body.loft(boot_rows, 10, 10, on('boot', lambda u, v: (u + 0.5) % 1.0001, lambda u, v: 1 - v), SHIN + i, cap=False, shape=dip)
            body.loft([[0.475, 0.09, 0.096], [0.45, 0.066, 0.072]], 12, 1, at_swatch('night'), SHIN + i, cap=False, shape=lambda p, a, v: p + np.stack([0 * p[..., 0] + s * 0.08, -0.035 * (0.5 - 0.5 * np.cos(a)) + 0.012 * np.cos(a) + 0 * v, 0.004 + 0 * p[..., 0]], 2), flip=False)
            shoe = [[0, -0.034, -0.058, 0.032, 0.036], [0, -0.03, -0.022, 0.044, 0.056], [0, -0.046, 0.045, 0.048, 0.046], [0, -0.06, 0.11, 0.047, 0.031], [0, -0.062, 0.165, 0.032, 0.024], [0, -0.052, 0.198, 0.008, 0.008]]
            body.tube(shoe, (0, 1, 0), 8, 7, at_swatch('boot'), FOOT + i, rest=place(s * 0.08, 0.1, 0))
            sole = np.array([[x * w, 0, z] for z, w in [(-0.092, 0.028), (-0.06, 0.042), (0, 0.045), (0.07, 0.055), (0.14, 0.05), (0.185, 0.028)] for x in (-1, 1)])
            ring = [0, 2, 4, 6, 8, 10, 11, 9, 7, 5, 3, 1]
            body.grid(np.stack([sole[ring] * k + [0, y, 0.0] for y, k in ((-0.099, 0.96), (-0.099, 1), (-0.078, 1.0), (-0.07, 0.8))]), at_swatch('night'), FOOT + i, rest=place(s * 0.08, 0.1, 0))
            body.tube([[t * 0.052, -0.026 - 0.05 * t * t, 0.043 + 0.012 * t * t, 0.013, 0.008] for t in (-1, -0.5, 0, 0.5, 1)], front, 5, 6, trim, FOOT + i, rest=place(s * 0.08, 0.1, 0), cap=False)

    def sleeves(self):
        """Full at the shoulder, creased at the elbow, with deep turned-back cuffs."""
        body, light = self.body, self.light
        for i, s in enumerate((1, -1)):
            arm = arm_space(s)
            reach = lambda p, i=i: (np.where(p[:, 1] > -0.14, CHEST, ARM + i), np.where(p[:, 1] > -0.14, ARM + i, FOREARM + i), np.where(p[:, 1] > -0.14, smooth(0.06, -0.03, p[:, 1]), smooth(-0.2, -0.32, p[:, 1])))
            sleeve = [[0, 0.05, 0, 0.034], [0, 0.01, 0, 0.064], [0, -0.07, 0, 0.063], [0, -0.14, 0, 0.053], [0, -0.2, 0, 0.056], [0, -0.23, 0, 0.047], [0, -0.265, 0, 0.055], [0, -0.3, 0, 0.046], [0, -0.33, 0, 0.051], [0, -0.42, 0, 0.044]]
            crease = lambda p, a, v: p + np.stack([0 * p[..., 0], 0.012 * np.sin(a * 2 + 1) * bump(v, 0.6, 0.2), 0 * p[..., 0]], 2)
            body.tube(sleeve, front, 9, 12, at_swatch('jacket'), reach, at=arm, cap=False, shape=crease)
            cuff = [[-0.345, 0.05, 0.053], [-0.36, 0.058, 0.062], [-0.42, 0.068, 0.074], [-0.505, 0.088, 0.096], [-0.512, 0.082, 0.09], [-0.47, 0.045, 0.05]]
            flick = lambda p, a, v: p + np.stack([0 * p[..., 0], -0.022 * smooth(0.3, 0.75, v) * (0.5 - 0.5 * np.cos(a)) , 0 * p[..., 0]], 2)
            body.loft(cuff, 12, 6, on('cuff', lambda u, v: (u * 2) % 1.0001, lambda u, v: v * 1.35), FOREARM + i, at=arm, cap=False, shape=flick)
            body.tube([[0, -0.44, 0, 0.031], [0, -0.54, 0, 0.028]], front, 8, 1, at_swatch('glove'), FOREARM + i, at=arm, cap=False)

    def cape(self, points=False):
        """A long layer and a short mantle, lower over the staff arm. points cuts the hem in points."""
        body, light = self.body, self.light
        drape = lambda p: (CHEST, np.where(p[:, 0] > 0, ARM, ARM + 1), smooth(0.11, 0.3, abs(p[:, 0])) * 0.75)
        rows = [[0.066, 0.066, 1.51], [0.13, 0.1, 1.493], [0.205, 0.13, 1.455], [0.275, 0.156, 1.385], [0.335, 0.178, 1.285], [0.372, 0.196, 1.195]]
        mirror = lambda u, v: abs(u - 0.5) * 2
        for length, puff, name, nu, nv in ((1.0, 0.0, 'cape', 28, 4), (0.6, 0.017, 'mantle', 24, 2)):
            def cape(u, v, length=length, puff=puff, nu=nu):
                a = lerp(0.5, PI * 2 - 0.5, u)
                w = v * length * (0.86 - 0.16 * np.sin(a))
                if points:
                    w = w * (1 + 0.1 * v * (1 - abs(((u * nu / 4) % 1) * 2 - 1) * 2))
                r = sample(rows, w)
                wave = np.cos(u * PI * 14 + (0.6 if puff else 0))
                fold = 1 + 0.1 * w * np.sign(wave) * abs(wave) ** 0.8
                return np.stack([np.sin(a) * (r[..., 0] + puff) * fold, r[..., 2] + puff * 0.8, np.cos(a) * (r[..., 1] + puff) * fold - 0.006], -1)
            body.cloth(cape, nu, nv, on(name, mirror, (lambda u, v: np.where(v < 0.5, v * 0.4, 0.2 + (v - 0.5) * 1.6)) if name == 'cape' else (lambda u, v: v)), at_swatch('lining'), drape, sway=lambda p: smooth(1.4, 1.2, p[:, 1]) * 0.1)

    def clasps(self):
        """Clasps and a chain across the chest."""
        body, light = self.body, self.light
        for s in (-1, 1):
            body.loft([[-0.008, 0.02, 0.02], [0.003, 0.021, 0.021], [0.009, 0.012, 0.012]], 8, 2, trim, CHEST, at=place(s * 0.092, 1.435, 0.112, PI / 2 - 0.4, 0, 0))
        body.tube([[-0.092, 1.43, 0.116, 0.005], [-0.045, 1.39, 0.133, 0.005], [0, 1.378, 0.137, 0.005], [0.045, 1.39, 0.133, 0.005], [0.092, 1.43, 0.116, 0.005]], front, 4, 8, trim, CHEST, cap=False)
        body.tube([[math.sin(k * PI / 3) * 0.026, math.cos(k * PI / 3) * 0.026, 0, 0.007] for k in range(7)], front, 4, 9, trim, CHEST, cap=False, at=place(0, 1.368, 0.135))
        self.gem(place(0, 1.368, 0.138), 0.021, 0.03, CHEST)

    def collar(self, rise=0.0):
        """Split collar, stiff and flared."""
        body, light = self.body, self.light
        def collar(u, v):
            a = lerp(0.5 + 0.25 * v, PI * 2 - 0.5 - 0.25 * v, u)
            ahead = 0.5 + 0.5 * np.cos(a)
            return np.stack([np.sin(a) * (0.07 + 0.066 * v ** 1.2), 1.485 + v * (0.15 + rise - 0.03 * ahead), np.cos(a) * (0.068 + 0.066 * v ** 1.2) - 0.004], -1)
        body.cloth(collar, 14, 3, on('collar', fv=lambda u, v: 1 - v), at_swatch('lining'), CHEST, facing=-1)

    def scarf(self):
        """A full wrap with a knot of folds, and two broad tails on the wind."""
        body, light = self.body, self.light
        wrap = [[math.sin(a) * 0.108, 1.494 - 0.024 * math.cos(a) + 0.007 * math.sin(a * 3), math.cos(a) * 0.104 - 0.004, 0.037 + 0.006 * math.sin(a * 2), 0.027] for a in np.linspace(PI, 3 * PI, 13)]
        pleat = lambda p, a, v: p + (p - p.mean(1, keepdims=True)) * (0.16 * np.sin(a * 3 + v * 16))[..., None]
        body.tube(wrap, (0, 1, 0), 8, 16, on('loop', lambda u, v: (v * 4) % 1.0001, lambda u, v: u), CHEST, cap=False, shape=pleat)
        body.tube([[0.0, 1.5, -0.13, 0.02], [0.004, 1.485, -0.138, 0.034], [0.0, 1.455, -0.135, 0.022]], front, 8, 4, at_swatch('accent'), CHEST)
        tails = [([[0.04, 1.49, -0.11, 0.026], [0.08, 1.44, -0.21, 0.05], [0.11, 1.34, -0.38, 0.07], [0.1, 1.26, -0.62, 0.082], [0.14, 1.24, -0.88, 0.092], [0.13, 1.14, -1.14, 0.1]], (0.45, 1, 0.3), 16),
                 ([[-0.03, 1.49, -0.11, 0.026], [-0.08, 1.4, -0.18, 0.046], [-0.11, 1.25, -0.3, 0.062], [-0.08, 1.12, -0.47, 0.072], [-0.11, 1.04, -0.7, 0.08]], (-0.5, 1, 0.6), 12)]
        for path, out, n in tails:
            dense = sample(path, np.linspace(0, 1, 60))
            centre, side, up = frames(dense[:, :3], out)

            def streamer(u, v, dense=dense, centre=centre, side=side, up=up):
                notch = v - 0.06 * v ** 8 * (1 - abs(u * 2 - 1))  # a swallowtail end
                k = notch * 59
                pick = lambda table: np.stack([np.interp(k, np.arange(60), table[:, c]) for c in range(table.shape[1])], -1)
                x = u * 2 - 1
                curl = 0.022 * np.sin(x * 2.6 + v * 7) * smooth(0, 0.3, v)
                return pick(centre) + pick(side) * (x * pick(dense)[..., 3])[..., None] + pick(up) * curl[..., None]
            body.cloth(streamer, 4, n, on('scarf', lambda u, v: v, lambda u, v: u), on('scarf', lambda u, v: v, lambda u, v: u), CHEST, thick=0.01,
                       rim=at_swatch('accent'), sway=lambda p: smooth(-0.1, -1.15, p[:, 2]))

    def face(self):
        body, light = self.body, self.light
        a = np.radians([0, 5.5, 12, 20, 30, 42, 57, 80, 120])
        angles = np.concatenate([a, [PI], 2 * PI - a[:0:-1]])
        ys = np.array([0.02, 0.028, 0.04, 0.055, 0.068, 0.082, 0.096, 0.108, 0.121, 0.138, 0.16, 0.185, 0.22, 0.27, 0.31])
        rx, rz, cz = [np.interp(ys, SKULL[:, 0], SKULL[:, k])[:, None] for k in (1, 2, 3)]
        x, y = np.sin(angles) * rx, np.repeat(ys[:, None], len(angles), 1)
        z = np.where(np.cos(angles) > 0.05, face_depth(x, y), cz + rz * np.cos(angles))
        points = np.concatenate([np.repeat([[[0, 0.02, 0.085]]], len(angles), 1), np.stack([x, y, z], 2)])
        flat_ = points.reshape(-1, 3)
        fx, fy, fw, fh = REGIONS['face'][:4]
        n = len(angles)
        j, i = [k.ravel() for k in np.meshgrid(np.arange(len(ys)), np.arange(n), indexing='ij')]
        ids = np.stack([j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i], 1)
        tris = np.concatenate([ids[:, [0, 1, 2]], ids[:, [0, 2, 3]]])
        c = flat_[tris]
        uv = np.stack([fx + (c[:, :, 0] / 0.26 + 0.5) * fw, fy + (1 - c[:, :, 1] / 0.36) * fh], 2)
        body.add(flat_, tris, uv, HEAD, rest=head_rest, soften=((0, 0.14, -0.05), 0.6))

    def eyes(self, size=1.0, slant=0.014, open_=1.0, brow=(0.193, 0.21, 0.214)):
        """Big, slanted and lit from inside, with a dark pupil and a heavy lash. They sit on the eye bone, so a blink closes all of it."""
        body, light = self.body, self.light
        for s in (1, -1):
            inner, width = 0.017, 0.062 * size
            middle = lambda u: EYE_Y + slant * u - 0.008
            top = lambda u: middle(u) + 0.027 * np.sin(PI * (0.14 + 0.72 * np.clip(u, 0, 1))) ** 0.6 * open_
            low = lambda u: middle(u) - 0.024 * np.sin(PI * np.clip(u, 0, 1)) ** 0.7
            at_eye = lambda x, y, lift: np.stack([s * x, y - EYE_Y, face_depth(s * x, y) + lift], -1)
            eye_rest = place(0, HEAD_Y + EYE_Y, 0)
            u, v = np.meshgrid(np.linspace(0, 1, 9), np.linspace(0, 1, 3))
            white = at_eye(inner + width * u, lerp(low(u), top(u), v), 0.004)
            light.grid(white[:, ::s], lambda u, v: (u * 0, v * 0), EYES, wrap=False, rest=eye_rest, shade=np.repeat([0.3, 0.26, 0.12], 9), flip=False)
            rings, angle = np.array([0, 0.34, 0.36, 0.78, 1.0]), np.arange(12) / 12 * 2 * PI
            cx, cy = inner + width * 0.5, EYE_Y - 0.0015
            ix, iy = cx + np.outer(rings, np.cos(angle)) * 0.0165, cy + np.outer(rings, np.sin(angle)) * 0.0235
            uu = (ix - inner) / width
            iy = np.clip(iy, low(uu) + 0.0005, top(uu) - 0.0005)
            glow = lerp(1.0, 0.42, smooth(-0.6, 0.9, np.outer(rings, np.sin(angle)))) * np.array([0.02, 0.02, 1, 1, 0.5])[:, None]
            light.grid(at_eye(ix, iy, 0.0065)[:, ::-s], lambda u, v: (u * 0, v * 0), EYES, rest=eye_rest, shade=glow[:, ::-s].ravel(), flip=False)
            shine = np.array([[-0.0075, 0.007], [0.0, 0.0085], [0.0005, 0.015], [-0.007, 0.0145]])
            body.solid(at_eye(cx + shine[:, 0] * s, cy + shine[:, 1], 0.0095), [[0, 1, 2], [0, 2, 3]], at_swatch('white'), EYES, flip=False, rest=eye_rest)
            lash = [[*at_eye(inner + width * k, top(k) + b, 0.0065), r, 0.005] for k, b, r in ((-0.04, -0.004, 0.002), (0.2, 0.001, 0.0055), (0.5, 0.002, 0.0075), (0.8, 0.001, 0.0085), (1.02, -0.001, 0.0075), (1.2, 0.012, 0.001))]
            body.tube(lash, front, 5, 9, ink, EYES, rest=eye_rest)
            line = [[s * bx, by, face_depth(s * bx, by) + 0.003, r, 0.005] for bx, by, r in zip((0.014, 0.045, 0.084), brow, (0.006, 0.0075, 0.001))]
            body.tube(line, front, 5, 4, at_swatch('hairdark'), HEAD, rest=head_rest)

    def lock(self, a, length, width, flare, curl=0.0, top=0.3, lift=0.0, region='hair', n=6, tuck=0.0):
        """One pointed clump of hair. a: angle around the head, 0 is the front, positive is left."""
        body, light = self.body, self.light
        def at_(r, y, turn, w):
            return [math.sin(a + turn) * r * 0.97, y, math.cos(a + turn) * r, w, w * 0.4]
        r0 = 0.147 + lift
        path = [at_(0.115 + lift, top, 0, width * 0.55), at_(r0, top - length * 0.22, curl * 0.1, width), at_(r0 + 0.006 + flare * 0.1, top - length * 0.48, curl * 0.45, width * 1.02),
                at_(r0 - 0.004 + flare * 0.35 - tuck, top - length * 0.72, curl * 0.9, width * 0.72), at_(r0 + flare * 0.75 - tuck, top - length * 0.9, curl * 1.3, width * 0.36), at_(r0 + flare * 1.25 - tuck, top - length, curl * 1.7, 0.001)]
        ridge = lambda p, ang, v: p + (p - p.mean(1, keepdims=True)) * (0.5 * np.clip(np.sin(ang), 0, 1) ** 4)[..., None]
        body.tube(path, (math.sin(a), 0, math.cos(a)), 6, n, on(region, lambda u, v: (u * 2) % 1.0001), HEAD, cap=False, shape=ridge, sway=lambda p: smooth(0.12, -0.2, p[:, 1]) * 0.2, rest=head_rest)

    def hair(self, swirl=1):
        """Broad pointed clumps in two layers over a dark cap, all flowing back with the wind."""
        body, light = self.body, self.light
        lock = self.lock
        def cap_(u, v):
            a = lerp(1.2, PI * 2 - 1.2, u)
            return np.stack([np.sin(a) * (0.126 + 0.012 * v), 0.33 - 0.3 * v, np.cos(a) * (0.134 + 0.01 * v)], -1)
        body.cloth(cap_, 10, 2, on('underhair'), at_swatch('hairdark'), HEAD, thick=0.02, rim=at_swatch('hairdark'), rest=head_rest)
        m = swirl
        lock(m * -0.86, 0.2, 0.038, 0.02, m * -0.2); lock(m * -0.45, 0.135, 0.036, 0.016, m * -0.3, lift=0.006)
        lock(m * 0.05, 0.15, 0.03, 0.014, m * -0.2, lift=0.002); lock(m * 0.42, 0.12, 0.03, 0.016, m * 0.3, lift=0.006); lock(m * 0.82, 0.18, 0.038, 0.018, m * 0.25)
        lock(1.12, 0.4, 0.04, 0.03, -0.16, n=8); lock(-1.12, 0.37, 0.04, 0.03, 0.16, n=8)
        for a, length, flare, curl in ((1.5, 0.42, 0.06, 0.12), (1.95, 0.5, 0.09, 0.14), (2.42, 0.47, 0.13, 0.12), (2.88, 0.56, 0.1, 0.05), (3.36, 0.5, 0.14, -0.08), (3.84, 0.55, 0.1, -0.12), (4.3, 0.46, 0.12, -0.14), (4.76, 0.43, 0.06, -0.12)):
            lock(a, length, 0.052, flare, curl, lift=0.012, n=7)
        for a, length, flare in ((1.75, 0.52, 0.03), (2.2, 0.6, 0.05), (2.65, 0.64, 0.06), (3.12, 0.66, 0.05), (3.6, 0.63, 0.06), (4.08, 0.59, 0.05), (4.52, 0.52, 0.03)):
            lock(a, length, 0.05, flare, 0.0, region='underhair', n=5)

    def hat(self):
        """A wavy brim with a wired edge, and a crooked crown that has been sat on more than once."""
        body, light = self.body, self.light
        hat, reach_ = HAT, 36
        a = np.arange(reach_) / reach_ * 2 * PI
        profile = np.array([[0.12, -0.013], [0.3, -0.017], [0.432, -0.013], [0.446, 0.002], [0.432, 0.017], [0.3, 0.013], [0.15, 0.024]])
        r, y = profile[:, :1], profile[:, 1:]
        k = (r / 0.44) ** 2
        wide = 1 + 0.05 * np.sin(a * 2 + 0.6) * k
        lift_ = k * (-0.048 * np.cos(2 * a) + 0.022 * np.sin(a * 3 + 1) + 0.012 * np.sin(a * 5 + 2))
        points = np.stack([np.sin(a) * r * wide, y + lift_, np.cos(a) * r * wide], 2)
        around_brim = lambda u, v: abs(((u * 4) % 2.0001) - 1)
        body.grid(points[:4], on('under', around_brim, lambda u, v: 1 - v), HEAD, at=hat, rest=head_rest, vs=np.array([0, 0.55, 0.94, 1.0]), flip=False)
        body.grid(points[3:], on('brim', around_brim), HEAD, at=hat, rest=head_rest, vs=np.array([0, 0.06, 0.5, 1.0]), flip=False)
        crown = [[0, -0.005, 0, 0.17], [0, 0.07, -0.002, 0.16], [0.004, 0.17, -0.008, 0.136], [0.016, 0.27, -0.03, 0.115], [0.036, 0.37, -0.075, 0.09],
                 [0.03, 0.47, -0.14, 0.07], [-0.015, 0.54, -0.225, 0.046], [-0.06, 0.545, -0.31, 0.028], [-0.085, 0.5, -0.37, 0.006]]

        def crumple(p, a, v):
            push = 0
            for at_, size, turn in ((0.3, 0.07, 0.4), (0.5, 0.15, 2.2), (0.68, 0.15, 1.2)):
                line = at_ + 0.05 * np.sin(a + turn)
                push = push + size * (bump(v, line + 0.03, 0.045) - 1.1 * bump(v, line - 0.035, 0.035)) * (0.65 + 0.35 * np.sin(a - turn))
            return p + (p - p.mean(1, keepdims=True)) * push[..., None]
        body.tube(crown, front, 14, 19, on('crown', lambda u, v: abs(u * 2 - 1), lambda u, v: 1 - v), HEAD, at=hat, rest=head_rest, shape=crumple, sway=lambda p: smooth(0.25, 0.55, p[:, 1]) * 0.22, cap=False)
        body.loft([[0.012, 0.172, 0.172], [0.018, 0.182, 0.182], [0.062, 0.175, 0.175], [0.07, 0.158, 0.158]], 16, 3, at_swatch('accent'), HEAD, at=hat, rest=head_rest, cap=False)
        for y, r in ((0.02, 0.181), (0.062, 0.174)):
            body.loft([[y - 0.006, r, r], [y, r + 0.007, r + 0.007], [y + 0.006, r, r]], 16, 2, trim, HEAD, at=hat, rest=head_rest, cap=False)
        badge = hat @ place(-0.1, 0.045, 0.156, 0, -0.6, 0)
        body.tube([[math.sin(k * PI / 4) * 0.036, math.cos(k * PI / 4) * 0.036, 0, 0.009] for k in range(9)], front, 4, 10, trim, HEAD, at=badge, rest=head_rest, cap=False)
        self.gem(badge @ place(0, 0, 0.004), 0.025, 0.033, HEAD, head_rest)
        tip = hat @ place(-0.09, 0.452, -0.385)
        body.tube([[0, 0.045, 0.01, 0.003], [0, 0.02, 0, 0.003]], front, 4, 1, trim, HEAD, at=tip, sway=0.22, rest=head_rest, cap=False)
        five = [[math.sin(k * PI / 5) * r, math.cos(k * PI / 5) * r, 0] for k in range(10) for r in [0.042 if k % 2 == 0 else 0.019]]
        body.solid(np.array(five + [[0, 0, 0.014], [0, 0, -0.014]]), [t for k in range(10) for t in ([k, 10, (k + 1) % 10], [(k + 1) % 10, 11, k])], trim, HEAD, at=tip @ place(0, -0.018, 0, 0, 0.5, 0), sway=0.22, rest=head_rest)

    def feather(self):
        """Tucked in the hat's band."""
        body, light = self.body, self.light
        hat = HAT

        def feather(u, v):
            w = 0.034 * np.sin(PI * np.clip(v, 0.02, 1) ** 0.8) ** 0.7
            return np.stack([-0.165 - 0.05 * v ** 2 + (u - 0.5) * 0.3 * w, 0.03 + 0.24 * v - 0.05 * v ** 3, 0.03 - 0.19 * v ** 1.4 + (u * 2 - 1) * w], -1)
        body.cloth(feather, 2, 7, at_swatch('accent'), at_swatch('accent'), HEAD, thick=0.008, at=hat, rest=head_rest, rim=at_swatch('lining'))

    def hands(self):
        """Separate fingers melted into one glove: the open left hand, and the fist around the staff."""
        body, light = self.body, self.light
        glove = at_swatch('glove')
        raw = Mesh()
        raw.tube([[0, -0.035, 0, 0.026, 0.021], [0, 0.02, 0, 0.034, 0.02], [0, 0.06, 0, 0.043, 0.018], [0, 0.092, 0, 0.036, 0.013]], front, 12, 8, glove, HAND)
        for x, y, dx, length, r in ((-0.031, 0.078, -0.02, 0.086, 0.0115), (-0.0105, 0.086, -0.006, 0.096, 0.012), (0.011, 0.084, 0.01, 0.09, 0.0115), (0.031, 0.074, 0.027, 0.072, 0.0105)):
            raw.tube([[x, y - 0.02, 0, r], [x + dx * 0.4, y + length * 0.45, -0.006, r], [x + dx, y + length, 0.014, r * 0.62]], front, 8, 8, glove, HAND)
        raw.tube([[-0.018, 0.0, 0.006, 0.016], [-0.045, 0.032, 0.012, 0.0145], [-0.068, 0.062, 0.022, 0.0125], [-0.078, 0.086, 0.026, 0.008]], front, 8, 8, glove, HAND)
        points, faces = fuse(raw, 0.0042, 400)
        body.solid(points, faces, glove, HAND)
        body.loft([[-0.04, 0.034, 0.03], [-0.032, 0.041, 0.037], [-0.02, 0.041, 0.036], [-0.014, 0.034, 0.029]], 10, 3, trim, HAND, cap=False)
        raw = Mesh()
        raw.tube([[-0.03, -0.048, -0.02, 0.02, 0.028], [-0.036, 0, -0.022, 0.023, 0.036], [-0.032, 0.046, -0.02, 0.018, 0.03]], front, 10, 6, glove, STAFF)
        raw.tube([[-0.034, 0, -0.03, 0.024], [-0.036, 0.004, -0.075, 0.027]], (0, 1, 0), 8, 3, glove, STAFF)
        for k in range(4):
            y = 0.038 - k * 0.025
            raw.tube([[-0.036, y, 0.002, 0.0125], [-0.02, y, 0.031, 0.0125], [0.013, y - 0.001, 0.034, 0.012], [0.034, y - 0.002, 0.012, 0.0115], [0.024, y - 0.003, -0.012, 0.009]], (0, 1, 0), 8, 10, glove, STAFF)
        raw.tube([[-0.032, 0.03, -0.034, 0.016], [0.0, 0.05, -0.036, 0.0145], [0.03, 0.056, -0.012, 0.0095]], (0, 1, 0), 8, 8, glove, STAFF)
        points, faces = fuse(raw, 0.0042, 300, 1)
        body.solid(points, faces, glove, STAFF)

    def shaft(self):
        """Gnarled wood bound in metal."""
        body, light = self.body, self.light
        metal = on('metal')
        body.tube([[0, -0.9, 0, 0.0125], [0.012, -0.6, 0.004, 0.015], [-0.008, -0.3, -0.003, 0.0165], [0.0, 0.0, 0, 0.0165], [0.008, 0.3, -0.004, 0.0175], [-0.004, 0.55, 0.002, 0.018], [0, 0.78, 0, 0.021]], front, 7, 14,
                  on('shaft', fv=lambda u, v: (v * 2) % 1.0001), STAFF, cap=False)
        body.tube([[0, -0.935, 0, 0.001], [0, -0.9, 0, 0.017], [0, -0.85, 0, 0.024], [0, -0.835, 0, 0.026], [0, -0.82, 0, 0.012]], front, 7, 5, trim, STAFF, cap=False)
        body.loft([[0.7, 0.018, 0.018], [0.72, 0.033, 0.033], [0.735, 0.034, 0.034], [0.75, 0.022, 0.022], [0.79, 0.024, 0.024], [0.81, 0.042, 0.042], [0.83, 0.042, 0.042], [0.86, 0.016, 0.016]], 8, 8, trim, STAFF, cap=False)
        body.tube([[0, 0.09, 0, 0.018], [0, 0.105, 0, 0.0235], [0, 0.19, 0, 0.0235], [0, 0.205, 0, 0.018]], front, 7, 3, at_swatch('accent'), STAFF, cap=False)

    def horn(self, start, end, radius, size, n, sides=6, grow=0.0):
        """An arc of metal around the crystal."""
        body, light = self.body, self.light
        rows = []
        for q in np.linspace(0, 1, 11):
            a = lerp(start, end, q)
            r = radius + grow * abs(2 * q - 1) ** 2
            rows.append([0, -math.cos(a) * r, math.sin(a) * r, size * math.sin(PI * (0.04 + 0.92 * q)) ** 0.75 + 0.001, 0.55 * size * math.sin(PI * (0.04 + 0.92 * q)) + 0.001])
        body.tube(rows, (1, 0, 0), sides, n, on('metal', lambda u, v: abs(((u + 0.25) % 1.0001) * 2 - 1)), STAFF, at=TURNED, cap=False)

    def thorn(self, path):
        """A spike on the staff's head: rows of [y, z, radius]."""
        self.body.tube([[0, *p] for p in path], (1, 0, 0), 5, 4, trim, STAFF, at=TURNED, cap=False)

    def ribbon(self):
        body, light = self.body, self.light
        def ribbon(u, v):
            return np.stack([(u * 2 - 1) * (0.016 + 0.016 * v), 0.72 - 0.36 * v, -0.022 - 0.13 * v + 0.02 * np.sin(v * 6)], -1)
        body.cloth(ribbon, 1, 7, at_swatch('accent'), at_swatch('accent'), STAFF, thick=0.007, rim=at_swatch('lining'), sway=lambda p: smooth(0.72, 0.4, p[:, 1]) * 0.4)

    def crystal(self):
        self.gem(place(0, 0, 0), 0.062, 0.135, CRYSTAL)
        for k in range(3):
            self.gem(place(math.sin(k * 2.1) * 0.1, 0.05 - k * 0.045, math.cos(k * 2.1) * 0.1, 0.3), 0.013, 0.032, CRYSTAL, sides=4)


# ---- finishing ----
def occlusion(parts):
    """Darken creases: how much of the sky above each vertex is blocked nearby, on the standing mage."""
    base, points, faces = 0, [], []
    for p in parts:
        points.append(p['world'])
        faces.append(p['tris'] + base)
        base += len(p['world'])
    points, faces = np.concatenate(points), np.concatenate(faces)
    tree = BVHTree.FromPolygons(points.tolist(), faces.tolist())
    rng = np.random.default_rng(7)
    rays = rng.normal(size=(28, 3))
    rays /= np.linalg.norm(rays, axis=1, keepdims=True)
    normals = np.concatenate([p['world_normal'] for p in parts])
    starts, result = (points + normals * 0.006).tolist(), np.empty(len(points))
    for i, (start, n) in enumerate(zip(starts, normals)):
        ways = rays + n * 1.05
        blocked = 0.0
        for way in (ways / np.linalg.norm(ways, axis=1, keepdims=True)).tolist():
            hit = tree.ray_cast(start, way, 0.13)
            if hit[0] is not None:
                blocked += 1 - hit[3] / 0.13
        result[i] = blocked / len(rays)
    return 1 - 0.62 * smooth(0.12, 0.75, result)


def write_glb(path, meshes, atlas, show):
    """show goes along in the scene's extras, for src/scene/mage.ts."""
    image = bpy.data.images.new('atlas', ATLAS, ATLAS, alpha=False)
    image.pixels = np.concatenate([atlas[::-1], np.ones((ATLAS, ATLAS, 1))], 2).astype(np.float32).ravel()
    image.filepath_raw, image.file_format = path + '.png', 'PNG'
    image.save()
    with open(path + '.png', 'rb') as f:
        png = f.read()
    os.remove(path + '.png')
    bpy.data.images.remove(image)
    blob, views, accessors, gltf_meshes = b'', [], [], []

    def store(data, target=None):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), **({'target': target} if target else {})})
        blob += data
        return len(views) - 1

    def accessor(array, kind, code, normalised=False, target=34962):
        entry = {'bufferView': store(array.tobytes(), target), 'componentType': code, 'count': len(array), 'type': kind}
        if normalised:
            entry['normalized'] = True
        if kind == 'VEC3':
            entry |= {'min': array.min(0).tolist(), 'max': array.max(0).tolist()}
        accessors.append(entry)
        return len(accessors) - 1

    for name, mesh, textured in meshes:
        base, tris = 0, []
        for p in mesh.parts:
            tris.append(p['tris'] + base)
            base += len(p['position'])
        whole = lambda key: np.concatenate([p[key] for p in mesh.parts])
        tint, share = np.clip(whole('tint'), 0, 1), np.round(np.clip(whole('share'), 0, 1) * 255)
        zeros = np.zeros_like(share)
        attributes = {
            'POSITION': accessor(whole('position').astype('<f4'), 'VEC3', 5126),
            'NORMAL': accessor(whole('normal').astype('<f4'), 'VEC3', 5126),
            'COLOR_0': accessor((np.stack([tint, tint, tint, np.ones_like(tint)], 1) * 255).round().astype('u1'), 'VEC4', 5121, True),
            'JOINTS_0': accessor(np.pad(whole('joints'), ((0, 0), (0, 2))).astype('u1'), 'VEC4', 5121),
            'WEIGHTS_0': accessor(np.stack([255 - share, share, zeros, zeros], 1).astype('u1'), 'VEC4', 5121, True),
        }
        if textured:
            attributes['TEXCOORD_0'] = accessor((whole('uv') / ATLAS * 65535).round().astype('<u2'), 'VEC2', 5123, True)
            attributes['_SWAY'] = accessor(whole('sway').astype('<f4'), 'SCALAR', 5126)
        index = accessor(np.concatenate(tris).astype('<u2').ravel(), 'SCALAR', 5123, target=34963)
        gltf_meshes.append({'name': name, 'primitives': [{'attributes': attributes, 'indices': index, **({'material': 0} if textured else {})}]})
        log(f'  {name}: {sum(map(len, tris))} triangles, {base} vertices')
    picture = store(png)
    blob += b'\0' * (-len(blob) % 4)
    document = {
        'asset': {'version': '2.0', 'generator': 'art/build.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(meshes))), 'extras': show}],
        'nodes': [{'name': m['name'], 'mesh': i} for i, m in enumerate(gltf_meshes)], 'meshes': gltf_meshes,
        'materials': [{'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}}}], 'textures': [{'source': 0, 'sampler': 0}],
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
        'images': [{'bufferView': picture, 'mimeType': 'image/png'}], 'buffers': [{'byteLength': len(blob)}], 'bufferViews': views, 'accessors': accessors,
    }
    text = json.dumps(document, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(blob)))
        f.write(struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(blob), 0x004E4942) + blob)
    log(f'  {path}: {(28 + len(text) + len(blob)) // 1024} KB, atlas {len(png) // 1024} KB')


def colours(coat, trim, accent, glow, shine=0xD8FFFF):
    night = 0x140F28
    hexed = lambda c: int(round(c[0] * 255)) << 16 | int(round(c[1] * 255)) << 8 | int(round(c[2] * 255))
    hair = hexed(mix(accent, glow, 0.3))
    return {
        'skin': rgb(0xF4C6A4), 'skinshade': rgb(0xC98672), 'shade': rgb(0xA0626A), 'blush': rgb(0xE88F78), 'coat': rgb(coat), 'coatdark': mix(coat, night, 0.45), 'cloak': mix(coat, 0xFFFFFF, 0.06),
        'mantle': mix(coat, night, 0.2), 'jacket': mix(coat, night, 0.35), 'jacketdark': mix(coat, night, 0.75), 'shirt': mix(accent, night, 0.45), 'trousers': mix(coat, night, 0.68), 'trim': rgb(trim), 'trimdark': mix(trim, 0x3A1C30, 0.55),
        'trimlight': mix(trim, 0xFFFFFF, 0.35), 'accent': rgb(accent), 'accentdark': mix(accent, night, 0.5), 'lining': mix(accent, night, 0.3), 'leather': rgb(0x5A352B), 'boot': rgb(0x3A2632), 'glove': rgb(0x35253A),
        'wood': rgb(0x573540), 'wooddark': rgb(0x39222F), 'ink': rgb(0x120A1C), 'hair': rgb(hair), 'hairdark': mix(hair, night, 0.42), 'hairdeep': mix(hair, night, 0.65), 'hairlight': mix(hair, shine, 0.22),
        'page': rgb(0xEADBBE), 'night': rgb(night), 'white': rgb(0xFFFFFF), 'brimshade': mix(coat, night, 0.6), 'underline': mix(trim, night, 0.6),
    }
