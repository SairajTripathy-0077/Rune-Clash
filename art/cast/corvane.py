"""Lord Corvane, who returns everything he is given, with interest: a raven of a nobleman, whose staff is a looking glass held by a silver raven."""
from figure import *

COAT, CORAL, SILVER, LACE = 0x9670E4, 0xFF9478, 0xDEDAEE, 0xFBF6FF
LOOK = {'coat': COAT, 'trim': SILVER, 'accent': CORAL, 'glow': 0xFF8A70, 'shine': 0xE6DCFF, 'points': 8, 'petals': 4,
        'mouth': [(-0.019, 0.0655), (-0.006, 0.0665), (0.008, 0.066), (0.021, 0.071)],
        'colours': {'skin': 0xFFF0EA, 'skinshade': 0xC596AE, 'shade': 0xB889AC, 'jacket': 0x855FD2, 'trousers': 0x33264E, 'boot': 0x33264E, 'glove': 0xD9D0EA,
                    'hair': 0x33284C, 'hairdark': 0x1E1530, 'hairlight': 0x8C7CC4, 'leather': 0x33264E, 'lace': LACE, 'wood': 0x3A2B58}}
SHOW = {'scale': 1.08, 'idle': {
    'hips': [0, 0.955, 0], 'pelvis': [-0.03, -0.12, 0.03], 'chest': [-0.12, -0.08, -0.03], 'head': [-0.13, 0.02, 0.03],
    'left': [0.37, 1.13, 0.29], 'palm': [-1.15, -0.43, -1.96], 'grip': [-0.45, 0.97, 0.17], 'staff': [0.0, 0, 0.05],
    'feet': [[0.1, 0.1, 0.2, 0, 0.2], [-0.12, 0.1, -0.1, 0, -0.6]]}}

SWATCHES += ['lace']
REGIONS |= {
    'pane': (288, 16, 112, 176, 112, 176), 'crest': (400, 16, 112, 176, 112, 176), 'fan': (384, 192, 128, 56, 110, 56), 'fanin': (384, 248, 128, 72, 110, 72),
    'cloak': (0, 192, 192, 192, 96, 192), 'cloakin': (192, 192, 192, 192, 96, 192), 'skirt': (0, 384, 128, 128, 96, 96), 'plume': (128, 384, 64, 128, 32, 96), 'streak': (192, 384, 32, 64, 32, 64),
}
lace, silver = at_swatch('lace'), trim
PLUME = on('plume', lambda u, v: abs(((u * 2) % 1.0001) * 2 - 1))
# The collar, from its front edge to the middle of the back: angle, reach and height. Every second one is the tip of a feather.
FAN = np.array([[0.62, 0.115, 1.5], [1.08, 0.235, 1.6], [1.2, 0.225, 1.6], [1.45, 0.325, 1.71], [1.58, 0.3, 1.69], [1.8, 0.42, 2.0], [1.94, 0.335, 1.8],
                [2.08, 0.395, 1.95], [2.26, 0.32, 1.79], [2.48, 0.36, 1.93], [2.76, 0.3, 1.8], [PI, 0.33, 1.93]])


def feather(f, path, bone, out=front, paint_at=PLUME, n=5, **more):
    """A pointed blade with a ridge down its middle: rows of [x, y, z, half width, half thickness]."""
    f.body.tube(path, out, 4, n, paint_at, bone, cap=False, **more)


def crown(f):
    at = place(0, 0.29, -0.012, -0.12, 0, 0)
    f.body.loft([[-0.02, 0.132, 0.14], [-0.02, 0.14, 0.149], [-0.008, 0.147, 0.156], [0.014, 0.149, 0.158], [0.026, 0.144, 0.153], [0.026, 0.132, 0.14]], 20, 5, silver, HEAD, at=at, rest=head_rest, cap=False)
    for k, height in enumerate((0.29, 0.235, 0.17, 0.155, 0.205)):
        a = k * PI * 0.4
        spike = at @ place(math.sin(a) * 0.142, 0.01, math.cos(a) * 0.15, 0, a, 0)
        feather(f, [[0, -0.01, 0, 0.066, 0.012], [0, height * 0.22, 0.004, 0.044, 0.015], [0, height * 0.55, 0.018, 0.027, 0.014], [0, height, 0.055, 0.001, 0.001]], HEAD, (0, 0, 1), silver, at=spike, rest=head_rest)
        f.gem(spike @ place(0, 0.004, 0.012), 0.013 if k else 0.019, 0.019 if k else 0.03, HEAD, head_rest, 4)


def hair(f):
    """Combed flat to the skull from a widow's peak, longer at the neck."""
    def comb(u, v):
        a = (u * 2 - 1) * PI
        low = np.interp(abs(a), [0, 0.2, 0.5, 0.85, 1.05, 1.25, 1.6, PI], [0.214, 0.243, 0.262, 0.245, 0.15, 0.1, 0.06, 0.0])
        y = lerp(0.35, low, v ** 1.4)
        r = np.interp(y, [0, 0.1, 0.17, 0.24, 0.29, 0.32, 0.34, 0.35], [0.112, 0.124, 0.13, 0.132, 0.12, 0.092, 0.05, 0.004])
        return np.stack([np.sin(a) * r * 0.98, y, np.cos(a) * r * 1.05 - 0.002], -1)
    f.body.cloth(comb, 28, 7, on('hair'), at_swatch('hairdark'), HEAD, thick=0.012, rim=at_swatch('hairdark'), rest=head_rest, facing=-1)
    for a, length, width, flare in ((1.36, 0.32, 0.026, 0.035), (1.85, 0.27, 0.036, 0.01), (2.35, 0.26, 0.042, 0.01), (2.85, 0.26, 0.044, 0.01)):
        for s in (1, -1):
            f.lock(s * a, length, width, flare, s * 0.08, top=0.24, lift=-0.008, region='streak' if s * a == 1.36 else 'underhair')
    beard = [[0, 0.043, 0.128, 0.004, 0.004], [0, 0.03, 0.124, 0.013, 0.01], [0, 0.01, 0.112, 0.011, 0.012], [0, -0.03, 0.117, 0.001, 0.001]]
    f.body.tube(beard, front, 6, 5, at_swatch('hairdark'), HEAD, rest=head_rest)


def collar(f):
    """A raven's spread wings behind his head, coral inside."""
    columns = np.concatenate([FAN, [2 * PI, 0, 0] + FAN[-2::-1] * [-1, 1, 1]])
    def fan(u, v):
        k = u * (len(columns) - 1)
        a, reach, height = [np.interp(k, np.arange(len(columns)), c) for c in columns.T]
        fold = 0.014 * np.cos(k * PI) * np.sin(v * PI * 0.75)
        r = lerp(0.082, reach, v ** 0.62) - fold
        return np.stack([np.sin(a) * r, lerp(1.462, height, v ** 1.25), np.cos(a) * r * 0.82 - 0.012 - 0.02 * v], -1)
    half = lambda u, v: 1 - abs(u * 2 - 1)
    f.body.cloth(fan, len(columns) - 1, 6, on('fan', half, lambda u, v: 1 - v), on('fanin', half, lambda u, v: 1 - v), CHEST, thick=0.012, facing=-1)


def shoulders(f):
    """Three layers of feathers, the topmost edged like a blade."""
    for i, s in enumerate((1, -1)):
        follow = lambda p, i=i: (CHEST, ARM + i, smooth(0.13, 0.3, abs(p[:, 0])) * 0.55)
        for x, y, z, width in ((0.3, 1.27, 0.03, 0.07), (0.32, 1.27, -0.06, 0.07), (0.37, 1.365, 0.05, 0.075), (0.38, 1.37, -0.07, 0.075), (0.45, 1.5, 0.0, 0.085)):
            root, tip = np.array([0.09, 1.462, z * 0.5]), np.array([x, y, z])
            rows = [[*(lerp(root, tip, t) * [s, 1, 1] + [0, h, 0]), width * w, 0.022 * w + 0.002] for t, h, w in ((0, 0, 0.7), (0.3, 0.03, 1), (0.62, 0.024, 0.95), (0.86, 0.004, 0.5), (1, 0, 0.01))]
            feather(f, rows, follow, (s * 0.4, 0.75, -0.7 if z < 0 else 0.7), n=6)


def cape(f):
    """Hangs straight to the calves; its hem is a row of wing feathers."""
    rows = [[0.12, 0.1, 1.475, 1.3], [0.2, 0.13, 1.42, 1.45], [0.235, 0.18, 1.25, 1.72], [0.255, 0.2, 1.03, 1.68], [0.285, 0.225, 0.76, 1.58], [0.32, 0.25, 0.5, 1.48], [0.35, 0.27, 0.25, 1.42]]
    def drape(u, v):
        edge = abs(((u * 8) % 1) * 2 - 1)  # 0 on a feather's shaft, 1 where two meet
        s = sample(rows, v * (1 - 0.13 * v ** 5 * edge ** 1.6))
        a = lerp(s[..., 3], 2 * PI - s[..., 3], u)
        fold = 1 + (0.02 + 0.09 * v) * (0.5 - edge)
        return np.stack([np.sin(a) * s[..., 0] * fold, s[..., 2], np.cos(a) * s[..., 1] * fold - 0.015 - 0.03 * v], -1)
    def hang(p):
        y, leg = p[:, 1], np.where(p[:, 0] > 0, THIGH, THIGH + 1)
        return HIPS, np.where(y > 1, CHEST, leg), np.where(y > 1, smooth(1.0, 1.25, y), smooth(0.95, 0.35, y) * smooth(0.02, 0.15, abs(p[:, 0])) * 0.5)
    half = lambda u, v: 1 - abs(u * 2 - 1)
    f.body.cloth(drape, 32, 9, on('cloak', half), on('cloakin', half), hang, thick=0.014, sway=lambda p: smooth(1.3, 0.25, p[:, 1]) * 0.28)


def clothes(f):
    f.torso(); f.belt(); f.book(); f.clasps()
    for y, z in ((1.3, 0.128), (1.235, 0.12), (1.17, 0.106)):  # waistcoat fastened with coins
        f.body.loft([[-0.004, 0.019, 0.019], [0.004, 0.019, 0.019], [0.005, 0.013, 0.013], [0.002, 0.011, 0.011]], 10, 3, silver, CHEST, at=place(0, y, z, PI / 2, 0, 0))
    f.body.loft([[1.45, 0.076, 0.072], [1.48, 0.062, 0.063], [1.53, 0.056, 0.058], [1.535, 0.046, 0.046]], 12, 3, lace, CHEST, cap=False)
    for k in range(3):  # a lace jabot
        def frill(u, v, k=k):
            x = (u * 2 - 1) * (0.026 + 0.014 * k) * (0.65 + 0.55 * v)
            return np.stack([x, 1.5 - 0.05 * k - v * (0.066 - 0.018 * abs(u * 2 - 1)), 0.074 + 0.017 * k + 0.02 * v + 0.007 * np.cos(u * PI * 4)], -1)
        f.body.cloth(frill, 8, 2, lace, lace, CHEST, thick=0.008, rim=lace, facing=1)
    for i, s in enumerate((1, -1)):
        def tail(u, v, s=s):
            edge = abs(((u * 3) % 1) * 2 - 1)
            a = s * lerp(0.5 + 0.2 * v, 2.3, u)
            r = 1 + (0.02 + 0.06 * v) * (0.5 - edge)
            return np.stack([np.sin(a) * (0.128 + 0.085 * v) * r, 1.085 - v * (0.3 + 0.2 * u) * (1 - 0.24 * v ** 3 * edge ** 1.4), np.cos(a) * (0.104 + 0.085 * v) * r], -1)
        f.body.cloth(tail, 12, 5, on('skirt'), at_swatch('accent'), lambda p, i=i: (HIPS, THIGH + i, smooth(1.03, 0.68, p[:, 1]) * 0.6), sway=lambda p: smooth(1.0, 0.5, p[:, 1]) * 0.12, facing=s)

        arm = arm_space(s)
        reach = lambda p, i=i: (np.where(p[:, 1] > -0.14, CHEST, ARM + i), np.where(p[:, 1] > -0.14, ARM + i, FOREARM + i), np.where(p[:, 1] > -0.14, smooth(0.06, -0.03, p[:, 1]), smooth(-0.2, -0.32, p[:, 1])))
        f.body.tube([[0, 0.05, 0, 0.034], [0, 0.01, 0, 0.06], [0, -0.08, 0, 0.054], [0, -0.16, 0, 0.047], [0, -0.23, 0, 0.044], [0, -0.265, 0, 0.049], [0, -0.3, 0, 0.044], [0, -0.42, 0, 0.041]], front, 9, 11, at_swatch('jacket'), reach, at=arm, cap=False)
        # Cuffs run up to a point at the elbow
        point = lambda p, a, v: p + np.stack([0 * p[..., 0], 0.075 * (1 - v) ** 2 * np.clip(-np.cos(a), 0, 1) ** 2 - 0.02 * v * np.clip(-np.cos(a), 0, 1), 0 * p[..., 0]], 2)
        f.body.loft([[-0.33, 0.05, 0.052], [-0.36, 0.057, 0.06], [-0.43, 0.064, 0.068], [-0.49, 0.077, 0.082], [-0.49, 0.05, 0.05]], 12, 5, on('cuff', lambda u, v: (u * 2) % 1.0001), FOREARM + i, at=arm, cap=False, shape=point)
        ruffle = lambda p, a, v: p + (p - p.mean(1, keepdims=True)) * (0.16 * v * np.cos(a * 6))[..., None]
        f.body.loft([[-0.475, 0.05, 0.05], [-0.5, 0.058, 0.06], [-0.53, 0.07, 0.072], [-0.525, 0.035, 0.035]], 12, 3, lace, FOREARM + i, at=arm, cap=False, shape=ruffle)


def legs(f):
    """Slim, in boots that rise to a point at the knee and end in one at the toe."""
    boot = at_swatch('boot')
    for i, s in enumerate((1, -1)):
        leg = lambda p, i=i: (np.where(p[:, 1] > 0.7, HIPS, THIGH + i), np.where(p[:, 1] > 0.7, THIGH + i, SHIN + i), np.where(p[:, 1] > 0.7, smooth(0.99, 0.86, p[:, 1]), smooth(0.57, 0.43, p[:, 1])))
        f.body.tube([[s * 0.075, 0.98, 0, 0.058], [s * 0.08, 0.91, 0, 0.077], [s * 0.08, 0.8, 0.004, 0.071], [s * 0.08, 0.66, 0.008, 0.058], [s * 0.08, 0.55, 0.01, 0.05], [s * 0.08, 0.49, 0.008, 0.05], [s * 0.08, 0.42, 0, 0.047]],
                    front, 8, 8, at_swatch('trousers'), leg, cap=False)
        peak = lambda p, a, v: p + np.stack([0 * p[..., 0], 0.085 * smooth(0.72, 1, v) * np.clip(np.cos(a), 0, 1) ** 2, 0 * p[..., 0]], 2)
        x = s * 0.08
        f.body.loft([[0.08, 0.036, 0.046, x, 0], [0.13, 0.034, 0.041, x, 0], [0.2, 0.039, 0.045, x, -0.006], [0.3, 0.052, 0.058, x, -0.012], [0.38, 0.056, 0.06, x, -0.006], [0.43, 0.06, 0.064, x, 0.0]], 12, 8, boot, SHIN + i, cap=False, shape=peak)
        f.body.loft([[0.412, 0.062, 0.066, x], [0.42, 0.069, 0.073, x], [0.437, 0.069, 0.073, x], [0.445, 0.054, 0.056, x]], 12, 3, silver, SHIN + i, cap=False, shape=lambda p, a, v: p + np.stack([0 * p[..., 0], 0.085 * np.clip(np.cos(a), 0, 1) ** 2 + 0 * v, 0 * p[..., 0]], 2))
        shoe = [[0, -0.03, -0.058, 0.028, 0.034], [0, -0.028, -0.02, 0.038, 0.05], [0, -0.05, 0.05, 0.043, 0.036], [0, -0.066, 0.12, 0.036, 0.022], [0, -0.07, 0.19, 0.018, 0.014], [0, -0.06, 0.25, 0.001, 0.001]]
        rest = place(x, 0.1, 0)
        f.body.tube(shoe, (0, 1, 0), 8, 8, boot, FOOT + i, rest=rest)
        f.body.tube([[0, -0.05, -0.052, 0.026], [0, -0.099, -0.056, 0.021]], front, 6, 1, silver, FOOT + i, rest=rest)
        f.body.tube([[0, -0.077, 0.16, 0.024, 0.013], [0, -0.073, 0.2, 0.017, 0.013], [0, -0.06, 0.262, 0.001, 0.001]], (0, 1, 0), 6, 3, silver, FOOT + i, rest=rest)


GLASS = place(0, 1.05, -0.075, 0, 0.1, 0)


def rim(a, k=1.0):
    """The looking glass's outline: a shield, wide above and pointed below."""
    return 0.15 * np.sin(a) * (1 + 0.1 * np.cos(a)) * k, (0.235 * np.cos(a) - 0.035 * np.clip(-np.cos(a), 0, 1) ** 8) * k


def mirror(f):
    """A silver raven that spreads its wings around the glass and holds the staff in its claws."""
    body, turn = f.body, np.arange(28) / 28 * 2 * PI
    for name, z, ks in (('pane', 0.008, (0.001, 0.5, 1)), ('crest', -0.012, (1, 0.5, 0.001))):
        def picture(u, v, name=name, ks=ks):
            x, y = rim(u * 2 * PI, np.interp(v, [0, 0.5, 1], ks))
            return on(name, lambda u, v: x / 0.32 + 0.5, lambda u, v: 0.49 - y / 0.55)(u, v)
        body.grid(np.stack([np.stack([*rim(turn, k), np.full(28, z)], 1) for k in ks]), picture, STAFF, at=GLASS, flip=False)
    loop = np.linspace(0, 2 * PI, 29)
    x, y = rim(loop)
    body.tube(np.stack([x, y, 0 * x, 0.017 + 0 * x, 0.02 + 0 * x], 1), front, 6, 28, silver, STAFF, at=GLASS, cap=False)
    dark = lambda u, v: (u * 0, v * 0)
    x, y = rim(loop, 0.86)
    f.light.tube(np.stack([x, y, 0.009 + 0 * x, 0.0045 + 0 * x], 1), front, 4, 28, dark, STAFF, at=GLASS, cap=False, shade=0.75)
    for crack in ([[0.128, 0.09], [0.085, 0.06], [0.07, 0.085], [0.02, 0.03]], [[0.085, 0.06], [0.07, 0.01], [0.085, -0.03]]):
        rows = [[*p, 0.009, 0.0045 if 0 < k < len(crack) - 1 else 0.001] for k, p in enumerate(crack)]
        f.light.tube(rows, front, 4, (len(rows) - 1) * 2, dark, STAFF, at=GLASS, cap=False, shade=0.8)
    for s in (1, -1):
        for a, length, way in ((0.76, 0.165, 0.4), (1.02, 0.165, 0.5), (1.34, 0.145, 0.72), (1.68, 0.12, 0.98), (2.05, 0.095, 1.3)):
            x, y = rim(np.array(a))
            along, side = np.array([math.sin(way), math.cos(way)]), np.array([math.cos(way), -math.sin(way)])
            path = [np.array([x, y]) + along * length * t + side * length * b for t, b in ((-0.15, 0), (0.3, 0.1), (0.65, 0.1), (1, 0.0))]
            feather(f, [[s * p[0], p[1], -0.004, 0.036 * w, 0.013 * w + 0.001] for p, w in zip(path, (0.9, 1, 0.8, 0.01))], STAFF, paint_at=silver, n=4, at=GLASS)
        claw = [[s * 0.012, 0.79, 0.0, 0.013], [s * 0.05, 0.81, 0.0, 0.013], [s * 0.066, 0.85, -0.02, 0.011], [s * 0.05, 0.895, -0.045, 0.001]]
        body.tube(claw, front, 5, 6, silver, STAFF, cap=False)
    body.tube([[0, 0.78, 0.01, 0.014], [0, 0.81, 0.02, 0.013], [0, 0.86, -0.02, 0.01], [0, 0.89, -0.055, 0.001]], front, 5, 5, silver, STAFF, cap=False)
    head = [[0, 0.215, -0.002, 0.055, 0.024], [-0.018, 0.27, 0, 0.046, 0.03], [-0.012, 0.325, 0, 0.044, 0.036], [0.012, 0.366, 0, 0.026, 0.024], [0.02, 0.376, 0, 0.001, 0.001]]
    body.tube(head, front, 8, 7, silver, STAFF, at=GLASS, cap=False)
    body.tube([[-0.005, 0.334, 0, 0.032, 0.026], [0.04, 0.338, 0, 0.028, 0.02], [0.085, 0.329, 0, 0.018, 0.013], [0.122, 0.308, 0, 0.001, 0.001]], front, 6, 6, silver, STAFF, at=GLASS, cap=False)
    f.gem(GLASS @ place(-0.006, 0.342, 0.032), 0.011, 0.014, STAFF, sides=4)
    f.gem(place(0, 0, 0), 0.04, 0.115, CRYSTAL)


def staff(f):
    f.body.tube([[0, -0.9, 0, 0.012], [0, -0.3, 0, 0.0145], [0, 0.3, 0, 0.0155], [0, 0.76, 0, 0.018]], front, 7, 4, on('shaft', fv=lambda u, v: (v * 2) % 1.0001), STAFF, cap=False)
    f.body.tube([[0, -0.95, 0, 0.001], [0, -0.9, 0, 0.014], [0, -0.82, 0, 0.022], [0, -0.8, 0, 0.012]], front, 6, 4, silver, STAFF, cap=False)
    for y in (0.1, 0.66):
        f.body.loft([[y - 0.022, 0.016, 0.016], [y - 0.012, 0.025, 0.025], [y + 0.012, 0.025, 0.025], [y + 0.022, 0.016, 0.016]], 8, 3, silver, STAFF, cap=False)
    f.body.loft([[0.71, 0.018, 0.018], [0.74, 0.034, 0.034], [0.77, 0.036, 0.036], [0.8, 0.02, 0.02], [0.82, 0.002, 0.002]], 8, 6, silver, STAFF, cap=False)


def dress(f):
    clothes(f); legs(f); cape(f); shoulders(f); collar(f)
    f.face(); f.body.parts[-1]['world'][:, 0] += 5  # his face is painted, shadows and all: keep the hair from darkening it
    f.eyes(0.98, 0.014, 0.42, (0.178, 0.186, 0.196)); hair(f); crown(f)
    f.hands(); staff(f); mirror(f)
    for p in f.body.parts:  # the staff and the open hand are modelled at the origin: keep his body from darkening them
        if p['joints'][0, 0] in (HAND, STAFF):
            p['world'] = p['world'] + [p['joints'][0, 0], 0, 0]


# ---- painting ----
def tally(s, x, y, size, colour, width=1.6):
    """Four strokes and one across: five debts."""
    for k in range(4):
        s.fill(s.line([(x + k * size * 0.3, y), (x + k * size * 0.3, y + size)], width), colour)
    s.fill(s.line([(x - size * 0.2, y + size * 0.85), (x + size * 1.1, y + size * 0.15)], width), colour)


def coin(s, x, y, r, metal, dark):
    d, across = np.hypot(s.X - x, s.Y - y) / r, abs(s.X - x) / r
    s.fill(d < 1, metal)
    s.fill((abs(d - 0.72) < 0.08) | (across + abs(s.Y - y) / r < 0.42), dark)


def barbs(s, centre, half, c, colour, shaft=1.3):
    """The slanting lines of feathers whose shafts run down at centre."""
    x = abs(s.X - centre)
    s.fill((x < half) & (((s.Y - x * 1.1) % 11) < 1.5) & (x > half * 0.3), colour)
    s.fill(x < shaft / 2, c)


def paint(atlas, c):
    night, metal, dark = c['night'], c['trim'], c['trimdark']
    coral, rust, wine = c['accent'], mix(CORAL, 0x5A1038, 0.4), mix(CORAL, 0x4A1040, 0.72)
    deep, pale = mix(COAT, 0x140F28, 0.42), mix(COAT, 0xFFFFFF, 0.3)

    s = Sheet(atlas, 'face', c['skin'])
    x, y = (s.X / s.w - 0.5) * 0.26, (1 - s.Y / s.h) * 0.36
    px = lambda mx, my: ((mx / 0.26 + 0.5) * s.w, (1 - my / 0.36) * s.h)
    s.fill(y < 0.026 + 0.3 * abs(x) ** 1.2, c['skinshade'])
    s.fill(y > np.interp(abs(x), [0, 0.03, 0.06, 0.1], [0.203, 0.232, 0.249, 0.225]), c['shade'])  # the hair's shadow
    for d in (-1, 1):  # hollow cheeks, heavy lids
        s.fill((x * d > 0.052) & (y < 0.04 + (x * d - 0.03) * 1.05) & (y < 0.115), c['skinshade'], 0.6)
        s.fill(s.line([px(d * 0.02, 0.166), px(d * 0.05, 0.174), px(d * 0.082, 0.178)], (6, 2)), c['shade'])
        s.fill(s.line([px(d * 0.022, 0.127), px(d * 0.045, 0.121), px(d * 0.064, 0.125)], (1.2, 0.5)), c['skinshade'])
    s.fill(s.line([px(0.006, 0.15), px(0.013, 0.106), px(0.001, 0.1)], (1.9, 0.8)), c['skinshade'])
    s.fill(s.line([px(*p) for p in LOOK['mouth']], (2.0, 0.9)), mix(0x7A2F48, 0x140F28, 0.25))
    s.done()

    Sheet(atlas, 'streak', c['lace']).done()
    s = Sheet(atlas, 'hair', c['hair'])
    for k in range(9):
        s.fill(s.line([(3 + k * 7.2, 0), (4 + k * 7.2, 80)], (1.8, 0.8)), c['hairdark'])
    zig = 5 * abs(((s.X / 8) % 1) * 2 - 1)
    s.fill((s.Y > 50 + zig) & (s.Y < 60 - zig * 0.4), c['hairlight'])
    s.fill(abs(s.X - 38.2) < 2.1, c['lace'])
    s.done()

    s = Sheet(atlas, 'torso', c['jacket'])
    mid = s.w / 2
    s.fill(s.Y < 8, c['skin'])
    s.fill(abs(s.X - mid) < 27 - s.Y * 0.1, c['trousers'])
    for d in (-1, 1):
        s.fill(s.line([(mid + d * 30, 10), (mid + d * 23, 60), (mid + d * 19, 128)], 3), metal)
        s.fill(s.line([(mid + d * 41, 14), (mid + d * 35, 60), (mid + d * 29, 128)], 1.5), metal)
        s.fill(s.line([(mid + d * 62, 14), (mid + d * 54, 70), (mid + d * 52, 128)], 1.2), deep)
    for k in range(4):
        s.fill((abs(s.Y - 56 - k * 17) < 1.1) & (abs(s.X - mid) < 21 - k), dark)
    s.done()

    s = Sheet(atlas, 'cuff', c['coat'])
    s.fill((s.Y < 3) | (s.Y > 33), metal)
    s.fill((s.Y > 3) & (s.Y < 4.5) | (s.Y > 31.5) & (s.Y < 33), dark)
    for k in range(2):
        tally(s, 16 + k * 48, 16, 13, metal, 2.2)
    s.done()

    # Feathers of the shoulders: across from the shaft to the edge, down to the tip
    s = Sheet(atlas, 'plume', c['coat'])
    s.fill(((s.Y - s.X * 0.9) % 13 < 2) & (s.X > 7), deep)
    s.fill(s.X < 2.6, pale)
    s.fill((s.X > 25) | (s.Y > 74 + s.X * 0.35), metal)
    s.fill((s.X > 23) & (s.X < 25) & (s.Y < 80), dark)
    s.done()

    # Collar. Its feathers have their shafts at every second column of FAN.
    for name, base, line, shaft in (('fan', c['coat'], deep, pale), ('fanin', coral, rust, c['lace'])):
        s = Sheet(atlas, name, base)
        for k in range(1, 12, 2):
            barbs(s, k * 10, 9.5, shaft, line)
        for k in range(0, 11, 2):
            s.fill(abs(s.X - k * 10) < 0.9, line)
        s.fill(s.Y < (7 if name == 'fan' else 4.5), metal)
        s.fill(s.Y > s.h * 0.86, line)
        s.done()

    # Cape: u from the front edge to the middle of the back, four feathers of 24 wide
    s = Sheet(atlas, 'cloak', c['coat'])
    s.fill(s.Y > 128 - 14 * abs(((s.X / 24) % 1) * 2 - 1), mix(COAT, 0x140F28, 0.2))
    for k in range(4):
        for y0 in range(3):  # rows of small feathers between the shoulders
            s.fill(s.ring(12 + k * 24 + (y0 % 2) * 12, 16 + y0 * 15, 12, 1.4) & (s.Y > 16 + y0 * 15), pale)
        s.fill((abs(s.X - 12 - k * 24) < 11) & ((s.Y - abs(s.X - 12 - k * 24) * 1.1) % 10 < 1.5) & (s.Y > 136) & (abs(s.X - 12 - k * 24) > 3), deep)
        s.fill((abs(s.X - 12 - k * 24) < 0.9) & (s.Y > 118), metal)
        s.fill((abs(s.X - 24 - k * 24) < 0.6) & (s.Y > 124), night)
        coin(s, 12 + k * 24, 106, 7, metal, dark)
    s.fill(abs(s.Y - 93) < 1, metal)
    s.fill(s.X < 15, deep)
    s.fill((s.Y > 184) | (s.X < 3) | (abs(s.X - 15) < 0.8), metal)
    for k in range(12):
        tally(s, 5.5, 14 + k * 14, 8, metal, 1.3)
    s.done()
    s = Sheet(atlas, 'cloakin', coral)
    s.fill(np.clip((s.Y - 30) / 150, 0, 1), wine, 0.85)
    for k in range(1, 5):
        s.fill(abs(s.X - k * 24) < 1.0, wine)
        s.fill((abs(s.X - k * 24 + 12) < 0.6) & (s.Y > 120), rust)
    s.fill(s.X < 13, wine)
    s.fill((s.X < 2.5) | (abs(s.X - 13) < 0.7) | (s.Y > 186), metal)
    for k in range(9):
        tally(s, 4.5, 22 + k * 18, 7, c['lace'], 1.3)
    s.done()

    s = Sheet(atlas, 'skirt', c['coat'])
    for k in range(3):
        barbs(s, 16 + k * 32, 14, metal, deep, 2)
        s.fill(abs(s.X - 32 - k * 32) < 0.8, night)
    s.fill((s.Y > 87) | (s.X < 4), metal)
    s.fill((s.Y > 84.5) & (s.Y < 87), dark)
    s.done()

    # The looking glass: a hard diagonal reflection on dusk
    s = Sheet(atlas, 'pane', rgb(0xC6CCFA))
    d = s.X * 0.9 + s.Y
    s.fill(d > 150, rgb(0x9C98E8))
    s.fill(d > 205, rgb(0x7768CC))
    s.fill((d > 82) & (d < 112) | (d > 119) & (d < 126), c['white'])
    s.done()
    s = Sheet(atlas, 'crest', c['coat'])
    s.fill(s.star(56, 84, 44, 8, 0.4), metal)
    s.fill(s.disc(56, 84, 24), deep)
    tally(s, 45, 72, 24, metal, 3)
    s.done()

    s = Sheet(atlas, 'book', c['trousers'])
    s.fill((s.X < 5) | (s.X > 59) | (s.Y < 5) | (s.Y > 43), metal)
    tally(s, 22, 14, 20, coral, 3)
    s.done()
