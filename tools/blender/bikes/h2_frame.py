"""The Ninja H2's frame of green tubes, the engine with its compressor, exhaust, the single swingarm, the rests, what is black between them."""
import math

import numpy as np

import bikeparts as BK
import cage as K
import cast as c
import fitkit as fk
import h2_gear as G
import panelkit as pk
import running as R
import surfkit as sk
from h2_body import Q, X, Y, Z, _of, put

R1, R2, R3, R4, N, UP, U, U2, H = (Q['g_' + k] for k in ('R1', 'R2', 'R3', 'R4', 'N', 'up', 'U', 'U2', 'H'))


def zy(*p):
    return np.array(p, float)


def frame(soup):
    """the trellis: a thick tube from the head over the engine to the swingarm's plate, thinner ones in a zigzag under it, their welds"""
    head = G.F.stem(G.F.at_y(0.800)) * (0, 1, 1) + (0.030, 0, -0.012)
    low = G.F.stem(G.F.at_y(0.715)) * (0, 1, 1) + (0.030, 0, -0.012)
    big = [(head, UP + (0, .004, .040)), (UP + (0, .004, .040), U2), (U2, R1)]
    thin = [(low, H), (H, N), (N, UP + (0, .004, .020)), (N, U2), (UP + (0, .004, .040), H)]

    def f(P):
        d = np.full(len(P), 9.0)
        for a, b in big:
            d = c.smin(d, c.cone(P, a, b, .0158, .0158), .007)
        for a, b in thin:
            d = c.smin(d, c.cone(P, a, b, .0118, .0118), .007)
        return d

    c.cast(soup, 'green', f, (0.0, .60, -.17), (.17, .85, .50), 0.0052, group='frame', both=True, name='trellis', keep=lambda M: M[:, 0] > .0005)
    soup.add('green', pk.lathe([(.0300, -.075), (.0330, -.070), (.0330, .070), (.0300, .075)], G.F.stem(G.F.at_y(.765)), G.F.axis, 24), group='frame')
    # the upright behind the engine: a green tube with four open rings, welded to the big one
    at = [R1 + (.004, 0, 0), R2, R3, R4]

    def g(P):
        d = np.full(len(P), 9.0)
        for a, b in zip(at, at[1:]):
            d = c.smin(d, c.cone(P, a, b, .0168, .0168), .006)
        d = c.smin(d, c.cone(P, at[0], at[0] + c.unit(U2 - R1) * .05, .0160, .0160), .008)
        for q, r in zip(at, (.0250, .0235, .0265, .0225)):
            d = c.smin(d, c.pin(P, q - X * .024, q + X * .0215, r, .003), .006)
        for q, r in zip(at, (.0165, .0150, .0180, .0125)):
            d = c.smax(d, r - np.hypot(P[:, 1] - q[1], P[:, 2] - q[2]), .002)
        return d

    c.cast(soup, 'green', g, (.09, .28, -.19), (.17, .72, -.08), 0.0044, group='frame', both=True, name='upright')
    add = lambda m, p: soup.add(m, p, group='frame', both=True)
    for q in at:
        add('dark', pk.lathe([(.0190, 0), (0, 0)][::-1], q - X * .0225, X, 16))
    # the casting it stands on, inside, with the swingarm's shaft
    plate = zy((-.105, .690), (-.180, .690), (-.186, .560), (-.200, .400), (-.180, .310), (-.105, .310), (-.090, .400), (-.105, .540))
    c.cast(soup, 'engine_grey', lambda P: c.slab(c.flat2(P[:, 2], P[:, 1], plate), P[:, 0], .0900, .1130, .006), (.08, .28, -.22), (.13, .72, -.07), 0.0075, group='frame', both=True, name='pivot plate')
    add('steel', pk.lathe([(.0150, -.02), (.0150, .0030), (.0120, .0045), (.0, .0045)], R3 - X * .010, X, 20))
    # the seat's rails under the tail
    for a, b, h in (((.118, .690, -.150), (.092, .790, -.420), .024), ((.092, .790, -.420), (.055, .905, -.740), .022), ((.118, .560, -.180), (.096, .770, -.430), .020)):
        add('alloy_dark', pk.sweep(np.array([a, b], float), (0, 1, 0), sk.rounded([(-h / 2, -h / 2), (h / 2, -h / 2), (h / 2, h / 2), (-h / 2, h / 2)], .004, 2)))


def engine(soup):
    """crankcase and leaning cylinders, the covers of generator and clutch, the compressor's snail over the gearbox, its pipe to the airbox"""
    lean = c.turned(X, -17)

    def block(P):
        d = c.block(P, (0, .395, .010), (.300, .190, .330), .030)
        d = c.smin(d, c.block(P, (0, .560, .150), (.372, .240, .150), .016, lean), .016)
        d = c.smin(d, c.block(P, (0, .665, .180), (.396, .080, .180), .018, lean), .008)
        d = c.smin(d, c.block(P, (0, .300, .060), (.210, .110, .200), .024), .020)
        d = c.smin(d, c.pin(P, (-.120, .360, -.090), (.120, .360, -.090), .072, .012), .020)
        return d

    c.cast(soup, 'engine', block, (-.24, .19, -.20), (.24, .76, .34), 0.0085, group='engine', name='engine')

    def cover(at, r, deep):
        at, s = np.asarray(at, float), 1 if at[0] > 0 else -1

        def f(P):
            d = c.pin(P, at - X * s * .05, at + X * s * deep, r, .010)
            d = c.smin(d, c.pin(P, at - X * s * .05, at + X * s * (deep - .014), r + .0095, .003), .004)
            return c.smin(d, c.pin(P, at, at + X * s * (deep + .004), r * .45, .003), .005)
        return f

    for at, r, deep in (((.1560, .4120, .1370), .066, .036), ((.1500, .4380, -.0540), .038, .026), ((.1480, .3660, .0060), .030, .026), ((-.1700, .4990, .0110), .065, .045), ((-.1560, .4435, .1320), .030, .040)):
        at = np.array(at)
        s = np.sign(at[0])
        c.cast(soup, 'engine_grey', cover(at, r, deep), at - .115, at + .115, 0.0044, group='engine', keep=lambda M, s=s: M[:, 0] * s > .145, name='cover')
        for t in range(6 if r < .05 else 9):
            q = t * 2 * math.pi / (6 if r < .05 else 9) + .2
            soup.add('bolt', R.hexagon(at + (s * (deep - .014), (r + .0046) * math.cos(q), (r + .0046) * math.sin(q)), X * s, .0046, .0048), group='engine')
    # the compressor: its snail and the pipe under the airbox
    m = np.array([.015, .628, -.030])

    def snail(P):
        q = P - m
        a = np.arctan2(q[:, 2], q[:, 1])
        k = (a / (2 * math.pi)) % 1
        rad = np.hypot(q[:, 1], q[:, 2])
        d = np.hypot(rad - (.046 + .012 * k), q[:, 0]) - (.019 + .012 * k)
        d = c.smin(d, c.pin(P, m + X * .020, m + X * .118, .0300, .004), .012)
        d = c.smin(d, c.pin(P, m - X * .020, m - X * .195, .0360, .006), .014)
        d = c.smin(d, c.pin(P, m - X * .175, m - X * .207, .0440, .005), .006)
        return c.smin(d, c.cone(P, m + (0, .050, .030), m + (0, .110, .110), .0300, .0340), .014)

    c.cast(soup, 'alloy_cast', snail, m - (.23, .10, .10), m + (.14, .16, .16), 0.0062, group='engine', name='compressor')
    soup.add('steel', pk.lathe([(.0, -.2095), (.0150, -.2095), (.0270, -.2085), (.0275, -.2060)][::-1], m, X, 28), group='engine')
    # cables and hoses in the frame's gaps
    for p, r in (([(.150, .610, .120), (.165, .650, .060), (.150, .690, -.020), (.110, .700, -.080)], .0065), ([(.160, .560, .160), (.172, .600, .230), (.150, .680, .280), (.110, .730, .260)], .0085),
                 ([(.120, .520, -.090), (.150, .560, -.040), (.152, .600, .030), (.120, .640, .070)], .0050)):
        R.pipe(soup, 'hose', p, r, 8, group='hoses', both=True)
    soup.add('plastic', pk.bevel_box((.150, .632, .105), (.030, .034, .052), .005), group='engine', both=True)
    # the airbox and what is dark under the tank
    c.cast(soup, 'plastic_matt', lambda P: c.smin(c.block(P, (0, .820, .080), (.210, .130, .330), .030), c.block(P, (0, .770, -.110), (.190, .110, .180), .030), .02), (-.13, .69, -.22), (.13, .90, .27), 0.0100, group='engine', name='airbox')


BOX = zy((-.0160, .2584), (-.0360, .2790), (-.2060, .2440), (-.2200, .2300), (-.2200, .1900), (-.1810, .1660), (-.0260, .1780), (-.0140, .1950))
SILENCER = (np.array([-.1700, .3400, -.2350]), np.array([-.2150, .5850, -.7900]))


def mouths():
    """the outlets: one over the other in the can's end → (place, direction) each"""
    a, b = SILENCER
    u = c.unit(b - a)
    up = c.unit(Y - u * u[1])
    return [(b + up * s + u * .004, u) for s in (.0200, -.0200)]


def exhaust(soup):
    """four golden headers into a box under the gearbox, one pipe to the short can on the right with its two outlets"""
    for x in (-.135, -.047, .047, .135):
        q = [(x, .640, .262), (x * .99, .606, .310), (x * .97, .520, .338), (x * .92, .400, .354), (x * .84, .300, .346), (x * .70, .226, .290), (x * .58, .200, .200), (x * .50, .205, .090), (x * .46, .216, -.030)]
        R.pipe(soup, 'gold', q, .0185, 16, group='silencers', per=.016)
        soup.add('steel', pk.lathe([(.0190, -.006), (.0290, -.006), (.0300, -.004), (.0300, .004), (.0290, .006), (.0190, .006)], (x, .6370, .2660), pk.unit(np.array([0, -.52, .85])), 20), group='silencers')
    c.cast(soup, 'gold', lambda P: c.slab(c.flat2(P[:, 2], P[:, 1], BOX), P[:, 0], -.1180, .1180, .018), (-.14, .14, -.24), (.14, .30, .01), 0.0068, group='silencers', name='collector')
    soup.add('weld', pk.tube(np.array([(.1185, y, z) for z, y in sk.rounded([tuple(v) for v in BOX * .90 + BOX.mean(0) * .10], .012, 3)]), .0016, 6, closed=True), group='silencers', both=True)
    a, b = SILENCER
    R.pipe(soup, 'gold', [(-.090, .215, -.130), (-.136, .228, -.160), (-.160, .272, -.196), a - (0, .012, -.012), a + (b - a) * .06], [.0275, .0275, .0270, .0265, .0265], 20, group='silencers', per=.014)
    soup.add('clamp', pk.lathe([(.0270, -.011), (.0300, -.011), (.0300, .011), (.0270, .011)], a - (0, .010, -.010), c.unit(b - a), 24), group='silencers')
    # the can: three sided, wide above, brushed; its shield and its end black
    way = c.Path([a + (b - a) * t for t in (.02, .25, .5, .75, 1.0)], up=Y)
    W, H_ = way.spread([.056, .098, .112, .114, .102]), way.spread([.060, .118, .146, .150, .128])

    def can(P):
        t, x, y, _ = way.at(P)
        w, h = W(t) / 2, H_(t) / 2
        v = np.clip(y / h, -1, 1)
        k = w * (.80 + .20 * v)                                                # (narrower below)
        r = np.minimum(w, h) * .55
        p, q = np.abs(x) - k + r, np.abs(y) - h + r
        d = np.minimum(np.maximum(p, q), 0) + np.hypot(np.maximum(p, 0), np.maximum(q, 0)) - r
        return c.smax(d, np.maximum((P - b) @ u, (a - P) @ u), .004)

    u = c.unit(b - a)
    skin = c.skin(can, np.minimum(a, b) - .10, np.maximum(a, b) + .10, 0.0052)
    share = lambda P: way.at(P)[0]
    over = lambda P: np.maximum(share(P) - (.60 - .22 * np.clip(way.at(P)[2] / .07, -1, 1)), -(way.at(P)[1] * -1 + .010))
    for look, part in c.parted(skin, ('silencer_end', lambda P: .930 - share(P)), ('black_gloss', over), ('silencer', None)):
        soup.add(look, part, group='silencers')
    u = c.unit(b - a)
    side = c.unit(np.cross(Y, u))
    up = np.cross(u, side)
    soup.add('dark', pk.polygon(np.array([b + u * .0008 + side * p + up * q for p, q in sk.rounded([(-.030, -.044), (.030, -.044), (.036, .046), (-.036, .046)], .016, 4)]), u), group='silencers')
    for at, w in mouths():
        P, N_, T, _ = fk.turn([(.0190, -.030), (.0190, .0040), (.0182, .0050), (.0170, .0050), (.0166, .0040), (.0162, -.060)], at, w, 28, Y)
        soup.add('steel', (P, N_, T), group='mouths')
    for t in range(5):
        q = t * 2 * math.pi / 5 + .5
        soup.add('bolt', R.button(a + (b - a) * .905 + side * (-.0520) * math.cos(q) * .98 + up * .066 * math.sin(q), c.unit(side * -math.cos(q) + up * math.sin(q)), .0040, .0024, 8, socket=False), group='silencers')
    soup.add('alloy_dark', pk.sweep(np.array([(-.150, .505, -.360), (-.168, .520, -.470)]), X, sk.rounded([(-.012, -.004), (.012, -.004), (.012, .004), (-.012, .004)], .002, 2)), group='silencers')


def swingarm(soup):
    """the arm on the left only: from the pivot past the tyre to a drum round the wheel's shaft"""
    way = c.Path([(.095, .4100, -.1450), (.126, .4260, -.2200), (.134, .4300, -.3200), (.136, .4000, -.4600), (.133, .3620, -.5900), (.124, .3380, -.7000)], up=Y)
    at = G.REAR

    def f(P):
        d = c.beam(P, way, [.060, .046, .042, .044, .052, .060], [.090, .104, .102, .100, .112, .128], .012)
        d = c.smin(d, c.pin(P, (.0960, at[1], at[2]), (.1440, at[1], at[2]), .0700, .008), .026)
        d = c.smin(d, c.block(P, (.030, .4160, -.3050), (.240, .090, .070), .018), .026)
        d = c.smin(d, c.cone(P, (-.110, .4080, -.1450), (-.080, .4130, -.3000), .0300, .0320), .020)
        d = c.smin(d, c.pin(P, (-.128, .4050, -.1450), (.128, .4050, -.1450), .0320, .004), .012)
        # the long hollow in its flank
        g = c.Path([(.170, .4340, -.2700), (.172, .4100, -.4300), (.168, .3700, -.5700)], up=Y)
        return c.smax(d, -c.beam(P, g, .038, [.034, .042, .044], .008), .005)

    c.cast(soup, 'alloy_dark', f, (-.15, .24, -.82), (.18, .52, -.09), 0.0056, group='swingarm', name='swingarm')
    add = lambda m, p: soup.add(m, p, group='swingarm')
    add('alloy', pk.lathe([(.0560, .1440), (.0600, .1450), (.0600, .1470), (.0480, .1480)], at * (0, 1, 1), X, 32))
    for t in range(4):
        q = t * math.pi / 2 + .5
        add('bolt', R.hexagon(at * (0, 1, 1) + (.1440, .0650 * math.cos(q), .0650 * math.sin(q)), X, .0055, .0050))
    # the mudguard over the tyre, the chain's guard
    ax = at * (0, 1, 1)

    rows = []
    for q in np.linspace(.32, 1.80, 30):                                       # (0 = ahead, 90 degrees = up)
        w = .096 - .034 * max(0.0, min(1.0, (q - 1.05) / .70))
        u = np.linspace(-1, 1, 13)
        r = .3500 - .034 * np.abs(u) ** 3
        one = np.stack([u * w, r * math.sin(q), r * math.cos(q)], 1)
        two = np.stack([u[::-1] * (w - .003), (r[::-1] - .0032) * math.sin(q), (r[::-1] - .0032) * math.cos(q)], 1)
        rows.append(ax + np.concatenate([one, two]))
    P, N_, T = pk.loft(rows, deg=40, closed=True)
    mid = P - ax
    if (N_ * mid * (0, 1, 1)).sum(1)[np.hypot(mid[:, 1], mid[:, 2]) > .3485].mean() < 0:
        P, N_, T = pk.loft(rows, deg=40, closed=True, flip=True)
    add('plastic', (P, N_, T))
    for row, d in ((rows[0], (0, -1, .3)), (rows[-1], (0, 0, -1))):
        m = len(row) // 2
        quad = np.concatenate([np.stack([np.arange(m - 1), np.arange(1, m), 2 * m - 2 - np.arange(m - 1)], 1), np.stack([np.arange(m - 1), 2 * m - 2 - np.arange(m - 1), 2 * m - 1 - np.arange(m - 1)], 1)])
        f = pk.facet(row, quad, 20)
        add('plastic', f if f[1].mean(0) @ np.array(d, float) > 0 else (f[0], -f[1], f[2][:, ::-1]))
    top = c.Path([(.156, .4560, -.1900), (.156, .4680, -.3400), (.156, .4600, -.5200), (.156, .4380, -.6800)], up=Y)

    def g(P):
        t, x, y, over = top.at(P)
        d = np.maximum(np.maximum(np.abs(x) - .0190, np.abs(y) - .0016), over)
        return c.smin(d, np.maximum(np.maximum(np.abs(x - .0185) - .0016, np.abs(y + .0120) - .0130), over), .006) - .0006

    c.cast(soup, 'plastic', g, (.12, .40, -.71), (.19, .50, -.17), 0.0040, group='swingarm', name='chain guard')
    # the gearbox sprocket's cover
    y, z = G.FRONT_SPROCKET
    c.cast(soup, 'plastic', lambda P: c.smin(c.pin(P, (.118, y, z), (.176, y, z), .0620, .008), c.block(P, (.150, y + .010, z + .060), (.050, .090, .080), .012), .014), (.10, .24, -.13), (.19, .42, .06), 0.0050, group='engine', name='sprocket cover')
    for q in (.5, 2.4, 4.6):
        soup.add('bolt', R.hexagon((.1760, y + .046 * math.sin(q), z + .046 * math.cos(q)), X, .0050, .0045), group='engine')


def rests(soup):
    """the hangers: a silver triangle with a long window on each side; rests, the lever on the left, the pedal on the right"""
    z_ = _of('peg pegin h1 h2 h3 h4 h5 h6 h7 h8 h9 lever', 'z_')
    out = zy(*[(z_[k][2], z_[k][1]) for k in ('h8', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7')] + [(-.262, .372), (-.205, .372)])
    win = zy((-.222, .440), (-.262, .478), (-.318, .507), (-.345, .506), (-.312, .478), (-.272, .440), (-.250, .412))

    def f(P):
        x = .1640 + .0060 * np.clip((P[:, 1] - .40) / .1, 0, 1)
        d = c.slab(c.flat2(P[:, 2], P[:, 1], out), P[:, 0] - x, -.0060, .0060, .0030)
        d = c.smax(d, -c.flat2(P[:, 2], P[:, 1], win), .003)
        d = c.smin(d, c.pin(P, (.160, .3930, -.2740), (.2060, .3930, -.2740), .0150, .003), .008)
        return c.smin(d, c.pin(P, (.138, .5160, -.3500), (.172, .5160, -.3500), .0120, .002), .005)

    c.cast(soup, 'alloy', f, (.12, .35, -.40), (.22, .54, -.18), 0.0040, group='rests', both=True, name='hanger')
    # the heel's plate behind it
    heel = zy((-.196, .425), (-.300, .528), (-.392, .528), (-.402, .505), (-.350, .440), (-.300, .380), (-.230, .372))
    c.cast(soup, 'plastic', lambda P: c.slab(c.flat2(P[:, 2], P[:, 1], heel), P[:, 0], .1500, .1560, .002), (.13, .35, -.42), (.17, .55, -.18), 0.0046, group='rests', both=True, name='heel plate')
    for p in ((.1700, .5160, -.3500), (.1700, .4300, -.2100)):
        soup.add('bolt', R.button(np.array(p), X, .0080, .0045, 14), group='rests', both=True)
    BK.peg(soup, (.2000, .3930, -.2740), (.2760, .4010, -.2760))
    BK.shifter(soup, (.1960, .3700, -.2620), z_['lever'] + (-.004, .004, 0), (.1500, .3500, -.0700))
    BK.pedal(soup, (-.1960, .3700, -.2620), (-.2060, .3020, -.1500))


def radiator(soup):
    BK.core(soup, .4040, .3400, .6700, -.08, .1700, .020)
    BK.core(soup, .4120, .2500, .3250, 0.0, .1000, .012)
    R.pipe(soup, 'hose', [(-.185, .640, .355), (-.205, .650, .300), (-.180, .630, .220), (-.110, .620, .180)], .0165, 12, group='radiator', per=.02)
    R.pipe(soup, 'hose', [(.185, .380, .375), (.200, .345, .320), (.170, .330, .240), (.140, .350, .180)], .0165, 12, group='radiator', per=.02)
    # its frame and shroud, dark behind the cowls
    for s in (-1, 1):
        soup.add('plastic_matt', pk.bevel_box((s * .205, .510, .372), (.030, .330, .060), .008), group='radiator')
    soup.add('plastic_matt', pk.bevel_box((0, .6900, .3780), (.400, .024, .070), .008), group='radiator')


def plastics(soup):
    """the black covers under the seat, the cockpit's inner sides"""
    out = zy((-.128, .772), (-.200, .744), (-.262, .754), (-.400, .772), (-.462, .812), (-.505, .800), (-.560, .820), (-.520, .765), (-.420, .728), (-.300, .706), (-.190, .690), (-.130, .706))

    def f(P):
        x = np.interp(-P[:, 2], [.12, .25, .40, .56], [.146, .140, .130, .098])
        return c.slab(c.flat2(P[:, 2], P[:, 1], out), P[:, 0] - x, -.0300, 0.0, .005)

    c.cast(soup, 'plastic', f, (.05, .67, -.58), (.17, .84, -.11), 0.0062, group='tray', both=True, name='side cover')
    # beside the instrument: from the cowl's inner edge down to the frame
    P = dict(a=(.196, .834, .700), b=(.226, .850, .600), c=(.222, .846, .500), d=(.196, .826, .400), e=(.190, .806, .290), f=(.140, .792, .290), g=(.120, .800, .400), h=(.128, .826, .500), i=(.120, .850, .600), j=(.090, .846, .700))
    put(soup, 'plastic', K.Cage(P, ['a b i j', 'b c h i', 'c d g h', 'd e f g'], out=Y), 'panel_inner', 3, r=.003, depth=.010, deg=30)
    P = dict(a=(.100, .850, .705), b=(.128, .846, .600), c=(.124, .820, .500), d=(.110, .796, .420), e=(.096, .700, .420), f=(.104, .716, .500), g=(.110, .740, .600), h=(.090, .770, .690))
    put(soup, 'plastic_matt', K.Cage(P, ['a h g b', 'b g f c', 'c f e d'], out=lambda m: (-np.sign(m[0]), 0, 0)), 'panel_inner', 2, r=.003, depth=.004, deg=30)
