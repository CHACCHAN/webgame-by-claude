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
from skinkit import GAP, HOLE, PANE, box, cut, put, under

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


# How the mask folds under below its middle: sections (height, depth) from ahead of the car (z 1.95 and more) round to the wheel. The first
# fold runs level, the two steps under it come down a little towards the wheel and end a hand's breadth before it (c07, c08).
FOLDS = {
    1.950: ((0.3870, 0.0070), (0.3800, 0.0180), (0.3715, 0.0460), (0.3645, 0.0610), (0.3560, 0.0640), (0.3215, 0.0600), (0.3180, 0.0510), (0.3130, 0.0490), (0.2925, 0.0450), (0.2865, 0.0440), (0.2820, 0.0360), (0.2770, 0.0340), (0.2600, 0.0330), (0.2534, 0.0350), (0.2500, 0.0410)),
    1.800: ((0.3920, 0.0055), (0.3860, 0.0130), (0.3770, 0.0290), (0.3660, 0.0390), (0.3540, 0.0420), (0.3165, 0.0430), (0.3120, 0.0340), (0.3070, 0.0320), (0.2865, 0.0300), (0.2805, 0.0290), (0.2760, 0.0220), (0.2710, 0.0200), (0.2580, 0.0190), (0.2520, 0.0210), (0.2485, 0.0270)),
    1.575: ((0.3900, 0.0045), (0.3835, 0.0080), (0.3720, 0.0110), (0.3600, 0.0135), (0.3450, 0.0160), (0.3035, 0.0215), (0.2985, 0.0130), (0.2940, 0.0115), (0.2745, 0.0130), (0.2695, 0.0130), (0.2650, 0.0080), (0.2605, 0.0060), (0.2540, 0.0055), (0.2485, 0.0070), (0.2455, 0.0130)),
    1.490: ((0.3880, 0.0040), (0.3810, 0.0050), (0.3700, 0.0060), (0.3580, 0.0070), (0.3430, 0.0080), (0.3020, 0.0095), (0.2970, 0.0085), (0.2920, 0.0080), (0.2735, 0.0080), (0.2685, 0.0078), (0.2645, 0.0066), (0.2600, 0.0058), (0.2535, 0.0055), (0.2480, 0.0070), (0.2450, 0.0130)),
    1.369: ((0.3870, 0.0040), (0.3800, 0.0042), (0.3690, 0.0044), (0.3570, 0.0046), (0.3420, 0.0048), (0.3010, 0.0050), (0.2960, 0.0050), (0.2910, 0.0050), (0.2730, 0.0050), (0.2680, 0.0050), (0.2640, 0.0050), (0.2595, 0.0050), (0.2530, 0.0052), (0.2480, 0.0070), (0.2450, 0.0130)),
}


def folds(z):
    """the folds' rows [(depth, height)], one value per column of the bumper, whose places along the car are z"""
    k = sorted(FOLDS)
    line = lambda i, j: sk.Curve(*[(q, FOLDS[q][i][j]) for q in k])(np.minimum(z, k[-1]))
    return [(line(i, 1), line(i, 0)) for i in range(len(FOLDS[k[0]]))]


def front_bumper(soup, L):
    """band and mask: the black mask lies a centimetre back round lamps and grille, steps out below them and folds under towards the plate"""
    front_band(soup, L)
    R = FRONT
    e, g, k = R.where(z=FRONT_END), R.where(x=0.385), R.where(z=1.86)
    s = np.concatenate([np.linspace(0, g, 16)[:-1], np.linspace(g, R.where(x=0.60), 10)[:-1], np.linspace(R.where(x=0.60), k, 26)[:-1], np.linspace(k, e, 20)])
    z = R(s, 0, 0)[:, 2]
    df = 0.0030 + 0.0070 * ramp(1.835, 1.862, z)
    under_ = folds(z)
    yu, (dl, yl) = under_[0][1], under_[-1]
    rows = [(df - 0.0002, 0.4362), (0.0028, 0.4338), (0.0010, 0.4322), (0.0004, 0.4295), (0.0006, 0.5 * (0.4295 + yu)), (0.0018, yu + 0.0100), (0.0035, yu + 0.0040)]
    rows += under_ + [(dl + 0.0090 + 0.0160 * ramp(1.55, 1.95, z), yl - 0.0010), (0.0340 + 0.0700 * ramp(1.55, 1.95, z), yl + 0.0040)]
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
    x = np.linspace(-0.3390, 0.3390, 39)                                   # (beyond, the band itself runs in under the bonnet)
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
    for xx in np.arange(0.024, 0.33, 0.0480):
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


# ---------------------------------------------------------------------------------------------------- pop-up lamps, corner lamps

HINGE, CLOSED = np.array([0.5150, 0.7150, 1.7900]), 0.96                    # the pods' axis and how far (radians) they turn down to lie closed
SMOKE = [(0.3700, 0.6262), (0.6362, 0.6325), (0.6320, 0.5755), (0.3655, 0.5655)]     # the smoked panel under a lid's front edge, from ahead
FACE = sk.Flat('z')


def rounded_rect(w, h, r, seg=6, c=(0.0, 0.0)):
    """a rectangle with round corners as 4 × (seg + 1) points: several of them make a loft"""
    a = np.linspace(0, math.pi / 2, seg + 1)
    return np.vstack([np.stack([c[0] + sx * (w / 2 - r) + r * np.cos(a + i * math.pi / 2), c[1] + sy * (h / 2 - r) + r * np.sin(a + i * math.pi / 2)], 1)
                      for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1)))])


def pods(soup, L):
    """
    The pop-up lamps, raised (nodes popup_l, popup_r on their axis): lid and smoked panel as they lie in the closed car, turned up
    about the axis; the black cheeks, the frame and the lamp under them. The well they sink into belongs to the body.
    """
    c, s = math.cos(CLOSED), math.sin(CLOSED)
    turned = lambda A: np.stack([A[:, 0], A[:, 1] * c + A[:, 2] * s, A[:, 2] * c - A[:, 1] * s], 1)

    def pod(mat, part, uv=None, closed=False):
        if isinstance(part, pk.Panel):                                     # (a raised lid stands in the light: its edge is not the inside of a gap)
            part, uv = (part.P, part.N, part.T), np.stack([np.ones(len(part.P)), pk.seam_v(np.maximum(part.d, 0.0080))], 1)
        p, n, t = part[:3]
        p, n = (turned(p - HINGE), turned(n)) if closed else (p - HINGE, n)
        for node in ('popup_l', 'popup_r'):
            soup.add(mat, (p, n, t), uv=uv, node=node, group='pods', mirror=node == 'popup_r')
    lid = P.lid(L)
    pod('paint', lid, closed=True)
    o = np.array(sk.rounded(SMOKE, [0.0045] * 4, 4))
    line = LO.seen(o[:, 0], o[:, 1], 'z', 1, far=2.6)
    p = pk.panel(LO, FACE, fk.loop_of(fk.dense(line, 0.012), raw(0.0024, 0.0200, seg=2)), h=0.05, tol=0.0003, bend=3.0, turn=24)
    back = p.rings[0]['end']
    p = fk.lifted(p, LO, 0.0012)
    pod('lens_smoke', p, uv=K.boxed(p[0], (SMOKE[3][0], SMOKE[3][1]), (SMOKE[1][0], SMOKE[1][1])), closed=True)
    pod('lamp_black', fk.facing(pk.polygon(back), (0, 0, -1)), closed=True)
    # the frame, the ring, the lamp
    at = lambda w, h, r, z: np.column_stack([rounded_rect(w, h, r, c=(0.5125, 0.0)), np.full(28, z)]) * [1, 1, 1] + [0, 0, 0]
    lay = lambda rows, y: np.array([at(*v) + [0, y - 0.0070, -0.0080] for v in rows])      # (behind the smoked panel when the lid is down)
    pod('lamp_black', K.out_of(pk.loft(lay([(0.2250, 0.1850, 0.0120, 1.9250), (0.2250, 0.1850, 0.0120, 1.9690), (0.2236, 0.1836, 0.0113, 1.9714), (0.2205, 0.1805, 0.0100, 1.9722)], 0.6925), True, deg=48)))
    a, b = lay([(0.2205, 0.1805, 0.0100, 1.9722)], 0.6925), lay([(0.2165, 0.1590, 0.0300, 1.9712), (0.2120, 0.1540, 0.0290, 1.9630), (0.2112, 0.1532, 0.0287, 1.9500)], 0.6910)
    pod('lamp_black', fk.facing(pk.loft(np.concatenate([a, b]), True, deg=30), (0, 0, 1)))
    pod('chrome', fk.facing(pk.loft(lay([(0.2112, 0.1532, 0.0287, 1.9560), (0.2110, 0.1530, 0.0286, 1.9632), (0.2090, 0.1510, 0.0278, 1.9652), (0.2040, 0.1460, 0.0262, 1.9648), (0.2006, 0.1426, 0.0250, 1.9606)], 0.6910), True, deg=50), (0, 0, 1)))
    k = np.array([1.0, 0.985, 0.95, 0.86, 0.70, 0.48, 0.24])
    q = np.array([at(0.2010 * v, 0.1430 * v, 0.0250 * v, 1.9606 + 0.0120 * (1 - v ** 2.4)) + [0, 0.6840, -0.0080] for v in k])
    q[:, :, 0] = 0.5125 + (q[:, :, 0] - 0.5125)
    p, n, t = pk.loft(q, True, caps=(False, True), deg=80)[:3]
    p, n, t = fk.facing((p, n, t), (0, 0, 1))
    pod('popup_lens', (p, n, t), uv=np.stack([(p[:, 0] - 0.4120) / 0.2010, (p[:, 1] - 0.6125) / 0.1430], 1))
    # the cheeks: from the frame's side edges back to the lid's rim and down to the axis; the plate over the frame
    v = np.linspace(0, 1, 9)
    raise_ = lambda A: turned(A - HINGE) + HINGE
    for x0, line, sgn in ((0.6250, L['lid_side'][::-1], 1), (0.4000, L['lid_in'][L['lid_in'][:, 2] > 1.8080][::-1], -1)):
        line = K.shifted(line, LO, 0.0042, (-sgn, 0, 0.35))                    # (inside the lid's flange)
        edge = raise_(line - LO.normal(line) * 0.0070)
        low = edge[-1] * [1, 0, 1] + [0, 0.6250, 0.0100]
        rear = sk.resample(np.vstack([edge, low]), 0.004)
        rear = rear[np.linspace(0, len(rear) - 1, len(v)).round().astype(int)]
        fore = np.stack([np.full(len(v), x0), 0.7760 - 0.1800 * v, np.full(len(v), 1.9520)], 1)
        rows = [fore, fore + (0.0010 * sgn, 0, -0.0100)]
        rows += [rows[1] + (rear - rows[1]) * g + [0.0030 * sgn * math.sin(math.pi * g), 0, 0] for g in (0.2, 0.4, 0.6, 0.8, 1.0)]
        cheek = fk.facing(pk.loft(np.array(rows), False, deg=50), (sgn, 0, 0))
        pod('lamp_black', cheek)
        for i, j in ((3, 2), (5, 4)):
            q = rows[i][j]
            pod('satin_black', fk.turn([(0.0062, -0.0010), (0.0060, 0.0012), (0.0042, 0.0024), (0.0, 0.0024)], q, (sgn, 0, 0), 12, deg=50)[:3])
    x = np.array([0.3990, 0.5125, 0.6240])
    row = lambda y, z: np.stack([x, np.full(3, y), np.full(3, z)], 1)
    pod('lamp_black', fk.facing(pk.loft(np.array([row(0.7745, 1.9600), row(0.7790, 1.9420), row(0.7830, 1.9220)]), False), (0, 1, 0)))
    # the well
    a, b = L['lid_side'], L['lid_in'][::-1]
    q = np.vstack([a - LO.normal(a) * 0.0040, [(0.6360, 0.5720, 1.9280), (0.3640, 0.5620, 1.9540)], b - LO.normal(b) * 0.0040])
    q = sk.resample(np.vstack([q, q[:1]]), 0.030)[:-1]
    low = q * [1, 0, 1] + [0, 0.4900, 0]
    put(soup, 'u_black', K.into(pk.loft(np.array([q, 0.5 * (q + low), low]), True, deg=50), (0.5100, 0.6000, 1.8700)), 'under')
    put(soup, 'u_black', fk.facing(pk.polygon(low), (0, 1, 0)), 'under')


def corner_lamp(soup, L):
    """the lamp round the front corner: a black frame, a smoky clear end, dark amber with a fine grid"""
    low = K.space_line([(0.6370, 0.5780, 1.9415), (0.6560, 0.5760, 1.9240), (0.6770, 0.5740, 1.8750), (0.7000, 0.5770, 1.8070), (0.7210, 0.5830, 1.7480), (0.7240, 0.5920, 1.7420)], LO)
    fore = K.front_line([(0.6370, 0.5780), (0.6385, 0.6345)], LO, smooth=False)
    loop = sk.chain((L['lamp_top'], HOLE), (fore[::-1], HOLE), (low, HOLE), (cut(L['lamp_rear'], lo=0.5950, axis=1), HOLE))
    chart = sk.Globe((0.30, 0.45, 1.56), 1, 0.8)
    base = pk.panel(LO, chart, loop, h=0.05, tol=0.0003, bend=3.0, turn=24)
    put(soup, 'lamp_black', fk.lifted(base, LO, -0.0008))
    ring = pk.snap(LO, base.rings[0]['P'])
    o = fk.inset(LO, ring, lambda Q: 0.0060)
    p = fk.plaque(LO, chart, o, 0.0026, 0.0024, 0.0060, seg=3)
    a, b = np.array([0.6365, 1.9415]), np.array([0.7285, 1.7440])
    e = (b - a) / np.linalg.norm(b - a)
    u = ((p[0][:, [0, 2]] - a) @ e) / np.linalg.norm(b - a)
    put(soup, 'lens_corner', p[:3], uv=np.stack([np.clip(u, 0, 1), np.clip((p[0][:, 1] - 0.5760) / 0.0700, 0, 1)], 1))
    c = LO.seen(np.array([1.8930]), np.array([0.6060]), 'x', 1, far=1.3)[0]
    n = LO.normal(c[None])[0]
    put(soup, 'chrome', fk.turn([(0.0036, 0.0010), (0.0034, 0.0032), (0.0022, 0.0038), (0.0, 0.0034)], c, n, 12, deg=40)[:3])


# ---------------------------------------------------------------------------------------------------- the tail

PROUD = lambda x: 0.0020 + 0.0140 * (1 - ramp(0.560, 0.735, np.abs(x)))     # how far garnish and lamps stand out of the hatch's face
TAIL = sk.Body(lambda x, y, z: S.lower(x, y, z) - PROUD(x))
ROUND = sk.Globe((0.0, 0.60, -1.55), -1, 0.70)
GARNISH = lambda x: (0.7350 - 0.0005 * ramp(0.60, 0.73, x), 0.7790 + 0.0005 * ramp(0.60, 0.73, x))        # its lower and upper edge
FLOOR_OF_LAMPS = lambda x: np.interp(x, (0.285, 0.50, 0.66, 0.735, 0.748), (0.6375, 0.6340, 0.6305, 0.6290, 0.6300))
CELLS = (0.2860, 0.3580, 0.6190)                                           # where the lamp's cells begin: clear, red, amber


def across(body, xs, y, z0=-1.0):
    """points on a tail body over the places xs from the middle outwards, y a number or one per place"""
    return body.seen(np.asarray(xs, float), np.broadcast_to(y, np.shape(xs)).astype(float), 'z', -1, far=2.7)


def round_the_corner(body, y, x0, z1, n=60):
    """a level line on a tail body from x0 round the corner to z1 on the flank"""
    c = np.array([0.55, -1.86])                                            # seen from a point in the corner's bend
    a0, a1 = math.atan2(x0 - c[0], 2.13 + c[1]), math.pi / 2 + 0.25
    out = []
    for a in np.linspace(a0, a1, n):
        d = np.array([math.sin(a), 0, -math.cos(a)])
        o = np.array([c[0], y if np.isscalar(y) else 0, c[1]])
        q = body.shoot((o + d * 0.42)[None], -d[None], 0.0, 0.42, 200)[0]
        out.append(q)
    q = np.array(out)
    return q[q[:, 2] <= z1 + 1e-4]


def edge_line(body, height, x0, z1, n=70):
    """a line on a tail body whose height is told by x, from x0 round the corner to z1"""
    q = round_the_corner(body, 0.70, x0, z1, n)
    for _ in range(3):
        y = height(q[:, 0])
        d = np.stack([q[:, 0] - 0.55, 0 * y, q[:, 2] + 1.86], 1)
        d = unit(d)
        o = np.stack([np.full(len(y), 0.55), y, np.full(len(y), -1.86)], 1)
        q = body.shoot(o + d * 0.42, -d, 0.0, 0.42, 200)
    return q[~np.isnan(q).any(1)]


def wing_edge(L, y, gap=0.0034):
    """how far forward (z) a lamp may reach at the height y: to its gap at the wing's rear edge"""
    t = L['tail_side'][::-1]
    return float(np.interp(y, t[:, 1], t[:, 2])) - gap


def garnish(soup, L):
    """the red band over the lamps in three pieces, the black ledge on top of it"""
    lo, hi = (edge_line(TAIL, lambda x, k=k: GARNISH(x)[k], 0.0, wing_edge(L, y)) for k, y in ((0, 0.7345), (1, 0.7795)))
    n = min(len(lo), len(hi))
    for a, b, both in (((-0.2795, -0.2715), (0.2795, 0.2715), False), ((0.2825, 0.2745), None, True)):
        if b is not None:
            xl, xh = np.linspace(a[0], b[0], 40), np.linspace(a[1], b[1], 40)
            low, top = across(TAIL, xl, GARNISH(np.abs(xl))[0]), across(TAIL, xh, GARNISH(np.abs(xh))[1])
            loop = np.vstack([low, top[::-1]])
        else:
            low = np.vstack([across(TAIL, [a[0]], GARNISH(a[0])[0]), lo[lo[:, 0] > a[0] + 0.004]])
            top = np.vstack([across(TAIL, [a[1]], GARNISH(a[1])[1]), hi[hi[:, 0] > a[1] + 0.004]])
            loop = np.vstack([low, top[::-1]])
        p = fk.plaque(TAIL, ROUND, fk.dense(loop, 0.012), 0.0010, 0.0022, 0.0120, h=0.05, tol=0.0002, turn=12)
        s = np.where(np.abs(p[0][:, 0]) < 0.62, np.abs(p[0][:, 0]), 0.62 + np.hypot(np.abs(p[0][:, 0]) - 0.62, p[0][:, 2] + 2.045) * 0.86)
        put(soup, 'lens_band', p[:3], uv=np.stack([np.clip(s / 0.7600, 0, 1), np.clip((p[0][:, 1] - 0.7345) / 0.0450, 0, 1)], 1), both=both)
    # its base and the ledge in to the hatch
    q = np.vstack([across(TAIL, np.linspace(0, 0.30, 12), 0.7800), hi[hi[:, 0] > 0.305]])
    back = pk.snap(LO, q + [0, 0.0040, 0])
    rows = [q - TAIL.normal(q) * 0.0040 - [0, 0.0040, 0], q - TAIL.normal(q) * 0.0012, back + [0, 0.0010, 0] - LO.normal(back) * 0.0008, back + [0, 0.0100, 0] - LO.normal(back) * 0.0030]
    put(soup, 'lamp_black', fk.facing(pk.loft(np.array(rows), False, deg=40), (0, 1, -0.4)), 'tail')


def tail_lamps(soup, L):
    """each lamp under one smooth lens: a clear ribbed cell for reversing, a dark red one, amber round the corner; a black base"""
    x0 = CELLS[0]
    top, low = edge_line(TAIL, lambda x: 0.7325 + 0 * x, x0, wing_edge(L, 0.7325)), edge_line(TAIL, FLOOR_OF_LAMPS, x0, wing_edge(L, 0.6290))
    base = np.vstack([low, top[::-1]])
    put(soup, 'lamp_black', fk.lifted(pk.panel(TAIL, ROUND, fk.loop_of(fk.dense(base, 0.012), raw(0.0015, 0.0300, flat=True)), h=0.06, tol=0.0003, bend=3.0, turn=12), TAIL, -0.0024))
    span = lambda q, a, b: q[(q[:, 0] > a + 0.003) & (q[:, 0] < b - 0.003)]
    for mat, a, b in (('lens_clear', CELLS[0] + 0.0035, CELLS[1] - 0.0006), ('taillight', CELLS[1] + 0.0006, CELLS[2] - 0.0006), ('lens_amber', CELLS[2] + 0.0006, None)):
        inner = [across(TAIL, [a], float(FLOOR_OF_LAMPS(a)) + 0.0040), across(TAIL, [a], 0.7295)]
        if b is not None:
            l = span(low, a, b) + [0, 0.0040, 0]
            t = span(top, a, b) - [0, 0.0030, 0]
            outer = [across(TAIL, [b], float(FLOOR_OF_LAMPS(b)) + 0.0040), across(TAIL, [b], 0.7295)]
            loop = np.vstack([inner[0], l, outer[0], outer[1], t[::-1], inner[1]])
        else:
            l, t = low[low[:, 0] > a + 0.003][:-1] + [0, 0.0040, 0], top[top[:, 0] > a + 0.003][:-1] - [0, 0.0030, 0]
            loop = np.vstack([inner[0], l, t[::-1], inner[1]])
        loop = pk.snap(TAIL, loop)
        p = fk.plaque(TAIL, ROUND, fk.dense(loop, 0.010), 0.0006, 0.0014, 0.0100, h=0.05, tol=0.0002, turn=12)
        if b is not None:
            u = (p[0][:, 0] - a) / (b - a)
        else:
            u = (p[0][:, 0] - a + np.maximum(-2.0450 - p[0][:, 2], 0) * 0 + np.maximum(p[0][:, 2] + 2.0700, 0)) / 0.2050
        put(soup, mat, p[:3], uv=np.stack([np.clip(u, 0, 1), np.clip((p[0][:, 1] - 0.6330) / 0.0965, 0, 1)], 1))


APRON = [(0, -2.1150), (0.15, -2.1150), (0.30, -2.1145), (0.42, -2.1120), (0.52, -2.1070), (0.60, -2.0985), (0.66, -2.0850), (0.70, -2.0680), (0.7250, -2.0450), (0.7400, -2.0180), (0.7490, -1.9900), (0.7560, -1.9600)]      # the black panel under the lamps, from above


def apron(soup, L):
    """the black tail panel under the lamps down to the bumper; in its middle the recess with the plate, the two blocks beside it"""
    q = sk.through(np.array(APRON), step=0.006)
    t = unit(np.gradient(q, axis=0))
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    n = n * np.where(n[:, 1:] < 0, 1, -1) if n[0, 1] > 0 else n
    k = 1 - ramp(0.66, 0.745, q[:, 0])                                     # the fold under the lamps dies away round the corner
    row = lambda y, d: np.stack([q[:, 0] - n[:, 0] * d, np.broadcast_to(y, len(q)), q[:, 1] - n[:, 1] * d], 1)
    top = FLOOR_OF_LAMPS(q[:, 0])
    rows = [row(top + 0.0020, 0.004 + 0.0040 * k), row(0.6170 + 0 * k, 0.0010 + 0.0130 * k), row(0.6075 + 0 * k, 0.0004 + 0.0125 * k), row(0.6040 + 0 * k, 0.0100 * k), row(0.6012 + 0 * k, 0.0050 * k), row(0.5985 + 0 * k, 0.0018 * k),
            row(0.5950 + 0 * k, 0.0 * k), row(0.5600 + 0 * k, -0.0004 * k), row(0.5200 + 0 * k, 0 * k), row(0.5000 + 0 * k, 0.0010 * k)]
    # beside the recess only
    out = q[:, 0] > 0.2960
    V = np.array(rows)[:, out]
    x_side = lambda y: np.interp(y, (0.5480, 0.6020), (0.2830, 0.2960))    # the recess' sloped side
    V[:, 0, 0] = np.minimum(V[:, 0, 0], np.where(V[:, 0, 1] < 0.6020, x_side(V[:, 0, 1]), 0.2960))
    put(soup, 'accent', fk.facing(pk.loft(V, False, deg=34), (0.2, 0, -1)), 'tail')
    # the recess: side, back, its floor that comes out again over the bumper
    ys = np.array([0.7330, 0.6800, 0.6200, 0.6020, 0.5750, 0.5480])
    xs = np.where(ys < 0.6020, x_side(ys), 0.2900)
    face = np.interp(ys, (0.5480, 0.6000, 0.6060, 0.6300, 0.7330), (-2.1150, -2.1140, -2.1020, -2.1050, -2.1000))
    side = np.stack([np.stack([xs - d * 0.5, ys, face + d], 1) for d in (0.0, 0.0100, 0.0300)])
    put(soup, 'accent', fk.facing(pk.loft(side, False, deg=40), (-1, 0, 0)), 'tail')
    x = np.linspace(-0.2800, 0.2800, 15)
    r = lambda y, z: np.stack([x * np.interp(y, (0.5450, 0.5490, 0.602, 0.74), (1.018, 1.002, 1.02, 1.0)), np.full(len(x), y), np.full(len(x), z)], 1)
    put(soup, 'u_black', fk.facing(pk.polygon(np.array([(-0.33, 0.500, -2.0640), (0.33, 0.500, -2.0640), (0.33, 0.720, -2.0560), (-0.33, 0.720, -2.0560)])), (0, 0, -1)), 'under', both=False)
    put(soup, 'lamp_black', fk.facing(pk.loft(np.array([r(0.7380, -2.0720), r(0.6400, -2.0760), r(0.5760, -2.0800), r(0.5700, -2.0830)]), False, deg=40), (0, 0, -1)), 'tail', both=False)
    put(soup, 'accent', fk.facing(pk.loft(np.array([r(0.5705, -2.0820), r(0.5680, -2.0880), r(0.5520, -2.1090), r(0.5490, -2.1140), r(0.5450, -2.1150), r(0.5180, -2.1155), r(0.5000, -2.1150)]), False, deg=34), (0, 0.6, -1)), 'tail', both=False)
    put(soup, 'lamp_black', fk.facing(pk.loft(np.array([np.stack([x, np.full(15, 0.7345), np.full(15, z)], 1) for z in (-2.1060, -2.0700)]), False), (0, -1, 0)), 'tail', both=False)
    c = np.array([0.2560, 0.5560, -2.1035])                                 # a slot in the floor's corner
    box(soup, 'u_seal', c, (0.0170, 0.0110, 0.0050), 0.0015, group='tail', both=False)
    soup.add('u_seal', pk.bevel_box(c, (0.0170, 0.0110, 0.0050), 0.0015, 2), group='tail', mirror=True)
    # the blocks beside the plate
    ring_ = lambda x0, x1, y0, y1, r, z: np.column_stack([rounded_rect(x1 - x0, y1 - y0, r, 4, (0.5 * (x0 + x1), 0.5 * (y0 + y1))), np.full(20, z)])
    rows = [ring_(0.1860, 0.2780, 0.6060, 0.7330, 0.0060, -2.0760), ring_(0.1860, 0.2700, 0.6080, 0.7325, 0.0060, -2.1080), ring_(0.1870, 0.2380, 0.6120, 0.7310, 0.0060, -2.1330), ring_(0.1890, 0.2330, 0.6150, 0.7290, 0.0060, -2.1375), ring_(0.1930, 0.2290, 0.6190, 0.7250, 0.0050, -2.1388)]
    put(soup, 'satin_black', K.out_of(pk.loft(np.array(rows), True, caps=(False, True), deg=30)), 'tail')


def rear_bumper(soup, L):
    """painted band with its shelf, the black skin under it with two level lines; on the left it makes room for the exhaust"""
    R = STERN
    e = R.where(z=STERN_END)
    k = R.where(z=-2.0000)
    s = np.concatenate([np.linspace(0, R.where(x=0.55), 20)[:-1], np.linspace(R.where(x=0.55), k, 26)[:-1], np.linspace(k, e, 26)])
    x, _, z = R(s, 0, 0).T
    y0 = np.interp(z, (-2.150, -2.050, -1.900, -1.45), (0.4465, 0.4520, 0.4615, 0.4625))
    yt = np.interp(z, (-2.150, -2.050, -1.45), (0.4960, 0.4980, 0.5000))
    yi = np.interp(z, (-2.150, -2.050, -1.900, -1.45), (0.5160, 0.5160, 0.5160, 0.5220))
    ap = sk.through(np.array(APRON), step=0.006)
    D = R.reach(SH, s, yi)
    P0 = R(s, 0, 0)
    d_apron = np.array([np.min(np.hypot(ap[:, 0] - p[0], ap[:, 1] - p[2])) for p in P0])
    D = np.where(z < -1.99, d_apron, D) + 0.0060
    D = np.where(np.isnan(D), np.nanmin(D), D)
    rows = [(0.0200, y0 + 0.0040), (0.0060, y0), (0.0018, y0 + 0.0012), (0.0004, y0 + 0.0046), (0.0, 0.5 * (y0 + yt)), (0.0008, yt - 0.0060), (0.0030, yt + 0.0010), (0.0070, yt + 0.0066), (0.0125, yt + 0.0100)]
    for u in (0.25, 0.5, 0.75, 1.0):
        rows.append((0.0125 + (D - 0.0125) * u, yt + 0.0100 + (yi - yt - 0.0100) * u + 0.0012 * math.sin(math.pi * u)))
    rows += [(D + 0.0010, yi - 0.0200)]
    put(soup, 'paint', K.out_of(pk.loft(R.skin(s, rows, TILT_R, k), False, deg=48)), 'rear_bumper')
    for sgn in (1, -1):
        cut_ = 0.0400 * ramp(0.330, 0.365, x) * ramp(0.555, 0.520, x) * (z < -2.0) if sgn > 0 else 0 * x
        yl = np.interp(z, (-2.150, -1.900, -1.800, -1.600, -1.45), (0.3050, 0.2920, 0.2850, 0.2650, 0.2620)) + cut_
        g = 0.0014
        rows = [(0.0050, y0 + 0.0010), (0.0030, y0 - 0.0010), (0.0022, y0 - 0.0040), (0.0022, np.full(len(s), 0.3930)), (0.0022 + g, np.full(len(s), 0.3910)), (0.0022 + g, np.full(len(s), 0.3890)), (0.0024, np.full(len(s), 0.3870)),
                (0.0026, np.full(len(s), 0.3780)), (0.0026 + g, np.full(len(s), 0.3760)), (0.0026 + g, np.full(len(s), 0.3740)), (0.0030, np.full(len(s), 0.3720)), (0.0060, 0.5 * (0.3720 + yl) + 0.0060), (0.0120, yl + 0.0080), (0.0160, yl + 0.0016), (0.0230, yl), (0.0550, yl + 0.0010), (0.0900, yl + 0.0200)]
        part = K.out_of(pk.loft(R.skin(s, rows, TILT_R, k), False, deg=40))
        soup.add('bumper_black', part, mirror=sgn < 0, group='rear')
    # the towing eyes
    a = np.linspace(-0.6, 3.74, 12)
    for x_ in (0.5500,):
        ring = np.stack([np.full(12, x_), 0.2960 + 0.0230 * np.sin(a) * -1, -2.0900 + 0.0230 * np.cos(a) * -1], 1)
        put(soup, 'u_black', pk.sweep(ring, np.tile([1.0, 0, 0], (12, 1)), [(-0.005, -0.005), (0.005, -0.005), (0.005, 0.005), (-0.005, 0.005)], deg=60), 'under')


def mud_flaps(soup, L):
    o = np.array(sk.rounded([(0.5900, 0.1500), (0.7950, 0.1500), (0.7980, 0.3200), (0.5900, 0.3200)], [0.0120, 0.0120, 0.004, 0.004], 4))
    place = lambda u, v, h: np.stack([u, v, -1.5650 - 0.06 * (0.32 - v) - h], -1)
    put(soup, 'rubber_seal', fk.prism(o, -0.0030, 0.0010, place, r=0.0008, seg=1), 'under')


# ---------------------------------------------------------------------------------------------------- glass

COWL = sk.Curve((0.0, 0.9300), (0.20, 0.9285), (0.40, 0.9220), (0.55, 0.9110), (0.65, 0.8990), (0.7151, 0.8886))       # the windscreen's lower edge, from ahead


def screens(soup, L):
    """windscreen and rear window in their rubbers, the black cowl between bonnet and windscreen"""
    xs = np.linspace(0.7120, 0.0, 50)
    foot = K.front_line(np.stack([xs, COWL(xs) - 0.0060], 1), HO, smooth=False)
    side = cut(L['screen_side'], lo=float(COWL(0.7140)) - 0.0060, axis=1)
    H = np.vstack([L['screen_top'][:-1], side, foot[foot[:, 0] < side[-1, 0] - 0.004]])
    H[0, 0] = H[-1, 0] = 0.0
    K.pane(soup, HO, Y, fk.full(H), lambda Q: 0.0120 + 0 * Q[:, 0], top=1.180)
    H = L['glass'].copy()
    H[0, 0] = H[-1, 0] = 0.0
    K.pane(soup, SH, Y, fk.full(H), lambda Q: 0.0140 + 0 * Q[:, 0], top=1.080)
    xs = np.linspace(-0.7060, 0.7060, 43)
    ax = np.abs(xs)
    br = L['bonnet_rear']
    zf, yf = np.interp(ax, br[:, 0], br[:, 2]), np.interp(ax, br[:, 0], br[:, 1])
    y1 = COWL(ax)
    z1 = HO.seen(ax, y1, 'z', 1, far=1.4)[:, 2]
    row = lambda y, z: np.stack([xs, y, z], 1)
    yb = np.minimum(yf - 0.0180, y1 - 0.0080)
    rows = [row(yb, zf + 0.030), row(yb - 0.0010, zf + 0.004), row(yb + 0.35 * (y1 - yb), zf + 0.45 * (z1 - zf)), row(y1 - 0.0030, z1 + 0.0140), row(y1 + 0.0006, z1 + 0.0040), row(y1 + 0.0010, z1 - 0.0030)]
    put(soup, 'trim_plastic', fk.facing(pk.loft(np.array(rows), closed=False, deg=40), (0, 1, 0)), 'seals', both=False)
    q = sk.resample(br, 0.03)
    q = np.vstack([q[::-1] * [-1, 1, 1], q[1:]]) if q[0, 0] < q[-1, 0] else np.vstack([q * [-1, 1, 1], q[::-1][1:]])
    put(soup, 'rubber_seal', fk.facing(pk.loft(np.array([q + [0, -0.0035, 0.0040], q + [0, -0.0200, 0.0060], q + [0, -0.0420, 0.0160]]), False, deg=60), (0, 0, -1)), 'seals', both=False)


def side_glass(soup, L):
    """the door's window and the quarter's, each in its own black frame; the weatherstrip along the door's upper edge"""
    rim = raw(0.0030, 0.006, flat=True)
    for body, W, w in ((HO, L['window'][:-1], 0.0250), (SH, L['quarter'][:-1], 0.0220)):
        inn = fk.sunk(body, 0.0055)
        g = fk.inset(body, W, lambda Q: w)
        put(soup, 'glass', pk.panel(inn, X, fk.loop_of(pk.snap(inn, fk.inset(body, W, lambda Q: w - 0.0045)), PANE), h=0.12, tol=0.0004, bend=2.0, turn=22, lmax=0.07), 'glass')
        p = pk.panel(body, X, fk.loop_of(W, HOLE), [fk.loop_of(g, rim)], h=0.09, tol=0.0004, bend=4.0, turn=26)
        put(soup, 'frame_black', fk.lifted(p, body, 0.0006), 'seals')
    zz = np.linspace(-0.5400, 0.4000, 50)
    y = np.interp(zz, (-0.55, 0.0, 0.40, 0.55), (0.8450, 0.8380, 0.8385, 0.8450))
    m = K.side_line(np.stack([zz, y + 0.0210], 1), HO, smooth=False)
    put(soup, 'rubber_seal', fk.calm(fk.bead(HO, m, 0.0130, 0.0045, closed=False, sink=0.005, deg=60), HO), 'seals')


# ---------------------------------------------------------------------------------------------------- the sides' small parts

HANDLE = (-0.5650, 0.7520), (-0.3990, 0.7890)                              # the black flap (z, y)
SCOOP = [(-0.3980, 0.7895), (-0.3980, 0.7540), (-0.4250, 0.7500), (-0.4360, 0.7215), (-0.5280, 0.7215), (-0.5390, 0.7500), (-0.5660, 0.7540), (-0.5660, 0.7895)]


def door(soup, L):
    """the door with its handle: a black flap over a scoop pressed into the skin, the lock under it"""
    seen = lambda body, q: body.seen(q[:, 0], q[:, 1], 'x', 1, far=1.3)
    o = fk.dense(np.array(sk.rounded(SCOOP, [0.0050, 0.0040, 0.0060, 0.0150, 0.0150, 0.0060, 0.0040, 0.0050], 4)), 0.006)
    d = K.skinned(soup, P.door(L, [fk.loop_of(seen(SH, o), raw(0.0030, 0.0050))]), 'door')
    c = np.array([-0.4820, 0.7560])

    def dish(k, t):
        def at(Q):
            r = seen(SH, c + (Q[:, [2, 1]] - c) * k)
            return r - SH.normal(r) * t
        return at
    q0 = d.rings[2]['end'] if len(d.rings) > 2 else d.rings[-1]['end']
    rows = [q0] + [dish(k, t)(q0) for k, t in ((0.95, 0.0080), (0.86, 0.0125), (0.66, 0.0150), (0.35, 0.0155))]
    put(soup, 'paint', fk.facing(pk.loft(np.array(rows), True, deg=60), (1, 0, 0)), 'door')
    put(soup, 'paint', fk.facing(pk.polygon(rows[-1]), (1, 0, 0)), 'door')
    (z0, y0), (z1, y1) = HANDLE
    o = np.array(sk.rounded([(z0, y0), (z1, y0), (z1, y1), (z0, y1)], [0.0050] * 4, 4))

    def place(u, v, h):
        u, v, h = np.broadcast_arrays(u, v, h)
        q = SH.seen(u.ravel(), v.ravel(), 'x', 1, far=1.3)
        return (q + SH.normal(q) * h.ravel()[:, None]).reshape(*u.shape, 3)
    put(soup, 'satin_black', fk.prism(o, -0.0060, 0.0062, place, r=0.0030, seg=2, flat=False), 'door')
    i = np.array(sk.rounded([(z0 + 0.0080, y0 + 0.0065), (z1 - 0.0080, y0 + 0.0065), (z1 - 0.0080, y1 - 0.0065), (z0 + 0.0080, y1 - 0.0065)], [0.0040] * 4, 4))
    put(soup, 'bumper_black', fk.prism(i, 0.0055, 0.0068, place, r=0.0006, seg=1), 'door')
    p = place(np.array([-0.5480]), np.array([0.7060]), np.array([0.0]))[0]
    n = SH.normal(p[None])[0]
    put(soup, 'chrome', fk.turn([(0.0118, -0.0008), (0.0114, 0.0016), (0.0098, 0.0026), (0.0085, 0.0022), (0.0, 0.0018)], p, n, 24, deg=45, up=(0, 1, 0))[:3], 'door')
    box(soup, 'satin_black', p + n * 0.0020, (0.0010, 0.0080, 0.0022), 0.0002, both=True, group='seals')


def quarter(soup, L):
    """rear wing, pillar and roof in one; on the right with the fuel lid (its lower edge is lost in the black)"""
    K.skinned(soup, P.quarter(L), 'quarter', both=False)
    up, _, line = P.fuel(L)
    soup.add('paint', P.quarter(L, up), mirror=True, group='quarter')
    line = line if np.linalg.norm(line[0] - up[-1]) < np.linalg.norm(line[-1] - up[-1]) else line[::-1]
    soup.add('paint', pk.panel(SH, P.SIDE_CHART, [(up, GAP), (np.vstack([up[-1:], line[2:-2], up[:1]]), CUT)]), mirror=True, group='quarter')
    K.gap_backs(soup, [(SH, up, (0.0, 0.0), 0.012)])


def bonnet(soup, L):
    K.skinned(soup, P.bonnet(L), 'bonnet')
    c = LO.seen(np.array([0.2500]), np.array([1.0530]), 'y', 1, far=1.6)[0]
    n = LO.normal(c[None])[0]
    put(soup, 'satin_black', fk.turn([(0.0088, -0.001), (0.0086, 0.0028), (0.0070, 0.0056), (0.0036, 0.0070), (0.0, 0.0073)], c, n, 20, up=(0, 0, 1), deg=70, sx=1.15, sy=0.95)[:3], 'front')


STICKERS = [                                                               # what is written on the tail: (its middle x, y; w, h; its box in the lettering's picture)
    (0.4600, 0.8190, 0.3300, 0.0400, (0.0, 0.0, 1.0, 0.27)),
    (-0.3225, 0.8210, 0.1300, 0.0480, (0.0, 0.30, 0.56, 0.61)),
    (-0.4970, 0.8220, 0.1960, 0.0520, (0.0, 0.64, 0.86, 1.0)),
]


def hatch(soup, L):
    """the hatch with its lock and what is written on it"""
    K.skinned(soup, P.hatch(L), 'hatch')
    c = across(SH, [0.0], 0.9000)[0]
    n = SH.normal(c[None])[0]
    put(soup, 'chrome', fk.turn([(0.0150, -0.0010), (0.0146, 0.0030), (0.0120, 0.0044), (0.0100, 0.0036), (0.0, 0.0030)], c, n, 26, deg=45, up=(0, 1, 0))[:3], 'badge', both=False)
    box(soup, 'satin_black', c + n * 0.0034, (0.0022, 0.0090, 0.0010), 0.0002, group='badge')
    for x, y, w, h, b in STICKERS:
        def place(u, v, x=x, y=y):
            q = across(SH, x - u, y + v)
            return q, SH.normal(q)
        soup.add('paint', *fk.decal(place, w, h, box=b, n=(14, 5), lift=0.0010), group='badge')


# ---------------------------------------------------------------------------------------------------- mirrors, wipers, plates, gaps

def mirrors(soup, L):
    """black boxes with a bevelled upper front, an arm that sweeps down onto a black triangle in the window's corner"""
    y0, y1, zr = 0.8930, 0.9880, 0.3420
    # a section from the glass forwards, in (z, y) from the rim's lower edge round the front to its upper edge
    sec = np.array(sk.rounded([(zr, y0), (0.4020, y0 + 0.0010), (0.4330, y0 + 0.0170), (0.4360, 0.9500), (0.3960, 0.9860), (zr, y1)], [0.0, 0.0140, 0.0150, 0.0140, 0.0160, 0.0], 5))
    c = np.array([0.3600, 0.9400])
    rows = []
    for x, k, d in ((0.9255, 0.70, 0.0), (0.9245, 0.82, 0.0), (0.9205, 0.915, 0.0), (0.9130, 0.970, 0.0), (0.9000, 1.0, 0.0), (0.8700, 1.0, 0.0), (0.8300, 1.0, 0.0), (0.7950, 0.995, 0.0), (0.7800, 0.985, 0.0)):
        q = c + (sec - c) * [1.0 - (1 - k) * 0.55, k]
        q[:, 0] = np.where(sec[:, 0] <= zr + 1e-6, zr, q[:, 0])
        rows.append(np.stack([np.full(len(q), x), q[:, 1], q[:, 0] - 0.10 * (x - 0.84)], 1))
    put(soup, 'bumper_black', K.out_of(pk.loft(np.array(rows), False, deg=34)), 'mirror')
    # the arm: from the housing's inner end down to the triangle
    a = rows[-1]
    foot = np.array([(0.7290, 0.8620, 0.4000), (0.7330, 0.8580, 0.4300), (0.7300, 0.8560, 0.4700), (0.7230, 0.8620, 0.4980), (0.7120, 0.8840, 0.4900), (0.7040, 0.9050, 0.4700)])
    foot = sk.resample(sk.through(foot, step=0.002), 0.001)
    foot = foot[np.linspace(0, len(foot) - 1, len(a)).round().astype(int)]
    v = [a + [-0.0025, 0.0, 0.0]]
    for g in (0.10, 0.22, 0.38, 0.56, 0.74, 0.88, 1.0):
        s = g * g * (3 - 2 * g)
        v.append(a + (foot - a) * np.array([g ** 0.85, s, g])[None] - [0.0025, 0, 0])
    put(soup, 'bumper_black', K.out_of(pk.loft(np.array(v), False, deg=50)), 'mirror')
    # the back of the arm (seen from the driver's seat) and the glass in its rim
    e = np.array([np.stack([r[0], r[-1]]) for r in v])
    put(soup, 'bumper_black', fk.facing(pk.loft(e, False, deg=50), (0, 0, -1)), 'mirror')
    R = np.array(rows)
    back = np.vstack([R[:, 0], R[::-1, -1]])
    rim = [back, *(np.column_stack([np.array([0.8530, 0.9405]) + (back[:, :2] - [0.8530, 0.9405]) * np.array(k), back[:, 2] + z]) for k, z in (((0.975, 0.955), -0.0015), ((0.90, 0.83), -0.0005), ((0.885, 0.805), 0.0070)))]
    put(soup, 'bumper_black', fk.facing(pk.loft(np.array(rim), True, deg=40), (0, 0, -1)), 'mirror')
    put(soup, 'mirror_chrome', fk.facing(pk.polygon(rim[-1]), (0, 0, -1)), 'mirror')
    # the triangle: its foot lies on the door's shoulder, which rolls over into the window in a wave there
    o = np.array(sk.rounded([(0.5810, 0.8620), (0.5000, 0.9310), (0.4640, 0.9460), (0.3860, 0.8455), (0.5560, 0.8545)], [0.0080, 0.0200, 0.0140, 0.0050, 0.0120], 4))
    ln = SH.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    put(soup, 'bumper_black', fk.plaque(SH, X, fk.dense(ln, 0.008), 0.0034, 0.0020, 0.0060)[:3], 'mirror')


def wipers(soup, L):
    K.wiper(soup, HO, 'z', 1, (0.5600, 0.9180), (0.0900, 0.9400), (0.5000, 0.9080, 0.8000), far=1.8)
    K.wiper(soup, HO, 'z', 1, (0.0200, 0.9410), (-0.4600, 0.9290), (-0.0400, 0.9240, 0.8850), far=1.8)
    c = SH.seen(np.array([0.0]), np.array([-1.8200]), 'y', 1, far=1.6)[0]
    n = SH.normal(c[None])[0]
    K.wiper(soup, SH, 'y', 1, (-0.0300, -1.7500), (0.4100, -1.7300), c + n * 0.0110, far=1.6)
    put(soup, 'satin_black', fk.turn([(0.0200, -0.002), (0.0195, 0.0100), (0.0160, 0.0165), (0.0080, 0.0190), (0.0, 0.0195)], c, n, 22, deg=50)[:3], 'wipers', both=False)


def plates(soup, L):
    K.plate(soup, (0.0, 0.3175, 2.0560), 1, 0.0, bracket=0.020)
    K.plate(soup, (0.0, 0.6420, -2.0940), -1, 4.0, bracket=0.014)


def gap_backs(soup, L):
    lines = [(SH, cut(L['tail_side'], lo=0.6100, axis=1)), (SH, cut(L['door_f'], lo=0.2700, axis=1)), (SH, cut(L['door_r'], lo=0.3000, axis=1)), (SH, L['door_top'], (0.009, 0.009), 0.012), (LO, L['bonnet_side']), (LO, L['bonnet_rear']), (SH, L['roof_gap']), (SH, L['hatch_side'])]
    K.gap_backs(soup, lines, arches=(L['arch_f'], L['arch_r']))


PARTS = {f.__name__: f for f in (front_bumper, strips, arch_lips, mouldings, skirts, pods, corner_lamp, garnish, tail_lamps, apron, rear_bumper, mud_flaps, screens, side_glass, door, quarter, bonnet, hatch, mirrors, wipers, plates, gap_backs)}
