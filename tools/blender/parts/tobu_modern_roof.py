"""
Modern centralized roof equipment for Tobu 50000 / 80000 / 90000 series:
- Single centralized roof air-conditioning unit per car (replacing Tobu 30000's 1996 three semi-centralized units):
  * style='50000': flat low-profile stainless steel centralized AC (HRB504 / RPU-11028 style, Tobu57054-Side.jpg)
  * style='80000' / '90000': sculpted aerodynamic rounded-end silver-grey centralized AC shroud
- Single-arm pantograph on the M car (car1) via roof_n1000 helpers
- Cab roof train-radio antenna & signal flare post matched to real photographs.
Material prefix `tmr_` (uses roof_n1000 `rf_*` for pantograph).
"""
import math

import train_kit as K  # noqa: F401
import roof_n1000 as RN

AC = 'tmr_ac'
DARK = 'tmr_dark'
METAL = 'tmr_metal'

MATERIALS = [
    (AC, '#c2c5c8', 0.65, 0.38),
    (DARK, '#17181a', 0.0, 0.72),
    (METAL, '#4d5156', 0.6, 0.45),
]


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


def _central_ac_flat(mm, zc=0.0):
    """Photo-matched Tobu 50000 centralized stainless Hitachi AC unit (Tobu 51002 & Tobu57054-Side.jpg):
    4.6 m long curved-shoulder low-profile brushed-stainless casing with twin horizontal rows of fine side
    ventilation slits and recessed louvered top fan decks."""
    hw, half_l, top = 0.96, 2.32, 4.00
    yb = roof_y(hw) - 0.02
    ys = yb + 0.19
    rise = top - ys

    def section(z, sw=1.0, sh=1.0):
        pts = []
        w = hw * sw
        hs = yb + (ys - yb) * sh
        hr = rise * sh
        for k in range(9):
            t = -1.0 + 2.0 * k / 8
            x = t * w
            y = hs + hr * max(0.0, 1.0 - abs(t) ** 3.2) ** 0.5
            pts.append((x, y, z))
        pts.append((w, yb, z))
        pts.append((-w, yb, z))
        return pts

    stations = [
        (zc - half_l - 0.16, 0.88, 0.45),
        (zc - half_l + 0.04, 1.00, 1.00),
        (zc + half_l - 0.04, 1.00, 1.00),
        (zc + half_l + 0.16, 0.88, 0.45),
    ]
    rings = [section(z, sw, sh) for z, sw, sh in stations]
    for ra, rb in zip(rings[:-1], rings[1:]):
        n = len(ra)
        for i in range(n):
            j = (i + 1) % n
            mm.face([mm.v(ra[i]), mm.v(ra[j]), mm.v(rb[j]), mm.v(rb[i])], AC, ref=(0.0, yb + 0.04, 0.5 * (ra[0][2] + rb[0][2])))
    for r in (rings[0], rings[-1]):
        mm.face([mm.v(p) for p in r], METAL, ref=(0.0, yb + 0.08, zc))
    # Top twin louvered fan grilles
    for zg in (-1.05, 1.05):
        RN.box(mm, DARK, -0.62, 0.62, top - 0.012, top + 0.010, zc + zg - 0.68, zc + zg + 0.68)
        for k in range(7):
            zz = zc + zg - 0.56 + k * 0.186
            RN.box(mm, AC, -0.60, 0.60, top + 0.004, top + 0.014, zz - 0.016, zz + 0.016)
    # Fine horizontal side louvre ventilation panels (very visible in 51002.jpg & 57054-Side.jpg!)
    for sx in (-1, 1):
        xx0, xx1 = sorted((sx * (hw - 0.01), sx * (hw + 0.008)))
        for zg in (-1.45, -0.50, 0.50, 1.45):
            RN.box(mm, DARK, xx0, xx1, yb + 0.07, ys - 0.02, zc + zg - 0.34, zc + zg + 0.34)


def _central_ac_aero(mm, zc=0.0):
    """Tobu 80000 / 90000 sculpted rounded-end centralized AC shroud (Tobu Series90000-91003.jpg / 81505.jpg)."""
    hw, half_l, top = 0.98, 2.38, 4.06
    yb = roof_y(hw) - 0.02
    ys = yb + 0.24
    rise = top - ys

    def section(z, scale_w=1.0, scale_h=1.0):
        pts = []
        w = hw * scale_w
        h_s = yb + (ys - yb) * scale_h
        h_r = rise * scale_h
        for k in range(11):
            t = -1.0 + 2.0 * k / 10
            x = t * w
            y = h_s + h_r * max(0.0, 1.0 - abs(t) ** 2.2) ** 0.5
            pts.append((x, y, z))
        pts.append((w, yb, z))
        pts.append((-w, yb, z))
        return pts

    # Loft body with smoothly tapered aero ends
    stations = [
        (zc - half_l - 0.35, 0.76, 0.20),
        (zc - half_l - 0.12, 0.92, 0.65),
        (zc - half_l + 0.25, 1.00, 1.00),
        (zc + half_l - 0.25, 1.00, 1.00),
        (zc + half_l + 0.12, 0.92, 0.65),
        (zc + half_l + 0.35, 0.76, 0.20),
    ]
    rings = [section(z, sw, sh) for z, sw, sh in stations]
    for ra, rb in zip(rings[:-1], rings[1:]):
        n = len(ra)
        for i in range(n):
            j = (i + 1) % n
            vs = [mm.v(ra[i]), mm.v(ra[j]), mm.v(rb[j]), mm.v(rb[i])]
            mm.face(vs, AC, ref=(0.0, yb + 0.05, 0.5 * (ra[0][2] + rb[0][2])))
    # End caps
    for r, zref in ((rings[0], zc), (rings[-1], zc)):
        mm.face([mm.v(p) for p in r], AC, ref=(0.0, yb + 0.1, zref))
    # Top recessed fan grilles
    for zg in (-1.05, 1.05):
        RN.box(mm, DARK, -0.58, 0.58, top - 0.02, top + 0.008, zc + zg - 0.65, zc + zg + 0.65)
        for k in range(6):
            zz = zc + zg - 0.52 + k * 0.208
            RN.box(mm, AC, -0.56, 0.56, top + 0.002, top + 0.012, zz - 0.016, zz + 0.016)


def roof(part, kind, style='50000'):
    n0 = _tris(part)
    mm = RN._Mesh(part)
    if style == '50000':
        _central_ac_flat(mm, 0.0)
        # Small auxiliary ventilator box toward rear (visible in Tobu57054-Side.jpg)
        yb = roof_y(0.55)
        RN.box(mm, METAL, -0.45, 0.45, yb - 0.01, yb + 0.22, -5.20, -4.45)
        RN.box(mm, DARK, -0.46, 0.46, yb + 0.04, yb + 0.18, -5.12, -4.53)
    else:
        _central_ac_aero(mm, 0.0)

    if kind == 'cab':
        # Train radio antenna & signal flare post matching real photos
        if style == '90000':
            # Tobu 90000 (01.jpg / 02.jpg): centered white-grey cylindrical antenna + small dark mast + left white cap
            ya = roof_y(0.0)
            RN.cyl(mm, AC, (0.0, ya - 0.02, 8.20), (0.0, ya + 0.34, 8.20), 0.068, seg=14)
            RN.cyl(mm, AC, (-0.72, roof_y(0.72) - 0.02, 8.55), (-0.72, roof_y(0.72) + 0.22, 8.55), 0.055, seg=12)
            RN.cyl(mm, DARK, (0.35, roof_y(0.35) - 0.02, 7.65), (0.35, roof_y(0.35) + 0.28, 7.65), 0.032, seg=10)
        elif style == '80000':
            # Tobu 80000 (02.jpg / 03.jpg): sleek low-profile antenna pod + signal flare
            ya = roof_y(0.0)
            RN.cyl(mm, AC, (0.0, ya - 0.02, 8.15), (0.0, ya + 0.26, 8.15), 0.065, seg=14)
            RN.cyl(mm, DARK, (-0.52, roof_y(0.52) - 0.02, 7.80), (-0.52, roof_y(0.52) + 0.24, 7.80), 0.030, seg=10)
        else:
            # Tobu 50000 (03.jpg / 04.jpg): inverted-L radio antenna near center-right + cylindrical flare left
            ya = roof_y(0.10)
            RN.box(mm, AC, 0.02, 0.14, ya - 0.02, ya + 0.32, 8.35, 8.43)
            RN.box(mm, AC, 0.02, 0.14, ya + 0.25, ya + 0.32, 8.25, 8.48)
            RN.cyl(mm, DARK, (-0.55, roof_y(0.55) - 0.02, 7.90), (-0.55, roof_y(0.55) + 0.26, 7.90), 0.036, seg=10)
    else:
        # Middle M car: single-arm pantograph at rear end (-7.60, knee -1) + HV gear
        save = RN.P_SHAFT_Y, RN.P_LOWERED
        RN.P_SHAFT_Y = roof_y(0.0) + 0.215
        RN.P_LOWERED = 4.080
        try:
            RN.pantograph(part, -7.60, height=5.0, knee=-1)
            RN.pantograph_gear(part, -7.60, knee=-1, side=-1, z_end=-9.75, z_mid=0.0)
        finally:
            RN.P_SHAFT_Y, RN.P_LOWERED = save
    return _tris(part) - n0
