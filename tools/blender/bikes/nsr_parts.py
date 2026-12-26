"""The NSR250R's lamps, screen, mirrors, the three instruments on foam, indicators, the arm of the plate, letters."""
import math

import numpy as np

import bikeparts as BK
import cage as K
import cast as c
import cuts as C
import fitkit as fk
import panelkit as pk
import running as R
import surfkit as sk
import nsr_body as B
from nsr_gear import F

X, Y, Z = np.eye(3)


def lamps(soup):
    """a pair of ribbed lenses under clear covers flush with the cowl, in black wells, the red band between them"""
    w = B.panels()['window']
    N, T = w.normals(), w.triangles()
    P = w.P - N * .0012
    soup.add('lamp_cover', (P, N, T), group='lamp_cover')
    back = w.P - N * .0130 - Z * .0040
    u, v = (np.abs(back[:, 0]) - .0215) / .101, (back[:, 1] - B.lamp_y(np.abs(back[:, 0]), 0)) / (.067 + .04 * (np.abs(back[:, 0]) - .02))
    soup.add('headlight', (back, N, T), np.stack([np.clip(u, 0, 1), np.clip(v, 0, 1)], 1), group='lamps')
    for loop in w.rims():
        q, n = w.P[loop], N[loop]
        rows = [q - n * .0004, q - n * .0150 - Z * .0040]
        mid = q.mean(0)
        P, N2, T2 = pk.loft(rows, deg=40, closed=True)
        if ((mid - P) * N2).sum(1).mean() < 0:
            P, N2, T2 = pk.loft(rows, deg=40, closed=True, flip=True)
        soup.add('lamp_black', (P, N2, T2), group='lamps')


def lamp_pictures(w=512, h=256):
    """a fluted lens over a bulb in its reflector: a bright middle, upright ribs, two darker bands"""
    U, V = fk.grid_uv(w, h)
    p, q = (U - .47) / .5, (V - .5) / .5
    glow = .30 + .62 * np.exp(-(p ** 2 / .42 + q ** 2 / .55))
    ribs = .86 + .14 * np.abs(np.sin(U * math.pi * 17)) ** .6
    bands = 1 - .14 * (np.abs(((V * 3) % 1) - .5) > .455)
    rim = sk.ramp(0, .035, U) * sk.ramp(1, .965, U) * sk.ramp(0, .05, V) * sk.ramp(1, .95, V)
    k = np.clip(glow * ribs * bands * (.45 + .55 * rim), 0, 1)
    return np.stack([k * .985, k, np.clip(k * 1.02, 0, 1)], -1).astype(np.float32)


def tail_picture(w=512, h=192):
    """two bulbs behind a red lens with fine squares"""
    U, V = fk.grid_uv(w, h)
    bulbs = sum(np.exp(-(((U - m) / .16) ** 2 + ((V - .5) / .42) ** 2)) for m in (.27, .73))
    grid = .86 + .14 * np.maximum(np.abs(np.sin(U * math.pi * 40)), np.abs(np.sin(V * math.pi * 16)))
    k = (.42 + .58 * bulbs) * grid
    return np.clip(np.stack([.72 * k + .05, .040 * k, .045 * k], -1), 0, 1).astype(np.float32)


BASE = [(.2220, .9520, .4200), (.2000, .9400, .5000), (.1500, .9320, .5900), (.0800, .9250, .6650), (0, .9190, .7150)]
TOP = [(.1700, 1.0200, .4000), (.1450, 1.0500, .3850), (.1000, 1.0750, .3700), (.0500, 1.0870, .3620), (0, 1.0900, .3580)]


def screen(soup):
    full = lambda q: c._catmull(np.array(q + [(-x, y, z) for x, y, z in reversed(q[:-1])], float), 45)[:45]
    b, t = full(BASE), full(TOP)
    # (it goes a little way down behind the cowl's edge)
    down = c.unit(b - t) * .006
    b = b + down - np.array([0, .002, .003])
    rows = []
    for s in np.linspace(0, 1, 17):
        q = b + (t - b) * s
        k = math.sin(math.pi * s) * (1 - np.abs(b[:, 0]) / .28)
        rows.append(q + k[:, None] * np.array([0, .0230, .0230]))
    net = C.outward(C.grid(np.array(rows)), np.array([0, 1, 1.0]))
    N, T = net.normals(), net.triangles()
    soup.add('glass', (net.P, N, T), group='screen')
    soup.add('glass', (net.P - N * .0030, -N, T[:, ::-1]), group='screen_inner')
    P, N, T, _ = K.rim(net, .0009, .0016, 2, 0.0)
    soup.add('screen_edge', (P, N, T), group='screen_edge')
    for i in (3, 9, 15):
        m = rows[1][i]
        n = net.shoot((m + np.array([0, .3, .3]))[None], c.unit(np.array([0, -1, -1.0])))
        if np.isfinite(n[0]).all():
            soup.add('bolt', R.button(n[0][0], n[1][0], .0052, .0022, 12), group='screws', both=True)


def mirrors(soup):
    """black teardrops on short thick stalks from the cowl's shoulders"""
    at = np.array([.2560, 1.0600, .4520])
    M = np.stack([c.unit(np.array([1, .14, -.10])), Y, Z])
    M[2] = c.unit(np.cross(M[0], M[1]))
    M[1] = np.cross(M[2], M[0])
    root = np.array([.2020, .9560, .4720])

    def f(P):
        q = (P - at) @ M.T
        k = np.clip((q[:, 2] + .020) / .062, 0, 1)                             # from the glass forwards
        r = np.sqrt(np.maximum(1 - k ** 2.4, 0)) * .985 + .015
        s = np.clip((q[:, 0] + .073) / .146, 0, 1)
        tall = .0430 - .0120 * s ** 1.5                                        # (lower towards its end)
        d2 = (np.abs(q[:, 0] / .0730) ** 3.0 + np.abs(q[:, 1] / tall) ** 2.6) ** (1 / 2.7) / r - 1
        d = c.smax(d2 * .036 * np.maximum(r, .2), -.0200 - q[:, 2], .002)
        stalk = c.beam(P, c.Path([root, root * .60 + at * .40 + (-.004, -.002, .006), at + (-.034, -.018, .010)], up=Z), [.030, .028, .030], [.050, .040, .036], .012)
        d = c.smin(d, stalk, .012)
        d = c.smin(d, c.block(P, root + (.001, -.002, 0), (.020, .026, .070), .006, np.stack([c.unit(np.array([.8, .6, 0])), c.unit(np.array([-.6, .8, 0])), Z])), .010)
        # the glass' bed, cut last: the stalk ends in the shell and must not come through the glass
        bed = np.maximum((np.abs(q[:, 0] / .0670) ** 3.0 + np.abs(q[:, 1] / (tall * .885)) ** 2.6) ** (1 / 2.7) * .036 - .036, q[:, 2] + .0105)
        return c.smax(d, -bed, .001)

    c.cast(soup, 'mirror_shell', f, (.15, .91, .39), (.36, 1.13, .53), .0034, group='mirrors', both=True, name='mirror')
    a = np.linspace(0, 2 * math.pi, 41)[:-1]
    u = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / 3.0) * .0664
    ring = np.stack([u, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / 2.6) * (.0430 - .0120 * np.clip((u + .073) / .146, 0, 1) ** 1.5) * .878], 1)
    BK.mirror_glass(soup, at + ring[:, :1] * M[0] + ring[:, 1:] * M[1] - M[2] * .0172, -M[2])
    # its rim, round as moulded (the casting's net is too coarse for an edge half a metre from the eye)
    lip = sk.resample(np.vstack([ring, ring[:1]]) * 1.048, .0045)[:-1]
    soup.add('mirror_shell', pk.tube(at + lip[:, :1] * M[0] + lip[:, 1:] * M[1] - M[2] * .0192, .0038, 10, closed=True), both=True, group='mirrors')


# the three instruments: middle (right as the rider sees it, up), radius
DASH = dict(at=np.array([0.0, .9360, .4280]), w=.260, h=.128, tilt=50.0)
DIALS = ((.0060, .0130, .0470), (-.0830, .0030, .0400), (.0830, -.0040, .0270))  # engine speed, speed, water
TACH = [(0, -180), (1, -172), (2, -155), (3, -136), (4, -118), (5, -97), (6, -75), (7, -57), (8, -38), (9, -20), (10, -2), (11, 16), (12, 37), (13, 58), (14, 82)]
SPEED = [(0, -180), (20, -160), (60, -105), (80, -78), (140, 8), (180, 63)]


def dash_frame():
    a = math.radians(DASH['tilt'])
    n = np.array([0.0, math.sin(a), -math.cos(a)])
    return np.stack([-X, np.cross(n, -X), n])


def dial_picture(w=1024, h=504):
    """the faces, dark grey with white figures (scales after ui/hud/meters/dials.ts, degrees clockwise from the top); our own drawing"""
    import car_common as CC
    U, V = fk.grid_uv(w, h)
    x, y = (U - .5) * DASH['w'], (V - .5) * DASH['h']
    a = np.full((h, w, 3), .016, np.float32)
    px = w / DASH['w']

    def paint(k, col):
        nonlocal a
        k = np.clip(k, 0, 1)[..., None]
        a = a * (1 - k) + np.asarray(col, np.float32) * k

    def word(t, cx, cy, height, col):
        H = max(8, int(round(height * px * 1.3)))
        W_ = int(H * .95 * max(1, len(t)) + 8)
        m = CC.text_mask(t, W_, H, .77)
        i, j = int(round((cx / DASH['w'] + .5) * w - W_ / 2)), int(round((cy / DASH['h'] + .5) * h - H / 2))
        k = np.zeros((h, w), np.float32)
        j0, i0, j1, i1 = max(j, 0), max(i, 0), min(j + H, h), min(i + W_, w)
        k[j0:j1, i0:i1] = m[j0 - j:j1 - j, i0 - i:i1 - i]
        paint(k, col)

    white, red, cream = (.88, .88, .86), (.70, .03, .02), (.84, .76, .55)

    def dial(d, scale, fine, big, name, red_from=None, size=.0066, label=.70):
        cx, cy, r = d
        q, b = np.hypot(x - cx, y - cy) / r, np.degrees(np.arctan2(x - cx, y - cy))
        paint(np.clip((1 - q) * r * px, 0, 1), (.030, .031, .034))
        v, g = np.array(scale, float).T
        lo, hi = g[0], g[-1]
        inside = lambda deg: ((b - deg + 180) % 360 - 180)
        paint((np.abs(q - .965) < .007) * (((b - lo) % 360) <= hi - lo), white)
        if red_from is not None:
            g0 = np.interp(red_from, v, g)
            paint(((q > .86) & (q < .96) & (((b - g0) % 360) <= hi - g0)).astype(float), red)
        for s, inner, thick in ((fine, .90, .0006), (big, .82, .0011)):
            for t in np.arange(v[0], v[-1] + 1e-6, s):
                paint(((q > inner) & (q < .96)) * np.clip((thick / 2 - np.abs(np.radians(inside(np.interp(t, v, g)))) * q * r) * px + .5, 0, 1), white)
        for t in np.arange(v[0], v[-1] + 1e-6, big):
            m = math.radians(np.interp(t, v, g))
            word('%d' % t, cx + math.sin(m) * r * label, cy + math.cos(m) * r * label, size, white)
        if name:
            word(name, cx, cy + r * .30, .0032, white)
        # the needle at rest, its pale hub
        m = math.radians(lo)
        along, off = (x - cx) * math.sin(m) + (y - cy) * math.cos(m), (x - cx) * math.cos(m) - (y - cy) * math.sin(m)
        paint(np.clip((.0011 * (1.1 - along / r) - np.abs(off)) * px + .5, 0, 1) * (along > -.2 * r) * (along < .80 * r), cream)
        paint(np.clip((.0062 - q * r) * px, 0, 1), (.46, .52, .56))

    dial(DIALS[0], TACH, .5, 1, 'x1000 r/min', 12)
    dial(DIALS[1], SPEED, 10, 20, 'km/h', None, .0052)
    dial(DIALS[2], [(0, -60), (1, 60)], .25, 1, '', None, .0001)
    for t, s in (('C', -1), ('H', 1)):
        word(t, DIALS[2][0] + s * .0165, DIALS[2][1] + .0015, .0056, white)
    word('TEMP', DIALS[2][0], DIALS[2][1] - .0125, .0032, white)
    # the lamps in their own box below
    for k, (col, t) in enumerate((((.05, .22, .70), 'HI'), ((.05, .50, .12), 'N'), ((.72, .40, .03), 'TURN'), ((.60, .03, .03), 'OIL'))):
        cx = -.0420 + k * .0300
        paint(np.clip((.0040 - np.maximum(np.abs(x - cx) - .0060, np.abs(y + .0540))) * px, 0, 1), np.array(col) * .30)
    return a


def dash(soup):
    M, at = dash_frame(), DASH['at']
    ring = np.array(sk.rounded([(-.128, -.044), (-.052, -.062), (.062, -.062), (.122, -.038), (.122, .030), (.056, .060), (-.044, .060), (-.128, .046)], .014, 4))

    def foam(P):
        r = (P - at) @ M.T
        d = c.slab(c.flat2(r[:, 0], r[:, 1], ring), r[:, 2], -.026, -.004, .005)
        for i, (cx, cy, q) in enumerate(DIALS):
            d = c.smin(d, c.pin(P, at + M[0] * cx + M[1] * cy - M[2] * .040, at + M[0] * cx + M[1] * cy + M[2] * .0035, q + .0016, .003), .002)
        return d

    c.cast(soup, 'plastic_matt', foam, at - (.15, .10, .10), at + (.15, .10, .10), .0042, group='dash', name='dash')
    for i, (cx, cy, q) in enumerate(DIALS):
        o = at + M[0] * cx + M[1] * cy
        t = np.linspace(0, 2 * math.pi, 49)[:-1]
        P = o + M[2] * .0036 + np.cos(t)[:, None] * M[0] * q + np.sin(t)[:, None] * M[1] * q
        p = pk.polygon(P, M[2])
        d = p[0] - at
        soup.add('dial_face', p, np.stack([d @ M[0] / DASH['w'] + .5, d @ M[1] / DASH['h'] + .5], 1), group='dash')
        soup.add('plastic', pk.lathe([(q - .0004, .0030), (q + .0006, .0072), (q + .0022, .0082), (q + .0044, .0080), (q + .0058, .0062), (q + .0060, -.008)], o, M[2], 72), group='dash')
    b = np.array(sk.rounded([(-.054, -.0600), (.060, -.0600), (.060, -.0480), (-.054, -.0480)], .004, 2))
    p = pk.polygon(at + M[2] * -.0032 + b[:, :1] * M[0] + b[:, 1:] * M[1], M[2])
    d = p[0] - at
    soup.add('dial_face', p, np.stack([d @ M[0] / DASH['w'] + .5, d @ M[1] / DASH['h'] + .5], 1), group='dash')
    # the stay of tube behind it, the cables down
    for s in (-1, 1):
        soup.add('steel_dark', pk.tube(c._catmull(np.array([(s * .040, .900, .450), (s * .070, .905, .520), (s * .100, .915, .600)]), 9), .0060, 10), group='dash')
    R.pipe(soup, 'hose', [(.080, .905, .452), (.070, .850, .470), (.030, .780, .460)], .0045, 8, group='dash')
    R.pipe(soup, 'hose', [(-.006, .900, .452), (-.010, .850, .480), (-.020, .780, .470)], .0050, 8, group='dash')


def cockpit(soup):
    """the dark inner sides between the cowl's edge and the dash"""
    s = B.panels()['up']
    for m in (1, -1):
        rows = [[], []]
        for z in np.linspace(.300, .560, 14):
            p, _ = s.shoot(np.array([[m * .6, .742 - .06 * (z - .3), z]]), (-m, 0, 0))
            if np.isfinite(p).all():
                rows[0].append(p[0] + (-m * .008, 0, 0))
                rows[1].append((m * .120, .760, z))
        if len(rows[0]) > 3:
            P, N, T = pk.loft([np.array(rows[0]), np.array(rows[1])], deg=60)
            if N[:, 1].mean() < 0:
                P, N, T = P, -N, T[:, ::-1]
            soup.add('plastic_matt', (P, N, T), group='tray')


def indicators(soup):
    """in front an orange block on the cowl's flank in its black frame, behind a pair on short arms"""
    p, n = B.panels()['whole'].shoot(np.array([[.6, .6250, .5050]]), (-1, 0, 0))
    at, a = p[0], n[0]
    e = c.unit(Z - a * a[2])
    M = np.stack([e, np.cross(a, e), a])
    soup.add('plastic', pk.bevel_box(at + a * .0050, (.0780, .0500, .0160), .010, 3, M.T), group='indicators', both=True)
    soup.add('lens_turn_solid', pk.bevel_box(at + a * .0120, (.0690, .0415, .0160), .0090, 3, M.T), group='indicators', both=True)
    BK.indicator(soup, (.1500, .8000, -.9250), (.0500, .8050, -.8850), (.08, .02, -1.0), (.058, .040, .056))


def rear_end(soup):
    """the arm under the tail that carries the plate, its lamp"""
    way = c.Path([(0, .7900, -.7200), (0, .7980, -.8200), (0, .7820, -.8900), (0, .7300, -.9480), (0, .6500, -.9940)], up=(0, .6, .8))

    def f(P):
        return c.beam(P, way, [.130, .132, .124, .110, .108], [.030, .024, .018, .012, .010], .005)

    c.cast(soup, 'plastic', f, (-.09, .62, -1.02), (.09, .84, -.70), .0052, group='tray', name='plate arm')
    BK.plate(soup, (0, .6950, -.9860), 30.0)
    soup.add('plastic', pk.bevel_box((0, .7850, -.9450), (.070, .020, .032), .004), group='tray')
    soup.add('lamp_window', pk.bevel_box((0, .7748, -.9470), (.052, .003, .020), .001), group='tray')
    # the underside of the seat's cowl
    n = 9
    rows = []
    for z, x, y in ((-.180, .130, .604), (-.300, .130, .596), (-.420, .124, .598), (-.500, .118, .608), (-.545, .113, .622), (-.620, .104, .646), (-.740, .090, .708), (-.860, .076, .782), (-.925, .068, .838)):
        u = np.linspace(-1, 1, n)
        rows.append(np.stack([u * x, y + .034 * (1 - u ** 4), np.full(n, z)], 1))
    s = C.outward(C.grid(np.array(rows)), -Y)
    N = s.normals()
    soup.add('plastic_matt', (s.P, N, s.triangles()), group='tray')


SLAB = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'               # (upright slabs and heavy stems, as the maker's name has them)
BLACK = '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc'


def letters(soup):
    """the marks, laid on the cowl where the photograph of the SE has them: the maker's name along the lower stripe, the bike's on the blue"""
    s = B.panels()['whole']

    def word(mat, text, at, way, height, long, off=0.0, **k):
        way = np.array(way, float) / np.hypot(*way)
        for side in (1, -1):                                                   # (way: along the bike towards its front; read from the front on its left, from behind on its right)
            mid = np.array(at) - way * off * side                              # (off: how far behind the middle of the line it stands, as one reads)
            a, b = mid - way * long / 2, mid + way * long / 2
            K.lay(soup, mat, text, s, (0.2, b[1], b[0]), (0.2, a[1], a[0]), height, side, **k)

    word('mark_navy', 'HONDA', (.1378, .3037), (.819, -.574), .0465, .392, high=.0007, shear=0.0, wide=1.12, font=SLAB, space=1.05, fat=.0017)
    word('mark_white', 'NSR', (.4370, .5590), (1, -.236), .0262, .150, high=.0007, shear=.25, wide=1.95, font=BLACK)
    word('mark_red', 'RC', (.4280, .5320), (1, -.236), .0118, .046, off=-.033, high=.0007, shear=.25, wide=1.9, font=BLACK)
    word('mark_white', 'VALVE', (.4280, .5320), (1, -.236), .0118, .060, off=.027, high=.0007, shear=.25, wide=1.15, font=BLACK)
