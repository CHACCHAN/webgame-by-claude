"""
The Cybertruck's steel: every sheet cut from the planes of cybertruck_surface.py along the real joints. Two sheets that meet
at an edge of the body end there, each in its own plane. The car's left side; mirrored for the right.
"""
import numpy as np

import fitkit as fk
import meshkit as mk
import panelkit as pk
import skinkit as K
import surfkit as sk
import cybertruck_surface as S
from cybertruck_surface import along, fold, meet
from panelkit import CUT, Edge, raw

SIDE = S.Planes('upper', 'side', 'lower')                                  # one sheet's folds at the belt and above the sill
HOOD, FACE, TAIL = S.Planes('hood'), S.Planes('face', 'corner'), S.Planes('tail')
X, Y, Z, BACK = sk.Flat('x'), sk.Flat('y'), sk.Flat('z', far=3.0), sk.Flat('z', -1, far=3.4)
SHUT = Edge(gap=0.0028)                                                    # the truck's joints are wide: 5 to 6 mm
FREE = raw(0.0012, 0.0120, flat=True)                                      # a cut edge of the sheet
# a joint that lies on a fold: both sheets are turned in, dark towards the gap. With floors (SHUT) each sheet's floor would come out through the other sheet
FOLD = raw(0.0010, 0.0100, gap=0.0026, flat=True, dim=True)
REST = K.REST

ARCH_F = [(2.3118, 0.6594), (2.1350, 0.9871), (1.5027, 0.9979), (1.2156, 0.5451), (1.2156, 0.3560)]       # the flares' outer outline (z, y)
ARCH_R = [(-1.1667, 0.3560), (-1.1667, 0.5678), (-1.4777, 1.0298), (-2.1670, 1.0539), (-2.4447, 0.6691)]


def shifted(pts, w):
    """a run of straight lines moved sideways by w to the right of its direction (mitred)"""
    p = np.array(pts, float)
    d = pk.unit(np.diff(p, axis=0))
    n = np.stack([d[:, 1], -d[:, 0]], 1)
    m = np.vstack([n[:1], pk.unit(n[:-1] + n[1:]), n[-1:]])
    k = np.concatenate([[1.0], 1 / (pk.unit(n[:-1] + n[1:]) * n[:-1]).sum(1), [1.0]])
    return p + m * (w * k)[:, None]


def inside(arch, w):
    """an arch's outline moved by w towards the wheel (w < 0: away from it)"""
    a, b = shifted(arch, w), shifted(arch, -w)
    return a if (a[2][1] < b[2][1]) == (w > 0) else b


def straight(pts, step=0.04):
    """a polyline with its corners kept, points at most a step apart"""
    p = np.array(pts, float)
    out = [p[:1]]
    for a, b in zip(p[:-1], p[1:]):
        n = max(1, int(np.ceil(np.linalg.norm(b - a) / step)))
        out.append(a + (b - a) * np.linspace(0, 1, n + 1)[1:, None])
    return np.vstack(out)


def aside(zy, body=SIDE):
    """places of the side view (z, y) on the side"""
    zy = np.asarray(zy, float)
    return body.seen(zy[:, 0], zy[:, 1], 'x', 1)


def lines():
    L = {}
    zs, ze = S.Z_TIP, S.Z_END
    z = lambda a, b, n=40: np.linspace(a, b, n)
    L['belt'] = fold('side', 'upper', -2.980, 2.362)
    L['crease'] = fold('side', 'lower', -2.60, 2.40)
    L['hood_side'] = fold('upper', 'hood', S.Z_BASE, 2.3640)
    L['screen_side'] = fold('upper', 'screen', S.Z_PEAK, S.Z_BASE)
    L['roof_side'] = fold('upper', 'roof', -2.9870, S.Z_PEAK)
    L['front'] = np.array([meet('side', 'corner', y=v) for v in z(0.6380, 1.0545, 12)])
    L['tail_side'] = np.array([meet('side', 'tail', y=v) for v in z(0.6930, 1.3520, 16)])
    a, b, c = S.DOORS
    for k, zz in (('door_a', a), ('door_b', b), ('door_c', c)):
        L[k] = aside(np.stack([np.full(40, zz), z(S.Y_LOW, S.sill(zz))], 1))
    L['sill'] = np.array([S.on_upper(S.sill(v), v) for v in z(ze, zs, 70)])
    L['head'] = np.vstack([[S.on_upper(S.head(v), v) for v in z(ze - 0.0130, S.Z_PEAK, 30)], [S.on_upper(S.head(v), v) for v in z(S.Z_PEAK, zs, 40)[1:]]])
    L['end'] = along(L['sill'][0], L['head'][0], 10)
    L['low'] = aside(np.stack([z(-1.20, 1.25, 60), np.full(60, S.Y_LOW)], 1))
    # the seams across the strip over the windows: at the front from the glass' tip to the roof's edge, at the rear from its upper corner
    L['seam_f'] = along(L['head'][-1], meet('upper', 'hood', z=1.9200), 8)
    L['seam_r'] = along(L['head'][0], meet('upper', 'roof', z=S.Z_END - 0.0500), 8)
    L['arch_f'], L['arch_r'] = (aside(straight(inside(a, 0.0200))) for a in (ARCH_F, ARCH_R))
    # ---- the face and the tail
    f = lambda pts: FACE.seen(*np.array(straight(pts, 0.03)).T, 'z', 1)
    L['face_top'] = f([(0, 0.9440), (0.6600, 0.9440), (1.0140, 1.0100)])
    L['face_low'] = f([(0, 0.6380), (1.0140, 0.6380)])
    h = lambda pts: HOOD.seen(*np.array(straight(pts, 0.03)).T, 'y', 1)
    L['hood_front'] = h([(0, 2.5360), (0.6590, 2.5360), (1.0130, 2.3590)])
    L['hood_rear'] = h([(0, S.Z_BASE + 0.0060), (0.9640, S.Z_BASE + 0.0060)])
    t = lambda pts: TAIL.seen(*np.array(straight(pts, 0.03)).T, 'z', -1)
    L['gate_top'], L['gate_low'] = t([(0, 1.2230), (1.0140, 1.2230)]), t([(0, 0.6930), (1.0140, 0.6930)])
    return L


def cut(P, axis, lo, hi):
    """the part of a line between two values of a coordinate"""
    return K.cut(P, lo, hi, axis)


def rolled(names, z0, z1):
    """rows across a fold: the lines where its roll begins, its middle, its end"""
    a, b = (S.PLANE[k][0] for k in names)
    e = fold(*names, z0, z1, 0.06)
    t = np.array([0, 0, 1.0]) if abs(a[2] * b[2]) < 0.5 else np.array([0, 1.0, 0])
    d = pk.unit(np.cross(a, b)[None])[0]
    half = max(0.0030, S.FOLD * np.tan(0.5 * np.arccos(np.clip(a @ b, -1, 1))))
    u, v = np.cross(d, a), np.cross(b, d)
    u, v = (w if w @ q < 0 else -w for w, q in ((u, b), (v, a)))
    return [pk.snap(SIDE, e + u * half), pk.snap(SIDE, e), pk.snap(SIDE, e + v * half)]


def upright(L, k, down=False):
    """a door's joint as runs that end beside the folds at the belt and at the crease: no triangle of its edge reaches over one"""
    P, z = L[k][np.argsort(L[k][:, 1])], float(L[k][0, 2])
    y = [P[0, 1], *(f + d for f in (S.crease(z), S.belt(z)) for d in (-0.0040, 0.0040)), P[-1, 1]]
    at = lambda q: np.array([np.interp(q, P[:, 1], P[:, i]) for i in range(3)])
    r = [(np.vstack([at(a), P[(P[:, 1] > a + 0.002) & (P[:, 1] < b - 0.002)], at(b)]), SHUT) for a, b in zip(y[:-1], y[1:]) if b - a > 0.002]
    return r[::-1] if down else r


def tip(L, k, w=0.0120):
    """a short joint that ends at a fold: its last centimetre has no floor (it would lie on the sheet beyond the fold)"""
    P = L[k][np.argsort(L[k][:, 1])]
    d = np.linalg.norm(P - P[-1], axis=1)
    m = P[-1] + (P[0] - P[-1]) * w / d[0]
    return (np.vstack([P[d > w + 0.002], m]), SHUT), (np.vstack([m, P[(d < w - 0.002)]]), FOLD)


def sheet(body, chart, *runs, creases=(), h=0.16):
    return pk.panel(body, chart, mk.ring(*runs, reach=0.09), creases=creases, h=h, tol=0.0004, bend=4.0, turn=40, lmax=0.10)


def folds(z0, z1, *low):
    """the rows of a side panel's folds: at the belt between two places along the car, at the soft crease above the sill between others"""
    return [rolled(('side', 'upper'), z0, z1), *(rolled(('side', 'lower'), *r) for r in low)]


def beside(arch, z0, z1):
    """two rows on the sheet along a flare, 4 and 30 mm outside it: the shade it throws ends within them, not at the far side of a large triangle"""
    rows = []
    for g in (0.0040, 0.0300):
        q = straight(inside(arch, -g), 0.05)
        rows.append([aside(q[(q[:, 0] > z0) & (q[:, 0] < z1) & (q[:, 1] > S.Y_LOW + 0.012)])])
    return rows


def fender(L):
    a = S.DOORS[0]
    arch = L['arch_f'][L['arch_f'][:, 1] > S.Y_LOW]
    return sheet(SIDE, X, (cut(L['hood_side'], 2, 1.9200, 2.3650), FOLD), (L['front'], FOLD), (aside([(2.3980, 0.6380), (2.2900, 0.6380)]), FREE), (arch, REST),
                 (aside([(1.1960, S.Y_LOW), (a, S.Y_LOW)]), FREE), *upright(L, 'door_a'), (L['sill'][L['sill'][:, 2] > a - 0.02], REST), *tip(L, 'seam_f'), creases=folds(a + 0.004, 2.352) + beside(ARCH_F, a + 0.012, 2.30))


def cantrail(L):
    edge = np.vstack([cut(L['roof_side'], 2, S.Z_END - 0.0500, 9), L['screen_side'][1:], cut(L['hood_side'], 2, -9, 1.9200)[1:]])
    return sheet(SIDE, X, (L['head'], REST), (L['seam_r'], SHUT), (edge, FREE), *tip(L, 'seam_f')[::-1], h=0.10)


def door_front(L):
    b, a = S.DOORS[1], S.DOORS[0]
    return sheet(SIDE, X, *upright(L, 'door_a'), (cut(L['sill'], 2, b, a), REST), *upright(L, 'door_b', True), (cut(L['low'], 2, b, a), FREE), creases=folds(b + 0.004, a - 0.004, (b + 0.004, a - 0.004)))


def door_rear(L):
    c, b = S.DOORS[2], S.DOORS[1]
    return sheet(SIDE, X, *upright(L, 'door_b'), (L['sill'][L['sill'][:, 2] < b], REST), *upright(L, 'door_c', True), (cut(L['low'], 2, c, b), FREE), creases=folds(c + 0.004, b - 0.004, (c + 0.004, b - 0.004)))


def quarter(L):
    c = S.DOORS[2]
    arch = L['arch_r'][L['arch_r'][:, 1] > S.Y_LOW]
    low = aside([(-2.4300, 0.6780), (-2.9300, 0.6930)])
    return sheet(SIDE, X, *upright(L, 'door_c'), (L['end'], REST), (L['seam_r'], SHUT), (cut(L['roof_side'], 2, -9, S.Z_END - 0.0500), FREE), (L['tail_side'], FOLD), (low, FREE), (arch, REST),
                 (aside([(-1.1480, S.Y_LOW), (c, S.Y_LOW)]), FREE), creases=folds(-2.90, c - 0.004, (-1.135, c - 0.004)) + beside(ARCH_R, -2.44, c - 0.012))


def hood(L):
    mid = HOOD.seen(np.zeros(12), np.linspace(S.Z_BASE + 0.0060, 2.5360, 12), 'y', 1)
    return sheet(HOOD, Y, (mid, CUT), (L['hood_front'], FREE), (L['hood_side'], FOLD), (L['hood_rear'], FREE))


def face(L):
    mid = FACE.seen(np.zeros(8), np.linspace(0.6380, 0.9440, 8), 'z', 1)
    half = S.FOLD * np.tan(0.5 * np.arccos(S.PLANE['face'][0] @ S.PLANE['corner'][0]))
    e = np.array([meet('face', 'corner', y=v) for v in np.linspace(0.6400, 0.9430, 10)])
    rows = [pk.snap(FACE, e + [s * half, 0, 0]) for s in (-1, 0, 1)]
    return sheet(FACE, Z, (mid, CUT), (L['face_top'], FREE), (L['front'], FOLD), (L['face_low'], FREE), creases=[rows])


def gate(L):
    mid = TAIL.seen(np.zeros(8), np.linspace(0.6930, 1.2230, 8), 'z', -1)
    return sheet(TAIL, BACK, (mid, CUT), (L['gate_top'], FREE), (cut(L['tail_side'], 1, 0.6930, 1.2230), FOLD), (L['gate_low'], FREE))


def skin_of(f):
    return lambda soup, L: K.skinned(soup, f(L), f.__name__)


PARTS = {f.__name__: skin_of(f) for f in (fender, cantrail, door_front, door_rear, quarter, hood, face, gate)}
