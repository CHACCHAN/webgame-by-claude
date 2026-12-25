"""
The rider under his leathers (numpy only): the joints a bike's seat, grips and pegs ask for, and the body with its armour
as a signed distance. rider_suit.py lays the leather over it, rider_gear.py adds helmet, gloves and boots.

Frame: the game's, metres; +x the rider's left, +y up, +z ahead, origin on the ground between the tyres. A man of 1.74 m
(segment lengths after Drillis and Contini's shares of the stature), 68 kg, with the armour of a one-piece racing suit.

Everything here is told for the left side and mirrored: the rider sits straight. (The leather is not mirrored: its folds
fall as they will on either side.)
"""
import math

import numpy as np

TAU = 2 * math.pi
UPPER_ARM, FOREARM, THIGH, SHANK = 0.300, 0.258, 0.428, 0.424
HIP_HALF, SHOULDER_HALF = 0.090, 0.186
SPINE = 0.545                                                           # from the line of the hip joints to the lowest neck joint


def v3(*a):
    return np.array(a, float)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def ramp(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def smin(a, b, k):
    """the union of two bodies with a fillet of about k"""
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * h * k / 6.0


def smax(a, b, k):
    return -smin(-a, -b, k)


def two_bones(a, t, l1, l2, pole, side=None):
    """the middle joint of a limb from a to t (shortened when it cannot reach), bent towards `pole`; side: the joint's x
    asked for (the bend is then turned about the line from a to t until it is there)"""
    d = t - a
    n = min(float(np.linalg.norm(d)), (l1 + l2) * 0.995)
    u = unit(d)
    x = (l1 * l1 - l2 * l2 + n * n) / (2 * n)
    h = math.sqrt(max(0.0, l1 * l1 - x * x))
    p = unit(pole - u * (pole @ u))
    if side is not None:
        q = unit(v3(1, 0, 0) - u * u[0])                                 # the way outwards; p' = c·e + s·q with e level with x
        e = np.cross(q, u)
        e = e if e @ pole > 0 else -e
        s = np.clip((side - (a + u * x)[0]) / max(1e-6, h * q[0]), -0.98, 0.98)
        p = e * math.sqrt(1 - s * s) + q * s
    return a + u * x + p * h, a + u * n


class Pose:
    """
    How a bike seats its rider. hip: (y, z) of the line through the hip joints; lean: the spine's slope over the horizontal
    in degrees at the pelvis and at the neck's foot; head: the slope of the neck and of the look (degrees, + = up);
    grip: the middle of the left grip, bar: its direction outwards; peg: the middle of the left peg where the ball of the
    foot stands; toe: degrees the toes point down (−: up), out: degrees they point outwards; knee, elbow: how far out
    (x) the joints stand.
    """

    def __init__(self, hip, lean, head, grip, bar, peg, toe=8.0, out=10.0, knee=0.240, elbow=0.345, wrist=(0.020, 0.030, -0.078), forward=0.035):
        self.hip, self.lean, self.head = hip, lean, head
        self.grip, self.bar, self.peg = v3(*grip), unit(v3(*bar)), v3(*peg)
        self.toe, self.out, self.knee, self.elbow, self.wrist, self.forward = math.radians(toe), math.radians(out), knee, elbow, v3(*wrist), forward


class Bones:
    """the joints of a pose; the spine as points with their directions (up = towards the head, back = out of the back)"""

    def __init__(self, pose):
        self.pose = pose
        n = 80
        s = np.linspace(-0.16, 1.24, n)                                  # beyond both ends: the seat, the neck
        a0, a1 = (math.radians(q) for q in pose.lean)
        e = np.clip(s, 0, 1)
        ang = a0 + (a1 - a0) * (0.35 * e + 0.65 * e * e * (3 - 2 * e))
        up = np.stack([0 * s, np.sin(ang), np.cos(ang)], 1)
        P = np.zeros((n, 3))
        P[1:] = np.cumsum((up[1:] + up[:-1]) * 0.5 * np.diff(s)[:, None] * SPINE, 0)
        k = int(np.argmin(np.abs(s)))
        P += v3(0, *pose.hip) - (P[k] + up[k] * (0 - s[k]) * SPINE)
        self.s, self.P, self.up = s, P, up
        self.back = np.stack([0 * s, up[:, 2], -up[:, 1]], 1)
        c7, u, b = self.at(1.0)
        self.c7 = c7
        self.hip = v3(HIP_HALF, *pose.hip)
        sh = c7 - u * 0.058 - b * 0.056 + v3(SHOULDER_HALF, 0, 0)
        bar = pose.bar
        fwd = unit(np.cross(v3(0, 1, 0), bar) * -1.0) if np.cross(v3(0, 1, 0), bar)[2] < 0 else unit(np.cross(v3(0, 1, 0), bar))
        self.fwd = fwd                                                   # ahead of the grip, level
        w = pose.wrist
        self.wrist = pose.grip + bar * w[0] + v3(0, 1, 0) * w[1] + fwd * w[2]
        self.shoulder = sh + unit(self.wrist - sh) * pose.forward        # the arm reaching ahead pulls the shoulder with it
        self.elbow, self.wrist = two_bones(self.shoulder, self.wrist, UPPER_ARM, FOREARM, v3(0.3, -1.0, -0.3), pose.elbow)
        # the foot: its ball on the peg, the ankle behind and above it
        c, d = math.cos(pose.toe), math.sin(pose.toe)
        o, q = math.cos(pose.out), math.sin(pose.out)
        ahead, over = v3(q * c, -d, o * c), v3(q * d, c, o * d)
        self.sole = pose.peg + v3(0, 0.012, 0)                           # the peg's upper side
        self.foot = (ahead, over, np.cross(over, ahead))                 # ahead, up, outwards
        self.ankle = self.sole + over * 0.108 - ahead * 0.118
        self.knee, self.ankle = two_bones(self.hip, self.ankle, THIGH, SHANK, v3(0, 0.6, 0.75), pose.knee)
        h, e_ = (math.radians(q) for q in pose.head)
        self.neck = v3(0, math.sin(h), math.cos(h))
        self.skull = c7 + self.neck * 0.178 + v3(0, 0.0, 0.028)          # the middle of the helmet
        self.look = v3(0, math.sin(e_), math.cos(e_))
        self.eyes = self.skull + self.look * 0.080 + np.cross(self.look, v3(1, 0, 0)) * 0.012

    def at(self, s):
        """the spine at share s: point, up, back"""
        s = np.asarray(s, float)
        f = lambda A: np.stack([np.interp(s, self.s, A[:, j]) for j in range(3)], -1)
        return f(self.P), unit(f(self.up)), unit(f(self.back))


# ---------------------------------------------------------------------------------------------------- limbs and trunk

class Table:
    """a radius over the bearing (periodic, any number of even bearings from 0) and the way along (0…1): smooth in both"""

    def __init__(self, along, rows, n=97, m=96):
        along, rows = np.asarray(along, float), np.asarray(rows, float)
        t = np.linspace(along[0], along[-1], n)
        A = np.stack([_pchip(along, rows[:, k], t) for k in range(rows.shape[1])], 1)
        q = rows.shape[1]
        F = np.fft.rfft(A, axis=1)
        G = np.zeros((n, m // 2 + 1), complex)
        w = np.ones(F.shape[1])
        if q % 2 == 0:
            w[-1] = 0.5
        G[:, :F.shape[1]] = F * w * (m / q)
        self.t0, self.dt, self.V = t[0], t[1] - t[0], np.fft.irfft(G, m, axis=1)
        self.n, self.m = n, m

    def __call__(self, a, t):
        x = np.clip((t - self.t0) / self.dt, 0, self.n - 1.001)
        i = x.astype(int)
        fx = x - i
        y = (a % TAU) / TAU * self.m
        j = y.astype(int)
        fy = y - j
        j %= self.m
        k = (j + 1) % self.m
        V = self.V
        return (V[i, j] * (1 - fy) + V[i, k] * fy) * (1 - fx) + (V[i + 1, j] * (1 - fy) + V[i + 1, k] * fy) * fx


def _pchip(x, y, q):
    """monotone cubic through (x, y)"""
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.zeros(len(x))
    same = d[1:] * d[:-1] > 0
    w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    m[1:-1][same] = ((w1 + w2)[same]) / (w1[same] / d[:-1][same] + w2[same] / d[1:][same])
    m[0], m[-1] = d[0], d[-1]
    i = np.clip(np.searchsorted(x, q, 'right') - 1, 0, len(x) - 2)
    t = (q - x[i]) / h[i]
    return y[i] * (1 + 2 * t) * (1 - t) ** 2 + h[i] * m[i] * t * (1 - t) ** 2 + y[i + 1] * t * t * (3 - 2 * t) + h[i] * m[i + 1] * t * t * (t - 1)


class Limb:
    """a straight limb from a to b with the radius `table` (share along, bearing from `front` towards `side`)"""

    def __init__(self, a, b, front, table):
        self.a, self.u, self.L = a, unit(b - a), float(np.linalg.norm(b - a))
        self.f = unit(front - self.u * (front @ self.u))
        self.s, self.table = np.cross(self.u, self.f), table

    def __call__(self, P):
        Q = P - self.a
        t = Q @ self.u
        x, y = Q @ self.f, Q @ self.s
        over = np.maximum(np.maximum(-t, t - self.L), 0.0)
        r = np.sqrt(x * x + y * y + over * over + 1e-12)
        return r - self.table(np.arctan2(y, x), np.clip(t / self.L, 0, 1))


def ball(P, c, R, s, k=1.0):
    """an ellipsoid: middle c, axes R (rows), half axes s; its distance is good near the skin"""
    Q = (P - c) @ np.asarray(R).T
    s = np.asarray(s, float)
    a = np.sqrt(((Q / s) ** 2).sum(-1) + 1e-12)
    b = np.sqrt(((Q / (s * s)) ** 2).sum(-1) + 1e-12)
    return a * (a - 1.0) / b * k


def cone(P, a, b, ra, rb):
    """a round cone from a to b"""
    d = b - a
    L = float(np.linalg.norm(d))
    u = d / L
    Q = P - a
    t = Q @ u
    r = np.sqrt(np.maximum((Q * Q).sum(-1) - t * t, 0.0))
    s = (ra - rb) / L
    c = math.sqrt(max(1e-9, 1 - s * s))
    q = np.clip((t + r * s / c) / L, 0, 1)
    return np.sqrt(r * r + (t - q * L) ** 2) - (ra + (rb - ra) * q)


# radii in metres with the suit's leather and lining on (3 mm of leather and a mesh lining over the skin); eight bearings:
# thigh and shank from the front (the knee cap's side) over the outside to the back and the inside
_THIGH = Table((0.0, 0.12, 0.30, 0.52, 0.72, 0.88, 1.0), (
    (0.092, 0.094, 0.098, 0.100, 0.102, 0.100, 0.092, 0.090),
    (0.094, 0.095, 0.097, 0.097, 0.097, 0.096, 0.091, 0.091),
    (0.095, 0.094, 0.092, 0.090, 0.088, 0.088, 0.087, 0.091),
    (0.090, 0.088, 0.084, 0.081, 0.078, 0.079, 0.081, 0.086),
    (0.080, 0.077, 0.072, 0.069, 0.067, 0.069, 0.073, 0.078),
    (0.071, 0.069, 0.064, 0.061, 0.060, 0.062, 0.067, 0.071),
    (0.066, 0.065, 0.062, 0.058, 0.057, 0.059, 0.064, 0.066)))
_SHANK = Table((0.0, 0.10, 0.24, 0.40, 0.60, 0.80, 1.0), (
    (0.064, 0.064, 0.062, 0.058, 0.057, 0.059, 0.063, 0.065),
    (0.060, 0.061, 0.061, 0.062, 0.063, 0.063, 0.062, 0.061),
    (0.053, 0.056, 0.061, 0.067, 0.071, 0.069, 0.062, 0.055),
    (0.049, 0.052, 0.058, 0.066, 0.071, 0.067, 0.058, 0.051),
    (0.045, 0.047, 0.050, 0.054, 0.058, 0.055, 0.050, 0.046),
    (0.041, 0.042, 0.043, 0.044, 0.046, 0.044, 0.042, 0.041),
    (0.040, 0.041, 0.042, 0.044, 0.046, 0.043, 0.041, 0.040)))
# upper arm and forearm from the outside of the bend (triceps, elbow, ulna)
_UPPER = Table((0.0, 0.18, 0.40, 0.62, 0.84, 1.0), (
    (0.058, 0.058, 0.057, 0.056, 0.055, 0.056, 0.057, 0.058),
    (0.056, 0.056, 0.055, 0.055, 0.056, 0.055, 0.055, 0.056),
    (0.053, 0.052, 0.050, 0.052, 0.054, 0.052, 0.050, 0.052),
    (0.050, 0.048, 0.046, 0.049, 0.052, 0.049, 0.046, 0.048),
    (0.047, 0.046, 0.044, 0.043, 0.043, 0.043, 0.044, 0.046),
    (0.046, 0.046, 0.045, 0.042, 0.040, 0.042, 0.045, 0.046)))
_FORE = Table((0.0, 0.16, 0.36, 0.60, 0.84, 1.0), (
    (0.046, 0.046, 0.045, 0.043, 0.041, 0.043, 0.045, 0.046),
    (0.046, 0.047, 0.048, 0.047, 0.046, 0.047, 0.048, 0.047),
    (0.044, 0.046, 0.048, 0.047, 0.045, 0.046, 0.047, 0.045),
    (0.038, 0.040, 0.042, 0.040, 0.038, 0.039, 0.041, 0.039),
    (0.032, 0.034, 0.036, 0.034, 0.031, 0.033, 0.035, 0.033),
    (0.031, 0.033, 0.035, 0.033, 0.030, 0.032, 0.034, 0.032)))

# the trunk about the spine's line (share of it): half width, depth of the back, depth of the front, squareness
_TRUNK = ((-0.16, 0.150, 0.100, 0.085, 2.3), (0.00, 0.166, 0.112, 0.094, 2.3), (0.16, 0.160, 0.096, 0.100, 2.35), (0.33, 0.145, 0.086, 0.106, 2.4),
          (0.50, 0.153, 0.094, 0.112, 2.4), (0.68, 0.172, 0.104, 0.118, 2.45), (0.84, 0.174, 0.102, 0.108, 2.45), (0.96, 0.128, 0.084, 0.084, 2.3), (1.06, 0.078, 0.062, 0.062, 2.1), (1.24, 0.060, 0.056, 0.056, 2.0))


class Figure:
    """the clothed body of a pose: `trunk`, `arm`, `leg` and `all` are signed distances for points (…, 3), x of either sign"""

    def __init__(self, pose, hump=1.0):
        self.bones = B = Bones(pose)
        self.hump = hump
        q = np.array(_TRUNK)
        t = np.linspace(q[0, 0], q[-1, 0], 141)
        self._trunk = [_pchip(q[:, 0], q[:, k], t) for k in range(1, 5)]
        self._t = t
        u1, u2 = unit(B.knee - B.hip), unit(B.ankle - B.knee)
        self.leg_in = unit(np.cross(u1, u2))                             # the axis the knee bends about
        kn = unit(u1 - u2)                                               # out of the knee cap
        self.kneecap = kn
        self.thigh, self.shank = Limb(B.hip, B.knee, kn, _THIGH), Limb(B.knee, B.ankle, kn, _SHANK)
        w1, w2 = unit(B.elbow - B.shoulder), unit(B.wrist - B.elbow)
        self.tip = unit(w1 - w2)                                         # out of the elbow's point
        self.upper, self.fore = Limb(B.shoulder, B.elbow, self.tip, _UPPER), Limb(B.elbow, B.wrist, self.tip, _FORE)
        self.u1, self.u2, self.w1, self.w2 = u1, u2, w1, w2
        # armour under (shoulder, elbow, knee) and on the leather
        out = v3(1, 0, 0)
        c7, up, back = B.at(1.0)
        self.cup_at = B.shoulder + unit(out * 0.9 + back * 0.55 + up * 0.15) * 0.018
        self.cup_R = _frame(unit(out * 0.9 + back * 0.6 + up * 0.2), up)
        side = unit(np.cross(self.w1, self.tip))
        side = side if side[0] > 0 else -side
        self.elbow_out = unit(self.tip + side * 0.35)

    # ------------------------------------------------------------------ the parts (left side: x >= 0)
    def spine_of(self, P):
        """share along the spine, sideways, out of the back (points in the plane x = 0 of the spine's curve)"""
        B = self.bones
        S, U, K = B.P, B.up, B.back
        zy = P[..., 1:]
        s = np.full(P.shape[:-1], 0.5)
        for _ in range(5):                                               # nearest place on the curve by Newton's steps
            c, u, _b = B.at(s)
            s = np.clip(s + ((zy - c[..., 1:]) * u[..., 1:]).sum(-1) / SPINE * 0.9, B.s[0], B.s[-1])
        c, u, b = B.at(s)
        d = P - c
        return s, d[..., 0], (d * b).sum(-1), (d * u).sum(-1)

    def trunk_only(self, P, at=None):
        s, x, y, over = at or self.spine_of(P)
        w, d, f, e = (np.interp(s, self._t, k) for k in self._trunk)
        h = np.where(y > 0, d, f)
        a, b = np.abs(x) / w, np.abs(y) / h
        r = (a ** e + b ** e + 1e-9) ** (1 / e)
        k = np.clip(np.sqrt(x * x + y * y + 1e-9) / np.maximum(r, 1e-6), 0.05, 0.20)   # the radius in this direction
        return (np.sqrt(r * r + (over / 0.070) ** 2) - 1) * k             # a dome over both ends

    def trunk(self, P):
        """the trunk with shoulders, buttocks, back protector and hump"""
        Q = np.concatenate([np.abs(P[..., :1]), P[..., 1:]], -1)
        B = self.bones
        at = s, x, y, _ = self.spine_of(Q)
        f = self.trunk_only(Q, at)
        c7, up, back = B.at(1.0)
        # the yoke of the shoulders: from the neck to the arm's joint, then the shoulder's own cap
        f = smin(f, cone(Q, c7 - up * 0.030 - back * 0.012 + v3(0.030, 0, 0), B.shoulder + back * 0.012, 0.070, 0.066), 0.085)
        f = smin(f, cone(Q, B.at(0.80)[0] + v3(0.095, 0, 0), B.shoulder - up * 0.02, 0.075, 0.060), 0.070)
        # buttocks: the seat's side of the hip, drawn out towards the thigh
        s0, u0, b0 = B.at(0.0)
        f = smin(f, ball(Q, B.hip + b0 * 0.030 - u0 * 0.030 - v3(0.008, 0, 0), _frame(b0, u0), (0.094, 0.104, 0.094)), 0.050)
        # the back protector shows as a flat, square-edged field; the hump over the neck's foot
        d = np.interp(s, self._t, self._trunk[1])
        plate = smax(smax(np.abs(x) - (0.108 - 0.03 * ramp(0.55, 0.05, s)), y - d - 0.010, 0.030), smax((s - 0.98) * SPINE, (0.10 - s) * SPINE, 0.02), 0.030)
        f = smin(f, np.maximum(plate, -y), 0.026)
        if self.hump:
            c, u, b = B.at(0.905)
            q = Q - c - b * 0.070
            a_, h_ = q @ u, q @ b
            wide = 0.074 - 0.020 * ramp(-0.10, 0.10, a_)
            g = smax(np.abs(Q[..., 0]) - wide, np.maximum(np.abs(a_ - 0.005) - 0.120, 0), 0.030)
            rise = 0.062 * self.hump * ramp(-0.150, 0.050, a_) * (1 - ramp(0.105, 0.165, a_))
            f = smin(f, smax(smax(g, h_ - rise, 0.050), -h_ - 0.06, 0.02), 0.024)
        return f

    def leg(self, P):
        B = self.bones
        f = smin(self.thigh(P), self.shank(P), 0.030)
        # the knee cup under the leather: from a hand over the knee cap to the shin
        R = _frame(self.u2, self.kneecap)[[1, 0, 2]]                     # out of the shin, down it, across
        return smin(f, ball(P, B.knee + R[0] * 0.016 + self.u2 * 0.040, R, (0.058, 0.112, 0.060)), 0.040)

    def arm(self, P):
        B = self.bones
        f = smin(self.upper(P), self.fore(P), 0.026)
        R = _frame(self.w2, self.elbow_out)[[1, 0, 2]]
        return smin(f, ball(P, B.elbow + R[0] * 0.006 + self.w2 * 0.036, R, (0.047, 0.092, 0.047)), 0.036)

    def cup(self, P):
        """the shoulder's armour under the leather"""
        return ball(P, self.cup_at, self.cup_R, (0.060, 0.082, 0.074))

    def left(self, P):
        """trunk, arm and leg of the left side as one body"""
        f = self.trunk(P)
        f = smin(f, self.leg(P), 0.055)
        a = smin(self.arm(P), self.cup(P), 0.050)
        return smin(f, a, 0.060)

    def all(self, P):
        return self.left(np.concatenate([np.abs(P[..., :1]), P[..., 1:]], -1))


def _frame(a, b):
    """rows: a, b made square to it, their cross"""
    a = unit(a)
    b = unit(b - a * (b @ a))
    return np.stack([a, b, np.cross(a, b)])


def normal(f, P, h=4e-4):
    """the gradient of a distance, one unit long"""
    e = np.eye(3) * h
    return unit(np.stack([f(P + e[k]) - f(P - e[k]) for k in range(3)], -1))


def shoot(f, O, D, t0=0.0, t1=0.5, n=26, bisect=14):
    """the last place on the rays O + t D (t0…t1) where f goes from inside to outside → t (t0 where the ray starts outside)"""
    O, D = np.broadcast_arrays(np.asarray(O, float), np.asarray(D, float))
    T = np.linspace(t0, t1, n)
    F = np.stack([f(O + D * t) for t in T], -1)
    neg = F <= 0
    k = np.where(neg.any(-1), n - 1 - np.argmax(neg[..., ::-1], -1), 0)
    k = np.minimum(k, n - 2)
    a, b = T[k], T[k + 1]
    for _ in range(bisect):
        m = (a + b) / 2
        g = f(O + D * m[..., None])
        a, b = np.where(g <= 0, m, a), np.where(g <= 0, b, m)
    return np.where(neg.any(-1), (a + b) / 2, t0)
