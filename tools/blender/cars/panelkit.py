"""
Panels cut out of a body given as a formula (surfkit.Body), and the plain solids that go with them (Blender side).

  * `panel()`: a panel is an outline on the body: a mesh as fine as the shape asks (error of the surface and of its
    normal, creases as edges), the outline moved in by half the gap, a flange and a floor in the gap.
    Every vertex carries the body's own normal, so a highlight does not know about the triangles.
  * the seam: a panel's UV is (how much sky the vertex sees, distance from the gap's middle). One small texture
    (`panel_seams`) turns them into the shade of the car's own shape on the paint and the dark line of the gap; being
    a texture the line stays closed at any distance, where 4 mm of geometry break into dots.
  * thin shapes: at 5 m a pixel is 5 mm wide and shows what its middle hits. So nothing thinner than that has a normal
    of its own: the gaps, rolled edges, low plates and beads take the normal of the large face beside them (`Edge`).
  * `Soup`: all parts as plain arrays with their own normals, per moving node and material; `emit()` makes Blender
    objects of them (plain materials go into the car's atlas, car_common.Atlas).
  * `sweep`, `lathe`, `loft`, `slab`, `bevel_box` ...: seals, rims, bowls, arms. `facet()` gives a raw mesh area-weighted
    normals, broken over an angle.

Frame: the game's car frame (x = the car's left, y up, z forward).
"""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
from mathutils.kdtree import KDTree

import surfkit as sk

# The seam's texture lies across a whole gap: dark in the middle, a soft shade on the panels' edges either side, SEAM out over
# the panel it belongs to and HOLD over the one opposite. A panel runs flat to its edge, HALF from the middle; the gap's flange
# and floor carry the same coordinate on between HALF and −HALF at the panel's own pace, with the panel's own normal. So a
# pixel shows the same whether its middle hits panel, flange or floor, and from afar the texture's smaller levels draw a gap
# thinner than a pixel as an even, faint line instead of a row of dashes. Only the flange's upper end is as light as the panel
# (LIT): along a panel seen flat, a boot lid's side from behind, a pixel's middle meets that end now and then and nothing else
# of the gap, and a dark one made a string of beads there.
SEAM, HOLD, HALF, LIT = 0.020, 0.012, 0.0021, 0.008
IN_GAP = HALF - 0.0001                        # the coordinate of what lies in a gap begins a hair below the panel's edge (`shade_paint` tells them by it)


def seam_v(d):
    """the distance from the middle of a gap (negative: down into it) → the seam texture's v"""
    return np.clip((np.asarray(d, float) + HOLD) / (SEAM + HOLD), 0.0, 1.0)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-15)


def dot(a, b):
    return (a * b).sum(-1)


# ---------------------------------------------------------------------------------------------------- outlines on a body

class Edge:
    """
    How a panel ends along a line.
    `seam` (a shut line): the panel runs flat to `gap`, half the gap's width, from the line, goes down by `depth` and closes the
    gap with a floor; all of it has the panel's normal and the seam texture's coordinate (SEAM, above).
    Otherwise an edge that shows (an arch, the rim of an opening, a hem): rolled over with radius r in `seg` steps, then a
    flange `depth` deep along `to` (default: straight into the body). A roll of a few millimetres is thinner than a pixel, and
    normals that turn over it sparkle: it has the panel's normal, the flange its own; `flat`: the panel's normal throughout
    (for flanges of less than 5 mm and for hems, whose underside would mirror a bright road as a row of dots).
    `dim`: such an edge beside another panel's (a bonnet's rounded front over the bumper): roll and flange grow dark towards
    the gap by the seam texture, as a groove between two rounded edges does.
    """

    def __init__(self, gap=0.0021, r=0.0, depth=0.004, seg=2, seam=True, to=None, flat=False, dim=False):
        self.gap, self.r, self.depth, self.seam, self.to, self.flat, self.dim = gap, 0.0 if seam else r, depth, seam, to, flat, dim
        self.seg = 0 if self.r <= 0 else 1 if flat else seg


def raw(r=0.0, depth=0.0, gap=0.0, **k):
    """the edge of a hole, a pane or a plate that ends as it is (r: rolled over)"""
    return Edge(gap, r, depth, seam=False, **k)


GAP = Edge()
CUT = None                  # the plane of symmetry, or an edge that lies under something


def on(body, pts, axis='x', side=1, step=0.004, smooth=True, far=2.6, near=0.0):
    """a line drawn in a view (points), laid on the body: a C2 curve through the points (or straight runs)"""
    P = sk.through(pts, step=step) if smooth and len(pts) > 2 else sk.resample(pts, step)
    return body.seen(P[:, 0], P[:, 1], axis, side, far=far, near=near)


def snap(body, P, N=None, n=4):
    """points moved onto the body along N (default: its gradient)"""
    P = np.array(P, float)
    for _ in range(n):
        d = body.normal(P) if N is None else N
        h = 1e-4
        f = body(P)
        g = (body(P + d * h) - body(P - d * h)) / (2 * h)
        P = P - d * (f / np.where(np.abs(g) > 0.05, g, 1.0))[..., None]
    return P


def thin(P, N, tol=0.00012, lmax=0.030, turn=11.0, nturn=8.0):
    """indices of as few points of a dense line as keep its shape and the turning of the surface under it"""
    n = len(P)
    ct, cn = math.cos(math.radians(turn)), math.cos(math.radians(nturn))
    seg = unit(np.diff(P, axis=0))
    out, a = [0], 0
    while a < n - 1:
        b = a + 1
        while b + 1 < n:
            c = b + 1
            if np.linalg.norm(P[c] - P[a]) > lmax or seg[a] @ seg[c - 1] < ct or N[a] @ N[c] < cn:
                break
            d = P[c] - P[a]
            L = np.linalg.norm(d)
            w = P[a + 1:c] - P[a]
            if L < 1e-9 or np.linalg.norm(w - np.outer(w @ d / (L * L), d), axis=1).max() > tol:
                break
            b = c
        out.append(b)
        a = b
    return out


def outline(body, loop, dense=0.002, lmax=0.030, snapped=True, turn=11.0, nturn=8.0):
    """a closed loop [(points, Edge | CUT), …] → its vertices and the Edge of every side i → i+1"""
    G, E = [], []
    for pts, e in loop:
        P = sk.resample(np.asarray(pts, float), min(dense, max(sk.poly_length(pts) / 3, 1e-4)))
        if snapped:
            Q = snap(body, P)
            ok = np.linalg.norm(Q - P, axis=1) < 0.03
            P = np.where(ok[:, None], Q, P)
        idx = thin(P, body.normal(P), lmax=lmax, turn=turn, nturn=nturn)
        G.append(P[idx[:-1]])
        E += [e] * (len(idx) - 1)
    return np.concatenate(G), E


def area2(Q):
    a, b = Q, np.roll(Q, -1, 0)
    return 0.5 * float((a[:, 0] * b[:, 1] - b[:, 0] * a[:, 1]).sum())


def mitre(n1, n2, o1, o2):
    """the shift that moves a corner in by o1 from one side and o2 from the other (n1, n2: their inward directions)"""
    c = np.clip(dot(n1, n2), -0.7, 1.0)
    flat = c > 0.9995
    d = np.where(flat, 1.0, 1 - c * c)
    a = np.where(flat, 0.5 * o1, (o1 - c * o2) / d)
    b = np.where(flat, 0.5 * o2, (o2 - c * o1) / d)
    return a[:, None] * n1 + b[:, None] * n2


# ---------------------------------------------------------------------------------------------------- the mesh of a panel

def chart_points(body, chart, Q, guess=None):
    """the body over chart coordinates; `guess`: points near the answer (else the first crossing from outside / inside)"""
    O, D = chart.rays(Q)
    P = np.full(O.shape, np.nan)
    if guess is not None:
        t0 = dot(guess - O, D)
        t = t0.copy()
        for _ in range(5):
            f = body(O + D * t[:, None])
            g = (body(O + D * (t + 1e-4)[:, None]) - body(O + D * (t - 1e-4)[:, None])) / 2e-4
            t = t - np.clip(f / np.where(np.abs(g) > 0.08, g, 1.0), -0.02, 0.02)
        good = (np.abs(body(O + D * t[:, None])) < 2e-6) & (np.abs(t - t0) < 0.04)
        P[good] = (O + D * t[:, None])[good]
    bad = np.isnan(P[:, 0])
    if bad.any():
        P[bad] = body.shoot(O[bad], D[bad], 0.0, chart.reach, steps=64)
    return P


def beside(body, chart, line, offs):
    """
    Rows along a fold for `panel`'s creases: a line on the body and the same line moved sideways in the chart by `offs`
    (the chart's metres). For folds one flank of which the front, side or top view sees edge-on.
    """
    line = line[~np.isnan(line).any(1)]
    Q = chart.uv(line)
    t = np.gradient(Q, axis=0)
    n = np.stack([-t[:, 1], t[:, 0]], 1) / np.maximum(np.linalg.norm(t, axis=1), 1e-12)[:, None]
    return [chart_points(body, chart, Q + n * o, line) if abs(o) < 0.004 else chart_points(body, chart, Q + n * o) for o in offs]


def triangulate(Q, C, inside):
    """constrained Delaunay: points, constraint pairs, a test for the triangles' middles → (points, their inputs, triangles)"""
    vs, _, fs, ov, _, _ = delaunay_2d_cdt([Vector((float(a), float(b))) for a, b in Q], [(int(a), int(b)) for a, b in C], [], 0, 1e-6, True)
    V = np.array([(v.x, v.y) for v in vs])
    T = np.array(fs, int).reshape(-1, 3)
    src = np.array([o[0] if len(o) else -1 for o in ov], int)
    A = V[T]
    ar = (A[:, 1, 0] - A[:, 0, 0]) * (A[:, 2, 1] - A[:, 0, 1]) - (A[:, 2, 0] - A[:, 0, 0]) * (A[:, 1, 1] - A[:, 0, 1])
    T = np.where((ar < 0)[:, None], T[:, ::-1], T)[np.abs(ar) > 1e-12]
    keep = inside(V[T].mean(1))
    return V, src, T[keep]


def edges_of(T):
    e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
    return np.unique(e, axis=0)


class Panel:
    """P, N, T, d (distance from the gap's middle, SEAM = clear of it, `seam_v`); `rings`: the outlines after their rolls"""


FINENESS = dict(tol=0.00070, bend=1.5, turn=24.0, lmax=0.042)            # what `panel` uses where the call does not say


def panel(body, chart, outer, holes=(), creases=(), h=0.075, tol=None, bend=None, turn=None, lmin=0.0065, rounds=7, lmax=None, limit=16000):
    """
    One panel of the body. outer / holes: loops [(points on the body, Edge | CUT), …]; creases: [(line on the body,
    (offsets at which more rows run beside it))]; h: the coarsest mesh, refined where the surface leaves the triangles by
    more than `tol`, the normal by more than `bend`° or turns by more than `turn`° along an edge. A crease may also be a list
    of lines with equal counts of points (rows across a sharp fold): they get their vertices at the same stations.
    """
    tol, bend, turn, lmax = (FINENESS[k] if v is None else v for k, v in (('tol', tol), ('bend', bend), ('turn', turn), ('lmax', lmax)))
    loops = []
    for k, loop in enumerate([outer, *holes]):
        G, E = outline(body, loop, lmax=lmax)
        if area2(chart.uv(G)) * (1 if k == 0 else -1) < 0:
            G, E = G[::-1].copy(), [E[(len(E) - 2 - j) % len(E)] for j in range(len(E))]
        loops.append((G, E))
    # does the chart see the body from outside or from inside?
    q = chart.uv(loops[0][0])
    m = q.mean(0) * 0.02 + q[:3] * 0.98
    A, B, C_ = (chart_points(body, chart, m + np.array(o), loops[0][0][:3]) for o in ((0, 0), (1e-3, 0), (0, 1e-3)))
    hand = np.sign(np.nansum(dot(np.cross(B - A, C_ - A), body.normal(A))))
    Q, P, C, rows, strips = [], [], [], [], []
    base = 0
    for G, E in loops:
        N = body.normal(G)
        on_ = np.array([e is not None for e in E])
        val = lambda name: np.array([getattr(e, name) if e is not None else 0.0 for e in E], float)
        t = np.roll(G, -1, 0) - G
        t = unit(t)
        n2 = unit(hand * np.cross(N, t))
        n1 = unit(hand * np.cross(N, np.roll(t, 1, 0)))
        off = val('gap') + val('r')
        prev = lambda a: np.roll(a, 1, 0)
        R0 = snap(body, G + mitre(n1, n2, prev(off), off), N)
        D = mitre(n1, n2, prev(val('r')), val('r'))
        strips.append((G, E, N, R0, D, n1, n2))
        n = len(G)
        idx = np.arange(base, base + n)
        Q.append(chart.uv(R0)); P.append(R0); C.append(np.stack([idx, np.roll(idx, -1)], 1))
        rows.append(chart.uv(R0))
        base += n
    bound = base                                                        # vertices of the outlines come first
    outerQ, holesQ = rows[0], rows[1:]
    segA = np.concatenate([p for p in P])
    segB = np.concatenate([np.roll(p, -1, 0) for p in P])
    seamed = np.concatenate([[e is not None and e.seam for e in s[1]] for s in strips]).astype(bool)

    def inside(X):
        ok = sk.inside(outerQ, X)
        for hq in holesQ:
            ok &= ~sk.inside(hq, X)
        return ok

    def take(X, Pt, need):
        """interior points clear of every outline by `need`"""
        ok = inside(X)
        ok[ok] &= sk.to_segments(Pt[ok], segA, segB) > need
        return ok

    def line(Pt, need, closed=False):
        nonlocal base
        X = chart.uv(Pt)
        ok = take(X, Pt, need)
        no = np.cumsum(ok) - 1 + base
        pair = np.stack([np.arange(len(Pt)), np.roll(np.arange(len(Pt)), -1)], 1)
        if not closed:
            pair = pair[:-1]
        good = ok[pair[:, 0]] & ok[pair[:, 1]]
        Q.append(X[ok]); P.append(Pt[ok]); C.append(no[pair[good]])
        base += int(ok.sum())

    # the row where the seam's texture ends
    for G, E, N, R0, D, n1, n2 in strips:
        o = np.array([SEAM - HALF if e is not None and e.seam else 0.0 for e in E])
        if not o.any():
            continue
        w = (np.roll(o, 1) > 0) & (o > 0)
        R1 = snap(body, R0 + mitre(n1, n2, np.roll(o, 1), o), N)
        R1[~w] = np.nan
        X = np.nan_to_num(chart.uv(R1), nan=1e3)
        ok = w.copy()
        ok[w] = take(X[w], R1[w], SEAM * 0.72)
        no = np.cumsum(ok) - 1 + base
        i = np.arange(len(G)); j = np.roll(i, -1)
        good = ok & ok[j]
        Q.append(X[ok]); P.append(R1[ok]); C.append(np.stack([no[i[good]], no[j[good]]], 1))
        base += int(ok.sum())
    for item in creases:
        if isinstance(item, list):
            rows_ = [np.asarray(l, float) for l in item]
            ok = ~np.any([np.isnan(l).any(1) for l in rows_], 0)
            rows_ = [snap(body, l[ok]) for l in rows_]
            m = rows_[len(rows_) // 2]
            i = thin(m, body.normal(m), tol=0.0002, lmax=0.045, turn=9, nturn=9)
            for l in rows_:
                line(l[i], 0.0035)
            continue
        L, offs = item if isinstance(item, tuple) else (item, (0.0,))
        L = sk.resample(L, 0.004)
        L = L[~np.isnan(L).any(1)]
        if len(L) < 2:
            continue
        L = snap(body, L)
        L = L[thin(L, body.normal(L), tol=0.0002, lmax=0.045, turn=9, nturn=9)]
        nn = body.normal(L)
        tt = np.gradient(L, axis=0)
        side_ = unit(np.cross(nn, tt))
        for o in offs:
            line(snap(body, L + side_ * o, nn) if o else L, 0.0035)
    lo, hi = outerQ.min(0), outerQ.max(0)
    v = np.arange(lo[1] + h * 0.4, hi[1], h * 0.866)
    X = np.concatenate([np.stack([np.arange(lo[0] + h * (0.3 + 0.5 * (i % 2)), hi[0], h), np.full(len(np.arange(lo[0] + h * (0.3 + 0.5 * (i % 2)), hi[0], h)), b)], 1)
                        for i, b in enumerate(v)] or [np.zeros((0, 2))])
    if len(X):
        X = X[inside(X)]
    if len(X):
        Pt = chart_points(body, chart, X)
        good = ~np.isnan(Pt).any(1)
        X, Pt = X[good], Pt[good]
        have = np.concatenate(P)
        far = sk.to_segments(Pt, segA, segB) > max(0.45 * h, SEAM * 1.25)
        if far.any():
            near = np.min(np.linalg.norm(Pt[far][:, None] - have[None], axis=2), axis=1) if len(have) * far.sum() < 4e7 else np.full(far.sum(), 1.0)
            far[np.nonzero(far)[0][near < 0.35 * h]] = False
        Q.append(X[far]); P.append(Pt[far]); base += int(far.sum())
    Q, P, C = np.concatenate(Q), np.concatenate(P), np.concatenate(C)
    cb, ct, l2 = math.cos(math.radians(bend)), math.cos(math.radians(turn)), lmin
    tested = {}
    for it in range(rounds + 1):
        V, src, T = triangulate(Q, C, inside)
        Pv = np.where((src >= 0)[:, None], P[np.maximum(src, 0)], np.nan)
        new = np.isnan(Pv[:, 0])
        if new.any():
            Pv[new] = chart_points(body, chart, V[new])
        Nv = body.normal(Pv)
        if it == rounds or len(Q) > limit:
            break
        e = edges_of(T)
        a, b = e[:, 0], e[:, 1]
        L = np.linalg.norm(Pv[a] - Pv[b], axis=1)
        sa, sb = src[a], src[b]
        rim = (sa >= 0) & (sb >= 0) & (sa < bound) & (sb < bound)
        cand = np.nonzero((L > 2 * l2) & ~rim)[0]
        key = [(int(min(x, y)), int(max(x, y))) for x, y in zip(sa[cand], sb[cand])]
        cand = np.array([c for c, k in zip(cand, key) if k not in tested or k[0] < 0], int)
        ears = np.zeros((0, 2))
        if it < 5 and len(segA[seamed]):
            # a triangle whose three corners all lie on outlines would be as dark as the gap all over (where two shut lines
            # meet, across a narrow pillar): it gets a point of its own in the middle
            s3 = src[T]
            t3 = T[((s3 >= 0) & (s3 < bound)).all(1)]
            if len(t3):
                m3 = V[t3].mean(1)
                p3 = Pv[t3].mean(1)
                far3 = sk.to_segments(p3, segA[seamed], segB[seamed]) > 0.0035
                ears = m3[far3]
        if len(ears):
            Pe = chart_points(body, chart, ears)
            good = ~np.isnan(Pe).any(1)
            Q = np.concatenate([Q, ears[good]]); P = np.concatenate([P, Pe[good]])
        if not len(cand):
            if len(ears):
                continue
            break
        a, b = a[cand], b[cand]
        qm = (V[a] + V[b]) / 2
        pm = (Pv[a] + Pv[b]) / 2
        Pm = chart_points(body, chart, qm, pm)
        Nm = body.normal(Pm)
        off = np.abs(dot(Pm - pm, Nm))
        na = unit(Nv[a] + Nv[b])
        split = (off > tol) | (dot(Nm, na) < cb) | (dot(Nv[a], Nv[b]) < ct)
        split &= ~np.isnan(Pm).any(1)
        for x, y, s in zip(src[a], src[b], split):
            if not s:
                tested[(int(min(x, y)), int(max(x, y)))] = True
        if not split.any():
            if len(ears):
                continue
            break
        Q = np.concatenate([Q, qm[split]]); P = np.concatenate([P, Pm[split]])
    lost = np.isnan(Pv).any(1)
    if lost.any():                                                          # no ray met the body there (its sheet ends): the point lies between its neighbours
        e = edges_of(T)
        e = np.concatenate([e[:, :2], e[:, 1::-1]])
        for _ in range(4):
            k = e[lost[e[:, 0]] & ~lost[e[:, 1]]]
            if not len(k):
                break
            n = np.bincount(k[:, 0], minlength=len(Pv))
            Pv, Nv = (np.where((n > 0)[:, None], np.stack([np.bincount(k[:, 0], X[k[:, 1], c], len(Pv)) for c in range(3)], 1) / np.maximum(n, 1)[:, None], X) for X in (Pv, Nv))
            Nv = np.where((n > 0)[:, None], unit(Nv), Nv)
            lost &= n == 0
    out = Panel()
    used = np.unique(T)
    no = np.full(len(V), -1); no[used] = np.arange(len(used))
    out.P, out.N, out.T = Pv[used], Nv[used], no[T]
    out.hand = hand
    sA, sB = segA[seamed], segB[seamed]
    out.d = np.minimum(sk.to_segments(out.P, sA, sB) + HALF, SEAM) if len(sA) else np.full(len(out.P), SEAM)
    fit_normals(body, out)
    # (the outlines' vertices came first: the rolls start with the very normals the panel ends with)
    first = np.full(bound, -1)
    s_ = src[used]
    first[s_[(s_ >= 0) & (s_ < bound)]] = np.nonzero((s_ >= 0) & (s_ < bound))[0]
    if hand < 0:
        out.T = out.T[:, ::-1]
    # the edges
    out.rings = []
    parts = [(out.P, out.N, out.T, out.d)]
    begin = 0
    for G, E, N, R0, D, n1, n2 in strips:
        n = len(G)
        i = first[begin:begin + n]
        begin += n
        N0 = np.where((i >= 0)[:, None], out.N[i], body.normal(R0))
        d0 = np.where(i >= 0, out.d[i], SEAM)
        own = lambda name, sel: (lambda v: np.maximum(v, np.roll(v, 1)))(np.array([getattr(e, name) if q else 0.0 for e, q in zip(E, sel)], float))
        seams = np.array([e is not None and e.seam for e in E])
        free = np.array([e is not None and not e.seam for e in E])
        wide = mitre(n1, n2, np.ones(n), np.ones(n))                            # one metre in from both sides of every corner
        I = unit(wide)

        def strip(sel, p0, p1, m0, m1, s0, s1):
            """quads between two rows of points along the chosen sides; m0, m1: (normals at a side's start, at its end)"""
            k = np.nonzero(sel)[0]
            if not len(k):
                return
            j, q = (k + 1) % n, len(k)
            pp = np.concatenate([p0[k], p1[k], p1[j], p0[j]])
            nn = np.concatenate([m0[0][k], m1[0][k], m1[1][j], m0[1][j]])
            ss = np.concatenate([s0[k], s1[k], s1[j], s0[j]])
            c = np.arange(q)
            t = np.concatenate([np.stack([c, c + q, c + 2 * q], 1), np.stack([c, c + 2 * q, c + 3 * q], 1)])
            if hand < 0:
                t = t[:, ::-1]
            t = t[np.linalg.norm(np.cross(pp[t[:, 1]] - pp[t[:, 0]], pp[t[:, 2]] - pp[t[:, 0]]), axis=1) > 1e-12]
            if len(t):
                parts.append((pp, nn, t, ss))

        # shut lines: down, and across the gap to just under the panel opposite
        if seams.any():
            dp, gp = own('depth', seams), own('gap', seams)
            down = R0 - N * dp[:, None]
            m = (N0, N0)
            top = np.full(n, IN_GAP)
            strip(seams, R0, down, m, m, np.full(n, LIT), np.maximum(HALF - dp, -IN_GAP))
            strip(seams & (np.array([e.gap if e is not None else 0.0 for e in E]) > 0), down, down - wide * (2 * gp + 0.0004)[:, None], m, m, top, np.full(n, -IN_GAP))
        # edges that show: the roll, then the flange; corners keep a normal for each side
        end = R0 - D - N * own('r', free)[:, None]
        far = end
        if free.any():
            r, dp = own('r', free), own('depth', free)
            to = np.stack([(-m if e is None or e.to is None else unit(np.array(e.to, float))) for e, m in zip(E, N)])
            soft = (dot(n1, n2) > 0.8)[:, None]
            out_ = lambda m: unit(-m + to * dot(m, to)[:, None])
            side = (out_(np.where(soft, I, n2)), out_(np.where(soft, I, n1)))
            face = (N0, N0)
            seg = max(e.seg for e, q in zip(E, free) if q)
            level = np.array([bool(e is not None and e.flat) for e in E])
            dim = np.array([bool(e is not None and e.dim) for e in E])
            fade = lambda f: np.where(dim, f, d0)
            row = [R0 - D * math.sin(a) - N * (r * (1 - math.cos(a)))[:, None] for a in np.linspace(0, math.pi / 2, seg + 1)] if seg else [R0]
            for k in range(seg):
                strip(free, row[k], row[k + 1], face, face, *(fade(LIT + (HALF - LIT) * q / seg) for q in (k, k + 1)))
            far = end + to * dp[:, None]
            strip(free & ~level, end, far, side, side, fade(IN_GAP), fade(-IN_GAP))
            strip(free & level, end, far, face, face, fade(IN_GAP), fade(-IN_GAP))
        out.rings.append(dict(P=end, end=far, I=I, N=N, G=G, E=E))
    P_, N_, T_, d_ = [], [], [], []
    b = 0
    for p, n, t, s in parts:
        u = np.unique(t)
        no = np.full(len(p), -1); no[u] = np.arange(len(u))
        P_.append(p[u]); N_.append(n[u]); T_.append(no[t] + b); d_.append(s[u]); b += len(u)
    out.P, out.N, out.T, out.d = np.concatenate(P_), np.concatenate(N_), np.concatenate(T_), np.concatenate(d_)
    return out


AT = np.array([(1 / 3, 1 / 3, 1 / 3), (0.80, 0.10, 0.10), (0.10, 0.80, 0.10), (0.10, 0.10, 0.80), (0.46, 0.46, 0.08), (0.46, 0.08, 0.46), (0.08, 0.46, 0.46)])


def fit_normals(body, p, rounds=5):
    """
    A panel's normals moved until what the triangles interpolate follows the body's own normals (sampled at seven points of
    each). Taken at the vertices alone, a crease that passes a hair beside them gave its highlight the edge of a saw.
    On the plane of symmetry a normal stays in it. `p.off`: the angle left between the two at the samples (degrees).
    """
    if not len(p.T):
        return
    A, N = p.P[p.T], p.N.copy()
    area = np.linalg.norm(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]), axis=1)
    X = np.einsum('qk,tkj->tqj', AT, A)
    want = body.normal(X.reshape(-1, 3)).reshape(X.shape)
    w = area[:, None, None] * AT[None]                                       # triangle, sample, corner
    i = np.broadcast_to(p.T[:, None, :], w.shape).ravel()
    total = np.maximum(np.bincount(i, w.ravel(), len(N)), 1e-12)
    middle = np.abs(p.P[:, 0]) < 1e-6
    for _ in range(rounds + 1):
        got = unit(np.einsum('qk,tkj->tqj', AT, N[p.T]))
        left = want - got
        if _ == rounds:
            break
        step = np.stack([np.bincount(i, (w * left[:, :, None, j]).ravel(), len(N)) for j in range(3)], 1) / total[:, None]
        N = N + step
        N[middle, 0] = 0.0
        N = unit(N)
    p.N = N
    p.off = np.degrees(np.arccos(np.clip(dot(want, got), -1, 1)))
    a = np.repeat(area[:, None], len(AT), 1).ravel()
    p.over = float(a[(p.off > 2.0).ravel()].sum() / a.sum())                    # the share of the area that is more than 2° off


# ---------------------------------------------------------------------------------------------------- normals of a raw mesh

def facet(P, T, deg=35.0, flip=False, uv=None):
    """
    Area- and angle-weighted normals over a raw mesh, split where faces meet at more than `deg` → (P, N, T); with `uv`
    (per corner: triangles × 3 × 2) → (P, N, T, uv)
    """
    P, T = np.asarray(P, float), np.asarray(T, int)
    if flip:
        T = T[:, ::-1]
        uv = None if uv is None else np.asarray(uv)[:, ::-1]
    # one vertex per place
    key = np.round(P / 1e-6).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    W = inv.ravel()[T]
    ok = (W[:, 0] != W[:, 1]) & (W[:, 1] != W[:, 2]) & (W[:, 2] != W[:, 0])
    W = W[ok]
    X = P[first]
    A = X[W]
    n = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0])
    ar = np.linalg.norm(n, axis=1)
    fine = ar > 1e-14
    W, A, n, ar = W[fine], A[fine], n[fine], ar[fine]
    n = n / ar[:, None]
    ang = np.empty((len(W), 3))
    for k in range(3):
        u, v = unit(A[:, (k + 1) % 3] - A[:, k]), unit(A[:, (k + 2) % 3] - A[:, k])
        ang[:, k] = np.arccos(np.clip(dot(u, v), -1, 1))
    corner_v = W.ravel()
    corner_f = np.repeat(np.arange(len(W)), 3)
    w = (ang * ar[:, None]).ravel()
    order = np.argsort(corner_v, kind='stable')
    cv, cf, cw = corner_v[order], corner_f[order], w[order]
    start = np.concatenate([[0], np.nonzero(np.diff(cv))[0] + 1, [len(cv)]])
    size = np.diff(start)
    out = np.empty((len(cv), 3))
    c = math.cos(math.radians(deg))
    for s in np.unique(size):                               # all vertices with s corners at once
        g = start[:-1][size == s]
        for part in np.array_split(g, max(1, len(g) * s * s // 2000000 + 1)):
            ix = part[:, None] + np.arange(s)[None]
            fn, ww = n[cf[ix]], cw[ix]
            m = (np.einsum('aik,ajk->aij', fn, fn) > c) * ww[:, None, :]
            out[ix] = np.einsum('aij,ajk->aik', m, fn)
    out = unit(out)
    N = np.empty_like(out)
    N[order] = out
    kk = [corner_v[:, None], np.round(N * 4096).astype(np.int64)]
    if uv is not None:
        U = np.asarray(uv, float)[ok][fine].reshape(-1, 2)
        kk.append(np.round(U * 65536).astype(np.int64))
    _, f2, inv2 = np.unique(np.concatenate(kk, 1), axis=0, return_index=True, return_inverse=True)
    res = X[corner_v[f2]], N[f2], inv2.ravel().reshape(-1, 3)
    return res if uv is None else (*res, U[f2])


# ---------------------------------------------------------------------------------------------------- solids

def grid_tris(rows, cols, closed_r=False, closed_c=False):
    """triangles of a rows × cols grid of vertices (row-major); (row, col) → right-handed with rows × cols"""
    r = np.arange(rows if closed_r else rows - 1)
    c = np.arange(cols if closed_c else cols - 1)
    R, C = np.meshgrid(r, c, indexing='ij')
    a = R * cols + C
    b = ((R + 1) % rows) * cols + C
    d = R * cols + (C + 1) % cols
    e = ((R + 1) % rows) * cols + (C + 1) % cols
    return np.concatenate([np.stack([a, b, e], -1).reshape(-1, 3), np.stack([a, e, d], -1).reshape(-1, 3)])


def frames(path, up, closed=False):
    """(tangent, side, up) along a path: `up` one vector, one per point"""
    P = np.asarray(path, float)
    if closed:
        t = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    else:
        t = np.gradient(P, axis=0)
    t = unit(t)
    u = np.broadcast_to(np.asarray(up, float), P.shape)
    s = unit(np.cross(u, t))
    return t, s, np.cross(t, s)


def sweep(path, up, profile, closed=False, closed_profile=True, caps=True, scale=None, deg=40.0):
    """a profile [(side, up), …] (counter-clockwise seen from the end of the path) along a path"""
    P = np.asarray(path, float)
    t, s, u = frames(P, up, closed)
    pr = np.asarray(profile, float)
    k = np.ones(len(P)) if scale is None else np.asarray(scale, float)
    V = P[:, None] + (s[:, None] * pr[None, :, :1] + u[:, None] * pr[None, :, 1:2]) * k[:, None, None]
    n, m = V.shape[:2]
    T = grid_tris(n, m, closed, closed_profile)[:, ::-1]
    V = V.reshape(-1, 3)
    if caps and not closed and closed_profile:
        fan = np.array([(0, i + 1, i + 2) for i in range(m - 2)], int).reshape(-1, 3)
        T = np.concatenate([T, fan[:, ::-1], fan + (n - 1) * m])
    return facet(V, T, deg)


def circle(r, n, r2=None, a0=0.0):
    a = a0 + np.arange(n) * 2 * math.pi / n
    return np.stack([np.cos(a) * r, np.sin(a) * (r if r2 is None else r2)], 1)


def tube(path, r, n=10, closed=False, up=(0, 1, 0), caps=True):
    P = np.asarray(path, float)
    t = unit(np.gradient(P, axis=0))
    u = np.array(up, float)
    if np.abs(t @ u).max() > 0.95:
        u = np.array([1.0, 0.0, 0.0]) if np.abs(t[:, 0]).max() < 0.95 else np.array([0.0, 0.0, 1.0])
    return sweep(P, u, circle(1.0, n), closed, True, caps, scale=np.broadcast_to(np.asarray(r, float), (len(P),)), deg=70)


def basis(axis, up=(0, 1, 0)):
    """(e1, e2, axis) right-handed"""
    a = unit(np.asarray(axis, float))
    u = np.asarray(up, float)
    if abs(a @ unit(u)) > 0.97:
        u = np.array([1.0, 0.0, 0.0])
    e1 = unit(np.cross(u, a))
    return e1, np.cross(a, e1), a


def lathe(profile, origin, axis, n=48, up=(0, 1, 0), deg=30.0, arc=(0.0, 2 * math.pi), sx=1.0, sy=1.0):
    """a profile [(radius, along the axis), …] turned round an axis; the outside is on the profile's left (r → up the axis)"""
    e1, e2, a = basis(axis, up)
    pr = np.asarray(profile, float)
    full = abs(arc[1] - arc[0] - 2 * math.pi) < 1e-6
    th = arc[0] + np.arange(n if full else n + 1) * (arc[1] - arc[0]) / n
    ring = np.cos(th)[:, None] * e1 * sx + np.sin(th)[:, None] * e2 * sy
    V = np.asarray(origin, float) + ring[:, None] * pr[None, :, :1] + a * pr[None, :, 1:2]
    T = grid_tris(len(th), len(pr), full, False)
    return facet(V.reshape(-1, 3), T, deg)


def loft(sections, closed=True, caps=(False, False), deg=35.0, flip=False):
    """a skin over sections (each m × 3, same count)"""
    V = np.asarray(sections, float)
    n, m = V.shape[:2]
    T = grid_tris(n, m, False, closed)
    if caps[0] or caps[1]:
        fan = np.array([(0, i + 1, i + 2) for i in range(m - 2)], int).reshape(-1, 3)
        T = np.concatenate([T] + ([fan] if caps[0] else []) + ([fan[:, ::-1] + (n - 1) * m] if caps[1] else []))
    return facet(V.reshape(-1, 3), T, deg, flip)


def polygon(P, up=None):
    """triangles over a flat (or nearly flat) closed polygon of 3D points → (P, N, T)"""
    P = np.asarray(P, float)
    c = P.mean(0)
    n = unit(np.cross(P - c, np.roll(P, -1, 0) - c).sum(0))
    if up is not None and n @ np.asarray(up, float) < 0:
        P, n = P[::-1], -n
    e1 = unit(P[1] - P[0] - n * ((P[1] - P[0]) @ n))
    e2 = np.cross(n, e1)
    Q = np.stack([(P - c) @ e1, (P - c) @ e2], 1)
    idx = np.arange(len(P))
    V, src, T = triangulate(Q, np.stack([idx, np.roll(idx, -1)], 1), lambda X: sk.inside(Q, X))
    good = src >= 0
    V3 = np.where(good[:, None], P[np.maximum(src, 0)], c + V[:, :1] * e1 + V[:, 1:2] * e2)
    return V3, np.broadcast_to(n, V3.shape).copy(), T


def slab(outline3, d, r=0.0, seg=3, back=False, deg=35.0):
    """a plate: a flat outline, its rim rolled over with radius r and going down along `d` (a vector)"""
    P = np.asarray(outline3, float)
    d = np.asarray(d, float)
    L = np.linalg.norm(d)
    n = -d / L
    c = P.mean(0)
    if np.cross(P - c, np.roll(P, -1, 0) - c).sum(0) @ n < 0:
        P = P[::-1]
    t1 = unit(P - np.roll(P, 1, 0))
    t2 = np.roll(t1, -1, 0)
    inn = mitre(np.cross(n, t1), np.cross(n, t2), np.ones(len(P)), np.ones(len(P)))
    parts = []
    rows = [P + inn * r]
    for k in range(1, seg + 1 if r else 1):
        a = k / seg * math.pi / 2
        rows.append(P + inn * r * (1 - math.sin(a)) - n * r * (1 - math.cos(a)))
    rows.append(P + d)
    top = polygon(rows[0], n)
    parts.append(top)
    V = np.stack(rows)
    parts.append(facet(V.reshape(-1, 3), grid_tris(len(rows), len(P), False, True), deg))
    if back:
        parts.append(polygon(rows[-1], -n))
    return join(parts)


def join(parts):
    P, N, T, b = [], [], [], 0
    for p, n, t in parts:
        P.append(p); N.append(n); T.append(np.asarray(t, int) + b); b += len(p)
    return np.concatenate(P), np.concatenate(N), np.concatenate(T)


def walls(ring, edge, inner, rows=3, deg=50.0, bow=None):
    """
    The sides of an opening: from the rolled edge of a panel's outline (`rings[k]`, the runs that end in `edge`) back to
    where `inner` puts every point (an array function of the points). bow: shares of the way at which rows lie.
    Returns (part, the far ends).
    """
    E = [e is edge for e in ring['E']]
    n = len(E)
    if all(E):
        idx, closed = np.arange(n), True
    else:
        a = next(i for i in range(n) if E[i] and not E[i - 1])
        k = 0
        while E[(a + k) % n]:
            k += 1
        idx, closed = (a + np.arange(k + 1)) % n, False
    P = ring['P'][idx]
    Q = np.asarray(inner(P), float)
    ts = np.linspace(0, 1, rows + 1) if bow is None else np.asarray(bow, float)
    V = np.stack([P + (Q - P) * t for t in ts])
    T = grid_tris(len(ts), len(idx), False, closed)
    p, m, t = facet(V.reshape(-1, 3), T, deg)
    # the visible side looks into the opening
    I = ring['I'][idx]
    j = (np.arange(len(idx)) + 1) % len(idx)
    fn = np.cross(V[1] - V[0], V[0][j] - V[0])
    if not closed:
        fn, I = fn[:-1], I[:-1]
    if dot(fn, -I).sum() > 0:                                       # grid_tris winds (row, col): cross(row, col) is its front
        pass
    else:
        t, m = t[:, ::-1], -m
    return (p, m, t), Q


def plate(P, look, uv=None):
    """a flat piece over a closed outline, seen from the direction `look`; uv: a function of the points"""
    p, n, t = polygon(P, look)
    return (p, n, t), (None if uv is None else np.asarray(uv(p), float))


def bevel_box(centre, size, r=0.004, seg=2, turn=None):
    """a box with rounded edges (each face keeps its own normal to the middle of the roll); turn: a 3 × 3 matrix"""
    s = np.asarray(size, float) / 2
    r = min(r, s.min() * 0.98)
    g = [np.concatenate([-(s[k] - r) - r * np.cos(np.linspace(0, math.pi / 2, seg + 1)), (s[k] - r) + r * np.sin(np.linspace(0, math.pi / 2, seg + 1))]) for k in range(3)]
    parts = []
    m = 2 * seg + 2
    for k in range(3):
        for sg in (-1, 1):
            i, j = (k + 1) % 3, (k + 2) % 3
            A, B = np.meshgrid(g[i], g[j], indexing='ij')
            V = np.zeros((m, m, 3))
            V[..., i], V[..., j] = A, B
            V[..., k] = sg * s[k]
            c = np.clip(V, -(s - r), s - r)
            d = V - c
            V = c + unit(d) * r
            T = grid_tris(m, m)
            parts.append((V.reshape(-1, 3), unit(d).reshape(-1, 3), T if sg > 0 else T[:, ::-1]))
    P, N, T = join(parts)
    # keep the triangles that are not doubled over the corners: each face keeps its own sector
    keep = []
    f = np.repeat(np.arange(6), (m - 1) * (m - 1) * 2)
    fn = N[T].mean(1)
    for idx in range(6):
        k, sg = idx // 2, (-1, 1)[idx % 2]
        a = np.abs(fn)
        keep.append((f == idx) & (fn[:, k] * sg >= a.max(1) - 1e-9))
    T = T[np.any(keep, 0)]
    N = np.zeros_like(P)
    for idx in range(6):
        N[idx * m * m:(idx + 1) * m * m, idx // 2] = (-1, 1)[idx % 2]
    if turn is not None:
        M = np.asarray(turn, float)
        P, N = P @ M.T, N @ M.T
    return P + np.asarray(centre, float), N, T


def rot(axis, deg):
    """rotation matrix round a unit axis"""
    x, y, z = unit(np.asarray(axis, float))
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


# ---------------------------------------------------------------------------------------------------- everything built

PAINTS = ('paint', 'accent')                                             # the live colours that carry the seams' texture


class Soup:
    """parts as arrays: (node, material) → P, N, T, uv; `group` names what belongs together (its own object)"""

    def __init__(self):
        self.items = []

    def add(self, mat, part, uv=None, node='body', group='', mirror=False, both=False):
        """part: (P, N, T) or a Panel. mirror: put it on the car's other side; both: on both sides"""
        if isinstance(part, Panel):
            P, N, T = part.P, part.N, part.T
            uv = np.stack([np.ones(len(P)), seam_v(part.d)], 1) if uv is None else uv
        else:
            P, N, T = part
            if uv is None and mat in PAINTS:                       # clear of any seam
                uv = np.ones((len(P), 2))
        P, N, T = np.asarray(P, float), np.asarray(N, float), np.asarray(T, int)
        if np.isnan(P[T]).any():                                            # (the exporter would take it for the origin and draw a sheet to the middle of the car)
            raise ValueError(f'{group or node}: {int(np.isnan(P[T]).any(2).any(1).sum())} triangles of {mat} have a corner nowhere')
        for m in ((False, True) if both else (mirror,)):
            p, n, t = (sk.mirrored(P), sk.mirrored(N), T[:, ::-1]) if m else (P, N, T)
            self.items.append(dict(mat=mat, P=p, N=n, T=t, uv=None if uv is None else np.asarray(uv, float), node=node, group=group))
        return self

    def tris(self, mat=None):
        return sum(len(i['T']) for i in self.items if mat is None or i['mat'] == mat)

    def move(self, dy=0.0, nodes=('body',), pitch=0.0):
        """lifts what hangs on the nodes; pitch (radians): turned about the car's x axis first, positive raises the nose"""
        c, s = math.cos(pitch), math.sin(pitch)
        turn = lambda A: np.stack([A[:, 0], c * A[:, 1] + s * A[:, 2], c * A[:, 2] - s * A[:, 1]], 1)
        for i in self.items:
            if i['node'] in nodes:
                if pitch:
                    i['P'], i['N'] = turn(i['P']), turn(i['N'])
                i['P'] = i['P'] + np.array([0, dy, 0])


def B(P):
    """game frame → Blender's"""
    P = np.asarray(P, float)
    return np.stack([P[..., 0], -P[..., 2], P[..., 1]], -1)


def box_uv(P, T, N, cx, cy, span, tile=0.08):
    """UVs inside an atlas cell for a part of a plain material (each triangle's own corner of it, by its facing)"""
    k = np.abs(N).argmax(1)
    a = np.where(k == 0, P[:, 1], P[:, 0])
    b = np.where(k == 2, P[:, 1], P[:, 2])
    wave = lambda x: np.abs(((x / tile) % 2.0) - 1.0) - 0.5
    return np.stack([cx + wave(a) * span, cy + wave(b) * span], 1)


def emit(soup, nodes, material, atlases, live):
    """
    Blender objects from the soup: per node and material one mesh with its own normals. nodes: name → parent object;
    material(name) → a Blender material for the names in `live` (kept as they are); everything else goes into
    atlases[node] (car_common.Atlas) by its swatch. Returns {(node, material name): object}.
    """
    groups = {}
    for it in soup.items:
        at = atlases.get(it['node'])
        name = it['mat']
        key = name if name in live or at is None else at.name
        groups.setdefault((it['node'], key, it['group']), []).append(it)
    out = {}
    for (node, key, group), items in groups.items():
        P, N, T, UV, b = [], [], [], [], 0
        at = atlases.get(node)
        for it in items:
            p, n, t, uv = it['P'], it['N'], it['T'], it['uv']
            if key not in live and at is not None:
                w = at.where[it['mat']]
                if w[0] == 'cell':
                    span = at.cell / at.n * 0.72
                    uv = box_uv(p, t, n, w[1], w[2], span) if at.has_relief(it['mat']) else np.broadcast_to([w[1], w[2]], (len(p), 2))
                else:
                    q = np.full((len(p), 2), 0.5) if uv is None else np.clip(uv, 0, 1)
                    uv = np.stack([w[1] + q[:, 0] * (w[3] - w[1]), w[2] + q[:, 1] * (w[4] - w[2])], 1)
            elif uv is None:
                uv = np.zeros((len(p), 2))
            P.append(p); N.append(n); T.append(t + b); UV.append(uv); b += len(p)
        P, N, T, UV = np.concatenate(P), np.concatenate(N), np.concatenate(T), np.concatenate(UV)
        # (a mesh of the body must not be named after the node: the game takes `body*` for a part that moves by itself and
        # leaves it out when it merges the rest, render/mergeParts.ts)
        name = (group or key) if node == 'body' else f'{node}_{group or key}'
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(P))
        me.vertices.foreach_set('co', B(P).astype(np.float32).ravel())
        me.loops.add(T.size)
        me.loops.foreach_set('vertex_index', T.astype(np.int32).ravel())
        me.polygons.add(len(T))
        me.polygons.foreach_set('loop_start', np.arange(0, T.size, 3, dtype=np.int32))
        me.polygons.foreach_set('loop_total', np.full(len(T), 3, np.int32))
        me.polygons.foreach_set('use_smooth', np.ones(len(T), bool))
        me.update(calc_edges=True)
        layer = me.uv_layers.new(name='UVMap')
        layer.data.foreach_set('uv', UV[T.ravel()].astype(np.float32).ravel())
        me.materials.append(material(key) if key in live or at is None else at.material())
        me.normals_split_custom_set_from_vertices(B(N).astype(np.float32).tolist())
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = nodes[node]
        out[(node, key, group)] = ob
    return out


# ---------------------------------------------------------------------------------------------------- the seams' texture and the sky share

DECAL = 0.38                                  # the seams' texture up to here is free: `shade_paint` gives no less than its floor (0.42)


def seam_image(new_image, w=256, h=64, decal=None):                       # (with lettering: 512 × 128)
    """
    u: the share of the sky a vertex sees (linear light); v: across a gap (`seam_v`): dark in it, a soft shade beside it.
    decal: (h, DECAL · w, 3) what the paint's colour is multiplied by there, row 0 = bottom: lettering on the paint too fine to
    be made (strokes under 4 mm come and go as dots; in a picture they fade into a grey dash, as on a photo). `fitkit.decal`
    """
    if decal is not None:
        h = decal.shape[0]
        w = 4 * h
    a = np.abs((np.arange(h) + 0.5) / h * (SEAM + HOLD) - HOLD) * 1000              # mm from the gap's middle
    line = np.where(a < HALF * 1000, 0.05, 1 - 0.52 * np.exp(-(a - HALF * 1000) / 3.2))
    u = np.linspace(0, 1, w)
    lin = np.repeat((u[None, :] * line[:, None])[..., None], 3, -1)
    if decal is not None:
        n = decal.shape[1]
        lin[:, :n] = decal
        lin[:, n:int(0.41 * w)] = decal[:, -1:]
    return new_image('panel_seams', to_srgb(lin).astype(np.float32))


def to_srgb(lin):
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(np.maximum(lin, 1e-9), 1 / 2.4) - 0.055)


def tone(image, k):
    """the lettering's ground takes the share of the sky the paint has round it (k: what `shade_paint` gave back)"""
    a = np.empty(len(image.pixels), np.float32)
    image.pixels.foreach_get(a)
    a = a.reshape(image.size[1], image.size[0], 4)
    n = int(0.41 * image.size[0])
    v = a[:, :n, :3]
    a[:, :n, :3] = to_srgb(np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4) * k)
    image.pixels.foreach_set(a.ravel())
    image.pack()


def paint_material(m, image):
    """the paint's colour × the seams' texture (the game swaps the material and keeps the texture)"""
    nt = m.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.extension = 'EXTEND'
    base = nt.nodes['Principled BSDF'].inputs['Base Color']
    mul = nt.nodes.new('ShaderNodeMix')
    mul.name = 'Panel shadow'
    mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
    mul.inputs[0].default_value = 1
    mul.inputs[6].default_value = base.default_value
    nt.links.new(tex.outputs['Color'], mul.inputs[7])
    nt.links.new(mul.outputs[2], base)
    return m


def hemisphere(n):
    g = (1 + 5 ** 0.5) / 2
    i = np.arange(n)
    r, a = np.sqrt((i + 0.5) / n), 2 * math.pi * i / g
    return np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(np.maximum(0, 1 - r * r))], 1)


def tree(objects, skip=('glass',), ground=0.0):
    """a ray tree over Blender objects (world space) and the ground"""
    V, F, b = [], [], 0
    for o in objects:
        me = o.data
        names = [m.name if m else '' for m in me.materials]
        n = len(me.vertices)
        co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co)
        M = np.array(o.matrix_world)
        V.append(co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])
        me.calc_loop_triangles()
        t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t)
        mi = np.empty(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('material_index', mi)
        ok = np.array([not (k < len(names) and names[k] in skip) for k in range(max(1, len(names)))])[np.minimum(mi, max(0, len(names) - 1))]
        F.append(t.reshape(-1, 3)[ok] + b); b += n
    if ground is not None:
        V.append(np.array([(-20, -20, ground), (20, -20, ground), (20, 20, ground), (-20, 20, ground)], float))
        F.append(np.array([(0, 1, 2), (0, 2, 3)]) + b)
    return BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(F).tolist(), all_triangles=True)


def sky_share(bvh, P, N, rays=40, reach=0.6, lift=0.003, fade=0.7):
    """how much of the sky every point (Blender's frame) sees, 0 … 1; a hit counts less the farther it is (by `fade` at the end of the reach)"""
    D = hemisphere(rays)
    out = np.empty(len(P))
    cast = bvh.ray_cast
    key = np.round(np.concatenate([P * 2000, N * 40], 1)).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    val = np.empty(len(first))
    for q, i in enumerate(first):
        n = N[i]
        t = np.cross(n, (1.0, 0.0, 0.0) if abs(n[0]) < 0.8 else (0.0, 1.0, 0.0)); t = t / math.sqrt(t @ t)
        W = (D[:, :1] * t + D[:, 1:2] * np.cross(n, t) + D[:, 2:] * n).tolist()
        o = Vector((P[i] + n * lift).tolist())
        s = 0.0
        for w in W:
            hit = cast(o, w, reach)[3]
            if hit is not None:
                s += 1.0 - fade * hit / reach
        val[q] = 1 - s / rays
    out = val[inv.ravel()]
    return np.clip(out, 0, 1)


def mesh_arrays(o):
    """world positions, normals per corner and the corners' vertices of a Blender object"""
    me = o.data
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co)
    M = np.array(o.matrix_world)
    P = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    nl = len(me.loops)
    vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    nn = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', nn)
    N = unit(nn.reshape(-1, 3) @ np.linalg.inv(M[:3, :3]))
    return P[vi], N, vi


def shade_paint(objects, bvh, floor=0.42, power=0.8, rays=40):
    """
    The sky share into the paint's u (its texture's across). What lies in a gap takes the share of the panel beside it: the
    texture's v darkens it already, and a line a pixel wide must not change with what its middle happens to hit.
    Lettering (`fitkit.decal`) keeps its coordinates; the mean share round it is given back (1 without any).
    """
    edge = float(seam_v((HALF + IN_GAP) / 2))
    layers, spots, shares, letters = [], [], [], []
    for o in objects:
        P, N, _ = mesh_arrays(o)
        s = np.clip(floor + (1 - floor) * sky_share(bvh, P, N, rays) ** power, 0.004, 0.996)
        layer = o.data.uv_layers.active
        uv = np.empty(len(P) * 2, np.float32); layer.data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        out = uv[:, 1] > edge
        text = uv[:, 0] < DECAL + 0.01
        letters.append(s[text])
        s[text] = uv[text, 0]
        layers.append((layer, uv, P, s, out | text))
        out &= ~text
        spots.append(P[out]); shares.append(s[out])
    spots, shares = np.concatenate(spots), np.concatenate(shares)
    near = KDTree(len(spots))
    for i, p in enumerate(spots):
        near.insert(p, i)
    near.balance()
    for layer, uv, P, s, out in layers:
        for i in np.nonzero(~out)[0]:
            s[i] = shares[near.find(P[i])[1]]
        uv[:, 0] = s
        layer.data.foreach_set('uv', uv.ravel())
    letters = np.concatenate(letters)
    return float(letters.mean()) if len(letters) else 1.0


def shade_parts(objects, bvh_of, floor=0.16, power=0.9, rays=32, inside=False):
    """
    The sky share into the vertex colour `Col` (what the atlas materials multiply into their colour). inside: a cabin. The roof keeps the
    sky out however high it is: light comes in through the panes only (with the short reach of the outer parts a seat stood in
    the light of the open air, and the gear lever shone out of the rear window like a chessman).
    """
    for o in objects:
        bvh, low = bvh_of(o)
        P, N, _ = mesh_arrays(o)
        s = np.maximum(sky_share(bvh, P, N, rays, 2.6, 0.004, 0.0) if inside else sky_share(bvh, P, N, rays, 0.55, 0.004), 0)
        c = np.ones((len(P), 4), np.float32)
        c[:, :3] = (low + (1 - low) * s ** power)[:, None]
        me = o.data
        at = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        at.data.foreach_set('color', c.ravel())
        me.color_attributes.active_color = at
        me.color_attributes.render_color_index = me.color_attributes.find('Col')
        me.update()
