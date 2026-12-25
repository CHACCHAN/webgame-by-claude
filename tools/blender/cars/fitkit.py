"""
What is fitted into and onto a body that was cut into panels (panelkit): plates and seals that follow the body, panes
with their black border, lamps with bowls behind a clear cover, wheels, brakes, raised letters, parts of the older kit
(car_common builds them as hayate_kit meshes) as plain arrays.

Every function returns (P, N, T) or (P, N, T, uv) in the game's car frame; `Soup.add` (panelkit) takes them.
"""
import math

import bpy
import numpy as np

import panelkit as pk
import surfkit as sk
from panelkit import CUT, dot, unit

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'


# ---------------------------------------------------------------------------------------------------- on and under a body

def sunk(body, d):
    """the body `d` metres further in (d < 0: further out); its function is close to a distance"""
    return body.sunk(d) if hasattr(body, 'sunk') else sk.Body(lambda x, y, z: body.f(x, y, z) + d)


def arrays(part):
    return (part.P, part.N, part.T) if isinstance(part, pk.Panel) else part[:3]


def lifted(part, body, d):
    """a part that lies on a body, moved out along the body's normal"""
    P, N, T = arrays(part)
    return P + body.normal(P) * d, N, T


def turned_in(part):
    """the same surface seen from the other side"""
    P, N, T = arrays(part)
    return P, -N, T[:, ::-1]


def dense(P, step):
    """a closed flat outline (last point ≠ first) at even steps, closed the same way"""
    return sk.resample(np.asarray(P, float), step, closed=True)


def loop_of(P, edge):
    """a closed outline (last point ≠ first) as a one-edge loop for `panel`"""
    P = np.asarray(P, float)
    return [(np.vstack([P, P[:1]]), edge)]


def inward(body, P):
    """for a closed line on a body: the direction in the surface to its inside, at every point"""
    t = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0))
    n = body.normal(P)
    s = unit(np.cross(n, t))
    c = P.mean(0)
    return s if dot(s, c - P).sum() > 0 else -s


def inset(body, P, w, step=0.004):
    """a closed line on a body moved in by w (a number or one per point); parts that would cross themselves are dropped"""
    P = sk.resample(np.asarray(P, float), step, closed=True)
    w = np.broadcast_to(np.asarray(w(P) if callable(w) else w, float), (len(P),))
    s = inward(body, P)
    Q = pk.snap(body, P + s * w[:, None])
    d = sk.to_segments(Q, P, np.roll(P, -1, 0))
    keep = d > w * 0.965
    Q = Q[keep]
    far = np.linalg.norm(Q - np.roll(Q, 1, 0), axis=1) > 1e-5
    return Q[far]


def plaque(body, chart, P, lift=0.001, r=0.0010, depth=None, seg=2, **k):
    """a plate that follows the body: closed outline P on it, its face `lift` above, the rim rolled over"""
    e = pk.raw(r, lift + 0.001 if depth is None else depth, seg=seg, flat=lift < 0.005)
    k = {'h': 0.05, 'tol': 0.0003, 'bend': 3.0, 'turn': 24.0, **k}
    return lifted(pk.panel(body, chart, loop_of(P, e), **k), body, lift)


def band(body, chart, outer, inner, lift=0.0, **k):
    """a flat strip on a body between two closed lines (a pane's black border)"""
    e = pk.raw()
    k = {'h': 0.09, 'tol': 0.0004, 'bend': 3.5, 'turn': 26.0, **k}
    p = pk.panel(body, chart, loop_of(outer, e), [loop_of(inner, e)], **k)
    return lifted(p, body, lift) if lift else arrays(p)


def bead(body, P, w, h, closed=True, sink=0.001, seg=3, thin_=True, deg=50):
    """a rubber bead along a line on a body: w wide, h high, its top rounded; lower than 4 mm: flat, with the body's normal"""
    P = np.asarray(P, float)
    if thin_:
        Q = np.vstack([P, P[:1]]) if closed else P
        i = pk.thin(Q, body.normal(Q), tol=0.0002, lmax=0.06, turn=14, nturn=14)
        P = Q[i[:-1]] if closed else Q[i]
    if h < 0.004:
        k = min(h, w * 0.3) / 2
        N = body.normal(P)
        _, s, u = pk.frames(P, N, closed)
        V = np.stack([P + s * a + u * c for a, c in ((w / 2, -sink), (w / 2 - k, h), (k - w / 2, h), (-w / 2, -sink))], 1)
        return V.reshape(-1, 3), np.repeat(N, 4, 0), pk.grid_tris(len(P), 4, closed, False)[:, ::-1]
    a = np.linspace(0, math.pi, 2 * seg + 1)
    k = min(h * 0.9, w / 2)
    prof = [(w / 2, -sink)] + [(math.copysign(w / 2 - k, math.cos(t)) * (abs(math.cos(t)) > 1e-9) + k * math.cos(t), h - k + k * math.sin(t)) for t in a] + [(-w / 2, -sink)]
    return pk.sweep(P, body.normal(P), prof, closed=closed, closed_profile=False, caps=False, deg=deg)


def calm(part, body, k=0.65):
    """a narrow moulding's normals turned towards the body's under it: its rounded edges are thinner than a pixel and would glitter"""
    P, N, T = part[:3]
    return (P, unit(N * (1 - k) + body.normal(P) * k), T, *part[3:])


def seam_strip(P, N, w=0.010, gap=0.0021, closed=False, lay=None):
    """
    A joint drawn on paint, thinner than a pixel at any distance: a strip w either side of the line P (points just over the
    paint, N the paint's normals there) that carries the seam texture across; gap: half the joint's width (up to HALF).
    lay: puts points on the surface under them, → (points, normals). For `Soup.add('paint', …)`: (part, uv).
    """
    P, N = np.asarray(P, float), pk.unit(N)
    _, s, _ = pk.frames(P, N, closed)
    V = np.concatenate([P + s * w, P, P - s * w])
    T = pk.grid_tris(3, len(P), False, closed)
    if dot(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), N[T[:, 0] % len(P)]).sum() < 0:
        T = T[:, ::-1]
    v = np.repeat(pk.seam_v([w + pk.HALF - gap, pk.HALF - gap, w + pk.HALF - gap]), len(P))
    V, N = (V, np.concatenate([N, N, N])) if lay is None else lay(V)
    return (V, N, T), np.stack([np.ones(len(v)), v], 1)


def shade_ring(body, P, w=0.009, lift=0.0008, step=0.004, k=1.0):
    """
    The soft shade on the paint round something that stands on it (a handle, a lamp, a foot): a strip of paint w wide outside
    the closed line P, dark at the line as beside a gap. For `Soup.add('paint', …)`: (part, uv). It takes the place of a black
    outline a millimetre wide, which comes and goes from pixel to pixel. k: its strength (0 … 1).
    """
    P = pk.snap(body, sk.resample(np.asarray(P, float), step, closed=True))
    out = -inward(body, P)
    Q = pk.snap(body, P + out * w)
    N = [body.normal(P), body.normal(Q)]
    V = np.concatenate([P + N[0] * lift, Q + N[1] * lift])
    N = np.concatenate(N)
    T = pk.grid_tris(2, len(P), False, True)
    if dot(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), N[T[:, 0]]).sum() < 0:
        T = T[:, ::-1]
    v = np.repeat(pk.seam_v([pk.HALF + 0.0002 + (1 - k) * 0.004, pk.HALF + max(w, 0.0095)]), len(P))
    return (V, N, T), np.stack([np.ones(len(v)), v], 1)


def decal(place, w, h, box=(0.0, 0.0, 1.0, 1.0), n=(10, 4), lift=0.0012):
    """
    A patch of paint w × h that carries lettering out of the seams' texture (`panelkit.seam_image`, decal=…): place(u, v) →
    (points on the skin, normals); box: the patch's part of the lettering's picture. For `Soup.add('paint', …)`: (part, uv).
    """
    a, b = (g.ravel() for g in np.meshgrid(np.linspace(0, 1, n[0]), np.linspace(0, 1, n[1])))
    P, N = place((a - 0.5) * w, (b - 0.5) * h)
    T = pk.grid_tris(n[1], n[0], False, False)
    if dot(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), N[T[:, 0]]).sum() < 0:
        T = T[:, ::-1]
    return (P + N * lift, N, T), np.stack([pk.DECAL * (box[0] + a * (box[2] - box[0])), box[1] + b * (box[3] - box[1])], 1)


def polar_plate(c, axis, r, up=(0, 1, 0), n=32, bulge=0.0, rings=3, sx=1.0, sy=1.0):
    """a round plate (a lens) with a bulge, UV = its own square (0 … 1)"""
    pr = [(r * math.sin(t), bulge * math.cos(t) ** 1) for t in np.linspace(math.pi / 2, 0.0, rings + 1)]
    P, N, T, uv = turn(pr, c, axis, n, up, deg=80, sx=sx, sy=sy)
    e1, e2, a = pk.basis(axis, up)
    d = P - np.asarray(c, float)
    return P, N, T, np.stack([0.5 + d @ e1 / (2 * r * sx), 0.5 + d @ e2 / (2 * r * sy)], 1)


def closed(loop, step=0.003):
    """a loop of segments [(points, edge), …] as one closed dense line"""
    return np.concatenate([sk.resample(np.asarray(p, float), min(step, max(sk.poly_length(np.asarray(p, float)) / 4, 1e-4)))[:-1] for p, _ in loop])


def runs(mask):
    """a closed line cut where `mask` changes: [(value, indices)], each run reaching to the next one's first point"""
    mask = np.asarray(mask, bool)
    n = len(mask)
    cut = np.flatnonzero(mask != np.roll(mask, 1))
    if not len(cut):
        return [(bool(mask[0]), np.arange(n))]
    return [(bool(mask[a]), np.arange(a, (b if b > a else b + n) + 1) % n) for a, b in zip(cut, np.roll(cut, -1))]


def full(H):
    """a left half line, from the plane of symmetry round to it again → the closed line on both sides"""
    H = np.asarray(H, float)
    return np.vstack([H, sk.mirrored(H[1:-1])[::-1]])


def half(C):
    """the left half (x ≥ 0) of a closed line across the plane of symmetry, in the closed line's order"""
    C = np.asarray(C, float)
    n = len(C)
    x = C[:, 0]
    i = next(k for k in range(n) if x[k] < 0 <= x[(k + 1) % n])
    C = np.roll(C, -(i + 1), 0)
    x = C[:, 0]
    m = next(k for k in range(1, n) if x[k] < 0)
    at = lambda a, b: a + (b - a) * (a[0] / (a[0] - b[0]))
    return np.vstack([at(C[-1], C[0]), C[:m], at(C[m - 1], C[m])])


def facing(part, d):
    """the part turned over if it does not look towards d"""
    P, N, T = part[:3]
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]).sum(0)
    return part if fn @ np.asarray(d, float) >= 0 else (P, -N, T[:, ::-1], *part[3:])


def tiled(u0, u1, v0, v1, cell, place, look, margin=0.05):
    """
    A surface covered with one picture that repeats every `cell` (metres): place(u, v) → points. Each tile is a quad with
    the whole picture (an atlas cannot repeat); `margin`: the share of the picture round the tile that repeats it (mips).
    """
    def cuts(a, b, c):
        g = np.unique(np.concatenate([[a, b], np.arange(math.floor(a / c), math.ceil(b / c) + 1) * c]))
        return g[(g >= a - 1e-9) & (g <= b + 1e-9)]
    gu, gv = cuts(u0, u1, cell[0]), cuts(v0, v1, cell[1])
    P, UV, T, b = [], [], [], 0
    for a0, a1 in zip(gu[:-1], gu[1:]):
        if a1 - a0 < 1e-6:
            continue
        ku = math.floor((a0 + a1) / 2 / cell[0])
        for b0, b1 in zip(gv[:-1], gv[1:]):
            if b1 - b0 < 1e-6:
                continue
            kv = math.floor((b0 + b1) / 2 / cell[1])
            U = np.array([a0, a1, a1, a0]); V = np.array([b0, b0, b1, b1])
            P.append(place(U, V))
            UV.append(np.stack([margin + (U / cell[0] - ku) * (1 - 2 * margin), margin + (V / cell[1] - kv) * (1 - 2 * margin)], 1))
            T += [(b, b + 1, b + 2), (b, b + 2, b + 3)]; b += 4
    P, UV, T = np.concatenate(P), np.concatenate(UV), np.array(T)
    p, n, t, uv = pk.facet(P, T, 60, uv=UV[T])
    return facing((p, n, t, uv), look)


def disc(body, c, r, n=72, up=(0, 1, 0)):
    """a circle in the plane that touches the body at c, laid on the body: (points, centre, e1, e2, normal)"""
    c = np.asarray(c, float)
    a = body.normal(c[None])[0]
    e1, e2, a = pk.basis(a, up)
    t = np.arange(n) * 2 * math.pi / n
    P = c + r * (np.cos(t)[:, None] * e1 + np.sin(t)[:, None] * e2)
    return pk.snap(body, P, np.broadcast_to(a, P.shape)), c, e1, e2, a


def draped(body, frame, profile, n=48, deg=30.0, vs=None):
    """
    A round part under (or on) a curved lens: profile [(radius, height over the body), …] from the rim inwards round the
    axis of `frame` (what `disc` returns), every ring as far from the body as the profile says. UV: u round, v along
    the profile or `vs`. The visible side looks out.
    """
    _, c, e1, e2, a = frame
    pr = np.asarray(profile, float)
    t = np.arange(n + 1) * 2 * math.pi / n
    ring = np.cos(t)[:, None] * e1 + np.sin(t)[:, None] * e2
    V = []
    for r, h in pr:
        q = c + ring * r
        q = pk.snap(body, q, np.broadcast_to(a, q.shape)) if r > 1e-6 else np.broadcast_to(c, q.shape)
        V.append(q + a * h)
    V = np.stack(V)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))])
    v = L / L[-1] if vs is None else np.asarray(vs, float)
    T = pk.grid_tris(len(pr), n + 1)
    U = np.stack([np.tile(np.arange(n + 1) / n, len(pr)), np.repeat(v, n + 1)], 1)
    p, m, tt, uv = pk.facet(V.reshape(-1, 3), T, deg, uv=U[T])
    return facing((p, m, tt, uv), a)


# ---------------------------------------------------------------------------------------------------- turned parts with UVs

def turn(profile, origin, axis, n=48, up=(0, 1, 0), deg=30.0, sx=1.0, sy=1.0, vs=None, arc=(0.0, 2 * math.pi), wave=None, us=1.0, like=None):
    """
    A profile [(radius, along the axis), …] turned round an axis: normals from the profile itself, split at corners
    sharper than `deg`; the visible side is on the right of the profile's direction. UV: u = round (× us), v = along the
    profile (0 … 1) or `vs`. wave: a function (angle, row share) → radius factor (hexagons, facets). like: {run: other run},
    runs that take another one's normal (a chamfer thinner than a pixel that of the face beside it).
    """
    pr = np.asarray(profile, float)
    e1, e2, a = pk.basis(axis, up)
    keep = np.concatenate([[True], np.linalg.norm(np.diff(pr, axis=0), axis=1) > 1e-7])
    pr = pr[keep]
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))])
    v = (L / L[-1]) if vs is None else np.asarray(vs, float)[keep]
    d = np.diff(pr, axis=0)
    ln = np.linalg.norm(d, axis=1)
    sn = np.stack([d[:, 1], -d[:, 0]], 1) / ln[:, None]                  # each run's normal in (r, axis)
    if like:
        own = sn.copy()
        for i, j in like.items():
            sn[i] = own[j]
    rows = []                                                              # (r, a, nr, na, v), None = a break
    m = len(pr)
    rows.append((*pr[0], *sn[0], v[0]))
    for i in range(1, m - 1):
        if sn[i - 1] @ sn[i] < math.cos(math.radians(deg)):
            rows += [(*pr[i], *sn[i - 1], v[i]), None, (*pr[i], *sn[i], v[i])]
        else:
            w = sn[i - 1] * ln[i] + sn[i] * ln[i - 1]                      # (the nearer point's run counts more)
            w = w / np.linalg.norm(w)
            rows.append((*pr[i], *w, v[i]))
    rows.append((*pr[-1], *sn[-1], v[-1]))
    th = arc[0] + np.arange(n + 1) * (arc[1] - arc[0]) / n
    ct, st = np.cos(th), np.sin(th)
    ring = ct[:, None] * e1 * sx + st[:, None] * e2 * sy
    ringn = ct[:, None] * e1 / sx + st[:, None] * e2 / sy
    ringn = unit(ringn)
    P, N, UV, T, base, last = [], [], [], [], 0, None
    for q in rows:
        if q is None:
            last = None
            continue
        r, h, nr, na, vv = q
        k = np.ones(n + 1) if wave is None else np.asarray(wave(th, vv), float)
        P.append(np.asarray(origin, float) + ring * (r * k)[:, None] + a * h)
        N.append(unit(ringn * nr + a * na) if nr or na else np.broadcast_to(a, ring.shape))
        UV.append(np.stack([(th - arc[0]) / (arc[1] - arc[0]) * us, np.full(n + 1, vv)], 1))
        if last is not None:
            i = np.arange(n)
            A, B, C, D = last + i, last + i + 1, base + i + 1, base + i
            T += [np.stack([A, B, C], 1), np.stack([A, C, D], 1)]
        last = base
        base += n + 1
    P, N, UV, T = np.concatenate(P), np.concatenate(N), np.concatenate(UV), np.concatenate(T)
    ar = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1)
    return P, N, T[ar > 1e-13], UV


def facets(profile, origin, axis, n=12, up=(0, 1, 0), sx=1.0, sy=1.0, phase=0.0):
    """a turned bowl of flat mirrors: every field its own normal, UV as `turn`"""
    pr = np.asarray(profile, float)
    P, N, T, UV = turn(pr, origin, axis, n, up, deg=180, sx=sx, sy=sy, arc=(phase, phase + 2 * math.pi))
    m = len(pr)
    V = P.reshape(m, n + 1, 3)
    U = UV.reshape(m, n + 1, 2)
    out, uv, tri, nn, b = [], [], [], [], 0
    for j in range(m - 1):
        for i in range(n):
            q = np.array([V[j, i], V[j, i + 1], V[j + 1, i + 1], V[j + 1, i]])
            f = np.cross(q[2] - q[0], q[3] - q[1])
            L = np.linalg.norm(f)
            if L < 1e-12:
                continue
            out.append(q); nn.append(np.broadcast_to(f / L, (4, 3))); uv.append([U[j, i], U[j, i + 1], U[j + 1, i + 1], U[j + 1, i]])
            tri += [(b, b + 1, b + 2), (b, b + 2, b + 3)]; b += 4
    return np.concatenate(out), np.concatenate(nn), np.array(tri), np.concatenate(uv)


def in_cell(uv, x0, y0, x1, y1):
    """UVs 0 … 1 moved into a part of a texture"""
    uv = np.clip(np.asarray(uv, float), 0, 1)
    return np.stack([x0 + uv[:, 0] * (x1 - x0), y0 + uv[:, 1] * (y1 - y0)], 1)


# ---------------------------------------------------------------------------------------------------- extrusions, letters

def over(place, q, h, e=2e-4):
    """the normal of the surface place(u, v, h = const), looking towards growing h"""
    q = np.asarray(q, float)
    H = np.full(len(q), float(h))
    du = place(q[:, 0] + e, q[:, 1], H) - place(q[:, 0] - e, q[:, 1], H)
    dv = place(q[:, 0], q[:, 1] + e, H) - place(q[:, 0], q[:, 1] - e, H)
    n = unit(np.cross(du, dv))
    return n if dot(n, place(q[:, 0], q[:, 1], H + e) - place(q[:, 0], q[:, 1], H)).sum() > 0 else -n


def prism(outline2, a, b, place, r=0.0, seg=2, deg=35.0, flat=None):
    """
    A flat outline (u, v) with thickness: `place(u, v, h)` → points, h from a (hidden end) to b (seen end, rim rolled by r).
    For ribs, badges, brackets. The roll has the top's normal, being thinner than a pixel; flat (what stands less than 5 mm
    over h = 0 unless told otherwise): the sides too.
    """
    Q = np.asarray(outline2, float)
    if pk.area2(Q) < 0:
        Q = Q[::-1]
    n = len(Q)
    t1 = unit(Q - np.roll(Q, 1, 0))
    t2 = np.roll(t1, -1, 0)
    left = lambda t: np.stack([-t[:, 1], t[:, 0]], 1)
    inn = pk.mitre(np.pad(left(t1), ((0, 0), (0, 1))), np.pad(left(t2), ((0, 0), (0, 1))), np.ones(n), np.ones(n))[:, :2]
    sg = 1.0 if b > a else -1.0
    flat = (abs(b) if a * b < 0 else abs(b - a)) < 0.005 if flat is None else flat
    seg = 0 if r <= 0 else 1 if flat else seg
    rows = [(Q, a), (Q, b - sg * r)]
    for k in range(1, seg + 1):
        w = k / seg * math.pi / 2
        rows.append((Q + inn * r * (1 - math.cos(w)), b - sg * r * (1 - math.sin(w))))
    X = [place(q[:, 0], q[:, 1], np.full(n, h)) for q, h in rows]
    up = sg * over(place, Q, b)
    i = np.arange(n); j = (i + 1) % n
    e = unit(X[0][j] - X[0][i])
    out = unit(np.cross(e, up))
    if dot(out, place(Q[:, 0] + inn[:, 0] * 1e-4, Q[:, 1] + inn[:, 1] * 1e-4, np.full(n, a)) - X[0]).sum() > 0:
        out = -out
    before = np.roll(out, 1, 0)
    soft = (dot(before, out) > math.cos(math.radians(deg)))[:, None]
    both_ = unit(before + out)
    s0, s1 = np.where(soft, both_, out), np.where(soft, both_, before)[j]          # a side's normal at its start and at its end
    parts = []
    c = np.arange(n)
    T = np.concatenate([np.stack([c, c + n, c + 2 * n], 1), np.stack([c, c + 2 * n, c + 3 * n], 1)])
    for k in range(len(rows) - 1):
        V = np.concatenate([X[k], X[k + 1], X[k + 1][j], X[k][j]])
        top_ = flat or k > 0
        N = np.concatenate([up, up, up[j], up[j]]) if top_ else np.concatenate([s0, s0, s1, s1])
        fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        t = T if dot(fn, np.concatenate([out, out])).sum() >= 0 else T[:, ::-1]
        ok = np.linalg.norm(fn, axis=1) > 1e-13
        parts.append((V, N, t[ok]))
    q = rows[-1][0]
    W, _, T = pk.triangulate(q, np.stack([i, j], 1), lambda Z: sk.inside(q, Z))
    V, N = place(W[:, 0], W[:, 1], np.full(len(W), b)), sg * over(place, W, b)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    parts.append((V, N, T if dot(fn, N[T[:, 0]]).sum() >= 0 else T[:, ::-1]))
    return pk.join(parts)


def letters(text, height, place, h0=-0.001, h1=0.0008, font=FONT, index=0, spacing=1.0, shear=0.0, wide=1.0, res=2, bevel=0.0, cap=0.733):
    """
    Raised letters: capital height `height`, centred on (0, 0); place(u, v, h) → points; everything has the ground's normal.
    cap = what a capital takes of the font's size. The number is the font's own, but Blender 5.2 draws Noto Sans CJK so small
    that words come out at about a third of `height`; cap=None measures it on the word itself (capitals and figures only).
    """
    cu = bpy.data.curves.new('letters', 'FONT')
    cu.body = text
    cu.font = bpy.data.fonts.load(font, check_existing=True)
    cu.size = 1.0
    cu.space_character = spacing
    cu.shear = shear
    cu.resolution_u = res
    cu.extrude = 0.5
    cu.bevel_depth = 0.0
    ob = bpy.data.objects.new('letters', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.calc_loop_triangles()
    V = np.array([v.co[:] for v in me.vertices], float).reshape(-1, 3)
    T = np.array([t.vertices[:] for t in me.loop_triangles], int).reshape(-1, 3)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    bpy.data.meshes.remove(me)
    k = height / (cap or V[:, 1].max() - V[:, 1].min())
    if cap is None:
        V[:, 1] -= V[:, 1].min()
    x, y = V[:, 0] * k * wide, V[:, 1] * k
    x -= 0.5 * (x.min() + x.max())
    y -= 0.5 * height
    T = T[(V[T][..., 2] > 0).any(1)]                                       # (nobody sees their backs)
    P = place(x, y, np.where(V[:, 2] > 0, h1, h0))
    N = over(place, np.stack([x, y], 1), h1)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    top = (V[T][..., 2] > 0).all(1)
    if dot(fn[top], N[T[top][:, 0]]).sum() < 0:
        T = T[:, ::-1]
    return P, N, T


# ---------------------------------------------------------------------------------------------------- the older kit's meshes

def from_mesh(mesh, deg=35.0, uvs=()):
    """a hayate_kit.Mesh → [(material, part, uv or None)]; uvs: the materials that keep their UVs"""
    bm = mesh.bm
    bm.verts.index_update()
    co = np.array([v.co[:] for v in bm.verts], float).reshape(-1, 3)
    P = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
    lay = mesh.uv
    tri, uv = {}, {}
    for f in bm.faces:
        m = mesh.slots[f.material_index]
        ls = list(f.loops)
        for i in range(1, len(ls) - 1):
            c = (ls[0], ls[i], ls[i + 1])
            tri.setdefault(m, []).append([l.vert.index for l in c])
            if m in uvs:
                uv.setdefault(m, []).append([l[lay].uv[:] for l in c])
    out = []
    for m, t in tri.items():
        r = pk.facet(P, np.array(t), deg, uv=np.array(uv[m]) if m in uvs else None)
        out.append((m, r[:3], r[3] if m in uvs else None))
    return out


def add_mesh(soup, mesh, node='body', group='', deg=35.0, uvs=(), rename=None):
    for m, part, uv in from_mesh(mesh, deg, uvs):
        soup.add((rename or {}).get(m, m), part, uv=uv, node=node, group=group)


# ---------------------------------------------------------------------------------------------------- door mirrors

class Housing:
    """
    A door mirror's housing: a dome over the closed outline of its opening, with a facet cut in below a fold. Its own frame:
    w outwards along the glass, y up (the car's), d forwards out of the glass; `beta`: how far the glass is turned towards the
    driver, `at`: (x, z) of w = d = 0. outline: (w, y) points; middle: its (w, y); deep(w, y): the dome's depth; low: the
    dome's lower half is drawn down to 1 / low of the outline's; fold(w) → y, slope(w): the facet under the fold (its depth
    falls by `slope` a metre down). `body` is the housing without its back, `outline`: the opening's line in space. back(w): how
    far the back lies ahead of the glass' plane (the arm's end of a housing that reaches in to its joint). full: how boxy the
    dome is (2 = an ellipsoid, 3 = flatter faces, rounder corners).
    """

    def __init__(self, outline, deep, beta, at, middle, fold=None, slope=None, low=1.0, big=1.03, soft=0.009, back=None, full=2.0):
        self.O = np.asarray(outline, float)
        self.mid = np.asarray(middle, float)
        self.c, self.s, self.at = math.cos(beta), math.sin(beta), np.asarray(at, float)
        self.fold, self.back = fold, back or (lambda w: 0.0)
        poly = sk.Poly(self.O)
        d = self.O - self.mid
        a = np.arctan2(d[:, 1], d[:, 0])
        o = np.argsort(a)
        a, r = a[o], np.hypot(d[:, 0], d[:, 1])[o]
        t = np.arange(-24, 97) * 2 * math.pi / 72 - math.pi
        R = sk.Curve(*zip(t, np.interp((t + math.pi) % (2 * math.pi) - math.pi, np.concatenate([a - 2 * math.pi, a, a + 2 * math.pi]), np.tile(r, 3))))

        def share(w, y):
            u = y - self.mid[1]
            u = u * (low + (1 - low) * sk.ramp(-0.03, 0.03, u))
            v = w - self.mid[0]
            return np.hypot(v, u) / (big * R(np.arctan2(u, v)))

        def top(w):
            yf = fold(w)
            return deep(w, yf) * np.maximum(1 - share(w, yf) ** full, 0) ** (1 / full)

        def f(x, y, z):
            w, yy, d = np.moveaxis(self.local(np.stack([x, y, z], -1)), -1, 0)
            d = np.maximum(d, 0)
            h = d / np.maximum(deep(w, yy), 0.006)
            g = ((np.sqrt(share(w, yy) ** 2 + h ** 2 + 1e-9) if full == 2.0 else (share(w, yy) ** full + h ** full + 1e-9) ** (1 / full)) - 1) * 0.06
            if fold is not None:
                m = slope(w)
                g = sk.smax(g, (d - top(w) + m * (fold(w) - yy)) / np.sqrt(1 + m * m), soft * sk.ramp(0.0, 0.3, m) + 1e-5) * 1.0
            k = 0.003 + 0.009 * sk.ramp(0.0, -0.035, yy - self.mid[1])
            return sk.smax(g, poly.sd(w, yy, 0.5) - 0.0011, k)
        self.body = sk.Body(f)
        self.outline = self.world(self.O[:, 0], self.O[:, 1], np.zeros(len(self.O)))
        self.top = top

    def local(self, P):
        P = np.asarray(P, float)
        x, z = P[..., 0] - self.at[0], P[..., 2] - self.at[1]
        w = x * self.c - z * self.s
        return np.stack([w, P[..., 1], x * self.s + z * self.c - self.back(w)], -1)

    def world(self, w, y, d):
        w, y, d = np.broadcast_arrays(np.asarray(w, float), np.asarray(y, float), np.asarray(d, float) + self.back(np.asarray(w, float)))
        return np.stack([self.at[0] + w * self.c + d * self.s, y, self.at[1] - w * self.s + d * self.c], -1)


def around(c, t):
    """a value that changes smoothly round a ring: constant, cos, sin, cos 2, sin 2, … of the angle t"""
    t = np.asarray(t, float)
    return sum((v * (1.0 if k == 0 else np.cos((k + 1) // 2 * t) if k % 2 else np.sin(k // 2 * t)) for k, v in enumerate(c)), 0 * t)


def spout(rim, out, joint, up, a, b, belly=0.0, rows=28):
    """
    A housing as one smooth tube: from the line of its opening round the bend into the ring of its joint (a door mirror that runs
    out into its arm; a box and an arm as two bodies always show where they meet). rim, joint: rings with equal counts of points
    that belong together; out, up: the directions in which the tube leaves them (one each, or one per point), a, b: how far it
    keeps to them (m), belly: how far its middle stands out beyond that. → rows × columns of points; `add_housing(shell=…)`
    """
    rim, joint = np.asarray(rim, float), np.asarray(joint, float)
    out, up = (np.broadcast_to(np.asarray(v, float), rim.shape) for v in (out, up))
    a, b, belly = (np.broadcast_to(np.asarray(v, float), len(rim))[:, None] for v in (a, b, belly))
    p, q = rim + a * out, joint + b * up
    m = 0.5 * (p + q) + belly * unit(out + up)
    t = np.linspace(0, 1, rows)[:, None, None]
    s = 1 - t
    return s ** 4 * rim + 4 * t * s ** 3 * (rim + 0.75 * (p - rim)) + 6 * t * t * s * s * m + 4 * t ** 3 * s * (joint + 0.75 * (q - joint)) + t ** 4 * joint


def tube(V):
    """a skin over rows × columns of points, closed round the columns, with the rows' own smooth normals; it looks outwards"""
    V = np.asarray(V, float)
    n = np.cross(np.gradient(V, axis=0), np.roll(V, -1, 1) - np.roll(V, 1, 1))
    n = unit(n)
    n = n if (n * (V - V.mean(1, keepdims=True))).sum() > 0 else -n
    T = pk.grid_tris(*V.shape[:2], False, True)
    P, N = V.reshape(-1, 3), n.reshape(-1, 3)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    return P, N, T[:, ::-1] if (fn * N[T].sum(1)).sum() < 0 else T


def add_housing(soup, h, lip=0.0075, sunk_=0.0100, mirror='mirror_chrome', frame='satin_black', opening=None, shell=None, **k):
    """
    The dome cut along its outline, its lip turned in, the black frame and the glass `sunk_` behind it. opening: the glass'
    opening (w, y) where the back is more than a rim (a housing that runs on to its arm); chart, holes, …: `panel`'s for the dome;
    shell: the housing's skin as rows of points, the first the opening's line (`spout`), in place of the dome
    """
    c = h.mid
    if shell is not None:
        line = np.asarray(shell[0], float)
        soup.add('paint', tube(shell), both=True, group='mirror')
    else:
        G = k.pop('chart', None) or sk.Globe(h.world(c[0], c[1], 0.012), 1, 0.13)
        k = {'h': 0.040, 'tol': 0.0003, 'bend': 2.2, 'turn': 20.0, 'lmin': 0.004, **k}
        line = pk.snap(h.body, sk.resample(h.outline, 0.004, closed=True))
        rows = []
        if h.fold is not None:
            w = np.linspace(h.O[:, 0].min() + 0.012, h.O[:, 0].max() - 0.012, 60)
            for o in (-0.014, -0.007, 0.0, 0.007, 0.014):
                rows.append(pk.snap(h.body, h.world(w, h.fold(w) + o, h.top(w))))
            rows = [rows]
        soup.add('paint', arrays(pk.panel(h.body, G, loop_of(line, pk.raw()), creases=rows, **k)), both=True, group='mirror')
    q = h.local(line)
    t = unit(np.roll(q, -1, 0) - np.roll(q, 1, 0))[:, :2]
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    n = n if (n * (c - q[:, :2])).sum() > 0 else -n
    row = lambda s, d: h.world(q[:, 0] + n[:, 0] * s, q[:, 1] + n[:, 1] * s, np.full(len(q), d))
    back = h.world(0.0, 0.0, -1.0) - h.world(0.0, 0.0, 0.0)
    a = np.linspace(0, math.pi / 2, 4)
    if opening is not None:
        o = np.asarray(opening, float)
        m = o.mean(0)
        o = o[np.argsort(np.arctan2(o[:, 1] - m[1], o[:, 0] - m[0]))]
        at, r = np.arctan2(o[:, 1] - m[1], o[:, 0] - m[0]), np.hypot(*(o - m).T)
        b = np.arctan2(q[:, 1] - m[1], q[:, 0] - m[0])
        rr = np.interp(b, np.concatenate([at - 2 * math.pi, at, at + 2 * math.pi]), np.tile(r, 3))
        e = m + np.stack([np.cos(b), np.sin(b)], 1) * rr[:, None]
        rim = 0.0045
        rows = [row(rim * (1 - math.cos(x)), -rim * math.sin(x)) for x in a]
        inner = lambda s, d: h.world(e[:, 0] - np.cos(b) * s, e[:, 1] - np.sin(b) * s, np.full(len(q), d))
        rows += [inner(-0.0016, -rim), inner(0.0, -rim + 0.0012)]
        soup.add('paint', facing(pk.loft(np.array(rows), True, deg=70), back), both=True, group='mirror')
        rows = [inner(0.0, -rim + 0.0012), inner(0.0012, sunk_), inner(0.0050, sunk_ + 0.0005)]
        soup.add(frame, facing(pk.loft(np.array(rows), True, deg=40), back), both=True, group='mirror')
        soup.add(mirror, facing(pk.polygon(inner(0.0045, sunk_ - 0.0003)), back), both=True, group='mirror')
        return
    rows = [row(lip * 0.6 * (1 - math.cos(x)), -lip * 0.6 * math.sin(x)) for x in a] + [row(lip, -lip * 0.6)]
    soup.add('paint', facing(pk.loft(np.array(rows), True, deg=70), back), both=True, group='mirror')
    rows = [row(lip, -lip * 0.6), row(lip + 0.0015, sunk_), row(lip + 0.0050, sunk_ + 0.0005)]
    soup.add(frame, facing(pk.loft(np.array(rows), True, deg=40), back), both=True, group='mirror')
    soup.add(mirror, facing(pk.polygon(row(lip + 0.0045, sunk_ - 0.0003)), back), both=True, group='mirror')


# ---------------------------------------------------------------------------------------------------- moving parts about

def moved(part, R=None, t=(0.0, 0.0, 0.0)):
    P, N, T = part[:3]
    if R is not None:
        R = np.asarray(R, float)
        P, N = P @ R.T, N @ R.T
    return (P + np.asarray(t, float), N, T, *part[3:])


def round_x(part, n, phase=0.0):
    """n copies of a part turned round the x axis"""
    out = []
    for k in range(n):
        out.append(moved(part, pk.rot((1, 0, 0), phase + 360.0 * k / n)))
    r = pk.join([o[:3] for o in out])
    return r if len(part) == 3 else (*r, np.concatenate([o[3] for o in out]))


HALF = np.array([[-1.0, 0, 0], [0, 1, 0], [0, 0, -1.0]])                 # a left wheel's part for the right side (turned, not mirrored)


# ---------------------------------------------------------------------------------------------------- wheels

def wheel_star(face, sides, r_in, r_out, n, thick=0.026, roll=0.0045, seam=True, crown=None, relief=None, **k):
    """
    The spokes of a cast wheel as one smooth surface (left wheel, outer side +x): face(r) = how far out the middle of a
    spoke lies, sides [(r, half angle in degrees)] = the edge of the window beside a spoke from its hub end out to the
    rim, crown(r) = how far the surface falls towards that edge, relief(r, q) = what stands out of it (q: 0 in the spoke's
    middle … 1 at its edge). One spoke pointing up, repeated n times.
    """
    step = 2 * math.pi / n
    S = sk.Curve(*sides) if not callable(sides) else sides
    fall = crown or (lambda r: 0.003)

    def f(x, y, z):
        r = np.hypot(y, z)
        a = np.arctan2(z, y)
        a = (a + step / 2) % step - step / 2
        w = np.radians(np.interp(r, [s[0] for s in sides], [s[1] for s in sides]))
        q = np.clip(np.abs(a) / w, 0, 1.6)
        return x - face(r) + fall(r) * q * q - (relief(r, q) if relief else 0.0)

    body = sk.Body(f)
    pol = lambda r, a: np.stack([np.full(np.shape(a), 0.0), np.asarray(r) * np.cos(a), np.asarray(r) * np.sin(a)], -1)

    def on(P):
        P = np.array(P, float)
        P[:, 0] = 0.0
        O = P + np.array([0.3, 0, 0])
        return body.shoot(O, np.broadcast_to([-1.0, 0, 0], O.shape), 0.0, 0.4, 40)

    pts = np.array(sides, float)
    cart = pol(pts[:, 0], np.radians(pts[:, 1]))[:, 1:]
    cur = sk.through(cart, step=0.0015)
    right = np.concatenate([np.zeros((len(cur), 1)), cur], 1)
    left = right * np.array([1, 1, -1.0])
    a0, a1 = step / 2, math.atan2(cur[-1, 1], cur[-1, 0])
    inner = pol(np.full(40, r_in), np.linspace(-a0, a0, 40))
    outer = pol(np.full(24, r_out), np.linspace(a1, -a1, 24))
    up = lambda s: pol(np.linspace(r_in, pts[0, 0], 12), np.full(12, s * a0))
    win = pk.raw(roll, thick, to=(-1, 0, 0))
    hub = pk.raw(0.0, 0.004, gap=0.0004, flat=True) if seam else CUT
    loop = sk.chain((on(inner), hub), (on(up(1)), CUT), (on(right), win), (on(outer), CUT), (on(left)[::-1], win), (on(up(-1))[::-1], CUT), near=0.003)
    k = {'h': 0.024, 'tol': 0.0002, 'bend': 3.0, 'turn': 22.0, 'lmin': 0.004, **k}
    return round_x(arrays(pk.panel(body, sk.Flat('x', 1, 0.3, 0.5), loop, **k)), n), body


def wheel_face(face, side, r_out, n, roll=0.0065, thick=0.0230, relief=None, wells=(), well=None, rings=(), cut=False, **k):
    """
    The face of a cast wheel as one smooth surface out to its rim (left wheel, outer side +x), the windows between its n spokes
    cut out: face(r) = how far out it lies, side [(r, a spoke's half angle in degrees)] from the window's inner end (half the
    pitch) out to its outer one, relief(r, s) = what stands out of it (s: metres beside a spoke's middle), wells: [closed
    outlines (y, z)] of more holes with the edge `well`; rings: radii at which the mesh gets rows (the lip). The first spoke points up (+y).
    cut: the windows are only cut out (their flanks: `window_flanks`).
    """
    step = 2 * math.pi / n
    rs, hs = np.array([s[0] for s in side], float), np.radians([s[1] for s in side])

    def f(x, y, z):
        r = np.hypot(y, z)
        a = (np.arctan2(z, y) + step / 2) % step - step / 2
        return x - face(r) - (relief(r, np.abs(a) * r) if relief else 0.0)
    body = sk.Body(f)

    def on(yz):
        O = np.concatenate([np.full((len(yz), 1), 0.3), np.asarray(yz, float)], 1)
        return body.shoot(O, np.broadcast_to([-1.0, 0, 0], O.shape), 0.0, 0.4, 40)
    b = step / 2 - hs
    half_ = np.stack([rs * np.cos(b), rs * np.sin(b)], 1)
    o = sk.through(np.vstack([half_, half_[-2:0:-1] * [1, -1]]), step=0.0015, closed=True)
    win = CUT if cut else pk.raw(roll, thick, to=(-1, 0, 0), seg=4)
    turn_ = lambda q, t: np.stack([q[:, 0] * math.cos(t) - q[:, 1] * math.sin(t), q[:, 0] * math.sin(t) + q[:, 1] * math.cos(t)], 1)
    holes = [loop_of(on(turn_(o, (i + 0.5) * step)), win) for i in range(n)] + [loop_of(on(q), well) for q in wells]
    round_ = lambda r, n=180: on(np.stack([r * np.cos(np.arange(n + 1) * 2 * math.pi / n), r * np.sin(np.arange(n + 1) * 2 * math.pi / n)], 1))
    k = {'h': 0.030, 'tol': 0.0003, 'bend': 4.0, 'turn': 24.0, 'lmin': 0.004, 'lmax': 0.030, **k}
    return pk.panel(body, sk.Flat('x', 1, 0.3, 0.5), loop_of(round_(r_out)[:-1], CUT), holes, creases=[[round_(r) for r in rings]] if rings else (), **k), body


def window_flanks(body, side, hole, n, mid, deep, soft=0.25, rows=8, m=60, back=0.006, over=0.003):
    """
    The slanting flanks of a cast wheel's windows as patches of rings (`wheel_face` with cut=True leaves the openings): from
    the opening at the face (side: as there) inwards and back to the smaller hole at the spokes' back.
    hole: [(how far out from the wheel's middle, half width)] of the hole's outline in the window's own frame, from its outer
    end to its inner one; mid: how far out the window's middle lies; deep(a): the hole's depth under the face over the bearing
    a round that middle (0 = outwards, pi = towards the hub); soft: how soft the face bends over (0 = a crisp edge); back: how
    far the wall goes on straight behind the hole. → [(P, N, T)] for the n windows, the first one half a pitch from +y.
    """
    step = 2 * math.pi / n
    rs, b = np.array([s[0] for s in side], float), step / 2 - np.radians([s[1] for s in side])
    A = np.stack([rs * np.cos(b), rs * np.sin(b)], 1)
    ring = lambda q: sk.through(np.vstack([q, q[-2:0:-1] * [1, -1]]), step=0.0015, closed=True)
    A, B = ring(A), ring(np.array(hole, float))

    def reach(q, a):
        d = q - [mid, 0]
        t = np.arctan2(d[:, 1], d[:, 0])
        o = np.argsort(t)
        t, r = t[o], np.hypot(d[:, 0], d[:, 1])[o]
        return np.interp(a, np.concatenate([t - 2 * math.pi, t, t + 2 * math.pi]), np.tile(r, 3))
    q = sk.resample(np.vstack([A, A[:1]]), float(np.linalg.norm(np.diff(np.vstack([A, A[:1]]), axis=0), axis=1).sum()) / m)[:-1]
    a = np.arctan2(q[:, 1], q[:, 0] - mid)
    ra, rb = reach(A, a), reach(B, a)
    H = np.asarray(deep(np.abs(a)), float)
    at = lambda r: np.stack([mid + r * np.cos(a), r * np.sin(a)], 1)
    c, s = math.cos(step / 2), math.sin(step / 2)

    def on(yz):
        w = np.stack([yz[:, 0] * c - yz[:, 1] * s, yz[:, 0] * s + yz[:, 1] * c], 1)        # (the first window's own bearing)
        O = np.concatenate([np.full((len(w), 1), 0.3), w], 1)
        return body.shoot(O, np.broadcast_to([-1.0, 0, 0], O.shape), 0.0, 0.4, 40)
    V = [on(at(ra + over)) - [0.0004, 0, 0], on(at(ra))]
    f = lambda u: (np.sqrt(u * u + soft * soft) - soft) / (math.sqrt(1 + soft * soft) - soft)
    for u in np.linspace(0, 1, rows + 1)[1:] ** 1.15:
        V.append(on(at(ra + (rb - ra) * u)) - np.stack([H * f(u), 0 * H, 0 * H], 1))
    V.append(V[-1] - [back, 0, 0])
    V = np.array(V)
    N = unit(np.cross(np.gradient(V, axis=0), np.roll(V, -1, 1) - np.roll(V, 1, 1)))
    e = body.normal(V[1])
    N = N * (1.0 if (N[1] * e).sum() > 0 else -1.0)
    N[0] = N[1] = e
    T = pk.grid_tris(len(V), len(a), False, True)
    P, N = V.reshape(-1, 3), N.reshape(-1, 3)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    T = T[:, ::-1] if (fn * N[T].sum(1)).sum() < 0 else T
    return [moved((P, N, T), pk.rot((1, 0, 0), math.degrees(k * step))) for k in range(n)]


def caliper(soup, node, r_disc, x_face, thick, mid, half, r_in, material='cal_gold', text=None, text_mat='cal_text', boss=0, seg=26, side=1, cap=0.733):
    """
    A fixed caliper cast in one piece astride the disc (left wheel, outer side +x): mid = its middle's bearing from the
    front (degrees, + = up), half = half its length in degrees; two swellings over the pistons, a flat field between them
    for the maker's name (cap: see `letters`), the bridge open in the middle.
    """
    xi = x_face - thick
    A = np.linspace(-1, 1, seg + 1)
    ro = r_disc + 0.013

    def section(q, out):
        """rows (r, x) of one half over the length q −1 … 1"""
        e = np.abs(q)
        lo = r_in + 0.030 * sk.ramp(0.62, 1.0, e) ** 1.2
        hi = ro - 0.014 * sk.ramp(0.72, 1.0, e)
        swell = 0.0055 * np.exp(-((e - 0.52) / 0.22) ** 2)
        t = (0.036 + swell - 0.010 * sk.ramp(0.80, 1.0, e))
        rr = lambda u: lo + (hi - lo) * u
        prof = [(0.00, 0.0055), (0.00, t * 0.55), (0.05, t * 0.86), (0.14, t), (0.60, t + 0.0010), (0.82, t * 0.94), (0.95, t * 0.74), (1.00, t * 0.40), (1.00, -0.001)]
        return [(rr(u), (x_face + d) if out else (xi - d)) for u, d in prof]

    for out in (True, False):
        S = []
        for q in A:
            b = math.radians(mid + half * q)
            row = section(np.float64(q), out)
            S.append([(x, r * math.sin(b), r * math.cos(b)) for r, x in row])
        P, N, T = pk.loft(np.array(S), closed=False, deg=42)
        ends = [pk.polygon(np.array(S[0])), pk.polygon(np.array(S[-1]))]
        c = np.array(S).reshape(-1, 3).mean(0)
        parts = []
        for p, n_, t in [(P, N, T), *ends]:
            fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
            if dot(fn, p[t].mean(1) - c).sum() < 0:
                n_, t = -n_, t[:, ::-1]
            parts.append((p, n_, t))
        soup.add(material, pk.join(parts), node=node)
    # the bridge over the disc's edge: two arches at the ends, a rib in the middle
    for a, b in ((-0.98, -0.55), (-0.10, 0.10), (0.55, 0.98)):
        S = []
        for q in np.linspace(a, b, 7):
            t = math.radians(mid + half * q)
            h = ro - 0.014 * float(sk.ramp(0.72, 1.0, abs(q)))
            row = [(xi - 0.012, h - 0.010), (xi - 0.012, h - 0.002), (xi - 0.004, h + 0.004), (x_face + 0.004, h + 0.004), (x_face + 0.012, h - 0.002), (x_face + 0.012, h - 0.010)]
            S.append([(x, r * math.sin(t), r * math.cos(t)) for x, r in row])
        p, n_, t = pk.loft(np.array(S), closed=True, caps=(True, True), deg=40)
        c = np.array(S).reshape(-1, 3).mean(0)
        fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
        if dot(fn, p[t].mean(1) - c).sum() < 0:
            n_, t = -n_, t[:, ::-1]
        soup.add(material, (p, n_, t), node=node)
    at = lambda r, deg, x: np.array([x, r * math.sin(math.radians(deg)), r * math.cos(math.radians(deg))])
    # pads, pins, bleeders
    for x0, x1 in ((xi - 0.0085, xi - 0.0008), (x_face + 0.0008, x_face + 0.0085)):
        S = []
        for q in np.linspace(-0.70, 0.70, 9):
            t = mid + half * q
            S.append([at(r_in + 0.010, t, x0), at(r_in + 0.010, t, x1), at(r_disc + 0.002, t, x1), at(r_disc + 0.002, t, x0)])
        soup.add('pad', pk.loft(np.array(S), True, (True, True), 40), node=node)
    for q in (-0.36, 0.36):
        t = mid + half * q
        soup.add('cal_bolt', pk.tube([at(ro - 0.006, t, xi - 0.030), at(ro - 0.006, t, x_face + 0.030)], 0.0026, 8), node=node)
    for q in (0.90, -0.90):
        t = mid + half * q
        p = at(ro - 0.018, t, x_face + 0.020)
        soup.add('cal_bolt', pk.tube([p, p + unit(at(1, t, 0)) * 0.020], [0.0045, 0.0040], 6), node=node)
    for k in range(boss):
        t = mid + (0 if boss == 1 else half * (-0.5 + k))
        soup.add(material, turn([(0.024, 0.0), (0.024, 0.006), (0.0215, 0.0085), (0.0, 0.0095)][::1], at((r_in + ro) / 2 - 0.002, t, x_face + 0.034), (1, 0, 0), 20, deg=35)[:3], node=node)
    if text:
        r0 = (r_in + ro) / 2 + 0.004

        def place(u, v, h):
            t = np.radians(mid) - side * u / r0
            r = r0 + v
            return np.stack([x_face + 0.0373 + h, r * np.sin(t), r * np.cos(t)], -1)

        soup.add(text_mat, letters(text, 0.0125, place, -0.001, 0.0012, spacing=1.08, cap=cap), node=node)


# ---------------------------------------------------------------------------------------------------- pictures (numpy, sRGB 0 … 1, row 0 = bottom)

def grid_uv(w, h):
    return np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def diamonds(size=256, nx=4, ny=8, wire=0.16):
    """expanded metal: rhombic holes between slanted strands, tileable: (rgb, height 0 … 1)"""
    U, V = grid_uv(size, size)
    a, b = U * nx, V * ny
    s = np.abs(((a + b) % 1.0) - 0.5) * 2
    t = np.abs(((a - b) % 1.0) - 0.5) * 2
    m = np.maximum(s, t)                                                     # 1 on a strand's middle
    k = smooth(1 - wire * 2.0, 1 - wire * 0.9, m)
    return k


def prisms(w, h, nx, ny, depth=0.35):
    """a lens of small prisms as a height field (0 … 1), ribs across and up"""
    U, V = grid_uv(w, h)
    return 0.5 * (0.5 + 0.5 * np.cos(2 * np.pi * U * nx)) + 0.5 * (0.5 + 0.5 * np.cos(2 * np.pi * V * ny))


def _normal(hm, step):
    """a tangent-space normal picture from heights in metres"""
    hu = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) / (2 * step)
    hv = (np.roll(hm, -1, 0) - np.roll(hm, 1, 0)) / (2 * step)
    n = np.stack([-hu, -hv, np.ones_like(hm)], -1)
    return (n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5).astype(np.float32)


def rgb(hex_colour):
    h = hex_colour.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def punched(size, pitch, hole, tile):
    """a plate with round holes in rows (pitch, hole diameter and the tile's side in metres): 1 = metal"""
    U, V = grid_uv(size, size)
    nx, ny = max(1, round(tile / pitch)), 2 * max(1, round(tile / (pitch * 2 * 0.866)))
    x, y = U * nx, V * ny
    row = np.floor(y)
    fx = ((x + 0.5 * (row % 2)) % 1.0 - 0.5) * tile / nx
    fy = (y % 1.0 - 0.5) * tile / ny
    return smooth(hole / 2 - 0.0002, hole / 2 + 0.0002, np.hypot(fx, fy))


def mesh_look(k, step, high, margin=12, metal='#1a1b1d', deep='#020203'):
    """(colour, roughness, metalness, orm, normal) of a mesh whose metal is where k = 1, with the picture's own repeat round it"""
    k = np.pad(k, margin, mode='wrap')
    col = rgb(deep) + (rgb(metal) - rgb(deep)) * k[..., None]
    orm = np.stack([0.25 + 0.75 * k, 0.95 - 0.50 * k, 0.2 * k], -1).astype(np.float32)
    return col.astype(np.float32), 0.5, 0.0, orm, _normal(k * high, step)


def ribbed(w, h, nx, ny, colour, metal=0.45, amber=None):
    """a moulded lens: upright ribs crossed by a few level ones, the mirror behind it, an amber bulb's tint in a part of its width"""
    U, V = grid_uv(w, h)
    a, b = (U * nx) % 1.0 - 0.5, (V * ny) % 1.0 - 0.5
    hm = (0.25 - a * a) * 4 * 0.0009 + (0.25 - b * b) * 4 * 0.0006
    line = np.maximum(smooth(0.36, 0.5, np.abs(a)) * 0.45, smooth(0.42, 0.5, np.abs(b)) * 0.60)
    glow = 0.72 + 0.28 * np.cos((U - 0.5) * math.pi) * np.cos((V - 0.5) * math.pi)
    col = rgb(colour) * (glow * (1 - line))[..., None]
    if amber:
        t = (smooth(amber[0] - 0.16, amber[0] + 0.05, U) * 0.75)[..., None]
        col = col * (1 - t) + rgb('#a5702a') * (glow * (1 - line))[..., None] * t
    e = smooth(0.0, 0.035, np.minimum(np.minimum(U, 1 - U), np.minimum(V, 1 - V) * h / w * 2))
    col = col * (0.35 + 0.65 * e)[..., None]
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.12), np.full_like(U, metal)], -1).astype(np.float32)
    return col.astype(np.float32), 0.12, metal, orm, _normal(hm, 0.115 / w)


def ringed(w, h, rings, colour):
    """a round lens in polar form (u round, v from its rim to its middle): fine steps, brighter in the middle"""
    U, V = grid_uv(w, h)
    s = (V * rings) % 1.0
    col = rgb(colour) * (0.62 + 0.38 * V + 0.16 * smooth(0.75, 1.0, s) - 0.10)[..., None]
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.16), np.zeros_like(U)], -1).astype(np.float32)
    return np.clip(col, 0, 1).astype(np.float32), 0.16, 0.0, orm, _normal(s * 0.0006, 0.04 / h)


def stippled(size, n):
    """a clear dome pressed full of small lenses (its own square)"""
    U, V = grid_uv(size, size)
    a, b = (U * n + 0.5 * (np.floor(V * n) % 2)) % 1.0 - 0.5, (V * n) % 1.0 - 0.5
    d = np.hypot(a, b)
    hm = np.sqrt(np.clip(0.25 - d * d, 0, 1)) * 0.0022
    col = rgb('#9aa0a4') * (0.40 + 0.75 * np.clip(1 - d * 1.9, 0, 1))[..., None]
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.10), np.full_like(U, 0.55)], -1).astype(np.float32)
    return np.clip(col, 0, 1).astype(np.float32), 0.10, 0.55, orm, _normal(hm, 0.053 / size)
