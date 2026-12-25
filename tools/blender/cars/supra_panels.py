"""
The JZA80 Supra RZ's outer skin: the panels cut out of the surface of supra_surface.py along the lines read off the photos
(panelkit.panel). Everything is made for the car's left side and mirrored where the car is symmetric. The body is one
surface; the roof, its pillars and the rear wing are one skin round the side windows. The sill and the cover with the
intake ahead of the rear wheel are parts of their own, as on the car.
"""
import numpy as np

import fitkit as fk
import panelkit as pk
import skinkit as K
import supra_surface as S
import surfkit as sk
from panelkit import CUT, Edge, raw, unit
from skinkit import DOOR, FINE, GAP, HEM, REST, cut, over, parted, rear_line, side_line, space_line, top_line, upright, view_line

SH, LO, HO = S.SHELL, S.LOWER, S.HOUSE
ARCH = raw(0.0035, 0.024, to=(-1.0, 0.20, 0.0))                            # its flange level into the body: along the skin's normal it came down onto the tyre

MOUTH_RIM = raw(0.0100, 0.0200)                                            # the mouth's round edge
BROW, CHIN = raw(0.0045, 0.0160, dim=True), raw(0.0040, 0.0160, dim=True)                      # the bonnet's front edge and the bumper's top under it


def lines():
    """every line of the left side in space, once"""
    L = {}
    L['door'] = side_line(S.DOOR, SH)                                        # front top → along the sill → rear top
    L['joint'] = side_line([(S.JOINT, 0.3075), (S.JOINT, 0.1950)], SH, smooth=False)
    L['sill_end'] = side_line([(S.SILL_END, 0.2945), (S.SILL_END, 0.1950)], SH, smooth=False)
    zz = np.linspace(0.90, -0.95, 160)
    L['sill_low'] = side_line(np.stack([zz, np.full(160, S.SILL_LOW)], 1), SH, smooth=False)                    # front → rear
    L['arch_f'], L['arch_r'] = side_line(S.ARCH_F, SH), side_line(S.ARCH_R, SH)                                  # rear foot → front foot; front foot → rear foot
    L['quarter_joint'] = side_line(S.QUARTER_JOINT, SH)                     # door → arch
    L['quarter_low'] = side_line(S.QUARTER_LOW, SH)                         # arch → the bumper's joint
    L['stern_joint'] = side_line(S.STERN_JOINT, SH)                         # lamp → lower edge
    L['wing_gap'] = side_line(S.WING_GAP[::-1], SH)                         # arch → lamp
    lamp = space_line(S.LAMP, SH, closed=True)
    L['lamp_top'], L['lamp_side'], L['lamp_low'] = parted(lamp, S.LAMP[0], (0.646, 0.698, 1.837), (0.7275, 0.5620, 1.9140))
    L['lamp_top'], L['lamp_side'], L['lamp_low'], L['lamp_in'] = parted(lamp, S.LAMP[0], (0.646, 0.698, 1.837), (0.7275, 0.5620, 1.9140), (0.3420, 0.5640, 2.1470))
    L['bonnet_side'] = top_line(S.BONNET_SIDE, LO)                          # rear → front
    L['bonnet_rear'] = top_line(S.BONNET_REAR, LO)                          # middle → side
    L['bonnet_front'] = top_line(S.BONNET_FRONT, LO)                        # middle → lamp
    L['nose_top'] = top_line([(x, z + 0.0085) for x, z in S.BONNET_FRONT], LO)      # the bumper's top follows the bonnet's edge, 8 mm ahead of it
    L['foot'] = top_line(S.FOOT, LO)
    zz = np.linspace(0.54, -0.72, 90)
    L['belt'] = top_line(np.stack([S.flank(zz, S.BELT(zz)) + 0.0045, zz], 1), LO, smooth=False)                 # front → rear
    L['window'] = side_line(S.WINDOW, HO)                                   # front corner → over the roof → rear corner
    L['belt_q'] = side_line(S.BELT_Q, SH)                                   # rear corner → door
    L['screen'] = K.front_line(S.SCREEN, HO)                                # top middle → lower corner
    L['rear_glass'] = top_line(S.REAR_GLASS, SH)                            # top middle → side → lower middle
    L['hatch_front'] = top_line(S.HATCH_FRONT, SH)                          # middle → side
    L['hatch_side'] = top_line(S.HATCH_SIDE, SH)                            # front → rear
    L['hatch_low'] = rear_line([(-0.03, S.HATCH_LOW), (0.205, S.HATCH_LOW)], SH, smooth=False)
    tail = space_line(S.TAIL_LAMP, SH, closed=True)
    L['tail_top'], L['tail_out'], L['tail_low'] = parted(tail, S.TAIL_LAMP[0], (0.602, 0.838, -2.0855), (0.650, 0.784, -2.063))
    lip = sk.Curve(*S.LIP_TOP)
    q = sk.level(SH, lambda u: lip(np.clip(1.02 * np.sin(np.radians(88 * u)), 0, 0.70)), (0.0, 1.45), 0, 88, 300)
    L['lip_top'] = pk.snap(SH, q)                                           # middle → arch
    L['nose_arch'] = side_line([p for p in S.ARCH_F if p[0] > 1.40], SH)    # downwards
    L['stern_low'] = rear_line(S.STERN_LOW, SH)                             # middle → side
    L['mouth'] = view_line(S.MOUTH, SH, 1)
    return L


WING_CHART = sk.Globe((0.0, 0.52, 1.10), 1, 0.85)
SIDE_CHART = sk.Around(0.0, 0.62, 0.80)
DOOR_CHART = sk.Around(0.10, 0.58, 0.75)
DOOR_LONG, SIDE_LONG = sk.Squeezed(DOOR_CHART, 0.25), sk.Squeezed(SIDE_CHART, 0.4)      # (the folds of the flanks run along the car)
TOP_CHART = sk.Flat('y')
HATCH_CHART = sk.Across(0.55, -1.55, 0.60)
NOSE_CHART = sk.Globe((0.0, 0.34, 1.30), 1, 0.85)
STERN_CHART = sk.Globe((0.0, 0.42, -1.45), -1, 0.80)


def rows_at(ys, z0, z1, body=SH, n=120):
    """level rows of a mesh along the flank"""
    zz = np.linspace(z0, z1, n)
    return [side_line(np.stack([zz, np.full(n, y)], 1), body, smooth=False) for y in ys]


def wing(L):
    loop = sk.chain((L['door'], DOOR), (L['joint'], FINE), (cut(L['sill_low'], lo=0.50, axis=2)[::-1], HEM), (L['arch_f'], ARCH), (L['wing_gap'], GAP), (L['lamp_side'][::-1], GAP),
                    (L['bonnet_side'][::-1], GAP), (L['foot'], GAP))
    return pk.panel(SH, WING_CHART, loop)


def door(L, holes=()):
    low = int(np.argmin(np.where(L['door'][:, 2] > 0, L['door'][:, 1], 9)))
    loop = sk.chain((L['door'][:low + 1], DOOR), (L['door'][low:], DOOR), (L['belt'][::-1], REST))
    zz = np.linspace(0.26, -0.700, 170)
    rows = []
    for a, b in ((S.HOL_T, S.HOL_TT), (S.HOL_B, S.HOL_TB)):
        s = -1 if a is S.HOL_T else 1
        r = [side_line(np.stack([zz, a(zz) + s * k * b(zz)], 1), SH, smooth=False) for k in (-0.10, 0.12, 0.35, 0.65, 1.0)]
        rows.append([q[:140] for q in r])
    return pk.panel(SH, DOOR_LONG, loop, holes, creases=rows)


def sill(L):
    """under the door"""
    loop = sk.chain((cut(cut(L['door'], hi=0.33, axis=1), S.SILL_END - 0.02, S.JOINT + 0.02, 2), DOOR), (L['sill_end'], FINE), (cut(L['sill_low'], S.SILL_END - 0.02, S.JOINT + 0.02, 2)[::-1], HEM), (L['joint'][::-1], FINE))
    return pk.panel(SH, SIDE_LONG, loop, creases=[rows_at((0.2090, 0.2150, 0.2230, 0.2330, 0.2450, 0.2600), S.SILL_END + 0.012, S.JOINT - 0.012, n=60)])


# the end of the door's hollow in the cover behind the door: its rim, from the dish that comes through under the door's edge round the
# crisp rear end, and the black hole in it (side view, z, y)
SCOOP = [(-0.7000, 0.4722), (-0.7220, 0.4690), (-0.7430, 0.4590), (-0.7600, 0.4390), (-0.7690, 0.4150), (-0.7705, 0.3950), (-0.7665, 0.3700), (-0.7530, 0.3440), (-0.7300, 0.3240), (-0.7050, 0.3130),
         (-0.7010, 0.3350), (-0.6990, 0.3650), (-0.6980, 0.4000), (-0.6980, 0.4400)]
SCOOP_HOLE = [(-0.7390, 0.4470), (-0.7520, 0.4420), (-0.7630, 0.4270), (-0.7680, 0.4080), (-0.7685, 0.3930), (-0.7645, 0.3730), (-0.7560, 0.3560), (-0.7440, 0.3465), (-0.7340, 0.3560), (-0.7280, 0.3750), (-0.7260, 0.3960),
              (-0.7275, 0.4200), (-0.7320, 0.4380)]
FLAT = sk.Body(lambda x, y, z: sk.smax(S.side(x, y, z), (y - S.deck(x, z)) * 0.95, S.SHOULDER(z)))      # the flank without the door's hollow
FADE = (-0.6960, -0.7480)                                                  # over which the door's hollow gives way to the crisp rear edge
BEHIND = sk.Body(lambda x, y, z: (lambda w: SH.f(x, y, z) * (1 - w) + FLAT.f(x, y, z) * w)(sk.ramp(*FADE, z)))      # … without it behind the intake's rim only


def reach(pts, c, n):
    """how far a closed outline lies from c, at n bearings"""
    a = np.arange(n) * 2 * np.pi / n
    q = sk.Poly(sk.resample(sk.through(pts, step=0.004, closed=True), 0.004, closed=True))
    lo, hi = np.zeros(n), np.full(n, 0.3)
    for _ in range(30):
        m = 0.5 * (lo + hi)
        ins = q.sd(c[0] + np.cos(a) * m, c[1] + np.sin(a) * m, 0.3) < 0
        lo, hi = np.where(ins, m, lo), np.where(ins, hi, m)
    return np.convolve(np.concatenate([lo[-2:], lo, lo[:2]]), np.array([1, 2, 3, 2, 1]) / 9.0, 'valid')


def skin(P, edge):
    """the normals of rings of points (ring 0 lies under the panel's edge, 1 on it: they take `edge`, the panel's)"""
    N = unit(np.cross(np.gradient(P, axis=0), np.roll(P, -1, 1) - np.roll(P, 1, 1)))
    N = N * np.where((N * edge[None]).sum(-1).mean(1) < 0, -1.0, 1.0)[:, None, None]
    N[0] = N[1] = edge
    return P, N


def scoop(n=168):
    """rings of points from 3 mm outside the rim to the black hole: the dish runs on from the door, the rear end is a crisp edge with a steep wall"""
    c = np.array([-0.7420, 0.3960])
    a = np.arange(n) * 2 * np.pi / n
    d = np.stack([np.cos(a), np.sin(a)], 1)
    R, r = reach(SCOOP, c, n), reach(SCOOP_HOLE, c, n)
    W = np.maximum(R - r, 0.0012)
    w = sk.ramp(*FADE, c[0] + d[:, 0] * R)                       # 1 where the edge is crisp
    e = np.minimum(0.0045, 0.8 * W)
    x0 = FLAT.seen(c[0] + d[:, 0] * R, c[1] + d[:, 1] * R, 'x', 1, far=1.3)[:, 0]
    out = []
    for i in range(-1, 11):
        t = max(i, 0) / 10
        if i <= 5:
            phi = np.radians((0, 0, 16, 32, 48, 64, 80)[i + 1])
            lc, h = e * np.sin(phi), 0.0045 * (1 - np.cos(phi))
        else:
            k = (i - 5) / 5
            lc, h = e + (W - e) * k, 0.0038 + (0.052 - 0.0038) * k
        q = c + d * (R - (w * lc + (1 - w) * t * W) + (0.0030 if i < 0 else 0.0))[:, None]
        p = SH.seen(q[:, 0], q[:, 1], 'x', 1, far=1.3)
        if i < 0:
            p = p - SH.normal(p) * 0.0004
        else:
            p[:, 0] = (1 - w) * p[:, 0] + w * (x0 - h)
        out.append(p)
    P = np.array(out)
    return skin(P, BEHIND.normal(P[1]))


def cover(L):
    """the cover between sill, door and rear arch: the door's hollow runs on in it to the intake"""
    d = cut(L['door'], None, -0.46, 2)
    d = d[:K.nearest(d, (None, 0.5290, -0.6950)) + 4]
    loop = sk.chain((d[::-1], DOOR), (L['sill_end'], FINE), (cut(L['sill_low'], hi=S.SILL_END + 0.02, axis=2), HEM), (L['arch_r'], ARCH), (L['quarter_joint'][::-1], FINE))
    P, _ = scoop()
    return pk.panel(BEHIND, SIDE_CHART, loop, [fk.loop_of(P[1], CUT)], creases=[rows_at((0.2090, 0.2150, 0.2230, 0.2330, 0.2450, 0.2600), S.SILL_END - 0.012, -0.880, SH, 40)], lmin=0.004)


def quarter(L, holes=()):
    """rear wing, rear pillar, roof edge, windscreen pillar and half the roof in one piece round the side windows"""
    d = L['door']
    k = K.nearest(d, (None, 0.5290, -0.6950))
    loop = sk.chain((d[k:][::-1], DOOR), (L['quarter_joint'], FINE), (L['arch_r'], ARCH), (L['quarter_low'], HEM), (L['stern_joint'][::-1], GAP), (L['tail_out'][::-1], GAP),
                    (L['hatch_side'][::-1], GAP), (L['hatch_front'][::-1], GAP), (over(SH, -0.855, 0.085), CUT), (L['screen'], REST), (L['foot'], GAP), (L['window'], REST), (L['belt_q'], REST))
    return pk.panel(SH, SIDE_LONG, loop, holes)


def bonnet(L, holes=()):
    loop = sk.chain((over(LO, 2.0590, 0.857, 200), CUT), (L['bonnet_rear'], GAP), (L['bonnet_side'], GAP), (L['lamp_top'][::-1], GAP), (L['bonnet_front'][::-1], BROW))
    zz = np.linspace(0.90, 1.80, 160)
    fold = [top_line(np.stack([S.FOLD_X(zz) + d, zz], 1), LO, smooth=False) for d in (-0.120, -0.080, -0.045, -0.020, 0.0, 0.020, 0.045, 0.080, 0.120)]
    return pk.panel(LO, TOP_CHART, loop, holes, creases=[fold])


def hatch(L, holes=()):
    """the frame round the rear glass and the tail panel down to the lamps"""
    g = L['rear_glass']
    a = over(SH, -1.856, -2.15, 90)
    b = upright(SH, a[-1][1] - 0.004, S.HATCH_LOW, -1, 60)
    loop = sk.chain((over(SH, -0.855, -0.964, 30), CUT), (g, REST), (np.vstack([a, b]), CUT), (cut(L['hatch_low'], lo=0.0), GAP), (L['tail_top'], GAP), (L['hatch_side'][::-1], GAP), (L['hatch_front'][::-1], GAP))
    return pk.panel(SH, HATCH_CHART, loop, holes)


def funnel(n=120):
    """
    The duct in the bumper's corner: its edge rolls over (sharply round the indicator, widely at the ledge below and at the
    wall towards the mouth), walls and floor run straight back to the black hole's rim, 1 to 14 cm deeper.
    → rings of points from 3 mm outside the edge to the hole, their normals
    """
    c = np.array([0.6250, 0.3600])
    o = sk.through(S.DUCT, step=0.002, closed=True)
    q = sk.resample(o, float(np.linalg.norm(np.diff(np.vstack([o, o[:1]]), axis=0), axis=1).sum()) / n, closed=True)[:n]
    n = len(q)
    t = unit(np.roll(q, -1, 0) - np.roll(q, 1, 0))
    m = np.stack([-t[:, 1], t[:, 0]], 1)
    m = m if (m * (c - q)).sum() > 0 else -m                                # inwards
    h = sk.through(S.THROAT, step=0.002, closed=True) - c
    b = np.arctan2(h[:, 1], h[:, 0])
    k = np.argsort(b)
    b, r = b[k], np.hypot(h[:, 0], h[:, 1])[k]
    a = np.arctan2(q[:, 1] - c[1], q[:, 0] - c[0])
    soft = lambda v, w=9: np.convolve(np.concatenate([v[-w:], v, v[:w]]), np.ones(2 * w + 1) / (2 * w + 1), 'valid')
    far = c + np.stack([np.cos(a), np.sin(a)], 1) * np.interp(a, np.concatenate([b - 2 * np.pi, b, b + 2 * np.pi]), np.tile(r, 3))[:, None]
    W = np.linalg.norm(far - q, axis=1)
    d = (far - q) / W[:, None]
    e = 0.0050 + 0.0060 * sk.ramp(0.4000, 0.3300, q[:, 1]) + 0.0080 * sk.ramp(0.590, 0.545, q[:, 0]) * sk.ramp(0.4350, 0.3900, q[:, 1])
    e = np.minimum(soft(np.minimum(e / np.clip((d * m).sum(1), 0.60, 1.0), 0.62 * W)), 0.70 * W)
    z = lambda p: LO.seen(p[:, 0], p[:, 1], 'z', 1, far=2.7)[:, 2]
    D = np.maximum(z(far) - S.THROAT_Z, 0.0120)
    lo, hi = np.full(n, 0.05), np.full(n, np.radians(87))
    for _ in range(40):                                                     # how far the edge must turn to look at the hole's rim
        f = 0.5 * (lo + hi)
        up = np.tan(f) * np.maximum(W - e * np.sin(f), 1e-4) > D - e * (1 - np.cos(f))
        lo, hi = np.where(up, lo, f), np.where(up, f, hi)
    f = soft(0.5 * (lo + hi), 3)
    rows = [(-0.0030 * np.ones(n), None)] + [(e * np.sin(f * u), e * (1 - np.cos(f * u))) for u in (0, 0.2, 0.4, 0.6, 0.8, 1.0)]
    l1, h1 = rows[-1]
    rows += [(l1 + (np.maximum(W, l1 + 0.0010) - l1) * u, h1 + (D - h1) * u) for u in (0.22, 0.48, 0.74, 1.0)]
    out = []
    for l, h in rows:
        p2 = q - m * 0.0030 if h is None else q + d * l[:, None]
        p = LO.seen(p2[:, 0], p2[:, 1], 'z', 1, far=2.7)
        out.append(p - LO.normal(p) * 0.0004 if h is None else p - np.stack([0 * h, 0 * h, h], 1))
    P = np.array(out)
    return skin(P, LO.normal(P[1]))


def front_bumper(L):
    y0 = float(L['lip_top'][0][1])
    loop = sk.chain((L['nose_top'], CHIN), (L['lamp_in'][::-1], GAP), (L['lamp_low'][::-1], GAP), (L['wing_gap'][::-1], GAP), (L['nose_arch'], ARCH), (L['lip_top'][::-1], REST),
                    (upright(SH, y0, 0.2885, 1, 16), CUT), (L['mouth'], MOUTH_RIM), (upright(SH, 0.4338, 0.6560, 1), CUT))
    P, _ = funnel()
    return pk.panel(SH, sk.Squeezed(NOSE_CHART, 0.8), loop, [fk.loop_of(P[1], CUT)], lmin=0.004)


def rear_bumper(L, notch=None):
    """notch: the exhaust's cut-out in the lower edge, on the car's left only: points (x, y) from the rear"""
    low = L['stern_low']
    if notch is not None:
        q = rear_line(notch, SH, smooth=False)
        low = np.vstack([cut(low, hi=notch[0][0], axis=0)[:-1], q, cut(low, lo=notch[-1][0], axis=0)[1:]])
    loop = sk.chain((upright(SH, S.HATCH_LOW, float(low[0][1]), -1, 110), CUT), (low, HEM), (L['stern_joint'][::-1], GAP), (L['tail_low'], GAP), (cut(L['hatch_low'], lo=0.0)[::-1], GAP))
    bear = lambda y, a, b, n=64: sk.level(SH, y, (0.0, -1.45), 180 - a, 180 - b, n)
    rows = [[bear(S.HEEL_Y + d, 0, 60) for d in (-0.0190, -0.0110, -0.0055, -0.0015, 0.0025, 0.0075, 0.0150)]]
    xs = np.linspace(0.0, 0.60, 44)
    rows += [[SH.seen(xs, S.SHELF_Y(xs) + k * 0.036, 'z', -1, far=2.7) for k in (-0.95, -0.70, -0.45, -0.20, 0.10)]]
    xr = np.linspace(0.0, 0.372, 34)
    rows += [[SH.seen(xr, np.full(34, y), 'z', -1, far=2.7) for y in (0.4850, 0.4895, 0.4930, 0.4965, 0.5000, 0.5045, 0.5110)]]
    return pk.panel(SH, STERN_CHART, loop, creases=rows, lmin=0.004)


PARTS = {f.__name__: (lambda f: lambda soup, L: K.skinned(soup, f(L), f.__name__))(f) for f in (wing, door, sill, cover, quarter, bonnet, hatch, front_bumper, rear_bumper)}
