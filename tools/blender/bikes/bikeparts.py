"""Small parts the bikes share (game frame, numpy; the cars' kit does the geometry)."""
import math

import numpy as np

import cast as c
import fitkit as fk
import panelkit as pk
import running as R
import skinkit as K
import surfkit as sk


def some(part, keep):
    """the triangles `keep` of a panel, as a panel"""
    T = part.T[keep]
    u = np.unique(T)
    no = np.full(len(part.P), -1)
    no[u] = np.arange(len(u))
    q = pk.Panel()
    q.P, q.N, q.T, q.d = part.P[u], part.N[u], no[T], part.d[u]
    return q


def split_tones(soup, part, second, name, first_mat='paint', second_mat='livery_silver', mirror=False, both=None):
    """a panel in two colours: a triangle belongs to the second one where second(its middle) says so"""
    both = (not mirror and name not in ('flank', 'scoop', 'exit')) if both is None else both
    s = second(part.P[part.T].mean(1))
    for mat, k in ((first_mat, ~s), (second_mat, s)):
        if k.any():
            q = some(part, k)
            soup.add(mat, q, uv=np.stack([np.ones(len(q.P)), pk.seam_v(q.d)], 1), group=name, mirror=mirror, both=both)
    print('PART', name, len(part.T), 'triangles, normals over 2 deg off on %.1f %%' % (part.over * 100 if hasattr(part, 'over') else 0))


def screw(soup, body, at, r=0.0065, h=0.0022, both=True, mat='bolt', mirror=False, group='screws'):
    """a button-head screw with a socket, on a body at a point"""
    c = np.asarray(at, float)
    n = body.normal(c[None])[0]
    prof = [(0.0, h * 0.35), (r * 0.36, h * 0.35), (r * 0.40, h * 0.95), (r * 0.62, h), (r * 0.90, h * 0.62), (r, 0.0), (r * 1.02, -0.002)]
    part = pk.lathe(prof[::-1], c, n, 16)
    soup.add(mat, part, both=both, mirror=mirror, group=group)


class Tilted:
    """a chart round the axis of a `skins.Round`: (z, angle from the bike's left up · scale) ↔ the ray across"""

    def __init__(self, form, scale=0.16, reach=0.6):
        self.y0, self.tilt, self.s, self.reach = form.y0, form.tilt, scale, reach

    def uv(self, P):
        return np.stack([P[:, 2], np.arctan2(P[:, 1] - self.y0 - self.tilt * P[:, 2], P[:, 0]) * self.s], 1)

    def rays(self, Q):
        a = Q[:, 1] / self.s
        return np.stack([0 * a, self.y0 + self.tilt * Q[:, 0], Q[:, 0]], 1), np.stack([np.cos(a), np.sin(a), 0 * a], 1)


class Ringed:
    """a chart round a wheel's circle (`skins.Torus`): (bearing round the axle · scale, angle about the circle · scale)"""

    def __init__(self, form, along=0.30, across=0.14, reach=0.3):
        self.axle, self.core, self.a, self.b, self.reach = form.axle, form.core, along, across, reach

    def uv(self, P):
        h, l = P[:, 1] - self.axle[0], P[:, 2] - self.axle[1]
        return np.stack([np.arctan2(h, l) * self.a, np.arctan2(np.hypot(h, l) - self.core, P[:, 0]) * self.b], 1)

    def rays(self, Q):
        t, s = Q[:, 0] / self.a, Q[:, 1] / self.b
        up = np.stack([0 * t, np.sin(t), np.cos(t)], 1)
        return np.array([0, self.axle[0], self.axle[1]]) + up * self.core, up * np.sin(s)[:, None] + np.stack([np.cos(s), 0 * s, 0 * s], 1)


# ---- what all three wear alike ----------------------------------------------------------------------------------------------------------
def plate(soup, at, tilt=20.0, size=(0.230, 0.125)):
    """a Japanese plate on its holder, tilted back, two screws: 230 × 125 mm over 125 cm³"""
    a = math.radians(tilt)
    up, out = np.array([0.0, math.cos(a), math.sin(a)]), np.array([0.0, math.sin(a), -math.cos(a)])
    at, X = np.asarray(at, float), np.array([1.0, 0, 0])
    w, h = size
    r = sk.rounded([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], 0.008, 3)
    for look, d, s in (('plate', 0.0012, 1), ('alloy_dark', -0.0004, -1)):
        q = pk.polygon(at + r[:, :1] * X * -1 + r[:, 1:] * up + out * d, out * s)
        soup.add(look, q, np.stack([0.5 + (q[0] - at) @ -X / w, 0.5 + (q[0] - at) @ up / h], 1), group='plate')
    soup.add('plastic', pk.bevel_box(at - out * 0.0080, (0.120, 0.100, 0.010), 0.003, 2, np.stack([X, up, out]).T), group='tray')
    for x in (-0.065, 0.065):
        soup.add('bolt', R.hexagon(at + X * x + up * 0.0480 + out * 0.0012, out, 0.0062, 0.0040, 0.003), group='plate')


EYE = np.array([0.0, 1.16, 0.05])                                                # (the rider's, `BIKE_CAMERA` in the game)


def mirror_glass(soup, ring, out, curve=0.65):
    """
    The left mirror's glass and the right one's: `ring` = its corners, `out` = where the housing looks. The housing is where the photographs
    have it; the glass in it is turned on its ball, as every rider turns it, until he sees the road behind past his shoulder, and is
    slightly domed (radius 2 × `curve`). Only the normals know of either: a millimetre's tilt in the bed would show nothing.
    """
    P, _, T = pk.polygon(ring, out)
    at = P.mean(0)
    n = c.unit(c.unit(EYE - at) + c.unit(np.array([0.11, -0.035, -1.0])))
    N = n + (P - at) / (2 * curve)
    soup.add('mirror_glass', (P, N / np.linalg.norm(N, axis=1)[:, None], T), group='mirrors', both=True)


def indicator(soup, at, root, ax=(0.10, 0.06, -1.0), size=(0.070, 0.044, 0.066), node='body', group='indicators'):
    """a pair of indicators: a black box on a short arm from `root`, its orange lens looking along `ax`"""
    at, root = np.asarray(at, float), np.asarray(root, float)
    M = c.basis(c.unit(np.asarray(ax, float)))
    w, h, d_ = size

    def box(P):
        q = (P - at) @ M.T
        s = np.clip((q[:, 2] + 0.045) / 0.075, 0, 1)
        k = 0.50 + 0.50 * s ** 0.7
        d = c.block(np.stack([q[:, 0] / k, q[:, 1] / k, q[:, 2]], 1), (0, 0, -0.0050), size, min(0.0110, h * 0.25)) * k
        return c.smin(d, c.cone(P, at * 0.8 + root * 0.2, root, 0.0075, 0.0095), 0.010)

    lo, hi = np.minimum(at, root) - 0.055, np.maximum(at, root) + 0.055
    c.cast(soup, 'plastic', box, lo, hi, 0.0036, node=node, group=group, both=True, name='indicator')
    lens = lambda P: c.block((P - at) @ M.T, (0, 0, d_ * 0.455), (w * 0.914, h * 0.886, d_ * 0.227), min(0.0080, h * 0.18))
    c.cast(soup, 'lens_turn_solid', lens, at - 0.055, at + 0.055, 0.0030, node=node, group=group, both=True, name='lens')


def core(soup, z0, y0, y1, lean, half, bow=0.0245):
    """a radiator: its curved core with a tank on each side; z0 = its middle's front at y0"""
    x = np.linspace(-half, half, 13)
    front = bow * (1 - (x / (half * 1.055)) ** 2)
    n = len(x)
    rows = [np.stack([x, np.full(n, y), z0 + front + (y - y0) * lean], 1) for y in (y0, y1)]
    N = np.tile(np.array([0, -lean, 1.0]) / math.hypot(1, lean), (4, 1))
    m = max(1, int(round((y1 - y0) / 0.080)))
    for a in range(n - 1):                                                     # (the picture is 80 mm square: a tile a piece)
        q = np.array([rows[0][a], rows[0][a + 1], rows[1][a + 1], rows[1][a]])
        for b in range(m):
            w = np.array([q[0] + (q[3] - q[0]) * b / m, q[1] + (q[2] - q[1]) * b / m, q[1] + (q[2] - q[1]) * (b + 1) / m, q[0] + (q[3] - q[0]) * (b + 1) / m])
            soup.add('core', (w, N, np.array([(0, 1, 2), (0, 2, 3)])), np.array([(0, 0), (1, 0), (1, 1), (0, 1)], float), group='radiator')
    for s in (-half, half):
        soup.add('alloy_dark', pk.bevel_box((s * 1.05, (y0 + y1) / 2, z0 - 0.012 + (y1 - y0) / 2 * lean), (0.030, y1 - y0 + 0.012, 0.046), 0.008, 2, pk.rot((1, 0, 0), math.degrees(math.atan(lean)))), group='radiator')


def peg(soup, a, b, both=True):
    """a rider's foot rest from a (inside) to b: an alloy bar, ribbed rubber over it, a feeler under its end"""
    a, b, Y = np.asarray(a, float), np.asarray(b, float), np.array([0.0, 1, 0])
    u = c.unit(b - a)
    w = c.unit(np.cross(u, Y))
    up = np.cross(w, u)
    up = up if up[1] > 0 else -up
    L = float(np.linalg.norm(b - a))
    M = np.stack([u, up, w])
    add = lambda m, p: soup.add(m, p, group='rests', both=both)
    add('alloy', pk.bevel_box((a + b) / 2 - up * 0.0060, (L, 0.0110, 0.0240), 0.003, 2, M.T))

    def rub(P):
        q = (P - a) @ M.T
        s = q[:, 0]
        ribs = 0.0011 * np.cos((s - 0.012) * 2 * math.pi / 0.0085)
        d = c.block(np.stack([s - L * 0.53, q[:, 1] - 0.0035, q[:, 2]], 1), (0, 0, 0), (L * 0.86, 0.0200, 0.0300), 0.0085)
        return d - ribs * (q[:, 1] > -0.002) * (np.abs(q[:, 2]) < 0.013)

    c.cast(soup, 'rubber', rub, np.minimum(a, b) - 0.025, np.maximum(a, b) + 0.025, 0.0026, group='rests', both=both, name='peg')
    add('alloy', pk.lathe([(0.0052, 0.0), (0.0052, 0.0200), (0.0035, 0.0230), (0.0, 0.0230)], b - u * 0.006 - up * 0.008, -up + 0.15 * u, 10))


def shifter(soup, pivot, toe, rod):
    """the shift lever on the left: a forged arm with a slot, its rubber, the rod to the gearbox at `rod`"""
    pv, toe, rod, X = np.asarray(pivot, float), np.asarray(toe, float), np.asarray(rod, float), np.array([1.0, 0, 0])
    low = pv + (0.0, -0.030, -0.010)

    def f(P):
        way = c.Path([pv, pv * 0.5 + toe * 0.5 + (0.004, -0.004, 0), toe], up=(1, 0, 0))
        d = c.beam(P, way, [0.022, 0.017, 0.012], [0.0090, 0.0085, 0.0085], 0.003)
        hole = c.Path([pv * 0.72 + toe * 0.28 + (0.003, 0, 0), pv * 0.2 + toe * 0.8 + (0.003, 0, 0)], up=(1, 0, 0))
        d = c.smax(d, -c.beam(P, hole, [0.0085, 0.0040], [0.03, 0.03], 0.002), 0.001)
        d = c.smin(d, c.pin(P, pv - X * 0.010, pv + X * 0.008, 0.0115, 0.002), 0.005)
        return c.smin(d, c.cone(P, pv, low, 0.0070, 0.0062), 0.006)

    lo, hi = np.min([pv, toe, low], 0) - 0.025, np.max([pv, toe, low], 0) + 0.025
    c.cast(soup, 'alloy', f, lo, hi, 0.0026, group='rests', name='shift lever')
    add = lambda m, p: soup.add(m, p, group='rests')
    add('rubber', pk.lathe([(0.0, 0.0), (0.0062, 0.0), (0.0070, 0.0015), (0.0070, 0.0300), (0.0062, 0.0320), (0.0, 0.0320)], toe + (0.002, 0, 0), X, 14))
    add('steel', pk.tube([low, rod], 0.0034, 8))
    for q in (low, rod):
        add('bolt', pk.lathe([(0.0062, -0.0060), (0.0068, -0.0020), (0.0068, 0.0020), (0.0062, 0.0060), (0.0, 0.0060)], q, X, 10))


def pedal(soup, pivot, toe):
    """the brake pedal on the right"""
    pv, toe, X = np.asarray(pivot, float), np.asarray(toe, float), np.array([1.0, 0, 0])

    def f(P):
        way = c.Path([pv, pv * 0.66 + toe * 0.34 + (0.004, 0.0, 0), pv * 0.25 + toe * 0.75 + (0.003, -0.002, 0), toe], up=(1, 0, 0))
        d = c.beam(P, way, [0.020, 0.016, 0.014, 0.012], [0.0090, 0.0090, 0.0085, 0.0080], 0.003)
        d = c.smin(d, c.pin(P, pv - X * 0.008, pv + X * 0.010, 0.0120, 0.002), 0.005)
        return c.smin(d, c.block(P, toe + (-0.006, 0.0, 0.004), (0.030, 0.0085, 0.022), 0.002), 0.004)

    c.cast(soup, 'alloy', f, np.minimum(pv, toe) - 0.035, np.maximum(pv, toe) + 0.03, 0.0026, group='rests', name='brake pedal')


def fork_feet(soup, F, lugs, stay, bore=0.0126):
    """the fork's lower castings: the axle clamp, the tube's socket, brackets for the caliper's two bolts ((place, leg's length), …) and the mudguard"""
    a = F.leg(0.0)
    up, ahead = F.axis, F.ahead
    x = np.array([1.0, 0, 0])

    def f(P):
        d = c.pin(P, a - x * 0.019, a + x * 0.0145, 0.0268, 0.003)
        d = c.smin(d, c.pin(P, a + up * 0.018 - x * 0.002, a + up * 0.112 - x * 0.002, 0.0262, 0.0025), 0.014)
        for at, s in lugs:
            web = c.cone(P, F.leg(s) - x * 0.004, at - x * 0.003, 0.0120, 0.0095)
            d = c.smin(d, web, 0.012)
            d = c.smin(d, c.pin(P, at - x * 0.009, at + x * 0.007, 0.0130, 0.0016), 0.006)
        d = c.smin(d, c.cone(P, F.leg(stay[1]), stay[0], 0.0100, 0.0085), 0.012)
        # the pinch bolts' ear under the axle, split
        ear = c.block(P, a - up * 0.0275 + ahead * 0.004, (0.028, 0.026, 0.030), 0.004, np.stack([x, up, ahead]))
        d = c.smin(d, ear, 0.008)
        d = np.maximum(d, bore - np.hypot(*((P - a) @ np.stack([up, ahead], 1)).T))
        return np.maximum(d, 0.0009 - np.abs((P - a) @ ahead) - 9 * ((P - a) @ up > -0.012))

    c.cast(soup, 'fork_foot', f, a + (-0.045, -0.050, -0.165), a + (0.045, 0.145, 0.060), 0.0036, node='steer', group='fork', both=True, name='fork foot')
    add = lambda m, p: soup.add(m, p, node='steer', group='fork', both=True)
    add('axle', pk.lathe([(0.0168, 0.0), (0.0168, 0.0060), (0.0152, 0.0078), (0.0104, 0.0078)], a + x * 0.0135, x, 24))
    t = np.arange(6) * math.pi / 3
    inner = np.stack([np.cos(t), np.sin(t)], 1) * 0.0104
    A = a + x * 0.0213 + inner[:, :1] * up + inner[:, 1:] * ahead
    add('axle', pk.loft([A, A - x * 0.012], deg=20, flip=False))
    add('hole', pk.polygon(A - x * 0.0118, x))
    for k in (-0.012, 0.012):
        add('bolt', R.button(a - up * 0.0305 + ahead * 0.0195 + x * k, ahead, 0.0050, 0.0050))


def clipons(soup, F, bar, top, box=(0.058, 0.034, 0.052), hoses=True, reach=0.166):
    """
    both handlebars: `bar` = the left tube from its root to its end, clamped round the fork at the height `top`; grips, switches, perches,
    levers, the fluid's boxes; everything turns with the fork
    """
    a, b = bar
    u = c.unit(b - a)
    fw = c.unit(np.cross(u, np.cross([0.0, 0.0, 1.0], u)))                     # ahead, square to the bar
    up = c.unit(np.cross(fw, u))
    up = up if up[1] > 0 else -up
    root = F.leg(F.at_y(top)) + F.axis * 0.013 - F.ahead * 0.002
    add = lambda m, p, **k: soup.add(m, p, node='steer', group='bars', both=True, **k)

    # the clip-on: a clamp on the fork, a forged arm to the tube
    def f(P):
        d = c.pin(P, root - F.axis * 0.013, root + F.axis * 0.011, 0.0365, 0.004)
        arm = c.Path([root + (0.010, 0.0, -0.022), root * 0.45 + a * 0.55 + (0.004, 0.006, -0.006), a - u * 0.020, a + u * 0.004], up=(0, 1, 0))
        d = c.smin(d, c.beam(P, arm, [0.036, 0.032, 0.026, 0.024], [0.022, 0.022, 0.024, 0.024], 0.008), 0.014)
        return np.maximum(d, 0.0205 - np.linalg.norm(np.cross(P - root, F.axis), axis=1))

    c.cast(soup, 'clip_on', f, np.minimum(root, a) - 0.05, np.maximum(root, a) + 0.05, 0.0038, node='steer', group='bars', both=True, name='clip-on')
    add('bolt', R.button(root - F.ahead * 0.036 + (0.012, 0, 0), -F.ahead, 0.006, 0.005))
    add('clip_on', pk.tube(np.array([a - u * 0.01, a + u * 0.06]), 0.0112, 12))
    R.grip(soup, a + u * 0.052, b, 0.0166, node='steer')
    # the switch cube, inside the grip
    s = a + u * 0.030
    M = np.stack([u, up, fw])

    def cube(P):
        d = c.block(P, s + up * 0.002, (0.034, 0.040, 0.036), 0.007, M)
        return c.smin(d, c.block(P, s + up * 0.010 - fw * 0.016 + u * 0.001, (0.030, 0.026, 0.016), 0.005, M), 0.005)

    c.cast(soup, 'switch', cube, s - 0.045, s + 0.045, 0.0032, node='steer', group='bars', both=True, name='switches')
    for off, size in ((0.0120, (0.012, 0.008, 0.006)), (0.0, (0.016, 0.006, 0.005))):
        add('switch_grey', pk.bevel_box(s + up * (0.004 + off) - fw * 0.0255, size, 0.0015, 2, M.T))
    soup.add('switch_red', pk.bevel_box((s + up * 0.024 - fw * 0.004) * (-1, 1, 1), (0.018, 0.009, 0.012), 0.002, 2, (M * (-1, 1, 1)).T), node='steer', group='bars')
    soup.add('switch_amber', pk.bevel_box(s + up * 0.006 - fw * 0.0262, (0.012, 0.0075, 0.007), 0.002, 2, M.T), node='steer', group='bars')
    # the lever on its perch
    pv = a + u * 0.010 + fw * 0.0340 + up * 0.002
    R.lever(soup, pv, [pv + u * 0.030 + fw * 0.021, pv + u * 0.075 + fw * 0.0350 - up * 0.001, pv + u * 0.125 + fw * 0.0330 - up * 0.002, pv + u * reach + fw * 0.0400 - up * 0.002], both=True, up=up)

    def perch(P):
        d = c.pin(P, a - u * 0.004, a + u * 0.013, 0.0168, 0.002)
        d = c.smin(d, c.block(P, a + u * 0.005 + fw * 0.022, (0.018, 0.024, 0.034), 0.004, M), 0.006)
        return c.smin(d, c.pin(P, a + u * 0.010 + fw * 0.030, a - u * 0.055 + fw * 0.038, 0.0118, 0.002), 0.006)

    c.cast(soup, 'perch', perch, a - 0.085, a + 0.07, 0.0036, node='steer', group='bars', both=True, name='perch')
    # the fluid's box over it
    k = a - u * 0.012 + fw * 0.042 + up * 0.030
    lean = np.stack([c.unit(np.array([1.0, 0, 0]) - 0.15 * u), np.array([0.0, 1.0, 0.0]), np.array([0.0, 0.0, 1.0])])
    w, h, d_ = box

    def pot(P):
        d = c.block(P, k, box, 0.007, lean)
        return c.smin(d, c.block(P, k + (0, h / 2 + 0.001, 0), (w + 0.006, 0.007, d_ + 0.006), 0.003, lean), 0.0015)

    c.cast(soup, 'reservoir', pot, k - 0.05, k + 0.05, 0.0034, node='steer', group='bars', both=True, name='reservoir')
    for q in (-1, 1):
        add('bolt', R.button(k + ((w / 2 - 0.008) * q, h / 2 + 0.0045, (d_ / 2 - 0.008) * q), (0, 1, 0), 0.0035, 0.0018))
    if not hoses:
        return
    m, t = np.array([-1, 1, 1]), F.at_y(top)
    low = F.stem(t - 0.24) + F.ahead * 0.040
    R.pipe(soup, 'hose', [a * m + (-0.02, 0.0, 0.05), a * m * (0.80, 1, 1) + (0, -0.036, 0.098), a * m * (0.43, 1, 1) + (0, -0.10, 0.113), low], 0.0045, 8, node='steer', group='hoses')
    R.pipe(soup, 'hose', [a * m + (0.010, -0.010, 0.012), a * m * (0.80, 1, 1) + (0, -0.056, 0.038), a * m * (0.51, 1, 1) + (0, -0.12, 0.043), a * m * (0.32, 1, 1) + (0, -0.18, 0.018)], 0.0036, 8, node='steer', group='hoses')
    R.pipe(soup, 'hose', [a + (-0.02, 0.0, 0.05), a * (0.78, 1, 1) + (0, -0.05, 0.098), a * (0.54, 1, 1) + (0, -0.14, 0.058), a * (0.43, 1, 1) + (0, -0.24, -0.04)], 0.0045, 8, node='steer', group='hoses')
