"""
The R34 GT-R's outer skin: the panels cut out of the surfaces of r34_surface.py along the lines read off the photos
(panelkit.panel). Everything is made for the car's left side and mirrored where the car is symmetric.

Frame: that of r34_surface (r34.py lifts the finished body by LIFT).
"""
import math

import numpy as np

import panelkit as pk
import r34_surface as R
import surfkit as sk
from panelkit import CUT, Edge, on

SH, LO, HO, NO, ST, BO, LI = R.SHELL, R.LOWER, R.HOUSE, R.NOSE, R.STERN, R.HOOD, R.LIP

GAP = Edge(gap=0.0021, r=0.0024, depth=0.011, lip=0.0065, seg=2)
DOOR = Edge(gap=0.0022, r=0.0026, depth=0.012, lip=0.0070, seg=2)
ARCH = Edge(gap=0.0, r=0.0035, depth=0.024, lip=0.0, seg=2, seam=False)
HEM = Edge(gap=0.0, r=0.0030, depth=0.012, lip=0.0, seg=2, seam=False)
# the rims of the openings: their walls go on from the roll (an Edge each: `walls` finds its run by it)
GRILLE_RIM, INTAKE_RIM, STERN_RIM = (Edge(gap=0.0, r=0.0050, depth=0.0, lip=0.0, seg=3, seam=False) for _ in range(3))
RIM = Edge(gap=0.0, r=0.0022, depth=0.0, lip=0.0, seg=3, seam=False)        # the same for a small recess
RIM_BLINKER, RIM_SCOOP, RIM_SLOT = (Edge(gap=0.0, r=0.0022, depth=0.0, lip=0.0, seg=2, seam=False) for _ in range(3))
FINE = Edge(gap=0.0014, r=0.0016, depth=0.009, lip=0.0055, seg=2)                  # between bumper, lip and skirt
REST = Edge(gap=0.0, r=0.0020, depth=0.006, lip=0.0, seg=1)                        # an edge that ends under rubber or another part
SILL = Edge(gap=0.0006, r=0.0018, depth=0.012, lip=0.0, seg=2)                     # where the wings stand on the sill's cover


def side_line(pts, body=SH, **k):
    return on(body, pts, 'x', 1, far=1.3, **k)


def top_line(pts, body=LO, **k):
    return on(body, pts, 'y', 1, far=1.6, **k)


def front_line(pts, body=SH, **k):
    return on(body, pts, 'z', 1, far=2.7, **k)


def rear_line(pts, body=SH, **k):
    return on(body, pts, 'z', -1, far=2.7, **k)


def cut(pts, lo=None, hi=None, axis=0):
    """the part of a line between two values of one coordinate"""
    P = np.asarray(pts, float)
    ok = np.ones(len(P), bool)
    if lo is not None:
        ok &= P[:, axis] >= lo
    if hi is not None:
        ok &= P[:, axis] <= hi
    return P[ok]


def arc_xy(c, r, n=48, a0=0.0):
    a = a0 + np.arange(n + 1) * 2 * math.pi / n
    return [(c[0] + r * math.cos(t), c[1] + r * math.sin(t)) for t in a]


def lines():
    """every line of the left side in space, once"""
    L = {}
    door = side_line(R.DOOR)
    low = int(np.argmin(door[:, 1]))
    L['door_front'] = door[:low + 1]                                          # from the top down
    L['door_rear'] = door[low:]                                               # along the sill and up at the back
    L['arch_f'] = side_line(R.ARCH_F)
    L['arch_r'] = side_line(R.ARCH_R)
    L['wing_gap'] = side_line(R.WING_GAP)[::-1]                               # arch → lamp
    L['lamp_side'] = side_line(R.LAMP_SIDE)[::-1]                             # upwards
    L['quarter_gap'] = side_line(R.QUARTER_GAP)
    L['skirt_f'] = side_line([(0.55, R.SKIRT_F), (1.05, R.SKIRT_F)], smooth=False)
    L['skirt_r'] = side_line(R.SKIRT_R + [(-1.06, 0.3602)], smooth=False)
    L['bonnet_side'] = top_line(R.BONNET_SIDE)                                # rear → front
    L['bonnet_rear'] = top_line(R.BONNET_REAR)
    L['bonnet_front'] = top_line([(x, 2.2016 - 0.44 * x * x) for x in np.linspace(0, 0.407, 9)], BO)     # centre → lamp
    L['bonnet_lamp'] = top_line(R.LAMP_PLAN, BO)                              # outside → inside, on the bonnet
    L['lamp_top'] = front_line(R.LAMP_TOP)                                    # outside → inside
    L['lamp_in'] = front_line(R.LAMP_INNER)
    L['lamp_low'] = front_line(R.LAMP_LOWER)
    L['foot'] = top_line([(0.712, 0.780), (0.722, 0.740), (0.745, 0.680), (0.766, 0.645)])
    zz = np.linspace(0.70, -0.64, 60)
    L['belt'] = side_line(np.stack([zz, R.BELT_Y(zz) - 0.0025], 1), LO, smooth=False)
    L['window'] = side_line(R.WINDOW, HO)
    zz = np.linspace(-1.035, -0.560, 60)
    L['belt_q'] = side_line(np.stack([zz, R.BELT_Y(zz) + 0.0045 - 0.004 * sk.ramp(-0.75, -0.60, zz)], 1), SH, smooth=False)      # the quarter glass' lower edge
    L['boot_side'] = top_line(R.BOOT_SIDE)
    L['boot_front'] = top_line(R.BOOT_FRONT)
    L['boot_tail'] = rear_line(R.BOOT_TAIL)
    L['boot_low'] = rear_line([(-0.05, R.BOOT_LOW), (0.36, R.BOOT_LOW)], smooth=False)
    L['tail_seam'] = pk.snap(SH, sk.through(R.TAIL_SEAM, step=0.004))
    L['lamp_floor'] = sk.level(SH, R.LAMP_LOW, (0.40, -1.85), 180, 112, 160)            # inside → round the corner to the side
    L['screen'] = front_line(R.SCREEN, HO)
    L['rear_glass'] = top_line(R.REAR_GLASS, SH)
    L['roof_joint'] = top_line(R.ROOF_JOINT, HO)
    # the front bumper: its lower edge with the lip under it, round the corner to the arch; the bearing decides the height
    low = lambda b: np.interp(b, (0, 26, 28, 30, 32, 71, 75, 80, 84), (0.2330, 0.2330, 0.2310, 0.2245, 0.2225, 0.2225, 0.2290, 0.2335, 0.2350))
    L['nose_low'] = sk.level(NO, lambda u: low(u * 83.0), (0.0, 1.55), 0, 83, 260)                       # centre → arch
    L['nose_arch'] = side_line([p for p in R.ARCH_F if p[0] > 1.50], NO)                                 # down the arch's front
    L['nose_top'] = pk.snap(NO, L['bonnet_front'])
    L['lip_low'] = sk.level(LI, 0.1630, (0.0, 1.55), 0, 83, 260)
    L['lip_top'] = sk.level(LI, lambda u: low(u * 83.0), (0.0, 1.55), 0, 83, 260)
    L['lip_arch'] = side_line([(1.6985, 0.262), (1.7000, 0.140)], LI, smooth=False)
    # the rear bumper: from the diffuser's side round the corner to the arch
    tail = lambda b: np.interp(b, (97, 100, 103, 106.4, 112.5, 118.3, 124, 130, 134, 138.5), (0.2300, 0.2340, 0.2410, 0.2500, 0.2670, 0.2840, 0.2945, 0.3005, 0.3060, 0.3170))
    L['stern_low'] = sk.level(ST, lambda u: tail(138.5 - u * 41.0), (0.0, -1.55), 138.5, 97.5, 160)      # inside → arch
    L['stern_arch'] = side_line([p for p in R.ARCH_R if p[0] < -1.5], ST)[::-1]                          # up from the bottom
    L['stern_corner'] = rear_line(sk.rounded([(0.3390, 0.8350), (0.3348, 0.6970), (0.60, 0.6970)], [0, 0.022, 0], 8), smooth=False)      # boot gap → lamp floor
    L['skirt_low'] = side_line([(1.02, 0.1950), (-1.05, 0.1950)], smooth=False)
    return L


def middle(a, b, n=40):
    """the plane of symmetry between two points on it (a straight guide: `outline` lays it on the body)"""
    return np.stack([np.zeros(n), np.linspace(a[1], b[1], n), np.linspace(a[2], b[2], n)], 1)


WING_CHART = sk.Globe((0.0, 0.52, 1.12), 1, 0.85)
DOOR_CHART = sk.Around(0.10, 0.58, 0.75)
SIDE_CHART = sk.Around(0.0, 0.62, 0.80)
# (the folds of the flanks run along the car: triangles three to five times as long as high follow them with fewer)
DOOR_LONG, SIDE_LONG = sk.Squeezed(DOOR_CHART, 0.2), sk.Squeezed(SIDE_CHART, 0.3)
TOP_CHART = sk.Flat('y')
BOOT_CHART = sk.Across(0.62, -1.72, 0.45)
TAIL_CHART = sk.Globe((0.30, 0.78, -1.72), -1, 0.55)


def wing(L):
    loop = sk.chain((L['door_front'], DOOR), (cut(L['skirt_f'], lo=0.60, axis=2), SILL), (cut(L['arch_f'], lo=0.30, hi=None, axis=1), ARCH),
                    (L['wing_gap'], GAP), (L['lamp_side'], GAP), (L['bonnet_side'][::-1], GAP), (L['foot'], GAP))
    return pk.panel(SH, WING_CHART, loop)


def door(L, holes=()):
    loop = sk.chain((L['door_front'], DOOR), (L['door_rear'], DOOR), (L['belt'][::-1], REST))
    zz = np.linspace(0.76, -0.68, 200)
    creases = [(side_line(np.stack([zz, R.FOLD_LO(zz)], 1), smooth=False), (-0.007, 0.0)), (side_line(np.stack([zz, R.FOLD_HI(zz)], 1), smooth=False), (0.0, 0.007))]
    return pk.panel(SH, DOOR_LONG, loop, holes, creases=creases)


def bonnet(L, holes=()):
    """(holes: the duct of the V-Spec II's bonnet is on the car's left only)"""
    loop = sk.chain((middle((0, 0.6955, 2.2016), (0, 0.9310, 0.946), 200), CUT), (L['bonnet_rear'], GAP), (L['bonnet_side'], GAP), (L['bonnet_lamp'], GAP), (L['bonnet_front'][::-1], GAP))
    zz = np.linspace(0.84, 2.13, 200)
    crease = top_line(np.stack([R.BONNET_CREASE(zz), zz], 1), BO, smooth=False)
    return pk.panel(BO, TOP_CHART, loop, holes, creases=[(crease, (-0.013, 0.0, 0.013))])


def roof(L):
    top = cut(L['screen'], hi=0.50, axis=0)
    back = cut(L['rear_glass'], hi=0.50, axis=0)
    back = back[back[:, 2] > -1.2]
    loop = sk.chain((middle((0, 1.2648, -0.925), (0, 1.275, 0.188), 120), CUT), (top, REST), (L['roof_joint'], GAP), (back[::-1], REST))
    return pk.panel(HO, TOP_CHART, loop)


def side_panel(L, holes=()):
    """rear wing, C-pillar, roof rail and A-pillar in one piece round the side windows, with the strip under the rear window"""
    loop = sk.chain((L['door_rear'][::-1], DOOR), (L['skirt_r'], SILL), (cut(L['arch_r'], lo=0.33, axis=1), ARCH), (L['quarter_gap'], GAP), (L['tail_seam'][::-1], GAP),
                    (L['boot_side'][::-1], GAP), (L['boot_front'][::-1], REST), (middle((0, 0.9996, -1.686), (0, 1.0134, -1.665), 6), CUT), (L['rear_glass'][::-1], REST),
                    (L['roof_joint'][::-1], GAP), (L['screen'], REST), (L['foot'], GAP), (L['window'], REST), (L['belt_q'], REST))
    return pk.panel(SH, SIDE_LONG, loop, holes)


STOP = sk.rounded([(0.0, 0.9638), (0.0860, 0.9638), (0.0860, 0.9382), (0.0, 0.9382)], [0, 0.007, 0.007, 0], 4)      # the high stop lamp's opening from behind (x, y)


def boot(L, holes=()):
    stop = view_line(STOP, SH, -1)
    over = np.array([(0, 0.9996, -1.686), (0, 1.0, -1.85), (0, 0.9915, -2.05), (0, 0.980, -2.170), (0, stop[0][1], stop[0][2])])
    loop = sk.chain((sk.resample(over, 0.004), CUT), (stop, RIM), (upright(SH, 0.9382, 0.7258, -1, 80), CUT), (L['boot_low'], GAP), (L['boot_tail'][::-1], GAP),
                    (L['boot_side'][::-1], GAP), (L['boot_front'][::-1], REST))
    return pk.panel(SH, BOOT_CHART, loop, holes)


def lamp_panel(L, holes=()):
    loop = sk.chain((L['tail_seam'], GAP), (L['lamp_floor'][::-1], GAP), (L['stern_corner'][::-1], GAP), (L['boot_tail'][::-1], GAP), (L['boot_side'][-14:][::-1], GAP))
    return pk.panel(SH, TAIL_CHART, loop, holes)


# ---------------------------------------------------------------------------------------------------- bumpers, lip, skirt

NOSE_CHART = sk.Globe((0.0, 0.24, 1.36), 1, 0.85)
STERN_CHART = sk.Globe((0.0, 0.36, -1.50), -1, 0.75)
SKIRT_CHART = sk.Squeezed(sk.Around(0.0, 0.62, 0.90), 0.2)

# openings seen from the front (x, y), the car's left half, from the middle's lower end round to its upper end
GRILLE = sk.rounded([(0.0, 0.5405), (0.3300, 0.5408), (0.3315, 0.6460), (0.25, 0.6490), (0.15, 0.6512), (0.0, 0.6515)], [0, 0.009, 0.010, 0.05, 0.05, 0], 5)
INTAKE = sk.rounded([(0.0, 0.2575), (0.3440, 0.2575), (0.3458, 0.32), (0.3400, 0.39), (0.3335, 0.4525), (0.0, 0.4525)], [0, 0.026, 0.06, 0.06, 0.014, 0], 6)
BLINKER = sk.rounded([(0.5510, 0.4040), (0.6880, 0.4060), (0.6915, 0.4915), (0.5535, 0.4925)], 0.017, 5)
SCOOP = sk.rounded([(0.3900, 0.2830), (0.4050, 0.2745), (0.7085, 0.2835), (0.6990, 0.3620), (0.3900, 0.3600)], [0.005, 0.006, 0.010, 0.026, 0.004], 6)
SLOT = sk.rounded([(0.3950, 0.1800), (0.4200, 0.1735), (0.6900, 0.1720), (0.6900, 0.2130), (0.3950, 0.2130)], [0.004, 0.006, 0.009, 0.005, 0.003], 5)
# the rear: number plate's recess with the two lamps in it, then the diffuser's rim out to the corner
STERN_OPEN = sk.rounded([(0.0, 0.5780), (0.3320, 0.5780), (0.3320, 0.5030), (0.2055, 0.5030), (0.1930, 0.4300), (0.6110, 0.4205), (0.6330, 0.3900), (0.6480, 0.3000)],
                        [0, 0.010, 0.010, 0.006, 0.006, 0.018, 0.05, 0], 6)


def view_line(P, body, side):
    """a densely given outline in the front (1) or rear (−1) view, laid on the body as it is"""
    P = np.asarray(P, float)
    return on(body, P, 'z', side, step=0.002, smooth=False, far=2.7)


def upright(body, y0, y1, side, n=60):
    """the plane of symmetry on a body between two heights, seen from the front or rear"""
    y = np.linspace(y0, y1, n)
    return body.seen(np.zeros(n), y, 'z', side, far=2.7)


def front_bumper(L):
    g, i = view_line(GRILLE, NO, 1), view_line(INTAKE, NO, 1)
    loop = sk.chain((L['nose_top'], GAP), (L['lamp_in'], GAP), (L['lamp_low'], GAP), (L['wing_gap'][::-1], GAP), (L['nose_arch'], ARCH), (L['nose_low'][::-1], FINE),
                    (upright(NO, 0.2330, 0.2575, 1, 8), CUT), (i, INTAKE_RIM), (upright(NO, 0.4525, 0.5405, 1), CUT), (g, GRILLE_RIM), (upright(NO, 0.6515, L['nose_top'][0][1], 1, 16), CUT))
    holes = [[(np.vstack([h, h[:1]]), e)] for h, e in ((view_line(BLINKER, NO, 1), RIM_BLINKER), (view_line(SCOOP, NO, 1), RIM_SCOOP))]
    flat = lambda y, a, b: front_line([(a, y), (b, y)], NO, smooth=False)
    # the shelf before the grille is seen almost edge-on by the chart: rows of its own
    rows = [flat(y, 0.0, 0.352) for y in (0.5120, 0.5225, 0.5290, 0.5330, 0.5365, 0.5390)]
    xs = np.linspace(0.385, 0.76, 90)
    rows += [[NO.seen(xs, R.CREST_F(xs) + d, 'z', 1, far=2.7) for d in (-0.0130, -0.0060, 0.0, 0.0060, 0.0130)]]
    # the brow over the grille, the mask's flank down to the shelf and the step beside the intake: folds of 5–10 mm
    rows += [[flat(y, 0.0, 0.372) for y in (0.6560, 0.6595, 0.6630, 0.6665, 0.6705, 0.6765, 0.6850)]]
    y = np.linspace(0.538, 0.690, 60)
    rows += [pk.beside(NO, NOSE_CHART, NO.seen(R.MASK_X(y) - 0.001, y, 'z', 1, far=2.7), (0.013, 0.008, 0.004, 0.0, -0.004, -0.008, -0.013, -0.019))]
    y = np.linspace(0.262, 0.500, 80)
    rows += [pk.beside(NO, NOSE_CHART, NO.seen(R.FB_STEP - 0.093 * (y - 0.40) - 0.001, y, 'z', 1, far=2.7), (0.015, 0.009, 0.004, 0.0, -0.004, -0.008, -0.013, -0.019, -0.025, -0.032))]
    rows += [[sk.level(NO, y, (0.0, 1.55), 26, 79, 200) for y in (0.2430, 0.2475, 0.2505, 0.2550, 0.2640, 0.2720, 0.2780, 0.2850)]]
    return pk.panel(NO, NOSE_CHART, loop, holes, creases=rows, tol=0.00060, lmin=0.0045)


def front_lip(L):
    loop = sk.chain((L['lip_top'], FINE), (L['lip_arch'], ARCH), (L['lip_low'][::-1], HEM), (upright(LI, 0.1630, 0.2330, 1, 20), CUT))
    h = view_line(SLOT, LI, 1)
    return pk.panel(LI, sk.Globe((0.0, 0.20, 1.36), 1, 0.85), loop, [[(np.vstack([h, h[:1]]), RIM_SLOT)]])


def rear_bumper(L):
    o = view_line(STERN_OPEN, ST, -1)
    low = cut(L['boot_low'], lo=0.0, axis=0)
    loop = sk.chain((o, STERN_RIM), (L['stern_low'], HEM), (L['stern_arch'], ARCH), (L['quarter_gap'], GAP), (L['lamp_floor'][::-1], GAP), (L['stern_corner'][::-1], GAP),
                    (low[::-1], GAP), (upright(ST, R.BOOT_LOW, 0.5780, -1), CUT))
    xs = np.linspace(0.0, 0.775, 160)
    fold = 0.6490 + 0.0045 * sk.ramp(0.40, 0.78, xs)                                                     # where the ledge meets the wall above it
    across = lambda y: ST.seen(xs, np.broadcast_to(y, xs.shape), 'z', -1, far=2.7)
    rows = [[across(y) for y in (0.6050, 0.6120, 0.6165, 0.6205, 0.6250, 0.6310, fold - 0.0110, fold - 0.0055, fold - 0.0015, fold + 0.0020, fold + 0.0065, fold + 0.0140)]]
    bb = np.linspace(140, 101, 120)
    yy = R.LEDGE_Y(-1.55 - 0.70 * np.cos(np.radians(180 - bb)) / np.maximum(np.cos(np.radians(180 - bb)), np.sin(np.radians(180 - bb)) / 1.2))
    edge = sk.level(ST, lambda u: np.interp(140 - 39 * u, bb[::-1], yy[::-1]), (0.0, -1.55), 140, 101, 160)
    rows += [(edge, (-0.012, 0.0, 0.010, 0.022))]
    return pk.panel(ST, sk.Squeezed(STERN_CHART, 0.3), loop, creases=rows, lmin=0.004)


def skirt(L):
    """the sill between the wheels in two pieces (the seam lies under the door's front edge)"""
    seam = side_line([(0.637, 0.180), (0.637, 0.300)], smooth=False)
    low = np.concatenate([L['door_front'], L['door_rear'][1:]])                                          # the door's edge from the front round to the back
    low = low[low[:, 1] < 0.42]
    front = sk.chain((L['skirt_f'], FINE), (L['arch_f'][::-1][-90:], ARCH), (L['skirt_low'], HEM), (seam, FINE), (low[low[:, 2] > 0.58][::-1], DOOR))
    rear = sk.chain((seam[::-1], FINE), (L['skirt_low'], HEM), (L['arch_r'][:80], ARCH), (L['skirt_r'][::-1], FINE), (low[::-1], DOOR))
    return front, rear


def skirts(L):
    a, b = skirt(L)
    return [pk.panel(SH, SKIRT_CHART, a, lmin=0.004), pk.panel(SH, SKIRT_CHART, b, lmin=0.004)]


def _skin(make):
    def add(soup, L):
        got = make(L)
        for p in got if isinstance(got, list) else [got]:
            print('PART', make.__name__, 'normals over 2 deg off on %.1f %% of the area, 99th percentile %.1f deg' % (p.over * 100, np.percentile(p.off, 99)))
            soup.add('paint', p, both=True, group=make.__name__)
    return add


PARTS = {f.__name__: _skin(f) for f in (wing, door, bonnet, roof, side_panel, boot, lamp_panel, front_bumper, front_lip, rear_bumper, skirts)}


def build(soup, L):
    for name, make in PARTS.items():
        n = soup.tris()
        make(soup, L)
        print('TRIS', name, soup.tris() - n)
