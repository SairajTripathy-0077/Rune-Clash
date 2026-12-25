"""Pip Tallow: first week at the academy, in his big brother's coat. Has already set fire to his notes."""
from figure import *

LOOK = {'coat': 0xC4623C, 'trim': 0xE9AE3F, 'accent': 0x7C9440, 'glow': 0xFFD773, 'shine': 0xFFF6D8,
        'colours': {'skin': 0xFFE2C4, 'skinshade': 0xD99A7E, 'shirt': 0xF6E8C8, 'cream': 0xF6E8C8, 'hair': 0xF0C860, 'hairdark': 0xB98238, 'hairdeep': 0x8A5A34, 'hairlight': 0xFFE9A6, 'page': 0xFFF6E0, 'trousers': 0x747E50,
                    'boot': 0x8A5232, 'leather': 0x9C6236, 'glove': 0xFFE2C4, 'wood': 0x9A6A44, 'wooddark': 0x633F2E, 'char': 0x1C1420, 'ember': 0xFF9A3C, 'leaf': 0x9CBF4A}}
SHOW = {'scale': 0.86, 'idle': {
    'hips': [0.02, 0.87, 0], 'pelvis': [0.02, -0.3, 0], 'chest': [0.1, -0.22, 0], 'head': [0.05, 0.05, -0.1],
    'left': [-0.21, 1.17, 0.325], 'palm': [3.0, 0.1, 0.8], 'grip': [-0.25, 1.04, 0.27], 'staff': [0.02, 0, 0.12],
    'feet': [[0.125, 0.1, 0.09, 0, -0.35], [-0.13, 0.1, -0.05, 0, 0.3]]}}

SWATCHES += ['cream', 'char', 'ember', 'leaf', 'skinshade', 'wooddark']
# In place of the long cape and the mantle, which he doesn't own
REGIONS.update(sleeve=(0, 384, 128, 72, 128, 72), flap=(128, 384, 128, 72, 128, 72), note0=(0, 456, 48, 56, 48, 56), note1=(48, 456, 48, 56, 48, 56), note2=(96, 456, 48, 56, 48, 56))

GROW = 1.24  # a boy's head is large for his body
CAP = place(0, 0.275, -0.01, -0.14, 0, -0.16)
SATCHEL = place(0.29, 0.82, 0.085, 0.05, 0.95, 0.1)
COAT = np.array([[0.96, 0.198, 0.168], [1.05, 0.192, 0.162], [1.15, 0.186, 0.156], [1.27, 0.186, 0.15], [1.36, 0.19, 0.134], [1.43, 0.155, 0.104], [1.48, 0.085, 0.075], [1.55, 0.05, 0.05]])
cream, spine = at_swatch('cream'), lambda p: (HIPS, CHEST, smooth(1.0, 1.25, p[:, 1]))


def head(f):
    f.face()
    for key, low in (('position', 0), ('world', HEAD_Y)):  # round cheeks and a short chin
        p = f.body.parts[-1][key]
        y = p[:, 1] - low
        p[:, 0] *= 1 + 0.17 * bump(y, 0.062, 0.038)
        p[:, 1] += 0.42 * np.maximum(0.075 - y, 0)
    f.body.parts[-1]['tint'] *= 1.5  # or the shade under so much cap makes him grim
    for s in (1, -1):
        ear = place(s * 0.142, 0.132, -0.012, 0, s * 0.45, -s * 0.2)
        f.body.loft([[-0.042, 0.001, 0.001], [-0.028, 0.019, 0.011], [0.002, 0.031, 0.014], [0.028, 0.028, 0.012], [0.043, 0.001, 0.001]], 8, 6, at_swatch('skin'), HEAD, at=ear, rest=head_rest)
        f.body.loft([[-0.02, 0.001, 0.001], [0, 0.017, 0.006], [0.024, 0.001, 0.001]], 6, 4, at_swatch('skinshade'), HEAD, at=ear @ place(s * 0.004, 0.003, 0.011), rest=head_rest)


def eyes(f):
    """Rounder than the usual ones, with real whites: wide open, hoping for the best."""
    at_eye = lambda s, x, y, lift: np.stack([s * x, y - EYE_Y, face_depth(s * x, y) + lift], -1)
    eye_rest = place(0, HEAD_Y + EYE_Y, 0)
    for s in (1, -1):
        inner, width = 0.0145, 0.066
        middle = lambda u: EYE_Y - 0.004 - 0.009 * u
        top = lambda u: middle(u) + 0.036 * np.sin(PI * (0.1 + 0.78 * np.clip(u, 0, 1))) ** 0.6
        low = lambda u: middle(u) - 0.031 * np.sin(PI * (0.05 + 0.9 * np.clip(u, 0, 1))) ** 0.65
        u, v = np.meshgrid(np.linspace(0, 1, 11), np.linspace(0, 1, 5))
        f.body.grid(at_eye(s, inner + width * u, lerp(low(u), top(u), v), 0.004)[:, ::s], at_swatch('white'), EYES, wrap=False, rest=eye_rest, shade=np.repeat([1, 1, 1, 0.8, 0.62], 11), flip=False)
        rings, angle = np.array([0, 0.46, 0.49, 0.8, 0.96]), np.arange(14) / 14 * 2 * PI
        cx, cy = inner + width * 0.47, EYE_Y - 0.004
        ix, iy = cx + np.outer(rings, np.cos(angle)) * 0.0215, cy + np.outer(rings, np.sin(angle)) * 0.0275
        uu = (ix - inner) / width
        iy = np.clip(iy, low(uu) + 0.0005, top(uu) - 0.0005)
        glow = lerp(0.5, 0.13, smooth(-0.6, 0.9, np.outer(rings, np.sin(angle)))) * np.array([0.012, 0.012, 1, 1, 0.12])[:, None]
        f.light.grid(at_eye(s, ix, iy, 0.0065)[:, ::-s], at_swatch('ink'), EYES, rest=eye_rest, shade=glow[:, ::-s].ravel(), flip=False)
        for x, y, r in ((-0.006, 0.0125, 0.0085), (0.009, -0.0135, 0.0045)):
            dot = np.array([[math.cos(a) * r, math.sin(a) * r * 1.15] for a in np.arange(6) / 6 * 2 * PI])
            f.body.solid(at_eye(s, cx + s * x + s * dot[:, 0], cy + y + dot[:, 1], 0.0095), [[0, k, k + 1] for k in range(1, 5)], at_swatch('white'), EYES, flip=False, rest=eye_rest)
        lash = [[*at_eye(s, inner + width * k, top(k) + b, 0.0065), r, 0.005] for k, b, r in ((-0.02, -0.006, 0.0015), (0.2, 0.0, 0.004), (0.5, 0.001, 0.0055), (0.8, 0.0, 0.0065), (1.03, -0.006, 0.006), (1.14, -0.009, 0.001))]
        f.body.tube(lash, front, 5, 10, ink, EYES, rest=eye_rest)
        under = [[*at_eye(s, inner + width * k, low(k), 0.005), r, 0.003] for k, r in ((0.35, 0.0005), (0.65, 0.003), (0.95, 0.0035), (1.02, 0.001))]
        f.body.tube(under, front, 4, 5, at_swatch('hairdark'), EYES, rest=eye_rest)
        brow = [[s * x, y, face_depth(s * x, y) + lift, r, 0.006] for x, y, r, lift in ((0.017, 0.222, 0.004, 0.01), (0.032, 0.2215, 0.008, 0.013), (0.055, 0.21, 0.0075, 0.016), (0.08, 0.193, 0.002, 0.018))]
        f.body.tube(brow, front, 5, 6, at_swatch('hairdark'), HEAD, rest=head_rest)


def hair(f):
    """Straw that has given up on the comb."""
    def cap_(u, v):
        a = lerp(1.25, PI * 2 - 1.25, u)
        return np.stack([np.sin(a) * (0.126 + 0.012 * v), 0.32 - 0.17 * v, np.cos(a) * (0.134 + 0.01 * v)], -1)
    f.body.cloth(cap_, 10, 2, on('underhair'), at_swatch('hairdark'), HEAD, thick=0.02, rim=at_swatch('hairdark'), rest=head_rest)
    for a, length, width, flare, curl in (
            (-0.8, 0.14, 0.034, 0.04, -0.3), (-0.42, 0.095, 0.03, 0.03, -0.35), (0.02, 0.08, 0.024, 0.034, 0.3), (0.4, 0.1, 0.03, 0.03, 0.35), (0.82, 0.14, 0.034, 0.04, 0.3),
            (1.1, 0.22, 0.034, 0.05, 0.1), (-1.1, 0.23, 0.034, 0.06, -0.12), (1.85, 0.25, 0.046, 0.12, 0.05), (-1.85, 0.24, 0.046, 0.13, -0.1),
            (2.3, 0.28, 0.05, 0.1, 0.12), (2.8, 0.3, 0.052, 0.12, -0.1), (3.3, 0.29, 0.052, 0.09, 0.14), (3.8, 0.29, 0.05, 0.13, -0.12)):
        f.lock(a, length, width, flare, curl, n=6)
    for a, length, flare in ((2.05, 0.3, 0.06), (2.55, 0.33, 0.07), (3.05, 0.34, 0.05), (3.55, 0.34, 0.08), (4.1, 0.31, 0.06)):
        f.lock(a, length, 0.046, flare, 0.0, region='underhair', n=5)


def cap(f):
    """Knitted for a much larger head: it slides to the brows, and its burnt tip hangs beside his ear."""
    # Each ring stays clear of the next on the inside of the bend: a tighter bend folds the knit through itself
    crown = [[0, 0, 0, 0.158, 0.166], [-0.012, 0.055, 0, 0.21, 0.21], [-0.012, 0.135, -0.01, 0.232, 0.232], [0.018, 0.235, -0.025, 0.2, 0.215], [0.095, 0.33, -0.035, 0.145, 0.18], [0.215, 0.372, -0.035, 0.118, 0.145],
             [0.335, 0.315, -0.025, 0.112, 0.128], [0.405, 0.2, -0.01, 0.096, 0.108], [0.43, 0.07, 0.01, 0.07, 0.078], [0.41, -0.035, 0.02, 0.044, 0.046], [0.36, -0.1, 0.03, 0.004]]

    def slouch(p, a, v):
        fold = 0.12 * np.cos(v * 38 + 1.8 * np.sin(a)) * bump(v, 0.42, 0.24) * (0.55 + 0.45 * np.cos(a)) + 0.04 * np.sin(a * 3 + v * 9) * bump(v, 0.25, 0.15)
        return p + (p - p.mean(1, keepdims=True)) * fold[..., None]
    f.body.tube(crown, front, 22, 26, on('crown'), HEAD, at=CAP, rest=head_rest, cap=False, shape=slouch, sway=lambda p: smooth(0.2, 0.4, p[:, 0]) * smooth(0.5, 0.1, p[:, 1]) * 0.18)
    ribs = lambda p, a, v: p * (1 + 0.025 * np.cos(a * 14) * np.sin(PI * v))[..., None] ** np.array([1, 0, 1])
    f.body.loft([[0.0, 0.135, 0.143], [-0.03, 0.15, 0.158], [-0.032, 0.176, 0.184], [0.0, 0.19, 0.198], [0.034, 0.186, 0.194], [0.05, 0.16, 0.168]], 28, 7, on('brim'), HEAD, at=CAP, rest=head_rest, cap=False, shape=ribs)
    for x, y, z, r in ((0.355, -0.11, 0.032, 0.016), (0.32, -0.155, 0.05, 0.009), (0.39, -0.17, 0.045, 0.007)):
        f.gem(CAP @ place(x, y, z, 0.3, 0, 0.4), r, r * 1.5, HEAD, head_rest, sides=4)


def coat(f):
    a = np.radians([0, 9, 19, 31, 46, 64, 84, 106, 130, 155])
    angles = np.concatenate([a, [PI], 2 * PI - a[:0:-1]]) - PI
    v = np.linspace(0, 1, 13)
    r = sample(COAT, v)
    points = np.stack([np.sin(angles) * r[:, 1:2], np.repeat(r[:, :1], len(angles), 1), np.cos(angles) * r[:, 2:3]], 2)
    f.body.grid(points, on('torso', lambda u, v: 0.5 + np.sign(u - 0.5) * (abs(u - 0.5) * 2) ** 0.72 / 2, lambda u, v: 1 - v), spine, us=np.concatenate([(angles + PI) / (2 * PI), [1]]))
    f.body.loft([[-0.026, 0.185, 0.158], [-0.022, 0.206, 0.176], [0.022, 0.203, 0.173], [0.026, 0.185, 0.156]], 20, 3, at_swatch('coat'), HIPS, cap=False, at=place(0, 1.0, 0))
    for i, s in enumerate((1, -1)):
        def skirt(u, v, i=i, s=s):
            a = s * lerp(0.07 + 0.55 * v ** 1.2, PI, u)
            wave = np.cos(u * PI * 7 + 0.4)
            fold = 1 + v * 0.1 * np.sign(wave) * abs(wave) ** 0.75
            length = 0.63 + (0.045 if i == 0 else 0) - 0.06 * bump(u, 0, 0.12)  # buttoned one hole wrong
            if i:
                length = length - 0.11 * bump(u, 0.3, 0.075)  # and burnt
            return np.stack([np.sin(a) * (0.19 + 0.145 * v ** 1.1) * fold, 1.015 - v * length, np.cos(a) * (0.163 + 0.14 * v ** 1.1) * (1 + 0.32 * v * np.maximum(-np.cos(a), 0) ** 3) * fold], -1)
        legs = lambda p, i=i: (HIPS, THIGH + i, smooth(1.0, 0.62, p[:, 1]) * np.maximum(smooth(0, 0.15, abs(p[:, 0])) * 0.25, smooth(-0.15, 0.1, p[:, 2]) * 0.62 * smooth(0, 0.03, p[:, 2] + abs(p[:, 0]))))
        f.body.cloth(skirt, 24, 7, on(f'coat{i}'), at_swatch('cream'), legs, thick=0.014, rim=at_swatch('coat' if i == 0 else 'char'), sway=lambda p: smooth(0.95, 0.35, p[:, 1]) * 0.22, facing=s)
    for k, (y, colour) in enumerate(((1.32, 'trim'), (1.2, 'trim'), (1.075, 'accent'))):
        x = 0.028 + 0.014 * (k == 2)
        z = np.interp(y, COAT[:, 0], COAT[:, 2])
        f.body.loft([[-0.01, 0.022, 0.022], [0.004, 0.024, 0.024], [0.009, 0.015, 0.015], [0.006, 0.001, 0.001]], 8, 3, at_swatch(colour), spine, at=place(x, y, z, PI / 2, 0, 0))


def sleeves(f):
    for i, s in enumerate((1, -1)):
        arm = arm_space(s)
        reach = lambda p, i=i: (np.where(p[:, 1] > -0.14, CHEST, ARM + i), np.where(p[:, 1] > -0.14, ARM + i, FOREARM + i), np.where(p[:, 1] > -0.14, smooth(0.06, -0.03, p[:, 1]), smooth(-0.2, -0.32, p[:, 1])))
        sleeve = [[0, 0.06, 0, 0.04], [0, 0.015, 0, 0.077], [0, -0.07, 0, 0.08], [0, -0.14, 0, 0.074], [0, -0.2, 0, 0.08], [0, -0.235, 0, 0.068], [0, -0.27, 0, 0.079], [0, -0.31, 0, 0.069], [0, -0.36, 0, 0.076], [0, -0.41, 0, 0.07]]
        f.body.tube(sleeve, front, 12, 14, on('sleeve', lambda u, v: v, lambda u, v: u), reach, at=arm, cap=False)
        cuff = [[-0.345, 0.066, 0.068], [-0.352, 0.096, 0.1], [-0.385, 0.108, 0.112], [-0.42, 0.1, 0.104], [-0.45, 0.11, 0.114], [-0.488, 0.104, 0.108], [-0.5, 0.075, 0.078], [-0.47, 0.03, 0.03]]
        f.body.loft(cuff, 16, 12, on('cuff'), FOREARM + i, at=arm, cap=False)
        f.body.tube([[0, -0.44, 0, 0.03], [0, -0.54, 0, 0.027]], front, 8, 1, at_swatch('glove'), FOREARM + i, at=arm, cap=False)


def collar(f):
    def flat_collar(u, v):
        a = lerp(0.1 + 0.3 * v ** 2, PI * 2 - 0.1 - 0.3 * v ** 2, u)
        return np.stack([np.sin(a) * (0.062 + 0.118 * v), 1.512 - v * (0.045 + 0.045 * np.cos(a) ** 2) - 0.012 * v * v, np.cos(a) * (0.06 + 0.1 * v)], -1)
    f.body.cloth(flat_collar, 22, 3, on('collar', fv=lambda u, v: 1 - v), cream, CHEST, thick=0.014, rim=at_swatch('accent'))
    bow, tie = place(0.004, 1.425, 0.158, -0.25, 0, 0.12), on('scarf', lambda u, v: v, lambda u, v: abs(u * 2 - 1))
    for s in (1, -1):
        f.body.tube([[0, 0, 0, 0.014, 0.014], [s * 0.035, 0.014, 0.012, 0.03, 0.022], [s * 0.085, 0.022, 0.008, 0.05, 0.026], [s * 0.122, 0.016, -0.006, 0.04, 0.014], [s * 0.128, 0.015, -0.01, 0.012, 0.004]], front, 8, 8, tie, CHEST, at=bow)
        f.body.tube([[0, 0, 0, 0.012, 0.009], [s * 0.03, -0.055, 0.006, 0.024, 0.009], [s * 0.05, -0.125, 0.004, 0.036, 0.009], [s * 0.056, -0.15, 0.002, 0.03, 0.006]], front, 6, 6, tie, CHEST, at=bow, sway=lambda p: smooth(1.4, 1.27, p[:, 1]) * 0.1)
    f.body.tube([[0, -0.022, 0.012, 0.016, 0.012], [0, 0, 0.016, 0.022, 0.018], [0, 0.022, 0.012, 0.016, 0.012]], front, 8, 4, at_swatch('accent'), CHEST, at=bow)


def legs(f):
    for i, s in enumerate((1, -1)):
        x, foot = s * 0.08, place(s * 0.08, 0.1, 0)
        leg = lambda p, i=i: (np.where(p[:, 1] > 0.7, HIPS, THIGH + i), np.where(p[:, 1] > 0.7, THIGH + i, SHIN + i), np.where(p[:, 1] > 0.7, smooth(0.99, 0.86, p[:, 1]), smooth(0.57, 0.43, p[:, 1])))
        f.body.tube([[x, 0.97, 0, 0.06], [x, 0.88, 0, 0.085], [x, 0.74, 0.006, 0.08], [x, 0.6, 0.01, 0.074], [x, 0.5, 0.01, 0.07], [x, 0.4, 0, 0.076], [x, 0.32, 0, 0.078], [x, 0.27, 0, 0.06]], front, 9, 9, at_swatch('trousers'), leg, cap=False)
        f.body.loft([[0.265, 0.055, 0.06, x], [0.27, 0.078, 0.084, x], [0.295, 0.09, 0.096, x], [0.325, 0.082, 0.088, x], [0.33, 0.06, 0.065, x]], 12, 6, cream, SHIN + i, cap=False)
        f.body.loft([[0.085, 0.052, 0.064, x], [0.14, 0.056, 0.064, x], [0.2, 0.062, 0.069, x], [0.25, 0.07, 0.076, x], [0.27, 0.074, 0.08, x], [0.28, 0.06, 0.065, x]], 10, 7, on('boot', lambda u, v: (u + 0.5) % 1.0001, lambda u, v: 1 - v), SHIN + i, cap=False)
        f.body.tube([[0, -0.034, -0.076, 0.034, 0.038], [0, -0.026, -0.03, 0.055, 0.064], [0, -0.038, 0.05, 0.061, 0.06], [0, -0.044, 0.125, 0.071, 0.054], [0, -0.05, 0.185, 0.06, 0.046], [0, -0.056, 0.224, 0.016, 0.016]], (0, 1, 0), 9, 8, at_swatch('boot'), FOOT + i, rest=foot)
        sole = np.array([[k * w, 0, z] for z, w in [(-0.11, 0.032), (-0.07, 0.052), (0, 0.055), (0.08, 0.068), (0.16, 0.068), (0.225, 0.034)] for k in (-1, 1)])
        ring = [0, 2, 4, 6, 8, 10, 11, 9, 7, 5, 3, 1]
        f.body.grid(np.stack([sole[ring] * k + [0, y, 0.0] for y, k in ((-0.099, 0.3), (-0.099, 0.96), (-0.074, 1.0), (-0.066, 0.7))]), at_swatch('wooddark'), FOOT + i, rest=foot)
        for z, y in ((0.052, 0.022), (0.092, 0.012)):
            f.body.tube([[t * 0.045, y - 0.022 * t * t, z, 0.009] for t in (-1, 0, 1)], (0, 1, 0), 4, 4, cream, FOOT + i, rest=foot)


def satchel(f):
    """Leather stuffed with loose notes. Some have met his homework in fire."""
    def box(size, bevel, colour, at):
        points, faces = bevelled_box(size, bevel)
        f.body.solid(points, faces, at_swatch(colour), HIPS, at=at)
    box((0.25, 0.17, 0.085), 0.018, 'leather', SATCHEL)
    x0, y0, w0, h0 = REGIONS['flap'][:4]
    points, faces = bevelled_box((0.262, 0.115, 0.024), 0.01)
    uv = np.stack([x0 + (points[faces][:, :, 0] / 0.27 + 0.5) * w0, y0 + (0.5 - points[faces][:, :, 1] / 0.125) * h0], 2)
    f.body.add(points, faces, uv, HIPS, at=SATCHEL @ place(0, 0.036, 0.055, -0.22, 0, 0))
    for x in (-0.07, 0.07):
        box((0.026, 0.05, 0.014), 0.004, 'trim', SATCHEL @ place(x, -0.022, 0.07, -0.1, 0, 0))

    def note(x, z, lean, tilt, size, kind, glows=False):
        at = SATCHEL @ place(x, 0.045, z, lean, 0, tilt)
        def sheet(u, v):
            ragged = 0.02 * abs(np.sin(u * 8 + x * 90)) * v if kind else 0
            return np.stack([(u - 0.5) * 0.74 * size, v * size - ragged, 0.16 * size * np.sin(u * 2.4 + v * 2.2 + x * 40) * v], -1)
        paint_ = on(f'note{kind}', fv=lambda u, v: 1 - v)
        f.body.cloth(sheet, 4, 4, paint_, paint_, HIPS, thick=0.009, rim=at_swatch('char' if kind == 1 else 'page'), at=at, facing=-1, sway=lambda p: 0.0 * p[:, 0] + np.clip(p[:, 1] - 0.05, 0, 1) * 0.35)
        if glows:
            edge = [[*p, 0.0055] for p in sheet(np.linspace(0, 1, 7), np.ones(7))]
            f.light.tube(edge, front, 5, 12, ink, HIPS, at=at, shade=0.6)
    note(-0.09, -0.02, -0.12, 0.62, 0.2, 0); note(-0.04, 0.0, 0.05, 0.22, 0.25, 1, True); note(0.03, -0.025, -0.15, -0.12, 0.23, 2)
    note(0.06, 0.012, 0.2, -0.5, 0.22, 0); note(0.1, -0.01, 0.0, -0.95, 0.2, 1); note(0.0, 0.03, 0.55, 0.05, 0.17, 2); note(-0.1, 0.02, 0.35, 1.05, 0.17, 1)
    around = lambda x, y, d: [x, y, d * (np.interp(y, COAT[:, 0], COAT[:, 2]) * math.sqrt(max(0.05, 1 - (x / np.interp(y, COAT[:, 0], COAT[:, 1])) ** 2)) + 0.012)]
    strap = [[0.235, 0.92, 0.115], around(0.135, 1.05, 1), around(0.05, 1.18, 1), around(-0.04, 1.3, 1), around(-0.09, 1.4, 1), [-0.115, 1.475, 0.0], around(-0.09, 1.4, -1), around(-0.02, 1.28, -1), around(0.07, 1.14, -1), around(0.145, 1.02, -1), [0.275, 0.92, 0.0]]
    line = sample(strap, np.linspace(0, 1, 27))
    centre, side, up = frames(line, np.stack([line[:, 0], np.where(line[:, 1] > 1.4, 0.2, 0), line[:, 2]], 1))
    angle = np.arange(6) / 6 * 2 * PI
    f.body.grid(centre[:, None] + side[:, None] * (np.cos(angle) * 0.023)[None, :, None] + up[:, None] * (np.sin(angle) * 0.009)[None, :, None], on('belt', lambda u, v: (v * 4) % 1.0001, lambda u, v: abs(u * 2 - 1)), spine)


def staff(f):
    """The straightest branch he could find. The crystal is tied on with string."""
    bark = on('shaft', fv=lambda u, v: (v * 3) % 1.0001)
    f.body.tube([[0.01, -1.06, 0, 0.011], [0.03, -0.85, 0, 0.017], [-0.018, -0.6, 0.01, 0.02], [0.018, -0.35, 0, 0.021], [0, -0.1, 0, 0.018], [0, 0.08, 0, 0.018], [0.035, 0.3, 0, 0.022], [-0.03, 0.5, 0.01, 0.024], [0.022, 0.68, 0, 0.026], [0, 0.84, 0, 0.036]], front, 7, 24, bark, STAFF)
    f.body.tube([[0, 0.8, 0, 0.026], [-0.066, 0.89, 0, 0.025], [-0.09, 1.0, 0, 0.02], [-0.06, 1.1, 0, 0.014], [-0.085, 1.18, 0, 0.002]], front, 7, 9, bark, STAFF)
    f.body.tube([[0, 0.8, 0, 0.026], [0.064, 0.88, 0, 0.022], [0.08, 0.96, 0, 0.015], [0.115, 1.03, 0, 0.002]], front, 7, 7, bark, STAFF)
    f.body.tube([[-0.025, 0.5, 0.01, 0.016], [-0.08, 0.55, 0.02, 0.011], [-0.115, 0.63, 0.025, 0.006]], front, 6, 5, bark, STAFF)
    for at, length in ((place(-0.11, 0.62, 0.025, 0.2, 0, 0.45), 0.13), (place(-0.075, 0.55, 0.02, 0.3, 0, 1.5), 0.11)):
        def leaf(u, v, length=length):
            w = 0.036 * np.sin(PI * np.clip(v, 0.03, 0.985) ** 0.75)
            return np.stack([(u * 2 - 1) * w, v * length, 0.012 * abs(u * 2 - 1) - 0.25 * length * v * v], -1)
        f.body.cloth(leaf, 2, 5, at_swatch('leaf'), at_swatch('accent'), STAFF, thick=0.01, rim=at_swatch('accent'), at=at, facing=-1)
    f.gem(place(0.0, 0.985, 0, 0.1, 0.4, -0.2), 0.066, 0.115, STAFF)
    for k in range(3):
        f.gem(place(math.sin(k * 2.1) * 0.15, 0.09 - k * 0.07, math.cos(k * 2.1) * 0.15, 0.3), 0.011, 0.024, CRYSTAL, sides=4)
    wind = lambda y0, y1, turns, r, n: [[math.sin(q * turns * 2 * PI) * r, lerp(y0, y1, q), math.cos(q * turns * 2 * PI) * r, 0.007] for q in np.linspace(0, 1, n)]
    f.body.tube(wind(0.75, 0.83, 3, 0.036, 19), (0, 1, 0), 4, 18, cream, STAFF)
    for lean in (0.5, -0.55):
        ring = [[math.sin(q) * 0.071, 0, math.cos(q) * 0.071, 0.007] for q in np.linspace(0, 2 * PI, 9)]
        f.body.tube(ring, (0, 1, 0), 4, 14, cream, STAFF, at=place(0, 0.97, 0, 0, 0, lean), cap=False)
    f.body.tube([[0.03, 0.76, 0.02, 0.007], [0.055, 0.7, 0.03, 0.007], [0.05, 0.62, 0.035, 0.007], [0.065, 0.56, 0.035, 0.005]], front, 4, 6, cream, STAFF, sway=lambda p: smooth(0.76, 0.55, p[:, 1]) * 0.25)


def dress(f):
    coat(f); sleeves(f); collar(f); legs(f); satchel(f); f.hands(); staff(f)
    head(f); eyes(f); hair(f); cap(f)
    for p in f.body.parts + f.light.parts:
        bone = p['joints'][0, 0]
        if bone in (HEAD, EYES):  # around the eyes, so that he still blinks where they are
            pivot = np.array([0, EYE_Y if bone == HEAD else 0, 0])
            p['position'] = pivot + (p['position'] - pivot) * GROW
            p['world'] = [0, HEAD_Y + EYE_Y, 0] + (p['world'] - [0, HEAD_Y + EYE_Y, 0]) * GROW


def paint(atlas, c):
    def burn(s, d):
        """Scorched where d > 0, with an ember rim."""
        s.fill(d > -9, c['wooddark'], 0.55)
        s.fill(d > -4, c['ember'])
        s.fill(d > -1.6, c['trimlight'])
        s.fill(d > 0, c['char'])

    def check(s, step):
        s.fill((s.X % step < 1.6) | (s.Y % step < 1.6), c['coatdark'], 0.5)

    def patch(s, x, y, w, h, turn, colour):
        px, py = (s.X - x) * math.cos(turn) + (s.Y - y) * math.sin(turn), (s.Y - y) * math.cos(turn) - (s.X - x) * math.sin(turn)
        d = np.maximum(abs(px) - w, abs(py) - h)
        s.fill(d < 0, colour)
        s.fill((d < 0) & (d > -1.3), c['coatdark'])
        s.fill((abs(d) < 3) & (np.where(abs(px) - w > abs(py) - h, py, px) % 7 < 2.2), c['cream'])

    s = Sheet(atlas, 'face', c['skin'])
    x, y = (s.X / s.w - 0.5) * 0.26, (1 - s.Y / s.h) * 0.36
    for d in (-1, 1):
        s.fill(np.hypot((x - d * 0.06) / 0.024, (y - 0.104) / 0.013) < 1, c['blush'], 0.6)
    s.fill(y < 0.022 + 0.25 * abs(x) ** 1.2, c['skinshade'])
    s.fill(y > 0.214 - 0.14 * x - 0.5 * x * x, c['skinshade'])  # the cap's shadow
    px = lambda mx, my: ((mx / 0.26 + 0.5) * s.w, (1 - my / 0.36) * s.h)
    for mx, my in ((-0.074, 0.112), (-0.06, 0.104), (-0.046, 0.111), (-0.067, 0.095), (0.05, 0.111), (0.064, 0.105), (0.077, 0.113), (-0.012, 0.118), (0.012, 0.12)):
        s.fill(s.disc(*px(mx, my), 1.5), c['skinshade'])
    s.fill(s.line([px(0.034, 0.083), px(0.052, 0.092), px(0.07, 0.09)], (9, 4)), c['char'], 0.62)
    s.fill(s.line([px(0.04, 0.074), px(0.058, 0.08)], (4, 2)), c['char'], 0.62)
    s.fill(s.line([px(0.003, 0.113), px(0.009, 0.106), px(0.002, 0.102)], (1.7, 0.8)), c['skinshade'])
    s.fill(s.line([px(-0.023, 0.069), px(-0.012, 0.0645), px(0.0, 0.067), px(0.011, 0.0655), px(0.022, 0.0725)], (3.4, 2)), mix(0x7a2f38, 0x140f28, 0.25))
    s.done()

    zig = lambda s, n, high: high * abs(((s.X / s.w * n) % 1) * 2 - 1)
    s = Sheet(atlas, 'crown', c['coat'])
    s.fill(s.X % 5.5 < 0.9, c['coatdark'], 0.4)
    z = s.Y + zig(s, 9, 9)
    s.fill((z > 34) & (z < 58), c['trim'])
    s.fill((z > 39) & (z < 44), c['cream'])
    s.fill((z > 48) & (z < 53), c['accent'])
    s.fill((z > 84) & (z < 92), c['trim'])
    s.fill((z > 104) & (z < 108), c['cream'])
    burn(s, z - 138 - 3 * np.sin(s.X * 0.4))
    s.done()
    s = Sheet(atlas, 'brim', c['trim'])
    s.fill((s.X / s.w * 28 + 0.5) % 1 < 0.32, c['trimdark'], 0.8)
    s.done()

    s = Sheet(atlas, 'torso', c['coat'])
    check(s, 24)
    s.fill(abs(s.X - 104 - (s.Y - 20) * 0.03) < 1, c['coatdark'])
    s.fill(s.Y < 17, c['skin'])
    s.done()
    for i in (0, 1):
        s = Sheet(atlas, f'coat{i}', c['coat'])
        check(s, 29)
        s.fill(abs(s.Y - s.h + 13) < 1.4, c['trim'])
        s.fill((s.Y > s.h - 7) | (s.X < 5), c['trim'])
        if i:
            patch(s, 112, 70, 20, 17, -0.15, c['trim'])
            burn(s, 24 + 3 * np.sin(s.X * 0.7) - np.hypot(s.X - 53, (s.Y - s.h) * 0.9))
        else:
            patch(s, 34, 104, 17, 19, 0.12, c['accent'])
            patch(s, 130, 118, 16, 14, -0.2, c['cream'])
        s.done()
    s = Sheet(atlas, 'sleeve', c['coat'])
    check(s, 21)
    patch(s, 84, 18, 14, 11, 0, c['accent'])
    s.done()
    s = Sheet(atlas, 'cuff', c['cream'])
    s.fill(s.X % 9.6 < 3.2, c['accent'])
    s.done()
    s = Sheet(atlas, 'collar', c['cream'])
    s.fill(s.Y < 9, c['accent'])
    s.done()
    s = Sheet(atlas, 'scarf', c['accent'])
    s.fill((s.X % 40 > 16) & (s.X % 40 < 27), c['trim'])
    s.done()

    s = Sheet(atlas, 'boot', c['boot'])
    s.fill(s.Y < 9, c['wooddark'])
    s.done()
    s = Sheet(atlas, 'shaft', c['wood'])
    s.fill((((s.X * 2 / s.w) + 0.25 * np.sin(s.Y * PI / 20)) % 1) < 0.24, c['wooddark'])
    s.done()
    s = Sheet(atlas, 'belt', c['leather'])
    s.fill(s.Y > 17, c['wooddark'])
    s.fill((abs(s.Y - 11) < 1.6) & (s.X % 8 < 4), c['cream'])
    s.done()
    s = Sheet(atlas, 'flap', c['leather'])
    d = np.minimum(np.minimum(s.X, s.w - s.X), np.minimum(s.Y, s.h - s.Y))
    s.fill((abs(d - 9) < 1.2) & ((s.X + s.Y) % 7 < 4), c['cream'])
    s.fill(s.star(64, 30, 15, 6, 0.4), c['trim'])
    s.done()
    for k in range(3):
        s = Sheet(atlas, f'note{k}', c['page'])
        if k == 2:
            s.fill(s.ring(24, 24, 13, 2) | s.star(24, 24, 9, 5, 0.4), c['accent'])
        else:
            s.fill((s.Y % 8 < 2) & (s.X > 7) & (s.X < 40 - 9 * ((s.Y // 8) % 2)) & (s.Y > 8), rgb(0x4E5636), 0.75)
        if k:
            burn(s, 9 * k - 6 + 3 * np.sin(s.X * 0.5) + 2 * np.sin(s.X * 1.3) - s.Y - (k == 2) * 14)
        s.done()
