"""
Roof equipment of the JR East E235 series 0 (Yamanote Line): the AU737 air conditioner, the single-arm pantograph
of the モハE235 with its gear, the antennas on the cab car's roof. A part module for the Blender model (train_kit.Part,
the game's car frame, material prefix `er_`). The mesh helpers and the pantograph are roof_n1000's (Keikyu model),
used as they are; the pantograph is lowered by 0.10 m so it folds to the E235's 3,950 mm.

  air_conditioner(part, zc)          AU737 on the centre line at zc
  pantograph(part, zc, knee)         single arm (PS33H-like), raised to the contact wire, with its gear
  cab_roof_details(part)             antennas on a cab car (its cab at +z)
  add_materials(m)

Figures and where they come from:
- ja.wikipedia JR東日本E235系電車 (read 2026-11-03): height 3,620 mm (roof), 3,950 mm with the pantograph folded;
  pantograph PS33H single arm (some cars PS36A) on the モハE235 (formation table: 9号車 モハE235 ">"); air conditioner
  AU737 (50,000 kcal/h), one per car.
- Line-scan photo dllu 02 (Dllu, CC BY-SA 4.0): on the cab car's roof (z from the bogie midpoint) a thin mast at
  z ≈ 8.98 (0.06 wide, 0.27 tall), a T-shaped antenna at 8.69 (stem 0.10, a plate 0.39 across, a 0.12 × 0.24
  cylinder on top), a second T at 5.63 and a small dome at 2.01; the AC from z ≈ +1.26 to −2.85 with its top at
  3.90…3.95. Head-on photo (S5A-0043, CC BY 4.0): the mast at x ≈ −0.57, the T at x ≈ +0.28.
- "JR East mohaE235-2 20150419" (Rsa, CC BY-SA 3.0): the モハE235's AC off-centre along the car, the pantograph at
  the other end; the AC is a long silver-grey hood with rounded ends, a row of dark slots on its top, louvres along
  the sides' foot. Commons 3/4 views from above (Series-E235-20, E235系0番台): the hood's section is a low dome.
- Estimates: AC 4.1 × 2.2 m; the モハE235's AC at z +1.0 and the pantograph's main shaft at z −7.4 with the knee
  towards the car end; the pantograph's arms and head are the PT7117-A's of roof_n1000 (no PS33H drawing found).
"""
import math
import os
import sys

sys.dont_write_bytecode = True
try:
    import train_kit as K
except ImportError:
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
    import train_kit as K
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import roof_n1000 as RF  # noqa: E402
import roof_sheet as S  # noqa: E402

AC = 'er_ac'
GRILLE = 'er_grille'
ANT = 'er_antenna'

MATS = {
    AC: ('#b8b9b7', 0.55, 0.38),        # AC hood: silver-grey (stainless-like on the photos)
    GRILLE: ('#1c1d1f', 0.1, 0.7),      # slots, louvres
    ANT: ('#5c5f62', 0.4, 0.5),         # antennas
    'rf_metal': ('#8d9093', 0.5, 0.45),  # the pantograph: JR East's light grey (taken before roof_n1000 adds its own)
}

PANTO_DROP = 0.10       # roof_n1000's pantograph folds to 4.05; the E235's to 3.95
AC_LEN = 4.10
AC_HW = 1.10
AC_SIDE = 3.714          # the hood's vertical side ends here
AC_TOP = 3.93


def add_materials(m):
    for name, (col, met, rough) in MATS.items():
        if name not in m.mats:
            m.add(name, col, metallic=met, roughness=rough)
    RF.add_materials(m)


def _tris(part):
    return sum(len(f.verts) - 2 for f in part.bm.faces)


def _moved(part, build, dy=0.0):
    """run build(tmp_part) and copy its faces into part, raised by dy"""
    tmp = K.Part('tmp')
    build(tmp)
    vmap = {}
    for v in tmp.bm.verts:
        co = v.co.copy()
        co.z += dy
        vmap[v] = part.bm.verts.new(co)
    for f in tmp.bm.faces:
        nf = part.bm.faces.new([vmap[v] for v in f.verts])
        nf.material_index = part.slot(tmp.slots[f.material_index])
        nf.smooth = f.smooth
    tmp.bm.free()


# ---------------------------------------------------------------- air conditioner
def _arch(x):
    # Barrel roof with a tighter turn down to the side at the last fold.
    t = abs(x) / AC_HW
    return AC_TOP - (AC_TOP - AC_SIDE) * (.79 * t**2 + .21 * t**6)


def _screen(mm, xs, za, zb):
    """Condenser screen let into the top, behind raised longitudinals and cross ties."""
    for a, b in zip(xs, xs[1:]):
        for z in (za, zb):
            mm.face([mm.v((x, _arch(x) - d, z)) for x, d in
                     ((a, 0), (b, 0), (b, .032), (a, .032))], AC, ref=(a, 3.6, z + (.1 if z == zb else -.1)))
        mm.face([mm.v((x, _arch(x) - .032, z)) for x, z in
                 ((a, za), (b, za), (b, zb), (a, zb))], GRILLE, ref=(a, 3.4, za))
    for x in (xs[0], xs[-1]):
        mm.face([mm.v((x, _arch(x) - d, z)) for z, d in
                 ((za, 0), (zb, 0), (zb, .032), (za, .032))], AC,
                ref=(x + (.1 if x == xs[-1] else -.1), 3.6, za))
    for j in range(13):
        x = xs[0] + (xs[-1] - xs[0]) * (j + .5) / 13
        h = _arch(x)
        S.strip(mm, AC, [(x - .005, h - .020), (x - .005, h), (x + .005, h),
                         (x + .005, h - .020)], za, zb, (x, h - .01))
    for j in range(1, 7):
        z = za + (zb - za) * j / 7
        for a, b in zip(xs, xs[1:]):
            RF.beam(mm, AC, (a, _arch(a) - .013, z), (b, _arch(b) - .013, z), .012, .010, caps=False)


def air_conditioner(part, zc):
    mm = RF._Mesh(part)
    hz = AC_LEN / 2
    # Four recesses in the sheet. No top polygon underneath any grille.
    xs = [i * .08 for i in range(-13, 14)]
    xs = [-AC_HW] + xs + [AC_HW]
    zs = [-hz, -1.45, -.52, .52, 1.45, hz]
    for a, b in zip(zs, zs[1:]):
        grille = .52 <= abs((a + b) / 2) <= 1.45
        for x, xx in zip(xs, xs[1:]):
            if grille and .48 < abs((x + xx) / 2) < .96:
                continue
            mm.face([mm.v((u, _arch(u), zc + v)) for u, v in
                     ((x, a), (xx, a), (xx, b), (x, b))], AC, smooth=True, ref=(x, 3.4, zc))
        if grille:
            for s in (-1, 1):
                _screen(mm, sorted(s * x for x in xs if .48 <= x <= .96), zc + a, zc + b)

    for s in (-1, 1):
        # A dark reveal between the body seal and the vertical pressed end panel.
        ze = zc + s * hz
        for a, b in zip(xs, xs[1:]):
            for mat, lo, hi in ((GRILLE, RF.roof_profile_y, lambda x: RF.roof_profile_y(x) + .028),
                                (AC, lambda x: RF.roof_profile_y(x) + .028, _arch)):
                mm.face([mm.v((x, h(x), ze)) for x, h in
                         ((a, lo), (a, hi), (b, hi), (b, lo))], mat, ref=(0, 3.7, zc))
        S.end_beads(mm, AC, ze, s, [(3.695, .94), (3.765, .81), (3.835, .56)])
        for x in (-.91, -.33, .33, .91):
            RF.cyl(mm, AC, (x, 3.666, ze), (x, 3.666, ze + s * .009), .011, seg=6, caps=(False, True))
        for z in (s * 1.50, s * .47):
            S.band(mm, AC, 1.095, _arch, [(zc + z + d, h) for d, h in
                   ((-.014, -.002), (-.009, .006), (.009, .006), (.014, -.002))])
        x = s * AC_HW
        y = RF.roof_profile_y(x)
        RF.box(mm, AC, *sorted((x, x - s * .026)), y - .004, AC_SIDE, zc - hz, zc + hz,
               skip=('-y', '+y', '-z', '+z'))
        for i in range(4):
            start = zc - 1.88 + i * .98
            for k in range(7):
                z = start + k * .113
                mm.face([mm.v((x + s * .003, y + h, z + d)) for h, d in
                         ((.061, 0), (.061, .078), (.114, .078), (.114, 0))], GRILLE, ref=(0, y, zc))
                RF.box(mm, AC, *sorted((x, x + s * .018)), y + .107, y + .119, z - .006, z + .084)
        # Shoulder walkways, folded down to the skin at their exposed edges.
        S.strip(mm, AC, [(s * u, v) for u, v in
                ((1.116, 3.55), (1.116, 3.637), (1.288, 3.613), (1.324, 3.521))],
                zc - 2.26, zc + 2.26, (s * 1.22, 3.576), caps=True)
    return mm.tris


def roof_sheet(part, cab, zc, end, cab_join):
    """43260227044, rows 642 and 650. Broad ridges ~8–9 px apart vs a
    ~143 px hood nearer the camera at row 606. Pitch ~12 cm, height and
    fold width estimated. The two short plate fittings are not radio masts.
    """
    mm = RF._Mesh(part)
    left = -end + .12
    right = cab_join - .02 if cab else end - .12
    for i in range(-9, 10):
        x = .12 * i
        sec = [(x + d, RF.roof_profile_y(x + d) + h) for d, h in
               ((-.032, -.002), (-.019, .008), (.019, .008), (.032, -.002))]
        for a, b in ((left, zc - 2.05), (zc + 2.05, right)):
            S.strip(mm, 'e_roof', sec, a, b, (x, RF.roof_profile_y(x) - .004))
    for s in (-1, 1):
        S.gutter(mm, 'e_roof', s, 1.323, RF.roof_profile_y(1.323), left, right)
        if s > 0 and cab:
            continue
        # Each half follows its own car in bends. Stop at the coupler plane.
        for mat, folds in (
            ('e_roof', [(-.163, -.005), (-.147, .015), (-.063, .015), (-.040, -.007)]),
            ('e_bellows', [(-.055, -.04), (.008, -.026), (.056, -.031), (.111, -.051),
                           (.160, -.033), (.206, -.054), (.250, -.040)]),
        ):
            S.band(mm, mat, 1.322, RF.roof_profile_y, [(s * (end + d), h) for d, h in folds], steps=36)
    for x, z in ((.33, zc - 2.80), (-.34, zc - 4.19)):
        base = RF.roof_profile_y(x)
        RF.lathe(mm, GRILLE, (x, base, z), (0, 1, 0),
                 [(.110, -.004), (.110, .029), (.074, .035), (.074, .095), (.093, .103),
                  (.093, .121), (.0, .121)], seg=14, cap0=False)
        RF.box(mm, 'e_roof', x - .216, x + .216, base + .065, base + .081, z - .109, z + .109)
    return mm.tris


# ---------------------------------------------------------------- pantograph
def pantograph(part, zc, knee=-1, height=5.0):
    t0 = _tris(part)

    def build(p):
        RF.pantograph(p, zc, height=height + PANTO_DROP, knee=knee)
        RF.pantograph_gear(p, zc, knee=knee, side=-1, z_end=zc + knee * 2.3, z_mid=0.0)
    _moved(part, build, dy=-PANTO_DROP)
    return _tris(part) - t0


# ---------------------------------------------------------------- cab roof
def _flange(mm, x, z, r=0.07):
    y = RF.roof_profile_y(x) - 0.006
    RF.lathe(mm, ANT, (x, y, z), (0, 1, 0), [(r, 0.0), (r, 0.016), (r * 0.6, 0.022), (0.0, 0.022)], seg=14, cap0=False)
    return y + 0.022


def _t_antenna(mm, x, z, plate=0.195):
    y = _flange(mm, x, z, 0.08)
    prof = [(0.05, 0.0), (0.05, 0.09), (plate, 0.10), (plate, 0.115), (0.07, 0.125), (0.06, 0.13), (0.06, 0.33),
            (0.045, 0.355), (0.0, 0.365)]
    RF.lathe(mm, ANT, (x, y, z), (0, 1, 0), prof, seg=18, cap0=False)


def cab_roof_details(part):
    mm = RF._Mesh(part)
    # thin mast with a small insulator cap
    x, z = -0.57, 8.98
    y = _flange(mm, x, z, 0.05)
    RF.lathe(mm, ANT, (x, y, z), (0, 1, 0), [(0.026, 0.0), (0.026, 0.20), (0.04, 0.21), (0.04, 0.235), (0.02, 0.25),
                                             (0.02, 0.27), (0.0, 0.275)], seg=10, cap0=False)
    _t_antenna(mm, 0.28, 8.69)
    _t_antenna(mm, 0.0, 5.63, plate=0.17)
    # small dome (GPS / train radio)
    x, z = -0.30, 2.01
    y = RF.roof_profile_y(x) - 0.005
    RF.lathe(mm, ANT, (x, y, z), (0, 1, 0), [(0.09, 0.0)] + [(0.09 * math.cos(a), 0.10 * math.sin(a)) for a in
                                                          (0.3, 0.6, 0.9, 1.2, 1.45)] + [(0.0, 0.10)], seg=16, cap0=False)
    return mm.tris
