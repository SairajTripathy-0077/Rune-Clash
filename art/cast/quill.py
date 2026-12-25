"""Quill Hastings, the third rival: never finished a sentence, a meal or a grand spell. A thin blade leaning into the wind, all feathers and scribbles."""
from figure import *

INK, IVORY, MINT, SEA, GOLD = 0x14202B, 0xFFFAEA, 0xA2E8CD, 0x2F7F6D, 0xF2B45C
LOOK = {'coat': 0x3FA58B, 'trim': 0xD98850, 'accent': 0xF26B55, 'glow': 0xC8FFE6,
        'colours': {'ivory': IVORY, 'ivorydark': 0xD8C6A2, 'mint': MINT, 'gold': GOLD, 'jacket': 0x36937C, 'jacketdark': 0x1C5A50, 'lining': 0xF3E3C0, 'breeches': 0xACCDC0, 'boot': 0x23383F, 'leather': 0x6B3F2E,
                    'glove': 0xF3E3C0, 'hair': 0xF6DC9C, 'hairdark': 0xC4965A, 'hairdeep': 0x7D5638, 'hairlight': 0xFFF6D0, 'skin': 0xFCD9BC, 'shade': 0xBC8480}}
SHOW = {'scale': 0.98, 'idle': {'hips': [0.04, 0.865, 0.04], 'pelvis': [0.2, -0.25, 0.12], 'chest': [0.42, -0.28, 0.25], 'head': [-0.08, -0.05, 0.12], 'left': [0.47, 1.06, 0.32], 'palm': [-0.3, -0.3, -1.15],
                                'grip': [-0.56, 1.0, -0.05], 'staff': [0.1, 0, 0.3], 'feet': [[0.19, 0.1, 0.27, 0, 0.2], [0.0, 0.19, -0.36, 0.8, -0.35]]}}
SWATCHES.extend(['ivory', 'ivorydark', 'mint', 'gold'])
# The space of the usual hat and scarf
REGIONS.update({'plume': (288, 16, 224, 64, 224, 64), 'vane': (288, 80, 224, 56, 224, 56), 'cap': (288, 136, 224, 56, 224, 56), 'strip': (384, 192, 128, 32, 128, 32), 'breeches': (384, 224, 128, 56, 64, 56)})
CAP = place(-0.008, 0.268, -0.012, -0.1, 0, 0.38)
ivory, gold = at_swatch('ivory'), at_swatch('gold')


def along(path, out):
    """A ribbon through rows of [x, y, z, half width on one side, on the other]. Returns the point at x (-1 to 1) across and t along, raised by rise."""
    dense = sample(path, np.linspace(0, 1, 80))
    centre, side, up = frames(dense[:, :3], out)
    def at_(x, t, rise=0.0):
        pick = lambda table: np.stack([np.interp(t * 79, np.arange(80), table[:, c]) for c in range(table.shape[1])], -1)
        wide = pick(dense)
        return pick(centre) + pick(side) * (x * np.where(x < 0, wide[..., 3], wide[..., 4]))[..., None] + pick(up) * np.asarray(rise)[..., None]
    return at_


def sheet(rows):
    """A smooth surface through a net of points."""
    net = np.array(rows, float)
    return lambda u, v: np.einsum('...i,...j,ijk', sample(np.eye(net.shape[0]), v), sample(np.eye(net.shape[1]), u), net)


def feather(mesh, path, out, barbs, region, bone, splits, sweep=0.09, arch=0.3, **more):
    """A vane whose barbs lean towards the tip and part in notches. splits: how deep each one is, on one side and on the other."""
    at_ = along(path, out)
    def where(v):
        i = np.minimum(np.floor(v * barbs + 1e-9), barbs - 1)
        q = v * barbs - i
        return i.astype(int), np.where(q < 0.5, q * 2, 2 - q * 2), (i + np.where(q < 0.5, q * 1.7, 0.85 + (q - 0.5) * 0.3)) / barbs
    def vane(u, v):
        i, full, t = where(v)
        x = u * 2 - 1
        depth = np.where(x < 0, np.take(splits[0], i, mode='wrap'), np.take(splits[1], i, mode='wrap'))
        reach = x * (1 - depth * (1 - full))
        return at_(reach, np.clip(t + sweep * abs(reach) ** 1.4 * np.clip(3 - 3 * t, 0, 1), 0, 1), -arch * 0.1 * abs(reach) ** 1.5)
    paint = on(region, lambda u, v: where(v)[2], lambda u, v: u)
    mesh.cloth(vane, 4, barbs * 2, paint, paint, bone, thick=0.011, rim=ivory, **more)
    spine = [[*p, r] for p, r in zip(sample(path, np.linspace(0, 0.96, 9))[:, :3], np.linspace(0.013, 0.004, 9))]
    mesh.tube(spine, out, 5, 14, trim, bone, **more)


def ribbon(mesh, path, out, n, paint_at, bone, wave=0.015, notch=0.0, **more):
    at_ = along(path, out)
    mesh.cloth(lambda u, v: at_(u * 2 - 1, v * (1 - notch * v ** 6 * (1 - abs(u * 2 - 1))), wave * np.sin((u * 2 - 1) * 1.5 + v * 8) * v), 2, n, paint_at, paint_at, bone, thick=0.009, **more)


def drop(light, at, radius, height, bone, sides=8):
    """A drop of ink: every facet on its own, so each keeps a flat tone."""
    rows = [[-0.42, 0.001], [-0.34, 0.6], [-0.12, 1.0], [0.1, 0.82], [0.32, 0.34], [0.58, 0.001]]
    for k in range(sides):
        points = np.array([[math.sin(b) * r * radius, y * height, math.cos(b) * r * radius] for y, r in rows for b in (k * 2 * PI / sides, (k + 1) * 2 * PI / sides)])
        tris = np.array([t for j in range(5) for t in ([2 * j, 2 * j + 3, 2 * j + 2], [2 * j, 2 * j + 1, 2 * j + 3])])
        tone = [1, 0.4, 0.75, 0.3, 0.9, 0.5, 0.65, 0.35][k % 8]
        light.add(points, tris, np.zeros((len(tris), 3, 2)), bone, at=at, shade=np.where(points[:, 1] > 0, min(1, tone * 1.2), tone), flip=False)


def head(f):
    body = f.body
    f.face()
    f.eyes(0.98, 0.021, 0.62)
    for white in f.light.parts[-4::2]:
        white['tint'] = white['tint'] * 0.35  # this glow is so pale that the pupils would drown in it
    del body.parts[-1], body.parts[-3]  # the usual brows, one per eye: these two disagree
    for rows in ([(0.014, 0.199, 0.007), (0.05, 0.224, 0.0105), (0.09, 0.208, 0.001)], [(-0.012, 0.177, 0.008), (-0.046, 0.189, 0.0105), (-0.09, 0.197, 0.001)]):
        body.tube([[x, y, face_depth(x, y) + 0.004, r, 0.005] for x, y, r in rows], front, 5, 5, at_swatch('leather'), HEAD, rest=head_rest)
    # Short hair, all of it thrown to one side
    def nape(u, v):
        a = lerp(1.15, PI * 2 - 1.15, u)
        return np.stack([np.sin(a) * (0.124 + 0.008 * v), 0.3 - 0.24 * v, np.cos(a) * (0.132 + 0.004 * v)], -1)
    body.cloth(nape, 10, 2, on('underhair'), at_swatch('hairdark'), HEAD, thick=0.02, rim=at_swatch('hairdark'), rest=head_rest)
    f.lock(-0.95, 0.2, 0.034, 0.0, 0.1); f.lock(-0.62, 0.105, 0.034, 0.018, 0.35, lift=0.006); f.lock(-0.2, 0.1, 0.034, 0.022, 0.4, lift=0.004); f.lock(0.25, 0.08, 0.034, 0.028, 0.45, lift=0.006); f.lock(0.7, 0.09, 0.034, 0.04, 0.3, lift=0.008)
    for a, length, flare, curl in ((-1.15, 0.27, 0.0, 0.1), (-1.6, 0.27, 0.02, -0.25), (-2.1, 0.3, 0.05, -0.3), (-2.6, 0.31, 0.08, -0.35), (3.14, 0.33, 0.12, -0.35), (2.6, 0.3, 0.15, -0.3), (2.1, 0.29, 0.16, -0.25), (1.65, 0.26, 0.15, -0.15), (1.2, 0.25, 0.1, 0.0)):
        f.lock(a, length, 0.046, flare, curl, lift=0.008, n=6)
    gust = lambda p: smooth(0.13, 0.5, p[:, 0]) * 0.35
    ridge = lambda p, ang, v: p + (p - p.mean(1, keepdims=True)) * (0.5 * np.clip(np.sin(ang), 0, 1) ** 4)[..., None]
    for path in ([[0.1, 0.25, 0.04, 0.02], [0.16, 0.22, 0.0, 0.034], [0.23, 0.2, -0.06, 0.026], [0.31, 0.225, -0.12, 0.001]], [[0.1, 0.18, 0.0, 0.02], [0.17, 0.13, -0.04, 0.036], [0.25, 0.11, -0.1, 0.026], [0.33, 0.135, -0.16, 0.001]]):
        body.tube([[*r, r[3] * 0.45] for r in path], front, 6, 6, on('hair', lambda u, v: (u * 2) % 1.0001), HEAD, cap=False, shape=ridge, sway=gust, rest=head_rest)
    # The one long strand, dipped in ink
    strand = [[0.105, 0.25, 0.09, 0.012], [0.15, 0.17, 0.11, 0.026], [0.19, 0.06, 0.1, 0.026], [0.28, -0.02, 0.06, 0.022], [0.4, -0.02, 0.0, 0.02], [0.5, 0.05, -0.06, 0.001]]
    body.tube([[*r, r[3] * 0.5] for r in strand[:5]], front, 6, 10, on('hair', lambda u, v: (u * 2) % 1.0001), HEAD, cap=False, shape=ridge, sway=gust, rest=head_rest)
    body.tube([[*r, r[3] * 0.6] for r in sample(strand, np.linspace(0.7, 1, 4)) * [1, 1, 1, 1.12]], front, 6, 5, ink, HEAD, shape=ridge, sway=gust, rest=head_rest)


def cap(f):
    """A flat cap worn as steeply as it will stay on, and the plume."""
    body = f.body
    pleats = lambda p, a, v: p + np.stack([p[..., 0] * 0.035 * np.cos(a * 8) * bump(v, 0.55, 0.25), -0.012 * np.cos(a * 8) * bump(v, 0.75, 0.2), p[..., 2] * 0.035 * np.cos(a * 8) * bump(v, 0.55, 0.25)], 2)
    body.loft([[0.0, 0.13, 0.136], [0.012, 0.17, 0.172, -0.01], [0.022, 0.25, 0.225, -0.035], [0.042, 0.272, 0.24, -0.038], [0.078, 0.235, 0.205, -0.025], [0.104, 0.14, 0.13, -0.005], [0.108, 0.03, 0.03]], 32, 10, on('cap'), HEAD, at=CAP, rest=head_rest, shape=pleats)
    body.loft([[-0.03, 0.128, 0.136], [-0.026, 0.139, 0.148], [0.004, 0.143, 0.152], [0.008, 0.132, 0.14]], 18, 3, at_swatch('accent'), HEAD, at=CAP, rest=head_rest, cap=False)
    plume = [[0.09, 0.35, 0.1, 0.02, 0.02], [0.135, 0.48, 0.1, 0.085, 0.075], [0.21, 0.67, 0.05, 0.14, 0.125], [0.35, 0.86, -0.05, 0.165, 0.15], [0.56, 0.98, -0.18, 0.16, 0.145], [0.8, 0.98, -0.32, 0.12, 0.11], [1.0, 0.85, -0.44, 0.012, 0.012]]
    feather(body, plume, front, 17, 'plume', HEAD, ([0.12, 0.2, 0.12, 0.5, 0.15, 0.2, 0.45, 0.15], [0.15, 0.4, 0.12, 0.2, 0.15, 0.55, 0.15]), rest=head_rest, sway=lambda p: smooth(0.4, 1.5, p[:, 0] + p[:, 1]) * 0.3)
    badge = place(0.088, 0.325, 0.13, -0.1, 0.3, 0.3)
    body.loft([[-0.01, 0.038, 0.038], [0.004, 0.04, 0.04], [0.012, 0.026, 0.026]], 9, 2, trim, HEAD, at=badge @ place(0, 0, 0, PI / 2), rest=head_rest)
    f.gem(badge @ place(0, 0, 0.012), 0.022, 0.03, HEAD, head_rest)


def jacket(f):
    body = f.body
    # Narrower than the usual torso, with the same layout: u runs around from the back, the front gets most of the width
    rows = [[0.88, 0.1, 0.08], [0.94, 0.115, 0.09], [1.0, 0.112, 0.088], [1.09, 0.087, 0.072], [1.17, 0.103, 0.083, 0, 0.004], [1.27, 0.137, 0.106, 0, 0.012], [1.36, 0.158, 0.104, 0, 0.004], [1.43, 0.136, 0.084, 0, -0.006], [1.48, 0.06, 0.056, 0, -0.008], [1.57, 0.046, 0.046, 0, 0.004]]
    spine = lambda p: (np.where(p[:, 1] < 1.2, HIPS, CHEST), CHEST, np.where(p[:, 1] < 1.2, smooth(1.0, 1.2, p[:, 1]), 0))
    a = np.radians([0, 9, 19, 31, 46, 64, 84, 106, 130, 155])
    angles = np.concatenate([a, [PI], 2 * PI - a[:0:-1]]) - PI
    s = sample([list(r) + [0] * (5 - len(r)) for r in rows], np.linspace(0, 1, 12))
    points = np.stack([np.sin(angles) * s[:, 1:2], np.repeat(s[:, :1], len(angles), 1), s[:, 4:5] + np.cos(angles) * s[:, 2:3]], 2)
    body.grid(points, on('torso', lambda u, v: 0.5 + np.sign(u - 0.5) * (abs(u - 0.5) * 2) ** 0.72 / 2, lambda u, v: 1 - v), spine, us=np.concatenate([(angles + PI) / (2 * PI), [1]]))

    # A high collar with two points like a swallow's tail
    def collar(u, v):
        a = lerp(0.62 + 0.35 * v, PI * 2 - 0.62 - 0.35 * v, u)
        tip = abs(u * 2 - 1) ** 6
        wide = v ** 1.2 * (1 + 0.75 * tip)
        return np.stack([np.sin(a) * (0.068 + 0.066 * wide), 1.475 + v * (0.15 - 0.035 * tip), np.cos(a) * (0.066 + 0.062 * wide) - 0.004], -1)
    body.cloth(collar, 16, 3, on('collar', fv=lambda u, v: 1 - v), ivory, CHEST, facing=-1, thick=0.012)
    # Neckerchief
    body.tube([[-0.024, 1.478, 0.082, 0.014], [0, 1.47, 0.1, 0.024], [0.024, 1.478, 0.082, 0.014]], front, 7, 4, at_swatch('accent'), CHEST)
    for path in ([[0.004, 1.462, 0.1, 0.008, 0.008], [0.02, 1.42, 0.128, 0.018, 0.018], [0.05, 1.375, 0.142, 0.018, 0.018], [0.095, 1.35, 0.142, 0.002, 0.002]], [[-0.006, 1.462, 0.1, 0.008, 0.008], [-0.02, 1.41, 0.125, 0.016, 0.016], [-0.02, 1.36, 0.138, 0.015, 0.015], [0.0, 1.32, 0.14, 0.002, 0.002]]):
        ribbon(body, path, front, 5, at_swatch('accent'), CHEST, rim=at_swatch('accent'), sway=lambda p: smooth(0.03, 0.17, p[:, 0]) * 0.2)

    for i, s in enumerate((1, -1)):
        reach = lambda p, i=i: (np.where(p[:, 1] > -0.14, CHEST, ARM + i), np.where(p[:, 1] > -0.14, ARM + i, FOREARM + i), np.where(p[:, 1] > -0.14, smooth(0.06, -0.03, p[:, 1]), smooth(-0.2, -0.32, p[:, 1])))
        crease = lambda p, a, v: p + np.stack([0 * p[..., 0], 0.01 * np.sin(a * 2 + 1) * bump(v, 0.6, 0.2), 0 * p[..., 0]], 2)
        sleeve = [[0, 0.06, 0, 0.02], [0, 0.015, 0, 0.066], [0, -0.05, 0, 0.066], [0, -0.1, 0, 0.049], [0, -0.17, 0, 0.044], [0, -0.23, 0, 0.041], [0, -0.265, 0, 0.046], [0, -0.32, 0, 0.041], [0, -0.42, 0, 0.034]]
        body.tube(sleeve, front, 9, 12, at_swatch('jacket'), reach, at=arm_space(s), shape=crease)
        body.loft([[-0.135, 0.046, 0.046], [-0.13, 0.053, 0.053], [-0.11, 0.055, 0.055], [-0.105, 0.048, 0.048]], 9, 3, at_swatch('accent'), ARM + i, at=arm_space(s), cap=False)
        flick = lambda p, a, v: p + np.stack([0 * p[..., 0], 0.06 * smooth(0.45, 0.85, v) * np.clip(np.cos(a), 0, 1) ** 2, 0 * p[..., 0]], 2)
        body.loft([[-0.5, 0.036, 0.036], [-0.49, 0.048, 0.05], [-0.44, 0.056, 0.058], [-0.4, 0.066, 0.07], [-0.36, 0.08, 0.086], [-0.365, 0.07, 0.076], [-0.42, 0.036, 0.036]], 12, 6, on('cuff', lambda u, v: (u + 0.5) % 1.0001, lambda u, v: np.clip(1 - v * 1.4, 0, 1)), FOREARM + i, at=arm_space(s), cap=False, shape=flick)
        body.tube([[0, -0.44, 0, 0.029], [0, -0.54, 0, 0.027]], front, 8, 1, at_swatch('glove'), FOREARM + i, at=arm_space(s), cap=False)


def cape(f):
    """Half a cape, on one shoulder, spread by the wind like a wing."""
    net = sheet([[[0.03, 1.465, 0.095], [0.13, 1.47, 0.07], [0.175, 1.475, -0.01], [0.12, 1.475, -0.08], [0.0, 1.47, -0.1]],
                 [[0.12, 1.36, 0.12], [0.24, 1.4, 0.07], [0.27, 1.4, -0.05], [0.2, 1.36, -0.15], [0.03, 1.33, -0.15]],
                 [[0.27, 1.17, 0.03], [0.38, 1.2, -0.06], [0.38, 1.2, -0.2], [0.27, 1.13, -0.28], [0.08, 1.08, -0.24]],
                 [[0.46, 0.98, -0.16], [0.6, 0.98, -0.27], [0.56, 0.93, -0.41], [0.38, 0.84, -0.46], [0.15, 0.78, -0.38]]])
    def wing(u, v):
        p = net(u, v * (1 - 0.2 * v * abs(((u * 6) % 1) * 2 - 1)))
        p[..., 2] += 0.03 * v * np.cos(u * PI * 12)
        return p
    drape = lambda p: (CHEST, ARM, 0.5 * smooth(0.1, 0.2, p[:, 0]) * smooth(1.25, 1.4, p[:, 1]))
    f.body.cloth(wing, 24, 7, on('cape'), on('mantle'), drape, sway=lambda p: smooth(1.4, 0.8, p[:, 1]) * 0.4, thick=0.012)
    pin = place(0.115, 1.45, 0.112, PI / 2 - 0.4)
    f.body.loft([[-0.012, 0.034, 0.034], [0.004, 0.036, 0.036], [0.012, 0.022, 0.022]], 9, 2, trim, CHEST, at=pin)
    f.gem(pin @ place(0, 0.012, 0), 0.019, 0.022, CHEST)


def tails(f):
    """Two long tails, like the wings of a swallow. The wind has them too."""
    for i, s in enumerate((1, -1)):
        k = (1.15, 0.85)[i]
        net = [[[0.004, 1.09, -0.08], [0.06, 1.09, -0.07], [0.092, 1.085, -0.01], [0.085, 1.08, 0.04]],
               [[0.02, 0.92, -0.15], [0.11, 0.91, -0.15], [0.17, 0.92, -0.06], [0.165, 0.95, 0.03]],
               [[0.09, 0.68, -0.29], [0.18 * k, 0.65, -0.29], [0.26 * k, 0.7, -0.2], [0.28 * k, 0.78, -0.1]],
               [[0.28 * k, 0.43, -0.46], [0.34 * k, 0.42, -0.45], [0.39 * k, 0.46, -0.39], [0.42 * k, 0.53, -0.32]],
               [[0.62 * k, 0.24, -0.6], [0.622 * k, 0.242, -0.6], [0.624 * k, 0.244, -0.6], [0.626 * k, 0.246, -0.6]]]
        surface = sheet(np.array(net) * [s, 1, 1])
        def tail(u, v, surface=surface):
            p = surface(u, v)
            p[..., 2] += 0.03 * np.sin(v * PI) * np.cos(u * PI * 4)
            return p
        f.body.cloth(tail, 8, 9, on('coat0'), on('coat1'), lambda p, i=i: (HIPS, THIGH + i, smooth(1.0, 0.6, p[:, 1]) * 0.4), sway=lambda p: smooth(1.05, 0.2, p[:, 1]) * 0.45, facing=-s, thick=0.012)


def belt(f):
    """Ink pots, and a strip of something that was going to be a poem."""
    body = f.body
    body.loft([[-0.026, 0.1, 0.085], [-0.02, 0.107, 0.092], [0.02, 0.1, 0.085], [0.026, 0.092, 0.077]], 16, 3, on('belt', lambda u, v: (u * 2) % 1.0001), HIPS, cap=False, at=place(0, 1.07, 0, 0, 0, 0.06))
    body.tube([[math.sin(k * PI / 2) * 0.036, math.cos(k * PI / 2) * 0.036, 0, 0.009, 0.008] for k in range(5)], front, 5, 8, gold, HIPS, cap=False, at=place(-0.012, 1.07, 0.094))
    for x, z, turn in ((0.125, 0.035, 0.1), (-0.115, 0.055, -0.1)):
        pot = place(x, 1.0, z, 0, 0, turn)
        body.loft([[-0.036, 0.026, 0.026], [-0.03, 0.036, 0.036], [0.005, 0.034, 0.034], [0.016, 0.019, 0.019], [0.03, 0.019, 0.019]], 8, 5, at_swatch('boot'), HIPS, at=pot)
        body.loft([[0.026, 0.024, 0.024], [0.044, 0.024, 0.024]], 8, 1, gold, HIPS, at=pot)
        f.light.loft([[-0.02, 0.0375, 0.0375], [-0.004, 0.0372, 0.0372]], 8, 1, lambda u, v: (u * 0, v * 0), HIPS, cap=False, at=pot, shade=0.3)
    strip = [[0.085, 1.07, 0.075, 0.03, 0.03], [0.15, 1.0, 0.12, 0.036, 0.036], [0.22, 0.9, 0.13, 0.04, 0.04], [0.32, 0.86, 0.09, 0.04, 0.04], [0.43, 0.9, 0.03, 0.04, 0.04], [0.56, 0.87, -0.04, 0.038, 0.038]]
    ribbon(body, strip, front, 12, on('strip', lambda u, v: v, lambda u, v: 1 - u), HIPS, wave=0.02, rim=ivory, sway=lambda p: smooth(0.1, 0.55, p[:, 0]) * 0.45)


def legs(f):
    """Slim breeches, tall boots with folded tops and a heel."""
    body = f.body
    for i, s in enumerate((1, -1)):
        leg = lambda p, i=i: (np.where(p[:, 1] > 0.7, HIPS, THIGH + i), np.where(p[:, 1] > 0.7, THIGH + i, SHIN + i), np.where(p[:, 1] > 0.7, smooth(0.99, 0.86, p[:, 1]), smooth(0.57, 0.43, p[:, 1])))
        body.tube([[s * 0.07, 0.97, 0, 0.055], [s * 0.076, 0.91, 0, 0.074], [s * 0.08, 0.8, 0.006, 0.071], [s * 0.08, 0.68, 0.01, 0.059], [s * 0.08, 0.58, 0.012, 0.053], [s * 0.08, 0.52, 0.012, 0.049], [s * 0.08, 0.46, 0, 0.05], [s * 0.08, 0.4, -0.004, 0.046]],
                  front, 10, 9, on('breeches', lambda u, v, s=s: (u + 0.25 + s * 0.17) % 1.0001), leg, cap=False)
        dip = lambda p, a, v: p + np.stack([0 * p[..., 0], 0.035 * np.cos(a) * smooth(0.05, 0.2, v) - 0.04 * np.clip(-np.cos(a), 0, 1) ** 6 * bump(v, 0.2, 0.15), 0 * p[..., 0]], 2)
        body.loft([[0.085, 0.036, 0.046, s * 0.08, 0.004], [0.13, 0.036, 0.042, s * 0.08, 0], [0.2, 0.041, 0.047, s * 0.08, -0.008], [0.3, 0.051, 0.058, s * 0.08, -0.013], [0.4, 0.053, 0.058, s * 0.08, -0.006],
                   [0.45, 0.058, 0.063, s * 0.08, 0]], 12, 8, on('boot', lambda u, v: (u + 0.5) % 1.0001, lambda u, v: 1 - v), SHIN + i, cap=False)
        body.loft([[0.4, 0.056, 0.06, s * 0.08], [0.385, 0.08, 0.085, s * 0.08], [0.44, 0.083, 0.088, s * 0.08], [0.49, 0.074, 0.078, s * 0.08], [0.48, 0.05, 0.054, s * 0.08]], 12, 6, on('cuff', lambda u, v: (u + 0.5) % 1.0001, lambda u, v: np.clip(v - 0.22, 0, 0.3)), SHIN + i, cap=False, shape=dip)
        rest = place(s * 0.08, 0.1, 0)
        body.tube([[0, -0.03, -0.056, 0.03, 0.036], [0, -0.024, -0.02, 0.038, 0.054], [0, -0.045, 0.045, 0.041, 0.042], [0, -0.066, 0.11, 0.04, 0.026], [0, -0.07, 0.17, 0.024, 0.018], [0, -0.058, 0.215, 0.005, 0.005]], (0, 1, 0), 8, 7, at_swatch('boot'), FOOT + i, rest=rest)
        body.loft([[-0.099, 0.022, 0.024, 0, -0.056], [-0.055, 0.03, 0.032, 0, -0.056]], 8, 1, trim, FOOT + i, rest=rest)


def pen(f):
    """The staff: a quill as tall as its owner, nib down, with its drop of ink caught in the curl of the feather."""
    body = f.body
    body.tube([[0, -0.76, 0, 0.012], [0.006, -0.4, 0, 0.0155], [0, 0, 0, 0.017], [0.004, 0.3, 0, 0.0175], [0, 0.52, 0, 0.015]], front, 7, 9, ivory, STAFF, cap=False)
    vane = [[0, 0.42, 0, 0.012, 0.012], [-0.012, 0.56, 0, 0.07, 0.085], [-0.06, 0.74, 0, 0.075, 0.13], [-0.115, 0.93, 0, 0.05, 0.155], [-0.12, 1.12, 0, 0.05, 0.155], [-0.05, 1.3, 0, 0.06, 0.13], [0.07, 1.4, 0, 0.055, 0.09], [0.19, 1.38, 0, 0.008, 0.008]]
    feather(body, vane, front, 15, 'vane', STAFF, ([0.1, 0.3, 0.12], [0.15, 0.2, 0.5, 0.15, 0.2, 0.15, 0.6]), sweep=0.1)
    nib = [[-0.98, 0.001, 0.001], [-0.93, 0.012, 0.006], [-0.86, 0.036, 0.012], [-0.8, 0.046, 0.016], [-0.74, 0.032, 0.02], [-0.7, 0.022, 0.021], [-0.66, 0.026, 0.026], [-0.64, 0.015, 0.015]]
    body.loft(nib, 8, 10, gold, STAFF)
    body.tube([[0, -0.94, 0.007, 0.003], [0, -0.87, 0.013, 0.0045], [0, -0.81, 0.017, 0.012], [0, -0.79, 0.018, 0.003]], front, 5, 5, ink, STAFF)
    for y0, y1, r in ((0.07, 0.2, 0.022), (-0.2, -0.07, 0.022), (0.36, 0.44, 0.024)):
        body.tube([[0, y0, 0, r - 0.006], [0, y0 + 0.012, 0, r], [0, y1 - 0.012, 0, r], [0, y1, 0, r - 0.006]], front, 7, 3, trim, STAFF, cap=False)
    drop(f.light, place(0, 0, 0), 0.066, 0.21, CRYSTAL)
    for k in range(3):
        drop(f.light, place(math.sin(k * 2.1) * 0.085, -0.08 - k * 0.05, math.cos(k * 2.1) * 0.05), 0.014 - k * 0.002, 0.05, CRYSTAL, sides=4)
    drop(f.light, place(0, -0.985, 0), 0.017, 0.07, STAFF, sides=5)


def dress(f):
    jacket(f); belt(f); tails(f); legs(f); cape(f)
    head(f); cap(f)
    f.hands(); pen(f)


# ---- painting ----
def stroke(s, points, width, colour):
    """Sheet.line, but it only looks at the pixels nearby: handwriting has hundreds of strokes."""
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        k, r = s.X.shape[1] / s.w, width / 2 + 1
        part = np.s_[max(0, int((min(ay, by) - r) * s.X.shape[0] / s.h)):int((max(ay, by) + r) * s.X.shape[0] / s.h) + 1, max(0, int((min(ax, bx) - r) * k)):int((max(ax, bx) + r) * k) + 1]
        X, Y, dx, dy = s.X[part] - ax, s.Y[part] - ay, bx - ax, by - ay
        t = np.clip((X * dx + Y * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
        s.pixels[part][np.hypot(X - dx * t, Y - dy * t) < width / 2] = colour


def scribble(s, x, y, length, tall, colour, width=1.3, seed=0):
    """A line of hurried handwriting that ends in a dash, as if called away."""
    rng, words = np.random.default_rng(seed), []
    end = x + length
    while x < end - tall:
        n = int(rng.integers(3, 6))
        k = np.linspace(0, n, n * 6)
        high = np.repeat(rng.choice([0.42, 0.5, 1.0], n + 1), 6)[:len(k)]
        words.append(np.stack([x + k * tall * 0.8 + 0.3 * tall * np.sin(k * 2 * PI) + 0.2 * tall * high * (1 - np.cos(k * 2 * PI)), y - tall * 0.5 * high * (1 - np.cos(k * 2 * PI))], 1))
        x += (n + 1.1) * tall * 0.8
    for word in words:
        stroke(s, [p for p in word if p[0] < end], width, colour)
    s.fill(s.line([(end - tall, y), (end + tall, y - tall * 0.25), (end + tall * 3, y + tall * 0.1)], (width * 1.2, 0.4)), colour)


def blot(s, x, y, r, colour):
    s.fill(s.disc(x, y, r), colour)
    for a, far, size in ((0.4, 1.7, 0.34), (2.0, 1.5, 0.24), (3.3, 1.9, 0.2), (5.0, 1.45, 0.4)):
        s.fill(s.disc(x + math.cos(a) * r * far, y + math.sin(a) * r * far, r * size), colour)
        s.fill(s.line([(x, y), (x + math.cos(a) * r * far, y + math.sin(a) * r * far)], r * 0.2), colour)


def paint(atlas, c):
    dark, cream, shade, sea, mint = rgb(INK), c['ivory'], c['ivorydark'], rgb(SEA), c['mint']

    s = Sheet(atlas, 'face', c['skin'])
    x, y = (s.X / s.w - 0.5) * 0.26, (1 - s.Y / s.h) * 0.36
    px = lambda mx, my: ((mx / 0.26 + 0.5) * s.w, (1 - my / 0.36) * s.h)
    s.fill(np.hypot((x + 0.058) / 0.019, (y - 0.112) / 0.008) < 1, c['blush'], 0.55)
    s.fill(y > 0.212 + 0.3 * x - 0.8 * x * x, c['shade'])  # the shadow of the tilted cap
    s.fill(y < 0.028 + 0.25 * abs(x) ** 1.2, c['skinshade'])
    s.fill(s.line([px(0.004, 0.121), px(0.011, 0.107), px(0.002, 0.1015)], (1.7, 0.8)), c['skinshade'])
    s.fill(s.line([px(*p) for p in ((-0.022, 0.0665), (-0.006, 0.063), (0.014, 0.067), (0.035, 0.083))], (3.0, 1.2)), mix(0x7a2f38, 0x140f28, 0.35))
    s.fill(s.line([px(0.034, 0.088), px(0.039, 0.082)], 1.2), c['skinshade'])
    s.fill(s.line([px(-0.004, 0.0545), px(0.01, 0.0555)], (1.3, 0.5)), c['skinshade'])
    blot(s, *px(0.06, 0.1), 5.2, dark)
    s.done()

    # Jacket: the front is a page that was never filled
    s = Sheet(atlas, 'torso', c['jacket'])
    mid, across = s.w / 2, abs(s.X - s.w / 2)
    page = np.interp(s.Y, [12, 24, 82, 128], [16, 40, 13, 22])
    s.fill(across < page + 5, c['jacketdark'])
    s.fill(across < page + 3.5, c['trim'])
    s.fill(across < page, cream)
    for k, (start, length) in enumerate(((-27, 48), (-28, 50), (-24, 41), (-20, 20))):
        scribble(s, mid + start, 38 + k * 11, length, 6, dark, 1.5, k + 3)
    blot(s, mid + 7, 73, 3, dark)
    for k in range(5):
        for d in (-1, 1):
            by = 30 + k * 12
            s.fill(s.disc(mid + d * (np.interp(by, [12, 24, 82], [16, 40, 13]) + 10), by, 2.4), c['gold'])
    for d in (-1, 1):
        s.fill(s.line([(mid + d * 64, 16), (mid + d * 50, 70), (mid + d * 58, 124)], 1.4), c['jacketdark'])
        s.fill(s.line([(mid + d * 84, 16), (mid + d * 78, 70), (mid + d * 84, 124)], 1.4), c['trim'])
    s.fill(s.Y > 92, c['breeches'])
    s.fill(s.Y < 6, c['skin'])
    s.done()

    s = Sheet(atlas, 'collar', c['coat'])
    s.fill((s.Y < 6) | (s.X < 4) | (s.X > 92), c['trim'])
    s.fill((abs(s.X - 48) < 40) & ((s.X + s.Y * 0.7) % 6 < 2) & (s.Y > 9) & (s.Y < 19), cream)
    s.done()
    s = Sheet(atlas, 'cuff', cream)
    s.fill((s.Y < 13) & ((s.X + s.Y * 0.8) % 8 < 1.7), c['coat'])
    s.fill(s.Y < 3.4, c['trim'])
    s.fill((s.Y > 13) & (s.Y < 16), c['trim'])
    s.fill(s.Y > 16, c['coat'])
    s.done()

    # Cap: v from the band, under the rim, over the top
    s = Sheet(atlas, 'cap', c['coat'])
    s.fill(s.Y < 18, c['coatdark'])
    s.fill((s.Y > 17) & (s.Y < 22), c['trim'])
    s.fill((s.Y > 26) & (s.Y < 46) & (abs((s.X / s.w * 8 + 0.5) % 1 - 0.5) < 0.035), c['coatdark'])
    s.fill(s.Y > 53, c['trim'])
    scribble(s, 6, 35, 190, 6, cream, 1.5, 5)
    s.done()

    # Feathers: u from the root to the tip, the rachis in the middle. c runs along the barbs.
    for name, base, line, tips in (('plume', cream, shade, rgb(0xFFFFFF)), ('vane', mint, mix(MINT, SEA, 0.5), cream)):
        s = Sheet(atlas, name, base)
        out = abs(s.Y - s.h / 2)
        along_ = s.X - out * 0.8
        s.fill((along_ % 8 < 1.5) & (out > 3), line)
        s.fill(along_ < 18, c['coat'] if name == 'plume' else sea)
        if name == 'plume':
            for a, b, colour in ((132, 137, c['accent']), (140, 153, c['coat']), (156, 159, c['accent'])):
                s.fill((along_ > a) & (along_ < b), colour)
        else:
            s.fill(out > s.h / 2 - 5, tips)
            s.fill((along_ > 176) & (along_ < 181), sea)
        s.fill(along_ > (162 if name == 'plume' else 184), tips)
        s.done()

    # Coat tails: u from the split behind to the side, v down. Outside a letter, inside a wing.
    s = Sheet(atlas, 'coat0', c['coat'])
    inset = np.minimum(s.X, s.w - s.X)
    s.fill(s.Y > s.h * 0.6, c['coatdark'], 0.25)
    for k, length in enumerate((110, 116, 104, 112, 60)):
        scribble(s, 26, 34 + k * 20, length, 10, cream, 1.8, k + 11)
    blot(s, 104, 112, 6, dark)
    s.fill(inset < 8, c['trim'])
    s.fill((inset > 11) & (inset < 13), c['trim'])
    s.done()
    s = Sheet(atlas, 'coat1', mint)
    s.fill(s.Y < 60, sea, 0.5)
    for y0 in (60, 100):
        s.fill((s.Y > y0 - 16 * abs(((s.X / 29) % 1) * 2 - 1)) & (s.Y < y0 + 5 - 16 * abs(((s.X / 29) % 1) * 2 - 1)), c['coat'])
    s.fill(((s.X + s.Y * 0.4) % 14.5 < 1.6) & (s.Y > 60), c['coat'])
    s.fill(np.minimum(s.X, s.w - s.X) < 8, cream)
    s.done()

    s = Sheet(atlas, 'cape', c['cloak'])
    for k, length in enumerate((210, 214, 120)):
        scribble(s, 16, 24 + k * 14, length, 8, cream, 1.6, k + 21)
    blot(s, 158, 50, 4, dark)
    s.fill((s.X < 5) | (s.X > 251) | (s.Y > 66), c['trim'])
    s.done()
    s = Sheet(atlas, 'mantle', mint)
    q = (s.X / s.w * 6) % 1  # one long feather to every point of the hem
    s.fill(abs(q - 0.5) < 0.04, cream)
    s.fill((abs(q - 0.5) > 0.44) & (s.Y > 14), sea)
    s.fill((s.Y + abs(q - 0.5) * 16) % 7 < 1.4, c['coat'])
    s.fill(s.Y + abs(q - 0.5) * 10 < 17, c['coat'])
    s.fill(s.Y - abs(q - 0.5) * 12 > 35, cream)
    s.done()

    s = Sheet(atlas, 'strip', cream)
    for k, length in enumerate((100, 92, 40)):
        scribble(s, 8, 11 + k * 8, length, 5.5, dark, 1.3, k + 31)
    blot(s, 68, 25, 2.6, dark)
    s.done()

    s = Sheet(atlas, 'boot', c['boot'])
    s.fill(abs(s.X - 32) < 1, c['trim'])
    for k in range(-3, 4):
        s.fill(s.line([(32, 44 + k * 7), (38, 39 + k * 7)], 1.3) | s.line([(32, 44 + k * 7), (26, 39 + k * 7)], 1.3), c['trim'])
    s.done()
    s = Sheet(atlas, 'breeches', c['breeches'])
    s.fill(abs(s.X - 32) < 6, c['coat'])
    s.fill(abs(abs(s.X - 32) - 6) < 0.9, c['trim'])
    for k in range(4):
        s.fill(s.disc(32, 30 + k * 6, 1.6), c['gold'])
    s.done()
