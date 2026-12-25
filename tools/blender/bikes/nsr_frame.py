"""The NSR250R's frame of two spars, the arched swingarm, engine, chambers, rests and radiator (nsr_gear.py: the axles; places read off photographs)."""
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
import nsr_gear as G

X, Y, Z = np.eye(3)


def zy(*p):
    return np.array(p, float)


SPAR = [(.056, .800, .430), (.110, .785, .360), (.126, .745, .230), (.126, .690, .090), (.125, .622, -.050), (.124, .560, -.130)]
PIVOT = zy((-.040, .640), (-.064, .575), (-.108, .500), (-.122, .430), (-.118, .350), (-.128, .275), (-.176, .252), (-.214, .272), (-.226, .330), (-.222, .420), (-.214, .500), (-.206, .580), (-.176, .640), (-.110, .672))


def frame(soup):
    """two spars of drawn section, welded to the cast plates that hold the swingarm; the steering head; the seat's rails"""
    way = c.Path(SPAR, up=Y)

    def f(P):
        d = c.beam(P, way, [.036, .038, .040, .040, .040, .036], [.076, .106, .122, .124, .116, .100], .009)
        # the drawn section's two long hollows
        t, x, y, _ = way.at(P)
        for s in (.024, -.024):
            d = c.smax(d, -np.maximum(np.hypot(np.maximum(np.abs(y - s) - .008, 0), x - .0225) - .0050, np.maximum(.20 - t, t - .80) * .5), .002)
        off = np.interp(P[:, 1], [.25, .45, .64], [.146, .146, .143])
        d2 = c.flat2(P[:, 2], P[:, 1], PIVOT)
        q = c.slab(d2, P[:, 0] - off, -.036, 0.0, .007)
        q = c.smax(q, -c.slab(d2 + .016, P[:, 0] - off, -.0045, .02, .003), .002)
        q = c.smin(q, c.pin(P, (.112, .365, -.175), (.150, .365, -.175), .0290, .003), .004)
        q = c.smin(q, c.pin(P, (.112, .560, -.105), (.148, .560, -.105), .0160, .002), .004)
        d = c.smin(d, q, .008)
        weld = np.abs(d2 + .001)
        return d - .0012 * np.exp(-(weld / .0030) ** 2) * (P[:, 1] > .56) * (np.abs(P[:, 0] - off) < .02)

    c.cast(soup, 'frame', f, (.02, .22, -.25), (.18, .88, .47), .0050, group='frame', both=True, name='frame')
    head = F_head()
    soup.add('frame', pk.lathe([(.0250, -.105), (.0330, -.100), (.0350, -.060), (.0320, -.050), (.0320, .040), (.0350, .050), (.0330, .078), (.0250, .082)], head, G.F.axis, 32), group='frame')
    add = lambda m, p: soup.add(m, p, group='frame', both=True)
    add('steel', R.hexagon((.1500, .365, -.175), X, .0170, .0080, .004))
    add('bolt', R.hexagon((.1480, .560, -.105), X, .0085, .0060, .003))
    add('bolt', R.button((.1470, .625, -.150), X, .0070, .0040))
    for a, b, h in (((.112, .630, -.110), (.100, .700, -.450), .024), ((.100, .700, -.450), (.078, .775, -.820), .022), ((.112, .450, -.190), (.100, .640, -.430), .020)):
        add('alloy_dark', pk.sweep(np.array([a, b], float), Y, sk.rounded([(-h / 2, -h / 2), (h / 2, -h / 2), (h / 2, h / 2), (-h / 2, h / 2)], .004, 2)))
    soup.add('alloy_dark', pk.sweep(np.array([(-.1, .700, -.450), (.1, .700, -.450)]), Y, sk.rounded([(-.010, -.010), (.010, -.010), (.010, .010), (-.010, .010)], .004, 2)), group='frame')


def F_head():
    return G.F.stem(G.F.at_y(.785))


def swingarm(soup):
    """straight on the chain's side, arched on the right over the chamber; a red spring between it and the frame"""
    left = c.Path([(.104, .365, -.1500), (.116, .358, -.2600), (.114, .338, -.4400), (.111, .318, -.6100), (.110, .312, -.7000)], up=Y)
    right = c.Path([(-.104, .365, -.1500), (-.118, .412, -.2300), (-.126, .458, -.3200), (-.127, .468, -.4100), (-.122, .432, -.5100), (-.114, .356, -.6100), (-.110, .312, -.6900)], up=Y)
    at = G.REAR

    def f(P):
        d = c.beam(P, left, [.040, .040, .038, .036, .034], [.070, .080, .074, .066, .052], .008)
        d = np.minimum(d, c.beam(P, right, [.040, .042, .042, .042, .040, .036, .034], [.070, .088, .098, .100, .092, .076, .052], .008))
        d = c.smin(d, c.pin(P, (-.118, .365, -.175), (.118, .365, -.175), .0300, .004), .010)
        d = c.smin(d, c.block(P, (0, .372, -.292), (.210, .064, .052), .012), .016)
        # the bracket for the damper's foot
        d = c.smin(d, c.block(P, (0, .345, -.262), (.052, .060, .044), .008), .010)
        # the pressed hollows in both arms
        for way, s, k in ((left, 1, (.22, .78)), (right, -1, (.24, .76))):
            t, x, y, _ = way.at(P)
            d = c.smax(d, -np.maximum(np.maximum(np.abs(y) - .017, np.abs(x - s * .0225) - .0060), np.maximum(k[0] - t, t - k[1]) * .5), .003)
        return d

    c.cast(soup, 'frame', f, (-.17, .25, -.73), (.16, .55, -.11), .0050, group='swingarm', name='swingarm')
    add = lambda m, p, **k: soup.add(m, p, group='swingarm', **k)
    # the axle with its nut, the chain adjusters behind
    add('axle', R.hexagon((.1290, at[1], at[2]), X, .0190, .0130, .003))
    add('axle', R.hexagon((-.1290, at[1], at[2]), -X, .0170, .0110, .003))
    for s in (1, -1):
        add('steel', pk.bevel_box((s * .1285, at[1] + .001, at[2] + .004), (.0030, .0340, .0460), .0010, 1))
        add('bolt', R.hexagon((s * .1100, at[1], at[2] - .0420), -Z, .0065, .0100, .002))
        add('steel', pk.lathe([(.0040, 0.0), (.0040, .0220)], (s * .1100, at[1], at[2] - .0260), -Z, 10))
    # the damper
    a, b = np.array([0, .335, -.262]), np.array([0, .600, -.150])
    u = c.unit(b - a)
    L = float(np.linalg.norm(b - a))
    add('steel', pk.lathe([(.0100, .0), (.0100, L * .5), (.0220, L * .5), (.0220, L * .95), (.0120, L)], a, u, 24))
    add('alloy', pk.lathe([(.0120, .030), (.0370, .032), (.0370, .040), (.0120, .042)], a, u, 28))
    add('alloy', pk.lathe([(.0230, L * .84), (.0370, L * .845), (.0370, L * .87), (.0230, L * .875)], a, u, 28))
    e1, e2 = pk.basis(u, X)[:2]
    t = np.linspace(0, 1, 150)
    q = t * 7.2 * 2 * math.pi
    way = a + u * (.044 + (L * .84 - .050) * t)[:, None] + .0300 * (np.cos(q)[:, None] * e1 + np.sin(q)[:, None] * e2)
    add('spring', pk.tube(way, .0056, 8))
    # the guard over the chain
    top = c.Path([(.090, .438, -.2100), (.090, .432, -.3600), (.090, .418, -.5000), (.090, .402, -.6100)], up=Y)

    def g(P):
        t, x, y, over = top.at(P)
        d = np.maximum(np.maximum(np.abs(x) - .0160, np.abs(y) - .0015), over)
        return c.smin(d, np.maximum(np.maximum(np.abs(x - .0155) - .0015, np.abs(y + .0110) - .0120), over), .005) - .0005

    c.cast(soup, 'plastic', g, (.06, .36, -.64), (.12, .46, -.19), .0040, group='swingarm', name='chain guard')


def engine(soup):
    """the V of two cylinders on its crankcase: what the cowl leaves open below, behind and from above"""
    def case(P):
        d = c.block(P, (0, .300, .050), (.210, .240, .330), .040)
        d = c.smin(d, c.block(P, (0, .340, -.070), (.190, .180, .130), .030), .020)
        d = c.smin(d, c.pin(P, (.085, .300, .110), (.124, .300, .110), .0860, .010), .012)
        d = c.smin(d, c.pin(P, (-.085, .315, .035), (-.128, .315, .035), .0900, .010), .012)
        return c.smax(d, -c.pin(P, (-.120, .315, .035), (-.14, .315, .035), .0660, .004), .004)

    c.cast(soup, 'engine', case, (-.15, .15, -.16), (.15, .46, .24), .0064, group='engine', name='crankcase')

    def barrels(P):
        a = c.block(P, (0, .430, .270), (.150, .120, .180), .018)
        b = c.block(P, (0, .520, .060), (.150, .200, .120), .018)
        fins = .0030 * np.sign(np.sin(P[:, 1] * 2 * math.pi / .014))
        return np.minimum(a, b) - np.where((P[:, 1] > .46) & (P[:, 1] < .57) & (P[:, 2] < .13), fins, 0) * .5

    c.cast(soup, 'engine_grey', barrels, (-.09, .35, -.01), (.09, .64, .37), .0060, group='engine', name='cylinders')
    add = lambda m, p: soup.add(m, p, group='engine')
    for t in range(6):
        q = t * math.pi / 3 + .2
        add('bolt', R.button((-.1270, .315 + .0780 * math.sin(q), .035 + .0780 * math.cos(q)), -X, .0055, .0040, 10))
        add('bolt', R.button((.1230, .300 + .0750 * math.sin(q), .110 + .0750 * math.cos(q)), X, .0055, .0040, 10))
    # the kickstarter folded along the right side
    R.pipe(soup, 'steel', [(-.128, .372, -.080), (-.146, .372, -.080), (-.152, .420, -.078), (-.156, .500, -.070), (-.150, .520, -.066)], [.0110, .0090, .0070, .0075, .0065], 10, group='engine')
    add('rubber', pk.lathe([(.0, -.026), (.0090, -.026), (.0090, .026), (.0, .026)], (-.1660, .5240, -.0660), X, 14))
    # the gearbox sprocket's cover, the oil tank and the box that breathes, under the tank
    y, z = G.FRONT_SPROCKET
    c.cast(soup, 'engine', lambda P: c.pin(P, (.098, y, z), (.128, y, z), .0580, .007), (.08, .25, -.15), (.14, .41, .02), .0050, group='engine', name='sprocket cover')
    c.cast(soup, 'plastic_matt', lambda P: c.smin(c.block(P, (0, .745, .150), (.190, .110, .300), .030), c.block(P, (0, .700, -.100), (.170, .120, .200), .030), .02), (-.12, .62, -.22), (.12, .82, .32), .0090, group='engine', name='airbox')
    for p, r in (([(-.060, .620, .060), (-.120, .630, .010), (-.146, .600, -.060), (-.120, .520, -.130)], .0060), ([(.060, .560, .280), (.110, .600, .240), (.105, .650, .140), (.060, .690, .080)], .0080)):
        R.pipe(soup, 'hose', p, r, 8, group='hoses')


RADII = ([0, .06, .12, .30, .42, .52, .64, .74, .82, 1.0], [.0200, .0225, .0310, .0500, .0540, .0520, .0330, .0190, .0165, .0165])
RIGHT = [(-.030, .550, -.040), (-.060, .430, -.066), (-.086, .285, -.090), (-.100, .205, -.150), (-.118, .182, -.270), (-.138, .220, -.370), (-.152, .330, -.470), (-.164, .462, -.592), (-.168, .528, -.646)]
LEFT = [(.000, .400, .345), (.026, .275, .345), (.056, .200, .240), (.086, .182, .060), (.108, .178, -.120), (.126, .188, -.270), (.140, .226, -.370), (.152, .330, -.470), (.164, .462, -.592), (.168, .528, -.646)]
SILENCER = (np.array([.1700, .5270, -.6440]), np.array([.1700, .7280, -.9210]))


def mouths():
    """the outlets, left then right: (place, direction)"""
    a, b = SILENCER
    u = c.unit(b - a)
    return [((b + u * .0100) * (s, 1, 1), u * (s, 1, 1)) for s in (1, -1)]


def exhaust(soup):
    """a chamber from each cylinder: one ahead round the engine to the left, one straight down to the right; oval cans of brushed alloy behind"""
    for way, k in ((LEFT, .06), (RIGHT, .0)):
        p = c._catmull(np.array(way, float), 90)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        t = s / s[-1]
        r = np.interp(np.clip((t - k * 3) / (1 - k * 3), 0, 1), *RADII)
        soup.add('chamber', pk.tube(p, r, 22), group='silencers')
        # rolled from cones: a weld where two of them meet
        for q in (.14, .24, .33, .42, .52, .60, .68):
            i = int(np.argmin(np.abs(np.clip((t - k * 3) / (1 - k * 3), 0, 1) - q)))
            u = c.unit(p[i + 1] - p[i - 1])
            soup.add('weld', pk.lathe([(r[i] - .0008, -.0024), (r[i] + .0013, 0.0), (r[i] - .0008, .0024)], p[i], u, 22), group='silencers')
    a, b = SILENCER
    u = c.unit(b - a)
    side = X
    up = c.unit(np.cross(u, side))
    up = up if up[1] > 0 else -up
    L = float(np.linalg.norm(b - a))
    turn = np.linspace(0, 2 * math.pi, 37)[:-1]
    oval = lambda s, w, h: a + u * s + np.cos(turn)[:, None] * side * w + np.sin(turn)[:, None] * up * h
    add = lambda m, p, g='silencers': soup.add(m, p, group=g, both=True)
    W, H = .0400, .0470
    add('silencer_end', pk.loft([oval(-.036, .0175, .0175), oval(-.022, .0190, .0190), oval(.004, W * .86, H * .86), oval(.010, W * .97, H * .97), oval(.024, W * .97, H * .97)], deg=34, closed=True, flip=True))
    add('silencer', pk.loft([oval(.020, W, H), oval(.0212, W + .0012, H + .0012), oval(.050, W + .0012, H + .0012), oval(L - .050, W + .0012, H + .0012), oval(L - .0212, W + .0012, H + .0012), oval(L - .020, W, H)], deg=34, closed=True, flip=True))
    add('silencer_end', pk.loft([oval(L - .024, W * .97, H * .97), oval(L - .004, W * .97, H * .97), oval(L + .001, W * .88, H * .88), oval(L - .001, W * .62, H * .62), oval(L - .003, .0200, .0200)], deg=34, closed=True, flip=True))
    for s in (.020, L - .020):                                                 # rivets round both ends of the skin
        for q in np.arange(8) * math.pi / 4 + .2:
            n = c.unit(math.cos(q) * side / W + math.sin(q) * up / H)
            add('bolt', R.button(a + u * (s + (.012 if s < .1 else -.012)) + math.cos(q) * side * (W + .001) + math.sin(q) * up * (H + .001), n, .0030, .0014, 8, socket=False))
    P, N, T, _ = fk.turn([(.0185, -.030), (.0185, .0080), (.0178, .0100), (.0160, .0100), (.0154, .0080), (.0150, -.060)], b, u, 28, Y)
    soup.add('steel', (P, N, T), group='mouths', both=True)
    soup.add('dark', pk.polygon(b - u * .045 + np.cos(turn)[:, None] * side * .0152 + np.sin(turn)[:, None] * up * .0152, u), group='mouths', both=True)
    # a strap round the can, its hanger to the rail
    m = L * .36
    add('steel', pk.loft([oval(m - .009, W + .0016, H + .0016), oval(m - .009, W + .0034, H + .0034), oval(m + .009, W + .0034, H + .0034), oval(m + .009, W + .0016, H + .0016)], deg=30, closed=True, flip=True))
    p = a + u * m + up * (H + .002)
    add('alloy_dark', pk.sweep(np.array([p - up * .004, p + (-.020, .028, .010), (.112, .690, -.560)]), X, sk.rounded([(-.010, -.003), (.010, -.003), (.010, .003), (-.010, .003)], .0015, 2)))


def rests(soup):
    """a plate of alloy on each side carries the rest, the heel's guard and the lever or the pedal"""
    plate = zy((-.148, .452), (-.196, .470), (-.262, .462), (-.296, .420), (-.288, .372), (-.252, .334), (-.214, .330), (-.176, .372), (-.146, .418))
    win = zy((-.186, .438), (-.226, .446), (-.262, .432), (-.262, .398), (-.234, .378), (-.206, .392))

    def f(P):
        d = c.slab(c.flat2(P[:, 2], P[:, 1], plate), P[:, 0] - .1540, -.0045, .0045, .0024)
        d = c.smax(d, -c.flat2(P[:, 2], P[:, 1], win), .003)
        return c.smin(d, c.pin(P, (.148, .3550, -.2350), (.176, .3550, -.2350), .0135, .002), .006)

    c.cast(soup, 'alloy', f, (.13, .31, -.31), (.19, .49, -.13), .0036, group='rests', both=True, name='hanger')
    for p in ((.1585, .4460, -.1660), (.1585, .4440, -.2720)):
        soup.add('bolt', R.button(np.array(p), X, .0075, .0045, 14), group='rests', both=True)
    BK.peg(soup, (.1700, .3550, -.2350), (.2440, .3620, -.2370))
    BK.shifter(soup, (.1640, .3380, -.2300), (.1800, .3020, -.1060), (.1290, .3300, -.0700))
    BK.pedal(soup, (-.1640, .3380, -.2300), (-.1780, .2860, -.1180))


def radiator(soup):
    BK.core(soup, .3860, .3700, .6600, -.06, .1450, .020)
    R.pipe(soup, 'hose', [(-.155, .640, .350), (-.176, .650, .300), (-.150, .640, .220), (-.080, .620, .150)], .0140, 12, group='radiator', per=.02)
    R.pipe(soup, 'hose', [(.155, .390, .372), (.170, .350, .320), (.140, .330, .240), (.100, .330, .180)], .0140, 12, group='radiator', per=.02)
    soup.add('plastic_matt', pk.bevel_box((0, .6850, .3700), (.340, .022, .064), .008), group='radiator')


def plastics(soup):
    """what is dark under the seat's cowl and over the rear wheel"""
    c.cast(soup, 'plastic_matt', lambda P: c.smin(c.block(P, (0, .665, -.330), (.190, .090, .320), .020), c.block(P, (0, .735, -.600), (.180, .100, .300), .020), .02), (-.12, .60, -.78), (.12, .81, -.15), .0080, group='tray', name='battery box')
    ax = G.REAR
    rows = []
    for q in np.linspace(.55, 2.00, 22):                                       # (0 = ahead, 90 degrees = up)
        u = np.linspace(-1, 1, 11)
        r = .3700 - .020 * np.abs(u) ** 3
        rows.append(ax + np.stack([u * .078, r * math.sin(q), r * math.cos(q)], 1))
    s = C.outward(C.grid(np.array(rows)), Y)
    K.panel(soup, 'plastic', s, group='tray', both=False, r=.0014, depth=.0040, deg=30, back='plastic_matt')
