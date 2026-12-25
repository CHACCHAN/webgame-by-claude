"""
Cloth, solved: points joined by threads (warp, weft), diagonals (which give easily: that is why cloth hangs in folds) and
struts over two threads (its stiffness), in very small steps (extended position based dynamics), against solids given as
distances on a grid. Compiled by numba; a shirt of 26 000 points settles in some twenty seconds, where Blender's own cloth
took more than ten minutes. Runs in `uv run --with numba --with scipy --with numpy python`, not in Blender.
"""
import numpy as np
from numba import njit

#: N/m of a strip one thread wide: along the threads (many times softer than cotton's, many times more than its weight asks
#: for), across them, and against being folded
THREAD, SHEAR, STRUT, BEAM = 150.0, .5, 3.0, 2.2


def distances(field, reach=.10):
    """true distances (m) of a `people_kit.Field`, out to `reach`: what the shapes said is only right near the skin"""
    d = field.d.astype(np.float64)
    h = field.h
    n = d.shape
    out = np.full(n, 9.0)
    _near(d, out, h)
    for _ in range(2):
        _sweep(out, h)
    out = np.minimum(out, reach)
    return np.where(d < 0, -out, out).astype(np.float32)


@njit(cache=True)
def _near(d, out, h):
    """the grid's points beside the surface: how far it is along the axes"""
    X, Y, Z = d.shape
    for i in range(1, X - 1):
        for j in range(1, Y - 1):
            for k in range(1, Z - 1):
                a = d[i, j, k]
                s = 0.0
                for u, v, w in ((1, 0, 0), (0, 1, 0), (0, 0, 1)):
                    m = 9.0
                    for g in (1, -1):
                        b = d[i + g * u, j + g * v, k + g * w]
                        if (a < 0) != (b < 0):
                            m = min(m, h * abs(a) / max(abs(a) + abs(b), 1e-12))
                    if m < 8:
                        s += 1 / max(m, 1e-5) ** 2
                if s > 0:
                    out[i, j, k] = 1 / np.sqrt(s)


@njit(cache=True)
def _sweep(t, h):
    X, Y, Z = t.shape
    for a in (1, -1):
        for b in (1, -1):
            for c in (1, -1):
                for i in (range(X) if a > 0 else range(X - 1, -1, -1)):
                    for j in (range(Y) if b > 0 else range(Y - 1, -1, -1)):
                        for k in (range(Z) if c > 0 else range(Z - 1, -1, -1)):
                            x = min(t[i - 1, j, k] if i else 9.0, t[i + 1, j, k] if i < X - 1 else 9.0)
                            y = min(t[i, j - 1, k] if j else 9.0, t[i, j + 1, k] if j < Y - 1 else 9.0)
                            z = min(t[i, j, k - 1] if k else 9.0, t[i, j, k + 1] if k < Z - 1 else 9.0)
                            if x > y:
                                x, y = y, x
                            if y > z:
                                y, z = z, y
                            if x > y:
                                x, y = y, x
                            q = x + h
                            if q > y:
                                q = .5 * (x + y + np.sqrt(max(2 * h * h - (x - y) ** 2, 0)))
                                if q > z:
                                    s = x + y + z
                                    q = (s + np.sqrt(max(s * s - 3 * (x * x + y * y + z * z - h * h), 0))) / 3
                            if q < t[i, j, k]:
                                t[i, j, k] = q


# ---------------------------------------------------------------- what holds the points together

def threads(v, q, grow=0.0):
    """(pairs, rest lengths, kind) of a net of quads: 0 a thread, 1 a diagonal, 2 a strut over two threads"""
    e = {}
    for a, b, c, d in q:
        for x, y, o, p in ((a, b, d, c), (b, c, a, d), (c, d, b, a), (d, a, c, b)):
            e.setdefault((min(x, y), max(x, y)), []).append((x, y, o, p) if x < y else (y, x, p, o))
    pairs, kind = [], []
    for (x, y), s in e.items():
        pairs.append((x, y)), kind.append(0)
        if len(s) == 2:
            # (beside x on both sides, beside y on both sides)
            pairs += [(s[0][2], s[1][2]), (s[0][3], s[1][3])]
            kind += [2, 2]
    for a, b, c, d in q:
        pairs += [(a, c), (b, d)]
        kind += [1, 1]
    pairs, kind = np.array(pairs, np.int32), np.array(kind, np.int8)
    ok = pairs[:, 0] != pairs[:, 1]
    pairs, kind = pairs[ok], kind[ok]
    L = np.linalg.norm(v[pairs[:, 0]] - v[pairs[:, 1]], axis=1) * (1 + grow)
    return pairs, L, kind


def tethers(grids, v, spans=(6, 18), grow=0.0):
    """
    what keeps a long thread from giving bit by bit: along every grid's columns and rows, pairs `span` threads apart with
    the thread's own length between them. They only pull.
    """
    pairs, L = [], []
    for g in grids:
        for m in (g, g.T):
            s = np.r_[np.zeros((1, m.shape[1])), np.cumsum(np.linalg.norm(np.diff(v[m], axis=0), axis=-1), 0)]
            for k in spans:
                if len(m) <= k:
                    continue
                i = np.arange(0, len(m) - k, max(1, k // 3))
                i = np.unique(np.r_[i, len(m) - 1 - k])
                pairs.append(np.stack([m[i], m[i + k]], -1).reshape(-1, 2))
                L.append((s[i + k] - s[i]).ravel() * (1.006 + grow))
    pairs, L = np.vstack(pairs).astype(np.int32), np.concatenate(L)
    ok = pairs[:, 0] != pairs[:, 1]
    return pairs[ok], L[ok]


def beams(grids, v, spans=(4, 8, 12)):
    """
    a cloth's stiffness at the size of its folds: along every grid's columns and rows, pairs `span` threads apart that do
    not like to come nearer than the pattern has them. They only push; (pairs, lengths, span)
    """
    pairs, L, wide = [], [], []
    for g in grids:
        for m in (g, g.T):
            for k in spans:
                if len(m) <= k:
                    continue
                a, b = m[:-k], m[k:]
                pairs.append(np.stack([a, b], -1).reshape(-1, 2))
                L.append(np.linalg.norm(v[a] - v[b], axis=-1).ravel())
                wide.append(np.full(a.size, k))
    pairs, L, wide = np.vstack(pairs).astype(np.int32), np.concatenate(L), np.concatenate(wide)
    ok = pairs[:, 0] != pairs[:, 1]
    return pairs[ok], L[ok], wide[ok]


@njit(cache=True, fastmath=True)
def _solve(x, w, pairs, L, soft, way, back):
    """one sweep over the threads: `soft` = how much each gives (m/N over dt²); way 0 both, 1 only pulls, −1 only pushes"""
    m = len(pairs)
    for n in range(m):
        k = m - 1 - n if back else n
        i, j = pairs[k, 0], pairs[k, 1]
        wi, wj = w[i], w[j]
        s = wi + wj
        dx, dy, dz = x[i, 0] - x[j, 0], x[i, 1] - x[j, 1], x[i, 2] - x[j, 2]
        l = np.sqrt(dx * dx + dy * dy + dz * dz)
        c = l - L[k]
        if s == 0 or l < 1e-9 or c * way[k] < 0:
            continue
        g = -c / (l * (s + soft[k]))
        x[i, 0] += wi * g * dx
        x[i, 1] += wi * g * dy
        x[i, 2] += wi * g * dz
        x[j, 0] -= wj * g * dx
        x[j, 1] -= wj * g * dy
        x[j, 2] -= wj * g * dz


@njit(cache=True, fastmath=True)
def _look(d, lo, h, px, py, pz):
    """distance and slope at a place"""
    X, Y, Z = d.shape
    a, b, c = (px - lo[0]) / h, (py - lo[1]) / h, (pz - lo[2]) / h
    if a < 0 or b < 0 or c < 0 or a >= X - 1.001 or b >= Y - 1.001 or c >= Z - 1.001:
        return 9.0, 0.0, 0.0, 0.0
    i, j, k = int(a), int(b), int(c)
    u, v, w = a - i, b - j, c - k
    d000, d001, d010, d011 = d[i, j, k], d[i, j, k + 1], d[i, j + 1, k], d[i, j + 1, k + 1]
    d100, d101, d110, d111 = d[i + 1, j, k], d[i + 1, j, k + 1], d[i + 1, j + 1, k], d[i + 1, j + 1, k + 1]
    c00, c01, c10, c11 = d000 * (1 - w) + d001 * w, d010 * (1 - w) + d011 * w, d100 * (1 - w) + d101 * w, d110 * (1 - w) + d111 * w
    e0, e1 = c00 * (1 - v) + c01 * v, c10 * (1 - v) + c11 * v
    gx = e1 - e0
    gy = (c01 - c00) * (1 - u) + (c11 - c10) * u
    z0 = (d000 * (1 - v) + d010 * v) * (1 - u) + (d100 * (1 - v) + d110 * v) * u
    z1 = (d001 * (1 - v) + d011 * v) * (1 - u) + (d101 * (1 - v) + d111 * v) * u
    gz = z1 - z0
    n = np.sqrt(gx * gx + gy * gy + gz * gz)
    if n < 1e-12:
        return e0 * (1 - u) + e1 * u, 0.0, 0.0, 0.0
    return e0 * (1 - u) + e1 * u, gx / n, gy / n, gz / n


@njit(cache=True, fastmath=True)
def _touch(x, old, w, d, lo, h, gap, rub, at, was, c, s, c0, s0, side, safe, drift, most):
    """
    Out of a solid that has turned about the way ahead (its cosine and sine, a step ago c0, s0) round `at` (`was`); `side`
    −1: its mirror image. What lies on it is held by friction.
    """
    for i in range(len(x)):
        # (nothing can have come nearer than the way both went since it was last looked at)
        safe[i] -= drift + np.sqrt((x[i, 0] - old[i, 0]) ** 2 + (x[i, 1] - old[i, 1]) ** 2 + (x[i, 2] - old[i, 2]) ** 2)
        if w[i] == 0 or safe[i] > gap:
            continue
        px, py = (x[i, 0] - at[0]) * side, x[i, 1] - at[1]
        qx, qy, qz = px * c + py * s, -px * s + py * c, x[i, 2] - at[2]
        r, nx, ny, nz = _look(d, lo, h, qx, qy, qz)
        safe[i] = min(r, .08) * .9
        if r >= gap:
            continue
        k = min(gap - r, most)
        qx += nx * k
        qy += ny * k
        qz += nz * k
        # (where this place of the solid was a step ago: rubbing is against that)
        ox, oy, oz = (old[i, 0] - was[0]) * side, old[i, 1] - was[1], old[i, 2] - was[2]
        tx, ty, tz = ox * c0 + oy * s0, -ox * s0 + oy * c0, oz
        mx, my, mz = qx - tx, qy - ty, qz - tz
        n = mx * nx + my * ny + mz * nz
        mx, my, mz = mx - n * nx, my - n * ny, mz - n * nz
        l = np.sqrt(mx * mx + my * my + mz * mz)
        if l > 1e-12:
            f = min(1.0, rub * k / l) if l > rub * k * .5 else 1.0
            qx -= mx * f
            qy -= my * f
            qz -= mz * f
        x[i, 0] = (qx * c - qy * s) * side + at[0]
        x[i, 1] = qx * s + qy * c + at[1]
        x[i, 2] = qz + at[2]


@njit(cache=True, fastmath=True)
def _near_ones(x, rest, r, far):
    """pairs of points nearer than r though the pattern has them further apart than `far`"""
    n = len(x)
    size = 2 * n + 1
    head, nxt, key = np.full(size, -1, np.int32), np.empty(n, np.int32), np.empty((n, 3), np.int32)
    for i in range(n):
        a, b, c = int(np.floor(x[i, 0] / r)), int(np.floor(x[i, 1] / r)), int(np.floor(x[i, 2] / r))
        key[i, 0], key[i, 1], key[i, 2] = a, b, c
        h = abs((a * 92837111) ^ (b * 689287499) ^ (c * 283923481)) % size
        nxt[i] = head[h]
        head[h] = i
    r2, out, m = r * r, np.empty((n * 12, 2), np.int32), 0
    for i in range(n):
        for a in range(-1, 2):
            for b in range(-1, 2):
                for c in range(-1, 2):
                    A, B_, C = key[i, 0] + a, key[i, 1] + b, key[i, 2] + c
                    j = head[abs((A * 92837111) ^ (B_ * 689287499) ^ (C * 283923481)) % size]
                    while j >= 0:
                        if j > i and key[j, 0] == A and key[j, 1] == B_ and key[j, 2] == C and m < len(out):
                            if (x[i, 0] - x[j, 0]) ** 2 + (x[i, 1] - x[j, 1]) ** 2 + (x[i, 2] - x[j, 2]) ** 2 < r2:
                                if (rest[i, 0] - rest[j, 0]) ** 2 + (rest[i, 1] - rest[j, 1]) ** 2 + (rest[i, 2] - rest[j, 2]) ** 2 > far * far:
                                    out[m, 0], out[m, 1] = i, j
                                    m += 1
                        j = nxt[j]
    return out[:m]


@njit(cache=True, fastmath=True)
def _apart(x, w, near, r):
    """cloth on cloth: those pairs keep `r` apart"""
    for n in range(len(near)):
        i, j = near[n, 0], near[n, 1]
        dx, dy, dz = x[i, 0] - x[j, 0], x[i, 1] - x[j, 1], x[i, 2] - x[j, 2]
        l = dx * dx + dy * dy + dz * dz
        if 1e-14 < l < r * r and w[i] + w[j] > 0:
            l = np.sqrt(l)
            k = .5 * (r - l) / l / (w[i] + w[j])
            x[i, 0] += w[i] * k * dx
            x[i, 1] += w[i] * k * dy
            x[i, 2] += w[i] * k * dz
            x[j, 0] -= w[j] * k * dx
            x[j, 1] -= w[j] * k * dy
            x[j, 2] -= w[j] * k * dz


@njit(cache=True, fastmath=True)
def _advance(x, vel, w, g, dt, air):
    old = x.copy()
    for i in range(len(x)):
        if w[i] > 0:
            for c in range(3):
                vel[i, c] = vel[i, c] * air + (g * dt if c == 1 else 0.0)
                x[i, c] += vel[i, c] * dt
    return old


@njit(cache=True, fastmath=True)
def _pull(x, w, to, soft):
    for i in range(len(x)):
        if soft[i] >= 0:
            k = 1 / (1 + soft[i])
            for c in range(3):
                x[i, c] += (to[i, c] - x[i, c]) * k


@njit(cache=True, fastmath=True)
def _finish(x, old, vel, dt, most):
    for i in range(len(x)):
        s = 0.0
        for c in range(3):
            vel[i, c] = (x[i, c] - old[i, c]) / dt
            s += vel[i, c] ** 2
        s = np.sqrt(s)
        if s > most:
            for c in range(3):
                vel[i, c] *= most / s


class Solid:
    """
    a field whose values are true `distances`, and how it moves: None, or [(place, degrees)] at even times while the arms come down; `side` −1
    mirrors it; `since`: the share of that time from which on it is there (then it comes up softly)
    """

    def __init__(self, field, way=None, side=1, since=0.0):
        self.d, self.lo, self.h, self.way, self.side, self.since = field.d.astype(np.float32), field.lo.astype(np.float64), field.h, way, side, since

    def when(self, t):
        if self.way is None:
            return np.zeros(3), 0.0
        k = np.clip(t, 0, 1) * (len(self.way) - 1)
        i = min(int(k), len(self.way) - 2)
        f = k - i
        (p, a), (q, b) = self.way[i], self.way[i + 1]
        return np.asarray(p) * (1 - f) + np.asarray(q) * f, np.radians(a * (1 - f) + b * f)


def settle(v, q, solids, poses, hold, *, grids=(), stiff=1.0, bend=1.0, shear=1.0, grow=0.0, mass=.2, down=1.0, still=.9, steps=12, gap=.0025, rub=.16, thick=.0045, quiet=.4, extra=None, say=None, warp=None, start=None, limit=None, mid=None):
    """
    v, q: the pattern as it is laid on; solids: `Solid`s; poses: where the held points are at even times over the first
    `down` seconds; hold: 0 … 1 how firmly. grids: the panels (rows × columns of numbers), for the long threads. mass kg/m²;
    bend: how stiff (1 a shirt, 15 a tailored jacket). `extra`: more pairs (i, j, length) that are drawn together (a
    button). `quiet`: s at the end with much air, so that nothing swings. `start`: where it is laid, if that is not its cut.
    Half a garment: `limit` = how near each point may come to the body's middle (x), `mid` = the points on it.
    """
    x = (v if start is None else start).astype(np.float64).copy()
    n = len(x)
    pairs, L, kind = threads(v.astype(np.float64), q, grow)
    if warp is not None:
        # (a length of its own for some threads: function of (pairs, lengths, kinds))
        L = warp(pairs, L, kind)
    dt = 1 / 60 / steps
    # each point's own share of the cloth's weight
    a, b, c, d = (v[q[:, i]] for i in range(4))
    area = .5 * np.linalg.norm(np.cross(c - a, d - b), axis=1)
    m = np.bincount(q.ravel(), np.repeat(area / 4, 4), n) * mass
    m = np.maximum(m, np.median(m) * .5)
    w = 1 / m
    # how much the threads give (m/N): of a strip a thread wide; diagonals a good deal more, struts by the bending
    give = np.where(kind == 0, 1 / (THREAD * stiff), np.where(kind == 1, 1 / (SHEAR * stiff * shear), 1 / (STRUT * bend)))
    way = np.where(kind == 2, -1.0, 0.0)
    # (by where they lie: what is sewn together lies together in memory)
    o = np.argsort(np.minimum(pairs[:, 0], pairs[:, 1]), kind='stable')
    pairs, L, give, way = pairs[o], L[o], give[o], way[o]
    if len(grids):
        P2, L2 = tethers(grids, v, grow=grow)
        P3, L3, wide = beams(grids, v)
        pairs, L = np.vstack([P2, P3, pairs]), np.r_[L2, L3, L]
        give, way = np.r_[np.full(len(P2), 1 / (3 * THREAD)), wide / 2 / (BEAM * bend), give], np.r_[np.ones(len(P2)), np.full(len(P3), -1.0), way]
    if extra is not None and len(extra):
        pairs = np.vstack([pairs, np.array([e[:2] for e in extra], np.int32)])
        L, give, way = np.r_[L, [e[2] for e in extra]], np.r_[give, np.full(len(extra), 1 / 400)], np.r_[way, np.zeros(len(extra))]
    pairs = np.ascontiguousarray(pairs.astype(np.int32))
    soft = give / dt ** 2
    pin = np.where(hold > 0, (1 / np.maximum(hold, 1e-4) - 1) * 220 * 16 / steps, -1.0)
    pin = np.where(hold >= .999, 0.0, pin)
    vel = np.zeros_like(x)
    P = np.stack(poses)
    frames = int(round((down + still) * 60))
    before = [s.when(0) for s in solids]
    safe = [np.zeros(n) for _ in solids]
    near = None
    for f in range(frames):
        late = f / 60 > down + still - quiet
        air = (.996 if not late else .97) ** (16 / steps)
        for k in range(steps):
            t = (f + (k + 1) / steps) / 60 / down
            old = _advance(x, vel, w, -9.81, dt, air)
            g = np.clip(t, 0, 1) * (len(P) - 1)
            i = min(int(g), max(len(P) - 2, 0))
            to = P[i] if len(P) == 1 else P[i] * (1 - (g - i)) + P[i + 1] * (g - i)
            _solve(x, w, pairs, L, soft, way, False)
            _pull(x, w, to, pin)
            if thick:
                if k % 6 == 0:
                    near = _near_ones(x, v, thick * 1.7, thick * 2)
                _apart(x, w, near, thick)
            for n_, (s, (p0, a0)) in enumerate(zip(solids, before)):
                if t < s.since:
                    continue
                p1, a1 = s.when(t)
                drift = 0.0 if s.way is None else np.linalg.norm(p1 - p0) + abs(a1 - a0) * .75
                _touch(x, old, w, s.d, s.lo, s.h, gap, rub, p1, p0, np.cos(a1), np.sin(a1), np.cos(a0), np.sin(a0), s.side, safe[n_], drift, 9.0 if not s.since else .0004 + .004 * max(t - s.since, 0))
            before = [s.when(t) for s in solids]
            if limit is not None:
                np.maximum(x[:, 0], limit, out=x[:, 0])
                x[mid, 0] = 0
            _finish(x, old, vel, dt, 4.0)
        if say and f % 30 == 29:
            say(f'{f + 1}/{frames}: {np.linalg.norm(vel, axis=1).mean() * 100:.1f} cm/s')
    return x
