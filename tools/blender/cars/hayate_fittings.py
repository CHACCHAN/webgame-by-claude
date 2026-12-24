"""
What sits in and on the AE86 Trueno's skin (hayate_panels): bumpers, lamps, the pop-up lamps with their pods, glass, arch
lips, mouldings, handles, mirrors, wipers, badges, plates. Places are read off the photographs through their solved cameras
(docs/ASSETS.md; h03, a museum's stock car, is the pattern for the nose and the wheels, c08, c06 and c07 for the front, c10,
c05 and h10 for the tail). Frame: that of hayate_surface.

Every function takes (soup, L): the parts so far and the lines of hayate_panels.lines().
"""
import math

import numpy as np

import fitkit as fk
import hayate_panels as P
import hayate_surface as S
import panelkit as pk
import skinkit as K
import surfkit as sk
from panelkit import CUT, raw, unit
from skinkit import GAP, HOLE, box, cut, put, under

SH, LO, HO = S.SHELL, S.LOWER, S.HOUSE
ramp = sk.ramp
X, Y, BACK = sk.Flat('x'), sk.Flat('y'), sk.Flat('z', -1)


# ---------------------------------------------------------------------------------------------------- bumpers

class Rim:
    """
    A bumper's outermost line seen from above, from the car's middle outwards and round to the wheel (face: 1 at the nose, −1
    at the tail). A place on the bumper is told by its way along this line (s), how far inwards of it (d) and how high (y).
    """

    def __init__(self, pts, face):
        q = np.array(pts, float)
        c = sk.through(np.vstack([q[3:0:-1] * [-1, 1], q]), step=0.001)
        c = c[c[:, 0] > -0.0004]
        c[0, 0] = 0.0
        t = unit(np.gradient(c, axis=0))
        self.c, self.n, self.face = c, np.stack([-t[:, 1], t[:, 0]], 1) * face, face
        self.s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])

    def out(self, s):
        return np.stack([np.interp(s, self.s, self.n[:, 0]), np.zeros(np.shape(s)), np.interp(s, self.s, self.n[:, 1])], -1)

    def __call__(self, s, d, y):
        s, d, y = np.broadcast_arrays(*(np.asarray(v, float) for v in (s, d, y)))
        return np.stack([np.interp(s, self.s, self.c[:, 0]), y, np.interp(s, self.s, self.c[:, 1])], -1) - self.out(s) * d[..., None]

    def where(self, x=None, z=None):
        return float(np.interp(x, self.c[:, 0], self.s) if z is None else np.interp(-z * self.face, -self.c[:, 1] * self.face, self.s))

    def reach(self, body, s, y, far=0.30):
        """how far in of the line a body lies at the height y"""
        O = self(s, -0.004, y)
        return np.linalg.norm(body.shoot(O, -self.out(s), 0.0, far, 150) - O, axis=-1) - 0.004

    def skin(self, S_, rows, tilt, s0):
        """the rows [(d, y)] (numbers or one value per column) over the columns S_, the end at the wheel leaning by tilt(y) and rolled in"""
        e = S_[-1]
        s = np.concatenate([S_, [e + 0.0012, e + 0.0020, e + 0.0020]])
        a = np.concatenate([np.zeros(len(S_)), [0.0014, 0.0042, 0.0220]])
        k = np.clip((s - s0) / (e - s0), 0, 1)
        long_ = lambda v: np.concatenate([np.broadcast_to(np.asarray(v, float), len(S_)), np.full(3, np.broadcast_to(np.asarray(v, float), len(S_))[-1])])
        return np.array([self(s - tilt(long_(y)) * k, long_(d) + a, long_(y)) for d, y in rows])


FRONT = Rim([(0, 2.050), (0.15, 2.049), (0.30, 2.045), (0.42, 2.040), (0.52, 2.034), (0.585, 2.027), (0.630, 2.014), (0.662, 1.994), (0.688, 1.965), (0.708, 1.930), (0.724, 1.890), (0.738, 1.845), (0.750, 1.790),
             (0.761, 1.720), (0.771, 1.640), (0.780, 1.560), (0.790, 1.480), (0.800, 1.410), (0.8075, 1.369), (0.8105, 1.350)], 1)
STERN = Rim([(0, -2.156), (0.20, -2.154), (0.40, -2.148), (0.55, -2.139), (0.66, -2.126), (0.72, -2.108), (0.755, -2.082), (0.778, -2.045), (0.790, -1.998), (0.796, -1.930), (0.800, -1.830), (0.804, -1.720), (0.808, -1.610),
             (0.813, -1.520), (0.818, -1.452), (0.8195, -1.430)], -1)
FRONT_END, STERN_END = 1.3690, -1.4520                                     # where the bands' tips end at the wheels
TILT_F = lambda y: np.interp(y, (0.250, 0.272, 0.316, 0.385, 0.454, 0.518, 0.566), (0.266, 0.243, 0.201, 0.151, 0.096, 0.044, 0.0))      # how far ahead of the tip the edge at the wheel lies, over its height
TILT_R = lambda y: np.interp(y, (0.265, 0.330, 0.400, 0.462, 0.520), (0.150, 0.118, 0.082, 0.047, 0.0))


def front_band(soup, L):
    """the painted band: an upright face, a soft edge, a shelf that runs in to the lamps; between the pods it rises to the slot under the bonnet"""
    R = FRONT
    e, a, b, c = R.where(z=FRONT_END), R.where(x=0.325), R.where(x=0.405), R.where(z=1.80)
    s = np.concatenate([np.linspace(0, a, 12)[:-1], np.linspace(a, b, 26), np.linspace(b, c, 34)[1:], np.linspace(c, e, 15)[1:]])
    x, _, z = R(s, 0, 0).T
    y0 = np.interp(s, [0, R.where(x=0.60), R.where(z=1.90), R.where(z=1.70), e], (0.5045, 0.5045, 0.5120, 0.5195, 0.5185))
    yt = np.interp(s, [0, R.where(x=0.60), R.where(z=1.70), e], (0.5480, 0.5480, 0.5480, 0.5520))
    yi = np.interp(s, [0, R.where(x=0.62), R.where(z=1.86), R.where(z=1.70), e], (0.5650, 0.5650, 0.5600, 0.5560, 0.5640))
    D = R.reach(LO, s, yi) + 0.004
    D = np.where(np.isnan(D), np.nanmin(D), D)
    D = 0.0305 + (D - 0.0305) * ramp(0.338, 0.352, x)
    low = [(0.0200, y0 + 0.0040), (0.0060, y0), (0.0018, y0 + 0.0012), (0.0004, y0 + 0.0046), (0.0, 0.5 * (y0 + yt)), (0.0006, yt), (0.0034, yt + 0.0060)]
    rows = list(low)
    for u in (0.0, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88, 1.0):
        d = 0.0090 + (D - 0.0090) * u
        flat = yt + 0.0096 + (yi - yt - 0.0096) * u + 0.0016 * math.sin(math.pi * u)
        high = np.interp(d, (0.0090, 0.0300), (0.5640, 0.6055))
        zz = R(s, d, 0)[:, 2]
        w = 1 - ramp(-0.012, 0.013, x - (0.372 + (1.990 - zz) * 0.30))
        rows.append((d, flat + (high - flat) * np.where(x < 0.42, w, 0)))
    d, y = rows[-1]
    rows += [(d + 0.0022, y - 0.0012), (d + 0.0030, y - 0.0050), (d + 0.0030, y - 0.0300)]
    put(soup, 'paint', K.out_of(pk.loft(R.skin(s, rows, TILT_F, R.where(z=1.86)), False, deg=48)), 'front_bumper')


LETTERS = {                                                                # the badge's block letters: simple polygons side by side, height 1
    'T': [[(0, 1), (0, 0.72), (0.36, 0.72), (0.36, 0), (0.64, 0), (0.64, 0.72), (1, 0.72), (1, 1)]],
    'R': [[(0, 0), (0.28, 0), (0.28, 1), (0, 1)], [(0.28, 0.75), (1, 0.75), (1, 0.90), (0.90, 1), (0.28, 1)], [(0.72, 0.38), (0.90, 0.38), (1, 0.48), (1, 0.75), (0.72, 0.75)], [(0.28, 0.38), (0.72, 0.38), (0.72, 0.60), (0.28, 0.60)], [(0.46, 0.38), (0.74, 0), (1.04, 0), (0.80, 0.38)]],
    'U': [[(0, 1), (0, 0.10), (0.10, 0), (0.90, 0), (1, 0.10), (1, 1), (0.72, 1), (0.72, 0.25), (0.28, 0.25), (0.28, 1)]],
    'E': [[(0, 0), (0.92, 0), (0.92, 0.24), (0.28, 0.24), (0.28, 0.39), (0.86, 0.39), (0.86, 0.62), (0.28, 0.62), (0.28, 0.76), (0.92, 0.76), (0.92, 1), (0, 1)]],
    'N': [[(0, 0), (0.28, 0), (0.28, 0.60), (0.76, 0), (1.02, 0), (1.02, 1), (0.74, 1), (0.74, 0.42), (0.28, 1), (0, 1)]],
    'O': [[(0.5, 1), (0.10, 1), (0, 0.90), (0, 0.10), (0.10, 0), (0.5, 0), (0.5, 0.25), (0.28, 0.25), (0.28, 0.75), (0.5, 0.75)], [(0.5, 0), (0.90, 0), (1, 0.10), (1, 0.90), (0.90, 1), (0.5, 1), (0.5, 0.75), (0.72, 0.75), (0.72, 0.25), (0.5, 0.25)]],
}
WIDTHS = {'T': 1.0, 'R': 1.04, 'U': 1.0, 'E': 0.92, 'N': 1.02, 'O': 1.0}


def word(text, w, h, gap=0.20):
    """the block letters of a word as polygons, w × h, centred on (0, 0)"""
    x, out = 0.0, []
    for c in text:
        out += [np.array(q, float) + [x, 0] for q in LETTERS[c]]
        x += WIDTHS[c] + gap
    x -= gap
    return [(q - [x / 2, 0.5]) * [w / x, h] for q in out]


def pillow(place, u0, u1, v0, v1, h0, h1, r, nu, nv):
    """a lens as a block over a rectangle of a curved wall: place(u, v, h) → points, its rim rolled by r from h1 down to h0; (P, N, T), uv"""
    t = np.array([0.0, 0.3, 0.65, 1.0]) * r
    U = np.unique(np.concatenate([u0 + t, np.linspace(u0 + r, u1 - r, nu), u1 - t]))
    V = np.unique(np.concatenate([v0 + t, np.linspace(v0 + r, v1 - r, nv), v1 - t]))
    fall = lambda q, a, b: r * (1 - np.sqrt(np.clip(1 - np.clip(1 - np.minimum(q - a, b - q) / r, 0, 1) ** 2, 0, 1)))
    U, V = np.concatenate([[u0], U, [u1]]), np.concatenate([[v0], V, [v1]])
    H = h1 - np.minimum(fall(V, v0, v1)[:, None] + fall(U, u0, u1)[None], 1.3 * r)
    H[[0, -1]] = h0
    H[:, [0, -1]] = h0
    A, B = np.meshgrid(U, V)
    Q = place(A, B, H)
    p = pk.loft(Q, False, deg=50)
    # (loft gives points of its own at creases: the picture's coordinates by the nearest grid point)
    G, uv = Q.reshape(-1, 3), np.stack([(A.ravel() - u0) / (u1 - u0), (B.ravel() - v0) / (v1 - v0)], 1)
    i = np.array([int(np.argmin(((G - q) ** 2).sum(1))) for q in p[0]])
    fn = np.cross(p[0][p[2][:, 1]] - p[0][p[2][:, 0]], p[0][p[2][:, 2]] - p[0][p[2][:, 0]]).sum(0)
    look = place(0.5 * (u0 + u1), 0.5 * (v0 + v1), h1) - place(0.5 * (u0 + u1), 0.5 * (v0 + v1), h0)
    if (fn * look).sum() < 0:
        p = (p[0], -p[1], p[2][:, ::-1])
    return p[:3], uv[i]


def front_bumper(soup, L):
    """band and mask: the black mask lies a centimetre back round lamps and grille, steps out below them and folds under towards the plate"""
    front_band(soup, L)
    R = FRONT
    e, g, k = R.where(z=FRONT_END), R.where(x=0.385), R.where(z=1.86)
    s = np.concatenate([np.linspace(0, g, 16)[:-1], np.linspace(g, R.where(x=0.60), 10)[:-1], np.linspace(R.where(x=0.60), k, 26)[:-1], np.linspace(k, e, 20)])
    z = R(s, 0, 0)[:, 2]
    U = ramp(1.650, 1.950, z)                                              # how much the lower part folds under
    df = 0.0030 + 0.0070 * ramp(1.835, 1.862, z)
    yu, yb = np.interp(z, (1.600, 1.650, 1.950), (0.2555, 0.2620, 0.3860)), np.interp(z, (1.65, 1.95), (0.2460, 0.2500))
    rows = [(df - 0.0002, 0.4362), (0.0028, 0.4338), (0.0010, 0.4322), (0.0004, 0.4295), (0.0006, 0.5 * (0.4295 + yu)), (0.0018, yu + 0.0100), (0.0035, yu + 0.0040)]
    under_ = ((0.00, 0.0070), (0.05, 0.0180), (0.11, 0.0460), (0.16, 0.0610), (0.22, 0.0640), (0.36, 0.0600), (0.385, 0.0510), (0.42, 0.0490), (0.62, 0.0450), (0.665, 0.0440), (0.70, 0.0360), (0.74, 0.0340), (0.92, 0.0330), (0.975, 0.0350), (1.0, 0.0410))
    rows += [(0.0040 + (d - 0.0040) * U, yu + (yb - yu) * f) for f, d in under_]
    rows += [(0.0040 + (0.056 - 0.0040) * U + 0.010, yb - 0.0010), (0.0040 + 0.100 * np.maximum(U, 0.3), yb + 0.0040)]
    black = 'bumper_black'
    put(soup, black, K.out_of(pk.loft(R.skin(s, rows, TILT_F, k), False, deg=36)), 'front')
    o = s >= g - 1e-9
    y0 = np.interp(s[o], [0, R.where(x=0.60), R.where(z=1.90), R.where(z=1.70), e], (0.5045, 0.5045, 0.5120, 0.5195, 0.5185))
    rows = [(df[o] + 0.0040, y0 + 0.0060), (df[o], y0 - 0.0008), (df[o], 0.5 * (0.4362 + y0)), (df[o] - 0.0002, 0.4362)]
    put(soup, black, K.out_of(pk.loft(R.skin(s[o], rows, TILT_F, k), False, deg=36)), 'front')
    # the grille: a box behind the opening, two slats across it, uprights behind them, the radiator
    q = np.linspace(0, g, 17)
    deep = 0.0460
    put(soup, black, fk.facing(pk.loft(np.array([R(q, 0.0028, 0.4338), R(q, deep, 0.4390)]), False), (0, 1, 0)), 'front')
    put(soup, black, fk.facing(pk.loft(np.array([R(q, 0.0060, 0.5046), R(q, deep, 0.5110)]), False), (0, -1, 0)), 'front')
    put(soup, black, fk.facing(pk.polygon(R(np.full(4, g), np.array([0.0028, 0.0060, deep, deep]), np.array([0.4338, 0.5120, 0.5120, 0.4338]))), (-1, 0, 0)), 'front')
    put(soup, 'core', fk.tiled(-0.40, 0.40, 0.4300, 0.5140, (0.080, 0.080), lambda u, v: np.stack([u, v, np.full(np.shape(u), 1.9900)], -1), (0, 0, 1)), 'front', both=False)
    for y in (0.4870, 0.4580):
        prof = ((0.0080, 0.0026), (0.0066, 0.0), (0.0080, -0.0026), (0.0300, -0.0030), (0.0300, 0.0030))
        put(soup, black, K.out_of(pk.loft(np.array([R(q, d, y + v) for d, v in prof] + [R(q, prof[0][0], y + prof[0][1])]), False, deg=40)), 'front')
    for x in np.arange(0, 0.37, 0.0480):
        box(soup, black, R(R.where(x=x), 0.0240, 0.4730), (0.0034, 0.0740, 0.0200), 0.0008, group='front', both=x > 0)
    for w in word('TRUENO', 0.180, 0.0330):
        put(soup, 'badge_white', fk.prism(w, -0.0040, 0.0030, lambda u, v, h: R(np.abs(u), -h + 0.0052, 0.4715 + v) * np.stack([np.sign(u) + (u == 0), 0 * u + 1, 0 * u + 1], -1), r=0.0006, seg=1), 'badge', both=False)
    # indicator and side lamp in one black frame; their screws
    wall = lambda u, v, h: R(u, 0.0100 - h, v)
    a, b, c, d = R.where(x=0.4110), R.where(x=0.5945), R.where(x=0.5975), R.where(z=1.8720)
    for mat, u0, u1, n in (('lens_indicator', a, b, 9), ('headlight', c, d, 26)):
        p, uv = pillow(wall, u0, u1, 0.4400, 0.5050, 0.0005, 0.0088, 0.0032, n, 3)
        put(soup, mat, p, uv=uv * [0.5, 1.0] if mat == 'headlight' else uv)
        ring_ = [(u0 - 0.0035, 0.4372), (u1 + 0.0035, 0.4372), (u1 + 0.0035, 0.5085), (u0 - 0.0035, 0.5085)]
        put(soup, 'lamp_black', fk.facing(pk.loft(np.array([wall(np.linspace(u0 - 0.003, u1 + 0.003, n + 8), v, h) for v, h in ((0.4366, 0.0010), (0.4384, 0.0030), (0.4400, 0.0030))]), False, deg=30), (0.2, 0, 1)))
    for u, v in ((a + 0.0090, 0.4725), (b - 0.0090, 0.4725), (c + 0.0100, 0.4725)):
        put(soup, 'chrome', fk.turn([(0.0042, -0.001), (0.0040, 0.0008), (0.0030, 0.0014), (0.0, 0.0010)], wall(u, v, 0.0088), R.out(u), 14, deg=40)[:3])
    # the slots of the towing eyes in the fold
    for x in (0.4300, 0.4850):
        u = R.where(x=x)
        box(soup, 'u_seal', R(u, 0.0640, 0.3560), (0.0400, 0.0170, 0.0100), 0.0020, group='front', both=True)
    slot(soup, L)


def slot(soup, L):
    """under the bonnet's edge, between the pods: a black tray with two slats and uprights"""
    x = np.linspace(-0.366, 0.366, 41)
    front = FRONT(np.interp(np.abs(x), FRONT.c[:, 0], FRONT.s), 0.0320, 0.0)[:, 2]
    f = L['front_edge']
    ze, ye = np.interp(np.abs(x), f[:, 0], f[:, 2]), np.interp(np.abs(x), f[:, 0], f[:, 1])
    row = lambda y, z: np.stack([x, np.broadcast_to(y, x.shape), z], 1)
    rows = [row(0.6030, front + 0.0010), row(0.5900, front - 0.0060), row(0.5820, front - 0.0300), row(0.5820, ze - 0.0400), row(ye + 0.0200, ze - 0.0600)]
    put(soup, 'u_black', fk.facing(pk.loft(np.array(rows), False, deg=40), (0, 1, 0.4)), 'front', both=False)
    for t, h in ((0.30, 0.0085), (0.68, 0.0045)):                          # their front edges between the band's edge and the bonnet's
        z, y = front + (ze - front) * t, 0.6050 + (ye - 0.6050) * t - h * 0.5
        prof = ((0.0, 0.0024), (0.0022, 0.0), (0.0, -0.0024), (-0.0260, -0.0016), (-0.0260, 0.0036), (0.0, 0.0024))
        put(soup, 'bumper_black', K.out_of(pk.loft(np.array([row(y + b, z + a) for a, b in prof]), False, deg=40)), 'front', both=False)
    for xx in np.arange(0.024, 0.36, 0.0480):
        k = int(np.argmin(np.abs(x - xx)))
        box(soup, 'bumper_black', (xx, 0.6000, 0.5 * (front[k] + ze[k])), (0.0034, 0.0240, 0.0640), 0.0008, group='front', both=True)


def lifted_rows(body, z, rows):
    """points on a flank: rows [(height, how far out of the body)] over the places z"""
    out = []
    for y, h in rows:
        q = body.seen(z, np.broadcast_to(y, z.shape).astype(float), 'x', 1, far=1.3)
        out.append(q + body.normal(q) * np.broadcast_to(h, z.shape)[:, None])
    return np.array(out)


def strips(soup, L):
    """the black between the white's lower edge and the bumpers, ahead of the front wheel and behind the rear one, and under the lamps"""
    for line, lo, z0, z1 in ((L['white_f'], 0.5400, 1.3950, 1.7440), (L['white_r'], 0.4980, -1.9750, -1.4300)):
        q = sk.resample(cut(line, z0, z1, 2), 0.025)
        z, top = q[:, 2], q[:, 1]
        put(soup, 'accent', K.out_of(pk.loft(lifted_rows(LO, z, [(top + (lo - top) * t, 0.0) for t in (0.0, 0.34, 0.67, 1.0)]), False, deg=60)), 'strips')
    R = FRONT
    s = np.linspace(R.where(x=0.355), R.where(z=1.7300), 40)
    top = np.interp(s, [R.where(x=0.36), R.where(x=0.62), R.where(z=1.80), R.where(z=1.73)], (0.5730, 0.5800, 0.5840, 0.5900))
    rows = [R(s, R.reach(LO, s, y) + 0.0020, y) for y in (top, 0.5 * (top + 0.5450), np.full(len(s), 0.5450))]
    put(soup, 'lamp_black', K.out_of(pk.loft(np.array(rows), False, deg=60)))


LIP = ((-0.0016, -0.0010), (-0.0002, 0.0020), (0.0022, 0.0038), (0.0090, 0.0072), (0.0180, 0.0098), (0.0280, 0.0108), (0.0345, 0.0100), (0.0385, 0.0074), (0.0400, 0.0040))       # the arch's black lip: inwards from its line, over the skin


def arch_lips(soup, L):
    for line, c in ((L['arch_f'], P.ARCH_CF), (L['arch_r'], P.ARCH_CR)):
        q = sk.resample(line, 0.020)
        front = c[0] > 0
        q = q[(q[:, 2] < 1.4900) | (q[:, 1] > 0.5550)] if front else q[(q[:, 2] > -1.5000) | (q[:, 1] > 0.5550)]
        n = SH.normal(q)
        s = np.array([0.0, c[1], c[0]]) - q
        s = unit(s - (s * n).sum(1)[:, None] * n)
        rows = [pk.snap(SH, q + s * w) + n * h for w, h in LIP]
        rows += [rows[-1] + [-0.0050, 0, 0] + s * 0.0004, rows[-1] + [-0.0340, 0, 0] + s * 0.0010]
        put(soup, 'accent', K.out_of(pk.loft(np.array(rows), False, deg=60)), 'lips')


MOULD_TOP = sk.Curve((-0.91, 0.5270), (-0.60, 0.5240), (-0.43, 0.5240), (-0.26, 0.5225), (-0.09, 0.5200), (0.08, 0.5170), (0.33, 0.5140), (0.58, 0.5120), (0.89, 0.5110))
MOULD_LOW = sk.Curve((-0.91, 0.4805), (-0.60, 0.4790), (-0.35, 0.4780), (-0.09, 0.4760), (0.08, 0.4730), (0.33, 0.4690), (0.58, 0.4670), (0.89, 0.4660))


def mouldings(soup, L):
    """the painted strip along the flank in three pieces, broken where the door's gaps are"""
    zf, zr = (float(L[k][K.nearest(L[k], (None, 0.4950, None))][2]) for k in ('door_f', 'door_r'))
    prof = ((0.00, -0.0020), (0.00, 0.0042), (0.10, 0.0082), (0.36, 0.0104), (0.42, 0.0104), (0.92, 0.0066), (1.00, 0.0036), (1.00, -0.0020))
    for (a, a1), (b, b1) in (((0.8870, 0.8600), (zf + 0.0030, zf + 0.0030)), ((zf - 0.0030, zf - 0.0030), (zr + 0.0030, zr + 0.0030)), ((zr - 0.0030, zr - 0.0030), (-0.9050, -0.8750))):
        n = max(5, int(abs(a - b) / 0.045))
        t = np.concatenate([[0.0, 0.0], np.linspace(0, 1, n), [1.0, 1.0]])
        h = np.concatenate([[0.0, 0.6], np.full(n, 1.0), [0.6, 0.0]])
        rows = []
        for v, d in prof:
            top, low = a + (b - a) * t, a1 + (b1 - a1) * t
            z = low + (top - low) * v
            y = MOULD_LOW(z) + (MOULD_TOP(z) - MOULD_LOW(z)) * v
            q = LO.seen(z, y, 'x', 1, far=1.3)
            rows.append(q + LO.normal(q) * (np.where(d > 0, d * h, d))[:, None])
        put(soup, 'paint', K.out_of(pk.loft(np.array(rows), False, deg=24)), 'mouldings')


def skirts(soup, L):
    """the black sill's cover: it flares out over the ground between the wheels and dies away ahead of the rear one"""
    q = sk.resample(L['skirt'], 0.040)[::-1]
    z = np.concatenate([q[:, 2], ])
    y1 = q[:, 1]
    x1 = q[:, 0]
    F = ramp(-0.72, -0.46, z)
    y0 = S.FLOOR + (y1 - 0.0100 - S.FLOOR) * (1 - F) * 0.35
    xo = x1 + 0.0015 + (0.8150 - x1 - 0.0015) * F
    row = lambda x, y: np.stack([np.broadcast_to(x, z.shape), y, z], 1)
    rows = [row(x1 - 0.0030, y1 + 0.0010), row(x1 + 0.0024, y1 - 0.0004), row(x1 + 0.0034, y1 - 0.0040), row(x1 + 0.35 * (xo - x1), y1 + 0.40 * (y0 - y1)), row(x1 + 0.80 * (xo - x1), y1 + 0.66 * (y0 - y1)), row(xo, y1 + 0.76 * (y0 - y1)),
            row(xo + 0.0010, y1 + 0.90 * (y0 - y1)), row(xo - 0.0020, y0 + 0.0010), row(xo - 0.0120, y0), row(xo - 0.0900, y0 + 0.0030)]
    V = np.array(rows)
    put(soup, 'bumper_black', K.out_of(pk.loft(V, False, deg=40)), 'skirts')
    for i in (0, -1):
        put(soup, 'bumper_black', fk.facing(pk.polygon(V[:, i]), (0, 0, 1 if V[0, i, 2] > 0 else -1)), 'skirts')


PARTS = {f.__name__: f for f in (front_bumper, strips, arch_lips, mouldings, skirts)}
