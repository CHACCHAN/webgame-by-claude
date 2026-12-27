"""
Roof equipment of the Tobu 30000 series (Tojo Line sets): three air conditioners per car, the cab roof's train-radio
antenna and signal-flare post, the pantographs of the M1 car (モハ32600) and their gear. A part module for the Blender
model (train_kit.Part, the game's car frame, material prefix `tr_`).

  add_materials(m), set_roof_profile(half)
  roof(part, kind)            kind 'cab' (Tc: antennas) or 'middle' (M1: two pantographs); -> triangles added
  air_conditioner(part, zc, slots)   slots = direction of the perforated end

Figures and sources:
- Three Toshiba units per car, 4,045 mm over the AC, 4,080 mm over a lowered pantograph
  (ja.wikipedia 東武30000系電車, as in the original model).
- Commons, Tobu-30000 Tojo-Line Musashi-Ranzan.jpg and Tobu-Series30000 join.jpg:
  three short independent barrels, two upright ends, three rows of staggered openings,
  a small field of holes, one grille panel and one access lid. See fitdata/tobu/measure.py.
  Positions and length estimated from 31603. End width from 113 px across the first
  hood versus ~200 px across the 2.77 m cab. Middle and trailing cars are estimates.
- Pantograph: type not published on ja.wikipedia; the single-arm builder of roof_n1000 (Toyo Denki PT7117-A layout)
  is used with this roof's height (main shaft 0.215 m over the roof as there; lowered height 4.080).
- Cab roof (photos 31612, 31604, Ikebukuro 31613): a "1"-shaped train-radio antenna just right of the centre line seen
  from ahead (x −0.15) and a dark cylindrical post further left and back (signal flare, x −0.45).
"""

import math

import roof_n1000 as RN
import tobu_roof_details as D

AC = 'tr_ac'
DARK = 'tr_dark'
METAL = 'tr_metal'

MATERIALS = [
    (AC, '#b9bab8', 1.0, 0.44),
    (DARK, '#17181a', 0.0, 0.7),
    (METAL, '#4d5156', 0.6, 0.45),
]

AC_LEN = 2.71
AC_HW = .78
AC_TOP = 4.045
PANTO_Z = 8.05


def add_materials(m):
    for name, colour, metallic, roughness in MATERIALS:
        if name not in m.mats:
            m.add(name, colour, metallic=metallic, roughness=roughness)
    RN.add_materials(m)
    return 0


def set_roof_profile(half):
    RN.set_roof_profile(half)


def roof_y(x):
    return RN.roof_profile_y(x)


def _tris(part):
    return sum(len(f.verts) - 2 for f in part.bm.faces)


def air_conditioner(part, zc, slots):
    mm = RN._Mesh(part)
    xs, y = D.barrel(AC_HW, AC_TOP-.002, .158)
    z0, z1 = zc-AC_LEN/2, zc+AC_LEN/2
    bottom = roof_y(AC_HW) + .025
    # The shadow line is an inset plinth. End sheets follow the car roof at their foot.
    D.shell(mm, METAL, lambda x: roof_y(x)+.046, xs[1:-1], z0+.035, z1-.035, roof_y(AC_HW)-.01)
    D.strip(mm, AC, [(x, y(x), z0) for x in xs], [(x, y(x), z1) for x in xs], (0, bottom, zc))
    for end in (z0, z1):
        D.strip(mm, AC, [(x, y(x), end) for x in xs],
                [(x, roof_y(x)+.025, end) for x in xs], (0, bottom, zc))
        # Shallow stamped beads on the end plates, visible from the following car.
        for h, w in ((3.823, .687), (3.921, .545)):
            dz = math.copysign(.008, end-zc)
            D.strip(mm, AC, [(-w, h+a, end+d) for a, d in ((-.012, 0), (0, dz), (.012, 0))],
                    [(w, h+a, end+d) for a, d in ((-.012, 0), (0, dz), (.012, 0))], (0, h, zc))

    def z(u):
        return zc + slots*(u-AC_LEN/2)

    for s in (-1, 1):
        x = s*AC_HW
        D.strip(mm, AC, [(x, bottom, z0), (x, y(x), z0)],
                [(x, bottom, z1), (x, y(x), z1)], (0, bottom, zc))
        for row, count in enumerate((12, 11, 12)):
            for i in range(count):
                u = 2.072 + (i-(count-1)/2)*.093
                D.slot(mm, DARK, x+s*.002, y(x)-.036-row*.029, z(u), .068, .017)
        for row in range(7):
            for col in range(5):
                u = .88 + .022*(col-2)
                h = y(x)-.042-row*.019
                D.strip(mm, DARK, [(x+s*.002, h+d, z(u-.007)) for d in (-.006, .006)],
                        [(x+s*.002, h+d, z(u+.007)) for d in (-.006, .006)], (0, h, zc))
        for u in (.053, 1.073, 1.137, 2.655):
            for h in (bottom+.045, y(x)-.023):
                RN.cyl(mm, METAL, (x, h, z(u)), (x+s*.005, h, z(u)), .009, seg=6, caps=(False, True))
        u = 1.105
        D.strip(mm, METAL, [(x+s*.002, bottom, z(u+d)) for d in (-.005, .005)],
                [(x+s*.002, y(x), z(u+d)) for d in (-.005, .005)], (0, bottom, zc))
        # The cover turns down over the cheek. The side has a thin highlight
        # and a shadow line along this return on the close view of the coupled cabs.
        RN.box(mm, AC, *sorted((x, x+s*.009)), y(x)-.019, y(x)+.002, z0+.008, z1-.008)
        RN.box(mm, METAL, *sorted((x, x+s*.003)), y(x)-.025, y(x)-.019, z0+.008, z1-.008)
        # Four long slits on each half of the perforated panel. No flat bars
        # bridging the camber. Use the vertices of the barrel between the edges.
        for i in range(4):
            a = .185 + i*.118
            xx = D.subspan(xs, *sorted((s*a, s*(a+.056))))
            for lo, hi in ((1.24, 1.57), (1.595, 2.24), (2.265, 2.59)):
                D.ribbon(mm, DARK, y, xx, z(lo), z(hi), .002)
                # Raised inner edge, with a small turn at each end.
                u = s*a
                D.strip(mm, AC, [(u, y(u), z(t)) for t in (lo, hi)],
                        [(u+s*.007, y(u)+.005, z(t)) for t in (lo+.012, hi-.012)],
                        (0, bottom, zc))
        D.ribbon(mm, METAL, y, D.subspan(xs, *sorted((s*.35, s*.46))), z(.49), z(.56), .002)
        RN.box(mm, AC, *sorted((s*.36, s*.45)), y(.45)-.002, y(.36)+.006,
               *sorted((z(.512), z(.534))), skip=('-y',))
    for u in (.026, 1.105, AC_LEN-.026):
        D.ribbon(mm, METAL, y, xs, z(u-.006), z(u+.006), .002)
    return mm.tris


def cab_roof(part, z_face=9.80):
    """the cab roof: a "1"-shaped train-radio antenna and the signal-flare post"""
    mm = RN._Mesh(part)
    # Low equipment cover behind the third AC on 31603. The far end is chamfered.
    profile = [(-8.90, 3.665), (-8.71, 3.855), (-8.65, 3.865), (-6.52, 3.865), (-6.48, 3.665)]
    D.strip(mm, AC, [(-.42, y, z) for z, y in profile], [(.42, y, z) for z, y in profile],
            (0, 3.70, -7.7))
    for side in (-1, 1):
        mm.face([mm.v((side*.42, y, z)) for z, y in profile], AC, ref=(0, 3.7, -7.7))
        for z in (-8.56, -7.66, -6.77):
            RN.box(mm, METAL, *sorted((side*.417, side*.43)), 3.68, 3.745, z-.013, z+.013)
    z = z_face - 0.55
    x = -0.15
    y = roof_y(x)
    RN.box(mm, METAL, x - 0.07, x + 0.07, y - 0.01, y + 0.02, z - 0.10, z + 0.10)
    RN.box(mm, METAL, x - 0.025, x + 0.025, y + 0.02, y + 0.40, z - 0.03, z + 0.03)
    RN.box(mm, METAL, x - 0.025, x + 0.025, y + 0.34, y + 0.40, z - 0.03, z + 0.17)    # the flag of the "1"
    xp, zp = -0.45, z_face - 0.95
    yp = roof_y(xp)
    RN.lathe(mm, DARK, (xp, yp - 0.01, zp), (0, 1, 0),
             [(0.09, 0.0), (0.09, 0.02), (0.055, 0.02), (0.055, 0.24), (0.045, 0.26), (0.0, 0.27)], seg=14, cap0=False)
    return mm.tris


def roof(part, kind, nose=1):
    n = _tris(part)
    mm = RN._Mesh(part)
    D.edges(mm, kind, 'tb_roof', AC, METAL, DARK, 9.4, .012)
    if kind == 'cab':
        positions = ((5.06, -1), (.43, 1), (-4.86, 1))
    else:
        positions = ((4.85, -nose), (0, nose), (-4.85, nose))
    for zc, slots in positions:
        air_conditioner(part, zc, slots)
    if kind == 'cab':
        cab_roof(part)
    else:
        save = RN.P_SHAFT_Y, RN.P_LOWERED
        RN.P_SHAFT_Y = roof_y(0.0) + 0.215
        RN.P_LOWERED = 4.080
        try:
            for zc, knee in ((PANTO_Z, 1), (-PANTO_Z, -1)):
                RN.pantograph(part, zc, height=5.0, knee=knee)
                RN.pantograph_gear(part, zc, knee=knee, side=-1, z_end=knee * 9.75, z_mid=0.0)
        finally:
            RN.P_SHAFT_Y, RN.P_LOWERED = save
    return _tris(part) - n
