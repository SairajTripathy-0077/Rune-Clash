"""Isaura Nine: relentless fire, perfect manners. Hair like two flames, a coat that burns at the hem, and nine candles worn as decorations."""
from figure import *

IVORY, IRON, EMBER, HOT, WINE = 0xF6E8D2, 0x2C2130, 0xE8622A, 0xFFA24E, 0x6A1B36
LOOK = {'coat': 0xC4344E, 'trim': IVORY, 'accent': EMBER, 'glow': 0xFF9A4E, 'shine': 0xFFE2B0,
        'colours': {'skin': 0xF8E6DC, 'skinshade': 0xCF9C98, 'hair': 0x8A2438, 'hairdark': 0x4A142C, 'glove': IVORY, 'iron': IRON, 'ironlight': 0x5E4C62, 'breeches': 0x4C3247, 'wood': 0x46303E}}
SHOW = {'scale': 1.04, 'idle': {
    'hips': [0, 0.965, 0], 'pelvis': [0, 0.02, 0.03], 'chest': [-0.05, 0.12, -0.03], 'head': [0.16, 0.36, -0.05],
    'left': [0.4, 1.1, 0.27], 'palm': [2.0, 3.0, 0.75], 'grip': [-0.43, 1.05, 0.15], 'staff': [0.03, 0, 0.09],
    'feet': [[0.066, 0.1, 0.05, 0, 0.75], [-0.062, 0.1, -0.01, 0, -0.12]]}}
SWATCHES += ['iron', 'ironlight', 'breeches']
REGIONS['horn'] = (288, 16, 224, 176, 110, 176)
REGIONS['sash'] = (0, 384, 256, 32, 256, 32)
REGIONS['sleeve'] = (384, 248, 128, 32, 60, 32)
REGIONS['ruff'] = (384, 320, 96, 24, 96, 40)
REGIONS['petal'] = (0, 416, 128, 40, 60, 80)
BODICE = np.array([[0.9, 0.118, 0.092, 0], [0.96, 0.134, 0.104, 0], [1.02, 0.116, 0.092, 0], [1.08, 0.094, 0.076, 0], [1.16, 0.108, 0.088, 0.006], [1.26, 0.142, 0.11, 0.016],
                   [1.35, 0.162, 0.108, 0.008], [1.43, 0.142, 0.084, -0.006], [1.485, 0.06, 0.056, -0.008], [1.57, 0.047, 0.047, 0.004]])
TONGUES = 12

nothing = lambda u, v: (u * 0, v * 0)
spine = lambda p: (np.where(p[:, 1] < 1.2, HIPS, CHEST), CHEST, np.where(p[:, 1] < 1.2, smooth(1.0, 1.2, p[:, 1]), 0))


def chest_depth(x, y, side=1):
    """z of the bodice's surface, in front or (side -1) behind."""
    rx, rz, cz = [np.interp(y, BODICE[:, 0], BODICE[:, k]) for k in (1, 2, 3)]
    return cz + side * rz * np.sqrt(np.clip(1 - (x / rx) ** 2, 0.05, 1))


def tongues(u, n=TONGUES):
    """The cut of a flame: how far each point of a hem hangs down, every second tongue shorter."""
    k = u * n
    return (1 - abs((k % 1) * 2 - 1) ** 0.8) * np.where(np.floor(k) % 2 == 0, 0.62, 1)


def dress(f):
    bodice(f); skirt(f); legs(f); arms(f); shoulders(f); collar(f); sash(f)
    face(f); hair(f); f.hands(); torch(f)


def face(f):
    f.face(); f.eyes(1.03, 0.028, 0.72)
    del f.body.parts[-4], f.body.parts[-1]  # eyes() draws a brow last for each eye: these are thinner and arched
    for s in (1, -1):
        brow = [[s * x, y, face_depth(s * x, y) + 0.003, r, 0.004] for x, y, r in ((0.017, 0.19, 0.0025), (0.036, 0.205, 0.0042), (0.062, 0.219, 0.0038), (0.094, 0.213, 0.001))]
        f.body.tube(brow, front, 5, 6, at_swatch('hairdark'), HEAD, rest=head_rest)
        f.body.tube([[s * 0.1, 0.112, 0.012, 0.007, 0.01], [s * 0.112, 0.135, 0.006, 0.01, 0.018], [s * 0.121, 0.165, 0, 0.01, 0.021], [s * 0.121, 0.192, -0.008, 0.005, 0.01]], front, 6, 5, at_swatch('skin'), HEAD, rest=head_rest)


def bodice(f):
    a = np.radians([0, 9, 19, 31, 46, 64, 84, 106, 130, 155])
    angles = np.concatenate([a, [PI], 2 * PI - a[:0:-1]]) - PI  # starts at the back, dense in front
    s = sample(BODICE, np.linspace(0, 1, 13))
    points = np.stack([np.sin(angles) * s[:, 1:2], np.repeat(s[:, :1], len(angles), 1), s[:, 3:4] + np.cos(angles) * s[:, 2:3]], 2)
    f.body.grid(points, on('torso', fv=lambda u, v: 1 - v), spine, us=np.concatenate([(angles + PI) / (2 * PI), [1]]))
    dip = lambda p, a, v: p + np.stack([0 * p[..., 0], -0.03 * np.cos(a) * (v < 0.6) + 0.02 * np.cos(a) * (v > 0.6), 0 * p[..., 0]], 2)
    f.body.loft([[-0.04, 0.108, 0.088], [-0.03, 0.113, 0.093], [0.025, 0.104, 0.086], [0.032, 0.096, 0.08]], 18, 3, on('belt', lambda u, v: (u * 2) % 1.0001), HIPS, cap=False, at=place(0, 1.075, 0), shape=dip)


def skirt(f):
    """The coat's skirt: close at the hips, open in front, cut into flames at the hem. A second row of flames burns under the first."""
    def surface(u, v, shift=0.0, drop=1.0, puff=1.0, pleat=0.18):
        back = np.sin(PI * u)
        cut = tongues(u + shift / TONGUES)
        ajar = 0.04 + 0.72 * v ** 0.8
        a = lerp(ajar, 2 * PI - ajar, u) + 0.09 * cut * v ** 6
        wave = -np.cos((u * TONGUES + shift) * 2 * PI)
        fold = 1 + pleat * smooth(0.05, 0.8, v) * np.sign(wave) * abs(wave) ** 0.8
        hip = 0.055 * smooth(0, 0.22, v)
        flare = v ** 1.3 * puff
        length = drop * (0.52 + 0.24 * back ** 0.8) + 0.17 * cut
        return np.stack([np.sin(a) * (0.108 + hip + 0.2 * flare) * fold, 1.07 - v * length, np.cos(a) * (0.09 + hip + 0.21 * flare) * fold - 0.05 * v * v], -1)
    bind = lambda p: (HIPS, np.where(p[:, 0] > 0, THIGH, THIGH + 1), smooth(1.0, 0.55, p[:, 1]) * 0.55 * smooth(0, 0.14, abs(p[:, 0])) * lerp(0.35, 1, smooth(-0.2, 0.1, p[:, 2])))
    sway = lambda p: smooth(1.0, 0.25, p[:, 1]) * 0.4
    half = lambda u, v: 1 - abs(u - 0.5) * 2
    f.body.cloth(surface, TONGUES * 4, 6, on('coat0', half), on('coat1', half), bind, sway=sway, rim=at_swatch('iron'), thick=0.01)
    f.body.cloth(lambda u, v: surface(u, 0.5 + 0.5 * v, 0.5, 1.02, 0.9, 0.09), TONGUES * 4, 3, on('coat1', half, lambda u, v: 0.5 + v / 2), on('coat1', half, lambda u, v: 0.5 + v / 2), bind, sway=sway, rim=at_swatch('accent'))


def legs(f):
    body = f.body
    for i, s in enumerate((1, -1)):
        x, rest = s * 0.08, place(s * 0.08, 0.1, 0)
        leg = lambda p, i=i: (np.where(p[:, 1] > 0.7, HIPS, THIGH + i), np.where(p[:, 1] > 0.7, THIGH + i, SHIN + i), np.where(p[:, 1] > 0.7, smooth(0.99, 0.86, p[:, 1]), smooth(0.57, 0.43, p[:, 1])))
        body.tube([[x, 0.97, 0, 0.055], [x, 0.91, 0, 0.073], [x, 0.8, 0.006, 0.073], [x, 0.68, 0.008, 0.064], [x, 0.58, 0.01, 0.055], [x, 0.51, 0.01, 0.052], [x, 0.4, 0, 0.05]], front, 9, 9, at_swatch('breeches'), leg, cap=False)
        peak = lambda p, a, v: p + np.stack([0 * p[..., 0], 0.06 * smooth(0.8, 1, v) * (np.cos(a / 2) ** 8 + (np.cos(a) > 0.95)), 0 * p[..., 0]], 2)
        boot = [[0.075, 0.034, 0.042, x, -0.006], [0.12, 0.034, 0.04, x, -0.006], [0.18, 0.038, 0.042, x, -0.01], [0.28, 0.05, 0.057, x, -0.014], [0.36, 0.055, 0.06, x, -0.008], [0.43, 0.056, 0.06, x, 0], [0.47, 0.064, 0.07, x, 0.004], [0.46, 0.05, 0.054, x, 0.004]]
        body.loft(boot, 12, 9, on('boot', lambda u, v: (u + 0.5) % 1.0001, lambda u, v: 1 - v), SHIN + i, cap=False, shape=peak)
        body.tube([[0, -0.03, -0.058, 0.026, 0.03], [0, -0.02, -0.022, 0.038, 0.05], [0, -0.045, 0.045, 0.041, 0.043], [0, -0.07, 0.11, 0.042, 0.027], [0, -0.08, 0.165, 0.028, 0.017], [0, -0.083, 0.215, 0.005, 0.006]], (0, 1, 0), 8, 8, at_swatch('iron'), FOOT + i, rest=rest)
        body.tube([[0, -0.04, -0.056, 0.026], [0, -0.075, -0.06, 0.017], [0, -0.1, -0.062, 0.016]], front, 6, 2, at_swatch('iron'), FOOT + i, rest=rest)


def arms(f):
    """A slim sleeve, and a long glove whose cuff burns upwards over it."""
    for i, s in enumerate((1, -1)):
        arm = arm_space(s)
        reach = lambda p, i=i: (np.where(p[:, 1] > -0.14, CHEST, ARM + i), np.where(p[:, 1] > -0.14, ARM + i, FOREARM + i), np.where(p[:, 1] > -0.14, smooth(0.06, -0.03, p[:, 1]), smooth(-0.2, -0.32, p[:, 1])))
        f.body.tube([[0, 0.05, 0, 0.034], [0, 0.01, 0, 0.064], [0, -0.07, 0, 0.06], [0, -0.14, 0, 0.049], [0, -0.21, 0, 0.046], [0, -0.265, 0, 0.049], [0, -0.32, 0, 0.044], [0, -0.38, 0, 0.038]], front, 9, 10, on('sleeve'), reach, at=arm, cap=False)
        f.body.tube([[0, -0.36, 0, 0.041], [0, -0.42, 0, 0.038], [0, -0.5, 0, 0.032], [0, -0.545, 0, 0.03]], front, 9, 3, at_swatch('glove'), FOREARM + i, at=arm, cap=False)
        flame = lambda p, a, v: p + np.stack([0 * p[..., 0], 0.05 * smooth(0.3, 0.75, v) * (np.cos(a * 6) > 0) * (1 + 0.5 * np.cos(a + PI)), 0 * p[..., 0]], 2)
        f.body.loft([[-0.42, 0.037, 0.037], [-0.37, 0.05, 0.05], [-0.315, 0.06, 0.062], [-0.27, 0.07, 0.074], [-0.29, 0.058, 0.06], [-0.36, 0.036, 0.036]], 12, 6, on('cuff', lambda u, v: (u * 2) % 1.0001), FOREARM + i, at=arm, cap=False, shape=flame)


def shoulders(f):
    """A blade over each shoulder, as sharp as the manners."""
    for i, s in enumerate((1, -1)):
        def blade(u, v, s=s):
            across = u * 2 - 1
            width = 0.115 * (1 - v ** 2.6) + 0.004
            return np.stack([s * (0.045 + 0.275 * v - 0.16 * abs(across) * v * (1 - v)), 1.497 - 0.03 * np.sin(PI * v ** 0.8) + 0.035 * v ** 2.5 - 0.09 * abs(across) ** 1.6 * (1 - v ** 3) * (0.3 + v), -across * width - 0.006], -1)
        f.body.cloth(blade, 6, 6, on('mantle'), at_swatch('jacket'), lambda p, i=i: (CHEST, ARM + i, smooth(0.12, 0.3, abs(p[:, 0])) * 0.45), thick=0.011, facing=s, rim=at_swatch('coat'))


def collar(f):
    def wing(u, v):
        a = lerp(0.5 + 0.55 * v, PI * 2 - 0.5 - 0.55 * v, u)
        ahead = 0.5 + 0.5 * np.cos(a)
        return np.stack([np.sin(a) * (0.068 + 0.085 * v ** 1.3), 1.475 + v * (0.235 - 0.15 * ahead + 0.05 * bump(ahead, 0.75, 0.12)), np.cos(a) * (0.066 + 0.08 * v ** 1.3) - 0.006], -1)
    f.body.cloth(wing, 18, 3, on('collar', fv=lambda u, v: 1 - v), on('ruff', fv=lambda u, v: 1 - v), CHEST, facing=-1, thick=0.011, rim=at_swatch('accent'))


def sash(f):
    """Nine candles for nine apprentices. Eight are out."""
    body, start, end = f.body, np.array([0.118, 1.45]), np.array([-0.098, 1.085])
    along = (end - start) / np.linalg.norm(end - start)
    across = np.array([-along[1], along[0]])
    for side in (1, -1):
        def band(u, v, side=side):
            xy = start + (end - start) * v[..., None] + across * ((u - 0.5) * 0.088)[..., None]
            return np.stack([xy[..., 0], xy[..., 1], chest_depth(xy[..., 0], xy[..., 1], side) + side * 0.009], -1)
        body.cloth(band, 3, 10, on('sash', lambda u, v: v, lambda u, v: u), trim, spine, thick=0.01, facing=side, rim=at_swatch('accent'))
    for k in range(9):
        x, y = start + (end - start) * (0.25 if k == 0 else 0.305 + k * 0.079)
        lit, tall = k == 0, (0.04, 0.034, 0.026, 0.036, 0.022, 0.032, 0.024, 0.036, 0.028)[k]
        at = place(x, y, chest_depth(x, y) + (0.024 if lit else 0.012), -0.06, 0.8 * x / 0.14, 0 if lit else 0.9) @ place(0, -0.034 if lit else -tall / 2 - 0.003, 0)  # only the ninth stands straight. The others are half sunk in the sash: no ink around them, so they stay apart from afar
        worn = lambda p, at=at: spine(p @ at[:3, :3].T + at[:3, 3])
        r = 0.0135 if lit else 0.0105
        body.loft([[0, r, r], [tall, r * 0.92, r * 0.92]], 6, 1, at_swatch('white' if lit else 'iron'), worn, at=at)
        body.loft([[-0.008, r, r], [-0.004, r * 1.35, r * 1.3], [0.005, r * 1.35, r * 1.3]], 6, 2, at_swatch('iron'), worn, at=at)
        if lit:
            medal = at @ place(0, 0.052, -0.014, PI / 2)
            body.loft([[-0.005, 0.047, 0.047], [0.004, 0.047, 0.047], [0.007, 0.041, 0.041]], 12, 2, at_swatch('iron'), lambda p, m=medal: spine(p @ m[:3, :3].T + m[:3, 3]), at=medal)
            f.light.loft([[0.0, 0.031, 0.031], [0.0085, 0.031, 0.031]], 10, 1, nothing, CHEST, at=medal, shade=0.26)
            f.light.loft([[tall + 0.002, 0.003, 0.003], [tall + 0.018, 0.021, 0.016], [tall + 0.04, 0.014, 0.011], [tall + 0.072, 0.0005, 0.0005]], 6, 5, nothing, CHEST, at=at, cap=False)
        else:
            body.tube([[0, tall - 0.002, 0.003, 0.004], [0.002, tall + 0.008, 0.003, 0.004], [0.007, tall + 0.014, 0.003, 0.0035]], front, 4, 2, at_swatch('iron'), worn, at=at)


def hair(f):
    """Combed back hard from the face, then up into two flames that are still burning at the tips."""
    body, light = f.body, f.light
    a = np.linspace(0, 2 * PI, 29)[:-1]
    side = np.minimum(a, 2 * PI - a)
    line = np.interp(side, [0, 0.22, 0.5, 0.85, 1.15, 1.35, 1.7, 2.2, PI], [0.212, 0.232, 0.246, 0.226, 0.175, 0.125, 0.12, 0.05, 0.02])  # a widow's peak, down in front of the ears, low at the neck
    rows = []
    for v, out in ((0, -0.014), (0, 0.004), (0.12, 0.012), (0.35, 0.013), (0.6, 0.012), (0.8, 0.01), (0.93, 0.008), (1, None)):
        y = lerp(line, 0.352, v)
        if out is None:
            rows.append(np.repeat([[0, 0.354, 0]], 28, 0))
            continue
        k = np.where(y > 0.2, np.sqrt(np.clip(1 - ((y - 0.2) / 0.154) ** 2, 0, 1)), 1 - 2.7 * np.clip(0.2 - y, 0, 1) ** 1.25)
        comb = 1 + 0.018 * np.cos(np.arange(28) * PI) * (0.1 < v < 0.9)
        rows.append(np.stack([np.sin(a) * (0.12 * k + out) * comb, y, np.cos(a) * (0.13 * k + out) * comb], 1))
    body.grid(np.stack(rows), on('hair', lambda u, v: (u * 4) % 1.0001, lambda u, v: 1 - v), HEAD, rest=head_rest)

    def flame(path, around, along, burn, spin):
        """A tongue of hair, torn open at the end, where the light comes out."""
        whole = sample([r + [r[3] * 0.8] for r in path], np.linspace(0, 1, 60))
        ahead = sample(whole, min(burn + 0.12, 1))[:3] - sample(whole, burn)[:3]
        def curl(p, a, v):
            torn = np.where(np.round(a / (2 * PI) * around) % 2 == 0, 1, -0.5) * (v > 0.99)
            return p + (p - p.mean(1, keepdims=True)) * (0.2 * np.cos(a * 3 + spin * v * 5))[..., None] * (v < 0.99)[..., None] + ahead * torn[..., None]
        body.tube(sample(whole, np.linspace(0, burn, along + 1)), front, around, along, on('horn', lambda u, v: abs(u * 2 - 1)), HEAD, cap=False, shape=curl, rest=head_rest)
        hot = sample(whole, np.linspace(burn - 0.12, 1, 7)) * [1, 1, 1, 0.86, 0.86]
        light.tube(hot, front, 6, 6, nothing, HEAD, cap=False, rest=head_rest, shade=np.repeat([0.2, 0.25, 0.35, 0.5, 0.7, 0.9, 1], 6))
    for s in (1, -1):
        flame([[s * x, y, z, r] for x, y, z, r in ((0.045, 0.25, -0.01, 0.07), (0.115, 0.325, -0.01, 0.08), (0.2, 0.395, -0.015, 0.07), (0.252, 0.485, -0.02, 0.057), (0.25, 0.59, -0.03, 0.043), (0.285, 0.71, -0.045, 0.025), (0.385, 0.82, -0.06, 0.001))], 10, 12, 0.58, s)
        flame([[s * x, y, z, r] for x, y, z, r in ((0.09, 0.17, -0.03, 0.03), (0.15, 0.23, -0.035, 0.046), (0.23, 0.285, -0.045, 0.038), (0.305, 0.35, -0.06, 0.024), (0.375, 0.47, -0.08, 0.001))], 8, 7, 0.55, s)
        flame([[s * x, y, z, r] for x, y, z, r in ((0.05, 0.28, -0.05, 0.05), (0.11, 0.38, -0.055, 0.052), (0.152, 0.48, -0.06, 0.04), (0.145, 0.57, -0.065, 0.023), (0.105, 0.66, -0.07, 0.001))], 8, 7, 0.55, -s)
    for x in (-0.085, -0.031, 0.031, 0.085):  # combed up from the brow into the flames
        z, t, s = -6 * x * x, abs(x), np.sign(x)
        body.tube([[x * 0.88, 0.226 + 0.1 * t, 0.113 + z, 0.016, 0.006], [x * 1.02, 0.285, 0.12 + z, 0.031, 0.014], [x * 1.2 + s * 0.012, 0.345 + 0.1 * t, 0.103 + z, 0.037, 0.022], [x * 1.4 + s * 0.05, 0.4 + 0.3 * t, 0.055, 0.03, 0.022], [x * 1.5 + s * 0.12, 0.45 + 0.9 * t, 0.01, 0.001]],
                  front, 8, 8, on('horn', lambda u, v: abs(u * 2 - 1), lambda u, v: v * 0.45), HEAD, cap=False, rest=head_rest)


def torch(f):
    body, light, iron = f.body, f.light, at_swatch('ironlight')
    body.tube([[0, -1.0, 0, 0.013], [0, 0, 0, 0.0145], [0, 0.8, 0, 0.0155]], front, 7, 6, on('shaft'), STAFF, cap=False)
    body.loft([[-1.03, 0.001, 0.001], [-0.96, 0.021, 0.021], [-0.93, 0.024, 0.024], [-0.91, 0.013, 0.013]], 7, 4, iron, STAFF, cap=False)
    for y, r in ((0.12, 0.024), (0.2, 0.024), (0.56, 0.027), (0.76, 0.04)):
        body.loft([[y - 0.014, 0.014, 0.014], [y - 0.008, r, r], [y + 0.008, r, r], [y + 0.014, 0.014, 0.014]], 8, 3, trim if y < 0.7 else iron, STAFF, cap=False)
    curl = np.array([[0.02, 0.775, 0.022], [0.07, 0.79, 0.042], [0.118, 0.84, 0.052], [0.135, 0.92, 0.042], [0.15, 0.99, 0.028], [0.195, 1.03, 0.014], [0.225, 1.005, 0.002]])
    for k in range(6):
        def petal(u, v, k=k):
            r, y, w = np.moveaxis(sample(curl, v), -1, 0)
            a, x = k * PI / 3 + 0.3, (u * 2 - 1) * w
            r = r - 4 * x * x
            return np.stack([np.sin(a) * r + np.cos(a) * x, y, np.cos(a) * r - np.sin(a) * x], -1)
        body.cloth(petal, 2, 7, on('petal'), at_swatch('accent'), STAFF, thick=0.011, facing=-1, rim=iron)
    for k in range(3):
        a = k * 2.1 + 1.2
        path = [[math.sin(a) * r, y, math.cos(a) * r, 0.0055 + 0.0045 * (j % 2)] for j, (r, y) in enumerate(sample([[0.036, 0.76], [0.085, 0.68], [0.1, 0.6], [0.075, 0.54], [0.024, 0.56]], np.linspace(0, 1, 13)))]
        body.tube(path, (0, 1, 0), 4, 12, iron, STAFF, cap=False)
    tongue = lambda path, tone: light.tube(path, front, 5, 6, nothing, CRYSTAL, shade=np.repeat(np.linspace(tone, tone * 0.6, 7), 5), cap=False)
    tongue([[0, -0.15, 0, 0.001], [0, -0.09, 0, 0.056], [0.012, 0.01, 0, 0.072], [-0.012, 0.12, 0.008, 0.05], [0.024, 0.23, 0, 0.022], [0.0, 0.32, 0, 0.001]], 1)
    for k in range(3):
        c, s = math.cos(k * 2.1), math.sin(k * 2.1)
        tongue([[c * r, y, s * r, w] for r, y, w in ((0.02, -0.15, 0.001), (0.05, -0.08, 0.036), (0.07, 0.0, 0.036), (0.06, 0.08, 0.02), (0.09, 0.16, 0.001))], 0.4)


def paint(atlas, c):
    ivory, iron, ember, hot, wine, coat, deep = rgb(IVORY), rgb(IRON), rgb(EMBER), rgb(HOT), rgb(WINE), c['coat'], mix(LOOK['coat'], 0x3A0A28, 0.5)

    def lick(s, step, shift=0.0, bend=0.25):
        """0 in the hollows and 1 at the points of a row of flames along x."""
        k = (s.X / step + shift + bend * np.sin(s.Y * 0.09)) % 1
        return (1 - abs(k * 2 - 1)) ** 1.5

    def sparks(s, n, low, size):
        """Small and few further up."""
        for ex, ey in np.random.default_rng(9).random((n, 2)):
            s.fill(s.disc(ex * s.w, s.h * (low - 0.5 * ey * ey), size * (1 - 0.65 * ey)), hot if ey < 0.4 else ember)

    s = Sheet(atlas, 'face', c['skin'])
    x, y = (s.X / s.w - 0.5) * 0.26, (1 - s.Y / s.h) * 0.36
    px = lambda mx, my: ((mx / 0.26 + 0.5) * s.w, (1 - my / 0.36) * s.h)
    s.fill(y > 0.222 - 0.5 * x * x, c['skinshade'])  # the hair's shadow
    s.fill(y < 0.03 + 0.25 * abs(x) ** 1.2, c['skinshade'])
    s.fill(np.hypot((abs(x) - 0.053) / 0.04, (y - 0.166 - 0.25 * (abs(x) - 0.05)) / 0.02) < 1, rgb(0xB4596A), 0.55)  # painted eyelids
    s.fill(np.hypot((abs(x) - 0.066) / 0.016, (y - 0.11) / 0.007) < 1, c['blush'], 0.25)
    s.fill(s.line([px(0.004, 0.121), px(0.01, 0.107), px(0.002, 0.1015)], (1.5, 0.7)), c['skinshade'])
    smile = 0.0655 + 9 * x * x
    s.fill((abs(x) < 0.02) & (y < smile + 0.0055 * (1 - (x / 0.02) ** 2)) & (y > smile - 0.0065 * (1 - (x / 0.02) ** 2)), rgb(0x8A2136))
    s.fill(s.line([px(d, 0.0655 + 9 * d * d) for d in np.linspace(-0.025, 0.025, 9)], (1.5, 1.0)), rgb(0x2E0A1C))
    s.fill(s.disc(*px(0.034, 0.083), 1.9), rgb(0x2E0A1C))
    s.done()

    s = Sheet(atlas, 'torso', coat)
    mid = s.w / 2
    s.fill(s.Y < 19, iron)  # a high neck under the collar
    for d in (-1, 1):
        s.fill(s.line([(mid + d * 34, 18), (mid + d * 26, 60), (mid + d * 20, 88), (mid + d * 30, 128)], 1.8), ember)
        s.fill(s.line([(mid + d * 72, 20), (mid + d * 64, 70), (mid + d * 70, 128)], 1.3), deep)
    s.fill(abs(s.X - mid) < 1.6, ember)
    s.fill(s.Y > 96 - 34 * lick(s, 16), deep)
    sparks(s, 34, 0.68, 1.5)
    s.fill(s.Y > 97, c['breeches'])  # below the belt it shows between the coat's fronts
    s.done()

    s = Sheet(atlas, 'coat0', coat)
    w, h, step = s.w, s.h, s.w / (TONGUES / 2)
    for k in range(1, TONGUES // 2):
        s.fill(s.line([(step * k, 20), (step * k, h)], (1.6, 0.4)), deep)
    flames = lick(s, step, 0.0, 0.12)
    s.fill(s.Y > h * 0.9 - 44 * flames, deep)
    s.fill(s.Y > h * 0.93 - 34 * flames, ember)
    s.fill(s.Y > h * 0.955 - 30 * flames, hot)
    s.fill(s.Y > h * 0.975 - 26 * flames, iron)
    sparks(s, 46, 0.68, 2.3)
    clean = s.Y < h * 0.5 + 2 * s.X
    s.fill((s.X < 9) & clean, ivory)
    s.fill((s.X > 9) & (s.X < 11) & (s.Y < h * 0.7), ember)
    s.done()
    s = Sheet(atlas, 'coat1', rgb(0x3E1028))
    for level, colour in ((0.3, wine), (0.42, rgb(0xC0402C)), (0.58, rgb(0xF0702E)), (0.92, hot)):
        s.fill(s.Y > s.h * level + 16 - 32 * lick(s, step, level * 3), colour)
    s.done()

    s = Sheet(atlas, 'cuff', ivory)
    s.fill(s.Y > 20.5, ember)
    s.fill(s.Y > 23, iron)
    s.done()
    s = Sheet(atlas, 'sleeve', coat)
    s.fill(s.Y > 27 - 13 * lick(s, 10), deep)
    sparks(s, 26, 0.85, 1.3)
    s.done()
    s = Sheet(atlas, 'mantle', coat)
    edge = np.minimum(s.X, s.w - s.X) / s.w
    s.fill((s.Y > 30 - 20 * lick(s, 64, 0.5, 0)), deep)
    s.fill((edge < 0.075) | (s.Y > 43), ivory)
    s.fill((edge > 0.075) & (edge < 0.1), ember)
    s.done()
    s = Sheet(atlas, 'collar', ivory)
    s.fill(s.Y > 40 - 20 * lick(s, 12), mix(IVORY, 0x8A4A58, 0.35))
    s.fill(s.Y < 8.5, iron)
    s.fill(s.Y < 5.5, ember)
    s.done()
    s = Sheet(atlas, 'ruff', c['hairdark'])
    s.fill(s.Y < 22 - 8 * lick(s, 12), ivory)
    s.fill(s.Y < 4, ember)
    s.done()
    s = Sheet(atlas, 'sash', ivory)
    s.fill(abs(s.Y - 16) > 12.6, ember)
    s.fill(abs(s.Y - 16) > 14, ivory)
    s.done()
    s = Sheet(atlas, 'belt', iron)
    s.fill(abs(s.Y - 12) > 9.5, ember)
    s.fill(np.hypot(s.X % 16 - 4, s.Y - 12) < 2.4, hot)
    s.done()
    s = Sheet(atlas, 'boot', iron)
    s.fill(s.Y < 13, ivory)
    s.fill((s.Y > 13) & (s.Y < 15), ember)
    s.fill((s.Y > 60 - 24 * lick(s, 16)), rgb(0x43303F))
    s.done()

    s = Sheet(atlas, 'horn', rgb(0x5A1830))
    for level, colour in ((0.24, c['hair']), (0.42, rgb(0xBE3A2C)), (0.6, ember), (0.82, hot)):
        s.fill(s.Y > s.h * level + 16 - 34 * lick(s, 27.5, level * 2.3, 0.1), colour)
    for k in range(7):
        s.fill(s.line([(8 + k * 15, 0), (14 + k * 15, 50), (6 + k * 15, 100 + 12 * (k % 3))], (1.5, 0.3)), c['hairdark'])
    s.done()
    s = Sheet(atlas, 'hair', rgb(0x6A1D34))
    for k in range(6):
        s.fill(s.line([(5 + k * 11, 0), (7 + k * 11, 44), (5 + k * 11, 80)], (2.6, 0.8)), c['hairdark'])
    s.fill((s.Y > 30 + 26 * (1 - lick(s, 16))) & (s.Y < 56 - 20 * (1 - lick(s, 16))), rgb(0x9A3038))
    s.done()
    s = Sheet(atlas, 'petal', c['ironlight'])
    s.fill(abs(s.X - 30) < 3, iron)
    s.fill(s.Y > 78, ember)
    s.done()
    s = Sheet(atlas, 'shaft', c['wood'])
    s.fill(abs(s.X - 8) < 2, iron)
    s.done()
