"""Sister Marrow: a warding nun, patient as a tomb. A pointed arch of veil, ribs sewn on her scapular, a caged lantern on a crook."""
from figure import *

LOOK = {'coat': 0x857FAC, 'trim': 0xD6B36A, 'accent': 0x5A2C55, 'glow': 0xFFE9B8, 'mouth': [(-0.022, 0.0705), (-0.01, 0.0655), (0.01, 0.0655), (0.022, 0.0705)],
        'colours': {'skin': 0xFBE4DA, 'skinshade': 0xB990A0, 'shade': 0xD8BCC4, 'blush': 0xDDB0B4, 'glove': 0x43213F, 'hairdark': 0x6B6078, 'lining': 0x4A2447, 'trousers': 0x2E1830,
                    'bone': 0xFFF8E8, 'fold': 0x625B8C}}
SHOW = {'scale': 1.03, 'idle': {
    'hips': [0, 0.978, 0], 'pelvis': [0, -0.08, 0], 'chest': [-0.03, -0.06, 0], 'head': [-0.09, 0.04, 0],
    'left': [0.115, 1.2, 0.2], 'palm': [0, PI, -1.0], 'grip': [-0.335, 1.03, 0.22], 'staff': [0, 0, 0.02],
    'feet': [[0.075, 0.1, 0.03, 0, 0.12], [-0.075, 0.1, -0.02, 0, -0.12]]}}
SWATCHES += ['bone', 'fold']  # fold: the skirt's inside, close to its outside, so a deep crease never looks like a hole
REGIONS['scapular'], REGIONS['veil'] = (192, 192, 192, 192, 25, 62.5), (288, 16, 224, 176, 96, 192)

# The habit from the shoulders to the floor: y, radius x, radius z, centre z. Everything worn on it reads its surface from here.
HABIT = np.array([[0.02, 0.35, 0.33, -0.045], [0.12, 0.315, 0.3, -0.032], [0.3, 0.265, 0.27, -0.016], [0.5, 0.228, 0.242, -0.004], [0.75, 0.19, 0.198, 0.002], [0.95, 0.155, 0.13, 0], [1.05, 0.127, 0.104, 0],
                  [1.1, 0.115, 0.094, 0], [1.17, 0.121, 0.096, 0.004], [1.27, 0.151, 0.114, 0.012], [1.36, 0.167, 0.109, 0.004], [1.43, 0.14, 0.088, -0.006]])
bone, plum = at_swatch('bone'), at_swatch('lining')
billow = lambda p: smooth(0.8, 0.03, p[:, 1]) * 0.14


def around_habit(a, y, lift=0.0):
    rx, rz, cz = [np.interp(y, HABIT[:, 0], HABIT[:, k]) for k in (1, 2, 3)]
    wave = np.cos(a * 11)
    fold = 1 + 0.085 * smooth(1.05, 0.2, y) * smooth(0.4, 0.95, abs(a)) * np.sign(wave) * abs(wave) ** 0.75
    return np.stack([np.sin(a) * (rx * fold + lift), y + 0 * a, cz + np.cos(a) * (rz * fold + lift)], -1)


def ahead(x, y):
    """How far the front of the habit stands out at x, y."""
    rx, rz, cz = [np.interp(y, HABIT[:, 0], HABIT[:, k]) for k in (1, 2, 3)]
    return cz + rz * np.sqrt(np.clip(1 - (x / rx) ** 2, 0.04, 1))


def worn(p):
    """Chest, hips, then each side with its own leg. The middle hangs between the legs and the back half from the hips,
    so a stride stretches the cloth and never tears it."""
    x, y = p[:, 0], p[:, 1]
    i, both, middle = (x < 0).astype(int), smooth(0.1, -0.1, x), abs(x) < 0.045
    behind = smooth(0.05, -0.2, p[:, 2])
    follow = lerp(1, 0.6 * smooth(0, 0.12, abs(x)), behind)
    zones = [(y > 1.2, CHEST, CHEST, 0), (y > 0.97, HIPS, CHEST, smooth(1.0, 1.2, y)), (behind > 0, HIPS, SHIN + i, smooth(0.97, 0.3, y) * follow), (middle & (y > 0.82), HIPS, HIPS, 0),
             (~middle & (y > 0.72), HIPS, THIGH + i, smooth(0.97, 0.72, y)), (y > 0.56, THIGH, THIGH + 1, both), (~middle & (y > 0.38), THIGH + i, SHIN + i, smooth(0.56, 0.38, y)), (y > 0.47, THIGH, THIGH + 1, both),
             (y < 9, SHIN, SHIN + 1, both)]
    return tuple(np.select([zone[0] for zone in zones], [np.broadcast_to(zone[k], y.shape) for zone in zones]) for k in (1, 2, 3))


def habit(f):
    f.body.cloth(lambda u, v: around_habit((u * 2 - 1) * PI, lerp(1.13, 0.03, v)), 56, 10, on('coat0', lambda u, v: abs(u * 2 - 1)), at_swatch('fold'), worn, rim=bone, sway=billow)

    def scapular(u, v):
        x = u * 2 - 1
        y = lerp(1.43, 0.13 + 0.2 * (1 - abs(x) ** 1.3), v)
        x = x * np.interp(y, [0.13, 0.9, 1.1, 1.3, 1.43], [0.128, 0.105, 0.088, 0.108, 0.1])
        return np.stack([x, y, ahead(x, y) + 0.014], -1)
    def painted(u, v):  # its lower half is painted beside the upper one
        low = v.max(1, keepdims=True) > 0.501
        return on('scapular', lambda u, v: abs(u - 0.5) * 0.98 + low * 0.51, lambda u, v: v * 2 - low)(u, v)
    f.body.cloth(scapular, 8, 18, painted, plum, worn, rim=bone, sway=billow, thick=0.012)
    for k, y in enumerate((1.265, 1.205, 1.145, 0.985, 0.915, 0.84, 0.76, 0.675, 0.585, 0.49)):
        vertebra(f, y, 0.9 + 0.035 * k if y < 1.1 else 1)

    f.body.loft([[-0.026, 0.124, 0.115], [-0.019, 0.137, 0.129], [0.019, 0.135, 0.127], [0.026, 0.122, 0.113]], 20, 3, on('belt', lambda u, v: (u * 2) % 1.0001), HIPS, cap=False, at=place(0, 1.075, 0))
    f.body.loft([[-0.012, 0.034, 0.034], [0.004, 0.036, 0.036], [0.012, 0.022, 0.022]], 10, 2, trim, HIPS, at=place(0, 1.075, 0.128, PI / 2))
    f.gem(place(0, 1.075, 0.142), 0.019, 0.026, HIPS)

    # The rosary: a loop of beads and one small bone over the hip
    way = np.linspace(0, 1, 60)
    loop = around_habit(lerp(0.72, 1.42, way), 1.06 - 0.3 * (1 - (2 * way - 1) ** 2) ** 0.8, 0.024)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))])
    f.body.tube([[*p, 0.0055] for p in loop[::4]], (1, 0, 1), 4, 16, plum, HIPS, cap=False)
    for k in range(17):
        x, y, z = [np.interp(along[-1] * k / 16, along, loop[:, i]) for i in range(3)]
        r = 0.022 if k == 8 else 0.015
        f.body.loft([[y - r, r * 0.3, r * 0.3, x, z], [y - r * 0.5, r, r, x, z], [y + r * 0.5, r, r, x, z], [y + r, r * 0.3, r * 0.3, x, z]], 5, 3, trim if k % 4 == 0 else bone, HIPS)
        if k == 8:
            f.body.tube([[x, y - 0.02, z, 0.007], [x, y - 0.03, z, 0.016], [x, y - 0.047, z, 0.009], [x, y - 0.1, z + 0.004, 0.009], [x, y - 0.118, z + 0.005, 0.018], [x, y - 0.13, z + 0.005, 0.007]], front, 6, 8, bone, HIPS)

    for i, s in enumerate((1, -1)):  # nothing above the calf: a knee would come through the cloth in a deep stride
        f.body.tube([[s * 0.08, 0.3, -0.008, 0.044], [s * 0.08, 0.2, -0.008, 0.046], [s * 0.08, 0.08, 0, 0.036]], front, 6, 3, at_swatch('trousers'), SHIN + i)
        f.body.tube([[0, -0.05, -0.06, 0.03, 0.04], [0, -0.045, 0, 0.042, 0.05], [0, -0.062, 0.1, 0.042, 0.034], [0, -0.072, 0.2, 0.01, 0.014]], (0, 1, 0), 7, 5, at_swatch('trousers'), FOOT + i, rest=place(s * 0.08, 0.1, 0))


def vertebra(f, y, size):
    """A clasp like a bone of the spine: a round body and two wings that point down."""
    z = float(ahead(0, y)) + 0.024
    wing = [[t * 0.043 * size, y - 0.02 * t * t * size + 0.004, z - 0.006 * t * t, r * size, 0.7 * r * size] for t, r in ((-1, 0.004), (-0.62, 0.0095), (-0.3, 0.012), (0, 0.021), (0.3, 0.012), (0.62, 0.0095), (1, 0.004))]
    f.body.tube(wing, front, 5, 6, trim, worn, sway=billow)


def sleeves(f):
    """Close at the shoulder, then a bell whose lower edge hangs from the elbow side of the arm."""
    for i, s in enumerate((1, -1)):
        reach = lambda p, i=i: (np.where(p[:, 1] > -0.14, CHEST, ARM + i), np.where(p[:, 1] > -0.14, ARM + i, FOREARM + i), np.where(p[:, 1] > -0.14, smooth(0.06, -0.03, p[:, 1]), smooth(-0.18, -0.32, p[:, 1])))
        rows = [[0.05, 0.036, 0.036], [0.01, 0.066, 0.066], [-0.08, 0.066, 0.066], [-0.17, 0.062, 0.064, 0, 0.004], [-0.25, 0.063, 0.074, 0, 0.012], [-0.32, 0.068, 0.098, 0, 0.032], [-0.4, 0.078, 0.138, 0, 0.07], [-0.47, 0.088, 0.178, 0, 0.108],
                [-0.505, 0.092, 0.198, 0, 0.126], [-0.5, 0.083, 0.188, 0, 0.126], [-0.42, 0.062, 0.12, 0, 0.066], [-0.36, 0.036, 0.042]]
        outside, edge = on('cuff', lambda u, v: abs(u * 2 - 1), lambda u, v: (v - 0.32) / 0.41), 8.5 / 11
        cloth = lambda u, v: [np.where(v.max(1, keepdims=True) < edge, a, b) for a, b in zip(outside(u, v), plum(u, v))]

        def hang(p, a, v, s=s):  # the elbow points out as well as down, the cloth only down
            turn, x, z = s * 0.7 * smooth(0.3, 0.55, v), p[..., 0] + 0.012 * np.sin(a * 5) * smooth(0.45, 0.72, v), p[..., 2]
            return np.stack([x * np.cos(turn) + z * np.sin(turn), p[..., 1], z * np.cos(turn) - x * np.sin(turn)], 2)
        f.body.loft(rows, 14, 11, cloth, reach, at=arm_space(s), cap=False, shape=hang)
        f.body.tube([[0, -0.36, 0, 0.037], [0, -0.45, 0, 0.034], [0, -0.54, 0, 0.029]], front, 8, 2, at_swatch('glove'), FOREARM + i, at=arm_space(s), cap=False)


def glove_bones(f):
    """Her own bones, embroidered on the back of the open hand."""
    for x, y, dx, length in ((-0.031, 0.078, -0.02, 0.086), (-0.0105, 0.086, -0.006, 0.096), (0.011, 0.084, 0.01, 0.09), (0.031, 0.074, 0.027, 0.072)):
        at_ = lambda t, z: [x + dx * t, y + length * t, z, 0.0062 if t in (0.42, 0.52, 0.92, 0.05) else 0.0045]
        for path in ([[x * 0.5, 0.0, -0.021, 0.005], [x * 0.75, 0.035, -0.022, 0.005], [x, y - 0.012, -0.019, 0.0068]], [at_(0.05, -0.014), at_(0.24, -0.016), at_(0.42, -0.0185)], [at_(0.52, -0.017), at_(0.7, -0.01), at_(0.92, 0.002)]):
            f.body.tube(path, front, 4, 2, bone, HAND)


def veil(f):
    """Wimple and veil. What frames the face turns with the head, the rest lies on the shoulders."""
    t = np.arange(26) / 26 * 2 * PI
    ox, oy = np.sin(t) * 0.094 * (1 - 0.22 * np.clip(np.cos(t), 0, 1) ** 2), np.cos(t) * np.where(np.cos(t) > 0, 0.112, 0.118)
    skin = face_depth(ox, 0.14 + oy)
    rings = [(1, skin - 0.008), (1.01, skin + 0.012), (1.12, skin + 0.013), (1.34, skin - 0.022 + 0.045 * np.clip(np.cos(t), 0, 1)), (1.52, skin * 0 - 0.01)]
    f.body.grid(np.stack([np.stack([ox * k, 0.14 + oy * k, z], 1) for k, z in rings]), at_swatch('white'), HEAD, rest=head_rest, flip=False)
    f.body.loft([[-0.07, 0.07, 0.066], [0.0, 0.076, 0.074, 0, 0.004], [0.06, 0.09, 0.09]], 12, 2, at_swatch('white'), HEAD, rest=head_rest, cap=False)

    arch = np.array([[-0.05, 0.226, 0.2, -0.014], [0.06, 0.18, 0.178, 0], [0.16, 0.163, 0.176, 0], [0.26, 0.147, 0.166, -0.008], [0.34, 0.127, 0.146, -0.018], [0.41, 0.097, 0.113, -0.028], [0.46, 0.064, 0.076, -0.036], [0.495, 0.034, 0.04, -0.041], [0.52, 0.003, 0.003, -0.045]])

    def hood(u, v):
        y = lerp(0.52, -0.05, v ** 0.9)
        rx, rz, cz = [np.interp(y, arch[:, 0], arch[:, k]) for k in (1, 2, 3)]
        open_ = 0.9 * np.clip((0.375 - y) / 0.2, 0, 1) ** 0.6
        a = lerp(open_, 2 * PI - open_, u)
        dip = smooth(0.1, -1, np.cos(a)) * v ** 3
        fold = 1 + 0.045 * smooth(0.1, -0.05, y) * np.cos(a * 10) + 0.12 * dip
        return np.stack([np.sin(a) * rx * fold, y - 0.17 * dip, cz + np.cos(a) * rz * fold], -1)
    f.body.cloth(hood, 28, 12, on('veil', lambda u, v: 1 - abs(u * 2 - 1)), plum, HEAD, rim=bone, thick=0.014, rest=head_rest)

    f.body.loft([[0.498, 0.012, 0.012, 0, -0.045], [0.512, 0.022, 0.022, 0, -0.045], [0.53, 0.02, 0.02, 0, -0.045], [0.545, 0.004, 0.004, 0, -0.045]], 7, 3, trim, HEAD, rest=head_rest, cap=False)

    fall = [[0.09, 0.085, 1.5], [0.17, 0.125, 1.475], [0.245, 0.155, 1.41], [0.285, 0.18, 1.3], [0.302, 0.2, 1.17], [0.315, 0.215, 1.04], [0.33, 0.23, 0.92]]

    def shoulders(u, v):
        a = lerp(0.5, 2 * PI - 0.5, u)
        w = v * (0.72 - 0.2 * np.cos(a))
        r, wave = sample(fall, w), np.cos(u * PI * 14)
        fold = 1 + 0.1 * w * np.sign(wave) * abs(wave) ** 0.8
        return np.stack([np.sin(a) * r[..., 0] * fold, r[..., 2], np.cos(a) * r[..., 1] * fold - 0.006], -1)
    f.body.cloth(shoulders, 30, 5, on('cape', lambda u, v: abs(u * 2 - 1)), plum, lambda p: (CHEST, np.where(p[:, 0] > 0, ARM, ARM + 1), smooth(0.11, 0.3, abs(p[:, 0])) * 0.72), rim=bone, sway=lambda p: smooth(1.35, 0.95, p[:, 1]) * 0.12)

    def bib(u, v):
        a = (u * 2 - 1) * PI
        r = sample([[0.074, 0.074, 1.525], [0.1, 0.09, 1.488], [0.145, 0.122, 1.435], [0.165, 0.146, 1.365], [0.17, 0.152, 1.3]], v * (0.78 + 0.2 * np.cos(a)))
        return np.stack([np.sin(a) * r[..., 0], r[..., 2], np.cos(a) * r[..., 1]], -1) * (1 + 0.02 * v * np.cos(a * 12))[..., None] ** [1, 0, 1]
    f.body.cloth(bib, 30, 3, on('mantle', lambda u, v: abs(u * 2 - 1)), bone, CHEST, rim=trim)


def lantern(f):
    """A bone crook, and the heavy cage that hangs from it around the flame."""
    body = f.body
    body.tube([[0, -1.02, 0, 0.012], [0, -0.75, 0, 0.0165], [0, -0.4, 0, 0.0175], [0, 0, 0, 0.0175], [0, 0.3, 0, 0.019], [0, 0.55, 0, 0.022], [-0.05, 0.72, 0, 0.024], [-0.15, 0.86, 0, 0.025], [-0.195, 1.02, 0, 0.025], [-0.165, 1.2, 0, 0.024], [-0.075, 1.32, 0, 0.022],
               [0.02, 1.335, 0, 0.019], [0.075, 1.29, 0, 0.015], [0.07, 1.24, 0, 0.004]], front, 7, 28, bone, STAFF, cap=False)
    for y, r in ((-0.99, 0.022), (0.12, 0.024), (-0.12, 0.024), (0.5, 0.034), (0.56, 0.036)):
        body.loft([[y - 0.022, r * 0.7, r * 0.7], [y - 0.012, r, r], [y + 0.012, r, r], [y + 0.022, r * 0.7, r * 0.7]], 8, 3, trim, STAFF, cap=False)
    body.tube([[0, -0.1, 0, 0.0215], [0, 0.1, 0, 0.0215]], front, 8, 1, plum, STAFF, cap=False)
    for k in range(5):  # the crook is a spine
        a = lerp(-0.5, 0.95, k / 4)
        x, y = -0.012 - math.cos(a) * 0.185, 1.03 + math.sin(a) * 0.215
        body.tube([[x + math.cos(a) * 0.01, y - math.sin(a) * 0.01, 0, 0.018, 0.03], [x - math.cos(a) * 0.035, y + math.sin(a) * 0.035, 0, 0.012, 0.014], [x - math.cos(a) * 0.062, y + math.sin(a) * 0.05 - 0.01, 0, 0.002]], front, 5, 3, bone, STAFF)
    body.tube([[math.sin(k * PI / 4) * 0.026, 1.292 + math.cos(k * PI / 4) * 0.032, 0, 0.0085] for k in range(9)], front, 5, 8, trim, STAFF, cap=False)
    body.loft([[1.115, 0.09, 0.09], [1.108, 0.122, 0.122], [1.128, 0.118, 0.118], [1.165, 0.07, 0.07], [1.21, 0.036, 0.036], [1.265, 0.012, 0.012]], 6, 10, trim, STAFF)
    body.loft([[0.8, 0.004, 0.004], [0.83, 0.02, 0.02], [0.85, 0.05, 0.05], [0.868, 0.112, 0.112], [0.892, 0.116, 0.116], [0.9, 0.09, 0.09]], 6, 8, trim, STAFF)
    body.loft([[0.89, 0.034, 0.034], [0.925, 0.032, 0.032], [0.93, 0.022, 0.022]], 8, 2, bone, STAFF)
    for k in range(6):
        a = (k + 0.5) * PI / 3
        body.tube([[math.sin(a) * r, y, math.cos(a) * r, 0.0105] for y, r in ((0.885, 0.1), (1.0, 0.108), (1.12, 0.1))], (math.sin(a), 0, math.cos(a)), 5, 2, trim, STAFF, cap=False)
    f.light.loft([[-0.075, 0.006, 0.006], [-0.05, 0.036, 0.036], [-0.012, 0.05, 0.05], [0.03, 0.038, 0.038, 0.008], [0.065, 0.018, 0.018, -0.006], [0.105, 0.002, 0.002, 0.01]], 9, 10, lambda u, v: (u * 0, v * 0), CRYSTAL, shade=0.9)


def dress(f):
    f.torso(); habit(f); sleeves(f); f.hands(); glove_bones(f); lantern(f)
    f.face(); f.eyes(0.95, 0.002, 0.08, (0.2, 0.204, 0.198)); veil(f)
    for s in (1, -1):  # the lids cover the usual pupils
        x, y = np.append(np.sin(np.arange(8) * PI / 4) * 0.0052, 0) + s * 0.0465, np.append(np.cos(np.arange(8) * PI / 4) * 0.0072, 0) + EYE_Y - 0.0175
        f.body.solid(np.stack([x, y - EYE_Y, face_depth(x, y) + 0.0095], 1), [[8, (k + 1) % 8, k] for k in range(8)], ink, EYES, flip=False, rest=place(0, HEAD_Y + EYE_Y, 0))


def arcade(s, top, foot, step, half, colour):
    """A row of pointed arches."""
    h = (foot - s.Y) / (foot - top)
    s.fill((h > 0) & (h < 1) & (abs(s.X % step - step / 2) < half * (1 - np.clip((h - 0.4) / 0.6, 0, 1) ** 1.8)), colour)


def paint(atlas, c):
    ivory, gold, wine, faint = c['bone'], c['trim'], c['lining'], mix(LOOK['coat'], 0x4A2447, 0.3)
    s = Sheet(atlas, 'face', c['skin'])
    x, y = (s.X / s.w - 0.5) * 0.26, (1 - s.Y / s.h) * 0.36
    s.fill(np.hypot((abs(x) - 0.056) / 0.02, (y - 0.108) / 0.009) < 1, c['blush'], 0.4)
    s.fill(np.hypot((abs(x) - 0.052) / 0.036, (y - 0.158) / 0.0185) < 1, c['skinshade'])  # heavy lids
    s.fill(np.hypot((abs(x) - 0.048) / 0.034, (y - 0.1555) / 0.0165) < 1, c['skin'])
    s.fill((y > 0.222 - 0.3 * abs(x)) | (abs(x) > 0.086) | (y < 0.028 + 0.25 * abs(x) ** 1.2), c['shade'])
    px = lambda mx, my: ((mx / 0.26 + 0.5) * s.w, (1 - my / 0.36) * s.h)
    s.fill(s.line([px(0.004, 0.121), px(0.011, 0.107), px(0.002, 0.1015)], (1.7, 0.8)), c['skinshade'])
    s.fill(s.line([px(*p) for p in LOOK['mouth']], (2.1, 0.9)), rgb(0x7A3A50))
    s.fill(s.line([px(-0.007, 0.0555), px(0.007, 0.0555)], (1.3, 0.5)), c['skinshade'])
    s.done()

    s = Sheet(atlas, 'torso', c['coat'])
    s.done()
    s = Sheet(atlas, 'coat0', c['coat'])
    for k in range(1, 9):
        s.fill(s.line([(s.w * k / 9, 30), (s.w * k / 9, s.h)], (2.2, 1)), faint)
    s.fill(s.Y > 128, wine)
    arcade(s, 131, 151, 11, 4.2, ivory)
    s.fill((s.Y > 124) & (s.Y < 128), gold)
    s.fill(s.Y > 151, ivory)
    s.done()

    # Scapular, in centimetres from its middle: ribs down to the knees, then a tall arch with a candle in it
    s = Sheet(atlas, 'scapular', ivory)
    low = s.X > 12.5
    s.X, s.Y = np.where(low, s.X - 12.5, s.X), s.Y + 62.5 * low
    for k in range(13):
        s.fill((abs(s.Y - 8 - k * 5.4 - 0.05 * (s.X - 4) ** 2) < 1.25 - 0.06 * s.X) & (s.X < 11.2), wine)
    h, wide = (118 - s.Y) / 34, abs(s.X - 8.7)
    s.fill((h > 0) & (h < 1) & (wide < 2.6 * (1 - np.clip((h - 0.6) / 0.4, 0, 1) ** 1.8)), wine)
    s.fill((wide < 1.2) & (s.Y > 103) & (s.Y < 116), ivory)
    s.fill(np.hypot(wide / 1.3, (s.Y - 97) / 4.5) < 1, gold)
    s.fill(s.X < 5, wine)
    s.fill(((s.X > 5) & (s.X < 5.6)) | (s.X > 11.8), gold)
    s.done()

    s = Sheet(atlas, 'veil', c['coat'])
    for k in range(1, 6):
        s.fill(s.line([(16 + k * 14, 60), (16 + k * 14, 190)], (1.6, 0.6)), faint)
    # a rib cage embroidered on the back of her head
    for k in range(6):
        s.fill((abs(s.Y - 72 - k * 12 - 0.02 * (96 - s.X) ** 2) < 2.6 - 0.05 * (96 - s.X)) & (s.X > 64 + 2.5 * abs(k - 2)), gold)
    s.fill((s.X > 92.5) & (s.Y > 62) & (s.Y < 142) & (s.Y % 6 > 1.2), gold)
    arcade(s, 158, 174, 8, 2.8, gold)
    s.fill(s.Y > 180, ivory)
    s.fill((s.X < 9) & (s.Y > 40), ivory)
    s.fill((s.X > 9) & (s.X < 11) & (s.Y > 40), gold)
    s.done()

    s = Sheet(atlas, 'cape', c['coat'])
    arcade(s, 48, 60, 12, 4.2, gold)
    s.fill(s.Y > 64, ivory)
    s.fill((s.Y > 61) & (s.Y < 62.5), gold)
    s.fill(s.X > 244, ivory)
    s.done()

    s = Sheet(atlas, 'mantle', ivory)
    s.fill((s.Y > 34) & (s.Y < 35.5), gold)
    arcade(s, 37, 46, 10, 3.4, wine)
    s.done()
    s = Sheet(atlas, 'cuff', c['coat'])
    s.fill(s.Y > 20, wine)
    arcade(s, 21.5, 32, 8, 3, ivory)
    s.fill((s.Y > 18) & (s.Y < 20), gold)
    s.fill(s.Y > 33, ivory)
    s.done()
    s = Sheet(atlas, 'belt', wine)
    s.fill(abs(s.Y - 12) > 9.5, gold)
    s.fill((abs(s.Y - 12) < 5) & (s.X % 8 < 2.6), ivory)
    s.done()
