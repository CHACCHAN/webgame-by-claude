"""
JR East E235 series 0 and 1000: the cab's skirt (排障器), the tight-lock coupler under the face and the bar
coupler between the cars. A part module for the Blender model (train_kit.Part, the game's car frame, material prefix
`ec_`; the coupler pieces are the Keikyu model's coupler_n1000 functions, moved forward, so they keep its `cp_`
materials).

  skirt(part)                         the dark grey skirt plate with its central notch, stays and the dark backing
  front_coupler(part, z_face=10.0)    Shibata tight-lock head, draft gear, carrier bar, air hoses and the two vent
                                      boxes beside it (two-deck electric coupler on the E234 end of F-35)
  intercar_coupler(part, z_mid)       the semi-permanent bar coupler (coupler_n1000.intercar_coupler)
  add_materials(m)

Figures and where they come from:
- ja.wikipedia JR東日本E235系電車 (read 2026-11-03): 20,000 mm over the coupler faces, cab car body 19,570 mm:
  the front coupler face at z = 10.0 (the cars are 20.0 m apart; rear end 9.75 + half gap 0.25).
- fitdata/e235/README.md, clicks.py, survey.py. The 0-series skirt and the 1000-series without an
  electric coupler have a shallow trapezoidal cut. The lip is nearly level at y=.48, the shoulder y=.66.
  On the E234 end of the F-35, the much deeper cut clears the electrical coupler (p13, p19).
  Its rounded covers, plates, hinge pins and fasteners are estimates from the front and oblique views.
- The depth of the side return and the cut beside the stay come from the side scan. Thickness of the
  pressed plate, draft gear hidden behind the head, fasteners and the cable route are estimates.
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
import coupler_n1000 as CP  # noqa: E402

MATS = {
    'ec_skirt': ('#2b2e32', 0.25, 0.55),     # the skirt plate: dark charcoal paint
    'ec_oxide': ('#835539', 0.55, 0.48),  # weathered air port flanges, p13 and p19
    'ec_back': ('#0e0f10', 0.0, 0.85),       # what is seen behind the opening: shadow, frame
}

KEIKYU_FACE = 9.0           # coupler_n1000 builds its draft gear etc. for a coupler face at 9.0


def add_materials(m):
    CP.add_materials(m)
    for name, (col, met, rough) in MATS.items():
        if name not in m.mats:
            m.add(name, col, metallic=met, roughness=rough)


def _tris(part):
    return sum(len(f.verts) - 2 for f in part.bm.faces)


def _moved(part, build, dz=0.0, dy=0.0):
    """run build(tmp_part) and copy its faces into part, moved by dz (forward) and dy (up)"""
    tmp = K.Part('tmp')
    build(tmp)
    vmap = {}
    for v in tmp.bm.verts:
        co = v.co.copy()
        co.y -= dz            # Blender y = −z
        co.z += dy
        vmap[v] = part.bm.verts.new(co)
    for f in tmp.bm.faces:
        nf = part.bm.faces.new([vmap[v] for v in f.verts])
        nf.material_index = part.slot(tmp.slots[f.material_index])
        nf.smooth = f.smooth
    for e in tmp.bm.edges:
        if not e.smooth:
            ne = part.bm.edges.get([vmap[e.verts[0]], vmap[e.verts[1]]])
            if ne is not None:
                ne.smooth = False
    tmp.bm.free()


# ---------------------------------------------------------------- skirt
SK_FRONT = 9.856
SK_X = 1.225
SK_R = .112
SK_REAR = 8.91
SK_TOP = .657
SK_TOP_REAR = .695
SK_LOW = .161
T = .018


def _plan(electric):
    """the skirt's plan path from the left rear (−x) round the front to the right rear: [(x, z, lean factor, top)]"""
    x0, x1, low = (.435, .655, .222) if electric else (.514, .691, .479)
    pts = []
    # U-shaped notch in both side returns, measured in the line scan.
    recess = {9.264: .683, 9.267: .58, 9.274: .564, 9.294: .556,
              9.455: .556, 9.473: .563, 9.481: .58, 9.484: .674}
    flank = (SK_REAR, 9.221, *recess, 9.623, SK_FRONT - SK_R)
    for z in flank:
        pts.append((-SK_X, z))
    for k in range(1, 4):
        a = math.pi - k * math.pi / 2 / 4
        pts.append((-(SK_X - SK_R) + SK_R * math.cos(a), SK_FRONT - SK_R + SK_R * math.sin(a)))
    outer = [.25, x0-.009, x0, x0+.007, x1-.007, x1, x1+.009, .86, SK_X-SK_R]
    xs = [-x for x in reversed(outer)] + [0.] + outer
    for x in xs:
        pts.append((x, SK_FRONT))
    for k in range(1, 4):
        a = math.pi / 2 - k * math.pi / 2 / 4
        pts.append(((SK_X - SK_R) + SK_R * math.cos(a), SK_FRONT - SK_R + SK_R * math.sin(a)))
    for z in reversed(flank):
        pts.append((SK_X, z))
    out = []
    for x, z in pts:
        front = z >= SK_FRONT - 1e-6
        lean = 1.0 if front else 0.35 + 0.65 * K.smoothstep(SK_FRONT - SK_R - 0.05, SK_FRONT, z)
        if front and abs(x) < x1+.009:
            t = max(0., min(1., (abs(x) - x0) / (x1-x0)))
            top = low + (SK_TOP-low)*t
            if abs(x) == x0:
                top += .003
            if abs(x) == x1:
                top -= .003
        elif front:
            top = SK_TOP
        elif z in recess:
            top = recess[z]
        else:
            top = SK_TOP + (SK_TOP_REAR - SK_TOP) * max(0.0, (SK_FRONT - SK_R - z) / (SK_FRONT - SK_R - SK_REAR))
        # A shallow two-panel V seen at the centre line on the unpainted, lit plate.
        z += .048 * max(0., 1-abs(x)/(SK_X-SK_R))
        out.append((x, z, lean, top))
    return out


def _section(top, lean):
    """Keep all rings ordered, even in the 61 mm high web below the electric connector."""
    knee = min(.296, top-.023)
    mid = min(.428, top-.012)
    d = min(.148, .98*(knee-SK_LOW))*lean
    lip = .092 * lean * max(0., (top-.428)/(SK_TOP-.428))
    return [(SK_LOW, d), (knee, 0.), (mid, 0.), (top-.004, lip-.002),
            (top, lip+.002), (top, lip+T-.002), (top-.004, lip+T),
            (mid, T), (knee+.004, T), (SK_LOW+.005, d+T)]


def skirt(part, electric=False):
    t0 = _tris(part)
    pc = CP._Piece(angle=19)
    path = _plan(electric)
    normals = []
    for i in range(len(path)):
        a = path[max(i - 1, 0)]
        b = path[min(i + 1, len(path) - 1)]
        tx, tz = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, tz)
        normals.append((-tz / ln, tx / ln))       # outward
    rings = []
    for (x, z, lean, top), (nx, nz) in zip(path, normals):
        # Sheared return. The lower corner stops roughly 280 mm ahead of
        # the top lip and no longer hangs vertically across the brackets.
        shear = .28 * max(0., (9.221 - z)/(9.221 - SK_REAR))
        ring = [(x - nx*d, y, z - nz*d + shear*(top-y)/(top-SK_LOW)) for y, d in _section(top, lean)]
        rings.append(ring)
    # loft: ring k (outer bottom → top, inner top → bottom); the faces run from left rear to right rear
    pc.loft(rings, 'ec_skirt', cap0=True, cap1=True)
    pc.recalc = True
    CP._emit(part, pc)
    # Bracket pairs, bolted mounting pads and the set-back panels above the side returns.
    pc = CP._Piece()
    for side in (-1, 1):
        for x in (.835, 1.079):
            cx = side*x
            pc.beam('ec_back', (cx, .352, 9.821), (cx*.94, 1., 9.31), .049, .056)
            pc.box('cp_grime', cx-.026, cx+.026, .591, 1.025, 9.526, 9.604)
            pc.box('cp_steel', cx-.067, cx+.067, .882, .914, 9.470, 9.633, ch=.004)
            for sign in (-1, 1):
                CP._bolt(part, cx+sign*.043, .895, 9.632, r=.009, h=.007)
        x = side*(SK_X-.075)
        pc.box('ec_back', x-.028, x+.028, .582, 1.021, SK_REAR+.05, SK_REAR+.2)
        pc.box('cp_grime', x-.041, x+.041, .498, .537, 9.11, 9.592)
        pc.tube('cp_rubber', [(side*.7, .96, 9.52), (side*.701, .881, 9.54), (side*.71, .69, 9.54),
                               (side*.73, .65, 9.50), (side*.729, .62, 9.29)], .022, n=8)
        for j in range(2):
            pc.cyl('cp_steel', (side*.707, .83-.102*j, 9.515), (side*.707, .83-.102*j, 9.593), .03, n=8)
    # dark backing behind the opening (so the bogie does not show through the gap above the skirt)
    pc.box('ec_back', -1.12, 1.12, .271 if electric else .42, 1.02, 9.20, 9.26)
    CP._emit(part, pc)
    return _tris(part) - t0


# ---------------------------------------------------------------- coupler
def _carrier(part, electric):
    # The transverse bearing has two turned-down ends below the vents, not a straight beam.
    pc = CP._Piece(angle=32)
    for s in (-1, 1):
        outline = [(.0, .73), (.409, .73), (.42, .716), (.42, .60), (.574, .60), (.574, .534),
                   (.411, .534), (.36, .565), (.36, .656), (.0, .656)]
        pc.prism('cp_steel', 'z', [(s*x, y) for x, y in outline], 9.44, 9.708)
        pc.beam('cp_grime', (s*.378, .694, 9.511), (s*.277, 1.025, 9.312), .038, .058)
        pc.beam('cp_grime', (s*.45, .579, 9.461), (s*.45, 1.026, 9.403), .042, .055)
        pc.box('cp_grime', *sorted([s*.418, s*.582]), .846, .883, 9.33, 9.733, ch=.004)
        if not electric:
            pc.beam('cp_steel', (s*.088, .716, 9.679), (s*.114, .726, 9.875), .067, .041)
    pc.box('cp_grime', -.137, .137, .704, .781, 9.515, 9.84)
    CP._emit(part, pc)


def _electrical(part):
    """Double-deck box, as on the KuHa E234-1035 end. The lids have different sweep radii."""
    pc = CP._Piece(angle=32)
    pc.box('cp_grime', -.208, .208, .284, .701, 9.47, 9.918, ch=.014)
    pc.box('cp_steel', -.235, .235, .275, .68, 9.872, 9.96, ch=.012)
    pc.box('cp_dark', -.171, .165, .295, .637, 9.945, 9.965, ch=.006)
    pc.box('cp_steel', -.227, .227, .465, .487, 9.949, 9.971, ch=.005)
    for cy, radius in ((.39, .062), (.556, .083)):
        # A folded cover, lightly crowned at its centre. Hinge pin at the left, latch plate on the right.
        section = [(cy-radius, 9.946)]
        for j in range(10):
            a = math.radians(-63 + 14*j)
            section.append((cy + radius*math.sin(a), 9.935 + .082*math.cos(a)))
        section.append((cy+radius, 9.946))
        pc.prism('cp_cover', 'x', section, -.155, .15)
        pc.box('cp_grime', .152, .216, cy-.054, cy+.048, 9.949, 9.973, ch=.004)
        pc.cyl('cp_worn', (-.22, cy, 9.986), (-.152, cy, 9.986), .015, n=10)
        pc.cyl('cp_steel', (-.187, cy, 9.946), (-.187, cy, 10.002), .018, n=10)
        for x in (.163, .205):
            for y in (cy-.044, cy+.038):
                CP._bolt(part, x, y, 9.973, r=.005, h=.004)
        for side in (-1, 1):
            pc.cyl('cp_grime', (side*.18, cy, 9.475), (side*.18, cy, 9.386), .034, n=10)
            pc.tube('cp_rubber', [(side*.18, cy, 9.427), (side*.28, cy-.021, 9.413),
                                   (side*.316, cy+.036, 9.39), (side*.283, .806, 9.305)], .014, n=8)
            CP._bolt(part, side*.232, cy, 9.925, r=.013, h=.013, axis=(side, 0, 0))
    for x in (-.21, .21):
        for y in (.291, .472, .65):
            CP._bolt(part, x, y, 9.96, r=.007, h=.006, mat='cp_dark')
    pc.box('cp_grime', -.196, .196, .669, .733, 9.574, 9.875, ch=.009)
    for side in (-1, 1):
        pc.cyl('cp_worn', (side*.193, .661, 9.834), (side*.193, .718, 9.834), .013, n=8)
    # Rust on the edges of the air connection plates, clear of the two bores.
    for sy in (-1, 1):
        for sx in (-1, 1):
            wing = [(.033,.098), (.158,.098), (.158,.138), (.110,.138),
                    (.087,.157), (.035,.157), (.035,.148), (.04,.13)]
            pc.prism('ec_oxide', 'z', [(sx*x, .88+sy*y) for x,y in wing], 9.963, 9.982)
        CP._lathe(part, (0., .88+sy*.13, 9.989), (0,0,1),
                  [(.032,-.009,'ec_oxide'), (.032,.001,'ec_oxide'), (.025,.003,'ec_oxide'),
                   (.024,-.003,'ec_oxide')], n=16)
    CP._emit(part, pc)


def front_coupler(part, z_face=10.0, y_axis=0.88, horn=0.10, electric=False):
    t0 = _tris(part)
    dz = z_face - KEIKYU_FACE
    CP._head(part, z_face, y_axis, horn)

    def rest(p):
        CP._draft_gear(p, KEIKYU_FACE, y_axis)
        if not electric:
            CP._hoses(p, KEIKYU_FACE, y_axis)
    _moved(part, rest, dz=dz)
    _carrier(part, electric)
    if electric:
        _electrical(part)
    # the vent boxes sit lower than on the Keikyu: centre ~0.74 (head-on photo: y 0.63…0.85)
    _moved(part, lambda p: [CP._vent_box(p, s * 0.501, 0.756) for s in (-1, 1)], dz=dz - 0.04)
    return _tris(part) - t0


def intercar_coupler(part, z_mid, y_axis=0.88):
    t0 = _tris(part)
    CP.intercar_coupler(part, z_mid, y_axis)
    # As for the existing drawbar, the car ahead carries each complete cable in the gap.
    # Flares at the terminations hide the change of angle against the fixed sockets.
    for side in (-1, 1):
        pc = CP._Piece(angle=42)
        for j, (dist, radius, bottom) in enumerate(((.574, .032, .338), (.707, .026, .454), (.857, .014, .527))):
            path = []
            for k in range(17):
                t = k/8-1
                h = (math.cosh(2.5*t)-1)/(math.cosh(2.5)-1)
                path.append((side*(dist+.034*(1-t*t)), bottom+(.826-bottom)*h, z_mid+t*.391))
            pc.tube('cp_rubber', path, radius, n=8)
            for s in (-1,1):
                z = z_mid+s*.407
                x = side*dist
                pc.box('cp_grime', x-.058, x+.058, .848, 1.037, z-.092, z+.092)
                pc.cyl('cp_steel', (x,.792,z-s*.031), (x,.878,z), radius+.019, n=9)
                pc.cyl('cp_grime', (x,.763,z-s*.043), (x,.807,z-s*.027), radius+.011, n=9)
            if j == 2:
                x = side*(dist+.034)
                pc.cyl('cp_grime', (x,bottom,z_mid-.031), (x,bottom,z_mid+.031), radius+.008, n=8)
        CP._emit(part, pc)
    return _tris(part)-t0
