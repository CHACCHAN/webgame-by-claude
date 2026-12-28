"""
The cockroach's body shells (game frame, real mm; see roach_geom): pronotum, tegmina, thorax, abdomen, head with
compound eyes and mouthparts, antennae, maxillary and labial palps, cerci. Each builder returns Parts with bone
weights; UV rectangles come from roach_tex.LAYOUT.
"""
import math

import numpy as np

import roach_anatomy as A
from roach_geom import Part, bristle, cap_ts, end_profile, frame, rot, smoothstep, tube_rows, unit
from roach_tex import LAYOUT

UP = np.array((0.0, 1.0, 0.0))


# ---------------------------------------------------------------- developed coordinates over the dorsal envelope

class Envelope:
    """arc length across the tegmina's envelope at each z: σ(x) and its inverse"""

    def __init__(self):
        self.xs = np.linspace(0.0, A.ENV_A * 1.15, 400)

    def sigma(self, x, z):
        xs = self.xs
        # Magnitude of env_slope at all non-negative x for this one z.
        sl = A.smooth_interp(A.ENV_DROP, z) * A.ENV_P / A.ENV_A ** A.ENV_P * xs ** (A.ENV_P - 1)
        ds = np.sqrt(1 + sl ** 2)
        cum = np.concatenate([[0.0], np.cumsum((ds[1:] + ds[:-1]) / 2 * np.diff(xs))])
        return math.copysign(float(np.interp(abs(x), xs, cum)), x), (xs, cum)

    def x_of(self, s, z):
        _, (xs, cum) = self.sigma(1.0, z)
        return math.copysign(float(np.interp(abs(s), cum, xs)), s)

    def point(self, x, z, off):
        """the envelope at (x, z), `off` mm out along its normal (in the x-y plane)"""
        y = A.env_y(x, z)
        sl = A.env_slope(x, z)
        n = unit((-sl, 1.0))
        return np.array((x + n[0] * off, y + n[1] * off, z))


ENV = Envelope()


class WingShape:
    """one tegmen's planform in developed coordinates (σ across, z along): inner (anal) and outer (costal) margins"""

    def __init__(self, side):
        self.side = side                                  # +1 left (on top), -1 right (under)
        self.apex = A.wing_apex(side)
        self.z0 = A.WING_BASE

    def margins(self, z):
        xi, xo = A.wing_margins(self.side, z)
        return ENV.sigma(xi, z)[0], ENV.sigma(xo, z)[0]

    def zs(self, n):
        """rows from the base to the apex, denser at the rounded apex"""
        az = self.apex[1]
        z_mid = A.WING_ROUND + 1.25
        n1 = int(n * 0.72)
        zs = [self.z0 + (z_mid - self.z0) * k / n1 for k in range(n1)]
        n2 = n - n1
        for k in range(n2 + 1):
            a = k / n2
            zs.append(z_mid + (az - z_mid) * math.sin(a * math.pi / 2))
        return zs


def wing_lift(x, side):
    """the left tegmen rides on the right one where they overlap"""
    if side < 0:
        return 0.0
    return (A.WING_THICK + 0.05) * (1 - float(smoothstep(A.OVERLAP_RIGHT + 0.3, A.OVERLAP_RIGHT + 1.7, x)))


def build_tegmen(side):
    shape = WingShape(side)
    name = 'tegmen_L' if side > 0 else 'tegmen_R'
    region = LAYOUT[name]
    part = Part(name, 'roach_shell')
    zs = shape.zs(52)
    nc = 17
    # σ range of the whole wing (for the UV rectangle)
    sig = [shape.margins(z) for z in zs]
    smin = min(min(a, b) for a, b in sig)
    smax = max(max(a, b) for a, b in sig)
    zmin, zmax = min(zs), max(zs)
    shape.uv_box = (smin, smax, zmin, zmax)
    u0, v0, u1, v1 = region

    def uv(s, z):
        return (u0 + (u1 - u0) * (s - smin) / (smax - smin), v0 + (v1 - v0) * (z - zmin) / (zmax - zmin))

    top, bot, uvs, lower_uvs = [], [], [], []
    for i, z in enumerate(zs[:-1]):
        si, so = sig[i]
        tip = 1 - float(smoothstep(0, .77, z - shape.apex[1]))
        rt, rb, ru, uvb = [], [], [], []
        for j in range(nc):
            a = j / (nc - 1)
            a -= .52 * math.sin(a * 2 * math.pi) / (2 * math.pi)
            s = si + (so - si) * a
            x = ENV.x_of(s, z)
            lift = wing_lift(x, side)
            # The upper wing must ride over the other even at its inner margin.
            # Thin both leaves into a rolled edge. Ease the underside inward to give
            # the rim its own nonzero UV area and let the highlight follow the curl.
            edge = min(a, 1 - a)
            droop = -.069 * (1 - float(smoothstep(0, .206, edge))) if side < 0 or a >= .5 else 0
            droop = droop * (1 - tip) - .063 * tip
            rolled = 1 - (1 - tip) * float(smoothstep(0, .113, edge))
            h = lift + droop + .01
            thickness = A.WING_THICK - .01 - .148 * rolled
            inset = (1 - float(smoothstep(0, .113, edge))) * min(.038, abs(so - si) * .024)
            sb = s + math.copysign(inset, (so - si) * (.5 - a))
            rt.append(ENV.point(x, z, h + thickness))
            rb.append(ENV.point(ENV.x_of(sb, z), z, h))
            ru.append(uv(s, z))
            uvb.append(uv(sb, z))
        top.append(rt)
        bot.append(rb)
        uvs.append(ru)
        lower_uvs.append(uvb)
    za = zs[-1]
    xa = shape.apex[0]
    pole_t = ENV.point(xa, za, wing_lift(xa, side) - .011)
    pole_b = ENV.point(xa, za, wing_lift(xa, side) - .053)
    sa = ENV.sigma(xa, za)[0]
    pole_uv = uv(sa, za)
    # the tegmen turns on its own bone (flight); at rest that bone sits still on the thorax
    w = {('wing_L' if side > 0 else 'wing_R'): 1.0}
    nr = len(top)
    T = [[part.vert(p, w) for p in row] for row in top]
    Bt = [[part.vert(p, w) for p in row] for row in bot]
    pt, pb = part.vert(pole_t, w), part.vert(pole_b, w)
    for i in range(nr - 1):
        for j in range(nc - 1):
            q = (uvs[i][j], uvs[i][j + 1], uvs[i + 1][j + 1], uvs[i + 1][j])
            part.face((T[i][j], T[i][j + 1], T[i + 1][j + 1], T[i + 1][j]), q)
            qu = (lower_uvs[i][j], lower_uvs[i + 1][j], lower_uvs[i + 1][j + 1], lower_uvs[i][j + 1])
            part.face((Bt[i][j], Bt[i + 1][j], Bt[i + 1][j + 1], Bt[i][j + 1]), qu)
    i = nr - 1
    for j in range(nc - 1):
        part.face((T[i][j], T[i][j + 1], pt), (uvs[i][j], uvs[i][j + 1], pole_uv))
        part.face((Bt[i][j + 1], Bt[i][j], pb), (lower_uvs[i][j + 1], lower_uvs[i][j], pole_uv))
    # the rim: base row, outer margin, apex, inner margin
    loop = [(0, j) for j in range(nc)] + [(i, nc - 1) for i in range(1, nr)] + [('pole', 0)] + \
           [(i, 0) for i in range(nr - 1, 0, -1)]

    def ids(k):
        a, b = loop[k]
        if a == 'pole':
            return pt, pb, pole_uv, pole_uv
        return T[a][b], Bt[a][b], uvs[a][b], lower_uvs[a][b]

    for k in range(len(loop)):
        t0, b0, uv0, lb0 = ids(k)
        t1, b1, uv1, lb1 = ids((k + 1) % len(loop))
        part.face((t0, b0, b1, t1), (uv0, lb0, lb1, uv1))
    return part, shape


# ---------------------------------------------------------------- hind wings

def hind_hinge(side):
    """where a hind wing turns: on its leading edge at the base, on the level it lies at under the tegmen"""
    x, z = A.HIND['hinge']
    return ENV.point(side * x, z, -A.HIND['depth'])


def tegmen_hinge(side):
    x, z = A.TEGMEN_HINGE
    return ENV.point(side * x, z, 0.1)


def build_hindwing(side):
    """
    a hind wing as it lies folded under its tegmen: a thin closed leaf, leading edge outside, tip to the rear; at
    the hinge a narrow stalk, thick along the leading edge (the wing's root: the bases of the stiff front veins)
    """
    H = A.HIND
    name = 'hind_L' if side > 0 else 'hind_R'
    part = Part(name, 'roach_body')
    u0, v0, u1, v1 = LAYOUT['hindwing']
    xh, zh = H['hinge']
    across = A.hind_across()
    nr, nc = 24, 12
    ls = [0.985 * (1 - (1 - k / (nr - 1)) ** 1.25) for k in range(nr)]      # denser at the rounded tip
    top, bot, uvs = [], [], []
    for l in ls:
        inset, c = A.hind_planform(l)
        z = zh - H['length'] * l
        rt, rb, ru = [], [], []
        for j in range(nc):
            a = j / (nc - 1)
            d = inset + c * a                              # mm in from the leading edge's line
            x = side * (xh - d)
            th = H['thick'] + 0.14 * (1 - float(smoothstep(0.0, 0.2, l))) * (1 - float(smoothstep(0.0, 0.45, a)))
            rt.append(ENV.point(x, z, -H['depth'] + th / 2))
            rb.append(ENV.point(x, z, -H['depth'] - th / 2))
            # the texture is laid out as the wing lies: across from the leading edge's line, and along its length
            ru.append((u0 + (u1 - u0) * d / across, v0 + (v1 - v0) * l))
        top.append(rt)
        bot.append(rb)
        uvs.append(ru)
    inset, _ = A.hind_planform(1.0)
    xa, za = side * (xh - inset), zh - H['length']
    pole_uv = (u0 + (u1 - u0) * inset / across, v1)
    w = {name: 1.0}
    T = [[part.vert(p, w) for p in row] for row in top]
    Bt = [[part.vert(p, w) for p in row] for row in bot]
    pt = part.vert(ENV.point(xa, za, -H['depth'] + H['thick'] / 4), w)
    pb = part.vert(ENV.point(xa, za, -H['depth'] - H['thick'] / 4), w)
    for i in range(nr - 1):
        for j in range(nc - 1):
            q = (uvs[i][j], uvs[i][j + 1], uvs[i + 1][j + 1], uvs[i + 1][j])
            part.face((T[i][j], T[i][j + 1], T[i + 1][j + 1], T[i + 1][j]), q)
            part.face((Bt[i][j], Bt[i + 1][j], Bt[i + 1][j + 1], Bt[i][j + 1]), (q[0], q[3], q[2], q[1]))
    i = nr - 1
    for j in range(nc - 1):
        part.face((T[i][j], T[i][j + 1], pt), (uvs[i][j], uvs[i][j + 1], pole_uv))
        part.face((Bt[i][j + 1], Bt[i][j], pb), (uvs[i][j + 1], uvs[i][j], pole_uv))
    # the rim: base, trailing edge, tip, leading edge
    loop = [(0, j) for j in range(nc)] + [(i, nc - 1) for i in range(1, nr)] + [('pole', 0)] + \
           [(i, 0) for i in range(nr - 1, 0, -1)]

    def ids(k):
        a, b = loop[k]
        if a == 'pole':
            return pt, pb, pole_uv
        return T[a][b], Bt[a][b], uvs[a][b]

    for k in range(len(loop)):
        t0, b0, uv0 = ids(k)
        t1, b1, uv1 = ids((k + 1) % len(loop))
        part.face((t0, b0, b1, t1), (uv0, uv0, uv1, uv1))
    return part


# ---------------------------------------------------------------- pronotum

def pronotum_outline(th):
    """projected outline point (x, z) at angle th around the centre (0 = +x, π/2 = front)"""
    P = A.PRONOTUM
    hw = P['half_w']
    fz = P['front'] - P['zc']
    rz = P['zc'] - P['rear']
    c, s = math.cos(th), math.sin(th)
    if s >= 0:
        # Taper the front of the hood above the much narrower head.
        taper = P['front_taper'] * float(smoothstep(.27, .54, s))
        return hw * c * (1 - taper), P['zc'] + fz * s
    n = P['rear_sq']
    x = hw * math.copysign(abs(c) ** (2 / n), c)
    z = P['zc'] - rz * abs(s) ** (2 / n)
    return x, z


def pronotum_y(x, z):
    """height of the pronotum's upper surface"""
    P = A.PRONOTUM
    # midline profile: the hood's front edge low, crest, rear margin over the wing bases
    prof = [(P['front'] + 0.3, P['front_y']), (-3.0, 6.49), (-4.6, 7.36), (-6.2, P['top']), (-7.8, P['top'] - 0.05),
            (P['rear'] - 0.4, P['rear_y'])]
    ym = A.smooth_interp(prof, z)
    hw = P['half_w']
    drop = A.smooth_interp([(P['front'], 1.7), (-4.5, 2.4), (-6.5, 2.2), (P['rear'], 1.25)], z)
    u = min(1.2, abs(x) / hw)
    # Shallow paired impressions where the dark lobes meet the lighter posterior band.
    hollow = math.exp(-((abs(x) - 2.09) / .82) ** 2 - ((z + 6.21) / .49) ** 2)
    return ym - drop * u ** 2.6 - .109 * hollow


def build_pronotum():
    P = A.PRONOTUM
    part = Part('pronotum', 'roach_shell')
    u0, v0, u1, v1 = LAYOUT['pronotum']
    X0, X1, Z0, Z1 = -5.3, 5.3, P['rear'] - 0.5, P['front'] + 0.5

    def uv(point):
        x, _, z = point
        return (u0 + (u1 - u0) * (x - X0) / (X1 - X0), v0 + (v1 - v0) * (z - Z0) / (Z1 - Z0))

    outline = [pronotum_outline(math.pi * k / 36) for k in range(72)]
    # One small outward roll around the edge, so the light turns continuously from the
    # top to the cuticle underneath. Project UVs over the lip as well as over the dome.
    rings = []
    top = (.13, .27, .41, .54, .66, .75, .84, .91, .955, .985)
    base = (.985, .944, .852, .714, .54, .34, .14)
    for i, r in enumerate((*top, 1, *base)):
        ring = []
        bottom = i > len(top)
        for ox, oz in outline:
            x, z = ox * r, P['zc'] + (oz - P['zc']) * r
            y = pronotum_y(x, z) + .092 * float(smoothstep(.85, .992, r))
            if r == 1:
                y -= .063
            elif bottom:
                y -= P['thick'] * (.53 + .47 * (1 - r)) + .15 * (1 - r)
            ring.append((x, y, z))
        rings.append(ring)
    part.plate(rings, uv, {'thorax': 1.0})
    return part


# ---------------------------------------------------------------- thorax and abdomen (lofted along z)

def superellipse_ring(cx, cy, z, a, b_top, b_bot, n, p=2.4, zbend=None, p_top=None):
    """a ring around the body axis: half width a, heights above / below cy; seam at the top (θ = 90°)"""
    pts = []
    for k in range(n):
        th = math.pi / 2 + 2 * math.pi * k / n
        c, s = math.cos(th), math.sin(th)
        q = p_top if (p_top and s > 0) else p
        x = a * math.copysign(abs(c) ** (2 / q), c)
        y = cy + (b_top if s >= 0 else b_bot) * math.copysign(abs(s) ** (2 / q), s)
        zz = z + (zbend(x / max(a, 1e-6), s) if zbend else 0.0)
        pts.append((cx + x, y, zz))
    return np.array(pts)


def build_thorax():
    part = Part('thorax', 'roach_body')
    rows, vs = [], []
    zs = np.linspace(A.THORAX[0][0], A.THORAX[-1][0], 14)
    for z in zs:
        a, yb, yt = A.interp(A.THORAX, z)
        # (behind the pronotum's middle its back lies under the nota: roach_dorsum)
        yt -= 0.4 * float(smoothstep(-5.8, -7.2, z))
        cy = (yb + yt) / 2
        rows.append(superellipse_ring(0.0, cy, z, a, yt - cy, cy - yb, 28, p=2.6))
    z0, z1 = zs[0], zs[-1]
    a0, yb0, yt0 = A.interp(A.THORAX, z0)
    a1, yb1, yt1 = A.interp(A.THORAX, z1)
    vs = [(z - z0) / (z1 - z0) for z in zs]
    part.loft(rows, LAYOUT['thorax'], {'thorax': 1.0}, pole0=(0, (yb0 + yt0) / 2, z0 + 0.6),
              pole1=(0, (yb1 + yt1) / 2, z1 - 0.6), v_of=vs)
    return part


def abdomen_zs():
    """ring positions: each visible sternite's posterior edge overlaps the next one (a small step)"""
    z_front, z_tip = A.ABDOMEN[0][0], A.ABDOMEN[-1][0]
    edges = [z_front + 0.4] + A.STERNITES + [z_tip + 0.9]
    zs, fac = [], []
    for a, b in zip(edges[:-1], edges[1:]):
        for s in (0.0, 0.18, 0.5, 0.82, 0.97):
            zs.append(a + (b - a) * s)
            fac.append(0.952 + 0.048 * float(smoothstep(0.0, 0.85, s)))
    return zs, fac


# The abdomen's tube is its venter (the sternites) and its sides (the pleural membranes); its back lies under the
# tergites (roach_dorsum), lower and rounder at the shoulders than they are. The texture goes to what is seen: the
# hidden back (ABD_HIDDEN of the way round, either side of the top) takes ABD_HIDDEN_U of the patch's width.
ABD_TOP = 0.86
ABD_P_TOP = 2.0
ABD_HIDDEN = 0.17
ABD_HIDDEN_U = 0.04


def abdomen_warp(a):
    """the way round the tube (0 the top, 0.5 the keel, 1 the top again) → u in the tube's patch (numbers or arrays)"""
    xs = (0.0, ABD_HIDDEN, 1 - ABD_HIDDEN, 1.0)
    us = (0.0, ABD_HIDDEN_U, 1 - ABD_HIDDEN_U, 1.0)
    return np.interp(a, xs, us)


def abdomen_unwarp(u):
    xs = (0.0, ABD_HIDDEN, 1 - ABD_HIDDEN, 1.0)
    us = (0.0, ABD_HIDDEN_U, 1 - ABD_HIDDEN_U, 1.0)
    return np.interp(u, us, xs)


def abdomen_y(x, z):
    """height of the tube's back at (x, z)"""
    a, yb, yt = A.interp(A.ABDOMEN, z)
    cy = (yb + yt) / 2
    u = min(1.0, abs(x) / a)
    return cy + ABD_TOP * (yt - cy) * (1 - u ** ABD_P_TOP) ** (1 / ABD_P_TOP)


def build_abdomen():
    part = Part('abdomen', 'roach_body')
    zs, fac = abdomen_zs()
    z_front, z_tip = A.ABDOMEN[0][0], A.ABDOMEN[-1][0]
    # rounded front and rear ends
    pre = [z_front + 0.0, z_front - 0.2]
    rows, vv = [], []
    allz = [(z, 0.6 + 0.35 * k, 1.0) for k, z in enumerate(pre)] + [(z, 1.0, f) for z, f in zip(zs, fac)]
    tail = [(z_tip + 0.55, 0.75, 1.0), (z_tip + 0.25, 0.5, 1.0)]
    allz += tail
    for z, endf, f in allz:
        a, yb, yt = A.interp(A.ABDOMEN, z)
        cy = (yb + yt) / 2
        bend = (lambda u, s: 0.55 * u * u * (1 if s < 0 else 0.6))
        rows.append(superellipse_ring(0.0, cy, z, a * f * endf, (yt - cy) * ABD_TOP * endf, (cy - yb) * f * endf, 30,
                                      p=2.5, zbend=bend, p_top=ABD_P_TOP))
        vv.append((z_front - z) / (z_front - z_tip))
    vv = [min(1.0, max(0.0, v)) for v in vv]
    a, yb, yt = A.interp(A.ABDOMEN, z_tip)
    part.loft(rows, LAYOUT['abdomen'], {'abdomen': 1.0}, pole0=(0, 4.8, z_front + 0.35),
              pole1=(0, (yb + yt) / 2, z_tip), v_of=vv, u_of=[float(abdomen_warp(j / 30)) for j in range(31)])
    return part


# ---------------------------------------------------------------- head

class HeadFrame:
    def __init__(self):
        H = A.HEAD
        self.V = np.array(H['vertex'], float)
        self.Y = unit(H['axis'])
        # Z: the face's normal (forward and up), X: the insect's left
        # X: the insect's left, Z: the face's normal (forward and up); (X, Y, Z) is left-handed here, it only spans
        # the capsule's sections (bones get proper frames of their own)
        self.X = np.array((1.0, 0.0, 0.0))
        self.Z = unit(np.cross(self.Y, self.X))
        if self.Z[2] < 0:
            self.Z = -self.Z
        self.L = H['length']

    def centre(self, t):
        return self.V + self.Y * (t * self.L)

    def dims(self, t):
        H = A.HEAD
        return (A.smooth_interp(H['width'], t), A.smooth_interp(H['front'], t), A.smooth_interp(H['back'], t))

    def surface(self, t, th, extra=0.0):
        """the capsule's surface: th = 0 at the back (−Z), π/2 at the left side, π at the face"""
        w, f, b = self.dims(t)
        e = end_profile(t, 0.13, 0.12)
        c, s = math.cos(th), math.sin(th)
        p = 2.3
        lat = w * math.copysign(abs(s) ** (2 / p), s)
        dep = (f if c < 0 else b) * math.copysign(abs(c) ** (2 / p), -c)
        return self.centre(t) + (self.X * lat + self.Z * dep) * e + self.normal(t, th) * extra

    def normal(self, t, th):
        d = 1e-3
        p0 = self.surface_raw(t, th)
        pt = self.surface_raw(min(1, t + d), th) - self.surface_raw(max(0, t - d), th)
        pa = self.surface_raw(t, th + d) - self.surface_raw(t, th - d)
        n = unit(np.cross(pa, pt))
        if np.dot(n, p0 - self.centre(t)) < 0:
            n = -n
        return n

    def surface_raw(self, t, th):
        w, f, b = self.dims(t)
        e = max(end_profile(t, 0.13, 0.12), 0.05)
        c, s = math.cos(th), math.sin(th)
        p = 2.3
        lat = w * math.copysign(abs(s) ** (2 / p), s)
        dep = (f if c < 0 else b) * math.copysign(abs(c) ** (2 / p), -c)
        return self.centre(t) + (self.X * lat + self.Z * dep) * e


HF = HeadFrame()


def build_head():
    part = Part('head', 'roach_shell')
    ts = cap_ts(18, 0.13, 0.12, n_cap=4)
    n = 32
    rows = []
    for t in ts:
        rows.append(np.array([HF.surface_raw(t, 2 * math.pi * k / n) for k in range(n)]))
    part.loft(rows, LAYOUT['head'], {'head': 1.0}, pole0=HF.centre(0.0) - HF.Y * 0.02,
              pole1=HF.centre(1.0) + HF.Y * 0.02, v_of=ts)
    return part


def eye_frame(side):
    """centre, long axis, width axis, outward normal of a compound eye"""
    E = A.EYE
    tm = (E['t0'] + E['t1']) / 2
    th = side * math.radians(118)        # a little forward of the side (π/2), towards the face (π)
    c = HF.surface_raw(tm, th)
    n = HF.normal(tm, th)
    L = unit(HF.Y - np.dot(HF.Y, n) * n)
    W = np.cross(n, L)
    return c, L, W, n, (E['t1'] - E['t0']) * HF.L / 2


def build_eye(side):
    E = A.EYE
    part = Part('eye_' + ('L' if side > 0 else 'R'), 'roach_body')
    # Follow the capsule round to the front of the vertex. A short lower lobe turns back
    # down the cheek behind the scape, with the pale fenestra on the other side of the notch.
    rows = []
    ts = cap_ts(12, .15, .12, n_cap=3)

    def eye_point(u, angle):
        t = E['t0'] + u * (E['t1'] - E['t0'])
        az0, az1 = A.interp(A.EYE_ANGLES, u)
        az = math.radians((az1 + az0) / 2 + math.cos(angle) * (az1 - az0) / 2) * side
        # A low rounded cornea outside the capsule and a thin return immediately
        # below the cuticle. The UV seam runs down its outer cheek edge.
        curve = math.sin(angle)
        depth = E['depth'] * (1 - .32 * u) if curve > 0 else .056
        rise = depth * curve * end_profile(u, .17, .18)
        return HF.surface(t, az, rise - .036)

    # Concentrate the subdivisions on the visible cornea. Three chords close
    # the underside, which lies within the opaque head capsule.
    angles = [math.pi * (1 + j / 3) for j in range(3)] + [math.pi * j / 17 for j in range(17)]
    for u in ts:
        rows.append(np.array([eye_point(u, angle) for angle in angles]))
    part.loft(rows, LAYOUT['eye'], {'head': 1.0}, pole0=eye_point(0, math.pi / 2),
              pole1=eye_point(1, math.pi / 2), v_of=ts)
    return part


def socket(side, x=None, t=None):
    """the antenna's socket on the face (point, outward normal)"""
    t = A.ANTENNA['t'] if t is None else t
    x = A.ANTENNA['x'] if x is None else x
    # the angle round the capsule whose lateral offset is about x
    best = None
    for k in range(200):
        th = math.pi * 0.5 + math.pi * 0.5 * k / 199
        p = HF.surface_raw(t, side * th)
        d = abs(abs(np.dot(p - HF.centre(t), HF.X)) - x)
        if best is None or d < best[0]:
            best = (d, side * th)
    th = best[1]
    return HF.surface_raw(t, th), HF.normal(t, th)


# ---------------------------------------------------------------- antennae

ANT_BONES = [0.0, 1.75, 5.0, 10.0, 16.5, 24.0, 33.5, A.ANTENNA['length']]


def antenna_curve(side, n=240):
    """centreline points, tangents and arc lengths; the antenna rises forward and outward and curves out and back"""
    p0, nrm = socket(side)
    Lt = A.ANTENNA['length']
    s = np.linspace(0.0, Lt, n)
    pts, tans = [], []
    p = p0 - nrm * 0.15
    for i, si in enumerate(s):
        u = si / Lt
        yaw = math.radians(16 + 62 * u ** 1.15)                 # out from +z
        pitch = math.radians(16 - 10 * u - 14 * u ** 2)         # up a little first, then drooping
        d = np.array((side * math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)))
        if i > 0:
            p = p + d * (s[i] - s[i - 1])
        pts.append(p.copy())
        tans.append(d)
    return np.array(pts), np.array(tans), s


def antenna_radius(s):
    a = A.ANTENNA
    l_sc, r_sc = a['scape']
    l_pd, r_pd = a['pedicel']
    if s < l_sc:
        u = s / l_sc
        return r_sc * (.74 + .30 * math.sin(math.pi * u) + .10 * math.sin(3 * math.pi * u))
    if s < A.FLAG_START:
        return r_pd * (.84 + .19 * math.sin(math.pi * (s - l_sc) / l_pd))
    u = (s - A.FLAG_START) / (a['length'] - A.FLAG_START)
    return a['r0'] + (a['r1'] - a['r0']) * u ** .76


def chain_weight(s, bounds, names, blend=0.5):
    """weights along a bone chain by arc length: rigid inside a bone, blended over ±blend × the shorter bone's
    half length round each joint"""
    k = max(0, min(len(names) - 1, int(np.searchsorted(bounds, s, side='right') - 1)))
    w = {names[k]: 1.0}
    for j in (k, k + 1):
        if 0 < j < len(names):
            zone = blend * min(bounds[j] - bounds[j - 1], bounds[j + 1] - bounds[j]) / 2
            d = s - bounds[j]
            if abs(d) < zone:
                a = 0.5 + 0.5 * d / zone          # 0 → previous bone, 1 → next
                a = a * a * (3 - 2 * a)
                return {names[j - 1]: 1 - a, names[j]: a}
    return w


def ant_names(side):
    sd = 'L' if side > 0 else 'R'
    return [f'antenna_{sd}_{i}' for i in range(len(ANT_BONES) - 1)]


def build_antenna(side):
    part = Part('antenna_' + ('L' if side > 0 else 'R'), 'roach_body')
    pts, tans, s = antenna_curve(side)
    names = ant_names(side)
    # The flexible membrane of the socket is fixed to the head. Its rim flares above
    # the face and rolls in round the scape. The shaft bends back to its animated axis.
    origin, normal = socket(side, 1.48, .39)
    U, _, V = frame(normal, HF.Y)
    th = np.arange(18) * (math.pi / 9)
    rim = np.outer(.95 * np.cos(th), U) + np.outer(np.sin(th), V)
    profile = ((.41, -.24), (.52, -.05), (.53, .04), (.48, .10), (.42, .075), (.32, .025))
    socket_rows = [origin + normal * h + rim * r for r, h in profile]
    part.loft(socket_rows, LAYOUT['socket'], {'head': 1.0}, pole0=origin - normal * .28, pole1=origin,
              v_of=[0, .23, .42, .54, .68, .87])
    bend = np.array((.205 * side, -.186, 0))
    pts += np.outer(1 - smoothstep(0, 3.0, s), origin - .13 * normal - pts[0])
    pts += np.outer(np.sin(np.clip(s / 1.28, 0, 1) * math.pi) ** 2, bend)
    tans = np.gradient(pts, axis=0)
    # Separate the stout scape and pedicel from the flagellum at the flexible joint.
    # Far out on the taper, two rings show each joint without a third at subpixel scale.
    stalk = [(v, 1.0) for v in (0, .14, .28, .52, .76, .97, 1.16, 1.22, 1.25, 1.31, 1.46, 1.65, 1.72)]
    flag = []
    for i in range(A.ANTENNA['annuli']):
        profile = ((0, .90), (.22, 1), (.77, 1.025)) if i < 96 else ((0, .90), (.53, 1.025))
        flag.extend((A.flag_distance(i + f), r) for f, r in profile)

    def at(array, length):
        return np.array([np.interp(length, s, array[:, k]) for k in range(3)])

    u0, v0, u1, v1 = LAYOUT['antenna']
    # Parallel transport keeps both the shaft and the narrow painted rims from twisting.
    normal = np.array((0.0, 1.0, 0.0))
    joint = A.FLAG_START
    for sections, n, start, stop in ((stalk, 12, 0, joint), (flag, 8, joint, s[-1])):
        rows, vv, ws = [], [], []
        th = np.arange(n) / n * 2 * math.pi
        for j, (sv, width) in enumerate(sections):
            c, t = at(pts, sv), unit(at(tans, sv))
            normal = unit(normal - np.dot(normal, t) * t)
            across = np.cross(t, normal)
            r = antenna_radius(sv) * width
            rows.append(c + np.outer(r * np.cos(th), normal) + np.outer(r * np.sin(th), across))
            vv.append((sv - start) / (stop - start))
            ws.append(chain_weight(sv, ANT_BONES, names))
            if start == joint and j % 3 == 2 and j < 24:
                # A few short sensilla along the basal flagellomeres as in the USGS frontal view.
                out = normal * math.cos(j * 1.71) + across * math.sin(j * 1.71)
                bristle(part, c + .84 * r * out, out + .68 * t, .117, .013,
                        LAYOUT['seta'], ws[-1], side=t)
        # Conceal the split between the two meshes under the pedicel.
        foot = at(pts, start) - unit(at(tans, start)) * .086
        tip = at(pts, stop) + unit(at(tans, stop)) * (.072 if stop == joint else 0)
        rect = (u0, v0 + (v1 - v0) * start / s[-1], u1, v0 + (v1 - v0) * stop / s[-1])
        part.loft(rows, rect, lambda i, j: ws[i], pole0=foot, pole1=tip, v_of=vv)
    return part


def antenna_bone_frames(side):
    """rest frames of the antenna bones: (head, tail, z axis = up-ish)"""
    pts, tans, s = antenna_curve(side)
    out = []
    for a, b in zip(ANT_BONES[:-1], ANT_BONES[1:]):
        h = np.array([np.interp(a, s, pts[:, k]) for k in range(3)])
        t = np.array([np.interp(b, s, pts[:, k]) for k in range(3)])
        out.append((h, t))
    return out


# ---------------------------------------------------------------- mouthparts

def mouth_frames(side):
    """the maxilla's base (where the palp starts) and the labium's palp base"""
    t = 0.9
    th = side * math.radians(80)
    mx = HF.surface_raw(t, th) - HF.normal(t, th) * 0.25
    lb = HF.surface_raw(1.0, side * math.radians(40)) + HF.Y * 0.15 - HF.Z * 0.15
    return mx, lb


def palp_path(side, lengths, start, dirs):
    """a palp's joints from segment directions (unit vectors in the game frame, left side; mirrored by side)"""
    pts = [np.array(start, float)]
    for L, d in zip(lengths, dirs):
        d = unit((d[0] * side, d[1], d[2]))
        pts.append(pts[-1] + d * L)
    return pts


MAX_PALP_DIRS = [(0.8, -0.2, 0.55), (0.6, -0.3, 0.75), (0.25, -0.3, 0.92), (0.02, -0.2, 0.98), (-0.08, -0.5, 0.86)]
LAB_PALP_DIRS = [(0.4, -0.3, 0.86), (0.3, -0.3, 0.9), (0.2, -0.45, 0.87)]


def max_palp_joints(side):
    mx, _ = mouth_frames(side)
    return palp_path(side, A.MAX_PALP, mx, MAX_PALP_DIRS)


def lab_palp_joints(side):
    _, lb = mouth_frames(side)
    return palp_path(side, A.LAB_PALP, lb, LAB_PALP_DIRS)


def segmented_tube(part, joints, radii, region, weight_of, n=7, rings=5, club_last=1.0):
    """a palp / cercus: one tube through the joints, each segment a slight spindle with a waist at the joints"""
    rows, vv, ws = [], [], []
    total = sum(np.linalg.norm(b - a) for a, b in zip(joints[:-1], joints[1:]))
    acc = 0.0
    ref = np.array((0.0, 0.0, 1.0))
    prevN = None
    for k, (a, b) in enumerate(zip(joints[:-1], joints[1:])):
        d = b - a
        L = np.linalg.norm(d)
        t = d / L
        r0, r1 = radii[k], radii[k + 1]
        for i in range(rings):
            u = i / rings
            if k == 0 and i == 0:
                u = 0.04
            c = a + d * u
            N = unit((prevN if prevN is not None else ref) - np.dot(prevN if prevN is not None else ref, t) * t)
            if np.linalg.norm(N) < 1e-6:
                N = unit(np.cross(t, (1, 0, 0)))
            prevN = N
            Bn = np.cross(t, N)
            r = r0 + (r1 - r0) * u
            r *= 0.78 + 0.22 * math.sin(math.pi * min(1, max(0, u * 1.1))) ** 0.6
            if k == len(joints) - 2:
                r *= 1 + (club_last - 1) * math.sin(math.pi * u * 0.8)
            th = np.arange(n) / n * 2 * math.pi
            rows.append(c + np.outer(r * np.cos(th), N) + np.outer(r * np.sin(th), Bn))
            vv.append((acc + L * u) / total)
            ws.append(weight_of(k, u))
        acc += L
    tip = joints[-1]
    d_end = unit(joints[-1] - joints[-2])
    part.loft(rows, region, lambda i, j: ws[i], pole0=joints[0] - unit(joints[1] - joints[0]) * radii[0] * 0.6,
              pole1=tip + d_end * radii[-1] * 0.6, v_of=vv)


def build_palps(side):
    sd = 'L' if side > 0 else 'R'
    parts = []
    p = Part('maxpalp_' + sd, 'roach_body')
    j = max_palp_joints(side)
    segmented_tube(p, j, [0.16, 0.15, 0.14, 0.13, 0.12, 0.1], LAYOUT['palp'],
                   lambda k, u: {f'palp_{sd}_0': 1.0} if k < 2 else {f'palp_{sd}_1': 1.0}, n=8, rings=6, club_last=1.68)
    parts.append(p)
    p = Part('labpalp_' + sd, 'roach_body')
    j = lab_palp_joints(side)
    segmented_tube(p, j, [0.12, 0.11, 0.1, 0.08], LAYOUT['lpalp'], lambda k, u: {f'lpalp_{sd}': 1.0}, n=6, rings=3,
                   club_last=1.2)
    parts.append(p)
    return parts


def ellipsoid(part, c, X, Y, Z, rx, ry, rz, region, weight, n=12, m=8, squash=None):
    rows, vv = [], []
    for i in range(1, m):
        a = math.pi * i / m
        row = []
        for k in range(n):
            b = 2 * math.pi * k / n
            x, y, z = math.sin(a) * math.cos(b), -math.cos(a), math.sin(a) * math.sin(b)
            if squash:
                x, y, z = squash(x, y, z)
            row.append(c + X * (x * rx) + Y * (y * ry) + Z * (z * rz))
        rows.append(np.array(row))
        vv.append(i / m)
    part.loft(rows, region, weight, pole0=c - Y * ry, pole1=c + Y * ry, v_of=vv)


def build_mouth():
    """labrum flap, mandibles, maxillae (cardo/stipes/galea as one lobe each), labium"""
    part = Part('mouth', 'roach_body')
    w = {'head': 1.0}
    r = LAYOUT['mouth']
    u0, v0, u1, v1 = r
    sub = lambda a, b: (u0 + (u1 - u0) * a, v0, u0 + (u1 - u0) * b, v1)
    # labrum: a rounded flap hanging from the clypeus
    c = HF.centre(0.97) + HF.Z * 0.45
    X, Y, Z = HF.X, HF.Y, HF.Z
    ellipsoid(part, c, X, Y, Z, 1.0, 0.55, 0.32, sub(0.0, 0.25), w)
    # mandibles: dark wedges either side behind the labrum, tips meeting
    for sd in (1, -1):
        c = HF.centre(0.98) + X * (0.55 * sd) + Z * 0.0 + Y * 0.2
        Ym = unit(Y + X * (-0.35 * sd))
        Xm, Ym2, Zm = frame(Ym, Z)
        ellipsoid(part, c, Xm, Ym2, Zm, 0.42, 0.62, 0.36, sub(0.25, 0.5), w,
                  squash=lambda x, y, z: (x * (1 - 0.6 * max(0, y)), y, z * (1 - 0.5 * max(0, y))))
    # maxillae: lobes at the sides behind the mandibles
    for sd in (1, -1):
        c = HF.centre(0.86) + X * (1.0 * sd) - Z * 0.55
        ellipsoid(part, c, X, Y, Z, 0.42, 0.85, 0.4, sub(0.5, 0.75), w)
    # labium (postmentum + glossae) behind
    c = HF.centre(0.93) - Z * 0.95
    ellipsoid(part, c, X, Y, Z, 0.75, 0.7, 0.35, sub(0.75, 1.0), w)
    return part


# ---------------------------------------------------------------- cerci

def cercus_joints(side):
    C = A.CERCUS
    b = np.array((C['base'][0] * side, C['base'][1], C['base'][2]))
    d = unit((C['dir'][0] * side, C['dir'][1], C['dir'][2]))
    segs = C['segs']
    L = C['length']
    pts = [b]
    for k in range(segs):
        # slightly curved up at the tip
        dk = unit(d + np.array((0, C['rise'] * k, 0)))
        seg = L / segs * (1.25 - 0.5 * k / segs)
        pts.append(pts[-1] + dk * seg)
    return pts


def build_cercus(side):
    sd = 'L' if side > 0 else 'R'
    part = Part('cercus_' + sd, 'roach_body')
    j = cercus_joints(side)
    R = A.CERCUS['r']
    n = len(j)
    radii = [R * (0.75 + 0.25 * math.sin(math.pi * min(1, i / (n - 1) * 2.2))) * (1 - 0.82 * (i / (n - 1)) ** 1.3)
             for i in range(n)]
    w = {f'cercus_{sd}': 1.0}
    segmented_tube(part, j, radii, LAYOUT['cercus'], lambda k, u: w, n=7, rings=3)
    # the cercus' sensory bristles: three to a segment, out to the sides and down (the wings lie above), leaning
    # towards the tip, longest along the middle
    up = np.array((0.0, 1.0, 0.0))
    for k in range(1, n - 2):
        a, b = j[k], j[k + 1]
        t = unit(b - a)
        N = unit(up - np.dot(up, t) * t)
        Bn = np.cross(t, N)
        r = (radii[k] + radii[k + 1]) / 2
        for i, base in enumerate((100.0, 180.0, 260.0)):
            phi = math.radians(base + 12.0 * math.sin(2.4 * k + 1.7 * i))
            rad = N * math.cos(phi) + Bn * math.sin(phi)
            c = a + (b - a) * (0.35 + 0.3 * ((k + i) % 2))
            ln = (0.36 + 0.36 * math.sin(math.pi * k / (n - 2))) * (0.85 + 0.15 * math.sin(3.1 * k + i))
            bristle(part, c + rad * (r * 0.7), rad * 0.8 + t * 0.6, ln, 0.04, LAYOUT['seta'], w, side=t)
    return part
