"""
The NSR250R's (MC21, 1990) bodywork: the cowl's sections and lines as they were measured on photographs for the model before this one
(fitdata/nsr250r: cams.json, annot.json), cut into panels along its shut lines; tank and seat cowl as cages.

`paint` the ground, `livery_red` and `accent2` (blue) the fields a paint scheme may recolour (vehicle/paints.ts).
"""
import math

import numpy as np

import cage as K
import cast as c
import cuts as C
import panelkit as pk
import running as R
import surfkit as sk

X, Y, Z = np.eye(3)
INF = K.INF
_f = C.Pchip
X_TOP = _f([(0.835, 0.0), (0.7151, 0.0), (0.7125, 0.014), (0.706, 0.030), (0.692, 0.048), (0.66, 0.076), (0.58, 0.14), (0.50, 0.19), (0.42, 0.22), (0.38, 0.215), (0.30, 0.20), (0.15, 0.175), (0.0, 0.16), (-0.26, 0.15)])
Y_TOP = _f([(0.835, 0.70), (0.81, 0.80), (0.78, 0.855), (0.75, 0.895), (0.715, 0.92), (0.66, 0.925), (0.58, 0.935), (0.50, 0.945), (0.42, 0.95), (0.38, 0.90), (0.30, 0.82), (0.15, 0.74), (0.0, 0.69), (-0.26, 0.62)])
WM = _f([(0.835, 0.008), (0.82, 0.018), (0.80, 0.042), (0.78, 0.068), (0.76, 0.094), (0.74, 0.12), (0.72, 0.147), (0.70, 0.168), (0.62, 0.20), (0.54, 0.215), (0.46, 0.225), (0.40, 0.23), (0.30, 0.232), (0.15, 0.225), (0.0, 0.21), (-0.26, 0.18)])
YM = _f([(0.835, 0.74), (0.75, 0.74), (0.70, 0.73), (0.62, 0.70), (0.50, 0.64), (0.40, 0.56), (0.30, 0.50), (0.15, 0.45), (0.0, 0.42), (-0.26, 0.38)])
WL = _f([(0.835, 0.008), (0.75, 0.11), (0.70, 0.15), (0.62, 0.165), (0.50, 0.18), (0.40, 0.185), (0.30, 0.17), (0.15, 0.15), (0.0, 0.14), (-0.26, 0.13)])
YL = _f([(0.835, 0.675), (0.75, 0.665), (0.62, 0.65), (0.50, 0.46), (0.40, 0.27), (0.30, 0.20), (0.15, 0.165), (0.0, 0.155), (-0.26, 0.16)])
YB = _f([(0.835, 0.66), (0.75, 0.645), (0.62, 0.635), (0.52, 0.56), (0.42, 0.23), (0.33, 0.15), (0.15, 0.13), (0.0, 0.13), (-0.26, 0.135)])
OUTLINE = [(0.84, 0.655), (0.845, 0.73), (0.82, 0.81), (0.74, 0.93), (0.60, 0.96), (0.47, 0.985), (0.455, 0.955), (0.53, 0.904), (0.587, 0.853), (0.62, 0.788), (0.637, 0.741),
           (0.60, 0.736), (0.45, 0.738), (0.30, 0.728), (0.223, 0.712), (0.122, 0.668), (0.0, 0.59), (-0.098, 0.527), (-0.09, 0.40), (-0.088, 0.30), (-0.233, 0.27), (-0.245, 0.14),
           (-0.24, 0.10), (0.20, 0.10), (0.33, 0.135), (0.40, 0.23), (0.418, 0.315), (0.430, 0.359), (0.457, 0.413), (0.501, 0.474), (0.536, 0.530), (0.556, 0.566), (0.60, 0.606),
           (0.66, 0.638), (0.80, 0.648)]
# where the upper cowl ends and the side cowls begin
JOINT = [(.545, .474), (.519, .502), (.449, .579), (.344, .672), (.306, .715), (.290, .780)]
NOSE_RED = [(0.536, 0.925), (0.60, 0.85), (0.645, 0.79), (0.651, 0.735), (0.762, 0.695), (0.772, 0.71), (0.746, 0.785), (0.651, 0.862)]
SIDE_BLUE = [(0.146, 0.661), (0.318, 0.543), (0.392, 0.478), (0.470, 0.400), (0.62, 0.47), (0.62, 0.546), (0.552, 0.560), (0.461, 0.578), (0.336, 0.609)]
SIDE_RED_UP = [(0.137, 0.663), (0.318, 0.543), (0.392, 0.478), (0.470, 0.400), (0.449, 0.379), (0.369, 0.430), (0.286, 0.474), (0.142, 0.528), (-0.018, 0.590)]
# (the notch: the slot's moulded lip and its tail are white)
SIDE_RED_LOW = [(-0.053, 0.575), (0.065, 0.527), (0.183, 0.481), (0.326, 0.420), (0.427, 0.368), (0.450, 0.356), (0.450, 0.252), (0.409, 0.276), (0.363, 0.308), (0.317, 0.336), (0.275, 0.366),
                (0.335, 0.376), (0.333, 0.392), (0.251, 0.405), (0.171, 0.411), (0.131, 0.434), (0.063, 0.469), (-0.016, 0.506), (-0.103, 0.543)]
# the stripe right over the maker's name, a point behind and wide in front
LOW_STRIPE = [(-0.087, 0.499), (-0.047, 0.479), (0.095, 0.401), (0.169, 0.356), (0.205, 0.330), (0.274, 0.294), (0.332, 0.261), (0.377, 0.226), (0.420, 0.190), (0.420, 0.090), (0.362, 0.090),
              (0.352, 0.150), (0.341, 0.186), (0.309, 0.226), (0.274, 0.258), (0.193, 0.311), (0.098, 0.375), (-0.002, 0.443), (-0.061, 0.483)]
TANK_RED = [(-0.062, 0.916), (0.223, 0.766), (0.34, 0.79), (0.34, 1.05), (-0.062, 1.05)]
TAIL_RED_A = [(-0.068, 0.656), (-0.071, 0.689), (-0.102, 0.712), (-0.192, 0.735), (-0.275, 0.71), (-0.42, 0.757), (-0.345, 0.709), (-0.15, 0.626)]
TAIL_STRIPE = [(-0.483, 0.763), (-0.366, 0.673), (-0.307, 0.649), (-0.258, 0.601), (-0.2, 0.608), (-0.2, 0.627)]
BOLTS = [(0.56, 0.72), (0.384, 0.652), (0.181, 0.661), (0.426, 0.434), (0.392, 0.258), (0.517, 0.528), (0.16, 0.185), (-0.15, 0.215), (0.66, 0.89)]


def lamp_y(x, t):
    return (0.700 + 0.15 * (x - 0.02)) * (1 - t) + (0.767 + 0.19 * (x - 0.02)) * t


def lamp_face(x, y):
    return 0.821 - 0.77 * (x - 0.02) - 0.24 * (y - lamp_y(x, 0))


LAMP = np.array(sk.rounded([(.0215, lamp_y(.0215, 0)), (.1225, lamp_y(.1225, 0)), (.1225, lamp_y(.1225, 1)), (.0215, lamp_y(.0215, 1))], .0085, 5))
# slots in the side cowls: the hot air's way out
SLOTS = [np.array(sk.rounded([(.181, .330), (.193, .341), (.199, .359), (.196, .380), (.184, .397), (.172, .402), (.175, .366)], .005, 3)), np.array(sk.rounded([(.040, .312), (.066, .298), (.074, .318), (.044, .333)], .005, 3))]


def section(z):
    xt, yt, wm, ym = X_TOP(z), Y_TOP(z), WM(z), YM(z)
    sh = (max(xt + 0.012, 0.8 * wm), yt * .55 + ym * .45)
    return np.array([(xt, yt), sh, (wm, ym), (WL(z), YL(z)), (0.0, YB(z))], float)


def cowl(rows=150, n=60):
    """the whole cowl as one skin, both sides, not cut yet"""
    zs = np.concatenate([np.linspace(.8225, .70, 36), np.linspace(.697, -.27, rows - 36)])
    out = []
    for z in zs:
        q = section(z)
        # the section runs on over the middle to the other side (under the screen it is cut off): the dome over the lamps has no ridge
        m = [q[0] * (-1, 1), q[0]] if q[0, 0] > .012 else [np.array([0.0, q[0, 1]])]
        w = c._catmull(np.array([q[2] * (-1, 1), q[1] * (-1, 1)] + m + [q[1], q[2], q[3], q[4]]), 1200)
        i = np.nonzero((w[:-1, 0] <= q[0, 0]) & (w[1:, 0] > q[0, 0]) & (w[:-1, 1] > q[3, 1]))[0][0]
        t = (q[0, 0] - w[i, 0]) / max(w[i + 1, 0] - w[i, 0], 1e-9)
        w = np.concatenate([[w[i] + t * (w[i + 1] - w[i])], w[i + 1:]])
        d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(w, axis=0).T))])
        e = np.linspace(0, d[-1], n)
        h = np.stack([np.interp(e, d, w[:, 0]), np.interp(e, d, w[:, 1])], 1)
        h[0, 0] = q[0, 0]
        h[-1, 0] = 0.0
        h = np.stack([h[:, 0], h[:, 1], np.full(len(h), z)], 1)
        # the face round the lamps is one plane that leans back to the sides
        x, y = np.abs(h[:, 0]), h[:, 1]
        k = (y > .64) & (y < .835) & (x < .16) & (z > .60)
        w = sk.ramp(.64, .69, y) * (1 - sk.ramp(.80, .835, y)) * k
        zf = lamp_face(x, y) + .004
        h[:, 2] = np.where(k & (z > zf), z * (1 - w) + zf * w, h[:, 2])
        out.append(np.concatenate([h, (h[:-1] * (-1, 1, 1))[::-1]]))
    # the tip is closed flat; the band between the lamps runs up over it without a step
    A = np.array([out[0] * (k, 1, 1) + (0, 0, .0010 * (1 - k)) for k in (0, .2, .4, .6, .8)] + out)
    x, y, z = np.abs(A[..., 0]), A[..., 1], A[..., 2]
    m = (1 - sk.ramp(.0165, .0212, x)) * sk.ramp(.715, .735, y) * (1 - sk.ramp(.83, .86, y)) * (z > .74)
    m = np.maximum(m, .8 * sk.ramp(.795, .82, y) * sk.ramp(.56, .60, z) * (1 - sk.ramp(.79, .81, z)) * (x < .16) * np.maximum(sk.ramp(.004, .030, x - x[:, :1]), x[:, :1] < 1e-9))      # (the dome above, where its sections change)
    m[-1] = 0
    shut = x[:, 0] < 1e-9                                                      # (closed over the middle: its first and last points are one)
    for _ in range(26):
        B = A.copy()
        B[1:-1, 1:-1] = (A[2:, 1:-1] + A[:-2, 1:-1] + A[1:-1, 2:] + A[1:-1, :-2]) / 4
        for k, j in ((0, 1), (-1, -2)):
            B[1:-1, k] = np.where(shut[1:-1, None], (A[2:, k] + A[:-2, k] + A[1:-1, 1] + A[1:-1, -2]) / 4, A[1:-1, k])
        A = A + (B - A) * m[..., None] * .5
        A[0] = A[1] * (0, 1, 1)
    s = C.outward(C.grid(A))
    # where the tip closes, many points meet: their height is evened out over 5 mm
    k = np.nonzero((np.abs(s.P[:, 0]) < .030) & (s.P[:, 1] > .69) & (s.P[:, 1] < .86) & (s.P[:, 2] > .72))[0]
    Q = s.P[k]
    d = ((Q[:, None, :2] - Q[None, :, :2]) ** 2).sum(-1)
    thin = 1 / np.exp(-d / (2 * .0015 ** 2)).sum(1)
    G = np.exp(-d / (2 * .0055 ** 2)) * thin
    w = (1 - sk.ramp(.0140, .0205, np.abs(Q[:, 0]))) * sk.ramp(.70, .72, Q[:, 1]) * (1 - sk.ramp(.80, .84, Q[:, 1]))
    s.P[k, 2] += w * (G @ Q[:, 2] / G.sum(1) - Q[:, 2])
    return s


_cowl = {}


def panels():
    """the upper cowl and the side cowls, cut out of the skin along the joint; the lamps' two windows"""
    if _cowl:
        return _cowl
    s, _ = cowl().cut(C.inside(OUTLINE))
    window, s = s.cut(C.front(LAMP))
    for q in SLOTS:
        _, s = s.cut(C.inside(q))
    low, up = s.cut(C.beside(JOINT, 1))
    _cowl.update(up=up, low=low, window=window, whole=s)
    return _cowl


def _paint(soup, s, looks, group, **k):
    s, names = s.fields(*looks)
    K.panel(soup, 'paint', s, group=group, both=False, looks=names, **k)
    return s


def upper(soup):
    s = panels()['up']
    band = lambda P: np.maximum(np.abs(P[:, 0]) - .0185, .64 - P[:, 2])
    _paint(soup, s, (('livery_red', C.inside(NOSE_RED)), ('livery_red', lambda P: np.maximum(band(P), P[:, 1] - .802)), ('accent2', C.inside(SIDE_BLUE))), 'upper', r=.0024, depth=.006, deg=26)


def sides(soup):
    s = panels()['low']
    _paint(soup, s, (('accent2', C.inside(SIDE_BLUE)), ('livery_red', C.inside(SIDE_RED_UP)), ('livery_red', C.inside(SIDE_RED_LOW)), ('livery_red', C.inside(LOW_STRIPE))), 'side', r=.0024, depth=.006, deg=26)


def bolts(soup):
    s = panels()['whole']
    for z, y in BOLTS:
        for m in (1, -1):
            p, n = s.shoot(np.array([[m * .6, y, z]]), (-m, 0, 0))
            if np.isfinite(p).all():
                soup.add('bolt', R.button(p[0] + n[0] * .0004, n[0], .0062, .0022, 14), group='screws')
                soup.add('dark', pk.lathe([(.0078, .0003), (.0060, .0003)][::-1], p[0], n[0], 16), group='screws')
            else:
                print('NO COWL at', z, y)


# ---- tank ---------------------------------------------------------------------------------------------------------------------------
T_Z = [0.31, 0.26, 0.16, 0.06, -0.04, -0.10, -0.14, -0.17]
T_TOP, T_BOT, T_W = (_f(list(zip(T_Z, v))) for v in ([0.86, 0.915, 0.937, 0.943, 0.942, 0.925, 0.885, 0.81], [0.78, 0.745, 0.72, 0.715, 0.715, 0.72, 0.725, 0.73], [0.135, 0.176, 0.192, 0.192, 0.180, 0.162, 0.146, 0.13]))


def tank_skin(rows=70, n=80):
    out = []
    for z in np.linspace(.312, -.172, rows):
        top, bot, w = T_TOP(z), T_BOT(z), T_W(z)
        a = np.linspace(-.5 * math.pi, 1.5 * math.pi, n + 1)[:-1]
        cy, h = (top + bot) / 2, (top - bot) / 2
        x, y = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / 3.2) * w, cy + np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / 3.0) * h
        # the knees' hollows behind, a soft crease over them
        k = sk.ramp(.10, -.06, z) * np.exp(-((y - .795) / .050) ** 2) * (np.abs(np.cos(a)) > .3)
        x = x - np.sign(x) * .030 * k
        out.append(np.stack([x, y, np.full(n, z)], 1))
    # both ends are drawn in
    rows = list(out)
    for i, deep in ((0, .022), (-1, -.030)):
        o = rows[i]
        m = np.array([0, (o[:, 1].max() + o[:, 1].min()) / 2, o[0, 2]])
        for t in (.25, .5, .72, .88, .97, 1.0):
            a = t * math.pi / 2
            end = m + (o - m) * (math.cos(a), math.cos(a), 1) + (0, 0, deep * math.sin(a))
            rows = [end] + rows if i == 0 else rows + [end]
    return C.outward(C.grid(np.array(rows), True))


def tank(soup):
    s = tank_skin()
    _paint(soup, s, (('livery_red', C.inside(TANK_RED)),), 'tank', deg=32, back=None)
    at, up = np.array([0, float(T_TOP(.13)) + .0002, .130]), pk.unit(np.array([0, .995, .06]))
    soup.add('alloy', pk.lathe([(.0480, -.004), (.0480, .0030), (.0465, .0045), (.0340, .0045), (.0325, .0030), (.0325, 0.0)], at, up, 44), group='filler')
    soup.add('alloy_dark', pk.lathe([(.0320, 0.0), (.0320, .0026), (.0305, .0040), (.0002, .0046)], at, up, 36), group='filler')
    soup.add('steel', pk.bevel_box(at + up * .0056 + (0, 0, -.004), (.013, .0030, .026), .0012, 2, np.stack([X, up, np.cross(X, up)]).T), group='filler')
    for t in range(6):
        q = t * math.pi / 3 + .3
        soup.add('bolt', R.button(at + up * .0042 + .0405 * (math.cos(q) * X + math.sin(q) * np.cross(up, X)), up, .0036, .0020, 10), group='filler')


# ---- the seat's cowl ----------------------------------------------------------------------------------------------------------------
def tail_cage():
    """sections from the tank to the lamp: m the middle on top, e the top's edge, s the side's fold, w its widest, l the lower edge"""
    row = lambda z, m, e, s, w, l: dict(m=(0, m, z), e=(e[0], e[1], z), s=(s[0], s[1], z), w=(w[0], w[1], z), l=(l[0], l[1], z))
    rows = [row(-.170, .700, (.090, .702), (.128, .690), (.140, .655), (.134, .600)),
            row(-.300, .722, (.100, .724), (.132, .706), (.143, .660), (.134, .592)),
            row(-.420, .735, (.104, .742), (.132, .738), (.143, .675), (.128, .594)),
            row(-.500, .812, (.104, .822), (.128, .800), (.140, .694), (.122, .604)),
            row(-.545, .925, (.100, .915), (.124, .862), (.137, .712), (.117, .618)),
            row(-.620, .968, (.098, .952), (.124, .890), (.131, .738), (.108, .642)),
            row(-.740, .996, (.096, .978), (.122, .900), (.120, .782), (.094, .704)),
            row(-.860, 1.013, (.092, .994), (.114, .910), (.106, .830), (.080, .778)),
            row(-.930, 1.004, (.084, .986), (.100, .912), (.094, .862), (.070, .836))]
    P = {'%s%d' % (k, i): v for i, r in enumerate(rows) for k, v in r.items()}
    P.update(mz=(0, .936, -.938), ez=(.090, .934, -.935))                      # over the lamp the end is closed
    F = ['m8 e8 ez mz', 'e8 s8 ez'] + ['%s%d %s%d %s%d %s%d' % (a, i, b, i, b, i + 1, a, i + 1) for i in range(len(rows) - 1) for a, b in (('m', 'e'), ('e', 's'), ('s', 'w'), ('w', 'l'))]
    twin = lambda n: n if n[0] == 'm' else n + "'"                         # (m…: on the middle line)
    P.update({twin(k): np.array(v) * (-1, 1, 1) for k, v in list(P.items())})
    F += [' '.join(twin(k) for k in reversed(f.split())) for f in F]
    S = {}
    for t in ('', "'"):
        S[' '.join('e%d%s' % (i, t) for i in range(4, 9))] = 2
        S[' '.join('s%d%s' % (i, t) for i in range(4, 9))] = 3
    return K.Cage(P, F, S, "l0 l8 l0' l8' ez ez'", lambda m: (np.sign(m[0]) * (abs(m[0]) > .06), 1.0 if abs(m[0]) < .09 else .1, 0))


def tail(soup):
    n = tail_cage().net(3)
    s = C.Skin(n.P, n.triangles())
    seat_back = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - .092, np.abs(P[:, 2] + .515) - .060), .752 - P[:, 1])
    s, names = s.fields(('livery_red', seat_back), ('livery_red', C.inside(TAIL_RED_A)), ('livery_red', C.inside(TAIL_STRIPE)))
    K.panel(soup, 'paint', s, group='tail', both=False, looks=names, r=.0024, depth=.006, deg=30)
    whole = s
    for z, y in ((-.265, .632), (-.560, .905)):
        for m in (1, -1):
            p, q = whole.shoot(np.array([[m * .6, y, z]]), (-m, 0, 0))
            if np.isfinite(p).all():
                soup.add('bolt', R.button(p[0], q[0], .0085, .0026, 14), group='screws')
    # two slits in each flank
    for m in (1, -1):
        for z in (-.602, -.616):
            p, q = whole.shoot(np.array([[m * .6, .826, z]]), (-m, 0, 0))
            u = pk.unit(np.cross(q[0], np.cross((0, .92, -.38), q[0])))
            soup.add('dark', pk.bevel_box(p[0], (.0014, .024, .0050), .0006, 1, np.stack([q[0], u, np.cross(q[0], u)]).T), group='screws')
    # the lamp's end: a black frame, the lens
    ring = np.array(sk.rounded([(-.092, .838), (.092, .838), (.090, .930), (-.090, .930)], .012, 4))
    P = np.stack([ring[:, 0], ring[:, 1], np.full(len(ring), -.9400)], 1)
    soup.add('plastic', pk.loft([P * (.96, 1, 1) + (0, 0, .030), P, P * (.94, .985, 1) + (0, .0135, 0), P * (.93, .980, 1) + (0, .0180, .012)], deg=30, closed=True, flip=True), group='tray')
    soup.add('plastic', pk.polygon(P * (.93, .980, 1) + (0, .0180, .012), (0, 0, -1)), group='tray')
    u, v = np.linspace(-1, 1, 25), np.linspace(0, 1, 7)
    G = np.stack([np.stack([-.0790 * u, np.full(25, .8480 + .0660 * t), -.9500 - .010 * np.cos(u * 1.35) - .004 * math.sin(t * math.pi)], 1) for t in v])
    P, N, T = pk.facet(G.reshape(-1, 3), pk.grid_tris(len(v), 25), 60)
    uv = np.stack([(P[:, 0] + .079) / .158, (P[:, 1] - .848) / .066], 1)
    k = 1 if N[:, 2].mean() < 0 else -1
    soup.add('taillight', (P, N * k, T if k > 0 else T[:, ::-1]), uv, group='tail_lamp')
    e = np.concatenate([G[0], G[1:, -1], G[-1][::-1][1:], G[1:-1, 0][::-1]])
    soup.add('lens_red', pk.loft([e, e * (.99, 1, 1) + (0, 0, .020)], deg=30, closed=True, flip=True), group='tail_lamp', both=False)


def seat(soup):
    """the rider's thin pad, the pad on the seat's back, the grip strip on top"""
    s_z = [-.150, -.200, -.280, -.360, -.440, -.500]
    top, half = _f(list(zip(s_z, [.742, .758, .772, .782, .795, .812]))), _f(list(zip(s_z, [.060, .088, .104, .108, .102, .080])))
    out = []
    for z in np.linspace(-.150, -.500, 34):
        a = np.linspace(-.10 * math.pi, 1.10 * math.pi, 40)
        h = .036 * min(1.0, (abs(z + .150) + .010) / .05, (abs(z + .500) + .010) / .05)
        x = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .40 * half(z)
        y = top(z) + .004 - h + np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .40 * h - .008 * np.abs(x / half(z)) ** 2
        out.append(np.stack([x, y, np.full(40, z)], 1))
    s = C.outward(C.grid(np.array(out)), Y)
    K.panel(soup, 'seat', s, group='seat', both=False, r=.003, depth=.004, deg=40, back=None)
    # the welt along the cover's edge
    rows = np.array(out)
    edge = [r[np.argmax(r[:, 0] / np.abs(r[:, 0]).max() * .7 + (r[:, 1] - r[:, 1].min()) / max(np.ptp(r[:, 1]), 1e-6))] for r in rows]
    edge = c._catmull(np.array(edge)[1:-1:4], 40)
    soup.add('seat_seam', pk.tube(edge + (.0006, .0008, 0), .0021, 6), group='seat', both=True)
    back = np.array(sk.rounded([(-.088, .846), (.088, .846), (.080, .905), (-.080, .905)], .014, 4))
    f = lambda P: c.slab(c.flat2(P[:, 0], P[:, 1], back), (P[:, 2] + .528 - (P[:, 1] - .846) * -.42) * .92, -.004, .018, .006)
    c.cast(soup, 'seat', f, (-.11, .82, -.59), (.11, .93, -.49), .0044, group='seat', name='back pad')
    strip = np.array([(-.600, .9700), (-.720, .9990), (-.880, 1.0190), (-.900, 1.0140), (-.880, 1.0040), (-.720, .9850), (-.600, .9560)])
    c.cast(soup, 'seat', lambda P: c.slab(c.flat2(P[:, 2], P[:, 1], strip) - .002, P[:, 0], -.058, .058, .006), (-.075, .93, -.93), (.075, 1.04, -.57), .0050, group='seat', name='grip strip')
