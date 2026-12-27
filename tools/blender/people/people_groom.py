"""
The hair one sees: some three hundred strips of single hairs, combed over the head. A strip grows out of the scalp where hair
grows, goes the way the cut is combed there (`flow`), at a height of its own between the scalp and the cut's outside (what grows
nearest the crown lies on top), and ends at its length or where the cut ends (`ends`). The shell of `people_hair.py` is only the
dark that lies under it.
"""
import numpy as np

import people_kit as K
from people_fit import INSIDE, LEVELS, unit
from people_head import HAIRLINE, UP, arc, head_middle, level, skull, within_hair
from people_ink import head_weights

step = K.step
TOP = .1 * np.pi / 2

#: strips per level, points along each, how much broader the fewer ones are; pictures side by side
STRIPS, ALONG, BROADER, KINDS = [400, 144, 28, 1], [8, 5, 3, 2], [1, 1.6, 3.0, 1], 16
LOCK_SQUARE = (1024, 224)
#: which pictures are for what lies deep, for what lies on top, and of a few hairs only
DEEP, UPPER, FEW = range(0, 5), range(5, 12), range(12, 16)
_lock = {}


def lock_picture():
    """
    Bundles of single hairs from root (below) to tip: relief, where nothing is, light and dark. The hairs of a strip run
    together into a few points, and no two end at one length.
    """
    if _lock:
        return _lock
    w, h = LOCK_SQUARE
    rng = np.random.default_rng(77)
    v = np.linspace(0, 1, h)[:, None]
    one = w // KINDS
    slope, hole, bright, ao = np.zeros((h, w)), np.ones((h, w)), np.ones((h, w)), np.ones((h, w))
    x = (np.arange(one) + .5) / one * 2 - 1
    for k in range(KINDS):
        few = k in FEW
        best, s, b = np.zeros((h, one)), np.zeros((h, one)), np.ones((h, one))
        n = (9, 14, 6, 11)[k - FEW[0]] if few else 46 + 5 * (k % 3)
        # (the points it runs into)
        ends = np.sort(rng.uniform(-.75, .75, 2 + k % 3 if few else 2 + k % 4))
        reach = rng.uniform(.80, 1.0, len(ends))
        for i in range(n):
            at = rng.uniform(-.80, .80)
            e = int(np.abs(ends - at + rng.normal(0, .16)).argmin())
            pull = (.30 if few else .86) * v ** 1.7
            way = at * (1 - pull) + (ends[e] + rng.normal(0, .06)) * pull + (.10 if few else .035) * np.sin(v * rng.uniform(3, 8) + rng.uniform(0, 6)) * v
            long, wide = min(reach[e] * rng.uniform(.72, 1.0), 1), rng.uniform(.020, .036) if few else rng.uniform(.018, .046)
            thick = wide * np.clip((long - v) / .40, 0, 1) ** .6
            # (they do not begin on one line either)
            thick = thick * np.clip((v - rng.uniform(0, .10)) / .04, 0, 1)
            d = (x[None] - way) / np.maximum(thick, 1e-3)
            there = np.clip((1.15 - np.abs(d)) / .5, 0, 1) * (thick > .006)
            over = there * rng.uniform(.6, 1) > best
            best = np.maximum(best, there)
            s = np.where(over, np.clip(d, -1, 1), s)
            b = np.where(over, rng.uniform(.72, 1.30) * (1 - .16 * np.abs(d).clip(0, 1)), b)
        c = slice(k * one, (k + 1) * one)
        slope[:, c], hole[:, c], bright[:, c] = s, 1 - best, b * (.80 if k in DEEP else 1)
        # (a root lies among the others)
        ao[:, c] = (.72 if k in DEEP else 1) * (.60 + .40 * np.clip(v / .22, 0, 1)) if not few else 1
    # (a strip's corners are nothing, whatever is drawn beside it)
    edge = np.abs((np.arange(w) + .5) % one / one * 2 - 1)
    hole = np.maximum(hole, step(.90, .97, edge)[None])
    _lock.update(normal=np.stack([slope * .22, 0 * slope], -1), ao=ao, b=hole, c=np.zeros((h, w)), bright=np.clip(bright, 0, 1.9))
    return _lock


def lump(P, size, seed, turns=9):
    """soft lumps in space (about −1.5 … 1.5), `size` m from one to the next"""
    rng, out = np.random.default_rng(seed), 0
    for _ in range(turns):
        d = unit(rng.normal(size=3)) / size
        out = out + np.sin(P @ d * 2 * np.pi + rng.uniform(0, 2 * np.pi))
    return out / np.sqrt(turns / 2)


class Scalp:
    """the head under the hair by bearing and height: how far it reaches, its normals, and how thick the hair is there"""

    def __init__(self, sex, low, thick):
        """thick(th, g, r): the hair's thickness over the skin at r"""
        self.sex, self.mid = sex, head_middle(sex)
        self.g = np.concatenate([np.linspace(low, 0, 90, endpoint=False), np.linspace(0, TOP, 80)])
        self.th = np.linspace(-np.pi, np.pi, 193)
        TH, G = np.meshgrid(self.th, self.g)
        O, D = self.ray(TH, G)
        vs, q = skull(sex, False)
        r, _ = K.Rays(vs, q).first(O.reshape(-1, 3), D.reshape(-1, 3))
        r = r.reshape(TH.shape)
        for i in range(len(r)):
            bad = np.isnan(r[i])
            if bad.all():
                r[i] = np.nan
            elif bad.any():
                r[i][bad] = np.interp(self.th[bad], self.th[~bad], r[i][~bad])
        ok = ~np.isnan(r[:, 0])
        for k in range(r.shape[1]):
            r[:, k] = np.interp(self.g, self.g[ok], r[ok, k])
        self.r, self.thick = r, thick(TH, G, r)
        P = O + D * r[..., None]
        N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
        N = N * np.sign(np.sum(N * D, -1, keepdims=True) + 1e-12)
        N[-1] = UP
        self.N = unit(N)

    def ray(self, th, g):
        e = np.maximum(g, 0) / .10
        D = level(th) * np.cos(e)[..., None] + UP * np.sin(e)[..., None]
        return self.mid + np.stack([0 * g, np.minimum(g, 0), 0 * g], -1), D

    def at(self, P):
        """per place: bearing, height, how far it is off the skin, the skin's normal, the hair's thickness there"""
        th, g = arc(P, self.sex)
        g = np.clip(g, self.g[0], TOP)
        O, D = self.ray(th, g)
        j = np.clip((th + np.pi) / (2 * np.pi) * 192, 0, 191.999)
        i = np.interp(g, self.g, np.arange(len(self.g)))
        i0, j0 = np.minimum(i.astype(int), len(self.g) - 2), j.astype(int)
        f, h = i - i0, j - j0

        def take(a):
            w = (lambda x: x[:, None]) if a.ndim == 3 else (lambda x: x)
            return (a[i0, j0] * w(1 - h) + a[i0, j0 + 1] * w(h)) * w(1 - f) + (a[i0 + 1, j0] * w(1 - h) + a[i0 + 1, j0 + 1] * w(h)) * w(f)
        N = unit(take(self.N))
        out = (np.sum((P - O) * D, -1) - take(self.r)) * np.clip(np.sum(N * D, -1), .3, 1)
        return th, g, out, N, take(self.thick)

    def on(self, th, g):
        """the place of the skin at a bearing and height"""
        O, D = self.ray(th, g)
        r = np.stack([np.interp(th, self.th, row) for row in self.r]) if np.size(th) == 0 else None
        i = np.interp(g, self.g, np.arange(len(self.g)))
        j = (th + np.pi) / (2 * np.pi) * 192
        from scipy.ndimage import map_coordinates
        r = map_coordinates(self.r, [i, j], order=1, mode='nearest')
        return O + D * r[..., None]


def side_of(P, mid, part, whorl):
    """how far (m) a place lies to the left (+) or right of the parting, which runs from the brow at `part` to the whorl"""
    a, b = np.array([np.sin(part) * .085, np.cos(part) * .100]), np.array([whorl[0], whorl[2]])
    d, q = unit(b - a), (P - mid)[:, [0, 2]] - a
    return d[0] * q[:, 1] - d[1] * q[:, 0]


# ---- which way it is combed (unit vectors, any length: only the way counts)

def flow(kind, P, N, th, g, o):
    """`kind`: a way of wearing it; `o`: the cut's numbers"""
    A, n = np.abs(th), len(P)
    X, Y, Z = (np.tile(e, (n, 1)) for e in np.eye(3))
    mid, whorl = o['mid'], o['whorl']
    away = P - (mid + whorl)
    far = np.linalg.norm(away - N * np.sum(away * N, -1, keepdims=True), axis=-1)
    round_ = unit(away - N * np.sum(away * N, -1, keepdims=True))
    s = np.tanh(side_of(P, mid, o.get('part', 0), whorl) / .006)[:, None]
    front, top = (step(1.35, .75, A) * step(.030, .062, g))[:, None], step(.060, .100, g)[:, None]
    sides = -Y - Z * (.45 * step(2.6, 1.6, A))[:, None]
    if kind == 'swept':
        # up from the brow and over to one side, back over the crown
        f = front * (X * s * .85 + Y * .50 - Z * .75) + (1 - front) * (top * (X * s * .9 - Z * .55 + round_ * .3) + (1 - top) * sides)
    elif kind == 'parted':
        # from the parting to both sides, over the temples and down
        edge = step(.35, .95, A)[:, None]
        f = front * (X * s * (1 - .6 * edge) + Z * .30 * (1 - edge) + Y * (.10 - .85 * edge)) + (1 - front) * (top * (X * s + Z * .25 - Y * .1) + (1 - top) * sides)
    elif kind == 'down':
        # from the crown forwards and down on all sides
        f = round_ + X * o.get('aside', .25) * front - Y * .25 * (1 - top) + (1 - top) * (1 - front) * sides * .8
    elif kind == 'thin':
        f = front * (X * s * .7 + Y * .35 - Z * .9) + (1 - front) * (top * (X * s * .8 - Z * .6) + (1 - top) * sides)
    elif kind == 'fall':
        # from the parting to the sides, and then it hangs
        hang = (step(.090, .040, g) * step(.70, 1.20, A))[:, None]
        round_y = np.stack([np.cos(th), 0 * th, -np.sin(th)], -1) * np.sign(th)[:, None]
        # (over the brow it goes along the hairline, not out over it: there it would end as a cap's edge)
        brow = (step(1.35, .85, A) * step(.040, .066, g))[:, None]
        f = (1 - hang) * ((X * s * (.6 + .4 * brow) + round_y * .5) + round_ * .45 * (1 - .9 * brow) * step(.0, .05, far)[:, None] - Y * (.12 + .28 * brow)) + hang * (-Y - Z * .10 * step(2.2, 1.2, A)[:, None] * step(-.02, .03, g)[:, None])
    elif kind == 'back':
        # drawn back to where it is tied
        pole = mid + o['pole']
        f = pole - P + Y * .012 * front + X * s * .02 * front
    elif kind == 'fringe':
        f = -Y * 1.0 + Z * .55 * top + X * (P[:, :1] - mid[0]) * o.get('fan', 5.0) + X * o.get('aside', 0) * .5
    f = f - N * np.sum(f * N, -1, keepdims=True)
    return unit(f + 1e-9)


def grow(scalp, o, n, rng):
    """
    n strips of a group `o`: `flow`, `where(th, g)` (how thick they grow), `long(th, g)` m, `ends` (the height over the head's
    middle where the cut ends, by |bearing|, and how uneven), `depth` (between the scalp and the outside: from, to; or None: by how
    near the crown they grow), `wide` m, `turn` (how far a lock goes its own way), `lift` (how far tips stand off, m), `rise` (m over
    which they come up off the scalp), `wave` (m to each side, m long), `drop` (how soon it hangs once it is off the head)
    → places, ways across, normals (n × points × 3), depth
    """
    G, TH = np.meshgrid(np.linspace(max(scalp.g[0], -.13), TOP - .001, 260), np.linspace(-np.pi, np.pi, 361)[:-1], indexing='ij')
    line = within_hair(TH, G, o.get('line', HAIRLINE))
    w = (line > .0005) * np.where(G > 0, np.cos(G / .10), 1) * o['where'](TH, G, line)
    c = np.cumsum(w.ravel())
    # (evenly, and the first ones of them as evenly as all: each is the farthest of some from those that are there)
    many = 14
    pick = np.searchsorted(c / c[-1], rng.uniform(0, 1, n * many)).clip(0, w.size - 1)
    ths, gs, thin = TH.ravel()[pick] + rng.uniform(-.008, .008, n * many), G.ravel()[pick], np.sqrt(w.ravel()[pick] / np.maximum(np.where(G > 0, np.cos(G / .10), 1).ravel()[pick], 1e-3))
    Q, chosen = scalp.on(ths, gs), [0]
    for i in range(1, n):
        near = np.linalg.norm(Q[i * many:(i + 1) * many, None] - Q[chosen][None], axis=-1).min(1) * thin[i * many:(i + 1) * many]
        chosen.append(i * many + int(near.argmax()))
    th, g, P = ths[chosen], gs[chosen], Q[chosen]
    crown = np.linalg.norm(P - (o['mid'] + o['whorl']), axis=1)
    depth = 1.02 - .34 * np.clip(crown / .15, 0, 1) ** 1.1 + rng.uniform(-.14, .10, n) if o.get('depth') is None else rng.uniform(*o['depth'], n)
    long, own = o['long'](th, g) * rng.uniform(.78, 1.12, n), rng.normal(0, 1, n)
    m = 33
    ds, seed = long / (m - 1), o['seed']
    cut = K.curve([q[0] for q in o['ends'][0]], [q[1] for q in o['ends'][0]]) if o.get('ends') else None
    uneven = rng.uniform(-1, 1, n) * (o['ends'][1] if cut else 0)
    ps, ns = [P + 0], []
    d, loose, alive = None, np.zeros(n), np.full(n, m - 1, float)
    lifted = o.get('lift', .004) * rng.uniform(.15, 1, n) ** 1.5
    for a in range(m):
        s = ds * a
        t = a / (m - 1)
        th, g, h, N, thick = scalp.at(P)
        ns.append(N)
        f = flow(o['flow'], P, N, th, g, o)
        turn = o['turn'] * (.75 * lump(P, .055, seed + 11) + .45 * lump(P, .022, seed + 12) + .30 * own)
        f = f * np.cos(turn)[:, None] + np.cross(N, f) * np.sin(turn)[:, None]
        if o['flow'] == 'back':
            alive[(np.linalg.norm(P - o['mid'] - o['pole'], axis=1) < .024) & (alive == m - 1) & (a > 3)] = a
        if cut is not None:
            over = (g < cut(np.abs(th)) + uneven) & (alive == m - 1) & (a > 3)
            alive[over] = a
        # (over the edge of the hair it hangs, and a fringe lies on the brow)
        out = o['out'](th, g) if 'out' in o else 0 * g
        loose = np.maximum(loose, out)
        want = (np.maximum(thick, .0045) * depth + .0045 * lump(P, .050, seed + 13) * o.get('tuft', 1) * depth) * (1 - np.exp(-s / o.get('rise', .014))) + lifted * t ** 2
        want = np.where(loose > .5, np.maximum(np.minimum(want, h + .0015), .0035 + .002 * depth), want)
        d = f if d is None else unit(d * .62 + f * .38)
        d = unit(d + np.array([0, -1.0, 0]) * (loose * o.get('drop', .3))[:, None])
        P = P + d * ds[:, None]
        th, _, h, N, _ = scalp.at(P)
        if o['flow'] == 'fall':
            # (never over the face)
            _, g = arc(P, scalp.sex)
            by = np.maximum(o['face'](g) + .05 - np.abs(th), 0) * step(.080, .064, g) * np.sign(th) * .7
            q = P - o['mid']
            P = o['mid'] + np.stack([q[:, 0] * np.cos(by) + q[:, 2] * np.sin(by), q[:, 1], q[:, 2] * np.cos(by) - q[:, 0] * np.sin(by)], -1)
            *_, h, N, _ = scalp.at(P)
        P = P + N * ((want - h) * np.where(loose > .5, .30, .55))[:, None]
        ps.append(P + 0)
    ps, ns = np.stack(ps[:m], 1), np.stack(ns, 1)
    # (what the cut took off: the same number of points over what is left)
    k = np.clip(np.linspace(0, 1, m)[None] * alive[:, None], 0, m - 1)
    i0 = np.minimum(k.astype(int), m - 2)
    fr = (k - i0)[..., None]
    r = np.arange(n)[:, None]
    ps, ns = ps[r, i0] * (1 - fr) + ps[r, i0 + 1] * fr, ns[r, i0] * (1 - fr) + ns[r, i0 + 1] * fr
    for _ in range(3):
        ps[:, 1:-1] = (ps[:, :-2] + 2 * ps[:, 1:-1] + ps[:, 2:]) / 4
    T, ns = unit(np.gradient(ps, axis=1)), unit(ns)
    S = unit(np.cross(T, ns))
    run = np.linspace(0, 1, m)[None, :, None] * (alive / (m - 1) * long)[:, None, None]
    if o.get('wave'):
        wide_, turns = o['wave']
        ph = (2.2 * lump(ps[:, 0], .06, seed + 21))[:, None, None] + run / turns * 2 * np.pi
        on = np.clip(run / turns, 0, 1)
        ps = ps + (S * np.sin(ph) + ns * np.cos(ph) * .6) * wide_ * on
    twist = (rng.normal(0, .30, n)[:, None] * np.linspace(0, 1, m)[None] ** 1.5)[..., None]
    T = unit(np.gradient(ps, axis=1))
    S = unit(np.cross(T, ns))
    flat = unit(np.cross(S, T))
    S = unit(S * np.cos(twist) + flat * np.sin(twist))
    flat = np.cross(S, T)
    flat *= np.sign(np.sum(flat * ns, -1, keepdims=True) + 1e-9)
    wide = o['wide'] * rng.uniform(.65, 1.35, n)
    return ps, S * wide[:, None, None] / 2, unit(.62 * ns + .38 * flat), depth


def fewer(ps, S, ns, points):
    """
    A strip by few points: they lie close where it bends, and a little outside, so that the straight pieces between them do not
    cut into the head
    """
    m = len(ps)
    T = unit(np.gradient(ps, axis=0))
    bend = np.r_[0, np.linalg.norm(np.diff(T, axis=0), axis=1)]
    c = np.cumsum(.35 / m + bend / max(bend.sum(), .5) + 1e-6)
    c = (c - c[0]) / (c[-1] - c[0])
    at = np.interp(np.linspace(0, 1, points), c, np.arange(m))
    i = np.minimum(at.astype(int), m - 2)
    f = (at - i)[:, None]
    A, S, N = (q[i] * (1 - f) + q[i + 1] * f for q in (ps, S, ns))
    out = np.zeros(points)
    for k in range(points - 1):
        a, b = int(np.ceil(at[k])), int(np.floor(at[k + 1])) + 1
        if b > a:
            t = ((np.arange(a, b) - at[k]) / max(at[k + 1] - at[k], 1e-6))[:, None]
            deep = float(np.max(np.sum((ps[a:b] - A[k] * (1 - t) - A[k + 1] * t) * ns[a:b], -1), initial=0))
            out[k], out[k + 1] = max(out[k], .6 * deep), max(out[k + 1], .6 * deep)
    out[0] = 0
    return A + N * out[:, None], S, unit(N)


class Locks:
    """the strips of a cut (`groups`: how many, and what `grow` asks) as a tube of the game's (`TUBES['locks']`)"""

    def __init__(self, scalp, groups, sex, falls, seed):
        rng = np.random.default_rng(seed + 500)
        n = STRIPS[0]
        rows = [None] * n
        few = [i for i in range(n) if i % KINDS in FEW]
        rest = [i for i in range(n) if i % KINDS not in FEW]
        full = []
        for many, o in groups:
            got = grow(scalp, dict(o, seed=seed), many, rng)
            for i in range(many):
                one = tuple(q[i] for q in got)
                if o.get('few') and few:
                    rows[few.pop(0)] = one
                else:
                    full.append(one)
        # (what is left over of one kind goes to the other; what lies deepest gets the dark pictures)
        places = sorted(rest + few)
        if len(full) != len(places):
            raise SystemExit(f'{len(full)} strips for {len(places)} places')
        deep = [i for i in places if i % KINDS in DEEP]
        order = sorted(range(len(full)), key=lambda i: full[i][3])
        low = set(order[:len(deep)])
        a, b = [full[i] for i in range(len(full)) if i in low], [full[i] for i in range(len(full)) if i not in low]
        for i in places:
            rows[i] = (a if i % KINDS in DEEP else b).pop(0)
        self.levels, self.gap = [], 0.0
        self.weigh = head_weights(sex, falls)
        m = rows[0][0].shape[0]
        upper = [i for i in range(n) if i % KINDS in UPPER]
        for l in range(LEVELS):
            many, points = STRIPS[l], ALONG[l]
            A, Nn, u = np.zeros((points, many * 2, 3)), np.zeros((points, many * 2, 3)), np.zeros(many * 2)
            for i in range(many):
                k = upper[(i * 5) % len(upper)] if l > 1 else i
                ps, S, nn, _ = rows[k]
                ps, S, nn = fewer(ps, S, nn, points)
                if l > 2:
                    ps, S = ps * 0 + ps[:1], S * 0
                for e, sgn in ((0, -1), (1, 1)):
                    A[:, 2 * i + e] = ps + S * sgn * BROADER[l]
                    Nn[:, 2 * i + e] = unit(nn + unit(S + 1e-9) * sgn * .30)
                    u[2 * i + e] = (k % KINDS + (.04 if e == 0 else .96)) / KINDS
            v = (INSIDE + np.linspace(0, 1, points) * (LOCK_SQUARE[1] - 2 * INSIDE)) / LOCK_SQUARE[1]
            uv = np.stack([np.broadcast_to(u[None], A.shape[:2]), np.broadcast_to(v[:, None], A.shape[:2])], -1)
            self.levels.append(dict(P=A, N=Nn, uv=uv))
        for k_, x in lock_picture().items():
            setattr(self, k_, x)
