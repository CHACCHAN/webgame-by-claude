"""
The Ninja H2's bodywork as cages (cage.py): its fields are flat and end in crisp lines. The corners were read on three photographs
whose cameras were solved together (fitdata/ninjah2/corners.json; photos.json has the credits), the bike's left side; both sides are alike but
for the air duct (left) and the engine's cover (right).

`paint` = the mirror coat (the game's own swatches), `black_gloss` the black fields under it, `lime` the edges' stripes.
"""
import json
import math
import os

import numpy as np

import cage as K
import cast as c
import fitkit as fk
import panelkit as pk
import running as R
import surfkit as sk

HERE = os.path.dirname(os.path.abspath(__file__))
Q = {k: np.array(v) for k, v in json.load(open(os.path.join(HERE, 'fitdata', 'ninjah2', 'corners.json'))).items()}
INF = K.INF
X, Y, Z = np.eye(3)


def _of(names, prefix, **more):
    d = {n: Q[prefix + n] for n in names.split()}
    d.update({k: np.array(v, float) for k, v in more.items()})
    return d


def whole(points, faces, sharp=None, corners='', out=None):
    """a cage told for the left side, with its mirror image: points on the middle line (x = 0) are shared"""
    P = {k: np.array(v, float) for k, v in points.items()}
    twin = {k: k if abs(v[0]) < 1e-6 else k + "'" for k, v in P.items()}
    P.update({twin[k]: v * (-1, 1, 1) for k, v in list(P.items()) if twin[k] != k})
    F = list(faces) + [' '.join(twin[k] for k in reversed(f.split())) for f in faces]
    S = dict(sharp or {})
    S.update({' '.join(twin[k] for k in w.split()): n for w, n in list(S.items())})
    return K.Cage(P, F, S, ' '.join([corners] + [twin[k] for k in corners.split()]), out)


def put(soup, mat, cage, group, levels=3, **k):
    k.setdefault('both', True)
    net = cage.net(levels)
    K.panel(soup, mat, net, group=group, **k)
    return net


def stripe(soup, mat, way, normals, width, group, lift=0.0006, both=True, node='body', n=24):
    """a painted line along a way over a panel: a flat ribbon a hair above it"""
    W = c._catmull(np.asarray(way, float), n) if len(way) > 2 else np.linspace(way[0], way[1], n)
    t = np.linspace(0, 1, len(normals))
    N = pk.unit(np.stack([np.interp(np.linspace(0, 1, len(W)), t, np.asarray(normals, float)[:, k]) for k in range(3)], 1))
    d = pk.unit(np.gradient(W, axis=0))
    s = pk.unit(np.cross(N, d))
    w = np.broadcast_to(np.interp(np.linspace(0, 1, len(W)), np.linspace(0, 1, len(np.atleast_1d(width))), np.atleast_1d(width)), len(W))[:, None] / 2
    A, B = W + s * w + N * lift, W - s * w + N * lift
    P = np.concatenate([A, B])
    i = np.arange(len(W) - 1)
    m = len(W)
    T = np.concatenate([np.stack([i, i + m, i + m + 1], 1), np.stack([i, i + m + 1, i + 1], 1)])
    soup.add(mat, (P, np.concatenate([N, N]), T), group=group, both=both, node=node)


# ---- the nose ---------------------------------------------------------------------------------------------------------------------
UP = dict(a0=(0, .824, .893), a1=(0, .847, .862), a2=(0, .866, .836), a3=(0, .906, .772), a4=(0, .934, .716),
          l0=(.0546, .801, .877), l1=(.057, .840, .852), l15=(.076, .873, .810), l2=(.096, .907, .765), l25=(.119, .949, .682), l3=(.144, .990, .592), l4=(.150, 1.020, .505),
          s1=(.083, .947, .693), s2=(.113, .977, .614), s3=(.133, 1.013, .533), s4=(.139, 1.050, .455), s5=(.129, 1.071, .418),
          e1=(.095, .824, .828), e2=(.132, .845, .776), e3=(.184, .848, .727), e4=(.219, .843, .674), e5=(.236, .855, .598), e6=(.236, .893, .598),
          c1=(.090, .846, .823), c15=(.123, .879, .782), c2=(.160, .901, .716), c3=(.205, .928, .606), p2=(.180, .985, .528), p3=(.163, 1.006, .445), p4=(.149, 1.027, .398))
UP_F = ['a0 l0 l1 a1', 'a1 l1 l15 a2', 'a2 l15 l2 a3', 'a3 l2 s1 a4', 'l2 l25 s2 s1', 'l25 l3 s3 s2', 'l3 l4 s4 s3', 'l4 p4 s5 s4', 'l0 e1 c1 l1', 'l1 c1 c15 l15', 'l15 c15 c2 l2', 'l2 c2 c3 l25', 'l25 c3 p2 l3',
        'l3 p2 p3 l4', 'l4 p3 p4', 'e1 e2 c15 c1', 'e2 e3 c2 c15', 'e3 e4 e5 c2', 'e5 e6 c3 c2']
UP_S = {'l0 l1 l15 l2 l25 l3 l4': 2, 'c1 c15 c2 c3': 3, 'a0 l0 e1': INF, 'e1 c1': 1, 'e3 c2': 1, 'e5 c2': 1}


def upper(soup):
    net = whole(UP, UP_F, UP_S, corners='l0 e4 e5 e6 c3 p4 s5').net(3)
    K.panel(soup, 'paint', net, group='upper', both=False, r=0.0028, depth=0.006, deg=30)
    n = [(0.45, .8, .4), (0.35, .88, .3), (0.45, .85, .25), (.5, .84, .2)]
    stripe(soup, 'lime', [UP['l1'] + np.array([.004, .0012, 0]), UP['l15'], UP['l2'], UP['l25'], np.array(UP['l3']) + (0, .001, 0)], n, [0.0035, 0.0062, 0.0062, 0.005, 0.0025], 'letters')
    for at in ((.176, .8665, .728), (.224, .866, .640)):
        soup.add('bolt', R.button(at, pk.unit(np.array([.86, .32, .30])), 0.0055, 0.0022, 12), group='screws', both=True)
    # the maker's mark on the brow: a ring with a leaf, our own shape
    at, ax = np.array([0, .8685, .8385]), pk.unit(np.array([0, .76, .65]))
    e1, e2 = np.array([1.0, 0, 0]), pk.unit(np.cross(ax, (1.0, 0, 0)))
    t = np.linspace(0, 2 * math.pi, 41)[:-1]
    soup.add('lamp_chrome', pk.sweep(at + 0.0235 * np.cos(t)[:, None] * e1 + 0.0135 * np.sin(t)[:, None] * e2, np.broadcast_to(ax, (40, 3)), sk.rounded([(-.0022, 0), (.0022, 0), (.0022, .0026), (-.0022, .0026)], .0008, 2), closed=True), group='letters')
    for q in (-0.62, 0.0, 0.62):
        a, b = at - e2 * 0.011 + e1 * q * 0.010, at + e2 * 0.0115 * math.cos(q) + e1 * 0.0235 * math.sin(q) * 0.9
        soup.add('lamp_chrome', pk.sweep(np.linspace(a, b, 5), np.broadcast_to(ax, (5, 3)), sk.rounded([(-.0017, 0), (.0017, 0), (.0017, .0024), (-.0017, .0024)], .0007, 2)), group='letters')


def recess(soup):
    """the black intake between the chrome cowl, the spike and the lower lip: a shelf, a deep mouth, its slats"""
    P = dict(a=(.058, .792, .871), b=(.096, .817, .824), cc=(.133, .838, .772), d=(.180, .840, .727), e=(.222, .822, .700), f=(.212, .788, .752),
             g=(.063, .776, .850), h=(.110, .800, .812), i=(.150, .806, .786), j=(.196, .786, .772))
    put(soup, 'plastic', K.Cage(P, ['a g h b', 'b h i cc', 'cc i j d', 'd j f e'], {'g h i j': INF}), 'panel_shelf', 2, r=0.002, depth=0.006)
    # the mouth's own walls, 70 mm deep, dark
    mouth = np.array([(.063, .776, .850), (.110, .800, .812), (.150, .806, .786), (.196, .786, .772), (.180, .765, .795), (.186, .708, .728), (.150, .701, .748), (.092, .712, .806), (.064, .735, .838)])
    back = mouth * (0.92, 1, 1) + (0.006, -0.002, -0.085)
    soup.add('liner', pk.loft([mouth, back], deg=30, flip=True, closed=True), group='liner', both=True)
    m = back.mean(0)
    soup.add('liner', pk.facet(np.concatenate([back, m[None]]), np.array([(i, (i + 1) % len(back), len(back)) for i in range(len(back))]), 40), group='liner', both=True)
    # three slats across it, each a blade that leans back
    for k, (a, b) in enumerate((((.072, .772, .838), (.150, .800, .780)), ((.074, .752, .832), (.176, .782, .762)), ((.082, .731, .818), (.182, .757, .748)))):
        a, b = np.array(a), np.array(b)
        way = np.linspace(a, b, 7) + np.array([0, 0, -0.006])
        soup.add('plastic', pk.sweep(way, np.broadcast_to((0, 1.0, -0.35), way.shape), sk.rounded([(-0.014, -0.0016), (0.014, -0.0016), (0.014, 0.0016), (-0.014, 0.0016)], 0.0012, 2), closed_profile=True), group='panel_shelf', both=True)


HEX = np.array([(0, .8195), (.030, .8180), (.0530, .7985), (.0585, .7670), (.0365, .7215), (.0150, .7030)])
HEX = np.concatenate([HEX, (HEX[:0:-1] * (-1, 1))[:]])


def lamp(soup):
    """one projector under the brow in a chrome frame of six sides, a clear cover over it"""
    z = lambda P: 0.8415 + 0.40 * np.clip(P[:, 1] - 0.703, 0, 1) * 1.05 - 0.9 * np.abs(P[:, 0]) ** 1.6
    ring = lambda s, dz: np.concatenate([(HEX - (0, .762)) * s + (0, .762), (z(HEX) + dz)[:, None]], 1)
    fine = lambda r: np.concatenate([np.linspace(a, b, 5)[:-1] for a, b in zip(r, np.roll(r, -1, 0))])
    rows = [fine(ring(s, dz)) for s, dz in ((1.0, -.012), (1.0, .0015), (.985, .0030), (.945, .0030), (.925, .0010), (.915, -.012))]
    soup.add('lamp_chrome', pk.loft(rows, deg=28, closed=True), group='lamps')
    rows = [fine(ring(s, dz)) for s, dz in ((.915, -.012), (.86, -.028), (.70, -.052), (.45, -.062))]
    soup.add('lamp_black', pk.loft(rows, deg=35, closed=True), group='lamps')
    at = np.array([0, .7585, .8330])
    soup.add('lamp_black', pk.polygon(rows[-1], (0, 0, 1)), group='lamps')
    soup.add('lamp_chrome', pk.lathe([(.0310, -.030), (.0310, -.003), (.0300, -.0005), (.0275, -.0005), (.0262, -.004), (.0255, -.012)], at, (0, 0, 1), 40), group='lamps')
    # the projector's lens, bulged; the game lights it
    prof = [(r, 0.0065 * (1 - (r / .0255) ** 2) - .008) for r in np.linspace(.0255, 0.0004, 10)]
    P, N, T = pk.lathe(prof, at, (0, 0, 1), 40)
    soup.add('headlight', (P, N, T), fk.grid_uv(prof, 40) if hasattr(fk, 'grid_uv') and False else np.stack([(P[:, 0] - at[0]) / .051 + .5, (P[:, 1] - at[1]) / .051 + .5], 1), group='lamps')
    for s in (-1, 1):                                                               # the position lamps' strips, over and beside it
        way = np.array([(s * .012, .806, .853), (s * .032, .798, .850), (s * .044, .780, .845)])
        soup.add('lamp_silver', pk.tube(c._catmull(way, 9), 0.0030, 8), group='lamps')
    cover = fine(ring(.93, .0012))
    m = cover.mean(0) + (0, 0, .006)
    rows = [cover, cover * .66 + m * .34 + (0, 0, .0022), cover * .33 + m * .67 + (0, 0, .0030)]
    soup.add('lamp_cover', pk.loft(rows, deg=60, closed=True), group='lamp_cover')
    soup.add('lamp_cover', pk.polygon(rows[-1], (0, 0, 1)), group='lamp_cover')


def lips(soup):
    """the chrome fangs beside the lamp and the lower lips behind them, each with a lime line"""
    F = dict(t=(.0520, .6755, .8630), a=(.0425, .7700, .8580), b=(.0640, .7560, .8450), o=(.0790, .7270, .8260), u=(.0800, .7000, .8230), i=(.0370, .7300, .8420), bk=(.0600, .7160, .8080), bl=(.0560, .6830, .8330))
    put(soup, 'lamp_chrome', K.Cage(F, ['a i t b', 'b t u o', 't bl u'], {'b t': INF, 'a i t': INF, 'b o': 1}), 'nose_fang', 2, r=0.0016, depth=0.004, back='lamp_chrome')
    e = np.array([(.0520, .6755, .8630), (.0760, .6765, .8360), (.1030, .6785, .8030), (.1450, .6790, .7550), (.1865, .6775, .7070), (.2110, .6990, .6960), (.2235, .7140, .6930)])
    i = np.array([(.0640, .7000, .8200), (.0850, .7030, .8020), (.1100, .7030, .7760), (.1480, .7020, .7360), (.1780, .7000, .7060), (.2000, .7080, .6900), (.2130, .7160, .6880)])
    P = {'e%d' % k: v for k, v in enumerate(e)}
    P.update({'i%d' % k: v for k, v in enumerate(i)})
    n = len(e)
    put(soup, 'black_gloss', K.Cage(P, ['e%d e%d i%d i%d' % (k, k + 1, k + 1, k) for k in range(n - 1)]), 'nose_lip', 2, r=0.0020, depth=0.004, rim_mat='lamp_chrome')
    P = {'e%d' % k: v for k, v in enumerate(e)}
    P.update({'l%d' % k: v + (0, -.0105, -.004) for k, v in enumerate(e)})
    put(soup, 'lamp_chrome', K.Cage(P, ['l%d l%d e%d e%d' % (k, k + 1, k + 1, k) for k in range(n - 1)]), 'nose_lipedge', 2, r=0.0012, depth=0.003, back=None)
    up = pk.unit(np.array([(.25, .92, .30)]))
    way = e * .72 + i * .28 + (0, .0012, 0)
    stripe(soup, 'lime', way[:6], np.repeat(up, 2, 0), [0.005, 0.0075, 0.0080, 0.0075, 0.005], 'letters', lift=0.0012)
    stripe(soup, 'lime', [np.array([.0730, .6935, .8300]), np.array([.0790, .7180, .8262])], [(.8, .1, .6), (.8, .1, .6)], [.0065, .0030], 'letters', lift=0.0012, n=6)


# ---- the side cowls ---------------------------------------------------------------------------------------------------------------
def side(soup):
    S = _of('n sp sl t c1 c2 e m pk h', 's_')
    # its upper edge is folded in: a bright shelf 12 mm wide
    lean = np.array([-.0125, .0050, -.0015])
    for k in ('n', 'h', 'pk', 'm', 'e'):
        S[k + 'i'] = S[k] + lean
    S['spi'] = S['sp'] + (-.006, .006, -.004)
    f = ['n sp sl t', 'n t c1 h', 'h c1 c2 pk', 'pk c2 e m', 'ni spi sp n', 'hi ni n h', 'pki hi h pk', 'mi pki pk m', 'ei mi m e']
    put(soup, 'paint', K.Cage(S, f, {'n t': INF, 'sp n h pk m e': INF}, corners='sp sl n t pk e m ni pki ei'), 'side_field', 3, r=0.0028, depth=0.010, deg=20)
    B = _of('t t1 t2 t3 t4 t5 l1 l2 l3 l4 l5 l6', 'b_')
    B['t'] = B['t'] + (-.004, 0, 0)
    for k in ('t1', 't2', 't3', 't4', 't5'):
        B[k + 'i'] = B[k] + (-.0120, .0045, 0)
    f = ['t l6 l5 t1', 't1 l5 l4 t2', 't2 l4 l3 t3', 't3 l3 l2 t4', 't4 l2 l1 t5', 't2i t1i t1 t2', 't3i t2i t2 t3', 't4i t3i t3 t4', 't5i t4i t4 t5']
    put(soup, 'paint', K.Cage(B, f, {'t t1': INF, 't1 t2 t3 t4 t5': INF}, corners='t5 t t1 t2 l1 l2 t5i t1i'), 'side_rear', 3, r=0.0028, depth=0.008, deg=20)
    C = _of('t t1 t2 t3 r0 r1 r2 r3 r4 r5 r6 tip f0 f1 f2 f3 f4 f5 f6 f7 f8', 'c_')
    f = ['t f0 f1 t1', 't1 f1 f2 t2', 't2 f2 f3 t3', 't3 f3 f4 r0', 'r0 f4 f5 r1', 'r1 f5 f6 r2', 'r2 f6 f7 r3', 'r3 f7 f8 r4', 'r4 f8 tip r5', 'r5 tip r6']
    f = ['t f0 f1 t1', 't1 f1 f2 t2', 't2 f2 f3 t3', 't3 f3 f4 r0', 'r0 f4 f5 r1', 'r1 f5 f6 r2', 'r2 f6 f7 r3', 'r3 f7 f8 r4', 'r4 f8 tip r5']
    put(soup, 'paint', K.Cage(C, f, corners='t tip r0 t3 r3 f8'), 'side_low', 3, r=0.0030, depth=0.008, deg=26)
    # its front, turned in towards the wheel
    T = _of('i0 i1 i2 i3 i4 i5 i6 i7 tip', 'r_')
    for k, n in (('o0', 'f0'), ('o1', 'f1'), ('o2', 'f2'), ('o3', 'f3'), ('o4', 'f5'), ('o5', 'f6'), ('o6', 'f7'), ('o7', 'f8'), ('o8', 'tip')):
        T[k] = Q['c_' + n] + (-.0035, -.0015, .0030)
    f = ['o%d i%d i%d o%d' % (k, k, k + 1, k + 1) for k in range(7)] + ['o7 i7 tip o8']
    put(soup, 'paint', K.Cage(T, f, corners='tip i0 o0'), 'side_front', 3, r=0.0026, depth=0.008, deg=26)
    # the outlet between the fields: a dark channel
    a = np.array([Q['b_l6'], Q['b_l5'], Q['b_l4'], Q['b_l3'], Q['b_l2']]) + (-.012, .008, 0)
    b = np.array([Q['c_t'], Q['c_t1'], Q['c_t2'], Q['c_t3'], Q['c_r0']]) + (-.012, -.008, 0)
    soup.add('liner', pk.loft([a, (a + b) / 2 + (-.010, 0, 0), b], deg=60), group='liner', both=True)
    # screws on dished seats
    for at, n in (((.2494, .7085, .6335), (.90, -.30, .30)), ((.2520, .7270, .5400), (.95, -.25, .15)), ((.2790, .7480, .4400), (.95, -.25, .18))):
        n = pk.unit(np.array(n))
        soup.add('bolt', R.button(np.array(at) + n * .001, n, 0.0068, 0.0026, 14), group='screws', both=True)


def fins(soup):
    """the field in front of the engine, the two blades that reach from it to the cowl, the small wing on the cowl's front"""
    D = _of('a b c c2 d e f g', 'd_')
    D.update({k + 'i': D[k] + (-.010, .0055, 0) for k in ('a', 'b', 'c')})
    D.update(ai2=D['a'] + (-.022, -.004, .010), gi2=D['g'] + (-.024, -.004, .012), fi2=D['f'] + (-.020, -.002, .012))
    f = ['a g f b', 'b f e d', 'b d c2 c', 'bi ai a b', 'ci bi b c', 'ai2 gi2 g a', 'gi2 fi2 f g']
    put(soup, 'paint', K.Cage(D, f, {'a b c': INF, 'a g f': INF}, corners='a b c c2 f g ai bi ci ai2 gi2 fi2 e'), 'side_fin', 3, r=0.0026, depth=0.008, deg=20)
    for a, b in (('v_f1', 'v_r1'), ('v_f2', 'v_r2')):
        a, b = Q[a], Q[b]
        d = pk.unit(b - a)
        P = dict(t=a, o1=a + d * .030 + (.0040, .0012, 0), o2=b + (.001, 0, 0), i2=b + (-.030, .003, -.002), i1=a + d * .022 + (-.0230, .0010, 0))
        net = K.Cage(P, ['t o1 o2 i2 i1'], corners='t o2 i2 i1').net(2)
        up = net.normals()[:, 1].mean()
        if up < 0:
            net = K.Cage(P, ['t i1 i2 o2 o1'], corners='t o2 i2 i1').net(2)
        K.panel(soup, 'black_gloss', net, group='panel_blades', r=0.0016, depth=0.0030, back='lamp_chrome', rim_mat='lamp_chrome', inside=0.001)
        # (right up to the bright edge: a black line of 2 mm between them broke into dots from 3 m on)
        stripe(soup, 'lime', [a + d * .010 + (-.0027, .0005, 0), a + d * .040 + (-.0017, .0010, 0), b + (-.0045, .0010, 0)], [(0, 1, 0), (0, 1, 0)], [.004, .0090, .0090], 'letters', lift=0.0015)
    W = _of('r f t t2 u', 'w_')
    W['f'] = W['f'] + (.004, 0, .004)
    P = dict(r=W['r'], f=W['f'], t=W['t'] + (.022, .0035, .006), m=W['t2'] + (.016, .0015, .006), u=W['u'] + (.010, -.004, .004))
    net = K.Cage(P, ['r m t f u'], corners='r f t').net(2)
    if net.normals()[:, 1].mean() < 0:
        net = K.Cage(P, ['u f t m r'], corners='r f t').net(2)
    K.panel(soup, 'paint', net, group='panel_blades', r=0.0016, depth=0.0030, back='paint', inside=0.001)


def duct(soup):
    """the air's way from the left intake to the supercharger: a glossy trunk along the cowl's rear edge; on the right the frame's cover"""
    T = [(.190, .768, .405), (.186, .7473, .3329), (.182, .6957, .2563), (.178, .657, .1634), (.172, .6475, .0813), (.166, .6500, .0150), (.160, .6577, -.0478)]
    F = [(.232, .7421, .4071), (.236, .7163, .3301), (.234, .6847, .2532), (.226, .6524, .1686), (.214, .6282, .0820), (.202, .6286, .0134), (.184, .6485, -.0651)]
    B = [(.226, .6616, .4154), (.228, .6482, .3431), (.224, .6168, .2586), (.214, .5990, .1788), (.200, .5741, .0946), (.190, .5804, .0284), (.176, .6034, -.0690)]
    P = {n + str(i): np.array(v) for n, w in (('t', T), ('f', F), ('b', B)) for i, v in enumerate(w)}
    P.update({'u%d' % i: np.array(v) + (-.045, -.004, 0) for i, v in enumerate(B)})
    P.update(e1=np.array(T[-1]) + (-.030, -.012, -.010), e2=np.array(F[-1]) + (-.045, -.012, -.012), e3=np.array(B[-1]) + (-.045, -.002, -.006))
    f = ['%s%d %s%d %s%d %s%d' % (a, i, b, i, b, i + 1, a, i + 1) for a, b in (('t', 'f'), ('f', 'b'), ('b', 'u')) for i in range(6)] + ['t6 f6 e2 e1', 'f6 b6 e3 e2']
    cage = K.Cage(P, f, {'f0 f1 f2 f3 f4 f5 f6': 2, 'b0 b1 b2 b3 b4 b5 b6': 2, 't6 f6 b6': 2}, corners='t0 f0 b0 u0 t6 b6 e1 e3', out=lambda m: (1.0 if m[0] > .19 else .4, .4 if m[1] > .63 else -.8, -.6 if m[2] < -.055 else 0))
    put(soup, 'black_gloss', cage, 'panel_duct', 3, both=False, r=.003, depth=.006, deg=30)
    m = lambda w: np.asarray(w, float) * (-1, 1, 1)
    P = dict(a=(.205, .690, .280), b=(.198, .715, .165), c=(.178, .712, .060), d=(.166, .690, .050), e=(.180, .662, .150), f=(.200, .652, .270))
    P = {k: m(v) for k, v in P.items()}
    put(soup, 'plastic', K.Cage(P, ['a b e f', 'b c d e'], {}), 'panel_cover', 3, both=False, r=0.004, depth=0.012)
    way = np.array([(-.205, .640, .300), (-.200, .637, .200), (-.185, .625, .100), (-.150, .600, .050)])
    R.pipe(soup, 'hose', way, 0.0150, 16, group='hoses')


# ---- the tank and what surrounds it ------------------------------------------------------------------------------------------------
def tank_cage():
    T = _of('m0 m1 m2 m3 m4 m5 m6 m7 m8 s0 s1 s2 s3 s4 s5 f0 f1 f2 f3 f4 f5 q0 q1 q2 q3 q4 q5 q6 c0 c1 c2', 't_')
    for k in ('m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'):
        T[k] = T[k] + (0, -.004, 0)
    # the shoulder's round: a row between the middle line and the crease
    for i, (a, b) in enumerate((('m1', 'c1'), ('m2', 's0'), ('m3', 's1'), ('m4', 's2'), ('m5', 's3'), ('m6', 's4'), ('m7', 's5'))):
        p = T[a] * .42 + T[b] * .58
        T['h%d' % i] = np.array([p[0], max(T[a][1], T[b][1]) + (.004 if i < 5 else -.004), p[2]])
    f = ['m1 c1 h0 h0'][:0]
    f = ['m0 c0 c1 h0 m1', 'm1 h0 h1 m2', 'm2 h1 h2 m3', 'm3 h2 h3 m4', 'm4 h3 h4 m5', 'm5 h4 h5 m6', 'm6 h5 h6 m7', 'm7 h6 s5 m8'][:7]
    f += ['h0 c1 s0 h1', 'h1 s0 s1 h2', 'h2 s1 s2 h3', 'h3 s2 s3 h4', 'h4 s3 s4 h5', 'h5 s4 s5 h6', 'c1 c0 c2 f0 s0']
    f += ['s0 f0 f1 s1', 's1 f1 f2 s2', 's2 f2 f3 f4 s3', 's3 f4 f5 s4']
    f += ['f0 c2 q0 q1 f1', 'f1 q1 q2 f2', 'f2 q2 q3 f3', 'f3 q3 f4', 'f4 q3 q4 f5', 'f5 q4 q5 s4', 's4 q5 q6 s5']
    sharp = {'c0 c1 s0 s1 s2 s3 s4': 2, 's0 f0 f1 f2': 3, 'f2 f3 f4 f5 s4': 3, 'c2 f0': 2, 's4 s5': 1}
    return whole(T, f, sharp)


def tank(soup):
    cage = tank_cage()
    half = len(cage.F) // 2
    dark = set(range(half - 7, half))
    looks = {i: 'black_gloss' for k in dark for i in (k, k + half)}
    net = cage.net(3)
    K.panel(soup, 'paint', net, group='tank', both=False, r=0.004, depth=0.010, deg=30, looks=looks)
    # the filler: a flush lid in a ring with its screws
    at, up = np.array([0, 1.0085, .072]), pk.unit(np.array([0, .985, .10]))
    soup.add('alloy_dark', pk.lathe([(.0590, -.004), (.0590, .0025), (.0575, .0040), (.0420, .0040), (.0405, .0025), (.0405, -.001)], at, up, 48), group='filler')
    soup.add('black_gloss', pk.lathe([(.0400, -.001), (.0400, .0020), (.0385, .0034), (.0002, .0040)], at, up, 40), group='filler')
    soup.add('alloy', pk.bevel_box(at + up * .0045 + (0, 0, -.006), (.014, .0030, .040), .0012, 2, np.stack([X, up, np.cross(X, up)]).T), group='filler')
    for t in range(7):
        q = t * 2 * math.pi / 7
        soup.add('bolt', R.button(at + up * .0036 + .050 * (math.cos(q) * X + math.sin(q) * np.cross(up, X)), up, .0040, .0022, 10), group='filler')


def covers(soup):
    """under the tank: the black cover along the frame, the chrome one with its mesh scoop, the wedge at the head"""
    P = _of('a b c d e f g h i j', 'k_')
    put(soup, 'plastic', K.Cage(P, ['b a j c', 'c j i d', 'd i h e', 'e h g f'], {'b c d e': 1}), 'panel_frame', 3, r=0.004, depth=0.012, deg=30)
    P = _of('a b c d e f', 'i_')
    net = put(soup, 'paint', K.Cage(P, ['a b c f', 'f c d e'], {}), 'panel_scoop', 3, r=0.003, depth=0.010)
    n = pk.unit(np.cross(P['b'] - P['a'], P['f'] - P['a']))
    n = n if n[0] > 0 else -n
    m = P['f'] * .30 + P['c'] * .20 + P['d'] * .20 + P['e'] * .30
    u, v = pk.unit(P['e'] - P['c']), None
    v = np.cross(n, u)
    ring = [m + u * a + v * b + n * .0030 for a, b in sk.rounded([(-.040, -.016), (.034, -.020), (.040, .012), (-.020, .022)], .006, 4)]
    soup.add('mesh', pk.polygon(np.array(ring), n), group='panel_scoop', both=True)
    soup.add('black_gloss', pk.sweep(np.array(ring), np.broadcast_to(n, (len(ring), 3)), sk.rounded([(-.0016, -.002), (.0016, -.002), (.0016, .002), (-.0016, .002)], .0008, 2), closed=True), group='panel_scoop', both=True)
    for k in (-.006, .006):
        a, b = m - u * .044 + v * (k - .003) + n * .004, m + u * .042 + v * k + n * .006
        soup.add('black_gloss', pk.sweep(np.linspace(a, b, 5), np.broadcast_to(n, (5, 3)), sk.rounded([(-.0022, -.003), (.0022, -.003), (.0022, .003), (-.0022, .003)], .0010, 2)), group='panel_scoop', both=True)
    P = _of('a b c d e', 'j_')
    put(soup, 'black_gloss', K.Cage(P, ['a e d c b'], {}), 'panel_wedge', 2, r=0.003, depth=0.008)
    soup.add('bolt', R.button(P['a'] * .55 + P['e'] * .25 + P['b'] * .2 + (.004, 0, 0), X, .0060, .0022, 12), group='screws', both=True)


def belly(soup):
    """the matt black cowl under the engine's front, over the headers"""
    w = [(.172, .3855, .2425), (.176, .3898, .2063), (.178, .3462, .1907), (.176, .3293, .1231), (.170, .3549, .0243), (.150, .2859, .0665), (.135, .2320, .1131), (.150, .2536, .2925), (.165, .3350, .2605)]
    P = {n: np.array(v) for n, v in zip('abcdefghi', w)}
    P.update(gi=P['g'] + (-.075, -.020, .004), hi=P['h'] + (-.085, -.022, .006), m=np.array([.170, .3000, .1900]), fi=P['f'] + (-.050, -.012, 0))
    put(soup, 'plastic', K.Cage(P, ['a i m c', 'a c b'][:1] + ['i h m', 'h g m', 'g f m', 'f d m', 'f e d', 'd c m', 'g gi hi h'], {'h g': 2}, corners='a c e h g i gi hi', out=lambda q: (1, -.6 if q[1] < .25 else 0, 0)), 'panel_belly', 2, r=.003, depth=.008, deg=34)
    for at in ((.1680, .3420, .2350), (.1600, .2800, .2300), (.1560, .2790, .1050)):
        soup.add('bolt', R.button(at, pk.unit(np.array([.95, -.2, .1])), .0060, .0024, 12), group='screws', both=True)
