"""
The Xiaomi SU7 Max's tail: the lamp from side to side, the glossy black valance with its painted frames, reflectors and plate,
the upright outlets at the corners, the lettering. The front half: su7_fittings. Frame: that of su7_surface.
"""
import math

import numpy as np

import fitkit as fk
import meshkit as mk
import panelkit as pk
import skinkit as K
import surfkit as sk
import su7_fittings as F
import su7_surface as S
from panelkit import CUT, raw, unit
from skinkit import HOLE, PANE, put

B = S.BASE
Q = S.PLACE
UP = F.UP


# ---------------------------------------------------------------------------------------------------- the lamp

KINK = 0.3850                                                              # along the lamp's lower edge from the middle: where its upper edge begins to rise
LENGTH = 1.0600                                                            # … its tip


def lamp_uv(L):
    """the picture's coordinates of places on the lamp: u along its lower edge (the middle 0.5, the rise at 0.25 to either side, the tips 0 and 1), v from the lower edge to the upper"""
    low, up = sk.resample(L['lamp_low'], 0.004), sk.resample(L['lamp_up'], 0.004)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(low, axis=0), axis=1))]

    def uv(P, sign=1):
        d = np.sqrt(((P[:, None] - low[None]) ** 2).sum(-1))
        a, b = d.min(1), np.sqrt(((P[:, None] - up[None]) ** 2).sum(-1)).min(1)
        t = np.interp(s[d.argmin(1)] / s[-1] * LENGTH, (0, KINK, LENGTH), (0, 0.25, 0.4960))
        return np.stack([0.5 + sign * t, np.clip(a / np.maximum(a + b, 1e-6), 0, 1)], 1)
    return uv


def units(L):
    """the outlines of the lamp's two parts on one side (the boot's, the wing's), drawn in from the paint, over the black strip along its foot"""
    i, j = K.nearest(L['lamp_up'], L['split'][0]), K.nearest(L['lamp_low'], L['split'][-1])
    up = K.shifted(sk.resample(L['lamp_up'], 0.006), B, 0.0035)
    low = K.shifted(sk.resample(L['lamp_low'], 0.006), B, 0.0110, (0, 1.0, 0))
    split = L['split']
    a, b = K.shifted(split, B, 0.0030, (-1.0, 0, 0)), K.shifted(split, B, 0.0030, (1.0, 0, 0))
    i2, j2 = K.nearest(up, L['lamp_up'][i]), K.nearest(low, L['lamp_low'][j])
    up[0, 0] = low[0, 0] = 0.0
    inner = mk.ring((mk.middle(up[0], low[0], B, -1), CUT), (up[:i2 + 1], PANE), (a, PANE), (low[:j2 + 1], PANE))
    m = np.linalg.norm(up - low[-1], axis=1)
    k = int(np.argmin(np.where(np.arange(len(up)) > i2, np.sqrt(((up[:, None] - low[None, j2:]) ** 2).sum(-1)).min(1), 9)))      # where they meet before the tip
    k2 = j2 + int(np.argmin(((low[j2:] - up[k]) ** 2).sum(1)))
    outer = mk.ring((b, PANE), (up[i2:k + 1], PANE), (low[j2:k2 + 1], PANE))
    return inner, outer


def tail_lamp(soup, L):
    """a clear cover in two parts on either side, 9 mm behind it the field with the light guide, a black strip under it, the reversing lamps"""
    uv = lamp_uv(L)
    for loop in units(L):
        p = pk.panel(B, B, loop, h=0.05, tol=0.0004, bend=2.0, turn=22)
        put(soup, 'lamp_cover', fk.lifted(p, B, -0.0018), 'tail')
        g = arrays(fk.lifted(p, B, -0.0100))
        soup.add('taillight', g, uv=uv(g[0]), group='tail')
        M = np.array([-1.0, 1, 1])
        soup.add('taillight', (g[0] * M, g[1] * M, g[2][:, ::-1]), uv=uv(g[0], -1), group='tail')
    # the dark housing behind both, seen in the joints
    up, low = mk.even(L['lamp_up'], 90), mk.even(L['lamp_low'], 90)
    deep = fk.sunk(B, 0.0170)
    rows = np.array([up + (low - up) * k for k in np.linspace(-0.35, 1, 11)])
    q = pk.snap(deep, rows.reshape(-1, 3), n=6).reshape(rows.shape)
    q[:, 0, 0] = 0.0
    put(soup, 'u_seal', fk.facing(pk.loft(q[:, :-2], False, deg=60), (0.2, 0.1, -1)), 'tail')
    # the glossy strip along its foot
    a = sk.resample(L['lamp_low'], 0.012)
    a[0, 0] = 0.0
    a = a[:-2]
    n = B.normal(a)
    out = lambda d, h: a + n * d + upwards(n) * h
    put(soup, 'gloss_black', fk.facing(pk.loft(np.array([out(-0.0120, 0.0020), out(-0.0030, 0.0024), out(-0.0012, 0.0034), out(-0.0012, 0.0092), out(-0.0030, 0.0104), out(-0.0120, 0.0106)]), False, deg=40), (0.2, 0.1, -1)), 'tail')
    # the reversing lamps: slim clear lenses near the upper edge
    x = np.linspace(-0.0740, 0.0740, 15)
    y, h = 0.8522 - 0.009 * x, 0.00425 + 0.004 * x
    taper = np.minimum(1.0, (0.0740 - np.abs(x)) / 0.010 + 0.15)
    g = np.array([F.behind(np.stack([x + 0.5140, y + h * t * taper], 1)) for t in (-1.0, 1.0)])
    nn = np.array([B.normal(v) for v in g])
    put(soup, 'reverse', fk.facing(pk.loft(g - nn * 0.0088, False, deg=60), (0.2, 0.1, -1)), 'tail')


def arrays(p):
    return (p.P, p.N, p.T) if hasattr(p, 'P') else tuple(p[:3])


def upwards(n):
    """up along the skin where it has these normals"""
    return unit(UP - n * (n @ UP)[:, None])


# ---------------------------------------------------------------------------------------------------- valance

FRAME = [(0.3150, 0.2780), (0.3150, 0.3150), (0.3190, 0.3640), (0.3260, 0.4580), (0.3340, 0.4810), (0.3530, 0.4940), (0.3910, 0.4980), (0.4650, 0.5000), (0.5460, 0.4970), (0.6070, 0.4860), (0.6480, 0.4650), (0.6800, 0.4440), (0.7030, 0.4200),
         (0.7130, 0.3970), (0.7140, 0.3590), (0.7120, 0.3100), (0.7060, 0.2640), (0.6560, 0.2640), (0.6560, 0.3300), (0.6480, 0.3800), (0.6260, 0.4070), (0.5900, 0.4260), (0.5400, 0.4390), (0.4600, 0.4440), (0.3780, 0.4420), (0.3540, 0.4300),
         (0.3440, 0.4050), (0.3380, 0.3400), (0.3370, 0.2780)]              # the painted frame: an arch, its inner leg slim, its outer one broad (x, y)
RECESS = [(0.0, 0.5200), (0.2300, 0.5180), (0.2620, 0.5000), (0.2820, 0.4000), (0.2860, 0.3300), (0.2700, 0.3120), (0.0, 0.3100)]      # the plate's place: upper edge out, side, lower edge back


def valance(soup, L):
    """the black part below the paint: a glossy band with the plate's recess, the painted frames with the reflectors in them, the lip under it"""
    T = S.TAIL
    flush = fk.sunk(T, 0.0045)
    lay = lambda xy, step=0.008, body=flush: body.seen(*np.array(sk.resample(np.asarray(xy, float), step)).T, 'z', -1, far=2.9)
    e = raw(0.0030, 0.0220)
    v = L['valance']
    up = pk.snap(flush, mk.fair(v[v[:, 0] < 0.838] + [0, 0.0025, 0], 0.04))
    up[0, 0] = 0.0
    r = np.array(RECESS)
    top, side_, bot = lay(r[:2]), lay(r[1:6]), lay(r[5:][::-1])
    low = lay([(0.0, 0.2560), (0.2500, 0.2540), (0.5000, 0.2480), (0.7200, 0.2400), (0.8100, 0.2440)])
    end = lay([(0.8100, 0.2440), (0.8380, 0.3200)])
    top[0, 0] = bot[0, 0] = low[0, 0] = 0.0
    hole = lay(np.vstack([FRAME[:17], [(0.3370, 0.2640), (0.3150, 0.2640), (0.3150, 0.2780)]]), 0.006)[:-1]
    loop = mk.ring((mk.middle(up[0], top[0], flush, -1), CUT), (up, raw(0.0)), (end, raw(0.0)), (low, raw(0.0)), (mk.middle(low[0], bot[0], flush, -1), CUT), (bot, e), (side_, e), (top, e), near=0.004)
    put(soup, 'gloss_black', pk.panel(flush, T, loop, [fk.loop_of(hole, e)]), 'rear')
    # the plate's recess: walls, floor
    q = np.vstack([top, side_[1:], bot[::-1][1:]])
    n = np.array([0, 0, -1.0])
    f = q * [0.94, 1, 0] + [0, 0, 1.0] * np.interp(q[:, 1], (0.31, 0.52), (-2.4180, -2.4100))[:, None]
    f = f + (np.array([0, 0.415, 0]) - f * [0, 1, 0]) * 0.06
    put(soup, 'gloss_black', K.into(pk.loft(np.array([q + [0, 0, 0.0100], f]), False, deg=50), np.array([0, 0.41, -2.50])), 'rear')
    put(soup, 'satin_black', fk.facing(pk.polygon(np.vstack([f, [[0, 0.415, f[0, 2]]]])), n), 'rear')
    K.plate(soup, (0.0, 0.4180, -2.4440), -1, 6.0, bracket=0.018)
    for x in (0.0600,):                                                    # the plate's lamps under the recess' upper edge
        K.box(soup, 'c_plastic', (x, 0.5130, -2.4550), (0.0420, 0.0080, 0.0200), 0.002, group='rear', both=True)
    # the painted frame, its face falling inwards, and the dark floor in it
    proud = fk.sunk(T, -0.0010)
    o = lay(fk.dense(sk.rounded(FRAME, 0.0050, 3), 0.006), 0.006, proud)
    K.skinned(soup, pk.panel(proud, T, fk.loop_of(o[~np.isnan(o).any(1)], raw(0.0050, 0.0200)), h=0.05), 'rear_frames')
    inner = np.vstack([FRAME[17:], [(0.5000, 0.2600), (0.6560, 0.2600)]])
    inner = lay(inner + unit(inner - [0.500, 0.330]) * 0.0050, 0.008)[:-1] + [0, 0, 0.0120]
    c = inner.mean(0)
    far = c + (inner - c) * [0.95, 0.95, 1.0] + [0, 0.004, 0.0260]
    put(soup, 'satin_black', K.into(pk.loft(np.array([inner, far]), True, deg=50), c + [0, 0, -0.05]), 'rear')
    put(soup, 'satin_black', fk.facing(pk.polygon(far), n), 'rear')
    # the reflector: a red strip in its own dark frame on that floor
    a, b = np.array([0.3930, 0.3650]), np.array([0.6410, 0.3440])
    x = np.linspace(0, 1, 14)
    m = a + (b - a) * x[:, None]
    k = np.linalg.lstsq(np.c_[far[:, :2], np.ones(len(far))], far[:, 2], rcond=None)[0]        # (the floor is nearly plane)
    z = np.c_[m, np.ones(len(m))] @ k - 0.0030
    h = 0.0115 * np.minimum(1, 0.35 + 6 * np.minimum(x, 1 - x))
    strip = lambda k, d: np.array([np.stack([m[:, 0], m[:, 1] + h * k * t, z - d * c_], 1) for t, c_ in ((-1.0, 0.0), (-0.92, 1.0), (0.92, 1.0), (1.0, 0.0))])
    put(soup, 'lens_seal', fk.facing(pk.loft(strip(1.28, 0.0040), False, deg=40), n), 'rear')
    put(soup, 'reflector', fk.facing(pk.loft(strip(1.0, 0.0065), False, deg=40), n), 'rear')


def lip(soup, L):
    """the dull black edge under the valance, round the corner to the wheel"""
    x = np.linspace(0, 0.7900, 27)
    a = S.TAIL.seen(x, np.interp(x, (0, 0.5, 0.79), (0.2560, 0.2480, 0.2430)), 'z', -1, far=2.9)
    a[0, 0] = 0.0
    q = L['valance_side']
    q = q[q[:, 2] > -2.1700]
    path = mk.fair(np.vstack([a, q - [0, 0.0030, 0]]), 0.09, step=0.022)
    path[0, 0] = 0.0
    n = F.outwards(path)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    low = np.interp(s, (0, 0.55, 0.85, s[-1]), (0.2080, 0.2040, 0.2020, 0.1980))
    out = np.interp(s, (0, 0.70, 0.95, s[-1]), (0.0100, 0.0090, 0.0010, -0.0010))
    rows = []
    for p, m, y, d in zip(path, n, low, out):
        h = p[1] - y
        f = lambda e, v: p + m * e + UP * v
        rows.append([f(-0.0400, 0.0040), f(-0.0060, 0.0020), f(d * 0.6, 0.0004), f(d, -0.0040), f(d - 0.0040, -h + 0.0080), f(d - 0.0100, -h), f(-0.0800, -h - 0.0010), f(-0.1800, -h + 0.0060)])
    put(soup, 'satin_black', K.out_of(pk.loft(np.array(rows), False, deg=42)), 'rear')


def outlet(soup, L):
    """the upright outlets behind the rear wheels: a glossy funnel with a grained plate in it"""
    o = sk.resample(np.vstack([L['vent_r'], L['vent_r'][:1]]), 0.010)[:-1]
    o = o - B.normal(o) * 0.0200
    c = o.mean(0)
    far = c + (o - c) * 0.90 + [-0.030, 0.0, 0.0500]
    put(soup, 'gloss_black', K.into(pk.loft(np.array([o, far]), True, deg=50), c), 'rear')
    put(soup, 'c_plastic', fk.facing(pk.polygon(far), (0.6, 0, -1)), 'rear')


def marks(soup, L):
    """the model's name on the boot, the parking sensors, the towing eye's cover"""
    import bpy  # noqa: F401 (the letters come from Blender's own font)
    c = B.seen(np.array([0.4300]), np.array([0.6980]), 'z', -1, far=2.9)[0]
    n = unit(B.normal(c[None])[0])
    c, n = c * [-1, 1, 1], n * [-1, 1, 1]                                   # (on the car's right)
    ex = unit(np.array([-1.0, 0, 0]) - n * (n @ np.array([-1.0, 0, 0])))
    ey = np.cross(n, ex)
    cap = 0.0230 / 0.355                                                    # (fitkit.letters: capitals come out 0.355 of `height`, hung from its upper edge)
    up = 0.5 * (cap - 0.0230)
    at = lambda u0: (lambda u, v, h: c + (np.asarray(u, float)[..., None] + u0) * ex + (np.asarray(v, float)[..., None] + up) * ey + np.asarray(h, float)[..., None] * n)
    put(soup, 'badge', fk.letters('SU7', cap, at(-0.0420), -0.001, 0.0022, spacing=1.06), 'badge', both=False)
    put(soup, 'badge_red', fk.letters('Max', cap, at(0.0330), -0.001, 0.0022, spacing=1.04), 'badge', both=False)


STROKES = {                                                                # own strokes, one height for every letter: (advance, lines)
    'x': (0.75, [[(0.0, -0.5), (0.66, 0.5)], [(0.0, 0.5), (0.66, -0.5)]]),
    'i': (0.30, [[(0.05, -0.5), (0.05, 0.5)]]),
    'a': (0.88, ['o', [(0.68, -0.5), (0.68, 0.5)]]),
    'o': (0.85, ['o']),
    'm': (1.20, [[(0.0, -0.5), (0.0, 0.28), (0.07, 0.43), (0.20, 0.5), (0.84, 0.5), (0.97, 0.43), (1.04, 0.28), (1.04, -0.5)], [(0.52, 0.5), (0.52, -0.5)]]),
}


def lettering(soup, L):
    """the maker's name across the field under the tail's edge: raised strokes, 34 mm high, spaced wide"""
    from su7_panels import tail_sheet
    W, h, y0, gap, half = tail_sheet(L, 'boot'), 0.0340, 0.8960, 1.05, 0.0030
    ring_ = [(0.34 + 0.34 * np.cos(t), 0.5 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 25)]
    word = 'xiaomi'
    u = -0.5 * h * (sum(STROKES[c][0] + gap for c in word) - gap)
    for c in word:
        for line in STROKES[c][1]:
            closed = line == 'o'
            q = np.array(ring_ if closed else line, float) * h * (1 - 2 * half / h if closed else 1.0)
            if closed:
                q = q[:-1]
            q += [u + (half if closed else 0.0), 0.0]
            d = np.roll(q, -1, 0) - q if closed else np.vstack([np.diff(q, axis=0), q[-1:] - q[-2:-1]])
            d /= np.linalg.norm(d, axis=1)[:, None]
            e = np.roll(d, 1, 0) if closed else np.vstack([d[:1], d[:-1]])
            t = d + e
            t /= np.linalg.norm(t, axis=1)[:, None]
            n = np.stack([-t[:, 1], t[:, 0]], 1) * (half / np.maximum(0.6, (t * d).sum(1)))[:, None]
            rows = []
            for side_, up in ((1, -0.0010), (1, 0.0016), (0.72, 0.0022), (-0.72, 0.0022), (-1, 0.0016), (-1, -0.0010)):
                v = q + n * side_
                P = W.seen(-v[:, 0], y0 + v[:, 1], 'z', -1, far=2.9)
                rows.append(P + W.normal(P) * up)
            rows = np.array(rows)
            if closed:
                rows = np.concatenate([rows, rows[:, :1]], 1)
            put(soup, 'chrome', fk.calm(fk.facing(pk.loft(rows, False, deg=50), (0, 0.1, -1)), W), 'badge', both=False)
        u += (STROKES[c][0] + gap) * h


def sensors(soup, L):
    for x, y in ((0.2600, 0.6000), (0.6450, 0.6050)):
        q, *_ = fk.disc(B, F.behind([(x, y)])[0], 0.0095, 26)
        part, uv = fk.shade_ring(B, q, w=0.0050, lift=0.0007, step=0.004, k=0.8)
        put(soup, 'paint', part, 'bumper', uv=uv)


PARTS = {f.__name__: f for f in (tail_lamp, valance, lip, outlet, sensors, lettering, marks)}
