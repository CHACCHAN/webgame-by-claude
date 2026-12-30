"""
The wood of a tree one passes close by: stems that bend and taper, oval and a little fluted, with the swellings where limbs
leave them, the eyes of limbs long gone, broken stubs, roots that run out into the ground, and the stool a coppiced clump
grows from. `nature_kit` draws a species' wood with it when its recipe has a `wood`; all others keep the plain tubes.

What it copies was taken from photographs of such woods in the Tanzawa mountains (hornbeam, oak and maple coppice, old beech), by eye:
no source was found for girths by age, the size of a stool or the depth of the bark's relief, so those are estimates.

recipe['wood']:
  levels   the levels drawn as stems (0 = the trunk, 1 = its first branches: a coppice has its stems there)
  oval     how far a section is from round (0.08: one way 8 % wider, the other 8 % narrower); it turns slowly on the way up
  flutes   depth of the long hollows along a stem, as a share of its radius (hornbeams have them)
  eyes     how many scars of old limbs on a stem, and `eye` their half width (m); `healed`: closed over, as on trees that are looked after
  merged   how the boughs leave the stem: see `limb`
  stubs    how many broken stubs and thin dead boughs
  burls    how many flat swellings where a tree has grown over its wounds (a plane cut back every winter), `burl` their size (m)
  roots    of the trunk: how many run out, `ground` the height in the model where the soil is (a tree is planted that deep)
  under    how far the roots go on running out below the soil (1.2 on a slope; in a pit in the pavement hardly)
  stool    of a coppice: the knob its stems come out of (radius at the soil)
"""
import math

import numpy as np

# What belongs to the stems but is no ring round the tree's own axis carries this in its flutter channel (3 of 255: a twentieth
# of a millimetre in the wind): the game takes the axis of a tree's shadow from the vertices that have none at all (`stemOf` in vegetation.ts)
ASIDE = 0.012
UP = np.array([0.0, 1.0, 0.0])


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


# ------------------------------------------------------------------------------------------------ the way a stem grows

def sweep(rng, start, out, lean, length, segs, bend=0.7, wander=0.1, kink=0.1, every=1.5, rise=0.0, dense=1.3):
    """
    A stem's centreline. It leaves along `out` and has turned towards its own upright within about `bend` metres; the upright
    leans by `lean` (a level vector: 0.3 = 17°), less near the ground and more towards the light above. It is never straight for long: it
    `wander`s slowly to and fro, and about every `every` metres, where a bough was or is, it takes another way (`kink`) and comes back to
    its own. `rise`: the tip turns up. `dense`: > 1 = shorter spans at the foot.
    """
    s = length * np.linspace(0, 1, segs + 1) ** dense
    lean = np.asarray(lean, float) * [1, 0, 1]
    waves = [(rng.vec() * [1, 0.2, 1], 2 * math.pi / rng.u(4.5, 7.5), rng.u(0, 6.28)), (rng.vec() * [1, 0.2, 1] * 0.7, 2 * math.pi / rng.u(2.2, 3.4), rng.u(0, 6.28))]
    off, at = np.zeros(3), rng.u(0.5, 1.2) * every * 0.7
    pts, out = [np.asarray(start, float)], unit(out)
    for i in range(segs):
        ds, mid = s[i + 1] - s[i], (s[i] + s[i + 1]) / 2
        t = mid / length
        own = unit(UP + lean * (0.62 + 0.75 * t) * (1 - rise * max(0.0, t - 0.7) / 0.3))
        d = own + (out - own) * math.exp(-mid / bend)
        settled = 1 - math.exp(-mid / bend)
        for v, k, a in waves:
            d = d + v * (wander * settled * math.sin(k * mid + a))
        off *= math.exp(-ds / 1.7)
        while at < s[i + 1]:
            off = off + rng.vec() * [1, 0.3, 1] * kink * rng.u(0.5, 1.4)
            at += every * rng.u(0.5, 1.5)
        pts.append(pts[-1] + unit(d + off * settled) * ds)
    return np.array(pts)



def bole(lean=0.05, wander=0.05, kink=0.06, every=1.5, segs=22):
    """the trunk of a planted tree, from 0.6 m under the ground (a recipe's `way`): nearly upright, in long slow bends, a little askew at its foot"""

    def way(rng, H):
        aim = rng.vec() * [lean, 0, lean]
        return sweep(rng, [0.0, -0.6, 0.0], UP + rng.vec() * [lean, 0, lean] * 1.5, aim, H + 0.6, segs, bend=0.9, wander=wander, kink=kink, every=every, dense=1.1)

    return way


# ------------------------------------------------------------------------------------------------ one stem

def smooth(pts, step=0.05):
    """the centreline as a curve through its points (Catmull-Rom), every `step` metres or so: (points, at: where each lies between the given ones)"""
    n = len(pts)
    ext = np.concatenate([[2 * pts[0] - pts[1]], pts, [2 * pts[-1] - pts[-2]]])
    out, at = [], []
    for i in range(n - 1):
        p0, p1, p2, p3 = ext[i:i + 4]
        k = max(2, int(math.ceil(np.linalg.norm(p2 - p1) / step)))
        for t in np.arange(k) / k:
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
            at.append(i + t)
    out.append(pts[-1])
    at.append(n - 1)
    return np.array(out), np.array(at)


class Stem:
    """a stem as a surface: where its skin is, by the way along it (s, metres) and the angle round it (a)"""

    def __init__(self, rng, pts, rad, oval=0.07, flutes=0.05, rep=1.0, foot=None):
        self.p, at = smooth(np.asarray(pts, float))
        self.s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(self.p, axis=0), axis=1))])
        self.length = float(self.s[-1])
        self.r = np.interp(at, np.arange(len(rad)), rad)
        t = unit(np.gradient(self.p, axis=0))
        side = np.zeros_like(t)
        v = unit(np.cross(UP, t[0])) if abs(t[0][1]) < 0.999 else np.array([1.0, 0, 0])
        for i in range(len(t)):
            v = unit(v - t[i] * np.dot(v, t[i]))
            side[i] = v
        self.t, self.side, self.bi = t, side, np.cross(t, side)
        # (two stems of a stool stand side by side: each has its bark begin at another side)
        self.start = rng.u(0, 2 * math.pi)
        self.oval, self.flutes = oval * rng.u(0.6, 1.4), flutes
        self.turn, self.twist = rng.u(0, 6.28), rng.u(-0.25, 0.25)
        self.count = 3 + int(rng.u(0, 2.5))
        self.flute, self.lumps = rng.u(0, 6.28), [(1 + int(rng.u(0, 2.9)), rng.u(1.6, 4.5), rng.u(0, 6.28), rng.u(0, 6.28)) for _ in range(4)]
        # the bark turns back on itself at whole steps, and a ring stands at each of them (`tube` in nature_kit says why)
        self.steps = max(1, round(self.length / rep))
        self.knots = []      # (s, a, size, how much): the swellings where limbs leave
        self.foot = foot     # the roots: Foot

    def _at(self, s, what):
        return np.stack([np.interp(s, self.s, what[:, k]) for k in range(3)], axis=-1)

    def reach(self, s, a):
        """the radius there (m)"""
        r = np.interp(s, self.s, self.r)
        k = 1 + self.oval * np.cos(2 * (a - self.turn - self.twist * s))
        k = k + self.flutes * np.cos(self.count * (a - self.flute - self.twist * 0.7 * s)) * (0.65 + 0.35 * np.sin(1.1 * s + self.flute))
        for n, w, p, q in self.lumps:
            k = k + 0.018 * np.cos(n * a + p) * np.sin(w * s + q)
        # nothing of this on the thin top of it
        thick = np.clip((r - 0.012) / 0.03, 0, 1)
        out = r * (1 + (k - 1) * thick)
        for s0, a0, size, much in self.knots:
            da = np.abs((a - a0 + math.pi) % (2 * math.pi) - math.pi) * r
            ds = s - s0
            # a limb's weight is carried from below: the swelling reaches further down than up
            along = np.where(ds < 0, ds / 1.9, ds / 1.1) / size
            out = out + size * much * np.exp(-(along ** 2) - (da / (1.35 * size)) ** 2)
        return self.foot.widen(self, s, a, out) if self.foot else out

    def point(self, s, a, h=0.0):
        s, a = np.broadcast_arrays(np.asarray(s, float), np.asarray(a, float))
        d = np.cos(a)[..., None] * self._at(s, self.side) + np.sin(a)[..., None] * self._at(s, self.bi)
        return self._at(s, self.p) + unit(d) * (self.reach(s, a) + h)[..., None]

    def normal(self, s, a, h=None):
        """square to the skin itself, not to the mesh; `h(s, a)`: what lies on it"""
        e, w = 0.006, 0.05
        P = lambda x, y: self.point(x, y, h(x, y) if h else 0.0)
        return unit(np.cross(P(s, a + w) - P(s, a - w), P(s + e, a) - P(s - e, a)))

    def angle(self, s, way):
        """the angle at which the direction `way` lies round the stem at s"""
        return math.atan2(float(np.dot(way, self._at(s, self.bi))), float(np.dot(way, self._at(s, self.side))))

    def uv(self, s, a, band):
        x = np.asarray(s) / self.length * self.steps
        v = ((np.asarray(a) - self.start) / (2 * math.pi)) % 1.0
        return 1 - np.abs((x % 2) - 1), band[0] + (band[1] - band[0]) * v

    def rings(self, step=0.45, near=0.12, foot=1.2):
        """where rings stand: close at the foot and round the knots, wide apart above, and one at every turn of the bark"""
        s, out = 0.0, [0.0]
        while s < self.length:
            s += near + (step - near) * min(1.0, s / foot)
            out.append(min(s, self.length))
        if self.foot:
            # (where the roots leave it and go into the soil)
            up = self.foot.ground - float(self.p[0][1])
            out = [0.0, up - 0.24] + [up + q for q in (-0.12, -0.04, 0.03, 0.1, 0.18, 0.28, 0.42, 0.6)] + [x for x in out if x > up + 0.8]
        for s0, _, size, _ in self.knots:
            out += [s0 + size * k for k in (-2.6, -1.2, -0.2, 0.9, 2.0)]
        out = sorted(x for x in out if 0 <= x <= self.length)
        turns = [self.length * k / self.steps for k in range(self.steps + 1)]
        kept = []
        for x in out:
            if (not kept or x - kept[-1] > 0.035) and min(abs(x - q) for q in turns) > 0.03:
                kept.append(x)
        return np.array(sorted(kept + turns))

    def skin(self, geo, band, rings, sides, ao=None, aside=0.0, close=False):
        """the mesh; `close`: a cap on its end"""
        a = self.start + (self.foot.corners(self.start, sides) if self.foot else 2 * math.pi * np.arange(sides + 1) / sides)
        sides = len(a) - 1
        S, A = np.meshgrid(np.asarray(rings, float), a, indexing='ij')
        P, N = self.point(S, A), self.normal(S, A)
        N[:, -1], P[:, -1] = N[:, 0], P[:, 0]
        u, _ = self.uv(S, A, band)
        v = np.broadcast_to(band[0] + (band[1] - band[0]) * (a - self.start) / (2 * math.pi), S.shape)
        shade = np.ones(S.shape) if ao is None else ao(S, A, P)
        if self.foot:
            shade = shade * self.foot.shade(self, S, A, P)
        n = len(rings)
        T = []
        for i in range(n - 1):
            for k in range(sides):
                q, w = i * (sides + 1) + k, (i + 1) * (sides + 1) + k
                T += [(q, q + 1, w + 1), (q, w + 1, w)]
        C = np.stack([shade, np.zeros_like(shade), np.full_like(shade, aside), np.zeros_like(shade)], axis=-1)
        geo.add(P, N, np.stack([u, v], axis=-1), C, T, False)
        if close:
            m = self.point(rings[-1], a[:-1])
            t = self._at(np.array([rings[-1]]), self.t)[0]
            fan(geo, m, t, u[-1, 0], band, shade[-1, 0] * 0.8, aside)

    def eye(self, geo, band, s, a, w, high=1.0, aside=ASIDE, healed=False):
        """
        the scar of a limb the tree let go of: a lens with a raised rim, its brows drawn down at both ends, sunk and dark in the middle.
        `w`: half its width (m). `healed`: the bark has closed over it (a limb a gardener took off): a low boss in a ring, no hole
        """
        around = 10
        rho, lift, dark = (0.0, 0.34, 0.62, 0.82, 1.06), (0.1, 0.2, 0.95, 0.55, 0.0), (0.3, 0.36, 0.8, 0.9, 0.82)
        if healed:
            lift, dark = (0.8, 0.62, 0.95, 0.5, 0.0), (0.8, 0.66, 0.86, 0.94, 0.94)
        h = 0.17 * w * high
        r = float(np.interp(s, self.s, self.r))
        ring = 2 * math.pi * np.arange(around) / around
        S, A, H, D = [np.array([s])], [np.array([a])], [np.array([lift[0] * h])], [np.array([dark[0]])]
        for q, l, d in zip(rho[1:], lift[1:], dark[1:]):
            x, y = np.cos(ring) * w * q, np.sin(ring) * w * 0.62 * q
            y = y - 0.35 * w * q * np.abs(np.cos(ring)) ** 2
            S.append(np.clip(s + y, 0, self.length))
            A.append(a + x / max(r, 1e-3))
            # (the edge goes under the skin, deeper than the mesh of the stem lies under its curve)
            H.append(np.full(around, l * h if l > 0 else -0.002 - 0.016 * r))
            D.append(np.full(around, d))
        S, A, H, D = (np.concatenate(x) for x in (S, A, H, D))
        P = self.point(S, A, H)
        N = self.normal(S, A)
        T = [(0, 1 + k, 1 + (k + 1) % around) for k in range(around)]
        for q in range(len(rho) - 2):
            i, j = 1 + q * around, 1 + (q + 1) * around
            for k in range(around):
                m = (k + 1) % around
                T += [(i + k, j + k, j + m), (i + k, j + m, i + m)]
        # normals of the lens itself
        F = np.zeros_like(P)
        for t in T:
            f = np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]])
            if np.dot(f, N[t[0]]) < 0:
                f = -f
            for i in t:
                F[i] += f
        F = unit(F)
        F[-around:] = N[-around:]
        T = [t if np.dot(np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]), N[t[0]]) > 0 else (t[0], t[2], t[1]) for t in T]
        u, _ = self.uv(S, A, band)
        # (across the seam of the bark a patch would run backwards round the whole stem: it is laid out by its own middle)
        v0 = ((a - self.start) / (2 * math.pi)) % 1.0
        v = band[0] + (band[1] - band[0]) * np.clip(v0 + (A - a) / (2 * math.pi), 0, 1)
        C = np.stack([D, np.zeros_like(D), np.full_like(D, aside), np.zeros_like(D)], axis=-1)
        geo.add(P, F, np.stack([u, v], axis=-1), C, T, False)

    def stub(self, geo, band, rng, s, a, r, length, up=0.6, sides=5, aside=ASIDE):
        """a dead bough: broken off after a hand's breadth, or thin, crooked and bare as far as it goes (`length`)"""
        root = self._at(np.array([s]), self.p)[0]
        out = unit(self.point(s, a) - root)
        t = self._at(np.array([s]), self.t)[0]
        hold = float(self.reach(np.array(s), np.array(a)))
        segs = 2 if length < 0.35 else 5
        pts = [root + out * hold * 0.4]
        d = unit(out + t * up)
        pts.append(pts[-1] + d * hold * 0.75)
        for _ in range(segs):
            d = unit(d + rng.vec() * (0.12 if segs == 2 else 0.3) + UP * 0.02)
            pts.append(pts[-1] + d * length / segs)
        pts = np.array(pts)
        rad = np.concatenate([[r * 2.1, r * 1.5], np.linspace(r * 1.05, r * (0.8 if segs == 2 else 0.35), segs)])
        pipe(geo, pts, rad, sides if segs == 2 else 3, 0.5, band, np.full(len(pts), 0.8), np.zeros(len(pts)), 0.0, aside=aside, close=segs == 2)
        self.knots.append((s, a, r * 1.3, 0.35))


def fan(geo, ring, way, u, band, ao, aside):
    """a flat broken end"""
    n = len(ring)
    mid = ring.mean(axis=0) - way * 0.15 * np.linalg.norm(ring[0] - ring.mean(axis=0))
    P = np.concatenate([[mid], ring])
    v = band[0] + (band[1] - band[0]) * (0.5 + 0.06 * np.concatenate([[0], np.cos(2 * math.pi * np.arange(n) / n)]))
    T = []
    for k in range(n):
        t = (0, 1 + k, 1 + (k + 1) % n)
        T.append(t if np.dot(np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]), way) > 0 else (t[0], t[2], t[1]))
    geo.add(P, np.repeat(unit(way)[None], n + 1, 0), np.stack([np.full(n + 1, u), v], axis=-1), np.repeat([[ao, 0.0, aside, 0.0]], n + 1, 0), T, False)


def pipe(geo, pts, rad, sides, rep, band, ao, sway, phase, aside=0.0, close=False, even=False):
    """
    a bough: a plain round tube whose light follows its swelling and its taper (`tube`'s does not); the bark turns back at rings. `even`: it is laid
    out by the metre, whatever stands close or far of the rings, and begins with its far end (a street tree's bark has soot at the near one)
    """
    pts, rad, n = np.asarray(pts, float), np.asarray(rad, float), len(pts)
    t = unit(np.gradient(pts, axis=0))
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    slope = np.gradient(rad, np.maximum(arc, np.arange(n) * 1e-5))
    x = np.arange(n) / max(1, round((n - 1) * rep / max(arc[-1], 1e-6)))
    u = 1 - np.abs((x % 2) - 1)
    if even:
        m = max(1, round(arc[-1] / rep))
        turns = sorted({int(np.argmin(np.abs(arc - arc[-1] * k / m))) for k in range(m + 1)})
        u = np.abs((np.interp(arc, arc[turns], np.arange(len(turns))) % 2) - 1)
    a = 2 * math.pi * np.arange(sides + 1) / sides
    v = unit(np.cross(UP, t[0])) if abs(t[0][1]) < 0.999 else np.array([1.0, 0, 0])
    P, N, UV, C = [], [], [], []
    for i in range(n):
        v = unit(v - t[i] * np.dot(v, t[i]))
        d = np.cos(a)[:, None] * v + np.sin(a)[:, None] * np.cross(t[i], v)
        P.append(pts[i] + d * rad[i])
        N.append(unit(d - t[i] * slope[i]))
        UV.append(np.stack([np.full(sides + 1, u[i]), band[0] + (band[1] - band[0]) * np.arange(sides + 1) / sides], axis=-1))
        C.append(np.repeat([[ao[i], sway[i], aside, phase]], sides + 1, 0))
    T = []
    for i in range(n - 1):
        for k in range(sides):
            q, w = i * (sides + 1) + k, (i + 1) * (sides + 1) + k
            T += [(q, q + 1, w + 1), (q, w + 1, w)]
    geo.add(np.concatenate(P), np.concatenate(N), np.concatenate(UV), np.concatenate(C), T, False)
    if close:
        fan(geo, P[-1][:-1], t[-1], u[-1], band, ao[-1] * 0.7, aside)


def limb(geo, stem, b, sides, rep, band, merged=False):
    """
    a bough on a stem: it comes out of it with a collar, wide below and drawn up along it, not as a peg out of a hole. `merged`: for boughs nearly
    as thick as the stem that leave it steeply: the collar stands only where the bough comes through the skin, and the steeper it goes the less
    there is of it (begun at the stem's heart it came through the bark as a bag)
    """
    arc, r0 = b.arc, float(b.rad[0])
    # where it comes through the skin
    fine = np.linspace(0, min(b.length, 1.2), 60)
    P = np.stack([np.interp(fine, arc, b.pts[:, k]) for k in range(3)], axis=1)
    i = np.linalg.norm(stem.p[None, ::2] - P[:, None], axis=2)
    j = i.argmin(axis=1) * 2
    out = i.min(axis=1) - stem.r[np.minimum(j, len(stem.r) - 1)]
    through = fine[int(np.argmax(out > 0))] if (out > 0).any() else 0.0
    k = int(np.argmin(np.linalg.norm(stem.p - np.stack([np.interp(through, arc, b.pts[:, q]) for q in range(3)]), axis=1)))
    down = -stem.t[k]
    # (two rings are enough for a thin one)
    extra = [through + r0 * q for q in ((-0.9, 0.1, 0.9, 2.2) if r0 > 0.022 else (-0.6, 1.0))]
    s = np.array(sorted([0.0] + [x for x in extra if 0.004 < x < b.length] + [x for x in arc[1:] if x > through + r0 * (3.2 if r0 > 0.022 else 1.8)]))
    if s[-1] < b.length:
        s = np.append(s, b.length)
    pts = np.stack([np.interp(s, arc, b.pts[:, q]) for q in range(3)], axis=1)
    rad = np.interp(s, arc, b.rad)
    flare = np.exp(-np.maximum(s - through, 0) / (1.1 * r0))
    if merged:
        lean = math.sqrt(max(0.0, 1 - float(np.dot(unit(b.pts[1] - b.pts[0]), stem.t[k])) ** 2))
        flare = flare * np.clip(s / max(through, 1e-3), 0, 1) ** 2 * min(1.0, max(0.0, lean - 0.45) / 0.5) * 0.8
        if r0 > 0.1:
            sides += 2
    pts = pts + down * (0.42 * r0 * flare)[:, None]
    ao = 1 - (0.1 if merged else 0.3) * flare
    if merged:
        # (in proportion to its girth a bough's bark looked twice as fine as the stem's beside it: half-way between that and the stem's own)
        rep = rep * (float(stem.r[k]) / r0) ** 0.5 if r0 > 0.04 else rep
    pipe(geo, pts, rad * (1 + 0.62 * flare), sides, rep, band, ao, np.interp(s, arc, b.sway()), b.phase, even=merged)
    return float(stem.s[k]), stem.angle(float(stem.s[k]), unit(b.pts[1] - b.pts[0]))


class Foot:
    """
    A grown tree's roots: `n` of them leave the stem a hand or two above the soil, each its own size, and go down into it at a slant; the
    soil stands at `ground` in the model, on a slope higher behind and lower before, so they go on below it.
    """

    def __init__(self, rng, n, ground, out=0.2, flare=0.15, under=1.2):
        turn = rng.u(0, 6.28)
        self.ground, self.flare, self.under = ground, flare, under      # `under`: how far they run out below the soil, by the metre down
        # angle, half its width (rad), how far it stands out at the soil (m), over what height it draws up into the stem (m)
        self.lobes = [((turn + (k + rng.u(-0.3, 0.3)) * 2 * math.pi / n) % (2 * math.pi), rng.u(0.2, 0.32), out * rng.u(0.45, 1.7), rng.u(0.1, 0.22)) for k in range(n)]

    def corners(self, start, sides):
        """where the corners of a section stand: on every root its crest and both its flanks, and evenly between"""
        q = [0.0, 2 * math.pi]
        if sides >= 16:
            q += [((a - start) + k * w) % (2 * math.pi) for a, w, _, _ in self.lobes for k in (-1.7, -0.8, 0, 0.8, 1.7)]
        q, out = sorted(q), [0.0]
        for x in q[1:]:
            n = max(1, int(round((x - out[-1]) / (2 * math.pi / sides * 1.15))))
            if x - out[-1] < 0.09 and x < 2 * math.pi:
                continue
            out += [out[-1] + (x - out[-1]) * k / n for k in range(1, n + 1)]
        return np.array(out)

    def widen(self, stem, s, a, r):
        y = np.interp(s, stem.s, stem.p[:, 1]) - self.ground
        r = r * (1 + self.flare * np.exp(-np.maximum(y, -0.1) / 0.3))
        for a0, wide, out, high in self.lobes:
            da = (a - a0 + math.pi) % (2 * math.pi) - math.pi
            much = np.where(y > 0, out * np.exp(-np.maximum(y, 0) / high) + 0.018 * np.exp(-np.maximum(y, 0) / 0.6), out + 0.018 - self.under * np.minimum(y, 0))
            # (it narrows as it runs out, and is broad where it leaves the stem)
            w = wide * (1 + 0.9 * np.clip(y / (2.5 * high), 0, 1))
            r = r + much * np.exp(-(da / w) ** 2)
        return r

    def shade(self, stem, S, A, P):
        y = np.interp(S, stem.s, stem.p[:, 1]) - self.ground
        between = np.ones(S.shape)
        for a0, wide, _, _ in self.lobes:
            da = (A - a0 + math.pi) % (2 * math.pi) - math.pi
            between = between * (1 - np.exp(-(da / (wide * 1.5)) ** 2))
        low = np.exp(-np.maximum(y, 0) / 0.22)
        return 1 - low * (0.15 + 0.45 * between)


# ------------------------------------------------------------------------------------------------ a coppice

def stool(geo, rng, band, r, ground, stems, rep=0.6):
    """the knob a clump grows from: cut back again and again, swollen and lumpy, with the stumps of what was cut. `stems`: the angles they leave at"""
    n, sides = 9, 18
    ys = np.array([-0.6, -0.15, 0.12, 0.28, 0.4, 0.49, 0.55, 0.575, 0.58]) - 0.42 + ground
    rs = r * np.array([1.35, 1.25, 1.12, 1.04, 0.98, 0.88, 0.7, 0.38, 0.0])
    a = 2 * math.pi * np.arange(sides + 1) / sides
    waves = [(2 + k, rng.u(0.05, 0.11), rng.u(0, 6.28), rng.u(3, 8), rng.u(0, 6.28)) for k in range(5)]

    def at(y, q, rad):
        k = 1.0
        for m, much, p, w, o in waves:
            k = k + much * np.cos(m * q + p + 0.8 * np.sin(w * y + o))
        for a0 in stems:
            d = (q - a0 + math.pi) % (2 * math.pi) - math.pi
            k = k + 0.22 * np.exp(-(d / 0.5) ** 2)
        return np.stack([np.cos(q) * rad * k, np.broadcast_to(y, np.shape(q)) + (rad / r) * 0.03 * np.sin(2 * q + waves[0][2]) + 0.05 * (y - ground) * np.sin(5 * q + waves[1][2]), np.sin(q) * rad * k], axis=-1)

    P = np.stack([at(y, a, rad) for y, rad in zip(ys, rs)])
    along, across = np.gradient(P, axis=0), np.roll(P[:, :-1], -1, 1) - np.roll(P[:, :-1], 1, 1)
    N = unit(np.cross(along[:, :-1], across))
    N = np.concatenate([N, N[:, :1]], axis=1)
    N[-1] = UP
    if np.sum(N[3, :, 0] * np.cos(a) + N[3, :, 2] * np.sin(a)) < 0:
        N[:-1] = -N[:-1]
    # (its top is a flat place in the middle of the stems: level, whatever its lumps do)
    flat = np.array([0, 0, 0, 0, 0, 0.35, 0.8, 1, 1])[:, None, None]
    N = unit(N * (1 - flat) + UP * flat)
    u = 1 - np.abs((np.arange(n) / 2 % 2) - 1)
    UV = np.stack([np.repeat(u[:, None], sides + 1, 1), np.repeat((band[0] + (band[1] - band[0]) * np.arange(sides + 1) / sides)[None], n, 0)], axis=-1)
    shade = np.clip(0.55 + 0.45 * (P[..., 1] - ground + 0.1) / 0.3, 0.45, 0.95) * (0.85 + 0.15 * np.sin(3 * a + waves[1][2]))
    # (its rings lie round the tree's own axis: they are what the game takes for the stem)
    C = np.stack([shade, np.zeros_like(shade), np.zeros_like(shade), np.zeros_like(shade)], axis=-1)
    T = []
    for i in range(n - 1):
        for k in range(sides):
            q, w = i * (sides + 1) + k, (i + 1) * (sides + 1) + k
            for t in ((q, q + 1, w + 1), (q, w + 1, w)):
                p = P.reshape(-1, 3)
                f = np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]])
                T.append(t if np.dot(f, N.reshape(-1, 3)[t[0]]) > 0 else (t[0], t[2], t[1]))
    geo.add(P, N, UV, C, T, False)
    # what was cut
    for _ in range(2 + int(rng.u(0, 2.9))):
        q = rng.u(0, 2 * math.pi)
        if min(abs((q - a0 + math.pi) % (2 * math.pi) - math.pi) for a0 in stems) < 0.35:
            continue
        way = unit([math.cos(q) * 0.8, rng.u(0.7, 1.6), math.sin(q) * 0.8])
        p = np.array([math.cos(q) * r * 0.55, ground + 0.02, math.sin(q) * r * 0.55])
        e, long = rng.u(0.035, 0.06), rng.u(0.16, 0.3)
        pipe(geo, [p, p + way * long * 0.45, p + way * long * 0.75, p + way * long], [e * 1.6, e * 1.25, e * 1.05, e], 7, rep, band,
             [0.6, 0.75, 0.9, 0.95], np.zeros(4), 0.0, aside=ASIDE, close=True)
