"""
The S15 Silvia spec-R's outer skin: the panels cut out of the surfaces of s15_surface.py along the lines read off the photos
(panelkit.panel). Everything is made for the car's left side and mirrored where the car is symmetric. Roof, pillars and rear
wings are one skin: the car has no roof ditch.
"""
import numpy as np

import fitkit as fk
import panelkit as pk
import s15_surface as S
import skinkit as K
import surfkit as sk
from panelkit import CUT, Edge, raw
from skinkit import ARCH, DOOR, FINE, GAP, HEM, REST, cut, over, parted, side_line, space_line, top_line, upright, view_line

SH, LO, HO, BO, NO, ST = S.SHELL, S.LOWER, S.HOUSE, S.HOOD, S.NOSE, S.STERN

# the rims of the openings: their walls go on from the roll (an Edge each: `walls` finds its run by it)
MOUTH_RIM, RECESS_RIM, POD_RIM = raw(0.0050), raw(0.0040), raw(0.0040)
BROW, CHIN = raw(0.0045, 0.016), raw(0.0040, 0.016)                         # the bonnet's front edge and the bumper's top under it: a dark gap wider than the others


def lines():
    """every line of the left side in space, once"""
    L = {}
    L['door'] = side_line(S.DOOR, SH)                                        # front top → along the sill → rear top
    L['joint'] = side_line([(S.JOINT, 0.300), (S.JOINT, 0.200)], SH, smooth=False)
    zz = np.linspace(0.95, -0.95, 120)
    L['sill_low'] = side_line(np.stack([zz, np.full(120, S.SILL_LOW)], 1), SH, smooth=False)                    # front → rear
    L['arch_f'], L['arch_r'] = side_line(S.ARCH_F, SH), side_line(S.ARCH_R, SH)                                  # rear foot → front foot; front foot → rear foot
    L['wing_gap'] = side_line(S.WING_GAP[::-1], SH)                         # arch → lamp
    lamp = space_line(S.LAMP, SH, closed=True)
    L['lamp_top'], L['lamp_side'], L['lamp_low'], L['lamp_in'] = parted(lamp, (0.322, 0.609, 2.055), (0.692, 0.681, 1.815), (0.778, 0.598, 1.795), (0.316, 0.563, 2.107))
    L['bonnet_side'] = top_line(S.BONNET_SIDE, LO)                          # rear → front
    L['bonnet_rear'] = top_line(S.BONNET_REAR, LO)
    L['bonnet_front'] = top_line(S.BONNET_FRONT, BO)                        # middle → lamp
    L['nose_top'] = top_line([(x, z + 0.0085) for x, z in S.BONNET_FRONT], NO)      # the bumper's top follows the bonnet's edge, 8 mm ahead of it
    L['foot'] = top_line(S.FOOT, SH)
    zz = np.linspace(0.66, -0.70, 60)
    L['belt'] = side_line(np.stack([zz, S.BELT_Y(zz) - 0.0025], 1), LO, smooth=False)                           # front → rear
    L['window'] = side_line(S.WINDOW, HO)                                   # front corner → over the roof → rear corner
    L['belt_q'] = side_line(S.QUARTER_LOW, SH)                              # rear corner → door
    L['screen'] = K.front_line(S.SCREEN, HO)                                # top middle → lower corner
    L['rear_glass'] = top_line(S.REAR_GLASS, SH)                            # top middle → side → lower middle
    L['boot_front'] = top_line(S.BOOT_FRONT, SH)                            # middle → side
    L['boot_side'] = space_line(S.BOOT_SIDE, SH)                            # front → rear
    L['boot_low'] = K.rear_line([(-0.03, S.BOOT_LOW), (0.33, S.BOOT_LOW)], SH, smooth=False)
    tail = space_line(S.TAIL_LAMP, SH, closed=True)
    L['tail_in'], L['tail_out'], L['tail_low'] = parted(tail, (0.302, 0.7125, -2.174), (0.605, 0.876, -2.063), (0.756, 0.716, -2.007))
    zz = np.linspace(-1.56, -2.03, 60)
    L['step'] = side_line(np.stack([zz, S.STEP_Y(zz)], 1), SH, smooth=False)
    L['stern_joint'] = side_line([(-2.0090, 0.470), (-2.0090, 0.730)], SH, smooth=False)
    # the bumpers' lower edges, the front one with its height, the rear one as measured
    L['nose_low'] = sk.level(NO, 0.2060, (0.0, 1.50), 0, 85, 260)           # middle → arch
    L['nose_arch'] = side_line([p for p in S.ARCH_F if p[0] > 1.40], NO)    # downwards
    a = K.rear_line(S.STERN_LOW_XY, ST)
    L['stern_low'] = pk.snap(ST, sk.through(np.vstack([a[::14], np.array(S.STERN_LOW_XYZ)]), step=0.004))       # middle → arch
    L['stern_arch'] = side_line([p for p in S.ARCH_R if p[0] < -1.5], ST)[::-1]                                  # upwards
    L['mouth'], L['recess'] = view_line(S.MOUTH, NO, 1), view_line(S.RECESS, ST, -1)
    L['pod'] = K.ring(S.FOG, NO, 'z', 1, r=0.030)
    return L


WING_CHART = sk.Globe((0.0, 0.52, 1.12), 1, 0.85)
DOOR_CHART = sk.Around(0.10, 0.58, 0.75)
SIDE_CHART = sk.Around(0.0, 0.62, 0.80)
# (the folds of the flanks run along the car: triangles three to five times as long as high follow them with fewer)
DOOR_LONG, SIDE_LONG = sk.Squeezed(DOOR_CHART, 0.2), sk.Squeezed(SIDE_CHART, 0.3)
TOP_CHART = sk.Flat('y')
BOOT_CHART = sk.Across(0.62, -1.72, 0.45)
NOSE_CHART = sk.Globe((0.0, 0.26, 1.28), 1, 0.85)
STERN_CHART = sk.Globe((0.0, 0.40, -1.45), -1, 0.75)


def ledge(z0, z1, body=SH, n=160, offs=(-0.0100, -0.0062, -0.0030, 0.0008, 0.0046, 0.0080, 0.0125)):
    """rows of a mesh along the pressed step low on the flank"""
    zz = np.linspace(z0, z1, n)
    return [side_line(np.stack([zz, S.STEP_Y(zz) + d], 1), body, smooth=False) for d in offs]


def fold(z0, z1, n=140, offs=(-0.0100, -0.0055, -0.0015, 0.0025, 0.0065, 0.0110)):
    """the same along the fold where the sill turns under"""
    zz = np.linspace(z0, z1, n)
    return [side_line(np.stack([zz, np.full(n, 0.2450 + d)], 1), SH, smooth=False) for d in offs]


def pod_rings(n=88):
    """rings of points round the fog lamp's pod, from its rim out over the dish and 3 mm beyond: [n points each]"""
    c = np.array([0.6355, 0.3740])
    a = np.arange(n) * 2 * np.pi / n
    d = np.stack([np.cos(a), np.sin(a)], 1)
    reach = []
    for poly in (S._fog, S._dish):
        lo, hi = np.zeros(n), np.full(n, 0.2)
        for _ in range(30):
            m = 0.5 * (lo + hi)
            ins = poly.sd(c[0] + d[:, 0] * m, c[1] + d[:, 1] * m, 0.3) < 0
            lo, hi = np.where(ins, m, lo), np.where(ins, hi, m)
        k = np.array([1, 2, 3, 2, 1]) / 9.0                                  # the outlines' corners a little rounder
        reach.append(np.convolve(np.concatenate([lo[-2:], lo, lo[:2]]), k, 'valid'))
    out = []
    for t in (0.0, 0.05, 0.14, 0.27, 0.42, 0.58, 0.74, 0.88, 1.0, None):
        r = reach[1] + 0.0035 if t is None else reach[0] + t * (reach[1] - reach[0])
        q = c + d * r[:, None]
        out.append(NO.seen(q[:, 0], q[:, 1], 'z', 1, far=2.7))
    return out


def wing(L):
    loop = sk.chain((L['door'], DOOR), (L['joint'], FINE), (cut(L['sill_low'], lo=0.56, axis=2)[::-1], HEM), (L['arch_f'], ARCH), (L['wing_gap'], GAP), (L['lamp_side'][::-1], GAP),
                    (L['bonnet_side'][::-1], GAP), (L['foot'], GAP))
    return pk.panel(SH, WING_CHART, loop, creases=[ledge(0.695, 0.80, n=24), fold(0.605, 0.80, 30)])


def door(L, holes=()):
    low = int(np.argmin(L['door'][:, 1]))
    loop = sk.chain((L['door'][:low + 1], DOOR), (L['door'][low:], DOOR), (L['belt'][::-1], REST))
    return pk.panel(SH, DOOR_LONG, loop, holes, creases=[ledge(0.655, -0.525)])


def bonnet(L, holes=()):
    loop = sk.chain((over(BO, float(S.EDGE_Z(0.0)), 0.907, 200), CUT), (L['bonnet_rear'], GAP), (L['bonnet_side'], GAP), (L['lamp_top'][::-1], GAP), (L['bonnet_front'][::-1], BROW))
    zz = np.linspace(0.95, 2.03, 200)
    crease = [top_line(np.stack([S.CREASE_X(zz) + d, zz], 1), BO, smooth=False) for d in (-0.030, -0.020, -0.012, -0.005, 0.002, 0.009, 0.016, 0.024, 0.034)]
    return pk.panel(BO, TOP_CHART, loop, holes, creases=[crease])


def side_panel(L, holes=()):
    """sill, rear wing, C-pillar, roof rail, A-pillar and half the roof in one piece round the side windows"""
    glass = L['rear_glass'][::-1]
    glass = glass[K.nearest(glass, (0.605, None, -1.54)):]                  # its lower corner → the top's middle
    foot = cut(L['foot'], 0.565, 0.668, 2)
    loop = sk.chain((L['door'][::-1], DOOR), (L['joint'], FINE), (cut(L['sill_low'], hi=0.61, axis=2), HEM), (L['arch_r'], ARCH), (L['step'], GAP), (L['stern_joint'], GAP), (L['tail_out'][::-1], GAP),
                    (L['boot_side'][::-1], GAP), (glass, REST), (over(SH, -0.833, 0.118), CUT), (L['screen'], REST), (foot, GAP), (L['window'], REST), (L['belt_q'], REST))
    return pk.panel(SH, SIDE_LONG, loop, holes, creases=[ledge(-0.55, -0.90, n=50), fold(0.56, -0.86)])


def boot(L, holes=()):
    a = over(SH, -1.640, -2.165, 120)
    b = upright(SH, a[-1][1] - 0.004, S.BOOT_LOW, -1, 80)
    loop = sk.chain((np.vstack([a, b]), CUT), (cut(L['boot_low'], lo=0.0), GAP), (L['tail_in'], GAP), (L['boot_side'][::-1], GAP), (L['boot_front'][::-1], REST))
    return pk.panel(SH, BOOT_CHART, loop, holes)


def front_bumper(L):
    y0 = float(L['nose_low'][0][1])
    loop = sk.chain((L['nose_top'], CHIN), (L['lamp_in'][::-1], GAP), (L['lamp_low'][::-1], GAP), (L['wing_gap'][::-1], GAP), (L['nose_arch'], ARCH), (L['nose_low'][::-1], HEM),
                    (upright(NO, y0, 0.2755, 1, 16), CUT), (L['mouth'], MOUTH_RIM), (upright(NO, 0.4475, 0.6000, 1), CUT))
    level = lambda y, a, b, n=200: sk.level(NO, y, (0.0, 1.50), a, b, n)
    rows = [[level(y, 0, 74) for y in (0.2130, 0.2180, 0.2240, 0.2310, 0.2380, 0.2450, 0.2520, 0.2600, 0.2680)]]                       # the lip's roll and the hollow over it
    rows += [[level(y, 62.5, 80, 60) for y in (0.3980, 0.4030, 0.4070, 0.4105, 0.4140, 0.4180, 0.4240)]]                                # the step beside the arch
    xs = np.linspace(0.0, 0.60, 150)
    rows += [[NO.seen(xs, np.full(150, y), 'z', 1, far=2.7) for y in (0.5020, 0.5120, 0.5230, 0.5340)]]
    return pk.panel(NO, sk.Squeezed(NOSE_CHART, 0.6), loop, [fk.loop_of(pod_rings()[-2], CUT)], creases=rows, tol=0.00060, lmin=0.0045)


def rear_bumper(L):
    loop = sk.chain((L['recess'], RECESS_RIM), (upright(ST, 0.4020, 0.3885, -1, 8), CUT), (L['stern_low'], HEM), (L['stern_arch'], ARCH), (L['step'], GAP), (L['stern_joint'], GAP), (L['tail_low'], GAP),
                    (cut(L['boot_low'], lo=0.0)[::-1], GAP), (upright(ST, S.BOOT_LOW, 0.5740, -1), CUT))
    xs = np.linspace(0.2125, 0.742, 150)
    rows = [[ST.seen(xs, np.full(150, 0.4970 + d), 'z', -1, far=2.7) for d in (-0.0110, -0.0070, -0.0035, 0.0, 0.0035, 0.0070, 0.0115)]]
    xs = np.linspace(0.0, 0.72, 150)
    rows += [[ST.seen(xs, np.full(150, y), 'z', -1, far=2.7) for y in (0.6250, 0.6380, 0.6500, 0.6620, 0.6740, 0.6860, 0.6980)]]
    return pk.panel(ST, sk.Squeezed(STERN_CHART, 0.4), loop, creases=rows, lmin=0.004)


PARTS = {f.__name__: (lambda f: lambda soup, L: K.skinned(soup, f(L), f.__name__))(f) for f in (wing, door, bonnet, side_panel, boot, front_bumper, rear_bumper)}
