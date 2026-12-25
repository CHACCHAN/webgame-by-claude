"""
Bodywork from a cage: corners read off photographs, faces between them, sharp edges where the real panel has a crease (the Ninja H2:
flat fields between crisp lines, which a fitted skin rounds off).

  net = Cage(points, faces, sharp).net(3)            points {name: (x, y, z)}, faces ['a b c d', …] counterclockwise seen from outside
                                                     (or in any sense with `out`, the direction they are seen from), sharp {'a b c': n}: the
                                                     edges along that way stay sharp for n steps (INF: a line)
  panel(soup, 'paint', net, group='upper')           the net with a rolled rim and a return behind it: it has a thickness, and the
                                                     gap beside the next panel is there of itself

The net is subdivided after Catmull and Clark: a corner that belongs to one face only stays where it was read, every other
one is drawn a little inwards (read a crease's corners and name the crease).
"""
import math

import numpy as np

import panelkit as pk

INF = 99


class Cage:
    def __init__(self, points, faces, sharp=None, corners='', out=None):
        self.names = list(points)
        at = {n: i for i, n in enumerate(self.names)}
        self.P = np.array([points[n] for n in self.names], float)
        self.F = [[at[n] for n in f.split()] for f in faces]
        self.S = {}
        for way, n in (sharp or {}).items():
            w = [at[k] for k in way.split()]
            for a, b in zip(w[:-1], w[1:]):
                self.S[(min(a, b), max(a, b))] = n
        self.C = {at[n] for n in corners.split()}
        if out is not None:
            self._turn(out)

    def _turn(self, out):
        """every face the same way round as its neighbours, the whole seen from `out`: a direction, or a function of a place that gives one"""
        side = {}
        for i, f in enumerate(self.F):
            for a, b in zip(f, f[1:] + f[:1]):
                side.setdefault((min(a, b), max(a, b)), []).append((i, a < b))
        done, parts = {}, []
        for i in range(len(self.F)):
            if i in done:
                continue
            done[i], heap, part = False, [i], [i]
            while heap:
                j = heap.pop()
                f = self.F[j]
                for a, b in zip(f, f[1:] + f[:1]):
                    for k, way in side[(min(a, b), max(a, b))]:
                        if k not in done:
                            done[k] = done[j] ^ (way == (a < b))
                            heap.append(k)
                            part.append(k)
            parts.append(part)
        self.F = [f[::-1] if done[i] else f for i, f in enumerate(self.F)]
        for part in parts:
            n = 0.0
            for i in part:
                P = self.P[self.F[i]]
                m = P.mean(0)
                a = 0.5 * sum(np.cross(P[k] - m, P[(k + 1) % len(P)] - m) for k in range(len(P)))
                n += float(a @ np.asarray(out(m) if callable(out) else out, float))
            if n < 0:
                for i in part:
                    self.F[i] = self.F[i][::-1]

    def net(self, levels=3):
        P, F, S, C = self.P, self.F, dict(self.S), set(self.C)
        seen = {}
        for f in F:
            for v in f:
                seen[v] = seen.get(v, 0) + 1
        C |= {v for v, n in seen.items() if n == 1}
        own = list(range(len(F)))
        for _ in range(levels):
            P, F, S, own = _step(P, F, S, C, own)
        return Net(P, np.array(F, int), np.array(own, int), S)


def _step(P, F, S, C, own):
    E, faces_of, edges_of = {}, [], {}
    fp = np.array([P[f].mean(0) for f in F])
    for i, f in enumerate(F):
        for a, b in zip(f, f[1:] + f[:1]):
            k = (min(a, b), max(a, b))
            if k not in E:
                E[k] = len(E)
                faces_of.append([])
                edges_of.setdefault(a, []).append(k)
                edges_of.setdefault(b, []).append(k)
            faces_of[E[k]].append(i)
    n, m = len(P), len(E)
    ep = np.empty((m, 3))
    for k, i in E.items():
        mid = (P[k[0]] + P[k[1]]) / 2
        ep[i] = mid if len(faces_of[i]) < 2 or S.get(k, 0) >= 1 else (P[k[0]] + P[k[1]] + fp[faces_of[i]].sum(0)) / 4
    vp = P.copy()
    for v, ks in edges_of.items():
        hard = [k for k in ks if len(faces_of[E[k]]) < 2 or S.get(k, 0) >= 1]
        if v in C or len(hard) > 2:
            continue
        if len(hard) == 2:
            o = [k[0] if k[1] == v else k[1] for k in hard]
            vp[v] = (6 * P[v] + P[o[0]] + P[o[1]]) / 8
        else:
            q = {f for k in ks for f in faces_of[E[k]]}
            r = np.mean([(P[k[0]] + P[k[1]]) / 2 for k in ks], axis=0)
            w = len(ks)
            vp[v] = (fp[sorted(q)].mean(0) + 2 * r + (w - 3) * P[v]) / w
    out, whose = [], []
    for i, f in enumerate(F):
        c = n + m + i
        e = [n + E[(min(a, b), max(a, b))] for a, b in zip(f, f[1:] + f[:1])]
        for j, v in enumerate(f):
            out.append([v, e[j], c, e[j - 1]])
            whose.append(own[i])
    T = {}
    for k, s in S.items():
        if s > 0 and k in E:
            e = n + E[k]
            for v in k:
                T[(min(v, e), max(v, e))] = s if s >= INF else s - 1
    return np.concatenate([vp, ep, fp]), out, T, whose


class Net:
    """P (n, 3), Q quads (m, 4), own: the cage's face each quad comes from"""

    def __init__(self, P, Q, own, S):
        self.P, self.Q, self.own, self.S = P, Q, own, S

    def triangles(self, keep=None):
        Q = self.Q if keep is None else self.Q[keep]
        # the shorter diagonal, so that a warped quad does not stand out of its field
        a = np.linalg.norm(self.P[Q[:, 0]] - self.P[Q[:, 2]], axis=1) <= np.linalg.norm(self.P[Q[:, 1]] - self.P[Q[:, 3]], axis=1)
        one = np.where(a[:, None], Q[:, [0, 1, 2]], Q[:, [0, 1, 3]])
        two = np.where(a[:, None], Q[:, [0, 2, 3]], Q[:, [1, 2, 3]])
        return np.concatenate([one, two])

    def normals(self):
        """a smooth normal per corner of the net (the rim is built on them)"""
        T = self.triangles()
        A = self.P[T]
        n = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0])
        N = np.zeros_like(self.P)
        for k in range(3):
            np.add.at(N, T[:, k], n)
        return pk.unit(N)

    def rims(self):
        """the outline as closed loops of corners, in the faces' own sense"""
        Q = self.Q
        E = np.concatenate([Q[:, [0, 1]], Q[:, [1, 2]], Q[:, [2, 3]], Q[:, [3, 0]]])
        have = {(a, b) for a, b in E.tolist()}
        after = {}
        for a, b in E.tolist():
            if (b, a) not in have:
                after.setdefault(a, []).append(b)
        loops = []
        while after:
            a = next(iter(after))
            way = [a]
            while True:
                nxt = after[way[-1]]
                b = nxt.pop()
                if not nxt:
                    del after[way[-1]]
                if b == way[0]:
                    break
                way.append(b)
            loops.append(np.array(way))
        return loops

    def moved(self, by):
        """the net pushed along its normals (negative: inwards)"""
        return Net(self.P + self.normals() * by, self.Q, self.own, self.S)

    def shoot(self, O, d):
        """where rays from O (n, 3) along one direction d meet the net first → (points, normals); nan where they miss"""
        T, V, N = self.triangles(), self.P, self.normals()
        d = pk.unit(np.asarray(d, float))
        a, e1, e2 = V[T[:, 0]], V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]
        h = np.cross(d, e2)
        det = (e1 * h).sum(1)
        ok = np.abs(det) > 1e-12
        a, e1, e2, h, det, T = a[ok], e1[ok], e2[ok], h[ok], det[ok], T[ok]
        at, up = np.full((len(O), 3), np.nan), np.full((len(O), 3), np.nan)
        for i, o in enumerate(np.asarray(O, float)):
            s = o - a
            u = (s * h).sum(1) / det
            q = np.cross(s, e1)
            v, t = q @ d / det, (e2 * q).sum(1) / det
            hit = (u > -1e-6) & (v > -1e-6) & (u + v < 1 + 1e-6) & (t > 0)
            if hit.any():
                k = np.where(hit, t, np.inf).argmin()
                at[i] = o + d * t[k]
                up[i] = (1 - u[k] - v[k]) * N[T[k, 0]] + u[k] * N[T[k, 1]] + v[k] * N[T[k, 2]]
        return at, pk.unit(up)

    def distance(self, P):
        """from the outline, along straight lines"""
        w = self.rims()
        if not len(w):                                                         # closed all round
            return np.full(len(P), 1.0)
        W = np.concatenate([self.P[i] for i in w])
        out = np.empty(len(P))
        for i in range(0, len(P), 2000):
            out[i:i + 2000] = np.sqrt(((P[i:i + 2000, None] - W[None]) ** 2).sum(-1)).min(1)
        return out


def rim(net, r=0.0035, depth=0.007, steps=3, inside=0.0):
    """the rolled edge round a net's outline → (P, N, T, distance down into the gap); inside: a flange turned back under the panel, this wide"""
    N = net.normals()
    Ps, Ns, Ts, Ds, base = [], [], [], [], 0
    for w in net.rims():
        P, n = net.P[w], N[w]
        d1 = pk.unit(P - np.roll(P, 1, 0))
        d2 = pk.unit(np.roll(P, -1, 0) - P)
        o1, o2 = pk.unit(np.cross(d1, n)), pk.unit(np.cross(d2, n))
        o = pk.unit(o1 + o2)
        wide = 1.0 / np.clip(pk.dot(o, o1), 0.45, 1.0)
        rows = [(r * math.sin(a), -r * (1 - math.cos(a)), math.sin(a), math.cos(a)) for a in np.linspace(0, math.pi / 2, steps + 1)]
        rows.append((r, -r - depth, 1.0, 0.0))
        if inside:
            rows += [(r, -r - depth, 0.0, -1.0), (r - inside, -r - depth, 0.0, -1.0)]
        k = len(w)
        R = np.stack([P + o * (wide * a)[:, None] + n * b for a, b, _, _ in rows])
        M = np.stack([pk.unit(o * s + n * c) for _, _, s, c in rows])
        for j in range(len(rows) - 1):
            if inside and j == steps + 1:
                continue
            a = base + j * k + np.arange(k)
            b = base + j * k + (np.arange(k) + 1) % k
            Ts += [np.stack([a, a + k, b + k], 1), np.stack([a, b + k, b], 1)]
        Ps.append(R.reshape(-1, 3))
        Ns.append(M.reshape(-1, 3))
        Ds.append(np.repeat([max(0.0, 0.0008 - abs(b) * 0.25) if j <= steps else -0.004 for j, (_, b, _, _) in enumerate(rows)], k))
        base += len(rows) * k
    return np.concatenate(Ps), np.concatenate(Ns), np.concatenate(Ts), np.concatenate(Ds)


def panel(soup, mat, net, group='', node='body', r=0.0035, depth=0.007, steps=3, deg=24.0, back='liner', inside=0.004, both=True, mirror=False, rim_mat=None, looks=None):
    """a panel: the net, its rolled rim, its back (`back`: a dark look, None = open); looks {cage face: material} for fields of another colour"""
    d = net.distance(net.P)
    uv = np.stack([np.ones(len(net.P)), pk.seam_v(d + 0.0008)], 1)
    named = sorted(set(looks.values())) if looks else []
    for m in [mat] + [k for k in named if k != mat]:
        keep = np.array([(looks or {}).get(int(f), mat) == m for f in net.own])
        if not keep.any():
            continue
        T = net.triangles(keep)
        P, N, F, U = pk.facet(net.P, T, deg, uv=uv[T])
        soup.add(m, (P, N, F), U, node=node, group=group, both=both, mirror=mirror)
    if len(net.rims()):
        P, N, T, D = rim(net, r, depth, steps, inside)
        soup.add(rim_mat or mat, (P, N, T), np.stack([np.ones(len(P)), pk.seam_v(D)], 1) if (rim_mat or mat) in pk.PAINTS else None, node=node, group=group + '_fold', both=both, mirror=mirror)
    if back:
        low = net.moved(-0.0028)
        soup.add(back, pk.facet(low.P, low.triangles(), 40.0, flip=True), node=node, group='liner', both=both, mirror=mirror)


def letters(word, height, font=None, shear=0.0, wide=1.0, res=2, spacing=1.0, fat=0.0):
    """
    a word lying flat (x, y, 0 under it … 1 on its face) in the middle round (0, 0), its capitals `height` high; fat: the strokes grown by this on
    every side (m). The size is asked of the font itself: fitkit's letters() count on 0.733 of it for a capital, Blender 5.2 draws those of the Noto CJK
    fonts at 0.26, others at 0.48 or 0.61
    """
    import bpy
    import fitkit as fk

    def flat(text, size, grow=0.0):
        cu = bpy.data.curves.new('letters', 'FONT')
        cu.body, cu.font, cu.size = text, bpy.data.fonts.load(font or fk.FONT, check_existing=True), size
        cu.space_character, cu.shear, cu.resolution_u, cu.extrude, cu.offset = spacing, shear, res, 0.5, grow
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
        return V, T

    V, T = flat(word, (height - 2 * fat) / np.ptp(flat('H', 1.0)[0][:, 1]), fat)
    P = np.stack([V[:, 0] * wide, V[:, 1] + fat - height / 2, (V[:, 2] > 0) * 1.0], 1)       # (the foot of the capitals at -height / 2)
    P[:, 0] -= (P[:, 0].min() + P[:, 0].max()) / 2
    T = T[(P[T][..., 2] > 0).any(1)]                                           # (nobody sees their backs)
    N = np.tile((0.0, 0.0, 1.0), (len(P), 1))
    top = (P[T][..., 2] > 0).all(1)
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    return P, N, T if f[top][:, 2].sum() > 0 else T[:, ::-1]


def lay(soup, mat, word, net, a, b, height, side=1, high=0.0009, shear=0.18, wide=1.0, group='letters', space=1.0, font=None, fat=0.0):
    """
    a word on a net from a to b (points of the bike's left side, as it is read there; side −1: the same word on the right side, readable again).
    `high`: how far its faces stand proud (raised letters get their walls)
    """
    a, b = np.asarray(a, float), np.asarray(b, float)
    m = np.array([side, 1, 1])
    a, b = (a, b) if side > 0 else (b * m, a * m)
    mid, e = (a + b) / 2, pk.unit(b - a)
    look = np.array([-side, 0, 0.0])
    _, n = net.shoot((mid - look * 0.3)[None], look)
    if np.isnan(n).any():
        print('LETTERS', word, 'miss the net')
        return
    n = n[0]
    up = pk.unit(np.cross(n, e))
    up = up if up[1] > 0 else -up
    P, N, T = letters(word, height, font, shear=shear, wide=wide, res=2, spacing=space, fat=fat)
    k = np.linalg.norm(b - a) / np.ptp(P[:, 0])
    if abs(k - 1) > 0.25:
        print('LETTERS', word, 'stretched by %.2f' % k)
    x = (P[:, 0] - (P[:, 0].max() + P[:, 0].min()) / 2) * k
    at, nn = net.shoot(mid + x[:, None] * e + P[:, 1:2] * up + n * 0.05, -n)
    if np.isnan(at).any():
        print('LETTERS', word, 'miss the net at', int(np.isnan(at).any(1).sum()), 'points of', len(at))
        keep = ~np.isnan(at[T]).any((1, 2))
        T = T[keep]
        at, nn = np.nan_to_num(at), np.where(np.isnan(nn), n, nn)
    # (P's own z is 0 under the ground and 1 on the letter's face)
    V = at + nn * (P[:, 2:3] * (high + 0.0004) - 0.0004)
    f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    top = (P[T][..., 2] > 0.5).all(1)
    if (f[top] * nn[T[top, 0]]).sum() < 0:
        T = T[:, ::-1]
    soup.add(mat, (V, nn, T), group=group)
