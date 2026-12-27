"""
What carries the Hayabusa: the cast frame plates and spars, the swingarm with its arched brace, the foot rests, engine covers,
radiator, exhaust, the black plastics under the tail, plate and indicators. Places read off photographs (two views each).
"""
import math

import numpy as np

import busa_body as B
import busa_gear as G
import cast as c
import fitkit as fk
import panelkit as pk
import running as R
import surfkit as sk

X = np.array([1.0, 0.0, 0.0])
Y = np.array([0.0, 1.0, 0.0])
PEG = (np.array([0.2160, 0.3560, -0.2880]), np.array([0.3130, 0.3510, -0.3130]))      # a rider's foot rest, inside → outside
SILENCER = (np.array([0.2470, 0.3850, -0.6050]), np.array([0.2560, 0.5270, -1.0950]))
CAN = (0.0560, 0.0655)                                                                 # its half width and half height


def zy(*p):
    return np.array(p, float)


def frame(soup):
    """the plate over the swingarm's pivot, the spar that runs forward from it under the tank, the seat rail behind"""
    plate = zy((-.232, .728), (-.352, .716), (-.338, .690), (-.318, .652), (-.296, .615), (-.272, .575), (-.258, .530), (-.253, .480), (-.256, .435), (-.246, .400), (-.226, .350), (-.216, .300),
               (-.196, .268), (-.150, .262), (-.112, .285), (-.092, .330), (-.090, .400), (-.092, .470), (-.080, .520), (-.052, .560), (-.050, .640), (-.120, .652), (-.178, .668), (-.214, .698))
    spar = c.Path([(.150, .598, -.205), (.190, .606, -.105), (.232, .630, .010), (.244, .668, .110), (.222, .722, .205), (.160, .790, .300), (.085, .846, .372)], up=(0, 1, 0))
    T = c.basis(X)

    def f(P):
        z, y = P[:, 2], P[:, 1]
        # the plate stands a little wider at the pivot than at the seat
        off = np.interp(y, [0.26, 0.40, 0.56, 0.72], [0.1880, 0.1900, 0.1890, 0.1700])
        d2 = c.flat2(z, y, plate)
        d = c.slab(d2, P[:, 0] - off, -0.0330, 0.0, 0.0075)
        # hollows and bosses: round the pivot, the engine's bolt, the hole under the seat
        d = c.smax(d, -c.pin(P, (0.180, 0.3975, -0.1700), (0.230, 0.3975, -0.1700), 0.0270, 0.004), 0.004)
        d = c.smin(d, c.pin(P, (0.150, 0.3975, -0.1700), (0.1845, 0.3975, -0.1700), 0.0275, 0.002), 0.002)
        d = c.smax(d, -c.pin(P, (0.176, 0.5100, -0.1130), (0.230, 0.5100, -0.1130), 0.0185, 0.004), 0.004)
        d = c.smax(d, -c.pin(P, (0.100, 0.5680, -0.2080), (0.230, 0.5680, -0.2080), 0.0125, 0.0), 0.003)
        bar = c.beam(P, spar, [0.030, 0.038, 0.044, 0.046, 0.046, 0.044, 0.040], [0.080, 0.084, 0.088, 0.092, 0.096, 0.100, 0.104], 0.014)
        d = c.smin(d, bar, 0.030)
        # the weld between casting and spar
        w = np.abs((z + 0.078) * 0.86 + (y - 0.60) * 0.34) - 0.0035
        return d - 0.0013 * np.exp(-(np.maximum(w, 0) / 0.0030) ** 2) * (np.abs(bar) < 0.02)

    c.cast(soup, 'alloy_cast', f, (0.02, 0.24, -0.37), (0.29, 0.92, 0.42), 0.0050, group='frame', both=True, name='frame')
    add = lambda m, p, g='frame': soup.add(m, p, group=g, both=True)
    add('steel', pk.lathe([(0.0230, 0.0), (0.0230, 0.0040), (0.0205, 0.0055), (0.0140, 0.0055)], (0.1845, 0.3975, -0.1700), X, 24))
    add('steel', R.hexagon((0.1890, 0.3975, -0.1700), X, 0.0170, 0.0080))
    add('bolt', R.hexagon((0.1700, 0.5100, -0.1130), X, 0.0085, 0.0070, 0.004))
    add('bolt', R.button((0.1690, 0.7070, -0.2970), X, 0.0065, 0.0050))
    # the seat rails of square tube, dark under the bodywork
    for a, b, h in (((0.130, 0.690, -0.330), (0.085, 0.770, -0.930), 0.026), ((0.135, 0.560, -0.300), (0.110, 0.700, -0.660), 0.022)):
        q = np.array([a, b], float)
        add('alloy_dark', pk.sweep(q, (0, 1, 0), sk.rounded([(-h / 2, -h / 2), (h / 2, -h / 2), (h / 2, h / 2), (-h / 2, h / 2)], 0.004, 2)))


def cover(soup):
    """the black moulding that fills the way from the side cowl's upper edge to the tank, over the spar; its pad and screw"""
    low = B.side(B.TOP)
    z = np.linspace(0.378, 0.066, 34)
    low = low[np.argsort(low[:, 2])]
    a = np.stack([np.interp(z, low[:, 2], low[:, k]) for k in (0, 1, 2)], 1) + (-0.0036, -0.0040, 0.0)
    up = np.array([(0.148, 0.884, 0.385), (0.170, 0.866, 0.335), (0.1935, 0.8460, 0.295), (0.2120, 0.8230, 0.262), (0.2280, 0.8020, 0.227), (0.2420, 0.7800, 0.184), (0.2520, 0.7580, 0.140), (0.2400, 0.7360, 0.092), (0.2270, 0.7170, 0.055)])[::-1]
    b = np.stack([np.interp(z, up[:, 2], up[:, k]) for k in (0, 1, 2)], 1)
    b = np.stack([np.convolve(np.pad(b[:, k], 3, mode='reflect', reflect_type='odd'), np.ones(7) / 7, 'valid') for k in range(3)], 1)
    t = np.linspace(0, math.pi / 2, 15)
    e = np.interp(z, [0.07, 0.20, 0.36], [2 / 2.2, 2 / 1.75, 2 / 1.5])[:, None]
    s, k = np.sin(t)[None] ** e, np.maximum(np.cos(t), 0)[None] ** e
    P = np.stack([b[:, None, 0] + (a[:, None, 0] - b[:, None, 0]) * k, a[:, None, 1] + (b[:, None, 1] - a[:, None, 1]) * s, np.broadcast_to(z[:, None], s.shape)], -1)
    # a shallow channel along it, where the moulding steps up to the tank
    P[..., 1] -= 0.0045 * np.exp(-((s - 0.40) / 0.11) ** 2) * np.minimum(1, (z[:, None] - 0.066) / 0.04)
    P[..., 0] -= 0.0030 * np.exp(-((s - 0.40) / 0.11) ** 2) * np.minimum(1, (z[:, None] - 0.066) / 0.04)
    # turned in at its ends and under the tank
    rear = P[-1:] + (-0.004, -0.004, -0.0025), P[-1:] + (-0.014, -0.012, -0.0020)
    front = P[:1] + (0.0, -0.010, 0.0040), P[:1] + (0.0, -0.002, 0.0030)
    P = np.concatenate([*front, P, *rear])
    P = np.concatenate([P, P[:, -1:] + (-0.006, -0.010, 0.0)], 1)
    V, N, T = pk.facet(P.reshape(-1, 3), pk.grid_tris(*P.shape[:2]), 42)
    if (N @ np.array([0.7, 0.7, 0])).mean() < 0:
        N, T = -N, T[:, ::-1]
    soup.add('plastic_cover', (V, N, T), group='panel_cover', both=True)
    Q = P[2:-2, :-1]
    i, j = 28, 8
    n = c.unit(np.cross(Q[i, j + 1] - Q[i, j - 1], Q[i + 1, j] - Q[i - 1, j]))
    n = n if n[0] > 0 else -n
    soup.add('rubber', _pad(Q[i, j] - n * 0.001, n, 0.031, 0.0150, 0.0060), group='panel_cover', both=True)
    i, j = 5, 3
    n = c.unit(np.cross(Q[i, j + 1] - Q[i, j - 1], Q[i + 1, j] - Q[i - 1, j]))
    soup.add('bolt', R.button(Q[i, j], n if n[0] > 0 else -n, 0.0052, 0.0030, 12), group='panel_cover', both=True)


def _pad(at, axis, a, b, h):
    t = np.arange(20) / 20 * 2 * math.pi
    q = np.stack([np.cos(t) * a, np.sin(t) * b], 1)
    e1, e2, n = pk.basis(axis, (0, 0.45, 0.9))
    at = np.asarray(at, float)
    place = lambda u, v, w: at + u[:, None] * e2 + v[:, None] * e1 + w[:, None] * n
    return fk.prism(q, -0.01, h, place, r=0.0018, flat=False)


def swingarm(soup):
    axle = G.REAR
    inner = c.Path([(0.128, 0.3990, -0.1900), (0.137, 0.3950, -0.3200), (0.141, 0.3720, -0.5000), (0.141, 0.3300, -0.6500), (0.140, 0.3130, -0.7300)], up=(0, 1, 0))
    arch = c.Path([(0.150, 0.4300, -0.2700), (0.153, 0.4980, -0.3400), (0.153, 0.5260, -0.4200), (0.152, 0.5120, -0.5200), (0.149, 0.4500, -0.6100), (0.145, 0.3700, -0.6850)], up=(0, 1, 0))

    def f(P):
        d = c.beam(P, inner, [0.044, 0.036, 0.033, 0.032, 0.030], [0.076, 0.086, 0.080, 0.066, 0.056], 0.008)
        d = c.smin(d, c.beam(P, arch, [0.026, 0.024, 0.022, 0.022, 0.022, 0.024], [0.030, 0.027, 0.025, 0.026, 0.028, 0.030], 0.005), 0.018)
        d = c.smin(d, c.pin(P, (0.095, 0.3975, -0.1700), (0.152, 0.3975, -0.1700), 0.0330, 0.004), 0.020)
        # the axle's block, slotted for the adjuster
        d = c.smin(d, c.block(P, (0.1400, 0.3110, -0.7480), (0.0300, 0.0600, 0.1000), 0.007), 0.010)
        slot = c.cone(P, (0.10, 0.3110, -0.7240), (0.10, 0.3110, -0.7600), 0.0135)
        q = np.hypot(np.maximum(np.abs(P[:, 2] + 0.7420) - 0.0180, 0), P[:, 1] - 0.3110) - 0.0135
        d = c.smax(d, -np.maximum(q, 0.148 - P[:, 0]), 0.0015)
        # the bridge between the arms, in front of the tyre
        bridge = c.block(P, (0.0, 0.4020, -0.3500), (0.27, 0.0700, 0.0560), 0.014)
        return c.smin(d, bridge, 0.020)

    c.cast(soup, 'alloy', f, (-0.004, 0.24, -0.82), (0.185, 0.56, -0.12), 0.0048, group='swingarm', both=True, name='swingarm', keep=lambda M: M[:, 0] > 0.0)
    add = lambda m, p: soup.add(m, p, group='swingarm', both=True)
    add('alloy', fk.prism(zy((-.0290, -.0245), (.0290, -.0245), (.0290, .0245), (-.0290, .0245)), 0.0, 0.0060, lambda u, v, w: np.stack([0.1480 + w, 0.3110 + v, -0.7420 + u], 1), r=0.0012, flat=False))
    add('steel', R.hexagon((0.1540, 0.3110, -0.7420), X, 0.0170, 0.0120, 0.004))
    add('bolt', R.hexagon((0.1400, 0.3110, -0.7980), (0, 0, -1), 0.0070, 0.0060, 0.003))
    add('steel', pk.lathe([(0.0040, 0.0), (0.0040, 0.0160), (0.0, 0.0160)], (0.1400, 0.3110, -0.8020), (0, 0, -1), 8))
    # a label on the arm's flank (left)
    # the chain's guard: a thin black moulding over the upper run
    top = c.Path([(0.105, 0.4720, -0.3300), (0.105, 0.4740, -0.4600), (0.105, 0.4640, -0.6000), (0.105, 0.4440, -0.7000), (0.105, 0.4300, -0.7600)], up=(0, 1, 0))

    def g(P):
        t, x, y, over = top.at(P)
        d = np.maximum(np.maximum(np.abs(x) - 0.0200, np.abs(y) - 0.0015), over)
        side = np.maximum(np.maximum(np.abs(x - 0.0190) - 0.0015, np.abs(y + 0.0110) - 0.0120), over)
        return c.smin(d, side, 0.006) - 0.0006

    c.cast(soup, 'plastic', g, (0.07, 0.38, -0.79), (0.145, 0.50, -0.30), 0.0036, group='swingarm', name='chain guard')
    # the slipper under the chain where it passes the arm
    soup.add('rubber', pk.bevel_box((0.1100, 0.4420, -0.2600), (0.030, 0.010, 0.150), 0.003), group='swingarm')
    # the rear brake's stay, on the right
    soup.add('alloy', pk.sweep(np.array([(-0.1240, 0.2900, -0.4100), (-0.1240, 0.2060, -0.6300)]), (1, 0, 0), sk.rounded([(-0.010, -0.004), (0.010, -0.004), (0.010, 0.004), (-0.010, 0.004)], 0.002, 2)), group='swingarm')
    soup.add('alloy_dark', pk.lathe([(0.0165, -0.1480), (0.0165, -0.1080), (0.0125, -0.1080)], G.REAR, X, 20), group='swingarm')
    soup.add('alloy_dark', pk.lathe([(0.0165, 0.1100), (0.0165, 0.1480)], G.REAR, X, 20), group='swingarm')


def rests(soup):
    """the rider's foot rests: a plate on three screws, the heel's guard with its two windows, a folding peg, pedal and lever"""
    x0 = 0.1960
    plate = zy((-.283, .374), (-.268, .430), (-.250, .428), (-.236, .392), (-.216, .352), (-.211, .334), (-.224, .322), (-.245, .328), (-.278, .346), (-.290, .360))
    guard = zy((-.262, .404), (-.240, .420), (-.262, .452), (-.281, .492), (-.300, .503), (-.340, .5085), (-.374, .5070), (-.387, .497), (-.386, .478), (-.366, .442), (-.340, .416), (-.306, .402), (-.284, .392))
    win1 = zy((-.336, .487), (-.304, .484), (-.294, .468), (-.300, .438), (-.316, .430), (-.330, .446))
    win2 = zy((-.375, .488), (-.346, .488), (-.340, .470), (-.334, .440), (-.344, .436), (-.362, .458))

    def f(P):
        z, y = P[:, 2], P[:, 1]
        d = c.slab(c.flat2(z, y, plate) - 0.004, P[:, 0], x0 - 0.0080, x0 + 0.0020, 0.0022)
        g2 = np.maximum(c.flat2(z, y, guard), -np.minimum(c.flat2(z, y, win1) + 0.0012, c.flat2(z, y, win2) + 0.0012))
        d = c.smin(d, c.slab(g2, P[:, 0], x0 - 0.0105, x0 - 0.0045, 0.0024), 0.004)
        # the raised brim of the guard
        rim = np.maximum(np.abs(c.flat2(z, y, guard) + 0.0050) - 0.0040, -0.02)
        d = c.smin(d, c.slab(rim, P[:, 0], x0 - 0.0070, x0 + 0.0010, 0.0020), 0.003)
        # the peg's fork
        d = c.smin(d, c.block(P, (0.2060, 0.3560, -0.2860), (0.030, 0.026, 0.026), 0.005), 0.008)
        return d

    c.cast(soup, 'alloy', f, (0.165, 0.305, -0.400), (0.232, 0.520, -0.195), 0.0030, group='rests', both=True, name='rests')
    add = lambda m, p, **k: soup.add(m, p, group='rests', **k)
    for z, y in ((-0.2570, 0.4115), (-0.2650, 0.3680), (-0.2290, 0.3410)):
        add('bolt', R.button((x0 + 0.0018, y, z), X, 0.0078, 0.0050, 14), both=True)
    add('bolt', R.button((x0 - 0.0030, 0.4740, -0.3000), X, 0.0050, 0.0036), both=True)
    # the peg: an alloy bar, ribbed rubber over it, a feeler under its end
    a, b = PEG
    u = c.unit(b - a)
    w = c.unit(np.cross(u, Y))
    up = np.cross(w, u)
    up = up if up[1] > 0 else -up
    L = float(np.linalg.norm(b - a))
    M = np.stack([u, up, w])
    add('alloy', pk.bevel_box((a + b) / 2 - up * 0.0060, (L, 0.0110, 0.0240), 0.003, 2, M.T), both=True)

    def rub(P):
        q = (P - a) @ M.T
        s = q[:, 0]
        ribs = 0.0011 * np.cos((s - 0.012) * 2 * math.pi / 0.0085)
        d = c.block(np.stack([s - L * 0.53, q[:, 1] - 0.0035, q[:, 2]], 1), (0, 0, 0), (L * 0.86, 0.0200, 0.0300), 0.0085)
        return d - ribs * (q[:, 1] > -0.002) * (np.abs(q[:, 2]) < 0.013)

    c.cast(soup, 'rubber', rub, np.minimum(a, b) - 0.025, np.maximum(a, b) + 0.025, 0.0026, group='rests', both=True, name='peg')
    add('alloy', pk.lathe([(0.0052, 0.0), (0.0052, 0.0200), (0.0035, 0.0230), (0.0, 0.0230)], b - u * 0.006 - up * 0.008, -up + 0.15 * u, 10), both=True)
    # left: the shift lever with its rubber, the rod to the gearbox. right: the brake pedal, its cylinder and spring
    pv = np.array([0.2020, 0.3290, -0.2650])
    toe = np.array([0.2080, 0.2920, -0.1720])

    def shift(P):
        way = c.Path([pv, pv * 0.5 + toe * 0.5 + (0.004, -0.004, 0), toe], up=(1, 0, 0))
        d = c.beam(P, way, [0.022, 0.017, 0.012], [0.0090, 0.0085, 0.0085], 0.003)
        hole = c.Path([pv * 0.72 + toe * 0.28 + (0.003, 0, 0), pv * 0.2 + toe * 0.8 + (0.003, 0, 0)], up=(1, 0, 0))
        d = c.smax(d, -c.beam(P, hole, [0.0085, 0.0040], [0.03, 0.03], 0.002), 0.001)
        d = c.smin(d, c.pin(P, pv - X * 0.010, pv + X * 0.008, 0.0115, 0.002), 0.005)
        return c.smin(d, c.cone(P, pv, pv + (0, -0.030, -0.010), 0.0070, 0.0062), 0.006)

    c.cast(soup, 'alloy', shift, (0.18, 0.27, -0.30), (0.24, 0.35, -0.15), 0.0026, group='rests', name='shift lever')
    add('rubber', pk.lathe([(0.0, 0.0), (0.0062, 0.0), (0.0070, 0.0015), (0.0070, 0.0300), (0.0062, 0.0320), (0.0, 0.0320)], toe + (0.002, 0, 0), X, 14))
    add('steel', pk.tube([pv + (0.0, -0.030, -0.010), (0.196, 0.322, -0.1200)], 0.0034, 8))
    for q in (pv + (0.0, -0.030, -0.010), np.array([0.196, 0.322, -0.1200])):
        add('bolt', pk.lathe([(0.0062, -0.0060), (0.0068, -0.0020), (0.0068, 0.0020), (0.0062, 0.0060), (0.0, 0.0060)], q, X, 10))
    pv, toe = np.array([-0.2030, 0.3340, -0.2600]), np.array([-0.2230, 0.2880, -0.2000])

    def pedal(P):
        way = c.Path([pv, (-0.205, 0.3180, -0.2380), (-0.212, 0.2960, -0.2140), toe], up=(1, 0, 0))
        d = c.beam(P, way, [0.020, 0.016, 0.014, 0.012], [0.0090, 0.0090, 0.0085, 0.0080], 0.003)
        d = c.smin(d, c.pin(P, pv - X * 0.008, pv + X * 0.010, 0.0120, 0.002), 0.005)
        return c.smin(d, c.block(P, toe + (-0.006, 0.0, 0.004), (0.030, 0.0085, 0.022), 0.002), 0.004)

    c.cast(soup, 'alloy', pedal, (-0.26, 0.27, -0.30), (-0.18, 0.36, -0.17), 0.0026, group='rests', name='brake pedal')
    add('reservoir', pk.lathe([(0.0, 0.0), (0.0110, 0.0), (0.0115, 0.0015), (0.0115, 0.0580), (0.0085, 0.0640), (0.0060, 0.0660), (0.0060, 0.0760), (0.0, 0.0760)], (-0.1840, 0.3850, -0.2850), (0, 1, -0.02), 16))
    add('steel', pk.tube([(-0.1840, 0.3300, -0.2840), (-0.1840, 0.3860, -0.2850)], 0.0036, 8))
    R.pipe(soup, 'hose', [(-0.184, 0.458, -0.286), (-0.172, 0.500, -0.310), (-0.150, 0.470, -0.360), (-0.138, 0.420, -0.480), (-0.134, 0.350, -0.620), (-0.128, 0.260, -0.690)], 0.0042, 8, group='rests')
    # the passenger's: a forged hanger from the seat rail, its peg folded up, the silencer's screw behind
    hang = c.Path([(0.186, 0.6250, -0.5050), (0.214, 0.5920, -0.5250), (0.243, 0.5500, -0.5640), (0.256, 0.5240, -0.5890)], up=(0.6, 0, -0.8))

    def hanger(P):
        d = c.beam(P, hang, [0.022, 0.020, 0.018, 0.018], [0.110, 0.072, 0.040, 0.034], 0.007)
        d = c.smin(d, c.block(P, (0.2560, 0.5190, -0.5950), (0.026, 0.040, 0.036), 0.005), 0.012)
        arm = c.Path([(0.254, 0.5260, -0.6000), (0.252, 0.5180, -0.6350), (0.2510, 0.5080, -0.6640)], up=(0, 1, 0))
        d = c.smin(d, c.beam(P, arm, [0.012, 0.011, 0.012], [0.030, 0.024, 0.036], 0.004), 0.010)
        return c.smin(d, c.pin(P, (0.2440, 0.5060, -0.6660), (0.2580, 0.5060, -0.6660), 0.0180, 0.003), 0.008)

    c.cast(soup, 'alloy', hanger, (0.16, 0.47, -0.70), (0.29, 0.67, -0.44), 0.0036, group='rests', both=True, name='hanger')
    add('bolt', R.button((0.2580, 0.5060, -0.6660), X, 0.0095, 0.0060, 14), both=True)
    add('bolt', R.button((0.2690, 0.5190, -0.5950), X, 0.0060, 0.0040, 12), both=True)
    p = np.array([(0.2590, 0.5170, -0.6020), (0.2640, 0.5480, -0.6280), (0.2660, 0.5780, -0.6440)])
    add('alloy_dark', pk.sweep(p, (1, 0, 0), sk.rounded([(-0.0085, -0.0065), (0.0085, -0.0065), (0.0085, 0.0065), (-0.0085, 0.0065)], 0.003, 2)), both=True)


def exhaust(soup):
    """two brushed cans with rolled ends on their pipes from under the engine, the headers behind the fairing's belly"""
    a, b = SILENCER
    u = c.unit(b - a)
    L = float(np.linalg.norm(b - a))
    ax, ay = CAN
    k = ay / ax
    # (an oval turned round: sx, sy stretch the two directions)
    add = lambda m, p, uv=None: soup.add(m, p, uv, group='silencers', both=True)
    e1, e2, n = pk.basis(u, Y)
    sx, sy = (1.0, k)
    body = [(ax * 0.985, 0.012), (ax, 0.020), (ax, L * 0.5), (ax, L - 0.016), (ax * 0.990, L - 0.007), (ax * 0.965, L - 0.002), (ax * 0.930, L)]
    P, N, T, uv = fk.turn(body, a, u, 48, Y, sx=sx, sy=sy)
    add('silencer', (P, N, T), uv)
    # the front: a rolled edge and a pressed cone to the flange
    cone = [(0.0270, -0.006), (0.0330, -0.004), (ax * 0.80, 0.001), (ax * 0.93, 0.004), (ax * 0.995, 0.010), (ax * 1.012, 0.013), (ax * 1.012, 0.017), (ax * 0.998, 0.0195)]
    P, N, T, uv = fk.turn(cone, a, u, 48, Y, sx=sx, sy=sy)
    add('silencer_end', (P, N, T))
    # the end: a flat plate let in, the outlet's pipe through it
    end = [(ax * 0.930, L), (ax * 0.915, L - 0.004), (ax * 0.905, L - 0.009), (0.0300, L - 0.011), (0.0262, L - 0.011)]
    P, N, T, uv = fk.turn(end, a, u, 48, Y, sx=sx, sy=sy)
    add('silencer_end', (P, N, T))
    at = a + u * L
    r = 0.0242
    P, N, T, uv = fk.turn([(r + 0.0020, -0.012), (r + 0.0020, 0.0100), (r + 0.0012, 0.0112), (r, 0.0112), (r - 0.0004, 0.0100), (r - 0.0008, -0.080)], at, u, 32, Y)
    soup.add('silencer_end', (P, N, T), group='mouths', both=True)  # (never thinned: the game's flame and smoke start at this rim, render/tailpipes.ts)
    add('dark', pk.polygon(at - u * 0.0795 + r * (np.cos(np.arange(16) * math.pi / 8)[:, None] * e1 + np.sin(np.arange(16) * math.pi / 8)[:, None] * e2), u))
    for t in range(6):
        q = t * math.pi / 3 + 0.5
        add('bolt', R.button(at - u * 0.0115 + ax * 0.76 * math.cos(q) * e1 + ay * 0.76 * math.sin(q) * e2, u, 0.0036, 0.0022, 8, socket=False))
    # the flange with three screws, the pipe
    way = np.array([a + u * 0.002, a - u * 0.060, a - u * 0.180 + (-0.006, 0.0, 0), (0.214, 0.262, -0.250), (0.186, 0.212, -0.120), (0.140, 0.182, 0.000), (0.098, 0.168, 0.080)])
    add('clamp', pk.lathe([(0.0265, -0.013), (0.0400, -0.013), (0.0410, -0.0118), (0.0410, -0.0062), (0.0400, -0.0050)], a, u, 28))
    for t in range(3):
        q = t * 2 * math.pi / 3 + 0.9
        at = a - u * 0.013 + 0.0350 * (math.cos(q) * e1 + math.sin(q) * e2)
        add('bolt', R.hexagon(at, -u, 0.0062, 0.0055, 0.002))
    p = R.pipe(soup, 'pipe', way, [0.0265, 0.0265, 0.0262, 0.0258, 0.0255, 0.0255, 0.0255], 24, group='silencers', both=True, per=0.014)
    # the strap where the pipe meets the collector
    s = way[3] * 0.4 + way[4] * 0.6
    t = c.unit(way[4] - way[3])
    add('clamp', pk.lathe([(0.0262, -0.012), (0.0285, -0.012), (0.0285, 0.012), (0.0262, 0.012)], s, t, 24))
    # collector and headers
    soup.add('header', pk.tube(c._catmull(np.array([(0.10, 0.168, 0.075), (0.045, 0.160, 0.140), (0.0, 0.158, 0.170), (-0.045, 0.160, 0.140), (-0.10, 0.168, 0.075)], float), 40), 0.030, 16), group='silencers')
    for x in (-0.150, -0.050, 0.050, 0.150):
        q = [(x, 0.470, 0.345), (x * 0.98, 0.440, 0.395), (x * 0.94, 0.360, 0.418), (x * 0.80, 0.250, 0.385), (x * 0.55, 0.178, 0.290), (x * 0.40, 0.162, 0.190)]
        R.pipe(soup, 'header', q, 0.0190, 14, group='silencers', per=0.018)


def engine(soup):
    """what of the engine is seen through the gaps: crankcase and cylinders, the generator's cover on the left, the clutch's on the right, the sump"""
    def block(P):
        d = c.block(P, (0.0, 0.365, 0.060), (0.300, 0.230, 0.420), 0.030)
        d = c.smin(d, c.block(P, (0.0, 0.520, 0.200), (0.400, 0.260, 0.180), 0.020, c.turned(X, -16)), 0.020)
        d = c.smin(d, c.block(P, (0.0, 0.215, 0.060), (0.200, 0.110, 0.240), 0.022), 0.020)
        d = c.smin(d, c.pin(P, (-0.115, 0.375, -0.075), (0.120, 0.375, -0.075), 0.075, 0.012), 0.020)
        fins = 0.0022 * np.sign(np.sin(P[:, 1] * 2 * math.pi / 0.0125)) * (P[:, 1] > 0.46) * (P[:, 1] < 0.60) * (P[:, 2] > 0.10)
        return d - fins

    c.cast(soup, 'engine', block, (-0.24, 0.13, -0.18), (0.24, 0.70, 0.33), 0.0085, group='engine', name='engine')

    def cover(at, r, deep, rib=0):
        at = np.asarray(at, float)
        s = 1 if at[0] > 0 else -1

        def f(P):
            q = P - at
            w = q[:, 0] * s
            h = np.hypot(q[:, 1], q[:, 2])
            d = c.pin(P, at - X * s * 0.05, at + X * s * deep, r, 0.012)
            d = c.smin(d, c.pin(P, at - X * s * 0.05, at + X * s * (deep - 0.016), r + 0.0105, 0.003), 0.004)
            d = c.smin(d, c.pin(P, at, at + X * s * (deep + 0.004), r * 0.42, 0.003), 0.005)
            return d
        return f

    left, right = np.array([0.1700, 0.345, 0.075]), np.array([-0.1750, 0.355, -0.030])
    for at, r, deep, m in ((left, 0.066, 0.030, 'engine_grey'), (right, 0.082, 0.026, 'engine_grey')):
        c.cast(soup, m, cover(at, r, deep), at - 0.115, at + 0.115, 0.0042, group='engine', keep=lambda M, s=np.sign(at[0]): np.abs(M[:, 0]) > 0.148, name='cover')
        for t in range(8):
            q = t * math.pi / 4 + 0.2
            soup.add('bolt', R.hexagon(at + (np.sign(at[0]) * (deep - 0.016), (r + 0.0050) * math.cos(q), (r + 0.0050) * math.sin(q)), X * np.sign(at[0]), 0.0050, 0.0050), group='engine')
    # the sprocket's cover on the left, cables into it
    c.cast(soup, 'engine_grey', lambda P: c.smin(c.pin(P, (0.10, 0.360, -0.080), (0.152, 0.360, -0.080), 0.060, 0.010), c.block(P, (0.128, 0.335, -0.020), (0.046, 0.075, 0.110), 0.012), 0.016), (0.08, 0.27, -0.16), (0.18, 0.44, 0.06), 0.0050, group='engine', name='sprocket cover')
    for y, z in ((0.405, -0.105), (0.322, -0.110), (0.310, -0.035)):
        soup.add('bolt', R.hexagon((0.1510, y, z), X, 0.0055, 0.0050), group='engine')


def radiator(soup):
    """the curved core behind the front wheel with its tanks and hoses, the oil cooler under it"""
    way = np.array([(x, 0.0, 0.0245 * (1 - (x / 0.19) ** 2)) for x in np.linspace(-0.180, 0.180, 13)])

    def core(z0, y0, y1, lean, half, look):
        n = len(way)
        k = half / 0.180
        rows = []
        for v, y in ((0, y0), (1, y1)):
            rows.append(np.stack([way[:, 0] * k, np.full(n, y), z0 + way[:, 2] + (y - y0) * lean], 1))
        P = np.concatenate(rows)
        i = np.arange(n - 1)
        T = np.concatenate([np.stack([i, i + 1, i + n + 1], 1), np.stack([i, i + n + 1, i + n], 1)])
        N = np.tile(np.array([0, -lean, 1.0]) / math.hypot(1, lean), (2 * n, 1))
        # the picture `core_alloy` is 80 mm square: a tile per piece
        for a in range(n - 1):
            q = np.array([P[a], P[a + 1], P[a + n + 1], P[a + n]])
            m = 4
            for b in range(m):
                w = np.array([q[0] + (q[3] - q[0]) * b / m, q[1] + (q[2] - q[1]) * b / m, q[1] + (q[2] - q[1]) * (b + 1) / m, q[0] + (q[3] - q[0]) * (b + 1) / m])
                soup.add(look, (w, N[:4], np.array([(0, 1, 2), (0, 2, 3)])), np.array([(0, 0), (1, 0), (1, 1), (0, 1)], float), group='radiator')
        for x in (-half, half):
            soup.add('alloy_dark', pk.bevel_box((x * 1.05, (y0 + y1) / 2, z0 - 0.012 + (y1 - y0) / 2 * lean), (0.030, y1 - y0 + 0.012, 0.046), 0.008, 2, pk.rot((1, 0, 0), math.degrees(math.atan(lean)))), group='radiator')

    core(0.395, 0.360, 0.680, -0.10, 0.170, 'core')
    core(0.418, 0.262, 0.345, 0.0, 0.105, 'core')
    R.pipe(soup, 'hose', [(-0.185, 0.640, 0.355), (-0.200, 0.660, 0.300), (-0.170, 0.640, 0.220), (-0.110, 0.620, 0.180)], 0.0165, 12, group='radiator', per=0.02)
    R.pipe(soup, 'hose', [(0.185, 0.390, 0.375), (0.200, 0.350, 0.320), (0.170, 0.320, 0.240), (0.140, 0.330, 0.180)], 0.0165, 12, group='radiator', per=0.02)


def plastics(soup):
    """the black mouldings: inner mudguard and tray under the seat, the tail's underside with the plate's holder"""
    way = c.Path([(0, 0.700, -0.340), (0, 0.690, -0.520), (0, 0.735, -0.760), (0, 0.768, -0.960), (0, 0.776, -1.020)], up=(0, 1, 0))

    def tray(P):
        d = c.beam(P, way, [0.26, 0.24, 0.19, 0.150, 0.120], [0.11, 0.085, 0.060, 0.050, 0.030], 0.018)
        # hollowed by the wheel at full travel
        arch = np.hypot(P[:, 1] - 0.345, P[:, 2] + 0.735) - 0.3300
        return c.smax(d, -np.maximum(arch, np.abs(P[:, 0]) - 0.108), 0.006)

    c.cast(soup, 'plastic_matt', tray, (-0.17, 0.60, -1.06), (0.17, 0.80, -0.30), 0.0065, group='tray', name='tray')
    # the tongue that carries plate and indicators
    tongue = zy((-0.930, 0.752), (-1.010, 0.764), (-1.038, 0.740), (-1.062, 0.640), (-1.060, 0.575), (-1.046, 0.560), (-1.024, 0.572), (-1.006, 0.650), (-0.975, 0.700), (-0.935, 0.715))

    def f(P):
        half = np.interp(P[:, 1], [0.56, 0.66, 0.74, 0.77], [0.052, 0.058, 0.070, 0.062])
        d = c.flat2(P[:, 2], P[:, 1], tongue)
        shell = np.maximum(d, np.abs(P[:, 0]) - half)
        return c.smax(shell, -np.maximum(d + 0.0045, np.abs(P[:, 0]) - half + 0.0045) - 0.0, 0.002) if False else shell - 0.0

    c.cast(soup, 'plastic', lambda P: c.slab(c.flat2(P[:, 2], P[:, 1], tongue), P[:, 0] / np.interp(P[:, 1], [0.56, 0.66, 0.74, 0.77], [0.052, 0.058, 0.070, 0.062]) * 0.06, -0.06, 0.06, 0.006), (-0.08, 0.55, -1.08), (0.08, 0.78, -0.91), 0.0050, group='tray', name='tongue')
    # the lamp over the plate
    c.cast(soup, 'plastic', lambda P: c.smin(c.block(P, (0, 0.7180, -1.0560), (0.070, 0.020, 0.034), 0.006), c.block(P, (0, 0.7250, -1.0400), (0.050, 0.020, 0.040), 0.006), 0.006), (-0.05, 0.69, -1.09), (0.05, 0.75, -1.01), 0.0036, group='tray', name='plate lamp')
    soup.add('lamp_window', pk.bevel_box((0, 0.7075, -1.0600), (0.052, 0.003, 0.020), 0.001), group='tray')


def plate(soup):
    """a Japanese plate for the big class (230 × 125 mm) on its holder, tilted back, two screws"""
    tilt = math.radians(20)
    up, out = np.array([0.0, math.cos(tilt), math.sin(tilt)]), np.array([0.0, math.sin(tilt), -math.cos(tilt)])
    at = np.array([0.0, 0.6130, -1.0750])
    w, h = 0.230, 0.125
    r = sk.rounded([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], 0.008, 3)
    for look, d, s in (('plate', 0.0012, 1), ('alloy_dark', -0.0004, -1)):
        P = at + r[:, :1] * X * -1 + r[:, 1:] * up + out * d
        Q = pk.polygon(P, out * s)
        uv = np.stack([0.5 + (Q[0] - at) @ -X / w, 0.5 + (Q[0] - at) @ up / h], 1)
        soup.add(look, Q, uv, group='plate')
    soup.add('plastic', pk.bevel_box(at - out * 0.0080, (0.120, 0.100, 0.010), 0.003, 2, np.stack([X, up, out]).T), group='tray')
    for x in (-0.065, 0.065):
        soup.add('bolt', R.hexagon(at + X * x + up * 0.0480 + out * 0.0012, out, 0.0062, 0.0040, 0.003), group='plate')


def indicators(soup):
    """rear: black boxes on short arms, orange lenses to the rear"""
    at = np.array([0.1880, 0.6800, -1.0000])
    ax = c.unit(np.array([0.10, 0.06, -1.0]))
    M = c.basis(ax)

    def box(P):
        q = (P - at) @ M.T
        s = np.clip((q[:, 2] + 0.045) / 0.075, 0, 1)
        k = 0.50 + 0.50 * s ** 0.7
        d = c.block(np.stack([q[:, 0] / k, q[:, 1] / k, q[:, 2]], 1), (0, 0, -0.0050), (0.0700, 0.0440, 0.0660), 0.0110) * k
        arm = c.cone(P, at + (-0.020, 0.004, 0.012), (0.060, 0.7060, -0.9900), 0.0085, 0.0110)
        return c.smin(d, arm, 0.010)

    c.cast(soup, 'plastic', box, (0.045, 0.63, -1.06), (0.245, 0.75, -0.93), 0.0036, group='indicators', both=True, name='indicator')
    lens = lambda P: c.block((P - at) @ M.T, (0, 0, 0.0300), (0.0640, 0.0390, 0.0150), 0.0080)
    c.cast(soup, 'lens_turn_solid', lens, at - 0.055, at + 0.055, 0.0030, group='indicators', both=True, name='lens')
