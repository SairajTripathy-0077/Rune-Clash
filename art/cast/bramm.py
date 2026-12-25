"""Bramm the Late: a mountain with a beard. He casts grand earth spells, so slowly that a bird has nested on his head."""
from figure import *

LOOK = {'coat': 0xA9794A, 'trim': 0xE2C48C, 'accent': 0x7C8F3E, 'glow': 0xFFB52E,
        'colours': {'skin': 0xE9A982, 'skinshade': 0xB76A55, 'glove': 0xDC9A74, 'hair': 0xC8622C, 'hairdark': 0x9A4224, 'hairdeep': 0x5E2620, 'hairlight': 0xEA9450, 'trousers': 0x7A5440, 'boot': 0x6B4632, 'leather': 0x70472F,
                    'wood': 0x7D5638, 'wooddark': 0x55382B, 'fur': 0xE6DAC4, 'pelt': 0xB59C82, 'furdark': 0xA3917F, 'iron': 0x8790A3, 'stone': 0xCFC8B8, 'stonedark': 0x827C82, 'moss': 0x86A83C, 'grey': 0xDCCFC0,
                    'bird': 0xF0603C, 'nose': 0xE08A6A, 'rope': 0xD8B87E, 'horn': 0xF0DFB8}}
SHOW = {'scale': 1.18, 'idle': {
    'hips': [0, 0.875, -0.05], 'pelvis': [0.1, -0.18, 0.02], 'chest': [0.32, -0.12, -0.02], 'head': [0.1, 0.04, 0.03], 'left': [0.45, 0.88, 0.2], 'palm': [2.7, 0.7, 0.15],
    'grip': [-0.5, 1.05, 0.25], 'staff': [0.03, 0, 0.19], 'feet': [[0.25, 0.1, 0.08, 0, 0.45], [-0.26, 0.1, -0.05, 0, -0.55]]}}
SWATCHES += ['fur', 'pelt', 'iron', 'stone', 'moss', 'grey', 'bird', 'nose', 'rope']
REGIONS |= {'jerkin': (0, 192, 192, 192, 96, 96), 'skirt': (192, 192, 192, 96, 128, 64), 'tabard': (288, 16, 64, 176, 32, 88), 'stone': (352, 16, 96, 176, 96, 176), 'horn': (448, 16, 64, 176, 32, 88),
            'cap': (384, 192, 128, 56, 128, 56), 'wrap': (384, 248, 128, 72, 64, 36), 'fur': (0, 456, 256, 56, 128, 28), 'hem': (384, 344, 128, 40, 64, 28), 'plait': (384, 320, 96, 24, 96, 24)}

half = lambda u, v: 1 - abs(2 * u - 1)  # both sides of the figure share one painting: 0 in front, 1 behind
spine = lambda p: (np.where(p[:, 1] < 1.2, HIPS, CHEST), CHEST, np.where(p[:, 1] < 1.2, smooth(1.0, 1.2, p[:, 1]), 0))
drape = lambda p: (CHEST, np.where(p[:, 0] > 0, ARM, ARM + 1), smooth(0.14, 0.4, abs(p[:, 0])) * 0.7)
stride = lambda p: (HIPS, np.where(p[:, 0] > 0, THIGH, THIGH + 1), smooth(0.98, 0.6, p[:, 1]) * smooth(0.06, 0.2, abs(p[:, 0])) * np.where(p[:, 2] > 0, 0.74, 0.5))
ridge = lambda p, a, v: p + (p - p.mean(1, keepdims=True)) * (0.45 * np.clip(np.sin(a), 0, 1) ** 4)[..., None]
# His own marks, not historical runes: mountain, peaks, hourglass, stair, gem
RUNES = [[(-0.9, -0.8), (0, 0.9), (0.9, -0.8), (-0.9, -0.8)], [(-1, -0.7), (-0.45, 0.7), (0, -0.2), (0.45, 0.7), (1, -0.7)], [(-0.8, 0.9), (0.8, 0.9), (-0.8, -0.9), (0.8, -0.9), (-0.8, 0.9)],
         [(-0.9, -0.9), (-0.9, 0), (0, 0), (0, 0.9), (0.9, 0.9)], [(0, 1), (0.8, 0), (0, -1), (-0.8, 0), (0, 1)]]


def tuft(f, path, out, width, bind, region='fur', around=5, along=3, sway=0.0, rest=None, flat_=0.45):
    """A pointed clump of fur or beard through the points of path."""
    shape = np.array([0.7, 1, 0.75, 0.01]) if len(path) == 4 else np.array([0.6, 0.95, 1, 0.75, 0.42, 0.01])
    f.body.tube([[*p, width * k, width * k * flat_] for p, k in zip(path, shape)], out, around, along, on(region, half), bind, cap=False, shape=ridge, sway=sway, rest=rest)


def rune(f, k, at, size, bone, rest=None, thick=0.006):
    """A mark that glows, scratched as if by an axe: straight strokes only."""
    points = [(x * size * 0.6, y * size) for x, y in RUNES[k % len(RUNES)]]
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        f.light.tube([[ax, ay, 0, thick, 0.004], [bx, by, 0, thick, 0.004]], front, 3, 1, lambda u, v: (u * 0, v * 0), bone, at=at, rest=rest, shade=0.85)


def pelt(u, v):
    """The surface of the fur mantle: high at the nape, broad over the shoulders, open for the beard."""
    a = lerp(0.56, PI * 2 - 0.56, u)
    back = 0.5 - 0.5 * np.cos(a)
    r = sample([[0.13, 0.12, 1.55], [0.23, 0.18, 1.59], [0.35, 0.23, 1.545], [0.43, 0.26, 1.43], [0.455, 0.275, 1.3], [0.44, 0.27, 1.2]], v)
    return np.stack([np.sin(a) * r[..., 0], r[..., 2] + 0.09 * back * (1 - v) - 0.1 * v * (1 - back), np.cos(a) * (r[..., 1] + 0.05 * back) - 0.02], -1)


def mantle(f):
    f.body.cloth(pelt, 20, 4, at_swatch('pelt'), at_swatch('leather'), drape, thick=0.05, rim=at_swatch('pelt'))
    rng = np.random.default_rng(3)
    for v, n, long in ((0.12, 15, 0.3), (0.36, 18, 0.36), (0.62, 21, 0.38), (0.88, 23, 0.42)):
        for k in range(n):
            u, turn = (k + 0.5 + rng.uniform(-0.25, 0.25)) / n, rng.uniform(-1, 1) * 0.022
            at_ = lambda dv, lift, du=0.0: pelt(np.array(u + du), np.array(min(v + dv, 1.0))) + out * lift - np.array([0, max(v + dv - 1, 0) * 0.45, 0])
            a = lerp(0.56, PI * 2 - 0.56, u)
            out = np.array([math.sin(a) * 0.9, 0.35, math.cos(a)])
            size = long * rng.uniform(0.75, 1.25)
            tuft(f, [at_(-0.1, 0.0), at_(size * 0.2, 0.05), at_(size * 0.65, 0.052, turn), at_(size * 1.1, 0.075, turn * 2.6)], out, 0.062, drape, 'fur' if v < 0.5 else 'hem', sway=0.05 if v > 0.8 else 0, flat_=0.55)


def body(f):
    f.body.loft([[0.78, 0.25, 0.2], [0.88, 0.29, 0.235, 0, 0.01], [1.0, 0.305, 0.262, 0, 0.02], [1.1, 0.305, 0.262, 0, 0.022], [1.22, 0.29, 0.24, 0, 0.012], [1.34, 0.27, 0.2], [1.44, 0.21, 0.155, 0, -0.01], [1.52, 0.1, 0.1], [1.58, 0.06, 0.06]],
                20, 9, on('jerkin', half, lambda u, v: 1 - v), spine)
    f.body.loft([[-0.05, 0.306, 0.268], [-0.045, 0.325, 0.288], [0.045, 0.325, 0.288], [0.05, 0.306, 0.268]], 22, 3, on('belt', lambda u, v: half(u, v) * 0.99), HIPS, cap=False, at=place(0, 0.985, 0.02))
    # A long tunic of heavy leather, and an apron over its opening
    def skirt(u, v):
        a = lerp(0.12, PI * 2 - 0.12, u)
        fold = 1 + 0.1 * v * np.cos(a * 9)
        return np.stack([np.sin(a) * (0.3 + 0.07 * v) * fold, 0.99 - (0.42 + 0.03 * np.cos(a * 9)) * v, 0.02 + np.cos(a) * (0.262 + 0.05 * v) * fold], -1)
    f.body.cloth(skirt, 36, 3, on('skirt', half), at_swatch('trousers'), stride, thick=0.016, sway=lambda p: smooth(0.9, 0.55, p[:, 1]) * 0.1)
    apron = lambda u, v: np.stack([(u * 2 - 1) * (0.085 + 0.03 * v), 0.97 - 0.47 * v - 0.05 * v ** 6 * (1 - abs(u * 2 - 1)), 0.31 + 0.065 * v - 0.012 * (u * 2 - 1) ** 2], -1)
    f.body.cloth(apron, 4, 5, on('tabard'), at_swatch('leather'), stride, thick=0.018, sway=lambda p: smooth(0.9, 0.5, p[:, 1]) * 0.12)
    buckle = place(0, 0.985, 0.312, -0.04)
    f.body.loft([[-0.02, 0.082, 0.082], [0.012, 0.086, 0.086], [0.024, 0.072, 0.072], [0.018, 0.064, 0.064]], 9, 3, at_swatch('stone'), HIPS, at=buckle @ place(0, 0, 0, PI / 2))
    curl = [[math.sin(a) * a * 0.0052, math.cos(a) * a * 0.0052, 0.022, 0.0075, 0.007] for a in np.linspace(1.2, 10.4, 15)]
    f.light.tube(curl, front, 4, 20, lambda u, v: (u * 0, v * 0), HIPS, at=buckle, shade=0.9)


def limbs(f):
    for i, s in enumerate((1, -1)):
        arm = arm_space(s)
        bend = lambda p: (np.where(p[:, 1] > -0.14, CHEST, ARM + i), np.where(p[:, 1] > -0.14, ARM + i, FOREARM + i), np.where(p[:, 1] > -0.14, smooth(0.06, -0.03, p[:, 1]), smooth(-0.19, -0.32, p[:, 1])))
        crease = lambda p, a, v: p + (p - p.mean(1, keepdims=True)) * (0.09 * np.sin(v * 26 + np.sin(a)))[..., None]
        f.body.tube([[0, 0.05, 0, 0.06], [0, 0, 0, 0.105], [0, -0.08, 0, 0.112], [0, -0.16, 0, 0.106], [0, -0.23, 0, 0.1], [0, -0.28, 0, 0.09], [0, -0.34, 0, 0.08]], front, 8, 7, at_swatch('accent'), bend, at=arm, cap=False, shape=crease)
        f.body.loft([[-0.285, 0.07, 0.07], [-0.3, 0.103, 0.107], [-0.36, 0.116, 0.12], [-0.45, 0.106, 0.11], [-0.53, 0.1, 0.104], [-0.545, 0.06, 0.06]], 9, 7, on('cuff', half), FOREARM + i, at=arm, cap=False)
        for y, r in ((-0.31, 0.112), (-0.515, 0.106)):
            f.body.loft([[y - 0.014, r - 0.006, r - 0.002], [y - 0.01, r + 0.008, r + 0.012], [y + 0.01, r + 0.008, r + 0.012], [y + 0.014, r - 0.006, r - 0.002]], 9, 3, at_swatch('iron'), FOREARM + i, at=arm, cap=False)
        for k, a in enumerate((-2.2, -0.9, 0.9, 2.2)):
            rune(f, k + i, arm @ place(math.sin(a) * 0.111, -0.41, math.cos(a) * 0.115, 0, a, 0), 0.045, FOREARM + i)

        leg = lambda p: (np.where(p[:, 1] > 0.7, HIPS, THIGH + i), np.where(p[:, 1] > 0.7, THIGH + i, SHIN + i), np.where(p[:, 1] > 0.7, smooth(0.99, 0.86, p[:, 1]), smooth(0.57, 0.43, p[:, 1])))
        f.body.tube([[s * 0.1, 0.98, 0, 0.1], [s * 0.115, 0.88, 0, 0.13], [s * 0.12, 0.75, 0.005, 0.125], [s * 0.12, 0.62, 0.012, 0.112], [s * 0.115, 0.5, 0.012, 0.1], [s * 0.11, 0.42, 0, 0.09]], front, 8, 6, at_swatch('trousers'), leg, cap=False)
        f.body.loft([[0.08, 0.066, 0.074, s * 0.105, 0], [0.14, 0.07, 0.078, s * 0.105, 0], [0.24, 0.088, 0.094, s * 0.108, -0.006], [0.36, 0.106, 0.11, s * 0.11, -0.006], [0.45, 0.1, 0.104, s * 0.11, 0]], 10, 6, on('wrap', half), SHIN + i, cap=False)
        for k in range(8):
            a = (k + 0.5) / 8 * 2 * PI
            at_ = lambda r, y: [s * 0.11 + math.sin(a) * r, y - 0.02 * (k % 2), math.cos(a) * r]
            tuft(f, [at_(0.075, 0.5), at_(0.125, 0.47), at_(0.142, 0.4), at_(0.165, 0.31)], (math.sin(a), 0.2, math.cos(a)), 0.066, SHIN + i)
        ankle = place(s * 0.08, 0.1, 0)
        f.body.tube([[s * 0.025, -0.045, -0.1, 0.04, 0.045], [s * 0.025, -0.02, -0.04, 0.08, 0.078], [s * 0.025, -0.034, 0.05, 0.088, 0.066], [s * 0.03, -0.045, 0.14, 0.092, 0.056], [s * 0.03, -0.054, 0.21, 0.07, 0.044], [s * 0.03, -0.056, 0.245, 0.015, 0.015]],
                    (0, 1, 0), 9, 8, at_swatch('boot'), FOOT + i, rest=ankle)
        f.body.tube([[s * 0.03 + math.sin(a) * 0.09, -0.092 + math.cos(a) * 0.112, 0.125 - 0.012 * math.cos(a), 0.02, 0.012] for a in np.linspace(-1.5, 1.5, 6)], front, 5, 5, at_swatch('iron'), FOOT + i, rest=ankle)
    # The usual hands, half as big again
    start = len(f.body.parts)
    f.hands()
    for p in f.body.parts[start:]:
        size = [1.75, 1.25, 1.9] if p['joints'][0, 0] == HAND else [1.6, 1.45, 1.6]
        p['position'], p['world'] = p['position'] * size, p['world'] * size


def beard(f):
    low = lambda p: smooth(1.3, 1.02, p[:, 1]) * 0.12
    for x, tip, w in ((-0.2, 1.24, 0.062), (0.2, 1.22, 0.062), (-0.13, 1.14, 0.07), (0.13, 1.12, 0.07), (-0.045, 1.06, 0.07), (0.05, 1.03, 0.07)):
        path = [[x * lerp(0.6, 1.05, k) + 0.025 * math.sin(k * 5 + x * 30) * k, lerp(1.53, tip, k), z - x * x * 1.5] for k, z in zip((0, 0.2, 0.42, 0.66, 0.86, 1), (0.09, 0.2, 0.26, 0.3, 0.325, 0.34))]
        tuft(f, path, front, w, spine, 'hair', 6, 7, low, flat_=0.6)
    # Two braids, plaited by swelling the tube to alternate sides
    for s in (-1, 1):
        plait = lambda p, a, v: p + (p - p.mean(1, keepdims=True)) * (0.22 * np.sin(v * 2 * PI * 5 + s * np.sign(np.cos(a)) * PI / 2))[..., None]
        path = [[s * 0.06, 1.5, 0.14, 0.03], [s * 0.085, 1.4, 0.262, 0.036], [s * 0.098, 1.28, 0.31, 0.036], [s * 0.1, 1.17, 0.335, 0.033], [s * 0.1, 1.1, 0.345, 0.026]]
        f.body.tube(path, front, 7, 15, on('plait', lambda u, v: v, half), spine, shape=plait, sway=low)
        f.body.loft([[-0.03, 0.036, 0.036], [-0.024, 0.048, 0.048], [0.024, 0.048, 0.048], [0.03, 0.036, 0.036]], 8, 3, at_swatch('iron'), spine, cap=False, at=place(s * 0.1, 1.11, 0.345, 0.15), sway=low)
        tuft(f, [[s * 0.1, 1.1, 0.345], [s * 0.1, 1.07, 0.35], [s * 0.1, 1.03, 0.353], [s * 0.094, 0.975, 0.358]], front, 0.038, spine, 'underhair', 6, 3, 0.12, flat_=0.8)
    # Upper beard and moustache are on the head and hide the roots of the rest: head and chest are measured from different origins, so no piece can blend them
    for a, long, w in ((-1.45, 0.24, 0.062), (1.45, 0.24, 0.062), (-1.0, 0.27, 0.062), (1.0, 0.27, 0.062), (-0.55, 0.26, 0.055), (0.55, 0.26, 0.055), (0.0, 0.25, 0.055)):
        ax, az = math.sin(a), math.cos(a)
        at_ = lambda r, y: [ax * r, y, az * r + 0.03 * az]
        tuft(f, [at_(0.09, 0.15 - 0.07 * az), at_(0.112, 0.11 - 0.06 * az), at_(0.132, 0.1 - long * 0.45), at_(0.15, 0.1 - long * 0.75), at_(0.165, 0.09 - long), at_(0.175, 0.07 - long * 1.15)], (ax, 0.2, az), w, HEAD, 'hair', 6, 6, rest=head_rest, flat_=0.6)
    for s in (-1, 1):
        tuft(f, [[s * -0.005, 0.082, 0.128], [s * 0.03, 0.082, 0.142], [s * 0.07, 0.062, 0.142], [s * 0.105, 0.035, 0.132], [s * 0.135, 0.032, 0.122], [s * 0.162, 0.055, 0.115]], (0, 0.4, 1), 0.032, HEAD, 'underhair', 7, 8, rest=head_rest, flat_=0.9)


def head(f):
    f.face()
    f.eyes(0.86, -0.008, 0.45, (0.186, 0.196, 0.19))
    # A big nose, and brows like eaves
    f.body.tube([[0, 0.165, 0.118, 0.012], [0, 0.14, 0.14, 0.02], [0, 0.112, 0.156, 0.032], [0, 0.092, 0.15, 0.028], [0, 0.082, 0.135, 0.012]], front, 9, 7, at_swatch('nose'), HEAD, rest=head_rest)
    for s in (-1, 1):
        f.body.tube([[s * 0.014, 0.1, 0.125, 0.012], [s * 0.029, 0.1, 0.138, 0.018], [s * 0.038, 0.102, 0.12, 0.01]], front, 6, 4, at_swatch('nose'), HEAD, rest=head_rest)
        for path, w in (([[0.008, 0.187, 0.14], [0.035, 0.2, 0.152], [0.07, 0.203, 0.142], [0.105, 0.196, 0.115], [0.135, 0.18, 0.1], [0.162, 0.152, 0.09]], 0.024), ([[0.02, 0.2, 0.135], [0.045, 0.212, 0.146], [0.075, 0.22, 0.135], [0.105, 0.222, 0.118], [0.135, 0.222, 0.105], [0.165, 0.214, 0.095]], 0.021)):
            tuft(f, [[s * x, y, z] for x, y, z in path], (0, 0.3, 1), w, HEAD, 'underhair', 6, 6, rest=head_rest, flat_=0.8)
    for a in (1.75, 2.6, 3.68, 4.53):
        f.lock(a, 0.26, 0.055, 0.05, top=0.24, n=5)
    # Leather cap, iron rim, horns
    f.body.loft([[0.2, 0.13, 0.138], [0.245, 0.136, 0.146], [0.295, 0.124, 0.134], [0.335, 0.09, 0.098], [0.352, 0.01, 0.01]], 16, 6, on('cap', half, lambda u, v: 1 - v), HEAD, cap=False, rest=head_rest)
    f.body.loft([[0.196, 0.128, 0.136], [0.2, 0.143, 0.153], [0.226, 0.146, 0.156], [0.232, 0.134, 0.144]], 16, 3, at_swatch('iron'), HEAD, cap=False, rest=head_rest)
    for s in (-1, 1):
        ringed = lambda p, a, v: p + (p - p.mean(1, keepdims=True)) * (0.2 * ((v * 9) % 1) * smooth(1, 0.7, v) - 0.06)[..., None]
        horn = [[s * 0.1, 0.25, -0.01, 0.062], [s * 0.2, 0.268, -0.02, 0.064], [s * 0.31, 0.25, -0.005, 0.058], [s * 0.41, 0.27, 0.035, 0.05], [s * 0.465, 0.35, 0.075, 0.039], [s * 0.465, 0.45, 0.095, 0.026], [s * 0.425, 0.54, 0.095, 0.002]]
        f.body.tube(horn, front, 8, 27, on('horn', half), HEAD, cap=False, shape=ringed, rest=head_rest)
        f.body.tube([[s * 0.118, 0.254, -0.012, 0.06], [s * 0.124, 0.255, -0.012, 0.08], [s * 0.15, 0.26, -0.015, 0.078], [s * 0.156, 0.262, -0.016, 0.058]], front, 9, 3, at_swatch('iron'), HEAD, cap=False, rest=head_rest)


def lodgers(f):
    """The bird on his head and the moss and mushrooms on his shoulder: they moved in while he was thinking."""
    nest = place(0, 0.345, -0.005)
    f.body.loft([[-0.035, 0.06, 0.06], [-0.01, 0.105, 0.105], [0.025, 0.122, 0.122], [0.045, 0.112, 0.112], [0.04, 0.085, 0.085], [0.005, 0.06, 0.06]], 11, 7, on('shaft', lambda u, v: (u * 3) % 1.0001), HEAD, at=nest, rest=head_rest)
    rng = np.random.default_rng(5)
    for k in range(13):
        a, y, r = k / 13 * 2 * PI, rng.uniform(-0.005, 0.045), rng.uniform(0.09, 0.115)
        turn = place(math.sin(a) * r, y, math.cos(a) * r, rng.uniform(-0.3, 0.3), a + rng.uniform(-0.3, 0.3), rng.uniform(-0.45, 0.45))
        f.body.tube([[-0.085, 0, -0.02, 0.006], [0, 0.004, 0.012, 0.0085], [0.085, 0, -0.02, 0.005]], front, 4, 2, at_swatch('wood' if k % 3 else 'rope'), HEAD, at=nest @ turn, rest=head_rest)
    bird = nest @ place(0.005, 0.055, 0.01, 0, 0.35, 0)
    f.body.loft([[-0.04, 0.02, 0.02], [-0.02, 0.06, 0.066], [0.02, 0.07, 0.076], [0.06, 0.056, 0.058, 0, 0.008], [0.09, 0.047, 0.048, 0, 0.016], [0.118, 0.03, 0.03, 0, 0.014], [0.126, 0.004, 0.004, 0, 0.012]], 8, 8, at_swatch('bird'), HEAD, at=bird, rest=head_rest)
    f.body.tube([[0, 0.084, 0.055, 0.014], [0, 0.08, 0.09, 0.001]], (0, 1, 0), 4, 1, at_swatch('rope'), HEAD, at=bird, rest=head_rest)
    f.body.tube([[0, 0.02, -0.05, 0.03, 0.014], [0, 0.05, -0.11, 0.026, 0.01], [0, 0.085, -0.165, 0.03, 0.007]], (0, 1, 0), 5, 3, at_swatch('leather'), HEAD, at=bird, rest=head_rest)
    for s in (-1, 1):
        f.body.tube([[s * 0.022, 0.098, 0.052, 0.002], [s * 0.026, 0.099, 0.058, 0.0085]], (0, 1, 0), 5, 1, ink, HEAD, at=bird, rest=head_rest)
        f.body.tube([[s * 0.055, 0.055, 0.02, 0.008, 0.016], [s * 0.07, 0.02, -0.02, 0.012, 0.03], [s * 0.05, 0.02, -0.1, 0.004, 0.006]], (0, 1, 0), 5, 4, at_swatch('leather'), HEAD, at=bird, rest=head_rest)
    lump = lambda p, a, v: p + np.stack([np.sin(a * 3 + 1) * 0.014 * (1 - v), -0.03 * np.sin(a * 5) * (1 - v), np.cos(a * 4) * 0.014 * (1 - v)], 2)
    f.body.loft([[-0.045, 0.125, 0.115], [0.0, 0.115, 0.105], [0.024, 0.07, 0.065], [0.03, 0.01, 0.01]], 15, 4, at_swatch('moss'), drape, cap=False, at=place(0.31, 1.625, -0.02, 0, 0, -0.45), shape=lump)
    for x, y, z, r, h in ((0.27, 1.63, 0.03, 0.05, 0.095), (0.345, 1.6, 0.0, 0.037, 0.065), (0.26, 1.65, -0.07, 0.032, 0.055)):
        at = place(x, y, z, 0.1, 0, -0.25)
        f.body.tube([[0, -0.02, 0, r * 0.4], [0, h, 0, r * 0.32]], front, 6, 1, at_swatch('fur'), drape, at=at, cap=False)
        f.body.loft([[h - 0.006, r * 0.3, r * 0.3], [h - 0.008, r, r], [h + r * 0.35, r * 0.85, r * 0.85], [h + r * 0.75, r * 0.1, r * 0.1]], 8, 4, at_swatch('bird'), drape, at=at)


def staff(f):
    """A holed standing stone on half a tree. The glowing rock turns inside the hole."""
    f.body.tube([[0, -1.03, 0, 0.03], [0.014, -0.7, 0.004, 0.03], [-0.012, -0.35, -0.004, 0.027], [0, 0, 0, 0.026], [0.012, 0.3, -0.004, 0.032], [-0.006, 0.52, 0.002, 0.042], [0, 0.7, -0.02, 0.05]], front, 7, 11, on('shaft', half, lambda u, v: (v * 3) % 1.0001), STAFF)
    f.body.loft([[-1.07, 0.02, 0.02], [-1.05, 0.038, 0.038], [-0.95, 0.042, 0.042], [-0.94, 0.028, 0.028]], 8, 3, at_swatch('iron'), STAFF)
    outline = np.array([(-0.02, 0.31), (0.06, 0.265), (0.12, 0.17), (0.148, 0.05), (0.15, -0.07), (0.14, -0.19), (0.1, -0.3), (0.04, -0.345), (-0.05, -0.345), (-0.115, -0.28), (-0.15, -0.16), (-0.155, -0.03), (-0.142, 0.1), (-0.12, 0.22), (-0.08, 0.3)])
    hole = outline / np.linalg.norm(outline, axis=1, keepdims=True)
    ring = lambda flat_, z: np.concatenate([flat_, np.full((len(flat_), 1), z)], 1)
    points = np.stack([ring(hole * 0.084, 0.045), ring(hole * 0.096, 0.062), ring(outline * 0.88, 0.06), ring(outline, 0.036), ring(outline, -0.036), ring(outline * 0.88, -0.06), ring(hole * 0.096, -0.062), ring(hole * 0.084, -0.045)], 1)
    n, m = points.shape[:2]
    j, i = [k.ravel() for k in np.meshgrid(np.arange(n), np.arange(m), indexing='ij')]
    quads = np.stack([j * m + i, j * m + (i + 1) % m, (j + 1) % n * m + (i + 1) % m, (j + 1) % n * m + i], 1)
    tris, flat_ = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]), points.reshape(-1, 3)
    x, y, w, h = REGIONS['stone'][:4]
    turned = place(0, CRYSTAL_Y, 0, 0, 0.25, 0)
    f.body.add(flat_, tris, np.stack([x + (flat_[tris][..., 0] / 0.32 + 0.5) * w, y + (0.47 - flat_[tris][..., 1] / 0.68) * h], 2), STAFF, at=turned)
    for back in (0, PI):  # both faces carry the runes
        face = turned @ place(0, 0, 0, 0, back, 0)
        f.light.tube([[math.sin(a) * 0.098, math.cos(a) * 0.098, 0.062, 0.008, 0.006] for a in np.linspace(0, 2 * PI, 13)], front, 4, 12, lambda u, v: (u * 0, v * 0), STAFF, at=face, cap=False, shade=0.8)
        for k, (rx, ry) in enumerate(((-0.075, -0.175), (0.0, -0.165), (0.075, -0.175), (-0.03, 0.185), (0.035, 0.18))):
            rune(f, k, face @ place(rx, ry, 0.061), 0.036, STAFF)
    # Lashed on with rope and iron, and grown over with moss
    for y, tilt in ((0.69, 0.0), (0.735, -0.25), (0.74, 0.28)):
        f.body.tube([[math.sin(a) * 0.128, 0, math.cos(a) * 0.074, 0.015] for a in np.linspace(0, 2 * PI, 13)], (0, 1, 0), 5, 12, at_swatch('rope'), STAFF, cap=False, at=place(0, y, 0, 0, 0.25, tilt))
    for y, r in ((0.6, 0.062), (0.5, 0.054)):
        f.body.loft([[-0.02, r * 0.8, r * 0.8], [-0.016, r, r], [0.016, r, r], [0.02, r * 0.8, r * 0.8]], 8, 3, at_swatch('iron'), STAFF, cap=False, at=place(0, y, 0))
    for s in (-1, 1):  # the trunk forks around the stone
        f.body.tube([[0, 0.54, 0, 0.035], [s * 0.085, 0.62, 0, 0.032], [s * 0.15, 0.72, 0.0, 0.026], [s * 0.172, 0.83, 0.0, 0.016], [s * 0.16, 0.91, 0.0, 0.002]], front, 6, 7, at_swatch('wood'), STAFF, cap=False, at=place(0, 0, 0, 0, 0.25, 0))
    drip = lambda p, a, v: p - np.stack([0 * a * v, (0.03 + 0.035 * np.sin(a * 3 + 1)) * (1 - v), 0 * a * v], 2)
    f.body.loft([[0, 0.082, 0.074], [0.03, 0.078, 0.066], [0.055, 0.04, 0.04], [0.06, 0.005, 0.005]], 12, 4, at_swatch('moss'), STAFF, cap=False, at=turned @ place(-0.02, 0.275, 0, 0, 0, -0.25), shape=drip)
    # The rock itself, rough and flat-sided
    rng = np.random.default_rng(11)
    for k in range(7):
        for (y0, r0), (y1, r1), tone in (((-0.075, 0.004), (-0.03, 0.05), 0.45), ((-0.03, 0.05), (0.035, 0.054), 0.75), ((0.035, 0.054), (0.08, 0.004), 1.0)):
            quad = np.array([[math.sin(b) * r, y, math.cos(b) * r] for y, r in ((y0, r0), (y1, r1)) for b in (k * 2 * PI / 7, (k + 1) * 2 * PI / 7)])
            f.light.add(quad, np.array([[0, 1, 3], [0, 3, 2]]), np.zeros((2, 3, 2)), CRYSTAL, shade=tone * rng.uniform(0.65, 1), flip=False)


def dress(f):
    body(f); limbs(f); mantle(f); beard(f); head(f); lodgers(f); staff(f)


def knot(s, along, across, wide, step, colour, dark):
    """Two strands that pass over and under each other, all along a band."""
    k = along * PI / step
    strand = lambda side: abs(across - side * wide * np.sin(k)) / np.sqrt(1 + (wide * PI / step * np.cos(k)) ** 2)
    for side, where in ((1, True), (-1, True), (1, abs((along / step) % 2 - 1) > 0.5)):
        s.fill((strand(side) < wide * 0.42) & where, dark)
        s.fill((strand(side) < wide * 0.24) & where, colour)


def spiral(s, x, y, r, turns, colour, hand=1):
    d = np.hypot(s.X - x, s.Y - y)
    s.fill((d < r) & ((d / r * turns - hand * np.arctan2(s.Y - y, s.X - x) / (2 * PI)) % 1 < 0.45), colour)


def paint(atlas, c):
    tan, dark = c['trim'], c['leather']
    s = Sheet(atlas, 'face', c['skin'])
    x, y = (s.X / s.w - 0.5) * 0.26, (1 - s.Y / s.h) * 0.36
    s.fill(np.hypot((abs(x) - 0.048) / 0.036, (y - 0.158) / 0.026) < 1, c['skinshade'], 0.75)
    s.fill(np.hypot((abs(x) - 0.062) / 0.03, (y - 0.112) / 0.017) < 1, c['nose'])
    s.fill(y > 0.186, c['skinshade'])
    s.done()

    # Jerkin: laced in front, a carved spiral on each side of the chest, knots around the belly
    s = Sheet(atlas, 'jerkin', c['coat'])
    s.fill(s.Y > 66, c['coatdark'], 0.5)
    for px in (22, 46, 70):
        s.fill(s.line([(px, 0), (px + 2, 50), (px, 96)], 0.8), c['coatdark'])
    s.fill((s.Y > 42) & (s.Y < 57), dark)
    s.fill((abs(s.Y - 42) < 0.8) | (abs(s.Y - 57) < 0.8), tan)
    knot(s, s.X, s.Y - 49.5, 5, 9, tan, c['hairdeep'])
    spiral(s, 30, 32, 8, 2.6, tan); spiral(s, 62, 30, 9, 2.6, tan, -1); spiral(s, 88, 30, 9, 2.6, tan)
    s.done()
    s = Sheet(atlas, 'skirt', c['coat'])
    s.fill(s.Y < 12, c['coatdark'], 0.6)
    s.fill(s.Y > 40, dark)
    s.fill((abs(s.Y - 41) < 1) | (s.Y > 61), tan)
    knot(s, s.X, s.Y - 51, 6.5, 11, tan, c['hairdeep'])
    for k in range(4):
        spiral(s, 18 + k * 31, 26, 8, 2.4, tan, 1 - k % 2 * 2)
    s.done()
    s = Sheet(atlas, 'tabard', c['accent'])
    s.fill((s.X < 2.6) | (s.X > s.w - 2.6) | (s.Y > s.h - 3), tan)
    knot(s, s.Y - 4, s.X - s.w / 2, 6.5, 17, c['fur'], c['trousers'])
    s.done()
    s = Sheet(atlas, 'belt', dark)
    s.fill(abs(s.Y - 12) > 8.5, c['iron'])
    s.fill((s.X % 16 > 6) & (s.X % 16 < 10) & (abs(s.Y - 12) < 5), c['iron'])
    s.done()
    s = Sheet(atlas, 'cap', c['leather'])
    s.fill(s.Y > 44, c['coatdark'])
    for k in range(3):
        spiral(s, 14 + k * 45, 30, 12, 2.4, tan, 1 - k % 2 * 2)
    s.done()
    s = Sheet(atlas, 'wrap', c['coat'])
    for k in range(-4, 9):
        s.fill(abs(s.Y - (s.X * 0.35 + k * 9 - 8)) < 1.6, dark)
        s.fill(abs(s.Y - (-s.X * 0.35 + k * 9)) < 1.6, dark)
    s.done()

    # Stone: worn edges, cracks, the scratches of older marks
    s = Sheet(atlas, 'stone', c['stone'])
    rng = np.random.default_rng(2)
    for k in range(16):
        s.fill(s.star(rng.uniform(0, 96), rng.uniform(0, 176), rng.uniform(6, 16), 5, 0.7, k), c['stonedark'], 0.28)
    for px, py in ((14, 20), (80, 40), (12, 100), (86, 110), (40, 150)):
        s.fill(s.line([(px, py), (px + 7, py + 9), (px + 3, py + 17), (px + 11, py + 27)], (2.2, 0.8)), c['stonedark'])
    s.fill(np.hypot(s.X - 48, s.Y - 83) < 27, c['stonedark'])
    s.fill(s.star(24, 140, 22, 7, 0.6) | s.star(80, 26, 18, 6, 0.6), c['moss'])
    s.done()
    s = Sheet(atlas, 'cuff', c['stone'])
    s.fill(s.Y > 33, c['stonedark'], 0.5)
    for k in range(4):
        s.fill(s.line([(k * 25 + 4, 4), (k * 25 + 9, 12), (k * 25 + 5, 20), (k * 25 + 11, 36)], (1.6, 0.6)), c['stonedark'])
    s.done()
    s = Sheet(atlas, 'horn', c['horn'])
    v = s.Y / s.h
    s.fill(v < 0.75, c['rope'], 0.35)
    s.fill(((v * 9) % 1 > 0.8) & (v < 0.86), c['wood'])
    s.done()

    # The beard: long wavy strands, going grey at the tips
    s = Sheet(atlas, 'hair', c['hair'])
    u, v = s.X / s.w, s.Y / s.h
    s.fill(v < 0.12, c['hairdark'])
    for k, (at, tone) in enumerate(((0.16, 'hairlight'), (0.36, 'hairdark'), (0.58, 'hairlight'), (0.8, 'hairdark'))):
        s.fill(abs(u - at - 0.05 * np.sin(v * 9 + k)) < 0.06 * np.sin(PI * np.clip((v - 0.06 * k) / 0.8, 0, 1)), c[tone])
    s.fill(v > 0.88 - 0.12 * abs(((u * 2) % 1) * 2 - 1), c['grey'], 0.6)
    s.done()
    s = Sheet(atlas, 'plait', c['grey'])
    s.fill(((s.X - s.Y * 0.45) / 9.6) % 1 < 0.2, c['furdark'])
    s.done()

    # Fur and the grey hair, darker at the root
    for name, base, shade, n in (('fur', c['fur'], c['furdark'], 6), ('hem', mix(0xE6DAC4, 0xA9794A, 0.45), c['coatdark'], 3), ('underhair', c['grey'], c['furdark'], 2)):
        s = Sheet(atlas, name, base)
        u, v = s.X / s.w * n, s.Y / s.h
        s.fill(v < 0.22 + 0.08 * abs((u % 1) * 2 - 1), shade, 0.6)
        for at, top in ((0.3, 0.6), (0.72, 0.42)):  # notches that split the tip into strands
            s.fill(abs(u % 1 - at - 0.1 * (1 - v)) < 0.13 * np.clip((v - top) / (1 - top), 0, 1), shade)
        s.done()
