"""
Roof equipment of the Tobu 30000 series (Tojo Line sets): three air conditioners per car, the cab roof's train-radio
antenna, the pantographs of the M1 car (モハ32600) and their gear. A part module for the Blender
model (train_kit.Part, the game's car frame, material prefix `tr_`).

  add_materials(m), set_roof_profile(half)
  roof(part, kind, number)    kind 'cab' (Tc: antennas) or 'middle' (M1: two pantographs); -> triangles added
  air_conditioner(part, zc, slots)   slots = direction of the perforated end

Figures and sources:
- Three Toshiba units per car, 4,045 mm over the AC, 4,080 mm over a lowered pantograph
  (ja.wikipedia 東武30000系電車, as in the original model).
- Commons, Tobu-30000 Tojo-Line Musashi-Ranzan.jpg and Tobu-Series30000 join.jpg:
  three short independent barrels, two upright ends, three rows of staggered openings,
  a small field of holes, one grille panel and one access lid. See fitdata/tobu/measure.py.
  Initial length measured on 31603. Both sides of 31612, 32612 and 34412
  give the final length, stations and short end box (fitdata/tobu/stations.py).
  The additional overhead views of 31607 and 34415
  give a half-width of about .83 m, a continuous field of longitudinal ribs,
  punched fan covers and side banks. See fitdata/tobu/overhead.py.
- Pantograph: type not published on ja.wikipedia; the single-arm builder of roof_n1000 (Toyo Denki PT7117-A layout)
  is used with this roof's height (main shaft 0.215 m over the roof as there; lowered height 4.080).
- Cab roof: central train radio and an interruption of the ribs around its base
  on the overhead views of 31607 and 34407. See fitdata/tobu/ref/list.json.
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

AC_LEN = 2.74
AC_HW = .83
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


def _end_plate(mm, xs, y, zc, end):
    """Photo 51: paired reliefs in the lower fold and two tapered pressings."""
    sign = math.copysign(1, end-zc)
    xx = sorted(xs + [s*x for s in (-1, 1) for x in (.532, .596, .660)])
    lip = [(x, roof_y(x)+.025+.022*max(0, 1-abs(abs(x)-.596)/.064), end) for x in xx]
    D.strip(mm, AC, lip, [(x, y(x), end) for x in xx], (0, 3.75, zc))
    D.strip(mm, AC, lip, [(x, h, end-sign*.012) for x, h, _ in lip], (0, 4.0, end))
    for h, w in ((3.823, .703), (3.925, .392)):
        lines = [[(s*w, h+a, end+sign*d) for a, d in ((-.012, 0), (0, .008), (.012, 0))]
                 for s in (-1, 1)]
        D.strip(mm, AC, *lines, (0, h, zc))
        for s, line in zip((-1, 1), lines):
            tip = (s*(w+.014), h, end)
            for a, b in zip(line, line[1:]):
                mm.face([mm.v(p) for p in (a, b, tip)], AC, ref=(0, h, zc))
    for x, h in ((-.485, 3.731), (.485, 3.731), (-.49, y(.49)-.014),
                 (.49, y(.49)-.014), (0, y(0)-.014)):
        RN.cyl(mm, AC, (x, h, end-sign*.001), (x, h, end+sign*.010), .009, seg=6,
               caps=(False, True))


def air_conditioner(part, zc, slots):
    mm = RN._Mesh(part)
    xs, y = D.barrel(AC_HW, AC_TOP-.006, .158)
    z0, z1 = zc-AC_LEN/2, zc+AC_LEN/2
    bottom = roof_y(AC_HW) + .025
    # The shadow line is an inset plinth. End sheets follow the car roof at their foot.
    D.shell(mm, METAL, lambda x: roof_y(x)+.046, xs[1:-1], z0+.035, z1-.035, roof_y(AC_HW)-.01)
    # One grille panel and one sealed access lid. Form the fan well in the skin.
    # Opposing units in 30000note-51. See fitdata/tobu/openings.py.
    seam = 1.215
    fan_z = zc + slots*.790
    mid = xs[6:-6]
    joint = zc+slots*(seam-AC_LEN/2)
    D.punched_panel(mm, AC, y, mid, fan_z, .380, z0, joint, z1)
    D.fan(mm, (AC, METAL, DARK), y, xs, fan_z, .380, '30000')
    for end in (z0, z1):
        _end_plate(mm, xs, y, zc, end)

    def z(u):
        return zc + slots*(u-AC_LEN/2)

    for s in (-1, 1):
        x = s*AC_HW
        for a, b in ((z0, joint), (joint, z1)):
            D.strip(mm, AC, [(x, bottom, a), (x, y(x), a)],
                    [(x, bottom, b), (x, y(x), b)], (0, bottom, zc))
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
        for u in (.053, seam-.032, seam+.032, 2.655):
            for h in (bottom+.045, y(x)-.023):
                RN.cyl(mm, METAL, (x, h, z(u)), (x+s*.005, h, z(u)), .009, seg=6, caps=(False, True))
        u = seam
        D.strip(mm, METAL, [(x+s*.002, bottom, z(u+d)) for d in (-.005, .005)],
                [(x+s*.002, y(x), z(u+d)) for d in (-.005, .005)], (0, bottom, zc))
        # The cover turns down over the cheek. The side has a thin highlight
        # and a shadow line along this return on the close view of the coupled cabs.
        RN.box(mm, AC, *sorted((x, x+s*.009)), y(x)-.019, y(x)+.002, z0+.008, z1-.008)
        RN.box(mm, METAL, *sorted((x, x+s*.003)), y(x)-.025, y(x)-.019, z0+.008, z1-.008)
        # Photo 51: eighteen rows in three groups of six. On the two
        # outboard columns, rows 1-4 and 14-17 open into longer cut-outs.
        columns = []
        for i in range(4):
            a = .446+i*.060
            sections = [(j, j+1) for j in range(18)] if i < 2 else (
                [(0, 4)] + [(j, j+1) for j in range(4, 13)] + [(13, 17), (17, 18)])
            rows = [(1.514+j*.064+(j//6)*.008, 1.560+(k-1)*.064+((k-1)//6)*.008)
                    for j, k in sections]
            columns.append((a, a+.045, rows))
        D.perforated(mm, (AC, METAL, DARK), y, xs[-7:], s, columns, seam, AC_LEN, z, .017,
                     [AC_LEN/2+.790+u for u in (-mid[-1], mid[-1])])
        # The two handles sit below the lid. Each bar bridges a narrow
        # recess towards its inboard edge. Keep the space below the bar open.
        D.perforated(mm, (AC, AC, METAL), y, xs[-7:], s,
                     [(.530, .656, [(.581, .709)])], 0, seam, z, .028)
        a, h = s*.568, y(.568)-.008
        RN.beam(mm, AC, (a, h, z(.578)), (a, h, z(.712)), .009, .010, caps=False)
        # Upstand by the service flange. Three fasteners along each housing.
        D.longitudinal_joint(mm, AC, y, xs, s*.7215, z0+.04, z1-.04)
        for a in (.2, seam, 2.51):
            RN.cyl(mm, AC, (s*.739, y(.739), z(a)), (s*.739, y(.739)+.012, z(a)), .011,
                   seg=6, caps=(False, True))
    # Three heads on the closed side of the centre joint and on the
    # outside of both end joints. Keep them normal to the curved lid.
    # Spacing from 31607 (punches.py), 18 mm diameter estimated.
    for u, side in ((.048, -1), (seam, -1), (AC_LEN-.048, 1)):
        D.cover_joint(mm, AC, y, xs, z(u), '30000')
        at = z(u+side*.023)
        for x in (-.486, 0., .486):
            slope = (y(x+.010)-y(x-.010))/.020
            RN.cyl(mm, AC, (x+slope*.008, y(x)-.002, at), (x, y(x)+.006, at),
                   .009, r2=.007, seg=8, caps=(False, True))
    return mm.tris


def _ribs(mm, kind, positions, short_box):
    """Rib pitch estimated from 31607 and 34415. End the flutes at the
    hoods, radio base and HV beds. The outboard runs continue alongside them.
    """
    cut = [(zc-AC_LEN/2+.016, zc+AC_LEN/2-.016) for zc, _ in positions]
    for j in range(-13, 14):
        x = .078*j
        spans = [(-9.61, 9.34 if kind == 'cab' else 9.61)]
        stops = []
        if abs(x) < AC_HW:
            stops.extend(cut)
        if kind == 'cab':
            if short_box and abs(x) < .43:
                stops.append((-8.82, -7.33))
            if abs(j) <= 5:
                stops.append((8.54, 9.5))
        elif abs(x) < .84:
            stops.extend([(-8.95, -6.22), (6.22, 8.95)])
        for a, b in stops:
            spans = [(u, v) for left, right in spans
                     for u, v in ((left, min(a, right)), (max(b, left), right)) if v-u > .075]
        for a, b in spans:
            # Rounded press-out at both ends. The feet enter the base skin.
            line = [(x+dx, roof_y(x+dx)+h) for dx, h in (
                (-.026, -.002), (-.012, .016), (.012, .016), (.026, -.002))]
            D.strip(mm, 'tb_roof', [(u, h, a) for u, h in line],
                    [(u, h, b) for u, h in line], (x, roof_y(x), (a+b)/2))
            for z, d in ((a, -.024), (b, .024)):
                D.strip(mm, 'tb_roof', [(u, h, z) for u, h in line],
                        [(u, roof_y(u)-.002, z+d) for u, _ in line], (x, 3.5, (a+b)/2))


def _short_box(part):
    mm = RN._Mesh(part)
    # 31612: 1.44 m at the foot. 31603 has the long box, 34412 none.
    profile = [(-8.80, 3.665), (-8.68, 3.855), (-8.64, 3.865),
               (-7.52, 3.865), (-7.48, 3.855), (-7.36, 3.665)]
    D.strip(mm, AC, [(-.42, y, z) for z, y in profile], [(.42, y, z) for z, y in profile],
            (0, 3.70, -8.08))
    for side in (-1, 1):
        mm.face([mm.v((side*.42, y, z)) for z, y in profile], AC, ref=(0, 3.7, -8.08))
        for z in (-8.64, -8.08, -7.52):
            RN.box(mm, METAL, *sorted((side*.417, side*.43)), 3.68, 3.745, z-.013, z+.013)


def roof(part, kind, number):
    n = _tris(part)
    mm = RN._Mesh(part)
    D.edges(mm, kind, 'tb_roof', AC, METAL, DARK, 9.4, .012)
    # Measured in each cab's own frame. The middle car has the same
    # off-centre unit and fan directions as 31612, even between two pantographs.
    positions = ((4.945, -1), (.295, 1), (-4.95, 1))
    D.end_flashing(mm, 'tb_roof', kind, .066)
    D.shoulder(mm, kind, 'tb_roof', AC, METAL, 1.258, 9.4, full_brow=False)
    _ribs(mm, kind, positions, number == '31612')
    for zc, slots in positions:
        air_conditioner(part, zc, slots)
    if kind == 'cab':
        D.radio(mm, AC, METAL, 9.195)
        if number == '31612':
            _short_box(part)
    else:
        save = RN.P_SHAFT_Y, RN.P_LOWERED
        RN.P_SHAFT_Y = roof_y(0.0) + 0.215
        RN.P_LOWERED = 4.080
        try:
            for zc, knee in ((PANTO_Z, 1), (-PANTO_Z, -1)):
                RN.pantograph(part, zc, height=5.0, knee=knee, seated=True)
                # The standard box would be inside the outer AC. Leave the
                # existing conduit free on its outboard side. Station estimated.
                RN.pantograph_gear(part, zc, knee=knee, side=-1, z_end=knee * 9.75,
                                   junction=(-1.36, .45), seated=True)
        finally:
            RN.P_SHAFT_Y, RN.P_LOWERED = save
    return _tris(part) - n
