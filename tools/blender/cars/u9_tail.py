"""
The rear half of what sits in and on the Yangwang U9's skin (u9_panels): the buttresses, the engine cover with its three rows of
openings, the spine with the red strips and the upright fin, the wing, the lamp across the tail, the carbon under it with the
plate, the diffuser. Places read off the photographs through their solved cameras (docs/ASSETS.md). Frame: that of u9_surface.
"""
import numpy as np

import fitkit as fk
import meshkit as mk
import panelkit as pk
import skinkit as K
import surfkit as sk
import u9_panels as P
import u9_surface as S
from panelkit import CUT, raw, unit
from skinkit import DOOR, GAP, HEM, HOLE, REST, box, put
from u9_fittings import carbon

B, HO, D = S.BASE, S.HOUSE, S.DECK
A, G = S.AT, S.LINE
ramp = sk.ramp
ROLL = P.ROLL
up = np.array([0, 1.0, 0])


def between(k, a, b, lo, hi):
    """a run of a traced line, a and b its ends along the axis k"""
    q = np.asarray(a if isinstance(a, np.ndarray) else a, float)
    return q[(q[:, k] >= lo) & (q[:, k] <= hi)]


# ---------------------------------------------------------------------------------------------------- the buttress

ROOF_C, NOTCH, REAR = (0.6120, 1.1580, -0.8250), (0.6160, 1.1280, -0.8510), (0.6350, 1.0300, -1.1970)       # the plate's rear corners: at the roof, below its notch, on the shoulder
FOOT = np.array([(0.7840, -0.9320), (0.7520, -1.0000), (0.7000, -1.0900), (0.6350, -1.1970)])                # (x, z) where it stands on the shoulder
COVER = np.array([(0.0, 1.2440, -0.8000), (0.1250, 1.2435, -0.7990), (0.2510, 1.2420, -0.7960), (0.3500, 1.2400, -0.7860), (0.4270, 1.2350, -0.7770), (0.4820, 1.2270, -0.7650), (0.5210, 1.2170, -0.7620), (0.5570, 1.2020, -0.7750), (0.5890, 1.1820, -0.8000), (0.6120, 1.1580, -0.8250)])       # the engine cover's front edge, middle → side


def shoulder(q):
    """places (x, z) on the shoulder"""
    q = np.asarray(q, float)
    return B.seen(q[:, 0], q[:, 1], 'y', 1, far=1.6)


def buttress_edges():
    t, d = G['BTU'], G['BTD']
    top = mk.fair(np.vstack([A['BTR'], t[(t[:, 2] < -0.512) & (t[:, 2] > -0.80)], [ROOF_C]]), 0.04)
    front = mk.fair(np.vstack([A['BTR'], d[1:], [[0.7840, 1.0036, -0.9320]]]), 0.06)
    foot = shoulder(sk.through(FOOT, step=0.01)) - [0, 0.0060, 0]
    front[-1], foot[0] = foot[0], foot[0]
    rear = np.vstack([mk.fair(np.array([ROOF_C, (0.6130, 1.1430, -0.8360), NOTCH, (0.6240, 1.1080, -0.9200)]), 0.012), mk.fair(np.array([(0.6240, 1.1080, -0.9200), (0.6410, 1.0800, -1.0400), (0.6420, 1.0550, -1.1200), foot[-1]]), 0.05)[1:]])
    return top, front, rear, foot


def buttress(soup, L):
    """a plain plate from the roof's corner down to the shoulder, and the face behind it with a slot for the air"""
    top, front, rear, foot = buttress_edges()
    PL = mk.woven(mk.patch(top, foot, front, rear, 44, 36), (1.0, 0.3, 0))
    loop = mk.ring((top, GAP), (front, raw(0.0030, 0.0140)), (foot, raw(0.0012, 0.0100, 0.0008)), (rear, raw(0.0030, 0.0200)))
    K.skinned(soup, pk.panel(PL, PL, loop, h=0.05), 'buttress')
    n = 40
    a = mk.even(rear, n) + [-0.0140, -0.0010, 0.0]
    u = G['BTU']
    b = mk.even(mk.fair(np.vstack([[ROOF_C], u[u[:, 2] < -0.84], [[0.6240, 1.0450, -1.3400], [0.5960, 1.0290, -1.3850]]]), 0.05), n)
    t = np.linspace(0, 1, 8)
    rows = [a + (b - a) * k - np.array([0.0300, 0.0240, 0]) * 4 * k * (1 - k) * np.linspace(0.3, 1.0, n)[:, None] for k in t]
    rows.append(b - [0.004, 0.050, 0])
    rows.insert(0, a - [0.010, 0.012, 0])
    inner = fk.facing(pk.loft(np.array(rows), False, deg=60), (0.6, 0.8, -0.2))
    put(soup, 'paint', inner, 'buttress')
    m = rows[3]
    q = np.array([m[22], m[30], m[27] * 0.55 + rows[5][27] * 0.45]) + [0.004, 0.0050, 0]
    put(soup, 'u_seal', fk.facing(pk.polygon(q), (0.6, 0.8, -0.2)), 'buttress')


# ---------------------------------------------------------------------------------------------------- the engine cover

LIPS = [np.array(v, float) for v in (
    [(0.5400, -0.8900), (0.5280, -0.8950), (0.4600, -0.9330), (0.3970, -0.9630), (0.3300, -0.9880), (0.2720, -1.0040), (0.2400, -1.0400), (0.2160, -1.0810), (0.1880, -1.1370), (0.1520, -1.1990), (0.0850, -1.2060)],
    [(0.5650, -1.3080), (0.5550, -1.3050), (0.4780, -1.2940), (0.3800, -1.3060), (0.2870, -1.3310), (0.2450, -1.3700), (0.2090, -1.4290), (0.1730, -1.5110), (0.1410, -1.5600), (0.0850, -1.5710)],
    [(0.5600, -1.7400), (0.5470, -1.7350), (0.4530, -1.6830), (0.3700, -1.6950), (0.2840, -1.7280), (0.2400, -1.7700), (0.2010, -1.8260), (0.1760, -1.9680), (0.1170, -2.0580), (0.0850, -2.0600)])]      # the three rear edges (x, z), outer end → the spine
SIDE = [(-0.86, 0.5160), (-0.90, 0.5230), (-1.10, 0.5450), (-1.30, 0.5600), (-1.50, 0.5600), (-1.75, 0.5480), (-1.90, 0.5300)]       # the openings' outer edge: x over z
SPINE = [(-0.80, 0.1090), (-0.94, 0.1070), (-1.20, 0.1040), (-2.03, 0.0910), (-2.20, 0.0880)]                                   # the spine's half width over z


def lip_z(k):
    q = LIPS[k][::-1]
    return lambda x: np.interp(x, q[:, 0], q[:, 1])


def over(q):
    """places (x, z) on the engine cover's sheet"""
    q = np.asarray(q, float)
    return HO.seen(q[:, 0], q[:, 1], 'y', 1, far=1.6)


def scale(k):
    """a plate between two lips: deep behind the first, flush at the second, shallow beside the spine"""
    a, b, x_in = lip_z(k), lip_z(k + 1), (0.150, 0.165)[k]

    def f(x, y, z):
        t = (a(x) - z) / np.maximum(a(x) - b(x), 0.05)
        w = ramp(x_in, x_in + 0.060, x)
        return -(0.0460 * w * np.clip(1 - t, 0, 1.4) + 0.0040 * np.clip(-t / 0.05, 0, 1) + 0.0012)
    return f


def cover(soup, L):
    """a glossy frame that runs on as the spine; two plates like scales, dark under their edges; behind the last the open bay"""
    outer = lambda z: np.interp(-np.asarray(z), [-v[0] for v in SIDE], [v[1] for v in SIDE])
    spine = lambda z: np.interp(-np.asarray(z), [-v[0] for v in SPINE], [v[1] for v in SPINE])
    # the frame
    c = pk.snap(HO, mk.fair(COVER, 0.03), n=6)
    c[0, 0] = 0.0
    u = G['BTU']
    side = pk.snap(HO, mk.fair(np.vstack([[ROOF_C], u[u[:, 2] < -0.84]]), 0.08), n=6)
    tail = mk.fair(np.vstack([side[-1:], [[0.6240, 1.0450, -1.3400], [0.6060, 1.0300, -1.4200], [0.6060, 1.0200, -1.5300]], L['engine_q'][::6], L['engine_c'][::4]]), 0.04)
    tail = pk.snap(HO, tail, n=6)
    m = K.nearest(L['engine_r'], (0.0900, None, None))
    z = np.linspace(-1.8480, LIPS[0][1, 1], 90)
    zi = np.linspace(LIPS[0][-2, 1], -2.0700, 90)
    lip = LIPS[0][1:-1]
    hole = over(np.vstack([np.stack([outer(z), z], 1), lip, np.stack([spine(zi), zi], 1)]))
    hole = hole[~np.isnan(hole).any(1)]
    end = pk.snap(HO, L['engine_r'][m:], n=6)
    end[-1, 0] = 0.0
    centre = over(np.stack([np.zeros(160), np.linspace(end[-1, 2], c[0, 2], 160)], 1))
    centre = np.vstack([end[-1:], centre[~np.isnan(centre).any(1)][1:-1], c[:1]])
    centre[:, 0] = 0.0
    foot = np.stack([tail[-1], hole[0]])
    FR = HO
    loop = mk.ring((centre, CUT), (c, GAP), (side, REST), (tail, REST), (foot, raw(0.002, 0.02)), (mk.fair(hole, 0.008), raw(0.0035, 0.0520)), (np.stack([hole[-1], end[0]]), raw(0.002, 0.02)), (end, raw(0.002, 0.01)))
    put(soup, 'gloss_black', pk.panel(FR, sk.Flat('y'), loop, h=0.07, tol=0.0005, bend=2.2, turn=24), 'cover')
    # the two plates
    for k in (0, 1):
        body = HO.with_folds(scale(k))
        a, b = LIPS[k][:-1], LIPS[k + 1][:-1]
        x0 = spine(b[-1, 1]) - 0.004
        za, zb = lip_z(k), lip_z(k + 1)
        xs = np.linspace(0.5750, x0, 70)
        front = np.stack([xs, za(xs) + 0.0160], 1)
        rear = np.stack([xs, zb(xs) + 0.0005], 1)
        seen = lambda q: body.seen(q[:, 0], q[:, 1], 'y', 1, far=1.6)
        rear = rear[~np.isnan(seen(rear)).any(1)]                            # (the sheet ends a little before the last edge's inner end)
        zz = lambda p, q: np.stack([np.linspace(p[0], q[0], 24), np.linspace(p[1], q[1], 24)], 1)
        e = raw(0.0022, 0.0160)
        loop = mk.ring((seen(front), CUT), (seen(zz(front[-1], rear[-1])), CUT), (seen(rear), e), (seen(zz(rear[0], front[0])), CUT))
        carbon(soup, pk.panel(body, sk.Flat('y'), loop, h=0.05, tol=0.0005, bend=2.2, turn=24), 'cover')
    # under them, and the open bay behind the last
    rows = []
    for v, d in ((-0.860, 0.062), (-1.20, 0.075), (-1.60, 0.090), (-1.72, 0.105), (-2.02, 0.130)):
        q = over([(x, v) for x in np.linspace(0, 0.60, 13)])
        y = np.where(np.isnan(q[:, 1]), np.nanmin(q[:, 1]), q[:, 1]) - d      # (level where the sheet has ended)
        rows.append(np.stack([np.linspace(0, 0.60, 13), y, np.full(13, v)], 1))
    put(soup, 'u_seal', fk.facing(pk.loft(np.array(rows), False, deg=60), (0, 1, 0)), 'cover')


def spine(soup, L):
    """the red strips on the spine, the ribs beside them, the upright fin under the wing"""
    z = np.linspace(-0.9400, -2.0500, 60)
    for x0, x1, mat, h in (((0.0520, 0.0690), (0.0460, 0.0590), 'lightstrip', 0.0022), ((0.0800, 0.1000), (0.0740, 0.0890), 'satin_black', 0.0050), ((0.0270, 0.0400), (0.0240, 0.0350), 'satin_black', 0.0050)):
        a, b = np.interp(-z, (0.94, 2.05), (x0[0], x1[0])), np.interp(-z, (0.94, 2.05), (x0[1], x1[1]))
        p, q = over(np.stack([a, z], 1)), over(np.stack([b, z], 1))
        n = np.array([0, 1.0, 0])
        r = 0.18
        rows = [p - n * 0.004, p + n * h * 0.7, p + (q - p) * r + n * h, q - (q - p) * r + n * h, q + n * h * 0.7, q - n * 0.004]
        put(soup, mat, fk.facing(pk.loft(np.array(rows), False, deg=50), (0, 1, 0)), 'cover' if mat != 'lightstrip' else 'strip')
    foot = np.stack([np.zeros(30), np.linspace(-1.1000, -2.0200, 30)], 1)
    f = over(foot)
    edge = np.array([(0, 1.1550, -2.1950), (0, 1.2060, -2.2060), (0, 1.2160, -2.1900), (0, 1.2230, -1.9800), (0, 1.2170, -1.8500), (0, 1.1950, -1.6200), (0, 1.1900, -1.4000), (0, 1.1950, -1.2500)])
    o = np.vstack([f - [0, 0.012, 0], [[0, 1.0310, -1.9925 - 0.03], [0, 1.0910, -2.0740]], edge])
    y = o[:, 1]
    lo = np.interp(o[:, 2], f[::-1, 2], f[::-1, 1])
    half = np.interp(y - lo, (0, 0.18), (0.0120, 0.0050))
    v = o + np.stack([half, 0 * half, 0 * half], 1)
    s = pk.slab(v, np.array([-0.0040, 0, 0]), 0.0018)
    carbon(soup, fk.facing(s, (1, 0, 0)), 'cover')
    rim = np.vstack([o, o[:1]])
    vv = np.vstack([v, v[:1]])
    m = vv * [-1, 1, 1]
    carbon(soup, K.out_of(pk.loft(np.array([vv - [0.0015, 0, 0], m + [0.0015, 0, 0]]), False, deg=50)), 'cover', both=False)


# ---------------------------------------------------------------------------------------------------- the wing

PLATE_END = [(-2.3200, 1.3300), (-2.3030, 1.3430), (-2.2400, 1.3455), (-2.0750, 1.3310), (-1.9110, 1.3100), (-1.8850, 1.3005), (-1.8480, 1.2480), (-1.8210, 1.1950), (-1.8130, 1.1815), (-1.8260, 1.1710), (-1.9250, 1.1560), (-2.0140, 1.1410), (-2.0620, 1.1335),
             (-2.0900, 1.1420), (-2.1660, 1.1740), (-2.2410, 1.2090), (-2.2540, 1.2180), (-2.2915, 1.2710), (-2.3160, 1.3110)]           # an end plate (z, y)
STRUT = [(-1.6150, 0.9600), (-1.6120, 1.0300), (-1.6200, 1.0700), (-1.6475, 1.1040), (-1.7170, 1.1770), (-1.7850, 1.2570), (-1.8475, 1.3200), (-1.9000, 1.3450), (-1.9600, 1.3570), (-2.0170, 1.3500), (-2.0700, 1.3400), (-2.1240, 1.3080), (-2.1660, 1.2740), (-2.2200, 1.2300),
         (-2.1000, 1.2330), (-1.9600, 1.2330), (-1.9300, 1.2100), (-1.8670, 1.1385), (-1.8300, 1.1200), (-1.8450, 1.0600), (-1.8880, 0.9710), (-1.8900, 0.9550), (-1.7400, 0.9500)]


def wing(soup, L):
    # the blade: the middle a little nose up, the outer parts nose down
    x = np.array([0.0, 0.15, 0.30, 0.42, 0.50, 0.56, 0.62, 0.70, 0.80, 0.90, 0.9800])
    zf = np.interp(x, (0, 0.5, 0.97), (-1.9400, -1.9000, -1.8700))
    zr = np.interp(x, (0, 0.5, 0.97), (-2.2250, -2.2000, -2.1400))
    k = ramp(0.44, 0.64, x)
    yf, yr = 1.2430 - 0.0380 * k, 1.2200 + 0.0170 * k
    t = np.linspace(0, 1, 13) ** 1.4
    thick = lambda t: 0.0190 * (2.2 * np.sqrt(np.clip(t, 0, 1)) - 1.55 * t - 0.62 * t * t)
    rows = []
    for x_, a, b, c, d in zip(x, zf, zr, yf, yr):
        z, y = a + (b - a) * t, c + (d - c) * t - 0.0120 * 4 * t * (1 - t)
        h = thick(t) + 0.0012
        top, low = np.stack([0 * z + x_, y + 0.35 * h, z], 1), np.stack([0 * z + x_, y - 0.65 * h, z], 1)
        rows.append(np.vstack([top, low[:0:-1]]))
    rows = np.array(rows)
    fine = np.linspace(0, len(x) - 1, 34)
    rows = np.stack([sk.Curve(*zip(range(len(x)), rows[:, i, j]))(fine) for i in range(rows.shape[1]) for j in range(3)], -1).reshape(34, rows.shape[1], 3)
    rows[0, :, 0] = 0.0
    carbon(soup, K.out_of(pk.loft(rows, True, deg=50)), 'wing')
    # end plates, struts with their three screws
    o = np.array(PLATE_END)
    o = sk.through(np.vstack([o, o[:1]]), n=80, closed=True)[:80] if False else fk.dense(o, 0.012)
    dish = 0.0060 * (((o - o.mean(0)) / 0.25) ** 2).sum(1)
    v = np.stack([0.9820 + dish, o[:, 1], o[:, 0]], 1)
    mid = np.array([0.9820, *o.mean(0)[::-1]])
    for s in (1, -1):
        rim = v + [0.0050 * s, 0, 0]
        c = mid + [0.0050 * s, 0, 0]
        ring = lambda q, d: c + (rim - c) * q + [d, 0, 0]
        rows = [rim * [1, 1, 1] - [0.0050 * s, 0, 0], rim - [0.0015 * s, 0, 0] + 0 * rim, ring(0.988, 0.0), ring(0.93, -0.0006 * s), ring(0.6, -0.0004 * s), ring(0.25, 0.0)]
        p = pk.loft(np.array(rows), True, deg=50)
        q = pk.polygon(rows[-1])
        for g in (p, q):
            put(soup, 'gloss_black', fk.facing(g, (s, 0, 0)) if g is q else into_side(g, mid, s), 'wing')
    o = fk.dense(np.array(STRUT), 0.012)
    x_ = 0.4900 - 0.0300 * np.clip((o[:, 1] - 0.965) / 0.27, 0, 1.3)
    v = np.stack([x_, o[:, 1], o[:, 0]], 1)
    for s in (1, -1):
        put(soup, 'gloss_black', fk.facing(pk.slab(v + [0.0080 * s, 0, 0], np.array([-0.0080 * s, 0, 0]), 0.0030), (s, 0, 0)), 'wing')
        for z, y in ((-2.0200, 1.3300), (-2.0100, 1.3000), (-1.9900, 1.2600)):
            c = np.array([0.4900 - 0.0300 * (y - 0.965) / 0.27 + 0.0080 * s, y, z])
            put(soup, 'satin_black', fk.turn([(0.0090, -0.002), (0.0090, 0.0014), (0.0078, 0.0024), (0.0050, 0.0024), (0.0042, 0.0006), (0.0001, 0.0006)], c, np.array([s, 0, 0.0]), 18, deg=40)[:3], 'wing')


def into_side(part, mid, s):
    """the face of a flat piece seen from its side s, its rim seen from outside"""
    P_, N, T = part[:3]
    a = P_[T]
    n = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])
    want = (a.mean(1) - (mid - [0.02 * s, 0, 0]))
    if (n * want).sum() < 0:
        return P_, -N, T[:, ::-1]
    return P_, N, T


# ---------------------------------------------------------------------------------------------------- the lamp across the tail

LENGTH = 1.0271                                                            # along the deck's edge, middle → outer end
SPLIT = 0.7120                                                             # where the deck and the lamp are cut (the outer part belongs to the quarter)
DASHES = [0.0824, 0.1104, 0.1375, 0.1653, 0.1929, 0.2213, 0.2494, 0.278, 0.3069, 0.335, 0.3642, 0.393, 0.423, 0.4527, 0.4828, 0.5119, 0.5415, 0.5709, 0.6008, 0.6316, 0.6618, 0.6941, 0.736, 0.7643, 0.7953, 0.8275, 0.8608, 0.8966, 0.927, 0.9561, 0.9806, 1.0]
FACE = [(0.0310, -0.0580), (0.0400, -0.0480), (0.0560, -0.0310), (0.0740, -0.0110), (0.0950, 0.0130), (0.1160, 0.0320), (0.1300, 0.0480), (0.1370, 0.0530)]            # the lens: drop under the deck's edge, how far out of it
UNDER = [(0.1370, 0.0530), (0.1410, 0.0520), (0.1550, 0.0430), (0.1580, 0.0400), (0.1620, 0.0330), (0.1800, 0.0120), (0.1950, -0.0200)]                          # the black edge under it and the way back in


def tail_edge(L):
    """the deck's trailing edge, middle → outer corner, with the direction out of it"""
    e = np.vstack([L['deck_edge_q'], L['deck_edge'][1:]])[::-1]
    e = sk.resample(e, 0.012)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(e[:, [0, 2]], axis=0), axis=1))])
    t = unit(np.gradient(e, axis=0) * [1, 0, 1])
    n = np.stack([-t[:, 2], 0 * s, t[:, 0]], 1) * -1
    n = np.stack([np.abs(t[:, 2]), 0 * s, -np.abs(t[:, 0])], 1)
    n[0] = [0, 0, -1]
    return e, s / s[-1], n


def tail_lamp(soup, L):
    """one lamp from side to side under the deck's lip: a clear cover, behind it a black field with short upright lines over a long bright one"""
    e, s, n = tail_edge(L)
    k = 1.0 + 0.07 * ramp(0.70, 1.0, s)[:, None]
    # at its outer end the lamp turns round into the wing: its field leans less there
    out = 1.0 - 0.18 * ramp(0.80, 1.0, s)[:, None]
    at = lambda d, o: e - up * d * k + n * o * out
    grid = np.array([at(d, o) for d, o in FACE])
    P_, N, T = fk.facing(pk.loft(grid - n * 0.0050, False, deg=70), (0.2, 0.3, -1))
    m, w = grid.shape[:2]
    y = np.array([d for d, _ in FACE])
    uv = np.stack(np.broadcast_arrays(0.004 + 0.992 * s[None], ((y - y[0]) / (y[-1] - y[0]))[:, None]), -1)
    # the picture's v runs up
    look = lambda Q: Q
    put(soup, 'taillight', (P_, N, T), uv=lamp_uv(P_, grid - n * 0.0050, uv), group='tail')
    put(soup, 'lamp_cover', fk.facing(pk.loft(grid, False, deg=70), (0.2, 0.3, -1)), 'tail')
    put(soup, 'gloss_black', fk.facing(pk.loft(np.array([at(d, o) for d, o in UNDER]), False, deg=40), (0.2, -0.4, -1)), 'tail')
    top = [at(0.0100, -0.0200), at(0.0200, -0.0400), at(0.0290, -0.0600), at(0.0312, -0.0590), at(0.0322, -0.0560)]
    put(soup, 'gloss_black', fk.facing(pk.loft(np.array(top), False, deg=40), (0.2, -0.4, -1)), 'tail')
    # the outer end's black side
    f = np.vstack([grid[:, -1], [at(d, o)[-1] for d, o in UNDER[1:]]])
    side = np.vstack([f, [e[-1] - up * 0.190 * 1.07 + n[-1] * -0.05, e[-1] - up * 0.02 - n[-1] * 0.05]])
    put(soup, 'gloss_black', fk.facing(pk.polygon(side), (1, 0, 0)), 'tail')
    # from the lamp's end to the quarter's edge: its dark housing goes on, and a wall behind both
    q = mk.even(L['tail_end'], 16)
    a, b = mk.even(grid[:, -1], 16), q - B.normal(q) * 0.0130
    a = a + (a - b) * 0.10
    put(soup, 'gloss_black', fk.facing(pk.loft(np.array([a - n[-1] * 0.012, 0.5 * (a + b) - n[-1] * 0.016, b + (b - a) * 0.35]), False, deg=60), (0.3, 0.2, -1)), 'tail')
    v = np.array([(0.7400, 0.7450, -1.8250), (0.8800, 0.7450, -1.8250), (0.8900, 0.8300, -1.8250), (0.8700, 0.8950, -1.8250), (0.8300, 0.9200, -1.8250), (0.7400, 0.9200, -1.8250)])
    put(soup, 'u_seal', fk.facing(pk.polygon(v), (0, 0, -1)), 'tail')
    # the cut between the deck's part and the quarter's
    i = int(np.argmin(np.abs(s * LENGTH - SPLIT)))
    c = np.array([at(d, o + 0.0008)[i] for d, o in [*FACE, *UNDER[1:-1]]])
    t = unit(e[i + 1] - e[i - 1]) * [1, 0, 1]
    put(soup, 'u_seal', fk.facing(pk.loft(np.array([c - t * 0.0014, c + t * 0.0014]), False, deg=60), (0.2, 0, -1)), 'tail')
    # the bright badge in the middle
    c = grid[2:6, 0].mean(0) + [0, 0, -0.0040]
    f = unit(np.array([0, grid[-1, 0, 2] - grid[0, 0, 2], -(grid[-1, 0, 1] - grid[0, 0, 1])]) * [0, -1, 1])
    f = unit(np.array([0, 0.62, -0.78]))
    e1, e2 = np.array([-1.0, 0, 0]), np.cross(f, np.array([-1.0, 0, 0]))
    place = lambda u, v, h: c + np.asarray(u, float)[..., None] * e1 + np.asarray(v, float)[..., None] * e2 + np.asarray(h, float)[..., None] * f
    s_ = lambda q: sk.rounded([(-0.0270 * q, -0.0420 * q), (0.0270 * q, -0.0420 * q), (0.0270 * q, 0.0420 * q), (-0.0270 * q, 0.0420 * q)], 0.0050, 3)
    put(soup, 'gloss_black', fk.prism(s_(1.10), -0.012, 0.0060, place, 0.0010), 'badge', both=False)
    put(soup, 'badge', fk.prism(s_(1.0), -0.004, 0.0085, place, 0.0010), 'badge', both=False)
    import u9_fittings as F
    for q in F.MARK:
        band = sk.through(np.array(q) * 0.00125, step=0.004)
        t = unit(np.gradient(band, axis=0))
        w = np.stack([-t[:, 1], t[:, 0]], 1) * 0.0026
        put(soup, 'badge_red', fk.prism(np.vstack([band + w, (band - w)[::-1]]), 0.0080, 0.0092, place, 0.0), 'badge', both=False)


def lamp_uv(P_, grid, uv):
    """the picture's coordinates of a loft's points: those of the nearest place of its grid (0 at the foot of the lens)"""
    g, q = grid.reshape(-1, 3), uv.reshape(-1, 2)
    i = np.concatenate([((P_[k:k + 400, None] - g[None]) ** 2).sum(-1).argmin(1) for k in range(0, len(P_), 400)])
    return np.stack([q[i, 0], 1 - q[i, 1]], 1)


# ---------------------------------------------------------------------------------------------------- under the lamp

def under_line(L):
    e, s, n = tail_edge(L)
    k = 1.0 + 0.07 * ramp(0.70, 1.0, s)[:, None]
    return e - up * 0.1750 * k + n * 0.0060


def apron(soup, L):
    """carbon between the lamp and the diffuser: the recess with the plate, a facet each side of it, a dark lamp unit, the car's name"""
    u = under_line(L)
    top = lambda x: np.stack([np.interp(x, u[:, 0], u[:, i]) for i in range(3)], -1)
    w = L['stern_top'][::-1]                                                # inner end → outer
    # the recess with the plate
    x = np.array([0.0, 0.10, 0.2000, 0.2560])
    back = np.array([np.stack([x, 0 * x + y, 0 * x + z], 1) for y, z in ((0.8050, -2.2450), (0.7730, -2.2500), (0.6400, -2.2850), (0.6330, -2.2900), (0.6180, -2.3440), (0.6130, -2.3480))])
    carbon(soup, fk.facing(pk.loft(back, False, deg=30), (0, 0.2, -1)), 'apron')
    a = np.array([(0.2560, 0.8000, -2.2470), (0.2560, 0.7730, -2.2500), (0.2570, 0.6400, -2.2850), (0.2560, 0.6330, -2.2900), (0.2560, 0.6180, -2.3440)])
    b = np.array([(0.4000, 0.8000, -2.2500), (0.3860, 0.7800, -2.2700), (0.2980, 0.6500, -2.3260), (0.2760, 0.6240, -2.3420), (0.2560, 0.6170, -2.3450)])
    carbon(soup, fk.facing(pk.loft(np.array([a, 0.5 * (a + b), b]), False, deg=50), (-0.4, 0.2, -1)), 'apron')
    # the facet from there to the paint and on under the lamp to its outer end
    m = 60
    c = mk.even(np.vstack([[[0.2560, 0.6170, -2.3450]], b[-2::-1], [[0.4600, 0.8000, -2.2350]], top(np.linspace(0.50, 0.905, 24))]), m)
    d = mk.even(np.vstack([[[0.3360, 0.6300, -2.3030]], w[(w[:, 0] > 0.336) & (w[:, 0] < 0.93)]]), m) - B.normal(mk.even(np.vstack([[[0.3360, 0.6300, -2.3030]], w[(w[:, 0] > 0.336) & (w[:, 0] < 0.93)]]), m)) * 0.0080
    carbon(soup, fk.facing(pk.loft(np.array([c, c + (d - c) * 0.5 - [0, 0, 0.004], d]), False, deg=60), (0.2, 0.2, -1)), 'apron')
    # the lower band over the diffuser
    x = np.linspace(0, 0.3600, 13)
    f = B.seen(x, 0 * x + 0.6000, 'z', -1, far=2.9)
    z = f[:, 2] - 0.0020
    rows = [np.stack([x, 0 * x + y, z + dz], 1) for y, dz in ((0.6170, 0.016), (0.6165, 0.0040), (0.6130, 0.0), (0.5900, -0.0040), (0.5870, -0.0020), (0.5850, 0.020))]
    carbon(soup, fk.facing(pk.loft(np.array(rows), False, deg=50), (0, 0.2, -1)), 'apron')
    # the plate in its recess, on a dark holder
    c = np.array([0, 0.7080, -2.2820])
    n = unit(np.array([0, 0.26, -1.0]))
    e1, e2 = np.array([-1.0, 0, 0]), np.cross(n, np.array([-1.0, 0, 0]))
    place = lambda u, v, h: c + np.asarray(u, float)[..., None] * e1 + np.asarray(v, float)[..., None] * e2 + np.asarray(h, float)[..., None] * n
    r = lambda a, b, q: sk.rounded([(-a, -b), (a, -b), (a, b), (-a, b)], q, 3)
    put(soup, 'satin_black', fk.prism(r(0.2380, 0.0620, 0.010), -0.02, 0.0020, place, 0.0020), 'apron', both=False)
    body = fk.prism(r(0.2200, 0.0480, 0.006), 0.0, 0.0050, place, 0.0010)
    q = (body[0] - c)
    put(soup, 'plate', body, 'plate', both=False, uv=np.stack([0.5 + q @ e1 / 0.44, 0.5 + q @ e2 / 0.096], 1))
    # the camera over the plate, the dark lamp unit, the name on its little panel
    box(soup, 'satin_black', (0.0, 0.7950, -2.2650), (0.1500, 0.0320, 0.0300), 0.006, group='apron')
    put(soup, 'c_screen', fk.polar_plate(np.array([0.0470, 0.7930, -2.2820]), np.array([0, 0, -1.0]), 0.0080, bulge=0.002, rings=3, n=18), 'apron')
    o = np.array([(0.4520, 0.7880), (0.6040, 0.7920), (0.5620, 0.7560), (0.4410, 0.7430)])
    zf = lambda x, y: np.interp(x, (0.40, 0.65, 0.80), (-2.2480, -2.1500, -2.0500)) - 0.30 * (0.78 - y)
    v = np.stack([o[:, 0], o[:, 1], zf(o[:, 0], o[:, 1])], 1)
    nf = unit(np.cross(v[1] - v[0], v[3] - v[0]))
    nf = nf if nf[2] < 0 else -nf
    put(soup, 'lamp_black', fk.facing(pk.polygon(v + nf * 0.0030), nf), 'apron')
    for k in range(9):
        t = (k + 0.5) / 9
        p, q = v[0] + (v[1] - v[0]) * t, v[3] + (v[2] - v[3]) * t
        put(soup, 'rib_clear', pk.tube(np.array([p, 0.5 * (p + q), q]) + nf * 0.0050, 0.0034, 6), 'apron')
    o = np.array([(0.5610, 0.7690), (0.6260, 0.7740), (0.6280, 0.7400), (0.5630, 0.7340)])
    v = np.stack([o[:, 0], o[:, 1], zf(o[:, 0], o[:, 1]) - 0.012], 1)
    put(soup, 'gloss_black', fk.facing(pk.slab(v, -nf * 0.012, 0.0015), nf), 'apron')


# ---------------------------------------------------------------------------------------------------- the diffuser

FRAME = [(0.0660, 0.2900, -2.3100), (0.0690, 0.3300, -2.3300), (0.0720, 0.4200, -2.3380), (0.0760, 0.5200, -2.3360), (0.0820, 0.5520, -2.3320), (0.1080, 0.5710, -2.3270), (0.1600, 0.5730, -2.3260), (0.2430, 0.5710, -2.3250), (0.3580, 0.5670, -2.3200), (0.4800, 0.5530, -2.3130),
         (0.5880, 0.5370, -2.3050), (0.7320, 0.5060, -2.2700), (0.8360, 0.4830, -2.2200), (0.8850, 0.4620, -2.1850), (0.9020, 0.4350, -2.1650), (0.9020, 0.4030, -2.1600), (0.8920, 0.3510, -2.1650), (0.8760, 0.3310, -2.1720)]       # its outer edge from the middle fin's foot over the top to the outer end's foot


def diffuser(soup, L):
    f = sk.through(np.array(FRAME), step=0.016)
    c = np.array([0.45, 0.42, -2.30])
    # the edge: a rounded band
    t = unit(np.gradient(f, axis=0))
    back = np.array([0, 0, 1.0])
    side = unit(np.cross(t, back))
    side = np.where(((c - f) * side).sum(1)[:, None] > 0, side, -side)       # towards the opening
    rows = [f - side * 0.0030 + back * 0.060, f - side * 0.0010 + back * 0.0080, f + back * 0.0020 + side * 0.0010, f + side * 0.0060, f + side * 0.0150, f + side * 0.0190 + back * 0.0030, f + side * 0.0200 + back * 0.0100, f + side * 0.0240 + back * 0.0350]
    carbon(soup, fk.facing(pk.loft(np.array(rows), False, deg=50), (0, 0, -1)), 'diffuser')
    # the bowl behind it
    x = np.concatenate([np.linspace(0.0920, 0.80, 28), [0.835, 0.862, 0.880]])
    i = np.argmax(f[:, 1])
    yl = np.interp(x, f[5:-8, 0], f[5:-8, 1]) - 0.0220
    zl = np.interp(x, f[5:-8, 0], f[5:-8, 2]) + 0.0300
    y1 = np.interp(x, (0.09, 0.45, 0.80, 0.88), (0.4300, 0.4260, 0.4140, 0.4120))
    deep = np.interp(x, (0.09, 0.60, 0.80, 0.88), (0.1050, 0.1000, 0.0600, 0.0200))
    yl = np.maximum(yl, y1 + 0.004)
    rows = [np.stack([x, yl + (y1 - yl) * a, zl + deep * d], 1) for a, d in ((0, 0), (0.06, 0.32), (0.16, 0.60), (0.32, 0.84), (0.55, 1.0), (0.80, 0.98), (1.0, 0.86))]
    rows += [np.stack([x, y, zl + deep * d], 1) for y, d in ((y1 - 0.0300, 0.80), (0 * x + 0.3700, 0.72), (0 * x + 0.3400, 0.60), (0 * x + 0.3180, 0.80), (0 * x + 0.2950, 1.4))]
    carbon(soup, fk.facing(pk.loft(np.array(rows), False, deg=40), (0, 0, -1)), 'diffuser')
    # two blades across it
    for y0, y2, w in ((0.4070, 0.4050, 0.0660), (0.3470, 0.3570, 0.0600)):
        xs = np.linspace(0.0800, 0.8900, 40)
        y = np.interp(xs, (0.08, 0.70, 0.89), (y0, y0 - 0.0060, y2))
        z = np.interp(xs, f[5:-8, 0], f[5:-8, 2]) + 0.0040
        th = np.interp(xs, (0.08, 0.78, 0.89), (1.0, 1.0, 0.4))
        p = np.stack([xs, y, z], 1)
        prof = [(0.0200, w), (0.0080, 0.0140), (0.0030, 0.0016), (0.0, 0.0), (-0.0034, 0.0010), (-0.0052, 0.0060), (-0.0060, w)]
        carbon(soup, fk.facing(pk.loft(np.array([p + np.stack([0 * xs, a * th, 0 * xs + b], 1) for a, b in prof]), False, deg=40), (0, 0.1, -1)), 'diffuser')
    # openings in the bowl, a reflector between the blades
    zb = lambda x, k: np.interp(x, f[5:-8, 0], f[5:-8, 2]) + 0.0300 + np.interp(x, (0.09, 0.60, 0.80, 0.88), (0.1050, 0.1000, 0.0600, 0.0200)) * k
    for o, k in ((((0.3690, 0.4930), (0.3920, 0.4950), (0.6100, 0.4620), (0.6190, 0.4550), (0.6110, 0.4340), (0.3640, 0.4360)), 0.92), (((0.7000, 0.4510), (0.7950, 0.4320), (0.7960, 0.4230), (0.6890, 0.4230)), 0.86), (((0.6890, 0.3960), (0.7900, 0.3960), (0.7880, 0.3850), (0.6820, 0.3850)), 0.72)):
        o = np.array(o)
        v = np.stack([o[:, 0] * 1.004, o[:, 1], zb(o[:, 0], k) - 0.0080], 1)
        put(soup, 'u_seal', fk.facing(pk.polygon(v), (0, 0, -1)), 'diffuser')
    xs = np.linspace(0.3580, 0.6060, 14)
    z = zb(xs, 0.0) - 0.004
    r = np.array([np.stack([xs, 0 * xs + y, z + d], 1) for y, d in ((0.3860, 0.010), (0.3850, 0.0014), (0.3835, 0.0), (0.3650, 0.0), (0.3635, 0.0014), (0.3625, 0.010))])
    put(soup, 'u9_reflex', fk.facing(pk.loft(r, False, deg=50), (0, 0, -1)), 'diffuser')
    # the upright fins with their triangular heads
    side_ = lambda x, z0: np.array([(z0 + 0.0380, 0.5480), (z0 + 0.0190, 0.5100), (z0 + 0.0060, 0.4700), (z0, 0.4300), (z0, 0.3700), (z0 + 0.0140, 0.3150), (z0 + 0.0330, 0.2880), (z0 + 0.0520, 0.2860), (z0 + 0.1100, 0.3050), (z0 + 0.1700, 0.3300), (z0 + 0.1700, 0.5480)])
    for x0, x1, ytop, z0 in ((0.3360, 0.3150, 0.5500, -2.3480), (0.6640, 0.6330, 0.5000, -2.3180)):
        o = side_(x0, z0)
        o[:, 1] = np.where(o[:, 1] > 0.43, 0.43 + (o[:, 1] - 0.43) * (ytop - 0.43) / 0.118, o[:, 1])
        o = fk.dense(o, 0.014)
        xx = x1 + (x0 - x1) * (o[:, 1] - 0.29) / (ytop - 0.29)
        v = np.stack([xx, o[:, 1], o[:, 0]], 1)
        for s in (1, -1):
            carbon(soup, fk.facing(pk.slab(v + [0.0065 * s, 0, 0], np.array([-0.0065 * s, 0, 0]), 0.0040), (s, 0, 0)), 'diffuser')
        n = unit(np.array([0, 0.40, -1.0]))
        c = np.array([x0, ytop - 0.002, z0 + 0.0290])
        e1, e2 = np.array([-1.0, 0, 0]), np.cross(n, np.array([-1.0, 0, 0]))
        place = lambda u, v, h, c=c, e1=e1, e2=e2, n=n: c + np.asarray(u, float)[..., None] * e1 + np.asarray(v, float)[..., None] * e2 + np.asarray(h, float)[..., None] * n
        carbon(soup, fk.prism(sk.rounded([(0.0, -0.0720), (0.0260, 0.0), (-0.0260, 0.0)], 0.0030, 3), -0.010, 0.0040, place, 0.0014), 'diffuser')
        q = place(0.0, -0.0140, 0.0040)
        put(soup, 'satin_black', fk.turn([(0.0085, -0.002), (0.0085, 0.0012), (0.0070, 0.0020), (0.0050, 0.0020), (0.0044, -0.0004), (0.0001, -0.0004)], q, n, 18, deg=40)[:3], 'diffuser')
    # the middle: a dark block with an upright fog lamp
    o = np.array([(-0.0560, 0.5500), (0.0560, 0.5500), (0.0540, 0.3000), (-0.0540, 0.3000)])
    pl = lambda z: (lambda u, v, h: np.stack(np.broadcast_arrays(-np.asarray(u, float), np.asarray(v, float), z - np.asarray(h, float)), -1))
    carbon(soup, fk.prism(sk.rounded([(-a, b) for a, b in o][::-1], 0.008, 3), -0.060, 0.0, pl(-2.2850), 0.0040), 'diffuser', both=False)
    r = lambda a, y0, y1, q: sk.rounded([(-a, y0), (a, y0), (a, y1), (-a, y1)], q, 3)
    carbon(soup, fk.prism(r(0.0260, 0.3330, 0.5460, 0.006), -0.020, 0.0260, pl(-2.3050), 0.0040), 'diffuser', both=False)
    put(soup, 'u9_fog', fk.prism(r(0.0150, 0.3530, 0.5080, 0.002), -0.004, 0.0020, pl(-2.3310), 0.0008), 'diffuser', both=False)
    put(soup, 'satin_black', fk.prism(r(0.0030, 0.3530, 0.5080, 0.001), -0.004, 0.0032, pl(-2.3310), 0.0006), 'diffuser', both=False)
    # from the edge up under the paint, the ends towards the wheels
    q = f[4:-6]
    g = np.stack([q[:, 0], np.interp(q[:, 0], (0.0, 0.32, 0.47, 0.645, 0.845, 0.95), (0.5930, 0.5920, 0.5730, 0.5380, 0.4980, 0.4300)), q[:, 2] + 0.030], 1)
    put(soup, 'satin_black', fk.facing(pk.loft(np.array([q + [0, 0, 0.006], g, g + [0, 0.030, 0.050]]), False, deg=60), (0, 0.4, -1)), 'diffuser')
    o = np.array([(-2.1650, 0.4300), (-2.1450, 0.4260), (-2.0010, 0.3750), (-1.8730, 0.3790), (-1.8570, 0.2250), (-2.0400, 0.2730), (-2.1700, 0.3310), (-2.1640, 0.3900)])
    v = np.stack([np.interp(o[:, 0], (-2.17, -2.05, -1.86), (0.9000, 0.9500, 0.9680)), o[:, 1], o[:, 0]], 1)
    carbon(soup, fk.facing(pk.slab(v, np.array([-0.0100, 0, 0]), 0.0020), (1, 0, -0.2)), 'diffuser')
    # the hinged plates under it
    for x0, x1 in ((0.1050, 0.3000), (0.3650, 0.6300)):
        o = np.array([(x0, 0.3050, -2.2000), (x1, 0.3050, -2.2000), (x1 + 0.005, 0.2420, -2.2950), (x0 + 0.012, 0.2380, -2.2950)])
        put(soup, 'satin_black', fk.facing(pk.slab(o, np.array([0, 0.0050, 0.0030]), 0.0012), (0, -0.5, -1)), 'diffuser')
        for k in ((0.5,) if x1 < 0.32 else (0.25, 0.8)):
            m = x0 + (x1 - x0) * k
            put(soup, 'satin_black', pk.tube(np.array([(m, 0.3300, -2.2500), (m, 0.2700, -2.2720)]), 0.0040, 6), 'diffuser')


PARTS = {f.__name__: f for f in (buttress, cover, spine, wing, tail_lamp, apron, diffuser)}
