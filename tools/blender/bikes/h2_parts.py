"""The Ninja H2's screen, mirrors, instrument, mudguard, seat and tail (the corners: h2_body.py)."""
import math

import numpy as np

import bikeparts as BK
import cage as K
import cast as c
import fitkit as fk
import panelkit as pk
import running as R
import surfkit as sk
import h2_body as H2
from h2_body import INF, Q, X, Y, Z, _of, put, stripe, whole

SCREEN = dict(b0=(0, .9350, .7135), b1=(.083, .9490, .6905), b2=(.113, .9795, .6120), b3=(.133, 1.0155, .5310), b4=(.139, 1.0520, .4530),
              c0=(0, 1.0340, .6060), c1=(.0700, 1.0390, .5830), c2=(.1080, 1.0450, .5270), c3=(.1300, 1.0500, .4760),
              t0=(0, 1.1290, .4770), t1=(.0540, 1.1270, .4640), t2=(.0960, 1.1160, .4370), t3=(.1230, 1.0880, .4230))
SCREEN_F = ['b0 b1 c1 c0', 'b1 b2 c2 c1', 'b2 b3 c3 c2', 'b3 b4 c3', 'c0 c1 t1 t0', 'c1 c2 t2 t1', 'c2 c3 b4 t3 t2']


def screen(soup):
    net = whole(SCREEN, SCREEN_F, corners='b4 t3', out=(0, .75, .65)).net(3)
    N = net.normals()
    T = net.triangles()
    soup.add('glass', (net.P, N, T), group='screen')
    soup.add('glass', (net.P - N * 0.0030, -N, T[:, ::-1]), group='screen_inner')
    P, N, T, _ = K.rim(net, 0.0009, 0.0016, 2, 0.0)
    soup.add('screen_edge', (P, N, T), group='screen_edge')
    for at in ((.146, 1.0400, .4660), (.1230, 1.0010, .5560)):
        soup.add('bolt', R.button(at, pk.unit(np.array([.80, .55, .25])), 0.0058, 0.0024, 12), group='screws', both=True)


def mirrors(soup):
    """the wing shaped mirrors on the cowl's shoulders, the indicator's strip in their front edge"""
    at = np.array([.2920, .9360, .6900])
    M = np.stack([c.unit(np.array([1, .16, -.10])), Y, Z])
    M[1] = c.unit(np.cross(M[2], M[0]))
    M[2] = np.cross(M[0], M[1])

    def f(P):
        q = (P - at) @ M.T
        t = np.clip((q[:, 2] + .055) / .110, 0, 1)                             # from the glass (0) to the nose (1)
        s = np.clip((q[:, 0] + .085) / .170, 0, 1)
        k = (1 - .78 * t ** 1.3) * (1 - .30 * s)
        d = c.block(np.stack([q[:, 0], (q[:, 1] - .010 * t) / k, q[:, 2]], 1), (0, 0, 0), (.172, .070, .112), .008) * np.minimum(k, 1)
        d = c.smax(d, q[:, 2] - (.056 - .070 * s), .010)
        foot = c.beam(P, c.Path([(.196, .8720, .7060), (.206, .8920, .7000), (.226, .9180, .6920)], up=(0, .3, 1)), [.022, .026, .034], [.060, .054, .048], .008)
        # (the glass' bed last, 5 mm deep behind the glass)
        return c.smax(c.smin(d, foot, .014), -c.block(np.stack([q[:, 0], q[:, 1] / (1 - .30 * s), q[:, 2]], 1), (0, 0, -.0600), (.158, .058, .026), .004), .001)

    c.cast(soup, 'mirror_shell', f, (.17, .84, .60), (.40, 1.01, .78), 0.0040, group='mirrors', both=True, name='mirror')
    ring = np.array([(-.0780, -.0278), (.0780, -.0200), (.0780, .0200), (-.0780, .0278)])
    ring = np.array(sk.rounded([tuple(v) for v in ring], .010, 4))
    # (behind the housing's edge, towards the rider)
    BK.mirror_glass(soup, at + ring[:, :1] * M[0] + ring[:, 1:] * M[1] - M[2] * .0525, -M[2])
    lip = np.array(sk.rounded([(-.0780, -.0278), (.0780, -.0200), (.0780, .0200), (-.0780, .0278)], .010, 7)) * (1.030, 1.075)
    soup.add('mirror_shell', pk.tube(at + lip[:, :1] * M[0] + lip[:, 1:] * M[1] - M[2] * .0556, .0034, 10, closed=True), both=True, group='mirrors')
    way = np.array([(-.034, .0110, .0545), (.020, .0100, .0325), (.060, .0085, .0130)]) @ M + at
    way = c._catmull(way, 12)
    soup.add('lens_turn', pk.sweep(way, np.broadcast_to(M[1], way.shape), sk.rounded([(-.004, -.0045), (.004, -.0045), (.004, .0045), (-.004, .0045)], .002, 2)), group='indicators', both=True)


KAWASAKI = ((.1592, .9349, .2015), (.1670, .9544, .0709))                     # (read on the photograph, laid on the nets)
NINJA = ((.1058, .8669, -.5600), (.0843, .8927, -.6429))
BADGE = ((.0887, .8637, -.6389), (.0772, .8681, -.6705))

DASH = dict(at=np.array([0.0, .9560, .5080]), w=.200, h=.112, tilt=52.0)


def dash_frame():
    a = math.radians(DASH['tilt'])
    n = np.array([0.0, math.sin(a), -math.cos(a)])
    return np.stack([-X, np.cross(n, -X), n])                                  # (right as the rider sees it, up, towards him)


def dial_picture(w=896, h=502):
    """the instrument: an arc of the engine's speed, a panel of figures under it; our own drawing"""
    import car_common as CC
    U, V = fk.grid_uv(w, h)
    x, y = (U - 0.5) * DASH['w'], (V - 0.5) * DASH['h']
    a = np.full((h, w, 3), 0.016, np.float32)
    px = w / DASH['w']

    def paint(k, col):
        nonlocal a
        k = np.clip(k, 0, 1)[..., None]
        a = a * (1 - k) + np.asarray(col, np.float32) * k

    def word(t, cx, cy, height, col):
        H = max(8, int(round(height * px * 1.3)))
        W_ = int(H * 0.95 * max(1, len(t)) + 8)
        m = CC.text_mask(t, W_, H, 0.77)
        i, j = int(round((cx / DASH['w'] + 0.5) * w - W_ / 2)), int(round((cy / DASH['h'] + 0.5) * h - H / 2))
        k = np.zeros((h, w), np.float32)
        j0, i0, j1, i1 = max(j, 0), max(i, 0), min(j + H, h), min(i + W_, w)
        k[j0:j1, i0:i1] = m[j0 - j:j1 - j, i0 - i:i1 - i]
        paint(k, col)

    white, lime, red = (.90, .92, .90), (.30, .80, .16), (.85, .05, .04)
    cx, cy, r = -.030, -.004, .046
    q, b = np.hypot(x - cx, y - cy) / r, (225 - np.degrees(np.arctan2(y - cy, x - cx))) % 360
    paint(np.clip((1 - q) * r * px, 0, 1), (.028, .029, .032))
    paint((np.abs(q - .965) < .010) * (b < 271), white)
    paint(((q > .87) & (q < .955) & (b > 270 * 11.5 / 14) & (b < 270)).astype(float), red)
    for step, inner, thick in ((270 / 28, .90, .010), (270 / 14, .84, .022)):
        f = np.abs((b + step / 2) % step - step / 2) * math.pi / 180 * q
        paint(((q > inner) & (q < .96) & (b < 271)) * np.clip((thick - f) * r * px + .5, 0, 1), white)
    for k in range(15):
        t = math.radians(225 - 270 * k / 14)
        word(str(k), cx + math.cos(t) * r * .73, cy + math.sin(t) * r * .73, .0052, white)
    word('N', cx, cy + .004, .0130, lime)
    word('r/min x1000', cx, cy - .020, .0028, white)
    panel = np.maximum(np.abs(x - .056) - .037, np.abs(y - .004) - .034)
    paint(np.clip(-panel * px, 0, 1), (.10, .125, .115))
    word('0', .066, .010, .0200, white)
    word('km/h', .080, -.010, .0036, white)
    word('0.0 bar', .044, -.022, .0050, white)
    word('012 540 km', .064, .032, .0040, white)
    for k, col in enumerate(((.05, .55, .10), (.75, .45, .03), (.65, .03, .03), (.05, .20, .75))):
        paint(np.clip((.0026 - np.hypot(x - (-.012 + k * .012), y - .0500)) * px, 0, 1), np.array(col) * .35)
    return a


def dash(soup):
    M, at = dash_frame(), DASH['at']
    ring = np.array(sk.rounded([(-DASH['w'] / 2, -DASH['h'] / 2 + .006), (DASH['w'] / 2, -DASH['h'] / 2 + .006), (DASH['w'] / 2 - .006, DASH['h'] / 2), (-DASH['w'] / 2 + .006, DASH['h'] / 2)], .016, 5))
    P = at + ring[:, :1] * M[0] + ring[:, 1:] * M[1]
    q = pk.polygon(P, M[2])
    d = q[0] - at
    soup.add('dial_face', q, np.stack([d @ M[0] / DASH['w'] + .5, d @ M[1] / DASH['h'] + .5], 1), group='dash')

    def f(P):
        r = (P - at) @ M.T
        t = np.clip(-r[:, 2] / .060, 0, 1)
        body = c.slab(c.flat2(r[:, 0] / (1 - .35 * t), r[:, 1] / (1 - .35 * t), ring) * (1 - .35 * t) - .005, r[:, 2], -.060, .0055, .004)
        bed = c.slab(c.flat2(r[:, 0], r[:, 1], ring), r[:, 2], -.0002, .05, .0005)
        return c.smax(body, -bed, .0012)

    c.cast(soup, 'plastic', f, at - (.125, .095, .095), at + (.125, .095, .095), 0.0042, group='dash', name='dash')
    # the stay behind it, up to the cowl
    for s in (-1, 1):
        soup.add('steel_dark', pk.tube(c._catmull(np.array([(s * .050, .925, .545), (s * .062, .900, .610), (s * .055, .870, .700)]), 9), .0060, 10), group='dash')
    R.pipe(soup, 'hose', [(.0, .925, .545), (.010, .880, .560), (.015, .820, .520)], .0055, 8, group='dash')


GUARD = dict(g0=(0, .5600, .9250), g1=(0, .5990, .8660), g2=(0, .6170, .8000), g3=(0, .6210, .7350), g4=(0, .6120, .6550),
             s0=(.0320, .5540, .9080), s1=(.0640, .5650, .8640), s2=(.0840, .5790, .8050), s3=(.0930, .5820, .7300), s4=(.0920, .5740, .6500),
             c1=(.0440, .5930, .8650), c2=(.0580, .6070, .8000), c3=(.0640, .6100, .7330), c4=(.0620, .6010, .6540))
STAY = dict(a=(.0820, .5710, .8380), b=(.0850, .5800, .7980), d=(.0980, .5480, .7600), e=(.1130, .5040, .6880), f=(.1190, .4610, .7020), g=(.1245, .4120, .7300), h=(.1290, .3560, .7560), i=(.1275, .3800, .7660), j=(.1120, .5020, .7820), k=(.0920, .5580, .8080))


def guard(soup):
    net = whole(GUARD, ['g0 s0 s1 c1 g1', 'g1 c1 c2 g2', 'c1 s1 s2 c2', 'g2 c2 c3 g3', 'c2 s2 s3 c3', 'g3 c3 c4 g4', 'c3 s3 s4 c4'], {'g0 c1 c2 c3 c4': 1, 'g0 g1 g2 g3': 2}, corners='g0 s4', out=(0, 1, .3)).net(3)
    K.panel(soup, 'paint', net, group='guard', node='steer', both=False, r=0.0025, depth=0.006, deg=30)
    net = K.Cage(STAY, ['a k d b', 'k j d', 'd j f e', 'j i g f', 'i h g'], {'k j i': 2}, corners='a b e h', out=X).net(3)
    K.panel(soup, 'paint', net, group='guard', node='steer', both=True, r=0.0025, depth=0.006, deg=24)
    for at in ((.1275, .3990, .7500), (.1165, .4850, .7150)):
        soup.add('bolt', R.button(np.array(at) + (.0035, 0, 0), X, .0075, .0036, 14), group='guard', node='steer', both=True)


SEAT = dict(m0=(0, .8310, -.1880), m1=(0, .8280, -.2700), m2=(0, .8370, -.3400), m3=(0, .8590, -.4030), m4=(0, .8870, -.4740), m5=(0, .8950, -.5400),
            w0=(.0600, .8260, -.1800), w1=(.0920, .8240, -.2600), w2=(.1050, .8330, -.3400), w3=(.1000, .8560, -.4080), w4=(.0860, .8850, -.4760), w5=(.0800, .8950, -.5400),
            l0=(.1040, .7740, -.1550), l1=(.1280, .7540, -.2050), l2=(.1340, .7640, -.2580), l3=(.1290, .7810, -.4020), l4=(.1210, .8210, -.4640), l5=(.1100, .8700, -.5400),
            v0=(.1010, .8040, -.1680), v1=(.1260, .7960, -.2300), v2=(.1330, .8050, -.3300), v3=(.1270, .8260, -.4050), v4=(.1130, .8600, -.4700))


def seat(soup):
    f = ['m0 w0 w1 m1', 'm1 w1 w2 m2', 'm2 w2 w3 m3', 'm3 w3 w4 m4', 'm4 w4 w5 m5', 'w0 v0 v1 w1', 'w1 v1 v2 w2', 'w2 v2 v3 w3', 'w3 v3 v4 w4', 'w4 v4 l5 w5', 'v0 l0 l1 v1', 'v1 l1 l2 v2', 'v2 l2 l3 v3', 'v3 l3 l4 v4', 'v4 l4 l5']
    net = whole(SEAT, f, corners='l0 l5', out=Y).net(3)
    K.panel(soup, 'seat', net, group='seat', both=False, r=0.006, depth=0.006, deg=40)
    for s in (1, -1):                                                          # the seam along the cover's shoulder
        way = np.array([SEAT[k] for k in ('w0', 'w1', 'w2', 'w3', 'w4')]) * (s, 1, 1) + (0, -.0016, 0)
        soup.add('seat_seam', pk.tube(c._catmull(way, 40), .0014, 6), group='seat')
    H = _of('a b c d e f', 'h_')
    P = dict(H, a2=H['a'] + (-.020, .004, 0), b2=H['b'] + (-.022, .002, .006), c2=H['c'] + (-.022, .006, .004), d2=H['d'] + (-.022, .006, 0), e2=H['e'] + (-.018, .003, -.004))
    put(soup, 'seat', K.Cage(P, ['a f c b', 'f e d c', 'b2 b c c2', 'c2 c d d2', 'd2 d e e2', 'a2 a b b2'], {'a b c d e': 2}, corners='a e', out=lambda m: (1, .4, 0)), 'seat', 3, r=0.003, depth=0.004, deg=40)
    # the pad behind the rider, the cover over the tail's middle
    pad = np.array([(-.4180, .8900), (-.4320, .9370), (-.5060, .9960), (-.5380, .9980), (-.5420, .9000)])
    c.cast(soup, 'seat', lambda P: c.slab(c.flat2(P[:, 2], P[:, 1], pad) + .004, P[:, 0], -.0720, .0720, .012), (-.09, .87, -.56), (.09, 1.02, -.40), 0.0052, group='seat', name='pad')
    cap = np.array([(-.5380, .9100), (-.5430, 1.0050), (-.6120, 1.0160), (-.6560, 1.0150), (-.6500, .9200)])
    c.cast(soup, 'plastic', lambda P: c.slab(c.flat2(P[:, 2], P[:, 1], cap) + .003, P[:, 0], -.0560, .0560, .010), (-.08, .89, -.68), (.08, 1.04, -.52), 0.0052, group='tail_cap', name='cap')


def tail_mid():
    L = _of('a b tip c d e f g h i j k l m n o q r', 'l_')
    r, o2 = L['r'] * .5 + L['g'] * .5 + (.006, .002, 0), L['o'] + (0, -.020, .006)
    mid = dict(o=L['o'] + (-.004, 0, 0), q=L['q'] + (-.003, -.004, 0), e=L['e'] + (0, -.004, 0), f=L['f'], g=L['g'] + (-.004, .004, 0), r=r + (-.004, .004, 0), o2=o2 + (-.004, .004, 0))
    return K.Cage(mid, ['o o2 r q', 'q r g e', 'e g f'], corners='o q e f g o2', out=X)


def tail(soup):
    """the chrome tail in three fields, the black one with the letters let into it, the lamp's upright bar at its end"""
    L = _of('a b tip c d e f g h i j k l m n o q r', 'l_')
    L.update(ta=(0, 1.0220, -.6560), tb=(0, 1.0170, -.8360), hr=(.0980, .9500, -.5860), h0=(.0700, .9950, -.6100), o2=L['o'] + (0, -.020, .006))
    L = {k: np.array(v, float) for k, v in L.items()}
    up = whole({k: L[k] for k in ('ta', 'a', 'b', 'tb', 'h0', 'hr', 'q', 'e', 'd', 'c', 'tip')}, ['ta a b tb', 'a h0 hr q', 'a q e d', 'a d c b', 'b c tip', ][:5], {'a b': 2, 'h0 a': 2}, corners='hr tip e q ta tb h0', out=lambda m: (np.sign(m[0]) * .6 if abs(m[0]) > .02 else 0, .8, 0)).net(3)
    K.panel(soup, 'paint', up, group='tail', both=False, r=0.0028, depth=0.007, deg=26)
    low = {k: L[k] for k in ('o2', 'n', 'm', 'l', 'k', 'j', 'i', 'h', 'g')}
    low['r2'] = L['r'] * .5 + L['g'] * .5 + (.006, .002, 0)
    put(soup, 'paint', K.Cage(low, ['o2 n i h', 'n m j i', 'm l k j', 'o2 h g r2'], corners='k g o2 n r2', out=X), 'tail_low', 3, r=0.0028, depth=0.007, deg=26)
    put(soup, 'black_gloss', tail_mid(), 'tail_mid', 3, r=0.0022, depth=0.006, deg=26)
    # the light: an upright bar down each side of the tail's end, joined over the plate's arm
    a = np.array([L['d'] + (-.002, -.002, -.006), L['c'] + (-.004, -.006, .006), L['c'] * .4 + L['f'] * .6 + (-.004, -.002, -.012), L['f'] + (-.004, -.004, -.004), L['e'] + (-.002, -.004, -.004)])
    net = K.Cage(dict(zip('abcde', a)), ['a b c d e'], corners='a b c d e', out=(.5, 0, -1)).net(3)
    P, N, T = net.P, net.normals(), net.triangles()
    y0, y1 = P[:, 1].min(), P[:, 1].max()
    uv = np.stack([(P[:, 2] - P[:, 2].min()) / np.ptp(P[:, 2]), (P[:, 1] - y0) / (y1 - y0)], 1)
    soup.add('taillight', (P, N, T), uv, group='tail_lamp', both=True)
    P, N, T, _ = K.rim(net, .0018, .012, 2)
    soup.add('lens_red', (P, N, T), group='tail_lamp', both=True)
    b = [np.array([(-.034, .9560, -.7800), (.034, .9560, -.7800), (.034, .9180, -.7560), (-.034, .9180, -.7560)])]
    n = pk.unit(np.array([0, -.55, -.84]))
    uv = np.array([(0, 1), (1, 1), (1, 0), (0, 0)], float)
    q = pk.polygon(b[0], n)
    soup.add('taillight', q, uv[np.abs(q[0][:, None] - b[0][None]).sum(-1).argmin(1)], group='tail_lamp')

    # its dark inside down to the wheel's cover
    inner = np.array([(-.3700, .7600), (-.5000, .7500), (-.6000, .8000), (-.7200, .9100), (-.7900, .9720), (-.7300, .9900), (-.6000, .9700), (-.4600, .8600)])
    half = lambda P: np.interp(-P[:, 2], [.37, .50, .62, .72, .80], [.108, .098, .078, .046, .028])
    c.cast(soup, 'plastic', lambda P: c.slab(c.flat2(P[:, 2], P[:, 1], inner), P[:, 0] / half(P) * .1, -.1, .1, .006), (-.12, .72, -.82), (.12, 1.0, -.34), 0.0075, group='tray', name='tail inside')


def rear_end(soup):
    """the arm under the tail that carries the plate, its lamp and the indicators"""
    way = c.Path([(0, .8500, -.6300), (0, .8640, -.7300), (0, .8580, -.8300), (0, .8380, -.9400), (0, .8230, -1.0150)], up=Y)

    def f(P):
        d = c.beam(P, way, [.060, .096, .092, .096, .100], [.036, .046, .040, .032, .012], .007)
        drop = np.array([(-.9000, .8280), (-.9800, .8240), (-1.0040, .7600), (-1.0380, .6500), (-1.0260, .6480), (-.9560, .7420)])
        return c.smin(d, c.slab(c.flat2(P[:, 2], P[:, 1], drop), P[:, 0], -.045, .045, .006), .010)

    c.cast(soup, 'plastic', f, (-.07, .63, -1.06), (.07, .90, -.60), 0.0055, group='tray', name='plate arm')
    BK.plate(soup, (0, .7050, -1.0330), 24.0)
    soup.add('plastic', pk.bevel_box((0, .7950, -1.0180), (.066, .018, .030), .004), group='tray')
    soup.add('lamp_window', pk.bevel_box((0, .7855, -1.0200), (.050, .003, .018), .001), group='tray')
    BK.indicator(soup, (.1240, .8150, -.8750), (.0300, .8420, -.8500), (.06, .02, -1.0), (.062, .026, .080))


def letters(soup):
    """the marks, our own strokes: the maker's name standing proud on the tank, the bike's script and its badge on the tail"""
    net = H2.tank_cage().net(3)
    for s in (1, -1):
        K.lay(soup, 'lamp_chrome', 'Kawasaki', net, KAWASAKI[0], KAWASAKI[1], 0.0215, s, high=0.0022, shear=0.0, wide=1.35)
    net = tail_mid().net(3)
    for s in (1, -1):
        n = K.Net(net.P * (s, 1, 1), net.Q if s > 0 else net.Q[:, ::-1], net.own, net.S)
        K.lay(soup, 'lamp_silver', 'Ninja', n, NINJA[0], NINJA[1], 0.0200, s, high=0.0008, shear=0.45, wide=0.95)
        K.lay(soup, 'lens_red', 'H2', n, BADGE[0], BADGE[1], 0.0105, s, high=0.0012, shear=0.2, wide=1.2)


def lamp_pictures(n=256):
    """the projector's lens as it lights: a bright ball, darker at its rim, the cut-off's shade across it"""
    U, V = fk.grid_uv(n, n)
    p, q = (U - 0.5) / 0.5, (V - 0.5) / 0.5
    d = np.hypot(p, q)
    k = np.clip(0.24 + 0.74 * np.exp(-((p + 0.05) ** 2 + (q - 0.12) ** 2) / 0.34) - 0.30 * sk.ramp(0.86, 1.0, d) + 0.10 * np.exp(-((d - 0.80) / 0.05) ** 2), 0, 1)
    return np.stack([k, k, np.clip(k * 1.03, 0, 1)], -1).astype(np.float32)


def tail_picture(w=128, h=256):
    """the tail lamp's bars: rows of light behind a red lens"""
    U, V = fk.grid_uv(w, h)
    spots = np.exp(-(((U * 4) % 1 - 0.5) ** 2 + ((V * 9) % 1 - 0.5) ** 2) / 0.10)
    k = (0.50 + 0.50 * spots) * (0.85 + 0.15 * np.cos(V * 2 * math.pi * 27))
    return np.clip(np.stack([0.74 * k + 0.05, 0.045 * k, 0.05 * k], -1), 0, 1).astype(np.float32)
