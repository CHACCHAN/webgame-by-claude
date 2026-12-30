"""
Textures of the cockroach, painted with numpy at build time (deterministic): three atlases (shell, body, legs), each
a base colour (sRGB), a tangent-space normal map from a painted height field (mm) and a roughness map (glTF
metallic-roughness: G = roughness, B = 1 so a metallic livery can switch metalness on through the material factor).

The base colour is the natural deep red-brown; the surface detail (wing veins, segment edges, pits, the pronotum's
relief, ommatidia) lives in the normal map as well, so it still shows when a livery replaces the colour map.
Each region is painted in its own coordinates (u, v in 0..1 over the part's parameters; see LAYOUT).
"""
import math
import os

import bpy
import numpy as np

import roach_anatomy as A

# ---------------------------------------------------------------- UV layout: (u0, v0, u1, v1) per part
LAYOUT = {
    # roach_shell
    'tegmen_L': (0.0, 0.0, 0.38, 1.0),
    'tegmen_R': (0.38, 0.0, 0.70, 1.0),
    'pronotum': (0.70, 0.45, 1.0, 1.0),
    'head': (0.70, 0.0, 1.0, 0.45),
    # roach_body (the abdomen's patch is its venter and sides: its back lies under the tergites, see roach_body)
    'abdomen': (0.0, 0.0, 0.5, 0.26),
    # the back under the wings (roach_dorsum), flat projections: the two nota, and the tergites
    'nota': (0.0, 0.26, 0.25, 0.44),
    'tergites': (0.68, 0.6, 1.0, 1.0),
    'root': (0.25, 0.26, 0.40, 0.35),
    'socket': (0.40, 0.26, 0.50, 0.35),
    'seta': (0.25, 0.35, 0.5, 0.44),
    'thorax': (0.5, 0.0, 0.75, 0.3),
    'eye': (0.75, 0.0, 1.0, 0.15),
    'cercus': (0.75, 0.15, 1.0, 0.3),
    'antenna': (0.5, 0.3, 0.55, 1.0),
    'palp': (0.55, 0.3, 0.62, 1.0),
    'lpalp': (0.62, 0.3, 0.68, 1.0),
    'mouth': (0.68, 0.3, 1.0, 0.6),
    # (both hind wings, across u and along v, as wide as the fan is; the eyes' patch is told by its place, see RoachModel)
    'hindwing': (0.0, 0.44, 0.5, 1.0),
    # roach_legs
    'spine': (0.9, 0.0, 1.0, 0.5),
    'claw': (0.9, 0.5, 1.0, 0.7),
    'pad': (0.9, 0.7, 1.0, 0.9),
}
# The skin is seen from the race camera as well as in close-up. Leave a gutter between islands
# so filtering across a seam cannot put the next leg's colour on the edge of a spine or a claw.
# Keep the eye island exactly in place: RoachModel identifies it by the UV centroid.
def inset(rect, d=9/2048):
    a, b, c, e = rect
    return (a + d, b + d, c - d, e - d)


for key in ('spine', 'claw', 'pad', 'antenna', 'palp', 'lpalp', 'mouth', 'root', 'socket', 'tegmen_L', 'tegmen_R'):
    LAYOUT[key] = inset(LAYOUT[key])


LEG_V = {'coxa': (0.0, 0.15), 'femur': (0.15, 0.42), 'tibia': (0.42, 0.74), 'tarsus1': (0.74, 0.85),
         'tarsus2': (0.85, 1.0)}
ATLAS_OF = {'roach_shell': ('tegmen_L', 'tegmen_R', 'pronotum', 'head'),
            'roach_body': ('abdomen', 'thorax', 'eye', 'cercus', 'antenna', 'palp', 'lpalp', 'mouth', 'hindwing', 'nota',
                           'tergites', 'root', 'seta', 'socket'),
            'roach_legs': ('spine', 'claw', 'pad')}


def leg_rect(k, seg, sub=(0.0, 1.0)):
    u0, u1 = (k - 1) * 0.3, k * 0.3
    v0, v1 = LEG_V[seg]
    u0, v0, u1, v1 = inset((u0, v0, u1, v1))
    a, b = sub
    return (u0, v0 + (v1 - v0) * a, u1, v0 + (v1 - v0) * b)


# ---------------------------------------------------------------- noise and helpers

_TABLES = {}


def vnoise(x, y, seed):
    t = _TABLES.get(seed)
    if t is None:
        t = np.random.RandomState(seed).rand(256, 256).astype(np.float32)
        _TABLES[seed] = t
    xi = np.floor(x).astype(np.int64)
    yi = np.floor(y).astype(np.int64)
    xf = x - xi
    yf = y - yi
    xf = xf * xf * (3 - 2 * xf)
    yf = yf * yf * (3 - 2 * yf)
    x0, x1 = xi & 255, (xi + 1) & 255
    y0, y1 = yi & 255, (yi + 1) & 255
    a = t[y0, x0] * (1 - xf) + t[y0, x1] * xf
    b = t[y1, x0] * (1 - xf) + t[y1, x1] * xf
    return a * (1 - yf) + b * yf


def fbm(x, y, seed, octaves=4):
    s, amp, tot = 0.0, 1.0, 0.0
    for i in range(octaves):
        s = s + amp * vnoise(x * 2 ** i, y * 2 ** i, seed + 17 * i)
        tot += amp
        amp *= 0.5
    return s / tot


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mix(c0, c1, t):
    c0 = np.asarray(c0, np.float32)
    c1 = np.asarray(c1, np.float32)
    t = np.asarray(t, np.float32)[..., None]
    return c0 * (1 - t) + c1 * t


def ridge(phi, spacing, width):
    """bump profile (0..1) on the level sets phi = n·spacing, `width` mm wide"""
    f = phi / spacing
    d = np.abs(f - np.round(f)) * spacing
    return np.exp(-(d / width) ** 2)


def full(shape, c):
    out = np.empty(shape + (3,), np.float32)
    out[:] = c
    return out


# ---------------------------------------------------------------- tegmina

def paint_tegmen(U, V, shape):
    smin, smax, zmin, zmax = shape.uv_box
    sig = smin + U * (smax - smin)
    z = zmin + V * (zmax - zmin)
    zrow = z[:, 0]
    marg = np.array([shape.margins(float(zz)) for zz in zrow])
    s_in = marg[:, 0][:, None]
    s_out = marg[:, 1][:, None]
    # Work in millimetres on the developed surface. The chord tends to zero at the
    # tip. Using a fraction of the chord for the veins would crumple them there.
    q = shape.side * sig
    edge_i, edge_o = np.abs(sig - s_in), np.abs(s_out - sig)
    b = shape.z0 - z
    ell = np.clip(b / (shape.z0 - shape.apex[1]), 0, 1)
    seed = 11 if shape.side > 0 else 23
    n1 = fbm(sig * .94, z * .92, seed) - .5
    n2 = fbm(sig * 6, z * 6, seed + 5) - .5
    n3 = fbm(sig * 18, z * 18, seed + 13)

    # Branches of the radius run out to the costal edge. The medial and cubital
    # fields run inward. On the clavus the anal veins fan out of the shoulder.
    radius = 3.52 + 1.40 * ss(0, 7, b) - .091 * b
    claval = 3.80 - .183 * b - .0104 * b * b
    d, c = q - radius, q - claval
    cf = ss(.19, -.19, c)
    outer = ss(-.19, .19, d)
    irregular = .096 * n1 + .014 * n2
    p_costal = d - .22 * b - .0009 * b * b
    p_inner = d + .211 * b - .0024 * b * b
    p_anal = (q - .69 * claval + .082 * b) * (1.63 - .63 * ss(0, 8, b))

    def field(phi):
        phi = phi + irregular
        # Raised vein with a darker trough on its basal side. A thinner branch
        # diverges between successive veins. Each cell has its own crossveins.
        pitch = .353
        main = ridge(phi, pitch, .036)
        fine = ridge(phi + .166 + .044 * n1, pitch, .018)
        trough = ridge(phi + .059, pitch, .033)
        offset = np.sin(np.floor(phi / pitch) * 7.035 + seed)
        cross = ridge(b + .52 * phi + .147 * offset + .095 * n2, .236, .016)
        return main, fine, trough, cross

    def combine(a, m, r):
        return a * cf + (1 - cf) * (m * (1 - outer) + r * outer)

    main, fine, trough, cross = [combine(*channels)
                                 for channels in zip(field(p_anal), field(p_inner), field(p_costal))]
    cross *= ss(.63, .27, main) * ss(-.15, .11, n2)
    pits = ss(.64, .79, n3) * (1 - .74 * np.clip(main + fine, 0, 1))
    vR = np.exp(-(d / .068) ** 2) * ss(.94, .72, ell)
    furrow = np.exp(-(c / .092) ** 2)
    crease = np.exp(-((c + .119) / .061) ** 2)
    rim = np.exp(-(np.minimum(edge_i, edge_o) / .099) ** 2)
    h = (.0138 * main + .0062 * fine + .0036 * cross + .024 * vR - .024 * furrow + .01 * crease
         + .018 * rim - .0032 * pits + .013 * n1 + .003 * n2)

    # Dark basal vault. The lighter copper shoulder extends along the costal
    # margin, separated from the clavus by a narrow, deep maroon strip.
    shoulder = ss(3.91, 4.23, q + .096 * n1) * ss(12, 5.2, b)
    costal = ss(2.09, .24, edge_o) * ss(1.28, 2.52, q)
    col = mix((.19, .061, .033), (.435, .157, .076), ss(.071, .94, ell + .14 * n1))
    col = mix(col, (.499, .146, .054), ss(-1.15, .56, d + .21 * n1))
    col = mix(col, (.126, .027, .016), np.exp(-((q - 3.74) / .29) ** 2) * ss(15, 7, b))
    col = mix(col, (.795, .368, .108), .76 * costal)
    col = mix(col, (.763, .294, .068), .89 * shoulder)
    col = mix(col, (.914, .609, .258), ss(.765, .998, ell + .034 * n1))
    col = mix(col, (.993, .749, .397), ss(.907, 1, ell) * ss(1.25, .03, edge_o))
    col *= (.995 + .269 * n1 + .138 * n2 + .213 * main + .126 * fine - .221 * trough
            + .073 * cross - .088 * pits - .293 * furrow + .185 * crease + .128 * vR)[..., None]
    col *= (1 - .246 * rim - .219 * np.exp(-(edge_i / .271) ** 2) * ss(.94, .77, ell))[..., None]
    rough = .273 + .093 * n2 + .043 * n1 + .079 * ss(.71, 1, ell) + .059 * cross - .047 * main + .055 * pits
    return col, h, rough


# ---------------------------------------------------------------- hind wings

def _vein(r, phi, at, width, r0=0.0, r1=1e9):
    """a vein on the ray `at` (degrees) from the wing's base, `width` mm wide, between r0 and r1 mm out"""
    d = r * np.radians(np.abs(phi - at))
    return np.exp(-(d / width) ** 2) * ss(r0 - 0.6, r0 + 0.6, r) * ss(r1 + 0.6, r1 - 0.6, r)


def paint_hindwing(U, V):
    """
    A hind wing, painted as it is in flight (the fan open: `unfold` times as wide as the model has it): U across
    from the leading edge's line, V along. The stiff front part with its veins running to the tip and the costal
    margin (the radius and its comb of branches, media, cubitus), the fold behind it, and the fan: veins on rays
    from the wing's base, alternately on the crests and in the furrows of its pleats, a net of cross veins between.
    The membrane is smoky and clear in life: here it is opaque (the game draws no see-through surfaces on the
    cockroach), painted pale with darker veins, lighter in the middle of each cell, a faint sheen of thin-film
    colours over it, and smooth enough to glint.
    """
    H = A.HIND
    L, k = H['length'], H['unfold']
    l = V
    b = l * L                                           # mm from the hinge along the leading edge's line
    a = U * A.hind_across() * k                         # mm behind that line
    inset = H['tip_inset'] * np.clip((l - 0.75) / 0.25, 0, None) ** 2
    t = np.clip(l / A.HIND_FULL_CHORD, 0, 1)
    f = np.where(l < A.HIND_FULL_CHORD, 0.14 + 0.86 * t * t * (3 - 2 * t),
                 np.where(l < 0.7, 1.0, np.sqrt(np.clip(1 - ((l - 0.7) / 0.3) ** 2, 0, 1))))
    a_le = inset * k
    a_te = a_le + H['chord'] * f * k
    q = a - a_le                                        # mm behind the leading edge
    e = a_te - a                                        # mm before the trailing edge
    db, da = b + 0.9, a - 0.7
    r = np.hypot(db, da)
    phi = np.degrees(np.arctan2(da, db))
    n1 = fbm(b * 0.35, a * 0.35, 41)
    n2 = fbm(b * 3.0, a * 3.0, 47)
    n3 = fbm(b * 0.12, a * 0.12, 43)
    fold = 19.5
    fan = ss(fold - 0.6, fold + 0.6, phi)               # 1 behind the fold
    # the front part
    costa = np.exp(-(np.clip(q, 0, None) / 0.2) ** 2)
    sc = _vein(r, phi, 1.4, 0.07, 0.0, 10.5)
    rad = _vein(r, phi, 3.1, 0.11)
    comb = ridge(b + q * 2.25, 1.7, 0.06) * ss(3.3, 2.6, phi) * ss(6.5, 8.5, r) * ss(0.05, 0.3, q)
    media = _vein(r, phi, 6.9, 0.085) + _vein(r, phi, 8.4, 0.06, 13.0)
    cub = (_vein(r, phi, 11.4, 0.09) + _vein(r, phi, 13.1, 0.06, 6.0) + _vein(r, phi, 14.7, 0.06, 9.0)
           + _vein(r, phi, 16.2, 0.055, 12.0) + _vein(r, phi, 17.6, 0.05, 15.0))
    furrow = _vein(r, phi, fold, 0.1)
    # the fan: a vein every 2.4°, crests and furrows by turns, thinner ones between them in the outer half
    step = 2.4
    fa = (phi - (fold + step)) / step
    near = np.abs(fa - np.round(fa)) * step
    anal = np.exp(-(r * np.radians(near) / 0.075) ** 2) * fan
    mid = np.abs(fa - 0.5 - np.round(fa - 0.5)) * step
    inter = np.exp(-(r * np.radians(mid) / 0.045) ** 2) * fan * ss(11.0, 15.0, r)
    tri = np.abs(((fa / 2) % 1.0) * 2 - 1) * 2 - 1     # −1 in a furrow … 1 on a crest
    pleat = tri * fan * ss(1.5, 6.0, r)
    # cross veins: short rungs between neighbouring veins, staggered from one cell to the next
    cell = np.where(fan > 0.5, np.floor(fa), np.floor(phi / 1.55) + 40.0)
    shift = np.modf(np.abs(np.sin(cell * 12.9898) * 43758.5453))[0]
    cross = ridge(r + shift * 1.3 + 0.25 * n1, 1.3, 0.022) * ss(0.35, 0.6, n2) * (1 - 0.3 * fan)
    strong = np.clip(costa + rad + 0.8 * (sc + media + cub) + 0.9 * anal, 0, 1)
    fine = np.clip(0.8 * comb + 0.6 * inter + 0.3 * cross, 0, 1)
    rim = np.exp(-(np.clip(e, 0, None) / 0.12) ** 2)
    base = ss(1.9, 0.4, b)                              # the wing's root: small dark plates in pale membrane
    h = (0.03 * (costa + rad) + 0.02 * (sc + media + cub) + 0.018 * anal + 0.008 * comb + 0.006 * inter
         + 0.004 * cross - 0.03 * furrow + 0.085 * pleat + 0.01 * rim + 0.004 * (n1 - 0.5) + 0.025 * base * (n2 - 0.5))
    # the membrane: amber in the stiff front, paler and greyer in the fan, lighter away from the veins
    front_col = mix((0.56, 0.37, 0.18), (0.66, 0.49, 0.27), ss(0.15, 0.95, l))
    fan_col = mix((0.72, 0.62, 0.45), (0.63, 0.53, 0.38), ss(4.5, 0.0, e))
    col = mix(front_col, fan_col, fan)
    col = col * (1.0 + 0.1 * (1 - np.clip(1.6 * strong + fine, 0, 1)) * (0.6 + 0.8 * n1))[..., None]
    # thin-film colours: faint bands of rose, gold and green wandering over the membrane
    ph = 2 * math.pi * (1.6 * n3 + 0.9 * n1 + 0.035 * r)
    film = np.stack([np.cos(ph), np.cos(ph + 2.1), np.cos(ph + 4.2)], axis=-1)
    col = col + film * (0.007 + 0.011 * fan)[..., None]
    col = mix(col, (0.3, 0.13, 0.06), np.clip(0.92 * strong, 0, 1))
    col = mix(col, (0.36, 0.18, 0.09), fine * 0.75 * (1 - strong))
    col = mix(col, (0.42, 0.26, 0.14), 0.5 * rim * (1 - strong))
    col = mix(col, (0.5, 0.36, 0.2), 0.35 * furrow)
    plates = ss(0.42, 0.66, fbm(b * 1.3, a * 1.3, 49))
    col = mix(col, mix((0.7, 0.52, 0.31), (0.33, 0.15, 0.07), plates), base * 0.9)
    col = col * (0.95 + 0.1 * n2)[..., None]
    rough = 0.2 + 0.05 * (n2 - 0.5) + 0.16 * strong + 0.08 * fine + 0.2 * base
    return col, h, rough


# ---------------------------------------------------------------- pronotum

def paint_pronotum(U, V):
    import roach_body as RB
    P = A.PRONOTUM
    X0, X1, Z0, Z1 = -5.3, 5.3, P['rear'] - 0.5, P['front'] + 0.5
    x = X0 + U * (X1 - X0)
    z = Z0 + V * (Z1 - Z0)
    # outline radius by polar angle round the centre
    ths = np.linspace(0, 2 * math.pi, 1441)
    ol = np.array([RB.pronotum_outline(t) for t in ths])
    ang = np.arctan2(ol[:, 1] - P['zc'], ol[:, 0])
    rad = np.hypot(ol[:, 0], ol[:, 1] - P['zc'])
    o = np.argsort(ang)
    ang, rad = ang[o], rad[o]
    pa = np.arctan2(z - P['zc'], x)
    pr = np.hypot(x, z - P['zc'])
    R = np.interp(pa, ang, rad, period=2 * math.pi)
    dist = R - pr                                    # mm inside the outline (radial)
    n1 = fbm(x * 1.3, z * 1.3, 31)
    n2 = fbm(x * 4.0, z * 4.0, 37)
    n3 = fbm(x * 12.0, z * 12.0, 41)
    # Golden rim, darker towards the front. A translucent crescent follows the
    # back edge of the blotches, a narrow pale lip folds over the rear margin.
    amber = (.782, .398, .102)
    ochre = (.941, .703, .396)
    dark = (.154, .046, .026)
    x0 = np.abs(x)
    mottled = z + .364 * (n1 - .5) + .261 * (n2 - .5)
    pale = ss(-4.98, -7.29, mottled) * ss(.08, 1.29, dist)
    col = mix(amber, ochre, .31 * ss(1.31, .19, dist) + .782 * pale)
    # The paired patches flare back and out from the spine of the dome. Keep
    # a pale spear between them and carry a small spur down each outer edge.
    zc = -4.33
    dz = (z - zc) / np.where(z > zc, 1.72, 1.68)
    dx = (x0 - 1.39 + .408 * dz) / (1.49 - .135 * dz)
    lob = np.sqrt(dx * dx + dz * dz)
    spur = np.hypot((x0 - 2.74 + .18 * dz) / .322, (z + 5.39) / .808)
    r = np.minimum(lob, spur) + .496 * (n2 - .5) + .322 * (n1 - .5) + .163 * (n3 - .5)
    notch = ss(.562, .028, x0 - .35 * (mottled + 3.81)) * ss(-4.61, -3.55, z)
    patch = ss(1.327, .69, r) * (1 - notch)
    col = mix(col, (.486, .157, .045), ss(.0, .318, patch))
    col = mix(col, dark, ss(.171, .876, patch))
    col = mix(col, (.966, .701, .328), .817 * notch)
    # A curved depression and a thin dark line either side of the median axis.
    fold = np.exp(-((x0 - 1.98 - .942 * (z + 6.11)) / .078) ** 2)
    fold *= ss(-7.58, -6.57, z) * ss(-5.13, -6.01, z)
    col = mix(col, (.516, .188, .062), fold * .38)
    rear = ss(-6.29, -7.84, z) * ss(1.746, .767, dist + .289 * (n1 - .5))
    col = mix(col, (.201, .058, .035), .946 * rear)
    lip = np.exp(-((dist - .066) / .091) ** 2)
    col = mix(col, (.97, .713, .386), lip * (.535 + .38 * rear))
    pits = ss(.65, .79, n3) * .47 + ss(.64, .82, fbm(x * 32, z * 32, 43)) * .53
    col *= (.978 + .206 * (n1 - .5) + .215 * (n2 - .5) - .131 * pits)[..., None]
    midline = np.exp(-(x / .172) ** 2) * ss(-7.44, -5.52, z) * ss(-2.54, -3.81, z)
    h = (.009 * lip - .016 * fold - .0061 * pits + .015 * (n1 - .5)
         + .005 * (n2 - .5) - .019 * midline)
    rough = .221 + .076 * (n2 - .5) + .054 * pale + .072 * pits + .032 * lip - .015 * patch
    return col, h, rough


# ---------------------------------------------------------------- head and eyes

def paint_head(U, V):
    # th = 0 on the back, pi at the centre of the forehead.
    th = U * 2 * math.pi
    x = np.abs(th - math.pi)
    t = V
    face = ss(1.63, .70, x)
    n1 = fbm(U * 18, V * 10, 51)
    n2 = fbm(U * 70, V * 40, 53)
    # A dark vertex, two ochre patches that reach down onto the cheeks and a lighter clypeus.
    y = t + .044 * (n1 - .5) - .043 * x * face
    col = mix((.076, .039, .031), (.43, .17, .068), ss(.36, .62, y))
    cheek = np.hypot((x - .67) / .49, (y - .57) / .114) + 1.18 * (n1 - .5)
    col = mix(col, (.73, .392, .135), ss(1.23, .41, cheek))
    col = mix(col, (.67, .36, .135), ss(.724, .789, y) * face)
    col = mix(col, (.83, .58, .305), ss(.89, .96, y) * face)
    # Pale fenestrae between the notches of the compound eyes and the scapes.
    d = np.hypot((x - .304 + .577 * (t - .38)) * 2.33, (t - .375) * 3.47)
    spot = ss(.236, .161, d + .083 * (n1 - .5) + .061 * (n2 - .5))
    col = mix(col, (.98, .82, .577), spot)
    # Frontoclypeal and epicranial sutures. Shallow striae catch the light between the eyes.
    suture = np.exp(-((t - .726 + .035 * x) / .009) ** 2) * face
    ep = np.exp(-((x - 2.6 * np.maximum(0, t - .141)) / .020) ** 2) * ss(.287, .171, t)
    pits = ss(.62, .81, n2)
    striae = ridge((t - .12 * x * x) * 4.9, .087, .023) * ss(.341, .275, t) * ss(.012, .126, x) * face
    col *= (.792 + .285 * n1 + .132 * n2 - .26 * suture - .147 * ep - .119 * striae)[..., None]
    h = .016 * spot - .016 * suture - .008 * ep - .006 * pits + .011 * (n1 - .5) - .007 * striae
    rough = .256 + .065 * (n1 - .5) + .078 * ss(.53, .89, t) + .045 * pits
    return col, h, rough


def paint_eye(U, V, size_mm):
    w_mm, h_mm = size_mm
    x = U * w_mm
    y = V * h_mm
    # True Voronoi hexagonal ommatidia lattice (~55 µm pitch, sharp at 2048 px without aliasing)
    p = 0.055
    q = p * math.sqrt(3.0)
    # Two staggered rectangular sub-lattices (even rows & odd rows) -> exact nearest hexagon centre
    ax = np.round(x / p) * p
    ay = np.round(y / q) * q
    da = (x - ax) ** 2 + (y - ay) ** 2
    bx = (np.round(x / p - 0.5) + 0.5) * p
    by = (np.round(y / q - 0.5) + 0.5) * q
    db = (x - bx) ** 2 + (y - by) ** 2
    d2 = np.minimum(da, db)
    r_norm = np.sqrt(d2) / (p * 0.5)
    dome = np.clip(1.0 - r_norm * r_norm, 0.0, 1.0)
    groove = ss(0.78, 1.05, r_norm)
    n1 = fbm(U * 6, V * 6, 61)
    col = full(U.shape, (0.068, 0.040, 0.028))
    col = col * (0.85 + 0.30 * n1)[..., None] * (0.86 + 0.18 * dome - 0.25 * groove)[..., None]
    h = .0021 * (dome ** .85) - .0006 * groove
    rough = (0.11 + 0.16 * groove + 0.03 * (n1 - 0.5)).astype(np.float32)
    return col, h, rough


# ---------------------------------------------------------------- thorax, abdomen, appendages

def paint_thorax(U, V):
    n1 = fbm(U * 10, V * 10, 71)
    col = full(U.shape, (0.27, 0.12, 0.065)) * (0.9 + 0.2 * n1)[..., None]
    ventral = np.cos((U - 0.5) * 2 * math.pi)
    col = mix(col, (0.62, 0.36, 0.17), ss(0.3, 0.8, ventral) * 0.6)
    h = 0.01 * (n1 - 0.5) - 0.02 * np.exp(-((V * 3 % 1 - 0.5) / 0.03) ** 2) * ss(0.2, 0.7, ventral)
    rough = 0.45 + 0.05 * (n1 - 0.5)
    return col, h, rough


def paint_abdomen(U, V):
    """the abdomen's tube: the sternites underneath, the pleural membranes with the spiracles along the sides"""
    import roach_body as RB
    z_front, z_tip = A.ABDOMEN[0][0], A.ABDOMEN[-1][0]
    z = z_front - V * (z_front - z_tip)
    edges = np.array([z_front + 0.4] + A.STERNITES + [z_tip + 0.9])
    # the way round (0 the top, 0.5 the keel); position inside the segment (0 front, 1 rear edge), bent forward at
    # the sides as the plates are
    W = RB.abdomen_unwarp(U)
    th = math.pi / 2 + W * 2 * math.pi
    side = np.abs(np.cos(th))
    zz = z - 0.55 * side ** 2 * np.where(np.sin(th) < 0, 1.0, 0.6)
    k = np.clip(np.searchsorted(-edges, -zz) - 1, 0, len(edges) - 2)
    za, zb = edges[k], edges[k + 1]
    s = np.clip((za - zz) / (za - zb), 0, 1)
    ventral = ss(0.0, 0.6, -np.sin(th))
    n1 = fbm(W * 20, V * 12, 81)
    n2 = fbm(W * 90, V * 50, 83)
    plate = mix((0.36, 0.14, 0.07), (0.55, 0.23, 0.1), ss(0.05, 0.3, s))
    plate = mix(plate, (0.74, 0.45, 0.22), ss(0.8, 0.97, s) * 0.8)
    col = mix((0.3, 0.13, 0.07), plate, 0.35 + 0.65 * ventral)
    # the pleural membrane between the tergites' margins and the sternites': pale, in lengthwise folds
    pleura = ss(-0.22, 0.0, np.sin(th)) * ss(0.62, 0.3, np.sin(th))
    folds = np.sin(W * 2 * math.pi * 46 + 3.0 * fbm(W * 8, V * 30, 87))
    col = mix(col, mix((0.62, 0.42, 0.24), (0.76, 0.58, 0.36), 0.5 + 0.5 * folds), pleura * 0.85)
    col = col * (0.9 + 0.2 * n1)[..., None]
    # spiracles on the sides: a dark slit in a brown ring, one to a segment
    spir = np.zeros(U.shape)
    ring = np.zeros(U.shape)
    for sgn in (1, -1):
        uu = 0.5 + sgn * 0.265
        d = np.hypot((W - uu) * 55, (s - 0.35) * 5.5)
        spir = np.maximum(spir, ss(0.5, 0.3, d) * (k < len(edges) - 2))
        ring = np.maximum(ring, ss(1.0, 0.75, d) * (k < len(edges) - 2))
    col = mix(col, (0.4, 0.2, 0.1), ring * 0.8)
    col = mix(col, (0.06, 0.03, 0.025), spir)
    h = (0.034 * ss(0.0, 0.9, s) - 0.028 * ss(0.06, 0.0, s) + 0.005 * (n2 - 0.5) + 0.007 * np.sin(s * 40) * (s < 0.2)
         + 0.014 * folds * pleura + 0.018 * ring - 0.034 * spir)
    rough = 0.28 + 0.14 * ss(0.12, 0.0, s) + 0.04 * (n1 - 0.5) + 0.22 * pleura
    return col, h, rough


def _back_surface(x, z, u, s, mm, me, seed):
    """what all the plates of the back share: the cuticle's grain, the sockets of fine setae, the setae lying
    backwards along the hind margins and the sides, the raised rim of the lateral margin and the groove inside it"""
    import roach_dorsum as RD
    hw = RD.half(z)
    n1 = fbm(x * 1.6, z * 1.6, seed)
    n2 = fbm(x * 9.0, z * 9.0, seed + 2)
    pits = ss(0.7, 0.8, fbm(x * 15.0, z * 15.0, seed + 4))
    hair = ss(0.62, 0.76, fbm(x * 24.0, z * 3.4, seed + 6)) * np.clip(ss(0.9, 0.2, me) + ss(0.8, 0.95, u), 0, 1)
    edge = (1 - u) * hw                                  # mm inside the lateral margin
    rim = np.exp(-(edge / 0.11) ** 2)
    groove = np.exp(-((edge - 0.42) / 0.1) ** 2)
    striae = np.sin(z * 2 * math.pi / 0.085 + 5.0 * n1)   # the cuticle's fine cross ridges
    bead = np.exp(-((me - 0.13) / 0.11) ** 2)            # the hind margin's thickened edge
    wrinkle = np.sin(mm * 2 * math.pi / 0.12 + 2.0 * n2) * ss(0.45, 0.1, mm)   # the membrane it comes out of
    h = (0.02 * ss(0.0, 0.6, mm) + 0.028 * bead + 0.006 * wrinkle + 0.0022 * striae + 0.005 * (n1 - 0.5) + 0.003 * (n2 - 0.5)
         - 0.008 * pits + 0.006 * hair + 0.022 * rim - 0.016 * groove - 0.005 * np.exp(-(x / 0.12) ** 2))
    return n1, n2, pits, hair, rim, groove, bead, h


def paint_tergites(U, V):
    """
    The abdomen's back: tergites 1–9 and the supra-anal plate, a flat projection (roach_dorsum TERG_BOX). Each
    plate comes out pale from under the one before it (the membrane between them shows as a pale band), is
    chestnut over its middle with the pits where muscles hold on, and ends in a dark hind margin with a thin clear
    edge; darker towards the sides and along the heart's line down the middle.
    """
    import roach_dorsum as RD
    x0, x1, z0, z1 = RD.TERG_BOX
    x = x0 + U * (x1 - x0)
    z = z0 + V * (z1 - z0)
    k, s, mm, me, u = RD.plate_of(x, z)
    n1, n2, pits, hair, rim, groove, bead, h = _back_surface(x, z, u, s, mm, me, 131)
    last = k == RD.N_PLATES - 1
    col = mix((0.38, 0.155, 0.07), (0.5, 0.215, 0.095), n1)
    col = mix(col, (0.56, 0.3, 0.135), ss(0.42, 0.05, mm) * 0.45)
    col = mix(col, (0.8, 0.62, 0.4), ss(0.1, 0.0, mm) * 0.6)
    col = mix(col, (0.26, 0.11, 0.06), 0.3 * np.exp(-(x / 0.45) ** 2))
    col = mix(col, (0.24, 0.1, 0.05), ss(0.78, 1.0, u) * 0.5)
    col = mix(col, (0.2, 0.085, 0.045), ss(0.6, 0.15, me) * 0.7)
    col = mix(col, (0.5, 0.27, 0.12), ss(0.06, 0.0, me) * 0.6)
    # where the muscles hold on: two pairs of small pits in a row across each tergite
    scars = np.zeros(x.shape)
    hw = RD.half(z)
    for uc in (0.2, 0.52):
        d = np.hypot((u - uc) * hw / 0.17, (s - 0.42) * 8.0)
        scars = np.maximum(scars, ss(1.0, 0.4, d))
    scars = scars * (k >= 2) * (k <= 8)
    col = mix(col, (0.27, 0.11, 0.06), scars * 0.6)
    # the supra-anal plate: thin and clear, amber towards its lobes
    col = mix(col, (0.74, 0.5, 0.24), last * ss(0.2, 0.85, s) * 0.85)
    col = mix(col, (0.3, 0.14, 0.07), pits * 0.3)
    col = mix(col, (0.8, 0.6, 0.36), hair * 0.2)
    col = col * (0.9 + 0.2 * n2)[..., None]
    h = h - 0.014 * scars
    rough = 0.27 + 0.24 * ss(0.4, 0.05, mm) + 0.06 * pits + 0.05 * hair + 0.04 * (n2 - 0.5) + 0.05 * last
    return col, h, rough


def paint_nota(U, V):
    """
    The mesonotum and the metanotum (roach_dorsum NOTA_BOX): paler and duller than the abdomen's plates, each with
    its median line, the two domed lobes of the scutum, the V of the furrow that sets the scutellum off behind
    them, darker where the wings' muscles sit, pale membrane at the sides where the wings are hinged.
    """
    import roach_dorsum as RD
    x0, x1, z0, z1 = RD.NOTA_BOX
    x = x0 + U * (x1 - x0)
    z = z0 + V * (z1 - z0)
    k, s, mm, me, u = RD.plate_of(x, z)
    n1, n2, pits, hair, rim, groove, bead, h = _back_surface(x, z, u, s, mm, me, 141)
    hw = RD.half(z)
    # the V: from the middle of the plate back and out to its hind corners
    v_at = 0.5 + 0.42 * u
    vee = np.exp(-(((s - v_at) * 3.6) / 0.11) ** 2) * ss(0.02, 0.1, u) * ss(1.0, 0.85, u)
    scutellum = ss(v_at - 0.02, v_at + 0.06, s)
    lobe = np.exp(-(((u - 0.45) / 0.3) ** 2 + ((s - 0.3) / 0.28) ** 2))
    median = np.exp(-(x / 0.09) ** 2)
    col = mix((0.5, 0.29, 0.13), (0.62, 0.4, 0.19), n1)
    col = mix(col, (0.34, 0.15, 0.07), lobe * 0.75)
    col = mix(col, (0.42, 0.19, 0.085), scutellum * 0.6)
    col = mix(col, (0.74, 0.54, 0.3), ss(0.5, 0.05, mm) * 0.6)
    col = mix(col, (0.2, 0.09, 0.05), vee * 0.7)
    col = mix(col, (0.74, 0.56, 0.32), median * 0.5 * (1 - scutellum))
    col = mix(col, (0.17, 0.075, 0.045), ss(0.55, 0.15, me) * 0.85)
    # the sides: pale membrane with the small dark plates of the wing's base
    memb = ss(0.74, 0.92, u)
    plates = ss(0.42, 0.66, fbm(x * 1.5, z * 1.5, 149))
    col = mix(col, mix((0.7, 0.52, 0.31), (0.34, 0.155, 0.075), plates), memb * 0.8)
    col = mix(col, (0.8, 0.6, 0.36), hair * 0.25)
    col = col * (0.9 + 0.2 * n2)[..., None] * (1 - 0.25 * pits)[..., None]
    h = h + 0.03 * lobe - 0.024 * vee + 0.014 * scutellum - 0.01 * median + 0.012 * memb * (plates - 0.5)
    rough = 0.36 + 0.14 * ss(0.4, 0.05, mm) + 0.1 * memb - 0.06 * lobe + 0.05 * pits + 0.04 * (n2 - 0.5)
    return col, h, rough


def paint_root(U, V):
    """a mound a wing is hinged on (U round it, V from its foot to its top): dark plates in pale, wrinkled membrane"""
    n1 = fbm(U * 14, V * 6, 151)
    n2 = fbm(U * 40, V * 18, 153)
    plates = ss(0.4, 0.62, fbm(U * 5, V * 2.5, 151)) * ss(0.4, 0.7, V)
    col = mix((0.68, 0.5, 0.3), (0.32, 0.145, 0.07), np.clip(plates + ss(0.8, 0.95, V), 0, 1))
    col = col * (0.9 + 0.2 * n2)[..., None]
    wr = np.sin(V * 2 * math.pi * 9 + 4 * n1)
    h = 0.03 * plates + 0.008 * wr * (1 - plates) + 0.004 * (n2 - 0.5)
    rough = 0.5 - 0.16 * plates + 0.04 * (n2 - 0.5)
    return col, h, rough


def paint_seta(U, V):
    """a bristle: dark at its socket, golden towards its tip"""
    n1 = fbm(U * 5, V * 14, 161)
    col = mix((0.32, 0.15, 0.07), (0.74, 0.52, 0.27), ss(0.05, 0.8, V)) * (0.92 + 0.16 * n1)[..., None]
    return col, 0.002 * (n1 - 0.5), np.full(U.shape, 0.36, np.float32)


def _annuli(s):
    """count of antennal annuli along the flagellum at arc length s (mm)"""
    a = A.ANTENNA
    u = np.maximum(s - A.FLAG_START, 0) / (a['length'] - A.FLAG_START)
    return a['annuli'] * np.log1p((a['pitch_ratio'] - 1) * u) / math.log(a['pitch_ratio'])


def paint_socket(U, V):
    n = fbm(U * 24, V * 6, 88) - .5
    rim = np.exp(-((V - .54) / .071) ** 2)
    col = mix((.265, .097, .046), (.747, .445, .228), ss(.546, .729, V + .069 * n))
    col *= (1 + .314 * n - .117 * rim - .231 * ss(.84, 1, V))[..., None]
    folds = ridge(U, .097, .013) * ss(.64, .85, V)
    return col, .013 * n + .012 * rim - .007 * folds, .329 - .094 * rim + .076 * n


def paint_antenna(U, V):
    a = A.ANTENNA
    s = V * a['length']
    scape, base = a['scape'][0], A.FLAG_START
    f = _annuli(s) % 1
    flag = (s > base)
    joint = np.exp(-(np.minimum(f, 1 - f) / .106) ** 2) * flag
    lip = np.exp(-((f - .84) / .112) ** 2) * flag
    n = fbm(U * 6, V * 270, 91) - .5
    col = mix((.595, .215, .077), (.327, .134, .065), ss(scape, base + .51, s))
    col = mix(col, (.225, .115, .048), ss(5.0, 46.0, s))
    jb = np.exp(-((s - scape) / .058) ** 2) + np.exp(-((s - base) / .037) ** 2)
    col = mix(col, (.882, .619, .332), .708 * jb + .316 * lip)
    col *= (1 + .216 * n - .277 * joint)[..., None]
    h = .003 * lip - .004 * joint - .007 * jb + .002 * n
    rough = .235 + .132 * ss(scape, base, s) + .075 * joint + .052 * n
    return col, h, rough


def _segments_paint(U, V, bounds, base_col, joint_col, seed, hairs=0.0):
    k = np.clip(np.searchsorted(bounds, V) - 1, 0, len(bounds) - 2)
    a, b = bounds[k], bounds[k + 1]
    s = (V - a) / np.maximum(b - a, 1e-6)
    joint = np.exp(-(np.minimum(s, 1 - s) / 0.08) ** 2)
    n1 = fbm(U * 6, V * 80, seed)
    col = mix(base_col, joint_col, joint * 0.7) * (0.9 + 0.2 * n1)[..., None]
    streak = fbm(U * 60, V * 6, seed + 3)
    h = 0.012 * np.sin(np.pi * s) - 0.006 * joint + hairs * 0.004 * ss(0.6, 0.8, streak)
    rough = 0.42 + 0.06 * joint
    return col, h, rough


def paint_palp(U, V, lengths):
    c = np.concatenate([[0.0], np.cumsum(lengths)]) / sum(lengths)
    col, h, r = _segments_paint(U, V, c, (0.62, 0.34, 0.16), (0.32, 0.15, 0.07), 101)
    col = mix(col, (0.8, 0.62, 0.4), ss(0.9, 1.0, V) * 0.6)
    return col, h, r


def paint_cercus(U, V):
    import roach_body as RB
    j = RB.cercus_joints(1)
    d = np.concatenate([[0.0], np.cumsum([np.linalg.norm(b - a) for a, b in zip(j[:-1], j[1:])])])
    col, h, r = _segments_paint(U, V, d / d[-1], (0.58, 0.29, 0.13), (0.3, 0.14, 0.07), 111, hairs=1.0)
    # the sockets of its bristles: dark pits in pale rings, a whorl to each segment
    pits = ss(0.66, 0.76, fbm(U * 9, V * 60, 113))
    col = col * (1 - 0.3 * pits)[..., None]
    return col, h - 0.006 * pits, r + 0.06 * pits


def paint_mouth(U, V):
    part = np.clip((U * 4).astype(int), 0, 3)
    n1 = fbm(U * 30, V * 30, 121)
    cols = np.array([(0.66, 0.4, 0.2), (0.14, 0.06, 0.035), (0.5, 0.24, 0.1), (0.56, 0.31, 0.15)], np.float32)
    col = cols[part] * (0.9 + 0.2 * n1)[..., None]
    # the mandibles' cutting edges near black
    col = np.where(((part == 1) & (V > 0.62))[..., None], col * 0.4, col)
    h = 0.006 * (n1 - 0.5)
    rough = np.where(part == 1, 0.3, 0.42) + 0.0 * n1
    return col, h, rough


# ---------------------------------------------------------------- legs

LEG_PHYS = {}


def paint_leg(U, V, k, seg):
    seed = 200 + 10 * k + list(LEG_V).index(seg)
    circ, length = LEG_PHYS[k][seg]
    n1 = fbm(U * circ * 1.7, V * length * 1.3, seed)
    n2 = fbm(U * circ * 9, V * length * 9, seed + 3)
    # Tarsomeres use individual islands along V, each one narrowed above its flexible joint.
    s = V
    if seg == 'tarsus2':
        lens = A.LEGS[k]['tarsi'][1:]
        c = np.concatenate([[0.0], np.cumsum(lens)]) / sum(lens)
        kk = np.clip(np.searchsorted(c, V) - 1, 0, len(c) - 2)
        s = (V - c[kk]) / (c[kk + 1] - c[kk])
    tube = seg.startswith('tarsus')
    th = U * 2 * math.pi + math.pi / (8 if tube else 12)
    flexor = np.sin(th)
    flank = np.cos(th)
    # A narrow tendon line within the amber femur, seen through either of its flattened faces.
    # The broader coxa is cloudy along its pale, thin margins. No transparent material on the skin.
    if seg in ('coxa', 'femur'):
        coxa = seg == 'coxa'
        cross = flank if coxa else flexor
        vein = np.exp(-((cross - .07 * np.sin(4 * s) + .085 * (n1 - .5)) / .12) ** 2)
        channel = np.exp(-((cross - .17) / .14) ** 2)
        side = ss(.54, .98, np.abs(cross))
        core = (.78, .48, .24) if coxa else (.91, .54, .19)
        rim = (.99, .84, .56) if coxa else (.51, .21, .062)
        col = mix(core, rim, side)
        col = mix(col, (.64, .28, .07), vein * (.25 if coxa else .68))
        col = mix(col, (1, .78, .48), channel * .55)
        depth = .013 * (channel - vein) + .013 * side
        end = ss(.81 + .05 * flexor, .965, s)
        col = mix(col, (.40, .13, .047), end * (.50 if coxa else .90))
    elif seg == 'tibia':
        # Four narrow dark ridges along the combs, softer and brighter between them.
        angles = (25, 155, 215, 325) if A.LEGS[k]['tibia_rows'] == 4 else (35, 145, 270)
        ridge_dist = np.minimum.reduce([1 - np.cos(th - np.radians(a)) for a in angles])
        comb = np.exp(-ridge_dist / .026)
        edge = ss(.8, .98, np.abs(flank))
        col = mix((.71, .29, .091), (.47, .145, .064), ss(.35, .94, s))
        col = mix(col, (.30, .077, .028), .70 * comb)
        col = mix(col, (.88, .46, .16), .35 * edge)
        col = mix(col, (.26, .069, .032), .68 * (ss(.18, .03, s) + ss(.85, .96, s)))
        depth = .008 * comb - .005 * edge
    else:
        col = mix((.63, .27, .095), (.41, .115, .042), ss(.15, .94, s))
        if seg == 'tarsus2':
            col = mix(col, (.85, .46, .17), .8 * (kk == 3) * ss(.1, .76, s))
        col = mix(col, (.88, .50, .26), ss(.25, 1, flexor) * .58)
        depth = .004 * np.sin(math.pi * s)

    # Pale receptive membrane and a ring of dark cuticle on both sides of each hinge.
    width = (.13 if tube else .073) * (1 + .27 * flexor + .19 * (n2 - .5))
    d = np.minimum(s, 1 - s) / width
    joint = ss(1.05, .45, d)
    lip = np.exp(-((d - 1.23) / .32) ** 2)
    col = mix(col, (.23, .062, .024), lip * .75)
    col = mix(col, (.98, .77, .49), joint * (.76 + .17 * flexor))
    # Low pores and fine lengthwise streaks. Keep highlights from washing out the segment colours.
    pits = ss(.68, .8, n2)
    hair = ss(.62, .79, fbm(U * circ * 15, V * length * 3.3, seed + 5))
    col *= (0.91 + 0.16 * n1 + 0.05 * hair - 0.20 * pits)[..., None]
    h = depth + .003 * (n1 - .5) - .004 * pits + .004 * hair - .011 * joint + .008 * lip
    rough = .32 + .095 * (n1 - .5) + .06 * pits + .1 * joint - .04 * lip
    return col, h, rough


def paint_spine(U, V):
    n1 = fbm(U * 6, V * 20, 301)
    rim = np.exp(-((V - .092) / .032) ** 2)
    col = mix((.15, .045, .021), (.061, .033, .025), ss(.1, .47, V))
    col = mix(col, (.42, .139, .045), .72 * rim) * (.91 + .16 * n1)[..., None]
    h = .002 * (n1 - .5) + .007 * rim
    return col, h, .31 + .08 * rim - .05 * V


def paint_claw(U, V):
    col = mix((.61, .23, .066), (.10, .041, .025), ss(.06, .64, V))
    return col, np.zeros(U.shape, np.float32), np.full(U.shape, .26, np.float32)


def paint_pad(U, V):
    n1 = fbm(U * 10, V * 10, 311)
    col = full(U.shape, (0.86, 0.74, 0.55)) * (0.92 + 0.12 * n1)[..., None]
    return col, 0.004 * (n1 - 0.5), np.full(U.shape, 0.55, np.float32)


# ---------------------------------------------------------------- atlases

class Atlas:
    def __init__(self, name, size):
        self.name = name
        self.N = size
        self.rgb = np.zeros((size, size, 3), np.float32)
        self.rgb[:] = (0.4, 0.18, 0.09)
        self.nrm = np.zeros((size, size, 3), np.float32)
        self.nrm[:] = (0.5, 0.5, 1.0)
        self.rough = np.full((size, size), 0.45, np.float32)

    def region(self, rect, painter, phys, pad=6):
        """paint `rect` with painter(U, V) → (rgb, height mm, rough); phys = the part's size (mm) over u and v"""
        N = self.N
        u0, v0, u1, v1 = rect
        x0, x1 = max(0, int(math.floor(u0 * N)) - pad), min(N, int(math.ceil(u1 * N)) + pad)
        y0, y1 = max(0, int(math.floor(v0 * N)) - pad), min(N, int(math.ceil(v1 * N)) + pad)
        us = ((np.arange(x0, x1) + 0.5) / N - u0) / (u1 - u0)
        vs = ((np.arange(y0, y1) + 0.5) / N - v0) / (v1 - v0)
        U, V = np.meshgrid(np.clip(us, 0, 1), np.clip(vs, 0, 1))
        rgb, h, rough = painter(U.astype(np.float64), V.astype(np.float64))
        h = np.broadcast_to(np.asarray(h, np.float64), U.shape)
        rough = np.broadcast_to(np.asarray(rough, np.float32), U.shape)
        du = phys[0] * (1.0 / N) / (u1 - u0)        # mm per texel along u
        dv = phys[1] * (1.0 / N) / (v1 - v0)
        gx = np.gradient(h, axis=1) / du
        gy = np.gradient(h, axis=0) / dv
        n = np.stack([-gx, -gy, np.ones_like(gx)], axis=-1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        self.rgb[y0:y1, x0:x1] = np.clip(rgb, 0, 1)
        self.nrm[y0:y1, x0:x1] = n * 0.5 + 0.5
        self.rough[y0:y1, x0:x1] = np.clip(rough, 0.05, 1)

    def images(self, out_dir, mr_size=None):
        os.makedirs(out_dir, exist_ok=True)
        N = self.N

        def save(name, arr, colour):
            h, w = arr.shape[:2]
            rgba = np.ones((h, w, 4), np.float32)
            rgba[..., :3] = arr
            img = bpy.data.images.new(name, w, h, alpha=False)
            if not colour:
                img.colorspace_settings.name = 'Non-Color'
            img.pixels.foreach_set(rgba.ravel())
            img.filepath_raw = os.path.join(out_dir, name + '.png')
            img.file_format = 'PNG'
            img.save()
            return img

        col = save(self.name + '_col', self.rgb, True)
        nrm = save(self.name + '_nrm', self.nrm, False)
        mr = np.ones((N, N, 3), np.float32)
        mr[..., 1] = self.rough
        if mr_size and mr_size < N:
            f = N // mr_size
            mr = mr.reshape(mr_size, f, mr_size, f, 3).mean(axis=(1, 3))
        rough = save(self.name + '_mr', mr, False)
        return col, nrm, rough


# Waxy epicuticular chitin clearcoat presets (glTF KHR_materials_clearcoat)
CHITIN_COAT = {
    'roach_shell': (0.42, 0.18, 1.50, 0.45),  # waxy pronotum and tegmina
    'roach_legs':  (0.29, 0.20, 1.49, 0.41),  # glossy sclerotised femur, tibia, spines & claws
    'roach_body':  (0.28, 0.20, 1.49, 0.44),  # sternites, tergites, hindwings & appendages
}


def material(name, col, nrm, mr):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes.get('Principled BSDF')
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = col
    nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
    t2 = nt.nodes.new('ShaderNodeTexImage')
    t2.image = mr
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(t2.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], p.inputs['Roughness'])
    t3 = nt.nodes.new('ShaderNodeTexImage')
    t3.image = nrm
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = 1.0
    nt.links.new(t3.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
    p.inputs['Metallic'].default_value = 0.0
    coat_w, coat_r, coat_ior, spec_lvl = CHITIN_COAT.get(name, (0.5, 0.08, 1.5, 0.5))
    if 'Specular IOR Level' in p.inputs:
        p.inputs['Specular IOR Level'].default_value = spec_lvl
    if 'Coat Weight' in p.inputs:
        p.inputs['Coat Weight'].default_value = coat_w
    if 'Coat Roughness' in p.inputs:
        p.inputs['Coat Roughness'].default_value = coat_r
    if 'Coat IOR' in p.inputs:
        p.inputs['Coat IOR'].default_value = coat_ior
    m.use_backface_culling = True
    return m


def build_materials(out_dir, wings, sizes):
    """paint the three atlases → {material name: bpy material}; wings = (left WingShape, right WingShape)"""
    import roach_body as RB
    mats = {}
    # shell
    at = Atlas('roach_shell', sizes['shell'])
    for shape, key in zip(wings, ('tegmen_L', 'tegmen_R')):
        smin, smax, zmin, zmax = shape.uv_box
        at.region(LAYOUT[key], lambda U, V, s=shape: paint_tegmen(U, V, s), (smax - smin, zmax - zmin))
    P = A.PRONOTUM
    at.region(LAYOUT['pronotum'], paint_pronotum, (10.6, P['front'] - P['rear'] + 1.0))
    at.region(LAYOUT['head'], paint_head, (15.0, A.HEAD['length']))
    mats['roach_shell'] = material('roach_shell', *at.images(out_dir, sizes.get('mr')))
    # body
    at = Atlas('roach_body', sizes['body'])
    z_front, z_tip = A.ABDOMEN[0][0], A.ABDOMEN[-1][0]
    import roach_dorsum as RD
    at.region(LAYOUT['abdomen'], paint_abdomen, (34.0 * (1 - 2 * RB.ABD_HIDDEN) / (1 - 2 * RB.ABD_HIDDEN_U), z_front - z_tip))
    for key, painter, box in (('nota', paint_nota, RD.NOTA_BOX), ('tergites', paint_tergites, RD.TERG_BOX)):
        at.region(LAYOUT[key], painter, (box[1] - box[0], box[3] - box[2]))
    at.region(LAYOUT['root'], paint_root, (3.6, 0.9))
    at.region(LAYOUT['socket'], paint_socket, (3.2, 1.0))
    at.region(LAYOUT['seta'], paint_seta, (0.3, 0.7))
    at.region(LAYOUT['thorax'], paint_thorax, (20.0, 11.0))
    at.region(LAYOUT['eye'], lambda U, V: paint_eye(U, V, (3.6, 2.8)), (3.6, 2.8))
    at.region(LAYOUT['cercus'], paint_cercus, (1.6, A.CERCUS['length']))
    at.region(LAYOUT['antenna'], paint_antenna, (1.2, A.ANTENNA['length']))
    at.region(LAYOUT['palp'], lambda U, V: paint_palp(U, V, A.MAX_PALP), (1.1, sum(A.MAX_PALP)))
    at.region(LAYOUT['lpalp'], lambda U, V: paint_palp(U, V, A.LAB_PALP), (0.8, sum(A.LAB_PALP)))
    at.region(LAYOUT['mouth'], paint_mouth, (6.0, 2.0))
    at.region(LAYOUT['hindwing'], paint_hindwing, (A.hind_across() * A.HIND['unfold'], A.HIND['length']))
    mats['roach_body'] = material('roach_body', *at.images(out_dir, sizes.get('mr')))
    # legs
    at = Atlas('roach_legs', sizes['legs'])
    for k in (1, 2, 3):
        p = A.LEGS[k]
        lens = {'coxa': p['coxa'] + 0.75, 'femur': p['femur'] + 0.75, 'tibia': p['tibia'] + 0.4,
                'tarsus1': p['tarsi'][0], 'tarsus2': sum(p['tarsi'][1:])}
        circ = {'coxa': 2 * (p['coxa_w'][0] + p['coxa_t']) * 2, 'femur': math.pi * sum(p['femur_r']),
                'tibia': math.pi * sum(p['tibia_r']), 'tarsus1': 2 * math.pi * p['tarsus_r'],
                'tarsus2': 2 * math.pi * p['tarsus_r']}
        for seg in LEG_V:
            LEG_PHYS.setdefault(k, {})[seg] = (circ[seg], lens[seg])
            at.region(leg_rect(k, seg), lambda U, V, k=k, seg=seg: paint_leg(U, V, k, seg), (circ[seg], lens[seg]))
    at.region(LAYOUT['spine'], paint_spine, (0.5, 1.2))
    at.region(LAYOUT['claw'], paint_claw, (0.4, 0.6))
    at.region(LAYOUT['pad'], paint_pad, (1.0, 1.0))
    mats['roach_legs'] = material('roach_legs', *at.images(out_dir, sizes.get('mr')))
    return mats
