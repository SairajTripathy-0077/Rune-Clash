"""Ondine Vell: a hex took her voice. A veil with the seal over her mouth, hair like a breaking wave, a robe of surf, a tuning fork with a drop of water."""
from figure import *

LOOK = {'coat': 0x3F8FDC, 'trim': 0xE6F2FA, 'accent': 0xFF8790, 'glow': 0xA9E6FF,
        'colours': {'skin': 0xFFEDE4, 'hair': 0xB6EDFA, 'hairdark': 0x6CC0E6, 'hairdeep': 0x4394D2, 'hairlight': 0xDCF8FF, 'glove': 0xDDF2FF,
                    'foam': 0xD4F0FF, 'aqua': 0x86CDF0, 'deep': 0x1E4796, 'silver': 0xDDEFFF}}
SHOW = {'scale': 1.05, 'idle': {
    'hips': [-0.06, 0.95, 0], 'pelvis': [0, -0.4, -0.17], 'chest': [-0.04, -0.1, 0.12], 'head': [0.08, 0.04, 0.17],
    'left': [0.42, 1.2, 0.25], 'palm': [-1.24, -0.34, -2.01], 'grip': [-0.4, 1.0, 0.2], 'staff': [0.04, 0, 0.04],
    'feet': [[0.12, 0.1, 0.19, 0, 0.4], [-0.075, 0.1, -0.06, 0, -0.35]]}}
SWATCHES += ['foam', 'aqua', 'deep', 'silver']
REGIONS |= {'skirt': (288, 16, 224, 176, 112, 88), 'tier': (0, 192, 192, 96, 96, 48), 'fin': (0, 288, 192, 96, 96, 48), 'panel': (192, 192, 96, 192, 48, 96), 'train': (288, 192, 96, 192, 48, 96),
            'finside': (128, 128, 160, 56, 96, 48), 'mane': (384, 192, 64, 192, 64, 192), 'undermane': (448, 192, 64, 192, 64, 192), 'shell': (0, 384, 256, 72, 256, 72), 'veil': (0, 456, 128, 56, 128, 56), 'band': (128, 456, 128, 56, 128, 56)}

foam, silver, deep, coral = [at_swatch(k) for k in ('foam', 'silver', 'deep', 'accent')]
DOME = np.array([0, 0.18, -0.012])


def on_head(a, y, lift, w):
    """A point of a lock lying on the skull: angle from the front, height, distance from the hair's surface, half width."""
    k = math.sqrt(max(0, 1 - (max(y - 0.18, 0) / 0.166) ** 2))
    return [math.sin(a) * (0.137 * k + lift), y, math.cos(a) * (0.158 * k + lift) + DOME[2], w]


def lock(f, path, n, bone, region='mane', thick=0.36, middle=None, **more):
    """A clump of hair through rows of [x, y, z, half width], ridged on the side that faces away from the middle."""
    s = sample(path, np.linspace(0, 1, n + 1))
    core = np.stack([0 * s[:, 0], np.minimum(s[:, 1], 0.19), 0 * s[:, 0]], 1) if middle is None else middle(s)
    ridge = lambda p, a, v: p + (p - p.mean(1, keepdims=True)) * (0.55 * np.clip(np.sin(a), 0, 1) ** 4)[..., None]
    f.body.tube([[*p[:3], max(p[3], 0.001), max(p[3] * thick, 0.001)] for p in s], s[:, :3] - core, 6, n, on(region, lambda u, v: (u * 2) % 1.0001), bone, cap=False, shape=ridge, **more)


def head_hair(f):
    turns = np.arange(20) / 20 * 2 * PI
    side = abs((turns + PI) % (2 * PI) - PI)
    edge = lerp(1.05, 2.25, smooth(0.6, 1.5, side))
    rings = [(t, 1.0) for t in np.linspace(0.02, 1, 7)] + [(1.0, 0.82)]
    dome = [np.stack([np.sin(turns) * np.sin(edge * t) * 0.137 * k, 0.18 + np.cos(edge * t) * 0.166 * (1 if k == 1 else 0.98), np.cos(turns) * np.sin(edge * t) * 0.158 * k + DOME[2]], 1) for t, k in rings]
    f.body.grid(np.stack(dome), at_swatch('hair'), HEAD, rest=head_rest)
    loose = dict(rest=head_rest, sway=lambda p: smooth(0.1, -0.25, p[:, 1]) * 0.22)
    # A side parting: a wide sweep to her left, a narrower one to her right, long locks beside the face
    for path, n in (
            ([(-0.5, 0.33, -0.012, 0.018), (0.0, 0.32, 0.012, 0.045), (0.55, 0.276, 0.022, 0.058), (0.98, 0.19, 0.028, 0.054), (1.16, 0.09, 0.034, 0.045), (1.1, -0.03, 0.036, 0.04), (0.86, -0.15, 0.062, 0.03), (0.78, -0.25, 0.115, 0.012), (0.95, -0.31, 0.15, 0)], 12),
            ([(-0.5, 0.33, -0.012, 0.018), (-0.68, 0.302, 0.014, 0.045), (-0.98, 0.22, 0.026, 0.052), (-1.14, 0.12, 0.032, 0.044), (-1.1, 0.01, 0.034, 0.038), (-0.9, -0.12, 0.055, 0.027), (-0.78, -0.22, 0.1, 0.01), (-0.92, -0.28, 0.13, 0)], 11),
            ([(-0.5, 0.33, 0.004, 0.015), (-0.42, 0.29, 0.018, 0.03), (-0.2, 0.245, 0.022, 0.026), (0.12, 0.212, 0.022, 0)], 5),
            ([(-0.35, 0.33, 0.006, 0.015), (0.05, 0.3, 0.02, 0.032), (0.4, 0.25, 0.028, 0.028), (0.62, 0.2, 0.026, 0)], 6),
            ([(0.7, 0.33, -0.016, 0.03), (1.25, 0.28, 0.008, 0.055), (1.42, 0.17, 0.032, 0.056), (1.45, 0.04, 0.055, 0.05), (1.35, -0.09, 0.075, 0.038), (1.15, -0.2, 0.1, 0)], 9),
            ([(-0.8, 0.33, -0.016, 0.03), (-1.25, 0.28, 0.008, 0.055), (-1.42, 0.17, 0.032, 0.056), (-1.45, 0.04, 0.055, 0.05), (-1.38, -0.09, 0.075, 0.036), (-1.3, -0.19, 0.09, 0)], 9)):
        lock(f, [on_head(*p) for p in path], n, HEAD, 'hair', 0.4, **loose)
    for a, low in ((1.85, -0.26), (2.3, -0.42), (2.75, -0.3), (3.2, -0.5), (3.65, -0.34), (4.1, -0.44), (4.5, -0.24)):
        lock(f, [on_head(*p) for p in ((a, 0.335, -0.02, 0.03), (a, 0.29, 0.008, 0.055), (a, 0.17, 0.028, 0.062), (a, 0.04, 0.042, 0.06), (a, low * 0.5, 0.045, 0.042), (a + 0.12, low, 0.075, 0))], 8, HEAD, 'hair', 0.4, **loose)


def mane(f):
    """The wave: it grows from under the hair of the head, follows the back, and breaks to her left."""
    drape = lambda p: (CHEST, HIPS, smooth(1.2, 0.75, p[:, 1]) * 0.7)
    middle = lambda s: np.stack([0 * s[:, 0], s[:, 1] + 0.1 * smooth(1.0, 0.4, s[:, 1]), 0 * s[:, 0] + 0.15], 1)
    for path, n, region in (
            ([(0.06, 1.53, -0.07, 0.05), (0.15, 1.36, -0.15, 0.09), (0.2, 1.14, -0.19, 0.115), (0.32, 0.93, -0.22, 0.125), (0.55, 0.83, -0.23, 0.115), (0.78, 0.89, -0.22, 0.09), (0.92, 1.05, -0.2, 0.066), (0.89, 1.21, -0.19, 0.046), (0.76, 1.27, -0.18, 0.03), (0.65, 1.2, -0.18, 0.016), (0.68, 1.11, -0.18, 0)], 26, 'mane'),
            ([(0.03, 1.53, -0.09, 0.05), (0.07, 1.3, -0.19, 0.1), (0.1, 1.0, -0.24, 0.12), (0.2, 0.73, -0.27, 0.125), (0.42, 0.58, -0.29, 0.115), (0.66, 0.6, -0.28, 0.08), (0.81, 0.72, -0.27, 0.052), (0.77, 0.85, -0.26, 0.03), (0.66, 0.86, -0.25, 0.014), (0.61, 0.79, -0.25, 0)], 21, 'mane'),
            ([(0, 1.53, -0.1, 0.05), (0, 1.28, -0.22, 0.1), (0, 0.96, -0.27, 0.12), (0.05, 0.65, -0.32, 0.12), (0.2, 0.43, -0.36, 0.1), (0.42, 0.36, -0.38, 0.068), (0.58, 0.44, -0.37, 0.035), (0.56, 0.54, -0.36, 0.014), (0.49, 0.54, -0.35, 0)], 18, 'mane'),
            ([(-0.05, 1.53, -0.08, 0.05), (-0.13, 1.34, -0.17, 0.085), (-0.17, 1.1, -0.2, 0.1), (-0.2, 0.86, -0.23, 0.1), (-0.32, 0.68, -0.25, 0.08), (-0.48, 0.68, -0.24, 0.052), (-0.58, 0.79, -0.23, 0.032), (-0.54, 0.9, -0.22, 0.016), (-0.46, 0.88, -0.22, 0)], 17, 'mane'),
            ([(-0.1, 1.52, -0.05, 0.04), (-0.2, 1.36, -0.11, 0.06), (-0.26, 1.18, -0.14, 0.064), (-0.35, 1.05, -0.16, 0.048), (-0.46, 1.07, -0.16, 0.024), (-0.47, 1.17, -0.15, 0)], 11, 'mane'),
            ([(0.06, 1.5, -0.07, 0.06), (0.1, 1.25, -0.15, 0.12), (0.14, 0.95, -0.18, 0.13), (0.24, 0.7, -0.22, 0.11), (0.42, 0.52, -0.25, 0.06), (0.55, 0.52, -0.25, 0)], 10, 'undermane'),
            ([(-0.06, 1.5, -0.07, 0.06), (-0.1, 1.25, -0.15, 0.11), (-0.12, 0.95, -0.18, 0.12), (-0.13, 0.7, -0.22, 0.09), (-0.2, 0.5, -0.25, 0.05), (-0.3, 0.44, -0.25, 0)], 10, 'undermane')):
        lock(f, path, n, drape, region, 0.3, middle, sway=lambda p: smooth(1.35, 0.5, p[:, 1]) * 0.4 + 0.25 * smooth(0.25, 0.8, abs(p[:, 0])))


def veil_shape(y):
    """Half width, depth and centre of the veil: the cheeks, then drawn in below the chin."""
    rx, rz, cz = [np.interp(np.maximum(y, 0.075), SKULL[:, 0], SKULL[:, k]) for k in (1, 2, 3)]
    return (rx + 0.01) * lerp(0.62, 1, smooth(-0.05, 0.065, y)), rz + 0.012, cz


def veil_at(x, y):
    rx, rz, cz = veil_shape(y)
    return cz + rz * np.sqrt(np.clip(1 - (x / rx) ** 2, 0, 1)) + 0.017 * bump(x, 0, 0.03) * smooth(0.05, 0.105, y)


def veil(f):
    def cloth(u, v):
        a = (u * 2 - 1) * 1.9
        y = lerp(0.115 + 0.008 * abs(a), -0.03 + 0.055 * abs(a) - 0.01 * abs(np.sin(a * 5)), v)
        rx, rz, cz = veil_shape(y)
        x = np.sin(a) * rx
        return np.stack([x, y, np.where(np.cos(a) > 0.2, veil_at(x, y), cz + rz * np.cos(a))], -1)
    f.body.cloth(cloth, 22, 5, on('veil'), deep, HEAD, thick=0.008, rim=foam, rest=head_rest)


def seal(f, depth, x0, y0, r, bone, rest=None):
    """The hex that keeps her silent: a hexagon, struck through."""
    def flat(points, w):
        """A stroke of light through points, laid on the surface depth(x, y)."""
        p = np.array(points, float)
        t = np.gradient(p, axis=0)
        n = np.stack([-t[:, 1], t[:, 0]], 1) / np.linalg.norm(t, axis=1, keepdims=True) * w / 2
        rows = np.stack([p - n, p + n]) * r + [x0, y0]
        f.light.grid(np.concatenate([rows, depth(rows[..., 0], rows[..., 1])[..., None]], 2), lambda u, v: (u * 0, v * 0), bone, wrap=False, rest=rest, flip=False)
    corners = [(math.sin(k * PI / 3), math.cos(k * PI / 3)) for k in range(7)]
    for a, b in zip(corners, corners[1:]):
        flat([lerp(np.array(b), np.array(a), t) for t in (-0.06, 0.5, 1.06)], 0.25)
    flat([(x, 0) for x in np.linspace(-1.6, 1.6, 9)], 0.26)


def tiara(f):
    """Coral, growing in five points out of a silver band."""
    band = [on_head(a, 0.292 - 0.05 * (abs(a) / 1.3) ** 2, 0.044, 0) for a in np.linspace(-1.3, 1.3, 9)]
    f.body.tube([[*p[:3], 0.009, 0.013] for p in band], (0, 1, 0), 5, 14, silver, HEAD, rest=head_rest, cap=False)
    for a, size in ((0, 0.16), (0.48, 0.115), (-0.48, 0.115), (0.94, 0.085), (-0.94, 0.085)):
        x, y, z, _ = on_head(a, 0.292 - 0.05 * (abs(a) / 1.3) ** 2, 0.042, 0)
        out = np.array([math.sin(a) * 0.75, 1, 0.12 * math.cos(a)])
        at_ = lambda t, bend=0.0: [x + out[0] * size * t + bend * math.cos(a), y + out[1] * size * t, z + out[2] * size * t]
        f.body.tube([[*at_(-0.08), 0.013], [*at_(0.35, 0.004), 0.012], [*at_(0.7, -0.004), 0.0095], [*at_(1), 0.002]], front, 5, 5, coral, HEAD, rest=head_rest)
        for d, t in ((1, 0.3), (-1, 0.48)):
            f.body.tube([[*at_(t), 0.008], [*at_(t + 0.16, d * size * 0.2), 0.0075], [*at_(t + 0.36, d * size * 0.26), 0.002]], front, 4, 3, coral, HEAD, rest=head_rest)
    f.gem(place(*on_head(0, 0.29, 0.058, 0)[:3]), 0.017, 0.026, HEAD, head_rest)


def lashes(f):
    for s in (1, -1):
        for k, size in ((0.7, 0.014), (0.92, 0.019), (1.1, 0.02)):
            x, y = 0.017 + 0.066 * k, EYE_Y + 0.018 * (1.25 - k) + 0.004
            f.body.tube([[s * (x + q * size * (0.35 + k * 0.6)), y - EYE_Y + q * size * 0.75, float(face_depth(s * x, y)) + 0.008 + 0.004 * q, r] for q, r in ((0, 0.0045), (0.5, 0.0035), (1, 0.001))],
                        front, 4, 2, ink, EYES, rest=place(0, HEAD_Y + EYE_Y, 0))


def robe(f):
    """Fitted to the knee, then three breaking waves. Each half follows its own leg, panels cover where they meet."""
    f.torso()
    for key in ('position', 'world'):  # a narrower waist
        p = f.body.parts[-1][key]
        p[:, [0, 2]] *= 1 - 0.14 * bump(p[:, 1:2], 1.09, 0.09)
    for i, s in enumerate((1, -1)):
        thigh = lambda p, i=i: (np.where(p[:, 1] > 0.7, HIPS, THIGH + i), np.where(p[:, 1] > 0.7, THIGH + i, SHIN + i), np.where(p[:, 1] > 0.7, smooth(1.0, 0.84, p[:, 1]), smooth(0.57, 0.43, p[:, 1])))
        c = s * 0.08
        f.body.loft([[1.03, 0.055, 0.085, s * 0.055], [0.98, 0.078, 0.096, s * 0.074], [0.92, 0.097, 0.107, c], [0.83, 0.098, 0.106, c], [0.72, 0.09, 0.097, c], [0.61, 0.082, 0.09, c], [0.52, 0.084, 0.092, c], [0.42, 0.075, 0.08, c]],
                    16, 10, on('skirt', lambda u, v: abs(u * 2 - 1)), thigh, cap=False)
        f.body.loft([[0.45, 0.05, 0.055, c], [0.25, 0.042, 0.046, c], [0.08, 0.03, 0.034, c]], 6, 3, deep, SHIN + i, cap=False)
        for y0, drop, r0, r1, back in ((0.62, 0.23, 0.066, 0.165, 0.05), (0.46, 0.22, 0.09, 0.2, 0.15), (0.32, 0.27, 0.095, 0.235, 0.4)):
            def tier(u, v, s=s, y0=y0, drop=drop, r0=r0, r1=r1, back=back):
                a = s * (2 * PI * u - PI / 2)
                inner, behind = np.clip(-s * np.sin(a), 0, 1), np.clip(-np.cos(a), 0, 1)
                wave = np.cos(u * 2 * PI * 6 + y0 * 9)
                r = lerp(r0, r1, v ** 1.5) * (1 + 0.13 * v * wave) * (1 - 0.2 * v * inner) * (1 + back * v * behind)
                return np.stack([s * 0.08 + np.sin(a) * r, y0 - drop * (1.25 * v - 0.25 * v ** 4) - 0.018 * v * wave, np.cos(a) * r], -1)
            f.body.cloth(tier, 24, 3, on('tier', lambda u, v: (u * 3) % 1.0001), deep, lambda p, i=i: (THIGH + i, SHIN + i, smooth(0.57, 0.43, p[:, 1])), rim=foam, facing=s, sway=lambda p: smooth(0.45, 0.05, p[:, 1]) * 0.12)
        shoe = [[0, -0.034, -0.058, 0.03, 0.036], [0, -0.03, -0.02, 0.04, 0.05], [0, -0.05, 0.05, 0.042, 0.038], [0, -0.066, 0.12, 0.036, 0.026], [0, -0.072, 0.18, 0.02, 0.016], [0, -0.066, 0.21, 0.003, 0.003]]
        f.body.tube(shoe, (0, 1, 0), 8, 6, silver, FOOT + i, rest=place(c, 0.1, 0))
    between = lambda p: (np.where(p[:, 1] > 0.99, HIPS, THIGH), np.where(p[:, 1] > 0.99, HIPS, THIGH + 1), np.clip(0.5 - p[:, 0] * 2, 0.2, 0.8))
    for z, wide, length, region, n in ((1, (0.07, 0.14), 0.84, 'panel', 9), (-1, (0.1, 0.22), 0.95, 'train', 9)):
        def panel(u, v):
            x = u * 2 - 1
            return np.stack([z * x * lerp(*wide, v), 1.07 - v * length * (1 - 0.16 * abs(x) ** 1.5), z * (0.107 + 0.025 * smooth(0, 0.3, v) + 0.085 * v ** 2 + 0.007 * v * np.cos(x * 7) - (0.03 + 0.04 * v) * x * x)], -1)
        f.body.cloth(panel, 6, n, on(region), deep, between, rim=foam, sway=lambda p: smooth(0.95, 0.3, p[:, 1]) * 0.25)
    # Sash, and its ends on her left hip
    f.body.loft([[1.045, 0.118, 0.1], [1.06, 0.124, 0.108], [1.1, 0.112, 0.098], [1.14, 0.114, 0.1], [1.15, 0.106, 0.09]], 18, 4, on('band', lambda u, v: (u * 2) % 1.0001), HIPS, cap=False)
    for k, (dx, low) in enumerate(((0.05, 0.56), (0.0, 0.68))):
        def tail(u, v):
            w = (u * 2 - 1) * (0.014 + 0.026 * v)
            return np.stack([0.1 + dx * v + w * 0.8 + 0.02 * np.sin(v * 5 + k), 1.09 - (1.09 - low) * v - 0.03 * v * (1 - abs(u * 2 - 1)), 0.112 + 0.02 * smooth(0, 0.2, v) + 0.05 * v - w * 0.5 + 0.016 * k], -1)
        f.body.cloth(tail, 2, 6, coral, coral, lambda p: (HIPS, THIGH, smooth(1.0, 0.75, p[:, 1]) * 0.7), thick=0.01, rim=foam, sway=lambda p: smooth(1.05, 0.6, p[:, 1]) * 0.35)
    f.body.tube([[0.1, 1.12, 0.085, 0.012], [0.105, 1.09, 0.1, 0.03], [0.1, 1.05, 0.095, 0.012]], front, 7, 4, coral, HIPS)


def fins(f):
    """Tight to the elbow, then a wide sleeve that hangs like a fin."""
    for i, s in enumerate((1, -1)):
        arm = arm_space(s)
        reach = lambda p, i=i: (np.where(p[:, 1] > -0.14, CHEST, ARM + i), np.where(p[:, 1] > -0.14, ARM + i, FOREARM + i), np.where(p[:, 1] > -0.14, smooth(0.06, -0.03, p[:, 1]), smooth(-0.2, -0.32, p[:, 1])))
        f.body.tube([[0, 0.05, 0, 0.034], [0, 0.01, 0, 0.058], [0, -0.07, 0, 0.055], [0, -0.16, 0, 0.046], [0, -0.26, 0, 0.044], [0, -0.38, 0, 0.036], [0, -0.5, 0, 0.032]], front, 9, 10, at_swatch('coat'), reach, at=arm, cap=False)
        def fin(u, v, s=s):
            a = s * (PI / 2 + 2 * PI * u)
            low = (0.5 + 0.5 * np.cos(a)) ** 1.8
            rib = abs(np.sin(a * 4))
            return np.stack([np.sin(a) * lerp(0.05, 0.07, v), -0.15 - v * (0.27 + 0.12 * low) - 0.045 * v ** 3 * (1 - rib),
                             lerp(np.cos(a) * 0.05, -0.058 + low * 0.48 * (1 - 0.12 * (1 - rib) * v), v ** 1.25)], -1)
        f.body.cloth(fin, 24, 5, on('fin', lambda u, v: abs(u * 2 - 1)), on('finside', lambda u, v: abs(u * 2 - 1)), reach, at=arm, rim=at_swatch('coat'), facing=s, sway=lambda p: smooth(0.08, 0.32, p[:, 2]) * 0.2)
        f.body.loft([[-0.5, 0.036, 0.036], [-0.485, 0.042, 0.042], [-0.45, 0.043, 0.043], [-0.435, 0.036, 0.036]], 9, 3, silver, FOREARM + i, at=arm, cap=False)


def shell(f):
    """A scalloped shell over the shoulders, and the high collar."""
    drape = lambda p: (CHEST, np.where(p[:, 0] > 0, ARM, ARM + 1), smooth(0.11, 0.28, abs(p[:, 0])) * 0.7)
    rows = [[0.064, 0.064, 1.505], [0.115, 0.098, 1.488], [0.18, 0.128, 1.45], [0.232, 0.15, 1.38], [0.262, 0.162, 1.3]]
    def cape(u, v):
        a = 2 * PI * u + PI
        scallop = abs(np.sin(u * PI * 14))
        w = v * (0.86 + 0.14 * scallop) * (0.9 + 0.1 * np.cos(a * 2))
        r = sample(rows, w)
        fold = 1 + 0.05 * w * (scallop * 2 - 1)
        return np.stack([np.sin(a) * r[..., 0] * fold, r[..., 2], np.cos(a) * r[..., 1] * fold], -1)
    f.body.cloth(cape, 42, 3, on('shell', lambda u, v: abs(u * 2 - 1)), deep, drape, rim=foam)
    f.body.loft([[1.47, 0.085, 0.082], [1.5, 0.064, 0.064], [1.53, 0.06, 0.06], [1.548, 0.066, 0.066], [1.552, 0.058, 0.058]], 14, 4, deep, CHEST, cap=False)


def fork(f):
    """A silver tuning fork taller than she is."""
    body = f.body
    body.tube([[0, -0.9, 0, 0.013], [0, 0.0, 0, 0.0145], [0, 0.72, 0, 0.017]], front, 7, 4, silver, STAFF, cap=False)
    body.tube([[0, -0.95, 0, 0.001], [0, -0.9, 0, 0.022], [0, -0.86, 0, 0.026], [0, -0.82, 0, 0.012]], front, 7, 4, coral, STAFF, cap=False)
    body.tube([[0, 0.08, 0, 0.016], [0, 0.095, 0, 0.023], [0, 0.2, 0, 0.023], [0, 0.215, 0, 0.016]], front, 7, 3, coral, STAFF, cap=False)
    body.loft([[0.66, 0.016, 0.016], [0.68, 0.036, 0.036], [0.7, 0.036, 0.036], [0.72, 0.02, 0.02], [0.75, 0.024, 0.024], [0.8, 0.034, 0.03]], 8, 7, foam, STAFF)
    for s in (-1, 1):
        body.tube([[0, 0.785, 0, 0.026], [s * 0.07, 0.8, 0, 0.026], [s * 0.118, 0.87, 0, 0.024], [s * 0.112, 1.0, 0, 0.021], [s * 0.1, 1.2, 0, 0.021], [s * 0.112, 1.36, 0, 0.024], [s * 0.116, 1.38, 0, 0.012]], front, 6, 13, silver, STAFF)
        body.loft([[1.27, 0.022, 0.022], [1.285, 0.032, 0.032], [1.3, 0.022, 0.022]], 8, 2, coral, STAFF, cap=False, at=place(s * 0.105, 0, 0))
    drop = [[-0.085, 0.001, 0.001], [-0.07, 0.045, 0.045], [-0.03, 0.066, 0.066], [0.02, 0.055, 0.055], [0.08, 0.022, 0.022], [0.145, 0.001, 0.001]]
    f.light.loft(drop, 10, 9, lambda u, v: (u * 0, v * 0), CRYSTAL, cap=False, shade=np.repeat(np.linspace(0.45, 1, 10), 10))
    hoop = lambda r, w, y, tilt: f.light.tube([[math.sin(k * PI / 8) * r, 0, math.cos(k * PI / 8) * r, w] for k in range(17)], (0, 1, 0), 4, 20, lambda u, v: (u * 0, v * 0), CRYSTAL, cap=False, at=place(0, y, 0, tilt), shade=0.6)
    hoop(0.185, 0.0065, 0.0, 0.32)
    for a, y in ((0.4, 0.09), (2.6, -0.06), (4.5, 0.16)):
        f.gem(place(math.sin(a) * 0.2, y, math.cos(a) * 0.2), 0.016, 0.032, CRYSTAL, sides=4)


def dress(f):
    robe(f); fins(f); shell(f); mane(f)
    f.face(); f.eyes(1.08, 0.004, 0.7, (0.213, 0.221, 0.202)); lashes(f); head_hair(f); veil(f); tiara(f)
    made = len(f.body.parts)
    f.hands()
    for p in f.body.parts[made:]:
        if p['joints'][0, 0] == HAND:
            p['world'] = p['world'] + [3, 0, 0]  # both hands are made at the origin: apart, they don't darken each other
    fork(f)
    seal(f, lambda x, y: veil_at(x, y) + 0.009, 0, 0.053, 0.045, HEAD, head_rest)
    seal(f, lambda x, y: np.interp(y, [1.38, 1.45, 1.488], [0.164, 0.142, 0.112]) - x * x * 2.5, 0, 1.43, 0.03, CHEST)
    # What she offers: one drop over the open palm
    f.light.loft([[-0.03, 0.001, 0.001], [-0.02, 0.018, 0.018], [0, 0.024, 0.024], [0.03, 0.012, 0.012], [0.06, 0.001, 0.001]], 7, 6, lambda u, v: (u * 0, v * 0), HAND, cap=False, at=place(0, 0.09, 0.1, PI / 2), shade=0.9)


# ---- pattern: scales, foam, and a sound that ends in a flat line ----
def scales(s, r, colour, edge, mask=True):
    for row in range(int(s.h / r) + 1, -2, -1):
        x = (s.X + (row % 2) * r) % (2 * r) - r
        d = np.hypot(x, s.Y - row * r)
        s.fill((d < r) & mask, colour(row) if callable(colour) else colour)
        s.fill((d < r) & (d > r * 0.84) & mask, edge)


def surf(s, y, size, c):
    """Foam from y down: a scalloped edge, a line under it, and bubbles."""
    crest = y + size * 0.5 * (1 - abs(np.sin(s.X * PI / size)))
    s.fill(s.Y > crest, c['aqua'])
    s.fill(s.Y > crest + size * 0.35, c['foam'])
    s.fill(np.hypot((s.X % size) - size / 2, s.Y - y + size * 0.55) < size * 0.13, c['foam'])


def flatline(s, x, top, bottom, reach, colour, width):
    """A voice, seen as a wave down the cloth, that stops."""
    t = np.linspace(0, 1, 90)
    a = reach * np.clip(1 - t / 0.62, 0, 1) ** 0.7 * np.sin(t * PI * 26)
    s.fill(s.line([(x + k, lerp(top, bottom, q)) for k, q in zip(a, t)], width), colour)


def paint(atlas, c):
    coat, dark, white, aqua, night = c['coat'], mix(LOOK['coat'], 0x1E2F80, 0.45), c['foam'], c['aqua'], c['deep']

    s = Sheet(atlas, 'face', c['skin'])
    x, y = (s.X / s.w - 0.5) * 0.26, (1 - s.Y / s.h) * 0.36
    s.fill(np.hypot((abs(x) - 0.062) / 0.02, (y - 0.124) / 0.008) < 1, mix(0xFFEDE4, LOOK['accent'], 0.6), 0.4)
    s.fill(y > 0.246 - 0.5 * abs(x) + 0.008 * np.sin(x * 160), mix(0xFFEDE4, 0x6A5FA0, 0.35))
    for d in (-1, 1):  # two pearls under each eye
        for px, py, r in ((0.052, 0.1235, 0.0032), (0.066, 0.1265, 0.0026)):
            s.fill(np.hypot(x - d * px, y - py) < r, white)
    s.done()

    s = Sheet(atlas, 'torso', coat)
    mid = s.w / 2
    scales(s, 9, coat, aqua, abs(s.X - mid) > 30)
    s.fill(abs(s.X - mid) < 27 - (s.Y - 40) * 0.2, aqua)
    s.fill(abs(s.X - mid) < 25 - (s.Y - 40) * 0.2, white)
    for k in range(3):
        s.fill(s.line([(mid - 24, 44 + k * 13), (mid, 52 + k * 13), (mid + 24, 44 + k * 13)], 1.6), aqua)
    s.fill(s.Y < 14, night)
    s.done()

    s = Sheet(atlas, 'skirt', coat)
    for k in range(6):
        s.fill(s.line([(8 + k * 20, 0), (4 + k * 21, 60)], (1.6, 0.4)), dark)
    grow = 56 + 6 * np.sin(s.X * 2 * PI / 56)
    scales(s, 8, lambda row: aqua if row % 2 else coat, white, s.Y > grow)
    s.done()

    s = Sheet(atlas, 'tier', coat)
    s.fill(s.Y < 10, dark)
    for k in range(6):
        s.fill(s.line([(8 + k * 16, 8), (8 + k * 16, 32)], (2.4, 0.4)), dark)
    surf(s, 27, 16, c)
    s.done()

    s = Sheet(atlas, 'fin', coat)
    for k in range(5):  # rays of a fin
        s.fill(s.line([(4 + k * 6, 0), (6 + k * 21, 48)], (2.2, 1.2)), aqua)
    surf(s, 32, 12, c)
    s.done()

    s = Sheet(atlas, 'finside', aqua)
    s.fill(s.Y < 14, coat)
    for k in range(5):
        s.fill(s.line([(4 + k * 6, 0), (6 + k * 21, 48)], (2.2, 1.2)), coat)
    s.fill(s.Y > 34 + 3 * abs(np.sin(s.X * PI / 12)), c['accent'])
    s.fill(s.Y > 45, white)
    s.done()

    s = Sheet(atlas, 'panel', white)
    s.fill((s.X < 3.4) | (s.X > 44.6), c['accent'])
    flatline(s, 24, 6, 88, 13, coat, 2.6)
    for r in (0, 5, 10):
        s.fill(s.ring(24, 90, 4 + r, 1.5), c['accent'] if r == 0 else aqua)
    s.done()

    s = Sheet(atlas, 'train', coat)
    scales(s, 8, lambda row: aqua if row % 2 else coat, white, s.Y > 40)
    surf(s, 80, 16, c)
    s.done()

    s = Sheet(atlas, 'shell', coat)
    scales(s, 256 / 14, lambda row: coat if row % 2 else mix(LOOK['coat'], 0x86CDF0, 0.45), aqua)
    s.X = s.X + 256 / 28
    surf(s, 58, 256 / 14, c)
    s.done()

    s = Sheet(atlas, 'veil', night)
    s.fill(s.Y < 5, white)
    for r in (24, 33, 42, 51):  # ripples from the silenced mouth
        s.fill(abs(np.hypot((s.X - 64) * 0.8, s.Y - 26) - r) < 0.8, coat)
    surf(s, 44, 128 / 12, c)
    s.done()

    s = Sheet(atlas, 'band', c['accent'])
    for k in range(3):
        s.fill(abs(s.Y - 14 - k * 14 - 2 * np.sin(s.X * 2 * PI / 64)) < 1.2, c['accentdark'])
    s.fill((s.Y < 6) | (s.Y > 50), white)
    s.done()

    # Hair: a painted band of light, darker aqua towards the ends, like water getting deeper
    for name, base, dim, bright in (('hair', 'hair', 'hairdark', 'hairlight'), ('mane', 'hair', 'hairdark', 'hairlight'), ('undermane', 'hairdark', 'hairdeep', 'hair')):
        s = Sheet(atlas, name, c[base])
        u, v = s.X / s.w, s.Y / s.h
        for k, (sx, a, b) in enumerate([(0.18, 0.0, 0.5), (0.42, 0.25, 0.98), (0.68, 0.05, 0.6), (0.86, 0.45, 1.0)]):
            s.fill(abs(u - sx - 0.04 * np.sin(v * 6 + k)) < 0.035 * np.sin(PI * np.clip((v - a) / (b - a), 0, 1)), c[dim])
        zig = 0.05 * abs(((u * 3) % 1) * 2 - 1)
        for at_ in ((0.3,) if name == 'hair' else (0.36,)):
            s.fill((v > at_ + zig) & (v < at_ + 0.09 - zig * 0.4), c[bright])
        if name != 'hair':  # the ends break into foam
            s.fill(v > 0.8 - 1.6 * zig, c[dim])
            s.fill(v > 0.9 - 1.2 * zig, c['foam'])
        s.done()
