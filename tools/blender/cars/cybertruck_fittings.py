"""
What the Cybertruck carries on its steel: light bar, head lamps, bumpers, flares, sills, glass, the bed's cover, tail lamps,
mirrors, the one wiper. Nearly all of it is faceted: blocks and strips with bevels of 5 to 8 mm that catch the light (thinner
ones would sparkle), every facet with its own flat normal.
"""
import math

import numpy as np

import cybertruck_panels as P
import cybertruck_surface as S
import fitkit as fk
import panelkit as pk
import skinkit as K
from cybertruck_surface import PLANE, SW, meet
from panelkit import unit
from skinkit import box, put

UP = np.array([0.0, 1, 0])
SCREEN, ROOF = S.Planes('screen'), S.Planes('roof')


# ---------------------------------------------------------------------------------------------------- flat things

def inset(q, w, n=None):
    """a flat closed polygon drawn in by w (one width, or one per side: side i runs from corner i to the next)"""
    q = np.asarray(q, float)
    w = np.broadcast_to(np.asarray(w, float), (len(q),))
    if n is None:
        n = unit(np.cross(q - q.mean(0), np.roll(q, -1, 0) - q.mean(0)).sum(0)[None])[0]
    d = unit(np.roll(q, -1, 0) - q)
    m = np.cross(n, d)                                                      # inwards for a polygon that runs round n
    out = []
    for i in range(len(q)):
        a, b = m[i - 1], m[i]
        A = np.array([a, b, n])
        if abs(np.linalg.det(A)) < 1e-4:                                    # two sides in one line
            out.append(q[i] + b * w[i])
        else:
            out.append(q[i] + np.linalg.solve(A, np.array([w[i - 1], w[i], 0.0])))
    return np.array(out)


def clip(q, axis, lo, hi):
    """the part of a flat polygon between two values of a coordinate"""
    for v, s in ((lo, 1), (hi, -1)):
        out = []
        for a, b in zip(q, np.roll(q, -1, 0)):
            fa, fb = s * (a[axis] - v), s * (b[axis] - v)
            if fa >= 0:
                out.append(a)
            if fa * fb < 0:
                out.append(a + (b - a) * fa / (fa - fb))
        q = np.array(out)
    keep = np.linalg.norm(q - np.roll(q, 1, 0), axis=1) > 1e-6
    return q[keep]


def flat(soup, mat, q, look, lift=0.0, group='body', **k):
    """a flat polygon that looks towards `look`, moved by lift along its normal"""
    p = fk.facing(pk.polygon(np.asarray(q, float)), look)
    n = p[1][0]
    put(soup, mat, (p[0] + n * lift, p[1], p[2]), group, **k)


def ribbon(soup, mat, a, b, look, group='body', deg=25, **k):
    """a strip between two lines with equal counts of points"""
    put(soup, mat, fk.facing(pk.loft(np.array([a, b]), False, deg=deg), look), group, **k)


def round_band(soup, mat, q, w0, w1, look, lift=0.0, group='seals', **k):
    """the band between two insets of a closed flat polygon"""
    a, b = inset(q, w0), inset(q, w1)
    r = np.array([np.vstack([a, a[:1]]), np.vstack([b, b[:1]])])
    p = fk.facing(pk.loft(r, False, deg=25), look)
    n = unit(p[1].mean(0)[None])[0]
    put(soup, mat, (p[0] + n * lift, p[1], p[2]), group, **k)


def block(plan, y0, y1, r=0.0065, foot=0.0, mat='clad', caps=(True, True)):
    """a block of plastic over a plan (x, z), its upper and lower edges bevelled; foot: how much its lower end is drawn in"""
    q = np.asarray(plan, float)
    q3 = np.stack([q[:, 0], 0 * q[:, 0], q[:, 1]], 1)
    if np.cross(q3 - q3.mean(0), np.roll(q3, -1, 0) - q3.mean(0)).sum(0)[1] < 0:
        q3 = q3[::-1]
    at = lambda w, y: inset(q3, w, UP) + [0, y, 0]
    rows = [at(r + foot, y0), at(foot, y0 + r), at(0, y1 - r), at(r, y1)] if not foot else [at(foot, y0), at(0, y0 + foot * 1.0), at(0, y1 - r), at(r, y1)]
    return K.out_of(pk.loft(np.array(rows), True, caps, deg=20))


def track(pts, step=None):
    """the corners of a plan line (x, z) as a line in space"""
    p = np.asarray(pts, float)
    return np.stack([p[:, 0], 0 * p[:, 0], p[:, 1]], 1)


def outwards(q, w):
    """a plan line moved out of the car by w (mitred; its first point lies in the car's middle)"""
    p = np.asarray(q, float)
    d = unit(np.diff(p, axis=0))
    n = np.stack([-d[:, 1], d[:, 0]], 1)
    if n[0] @ [0, np.sign(p[0, 1])] < 0:
        n = -n
    m = np.vstack([n[:1], unit(n[:-1] + n[1:]), n[-1:]])
    k = np.concatenate([[1.0], 1 / (unit(n[:-1] + n[1:]) * n[:-1]).sum(1), [1.0]])
    return p + m * (w * k)[:, None]


def rows_of(plan, prof):
    """a profile [(y, out), …] led round a plan line"""
    r = []
    for y, w in prof:
        q = outwards(plan, w)
        r.append(np.stack([q[:, 0], np.full(len(q), y), q[:, 1]], 1))
    return np.array(r)


# ---------------------------------------------------------------------------------------------------- the front

BAR_LOW, BAR_UP = [(0, 0.9560, 2.5470), (0.6600, 0.9560, 2.5470), (1.0125, 1.0210, 2.3700)], [(0, 0.9890, 2.5400), (0.6590, 0.9890, 2.5400), (1.0125, 1.0535, 2.3630)]
NOSE = [(0, 2.5710), (0.6600, 2.5710), (1.0140, 2.3980)]                    # the face's foot in plan
BUMPER = [(0, 2.6325), (0.6550, 2.6325), (1.0253, 2.4515), (1.0253, 2.3000)]


def light_bar(soup, L):
    """the milky strip from side to side between bonnet and face, the dark joint under it"""
    a, b = np.array(BAR_LOW), np.array(BAR_UP)
    fine = lambda q: np.vstack([np.linspace(q[0], q[1], 7), np.linspace(q[1], q[2], 5)[1:]])
    a, b = fine(a), fine(b)
    n = np.array([PLANE['face'][0]] * 7 + [PLANE['corner'][0]] * 4)
    n[6] = unit((PLANE['face'][0] + PLANE['corner'][0])[None])[0]
    t = (0.0, 0.10, 0.30, 0.55, 0.80, 0.93, 1.0)
    h = (-0.0060, 0.0005, 0.0030, 0.0036, 0.0026, 0.0002, -0.0060)
    rows = np.array([a + (b - a) * u + n * v for u, v in zip(t, h)])
    p = fk.facing(pk.loft(rows, False, deg=60), (0.2, 0.1, 1))
    s = np.linspace(0, 1, 11)
    uv = np.array([np.stack([0.25 + 0.23 * s, np.full(11, u)], 1) for u in t]).reshape(-1, 2)
    uv = uv[[int(np.argmin(((rows.reshape(-1, 3) - q) ** 2).sum(1))) for q in p[0]]]
    put(soup, 'headlight', p, 'lamps', uv=uv)
    # the joint to the steel under it and the black back behind both
    low = a + [0, -0.0125, 0.0010]
    ribbon(soup, 'u_seal', a - n * 0.0050, low - n * 0.0060, (0.2, 0, 1), 'seals')
    ribbon(soup, 'u_seal', b - n * 0.0050 + [0, 0.0060, 0], b - n * 0.0200 + [0, 0.0040, 0], (0, 1, 0.5), 'seals')


def head_lamps(soup, L):
    """in the slot under the face: a clear strip with its ribs, the lit cells near the middle, the amber end at the corner"""
    face = lambda y, out, x0=0.0, x1=1.0120: _strip(y, out, x0, x1)
    # the slot itself
    put(soup, 'u_seal', fk.facing(pk.loft(np.array([face(0.6400, -0.0020), face(0.6370, -0.0420), face(0.5990, -0.0420)]), False, deg=30), (0.2, 0, 1)), 'front')
    # behind the clear strip: a bright floor in steps, ribs across it
    ribbon(soup, 'lamp_silver', face(0.6330, -0.0230, 0.4000, 1.0000), face(0.6230, -0.0130, 0.4000, 1.0000), (0.2, 1, 1), 'lamps')
    ribbon(soup, 'lamp_black', face(0.6100, -0.0130, 0.4000, 1.0000), face(0.6230, -0.0130, 0.4000, 1.0000), (0.2, 0, 1), 'lamps')
    for x in np.r_[np.arange(0.4000, 0.6500, 0.0530), np.arange(0.6900, 0.9900, 0.0440)]:
        q = _strip(0.6220, -0.0115, x, x + 0.0040)
        c = q.mean(0)
        box(soup, 'lamp_black', c, (0.0045, 0.0260, 0.0100), 0.001, turn=_facing(x), group='lamps', both=True)
    a, b = _strip(0.6098, -0.0105, 0.4305, 0.6415), _strip(0.6212, -0.0105, 0.4305, 0.6415)
    p = fk.facing(pk.loft(np.array([a, b]), False, deg=30), (0, 0, 1))
    uv = np.stack([0.5 + 0.5 * (p[0][:, 0] - 0.4305) / 0.2110, (p[0][:, 1] - 0.6098) / 0.0114], 1)
    put(soup, 'headlight', p, 'lamps', uv=uv)
    ribbon(soup, 'lamp_cover', _strip(0.6075, -0.0030, 0.3960, 0.9880), _strip(0.6365, -0.0035, 0.3960, 0.9880), (0.2, 0, 1), 'lamps')
    # the amber corner: it looks forwards and to the side
    e = meet('side', 'corner', y=0.6220)
    d, s = unit((_strip(0.6220, 0, 0.9900, 1.0) [0] - e)[None])[0], np.array([0, 0, -1.0])
    q = np.array([e + d * 0.0220, e, e + s * 0.0330])
    out = np.array([PLANE['corner'][0], unit((PLANE['corner'][0] + [1, 0, 0])[None])[0], [1.0, 0, 0]])
    put(soup, 'indicator', fk.facing(pk.loft(np.array([q + out * -0.0020 + UP * v for v in (-0.0140, 0.0130)]), False, deg=30), (1, 0, 1)), 'lamps')


def _strip(y, out, x0, x1):
    """a level line on the face's planes from x0 to x1, its kink kept"""
    xs = [x for x in (0.6600,) if x0 < x < x1]
    r = []
    for x in [x0, *xs, x1]:
        k = 'face' if x <= 0.6600 else 'corner'
        n = PLANE[k][0] if x != 0.6600 else unit((PLANE['face'][0] + PLANE['corner'][0])[None])[0]
        r.append(meet(k, x=x, y=y) + n * out)
    return np.array(r)


def _facing(x):
    """turned about the upright axis as the face is at x"""
    if x < 0.66:
        return None
    a = math.atan2(PLANE['corner'][0][0], PLANE['corner'][0][2])
    return pk.rot((0, 1, 0), math.degrees(a))


def front_bumper(soup, L):
    """textured plastic: a broad facet round the nose, a chamfer under it, deflectors ahead of the wheels, the low intake with its slats"""
    r = 0.0070
    whole = np.array(BUMPER)
    put(soup, 'clad', fk.facing(pk.loft(rows_of(whole, [(0.6040, -0.0900), (0.6062, -r), (0.6062 - r, 0.0)]), False, deg=20), (0.1, 1, 0.4)), 'front')
    put(soup, 'clad', fk.facing(pk.loft(rows_of(whole[1:], [(0.6062 - r, 0.0), (0.4000, 0.0)]), False, deg=20), (0.5, 0, 1)), 'front')
    z = whole[0, 1]
    hole = [(0.5650, 0.5100), (0.5200, 0.4080)]
    flat(soup, 'clad', [(0, 0.6062 - r, z), (0.6550, 0.6062 - r, z), (0.6550, 0.4000, z), (0, 0.4000, z), (0, hole[1][1], z), (*hole[1], z), (*hole[0], z), (0, hole[0][1], z)], (0, 0, 1), group='front')
    put(soup, 'clad', fk.facing(pk.loft(rows_of(whole, [(0.4000, 0.0), (0.3130, -0.1060), (0.3070, -0.1600)]), False, deg=20), (0.1, -1, 0.6)), 'front')
    # the intake: bevel, dark walls, back, slats, uprights, towing eyes, the camera over it
    o = np.array([(0, hole[0][1], z), (*hole[0], z), (*hole[1], z), (0, hole[1][1], z)])
    i1 = o + np.array([[0, -0.006, -0.008], [-0.007, -0.006, -0.008], [-0.005, 0.005, -0.008], [0, 0.005, -0.008]])
    i2 = i1 + [0, 0, -0.0620]
    c = np.array([0, 0.46, z + 0.2])
    put(soup, 'clad', K.into(pk.loft(np.array([o, i1]), False, deg=20), c), 'front')
    put(soup, 'satin_black', K.into(pk.loft(np.array([i1, i2]), False, deg=20), c), 'front')
    flat(soup, 'u_seal', i2, (0, 0, 1), group='front')
    wide = lambda y: 0.5110 + (y - 0.4080) / 0.1020 * 0.0440
    for y in np.linspace(0.4270, 0.4900, 4):
        box(soup, 'satin_black', (0, y, z - 0.0300), (2 * wide(y), 0.0080, 0.0260), 0.0020, group='front')
    for x in (0.0, 0.1450, 0.2900, 0.4300):
        box(soup, 'satin_black', (x, 0.4590, z - 0.0360), (0.0080, 0.0960, 0.0240), 0.0020, group='front', both=x > 0)
    box(soup, 'clad', (0.4850, 0.4560, z - 0.0180), (0.0700, 0.0200, 0.0240), 0.0050, group='front', both=True)
    box(soup, 'satin_black', (0, 0.5160, z + 0.0010), (0.0340, 0.0200, 0.0080), 0.0030, group='front')
    # the deflectors: the corner's facet goes on downwards and is cut off slantwise towards the middle
    a, b, e = whole[1], whole[2], whole[3]
    d = (b - a) / np.linalg.norm(b - a)
    p = lambda s, y: np.array([*(a + d * s), y])[[0, 2, 1]]
    long = np.linalg.norm(b - a)
    q = np.array([p(0.0500, 0.4000), p(long, 0.4000), p(long, 0.2620), p(long - 0.1050, 0.2560)])
    n = unit(np.array([[-d[1], 0, d[0]]]))[0]
    n = n if n[2] > 0 else -n
    put(soup, 'clad', pk.slab(q, -n * 0.0400, 0.0050, 1, back=True, deg=20), 'front')
    s = np.array([(b[0], 0.4000, b[1]), (b[0], 0.4000, 2.3500), (b[0], 0.3000, 2.3650), (b[0], 0.2620, 2.4050), (b[0], 0.2620, b[1])])
    put(soup, 'clad', pk.slab(s, np.array([-0.0400, 0, 0]), 0.0040, 1, back=True, deg=20), 'front')
    K.plate(soup, (0, 0.5150, z + 0.0100), 1, 0.0)


# ---------------------------------------------------------------------------------------------------- flares and sills

def flares(soup, L):
    """
    the angular bands round the wheels: they stand 12 mm out of the steel, a chamfer, a broad flat face, a rolled edge, the wall into the
    wheel house (a chamfer from the steel itself lay half in the shoulder's shade: steps of the shadow map on 23 mm)
    """
    sect = [(-0.0010, -0.0030), (0.0, 0.0120), (0.0230, 0.0212), (0.0640, 0.0225), (0.0710, 0.0170), (0.0730, -0.1300)]
    for name, out in (('front', P.ARCH_F), ('rear', P.ARCH_R)):
        o = list(out)
        if name == 'front':                                                 # down to the bumper's top
            (z0, y0), (z1, y1) = o[0], o[1]
            o[0] = (z0 + (z1 - z0) * (0.6000 - y0) / (y1 - y0), 0.6000)
        else:
            (z0, y0), (z1, y1) = o[-1], o[-2]
            o[-1] = (z0 + (z1 - z0) * (0.6280 - y0) / (y1 - y0), 0.6280)
        line = np.array(o)
        rows = []
        for w, h in sect:
            q = P.inside(line, w)
            base = np.minimum(SW, P.SIDE.seen(q[:, 0], np.maximum(q[:, 1], 0.35), 'x', 1)[:, 0]) if -0.05 < h < 0.004 else np.full(len(q), SW)
            rows.append(np.stack([base + h, q[:, 1], q[:, 0]], 1))
        rows = np.array(rows)
        c = np.array([SW - 0.05, 0.42, 1.8175 if name == 'front' else -1.8175])
        for k in range(len(sect) - 1):
            m = 0.5 * (sect[k][0] + sect[k + 1][0])
            look = [None, (1.0, 0.6, 0), (1, 0.1, 0), (1, -0.6, 0), None][k]
            part = pk.loft(rows[k:k + 2], False, deg=20)
            put(soup, 'clad', _turned(part, c, out=k < 3), 'flares')
        # the ends of the legs
        for j in (0, -1):
            q = rows[:, j]
            flat(soup, 'clad', q, (0, -1, 0), group='flares')


def _turned(part, c, out=True):
    """every triangle looks away from the wheel's middle (or towards it)"""
    p, n, t = part[:3]
    f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    m = p[t].mean(1) - c
    w = np.einsum('ij,ij->i', f, m + np.array([0.25, 0, 0]) * (1 if out else -1))
    flip = w < 0 if out else w > 0
    keep = [k for k in range(len(t))]
    q, a, b = [], [], []
    for k in keep:
        i = t[k][::-1] if flip[k] else t[k]
        g = unit((f[k] * (-1 if flip[k] else 1))[None])[0]
        b.append([len(q), len(q) + 1, len(q) + 2])
        for v in i:
            q.append(p[v]); a.append(g)
    return np.array(q), np.array(a), np.array(b)


def sills(soup, L):
    """the black board under the doors: a ledge, a face that turns out to the flares' feet at both ends; the deflector it ends in, ahead of the rear wheel"""
    z = np.array([1.2850, 1.0700, 0.0, -0.9300, -1.1510, -1.2620])
    foot = np.array([P.SIDE.seen(v, S.Y_LOW, 'x', 1)[0] for v in z])
    face = np.array([SW + 0.0270, foot[1] + 0.0120, foot[2] + 0.0120, foot[3] + 0.0120, 0, SW + 0.0270])
    face[4] = np.interp(z[4], [z[5], z[3]], [face[5], face[3]])
    at = lambda k, dx, y: np.array([face[k] + dx, y, z[k]])
    low = [0.2470] * 5 + [0.1640]                                            # the last fold runs down to the deflector's corner
    rows = np.array([[np.array([foot[k] - 0.0400, 0.4400, z[k]]), np.array([foot[k] - 0.0300, 0.3640, z[k]]), at(k, -0.0040, 0.3570), at(k, 0.0, 0.3530), at(k, -0.0120, low[k] + 0.0050)] for k in range(6)]).transpose(1, 0, 2)
    put(soup, 'clad', fk.facing(pk.loft(rows, False, deg=3), (1, 0, 0)), 'sills')
    under = np.array([[at(k, -0.0120, 0.2520), at(k, -0.0180, 0.2465), at(k, -0.1000, 0.2440)] for k in range(5)]).transpose(1, 0, 2)
    put(soup, 'clad', K.out_of(pk.loft(under, False, deg=20)), 'sills')
    a, b = at(4, -0.0120, 0.2520), at(5, -0.0120, 0.1690)                   # the deflector: a plate across the road ahead of the tyre, deep outside, shallow inside
    q = np.array([a, b, (0.7600, 0.2320, -1.2150), (0.7600, 0.2440, -1.1700)])
    put(soup, 'clad', pk.slab(q, np.array([0, 0.0060, -0.0120]), 0.0, 1, back=True, deg=20), 'sills')
    end = np.array([at(5, -0.0010, 0.3530), at(5, -0.0120, 0.1690), (0.9000, 0.2100, z[5]), (0.9000, 0.3640, z[5])])
    flat(soup, 'clad', end, (0, 0, -1), group='sills')
    end = np.array([at(0, 0.0, 0.3530), at(0, -0.0120, 0.2520), (0.9000, 0.2440, z[0]), (0.9000, 0.3640, z[0])])
    flat(soup, 'clad', end, (0, 0, 1), group='sills')


# ---------------------------------------------------------------------------------------------------- glass

def windows(soup, L):
    """flush panes in one dark opening: the fixed corner, the doors' windows, the pillar's glossy cover (on the rear door), a dark end piece"""
    z = lambda a, b, n: np.linspace(a, b, n)
    low = [S.on_upper(S.sill(S.Z_END), S.Z_END), S.on_upper(S.sill(S.Z_TIP), S.Z_TIP)]
    top = [S.on_upper(S.head(S.Z_PEAK), S.Z_PEAK), S.on_upper(S.head(S.Z_END - 0.0130), S.Z_END - 0.0130)]
    O = np.array(low + top)
    out = PLANE['upper'][0]
    if np.cross(O - O.mean(0), np.roll(O, -1, 0) - O.mean(0)).sum(0) @ out < 0:
        O = O[::-1]
    round_band(soup, 'rubber_seal', O, -0.0020, 0.0110, out, -0.0010)
    I = inset(O, 0.0100)
    for a, b, mat, low_ in ((1.1810, 9.0, 'glass', 0.0032), (1.1580, 1.1840, 'gloss_black', 0.0026), (0.1000, 1.1580, 'glass', 0.0032), (-0.0450, 0.0830, 'gloss_black', 0.0022),
                            (-0.8180, -0.0480, 'glass', 0.0032), (-9.0, -0.8210, 'gloss_black', 0.0022)):
        flat(soup, mat, clip(I, 2, a, b), out, -low_, 'glass')
    # the black edges printed on the doors' panes
    for a, b in ((0.1000, 0.1200), (1.1400, 1.1580), (-0.0650, -0.0480), (-0.8180, -0.8000), (0.0800, 0.1030)):
        flat(soup, 'frit', clip(I, 2, a, b), out, -0.0075, 'glass')
    for a, b in ((1.1560, 1.1880), (0.0700, 0.1060), (-0.0580, -0.0360), (-0.8330, -0.8060)):   # the seals behind the joints between them
        flat(soup, 'u_seal', clip(I, 2, a, b), out, -0.0110, 'seals')


def screens(soup, L):
    """the windscreen, one slope with the bonnet; the dark roof pane; the joints between them; the cowl's black corner under the wiper"""
    e = lambda k, z, w: meet('upper', k, z=z) - [w, 0, 0]
    zb, zt = S.Z_BASE - 0.0040, S.Z_PEAK + 0.0040
    q = np.array([e('screen', zb, 0.0060), e('screen', zt, 0.0060)])
    M = np.array([-1.0, 1, 1])
    W = np.array([q[0] * M, q[0], q[1], q[1] * M])
    n = PLANE['screen'][0]
    if np.cross(W - W.mean(0), np.roll(W, -1, 0) - W.mean(0)).sum(0) @ n < 0:
        W = W[::-1]
    flat(soup, 'glass', W, n, -0.0026, 'glass', both=False)
    side = lambda a, b: np.linalg.norm(a - b) < 2.5 and abs(a[2] - b[2]) > 0.5
    k = [0.0420 if side(a, b) else 0.0650 if max(a[2], b[2]) > 1.0 else 0.0900 for a, b in zip(W, np.roll(W, -1, 0))]
    round_band(soup, 'frit', W, 0.0010, k, n, -0.0072, 'glass', both=False)
    # the cameras' field under the upper edge
    at = lambda x, z: meet('screen', x=x, z=z)
    flat(soup, 'frit', np.array([at(-0.1500, zt + 0.05), at(0.1500, zt + 0.05), at(0.1000, zt + 0.2100), at(-0.1000, zt + 0.2100)]), n, -0.0073, 'glass', both=False)
    r = np.array([e('roof', S.Z_PEAK - 0.0040, 0.0060), e('roof', -1.0290, 0.0060)])
    R = np.array([r[0] * M, r[0], r[1], r[1] * M])
    flat(soup, 'gloss_black', R, PLANE['roof'][0], -0.0026, 'roof', both=False)
    ribbon(soup, 'rubber_seal', np.array([W[np.argmin(W[:, 2] - W[:, 0] * 1e-3)] * [-1, 1, 1], W[np.argmin(W[:, 2] - W[:, 0] * 1e-3)]]) + [0, -0.0034, 0.0], np.array([R[0], R[1]]) + [0, -0.0034, 0.0], (0, 1, 0), 'seals', both=False)
    # the joint to the bonnet
    a = np.array([meet('hood', x=x, z=S.Z_BASE + 0.0080) for x in (-0.9560, 0.9560)])
    b = np.array([meet('screen', x=x, z=zb - 0.0040) for x in (-0.9540, 0.9540)])
    ribbon(soup, 'u_seal', a - [0, 0.0070, 0], b - [0, 0.0060, 0], (0, 1, 0.3), 'seals', both=False)
    flat(soup, 'satin_black', np.array([at(0.6400, zb - 0.0020), at(0.9500, zb - 0.0020), at(0.9270, 1.6600)]), n, 0.0006, 'cowl', both=False)


def wiper(soup, L):
    """one blade as long as a man's leg, parked along the left pillar; a broad arm in two pieces"""
    n = PLANE['screen'][0]
    at = lambda x, z, h: meet('screen', x=x, z=z) + n * h
    # the spindle, the arm's first piece across to the pillar, the second along it
    c = at(0.7900, 1.8500, 0.0)
    put(soup, 'satin_black', fk.turn([(0.0300, 0.0), (0.0290, 0.0180), (0.0240, 0.0220), (0.0, 0.0230)], c, n, 24, deg=40)[:3], 'wipers', both=False)
    path = np.array([at(0.7900, 1.8500, 0.0300), at(0.8380, 1.7550, 0.0360), at(0.8500, 1.5600, 0.0420)])
    put(soup, 'satin_black', pk.sweep(path, n, [(-0.0230, -0.0080), (0.0230, -0.0080), (0.0230, 0.0030), (0.0160, 0.0090), (-0.0160, 0.0090), (-0.0230, 0.0030)], deg=20, scale=[0.95, 1.0, 0.85]), 'wipers', both=False)
    path = np.array([at(0.8500, 1.5700, 0.0400), at(0.8270, 1.3500, 0.0380), at(0.7930, 1.0300, 0.0300)])
    put(soup, 'satin_black', pk.sweep(path, n, [(-0.0140, -0.0050), (0.0140, -0.0050), (0.0140, 0.0050), (0.0080, 0.0080), (-0.0080, 0.0080), (-0.0140, 0.0050)], deg=20, scale=[1.0, 0.9, 0.7]), 'wipers', both=False)
    path = np.array([at(0.8620, 1.5900, 0.0), at(0.7930, 1.0000, 0.0), at(0.7290, 0.4100, 0.0)])
    put(soup, 'rubber_seal', pk.sweep(path, n, [(-0.0030, 0.0), (0.0030, 0.0), (0.0045, 0.0140), (-0.0045, 0.0140)], deg=20), 'wipers', both=False)
    put(soup, 'satin_black', pk.sweep(path, n, [(-0.0095, 0.0130), (0.0095, 0.0130), (0.0060, 0.0240), (-0.0060, 0.0240)], deg=20, scale=[0.7, 1.0, 0.7]), 'wipers', both=False)


# ---------------------------------------------------------------------------------------------------- the bed's cover and the tail

def bed(soup, L):
    """the roller cover: slats with dark joints between two broad trims, the step to the roof pane, the end strip at the tail"""
    n = PLANE['roof'][0]
    wide = lambda z: meet('upper', 'roof', z=z)[0]
    at = lambda x, z, h=0.0: meet('roof', x=x, z=z) + n * h
    z0, z1, m = -1.0780, -2.9380, 48
    zz = np.linspace(z0, z1, m + 1)
    a = np.array([[at(s * (wide(z) - 0.0740), z, -0.0030) for z in (z0, z1)] for s in (-1, 1)])
    # (one plate; its joints are strips of a slightly darker grey in the same plane: seen along the slope they are thinner than a pixel)
    seam = 0.0044
    for i in range(m):
        p, q = zz[i] - seam / 2, zz[i + 1] + seam / 2
        quad = lambda u, v: np.array([at(-(wide(u) - 0.0740), u, -0.0030), at(wide(u) - 0.0740, u, -0.0030), at(wide(v) - 0.0740, v, -0.0030), at(-(wide(v) - 0.0740), v, -0.0030)])
        flat(soup, 'vault', quad(p, q), n, 0.0, 'bed', both=False)
        flat(soup, 'vault_seam', quad(q, q - seam), n, 0.0, 'bed', both=False)
    # the trims beside it
    z = np.array([-1.0290, -2.0, -2.9640])
    prof = [(0.0040, -0.0050), (0.0050, 0.0010), (0.0110, 0.0050), (0.0660, 0.0062), (0.0750, 0.0010), (0.0760, -0.0060)]
    rows = np.array([[at(wide(v) - w, v, h) for v in z] for w, h in prof])
    put(soup, 'vault_trim', fk.facing(pk.loft(rows, False, deg=20), n), 'bed')
    # the step behind the roof's pane
    x = np.array([-1.0, 1.0])
    rows = np.array([[at(s * (wide(v) - 0.0100), v, h) for s in x] for v, h in ((-1.0310, -0.0060), (-1.0330, 0.0060), (-1.0600, 0.0085), (-1.0760, 0.0060), (-1.0800, -0.0060))])
    put(soup, 'satin_black', fk.facing(pk.loft(rows, False, deg=20), n), 'bed', both=False)
    rows = np.array([[at(s * (wide(v) - 0.0740), v, h) for s in x] for v, h in ((z1 + 0.0010, -0.0060), (z1 - 0.0010, 0.0010), (z1 - 0.0290, 0.0010))])
    put(soup, 'satin_black', fk.facing(pk.loft(rows, False, deg=20), n), 'bed', both=False)


BAND = (1.2262, 1.3505)                                                    # the black band over the tailgate
LINE_Y, LINE_H = 1.3001, 0.0098                                            # the lit line in it
CORNER = (0.8786, 1.0072, 1.2411, 1.3283)


def tail_band(soup, L):
    """the glossy band over the tailgate: the thin lit line across it, the two corner lamps, the joint between them, a camera"""
    t = lambda x, y, h=0.0: meet('tail', x=x, y=y) + PLANE['tail'][0] * h
    back = PLANE['tail'][0]
    end = lambda y: min(meet('side', 'tail', y=y)[0], meet('upper', 'tail', y=y)[0]) - 0.0040
    y0, y1 = BAND
    lo, hi = LINE_Y - LINE_H / 2 - 0.0030, LINE_Y + LINE_H / 2 + 0.0030
    cut = 0.8740
    strip = lambda mat, xa, xb, prof, both, deg=20, **k: put(soup, mat, fk.facing(pk.loft(np.array([[t(xa, y, h), t(min(xb, end(y)), y, h)] for y, h in prof]), False, deg=deg), back + [0, 0.02, 0]), 'tail', both=both, **k)
    strip('gloss_black', -cut + 0.002, cut - 0.002, [(y0 - 0.0020, -0.0140), (y0, 0.0), (lo, 0.0), (lo + 0.0008, -0.0050)], False)
    strip('gloss_black', -cut + 0.002, cut - 0.002, [(hi - 0.0008, -0.0050), (hi, 0.0), (y1 - 0.0080, 0.0), (y1, -0.0080)], False)
    # the line: lit across the middle half, dimmer to the sides (rearOptics.truckBar reads u)
    p = fk.facing(pk.loft(np.array([[t(x, y, -0.0026) for x in np.linspace(cut - 0.002, -cut + 0.002, 9)] for y in (LINE_Y - LINE_H / 2 - 0.0030, LINE_Y + LINE_H / 2 + 0.0030)]), False, deg=30), back)
    put(soup, 'taillight', p, 'tail', both=False, uv=np.stack([(cut - p[0][:, 0]) / (2 * cut) * 0.5, np.clip((p[0][:, 1] - LINE_Y) / (LINE_H + 0.006) + 0.5, 0, 1)], 1))
    # the corners
    xa, xb, ya, yb = CORNER
    strip('gloss_black', cut + 0.002, 9, [(y0 - 0.0020, -0.0140), (y0, 0.0), (ya - 0.0040, 0.0), (ya, -0.0080)], True)
    strip('gloss_black', cut + 0.002, 9, [(yb, -0.0080), (yb + 0.0040, 0.0), (y1 - 0.0080, 0.0), (y1, -0.0080)], True)
    q = lambda x, h: np.array([t(x, ya - 0.0040, h), t(x, yb + 0.0040, h)])
    ribbon(soup, 'gloss_black', q(cut + 0.0020, 0.0), q(xa, -0.0010), back, 'tail')
    ribbon(soup, 'gloss_black', q(xb, -0.0010), np.array([t(end(ya), ya - 0.0040), t(end(yb), yb + 0.0040)]), back, 'tail')
    p = fk.facing(pk.loft(np.array([[t(xb, y, h), t(xa, y, h)] for y, h in ((ya, -0.0075), (0.5 * (ya + yb), -0.0060), (yb, -0.0075))]), False, deg=60), back)
    put(soup, 'taillight', p, 'tail', uv=np.stack([0.5 + 0.5 * (p[0][:, 0] - xa) / (xb - xa), (p[0][:, 1] - ya) / (yb - ya)], 1))
    ribbon(soup, 'lamp_cover', np.array([t(xa, ya, -0.0012), t(xa, yb, -0.0012)]), np.array([t(xb, ya, -0.0012), t(xb, yb, -0.0012)]), back, 'tail')
    # a dark back behind it all, the joints beside the corner pieces, the edge towards the steel, the lid over the band
    ribbon(soup, 'u_seal', np.array([t(-1.0040, y0 - 0.0060, -0.0160), t(1.0040, y0 - 0.0060, -0.0160)]), np.array([t(-0.9900, y1 + 0.0010, -0.0160), t(0.9900, y1 + 0.0010, -0.0160)]), back, 'tail', both=False)
    ribbon(soup, 'u_seal', np.array([t(cut - 0.0040, y0, -0.0050), t(cut - 0.0040, y1, -0.0050)]), np.array([t(cut + 0.0040, y0, -0.0050), t(cut + 0.0040, y1, -0.0050)]), back, 'tail')
    ribbon(soup, 'u_seal', np.array([t(0, y0 - 0.0060, -0.0070), t(0, y0 + 0.0020, -0.0070)]), np.array([t(1.0090, y0 - 0.0060, -0.0070), t(1.0090, y0 + 0.0020, -0.0070)]), back, 'tail')
    roof = PLANE['roof'][0]
    f = lambda x, z: meet('roof', x=x, z=z) - roof * 0.0010
    ribbon(soup, 'gloss_black', np.array([t(-1.0050, y1, -0.0080), t(1.0050, y1, -0.0080)]), np.array([f(-1.0050, -2.9620), f(1.0050, -2.9620)]), roof, 'tail', both=False)
    box(soup, 'satin_black', t(0, y0 + 0.0170, 0.0020), (0.0280, 0.0170, 0.0100), 0.0030, group='tail')


def tail_foot(soup, L):
    """between the tailgate and the bumper: a dark panel, the red reflectors at the corners, and round them on the sides"""
    t = lambda x, y, h=0.0: meet('tail', x=x, y=y) + PLANE['tail'][0] * h
    back = PLANE['tail'][0]
    ribbon(soup, 'satin_black', np.array([t(-1.0060, 0.6300, -0.0110), t(1.0060, 0.6300, -0.0110)]), np.array([t(-1.0060, 0.6990, -0.0110), t(1.0060, 0.6990, -0.0110)]), back, 'tail', both=False)
    q = np.array([(SW - 0.0110, 0.6300, -2.9150), (SW - 0.0110, 0.6300, -2.3900), (SW - 0.0110, 0.6900, -2.3900), (SW - 0.0110, 0.7000, -2.9200)])
    flat(soup, 'satin_black', q, (1, 0, 0), group='tail')
    a, b, y0, y1 = 0.8540, 0.9900, 0.6500, 0.6760
    r = lambda h: np.array([t(a, y0, h), t(b, y0, h), t(b, y1, h), t(a, y1, h)])
    put(soup, 'lens_ruby', pk.slab(r(-0.0020), -back * 0.0120, 0.0030, 1, deg=20), 'tail')
    flat(soup, 'reflector', inset(r(-0.0014), 0.0040), back, 0.0, 'tail')
    q = np.array([(SW - 0.0060, y, z) for y, z in ((0.6630, -2.8070), (0.6630, -2.7210), (0.6910, -2.7210), (0.6910, -2.8070))])
    put(soup, 'lens_ruby', pk.slab(q, np.array([-0.0080, 0, 0]), 0.0030, 1, deg=20), 'tail')
    flat(soup, 'reflector', inset(q + [0.0006, 0, 0], 0.0040), (1, 0, 0), 0.0, 'tail')


REAR_Z, STEP_Z = -3.0259, -2.9360


def rear_bumper(soup, L):
    """two steps with chamfered corners, the plate's place between them over a low sill, a narrower block under it all, the hitch"""
    wing = [(0.3300, STEP_Z), (0.3620, REAR_Z), (0.8720, REAR_Z), (0.9918, REAR_Z + 0.0830), (0.9918, -2.6600), (0.9918, -2.3600), (0.8300, -2.3600), (0.8300, -2.6600), (0.8300, STEP_Z + 0.02), (0.3300, STEP_Z + 0.02)]
    q = block(wing, 0.4799, 0.6317, 0.0070)
    fall = lambda z: 0.1230 * np.clip((z + 2.9400) / 0.5450, 0, 1.07)       # its lower edge comes down towards the wheel
    q[0][:, 1] -= np.where(q[0][:, 1] < 0.55, fall(q[0][:, 2]), 0)
    put(soup, 'clad', q, 'rear')
    put(soup, 'clad', block([(-0.3600, -2.8800), (-0.3600, REAR_Z + 0.0040), (0.3600, REAR_Z + 0.0040), (0.3600, -2.8800)], 0.4799, 0.4960, 0.0060), 'rear', both=False)
    flat(soup, 'satin_black', [(-0.3400, 0.4850, STEP_Z), (0.3400, 0.4850, STEP_Z), (0.3400, 0.6317, STEP_Z), (-0.3400, 0.6317, STEP_Z)], (0, 0, -1), group='rear', both=False)
    ribbon(soup, 'clad', [(-0.3400, 0.6317, STEP_Z), (0.3400, 0.6317, STEP_Z)], [(-0.3400, 0.6330, -2.9000), (0.3400, 0.6330, -2.9000)], (0, 1, 0), 'rear', both=False)
    low = [(-0.7700, -2.8850), (0.7700, -2.8850), (0.8400, -2.8200), (0.8400, -2.4700), (-0.8400, -2.4700), (-0.8400, -2.8200)]
    put(soup, 'clad', block(low, 0.3200, 0.4805, 0.0060, foot=0.0560), 'rear', both=False)
    # two treads on every step
    for z in (-2.9900, -2.9640):
        box(soup, 'satin_black', (0.6150, 0.6317, z), (0.4300, 0.0050, 0.0110), 0.0022, group='rear', both=True)
    # the reversing lamps beside the plate, under the step's edge
    for s in (1, -1):
        c = np.array([s * 0.2480, 0.6137, STEP_Z])
        box(soup, 'u_seal', c + [0, 0, -0.0020], (0.1440, 0.0270, 0.0120), 0.0030, group='tail')
        box(soup, 'reverse', c + [0, 0, -0.0085], (0.1280, 0.0180, 0.0050), 0.0015, group='tail')
    K.plate(soup, (0, 0.5800, STEP_Z - 0.0140), -1, 0.0, screws=True)
    box(soup, 'satin_black', (0, 0.3450, -2.8500), (0.1000, 0.0800, 0.1400), 0.0070, group='rear')
    box(soup, 'u_seal', (0, 0.3450, -2.9200), (0.0640, 0.0500, 0.0040), 0.0010, group='rear')


# ---------------------------------------------------------------------------------------------------- mirrors, joints

def mirrors(soup, L):
    """a wedge on a flat arm: high at the car, low outside, its front edges running together"""
    ring = lambda z, q: np.array([(x, y, z + (y - 1.20) * lean) for x, y in _bevelled(q, 0.0100)])
    lean = 0.0
    R = [ring(0.8130, [(1.0560, 1.2030), (1.2420, 1.2060), (1.2420, 1.2690), (1.0560, 1.3800)]), ring(0.8200, [(1.0500, 1.1970), (1.2480, 1.2000), (1.2480, 1.2750), (1.0500, 1.3880)]),
         ring(0.9000, [(1.0500, 1.1960), (1.2470, 1.1990), (1.2470, 1.2720), (1.0500, 1.3780)]), ring(1.1000, [(1.0600, 1.2020), (1.1960, 1.2060), (1.1960, 1.2260), (1.0640, 1.2800)]),
         ring(1.1200, [(1.0700, 1.2100), (1.1800, 1.2120), (1.1800, 1.2220), (1.0740, 1.2520)])]
    put(soup, 'clad', K.out_of(pk.loft(np.array(R), True, (False, True), deg=20)), 'mirror')
    g = ring(0.8180, [(1.0640, 1.2110), (1.2340, 1.2140), (1.2340, 1.2640), (1.0640, 1.3680)])
    ribbon(soup, 'gloss_black', np.vstack([R[0], R[0][:1]]), np.vstack([g, g[:1]]), (0, 0, -1), 'mirror')
    put(soup, 'mirror_chrome', fk.facing(pk.polygon(g), (0, 0, -1)), 'mirror')
    # the arm: from the door's upper strip to the housing's lower side
    a = np.array([S.on_upper(1.1560, v) + [-0.006, 0, 0] for v in (0.9600, 1.0900)])
    top = np.array([[a[0] + [0, 0.0160, 0], a[1] + [0, 0.0160, 0]], [(1.0400, 1.2020, 0.9500), (1.0400, 1.2020, 1.0850)], [(1.1500, 1.2040, 0.9300), (1.1500, 1.2040, 1.0600)]])
    low = top + [0, -0.0220, 0]
    sect = np.array([[t[0], t[1], l[1], l[0]] for t, l in zip(top, low)])
    put(soup, 'clad', K.out_of(pk.loft(sect, True, (True, True), deg=20)), 'mirror')


def _bevelled(q, r):
    """a polygon with its corners cut off"""
    q = np.asarray(q, float)
    out = []
    for i in range(len(q)):
        a, b, c = q[i - 1], q[i], q[(i + 1) % len(q)]
        u, v = (a - b) / np.linalg.norm(a - b), (c - b) / np.linalg.norm(c - b)
        out += [b + u * r, b + v * r]
    return np.array(out)


def gap_backs(soup, L):
    lines = [(P.SIDE, L[k]) for k in ('door_a', 'door_b', 'door_c')]
    # the two short joints on the upper sheet end at a fold: a strip that ran on there would lie on the bonnet
    lines += [(P.SIDE, L[k][np.argsort(L[k][:, 1])], (0.009, -0.012)) for k in ('seam_f', 'seam_r')]
    # (the joints that lie on a fold need no strip: their sheets' turned-in edges cross)
    K.gap_backs(soup, lines, width=0.0070, arches=(L['arch_f'], L['arch_r']))


PARTS = {f.__name__: f for f in (light_bar, head_lamps, front_bumper, flares, sills, windows, screens, wiper, bed, tail_band, tail_foot, rear_bumper, mirrors, gap_backs)}
