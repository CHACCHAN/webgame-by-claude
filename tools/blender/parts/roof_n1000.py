"""
Roof equipment of the Keikyu New 1000 series, 1st batch (2002): the Mitsubishi CU-71H air conditioner, the Toyo Denki
PT7117-A single-arm pantograph (pt7117a_n1000.py), the gear round a pantograph (lightning arrester, high-voltage conduits and cables,
junction and fuse boxes), the two extract fans, the cab roof's loop aerials and the drip rails.

Frame: the game's car frame of train_kit (metres; +x = the car's left, +y up from the rail top, +z forward).
Every function adds faces to a K.Part and returns the number of triangles it added.

Figures and where they come from
- ja.wikipedia 京急1000形電車 (2代) (read 2026-11-03):
  - height with the air conditioner 4,026.5 mm; with a (lowered) pantograph 4,050 mm.
  - pantograph Toyo Denki PT7117-A, single arm; 8-car 1st batch: two on each of Tpu and Tps, drawn "＜ ＞" in the
    formation table = one at each end of the car with the knee pointing at the car end.
  - air conditioner Mitsubishi CU-71H, roof-mounted centralised, 41.86 kW; 整流板 (flow-guide plates) added because the
    condenser's exhaust could not leave through the boundary layer at speed (the CU-71G on the 2100 overheated).
  - 1st batch: lightning arrester on the pantograph frame "exposed" (no insulating cover; covered from the 3rd batch).
- Commons photos (measured / looked at, never copied into the model):
  - Keikyu-N1000-ALcar.jpg (side view of a Tp car, the best one): knee towards the car end; main shaft ≈ 1.6 m from
    the body end (z ≈ ±7.1), knee ≈ 1.0 m from it (z ≈ ±7.75), pan head centre ≈ 2.2 m from it (z ≈ ±6.55); lower
    arm rise ≈ 0.57 of the head's rise; the AC is a long low body with a raised hood over about half its length and a
    lower deck with grilles and a row of small plates on the other half; the bus conduit runs along one side of the
    roof from the pantograph past the AC; a white horizontal insulator (arrester) beside the pantograph base.
  - PT-7117.JPG (Hahifuheho, CC0; the pantograph on the workshop floor): base frame of square tubes on four post
    insulators on outriggers, main shaft across the middle, tapered lower arm, thin push rod beside it to a lever
    below the knee, round upper arm, spring box + lowering cylinder on the knee side of the shaft, rubber stops and
    U-shaped hooks at the other end, a coil spring on the frame; head: two strips, curved horns with yellow tips.
  - Keikyu 1000 series (II) pantograph head PT7117 1082 (2026): two collector strips (one-piece carriers) on bellows
    springs, a horn at each end bent down and out, a thin balance rod under the upper arm to the head.
  - Keikyu-Type1000-009.jpg, -1001F-Lot1.jpg, Keikyu-railway-1001F/1009F, Keikyun1000-kzb-kzh.jpg: AC's
    arched end panel with three beads, grilles and latches along the lower edge.
- See fitdata/keikyu/gear.py for measurements from the 2019 pre-rebuild lateral views of the 1017 set.
  The older side estimate above applies to the shared arm builder only.
  The overall length of the CU-71H is 227 pixels at 64.83 px/m; unlike the old estimate it is offset by 0.70 m.
  The hood faces the cab on both end cars. Width 1.90 m, rail, deck and fan features are estimates from the
  oblique views. The two white aerials lie in the centre plane. 2007-08 k05/k06/k08 show these with no grey
  posts. k01/k03 are later cars or later fittings, with posts in place of the front exhaust and ahead of
  the longer loop. The 2002 game train uses the earlier fittings.
  The PT7117-A posts, shaft and knee use the c1018a and c1023a views. The head has to meet the wire at
  5 m in the game. Its 1.10 m strips, 0.22 m apart and horns to |x| = 0.95 m are estimates as before.
- The roof surface (`roof_profile_y`): the body's section as measured by the main author on the head-on photo (eave
  3.12 at ±1.415, shoulder r 0.45 centred at (±0.965, 3.12), roof arc r 9.79 through 3.62; red below 3.30). The
  Keikyu assembly passes the **3.645 m** built section to `set_roof_profile`, overriding this fallback.

Use air_conditioner(part, AC_Z) and roof_details on every car. Build the trailer's pickups
and pantograph_gear from pt7117a_n1000 at ±P_Z. Add cab_roof_details on each of the end cars.

Run directly for the test renders:
  blender -t 4 --background --factory-startup --python parts/roof_n1000.py -- --scene ac|panto|car|cab --out <dir>
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

if __name__ == '__main__':
    sys.dont_write_bytecode = True
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import train_kit as K  # noqa: E402
import roof_sheet as S  # noqa: E402

# ---------------------------------------------------------------- materials
AC = 'rf_ac'          # AC body, conduits (weathered light grey, painted metal)
METAL = 'rf_metal'    # pantograph, frames, brackets (dark galvanised steel)
DARK = 'rf_dark'      # grille openings, fan wells, carbon strips, rubber, cables
INSUL = 'rf_insul'    # porcelain, white brackets
TIP = 'rf_tip'        # the horns' yellow tips

MATERIALS = [
    (AC, '#9a9b97', 0.3, 0.5),
    (METAL, '#4d5156', 0.6, 0.45),
    (DARK, '#1e2023', 0.0, 0.75),
    (INSUL, '#e6e3da', 0.0, 0.3),
    (TIP, '#dba51e', 0.0, 0.5),
]


def add_materials(m):
    for name, colour, metallic, roughness in MATERIALS:
        if name not in m.mats:
            m.add(name, colour, metallic=metallic, roughness=roughness)
    return 0


# ---------------------------------------------------------------- the roof surface
# the body's section (main author, measured on the head-on photo): vertical side to the eave, shoulder arc r 0.45
# centred at (0.965, 3.12), tangent to the roof arc r 9.79 through 3.62 on the centre line
_HW, _EAVE, _SHOULDER_C, _SHOULDER_R, _ROOF, _ROOF_R = 1.415, 3.12, 0.965, 0.45, 3.62, 9.79
_PROFILE = None     # [(x, y)] from the roof centre outwards, when set from a section


def set_roof_profile(half):
    """use a body section's half profile [(x, y), ...] (x ≥ 0, any order) for `roof_profile_y`"""
    global _PROFILE
    pts = sorted({(round(abs(p[0]), 6), p[1]) for p in half if p[1] >= 3.0})
    _PROFILE = pts


def roof_profile_y(x):
    """the roof surface's height at x (the body's section; `set_roof_profile` replaces it with the built one)"""
    x = abs(x)
    if _PROFILE:
        pts = _PROFILE
        if x <= pts[0][0]:
            return pts[0][1]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            if x0 <= x <= x1:
                return y0 + (y1 - y0) * (x - x0) / (x1 - x0) if x1 > x0 else max(y0, y1)
        return pts[-1][1]
    cy = _ROOF - _ROOF_R
    d = math.hypot(_SHOULDER_C, _EAVE - cy)
    xt = _SHOULDER_C * _ROOF_R / d               # where the shoulder meets the roof arc
    if x <= xt:
        return cy + math.sqrt(_ROOF_R ** 2 - x * x)
    if x <= _HW:
        return _EAVE + math.sqrt(max(0.0, _SHOULDER_R ** 2 - (x - _SHOULDER_C) ** 2))
    return _EAVE


# ---------------------------------------------------------------- mesh building (game frame, per-face smoothing)

class _Mesh:
    """adds faces straight into a Part's bmesh; counts triangles"""

    def __init__(self, part):
        self.part = part
        self.bm = part.bm
        self.tris = 0

    def v(self, p):
        return self.bm.verts.new(K.B(*p))

    def face(self, vs, mat, smooth=False, ref=None):
        """vs: BMVerts in order; ref: a point (game frame) inside the solid, to turn the face outwards"""
        if len(set(vs)) < 3:
            return None
        if ref is not None:
            n = _newell([v.co for v in vs])
            c = sum((v.co for v in vs), Vector()) / len(vs)
            if n.dot(c - K.B(*ref)) < 0:
                vs = list(reversed(vs))
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.material_index = self.part.slot(mat)
        f.smooth = smooth
        self.tris += len(vs) - 2
        return f


def _newell(cos):
    n = Vector((0.0, 0.0, 0.0))
    for i, a in enumerate(cos):
        b = cos[(i + 1) % len(cos)]
        n.x += (a.y - b.y) * (a.z + b.z)
        n.y += (a.z - b.z) * (a.x + b.x)
        n.z += (a.x - b.x) * (a.y + b.y)
    return n


def _V(p):
    return Vector(p)


def _perp(t):
    t = t.normalized()
    up = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
    n = up.cross(t).normalized()
    return n


def box(mm, mat, x0, x1, y0, y1, z0, z1, skip=()):
    """an axis-aligned box; skip: faces to leave out ('-y', '+y', '-x', '+x', '-z', '+z')"""
    c = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    P = {}
    for i, x in enumerate((x0, x1)):
        for j, y in enumerate((y0, y1)):
            for k, z in enumerate((z0, z1)):
                P[i, j, k] = mm.v((x, y, z))
    quads = {
        '-x': [P[0, 0, 0], P[0, 1, 0], P[0, 1, 1], P[0, 0, 1]],
        '+x': [P[1, 0, 0], P[1, 1, 0], P[1, 1, 1], P[1, 0, 1]],
        '-y': [P[0, 0, 0], P[1, 0, 0], P[1, 0, 1], P[0, 0, 1]],
        '+y': [P[0, 1, 0], P[1, 1, 0], P[1, 1, 1], P[0, 1, 1]],
        '-z': [P[0, 0, 0], P[1, 0, 0], P[1, 1, 0], P[0, 1, 0]],
        '+z': [P[0, 0, 1], P[1, 0, 1], P[1, 1, 1], P[0, 1, 1]],
    }
    for k, q in quads.items():
        if k not in skip:
            mm.face(q, mat, ref=c)


def obox(mm, mat, centre, ax, ay, az, hx, hy, hz, skip=()):
    """an oriented box: centre, unit axes (game frame), half sizes"""
    c, ax, ay, az = _V(centre), _V(ax), _V(ay), _V(az)
    P = {}
    for i, sx in enumerate((-1, 1)):
        for j, sy in enumerate((-1, 1)):
            for k, sz in enumerate((-1, 1)):
                P[i, j, k] = mm.v(tuple(c + ax * sx * hx + ay * sy * hy + az * sz * hz))
    quads = {
        '-x': [P[0, 0, 0], P[0, 1, 0], P[0, 1, 1], P[0, 0, 1]],
        '+x': [P[1, 0, 0], P[1, 1, 0], P[1, 1, 1], P[1, 0, 1]],
        '-y': [P[0, 0, 0], P[1, 0, 0], P[1, 0, 1], P[0, 0, 1]],
        '+y': [P[0, 1, 0], P[1, 1, 0], P[1, 1, 1], P[0, 1, 1]],
        '-z': [P[0, 0, 0], P[1, 0, 0], P[1, 1, 0], P[0, 1, 0]],
        '+z': [P[0, 0, 1], P[1, 0, 1], P[1, 1, 1], P[0, 1, 1]],
    }
    for k, q in quads.items():
        if k not in skip:
            mm.face(q, mat, ref=tuple(c))


def beam(mm, mat, a, b, w, h, up=(0, 1, 0), caps=True):
    """a rectangular beam from a to b: w across (perpendicular to `up`), h along `up`"""
    a, b = _V(a), _V(b)
    d = b - a
    t = d.normalized()
    u = _V(up)
    side = u.cross(t)
    if side.length < 1e-6:
        side = _perp(t)
    side.normalize()
    upv = t.cross(side).normalized()
    obox(mm, mat, tuple((a + b) / 2), side, upv, t, w / 2, h / 2, d.length / 2,
         skip=() if caps else ('-z', '+z'))


def tube(mm, mat, pts, radius, seg=8, caps=(True, True), smooth=True, closed=False, scale=None, phase=0.0, n0=None):
    """
    a tube swept along pts (game frame); radius: number or one per point; scale: (sx, sy) to flatten the section
    (sx along the frame's normal, sy along its binormal); n0: the first section's normal direction.
    """
    P = [_V(p) for p in pts]
    n = len(P)
    R = radius if isinstance(radius, (list, tuple)) else [radius] * n
    sx, sy = scale if scale else (1.0, 1.0)
    T = []
    for i in range(n):
        if closed:
            d = P[(i + 1) % n] - P[i - 1]
        elif i == 0:
            d = P[1] - P[0]
        elif i == n - 1:
            d = P[-1] - P[-2]
        else:
            d = (P[i + 1] - P[i]).normalized() + (P[i] - P[i - 1]).normalized()
        T.append(d.normalized())
    N = _V(n0) if n0 is not None else _perp(T[0])
    N = (N - T[0] * N.dot(T[0])).normalized()
    rings = []
    for i in range(n):
        if i > 0:
            q = T[i - 1].rotation_difference(T[i])
            N = q @ N
            N = (N - T[i] * N.dot(T[i])).normalized()
        Bn = T[i].cross(N)
        ring = []
        for k in range(seg):
            a = phase + 2 * math.pi * k / seg
            ring.append(mm.v(tuple(P[i] + N * (R[i] * sx * math.cos(a)) + Bn * (R[i] * sy * math.sin(a)))))
        rings.append(ring)
    last = n if closed else n - 1
    for i in range(last):
        r0, r1 = rings[i], rings[(i + 1) % n]
        for k in range(seg):
            mm.face([r0[k], r0[(k + 1) % seg], r1[(k + 1) % seg], r1[k]], mat, smooth=smooth)
    if not closed:
        if caps[0]:
            mm.face(list(rings[0]), mat, ref=tuple(P[0] + T[0] * 0.001))
        if caps[1]:
            mm.face(list(rings[-1]), mat, ref=tuple(P[-1] - T[-1] * 0.001))
    return rings


def cyl(mm, mat, a, b, r, seg=12, caps=(True, True), r2=None, smooth=True):
    """a cylinder (or a cone frustum with r2) from a to b"""
    return tube(mm, mat, [a, b], [r, r if r2 is None else r2], seg=seg, caps=caps, smooth=smooth)


def lathe(mm, mat, origin, axis, profile, seg=12, cap0=True, cap1=True, smooth=True, mats=None):
    """
    a solid of revolution: profile [(r, t)] from the bottom (t along `axis` from `origin`) to the top, traced over the
    outside; mats: optional material per profile band (len(profile) − 1)
    """
    o, A = _V(origin), _V(axis).normalized()
    U = _perp(A)
    W = A.cross(U)          # U × W = A: the band winding below then faces outwards
    rings = []
    for r, t in profile:
        c = o + A * t
        if r <= 1e-6:
            rings.append([mm.v(tuple(c))] * seg)
            continue
        rings.append([mm.v(tuple(c + U * (r * math.cos(2 * math.pi * k / seg)) + W * (r * math.sin(2 * math.pi * k / seg))))
                      for k in range(seg)])
    for i in range(len(rings) - 1):
        m = mats[i] if mats else mat
        a, b = rings[i], rings[i + 1]
        flat = abs(profile[i][1] - profile[i + 1][1]) < 1e-9
        for k in range(seg):
            q = [a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]]
            if q[0] is q[1]:
                q = [q[0], q[2], q[3]]
            elif q[2] is q[3]:
                q = [q[0], q[1], q[2]]
            mm.face(q, m, smooth=smooth and not flat)
    if cap0 and profile[0][0] > 1e-6:
        mm.face(list(rings[0]), mats[0] if mats else mat, ref=tuple(o + A * (profile[0][1] + 0.001)))
    if cap1 and profile[-1][0] > 1e-6:
        mm.face(list(rings[-1]), mats[-1] if mats else mat, ref=tuple(o + A * (profile[-1][1] - 0.001)))


def disc(mm, mat, centre, normal, r, seg=16):
    """a flat disc facing `normal`"""
    c, n = _V(centre), _V(normal).normalized()
    u = _perp(n)
    w = n.cross(u)
    vs = [mm.v(tuple(c + u * (r * math.cos(2 * math.pi * k / seg)) + w * (r * math.sin(2 * math.pi * k / seg)))) for k in range(seg)]
    mm.face(vs, mat, ref=tuple(c - n * 0.01))


# ---------------------------------------------------------------- air conditioner (Mitsubishi CU-71H)
AC_LEN = 3.50
AC_Z = -.70             # offset towards the rear in each cab's local frame
AC_HW = 0.95
AC_DECK = 3.85          # top of the low body (deck)
AC_TOP = 4.0265         # hood top = the car's height with the AC
AC_HOOD = (0., AC_LEN / 2)


def _condenser(mm, fx, za, zb):
    """Half of the deck, right up to the rolled edge of a fan well.
    The lattice, draft blade pitch, well depth and hub are estimates.
    """
    y, z = AC_DECK, (za + zb) / 2
    r, count = .322, 40

    def point(a, radius, up):
        return fx + radius * math.cos(a), y + up, z + radius * math.sin(a)

    def edge(a):
        # Scale a square to the half-deck rectangle. There is a vertex at each corner.
        x0, z0 = math.cos(a), math.sin(a)
        k = max(abs(x0), abs(z0))
        return fx + abs(fx) * x0 / k, y, z + abs(zb - za) * .5 * z0 / k

    for j in range(count):
        a, b = 2 * math.pi * j / count, 2 * math.pi * (j + 1) / count
        # Give the baked occlusion near the housing a short run-out instead
        # of stretching its dark corners across the otherwise flat deck.
        def at(t, u):
            return tuple(v + (w - v) * u for v, w in zip(point(t, r, 0), edge(t)))
        for l, h in ((0, .2), (.2, .75), (.75, .93), (.93, 1)):
            mm.face([mm.v(p) for p in (at(a, h), at(b, h), at(b, l), at(a, l))],
                    AC, ref=(fx, y - .1, z))
    lathe(mm, AC, (fx, y, z), (0, 1, 0),
          [(r, 0), (.317, .009), (.303, .009), (.298, 0), (.298, -.125), (0, -.125)],
          mats=[AC, AC, METAL, METAL, DARK], seg=count, cap0=False)
    for j in range(8):
        a = 2 * math.pi * j / 8
        # The leading edge is lifted above the trailing edge.
        blade = [(.05, .05, -.052), (.21, .21, -.04), (.28, .15, -.036),
                 (.29, -.14, -.072), (.21, -.27, -.095), (.05, -.37, -.084)]
        vs = [mm.v(point(a + off, radius, rise)) for radius, off, rise in blade]
        for i in (1, 2, 3):
            mm.face([vs[0], vs[i], vs[i + 1]], METAL, ref=(fx, y - .4, z))
        mm.face([vs[0], vs[4], vs[5]], METAL, ref=(fx, y - .4, z))
        beam(mm, METAL, point(a, .032, .015), point(a, .316, .015), .011, .010, caps=False)
    lathe(mm, METAL, (fx, y, z), (0, 1, 0),
          [(.076, -.125), (.076, -.035), (.058, -.019), (0, -.016)], seg=20, cap0=False)
    for radius in (.069, .114, .16, .207, .254, .302):
        tube(mm, AC, [point(2 * math.pi * i / count, radius, .022) for i in range(count)],
             .0045, seg=4, closed=True)
    cyl(mm, AC, (fx, y + .01, z), (fx, y + .026, z), .048, seg=14)


def air_conditioner(part, zc, deck_end=-1):
    """CU-71H. Photos Keikyu-Type1000-009 and 1001F-Lot1 show a steep
    arched end with three transverse pressings, latches near the sill,
    a reveal below the hood and a line of raised vanes behind it.
    """
    mm = _Mesh(part)
    direction = 1 if deck_end < 0 else -1

    def Z(z):
        return zc + direction * z

    def crown(x):
        return AC_TOP - .002 - (AC_TOP - .002 - AC_DECK) * (x / AC_HW) ** 2

    hz = AC_LEN / 2
    za, zb = AC_HOOD
    xs = [AC_HW * k / 16 for k in range(-16, 17)]
    # The condenser is open all the way through the top sheet.
    for sx in (-1, 1):
        _condenser(mm, sx * AC_HW / 2, Z(-hz), Z(za))
    for a, b in zip(xs, xs[1:]):
        for z, top in ((-hz, lambda x: AC_DECK), (zb, crown), (za, crown)):
            foot = (lambda x: AC_DECK) if z == za else (lambda x: 3.64)
            mm.face([mm.v((x, h(x), Z(z))) for x, h in
                     ((a, foot), (a, top), (b, top), (b, foot))], AC,
                    ref=(0, 3.8, Z((za + zb) / 2)))
        mm.face([mm.v((x, crown(x), Z(z))) for x, z in
                 ((a, za), (b, za), (b, zb), (a, zb))], AC, smooth=True, ref=(0, 3.6, zc))
    S.end_beads(mm, AC, Z(zb), direction, [(3.746, .83), (3.827, .716), (3.912, .531)])
    for x, y in ((-.81, 3.686), (0, 3.78), (.81, 3.686)):
        cyl(mm, METAL, (x, y, Z(zb)), (x, y, Z(zb + .012)), .014, seg=8, caps=(False, True))
    for z in (za + .054, (za + zb) / 2, zb - .04):
        # A folded return below the crown, within the overall height.
        for a, b in zip(xs, xs[1:]):
            mm.face([mm.v((x, crown(x) - .0004 * abs(x) + .0018, Z(z + d)))
                     for x, d in ((a, 0), (b, 0), (b, .011), (a, .011))], METAL, ref=(0, 3.4, zc))
    # The sole follows the roof. Sink the return a few mm, keep the
    # end bead above it and let the flange on either side cast a shadow.
    S.band(mm, DARK, .891, roof_profile_y,
           [(zc-hz+.035, -.011), (zc-hz+.035, .039),
            (zc+hz-.035, .039), (zc+hz-.035, -.011)], steps=30)
    box(mm, METAL, -.89, .89, 3.595, 3.659, zc-hz+.031, zc+hz-.031, skip=('-y',))
    for sx in (-1, 1):
        x = sx * AC_HW
        mm.face([mm.v((x, y, Z(z))) for z, y in
                 ((-hz, 3.64), (zb, 3.64), (zb, AC_DECK), (-hz, AC_DECK))], AC, ref=(0, 3.7, zc))
        # Raised flow guides on either edge of the condenser, with
        # daylight through the slots. Keep the blade roots out of the
        # rotating sweep. Three rails carry the louvres (c1017a).
        xa, xb = sorted((sx * .813, sx * .928))
        lo, hi = sorted((Z(-hz + .036), Z(za - .036)))
        box(mm, AC, xa, xb, AC_DECK, AC_DECK + .014, lo, hi, skip=('-y',))
        top = AC_DECK + .151
        for j in range(10):
            z = lo+.014+(hi-lo-.028)*j/9
            profile = [(.818, .011), (.818, .086), (.848, .151), (.925, .151), (.925, .011)]
            S.strip(mm, AC, [(sx * u, AC_DECK + v) for u, v in profile], z-.010, z+.010,
                    (sx * .871, AC_DECK + .068), caps=True)
        for y in (top, top-.049, top-.096):
            box(mm, AC, *sorted((sx*.918, sx*.941)), y-.008, y+.007, lo, hi)
        box(mm, AC, *sorted((sx*.848, sx*.918)), top-.011, top+.007, lo, hi)
        # A continuous return and individual small latches, with a
        # slotted intake and two staggered groups of punched holes.
        box(mm, AC, *sorted((x, x+sx*.012)), 3.807, 3.828, zc-hz, zc+hz, skip=('-x' if sx > 0 else '+x',))
        for z in (-1.34, -.61, -.13, .55, 1.29):
            box(mm, DARK, *sorted((x, x + sx * .004)), 3.677, 3.736, Z(z) - .026, Z(z) + .026)
            box(mm, AC, *sorted((x, x + sx * .014)), 3.689, 3.722, Z(z) - .015, Z(z) + .015)
        for z, count in ((-1.15, 4), (-.82, 2), (.05, 3)):
            for j in range(2):
                y = 3.725+.033*j
                for i in range(count):
                    c = Z(z+(i-(count-1)/2)*.07)
                    box(mm, DARK, *sorted((x, x+sx*.004)), y, y+.015, c-.026, c+.026,
                        skip=('-x' if sx > 0 else '+x',))
    # Service panel on the deck end.
    z = Z(-hz)
    box(mm, DARK, -.415, .415, 3.703, 3.803, z - .004, z + .004)
    for j in range(3):
        y = 3.72 + .033 * j
        beam(mm, AC, (-.414, y, Z(-hz - .009)), (.414, y, Z(-hz - .009)), .019, .012)
    return mm.tris


# --------------------------------------------------- shared by E235 and Tobu
# The Keikyu unit is pt7117a_n1000. Keep the previous calling convention and
# dimensions here for models whose fittings are based on this frame.
P_L1, P_L2 = 0.90, 1.40         # lower and upper arm
P_SHAFT_Y = 3.835               # main shaft centre
P_HEAD = 0.16                   # strip top above the head pivot
P_LOWERED = 4.050


def _bed(x, half, bottom, seated):
    """Keep the free edge of a foot inside the skin after quantisation."""
    if not seated:
        return bottom
    return min(bottom, roof_profile_y(abs(x) + half) - .004)


def _insulator(mm, x, z, rotate=False, *, seated=False):
    """a post insulator standing on the roof at (x, z); returns its top height"""
    y = roof_profile_y(x) - 0.006
    box(mm, METAL, x - 0.09, x + 0.09, _bed(x, .09, y, seated), y + 0.014, z - 0.055, z + 0.055, skip=('-y',))
    yb = y + 0.014
    prof = [(0.052, 0.0), (0.052, 0.02), (0.042, 0.02), (0.042, 0.027), (0.072, 0.036), (0.072, 0.043),
            (0.044, 0.053), (0.044, 0.063), (0.066, 0.073), (0.066, 0.080), (0.042, 0.090), (0.042, 0.102),
            (0.048, 0.102), (0.048, 0.130), (0.0, 0.130)]
    mats = [METAL, METAL, METAL] + [INSUL] * 9 + [METAL, METAL]
    lathe(mm, None, (x, yb, z), (0, 1, 0), prof, seg=12, cap0=False, mats=mats)
    return yb + 0.130


def _ik(head_u, head_y):
    """knee (u, y) for a head pivot (u, y), shaft at (0, P_SHAFT_Y); the knee lies on the +u side"""
    dx, dy = head_u, head_y - P_SHAFT_Y
    D = math.hypot(dx, dy)
    D = min(max(D, abs(P_L2 - P_L1) + 1e-4), P_L1 + P_L2 - 1e-4)
    a = math.atan2(dy, dx)
    c = (P_L1 ** 2 + D ** 2 - P_L2 ** 2) / (2 * P_L1 * D)
    b = math.acos(max(-1.0, min(1.0, c)))
    k = a - b
    return P_L1 * math.cos(k), P_SHAFT_Y + P_L1 * math.sin(k)


def pantograph(part, zc, height=5.0, knee=1, lowered=False, *, seated=False):
    """
    PT7117-A with its main shaft at z = zc, the knee pointing to +z (knee=+1) or −z (−1), the strips' top at
    `height` (or folded: 4.050 m, the car's height with a lowered pantograph).
    """
    mm = _Mesh(part)
    kz = 1 if knee >= 0 else -1

    def P(x, y, u):
        return (x, y, zc + kz * u)

    top = P_LOWERED if lowered else max(height, P_LOWERED)
    # --- base: four post insulators on outriggers, frame of square tubes
    tops = []
    for x in (-0.50, 0.50):
        for u in (-0.70, 0.40):
            tops.append(_insulator(mm, x, zc + kz * u, seated=seated))
    yf0 = max(tops)                  # frame members' underside
    yf1 = yf0 + 0.06
    for x in (-0.30, 0.30):          # side members
        beam(mm, METAL, P(x, (yf0 + yf1) / 2, -0.88), P(x, (yf0 + yf1) / 2, 0.52), 0.06, 0.06)
    for u in (-0.85, -0.42, 0.20, 0.49):   # cross members
        beam(mm, METAL, P(-0.27, (yf0 + yf1) / 2, u), P(0.27, (yf0 + yf1) / 2, u), 0.05, 0.05, caps=False)
    for x in (-1, 1):                # outriggers to the insulators
        for u in (-0.70, 0.40):
            beam(mm, METAL, P(x * 0.33, yf0 + 0.025, u), P(x * 0.52, yf0 + 0.025, u), 0.07, 0.05)
    # bearing blocks and main shaft
    for x in (-0.30, 0.30):
        box(mm, METAL, x - 0.045, x + 0.045, yf1, P_SHAFT_Y + 0.03, *sorted((zc - 0.065, zc + 0.065)), skip=('-y',))
    cyl(mm, METAL, P(-0.36, P_SHAFT_Y, 0), P(0.36, P_SHAFT_Y, 0), 0.034, seg=12)
    # spring box (raising springs) and the lowering cylinder on the knee side, the damper
    box(mm, METAL, -0.26, -0.08, yf1, yf1 + 0.11, *sorted((zc + kz * 0.10, zc + kz * 0.50)), skip=('-y',))
    lathe(mm, METAL, P(0.15, P_SHAFT_Y - 0.005, 0.11), (0, 0, kz), [(0.05, 0.0), (0.058, 0.01), (0.058, 0.27), (0.05, 0.28)], seg=12)
    cyl(mm, METAL, P(0.15, P_SHAFT_Y - 0.005, 0.39), P(0.15, P_SHAFT_Y - 0.005, 0.47), 0.012, seg=6, caps=(False, True))
    # rubber stops for the folded head, hooks (U-bars) at the far end
    for x in (-0.30, 0.30):
        cyl(mm, DARK, P(x, yf1, -0.50), P(x, P_LOWERED - P_HEAD - 0.024, -0.50), 0.024, seg=8, caps=(False, True))
    for x in (-0.18, 0.18):
        pts = [P(x, yf1 - 0.01, -0.86)]
        for k in range(7):
            a = math.pi * k / 6
            pts.append(P(x + 0.035 * math.cos(a), yf1 + 0.09 + 0.035 * math.sin(a), -0.86))
        pts.append(P(x - 0.035, yf1 - 0.01, -0.86))
        tube(mm, METAL, pts, 0.008, seg=6)
    # a coil spring along the frame (the head balance spring on the photo)
    coil = []
    turns, per = 6, 8
    for i in range(turns * per + 1):
        a = 2 * math.pi * i / per
        coil.append(P(0.16 + 0.028 * math.cos(a), yf1 + 0.035 + 0.028 * math.sin(a), -0.62 + 0.20 * i / (turns * per)))
    tube(mm, METAL, coil, 0.0055, seg=5)
    # --- arms
    hy = top - P_HEAD                                   # head pivot height
    rise = max(0.0, min(1.0, (hy - (P_LOWERED - P_HEAD)) / 1.0))
    hu = -(0.508 + 0.092 * rise)                        # head pivot: inward of the shaft (opposite the knee)
    ku, ky = _ik(hu, hy)
    shaft = Vector((0, P_SHAFT_Y, 0))
    kn = Vector((0, ky, ku))
    hd = Vector((0, hy, hu))

    def G3(v, x=0.0):
        return P(x, v.y, v.z)

    # lower arm: tapered, flattened octagon; a hub on the shaft
    tube(mm, METAL, [G3(shaft), G3(shaft + (kn - shaft) * 0.5), G3(kn)], [0.052, 0.042, 0.03], seg=8,
         scale=(1.0, 0.75), n0=(1, 0, 0), phase=math.pi / 8)
    cyl(mm, METAL, P(-0.07, P_SHAFT_Y, 0), P(0.07, P_SHAFT_Y, 0), 0.045, seg=12)
    # knee hinge and the lever beyond it
    cyl(mm, METAL, G3(kn, -0.07), G3(kn, 0.07), 0.034, seg=10)
    dlev = (kn - hd).normalized()
    lev = kn + dlev * 0.12
    beam(mm, METAL, G3(kn, 0.065), G3(lev, 0.065), 0.025, 0.04, up=(1, 0, 0))
    # upper arm: round tube to the head
    tube(mm, METAL, [G3(kn), G3(hd)], [0.028, 0.024], seg=10)
    # push rod (lower link) from the frame to the lever, with a turnbuckle
    base = Vector((0, yf1 + 0.02, -0.10))
    box(mm, METAL, 0.045, 0.095, yf1, yf1 + 0.05, *sorted((zc + kz * -0.13, zc + kz * -0.07)), skip=('-y',))
    tube(mm, METAL, [G3(base, 0.07), G3(lev, 0.07)], 0.011, seg=6)
    tb = base + (lev - base) * 0.25
    tube(mm, METAL, [G3(tb, 0.07), G3(tb + (lev - base).normalized() * 0.09, 0.07)], 0.018, seg=6)
    # balance rod: lower arm near the knee to the underside of the head
    b0 = shaft + (kn - shaft) * 0.86
    b1 = hd + Vector((0, -0.05, -0.04 * 1))
    tube(mm, METAL, [G3(b0, -0.055), G3(b1, -0.055)], 0.009, seg=6)
    # damper: frame to the lower arm
    d0 = Vector((0, yf1 + 0.02, -0.16))
    d1 = shaft + (kn - shaft) * 0.32
    dm = d0 + (d1 - d0) * 0.6
    tube(mm, METAL, [G3(d0, -0.10), G3(dm, -0.10)], 0.022, seg=8)
    tube(mm, METAL, [G3(dm, -0.10), G3(d1, -0.10)], 0.009, seg=6)
    box(mm, METAL, -0.13, -0.07, yf1, yf1 + 0.04, *sorted((zc + kz * -0.19, zc + kz * -0.13)), skip=('-y',))
    # --- head
    hz = hd.z
    cyl(mm, METAL, P(-0.47, hy, hz), P(0.47, hy, hz), 0.022, seg=10)
    cyl(mm, METAL, P(-0.40, hy - 0.05, hz - 0.04), P(0.40, hy - 0.05, hz - 0.04), 0.013, seg=8)
    for x in (-0.40, 0.40):
        beam(mm, METAL, P(x, hy - 0.05, hz - 0.04), P(x, hy, hz), 0.02, 0.02, up=(1, 0, 0))
    for x in (-0.42, 0.42):
        box(mm, METAL, x - 0.03, x + 0.03, hy + 0.015, hy + 0.04, *sorted((zc + kz * (hz - 0.16), zc + kz * (hz + 0.16))))
        cyl(mm, METAL, P(x, hy, hz), P(x, hy + 0.015, hz), 0.026, seg=8, caps=(False, False))
        for w in (-0.11, 0.11):
            lathe(mm, DARK, P(x, hy + 0.04, hz + w), (0, 1, 0),
                  [(0.028, 0.0), (0.034, 0.012), (0.026, 0.024), (0.034, 0.036), (0.026, 0.048), (0.028, 0.06)], seg=10,
                  cap0=False, cap1=False)
    for w in (-0.11, 0.11):
        z0, z1 = sorted((zc + kz * (hz + w - 0.035), zc + kz * (hz + w + 0.035)))
        y0, y1 = hy + 0.10, top - 0.014
        # carrier (rectangular section) with its ends bent down
        ym = (y0 + y1) / 2
        path = [(-0.70, ym - 0.075), (-0.63, ym - 0.016), (-0.57, ym), (0.57, ym), (0.63, ym - 0.016), (0.70, ym - 0.075)]
        hh, ww = (y1 - y0), 0.07
        tube(mm, METAL, [P(x, y, hz + w) for x, y in path], 1.0, seg=4, phase=math.pi / 4, smooth=False,
             scale=(hh / math.sqrt(2), ww / math.sqrt(2)), n0=(0, 1, 0))
        # carbon strip on top
        box(mm, DARK, -0.55, 0.55, y1, top, *sorted((zc + kz * (hz + w - 0.022), zc + kz * (hz + w + 0.022))), skip=('-y',))
    # cross plates joining the strips near the ends, the horns
    for sx in (-1, 1):
        box(mm, METAL, sx * 0.49 - 0.025, sx * 0.49 + 0.025, hy + 0.04, hy + 0.10, *sorted((zc + kz * (hz - 0.13), zc + kz * (hz + 0.13))))
        cx, cy = sx * 0.55, top - 0.30
        main, tip = [P(sx * 0.47, top - 0.06, hz)], []
        for k in range(13):
            a = math.radians(90 - 95 * k / 12)
            pnt = P(cx + sx * 0.40 * math.cos(a), cy + 0.265 * math.sin(a), hz)
            if k <= 10:
                main.append(pnt)
            if k >= 10:
                tip.append(pnt)
        tube(mm, METAL, main, 0.0135, seg=8, caps=(True, False))
        tube(mm, TIP, tip, 0.0145, seg=8)
    return mm.tris


# ---------------------------------------------------------------- the gear round a pantograph

def _saddle(mm, x, y, z):
    """Round clamp over the 48 mm conduit. Feet follow the roof at each
    edge. Its 8 mm wall and 40 mm width on the Tobu sets are estimates.
    """
    r = .032
    section = [(x-r, roof_profile_y(x-r)-.004)]
    for k in range(7):
        a = math.pi*k/6
        section.append((x-r*math.cos(a), y+r*math.sin(a)))
    section.append((x+r, roof_profile_y(x+r)-.004))
    ref = (x, y, z)
    a, b = [[mm.v((u, h, t)) for u, h in section] for t in (z-.020, z+.020)]
    for end in (a, b):
        mm.face(end, METAL, ref=ref)
    for i in range(1, len(a)):
        mm.face([a[i-1], b[i-1], b[i], a[i]], METAL, ref=ref)


def _junction(mm, point, x, y, u, xe, ye):
    """Tobu cable entry and folded lid. Path and fittings are estimated.
    Preserve the original top, footprint and terminal height. Both open
    ends of the lead must finish inside solids, including at the first
    bend on the 30000. See fitdata/tobu/supports.cjs.
    """
    ref = point(x, y+.055, u)
    previous = None
    for h, lip in [(_bed(x, .17, y-.01, True), 0), (y+.105, 0), (y+.109, -.004),
                   (y+.114, -.004), (y+.114, .005), (y+.125, .005), (y+.130, 0)]:
        rim = [mm.v(point(x+i*(.17+lip), h, u+j*(.30+lip)))
               for i, j in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        if previous:
            # The fourth ring is a downward-facing return under the lid.
            inside = point(x, h+.005, u) if h == y+.114 and lip > 0 else ref
            for i in range(4):
                mm.face([previous[i-1], previous[i], rim[i], rim[i-1]], AC, ref=inside)
        previous = rim
    mm.face(rim, AC, ref=ref)
    side = 1 if x > 0 else -1
    face = x + side*.17
    port = y+.07
    cyl(mm, METAL, point(face, port, u), point(face+side*.024, port, u),
        .019, seg=6, caps=(False, True), smooth=False)
    # Stay on the straight section of the conduit, clear of its first clamp.
    t = min(u-.25, -1.67)
    a = Vector(point(face+side*.025, port, u))
    b = Vector(point((face+xe)*.5, port, u))
    c = Vector(point(xe, ye+.140, t))
    d = Vector(point(xe, ye, t))
    line = [point(face-side*.014, port, u)]
    for i in range(9):
        f = i/8
        line.append(a*(1-f)**3 + b*(3*f*(1-f)**2) + c*(3*f*f*(1-f)) + d*f**3)
    tube(mm, DARK, line, .011, seg=6, caps=(False, False))


def pantograph_gear(part, zc, knee=None, side=-1, z_end=None, z_mid=0.0, *,
                    junction=(-2.30, 0.62), seated=False, conduit_x=1.07, turn_down=False):
    """
    round the pantograph at zc (same zc / knee as `pantograph`): the lightning arrester (horizontal, exposed porcelain
    on the 1st batch) beside the base, the cables from the frame, the high-voltage conduit along the roof's `side`
    (−1: −x) towards the car centre (`z_mid`, where the other pantograph's run meets it) and down into the end wall at
    the car end, a junction box on that run. The box's centre is (u from the shaft
    towards the knee, distance from the centre line on the conduit side).
    A single run can turn down into the roof instead of meeting a second
    run at z_mid. On the Tobu roofs, bed each bracket in the curved skin.
    """
    mm = _Mesh(part)
    kz = (1 if zc >= 0 else -1) if knee is None else (1 if knee >= 0 else -1)
    if z_end is None:
        z_end = kz * 8.75

    def P(x, y, u):
        return (x, y, zc + kz * u)

    sd = 1 if side >= 0 else -1
    # --- lightning arrester: porcelain body along x with sheds, metal ends, on a pedestal (opposite side)
    xa0, xa1 = -sd * 0.60, -sd * 0.86
    ua = -0.40
    ya = roof_profile_y(0.73) + 0.115
    yb = _bed(.73, .08, roof_profile_y(.73) - .01, seated)
    box(mm, METAL, min(xa0, xa1) + 0.05, max(xa0, xa1) - 0.05, yb, ya - 0.05, *sorted((zc + kz * (ua - 0.05), zc + kz * (ua + 0.05))), skip=('-y',))
    prof = [(0.0, 0.0), (0.058, 0.0), (0.058, 0.03), (0.050, 0.03), (0.050, 0.045), (0.082, 0.06), (0.082, 0.07),
            (0.052, 0.085), (0.052, 0.105), (0.082, 0.12), (0.082, 0.13), (0.052, 0.145), (0.052, 0.165),
            (0.082, 0.18), (0.082, 0.19), (0.052, 0.205), (0.052, 0.22), (0.058, 0.22), (0.058, 0.25), (0.0, 0.25)]
    mats = [METAL, METAL, METAL] + [INSUL] * 15 + [METAL]
    lathe(mm, None, P(xa0, ya, ua), (-sd, 0, 0), prof, seg=12, mats=mats)
    # terminal stud and the cable to the frame
    cyl(mm, METAL, P(xa0, ya, ua), P(xa0 + sd * 0.05, ya, ua), 0.012, seg=6)
    cab = [P(xa0 + sd * 0.05, ya, ua), P(-sd * 0.48, ya + 0.04, ua + 0.02), P(-sd * 0.36, 3.80, ua + 0.05), P(-sd * 0.31, 3.80, ua + 0.05)]
    tube(mm, DARK, cab, 0.011, seg=6)
    # --- cable from the frame down to the conduit's terminal box on the roof
    xt = sd * 0.68
    yt = roof_profile_y(0.68)
    box(mm, METAL, xt - 0.07, xt + 0.07, _bed(xt, .07, yt-.01, seated), yt + 0.11,
        *sorted((zc + kz * -1.02, zc + kz * -0.88)), skip=('-y',))
    cab = [P(sd * 0.31, 3.78, -0.75), P(sd * 0.45, 3.80, -0.80), P(sd * 0.62, yt + 0.16, -0.92), P(xt, yt + 0.11, -0.95)]
    tube(mm, DARK, cab, 0.014, seg=6)
    # --- conduit to the car centre: out to the roof's edge, along it past the AC
    rp = 0.024
    xe = sd * conduit_x
    ye = roof_profile_y(conduit_x) + 0.045
    u_mid = (z_mid - zc) * kz
    path = [P(xt, yt + 0.05, -1.02), P(xt, yt + 0.05, -1.12), P(sd * 0.86, roof_profile_y(0.86) + 0.05, -1.35),
            P(xe, ye, -1.60)]
    if turn_down:
        # Keep the end of the open tube below the skin. The entering
        # and exiting tangents of this bend are 90 degrees apart.
        for k in range(5):
            a = math.pi*k/8
            path.append(P(xe, ye-.082*(1-math.cos(a)), u_mid+.082*(1-math.sin(a))))
        path.append(P(xe, ye-.105, u_mid))
    else:
        path.append(P(xe, ye, u_mid))
    tube(mm, AC, path, rp, seg=8, caps=(False, False))
    # saddles holding it every ~1.2 m
    u = -1.75
    while u > u_mid + 0.3:
        z = zc + kz * u
        if seated:
            _saddle(mm, xe, ye, z)
        else:
            nrm = Vector((sd * 0.35, 1, 0)).normalized()
            obox(mm, METAL, (xe, ye - 0.005, z), nrm.cross(Vector((0, 0, 1))), nrm, (0, 0, 1), 0.04, 0.03, 0.02)
        u -= 1.2
    # junction box on the run between the AC and the pantograph
    ub, offset = junction
    xj = sd * offset
    yj = roof_profile_y(offset)
    if seated:
        _junction(mm, P, xj, yj, ub, xe, ye)
    else:
        box(mm, AC, xj - .17, xj + .17, yj-.01, yj + .13,
            *sorted((zc + kz * (ub - .30), zc + kz * (ub + .30))), skip=('-y',))
        tube(mm, DARK, [P(xj + sd * .17, yj + .07, ub), P(sd * .95, yj + .05, ub - .05),
                        P(xe, ye + .02, ub - .25)], .011, seg=6)
    # --- conduit to the car end, down into the end wall (piping there is built into the body)
    u_end = (z_end - zc) * kz
    ye2 = roof_profile_y(0.68) + 0.05
    path = [P(xt, yt + 0.05, -0.88), P(xt, yt + 0.05, -0.78), P(sd * 0.74, ye2, -0.55), P(sd * 0.74, ye2, u_end - 0.42),
            P(sd * 0.74, ye2 - 0.005, u_end - 0.30), P(sd * 0.74, ye2 - 0.04, u_end - 0.24), P(sd * 0.74, ye2 - 0.12, u_end - 0.22)]
    tube(mm, AC, path, rp, seg=8, caps=(False, False))
    for uu in (0.1, 0.9):
        if uu < u_end - 0.5:
            z = zc + kz * uu
            box(mm, METAL, sd * 0.74 - 0.04, sd * 0.74 + 0.04, roof_profile_y(0.74) - 0.01, ye2 - 0.01, z - 0.02, z + 0.02, skip=('-y',))
    return mm.tris


# ---------------------------------------------------------------- cab roof

def _aerial(mm, z, half, large):
    """White loop with a horizontal matching box and narrow supports.
    The long and short loops are along the car. Their ends appear
    beside one another only when seen obliquely (k05/k06/k08).
    """
    y0, y1, r = 3.726, 4.004, .051
    path = []
    for side, y, start in ((1, y0+r, -90), (1, y1-r, 0), (-1, y1-r, 90), (-1, y0+r, 180)):
        for i in range(5):
            a = math.radians(start+22.5*i)
            path.append((0, y+r*math.sin(a), z+side*(half-r)+r*math.cos(a)))
    tube(mm, INSUL, path, 1., seg=4, phase=math.pi/4, closed=True, smooth=False,
         scale=(.046/math.sqrt(2), .042/math.sqrt(2)), n0=(1, 0, 0))
    h = .199 if large else .098
    # Gasket on the curved skin. The cup, white lid and lead
    # connections are visible between the two feet in the scans.
    box(mm, DARK, -.127, .127, 3.615, 3.663, z-h, z+h, skip=('-y',))
    box(mm, METAL, -.105, .105, 3.66, 3.806, z-h, z+h)
    box(mm, METAL, -.151, .151, 3.775, 3.840, z-h-.01, z+h+.01)
    box(mm, INSUL, -.160, .160, 3.84, 3.867, z-h-.018, z+h+.018)
    for side in (-1, 1):
        u = z+side*(half-.115)
        box(mm, METAL, -.054, .054, 3.622, 3.662, u-.055, u+.055, skip=('-y',))
        box(mm, INSUL, -.038, .038, 3.66, y0, u-.019, u+.019)
        if large:
            zz = z+side*(h+.024)
            box(mm, INSUL, -.019, .019, 3.663, y1-.014, zz-.013, zz+.013)
            box(mm, METAL, -.034, .034, 3.653, 3.72, zz-.028, zz+.028)
        for end in (-1, 1):
            v = z+end*(h-.028)
            cyl(mm, METAL, (side*.126, 3.866, v), (side*.126, 3.876, v), .009, seg=6, caps=(False, True))
    # Two curved dark leads and weather boots to the side of the base.
    for dz in (-.042,.042):
        t = z+dz
        cyl(mm, DARK, (-.140,3.817,t), (-.184,3.817,t), .025, seg=8)
        tube(mm, DARK, [(-.176,3.817,t), (-.232,3.812,t), (-.270,3.791,t),
                        (-.304,3.752,t), (-.323,3.695,t)], .012, seg=6, caps=(False,False))
        cyl(mm, INSUL, (-.323,3.618,t), (-.323,3.704,t), .024, seg=8, caps=(False,True))


def cab_roof_details(part):
    mm = _Mesh(part)
    _aerial(mm, 6.46, .72, True)
    _aerial(mm, 3.063, .291, False)
    return mm.tris


def _extractor(mm, z):
    """Pre-rebuild roof exhaust. Wide black base and flared edge,
    shallow taper with a rolled rectangular corner (k05, k06).
    """
    box(mm, DARK, -.302, .302, 3.594, 3.664, z-.364, z+.364, skip=('-y',))
    box(mm, METAL, -.262, .262, 3.655, 3.702, z-.323, z+.323)
    previous = None
    for y, w, h, r in [(3.683,.289,.345,.047), (3.709,.289,.345,.047), (3.730,.286,.340,.046),
                       (3.881,.239,.290,.044), (3.899,.229,.278,.038), (3.906,.214,.262,.031)]:
        row = []
        for side, end, start in [(1,1,0), (-1,1,90), (-1,-1,180), (1,-1,270)]:
            for k in range(4):
                a = math.radians(start+k*30)
                row.append(mm.v((side*(w-r)+r*math.cos(a), y, z+end*(h-r)+r*math.sin(a))))
        if previous:
            for i in range(len(row)):
                mm.face([previous[i-1], previous[i], row[i], row[i-1]], INSUL,
                        ref=(0, 3.728, z), smooth=(i%4 != 0))
        else:
            mm.face(row, METAL, ref=(0,3.734,z))
        previous = row
    mm.face(row, INSUL, ref=(0,3.828,z))
    for s in (-1, 1):
        for t in (-1, 1):
            zz = z+t*.282
            box(mm, METAL, s*.292-.016, s*.292+.016, 3.646, 3.711, zz-.018, zz+.018)


# ---------------------------------------------------------------- along the roof

GUTTER_Y = 3.30         # body_n1000: red below, grey roof above, on the shoulder


def _x_at(y):
    """x on the shoulder where the roof surface is at height y"""
    a, b = 1.0, _HW
    for _ in range(40):
        m = (a + b) / 2
        if roof_profile_y(m) > y:
            a = m
        else:
            b = m
    return (a + b) / 2


def roof_details(part, z0, z1):
    """drip rails along both sides on the paint line where the grey roof meets the red shoulder (y = 3.30)"""
    mm = _Mesh(part)
    x = _x_at(GUTTER_Y)
    dy = (roof_profile_y(x + 0.002) - roof_profile_y(x - 0.002)) / 0.004
    t = Vector((-1.0, -dy)).normalized()            # up the slope, towards the roof centre (for +x)
    n = Vector((-t.y, t.x))
    if n.y < 0:
        n = -n
    for sx in (-1, 1):
        base = Vector((x, GUTTER_Y))
        sec = [base - t * 0.010 - n * 0.003, base - t * 0.010 + n * 0.012, base + t * 0.008 + n * 0.014, base + t * 0.012 - n * 0.003]
        sec = [(sx * p.x, p.y) for p in sec]
        inside = base - n * 0.05
        ref_x, ref_y = sx * inside.x, inside.y
        ra = [mm.v((px, py, z0)) for px, py in sec]
        rb = [mm.v((px, py, z1)) for px, py in sec]
        for k in range(len(sec) - 1):
            mm.face([ra[k], ra[k + 1], rb[k + 1], rb[k]], AC, ref=(ref_x, ref_y, (z0 + z1) / 2))
        for r, zz, d in ((ra, z0, 1), (rb, z1, -1)):
            mm.face(list(r), AC, ref=(sx * base.x, base.y, zz + d * 0.01))
    for z in (4.059, -3.855):
        _extractor(mm, z)
    # The aluminium car has a smooth skin in both oblique views.
    # A return at the end of the roof panel, no guessed corrugations.
    for z in (z0 + .14, z1 - .14):
        S.band(mm, AC, 1.30, roof_profile_y,
               [(z - .037, -.004), (z - .023, .013), (z + .022, .013), (z + .034, -.004)], steps=38)
    return mm.tris


# ================================================================ test harness

def _scene_setup():
    scene = bpy.context.scene
    world = bpy.data.worlds.new('sky')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get('Background') or nt.nodes.new('ShaderNodeBackground')
    sky = nt.nodes.new('ShaderNodeTexSky')
    try:
        sky.sky_type = 'MULTIPLE_SCATTERING'
    except TypeError:
        pass
    sky.sun_elevation = math.radians(35)
    sky.sun_rotation = math.radians(150)
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.09
    out = nt.nodes.get('World Output') or nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=120)
    me = bpy.data.meshes.new('ground')
    bm.to_mesh(me)
    g = bpy.data.objects.new('ground', me)
    scene.collection.objects.link(g)
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = K.srgb('#7d7b76')
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
    me.materials.append(gm)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 1.6
    sun.data.angle = math.radians(2)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.device = 'CPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 4
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = -0.9
    return cam


def _placeholder(mats, z0, z1, rails=True):
    """the body section (red sides, grey roof) from z0 to z1, the rails"""
    part = K.Part('placeholder')
    half = [(1.415, 1.0)]
    for k in range(0, 41):
        x = 1.415 - 1.415 * k / 40
        half.append((x, roof_profile_y(x)))
    half[1] = (1.415, _EAVE)
    ring = [(-x, y) for x, y in half] + [(x, y) for x, y in reversed(half[:-1])]
    ra = [part.bm.verts.new(K.B(x, y, z0)) for x, y in ring]
    rb = [part.bm.verts.new(K.B(x, y, z1)) for x, y in ring]
    n = len(ring)
    for k in range(n - 1):
        f = part.bm.faces.new([ra[k], rb[k], rb[k + 1], ra[k + 1]])
        y = (ring[k][1] + ring[k + 1][1]) / 2
        f.material_index = part.slot('ph_roof' if y > 3.30 else 'ph_red')
        f.smooth = True
    for r, rev in ((ra, False), (rb, True)):
        f = part.bm.faces.new(list(reversed(r)) if not rev else list(r))
        f.material_index = part.slot('ph_red')
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    if rails:
        for x in (-0.7175, 0.7175):
            part.box('ph_rail', x - 0.0315, x + 0.0315, 0.0, 0.16, z0 - 10, z1 + 10)
    return part


def _look(cam, eye, target, lens):
    cam.location = K.B(*eye)
    d = K.B(*target) - K.B(*eye)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens


def _render(path, size=(1280, 800)):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def _main():
    sys.modules['roof_n1000'] = sys.modules[__name__]
    from pt7117a_n1000 import P_Z, pantograph, pantograph_gear
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

    def opt(name, default=None):
        return argv[argv.index(name) + 1] if name in argv else default

    scene_name = opt('--scene', 'car')
    out = opt('--out', os.path.dirname(os.path.abspath(__file__)))
    clay = '--clay' in argv
    os.makedirs(out, exist_ok=True)
    K.clear_scene()
    m = K.Materials()
    add_materials(m)
    m.add('ph_red', '#c8102e', roughness=0.35)
    m.add('ph_roof', '#8d8a84', roughness=0.7)
    m.add('ph_rail', '#6d6a66', metallic=0.7, roughness=0.4)
    if clay:
        for name, _, _, _ in MATERIALS:
            p = m[name].node_tree.nodes['Principled BSDF']
            p.inputs['Base Color'].default_value = K.srgb('#c9c9c6')
            p.inputs['Metallic'].default_value = 0.0
            p.inputs['Roughness'].default_value = 0.6
    root = K.car_empty('car1')
    gear = K.Part('roof')
    counts = {}
    if scene_name == 'ac':
        ph = _placeholder(m, -4.0, 4.0)
        counts['air_conditioner'] = air_conditioner(gear, AC_Z)
    elif scene_name in ('panto', 'panto_low'):
        ph = _placeholder(m, 4.0, 8.75)
        counts['pantograph'] = pantograph(gear, P_Z, knee=1, lowered=scene_name == 'panto_low')
        counts['pantograph_gear'] = pantograph_gear(gear, P_Z, z_mid=4.0)
    elif scene_name == 'cab':
        ph = _placeholder(m, -4.5, 8.4)
        counts['air_conditioner'] = air_conditioner(gear, AC_Z, deck_end=-1)
        counts['cab_roof_details'] = cab_roof_details(gear)
        counts['roof_details'] = roof_details(gear, -4.5, 7.9)
    else:
        ph = _placeholder(m, -8.75, 8.75)
        counts['air_conditioner'] = air_conditioner(gear, AC_Z)
        counts['pantograph+'] = pantograph(gear, P_Z, knee=1)
        counts['pantograph-'] = pantograph(gear, -P_Z, knee=-1, lowered=scene_name == 'car_low')
        counts['pantograph_gear+'] = pantograph_gear(gear, P_Z)
        counts['pantograph_gear-'] = pantograph_gear(gear, -P_Z)
        counts['roof_details'] = roof_details(gear, -8.75, 8.75)
    ph.build(root, m.mats)
    obj = gear.build(root, m.mats)
    print('TRIANGLES', counts, 'mesh total', sum(len(p.vertices) - 2 for p in obj.data.polygons))
    # check normals: faces whose normal points towards the roof centre line below them are suspect
    cam = _scene_setup()
    tag = '_clay' if clay else ''
    views = {
        'ac': [('ac34', (5.5, 6.2, 6.5), (0, 3.75, 0), 40), ('ac_side', (9.0, 4.1, 0.0), (0, 3.75, 0), 40),
               ('ac_end', (1.2, 4.4, -8.0), (0, 3.8, 0), 45)],
        'panto': [('panto_side', (7.0, 4.4, 6.9), (0, 4.3, 6.9), 40), ('panto34', (4.2, 5.4, 10.2), (0, 4.25, 6.9), 38),
                  ('panto_front', (0.4, 4.6, 13.5), (0, 4.3, 6.9), 45), ('panto_top', (2.2, 7.5, 5.0), (0, 4.0, 6.9), 40)],
        'panto_low': [('pantolow_side', (6.0, 4.2, 6.9), (0, 3.85, 6.9), 40), ('pantolow34', (3.6, 5.2, 9.8), (0, 3.8, 6.8), 40)],
        'cab': [('cab34', (3.5, 5.6, 12.5), (0, 3.7, 7.0), 40)],
        'car': [('car34', (8.5, 9.0, 14.0), (0, 3.9, 1.5), 30), ('car_side', (30.0, 5.0, 0.0), (0, 4.0, 0.0), 35)],
        'car_low': [('carlow34', (9.5, 11.0, 15.0), (0, 3.6, 1.0), 32)],
    }[scene_name]
    if '--cull' in argv:
        scene = bpy.context.scene
        scene.render.engine = 'BLENDER_WORKBENCH'
        scene.display.shading.show_backface_culling = True
        scene.display.shading.light = 'STUDIO'
        scene.display.shading.color_type = 'MATERIAL'
        tag += '_cull'
    for name, eye, target, lens in views:
        _look(cam, eye, target, lens)
        _render(os.path.join(out, f'{name}{tag}.png'))


if __name__ == '__main__':
    _main()
