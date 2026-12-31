"""Pressed roof sheets and fittings for E231, E233 and 209. Game coordinates
in metres: +x to the left, +z towards the cab before the car2 turn, +y up from
rail level. Pass the body module to set_roof_profile, then use
roof_set once per car. See fitdata/jr-roofs/README.md for stations, camera
fits, cooler types and uncertainties. The three pantographs still use our
PS33B and the game's working height.

Pantograph references from the first model:
- JR東日本E231系電車 (ja.wikipedia, 2026-11-03): PS33B single arm with a magnetic
  hook release, folded height 3,980 mm. Musashino formation: モハE231, knee at
  the end towards モハE230. In the game set this is car1, −z end.
- Commons photos (inspected, never copied into the model):
  - E231 panta.JPG (toshonori baba, public domain), JR East E231-500 pantograph PS33B M584 / M648 (SEMISAYAMASHI,
    CC BY-SA 4.0), JREast-E231-1000-Pantograph (side view): low frame; squat porcelain insulators at the inboard end,
    taller three-shed ones at the knee end; lower arm a tapered box beam, upper arm a box tube; thin push rod from the
    frame to the lever below the knee, thin balance rod from the knee to the head; main-spring tubes along the frame;
    U-bolt hooks; head: two collector strips side by side, each with its own long horn at both ends (round tubes, up,
    over and down, the tips hanging well below the strips); the lightning arrester, a large light grey cylinder
    (≈ ∅ 0.24 × 0.22) on the roof under the knee, to one side; thick black cables from the frame to it and on to a grey
    conduit along the roof edge that runs to the car end. Arm angles at working height ≈ 29° and 34°; lower : upper
    arm ≈ 0.55 : 1 (side view).
- Estimates for the PS33B arms 0.72 (lower) and 1.28 m (upper) (scale from the strips' spacing 0.25 m, est.), main shaft 3.83 m, frame
  1.38 × 0.56 m, insulators 0.80 m apart across at u = −0.75 / +0.42, strips 1.25 m long, horns to |x| ≈ 0.96 m,
  tips 0.33 below the strips' top (so that folded at 3.98 they clear the roof);
  head pivot 0.50 m inboard of the shaft when raised, so with the shaft at z = −7.40 the head is over the bogie centre
  (−6.9); arrester at u = +0.92; conduit ∅ 0.052 at |x| = 1.02.
- The roof surface (`roof_profile_y`): the body's section once the assembly calls `set_roof_profile`; the stand-in:
  vertical side at x = ±1.475 to the eave 3.24, shoulder r 0.36 tangent to a roof arc r 12.2 through 3.655.

Run directly for the test renders (placeholder body):
  blender -t 4 --background --factory-startup --python parts/e231_roof.py -- <outdir> [--scene car|panto|ac|cab|low] [--clay]
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

if __name__ == '__main__':
    sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import train_kit as K  # noqa: E402
import jr_roof_ac as COOL  # noqa: E402
import roof_n1000 as RN  # noqa: E402  (generic mesh helpers only)

_Mesh, box, obox, beam, tube, cyl, lathe = RN._Mesh, RN.box, RN.obox, RN.beam, RN.tube, RN.cyl, RN.lathe

# ---------------------------------------------------------------- materials
AC = 'er_ac'          # AC hood: bare stainless / aluminium sheet
LIGHT = 'er_light'    # light grey paint: AC louvre box and end caps, arrester, antenna, conduits
METAL = 'er_metal'    # pantograph, frames, brackets (dark grey)
DARK = 'er_dark'      # grille openings, rubber, cables, carbon strips
INSUL = 'er_insul'    # porcelain, the white spool of the small antenna
RIB = 'er_rib'        # the roof's corrugations (the roof's own stainless, a little darker than the AC)

MATERIALS = [
    (AC, '#b3b5b3', 0.75, 0.38),
    (LIGHT, '#b2b4b1', 0.0, 0.5),
    (METAL, '#3d4044', 0.45, 0.5),
    (DARK, '#1d1e20', 0.0, 0.75),
    (INSUL, '#e9e7e0', 0.0, 0.28),
    # Keep the original finish. An exact match to the roof sheet makes
    # the exporter weld these materials and drop one of their names.
    (RIB, '#8f8e8a', 0.8, 0.45),
]


def add_materials(m):
    for name, colour, metallic, roughness in MATERIALS:
        if name not in m.mats:
            m.add(name, colour, metallic=metallic, roughness=roughness)
    return 0


# ---------------------------------------------------------------- the roof surface
_HW, _SH_R, _ROOF, _ROOF_R = 1.475, 0.36, 3.655, 12.2
_PROFILE = None
_ORIGINAL = None
_JOIN = 3.42
_RADIUS = 6.29  # ≈ 80 mm at |x| = 1 m, fitdata/jr-roofs/arch.py


def _shoulder():
    """(eave y, shoulder centre (x, y), x where the shoulder meets the roof arc) of the analytic stand-in"""
    cx = _HW - _SH_R
    cy_roof = _ROOF - _ROOF_R
    ye = cy_roof + math.sqrt((_ROOF_R - _SH_R) ** 2 - cx * cx)
    d = math.hypot(cx, ye - cy_roof)
    xt = cx * _ROOF_R / d
    return ye, (cx, ye), xt


def set_roof_profile(section, crown=None):
    """Fit two tangent arcs above the original shoulder. Keep the existing
    section samples, including those shared with the cab and gangway.
    """
    global _PROFILE, _ORIGINAL
    eave, shoulder = section.EAVE, section.SHOULDER
    crown = section.ROOF if crown is None else crown
    half = [(abs(x), y) for x, y, *_ in section.half_profile() if y >= eave]
    _ORIGINAL = sorted(half)
    width = next(x for x, y in half if y == eave)
    # The new shoulder goes through the original point P at _JOIN
    # with the same normal n. Solve |P-r*n-O| = R-r for its radius r,
    # where O and R define the central arc through the measured crown.
    ny = (_JOIN-eave)/shoulder
    nx = math.sqrt(1-ny*ny)
    x = width-shoulder*(1-nx)
    dy = _JOIN-crown+_RADIUS
    r = (_RADIUS**2-x*x-dy*dy)/(2*(_RADIUS-x*nx-dy*ny))
    cx, cy = x-r*nx, _JOIN-r*ny
    tangent = cx*_RADIUS/(_RADIUS-r)
    assert 0 < r < shoulder and 1.1 < tangent < x

    def form(u, y):
        if y <= _JOIN:
            return y
        if u <= tangent:
            return crown-_RADIUS+math.sqrt(_RADIUS**2-u*u)
        return cy+math.sqrt(r*r-(u-cx)**2)

    _PROFILE = [(u, form(u, y)) for u, y in _ORIGINAL]


def _height(points, x):
    # Interpolate on the facets, not the underlying analytic arcs.
    for (a, y), (b, h) in zip(points, points[1:]):
        if x <= b:
            return y + (h-y)*(x-a)/(b-a) if b > a else max(y, h)
    return points[-1][1]


def form_roof(body):
    """Move only the upper skin. Carry its change down into the end caps
    monotonically, stopping above the lamps, windows and gutters.
    """
    for v in body.bm.verts:
        if v.co.z <= _JOIN:
            continue
        x = abs(v.co.x)
        top = _height(_ORIGINAL, x)
        if top > _JOIN:
            share = min(1., (v.co.z-_JOIN)/(top-_JOIN))
            v.co.z += (_height(_PROFILE, x)-top)*share


def roof_profile_y(x):
    """the roof surface's height at x"""
    x = abs(x)
    if _PROFILE:
        return _height(_PROFILE, x)
    ye, (cx, cy), xt = _shoulder()
    if x <= xt:
        return _ROOF - _ROOF_R + math.sqrt(_ROOF_R ** 2 - x * x)
    if x <= _HW:
        return cy + math.sqrt(max(0.0, _SH_R ** 2 - (x - cx) ** 2))
    return ye


def _slope(x):
    """d(roof y)/dx at x"""
    return (roof_profile_y(x + 0.002) - roof_profile_y(x - 0.002)) / 0.004


def _ubolt(mm, mat, x, y, z, w, h, r, along_z=False, seg=6):
    """an upright U-bar (hook) with legs `w` apart, `h` tall"""
    pts = []
    for k in range(9):
        a = math.pi * k / 8
        dx = (w / 2) * math.cos(a)
        dy = h - w / 2 + (w / 2) * math.sin(a)
        pts.append((x, y + dy, z + dx) if along_z else (x + dx, y + dy, z))
    pts = [((x, y, z + w / 2) if along_z else (x + w / 2, y, z))] + pts + [((x, y, z - w / 2) if along_z else (x - w / 2, y, z))]
    tube(mm, mat, pts, r, seg=seg)


# ---------------------------------------------------------------- air conditioner (AU725)

def air_conditioner(part, zc, louvre_end=-1):
    """Single-field AU725 for the stand-alone test scenes below."""
    return COOL.build(part, roof_profile_y, COOL.AU725, zc, louvre_end)


# ---------------------------------------------------------------- pantograph (PS33B)
P_L1, P_L2 = 0.72, 1.28      # lower and upper arm (E231-1000 side view: 0.55 : 1)
P_SHAFT_Y = 3.83             # main shaft centre
P_HEAD = 0.125               # strip top above the head pivot
P_LOWERED = 3.980            # ja.wikipedia: height with the pantograph folded
INS_X = 0.40
INS_U = ((-0.75, False), (0.42, True))   # (u, tall): squat ones at the inboard end, three-shed ones at the knee end
STRIP_W = 0.125              # the strips' centres at ±0.125 across the head (along the car)
STRIP_X = 0.625              # strip half length
PANTO_Z = -7.40              # モハE231: main shaft z with knee=-1 (head centre over the bogie centre -6.9)


def _porcelain(mm, origin, profile, start, end, cap, segments):
    """Seat the porcelain between two closed metal fittings. Adjacent
    materials have independent quantisation grids in the delivery file.
    Give the narrow ends a 4 mm spigot inside the adjoining part so
    rounding cannot open a slit all round a shared ring.
    """
    def stem(i):
        r, h = profile[i]
        return r-.004, h-.004

    for mat, points in ((METAL, profile[:start+1]),
                        (INSUL, [stem(start), *profile[start:end+1]]),
                        (cap, [stem(end), *profile[end:]])):
        lathe(mm, mat, origin, (0, 1, 0), points, seg=segments, cap0=False)


def _insulator(mm, x, z, tall=False):
    """a squat post insulator on a pad on the roof (or the taller three-shed one); returns its top height"""
    y = roof_profile_y(x) - 0.006
    box(mm, METAL, x - 0.08, x + 0.08, y, y + 0.012, z - 0.06, z + 0.06, skip=('-y',))
    yb = y + 0.012
    if tall:
        prof = [(0.045, 0.0), (0.045, 0.018), (0.036, 0.022), (0.062, 0.034), (0.062, 0.042), (0.038, 0.054),
                (0.038, 0.062), (0.062, 0.074), (0.062, 0.082), (0.038, 0.094), (0.038, 0.102), (0.062, 0.114),
                (0.062, 0.122), (0.036, 0.132), (0.042, 0.134), (0.042, 0.158), (0.0, 0.162)]
    else:
        prof = [(0.05, 0.0), (0.05, 0.018), (0.040, 0.022), (0.068, 0.034), (0.068, 0.044), (0.042, 0.056),
                (0.042, 0.064), (0.052, 0.066), (0.052, 0.090), (0.0, 0.090)]
    _porcelain(mm, (x, yb, z), prof, 2, 13 if tall else 6, METAL, 12)
    return yb + prof[-1][1]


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


def pantograph(part, zc, knee=-1, lowered=False, height=5.0):
    """
    PS33B with its main shaft at z = zc, the knee pointing to +z (knee=+1) or −z (−1), the strips' top at `height`
    (or folded: 3.980 m, the car's height with the pantograph down). The head pivot sits 0.50 m inboard of the shaft
    when raised (0.58 folded).
    """
    mm = _Mesh(part)
    kz = 1 if knee >= 0 else -1

    def P(x, y, u):
        return (x, y, zc + kz * u)

    top = P_LOWERED if lowered else max(height, P_LOWERED)
    # --- base: insulators, outriggers, a frame of square tubes
    yf0 = 0.0
    for u, tall in INS_U:
        for x in (-INS_X, INS_X):
            yf0 = max(yf0, _insulator(mm, x, zc + kz * u, tall))
    yf0 = min(max(yf0, 3.76), P_SHAFT_Y-.025)
    yf1 = yf0 + 0.05
    ym = (yf0 + yf1) / 2
    for x in (-0.28, 0.28):
        beam(mm, METAL, P(x, ym, -0.86), P(x, ym, 0.52), 0.06, 0.05)
    for u in (-0.84, -0.40, 0.20, 0.50):
        beam(mm, METAL, P(-0.25, ym, u), P(0.25, ym, u), 0.05, 0.045, caps=False)
    for u, tall in INS_U:
        for x in (-1, 1):
            yi = roof_profile_y(INS_X) + (0.174 if tall else 0.102)
            # an outrigger from the frame side member out and down to the insulator cap
            beam(mm, METAL, P(x * 0.30, ym, u), P(x * INS_X, yi + 0.015, u), 0.07, 0.035)
    # bearing blocks, main shaft
    for x in (-0.28, 0.28):
        box(mm, METAL, x - 0.045, x + 0.045, yf1, P_SHAFT_Y + 0.035, *sorted((zc - 0.07, zc + 0.07)), skip=('-y',))
    cyl(mm, METAL, P(-0.34, P_SHAFT_Y, 0), P(0.34, P_SHAFT_Y, 0), 0.032, seg=12)
    # drive: two main-spring tubes along the frame inboard of the shaft, the hook-release box at their end
    for x in (-0.14, 0.14):
        lathe(mm, METAL, P(x, yf1 + 0.045, -0.08), (0, 0, -kz),
              [(0.04, 0.0), (0.048, 0.012), (0.048, 0.52), (0.04, 0.535), (0.02, 0.55)], seg=12, cap0=True, cap1=False)
    box(mm, METAL, -0.21, 0.21, yf1, yf1 + 0.10, *sorted((zc + kz * -0.63, zc + kz * -0.75)), skip=('-y',))
    box(mm, DARK, -0.09, 0.09, yf1 + 0.10, yf1 + 0.12, *sorted((zc + kz * -0.65, zc + kz * -0.73)), skip=('-y',))
    # U-bolt hooks at the inboard end, rubber rests under the folded head
    for x in (-0.22, 0.22):
        _ubolt(mm, METAL, x, yf1 - 0.005, zc + kz * -0.80, 0.06, 0.13, 0.009, along_z=True)
    for x in (-0.40, 0.40):
        cyl(mm, DARK, P(x, yf0 - 0.01, -0.57), P(x, P_LOWERED - P_HEAD - 0.045, -0.57), 0.022, seg=8, caps=(False, True))
        beam(mm, METAL, P(x * 0.68, ym, -0.57), P(x, ym, -0.57), 0.04, 0.035, caps=False)
    # --- arms
    hy = top - P_HEAD
    rise = max(0.0, min(1.0, (hy - (P_LOWERED - P_HEAD)) / 0.8))
    hu = -(0.58 - 0.08 * rise)
    ku, ky = _ik(hu, hy)
    shaft = Vector((0, P_SHAFT_Y, 0))
    kn = Vector((0, ky, ku))
    hd = Vector((0, hy, hu))

    def G3(v, x=0.0):
        return P(x, v.y, v.z)

    # lower arm: a tapered box beam, deep at the shaft; hub on the shaft
    d = (kn - shaft)
    tube(mm, METAL, [G3(shaft), G3(shaft + d * 0.45), G3(kn)], [0.07, 0.056, 0.038], seg=4, phase=math.pi / 4,
         scale=(0.65, 1.0), n0=(1, 0, 0), smooth=False)
    cyl(mm, METAL, P(-0.08, P_SHAFT_Y, 0), P(0.08, P_SHAFT_Y, 0), 0.052, seg=12)
    # knee: the elbow block and the lever beyond it
    cyl(mm, METAL, G3(kn, -0.06), G3(kn, 0.06), 0.04, seg=10)
    dlev = (kn - hd).normalized()
    lev = kn + dlev * 0.12 + Vector((0, -0.05, 0))
    for x in (-0.05, 0.05):
        beam(mm, METAL, G3(kn, x), G3(lev, x), 0.025, 0.06, up=(1, 0, 0))
    cyl(mm, METAL, G3(lev, -0.065), G3(lev, 0.065), 0.016, seg=8)
    # upper arm: a box-section tube, deeper at the knee
    tube(mm, METAL, [G3(kn + (hd - kn) * 0.02), G3(kn + (hd - kn) * 0.5), G3(hd)], [0.045, 0.036, 0.026], seg=4,
         phase=math.pi / 4, scale=(0.7, 1.0), n0=(1, 0, 0), smooth=False)
    # push rod from a bracket on the frame at the knee end to the lever, with a turnbuckle
    base = Vector((0, yf1 + 0.03, 0.30))
    box(mm, METAL, 0.05, 0.10, yf1, yf1 + 0.06, *sorted((zc + kz * 0.27, zc + kz * 0.33)), skip=('-y',))
    tube(mm, METAL, [G3(base, 0.075), G3(lev, 0.075)], 0.011, seg=6)
    tb = base + (lev - base) * 0.25
    tube(mm, METAL, [G3(tb, 0.075), G3(tb + (lev - base).normalized() * 0.10, 0.075)], 0.018, seg=6)
    # balance rod: from the knee to the head
    b0 = kn + (hd - kn).normalized() * 0.06 + Vector((0, 0.06, 0))
    b1 = hd + Vector((0, -0.06, 0.04))
    tube(mm, METAL, [G3(b0, -0.06), G3(b1, -0.06)], 0.008, seg=6)
    # shunt cables looping at the knee and at the shaft
    tube(mm, DARK, [G3(kn + Vector((0, -0.02, -0.04)), 0.07), G3(kn + Vector((0, -0.14, 0.03)), 0.09),
                    G3(shaft + d * 0.72 + Vector((0, -0.03, 0)), 0.07)], 0.009, seg=5)
    tube(mm, DARK, [P(0.24, yf1 + 0.02, 0.12), P(0.20, P_SHAFT_Y - 0.04, 0.16), G3(shaft + d * 0.28, 0.06)], 0.010, seg=5)
    # --- head
    hz = hd.z
    cyl(mm, METAL, P(-0.42, hy, hz), P(0.42, hy, hz), 0.022, seg=10)
    for x in (-0.38, 0.38):
        beam(mm, METAL, P(x, hy + 0.02, hz - STRIP_W - 0.04), P(x, hy + 0.02, hz + STRIP_W + 0.04), 0.05, 0.03)
        for w in (-STRIP_W, STRIP_W):
            lathe(mm, DARK, P(x, hy + 0.035, hz + w), (0, 1, 0),
                  [(0.022, 0.0), (0.028, 0.01), (0.02, 0.02), (0.028, 0.03), (0.02, 0.04), (0.022, 0.05)], seg=8,
                  cap0=False, cap1=False)
    for w in (-STRIP_W, STRIP_W):
        y1 = top - 0.016
        y0 = hy + 0.085
        ym = (y0 + y1) / 2
        path = [(-STRIP_X, ym - 0.025), (-STRIP_X + 0.04, ym), (STRIP_X - 0.04, ym), (STRIP_X, ym - 0.025)]
        tube(mm, METAL, [P(x, y, hz + w) for x, y in path], 1.0, seg=4, phase=math.pi / 4, smooth=False,
             scale=((y1 - y0) / math.sqrt(2), 0.06 / math.sqrt(2)), n0=(0, 1, 0))
        box(mm, DARK, -STRIP_X + 0.05, STRIP_X - 0.05, y1, top,
            *sorted((zc + kz * (hz + w - 0.022), zc + kz * (hz + w + 0.022))), skip=('-y',))
        # horns: a round tube from each carrier end, up a little, over and down, the tip hanging nearly vertical
        for sx in (-1, 1):
            pts = [P(sx * (STRIP_X - 0.06), ym, hz + w), P(sx * (STRIP_X + 0.04), ym + 0.012, hz + w)]
            # tip 0.33 below the strips' top: folded (3.98) it still clears the roof (≈ 3.62 at |x| 0.93)
            cx, cy, rx, ry = sx * (STRIP_X + 0.07), top - 0.15, 0.27, 0.15
            for k in range(1, 11):
                a = math.radians(95 - 105 * k / 10)
                pts.append(P(cx + sx * rx * math.cos(a), cy + ry * math.sin(a), hz + w))
            pts.append(P(cx + sx * (rx - 0.035), cy - 0.18, hz + w))
            tube(mm, METAL, pts, 0.013, seg=6)
    return mm.tris


# ---------------------------------------------------------------- the gear round the pantograph

def pantograph_gear(part, zc, knee=-1, side=-1, z_end=None):
    """
    round the PS33B at zc (same zc / knee as `pantograph`): the lightning arrester (a large grey cylinder on a low
    pedestal under the knee, on the `side`), the black HV cables from the frame to it and on to the conduit, the
    conduit along the roof's `side` (−1: −x) to the car end and down into the end wall, its flexible connection.
    """
    mm = _Mesh(part)
    kz = 1 if knee >= 0 else -1
    if z_end is None:
        z_end = kz * 9.75

    def P(x, y, u):
        return (x, y, zc + kz * u)

    sd = 1 if side >= 0 else -1
    # --- lightning arrester
    xa, ua = sd * 0.26, 0.92
    ya = roof_profile_y(abs(xa)) - 0.005
    box(mm, METAL, xa - 0.15, xa + 0.15, ya, ya + 0.02, *sorted((zc + kz * (ua - 0.13), zc + kz * (ua + 0.13))), skip=('-y',))
    lathe(mm, LIGHT, P(xa, ya + 0.02, ua), (0, 1, 0),
          [(0.115, 0.0), (0.12, 0.012), (0.12, 0.205), (0.112, 0.218), (0.06, 0.222), (0.0, 0.222)], seg=18, cap0=False)
    for k in range(3):                        # vent slots round the foot
        a = 2 * math.pi * (k + 0.25) / 3
        p = Vector(P(xa + 0.122 * math.cos(a), ya + 0.06, ua)) + Vector((0, 0, 0.122 * math.sin(a)))
        nrm = Vector((math.cos(a), 0, math.sin(a)))
        obox(mm, DARK, tuple(p), nrm.cross(Vector((0, 1, 0))), (0, 1, 0), nrm, 0.022, 0.03, 0.003)
    cyl(mm, METAL, P(xa, ya + 0.24, ua), P(xa, ya + 0.27, ua), 0.014, seg=6, caps=(False, True))
    # cable: frame → arrester top
    tube(mm, DARK, [P(0.26 * sd, 3.84, 0.48), P(0.28 * sd, 3.96, 0.62), P(xa, ya + 0.28, ua - 0.06),
                    P(xa, ya + 0.27, ua - 0.01)], 0.012, seg=6)
    # --- HV cable from the arrester's foot to the conduit; the conduit along the side to the car end
    xc = sd * 1.02
    yc = roof_profile_y(1.02) + 0.035
    outlet = (_height(_ORIGINAL, 1.02) if _ORIGINAL else roof_profile_y(1.02)) + .035 - .40
    u_end = (z_end - zc) * kz
    tube(mm, DARK, [P(xa + sd * 0.12, ya + 0.05, ua), P(sd * 0.55, roof_profile_y(0.55) + 0.05, ua + 0.06),
                    P(sd * 0.85, roof_profile_y(0.85) + 0.05, ua + 0.12), P(xc, yc, ua + 0.20)], 0.02, seg=6)
    box(mm, LIGHT, *sorted((xc - 0.06, xc + 0.06)), yc - 0.05, yc + 0.05, *sorted((zc + kz * (ua + 0.16), zc + kz * (ua + 0.30))),
        skip=('-y',))
    nrm = Vector((sd * -_slope(1.02), 1.0, 0)).normalized()
    path = [P(xc, yc, ua + 0.30), P(xc, yc, u_end - 0.28), P(xc, yc - 0.01, u_end - 0.15), P(xc, yc - 0.06, u_end - 0.07),
            P(xc, max(yc - 0.16, 3.45), u_end - 0.035), P(xc, outlet, u_end - 0.03)]
    tube(mm, LIGHT, path, 0.026, seg=8, caps=(False, False))
    u = ua + 0.45
    while u < u_end - 0.35:
        obox(mm, METAL, (xc, yc - 0.012, zc + kz * u), nrm.cross(Vector((0, 0, 1))), nrm, (0, 0, 1), 0.045, 0.03, 0.02)
        u += 0.40
    return mm.tris


def end_box(mm, z, side=-1):
    """Low two-footed case and the looped pair on its flank (209-5).
    The rounded lid, screws and feet are visible. Function unknown.
    """
    y = roof_profile_y(0)
    for s in (-1, 1):
        x = .220*s
        box(mm, METAL, x-.055, x+.055, y-.009, y+.030, z-.132, z+.132, skip=('-y',))
        box(mm, METAL, x-.029, x+.029, y+.028, y+.11, z-.115, z+.115)
    box(mm, METAL, -.245, .245, y+.09, y+.121, z-.117, z+.117)

    def ring(h, w, l, r):
        row = []
        for i in range(4):
            for j in range(4):
                a = math.pi*(i+j/3)*.5
                x = (w-r)*(1 if i in (0, 3) else -1) + r*math.cos(a)
                u = (l-r)*(1 if i < 2 else -1) + r*math.sin(a)
                row.append(mm.v((x, y+h, z+u)))
        return row

    # The pressed shell, gasket, rim and lid are quantised separately.
    # Carry their edges inside each other so a shift of one grid step
    # cannot expose the underside of the case. All sizes are estimates.
    def shell(mat, *sections):
        prev = ring(*sections[0])
        ph = sections[0][0]
        mm.face(prev, mat, ref=(0, y+ph+.04, z))
        for h, w, l, r in sections[1:]:
            row = ring(h, w, l, r)
            for j in range(len(row)):
                mm.face([prev[j-1], prev[j], row[j], row[j-1]], mat, ref=(0, y+(h+ph)/2, z), smooth=True)
            prev, ph = row, h
        mm.face(prev, mat, ref=(0, y, z))

    lower = (.133, .275, .159, .049)
    upper = (.154, .277, .160, .049)
    lip = (.167, .251, .136, .047)
    shell(METAL, (.115, .246, .134, .041), lower, (.137, .270, .154, .049))
    shell(DARK, (.129, .263, .147, .049), lower, upper, (.158, .263, .146, .049))
    shell(METAL, (.150, .271, .154, .049), upper, lip, (.172, .245, .130, .047))
    shell(RIB, (.163, .247, .132, .047), lip, (.194, .242, .131, .051), (.228, .176, .089, .048))
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, u = .224*sx, z+.130*sz
            cyl(mm, METAL, (x, y+.15, u), (x, y+.17, u), .009, seg=6, caps=(False, True))
    for d in (-1, 1):
        # Gland -> slack loop -> socket. Stagger the two cables.
        def p(x, h, u):
            return x*side, y+h, z+u+d*.042
        cyl(mm, DARK, p(.24, .155, 0), p(.297, .155, 0), .014, seg=8, caps=(False, True))
        tube(mm, DARK, [p(x, h, u) for x, h, u in [
            (.29, .155, 0), (.345, .15, .003), (.382, .135, .027), (.392, .103, .055),
            (.368, .077, .089), (.36, .054, .111), (.386, .050, .135), (.485, .076, .142),
            (.556, .070, .144), (.587, .036, .146), (.594, -.027, .146)]], .009, seg=6, caps=(False, False))


def radio(mm, x, z, elevated, wide=False):
    """Pale dome on a dark collar over a flanged base."""
    y = roof_profile_y(x)
    h = .068 if elevated else .048
    if wide:
        # On Keiyo 514 there is daylight under the projecting corners.
        box(mm, RIB, x-.183, x+.183, y+.044, y+.059, z-.194, z+.194)
    elif elevated:
        # The longer rectangular plinths on the E233.
        box(mm, METAL, x-.106, x+.106, y-.014, y+.026, z-.186, z+.186, skip=('-y',))
        box(mm, LIGHT, x-.110, x+.110, y+.026, y+.037, z-.189, z+.189)
    lathe(mm, METAL, (x, y, z), (0, 1, 0),
          [(.080, -.014), (.080, h), (.106, h+.004), (.106, h+.019), (0, h+.019)], seg=16, cap0=False)
    lathe(mm, LIGHT, (x, y+h, z), (0, 1, 0),
          [(.070, .018), (.066, .045), (.061, .247), (.055, .256), (.038, .265), (0, .268)],
          seg=16, cap0=False)
    for k in range(6):
        a = 2*math.pi*(k+.5)/6
        xx, zz = x+.086*math.cos(a), z+.086*math.sin(a)
        cyl(mm, METAL, (xx, y+h+.018, zz), (xx, y+h+.034, zz), .009, seg=6, caps=(False, True))


def flare(mm, x, z):
    """The porcelain band and the cap share the *same* axial origin as
    the post. A separate origin had left a gap above the metal stem.
    """
    y = roof_profile_y(x)
    profile = [(.065, -.012), (.065, .014), (.042, .021), (.036, .040), (.035, .180),
               (.066, .187), (.066, .202), (.041, .212), (.066, .222), (.066, .235),
               (.041, .243), (.037, .253), (.026, .259), (.026, .281), (.032, .286),
               (.032, .296), (0, .302)]
    _porcelain(mm, (x, y, z), profile, 4, 11, DARK, 16)


def keiyo_pair(mm):
    """Two shorter pale fittings on circular flanges. The photo shows
    them on the bare band between the cooler and the coupling end.
    """
    for x in (-.60, .60):
        y, z = roof_profile_y(x), -6.41
        lathe(mm, METAL, (x, y, z), (0, 1, 0),
              [(.054, -.011), (.054, .036), (.099, .046), (.099, .058), (0, .058)],
              seg=16, cap0=False)
        lathe(mm, LIGHT, (x, y, z), (0, 1, 0),
              [(.059, .057), (.054, .073), (.045, .205), (.038, .211), (0, .214)],
              seg=16, cap0=False)
        for i in range(4):
            a = math.pi*(i+.5)/2
            u, v = x+.078*math.cos(a), z+.078*math.sin(a)
            cyl(mm, LIGHT, (u, y+.057, v), (u, y+.072, v), .008, seg=6, caps=(False, True))


def cab_roof_details(part, flare_pos, aerials, tall=False, keiyo=False):
    mm = _Mesh(part)
    flare(mm, *flare_pos)
    for x, z in aerials:
        radio(mm, x, z, tall, wide=keiyo)
    if keiyo:
        keiyo_pair(mm)
    return mm.tris


def corrugation(mm, x, start, stop, pitch):
    """One low bead. Return the crest into the sheet at both ends."""
    if stop-start < .17:
        return
    # All legs end a little inside the skin. The roof may have a fold
    # in this width, so each foot samples the actual local section.
    prev = None
    for z, top in ((start, -.003), (start+.058, .0105), (stop-.058, .0105), (stop, -.003)):
        row = []
        for f in (-.21, -.075, .075, .21):
            xx = x+pitch*f
            y = roof_profile_y(xx) + (top if abs(f) < .1 else -.003)
            row.append(mm.v((xx, y, z)))
        if prev:
            for j in range(3):
                mm.face([prev[j], prev[j+1], row[j+1], row[j]], RIB, ref=(x, roof_profile_y(x)-.1, (z+last)/2))
        prev, last = row, z


def ledge(mm, side, inner, outer, za, zb):
    """Folded walkway seen beside the ribs. Keep the outer return open
    to the shoulder's gutter. The existing shell supplies that gutter.
    """
    def p(x, h, z):
        return mm.v((side*x, roof_profile_y(x)+h, z))
    # The projecting outer fold casts a narrow line on the shoulder.
    xs = [inner, inner+.014, inner+.047, (inner+outer)/2, outer-.022, outer]
    profile = [(inner, -.005)] + [(x, .008+(x-inner)*.15) for x in xs] + [(outer, -.006)]
    a = [p(x, h, za) for x, h in profile]
    b = [p(x, h, zb) for x, h in profile]
    m = (inner+outer)/2
    ref = (m*side, roof_profile_y(m)-.015, (za+zb)/2)
    for i in range(len(profile)-1):
        mm.face([a[i], a[i+1], b[i+1], b[i]], RIB, smooth=1 <= i < len(xs), ref=ref)
    # Close the ends in strips, so a curved base never leaves a crack.
    for z, row in ((za, a), (zb, b)):
        feet = [row[0]] + [p(x, -.005, z) for x in xs[1:-1]] + [row[-1]]
        for i in range(len(xs)-1):
            mm.face([feet[i], row[i+1], row[i+2], feet[i+1]], RIB, ref=ref)


def roof_details(part, z0, z1, pitch=.076, gaps=None, end_boxes=(), pads=(), narrow=False, keiyo=False):
    """The width between the outside crests, rather than a common pitch,
    is inferred separately on each family. See fitdata/jr-roofs/openings.py.
    """
    mm = _Mesh(part)
    if gaps is None:
        gaps = [(-1.93, 1.93)]
    # The 5000 series has three groups of five. Each group boundary
    # is one and a half regular intervals wide (see keiyo.py).
    if keiyo:
        centres = [pitch*(group*5.5+k) for group in (-1, 0, 1) for k in range(-2, 3)]
    else:
        centres = [pitch*k for k in range(-13, 14)]
    for x in centres:
        cutouts = list(gaps)
        for px, pz in pads:
            if abs(px-x) < .184:
                cutouts.append((pz-.31, z1 if pz > 7.5 else pz+.31))
        start = z0
        for lo, hi in sorted(cutouts):
            corrugation(mm, x, start, min(lo, z1), pitch)
            start = max(start, hi)
        corrugation(mm, x, start, z1, pitch)

    for side in (-1, 1):
        ledge(mm, side, centres[-1]+.045, 1.195 if narrow else 1.27, z0, z1)
    for z, side in end_boxes:
        end_box(mm, z, side)
    return mm.tris


def roof_set(part, cab, variant, end, cab_join, panto, flip=False, collector=None):
    """Positions in the local frame of each car, before turning car2.
    Different compressor ends, cases and antenna counts are visible even
    in the line scans. Gear out of sight is not inferred from train length.
    An optional collector builds both the arm and its deck fittings and
    returns their triangle count, using the same local z and knee sign.
    """
    def case(cab_z, motor_z):
        return [(cab_z, -1)] if cab else [(motor_z, 1)]

    e233 = variant in ('chuo', 'keihin', 'keiyo', 'saikyo')
    keiyo = variant == 'keiyo'
    narrow = variant in ('tozai', 'boso', 'nambu')
    if e233:
        hood, pitch = COOL.AU726, .081
        zc = -.81 if cab else .81
        flare_pos = (-.58, 8.96)
        if variant == 'saikyo':
            aerials = [(.45, 8.70), (-.22, 5.63), (.44, 4.96), (.52, 3.60)]
            if cab and flip:
                aerials.append((-.22, -6.26))
            boxes = []
        elif keiyo:
            pitch = .125
            flare_pos = (-.58, 9.13)
            aerials = [(.50, 8.86), (.54, 5.70)]
            boxes = case(-8.55, 7.85)
        else:
            aerials = [(.62, 8.70), (.62, 5.63)]
            boxes = [(-7.85 if cab else -1.95, -1)]
    elif variant in ('boso', 'nambu'):
        hood, pitch = COOL.AU720, .070
        zc = -.40 if cab else .40
        flare_pos, aerials = (.48, 8.77), [(-.57, 8.77)]
        boxes = case(-7.54, 7.49)
    elif variant in ('kinkou', 'tozai'):
        hood, pitch = COOL.AU726_HIGH, .076
        zc = -.81 if cab else .81
        if variant == 'tozai':
            flare_pos, aerials = (.48, 8.35), [(-.57, 4.94)]
            boxes = []
        else:
            flare_pos, aerials = (.48, 7.96), [(-.57, 7.96)]
            boxes = case(-7.83, 7.81)
    else:
        assert variant in ('musashino', 'sobu', 'joban')
        hood, pitch = COOL.AU725, .076
        zc = -.46 if cab else .44
        flare_pos, aerials = (.48, 8.36), [(-.57, 8.36)]
        boxes = case(-7.86, 7.85)

    # See fitdata/jr-roofs for the six different perforated casings
    # visible in the side views. The two cabs can also differ.
    if (variant == 'kinkou' and cab) or (variant in ('tozai', 'keihin') and not cab) or (
            variant == 'saikyo' and cab and not flip):
        hood = COOL.SLOTS_LONG._replace(top=hood.top)
    if variant == 'sobu' and not cab:
        hood = COOL.SLOTS_SHORT
    n = COOL.build(part, roof_profile_y, hood, zc, -1 if cab else 1)
    setback = .15 if hood.length > 4. else .23 if hood == COOL.AU720 else .28
    clear = hood.length/2+setback
    gaps = [(zc-clear, zc+clear)]
    pads = []
    z1 = cab_join-.055 if cab else end-.17
    if cab:
        n += cab_roof_details(part, flare_pos, aerials, tall=e233, keiyo=keiyo)
        if keiyo:
            # The breaks continue across all fifteen beads, not just
            # under the bases. End the folded ledges at the cab sheet.
            gaps.extend([(-6.64, -6.18), (5.42, 5.99)])
            z1 = 8.60
        else:
            pads = [flare_pos, *aerials]
    else:
        z, knee = panto
        if collector is None:
            n += pantograph(part, z, knee=knee)
            n += pantograph_gear(part, z, knee=knee)
        else:
            n += collector(part, z, knee=knee)
        gaps.append((-end if hood == COOL.AU720 else z-1.02, z+1.09))
        if e233:
            gaps.append((-3.70, -3.12))
    return n + roof_details(part, -end+.17, z1, pitch, gaps, boxes, pads, narrow, keiyo)


# ================================================================ test harness

def _scene_setup():
    return RN._scene_setup()


def _placeholder(z0, z1, rails=True):
    """the body section (stainless sides, roof) from z0 to z1, the rails"""
    part = K.Part('placeholder')
    if _PROFILE:
        half = [(_HW, 1.0)] + sorted(_PROFILE, key=lambda p: (-p[0], p[1]))
    else:
        ye = _shoulder()[0]
        half = [(_HW, 1.0), (_HW, ye)]
        for k in range(1, 41):
            x = _HW - _HW * k / 40
            half.append((x, roof_profile_y(x)))
    if half[-1][0] > 1e-6:
        half.append((0.0, roof_profile_y(0.0)))
    ring = [(-x, y) for x, y in half] + [(x, y) for x, y in reversed(half[:-1])]
    ra = [part.bm.verts.new(K.B(x, y, z0)) for x, y in ring]
    rb = [part.bm.verts.new(K.B(x, y, z1)) for x, y in ring]
    n = len(ring)
    for k in range(n - 1):
        f = part.bm.faces.new([ra[k], rb[k], rb[k + 1], ra[k + 1]])
        y = (ring[k][1] + ring[k + 1][1]) / 2
        f.material_index = part.slot('ph_roof' if y > 3.25 else ('ph_band' if 3.05 < y < 3.225 else 'ph_side'))
        f.smooth = True
    for r, rev in ((ra, False), (rb, True)):
        f = part.bm.faces.new(list(reversed(r)) if not rev else list(r))
        f.material_index = part.slot('ph_side')
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    if rails:
        for x in (-0.7175, 0.7175):
            part.box('ph_rail', x - 0.0315, x + 0.0315, 0.0, 0.16, z0 - 10, z1 + 10)
    return part


def _main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

    def opt(name, default=None):
        return argv[argv.index(name) + 1] if name in argv else default

    out, skip = '.', False
    for a in argv:
        if skip:
            skip = False
        elif a in ('--scene', '--views', '--samples'):
            skip = True
        elif not a.startswith('--'):
            out = a
            break
    scene_name = opt('--scene', 'car')
    clay = '--clay' in argv
    os.makedirs(out, exist_ok=True)
    if '--analytic' not in argv:
        try:                    # the body's real section, as the assembly passes it
            import e231_body as EB
            set_roof_profile(EB)
        except Exception as e:  # noqa: BLE001
            print('WARNING: e231_body not usable, analytic roof', e)
    K.clear_scene()
    m = K.Materials()
    add_materials(m)
    m.add('ph_side', '#a9aba9', metallic=0.85, roughness=0.32)
    m.add('ph_roof', '#8a8985', metallic=0.7, roughness=0.5)
    m.add('ph_band', '#f05a1e', roughness=0.4)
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
    PZ = PANTO_Z
    if scene_name == 'ac':
        ph = _placeholder(-4.0, 4.0)
        counts['air_conditioner'] = air_conditioner(gear, 0.0)
        counts['roof_details'] = roof_details(gear, -4.0, 4.0)
    elif scene_name in ('panto', 'low'):
        ph = _placeholder(-9.75, -3.0)
        counts['pantograph'] = pantograph(gear, PZ, knee=-1, lowered=scene_name == 'low')
        counts['pantograph_gear'] = pantograph_gear(gear, PZ, knee=-1)
        counts['roof_details'] = roof_details(gear, -9.75, -3.0)
    elif scene_name == 'cab':
        ph = _placeholder(-9.75, 9.6)
        counts['air_conditioner'] = air_conditioner(gear, 0.0)
        counts['cab_roof_details'] = cab_roof_details(gear, (.48, 8.36), [(-.57, 8.36)])
        counts['roof_details'] = roof_details(gear, -9.75, 9.3, end_boxes=((-7.86, -1),))
    else:
        ph = _placeholder(-9.75, 9.75)
        counts['air_conditioner'] = air_conditioner(gear, 0.0)
        counts['pantograph'] = pantograph(gear, PZ, knee=-1)
        counts['pantograph_gear'] = pantograph_gear(gear, PZ, knee=-1)
        counts['roof_details'] = roof_details(gear, -9.75, 9.75)
    ph.build(root, m.mats)
    obj = gear.build(root, m.mats)
    print('TRIANGLES', counts, 'total', sum(counts.values()), 'mesh', sum(len(p.vertices) - 2 for p in obj.data.polygons))
    cam = _scene_setup()
    scene = bpy.context.scene
    scene.cycles.samples = int(opt('--samples', '24'))
    tag = '_clay' if clay else ''
    views = {
        'ac': [('ac34', (5.0, 6.0, 6.5), (0, 3.8, 0), 40), ('ac_side', (9.0, 4.3, 0.0), (0, 3.8, 0), 38),
               ('ac_end', (1.6, 4.6, -7.5), (0, 3.85, 0), 45), ('ac_nose', (2.5, 4.9, 7.0), (0, 3.85, 1.5), 42)],
        'panto': [('panto_side', (-7.0, 4.5, -7.2), (0, 4.35, -7.2), 40), ('panto34', (-4.0, 5.6, -11.5), (0, 4.25, -7.3), 38),
                  ('panto_head', (-0.4, 4.7, -1.5), (0, 4.4, -7.3), 50), ('panto_top', (-2.4, 7.4, -5.0), (0, 3.9, -7.6), 40)],
        'low': [('low_side', (-6.0, 4.2, -7.3), (0, 3.85, -7.3), 40), ('low34', (-3.6, 5.2, -11.0), (0, 3.85, -7.5), 40)],
        'cab': [('cab34', (-3.5, 5.8, 13.5), (0, 3.75, 7.0), 40), ('cab_head', (-0.5, 4.0, 40.0), (0, 3.8, 8.0), 60)],
        'car': [('car34', (-8.5, 9.0, 14.0), (0, 3.9, 0.0), 30), ('car_side', (-30.0, 5.0, 0.0), (0, 4.0, 0.0), 35)],
    }[scene_name]
    sel = opt('--views')
    for name, eye, target, lens in views:
        if sel and name not in sel.split(','):
            continue
        RN._look(cam, eye, target, lens)
        RN._render(os.path.join(out, f'{name}{tag}.png'), size=(1280, 720))


if __name__ == '__main__':
    _main()
