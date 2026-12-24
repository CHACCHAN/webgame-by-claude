"""
What sits in and on the front half of the Yangwang U9's skin (u9_panels): headlamps, mouth, corner intakes, splitter, glass,
pillars and roof, the black parts along the flank, mirrors, wipers. Places are read off the photographs through their solved
cameras (docs/ASSETS.md). Frame: that of u9_surface. The tail: u9_tail.

Every function takes (soup, L): the parts so far and the lines of u9_panels.lines().
"""
import math

import numpy as np

import fitkit as fk
import meshkit as mk
import panelkit as pk
import skinkit as K
import surfkit as sk
import u9_panels as P
import u9_surface as S
from panelkit import raw, unit
from skinkit import DOOR, GAP, HOLE, PANE, REST, box, boxed, put

B, HO = S.BASE, S.HOUSE
A, G = S.AT, S.LINE
X, Y, FRONT, BACK = sk.Flat('x'), sk.Flat('y'), sk.Flat('z', 1, 2.9), sk.Flat('z', -1, 2.9)
TWILL = 0.040                                                              # the side of the carbon cloth's picture (metres)
ramp = sk.ramp


def arrays(part):
    return (part.P, part.N, part.T) if hasattr(part, 'P') else part[:3]


def carbon(soup, part, group, both=True):
    """a part of carbon under clear coat: its cloth laid on along the axis it faces"""
    P_, N, T = arrays(part)
    a = P_[T]
    w = np.abs(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])).sum(0)
    i, j = [(2, 1), (0, 2), (0, 1)][int(np.argmax(w))]
    soup.add('carbon', (P_, N, T), uv=P_[:, [i, j]] / TWILL, group=group, both=both)


def table(pts, k=0):
    """the other two coordinates of a line over one of them (k)"""
    p = np.array(sorted(pts, key=lambda q: q[k]), float)
    o = [i for i in range(3) if i != k]
    return lambda q: [np.interp(q, p[:, k], p[:, i]) for i in o]


def ahead(xy, body=B):
    """places of the front view on the skin"""
    q = np.asarray(xy, float)
    return body.seen(q[:, 0], q[:, 1], 'z', 1, far=2.9)


def aside(zy, body=B):
    """places of the side view on the skin"""
    q = np.asarray(zy, float)
    return body.seen(q[:, 0], q[:, 1], 'x', 1, far=1.4)


# ---------------------------------------------------------------------------------------------------- headlamps

LAMP_BOX = ((0.330, 0.300), (0.950, 0.760))                                 # the headlight's picture over the front view (x, y)
GUIDE = [(0.4090, 0.5380), (0.4630, 0.5670), (0.5160, 0.5910), (0.6240, 0.6320), (0.7300, 0.6720), (0.8340, 0.7110), (0.8730, 0.7210), (0.8910, 0.7200), (0.9070, 0.7050), (0.9150, 0.6620), (0.9140, 0.6020), (0.9110, 0.5390), (0.9040, 0.4880),
         (0.8970, 0.4390), (0.8860, 0.4090), (0.8640, 0.3930), (0.8400, 0.3820), (0.7550, 0.3570), (0.6310, 0.3250), (0.5770, 0.3150)]                  # the bright line round the lamp
DASHES = [((0.900, 0.708), (0.884, 0.698)), ((0.904, 0.693), (0.888, 0.682)), ((0.909, 0.672), (0.889, 0.666)), ((0.910, 0.652), (0.888, 0.651)), ((0.910, 0.633), (0.885, 0.638)), ((0.908, 0.613), (0.885, 0.623)), ((0.906, 0.592), (0.882, 0.609)),
          ((0.904, 0.568), (0.879, 0.593)), ((0.902, 0.539), (0.876, 0.577)), ((0.897, 0.507), (0.871, 0.561)), ((0.893, 0.467), (0.865, 0.536)), ((0.884, 0.426), (0.855, 0.515)), ((0.861, 0.395), (0.844, 0.490)), ((0.827, 0.385), (0.827, 0.468)),
          ((0.792, 0.376), (0.806, 0.454)), ((0.752, 0.367), (0.778, 0.442)), ((0.713, 0.358), (0.747, 0.431)), ((0.672, 0.351), (0.716, 0.421)), ((0.634, 0.347), (0.679, 0.408)), ((0.596, 0.342), (0.642, 0.395)), ((0.570, 0.349), (0.605, 0.381))]
TROUGH = [(0.5700, 0.5900), (0.6650, 0.6220), (0.7390, 0.6440), (0.8120, 0.6660), (0.8610, 0.6780), (0.8720, 0.6660), (0.8730, 0.6100), (0.8640, 0.5970), (0.7580, 0.5790), (0.6880, 0.5680), (0.5940, 0.5530), (0.5800, 0.5720)]
WHITE, EYE = (0.25, 0.25), ((0.02, 0.52), (0.98, 0.98))                      # where the headlight's picture is plain white; the projectors' part of it


def lamp_ring(L):
    return mk.ring((L['blade_up'], GAP), (L['blade_low'], GAP), (L['lamp_end'], GAP), (L['lamp_side'], GAP), (L['lamp_top'], GAP))


def headlamp(soup, L):
    """
    A clear cover flush with the skin round the body-colour blade; under it a black tray with a bright guide line along its outer
    edge, short bright lines that run from it to the blade like a comb, and a trough with four square projectors over the blade.
    """
    C = fk.closed(lamp_ring(L))
    blade = np.vstack([L['blade_up'], L['blade_low']])
    outer = np.vstack([L['lamp_top'], L['lamp_side'], L['lamp_end']])
    near = lambda Q, line: np.sqrt(((Q[:, None] - line[None, ::2]) ** 2).sum(-1)).min(1)

    def edge(a, b):
        return lambda Q: a + (b - a) * sk.ramp(-0.006, 0.010, near(Q, blade) - near(Q, outer))
    cover = pk.panel(B, B, fk.loop_of(fk.inset(B, C, 0.0024), PANE), h=0.05, tol=0.0003, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, B, -0.0022), 'lamp_cover')
    put(soup, 'lamp_frit', fk.band(B, B, fk.inset(B, C, 0.0026), fk.inset(B, C, edge(0.0060, 0.0135)), -0.0052))
    # the tray
    deep = fk.sunk(B, 0.0300)
    rim = pk.snap(deep, fk.inset(B, C, 0.0040))
    hole = pk.snap(deep, fk.dense(ahead(fk.dense(sk.rounded(TROUGH, 0.010, 4), 0.004)), 0.004))
    e = raw(0.0010)
    tray = pk.panel(deep, B, fk.loop_of(rim, HOLE), [fk.loop_of(hole, e)], h=0.05, tol=0.0005, bend=3.0, turn=26)
    put(soup, 'lamp_black', tray)
    wall = lambda Q, d: Q - B.normal(Q) * d
    a = fk.inset(B, C, 0.0040)
    put(soup, 'lamp_black', K.into(pk.loft(np.array([wall(a, 0.0060), wall(a, 0.0310)]), True, deg=60), np.array([0.74, 0.52, 2.12])))
    # the guide line and the comb
    raised = fk.sunk(B, 0.0120)
    white = lambda part: np.tile(WHITE, (len(part[0]), 1))
    g = pk.snap(raised, ahead(sk.through(np.array(GUIDE), step=0.006)))
    g = mk.fair(g, 0.012, step=0.005)
    s = fk.bead(raised, g, 0.0105, 0.0030, closed=False, sink=0.0160, deg=70)
    put(soup, 'headlight', s, uv=white(s))
    low = fk.sunk(B, 0.0180)
    for p, q in DASHES:
        v = pk.snap(low, ahead(np.linspace(p, q, 6)))
        v = v[1:]
        s = fk.bead(low, v, 0.0044, 0.0020, closed=False, sink=0.0100, deg=70)
        put(soup, 'headlight', s, uv=white(s))
    # the trough and its projectors
    n = unit(B.normal(ahead([(0.72, 0.62)])[0][None])[0])
    back = lambda Q: Q - n * 0.0420
    w, far = pk.walls(tray.rings[1], e, back, rows=1)
    put(soup, 'lamp_black', w)
    put(soup, 'lamp_black', fk.facing(pk.polygon(far), n))
    for k in range(4):
        x = 0.6080 + 0.0640 * k
        y = 0.5760 + 0.0170 * k
        c = ahead([(x + 0.012, y + 0.016)])[0] - n * 0.0520
        e1 = unit(np.array([1.0, 0.24, 0]) - n * (n @ np.array([1.0, 0.24, 0])))
        e2 = np.cross(n, e1)
        place = lambda u, v, h: c + np.asarray(u, float)[..., None] * e1 + np.asarray(v, float)[..., None] * e2 + np.asarray(h, float)[..., None] * n
        o = sk.rounded([(-0.0250, -0.0150), (0.0250, -0.0150), (0.0250, 0.0150), (-0.0250, 0.0150)], 0.0040, 3)
        put(soup, 'lamp_silver', fk.prism(sk.rounded([(-0.0275, -0.0175), (0.0275, -0.0175), (0.0275, 0.0175), (-0.0275, 0.0175)], 0.0050, 3), -0.014, 0.0050, place, 0.0010))
        m = fk.prism(o, -0.004, 0.0110, place, 0.0020)
        d = m[0] - c
        (u0, v0), (u1, v1) = EYE
        put(soup, 'headlight', m, uv=np.stack([u0 + (u1 - u0) * np.clip(0.5 + d @ e1 / 0.050, 0, 1), v0 + (v1 - v0) * np.clip(0.5 + d @ e2 / 0.030, 0, 1)], 1))


# ---------------------------------------------------------------------------------------------------- mouth, corner intakes, splitter

FRONT_EDGE = [(0.0, 0.2295, 2.5600), (0.1000, 0.2290, 2.5520), (0.2000, 0.2280, 2.5300), (0.2890, 0.2270, 2.5040), (0.3400, 0.2190, 2.4820), (0.3910, 0.2070, 2.4570), (0.4420, 0.1910, 2.4310), (0.4920, 0.1730, 2.4030), (0.5430, 0.1580, 2.3760),
              (0.6000, 0.1510, 2.3400), (0.6500, 0.1500, 2.3000), (0.7000, 0.1550, 2.2250), (0.7700, 0.1680, 2.1750), (0.8400, 0.1850, 2.1200), (0.9000, 0.2020, 2.0650), (0.9330, 0.2120, 2.0340), (0.9510, 0.2340, 1.9850), (0.9850, 0.2620, 1.9300),
              (1.0000, 0.2790, 1.8500), (1.0000, 0.2850, 1.8100)]           # the splitter's front edge, middle → before the wheel
REAR_EDGE = [(0.0, 0.2850, 2.4300), (0.1000, 0.2848, 2.4270), (0.2000, 0.2840, 2.4200), (0.2800, 0.2825, 2.4080), (0.3500, 0.2800, 2.3900), (0.4000, 0.2720, 2.3680), (0.4500, 0.2620, 2.3450), (0.5000, 0.2480, 2.3130), (0.5500, 0.2350, 2.2800),
             (0.6000, 0.2240, 2.2350), (0.6500, 0.2160, 2.1900), (0.7000, 0.2130, 2.1550), (0.7500, 0.2120, 2.1200), (0.8000, 0.2160, 2.0850), (0.8500, 0.2220, 2.0500), (0.8850, 0.2310, 2.0200), (0.9200, 0.2400, 1.9900), (0.9550, 0.2600, 1.9300),
             (0.9720, 0.2790, 1.8500), (0.9760, 0.2850, 1.8100)]            # where its upper side meets what stands behind it


def splitter(soup, L):
    t = np.linspace(0, 19, 77)
    q = lambda p: np.stack([sk.Curve(*zip(range(20), np.array(p)[:, k]))(t) for k in range(3)], 1)
    F, R = q(FRONT_EDGE), q(REAR_EDGE)
    F[0, 0] = R[0, 0] = 0.0
    up = np.array([0, 1.0, 0])
    rows = []
    for f, r in zip(F, R):
        d = r - f
        h = np.array([d[0], 0, d[2]])
        m = unit(h)
        th = 0.0150
        rows.append([r + up * 0.0, f + d * 0.55 + up * 0.0030, f + d * 0.12 + up * 0.0010, f + m * 0.0060 + up * 0.0006, f + m * 0.0016 - up * 0.0022, f + m * 0.0004 - up * 0.0062, f + m * 0.0030 - up * 0.0110, f + m * 0.0110 - up * (th - 0.0010),
                     f + m * 0.045 - up * th, r - up * (0.020 + 0.5 * max(d[1], 0.0))])
    p = K.out_of(pk.loft(np.array(rows), True, caps=(False, True), deg=40))
    carbon(soup, p, 'front')
    # the upright fin its outer end runs into, before the wheel
    o = np.array([(1.8180, 0.2860), (1.8600, 0.2800), (1.9300, 0.2600), (1.9850, 0.2330), (2.0300, 0.2110), (1.9720, 0.1950), (1.9200, 0.1850), (1.8610, 0.1530), (1.8125, 0.1510)])
    v = np.stack([np.interp(o[:, 0], (1.81, 1.90, 1.95, 2.03), (0.9960, 0.9900, 0.9720, 0.9330)), o[:, 1], o[:, 0]], 1)
    carbon(soup, fk.facing(pk.slab(v, np.array([-0.0090, 0, 0]), 0.0020), (1, 0, 0)), 'front')
    carbon(soup, fk.facing(pk.polygon(v - [0.0090, 0, 0]), (-1, 0, 0)), 'front')
    # the second blade under the middle, the dark slot between, the plates before the wheels
    xs = np.linspace(0, 0.4300, 15)
    lip = np.stack([xs, 0.1880 - 0.012 * ramp(0.30, 0.43, xs), 2.5280 - 0.45 * xs ** 2], 1)
    rows = [[p, p + [0, -0.0100, -0.0040], p + [0, -0.0120, -0.1400], p + [0, 0.0040, -0.1400], p + [0, 0.0030, -0.0100]] for p in lip]
    carbon(soup, K.out_of(pk.loft(np.array(rows), True, caps=(False, True), deg=40)), 'front')
    x, z = np.array([0.0, 0.30, 0.43, 0.47]), np.array([2.4500, 2.4200, 2.3700, 2.3300])
    put(soup, 'u_seal', fk.facing(pk.loft(np.array([np.stack([x, 0 * x + 0.2250, z], 1), np.stack([x, 0 * x + 0.1700, z], 1)]), False, deg=60), (0, 0, 1)), 'front')
    o = np.array([(0.5900, 0.1800, 2.0100), (0.9250, 0.2000, 1.9700), (0.9250, 0.1030, 1.9600), (0.6000, 0.0990, 2.0000)])
    put(soup, 'satin_black', fk.facing(pk.slab(o, np.array([0, 0, -0.0080]), 0.0015), (0, 0, 1)), 'front')


def mouth(soup, L):
    """the mesh behind the mouth, its black tunnel, the camera in its upper edge, the plate"""
    up = K.cut(L['mouth'], lo=0.0)
    down = L['chin'][:K.nearest(L['chin'], (0.5611, 0.2481, None)) + 1]
    rim = sk.resample(np.vstack([up, down[1:]]), 0.012)
    rim[0, 0] = 0.0
    n = B.normal(rim)
    zm = lambda x: 2.4550 - 0.40 * np.asarray(x) ** 2
    rows = [rim - n * 0.0200, rim - n * 0.0200 - [0, 0.0, 0.0300], np.stack([rim[:, 0] * 0.985, rim[:, 1] - 0.004, np.minimum(zm(rim[:, 0]) - 0.012, rim[:, 2] - 0.050)], 1)]
    part = pk.loft(np.array(rows), False, deg=60)
    put(soup, 'satin_black', K.into(part, (0.0, 0.25, 2.60)), 'front')
    put(soup, 'mesh', fk.tiled(-0.5200, 0.5200, 0.2300, 0.4080, (0.0880, 0.0880), lambda u, v: np.stack([u, v, zm(u)], 1), (0, 0, 1)), 'front', both=False)
    x = np.linspace(-0.52, 0.52, 9)
    put(soup, 'u_seal', fk.facing(pk.loft(np.array([np.stack([x, 0 * x + 0.22, zm(x) - 0.03], 1), np.stack([x, 0 * x + 0.42, zm(x) - 0.03], 1)]), False, deg=60), (0, 0, 1)), 'front', both=False)
    c = np.array([0.0, 0.3860, 2.5360])
    put(soup, 'satin_black', fk.turn([(0.0170, -0.020), (0.0170, 0.0020), (0.0150, 0.0040), (0.0110, 0.0040), (0.0100, 0.0020)], c, unit(np.array([0, -0.25, 1.0])), 28, deg=40)[:3], 'front', both=False)
    put(soup, 'c_screen', fk.polar_plate(c + [0, 0, 0.0018], unit(np.array([0, -0.25, 1.0])), 0.0102, bulge=0.0030, rings=3, n=22), 'front', both=False)
    K.plate(soup, (0.0, 0.2440, 2.5920), 1, -4.0, w=0.4400, h=0.1400, bracket=0.030)


def corner(soup, L):
    """the paint under the lamp, the black face below it, the corner intake with its grey blade"""
    K.skinned(soup, P.corner(L), 'corner')
    # under the paint's lower edge down to the splitter
    q = sk.resample(L['chin'][K.nearest(L['chin'], (0.5611, 0.2481, None)):], 0.012)
    q = np.vstack([K.cut(L['chin'], hi=0.5611)[::4], q])
    n = B.normal(q)
    y, z = table(REAR_EDGE)(q[:, 0])
    low = np.stack([q[:, 0], y - 0.0030, z - 0.004], 1)
    put(soup, 'satin_black', fk.facing(pk.loft(np.array([q - n * 0.0160, 0.5 * (q - n * 0.0300 + low), low]), False, deg=60), (0.2, 0, 1)), 'front')
    # the intake: a black funnel behind its edge
    foot = np.array([(0.9300, 0.2400, 1.9900), (0.8600, 0.2260, 2.0450), (0.8000, 0.2170, 2.0850)])
    o = np.vstack([L['intake_in'], L['intake_top'][1:], K.cut(L['intake_out'], hi=2.08, axis=2) if L['intake_out'][0, 2] > 2.08 else L['intake_out'], foot])
    o = sk.resample(np.vstack([o, o[:1]]), 0.012)[:-1]
    o = o - B.normal(o) * 0.0180
    c = o.mean(0)
    far = c + (o - c) * 0.90 + [-0.035, 0.0, -0.080]
    put(soup, 'satin_black', K.into(pk.loft(np.array([o, far]), True, deg=50), c + [0.0, 0, 0.02]), 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(far), (0.3, 0, 1)), 'front')
    v = np.array([(0.7720, 0.3180, 2.1720), (0.8800, 0.3280, 2.0980), (0.8720, 0.2900, 2.1000), (0.8380, 0.2400, 2.1000), (0.8120, 0.2360, 2.1180), (0.7900, 0.2760, 2.1520)])
    put(soup, 'c_plastic', fk.facing(pk.slab(v, np.array([-0.004, 0, -0.010]), 0.0030), (0.4, 0, 1)), 'front')


FLAP = (0.5360, 0.4420)                                                    # the towing eye's cover, 6 cm across (x, y); on the car's right


def nose(soup, L):
    """the nose with its badge, the parking sensors in it and in the corners"""
    K.skinned(soup, P.nose(L), 'nose')
    for p in (ahead([(0.7130, 0.4960)])[0], ahead([(0.2880, 0.4210)])[0], aside([(1.8280, 0.5030)])[0]):
        q, *_ = fk.disc(B, p, 0.0090, 26)
        part, uv = fk.shade_ring(B, q, w=0.0050, lift=0.0007, step=0.004, k=0.8)
        put(soup, 'paint', part, 'nose', uv=uv)
    q, _, _, _, _ = fk.disc(B, ahead([FLAP])[0], 0.0330, 60)
    part, uv = fk.seam_strip(q + B.normal(q) * 0.0008, B.normal(q), closed=True)
    put(soup, 'paint', part, 'nose', uv=uv)
    # a bright slanting square, a dark mark on it
    c = B.seen(np.array([0.0]), np.array([0.5100]), 'z', 1, far=2.9)[0]
    place = K.frame_at(B, c)
    s = lambda k: sk.rounded([(-0.0300 * k - 0.003, -0.0340 * k), (0.0300 * k - 0.003, -0.0340 * k), (0.0300 * k + 0.003, 0.0340 * k), (-0.0300 * k + 0.003, 0.0340 * k)], 0.0030, 3)
    put(soup, 'satin_black', fk.prism(s(1.06), -0.004, 0.0016, place, 0.0006), 'badge', both=False)
    put(soup, 'badge', fk.prism(s(1.0), -0.004, 0.0034, place, 0.0010), 'badge', both=False)
    for q in MARK:
        band = sk.through(np.array(q) * 0.001, step=0.004)
        t = unit(np.gradient(band, axis=0))
        n = np.stack([-t[:, 1], t[:, 0]], 1) * 0.0022
        put(soup, 'satin_black', fk.prism(np.vstack([band + n, (band - n)[::-1]]), 0.0030, 0.0040, place, 0.0), 'badge', both=False)


MARK = [[(-17, 27), (-14, 18), (-3, 16), (2, 8), (-2, 0), (-7, -7), (-3, -14), (7, -17)], [(9, 24), (5, 17), (-1, 15)], [(-13, -26), (-9, -18), (-4, -14)]]      # (mm on the badge)


# ---------------------------------------------------------------------------------------------------- glass, pillars, roof

def screen_line(L):
    """the windscreen's opening, its left half: the middle of the upper edge → the pillar → the middle of the lower edge"""
    top = pk.snap(HO, mk.fair(np.vstack([G['WST'], [[0.0450, 1.2400, 0.2850], [0.0, 1.2400, 0.2800]]])[::-1], 0.05), n=6)
    side = pk.snap(HO, mk.fair(G['WSS'][::-1], 0.08), n=6)                   # roof → foot
    foot = FOOT(HO)
    return mk.ring((middle_of(top[0], foot[-1]), None), (top, GAP), (side, GAP), (foot, GAP))


def middle_of(a, b):
    q = HO.seen(np.zeros(60), np.linspace(a[2], b[2], 60), 'y', 1, far=1.6)
    q[:, 0] = 0.0
    q[0], q[-1] = a, b
    return q


def FOOT(body):
    """the glass' lower edge: 4 cm behind the bonnet's, corner → middle"""
    q = mk.fair(np.vstack([[0.0, 0.8580, 1.5990], G['COW'][1:]]), 0.06)[::-1]
    q = q[(q[:, 0] < 0.755)]
    z = q[:, 2] - 0.0420 - 0.010 * ramp(0.5, 0.75, q[:, 0])
    p = body.seen(q[:, 0], z, 'y', 1, far=1.6)
    p[-1, 0] = 0.0
    return p


def screens(soup, L):
    """the windscreen with its wide black border, the cowl's grey strip before it"""
    r = screen_line(L)
    top, side, foot = r[1][0], r[2][0], r[3][0]
    H = np.vstack([top, side[1:], foot[1:]])
    H[0, 0] = H[-1, 0] = 0.0
    border = lambda Q: 0.0300 + 0.0780 * ramp(1.10, 1.30, Q[:, 2]) + 0.0850 * ramp(0.520, 0.440, Q[:, 2]) * ramp(0.150, 0.080, np.abs(Q[:, 0]))
    K.pane(soup, HO, Y, fk.full(H), border, top=1.120, moulding=0.0100)
    # the camera's box behind its upper edge
    box(soup, 'satin_black', (0.0, 1.2020, 0.3200), (0.120, 0.030, 0.110), 0.010, group='cabin')
    # the cowl: a light grey strip from under the bonnet's edge to the glass
    a = sk.resample(mk.fair(np.vstack([[0.0, 0.8580, 1.5990], G['COW'][1:]]), 0.06), 0.02)
    a = a[a[:, 0] < 0.79]
    b = HO.seen(a[:, 0], a[:, 2] - 0.0400 - 0.010 * ramp(0.5, 0.75, a[:, 0]), 'y', 1, far=1.6)
    a[0, 0] = b[0, 0] = 0.0
    ok = ~np.isnan(b).any(1)
    a, b = a[ok], b[ok]
    rows = [a + [0, -0.0300, 0.0060], a + [0, -0.0080, 0.0020], a + (b - a) * 0.4 + [0, -0.0055, 0], b + [0, -0.0030, 0.0020], b + [0, -0.0060, -0.0080]]
    put(soup, 'cowl_grey', fk.facing(pk.loft(np.array(rows), False, deg=50), (0, 1, 0.3)), 'seals')


FOOT_FORE, FOOT_REAR = 1.1300, 1.0480                # where the pillar's skin ends over the paint: beside the windscreen, beside the door's window


def roof(soup, L):
    """the pillars and the roof in one black skin from the windscreen to the engine's cover; three slots with red lights in it"""
    import u9_tail as TL
    r = screen_line(L)
    top, side = r[1][0], r[2][0]
    wnt = pk.snap(HO, mk.fair(G['WNT'], 0.08), n=6)                          # pillar's foot → rear
    rail = pk.snap(HO, mk.fair(np.vstack([wnt[-1:], [[0.5830, 1.1960, -0.3800]], TL.buttress_edges()[0][:, :]]), 0.05), n=6)
    end = pk.snap(HO, mk.fair(TL.COVER, 0.03), n=6)[::-1]                    # side → middle
    end[-1, 0] = 0.0
    wnt, whole = wnt[wnt[:, 2] < FOOT_REAR], side
    side = side[side[:, 2] < FOOT_FORE]
    corner_ = np.stack([side[-1], 0.5 * (side[-1] + wnt[0]) + [0, 0.002, 0], wnt[0]])
    corner_[1] = pk.snap(HO, corner_)[1]
    loop = mk.ring((middle_of(end[-1], top[0]), None), (top, GAP), (side, GAP), (corner_, REST), (np.vstack([wnt, rail[1:]]), K.HEM), (end, GAP))
    p = pk.panel(HO, Y, loop, h=0.09, tol=0.0006, bend=2.0, turn=24)
    put(soup, 'gloss_black', p, 'roof')
    # the pillar's foot: on from the skin's end, in under the edge of the paint
    cowl, belt = L['cowl'], L['belt']
    at = lambda q, z: np.array([np.interp(z, q[::-1, 2], q[::-1, k]) for k in range(3)])
    up = mk.even(np.vstack([corner_, G['BLT'][G['BLT'][:, 2] < FOOT_REAR][:1]]), 20)
    low = mk.even(np.stack([at(cowl, 1.2060), at(cowl, 1.1750), at(cowl, 1.1446), at(belt, 1.1300), at(belt, FOOT_REAR)]), 20)
    mid = 0.5 * (up + low) + np.linspace(1, 0, 20)[:, None] * (whole[-1] - 0.5 * (up[0] + low[0])) * 0.8
    foot = np.array([up, mid, low - [0, 0.0040, 0], low - [0.012, 0.0400, 0]])
    put(soup, 'gloss_black', fk.facing(pk.loft(foot, False, deg=50), (0.4, 0.8, 0.4)), 'roof')
    side = whole
    # the thin light line that runs along the windscreen's side and round its upper corner
    q = sk.resample(np.vstack([K.cut(top, lo=0.40), side[1:]]), 0.01)
    put(soup, 'bar_grey', fk.calm(fk.bead(HO, q, 0.0060, 0.0016, closed=False, sink=0.002), HO), 'seals')
    # the slots: a low scoop each, open to the rear, a red lamp in it
    for x, z in ((0.0, -0.5900), (0.0450, -0.5930)):
        a = HO.seen(np.array([x]), np.array([z]), 'y', 1, far=1.6)[0]
        c = HO.seen(np.array([x]), np.array([z - 0.140]), 'y', 1, far=1.6)[0]
        t = unit(c - a)
        w, h = 0.0145, 0.0150
        n = unit(np.cross(np.array([1.0, 0, 0]), t))
        n = n if n[1] > 0 else -n
        e = np.array([1.0, 0, 0])
        rows = [np.array([a + t * 0.140 * k + e * u * w + n * (v * h * k ** 1.2 - 0.002) for u, v in ((-1, 0), (-0.92, 0.75), (-0.70, 1.0), (0.70, 1.0), (0.92, 0.75), (1, 0))]) for k in (0.0, 0.25, 0.5, 0.75, 1.0)]
        g = fk.facing(pk.loft(np.array(rows), False, deg=40), (0, 1, 0))
        f = a + t * 0.128 + n * 0.0060
        q = np.array([f - e * w * 0.80 - n * 0.006, f + e * w * 0.80 - n * 0.006, f + e * w * 0.80 + n * 0.0050, f - e * w * 0.80 + n * 0.0050])
        put(soup, 'gloss_black', g, 'roof', both=x > 0)
        put(soup, 'lightstrip', fk.facing(pk.polygon(q), t), 'strip', both=x > 0)


def side_line_of(q, body=HO):
    return pk.snap(body, q, n=6)


BAR_REAR = [(0.6070, 1.1800, -0.4060), (0.6230, 1.1740, -0.4300), (0.7000, 1.0800, -0.3800), (0.7440, 0.9750, -0.3380)]       # the silver bar behind the side window


def side_glass(soup, L):
    """the door's window, a glossy black panel behind it and a wedge ahead of it, bright bars between them"""
    import u9_tail as TL
    inn = fk.sunk(HO, 0.0060)
    short = lambda q: q[q[:, 2] < FOOT_REAR]
    wnt = short(pk.snap(HO, mk.fair(G['WNT'], 0.08), n=6))
    belt = short(pk.snap(HO, mk.fair(G['BLT'], 0.09), n=6))
    prop = TL.buttress_edges()[1]                                           # the buttress' front edge, roof → foot
    topline = np.vstack([wnt, pk.snap(HO, mk.fair(np.vstack([wnt[-1:], [[0.5830, 1.1960, -0.3800]], prop[:1]]), 0.05), n=6)[1:]])
    foot = np.array([(0.7180, 0.9760, -0.5200), (0.7170, 0.9860, -0.6500), (0.7350, 0.9980, -0.8000), (0.7700, 1.0060, -0.9200)])
    low = np.vstack([belt, mk.fair(np.vstack([belt[-1:], foot]), 0.05)[1:]])
    ring = mk.ring((topline, HOLE), (prop, HOLE), (low[::-1], HOLE))
    C = fk.closed(ring)
    y = lambda q: q[:, 1]
    # the bars, up → down
    rear = np.array([(0.6070, 1.1840, -0.4060), (0.6230, 1.1740, -0.4300), (0.7000, 1.0800, -0.3830), (0.7440, 0.9720, -0.3300)])
    fore = np.array([(0.6900, 1.0800, 0.6550), (0.7640, 0.9640, 0.7050), (0.8330, 0.8500, 0.7600)])
    bar = lambda v, d: np.interp(v, y(rear[::-1]), rear[::-1, 2]) + d
    front = lambda v, d: np.interp(v, y(fore[::-1]), fore[::-1, 2]) + d
    c = fk.inset(HO, C, 0.0130)
    piece = lambda q, mat, group: put(soup, mat, pk.panel(inn, X, fk.loop_of(pk.snap(inn, order(q)), PANE), h=0.12, tol=0.0004, bend=2.0, turn=22, lmax=0.07), group)
    piece(c[(c[:, 2] > bar(y(c), 0.005)) & (c[:, 2] < front(y(c), -0.005))], 'glass', 'glass')
    a, b = mk.even(wnt[wnt[:, 2] > 0.660], 24), mk.even(belt[belt[:, 2] > 0.755], 24)       # the wedge ahead of the front bar
    w = np.array([a + (b - a) * k for k in np.linspace(0, 1, 5)]) - [0.0045, 0, 0]
    put(soup, 'gloss_black', fk.facing(pk.loft(w, False, deg=60), (1, 0.3, 0)), 'seals')
    # behind the rear bar: from the bar to the buttress' plate, a plain face
    u, v = mk.even(rear, 24), mk.even(np.vstack([prop[:1], prop[1:]]), 24)
    w = np.array([u + (v - u) * k for k in np.linspace(0, 1, 7)]) - [0.004, 0, 0]
    put(soup, 'gloss_black', fk.facing(pk.loft(w, False, deg=60), (1, 0.3, 0)), 'seals')
    put(soup, 'frame_black', fk.band(HO, X, fk.inset(HO, C, 0.0004), fk.inset(HO, C, 0.0150), -0.0015), 'seals')
    # a black post at each end of the glass, on it (rear) or behind it (front) a light line no wider than on the car
    for q, d in ((rear, 0.0075), (fore, -0.0075)):
        q = pk.snap(HO, mk.even(q, 24), n=6)
        q = q[~np.isnan(q).any(1)]
        put(soup, 'gloss_black', fk.calm(fk.bead(HO, q, 0.0220, 0.0020, closed=False, sink=0.008), HO), 'seals')
        put(soup, 'bar_grey', fk.calm(fk.bead(HO, q + [0, 0, d], 0.0060, 0.0032, closed=False, sink=0.004), HO), 'seals')
    # the moulding along the belt
    q = mk.fair(L['belt'], 0.05)
    q = sk.resample(q[q[:, 2] < 0.98], 0.02)
    put(soup, 'bar_grey', fk.calm(fk.bead(B, q + [0, -0.004, 0], 0.0070, 0.0020, closed=False, sink=0.004), B), 'seals')


def order(q):
    """the points of a cut outline in their own order round their middle (the window's pieces are nearly convex)"""
    c = q[:, 1:].mean(0)
    a = np.arctan2(q[:, 1] - c[0], q[:, 2] - c[1])
    q = q[np.argsort(a)]
    return sk.resample(np.vstack([q, q[:1]]), 0.006)[:-1]


# ---------------------------------------------------------------------------------------------------- the flank's black parts

def flank(soup, L):
    """the blade behind the door and the sill (they open with it), the black strip along the shoulder"""
    a, b = P.flank(L)
    carbon(soup, a, 'flank')
    carbon(soup, b, 'flank')
    # the strip: a flat band 28 mm wide under the traced line, a light edge over it, a grip in its front end
    for line, w in ((L['strip_f'], 0.0280), (L['strip_r'], 0.0280)):
        q = sk.resample(line, 0.014)
        z = q[:, 2]
        t = np.minimum(np.abs(z - z.max()) / 0.05, 1.0) if line is L['strip_f'] else np.ones(len(z))
        w_ = w * (0.35 + 0.65 * t)
        low = pk.snap(B, q - np.outer(w_, [0, 1, 0]))
        n = B.normal(q)
        rows = [q - n * 0.004 + [0, 0.0006, 0], q + n * 0.0034, q + n * 0.0040 - [0, 0.0024, 0], low + n * 0.0040 + [0, 0.0024, 0], low + n * 0.0032, low - n * 0.004]
        carbon(soup, fk.facing(pk.loft(np.array(rows), False, deg=40), (1, 0, 0)), 'flank')
        put(soup, 'trim_silver', fk.calm(fk.bead(B, q + [0, 0.0018, 0], 0.0050, 0.0044, closed=False, sink=0.003), B), 'flank')
    # the plate before the rear wheel, 1 cm proud of the sill, its upper edge light
    zy = np.array([(-0.5542, 0.1733), (-0.6202, 0.1872), (-0.6729, 0.2076), (-0.7386, 0.2480), (-0.8043, 0.2884), (-0.8700, 0.3209), (-0.9624, 0.3282), (-1.0417, 0.3302), (-1.0344, 0.2770), (-1.0108, 0.1638), (-0.7800, 0.1610)])
    o = fk.dense(sk.rounded(zy, 0.006, 3), 0.014)
    x = np.interp(o[:, 0], (-1.05, -0.55), (1.0000, 1.0120))
    v = np.stack([x, o[:, 1], o[:, 0]], 1)
    carbon(soup, fk.facing(pk.slab(v, np.array([-0.0260, 0, 0]), 0.0030), (1, 0, 0)), 'flank')


def duct(soup, L):
    """what is seen through the slot between the fin and the quarter: dark, 12 cm deep"""
    o = np.array([(-0.4800, 0.7100), (-0.5600, 0.7100), (-0.9600, 0.3150), (-0.9000, 0.2800), (-0.6000, 0.2900), (-0.4300, 0.3300)])
    d = fk.sunk(B, 0.1250)
    q = aside(fk.dense(o, 0.02), d)
    q = q[~np.isnan(q).any(1)]
    put(soup, 'u_seal', fk.facing(pk.polygon(q, (1, 0, 0)), (1, 0, 0)), 'under')


# ---------------------------------------------------------------------------------------------------- mirrors, wipers

# the mirror as it stands unfolded (jm, jmr; in the other photographs it is folded in): the glass' opening and the housing's widest ring, point by
# point: the upper inner corner, over the top to the tip, back along the lower side, up the inner side
MIRROR_RIM = np.array([(0.9100, 0.9870, 0.6160), (0.9290, 0.9986, 0.6100), (0.9690, 1.0020, 0.5980), (1.0150, 0.9930, 0.5840), (1.0670, 0.9680, 0.5680), (1.1070, 0.9340, 0.5556), (1.1000, 0.9080, 0.5580), (1.0750, 0.8870, 0.5650),
                       (1.0160, 0.8720, 0.5830), (0.9510, 0.8650, 0.6040), (0.9240, 0.8800, 0.6110), (0.9110, 0.9380, 0.6155)])
MIRROR_WIDE = np.array([(0.8780, 0.9740, 0.6920), (0.9020, 0.9950, 0.6900), (0.9450, 1.0040, 0.6720), (1.0000, 0.9990, 0.6500), (1.0850, 0.9760, 0.6110), (1.1390, 0.9360, 0.5810), (1.1270, 0.9060, 0.5870), (1.0780, 0.8840, 0.6050),
                        (1.0000, 0.8720, 0.6370), (0.9250, 0.8660, 0.6680), (0.8810, 0.8740, 0.6840), (0.8620, 0.9200, 0.6920)])
MIRROR_FRONT, MIRROR_MID = unit(np.array([0.365, 0.0, 0.930])), np.array([0.9940, 0.9360, 0.6440])


def ring_of(V, n):
    """a closed line through a dozen places, `n` steps from each to the next"""
    k, t = np.meshgrid(np.arange(len(V)), np.arange(n) / n, indexing='ij')
    k, t = k.ravel(), t.ravel()[:, None]
    a, b, c, d = (V[(k + i) % len(V)] for i in (-1, 0, 1, 2))
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)


def mirror_skin(s, rim, wide):
    """the housing: s 0 = the opening, 1 = its widest ring, 2 = the middle of its front (one s per column)"""
    s = np.asarray(s, float)[:, None]
    t = np.clip(s, 0, 1)
    d0, d1 = (wide - rim) * 1.1, MIRROR_FRONT * 0.055
    back = (2 * t ** 3 - 3 * t ** 2 + 1) * rim + (t ** 3 - 2 * t ** 2 + t) * d0 + (3 * t ** 2 - 2 * t ** 3) * wide + (t ** 3 - t ** 2) * d1
    f = np.clip(s - 1, 0, 1) * math.pi / 2
    d = wide - MIRROR_MID
    e = np.array([MIRROR_FRONT[2], 0.0, -MIRROR_FRONT[0]])
    oval = d / np.sqrt(((d @ e) / 0.1300) ** 2 + (d[:, 1] / 0.0640) ** 2)[:, None]          # (towards the middle its rings turn into ovals: no corner runs across the front)
    k = np.sin(f) ** 1.5
    front = MIRROR_MID + (d * (1 - k) + oval * k) * np.cos(f) ** 0.86 + MIRROR_FRONT * 0.0360 * np.sin(f) ** 0.92
    return np.where(s <= 1, back, front)


def mirrors(soup, L):
    """a long smooth housing, body colour over a black carrier, the turn signal's bright strip between them; an arm from under its inner end to the door"""
    n = 4
    rim, wide = ring_of(MIRROR_RIM, n), ring_of(MIRROR_WIDE, n)
    m = len(rim)
    k = np.arange(m) / n                                                    # 0 the upper inner corner, 5 the tip, 9 the lower inner corner
    # how far round from the opening the body colour begins, column by column
    s0 = sk.Curve((-1.0, 0.62), (0.0, 0.46), (2.0, 0.42), (3.5, 0.48), (4.5, 0.78), (5.0, 1.00), (6.0, 1.28), (7.0, 1.42), (8.0, 1.46), (9.0, 1.48), (10.0, 1.38), (10.5, 1.10), (11.0, 0.72), (12.0, 0.46), (13.0, 0.42))(k)
    mid = MIRROR_MID
    rows = np.array([mirror_skin(s0 + (2 - s0) * t, rim, wide) for t in 1 - np.linspace(1, 0, 13) ** 1.15])
    rows[-1] = rows[-1].mean(0)
    put(soup, 'paint', K.out_of(pk.loft(rows, True, deg=70)), 'mirror')
    rows = np.array([mirror_skin(s0 * t, rim, wide) for t in np.linspace(0, 1, 6)])
    put(soup, 'gloss_black', facing_out(pk.loft(rows, True, deg=70), mid), 'mirror')
    # the strip, just under the paint's edge, from the tip a little round it to the inner end
    q = mirror_skin(np.maximum(s0 - 0.055, 0.0), rim, wide)
    out = unit(q - (mid + (q - mid) * [0.75, 0, 0.75]))
    i = np.flatnonzero((k > 4.3) & (k < 8.6))
    line = sk.resample(q[i], 0.010)
    o = unit(np.stack([np.interp(np.linspace(0, 1, len(line)), np.linspace(0, 1, len(i)), out[i, j]) for j in range(3)], 1))
    up_ = np.array([0, 1.0, 0])
    v = np.array([line + up_ * 0.0042 - o * 0.001, line + up_ * 0.0032 + o * 0.0014, line - up_ * 0.0036 + o * 0.0014, line - up_ * 0.0046 - o * 0.001])
    put(soup, 'trim_silver', facing_out(pk.loft(v, False, deg=70), mid), 'mirror')
    # rim and glass
    c = rim.mean(0)
    n_ = -unit(np.cross(rim[8] - rim[28], rim[18] - rim[40]))
    n_ = n_ if n_[2] < 0 else -n_
    inn = lambda a, d: c + (rim - c) * (1 - a / np.linalg.norm(rim - c, axis=1))[:, None] + n_ * d
    rows = np.array([rim, inn(0.0016, 0.0024), inn(0.0040, 0.0034), inn(0.0110, 0.0030), inn(0.0124, 0.0016), inn(0.0130, -0.0070)])
    put(soup, 'gloss_black', fk.facing(pk.loft(rows, True, deg=60), n_), 'mirror')
    put(soup, 'mirror_chrome', fk.facing(pk.polygon(inn(0.0122, -0.0060)), n_), 'mirror')
    # the camera under it
    c = np.array([1.0700, 0.8800, 0.6200])
    a = unit(np.array([0.10, -1.0, 0.12]))
    put(soup, 'satin_black', fk.turn([(0.0240, -0.004), (0.0210, 0.0100), (0.0150, 0.0150)], c, a, 24, deg=50)[:3], 'mirror')
    put(soup, 'c_screen', fk.turn([(0.0150, 0.0150), (0.0070, 0.0170), (0.0, 0.0176)], c, a, 24, deg=50)[:3], 'mirror')
    # the arm: its upper side black, its lower side in body colour; that runs on as a thin blade under the housing
    b = np.arange(13) * math.pi / 12
    sq = lambda v: np.sign(v) * np.abs(v) ** 0.55
    for path, size, sides in (([(0.8420, 0.7900, 0.7060), (0.8640, 0.8150, 0.6980), (0.8920, 0.8410, 0.6840), (0.9200, 0.8660, 0.6660), (0.9480, 0.8900, 0.6480)], [(0.1000, 0.0600), (0.0840, 0.0500), (0.0740, 0.0460), (0.0680, 0.0460), (0.0600, 0.0460)], ((1, 'gloss_black'), (-1, 'paint'))),
                              ([(0.9000, 0.8330, 0.6850), (0.9400, 0.8520, 0.6700), (0.9800, 0.8660, 0.6560), (1.0200, 0.8760, 0.6400), (1.0500, 0.8830, 0.6280)], [(0.0760, 0.0240), (0.0740, 0.0240), (0.0700, 0.0220), (0.0580, 0.0160), (0.0360, 0.0080)], ((-1, 'paint'), (1, 'gloss_black')))):
        t = np.linspace(0, 1, 18)
        P_, W = (np.stack([sk.Curve(*zip(np.linspace(0, 1, 5), np.array(v)[:, j]))(t) for j in range(len(v[0]))], 1) for v in (path, size))
        T = unit(np.gradient(P_, axis=0))
        e = unit(np.array([0, 0, 1.0]) - T * T[:, 2:])                      # along the car, square to the arm
        u = np.cross(T, e)
        u = np.where(u[:, 1:2] > 0, u, -u)
        half = lambda g: np.array([p + 0.5 * w[0] * np.outer(sq(np.cos(b)), f) + g * 0.5 * w[1] * np.outer(sq(np.sin(b)), v) for p, w, f, v in zip(P_, W, e, u)])
        for g, mat in sides:
            put(soup, mat, fk.facing(pk.loft(half(g), False, deg=70), (0, g, 0)), 'mirror')


def facing_out(part, c):
    """a part whose triangles and normals look away from the place c"""
    P_, N, T = part[:3]
    fn = np.cross(P_[T[:, 1]] - P_[T[:, 0]], P_[T[:, 2]] - P_[T[:, 0]])
    return (P_, -N, T[:, ::-1]) if (fn * (P_[T].mean(1) - c)).sum() < 0 else (P_, N, T)


def wipers(soup, L):
    """two in tandem, lying almost flat along the glass' lower edge"""
    foot = FOOT(HO)
    k = np.argsort(foot[:, 0])
    low = lambda x: float(np.interp(abs(x), foot[k, 0], foot[k, 1]))
    for px, xa, xb in ((0.4500, 0.3850, -0.1250), (-0.1600, -0.2200, -0.6900)):
        z = float(np.interp(abs(px), foot[k, 0], foot[k, 2]))
        K.wiper(soup, HO, 'z', 1, (xa, low(xa) + 0.0130), (xb, low(xb) + 0.0270), (px, low(px) - 0.0010, z + 0.0170), far=2.0)


def gap_backs(soup, L):
    """a floor in every shut line of the paint"""
    a, _, b = P.bonnet_edge(L)
    lamp = fk.closed(lamp_ring(L))
    lamp = np.vstack([lamp, lamp[:1]])
    lines = [(B, a), (B, b, (-0.004, 0.009)), *((B, L[k]) for k in ('bonnet_tail', 'nose_top', 'tip', 'nose_joint', 'mouth_joint', 'door_front')), (B, L['door_rear'], (0.0, 0.0), 0.012), (S.DECK, L['deck_side'], (0.0, 0.0), 0.012), (B, np.vstack([L['flap'], L['flap'][:2]]), (0.0, 0.0), 0.010)]
    K.gap_backs(soup, lines, stops=(lamp,), arches=(L['arch_f'], L['arch_r']))


PARTS = {f.__name__: f for f in (nose, corner, headlamp, mouth, splitter, screens, roof, side_glass, flank, duct, mirrors, wipers, gap_backs)}
