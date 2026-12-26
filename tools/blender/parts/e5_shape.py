"""
JR East E5 series (Hayabusa): the body's shape as numbers, shared by the shell, its painted textures and the parts that
sit on it. Pure numpy, no Blender.

Frame: the game's car frame of train_kit (metres; +x = the car's left, +y up from the rail top, +z forward). A cab
car has its nose at +z; `d` is the distance back from the nose tip (d = NOSE_TIP − z).

Figures (ja.wikipedia 新幹線E5系・H5系電車, read 2026-11-03):
- car length 26,500 mm (end cars, nose tip to the coupler face) and 25,000 mm (middle cars); body width 3,350 mm;
  height 3,650 mm (4,490 mm on a pantograph car); floor 1,300 mm; wheel ∅ 860 mm; nose "about 15 m"
  ("ダブルカスプ" double cusp, after the E954's "アローライン"); sides lean in above the waist (車体傾斜, 内傾).
- Bogie centres 17,500 mm, wheelbase 2,500 mm: the Shinkansen standard (not given for the E5 on the page: estimate).
  Body 24.5 m over the gangway faces (25.0 m over the couplers): the Shinkansen standard (estimate).
Reconstruction (fitdata/e5/observations.json, bundle.json; indices into ref/list.json):
- 7 trains, 1 exhibition replica (06, for plan only). Joint fit of 8 pinhole cameras and
  mirrored points with soft dimensional priors. Cover shoulder x≈1.015 y≈1.16 at d≈0.59,
  top y≈1.71 at d≈0.62, straight lower joint to x≈0.49 at y≈0.51. The joint is close
  to planar. Tip y≈1.13. Belt ends near d≈4.6. Outside lamps x≈0.23 y≈2.84 d≈7.55;
  wiper feet x≈0.53 y≈2.29 d≈5.83. All fitted quantities are estimates.
- Width above the snow blade from 02,03,04,09; height profile 00,08,10. The long
  white lip turns IN below the cusp. Slot widths, radii, interpolating sections,
  underside, and small relief are our own estimates. See compare.py for residuals.
- 15 m nose: JR East Technical Review 31, www.jreast.co.jp/development/tech/pdf_31/Tech-31-11-12.pdf.
"""
import math

import numpy as np

# ---------------------------------------------------------------- the car
HW = 1.675              # half the body width (3,350 mm)
ROOF = 3.65             # roof at the centre line
FLOOR = 1.30
BOGIE_Z = 8.75          # bogie centres ±8.75 (17.5 m)
WHEELBASE = 2.5
WHEEL_R = 0.43
END = 12.25             # gangway faces (body 24.5 m); couplers at ±12.5
COUPLER = 12.5
NOSE_TIP = 14.0         # cab car: nose tip (26.5 m from the rear coupler face at −12.5)
NOSE_LEN = 14.6         # full section from d = 14.6 (z = −0.6) back

# the body section (also the nose's sections at d ≥ NOSE_LEN)
BODY = dict(ybc=1.00, yb=0.30, xo=HW, fl=0.0, rbx=0.22, rby=0.75, ym=1.65, c=0.0, hc=0.12, xe=1.595, ye=3.20, yt=ROOF,
            nr=2.4)

# ---------------------------------------------------------------- the nose: parameters along d
# d: distance from the tip. Columns: the section's parameters (see `half_section`); fl = the lower cheek's flare (its
# foot is inset by −fl from xo, the width at the crease; head-on photos: the white "wings" low on the nose).
_KEYS = ('ybc', 'yb', 'xo', 'fl', 'rbx', 'rby', 'ym', 'c', 'hc', 'xe', 'ye', 'yt', 'nr')
_NOSE = [
    # d       ybc   yb    xo      fl     rbx   rby   ym     c      hc     xe     ye    yt    nr
    ( 0.00,  1.13, 1.13, 0.000,  0.000, 0.00, 0.00, 1.130, 0.000, 0.000, 0.000, 1.13, 1.13, 2.00),
    ( 0.60,  0.51, 0.51, 1.015,  0.000, 0.54, 0.56, 1.120, 0.000, 0.035, 1.014, 1.17, 1.70, 1.80),
    ( 0.78,  0.40, 0.40, 1.084,  0.000, 0.57, 0.63, 1.108, 0.000, 0.036, 1.081, 1.18, 1.74, 1.86),
    ( 1.03,  0.29, 0.29, 1.145, -0.015, 0.54, 0.65, 1.105, 0.014, 0.045, 1.122, 1.20, 1.78, 1.95),
    ( 1.40,  0.27, 0.27, 1.206, -0.059, 0.42, 0.51, 1.095, 0.047, 0.054, 1.154, 1.23, 1.825,2.05),
    ( 1.85,  0.27, 0.27, 1.300, -0.096, 0.27, 0.36, 1.110, 0.096, 0.062, 1.174, 1.27, 1.87, 2.14),
    ( 2.30,  0.27, 0.27, 1.478, -0.149, 0.14, 0.20, 1.135, 0.254, 0.087, 1.186, 1.32, 1.91, 2.20),
    ( 2.72,  0.27, 0.27, 1.605, -0.154, 0.11, 0.17, 1.143, 0.378, 0.123, 1.203, 1.37, 1.945,2.27),
    ( 3.20,  1.00, 0.18, 1.664, -0.152, 0.10, 0.21, 1.133, 0.451, 0.153, 1.205, 1.42, 1.98, 2.33),
    ( 3.85,  1.00, 0.14, 1.670, -0.128, 0.10, 0.21, 1.095, 0.446, 0.182, 1.201, 1.48, 2.025,2.38),
    ( 4.75,  1.00, 0.12, 1.658, -0.093, 0.09, 0.20, 1.084, 0.428, 0.225, 1.215, 1.53, 2.09, 2.45),
    ( 5.75,  1.00, 0.12, 1.644, -0.065, 0.09, 0.18, 1.077, 0.401, 0.267, 1.233, 1.60, 2.18, 2.49),
    ( 7.00,  1.00, 0.12, 1.638, -0.049, 0.10, 0.18, 1.063, 0.364, 0.305, 1.260, 1.74, 2.30, 2.52),
    ( 8.00,  1.00, 0.12, 1.642, -0.045, 0.11, 0.21, 1.055, 0.333, 0.329, 1.302, 1.88, 2.39, 2.56),
    ( 9.00,  1.00, 0.12, 1.654, -0.042, 0.13, 0.27, 1.057, 0.292, 0.338, 1.359, 2.03, 2.49, 2.58),
    (10.00,  1.00, 0.12, 1.668, -0.036, 0.16, 0.36, 1.086, 0.232, 0.321, 1.432, 2.23, 2.69, 2.57),
    (11.00,  1.00, 0.13, 1.675, -0.026, 0.19, 0.46, 1.168, 0.148, 0.269, 1.545, 2.48, 2.95, 2.53),
    (12.00,  1.00, 0.15, 1.675, -0.012, 0.21, 0.57, 1.348, 0.066, 0.188, 1.584, 2.76, 3.24, 2.48),
    (13.00,  1.00, 0.22, 1.675,  0.000, 0.22, 0.69, 1.562, 0.013, 0.135, 1.589, 3.03, 3.50, 2.43),
    (13.80,  1.00, 0.29, 1.675,  0.000, 0.22, 0.74, 1.647, 0.000, 0.120, 1.595, 3.18, 3.63, 2.40),
    (14.60,  1.00, 0.30, 1.675,  0.000, 0.22, 0.75, 1.650, 0.000, 0.120, 1.595, 3.20, 3.65, 2.40),
]


def _pchip_table(xs, ys):
    xs = np.asarray(xs, float)
    ys = np.asarray(ys, float)
    h = np.diff(xs)
    dlt = np.diff(ys) / h
    m = np.zeros_like(ys)
    for i in range(1, len(ys) - 1):
        if dlt[i - 1] * dlt[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / dlt[i - 1] + w2 / dlt[i])
    m[0], m[-1] = dlt[0], dlt[-1]

    def f(x):
        x = np.clip(np.asarray(x, float), xs[0], xs[-1])
        i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
        t = (x - xs[i]) / h[i]
        h00, h10, h01, h11 = 2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2
        return h00 * ys[i] + h10 * h[i] * m[i] + h01 * ys[i + 1] + h11 * h[i] * m[i + 1]
    return f


pchip = _pchip_table
_ND = [r[0] for r in _NOSE]
_NF = {k: _pchip_table(_ND, [r[i + 1] for r in _NOSE]) for i, k in enumerate(_KEYS)}

# The table's curves faired: pchip is only C1, so its curvature jumps at every row and the nose's highlights rippled.
# Each curve (but the bottom's step into the bogie well) is smoothed with a Gaussian whose width grows with d (tight at
# the tip, ±0.36 m over the long nose), on a 1 cm grid.
_FD = np.linspace(0.0, NOSE_LEN, 1461)


def _faired(f):
    v = f(_FD)
    sig = np.clip(0.10 * (_FD - 0.57), 0.007, 0.36)
    w = np.exp(-0.5 * ((_FD[None, :] - _FD[:, None]) / sig[:, None]) ** 2)
    # mirror about the ends so the smoothing does not pull the end values
    w2 = np.exp(-0.5 * ((-_FD[None, :] - _FD[:, None]) / sig[:, None]) ** 2)
    w3 = np.exp(-0.5 * ((2 * NOSE_LEN - _FD[None, :] - _FD[:, None]) / sig[:, None]) ** 2)
    vr = 2 * v[0] - v              # odd reflection at d = 0 keeps the slope
    ve = np.full_like(v, v[-1])
    out = (w @ v + w2 @ vr + w3 @ ve) / (w.sum(1) + w2.sum(1) + w3.sum(1))
    return out + (v[-1] - out[-1]) * (_FD / NOSE_LEN)**24


_NG = {k: (_FD, (_faired(f) if k != 'ybc' else f(_FD))) for k, f in _NF.items()}


def nose_params(d):
    """the section's parameters at distance d from the tip (the body's beyond the nose)"""
    if d >= NOSE_LEN:
        return dict(BODY)
    if d <= 0.0:
        return {k: float(_NF[k](0.0)) for k in _KEYS}
    p = {k: float(np.interp(d, g, v)) for k, (g, v) in _NG.items()}
    for k in ('c', 'hc'):
        p[k] = max(p[k], 0.0)
    return p


# ---------------------------------------------------------------- the half section
# point counts per segment (fixed, so every section has the same topology)
U_SIDE = (0.12, 0.30, 0.50, 0.70, 0.88, 0.974, 1.0)      # upper side: 1.65 → 3.20 on the body (3.16 = door top)
L_SIDE = (0.06, 0.16, 0.4167, 0.62, 0.81, 1.0)          # lower side: 1.05 → 1.65 on the body (0.4167: 1.30 = door sill)
L_SILL = 2                                                # index of the sill's point in L_SIDE
N_CORNER = 8
N_CUSP = 9
N_ROOF = 36
SKIRT_T = 0.04          # the skirt's thickness (inner face)
SEGMENTS = ('bottom', 'bottom', 'bottom', 'inner', 'inner', 'skirt') + ('corner',) * N_CORNER + ('lside',) * len(L_SIDE) \
    + ('cusp',) * N_CUSP + ('uside',) * len(U_SIDE) + ('roof',) * N_ROOF
HALF_N = len(SEGMENTS)


def half_section(p):
    """[(x, y)] from the bottom centre (x = 0) round the left side (+x) to the roof's centre line; HALF_N points"""
    ybc, yb, xo, rbx, rby = p['ybc'], p['yb'], p['xo'], p['rbx'], p['rby']
    ym, c, hc, xe, ye, yt, nr = p['ym'], p['c'], p['hc'], p['xe'], p['ye'], p['yt'], p['nr']
    xf = min(xo + p.get('fl', 0.0), HW)  # the cheek's foot (inset below the crease)
    xk = xf - rbx                       # where the bottom corner starts
    xi = max(min(xk - SKIRT_T, xo - 0.08), 0.0)   # (inside the crease: the lip may stand out far beyond it)
    if p.get('jaw'):
        # the cab's jaw ahead of the bogie well: one gently convex underside out to the corner (no skirt step)
        pts = [(xk * f, yb - 0.003 * (1 - f * f) * min(1, xk * 4)) for f in (0.0, 0.26, 0.5, 0.7, 0.86)]
    else:
        pts = [(0.0, ybc), (xi * 0.5, ybc), (xi, ybc)]
        pts += [(xi, ybc + (yb - ybc) * 0.5), (xi, yb)]
    pts += [(xk, yb)]
    for k in range(1, N_CORNER + 1):
        a = (math.pi / 2) * k / N_CORNER
        pts.append((xk + rbx * math.sin(a), yb + rby * (1 - math.cos(a))))
    y0 = yb + rby
    for f in L_SIDE:
        # At the top of the grey skirt the rising cheek rolls over into a sharp lip.
        g = f * (1.3 - .3 * f)
        pts.append((xf + (xo - xf) * g, y0 + (ym - y0) * f))
    xu = xo - c
    for k in range(1, N_CUSP + 1):
        t = k / N_CUSP
        s = t * t * (3 - 2 * t)
        # Blend from the tight nose radius to the nearly vertical body.
        v = t + min(1, c / .2) * .39 * t * (1-t) * (1-2*t)
        pts.append((xo - c * s, ym + hc * v))
    y1 = ym + hc
    for f in U_SIDE:
        pts.append((xu + (xe - xu) * f, y1 + (ye - y1) * f))
    b = yt - ye
    for k in range(1, N_ROOF + 1):
        th = (math.pi / 2) * (k / N_ROOF) ** 0.85
        cx = math.cos(th)
        sy = math.sin(th)
        x = xe * (abs(cx) ** (2.0 / nr)) if k < N_ROOF else 0.0
        y = ye + b * (abs(sy) ** (2.0 / nr))
        pts.append((x, y))
    return pts


# ---------------------------------------------------------------- the canopy bubble and the relief of the nose's top
# Central bonnet and canopy. The forelight sweeps back from the wiper trough;
# aft of the lamps the canopy melts into the crown of the car.
BUB_D = (5.27, 12.35)
_BH = _pchip_table([5.27, 5.51, 5.85, 6.35, 6.95, 7.58, 8.12, 8.55, 9.25, 10.1, 11.0, 11.8, 12.35],
                   [0, .054, .188, .333, .455, .55, .625, .652, .58, .426, .195, .045, 0])
_BW = _pchip_table([5.35, 5.9, 6.8, 8.0, 9.25, 11.8, 12.35], [.91, .99, 1.02, 1.035, 1.025, .95, .92])
BUB_P = 2.65
BUB_SWEEP = .47
# the valleys beside the bubble: depth and position along d; the moat ahead of the foot
_VD = _pchip_table([1.55, 2.63, 3.96, 5.55, 7.49, 9.90, 11.37, 12.53, 13.20],
                   [0.0, 0.03, 0.06, 0.075, 0.08, 0.07, 0.04, 0.012, 0.0])
_VX = _pchip_table([1.55, 2.63, 3.96, 5.55, 6.76, 8.19, 11.37, 13.20], [0.45, 0.58, 0.70, 0.82, 0.95, 1.00, 1.00, 1.05])
VAL_W = 0.22
RIDGE = (0.48, 0.34, 0.14)      # the shoulders' ridge outboard of each valley: height (× the valley's depth), offset, width
MOAT = (0.033, 5.32, 0.29)      # depth, centre d, half width (Gaussian)
RELIEF_D = (1.55, 13.2)


def _smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def bubble_height_a(d):
    """the bubble's lift on the centre line at distance d"""
    d = np.asarray(d, float)
    return np.where((d > BUB_D[0]) & (d < BUB_D[1]), _BH(np.clip(d, *BUB_D)), 0.0)


def bubble_a(x, d):
    """how much the canopy bubble lifts the nose's top surface at (x, d)"""
    x = np.abs(np.asarray(x, float))
    d = np.asarray(d, float)
    w = _BW(np.clip(d, *BUB_D))
    u = np.clip(x / w, 0.0, 1.0)
    h = bubble_height_a(d - BUB_SWEEP * u * u)
    return h * np.cos(0.5 * math.pi * u ** BUB_P) ** 2


def bubble_halfwidth_a(d):
    return _BW(np.clip(np.asarray(d, float), *BUB_D))


def relief_a(x, d):
    """the top surface's relief at (x, d): the bubble, less the valleys and the moat"""
    x = np.abs(np.asarray(x, float))
    d = np.asarray(d, float)
    dc = np.clip(d, *RELIEF_D)
    inside = (d > RELIEF_D[0]) & (d < RELIEF_D[1])
    vd = np.where(inside, _VD(dc), 0.0)
    v = vd * np.exp(-((x - _VX(dc)) / VAL_W) ** 2)
    ridge = RIDGE[0] * vd * np.exp(-((x - _VX(dc) - RIDGE[1]) / RIDGE[2]) ** 2)
    m = MOAT[0] * np.exp(-((d - MOAT[1]) / MOAT[2]) ** 2) * (1.0 - _smooth(0.75, 1.05, x))
    return bubble_a(x, d) + ridge - np.sqrt(v * v + m * m)


def relief(x, d):
    return float(relief_a(x, d))


# ---------------------------------------------------------------- livery lines
STRIPE = (1.90, 2.08)           # pink stripe on the body (white below, green above)
STRIPE_D = (4.60, 8.45)           # down the nose the stripe tapers out between these distances from the tip
CAP_D = 0.60                    # the coupler cover's seam: its rear edge on the nose's top and flanks
# The belt comes to a long point on the upper cusp. The cover itself has only
# the green/white break (the slight rise at each side is permitted by the fit).
_BOUND = _pchip_table([0, .6, 1.25, 2.25, 3.45, 4.1, 4.60, 5.5, 7.25, 8.9, 10.5, 12.5, 14.6, 30],
                      [1.13, 1.15, 1.17, 1.22, 1.30, 1.37, 1.52, 1.60, 1.67, 1.735, 1.797, 1.854, 1.90, 1.90])


def green_line(d):
    """the white's top edge (green above, or the pink stripe where it runs) at distance d from the tip"""
    return float(_BOUND(d))


def stripe_width(d):
    """the pink stripe's width above the green line: full on the body, tapering out down the nose"""
    full = STRIPE[1] - STRIPE[0]
    if d >= STRIPE_D[1]:
        return full
    if d <= STRIPE_D[0]:
        return 0.0
    t = (d - STRIPE_D[0]) / (STRIPE_D[1] - STRIPE_D[0])
    return full * (t * t * (3 - 2 * t)) ** 0.38


# ---------------------------------------------------------------- array versions (painting)

def green_line_a(d):
    return _BOUND(np.asarray(d, float))


def stripe_width_a(d):
    d = np.asarray(d, float)
    full = STRIPE[1] - STRIPE[0]
    t = np.clip((d - STRIPE_D[0]) / (STRIPE_D[1] - STRIPE_D[0]), 0, 1)
    return full * (t * t * (3 - 2 * t)) ** 0.38


def slot(d):
    return float(_smooth(1.65, 2.72, d) * _smooth(3.72, 3.01, d))


def params_at(d, cab):
    """section parameters at distance d from the tip (a middle car is all body)"""
    p = nose_params(d) if cab else dict(BODY)
    p['hc'] = max(p['hc'], .0002)
    if cab and 1.65 < d < 3.72:
        # The inner sill must stay inside the rolled opening. Otherwise the
        # triangles double back on the underside for about a metre.
        p['rbx'] += .112 * slot(d)
    lift = p['yb'] + 0.25 * max(p['rby'], 0.05)
    if cab and d < 2.8:
        # ahead of the bogie well the jaw's underside is one gently convex surface (no channel up the middle)
        p['ybc'] = p['yb'] - 0.012
        p['jaw'] = True
    else:
        # (the bogie well's ceiling stays below the crease: with the tight lip its inner wall stands far out)
        p['ybc'] = min(max(p['ybc'], lift), p['ym'] - 0.04)
    return p


def _cover(d):
    """Two arcs share a vertical tangent at the paint break. There is no flat
    wall between them. The nearly straight bottom of the joint rounds out
    towards the pole, where all three dimensions follow one ellipsoid."""
    u = d / CAP_D
    scale = math.sqrt(u * (1.35 - .35*u))
    # The first samples round the lower corner. Retain enough near the
    # waist to meet the two cusps behind the joint without winding the UVs.
    rim = SEGMENTS.index('cusp')
    lower = np.interp(np.arange(rim), [0,5,13,rim-1], [0, .32, .89, 1.])
    upper = np.interp(np.arange(rim, HALF_N), [rim-1, SEGMENTS.index('roof')-1, HALF_N-1],
                      [0, .09, 1.])
    a = np.concatenate((lower-1, upper))*math.pi/2
    x = 1.015*np.cos(a)
    y = np.where(a < 0, .62, .57)*np.sin(a)
    # Flatten only the last few centimetres of the outline at the bottom.
    # The sides of the real cover slope up to a shallow arch at the top.
    y *= 1 + .50*u*np.minimum(0, np.sin(a))**2*np.cos(a)**2
    x *= 1 - .085*np.maximum(0,np.sin(a))**2 * u
    x[0] = x[-1] = 0
    return list(zip(x*scale, 1.13+y*scale))


def section_points(d, cab):
    """half section [(x, y)] at distance d from the nose tip, the top's relief (canopy bubble, valleys) added"""
    p = params_at(d, cab)
    if cab and d <= CAP_D:
        pts = _cover(d)
    else:
        pts = half_section(p)
        if cab and d < .93:
            # The outside of the fixed rim follows the removable panel.
            t = float(_smooth(CAP_D, .93, d))
            rim = np.array(_cover(CAP_D))
            steps = (np.array(pts) - half_section(params_at(CAP_D, True)))
            pts = (t*np.array(pts) + (1-t)*(rim+steps)).tolist()
    if cab and RELIEF_D[0] < d < RELIEF_D[1]:
        j_up = SEGMENTS.index('uside')
        xs = np.array([x for x, _ in pts[j_up:]])
        r = relief_a(xs, np.full_like(xs, d))
        # Fade the valleys tangentially into the root of each cusp.
        r[:len(U_SIDE)] *= _smooth(0, 1, np.array(U_SIDE))
        pts = pts[:j_up] + [(x, y + float(dy)) for (x, y), dy in zip(pts[j_up:], r)]
    if cab and 1.65 < d < 3.72:
        # White return and the shallow opening above the ends of the pilot.
        # Re-entrant section runs from one lip over the dark recess to the other.
        w = slot(d)
        j0 = SEGMENTS.index('corner')
        xf, yb = pts[j0+N_CORNER-1][0], p['yb']
        for j, (dx, dy) in enumerate(((.155,.00), (.090,.012), (.068,.026), (.085,.047),
                                      (.208,.084), (.213,.195), (.060,.222), (.018,.247))):
            x, y = pts[j0+j]
            pts[j0+j] = x+w*(xf-dx-x), y+w*(yb+dy-y)
        # Retain the rollover into the cheek even at the shallowest corner.
        for j, f in enumerate(L_SIDE):
            k = j0 + N_CORNER + j
            x, y = pts[k]
            pts[k] = x, y + w * (.255 - p['rby']) * (1 - f)
    if cab and d < 3.2:
        # Shallow clearance over the pilot, with a deeper scoop at centre.
        w = float(_smooth(.61, 1.03, d) * (1 - _smooth(2.2, 2.72, d)))
        for j in range(6):
            x, y = pts[j]
            pts[j] = x, y + w * .152 * math.exp(-(x/.235)**4)
    if cab and abs(d - CAP_D) < .015:
        # Two rolled edges around an inset joint in the actual loft. Its
        # bottom has the same flat as the lower edge of the removable cover.
        k = .010 * (1 - float(_smooth(.004, .015, abs(d - CAP_D))))
        pts = [(x * (1 - k), y - (y - 1.13) * k * 1.65) for x, y in pts]
    return pts


def blade(x, y):
    """Forward face of the snow blade behind the lip (distance from tip)."""
    return 1.43 + .21 * abs(x) + .54 * x*x + .48 * (y - .08)
