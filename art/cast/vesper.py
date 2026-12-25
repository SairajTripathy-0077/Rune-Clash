"""Archmage Vesper, the last rival: taught all the others, regrets most of it. A crescent hat as wide as wings, a cloak lined with
the night sky, an astrolabe for a staff, and one keepsake for each student on a chain. The last clasp is still empty."""
from figure import *

LOOK = {'coat': 0x625EC8, 'trim': 0xDCE2F6, 'accent': 0x7B4CCB, 'glow': 0xC9A2FF, 'shine': 0xFFFFFF, 'mouth': [(-0.022, 0.0645), (-0.008, 0.0665), (0.008, 0.0665), (0.022, 0.0645)],
        'colours': {'skin': 0xF6E2DC, 'skinshade': 0xBE9AB4, 'shade': 0xB596C2, 'blush': 0xE0BEBB, 'hair': 0xE3E6F7, 'hairdark': 0xA3A8D6, 'hairdeep': 0x7276B0, 'hairlight': 0xFFFFFF,
                    'trimdark': 0x7F86C0, 'glove': 0xB9BCE2, 'gold': 0xE9C36B, 'violet': 0x5632B0, 'sky': 0xD9C6FF, 'robe': 0x8A88DE, 'silver': 0xC4C9EC,
                    'teal': 0x3FA08C, 'blue': 0x4AA0E0, 'red': 0xD0405A, 'horn': 0xA98058}}
SHOW = {'scale': 1.12, 'idle': {
    'hips': [0, 0.972, 0], 'pelvis': [0, -0.1, 0], 'chest': [0, -0.08, -0.02], 'head': [0.1, 0.02, 0], 'left': [0.37, 1.0, 0.17], 'palm': [-0.3, 0.1, -2.75],
    'grip': [-0.42, 1.1, 0.32], 'staff': [0, 0, 0.07], 'feet': [[0.075, 0.1, 0.03, 0, 0.12], [-0.075, 0.1, 0, 0, -0.16]]}}

# The units keep circles round on the cloth
REGIONS |= {'starmap': (0, 192, 256, 192, 120, 192), 'cloak': (256, 192, 128, 192, 128, 192), 'robe': (384, 280, 128, 104, 128, 250), 'panel': (0, 384, 256, 72, 320, 72),
            'mantle': (0, 456, 256, 56, 256, 89), 'brim': (384, 192, 128, 56, 160, 100), 'under': (384, 248, 128, 32, 160, 80)}
SWATCHES += ['gold', 'violet', 'robe', 'silver', 'teal', 'blue', 'red', 'horn']

HAT = place(0, 0.262, -0.012, -0.03)
bounce = lambda k: lambda u, v: abs((v * k * 2) % 2 - 1)  # there and back k times, so the painting has no seam


# ---- shapes ----
def ring(mesh, at, radius, thick, width, bone, n=28, paint_at=trim, **more):
    """A flat metal band around the y axis."""
    a = np.linspace(0, 2 * PI, n + 1)[:, None]
    r, y = radius + np.array([-thick, thick, thick, -thick]), np.array([-width, -width, width, width])
    mesh.grid(np.stack([np.sin(a) * r, np.broadcast_to(y, (n + 1, 4)), np.cos(a) * r], 2), paint_at, bone, at=at, **more)


def star(at, r, bone, glowing, rest=None, points=4):
    """A star facing +z."""
    a = np.arange(points * 2) / points * PI
    k = np.where(np.arange(points * 2) % 2 == 0, r, r * 0.36)
    p = np.concatenate([np.stack([np.sin(a) * k, np.cos(a) * k, 0 * a], 1), [[0, 0, r * 0.3], [0, 0, -r * 0.3]]])
    n = points * 2
    tris = np.array([t for i in range(n) for t in ([i, n, (i + 1) % n], [(i + 1) % n, n + 1, i])])
    if glowing:
        glow(at, p, tris, bone, rest)
    else:
        G.body.solid(p, tris, trim, bone, at=at, rest=rest)


def glow(at, points, tris, bone, rest=None):
    G.light.add(points, tris, np.zeros((len(tris), 3, 2)), bone, at=at, rest=rest, shade=np.where(points[:, 2] > 0, 1.0, 0.5))


def orb(at, r, bone, rest=None):
    a, rows = np.arange(8) / 8 * 2 * PI, np.radians([0, 40, 90, 140, 180])
    p = np.array([[math.sin(b) * math.sin(k) * r, math.sin(b) * math.cos(k) * r, math.cos(b) * r] for b in rows for k in a])
    G.light.grid(p.reshape(5, 8, 3), lambda u, v: (u * 0, v * 0), bone, at=at, rest=rest, shade=np.repeat([1, 0.95, 0.5, 0.3, 0.3], 8))


def crescent(at, r, bone, paint_at=trim, rest=None, fat=0.42, n=9):
    """A sickle moon facing +z, open to the right."""
    rows = [[math.sin(a) * r, math.cos(a) * r, 0, r * fat * (1 - q * q) + 0.001, r * 0.22 * (1 - q * q) + 0.001] for q in np.linspace(-1, 1, 7) for a in [2.3 * q - PI / 2]]
    G.body.tube(rows, (0, 0, 1), 5, n, paint_at, bone, at=at, rest=rest, cap=False)


# ---- the figure ----
def dress(f):
    global G
    G = f
    f.torso(); f.face(); f.eyes(0.95, 0.004, 0.5, (0.194, 0.2, 0.197)); f.hands()
    robe(f.body); sleeves(f.body); cloak(f.body); throat(f.body); keepsakes(f.body)
    hair(f); hat(f.body); staff(f.body)


def robe(body):
    # One skirt around both legs, slit behind: each side follows its own leg, only the front is shared
    def legs(p):
        x, y, z = p.T
        level = np.where(y > 0.95, HIPS, np.where(y > 0.46, THIGH, SHIN))
        return level, np.where(level == HIPS, HIPS, level + 1), np.where(z < 0, x < 0, smooth(0.09, -0.09, x))
    rows = [[1.1, 0.112, 0.09], [1.0, 0.142, 0.118], [0.87, 0.163, 0.142], [0.7, 0.172, 0.155], [0.52, 0.178, 0.163], [0.35, 0.188, 0.176], [0.18, 0.205, 0.196], [0.045, 0.226, 0.22]]
    flutter = lambda p: smooth(0.6, 0, p[:, 1]) * 0.1

    def skirt(u, v):
        a, k = lerp(0.03 - PI, PI - 0.03, u), sample(rows, v)
        fold = 1 + 0.075 * v * np.cos(a * 9)
        return np.stack([np.sin(a) * k[..., 1] * fold, k[..., 0], np.cos(a) * k[..., 2] * fold], -1)
    body.cloth(skirt, 36, 7, on('robe', lambda u, v: 1 - abs(u * 2 - 1)), at_swatch('violet'), legs, sway=flutter)

    def panel(u, v):
        x = (u * 2 - 1) * (0.082 + 0.05 * v)
        y = 1.09 - v * 1.035 + 0.035 * abs(u * 2 - 1) * v
        rx, rz = [np.interp(-y, [-r[0] for r in rows], [r[k] for r in rows]) for k in (1, 2)]
        return np.stack([x, y, rz * (1 + 0.075 * v) * np.sqrt(1 - (x / rx * 0.9) ** 2) + 0.016], -1)
    body.cloth(panel, 6, 9, on('panel', lambda u, v: v, lambda u, v: u), at_swatch('violet'), legs, thick=0.012, sway=flutter)
    body.loft([[1.03, 0.13, 0.108], [1.045, 0.139, 0.116], [1.105, 0.13, 0.107], [1.12, 0.118, 0.096]], 18, 3, at_swatch('accent'), HIPS, cap=False)
    for y, r in ((1.04, 0.138), (1.108, 0.128)):
        ring(body, place(0, y, 0) @ np.diag([1, 1, 0.84, 1]), r, 0.008, 0.007, HIPS, 18)
    for i, s in enumerate((1, -1)):
        body.tube([[s * 0.08, 0.28, 0, 0.045], [s * 0.08, 0.08, 0, 0.04]], front, 7, 1, at_swatch('night'), SHIN + i)
        shoe = [[0, -0.04, -0.06, 0.03, 0.04], [0, -0.04, 0, 0.046, 0.05], [0, -0.058, 0.08, 0.046, 0.034], [0, -0.062, 0.17, 0.032, 0.024], [0, -0.03, 0.225, 0.003, 0.003]]
        body.tube(shoe, (0, 1, 0), 8, 6, at_swatch('silver'), FOOT + i, rest=place(s * 0.08, 0.1, 0))


def sleeves(body):
    """Bells that hang from the wrists."""
    for i, s in enumerate((1, -1)):
        arm = arm_space(s)
        reach = lambda p, i=i: (np.where(p[:, 1] > -0.14, CHEST, ARM + i), np.where(p[:, 1] > -0.14, ARM + i, FOREARM + i), np.where(p[:, 1] > -0.14, smooth(0.06, -0.03, p[:, 1]), smooth(-0.2, -0.32, p[:, 1])))
        body.tube([[0, 0.05, 0, 0.034], [0, 0.01, 0, 0.062], [0, -0.08, 0, 0.06], [0, -0.16, 0, 0.052], [0, -0.23, 0, 0.05], [0, -0.265, 0, 0.055], [0, -0.32, 0, 0.056], [0, -0.38, 0, 0.056]], front, 9, 10, at_swatch('robe'), reach, at=arm, cap=False)
        bell = [[-0.3, 0.052, 0.054], [-0.37, 0.068, 0.072, 0, 0.006], [-0.44, 0.092, 0.105, 0, 0.022], [-0.5, 0.118, 0.132, 0, 0.024], [-0.512, 0.11, 0.124, 0, 0.024], [-0.44, 0.04, 0.045]]
        hang = lambda p, a, v: p + np.stack([0 * p[..., 0], -0.05 * smooth(0.3, 0.7, v) * (0.5 + 0.5 * np.cos(a)) ** 1.5, 0 * p[..., 0]], 2)
        body.loft(bell, 14, 7, on('cuff', lambda u, v: abs(u * 2 - 1)), FOREARM + i, at=arm, cap=False, shape=hang)
        body.tube([[0, -0.44, 0, 0.031], [0, -0.54, 0, 0.028]], front, 8, 1, at_swatch('glove'), FOREARM + i, at=arm, cap=False)


def cloak(body):
    """Falls behind the arms and spreads on the ground, wide open: what one sees from the front is the lining."""
    # radius x, radius z, height, angle of the front edge
    fall = [[0.17, 0.1, 1.44, 1.9], [0.25, 0.155, 1.25, 1.95], [0.32, 0.21, 1.0, 1.85], [0.375, 0.26, 0.74, 1.7], [0.43, 0.315, 0.46, 1.55], [0.5, 0.38, 0.17, 1.42], [0.68, 0.55, 0.022, 1.3]]

    def surface(u, v):
        k = sample(fall, v)
        a = lerp(k[..., 3], 2 * PI - k[..., 3], u)
        wave = np.cos(u * PI * 12)
        fold = 1 + 0.12 * smooth(0, 0.8, v) * np.sign(wave) * abs(wave) ** 0.75
        return np.stack([np.sin(a) * k[..., 0] * fold, k[..., 2], np.cos(a) * k[..., 1] * fold], -1)
    body.cloth(surface, 36, 9, on('cloak', lambda u, v: abs(u * 2 - 1)), on('starmap'), lambda p: (CHEST, HIPS, smooth(1.35, 1.0, p[:, 1])), thick=0.014, sway=lambda p: smooth(1.2, 0.1, p[:, 1]) * 0.28)

    def mantle(u, v):
        a = lerp(0.52, 2 * PI - 0.52, u)
        k = sample([[0.068, 0.068, 1.51], [0.15, 0.11, 1.485], [0.25, 0.15, 1.44], [0.325, 0.18, 1.355], [0.36, 0.2, 1.25]], v)
        wing = abs(np.sin(a)) ** 6 * v ** 2
        fold = 1 + 0.05 * v * np.cos(u * PI * 14)
        return np.stack([np.sin(a) * (k[..., 0] + 0.055 * wing) * fold, k[..., 2] + 0.045 * wing - 0.05 * v * np.cos(a) ** 2, np.cos(a) * k[..., 1] * fold - 0.004], -1)
    body.cloth(mantle, 28, 4, on('mantle', lambda u, v: abs(u * 2 - 1)), at_swatch('violet'), lambda p: (CHEST, np.where(p[:, 0] > 0, ARM, ARM + 1), smooth(0.11, 0.3, abs(p[:, 0])) * 0.75), thick=0.014)


def throat(body):
    body.loft([[1.465, 0.075, 0.072], [1.5, 0.064, 0.062], [1.565, 0.062, 0.062], [1.57, 0.052, 0.052]], 14, 3, trim, CHEST, cap=False)
    crescent(place(0, 1.415, 0.118, -0.35, 0, PI / 2), 0.034, CHEST, at_swatch('gold'))
    G.gem(place(0, 1.418, 0.122), 0.016, 0.022, CHEST)
    for y, z in ((1.33, 0.121), (1.27, 0.124), (1.21, 0.113)):
        body.loft([[-0.006, 0.013, 0.013], [0.003, 0.014, 0.014], [0.009, 0.005, 0.005]], 7, 2, trim, CHEST, at=place(0, y, z, PI / 2))


def keepsakes(body):
    """From left to right: Pip's scorched button, a bone of Marrow's, Quill's feather, a drop of Ondine's sea, a spike of Corvane's crown,
    the tip of Bramm's horn, Isaura's flame. And an empty clasp."""
    spot = lambda a: (math.sin(a) * 0.192, 1.02 - 0.09 * math.cos(a * 1.35), math.cos(a) * 0.17 + 0.006)
    body.tube([[*spot(a), 0.006] for a in np.linspace(1.16, -1.16, 13)], front, 4, 18, at_swatch('gold'), HIPS, cap=False)
    shapes = [('boot', [[-0.044, 0.006, 0.006], [-0.036, 0.02, 0.009], [-0.019, 0.026, 0.01], [-0.002, 0.02, 0.009], [0.006, 0.006, 0.006]]),
              ('page', [[-0.072, 0.004, 0.004], [-0.066, 0.016, 0.009], [-0.054, 0.007, 0.006], [-0.016, 0.007, 0.006], [-0.004, 0.016, 0.009], [0.002, 0.004, 0.004]]),
              ('teal', [[-0.09, 0.001, 0.001], [-0.066, 0.015, 0.005], [-0.034, 0.019, 0.006], [-0.01, 0.007, 0.005], [0.004, 0.004, 0.004]]),
              ('blue', [[-0.058, 0.002, 0.002], [-0.05, 0.017, 0.015], [-0.034, 0.02, 0.016], [-0.014, 0.008, 0.008], [0.004, 0.003, 0.003]]),
              ('silver', [[-0.08, 0.001, 0.001], [-0.04, 0.012, 0.01], [-0.012, 0.018, 0.012], [0.004, 0.006, 0.006]]),
              ('horn', [[-0.074, 0.001, 0.001, 0.022], [-0.05, 0.009, 0.009, 0.01], [-0.02, 0.014, 0.013], [0.004, 0.016, 0.014]]),
              ('red', [[-0.056, 0.004, 0.004], [-0.046, 0.017, 0.013], [-0.028, 0.017, 0.013, 0.003], [-0.004, 0.006, 0.006, -0.004], [0.006, 0.002, 0.002, 0.002]])]
    for k, a in enumerate(np.linspace(0.98, -0.98, 8)):
        x, y, z = spot(a)
        at = place(x, y - 0.012, z + 0.006, 0, a) @ np.diag([1.25, 1.2, 1.25, 1])
        if k < 7:
            colour, rows = shapes[k]
            body.loft(rows, 7, 5, at_swatch(colour), HIPS, at=at, sway=0.03)
        else:
            ring(body, at @ place(0, -0.02, 0, PI / 2), 0.02, 0.005, 0.005, HIPS, 10, at_swatch('gold'), sway=0.03)


def hair(f):
    """Straight, parted in the middle: two heavy locks to the waist in front, a sheet of it behind."""
    body, strands = f.body, on('hair', lambda u, v: (u * 2) % 1.0001)
    ridge = lambda p, a, v: p + (p - p.mean(1, keepdims=True)) * (0.4 * np.clip(np.sin(a), 0, 1) ** 4)[..., None]
    cap_ = lambda u, v: np.stack([np.sin(lerp(1.15, 2 * PI - 1.15, u)) * (0.126 + 0.012 * v), 0.3 - 0.32 * v, np.cos(lerp(1.15, 2 * PI - 1.15, u)) * (0.134 + 0.01 * v)], -1)
    body.cloth(cap_, 10, 2, on('underhair'), at_swatch('hairdark'), HEAD, thick=0.02, rim=at_swatch('hairdark'), rest=head_rest)
    free = lambda p: smooth(0, -0.6, p[:, 1]) * 0.12
    for s in (1, -1):
        out = (s * 0.45, 0, 0.9)
        body.tube([[s * 0.05, 0.285, 0.115, 0.03, 0.014], [s * 0.1, 0.22, 0.106, 0.036, 0.017], [s * 0.128, 0.1, 0.098, 0.04, 0.02], [s * 0.132, -0.04, 0.128, 0.046, 0.024], [s * 0.128, -0.18, 0.2, 0.05, 0.026],
                   [s * 0.118, -0.34, 0.232, 0.046, 0.024], [s * 0.108, -0.45, 0.242, 0.03, 0.016], [s * 0.1, -0.54, 0.24, 0.001, 0.001]], out, 8, 14, strands, HEAD, cap=False, shape=ridge, sway=free, rest=head_rest)
        body.tube([[s * 0.12, 0.26, 0.05, 0.03, 0.014], [s * 0.15, 0.1, 0.06, 0.04, 0.018], [s * 0.172, -0.05, 0.1, 0.04, 0.02], [s * 0.18, -0.2, 0.172, 0.034, 0.018], [s * 0.17, -0.34, 0.205, 0.02, 0.012], [s * 0.155, -0.44, 0.215, 0.001, 0.001]],
                  out, 6, 9, strands, HEAD, cap=False, shape=ridge, sway=free, rest=head_rest)
        # brows that sweep out past the face
        brow = [[s * x, y, face_depth(s * x, y) + 0.004 if x < 0.09 else z, r, r * 0.8] for x, y, z, r in ((0.012, 0.194, 0, 0.005), (0.045, 0.2, 0, 0.0095), (0.082, 0.197, 0, 0.0095), (0.14, 0.184, 0.128, 0.008), (0.2, 0.145, 0.125, 0.001))]
        body.tube(brow, front, 6, 9, at_swatch('white'), HEAD, rest=head_rest, cap=False)
    for a in (1.6, 2.1, 2.6, PI, 3.68, 4.18, 4.68):
        f.lock(a, 0.5, 0.055, 0.05, 0, lift=0.012, n=6)
    # The rest hangs from the chest, or it would cut into the back when the head turns
    for x, end in ((-0.13, 1.0), (-0.065, 0.93), (0, 0.88), (0.065, 0.94), (0.13, 1.01)):
        body.tube([[x * 0.8, 1.5, -0.13, 0.04, 0.02], [x, 1.38, -0.185, 0.05, 0.024], [x * 1.1, 1.2, -0.225, 0.048, 0.024], [x, end + 0.1, -0.255, 0.034, 0.018], [x * 0.9, end, -0.262, 0.001, 0.001]], (0, 0, -1), 6, 7, strands, CHEST, cap=False, shape=ridge, sway=lambda p: smooth(1.4, 0.9, p[:, 1]) * 0.15)


def hat(body):
    worn = {'at': HAT, 'rest': head_rest}
    around = np.arange(48) / 48 * 2 * PI
    edge = 0.345 + 0.375 * abs(np.sin(around)) ** 5

    def brim(t, y):
        r = lerp(0.12, edge, t)
        x, z = np.sin(around) * r, np.cos(around) * r
        wing = abs(x) / 0.72
        return np.stack([x, y + 0.05 * (1 - t) ** 3 + 0.025 * (1 - np.cos(2 * PI * wing)) * t - 0.2 * wing ** 2.2 + 0.02 * np.cos(around) * t, z], 1)
    turn = lambda u, v: abs((u * 4) % 2 - 1)
    body.grid(np.stack([brim(t, y) for t, y in ((0, -0.012), (0.5, -0.013), (0.97, -0.012), (1, 0))]), on('under', turn, lambda u, v: 1 - v), HEAD, vs=np.array([0, 0.5, 0.95, 1]), flip=False, **worn)
    body.grid(np.stack([brim(t, y) for t, y in ((1, 0), (0.97, 0.012), (0.72, 0.013), (0.4, 0.014), (0, 0.03))]), on('brim', turn), HEAD, vs=np.array([0, 0.05, 0.3, 0.62, 1]), flip=False, **worn)
    crown = [[0, 0.034, 0, 0.158], [-0.012, 0.1, 0, 0.143], [-0.04, 0.2, -0.006, 0.127], [-0.062, 0.32, -0.012, 0.112], [-0.055, 0.44, -0.018, 0.094], [-0.012, 0.55, -0.024, 0.074], [0.062, 0.63, -0.026, 0.053], [0.155, 0.66, -0.026, 0.032], [0.238, 0.632, -0.022, 0.014], [0.285, 0.575, -0.018, 0.001]]
    body.tube(crown, front, 14, 20, on('crown', lambda u, v: abs(u * 2 - 1), lambda u, v: 1 - v), HEAD, cap=False, **worn)
    body.loft([[0.03, 0.166, 0.166], [0.036, 0.174, 0.174], [0.075, 0.166, 0.166], [0.081, 0.15, 0.15]], 18, 3, at_swatch('accent'), HEAD, cap=False, **worn)
    for y, r in ((0.034, 0.174), (0.079, 0.163)):
        ring(body, HAT @ place(0, y, 0), r, 0.007, 0.006, HEAD, 18, rest=head_rest)
    # The moon's eight phases on their orbit: full in front, new behind
    orbit = HAT @ place(-0.03, 0.25, -0.005, 0.2, 0, -0.24)
    ring(body, orbit, 0.24, 0.0055, 0.0055, HEAD, 36, rest=head_rest)
    for k in range(8):
        at = orbit @ place(math.sin(k * PI / 4) * 0.24, 0, math.cos(k * PI / 4) * 0.24, 0, k * PI / 4)
        if k == 0:
            orb(at, 0.042, HEAD, head_rest)
        elif k in (2, 6):
            star(at, 0.06, HEAD, True, head_rest)
        elif k == 4:
            star(at, 0.05, HEAD, False, head_rest)
        else:
            crescent(at @ place(0, 0, 0, 0, 0, 0 if k > 4 else PI), 0.034, HEAD, rest=head_rest)


def staff(body):
    metal = on('metal', lambda u, v: abs(((u + 0.375) % 1.0001) * 2 - 1), bounce(3))
    body.tube([[0, -1.1, 0, 0.0135], [0, -0.5, 0, 0.0155], [0, 0, 0, 0.0165], [0, 0.5, 0, 0.0165], [0, 0.78, 0, 0.018]], front, 7, 12, on('shaft', fv=bounce(3)), STAFF, cap=False)
    body.loft([[-1.115, 0.001, 0.001], [-1.08, 0.02, 0.02], [-1.0, 0.026, 0.026], [-0.985, 0.012, 0.012]], 7, 4, trim, STAFF, cap=False)
    for y, r, colour in ((-0.1, 0.024, 'gold'), (0.12, 0.024, 'gold'), (0.55, 0.026, 'trim'), (0.6, 0.026, 'accent'), (0.65, 0.03, 'trim')):
        body.loft([[y - 0.02, 0.014, 0.014], [y - 0.012, r, r], [y + 0.012, r, r], [y + 0.02, 0.014, 0.014]], 8, 3, at_swatch(colour), STAFF, cap=False)
    crescent(place(0, 0.835, 0, 0, 0.35, PI / 2), 0.1, STAFF, fat=0.26, n=12)
    # Two fixed rings, and one around the crystal that turns with it
    head = place(0, CRYSTAL_Y, 0, 0, 0.35)
    ring(body, head @ place(0, 0, 0, PI / 2), 0.205, 0.0085, 0.017, STAFF, 36, metal)
    ring(body, head @ place(0, 0, 0, 0.42, 0, -0.5), 0.178, 0.0075, 0.012, STAFF, 30, at_swatch('gold'))
    ring(body, place(0, 0, 0, PI / 2 - 0.35), 0.142, 0.0075, 0.012, CRYSTAL, 28, metal)
    for a in (0, 1, 2, 3):
        star(head @ place(math.sin(a * PI / 2 + PI / 4) * 0.225, math.cos(a * PI / 2 + PI / 4) * 0.225, 0, 0, 0, -a * PI / 2 - PI / 4), 0.034, STAFF, False)
    G.gem(place(0, 0, 0), 0.06, 0.115, CRYSTAL)
    orb(place(0, 0.142 * math.sin(0.35 + PI / 2), 0.142 * math.cos(0.35 + PI / 2)), 0.024, CRYSTAL)
    orb(place(0.142, 0, 0), 0.02, CRYSTAL)


# ---- painting: moons, constellations, exact circles ----
def moon(s, x, y, r, phase, light, dark):
    """phase -1 to 1: 0 is full, the shadow comes in from one side."""
    s.fill(s.disc(x, y, r), light)
    if phase:
        s.fill(s.disc(x, y, r) & s.disc(x + (1.25 - abs(phase)) * 2 * r * np.sign(phase), y, r * 1.12), dark)


def stars(s, points, colour, width=1.6, size=4.0):
    """A constellation: stars joined by straight lines."""
    s.fill(s.line(points, width), colour)
    for k, (x, y) in enumerate(points):
        s.fill(s.star(x, y, size * (1.9 if k % 3 == 1 else 1.1), 4, 0.35) if k % 3 != 2 else s.disc(x, y, size * 0.6), colour)


def paint(atlas, c):
    silver, gold, sky, coat, violet, accent = c['trim'], c['gold'], c['sky'], c['coat'], c['violet'], c['accent']

    # An old face: hollow cheeks, tired lids, two deep lines. Drawn over the usual one.
    x0, y0, w, h = REGIONS['face'][:4]
    s = Sheet(atlas, 'face', atlas[y0:y0 + h, x0:x0 + w].repeat(OVERSAMPLE, 0).repeat(OVERSAMPLE, 1))
    x, y = (s.X / s.w - 0.5) * 0.26, (1 - s.Y / s.h) * 0.36
    px = lambda mx, my: ((mx / 0.26 + 0.5) * s.w, (1 - my / 0.36) * s.h)
    s.fill((abs(x) > 0.05 + 0.9 * abs(y - 0.082) ** 1.1) & (y < 0.115) & (y > 0.04), c['skinshade'], 0.9)
    for d in (-1, 1):
        s.fill(s.line([px(d * 0.022, 0.1), px(d * 0.033, 0.083), px(d * 0.034, 0.068)], (1.2, 0.5)), c['skinshade'])
        s.fill(s.line([px(d * 0.02, 0.126), px(d * 0.045, 0.121), px(d * 0.07, 0.127)], (1.3, 0.5)), c['skinshade'])
    s.done()

    s = Sheet(atlas, 'torso', c['robe'])
    mid = s.w / 2
    s.fill(s.Y < 6, c['skin'])
    s.fill(abs(s.X - mid) < 30 - s.Y * 0.1, violet)
    s.fill(abs(abs(s.X - mid) - 30 + s.Y * 0.1) < 2, silver)
    s.done()

    s = Sheet(atlas, 'crown', coat)
    s.fill(s.Y > 160, c['coatdark'], 0.5)
    stars(s, [(18, 138), (40, 122), (62, 128), (88, 108)], silver, 1.5, 4.5)
    stars(s, [(40, 122), (52, 96), (36, 74), (58, 54), (50, 30)], silver, 1.5, 4.5)
    stars(s, [(100, 84), (82, 66), (94, 42)], silver, 1.5, 4)
    moon(s, 78, 88, 8, 0.5, silver, coat)
    for sx, sy in ((10, 104), (22, 88), (72, 144), (102, 132), (16, 52), (72, 34), (30, 16), (90, 18)):
        s.fill(s.disc(sx, sy, 1.8), silver)
    s.done()
    s = Sheet(atlas, 'brim', coat)
    s.fill(s.Y < 18, silver)
    s.fill((s.Y > 16) & (s.Y < 19), c['trimdark'])
    for k in range(5):
        moon(s, 16 + k * 32, 38, 9, (k - 2) / 2.6, silver, coat)
        s.fill(s.disc(k * 32, 38, 2.4), silver)
    s.fill((s.Y > 57) & (s.Y < 60), silver)
    s.fill(s.Y > 84, c['coatdark'])
    s.done()
    s = Sheet(atlas, 'under', violet)
    s.fill(s.Y < 11, silver)
    s.fill((abs(s.Y - 28) < 1.2) | (abs(s.Y - 56) < 1.2), accent)
    s.fill(np.hypot((s.X % 32) - 16, s.Y - 28) < 3.6, sky)
    s.done()

    # The lining is the sky. The middle is behind the body, so the best of it is near the edges.
    s = Sheet(atlas, 'starmap', violet)
    s.fill(s.Y < 40, c['night'], 0.35)
    for cx, cy, radii in ((21, 122, (17, 24, 34)), (99, 104, (15, 23, 34)), (60, 120, (20, 28))):
        for r in radii:
            s.fill(s.ring(cx, cy, r, 1.2), accent)
    moon(s, 21, 122, 10, 0.4, sky, accent)
    moon(s, 99, 104, 9, -0.4, sky, accent)
    moon(s, 60, 120, 14, 0, accent, violet)
    stars(s, [(7, 62), (17, 80), (30, 72), (38, 96), (34, 122)], sky, 2.4, 4.6)
    stars(s, [(6, 156), (17, 170), (31, 156), (44, 168)], sky, 2.4, 4.6)
    stars(s, [(113, 48), (104, 70), (92, 62), (83, 86), (86, 116)], sky, 2.4, 4.6)
    stars(s, [(114, 142), (103, 158), (92, 142), (78, 160)], sky, 2.4, 4.6)
    stars(s, [(48, 60), (60, 74), (72, 58)], sky, 1.5, 4)
    for sx, sy in ((9, 98), (25, 50), (41, 140), (13, 40), (111, 88), (95, 40), (75, 134), (109, 176), (52, 170), (66, 30), (28, 184), (115, 120)):
        s.fill(s.disc(sx, sy, 1.6), sky)
    s.fill((np.minimum(s.X, s.w - s.X) < 2.6) | (s.Y > 187), silver)
    s.done()

    # Outside: u from the middle of the back to the front edge
    s = Sheet(atlas, 'cloak', coat)
    s.fill(s.Y > 120, c['coatdark'], 0.2)
    s.X *= 0.48  # the back is narrower than the hem
    for r, width in ((44, 2.4), (38, 1.2), (20, 1.4)):
        s.fill(s.ring(0, 100, r, width), silver)
    s.fill(s.disc(0, 100, 13), silver)
    for k in range(5):
        a = -PI / 2 + k * PI / 4
        moon(s, math.cos(a) * 29, 100 + math.sin(a) * 29, 5, (k - 2) / 2.6, silver, coat)
    s.X /= 0.48
    stars(s, [(92, 50), (76, 72), (92, 98), (88, 132)], silver, 1.4, 4)
    inset = np.minimum(s.w - s.X, s.h - s.Y)
    s.fill((inset < 8) | ((inset > 26) & (inset < 27.6)), silver)
    s.fill((inset > 7) & (inset < 8.6), c['trimdark'])
    for k in range(6):
        moon(s, 10 + k * 17, 175, 5, (k - 2.5) / 3, silver, coat)
    s.done()
    s = Sheet(atlas, 'mantle', coat)
    s.fill((s.Y > 70) | (s.X > 249), silver)
    s.fill((s.Y > 67.5) & (s.Y < 71), c['trimdark'])
    for k in range(9):
        moon(s, 14 + k * 28, 51, 9.5, ((k * 2) % 7 - 3) / 4, silver, coat)
        s.fill(s.disc(28 + k * 28, 51, 1.8), silver)
    s.fill((s.Y > 32) & (s.Y < 34.6), silver)
    s.done()
    s = Sheet(atlas, 'cuff', c['robe'])
    s.fill(s.Y > 18, silver)
    s.fill((s.Y > 16.6) & (s.Y < 18.4), c['trimdark'])
    s.fill(s.Y > 28, violet)
    s.fill((s.Y > 11.5) & (s.Y < 13.2), silver)
    s.done()

    # Darker in the nine folds
    s = Sheet(atlas, 'robe', c['robe'])
    s.fill(np.cos(9 * PI * (1 - s.X / s.w)) < -0.45, coat)
    s.fill((s.Y > 234) | ((s.Y > 217) & (s.Y < 222)), silver)
    s.done()
    # The panel lies on its side: X runs down the robe
    s = Sheet(atlas, 'panel', c['silver'])
    s.fill(abs(s.Y - 36) > 29, coat)
    s.fill(abs(abs(s.Y - 36) - 28) < 1.4, gold)
    for k in range(6):
        # moon() shades sideways, across the panel, so the axes are swapped
        s.X, s.Y = s.Y, s.X
        moon(s, 36, 88 + k * 39, 13.5, (-0.7, -0.4, 0, 0.3, 0.55, 0.8)[k], accent, lerp(c['silver'], accent, 0.25))
        s.fill(s.disc(36, 107.5 + k * 39, 2.2), gold)
        s.X, s.Y = s.Y, s.X
    s.fill(s.X > 307, silver)
    s.done()

    s = Sheet(atlas, 'metal', silver)
    s.fill((s.Y % 10 < 1.5) & (abs(s.X - 16) > 8), c['trimdark'])
    s.done()
    s = Sheet(atlas, 'shaft', c['silver'])
    s.fill(s.Y % 40 < 5, accent)
    s.done()
