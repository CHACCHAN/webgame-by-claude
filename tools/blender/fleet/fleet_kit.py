"""
The town's vehicles, as they stand beside the player: a body out of a vehicle's own numbers, cut into panels, panes and lamps
by the kits the players' cars are made with (`../cars/surfkit.py`, `panelkit.py`).

A body is one formula (`Shape`): the plan's outline (`surfkit.Ring`), how far the skin lies inside it at every height, front,
side and tail in one table (`rows`), and what cuts it from above: roof, windscreen over bonnet, rear window over boot. Panels:
the side, the front and the tail round the corners, bonnet, roof. Between two of them that are one sheet of metal nothing
shows; shut lines are drawn: every corner knows how far the nearest one is, and the shader draws a line of 4 mm from that, as
sharp as the picture can show it and fainter the farther it is (`TownFleet.ts`).

Frame: the game's: metres, x = the vehicle's left, y up, z ahead, the origin on the ground under its middle.
"""
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'cars'))

import panelkit as pk  # noqa: E402
import skinkit as K  # noqa: E402
import surfkit as sk  # noqa: E402
from panelkit import CUT, Edge, raw  # noqa: E402
from skinkit import ARCH, GAP, HEM, REST  # noqa: E402

ramp = sk.ramp
SAME = raw(0.0, 0.004, flat=True)                                            # one sheet that is two meshes
RIM = raw(0.0035, 0.012)                                                     # the edge of an opening for a lamp, a grille
BLIND = raw(0.0, 0.0)

# how fine: near ones, and those from a dozen metres on
FINE = dict(tol=0.0014, bend=3.3, turn=28.0, lmax=0.10, thin=0.0004)
ROUGH = dict(tol=0.0060, bend=12.0, turn=55.0, lmax=0.36, thin=0.0025)
LEVEL = [FINE]
THIN = pk.thin


def fine():
    return LEVEL[0] is FINE


def set_level(rough):
    LEVEL[0] = ROUGH if rough else FINE
    pk.FINENESS.update({k: LEVEL[0][k] for k in ('tol', 'bend', 'turn', 'lmax')})
    tol0, far, k = LEVEL[0]['thin'], LEVEL[0]['lmax'], 3.5 if rough else 1.7
    # (how closely the lines are followed that a panel is cut and drawn along: the players' cars take it closer)
    pk.thin = lambda P, N, tol=0.0, lmax=0.030, turn=11.0, nturn=8.0: THIN(P, N, max(tol, tol0), min(lmax * k, far), turn * min(k, 2.4), nturn * min(k, 2.4))


class Shape:
    """
    plan: the outline from above, [(x, z)] from the front's middle round the left side to the tail's.
    rows: from the hem to the roof [(height, inset, crease, radius)], each of the first three a number or (front, side, tail), the side's a number
    or [(z, value)]; they go over into each other round the corners (`turn`: from where to where, 1 = the front corner, 2 = the rear one).
    roof, bonnet, boot: heights over z on the middle line, with `crown` (m lower at x = 1 m, squared); screen, back: z over the height, bent back by `bow`.
    """

    def __init__(self, plan, rows, roof, screen, bonnet=None, back=None, boot=None, crown=0.055, bow=0.16, edge=0.055, arches=(), lip=0.006, corner=(0.80, 0.80), cowl=0.02, turn=((0.62, 1.22), (1.80, 2.35)), extra=None):
        self.ring = sk.Ring(plan)
        C, at = self.ring.curve, self.ring.at
        half = C[:, 0].max()
        mid = 0.5 * (C[:, 1].max() + C[:, 1].min())
        f = np.nonzero((C[:, 0] > half * corner[0]) & (C[:, 1] > mid) & (at > 0))[0][0]
        r = np.nonzero((C[:, 0] > half * corner[1]) & (C[:, 1] < mid))[0][-1]
        self.marks = np.array([0.0, at[f], at[r], self.ring.length])
        self.front, self.rear = C[f], C[r]
        self.zmax, self.zmin, self.half = C[:, 1].max(), C[:, 1].min(), half
        z_at = lambda q: np.interp(q, self.ring.at[self.ring.at >= 0], C[self.ring.at >= 0, 1])

        def S(v):
            if np.isscalar(v):
                return float(v)
            a, b, c = v
            b = sk.curve(b)

            def g(q):
                u = np.interp(q, self.marks, (0, 1, 2, 3))
                m = b(z_at(q))
                m = a + (m - a) * ramp(*turn[0], u)
                return m + (c - m) * ramp(*turn[1], u)
            return g
        self.rows = sk.Rows([sk.Row(S(q[0]), S(q[1]), S(q[2]) if len(q) > 2 else 0.0, q[3] if len(q) > 3 else 0.006) for q in rows], span=(-0.02, self.ring.length + 0.02), step=0.01)
        self.roof, self.screen, self.bonnet = sk.curve(roof), sk.curve(screen), None if bonnet is None else sk.curve(bonnet)
        self.back, self.boot = None if back is None else sk.curve(back), None if boot is None else sk.curve(boot)
        self.crown, self.bow, self.edge, self.arches, self.lip, self.cowl, self.extra = crown, bow, edge, arches, lip, cowl, extra
        self.body = sk.Body(self.f)

    def station(self, z):
        """a place along the side as a station of `rows`"""
        i = np.nonzero(self.ring.at > 0)[0]
        C = self.ring.curve[i]
        side = C[:, 0] > self.half * 0.6
        s = np.interp(-z, -C[side, 1], self.ring.at[i][side])
        return float(np.interp(s, self.marks, (0, 1, 2, 3)))

    def f(self, x, y, z):
        d, s = self.ring.ds(x, z)
        wall = d + self.rows(np.clip(s, 0, self.ring.length), y)
        for zc, yc, R in self.arches:
            q = np.hypot(z - zc, y - yc) - R
            wall = wall - self.lip * np.exp(-(np.maximum(q, 0) / 0.030) ** 2) * ramp(0.35, 0.6, x)
        lean = lambda c, v, h=0.05: (c(v + h) - c(v - h)) / (2 * h)
        slope = lean(self.screen, y)
        front = (z - (self.screen(y) - self.bow * x * x)) / np.sqrt(1 + slope * slope)
        if self.bonnet is not None:
            front = sk.smin(front, y - (self.bonnet(z) - self.crown * 1.3 * x * x), self.cowl)
        top = y - (self.roof(z) - self.crown * x * x)
        top = sk.smax(top, front, 0.05)
        if self.back is not None:
            slope = lean(self.back, y)
            tail = ((self.back(y) + self.bow * x * x) - z) / np.sqrt(1 + slope * slope)
            if self.boot is not None:
                tail = sk.smin(tail, y - (self.boot(z) - self.crown * x * x), self.cowl)
            top = sk.smax(top, tail, 0.05)
        out = sk.smax(wall, top, self.edge if np.isscalar(self.edge) else self.edge(z))
        return out if self.extra is None else self.extra(out, x, y, z)

    # ---- points on it
    def at_front(self, x, y):
        return self.body.seen(x, y, 'z', 1, far=3.2 + abs(self.zmax))

    def at_tail(self, x, y):
        return self.body.seen(x, y, 'z', -1, far=3.2 + abs(self.zmin))

    def at_side(self, z, y):
        return self.body.seen(z, y, 'x', 1, far=1.8)

    def on_top(self, x, z):
        return self.body.seen(x, z, 'y', 1, far=3.4, steps=90)

    def spots(self, pts):
        """[('f' | 'r' | 's' | 't', a, b)] → points on the body, each seen from the front (x, y), the rear (x, y), the side (z, y) or above (x, z)"""
        see = {'f': self.at_front, 'r': self.at_tail, 's': self.at_side, 't': self.on_top}
        P = np.array([see[w](a, b) for w, a, b in pts])
        if np.isnan(P).any():
            raise ValueError(f'no body there: {[p for p, q in zip(pts, P) if np.isnan(q).any()]}')
        return P

    def line(self, pts, smooth=True, r=None, closed=False, step=0.004, reach=0.05):
        """a line through such points, laid on the body; r: straight runs with rounded corners instead of a curve"""
        P = self.spots(pts)
        if r is not None:
            P = sk.rounded(P, r, 6) if closed else round_open(P, r)
            smooth = False
        Q = sk.through(P, step=step, closed=closed) if smooth and len(P) > 2 else sk.resample(P, step, closed=closed)
        return pk.snap(self.body, Q)

    def middle(self, a, b, view, n=90):
        """the plane of symmetry between two heights ('f', 'r') or two z ('t')"""
        v = np.linspace(a, b, n)
        return {'f': self.at_front, 'r': self.at_tail, 't': self.on_top}[view](np.zeros(n), v)


def frame(S, cowl, pillar, cant, tail_top, bonnet_side=None, bonnet_front=None, rise=0.02, ahead=0.030, rear=None):
    """
    The lines a skin is cut along, their ends laid onto each other. cowl: half its width (over a bonnet, where it lies follows from the
    shape), or [(x, y)] on a front without one; pillar: [(x, y)] on from its corner up to the roof; rise: m the windscreen's top is higher
    in the middle; cant, tail_top, bonnet_side, bonnet_front: [(x, z)] from above. rear, for a car with a boot: dict(top = m the
    window's upper edge is higher in the middle, pillar = [(x, y)] down to the boot's corner, side = [(x, z)] the lid's side; tail_top is then the lid's rear edge).
    """
    f, r, t = (lambda q: [('f', *p) for p in q]), (lambda q: [('r', *p) for p in q]), (lambda q: [('t', *p) for p in q])
    L = {}
    if S.bonnet is not None:
        def foot(x, cut, lid, bow, sign, crown):
            z = np.linspace(S.zmin, S.zmax, 1600)
            y = lid(z) - crown * x * x
            d = sign * (z - (cut(y) - sign * bow * x * x))
            z = z[(d < 0)]
            return float(z.max() + ahead) if sign > 0 else float(z.min() - ahead)
        c = [(x, foot(x, S.screen, S.bonnet, S.bow, 1, S.crown * 1.3)) for x in np.array([0, 0.25, 0.5, 0.75, 1.0]) * cowl]
        L['lid'] = S.line(t(c))
        L['cowl'] = S.line(t([(x, z - ahead + 0.003) for x, z in c]))
        y0 = float(L['cowl'][-1][1])
        start = (cowl, y0 + 0.006)
    else:
        L['cowl'], start = S.line(f(cowl)), cowl[-1]
    pillar = [start, *pillar]
    L['pillar'] = S.line(f(pillar))
    x1, y1 = pillar[-1]
    L['top'] = S.line(f([(x1 * q, y1 + rise * (1 - q * q)) for q in (1.0, 0.7, 0.35, 0.0)]))
    end = lambda P: (float(P[0]), float(P[2]))
    L['cant'] = S.line(t([end(L['top'][0]), *cant]))
    if rear:
        lo = rear['pillar'][-1][0]
        c = [(x, foot(x, S.back, S.boot, S.bow, -1, S.crown)) for x in np.array([1.0, 0.75, 0.5, 0.25, 0]) * lo]
        L['rear_low'] = S.line(t(c))
        corner = S.spots(t([cant[-1]]))[0]
        x1, y1 = float(corner[0]), float(corner[1])
        L['rear_pillar'] = S.line(r([(x1, y1), *rear['pillar'][:-1], (lo, float(L['rear_low'][0][1]) + 0.006)]))
        L['rear_top'] = S.line(r([(x1 * q, y1 + rear['top'] * (1 - q * q)) for q in (1.0, 0.7, 0.35, 0.0)]))
        L['boot_side'] = S.line(t([c[0], *rear['side']]))
        L['tail_top'] = S.line(t([rear['side'][-1], *tail_top]))
        L['tail_top_edge'] = GAP
    else:
        L['tail_top'] = S.line(t([cant[-1], *tail_top]))
    if bonnet_side:
        L['bonnet_side'] = S.line(t([end(L['lid'][-1]), *bonnet_side]))
        L['bonnet_front'] = S.line(t([*bonnet_front, bonnet_side[-1]]))
    return L


def round_open(P, r):
    """an open line of straight runs with its corners rounded"""
    if len(P) < 3:
        return P
    out = [P[0]]
    for i in range(1, len(P) - 1):
        a, p, b = P[i - 1], P[i], P[i + 1]
        u, v = a - p, b - p
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        c = min(r, lu * 0.45, lv * 0.45)
        A, B = p + u / lu * c, p + v / lv * c
        for q in np.linspace(0, 1, 9):
            out.append((1 - q) ** 2 * A + 2 * q * (1 - q) * p + q * q * B)
    out.append(P[-1])
    return np.array(out)


def moved(part, d):
    """a panel moved in by d (or out: negative)"""
    part.P = part.P - part.N * d
    return part


# ---------------------------------------------------------------------------------------------------- the vehicle

def met(outer, seams, near=0.012):
    """where a shut line runs into the panel's edge a corner of the mesh stands on both (else the line fades out a centimetre before it): the outline cut there, the lines' ends laid on it"""
    seams = [np.array(l, float) for l in seams]
    outer = [(np.asarray(P, float), e) for P, e in outer]
    for l in seams:
        if np.linalg.norm(l[0] - l[-1]) < 0.004:
            continue
        for k in (0, -1):
            best = min(((float(np.linalg.norm(P - l[k], axis=1).min()), i) for i, (P, _) in enumerate(outer)), default=(9, 0))
            if best[0] > near:
                continue
            P, e = outer[best[1]]
            j = int(np.argmin(np.linalg.norm(P - l[k], axis=1)))
            if 0 < j < len(P) - 1:
                gap = min(np.linalg.norm(P[j] - P[0]), np.linalg.norm(P[j] - P[-1]))
                if gap < 0.004:
                    j = 0 if np.linalg.norm(P[j] - P[0]) <= gap else len(P) - 1
                else:
                    outer[best[1]:best[1] + 1] = [(P[:j + 1], e), (P[j:], e)]
            l[k] = P[j]
    return outer, seams


class Vehicle:
    """collects one vehicle's parts: `soup` (materials by name, `fleet_looks.py`), nodes 'body' and 'wheel0' … 'wheel3'"""

    def __init__(self, id, shape):
        self.id, self.s, self.body, self.soup = id, shape, shape.body, pk.Soup()
        self.seams = []                                                      # every drawn shut line, points on the body
        self.panels = {}

    # ---- panels
    def panel(self, name, chart, outer, holes=(), seams=(), creases=(), mat='paint', both=True, sunk=0.0, body=None, tone=None, mirror=False, **k):
        """tone: (another material, the height under which it lies, or which triangles have it, by their middles: then a line of `seams` must run along its border). `seams`: lines drawn on it (`Shape.line`); `outer`, `holes`: loops as `panelkit.panel` takes them"""
        body = body or self.body
        outer, seams = met(outer, seams)
        rows = [(np.asarray(l), (-0.0195, 0.0, 0.0195) if fine() else (-0.030, 0.0, 0.030)) for l in seams]
        p = pk.panel(body, chart, outer, holes, creases=[*creases, *rows], **k)
        if len(seams):
            A = np.concatenate([np.asarray(l)[:-1] for l in seams])
            B = np.concatenate([np.asarray(l)[1:] for l in seams])
            p.d = np.minimum(p.d, sk.to_segments(p.P, A, B))
        if str(mat).startswith('glass') and mat not in ('glass_lamp', 'glass_red'):
            p.N = still(p.P, p.N, p.T)
        if sunk:
            moved(p, sunk)
            for ring in p.rings:
                for q in ('P', 'end'):
                    ring[q] = ring[q] - ring['N'] * sunk
        self.panels[name] = p
        if tone:
            P, N, T, d = (p.P, p.N, p.T, p.d) if callable(tone[1]) else cut_at(p.P, p.N, p.T, p.d, tone[1])
            other = tone[1](P[T].mean(1)) if callable(tone[1]) else P[T].mean(1)[:, 1] < tone[1]
            for m, k_ in ((mat, ~other), (tone[0], other)):
                self.add(m, (P, N, T[k_]), both=both, d=d, mirror=mirror)
            return p
        self.add(mat, p, both=both, d=p.d, mirror=mirror)
        return p

    def add(self, mat, part, both=False, mirror=False, node='body', uv=None, d=None, pick=0, wide=False):
        """a part of a material; uv: its place in the atlas; d: m to the nearest shut line; pick: which dice choose its picture (`fleet_looks.PICKS`)"""
        P, N, T = (part.P, part.N, part.T) if isinstance(part, pk.Panel) else part[:3]
        if isinstance(part, pk.Panel) and d is None:
            d = part.d
        n = len(P)
        if n == 0 or len(T) == 0:
            return
        extra = np.concatenate([np.zeros((n, 2)) if uv is None else np.asarray(uv, float), (np.full(n, 0.02) if d is None else np.asarray(d, float))[:, None], np.full((n, 1), float(pick))], 1)
        if np.isnan(np.asarray(P)[np.asarray(T, int)]).any():
            raise ValueError(f'{self.id}: a corner of {mat} lies nowhere')
        for m in ((False, True) if both else (mirror,)):
            p, q, t = (sk.mirrored(P), sk.mirrored(N), np.asarray(T, int)[:, ::-1]) if m else (np.asarray(P, float), np.asarray(N, float), np.asarray(T, int))
            self.soup.items.append(dict(mat=mat, P=p, N=q, T=t, uv=extra, node=node.replace('L', 'R') if m else node, group=''))

    def recess(self, p, edge, depth, mat='lamp_dark', floor=None, to=None, rows=2, both=True, shrink=0.9, hole=None):
        """
        The opening whose edge is `edge` in the panel `p`, `depth` deep: its walls and (floor: a material) its bottom.
        to: the direction it goes in (default: the mean normal). Returns the bottom's outline.
        """
        for ring in p.rings:
            if not any(e is edge for e in ring['E']):
                continue
            c = ring['P'].mean(0)
            if ring['P'][:, 0].min() < 0.004:
                c[0] = 0.0                                                   # (half of one that crosses the middle)
            n = pk.unit(ring['N'].mean(0)) if to is None else -pk.unit(np.asarray(to, float))
            inner = lambda P: c + (P - c) * shrink - n * depth
            walls, end = pk.walls(ring, edge, inner, rows)
            self.add(mat, walls, both=both)
            if floor:
                self.add(floor, pk.polygon(end, n), both=both)
            return end, n
        raise ValueError('no such opening')


# ---------------------------------------------------------------------------------------------------- one car like most: two boxes or one

def cut_at(P, N, T, d, y):
    """the triangles that cross the height y are cut there: the border of two paints is a line, whatever the mesh is like (nearer than 1 mm a corner counts as on it)"""
    P, N, T, d = (np.asarray(a) for a in (P, N, T, d))
    h = np.where(np.abs(P[:, 1] - y) < 0.001, 0.0, P[:, 1] - y)
    made, more, out = {}, [[], [], []], []

    def at(a, b):
        k = (min(a, b), max(a, b))
        if k not in made:
            a, b = k
            t = h[a] / (h[a] - h[b])
            n = N[a] + (N[b] - N[a]) * t
            made[k] = len(P) + len(more[0])
            for l, q in zip(more, (P[a] + (P[b] - P[a]) * t, n / max(1e-9, np.linalg.norm(n)), d[a] + (d[b] - d[a]) * t)):
                l.append(q)
        return made[k]

    for t in T:
        s = np.sign(h[t])
        if s.min() >= 0 or s.max() <= 0:
            out.append(tuple(t))
            continue
        if 0 in s:
            k = int(np.where(s == 0)[0][0])
            a, b, c = (int(t[(k + i) % 3]) for i in range(3))
            m = at(b, c)
            out += [(a, b, m), (a, m, c)]
            continue
        k = next(i for i in range(3) if s[i] != s[(i + 1) % 3] and s[i] != s[(i + 2) % 3])      # the corner that is alone on its side
        a, b, c = (int(t[(k + i) % 3]) for i in range(3))
        p, q = at(a, b), at(a, c)
        out += [(a, p, q), (p, b, c), (p, c, q)]
    if not made:
        return P, N, T, d
    return np.vstack([P, more[0]]), np.vstack([N, more[1]]), np.array(out, int), np.concatenate([d, more[2]])


class Car(Vehicle):
    """
    The skin of a car, a van or a one-box, from lines in space (`Shape.line`):
      hem heights and arches; `joints` (front, rear): z where the side ends and front and tail begin; `cowl` the windscreen's lower
      edge from the middle to its corner, `pillar` on from there up to the roof, `top` the roof's front edge; `cant` the roof's side,
      front to rear; `tail_top` its rear edge from the side to the middle.
    """

    def __init__(self, id, shape, lines, joints, hem=0.2, charts=None):
        super().__init__(id, shape)
        self.L, self.joints, self.hem = lines, joints, hem
        zf, zr = joints
        s = shape
        y0 = s.rows.lines(np.array([0.5 * s.ring.length]))[0][:, 0]
        self.mid = 0.5 * (hem + float(s.roof(0.0)))
        # (m from the side chart's middle to the farthest edge of the roof)
        self.tall = math.hypot(s.half, float(s.roof(0.0)) - 0.95 * self.mid)
        L = self.L
        up = lambda z, y1, n=80: s.at_side(np.full(n, z), np.linspace(hem - 0.01, y1, n))
        L.setdefault('joint_f', up(zf, self.reach_up(zf)))
        L.setdefault('joint_r', up(zr, self.reach_up(zr)))
        c = lambda z: np.array([z, hem])
        # the lower edge, all round: height over the station
        h = hem if callable(hem) else (lambda u: np.full(np.shape(u), float(hem)))
        self.edge_low = h
        ring_ = s.ring
        at = np.linspace(0, ring_.length, 700)
        P = ring_.point(at)
        Q = np.stack([P[:, 0], h(at), P[:, 1]], 1)
        self.low = pk.snap(s.body, self.level(Q))
        self.arch = []
        for zc, yc, R in s.arches:
            a = np.linspace(-0.6, math.pi + 0.6, 200)
            q = np.stack([zc + R * np.cos(a), yc + R * np.sin(a)], 1)
            q = q[q[:, 1] > hem - 0.012]
            self.arch.append(s.at_side(q[:, 0], q[:, 1]))                    # front foot → over the wheel → rear foot

    def level(self, Q):
        """points near the body moved level onto it"""
        n = self.body.normal(Q)
        n[:, 1] = 0
        return pk.snap(self.body, Q, pk.unit(n), 6)

    def reach_up(self, z):
        """the height at which the side at z is no longer seen from the side"""
        s = self.s
        y = np.linspace(self.hem + 0.1, 2.9, 400)
        P = s.at_side(np.full(400, z), y)
        ok = ~np.isnan(P[:, 0])
        n = s.body.normal(P[ok])
        good = np.nonzero(n[:, 0] > 0.25)[0]
        return float(y[ok][good[-1]])

    def low_part(self, a, b):
        """the hem between two z, front to rear; 'f' = the front's middle, 'r' the tail's"""
        P = self.low
        half = P[:, 2]
        i = 0 if a == 'f' else int(np.argmin(np.abs(half - a) + (P[:, 0] < 0.5 * self.s.half) * 9))
        j = len(P) - 1 if b == 'r' else int(np.argmin(np.abs(half - b) + (P[:, 0] < 0.5 * self.s.half) * 9))
        return P[i:j + 1]

    def side_loop(self):
        """the side's outline, clockwise as seen from the left: roof edge, joint at the rear, sill and arches, joint at the front, windscreen pillar"""
        L, (zf, zr) = self.L, self.joints
        sill = self.low_part(zf, zr)
        f, r = self.arch
        out = [(L['cant'], L.get('cant_edge', SAME))]
        if 'rear_pillar' in L:
            out += [(L['rear_pillar'], REST), (L['boot_side'], GAP)]
        out += [(L['joint_r'][::-1], SAME), (self.low_part(self.s.arches[1][0] - self.s.arches[1][2] - 0.01, zr)[::-1], HEM), (r[::-1], ARCH),
                (self.low_part(self.s.arches[0][0] - self.s.arches[0][2] - 0.01, self.s.arches[1][0])[::-1], HEM), (f[::-1], ARCH), (self.low_part(zf, self.s.arches[0][0])[::-1], HEM), (L['joint_f'], SAME)]
        if 'bonnet_side' in L:
            out += [(L['bonnet_side'][::-1], GAP)]
        out += [(L['pillar'], REST)]
        return sk.chain(*[q for q in out if len(q[0]) > 1], near=0.05)

    def side(self, holes=(), seams=(), creases=(), **k):
        chart = sk.Squeezed(sk.Around(0.0, self.mid * 0.95, 0.80, max(1.6, 1.25 * self.tall)), 0.55)
        return self.panel('side', chart, self.side_loop(), holes, seams, creases, **k)

    def _middle(self, y0, y1, view, gaps, stops=()):
        """the middle line from y0 up to y1, broken by the openings that cross it: `gaps` = [(half their outline, from the top's middle to the bottom's, its edge)]"""
        # (stops: heights at which a line crosses the middle: a corner of the mesh must stand there)
        run = lambda a, b: [(self.s.middle(p, q, view, 30), CUT) for p, q in zip([a, *sorted(s for s in stops if a + 0.02 < s < b - 0.02)], [*sorted(s for s in stops if a + 0.02 < s < b - 0.02), b])]
        out, y = [], y0
        for line, edge in sorted(gaps, key=lambda g: g[0][-1][1]):
            line = np.array(line)
            line[0, 0] = line[-1, 0] = 0.0
            out += [*run(y, line[-1][1]), (line[::-1], edge)]
            y = float(line[0][1])
        return [*out, *run(y, y1)]

    def front(self, holes=(), seams=(), creases=(), gaps=(), stops=(), **k):
        """round the front corners, from the hem to the bonnet's front edge (or, without a bonnet, to the windscreen)"""
        L, s, (zf, _) = self.L, self.s, self.joints
        top = L['bonnet_front'] if 'bonnet_front' in L else L['cowl']
        y1 = float(top[0][1])
        y0 = float(self.low[0][1])
        loop = [*self._middle(y0 - 0.01, y1 + 0.01, 'f', gaps, stops), (top, GAP if 'bonnet_front' in L else REST)]
        if 'bonnet_side' in L and 'bonnet_front' in L:
            loop += [(L['bonnet_side'][::-1], GAP)]
        elif 'bonnet_front' not in L:
            loop += [(L['pillar'], REST)]
        loop += [(L['joint_f'][::-1], SAME), (self.low_part('f', zf)[::-1], HEM)]
        c = (0.0, 0.5 * (y0 + y1), zf - 0.25)
        return self.panel('front', sk.Globe(c, 1, 0.8, max(2.0, 1.5 * self.tall)), sk.chain(*loop, near=0.05), holes, seams, creases, **k)

    def tail(self, holes=(), seams=(), creases=(), gaps=(), stops=(), **k):
        """round the rear corners, from the hem to the roof's (or the boot's) rear edge"""
        L, s, (_, zr) = self.L, self.s, self.joints
        top = L['tail_top']
        y1, y0 = float(top[-1][1]), float(self.low[-1][1])
        down = [(l[::-1], e) for l, e in reversed(self._middle(y0 - 0.01, y1 + 0.01, 'r', gaps, stops))]
        loop = [(L['joint_r'], SAME), *([(L['boot_side'], GAP)] if 'boot_side' in L else []), (top, L.get('tail_top_edge', SAME)), *down, (self.low_part(zr, 'r')[::-1], HEM)]
        c = (0.0, 0.5 * (y0 + y1), zr + 0.45)
        return self.panel('tail', sk.Globe(c, -1, 0.8, max(2.0, 1.5 * self.tall)), sk.chain(*loop, near=0.05), holes, seams, creases, **k)

    def bonnet(self, holes=(), seams=(), creases=(), **k):
        L, s = self.L, self.s
        lid = L.get('lid', L['cowl'])
        a, b = float(lid[0][2]), float(L['bonnet_front'][0][2])
        if 'lid' in L:
            # the plastic between the bonnet's edge and the windscreen's foot
            rows = np.stack([lid - [0, 0.022, -0.012], lid - [0, 0.014, 0.004], L['cowl'] - [0, 0.006, -0.004], L['cowl'] + [0, 0.012, -0.012]]) if len(lid) == len(L['cowl']) else None
            if rows is None:
                n = 24
                q = lambda P: np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(P)), P[:, k]) for k in range(3)], 1)
                u, w = q(lid), q(L['cowl'])
                rows = np.stack([u - [0, 0.022, -0.012], u - [0, 0.014, 0.004], w - [0, 0.006, -0.004], w + [0, 0.012, -0.012]])
            P, N, T = pk.facet(rows.reshape(-1, 3), pk.grid_tris(4, rows.shape[1]), 50)
            if N[:, 1].sum() < 0:
                N, T = -N, T[:, ::-1]
            self.add('trim', (P, N, T), both=True)
        loop = [(s.middle(b + 0.004, a - 0.004, 't'), CUT), (lid, REST), (L['bonnet_side'], GAP), (L['bonnet_front'][::-1], GAP)]
        return self.panel('bonnet', sk.Flat('y', far=3.4, reach=3.4), sk.chain(*loop, near=0.05), holes, seams, creases, **k)

    def boot(self, holes=(), seams=(), creases=(), **k):
        L, s = self.L, self.s
        a, b = float(L['rear_low'][-1][2]), float(L['tail_top'][-1][2])
        loop = [(s.middle(a + 0.004, b - 0.004, 't'), CUT), (L['tail_top'][::-1], GAP), (L['boot_side'][::-1], GAP), (L['rear_low'], REST)]
        return self.panel('boot', sk.Flat('y', far=3.4, reach=3.4), sk.chain(*loop, near=0.05), holes, seams, creases, **k)

    def roof(self, holes=(), seams=(), creases=(), mat='paint', **k):
        L, s = self.L, self.s
        rear = L['rear_top'] if 'rear_top' in L else L['tail_top']
        a, b = float(L['top'][-1][2]), float(rear[-1][2])
        loop = [(s.middle(a + 0.004, b - 0.004, 't'), CUT), (rear[::-1], REST if 'rear_top' in L else SAME), (L['cant'][::-1], L.get('cant_edge', SAME)), (L['top'], REST)]
        return self.panel('roof', sk.Squeezed(sk.Flat('y', far=3.4, reach=3.4), 1, 0.6), sk.chain(*loop, near=0.05), holes, seams, creases, mat=mat, **k)

    def bumper(self, front, rear):
        """the upper seam of the bumpers on the side, from the joints to the wheel openings, at two heights"""
        out = []
        for (zc, yc, R), z0, y, k in zip(self.s.arches, self.joints, (front, rear), (1, -1)):
            z1 = zc + k * (math.sqrt(max(0.0, R * R - (y - 0.02 - yc) ** 2)) + 0.006)
            out.append(self.s.line([('s', z0, y), ('s', (z0 + z1) / 2, y - 0.006), ('s', z1, y - 0.02)]))
        return out

    def to_arch(self, k, y):
        """level at y on the side, from the joint (0: front, 1: rear) to the wheel opening: where a bumper of another colour ends"""
        zc, yc, R = self.s.arches[k]
        z0, z1 = self.joints[k], zc + (1, -1)[k] * (math.sqrt(max(0.0, R * R - (y - yc) ** 2)) + 0.004)
        return self.s.line([('s', z0, y), ('s', (z0 + z1) / 2, y), ('s', z1, y)], smooth=False)

    # ---- panes
    def pane(self, chart, loop, tint='glass', frit=0.035, sunk=0.004, both=True, name='pane', dots=True):
        """a pane in an opening whose outline is `loop` (closed, points on the body), and the black print round its edge"""
        self.panel(name, chart, [(loop, BLIND)], mat=tint, both=both, sunk=sunk)

    def windscreen(self, tint='glass', frit=0.05, low=0.10):
        """the windscreen, its black edge under it, and the strip of rubber round it"""
        L = self.L
        s = self.s
        a, b = float(L['cowl'][0][1]), float(L['top'][-1][1])
        loop = sk.chain((s.middle(a, b, 'f'), CUT), (L['top'][::-1], REST), (L['pillar'][::-1], REST), (L['cowl'][::-1], REST), near=0.05)
        chart = sk.Flat('z', 1, 3.4 + abs(s.zmax), 7.0)
        self.panel('screen', chart, loop, mat=tint, sunk=0.004)
        self.frit('screen_frit', chart, loop, frit, low)

    def rear_window(self, tint='glass_dark', frit=0.04, low=0.06):
        L, s = self.L, self.s
        a, b = float(L['rear_low'][-1][1]), float(L['rear_top'][-1][1])
        loop = sk.chain((s.middle(a, b, 'r'), CUT), (L['rear_top'][::-1], REST), (L['rear_pillar'], REST), (L['rear_low'], REST), near=0.05)
        chart = sk.Flat('z', -1, 3.4 + abs(s.zmin), 7.0)
        self.panel('back', chart, loop, mat=tint, sunk=0.004)
        self.frit('back_frit', chart, loop, frit, low)

    def frit(self, name, chart, loop, wide, low):
        """black under the pane's edge: the loop with a hole in it, `wide` in from the side and the top, `low` at the bottom; the middle line stays open"""
        P = np.concatenate([q for q, _ in loop])
        P = P[np.concatenate([[True], np.linalg.norm(np.diff(P, axis=0), axis=1) > 1e-6])]
        Q = inset(P, wide, low)
        # (on the glass itself: an edge a hand off it was drawn askew, and a black wedge stood in the middle of every windscreen)
        # (its depth is only that of the nearest point of the pane's edge: asked again until it lies where it is meant to, or its upper edge has steps)
        for _ in range(4):
            R = pk.chart_points(self.body, chart, chart.uv(Q))
            Q[:, 2] = np.where(np.isnan(R[:, 2]), Q[:, 2], R[:, 2])
        Q = R
        self.panel(name, chart, loop, [[(Q[~np.isnan(Q).any(1)], BLIND)]], mat='frit', sunk=0.0062)
        # (the thread left between the hole's two halves goes)
        y0, y1 = np.nanmin(Q[:, 1]) + 0.002, np.nanmax(Q[:, 1]) - 0.002
        for it in self.soup.items[-2:]:
            q = it['P'][it['T']]
            x, y = np.abs(q[:, :, 0].mean(1)), q[:, :, 1].mean(1)
            it['T'] = it['T'][~((x < 0.12) & (y > y0) & (y < y1))]

    def shift(self, dz):
        """all there is so far, moved ahead"""
        for it in self.soup.items:
            it['P'] = it['P'] + [0, 0, dz]

    def window(self, name, dlo, panes, chart, tints, sash='piano', frame=0.018, both=True, seams=(), mirror=False):
        """
        Side windows in one opening: `dlo` its outline in the side view [(z, y)] (rounded polygon, dense), `panes` the panes' outlines inside it.
        Between them the black frames; a strip of rubber round every pane. Returns the opening's loop for the panel's `holes`.
        """
        s = self.s
        view = lambda q: s.at_side(q[:, 0], q[:, 1])
        out = view(dlo)
        holes = [[(view(p), raw(0.0, 0.0035))] for p in panes]
        self.panel(f'{name}_sash', chart, [(out, BLIND)], holes, seams, mat=sash, sunk=0.0025, both=both, mirror=mirror)
        for i, (p, t) in enumerate(zip(panes, tints)):
            q = inset2(p, -0.004)
            self.panel(f'{name}{i}', chart, [(view(q), BLIND)], mat=t, sunk=0.0060, both=both, mirror=mirror)
        return [(out, REST)]


class Cab(Car):
    """
    The cab of a lorry, over its engine and its front wheels, in a frame of its own (its middle at z = 0; `shift` puts it where it belongs).
    The door's lower edge follows the wheel opening from the sill up to its top and runs back level from there.
    """

    def __init__(self, id, shape, lines, joints, hem):
        super().__init__(id, shape, lines, joints, hem)
        zc, yc, R = shape.arches[0]
        self.ledge = yc + R
        zf, zr = joints
        P = self.L['joint_r']
        self.L['joint_r'] = P[P[:, 1] > self.ledge - 0.004]
        a = np.linspace(-0.6, math.pi / 2, 120)
        q = np.stack([zc + R * np.cos(a), yc + R * np.sin(a)], 1)
        q = q[q[:, 1] > hem - 0.012]
        self.quarter = shape.at_side(q[:, 0], q[:, 1])
        self.under = shape.line([('s', zc, self.ledge), ('s', 0.5 * (zc + zr), self.ledge), ('s', zr, self.ledge)], smooth=False)
        s = shape.ring
        at = np.linspace(0, s.length, 700)
        Q = s.point(at)
        self.low = pk.snap(shape.body, self.level(np.stack([Q[:, 0], np.where(Q[:, 1] < zc, self.ledge, hem), Q[:, 1]], 1)))

    def side_loop(self):
        L, (zf, _) = self.L, self.joints
        zc = self.s.arches[0][0]
        out = [(L['cant'], SAME), (L['joint_r'][::-1], SAME), (self.under[::-1], HEM), (self.quarter[::-1], ARCH), (self.low_part(zf, zc)[::-1], HEM), (L['joint_f'], SAME), (L['pillar'], REST)]
        return sk.chain(*out, near=0.05)


def still(P, N, T):
    """
    A pane's normals, as those of the one smooth sheet it is (`skinkit.settled`): the body's own formula turns into pillars and roof at the panes'
    edges, and a hair of that folded a shop front across the street into a basket of strips in a taxi's window. Half a screen is settled whole.
    """
    P, N, T = np.asarray(P, float), np.asarray(N, float), np.asarray(T, int)
    if abs(N[:, 0].mean()) > 0.6:
        return K.settled((P, N, T))[1]
    n = len(P)
    if P[:, 0].min() > -0.01:
        P, N, T = np.concatenate([P, sk.mirrored(P)]), np.concatenate([N, sk.mirrored(N)]), np.concatenate([T, T[:, ::-1] + n])
    return K.settled((P, N, T))[1][:n]


def poly(pts, r, step=0.006):
    """a flat outline with rounded corners (r: one or a list), dense"""
    q = np.asarray(sk.rounded(pts, r, 6), float)
    return sk.resample(q, step, closed=True)


def inset2(P, d):
    """a dense closed flat outline moved in by d (out: negative)"""
    P = np.asarray(P, float)
    t = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    t = pk.unit(t)
    n = np.stack([-t[:, 1], t[:, 0]], 1) * (1 if pk.area2(P) > 0 else -1)
    return P + n * d


def inset(P, wide, low):
    """the opening left by the black print of a pane given in space, seen along z: in by `wide` at the top and the side, by `low` at the bottom; up to 2 mm from the middle"""
    x0, y0, y1 = P[:, 0].max(), P[:, 1].min(), P[:, 1].max()
    Q = P[P[:, 0] > 1e-4]
    xy = np.vstack([[0, Q[np.argmin(np.where(Q[:, 0] < 0.06, Q[:, 1], 9)), 1]], Q[:, :2], [0, y1]])
    # as a mirrored whole, so that the middle does not count as an edge
    a = xy[np.argsort(np.arctan2(xy[:, 1] - (y0 + y1) / 2, xy[:, 0] - 0.0))]
    whole = np.vstack([a, a[::-1] * [-1, 1]])
    keep = np.concatenate([[True], np.linalg.norm(np.diff(whole, axis=0), axis=1) > 1e-4])
    w = sk.resample(whole[keep], 0.01, closed=True)
    if pk.area2(w) < 0:
        w = w[::-1]
    t = pk.unit(np.roll(w, -2, 0) - np.roll(w, 2, 0))
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    deep = np.where(n[:, 1] > 0.6, low, wide)
    k = np.ones(9) / 9
    deep = np.convolve(np.concatenate([deep[-4:], deep, deep[:4]]), k, 'valid')
    q = w + n * deep[:, None]
    q = q[q[:, 0] > 0.0015]
    q = q[np.argsort(np.arctan2(q[:, 1] - (y0 + y1) / 2, q[:, 0]))]
    q = np.vstack([[0.0015, q[0, 1]], q, [0.0015, q[-1, 1]]])
    # back into space: along z from the pane's own points
    from_ = P
    d = ((q[:, None] - from_[None, :, :2]) ** 2).sum(-1)
    z = from_[d.argmin(1), 2]
    return np.column_stack([q, z])
