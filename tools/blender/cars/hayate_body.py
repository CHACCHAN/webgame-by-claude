"""
Body of the Toyota Sprinter Trueno AE86 (3-door GT-APEX, late model 1985-87): the lower hull, the glasshouse, the nose
and tail faces, the bumpers.

Surfaces are lofts through measured sections: each longitudinal "row" (a feature line such as the sill, the two-tone
line, the belt crease, the hood's shut line, the roof edge) is a monotone cubic of z through key stations, and each
section is a smooth spline through the rows (broken at the creases). The glasshouse rows have their own z per column
knot, so the A, B and C pillars and the quarter window's rear edge run diagonally like the real ones.

Figures: Toyota catalogue (length 4,205 mm, width 1,625, height 1,335, wheelbase 2,400, track F 1,355 / R 1,345,
185/60R14); everything else measured on the reference photos (see hayate.py) or estimated.
"""
import math

import numpy as np

from mathutils import Matrix, Vector

import hayate_kit as K
from hayate_kit import Table, Spline, lerp, smoothstep

# ---------------------------------------------------------------- main dimensions (game frame)
# Side profile measured on Commons "Toyota E-AE86 Sprinter Trueno GT APEX (22092207238).jpg" (long lens, true side
# view; scaled by the wheelbase, heights shifted +0.074 m so the roof is the catalogue 1,335 mm: that car is lowered).
WB = 2.40
ZF, ZR = WB / 2, -WB / 2            # axles
TRACK_F, TRACK_R = 1.355, 1.345
R_TYRE = 0.30                       # carSpecs.wheelRadius (185/60R14 is 0.289 m)
ARCH_R = 0.338                      # wheel arch opening radius
ARCH_DY = 0.012                     # arch centre above the wheel centre

Z_NOSE = 1.968                      # front end of the sheet metal (hood edge)
Z_TAIL = -2.095                     # rear end of the sheet metal (tail panel)
Z_FBUMP = 2.045                     # front bumper face (overall length 4,205)
Z_RBUMP = -2.160
Z_COWL = 0.690                      # windscreen base at the A-pillar foot
Z_QBOT = -1.84                      # quarter window rear tip at the belt
Z_HATCH = -1.975                    # hatch glass base
Z_LID = 1.648                       # rear edge of the pop-up lids

LID_BANDS = (7, 8)                  # the lids span the fender top and the hood corner (rows h7..h9)
Y_TT = 0.500                        # two-tone line along the doors (black below; photos: 0.50, a body-colour band
                                    # up to the black side stripe at 0.585-0.645)

# ---------------------------------------------------------------- hull rows: (z, x, y) key stations per row
# rows from the bottom centre up the side and over the hood to the top centre; CREASES break the section spline
_E = (Z_NOSE, 1.90, 1.75, 1.45, 1.0, Z_COWL, 0.0, -1.0, -1.45, -1.75, -1.98, Z_TAIL)


def _row(xs, ys, zs=_E):
    return [(z, x, y) for z, x, y in zip(zs, xs, ys)]


HULL_ROWS = {
    'h0': _row([0.0] * 12, [0.30, 0.27, 0.23, 0.205, 0.20, 0.20, 0.20, 0.20, 0.205, 0.23, 0.27, 0.31]),
    'h1': _row([0.60, 0.63, 0.66, 0.67, 0.67, 0.67, 0.67, 0.67, 0.67, 0.66, 0.63, 0.60],
               [0.30, 0.27, 0.23, 0.20, 0.19, 0.19, 0.19, 0.19, 0.20, 0.23, 0.27, 0.31]),
    'h2': _row([0.750, 0.770, 0.780, 0.784, 0.785, 0.786, 0.786, 0.786, 0.784, 0.780, 0.765, 0.745],
               [0.32, 0.29, 0.25, 0.20, 0.182, 0.18, 0.18, 0.18, 0.20, 0.25, 0.29, 0.33]),
    'h3': _row([0.772, 0.792, 0.800, 0.802, 0.803, 0.804, 0.805, 0.805, 0.803, 0.800, 0.788, 0.770],
               [0.37, 0.33, 0.29, 0.255, 0.245, 0.245, 0.245, 0.245, 0.255, 0.29, 0.33, 0.37]),
    'h4': _row([0.782, 0.800, 0.806, 0.808, 0.809, 0.810, 0.811, 0.811, 0.809, 0.805, 0.795, 0.778],
               [0.52, 0.515, 0.505, 0.49, Y_TT, Y_TT, Y_TT, Y_TT, 0.48, 0.49, 0.50, 0.50]),
    'h5': _row([0.785, 0.803, 0.809, 0.811, 0.812, 0.812, 0.8125, 0.811, 0.806, 0.800, 0.790, 0.776],
               [0.62, 0.625, 0.635, 0.645, 0.65, 0.65, 0.65, 0.66, 0.67, 0.68, 0.69, 0.69]),
    # the side's character line: nearly level from the corner lamps (0.72) to the top of the tail lamp band (0.76)
    'h6': _row([0.785, 0.802, 0.808, 0.810, 0.811, 0.811, 0.811, 0.808, 0.800, 0.795, 0.785, 0.772],
               [0.700, 0.705, 0.712, 0.722, 0.732, 0.738, 0.742, 0.748, 0.752, 0.756, 0.760, 0.760]),
    'h7': _row([0.763, 0.779, 0.792, 0.794, 0.783, 0.774, 0.774, 0.762, 0.745, 0.740, 0.732, 0.722],
               [0.745, 0.756, 0.766, 0.808, 0.866, 0.905, 0.915, 0.935, 0.952, 0.968, 0.980, 0.972]),
    'h8': _row([0.738, 0.752, 0.757, 0.758, 0.758, 0.752, 0.750, 0.740, 0.720, 0.715, 0.705, 0.692],
               [0.752, 0.765, 0.784, 0.820, 0.878, 0.917, 0.927, 0.947, 0.964, 0.980, 0.992, 0.985]),
    'h9': _row([0.36] * 9 + [0.44, 0.50, 0.49], [0.762, 0.776, 0.795, 0.833, 0.891, 0.930, 0.940, 0.960, 0.977, 0.986, 0.951, 0.943]),
    'h10': _row([0.0] * 12, [0.766, 0.779, 0.799, 0.837, 0.895, 0.934, 0.944, 0.964, 0.981, 0.990, 0.954, 0.946]),
}
HULL_ORDER = ['h0', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9', 'h10']
HULL_CREASE = {'h1', 'h4', 'h6', 'h7'}          # sharp: floor edge, fender-top / belt crease
HULL_SUB = [2, 1, 2, 2, 2, 2, 2, 1, 3, 3]       # sub-rows per band


# column knots along z (each face column lies between two of them: features fall on grid lines)
def _arch_knots(zc):
    return [zc + ARCH_R + 0.03, zc + ARCH_R * 0.5, zc, zc - ARCH_R * 0.5, zc - ARCH_R - 0.03]


HULL_KNOTS = sorted({Z_NOSE, 1.93, 1.86, Z_LID, *_arch_knots(ZF), Z_COWL, 0.40, 0.10, -0.20, -0.50, -0.80,
                     *_arch_knots(ZR), -1.72, Z_QBOT, -1.86, -1.93, Z_HATCH, -2.005, -2.03, -2.05, -2.067, -2.08, Z_TAIL},
                    reverse=True)


# The belt (greenhouse base) behind the cowl is lower than the side-view tables say: on the photos the side glass is
# ~0.40 m tall at the B-pillar (glass bottom ~0.875 m) and the quarter window's tip sits at ~0.89 m, z -1.84 (n32, n06,
# r08, n08: glass height against the door). The shoulder rows (h7, h8) drop by this much behind the cowl.
BELT_DROP = Table([(Z_COWL, 0.0), (0.30, 0.02), (-0.10, 0.045), (-0.55, 0.065), (-1.00, 0.075), (-1.45, 0.085),
                   (-1.84, 0.095), (-1.975, 0.085), (Z_TAIL, 0.08)])
BELT_ROWS = ('h7', 'h8')
# the tail's plan corners are round (r ~0.12 m): the side rows pull in towards the rear face
TAIL_R = 0.035


def tail_round(x, z):
    zc = Z_TAIL + TAIL_R
    if z >= zc or x < 0.55:
        return x
    u = min(1.0, (zc - z) / TAIL_R)
    w = min(1.0, (x - 0.55) / 0.20)
    return x - w * TAIL_R * (1 - math.sqrt(max(0.0, 1 - u * u)))


class Rows:
    """longitudinal rows → (x, y) at z"""

    def __init__(self, table):
        self.t = {k: Table([(z, (x, y)) for z, x, y in v]) for k, v in table.items()}

    def __call__(self, name, z):
        x, y = self.t[name](z)
        if name in BELT_ROWS and z < Z_COWL:
            y -= BELT_DROP(z)
        if name not in ('h0', 'h9', 'h10'):
            x = tail_round(x, z)
        return x, y


HULL = Rows(HULL_ROWS)


def section(rows, order, creases, subs, z):
    """the half section at z: [(x, y)] through the rows (sub-rows between), and each point's band index"""
    main = [rows(n, z) for n in order]
    pts, band = [], []
    # smooth groups between creases
    groups, cur = [], [0]
    for k in range(1, len(order)):
        cur.append(k)
        if order[k] in creases or k == len(order) - 1:
            groups.append(cur)
            cur = [k]
    for g in groups:
        sp = Spline([main[k] for k in g])
        kn = sp.knots()
        for a in range(len(g) - 1):
            k = g[a]
            n = subs[k]
            for s in range(n):
                t = kn[a] + (kn[a + 1] - kn[a]) * s / n
                pts.append(sp.at(t))
                band.append(k)
    pts.append(main[-1])
    band.append(len(order) - 1)
    return pts, band


def columns(knots, step=0.07, dense=None):
    """z sample positions: every knot, and evenly between them at about `step` (or `dense`(z0, z1) → count)"""
    zs = []
    for a, b in zip(knots[:-1], knots[1:]):
        n = dense(a, b) if dense else max(1, round(abs(b - a) / step))
        for k in range(n):
            zs.append(a + (b - a) * k / n)
    zs.append(knots[-1])
    return zs


def hull_columns():
    def dense(a, b):
        mid = (a + b) / 2
        # The square shut-line chart has 46 mm behind the hinge. An 80 mm
        # face here stretched the shadow to nearly twice its width.
        st = 0.045 if (a == Z_LID or mid > 1.75 or mid < -1.85) else 0.075
        return max(1, round(abs(b - a) / st))
    return columns(HULL_KNOTS, dense=dense)


def lid_lift(z):
    # The hinge is below the bonnet. The rear edge moves under it by up to
    # 20 mm and the skin just ahead of the hinge rises 1.4 mm into the metal.
    # Ease the fixed panel up to leave a running clearance at full lift.
    return .0021 * smoothstep(.20, 0, abs(z - Z_LID))


def ring(z, fixed=True):
    """One half-section, bottom to top. The bonnet, nose and well all
    use the same clearance. Only the moving lid keeps the original section."""
    pts, band = section(HULL, HULL_ORDER, HULL_CREASE, HULL_SUB, z)
    if fixed and z > Z_LID - .20:
        outer, inner = band.index(7), band.index(9)
        dx = .0008 if z >= Z_LID else 0
        lift = lid_lift(z)
        for j in range(outer, len(pts)):
            x, y = pts[j]
            if j == outer:
                x += dx
            elif j == inner:
                x -= dx
            pts[j] = x, y + lift
    return pts, band


def hull_grid(fixed=True):
    """rows[j][i] (j: around the section bottom → top, i: along z front → rear), band of each j, the z list"""
    zs = hull_columns()
    secs = [ring(z, fixed) for z in zs]
    band = secs[0][1]
    nj = len(band)
    rows = [[tail_warp((secs[i][0][j][0], secs[i][0][j][1], zs[i])) for i in range(len(zs))] for j in range(nj)]
    return rows, band, zs


Y_BAND = 0.762          # top of the black tail lamp band = bottom of the hatch panel
Y_RBUMP = 0.490         # rear bumper top


def tail_lean(y):
    """how far the rear face sits forward of Z_TAIL at height y: the lamp band nearly upright, the hatch panel above
    it leaning in and rolling over into the hatch top"""
    if y <= 0.50:
        return 0.0
    if y <= Y_BAND:
        return 0.012 * (y - 0.50) / (Y_BAND - 0.50)
    d = y - Y_BAND
    return 0.012 + 0.22 * d + 1.1 * d * d


def tail_warp(p):
    """lean the tail panel: the top of the rear face sits further forward than its bottom (as on the photos)"""
    x, y, z = p
    w = smoothstep(-1.80, Z_TAIL, z)
    return (x, y, z + w * tail_lean(y))


def hull_material(band_lo, z0, z1, xmid=None):
    """paint zone of a hull face between two columns (z0 > z1) in a band; None = no face"""
    zc = (z0 + z1) / 2
    if band_lo >= 8 and Z_HATCH < zc < Z_COWL:
        return None                         # the glasshouse sits here
    if band_lo <= 1:
        return 'interior'
    if band_lo <= 3:
        return 'accent'
    return 'paint'


def build_hull(mesh):
    """the lower body (left half, mirrored later); returns the grid (for the caps) and the lid faces' rows"""
    rows, band, zs = hull_grid()

    z_wrap = Z_TAIL + TAIL_R * (1 - math.cos(math.radians(62)))

    def mat(i, j):
        z0, z1 = zs[i], zs[i + 1]
        m = hull_material(band[j], z0, z1)
        if band[j] in (4, 5) and (z0 + z1) / 2 < z_wrap:
            return 'trim'                   # the black lamp band wraps round the rear corners with the lamps
        # the pop-up lids are separate (they swing): leave their opening
        if band[j] in LID_BANDS and (z0 + z1) / 2 > Z_LID:
            return None
        return m
    # rows run front → rear along i and bottom → top along j: d/di × d/dj points outward on the left (+x) half
    mesh.grid(rows, mat, flip=False)
    # the character line along the whole side (h6) and the shoulder (h7) stay crisp
    for name in ('h6', 'h7'):
        j = band.index(HULL_ORDER.index(name))
        mesh.mark_sharp(rows[j])
    return rows, band, zs


def lid_grid(fixed=False):
    """the pop-up lid surface (left) or the edges of its opening"""
    rows, band, zs = hull_grid(fixed)
    js = [j for j in range(len(band)) if band[j] in LID_BANDS]
    js.append(js[-1] + 1)
    iz = [i for i, z in enumerate(zs) if z >= Z_LID - 1e-9]
    return [[rows[j][i] for i in iz] for j in js]


# ---------------------------------------------------------------- the glasshouse
# centre-line profile of windscreen, roof and hatch glass: (z, y)
TOP_CENTRE = Table([(0.730, 0.926), (0.60, 1.020), (0.41, 1.140), (0.25, 1.228), (0.13, 1.284), (0.0, 1.314), (-0.22, 1.334),
                    (-0.50, 1.336), (-0.72, 1.326), (-0.90, 1.296), (-1.15, 1.223), (-1.50, 1.115), (-1.85, 1.012), (-1.975, 0.952)])
# half width of the glass area edge (windscreen edge / roof edge / hatch glass edge) and the crown (y drop at the edge)
TOP_EDGE = Table([(0.695, (0.668, 0.034)), (0.40, (0.628, 0.040)), (0.10, (0.570, 0.046)), (-0.20, (0.562, 0.050)), (-0.60, (0.556, 0.050)),
                  (-0.85, (0.540, 0.040)), (-1.20, (0.556, 0.034)), (-1.60, (0.579, 0.024)), (-1.975, (0.602, 0.008))])

Z_ATOP = 0.13           # windscreen top / A-pillar top
Z_B0, Z_B1 = -0.490, -0.590   # B-pillar (door window rear edge, quarter window front edge)
Z_CTOP = -0.98          # hatch glass top (photos: the glass starts ~0.1 m behind the roof's highest point)
Z_GBOT = -1.945         # hatch glass bottom: a short body-colour lip behind it, then the hatch panel rolls down
Z_QTOP = Z_QBOT         # the rail's knot over the quarter window's tip (the window's top edge is the row gq)
Q_TOP_DROP = 0.035      # the side glass's top edge below the drip rail (door frame; the quarter window's front)


def g_belt(z):
    """greenhouse base on the hull (= hull row h8)"""
    return HULL('h8', z)


def g_glass_bottom(z):
    x, y = HULL('h8', z)
    if z == Z_COWL:
        # At the foot of the A-pillar the rail is only 1 mm above the belt.
        return x - .003, y + .0004
    return x - 0.012, y + 0.012


def g_rail(z):
    """g2: the A-pillar's outer edge, the drip rail, the C-pillar's outer top edge (x, y)"""
    return RAIL(z)


RAIL = Table([(Z_COWL, (0.745, 0.918)), (0.55, (0.721, 1.022)), (0.40, (0.694, 1.122)), (0.25, (0.666, 1.204)), (Z_ATOP, (0.644, 1.258)),
              (-0.10, (0.630, 1.274)), (-0.50, (0.624, 1.284)), (-0.80, (0.618, 1.273)), (-1.00, (0.606, 1.238)),
              (-1.30, (0.615, 1.160)), (-1.60, (0.637, 1.075)), (-1.85, (0.652, 1.008)), (Z_HATCH, (0.657, 0.972))])


def g_top(z, s):
    """the windscreen / roof / hatch surface: s = 0 at the glass edge, 1 at the centre line"""
    hw, crown = TOP_EDGE(z)
    yc = TOP_CENTRE(z)
    x = hw * (1 - s)
    return x, yc - crown * (1 - s) ** 2


# rows of the greenhouse: name → fn(z) → (x, y)
def g_quarter(z):
    """gq: the side glass's top edge between g1 and g2. Along the door Q_TOP_DROP under the rail; over the quarter
    window it leaves the rail at the B-pillar and comes down to the window's rear tip at the belt (the C-pillar's
    lower edge, 5-9 cm under the roof edge in the middle: r03, n24); over the sail it hugs g1"""
    x1, y1 = g_glass_bottom(z)
    x2, y2 = g_rail(z)
    h = max(1e-6, y2 - y1)
    if z == Z_COWL:
        f = .5
    elif z >= Z_B1:
        f = 1 - Q_TOP_DROP / h
    elif z > Z_QBOT:
        t = (Z_B1 - z) / (Z_B1 - Z_QBOT)
        x1e, y1e = g_glass_bottom(Z_QBOT)
        d_end = g_rail(Z_QBOT)[1] - y1e
        d = Q_TOP_DROP + (d_end - Q_TOP_DROP) * t ** 1.6
        f = 1 - d / h
    else:
        f = 0.0
    f = min(0.97, max(0.04, f))
    return lerp(x1, x2, f), lerp(y1, y2, f)


G_ROWS = [
    ('g0', g_belt),
    ('g1', g_glass_bottom),
    ('gq', g_quarter),
    ('g2', g_rail),
]
G_TOP_SUBS = 7          # rows across the windscreen / roof / hatch from the edge to the centre line
# knots: per row group the z of each column knot (front → rear)
#            K0 base   K1 A-top  KB0   KB1    KC          KT
G_KNOTS = {
    'g0':    [Z_COWL, Z_ATOP, Z_B0, Z_B1, Z_QBOT, Z_HATCH],
    'g1':    [Z_COWL, Z_ATOP, Z_B0, Z_B1, Z_QBOT, Z_HATCH],
    'gq':    [Z_COWL, Z_ATOP, Z_B0, Z_B1, Z_QBOT, Z_HATCH],
    'g2':    [Z_COWL, Z_ATOP, Z_B0, Z_B1, Z_QTOP, Z_HATCH],
    'edge':  [Z_COWL + 0.005, Z_ATOP, Z_B0, Z_B1, Z_CTOP, Z_HATCH],
    'centre': [0.730, Z_ATOP - 0.01, Z_B0, Z_B1, Z_CTOP - 0.02, Z_HATCH],
}
G_COUNTS = [10, 9, 1, 11, 12]
G_GLASS_END = G_COUNTS[4] - 1        # hatch glass columns (the last one is the body-colour lip to Z_HATCH)
G_GLASS_T = (Z_GBOT - Z_CTOP) / (Z_HATCH - Z_CTOP)


def _col_t(k, s):
    """knot parameter of column s in knot span k: uniform, except over the hatch, where the column G_GLASS_END
    lands on the glass's lower edge"""
    n = G_COUNTS[k]
    if k == len(G_COUNTS) - 1:
        return G_GLASS_T * s / G_GLASS_END
    return s / n


def _knot_z(name, i_knot, t):
    k = G_KNOTS[name]
    if i_knot == 4 and t < 1.0 and k[4] == Z_QBOT:
        # The last exposed station follows the glass bottom all the way
        # to the belt. A shorter run here otherwise ends almost on the deck.
        return lerp(Z_QBOT, Z_GBOT, t / G_GLASS_T)
    return lerp(k[i_knot], k[i_knot + 1], t)


def _sail_crown(z):
    # The original rail stands proud near the middle of the hatch.
    return .003 * smoothstep(-1.20, -1.48, z) * smoothstep(Z_QBOT, -1.51, z)


def greenhouse_grid():
    """rows[j][i]: j = g0, g1, gq, g2, round-over to the edge (2), across the top (G_TOP_SUBS); i along the knots"""
    cols = []          # (knot index, t)
    for k, n in enumerate(G_COUNTS):
        for s in range(n):
            cols.append((k, _col_t(k, s)))
    cols.append((len(G_COUNTS) - 1, 1.0))
    rows = []
    kinds = []
    for name, fn in G_ROWS:
        row = []
        for k, t in cols:
            z = _knot_z(name, k, t)
            x, y = fn(z)
            row.append((x, y, z))
        rows.append(row)
        kinds.append(name)
    # round-over from the rail (g2) to the glass edge: a quadratic bend bulging out and up
    for s in (0.35, 0.7):
        row = []
        for k, t in cols:
            z2 = _knot_z('g2', k, t)
            ze = _knot_z('edge', k, t)
            z = lerp(z2, ze, s)
            x2, y2 = g_rail(z)
            xe, ye = g_top(z, 0.0)
            # Preserve the crown of the staggered profiles (up to 13 mm)
            # without folding the rail over the quarter window.
            cx, cy = lerp(x2, xe, 0.30), lerp(y2, ye, 0.65) + .031 * (ze - z2)
            x = (1 - s) ** 2 * x2 + 2 * (1 - s) * s * cx + s * s * xe
            y = (1 - s) ** 2 * y2 + 2 * (1 - s) * s * cy + s * s * ye
            y += _sail_crown(z)
            row.append((x, y, z))
        rows.append(row)
        kinds.append('round')
    for q in range(G_TOP_SUBS + 1):
        s = q / G_TOP_SUBS
        row = []
        for k, t in cols:
            sq = s
            if q == 1 and k == 4:
                sq = lerp(0.075, 0.055, t)             # the hatch glass's narrow body-colour frame
            z = lerp(_knot_z('edge', k, t), _knot_z('centre', k, t), sq)
            x, y = g_top(z, sq)
            row.append((x, y, z))
        rows.append(row)
        kinds.append('edge' if q == 0 else ('centre' if q == G_TOP_SUBS else 'top'))
    # Seat the exposed foot of the A-pillar just under the rear of the
    # bonnet. Forward views could see through between the two lofts.
    for row in rows[1:kinds.index('edge') + 1]:
        x, y, z = row[0]
        row[0] = x, y - .002, z + .003
    _conform_end(rows, cols)
    rows = [[tail_warp(p) for p in row] for row in rows]
    return rows, kinds, cols


Z_SAIL_END = -1.90      # from here back the sail and the hatch glass's lower corners roll onto the hull's deck


def _profile_at(pts, s):
    """point at normalised arc length s along a 2-D polyline"""
    d = [0.0]
    for a, b in zip(pts[:-1], pts[1:]):
        d.append(d[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    L = s * d[-1]
    for k in range(1, len(d)):
        if L <= d[k] or k == len(d) - 1:
            t = 0.0 if d[k] - d[k - 1] < 1e-12 else min(1.0, (L - d[k - 1]) / (d[k] - d[k - 1]))
            return lerp(pts[k - 1][0], pts[k][0], t), lerp(pts[k - 1][1], pts[k][1], t)


def _conform_end(rows, cols):
    """the greenhouse's last column must lie on the hull's section at Z_HATCH (the deck behind it rolls from the
    shoulder over the chamfered corner to the centre, r06): over the sail's last stretch every greenhouse column is
    pulled onto the hull's section (h8 → h10) at the same normalised arc length, fully at Z_HATCH"""
    last = len(G_COUNTS) - 1
    # Measure the common end section once. Earlier columns cut the rail
    # and roof at different z, which distorts their apparent arc lengths.
    rim = [row[-1] for row in rows]
    d = [0.0]
    for a, b in zip(rim, rim[1:]):
        d.append(d[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    for i, (k, _) in enumerate(cols):
        if k != last:
            continue
        col = [row[i] for row in rows]
        for j, (x, y, z) in enumerate(col):
            w = smoothstep(Z_SAIL_END, Z_HATCH, z)
            if w <= 0.0:
                continue
            pts, band = section(HULL, HULL_ORDER, HULL_CREASE, HULL_SUB, z)
            prof = pts[band.index(8):]
            tx, ty = _profile_at(prof, d[j] / d[-1])
            rows[j][i] = (lerp(x, tx, w), lerp(y, ty, w), z)


def greenhouse_material(kinds, j, col):
    """material of the face from row j (to j + 1) in column `col` (knot index, t)"""
    k, _ = col
    kind = kinds[j]
    if kind == 'g0':                      # belt weatherstrip (doors and quarter window; the sail is body colour)
        return 'trim' if k <= 3 else 'paint'
    if kind == 'g1':                      # the side glass up to its top edge
        if k in (0, 1):
            return 'glass'
        if k == 2:
            return 'trim'                 # B-pillar
        if k == 3:
            return 'glass'                # quarter window
        return 'paint'                    # the sail
    if kind == 'gq':                      # the top edge to the rail: the door's black sash, the C-pillar's panel
        return 'trim' if k <= 2 else 'paint'
    if kind in ('g2', 'round'):
        return 'paint'
    # across the top: windscreen, roof, hatch glass
    if k == 0:
        return 'glass'
    if k == 4:
        # the hatch glass sits inside a narrow body-colour frame (the first strip in from the edge) and stops at
        # Z_GBOT, ~0.1 m short of the hatch's rear edge
        return 'paint' if kind == 'edge' or col[1] >= G_GLASS_T - 1e-6 else 'glass'
    return 'paint'


def _bridge(mesh, a, b, axis, mat='paint'):
    """Join two polylines running in decreasing x or z. Choose the next
    triangle by the midpoint along the run. The lines may share an end."""
    i = j = 0
    while i + 1 < len(a) or j + 1 < len(b):
        u, v = a[i], b[j]
        if j + 1 == len(b) or (i + 1 < len(a) and u[axis] + a[i + 1][axis] > v[axis] + b[j + 1][axis]):
            i += 1
            w = a[i]
        else:
            j += 1
            w = b[j]
        if u != v:
            mesh.face([u, w, v], mat)


def build_greenhouse(mesh):
    rows, kinds, cols = greenhouse_grid()
    first = sum(G_COUNTS[:3])
    sail = first + G_COUNTS[3]

    def mat(i, j):
        if (i >= first and kinds[j] in ('g2', 'round')) or (i >= sail and j == 0):
            return None
        return greenhouse_material(kinds, j, cols[i])

    # Roll the sail into the roof with a small chamfer. Use the cross
    # section at each rail station rather than following the skewed columns.
    j_rail = kinds.index('g2')
    rail = rows[j_rail]
    curve = rows[kinds.index('round')]
    shoulder = [rail[first]]
    for i in range(first + 1, len(rail) - 1):
        z = rail[i][2]
        a, b = next((a, b) for a, b in zip(curve, curve[1:]) if a[2] >= z >= b[2])
        c = Vector(a).lerp(Vector(b), (z - a[2]) / (b[2] - a[2]))
        p = Vector(rail[i])
        lo = Vector(rows[j_rail - 1][i]) - p
        hi = c - p
        d = min(.005, .35 * min(hi.length, lo.length))
        rail[i] = tuple(p + lo.normalized() * d)
        q = p + hi.normalized() * d
        q.y += .5 * _sail_crown(z)
        shoulder.append(tuple(q))
    mesh.grid([row[:-1] for row in rows], mat)
    _bridge(mesh, rail[first:-1], shoulder, 2)
    # At the quarter window's tip the rail and glass columns are 860 mm
    # apart along z. Connect neighbours along the car, not across that skew.
    for j, kind in enumerate(kinds):
        if kind in ('g2', 'round'):
            _bridge(mesh, shoulder if kind == 'g2' else rows[j][first:-1], rows[j + 1][first:-1], 2)
    # Both remaining edges meet the hull vertex for vertex. Their
    # intermediate samples do not coincide with the window grid.
    pts, band = ring(Z_HATCH)
    deck = [tail_warp((x, y, Z_HATCH)) for x, y in pts[band.index(8):]]
    belt = [tail_warp((*g_belt(z), z)) for z in hull_columns() if Z_HATCH <= z <= Z_QBOT]
    _bridge(mesh, belt, rows[1][sail:-1], 2)
    end = [row[-2] for row in rows[1:]]
    end.insert(j_rail, shoulder[-1])
    _bridge(mesh, deck, end, 0)
    return rows, kinds, cols


# ---------------------------------------------------------------- wheel arches

def arch_centre(front):
    return (R_TYRE + ARCH_DY, ZF if front else ZR)


ARCH_P = 3.2                   # superellipse exponent of the arch outline (2 = round; the AE86's arches are squarish)


def arch_point(a, r=ARCH_R, front=True):
    """the arch outline at angle a from the top (+ towards the front): (y, z)"""
    cy, cz = arch_centre(front)
    c, s = math.cos(a), math.sin(a)
    e = 2.0 / ARCH_P
    return cy + r * math.copysign(abs(c) ** e, c), cz + r * math.copysign(abs(s) ** e, s)


def cut_arches(hull):
    """the arch openings (both sides), cut out of the mirrored hull → new Mesh"""
    cutters = []
    n = 72
    for front in (True, False):
        for s in (1, -1):
            c = K.Mesh('cut')
            ring = [arch_point(2 * math.pi * k / n, front=front) for k in range(n)]
            x0, x1 = s * 0.54, s * 1.16
            a = [(x0, y, z) for y, z in ring]
            b = [(x1, y, z) for y, z in ring]
            cy, cz = arch_centre(front)
            c.face(a, 'paint', out=(-s, 0, 0), smooth=False)
            c.face(b, 'paint', out=(s, 0, 0), smooth=False)
            for k in range(n):
                k2 = (k + 1) % n
                mid = ((a[k][1] + a[k2][1]) / 2 - cy, (a[k][2] + a[k2][2]) / 2 - cz)
                c.face([a[k], a[k2], b[k2], b[k]], 'paint', out=(0, mid[0], mid[1]), smooth=False)
            cutters.append(c)
    import bmesh
    cut = K.boolean_cut(hull, cutters)
    # At the arch intersections the exporter's ear clipping leaves very thin
    # triangles. Their winding can flip when the GLB positions are quantised.
    polys = [f for f in cut.bm.faces if len(f.verts) > 4 and abs(K.G(f.calc_center_median()).x) > .70]
    bmesh.ops.triangulate(cut.bm, faces=polys, ngon_method='BEAUTY')
    return cut


ARCH_A = math.radians(100)     # the arch spans ±100° from the top (meets the sill)


def arch_parts(liner, lip, bvh):
    """wheel-well liners and the black arch lips (left side; mirrored with the rest)"""
    for front in (True, False):
        cy, cz = arch_centre(front)
        n = 40
        angs = [-ARCH_A + 2 * ARCH_A * k / n for k in range(n + 1)]
        # liner: from the inner wall (x = 0.50) out to the body side
        # Sit just inside the boolean cut. Its wall already spans the original
        # arch radius. The outer edge of this liner meets the moulding's return.
        lip_r = ARCH_R - .005
        rows = [[(x, *arch_point(a, lip_r, front)) for a in angs] for x in (.50, .66, .775)]
        liner.grid(rows, 'interior', flip=True)
        liner.face(rows[0], 'interior', out=(1, 0, 0), smooth=False)
        # lip: a flared moulding round the opening, on the body surface
        # (radial out, proud of the body). 11 mm proud at most: with 22 the car was 1,646 mm wide over the lips,
        # the catalogue's 1,625 is the widest fixed point (the side mouldings: 1,623 here)
        # A ray inside the hole would find the far wall. Carry the start
        # of the lip out from the liner to the measured skin just above it.
        lip_rows = [rows[-1]]
        for dr, dx in ((-.005, .004), (.010, .011), (.034, .009), (.050, -.001)):
            row = []
            for a in angs:
                y, z = arch_point(a, ARCH_R + dr, front)
                sample = arch_point(a, ARCH_R + max(.010, dr), front)
                h = K.hit(bvh, (1.3, *sample), (-1, 0, 0))
                xb = h[0].x if h is not None and h[0].x > .70 else .80
                row.append((xb + dx, y, z))
            lip_rows.append(row)
        lip.grid(lip_rows, 'trim', flip=True)



# ---------------------------------------------------------------- nose and tail faces


def _join_end(mesh, rows, mat, z):
    """Join the end panel to the actual side vertices. Its regular height samples
    do not coincide with the side creases, especially at the recessed nose."""
    front = z == Z_NOSE
    mesh.grid(rows, mat, flip=not front)
    points, band = ring(z)
    outer = [tail_warp((x, y, z)) for x, y in points[band.index(1):band.index(7) + 1]]
    inner = [r[-1] for r in rows]
    i = j = 0
    while i < len(inner) - 1 or j < len(outer) - 1:
        a, b = inner[i], outer[j]
        if j == len(outer) - 1 or (i < len(inner) - 1 and inner[i + 1][1] + a[1] < outer[j + 1][1] + b[1]):
            i += 1
            c = inner[i]
        else:
            j += 1
            c = outer[j]
        y = (a[1] + b[1] + c[1]) / 3
        if front:
            name = 'paint' if y > .735 else ('trim' if y > .60 else 'interior')
        else:
            name = 'paint' if y > Y_BAND else ('trim' if y > Y_RBUMP else 'interior')
        mesh.face([a, b, c], name, out=(0, 0, 1 if front else -1))


# The inner wall of each pop-up well meets this corner of the front panel.
SILL_Y, SILL_INSET = .728, .012


def build_nose(mesh):
    """A recessed grille in the centre and a sill below each moving lamp.
    Only the grille reaches the height of the hood lip. The sill stands proud
    enough to hide the folded lens but leaves room for the bezel to rise."""
    pts, band = ring(Z_NOSE)
    top = list(reversed(pts[band.index(7):]))
    inner = len(top) - 1 - sum(HULL_SUB[j] for j in LID_BANDS)
    # A return from the back of the grille to the inner edge of the opening.
    xs = [x for x, y in top]
    xs[-1] -= .002
    xs.insert(inner, xs[inner] - .004)
    rows = []
    for y in (.335, .50, .60, .66, .695, SILL_Y):
        row = []
        for i, x in enumerate(xs):
            z = .024 + .015 * smoothstep(.66, .695, y) if i <= inner else SILL_INSET
            row.append((x, y, Z_NOSE - z))
        rows.append(row)

    _join_end(mesh, rows, lambda i, j: 'trim' if rows[j][i][1] >= .60 else 'interior', Z_NOSE)
    # Bridge the extra sill samples to the original floor. A single
    # polygon here produces slivers which flip during quantisation.
    foot = [(x, y, Z_NOSE) for x, y in pts[:band.index(1) + 1]]
    _bridge(mesh, rows[0][::-1], foot[::-1], 0, 'interior')
    grille = rows[-1][:inner + 1]
    lip = [(x, y - .019, Z_NOSE - .024) for x, y in top[:inner + 1]]
    hood = [(x, y, Z_NOSE) for x, y in top[:inner + 1]]
    mesh.grid([grille, lip], 'trim')
    mesh.grid([lip, hood], 'paint')
    # Fold the upper edge of the sill back into the opening.
    sill = [rows[-1][inner + 1:]]
    for dy, dz in ((.004, -.001), (.005, -.004), (.001, -.006)):
        sill.append([(x, y + dy, z + dz) for x, y, z in sill[0]])
    mesh.grid(sill, 'trim')
    mesh.face([grille[-1], lip[-1], hood[-1]] + [r[0] for r in sill], 'trim', out=(1, 0, 0), smooth=False)
    mesh.face([(*top[-1], Z_NOSE)] + [r[-1] for r in sill], 'trim', out=(-1, 0, 0), smooth=False)


TAIL_LEVELS = [0.31, 0.40, Y_RBUMP - 0.01, 0.535, 0.585, 0.64, 0.70, 0.735, Y_BAND, 0.785, 0.81]


def tail_rows(n_top=7):
    """the rear face: rows at fixed heights (level lines: the lamp band and the hatch panel's lower edge), then rows
    blending into the top edge (hatch top centre → the rounded corner)"""
    pts, band = ring(Z_TAIL)
    k7 = band.index(7)
    top = list(reversed(pts[k7:]))
    side = pts[:k7 + 1]
    nu = len(top) - 1

    def side_x(y):
        for a, b in zip(side[:-1], side[1:]):
            if a[1] <= y <= b[1] or b[1] <= y <= a[1]:
                t = 0 if abs(b[1] - a[1]) < 1e-9 else (y - a[1]) / (b[1] - a[1])
                return K.lerp(a[0], b[0], t)
        return side[-1][0] if y > side[-1][1] else side[0][0]
    rows = []
    for y in TAIL_LEVELS:
        xr = side_x(y)
        rows.append([(xr * i / nu, y, Z_TAIL) for i in range(nu + 1)])
    base = rows[-1]
    yl = TAIL_LEVELS[-1]
    corner = top[-1]
    for k in range(1, n_top + 1):
        t = k / n_top
        row = []
        for i in range(nu + 1):
            tx, ty = top[i]
            if i == nu:
                y = K.lerp(yl, corner[1], t)
                row.append((side_x(y), y, Z_TAIL))
            else:
                row.append((K.lerp(base[i][0], tx, t), K.lerp(yl, ty, t), Z_TAIL))
        rows.append(row)
    return [[tail_warp(p) for p in row] for row in rows]


def build_tail(mesh):
    """the rear face of the hull: dark behind the bumper, the black lamp band (lamps and garnish sit on it), the body-
    colour hatch panel above"""
    rows = tail_rows()

    def mat(i, j):
        y = (rows[j][i][1] + rows[j + 1][i][1]) / 2
        if y < Y_RBUMP:
            return 'interior'
        return 'trim' if y < Y_BAND else 'paint'
    _join_end(mesh, [r[:-1] for r in rows], mat, Z_TAIL)


# ---------------------------------------------------------------- bumpers


def sweep(mesh, path, profile, mat_fn, flip=False, front=True):
    """
    a profile swept along a plan path: path [(x, z)] (from the centre line outwards), profile [(out, y)] with `out`
    along the path's outward horizontal normal; mat_fn(i, j) for the face between path points i, i+1 and profile
    points j, j+1
    """
    n = len(path)
    rows = []
    for out, y in profile[:-1]:
        row = []
        for i in range(n):
            a = path[max(0, i - 1)]
            b = path[min(n - 1, i + 1)]
            tx, tz = b[0] - a[0], b[1] - a[1]
            l = math.hypot(tx, tz)
            # outward normal: rotate the tangent (pointing from the centre outwards/backwards) to the right
            nx, nz = (-tz / l, tx / l) if front else (tz / l, -tx / l)
            offset = out
            if front and out < -.035 and y > .60:
                # The top of the returned bumper tucks inside the wing. Keep it
                # outside the well, clear of the lamp when it folds down.
                offset = lerp(out, -.035, smoothstep(.70, .99, nx))
            z = path[i][1] + nz * offset
            if front and i == n - 1 and y > .5:
                # Follow the flared arch under the end of the white bar.
                dy = y - FACE_DROP - arch_centre(True)[0]
                end = ZF + ((ARCH_R + .035) ** ARCH_P - dy ** ARCH_P) ** (1 / ARCH_P)
                w = smoothstep(.5, .59, y)
                z = lerp(z, end, w)
                offset -= .004 * w
            row.append((path[i][0] + nx * offset, y, z))
        rows.append(row)
    # The underside turns in farther than the corner radius. Offsetting it
    # along the normals folds both corners back on themselves. Contract
    # this last run towards the centre and the end at the wheel instead.
    out, y = profile[-1]
    half, end = path[-1]
    depth = abs(path[0][1] - end)
    rows.append([(x * (1 + out / half), y, end + (z - end) * (1 + out / depth)) for x, z in path])
    mesh.grid(rows, mat_fn, flip=flip)
    return rows


def _plan(front, z_face, z_end, half, r_corner, bow, n_front=10, n_corner=8, n_side=6, x_knots=()):
    """plan path from the centre line round the corner and back along the side (x ≥ 0); x_knots: extra points on the
    face (material splits)"""
    s = 1 if front else -1
    pts = []
    xc = half - r_corner
    xs = sorted(set([xc * k / n_front for k in range(n_front + 1)] + [x for x in x_knots if 0 < x < xc]))
    for x in xs:
        pts.append((x, z_face - s * bow * (x / half) ** 2))
    zc = z_face - s * bow * (xc / half) ** 2 - s * r_corner
    for k in range(1, n_corner + 1):
        a = (math.pi / 2) * k / n_corner
        pts.append((xc + r_corner * math.sin(a), zc + s * r_corner * math.cos(a)))
    z0 = pts[-1][1]
    for k in range(1, n_side + 1):
        pts.append((half, K.lerp(z0, z_end, k / n_side)))
    return pts


# front bumper: (outward offset from the plan path, y) from the top back edge, over the white bar, down the black face
# (outward offset, height) before front_drop: the body-colour bar (0.52-0.63 m after the drop) over a groove, the
# black apron set back and leaning in, a small lip at the bottom
F_BUMPER_PROFILE = [(-0.062, 0.625), (-0.050, 0.680), (-0.030, 0.694), (-0.002, 0.694), (0.008, 0.687), (0.013, 0.670),
                    (0.014, 0.645), (0.012, 0.618), (0.006, 0.600), (-0.003, 0.590), (-0.008, 0.584), (-0.010, 0.570), (-0.014, 0.500),
                    (-0.020, 0.400), (-0.024, 0.330), (-0.014, 0.300), (-0.016, 0.278), (-0.040, 0.266), (-0.180, 0.270)]
# the bar is its own volume (r04, r09, n44): a narrow top, a dark gap behind it to the grille band (its back face trim)
F_BUMPER_MATS = ['trim'] + ['paint'] * 8 + ['trim'] + ['accent'] * 7 + ['interior']
# n44 / c13 / n08 (the owner's choice): the bar is black across the front; the corners are body colour from the bar's
# top down to its groove (profile point F_WHITE_TO, y 0.59), from F_WHITE_X outwards. Lamp review 2026-11-10: the
# late combination lamps sit right under the groove (r03, n06: a thin dark line between the bar and the lenses), so
# the colour no longer runs down the face to 0.57 (it would cut into the clear lamps' tops)
F_WHITE_X = 0.588
F_WHITE_TO = 9


def _front_bumper_mat(path):
    def mat(i, j):
        m = F_BUMPER_MATS[j]
        if 1 <= j < F_WHITE_TO and (path[i][0] + path[i + 1][0]) / 2 > F_WHITE_X:
            return 'paint'
        return 'accent' if m == 'paint' else m
    return mat
R_BUMPER_PROFILE = [(-0.070, 0.488), (-0.030, 0.494), (-0.008, 0.489), (0.005, 0.476), (0.011, 0.455), (0.010, 0.434),
                    (0.004, 0.424), (-0.004, 0.420), (-0.006, 0.414), (-0.008, 0.380), (-0.012, 0.330), (-0.018, 0.290),
                    (-0.030, 0.262), (-0.060, 0.250), (-0.200, 0.255)]
# r06 / n32: the body-colour face 0.49-0.42 m, a groove, the black lower half 0.42-0.25 m
R_BUMPER_MATS = ['paint'] * 6 + ['trim'] + ['accent'] * 6 + ['interior']


FACE_DROP = .046          # fitted front bumper drop (see hayate_parts._bumper_height)
F_PLAN_HALF, F_PLAN_R = 0.800, 0.085     # front bumper in plan: half width, corner radius
F_PLAN_CORNER = F_PLAN_HALF - F_PLAN_R   # where the face turns into the corner


def bumper_paths():
    zf_end = ZF + ARCH_R + 0.035
    zr_end = ZR - ARCH_R - 0.035
    front = _plan(True, Z_FBUMP, zf_end, F_PLAN_HALF, F_PLAN_R, 0.030, x_knots=(F_WHITE_X,))
    rear = _plan(False, Z_RBUMP, zr_end, 0.820, 0.130, 0.025)
    return front, rear


def build_bumpers(mesh):
    front, rear = bumper_paths()
    fr = sweep(mesh, front, F_BUMPER_PROFILE, _front_bumper_mat(front), flip=True)
    rr = sweep(mesh, rear, R_BUMPER_PROFILE, lambda i, j: R_BUMPER_MATS[j], flip=False, front=False)
    # close the side ends against the arches
    for rows, s in ((fr, 1), (rr, -1)):
        ring_pts = [row[-1] for row in rows]
        mesh.face(ring_pts, 'accent', out=(0, 0, -s), smooth=False)
    return fr, rr


# ---------------------------------------------------------------- front end height
# The side-view tables put the nose too high: on three solved photos (r03, n24, n06; cameras anchored on the wheel
# rims) the hood's front edge is at 0.665-0.68 m, the bumper's body-colour bar at 0.52-0.63, its lower edge at
# 0.20-0.23. The hood (above the fender crease) drops linearly from the cowl to the nose, the face below it ahead of
# the front arch; the fitted field (hayate_ffd) comes after this.
NOSE_DROP_HOOD = 0.085
NOSE_DROP_FACE = 0.065
# the hood's drop grows faster towards the nose (a convex hood line in side view, as on r02, not a straight wedge)
NOSE_EXP = 1.6


def front_drop(G):
    """displacement (N, 3) for game-frame points G (N, 3)"""
    y, z = G[:, 1], G[:, 2]
    ra = np.clip((z - Z_COWL) / (Z_NOSE - Z_COWL), 0.0, 1.0)
    t = np.clip((z - 1.55) / (1.95 - 1.55), 0.0, 1.0)
    rb = t * t * (3 - 2 * t)
    u = np.clip((y - 0.60) / 0.15, 0.0, 1.0)
    s = u * u * (3 - 2 * u)
    d = np.zeros_like(G)
    d[:, 1] = -(NOSE_DROP_HOOD * s * ra ** NOSE_EXP + NOSE_DROP_FACE * (1 - s) * rb)
    return d
