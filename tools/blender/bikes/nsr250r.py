"""
Honda NSR250R (MC21, 1990-93) for TOUGE NOCTURNE, game id `nsr250r`: high-realism remodel of the gull-arm two-stroke
V-twin replica with full tricolour fairing, twin fluted head lamps, extruded aluminium twin-spar frame, Pro-Link coiled
shock, 6-spoke red wheels with drilled gold-carrier floating discs, Nissin 4-pot calipers, 3D roller drive chain,
multi-cone expansion chambers & riveted aluminium silencers, 3-gauge white-face dash, and sculpted tucked racer.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np  # noqa: E402

import bike_kit as K  # noqa: E402
import bike_logos as L  # noqa: E402
import bike_parts as P  # noqa: E402
import rider as RD  # noqa: E402

WB = 1.345
RF, RR = 0.293, 0.306           # 110/70R17, 150/60R17
WF, WR = 0.110, 0.150
FZ, RZ = WB / 2, -WB / 2
RIDER_PEG = (0.155, 0.355, -0.235)
ST = P.Steering(WB, RF, 23.25, 0.087, 0.79)
PIVOT = np.array([0.0, 0.365, -0.175])


def _tex(name, non_colour=False):
    import bpy
    img = bpy.data.images.load(os.path.join(HERE, '..', 'textures', 'nsr250r', name), check_existing=True)
    if non_colour:
        img.colorspace_settings.name = 'Non-Color'
    return img


def materials(paint='#f2f2ee'):
    m = K.Materials()
    K.add_common_pbr(m)
    K.set_rider_pbr(m, suit='#1a1c22', trim='#e4e4df', helmet='#ecece8', helmet2='#c8161d')
    # Live-swapped game materials + glossy painted livery colours (vertex_ao=False so two-tone bodywork matches paint seamlessly)
    m.add('paint', paint, roughness=0.22, coat=1.0, coat_rough=0.04)
    m.add('livery_red', '#d0121c', metallic=0.18, roughness=0.20, coat=1.0, coat_rough=0.04, vertex_ao=False)
    m.add('accent2', '#173ca0', metallic=0.22, roughness=0.20, coat=1.0, coat_rough=0.04, vertex_ao=False)
    m.add('logo', '#f5f5f2', roughness=0.26, coat=0.5, vertex_ao=False)
    m.add('logo2', '#14204c', roughness=0.26, coat=0.5, vertex_ao=False)
    m.add('glass', '#5d6c79', metallic=0.35, roughness=0.03)
    m.add('trim', '#141518', roughness=0.56)
    # Brushed & cast metals with subtle realistic micro-grain PBR maps
    fb, fo, fn = K.pbr_metal('nsr_frame', '#cfd3d8', roughness=0.22, metallic=1.0, style='brushed', seed=61)
    m.add('frame', '#cfd3d8', metallic=1.0, roughness=0.22, image=fb, orm=fo, normal=fn, normal_strength=0.16)
    f2b, f2o, f2n = K.pbr_metal('nsr_frame2', '#a4a8ae', roughness=0.34, metallic=1.0, style='cast', seed=62)
    m.add('frame2', '#a4a8ae', metallic=1.0, roughness=0.34, image=f2b, orm=f2o, normal=f2n, normal_strength=0.24)
    eb, eo, en = K.pbr_metal('nsr_eng', '#383a3f', roughness=0.46, metallic=0.85, style='cast', seed=63)
    m.add('engine', '#383a3f', metallic=0.85, roughness=0.46, image=eb, orm=eo, normal=en, normal_strength=0.28)
    exb, exo, exn = K.pbr_metal('nsr_exh', '#d4d8dc', roughness=0.18, metallic=1.0, style='brushed', seed=64)
    m.add('exhaust', '#d4d8dc', metallic=1.0, roughness=0.18, image=exb, orm=exo, normal=exn, normal_strength=0.15)
    chb, cho, chn = K.pbr_metal('nsr_chmb', '#272629', roughness=0.44, metallic=0.92, style='cast', seed=65)
    m.add('chamber', '#272629', metallic=0.92, roughness=0.44, image=chb, orm=cho, normal=chn, normal_strength=0.22)
    m.add('chrome', '#e4e7ec', metallic=1.0, roughness=0.06)
    m.add('headlight', '#e8ecf2', metallic=0.0, roughness=0.10, image=_tex('headlight.png'))
    m.add('taillight', '#ffffff', roughness=0.16, image=_tex('taillight.png'))
    m.add('indicator', '#e2881a', metallic=0.15, roughness=0.16, coat=0.9)
    m.add('rim', '#d01420', metallic=0.32, roughness=0.24, coat=0.85, coat_rough=0.05)
    m.add('disc', '#9ea2a6', metallic=1.0, roughness=0.26, image=_tex('disc.png'), normal=_tex('disc_nrm.png', True), normal_strength=1.4)
    m.add('disc_carrier', '#b49548', metallic=0.95, roughness=0.32)   # MC21 gold inner brake carrier (r01)
    m.add('gold', '#c8a44e', metallic=1.0, roughness=0.26)
    m.add('brake', '#8f7d4c', metallic=0.9, roughness=0.36)           # Nissin bronze-gold 4-pot calipers
    m.add('chain', '#525356', metallic=1.0, roughness=0.38)
    m.add('mirror', '#b8c2cc', metallic=1.0, roughness=0.03)
    m.add('plate', '#e8e8e2', roughness=0.42, image=_tex('plate.png'))
    m.add('dash', '#ffffff', roughness=0.18, coat=0.7, image=_tex('dash.png'))
    m.add('fork', '#e0e3e7', metallic=1.0, roughness=0.05)
    m.add('fork_low', '#9ea2a8', metallic=1.0, roughness=0.32, image=f2b, orm=f2o, normal=f2n, normal_strength=0.6)
    m.add('shock_spring', '#d82024', metallic=0.2, roughness=0.22, coat=0.85)   # Honda Pro-Link red coil spring
    return m


# ---------------------------------------------------------------- fairing

def _f(pts):
    return K.Pchip(pts)


X_TOP = _f([(0.835, 0.0), (0.715, 0.0), (0.66, 0.07), (0.58, 0.14), (0.50, 0.19), (0.42, 0.22), (0.38, 0.215), (0.30, 0.20),
            (0.15, 0.175), (0.0, 0.16), (-0.26, 0.15)])
Y_TOP = _f([(0.835, 0.70), (0.81, 0.80), (0.78, 0.855), (0.75, 0.895), (0.715, 0.92), (0.66, 0.925), (0.58, 0.935),
            (0.50, 0.945), (0.42, 0.95), (0.38, 0.90), (0.30, 0.82), (0.15, 0.74), (0.0, 0.69), (-0.26, 0.62)])
WM = _f([(0.835, 0.008), (0.82, 0.018), (0.80, 0.042), (0.78, 0.068), (0.76, 0.094), (0.74, 0.12), (0.72, 0.147), (0.70, 0.168), (0.62, 0.20),
         (0.54, 0.215), (0.46, 0.225), (0.40, 0.23), (0.30, 0.232), (0.15, 0.225), (0.0, 0.21), (-0.26, 0.18)])
YM = _f([(0.835, 0.74), (0.75, 0.74), (0.70, 0.73), (0.62, 0.70), (0.50, 0.64), (0.40, 0.56), (0.30, 0.50), (0.15, 0.45),
         (0.0, 0.42), (-0.26, 0.38)])
WL = _f([(0.835, 0.008), (0.75, 0.11), (0.70, 0.15), (0.62, 0.165), (0.50, 0.18), (0.40, 0.185), (0.30, 0.17), (0.15, 0.15),
         (0.0, 0.14), (-0.26, 0.13)])
YL = _f([(0.835, 0.675), (0.75, 0.665), (0.62, 0.65), (0.50, 0.46), (0.40, 0.27), (0.30, 0.20), (0.15, 0.165), (0.0, 0.155),
         (-0.26, 0.16)])
YB = _f([(0.835, 0.66), (0.75, 0.645), (0.62, 0.635), (0.52, 0.56), (0.42, 0.23), (0.33, 0.15), (0.15, 0.13), (0.0, 0.13),
         (-0.26, 0.135)])

OUTLINE = [(0.84, 0.655), (0.845, 0.73), (0.82, 0.81), (0.74, 0.93), (0.60, 0.96), (0.47, 0.985),
           (0.455, 0.955), (0.53, 0.904), (0.587, 0.853), (0.62, 0.788), (0.637, 0.741),
           (0.60, 0.736), (0.45, 0.738), (0.30, 0.728), (0.223, 0.712), (0.122, 0.668), (0.0, 0.59), (-0.098, 0.527),
           (-0.09, 0.40), (-0.088, 0.30), (-0.233, 0.27), (-0.245, 0.14),
           (-0.24, 0.12), (0.20, 0.115), (0.33, 0.14), (0.40, 0.23), (0.43, 0.40), (0.47, 0.54),
           (0.52, 0.615), (0.66, 0.638), (0.80, 0.648)]


def section(z):
    xt, yt = X_TOP(z), Y_TOP(z)
    wm, ym = WM(z), YM(z)
    sh = (max(xt + 0.012, 0.8 * wm), K.lerp(yt, ym, 0.45))
    return [(xt, yt), sh, (wm, ym), (WL(z), YL(z)), (0.0, YB(z))]


def fairing(m):
    p = K.Part('fairing')
    zs = list(np.linspace(0.84, 0.70, 14)) + list(np.linspace(0.69, -0.27, 48))
    P.hull(p, zs, section, n_half=24, mat='paint')
    flat_nose(p)
    P.clip_outline(p, list(p.bm.faces), OUTLINE)
    P.delete_outside(p, OUTLINE)
    for f in p.bm.faces:
        c = K.G(f.calc_center_median())
        n = K.G(f.normal)
        if n[2] > 0.55 and c[1] < 0.60 and c[2] < 0.6:
            f.material_index = p.slot('trim')
    nose = cut_lamp_openings(p)
    inner = inner_skin(p, 0.0045)
    # real panel thickness along all fairing borders & Dzus fastener bolts
    edges = K.Part('fairing_edges')
    P.edge_return(edges, p, 0.0075, 'trim')
    bolts = K.Part('fairing_bolts')
    sf_fa = K.Surface(K.bvh_of_parts([p]))
    bolt_pts = [(0.56, 0.72), (0.38, 0.70), (0.22, 0.67), (0.08, 0.58), (-0.04, 0.50),
                (0.45, 0.52), (0.36, 0.34), (0.16, 0.19), (-0.12, 0.21), (0.58, 0.91)]
    for sgn in (1, -1):
        P.fasteners(bolts, sf_fa, bolt_pts, sgn, r=0.0048)
    return p, inner, edges, bolts, nose


def flat_nose(p):
    for v in p.bm.verts:
        x, y, z = K.G(v.co)
        if 0.64 < y < 0.835 and abs(x) < 0.16 and z > 0.60:
            w = K.smoothstep(0.64, 0.69, y) * (1 - K.smoothstep(0.80, 0.835, y))
            zf = lamp_face(max(abs(x), 0.0), y) + 0.004
            if z > zf:
                z = K.lerp(z, zf, w)
                v.co = K.B(x, y, z)
    p.bm.normal_update()


def inner_skin(p, t):
    q = K.Part(p.name + '_inner')
    for f in p.bm.faces:
        pts = []
        for v in reversed(f.verts):
            g = np.array(K.G(v.co)) - np.array(K.G(v.normal)) * t
            pts.append(tuple(g))
        q.face(pts, 'trim')
    return q


def screen(m):
    p = K.Part('screen')
    base = [(0.222, 0.952, 0.42), (0.20, 0.94, 0.50), (0.15, 0.932, 0.59), (0.08, 0.925, 0.665), (0.0, 0.919, 0.715)]
    top = [(0.17, 1.02, 0.40), (0.145, 1.05, 0.385), (0.10, 1.075, 0.37), (0.05, 1.087, 0.362), (0.0, 1.09, 0.358)]
    b = K.catmull(base + [(-x, y, z) for x, y, z in reversed(base[:-1])], 27)
    t = K.catmull(top + [(-x, y, z) for x, y, z in reversed(top[:-1])], 27)
    rows = []
    for k in range(10):
        s = k / 9
        row = []
        for (bx, by, bz), (tx, ty, tz) in zip(b, t):
            q = np.array([K.lerp(bx, tx, s), K.lerp(by, ty, s), K.lerp(bz, tz, s)])
            q[1] += 0.022 * math.sin(math.pi * s) * (1 - abs(bx) / 0.28)
            q[2] += 0.02 * math.sin(math.pi * s) * (1 - abs(bx) / 0.28)
            row.append(tuple(q))
        rows.append(row)
    faces, vs = p.grid(rows, 'glass')
    P._orient(p, faces, (0, 1, 1), lambda f: True)
    q = inner_skin(p, 0.003)
    for f in q.bm.faces:
        f.material_index = q.slot('glass')
    # black rubber trim beading along screen top edge + mounting bolts along base
    trim = K.Part('screen_trim')
    trim.tube(t, 0.0035, 'trim', seg=8, cap0=True, cap1=True)
    for i in (3, 8, 13, 18, 23):
        bx, by, bz = b[i]
        trim.cylinder('chrome', (bx, by - 0.002, bz - 0.002), (bx, by + 0.004, bz + 0.003), 0.004, seg=8)
    return p, q, trim


def lamp_face(x, y):
    return 0.821 - 0.77 * (x - 0.02) - 0.24 * (y - lamp_y(x, 0))


def lamp_y(x, t):
    return K.lerp(0.700 + 0.15 * (x - 0.02), 0.767 + 0.19 * (x - 0.02), t)


LAMP_X0, LAMP_X1 = 0.021, 0.122
LAMP_BEZEL = (0.07, 0.16)


def lamp_ring(x0, x1, grow=(0.0, 0.0)):
    cx, cy = (x0 + x1) / 2, lamp_y((x0 + x1) / 2, 0.5)
    ring = [(K.lerp(x0, x1, t / 12), 0.0) for t in range(13)] + [(x1, t / 5) for t in range(1, 6)] + \
           [(K.lerp(x1, x0, t / 12), 1.0) for t in range(1, 13)] + [(x0, 1 - t / 5) for t in range(1, 5)]
    out = []
    for x, t in ring:
        y = lamp_y(x, t)
        out.append((x + (x - cx) * grow[0], y + (y - cy) * grow[1]))
    return out


def cockpit(surf):
    p = K.Part('cockpit')
    top = [(z, y) for z, y in OUTLINE[OUTLINE.index((0.637, 0.741)):OUTLINE.index((0.122, 0.668)) + 1]]
    for sgn in (1, -1):
        rows = [[], []]
        for z, y in K.resample(top, 18):
            h = surf.hit((0.0, y - 0.006, z), (-sgn * 1.0, 0.0, 0.0))
            xo = abs(h[0][0]) if h is not None else 0.2
            rows[0].append((sgn * (xo - 0.002), y - 0.006, z))
            rows[1].append((sgn * (xo - 0.05), y - 0.012, z))
        p.grid(rows, 'paint', flip=sgn < 0)
    # black inner airbox & radiator cap
    p.obox('engine', (0.0, 0.64, 0.43), (0.30, 0.15, 0.40), bevel=0.02)
    p.cylinder('chrome', (-0.06, 0.715, 0.27), (-0.06, 0.752, 0.27), 0.022, seg=16)
    # iconic MC21 3-gauge white-face instrument cluster + chrome dial bezels
    P.dash_panel(p, (0.0, 0.945, 0.418), (0.255, 0.122), math.radians(52), mat='dash')
    # steel fairing stay tubular subframe inside nose
    for sgn in (1, -1):
        p.tube([(0.0, 0.84, 0.43), (sgn * 0.18, 0.93, 0.46)], 0.007, 'trim', seg=10)
    return p


def cut_lamp_openings(p):
    import bmesh
    surf = K.Surface(K.bvh_of_parts([p]))
    for sgn in (1, -1):
        poly = [(sgn * x, y) for x, y in lamp_ring(LAMP_X0, LAMP_X1, LAMP_BEZEL)]
        K.cut_outline(p.bm, poly, 'front', side=1, min_facing=0.05)
        dead = K.faces_in(p.bm, poly, 'front', side=1, min_facing=0.05)
        bmesh.ops.delete(p.bm, geom=dead, context='FACES')
    return surf


def lamps(m, surf):
    p = K.Part('lamps')
    hl = K.Part('headlamp')
    x0, x1 = LAMP_X0, LAMP_X1
    nf = 14

    def on_cowl(x, y, depth):
        h = surf.hit((x, y, 1.5), (0, 0, -1))
        if h is None:
            return np.array([x, y, lamp_face(abs(x), y)])
        q, n = h
        if n[2] < 0:
            n = -n
        return q - n * depth

    for sgn in (1, -1):
        rim = [on_cowl(sgn * x, y, -0.0006) for x, y in lamp_ring(x0, x1, LAMP_BEZEL)]
        lip = [on_cowl(sgn * x, y, 0.009) for x, y in lamp_ring(x0, x1, LAMP_BEZEL)]
        seat = [on_cowl(sgn * x, y, 0.009) for x, y in lamp_ring(x0, x1)]
        p.loft([rim, lip, seat], 'trim', closed=True, flip=sgn < 0)
        rows = []
        for j in range(9):
            t = j / 8
            row = []
            for i in range(nf * 2 + 1):
                x = K.lerp(x0, x1, i / (nf * 2))
                row.append(tuple(on_cowl(sgn * x, lamp_y(x, t), 0.0065)))
            rows.append(row)
        faces, vs = hl.grid(rows, 'headlight', smooth=True, flip=sgn > 0)
        uv = {vs[j][i]: (i / (nf * 2), j / 8) for j in range(9) for i in range(nf * 2 + 1)}
        for f in faces:
            for lp in f.loops:
                lp[hl.uv].uv = uv[lp.vert]
        # front flush amber indicator with black rubber gasket base
        c = np.array([sgn * 0.208, 0.625, 0.505])
        ax = ((1, 0, 0.35 * sgn), (0, 1, 0), (-0.35 * sgn, 0, 1))
        p.obox('trim', tuple(c - [sgn * 0.004, 0, 0]), (0.026, 0.048, 0.080), axes=ax, bevel=0.012, seg=3)
        p.obox('indicator', tuple(c + [sgn * 0.003, 0, 0]), (0.028, 0.042, 0.072), axes=ax, bevel=0.013, seg=3)
    return p, hl


# ---------------------------------------------------------------- livery

NOSE_RED = [(0.536, 0.925), (0.60, 0.85), (0.645, 0.79), (0.651, 0.735), (0.762, 0.695), (0.772, 0.71), (0.746, 0.785),
            (0.651, 0.862)]
SIDE_BLUE = [(0.146, 0.661), (0.318, 0.54), (0.465, 0.411), (0.587, 0.541)]
SIDE_RED_UP = [(0.137, 0.663), (0.316, 0.54), (0.46, 0.40), (0.289, 0.457), (-0.018, 0.59)]
SIDE_RED_LOW = [(-0.053, 0.57), (0.433, 0.366), (0.446, 0.268), (0.39, 0.29), (0.29, 0.36), (0.168, 0.411), (0.053, 0.466),
                (-0.103, 0.543)]
LOW_STRIPE = [(-0.045, 0.474), (0.163, 0.356), (0.213, 0.326), (0.378, 0.209), (0.52, 0.13), (0.518, 0.098), (0.33, 0.18),
              (0.175, 0.324)]
TANK_RED = [(-0.062, 0.916), (0.223, 0.766), (0.34, 0.79), (0.34, 1.05), (-0.062, 1.05)]
TAIL_RED_A = [(-0.068, 0.656), (-0.071, 0.689), (-0.102, 0.712), (-0.192, 0.735), (-0.275, 0.71), (-0.42, 0.757),
              (-0.345, 0.709), (-0.15, 0.626)]
TAIL_RED_B = [(-0.36, 0.80), (-0.37, 0.823), (-0.527, 0.87), (-0.526, 0.829), (-0.508, 0.796), (-0.489, 0.79), (-0.489, 0.809)]
TAIL_STRIPE = [(-0.483, 0.763), (-0.366, 0.673), (-0.307, 0.649), (-0.258, 0.601), (-0.2, 0.608), (-0.2, 0.627)]


def livery(fa, tk, tail):
    """tricolour cuts using 'livery_red' (never overwritten by CarModel.ts) & clean decals"""
    for poly in (NOSE_RED, SIDE_RED_UP, SIDE_RED_LOW, LOW_STRIPE):
        K.paint_region(fa, poly, 'side', 'livery_red', side=-1, min_facing=-1.01)
    K.paint_region(fa, SIDE_BLUE, 'side', 'accent2', side=-1, min_facing=-1.01)
    K.paint_region(fa, [(-0.024, 0.68), (0.024, 0.68), (0.024, 0.80), (-0.024, 0.80)], 'front', 'livery_red', side=1)
    K.paint_region(tk, TANK_RED, 'side', 'livery_red', side=-1, min_facing=-1.01)
    for poly in (TAIL_RED_A, TAIL_RED_B, TAIL_STRIPE):
        K.paint_region(tail, poly, 'side', 'livery_red', side=-1, min_facing=-1.01)
    d = K.Part('decals')
    sf = K.Surface(K.bvh_of_parts([fa]))
    st = K.Surface(K.bvh_of_parts([tk]))
    for side in (-1, 1):
        mir = (lambda s, t: (s, t)) if side < 0 else (lambda s, t: (-s, t))
        k = -side
        L.text(d, sf, 'HONDA', mir(0.1425, 0.294), (0.804, -0.593 * k), 0.062, 'logo2', side, stroke=0.2, gap=0.22)
        # Keep the full lettering inside the accent panel, clear of the leading edge and fastener.
        L.text(d, sf, 'NSR', mir(0.383, 0.560), (1.0, -0.24 * k), 0.042, 'logo', side, stroke=0.225, gap=0.12, shear=0.32, join=True)
        c = mir(0.143, 0.858)
        feathers = []
        for i in range(5):
            y0 = -0.012 + i * 0.0058
            x0 = -0.024 + i * 0.0025
            ln = 0.020 + i * 0.0065
            q = [(x0, y0), (x0 + ln, y0 + 0.0055), (x0 + ln + 0.002, y0 + 0.0092), (x0, y0 + 0.0034)]
            feathers.append([(c[0] + qx, c[1] + qy) for qx, qy in q])
        L.decal_polys(d, st, feathers, side, 'logo')
        L.text(d, st, 'HONDA', mir(0.140, 0.828), (1.0, 0.0), 0.011, 'logo', side, stroke=0.2)
    return d


# ---------------------------------------------------------------- tank, seat, tail

T_Z = [0.31, 0.26, 0.16, 0.06, -0.04, -0.10, -0.14, -0.17]
T_TOP = _f(list(zip(T_Z, [0.86, 0.915, 0.937, 0.943, 0.942, 0.925, 0.885, 0.81])))
T_BOT = _f(list(zip(T_Z, [0.78, 0.745, 0.72, 0.715, 0.715, 0.72, 0.725, 0.73])))
T_W = _f(list(zip(T_Z, [0.10, 0.16, 0.188, 0.19, 0.178, 0.16, 0.145, 0.13])))


def tank(m):
    p = K.Part('tank')
    zs = list(np.linspace(0.31, -0.17, 34))
    P.closed_loft(p, zs, lambda z: P.superellipse(0.0, (T_TOP(z) + T_BOT(z)) / 2, T_W(z),
                                                   (T_TOP(z) - T_BOT(z)) / 2, (T_TOP(z) - T_BOT(z)) / 2, 2.4, 3.5, n=42),
                  n=42, mat='paint')
    # aircraft-style flush aluminium fuel filler cap with 6 Allen bolts & keyhole flap
    cap = K.Part('tank_cap')
    cy, cz = T_TOP(0.13), 0.13
    cap.cylinder('frame', (0.0, cy - 0.004, cz), (0.0, cy + 0.005, cz), 0.046, seg=28)
    cap.cylinder('frame2', (0.0, cy + 0.004, cz), (0.0, cy + 0.007, cz), 0.030, seg=24)
    cap.obox('chrome', (0.0, cy + 0.0075, cz - 0.004), (0.012, 0.003, 0.022), bevel=0.001)
    for k in range(6):
        a = 2 * math.pi * k / 6
        cap.cylinder('chrome', (0.038 * math.cos(a), cy + 0.004, cz + 0.038 * math.sin(a)),
                     (0.038 * math.cos(a), cy + 0.0075, cz + 0.038 * math.sin(a)), 0.0032, seg=6)
    return p, cap


S_Z = [-0.15, -0.22, -0.30, -0.38, -0.46, -0.54]
S_TOP = _f(list(zip(S_Z, [0.765, 0.785, 0.81, 0.828, 0.836, 0.84])))
S_W = _f(list(zip(S_Z, [0.10, 0.118, 0.128, 0.13, 0.128, 0.122])))

TL_Z = [-0.17, -0.30, -0.42, -0.48, -0.515, -0.55, -0.60, -0.66, -0.74, -0.82, -0.90, -0.935]
TL_TOP = _f(list(zip(TL_Z, [0.72, 0.735, 0.75, 0.78, 0.875, 0.943, 0.963, 0.978, 0.997, 1.01, 1.014, 0.995])))
TL_BOT = _f(list(zip(TL_Z, [0.585, 0.585, 0.59, 0.597, 0.605, 0.615, 0.63, 0.655, 0.70, 0.75, 0.80, 0.835])))
TL_W = _f(list(zip(TL_Z, [0.14, 0.142, 0.142, 0.14, 0.138, 0.136, 0.132, 0.127, 0.12, 0.112, 0.102, 0.092])))


def seat_tail(m):
    seat = K.Part('seat')
    zs = list(np.linspace(-0.15, -0.54, 18))
    P.closed_loft(seat, zs, lambda z: P.superellipse(0.0, S_TOP(z) - 0.04, S_W(z), 0.04, 0.03, 2.8, 4.0, n=32), n=32, mat='seat')
    tail = K.Part('tail')
    zs = list(np.linspace(-0.17, -0.935, 44))
    P.closed_loft(tail, zs, lambda z: P.superellipse(0.0, (TL_TOP(z) + TL_BOT(z)) / 2, TL_W(z), (TL_TOP(z) - TL_BOT(z)) / 2,
                                                       (TL_TOP(z) - TL_BOT(z)) / 2, 4.0, 3.2, n=42), n=42, mat='paint')
    for f in tail.bm.faces:
        c = K.G(f.calc_center_median())
        n = K.G(f.normal)
        if -0.60 < c[2] < -0.47 and c[1] > 0.81 and n[2] > 0.35 and abs(c[0]) < 0.105:
            f.material_index = tail.slot('seat')
    # UV-mapped fluted twin-bulb MC21 taillight sitting proud of its recessed bezel
    lamp = K.Part('taillamp')
    rows = []
    for j in range(5):
        y = K.lerp(0.845, 0.897, j / 4)
        rows.append([(K.lerp(0.082, -0.082, i / 12), y, -0.946 - 0.008 * math.cos(math.pi * (i / 12 - 0.5)) ** 2) for i in range(13)])
    faces, vs = lamp.grid(rows, 'taillight')
    P._orient(lamp, faces, (0, 0, -1), lambda f: True)
    for f in faces:
        for lp in f.loops:
            j = next(jj for jj, row in enumerate(vs) if lp.vert in row)
            lp[lamp.uv].uv = (vs[j].index(lp.vert) / 12, j / 4)
    ltrim = K.Part('taillamp_trim')
    ltrim.obox('trim', (0.0, 0.871, -0.928), (0.184, 0.068, 0.022), bevel=0.008, seg=2)
    for sgn in (1, -1):
        ltrim.tube([(sgn * 0.055, 0.79, -0.90), (sgn * 0.148, 0.79, -0.922)], 0.0065, 'trim', seg=10)
        ltrim.obox('trim', (sgn * 0.155, 0.79, -0.922), (0.028, 0.030, 0.048), bevel=0.010, seg=2)
        ltrim.obox('indicator', (sgn * 0.162, 0.79, -0.934), (0.028, 0.026, 0.026), bevel=0.010, seg=3)
    # under-tail mudflap + UV-mapped licence plate + rear reflector (tucked cleanly under tail)
    hold = K.Part('plate_holder')
    P.beam_path(hold, [(0.0, 0.81, -0.82), (0.0, 0.77, -0.89), (0.0, 0.715, -0.948)], 0.125, 0.012, 'trim', n=6, r=0.25)
    P.licence_plate(hold, (0.0, 0.688, -0.968), math.radians(30), w=0.175, h=0.115)
    return seat, tail, lamp, ltrim, hold


# ---------------------------------------------------------------- frame, swingarm, engine, exhaust

def chassis(m):
    p = K.Part('frame')
    for sgn in (1, -1):
        x = sgn * 0.125
        # extruded pentagonal twin-spar beams + cast pivot sections
        P.beam_path(p, [(sgn * 0.06, 0.80, 0.43), (x, 0.775, 0.33), (x, 0.70, 0.12), (x, 0.62, -0.06), (x, 0.55, -0.14),
                        (x, 0.42, -0.17), (x, 0.28, -0.16)], 0.040, [0.072, 0.112, 0.122, 0.120, 0.102, 0.092, 0.082],
                    'frame', n=22, r=0.14)
        # weld bead collar where cast head meets extruded spar
        p.obox('frame2', (sgn * 0.092, 0.788, 0.382), (0.046, 0.092, 0.024), bevel=0.008)
        # recessed engine-mount & swingarm-pivot bolts
        p.cylinder('chrome', (sgn * 0.142, PIVOT[1], PIVOT[2]), (sgn * 0.160, PIVOT[1], PIVOT[2]), 0.015, seg=12)
        p.cylinder('trim', (sgn * 0.159, PIVOT[1], PIVOT[2]), (sgn * 0.162, PIVOT[1], PIVOT[2]), 0.008, seg=6)
        p.cylinder('chrome', (sgn * 0.142, 0.54, -0.135), (sgn * 0.156, 0.54, -0.135), 0.010, seg=6)
        # tubular aluminium seat subframe
        P.beam_path(p, [(sgn * 0.11, 0.62, -0.10), (sgn * 0.10, 0.70, -0.45), (sgn * 0.08, 0.77, -0.80)], 0.022, 0.030, 'frame2', n=10)
        P.beam_path(p, [(sgn * 0.11, 0.44, -0.17), (sgn * 0.10, 0.62, -0.42)], 0.020, 0.022, 'frame2', n=6)
    p.cylinder('frame', tuple(ST.at_y(0.69)), tuple(ST.at_y(0.855)), 0.034, seg=20)
    # iconic gull-arm swingarm (left straight, right arched high over right expansion chamber)
    sw = K.Part('swingarm')
    P.beam_path(sw, [(0.118, PIVOT[1], PIVOT[2]), (0.116, 0.345, -0.40), (0.112, RR + 0.01, RZ + 0.03)],
                [0.038, 0.036, 0.029],
                [0.078, 0.072, 0.052], 'frame', n=14, r=0.16)
    P.beam_path(sw, [(-0.115, PIVOT[1], PIVOT[2]), (-0.125, 0.44, -0.30), (-0.125, 0.47, -0.41), (-0.118, 0.42, -0.52),
                     (-0.108, 0.335, -0.62), (-0.105, RR + 0.01, RZ + 0.03)],
                0.042, [0.082, 0.102, 0.106, 0.092, 0.072, 0.052], 'frame', n=24, r=0.16)
    P.beam_path(sw, [(0.113, 0.332, -0.29), (0.052, 0.336, -0.29), (-0.11, 0.40, -0.29)], 0.044, 0.057, 'frame', n=6)
    for sgn in (1, -1):
        block = 0.109 if sgn > 0 else -0.106
        sw.obox('frame2', (block, RR, RZ), (0.026 if sgn > 0 else 0.032, 0.052, 0.078), bevel=0.008, seg=2)
        sw.cylinder('chrome', (sgn * 0.116, RR, RZ), (sgn * 0.130, RR, RZ), 0.014, seg=6)
        # chain tensioner adjuster bolts
        sw.cylinder('chrome', (sgn * 0.106, RR, RZ - 0.038), (sgn * 0.106, RR, RZ - 0.056), 0.0045, seg=6)
    # Pro-Link coiled mono-shock with red coil spring & gold piggyback reservoir
    P.rear_shock(sw, (0.0, 0.33, -0.29), (0.0, 0.61, -0.17), spring_mat='shock_spring', body_mat='shock_body',
                 r_spring=0.030, wire_r=0.0058, coils=8.0, reservoir=True)
    # 3D roller-link drive chain & toothed 40T sprocket
    rear, radius, x, teeth = (0.0, RR, RZ), 0.09, 0.085, 40
    P.chain(sw, (0.0, 0.33, -0.07), 0.040, rear, radius, x, teeth=teeth)
    P.sprocket(sw, rear, x, radius, teeth=teeth)
    # rear-set heel guards, knurled pegs & forged brake/shift pedals + linkage
    for sgn in (1, -1):
        P.peg(sw, (sgn * RIDER_PEG[0], *RIDER_PEG[1:]), sgn, mat='chrome', pedal=True)
        sw.obox('frame', (sgn * 0.163, 0.425, -0.245), (0.008, 0.17, 0.11),
                axes=((1, 0, 0), (0, 0.94, -0.34), (0, 0.34, 0.94)), bevel=0.003, seg=2)
        # silencer hanger strap from pillion subframe to silencer clamp
        sw.tube([(sgn * 0.11, 0.72, -0.68), (sgn * 0.168, 0.635, -0.78)], 0.007, 'frame2', seg=8)
    return p, sw


def engine(m):
    p = K.Part('engine')
    p.box('engine', -0.12, 0.12, 0.17, 0.42, -0.13, 0.22, bevel=0.03, seg=3)
    # 90-degree V-twin cylinders + finned heads + spark plug caps
    p.box('engine', -0.082, 0.082, 0.36, 0.50, 0.18, 0.37, bevel=0.02)
    p.box('engine', -0.082, 0.082, 0.40, 0.62, -0.02, 0.13, bevel=0.02)
    # sculpted dry-clutch cover (right) & alternator cover (left) with bolt rings
    for sgn in (1, -1):
        p.revolve('engine', [(0.092, 0.0), (0.092, 0.010), (0.082, 0.020), (0.056, 0.026), (0.0, 0.027)],
                  (sgn * 0.12, 0.30, 0.04), axis=(sgn, 0, 0), seg=28)
        for k in range(8):
            a = 2 * math.pi * k / 8
            q = (sgn * 0.132, 0.30 + 0.078 * math.sin(a), 0.04 + 0.078 * math.cos(a))
            p.cylinder('chrome', q, (q[0] + sgn * 0.006, q[1], q[2]), 0.0042, seg=6)
    # folding kickstarter arm tucked along right side
    P.pipe(p, [(-0.145, 0.32, -0.08), (-0.175, 0.34, -0.11), (-0.172, 0.46, -0.10)], 0.0085, mat='chrome', seg=10)
    # curved aluminium radiator with PBR fin core + side tanks + rubber coolant hoses
    p.box('radiator', -0.165, 0.165, 0.34, 0.69, 0.375, 0.408, bevel=0.006)
    for sgn in (1, -1):
        p.obox('frame2', (sgn * 0.172, 0.515, 0.39), (0.022, 0.355, 0.044), bevel=0.006)
        P.pipe(p, [(sgn * 0.165, 0.62, 0.37), (sgn * 0.155, 0.54, 0.25), (sgn * 0.125, 0.44, 0.12)], 0.013, mat='trim', seg=10)
    return p


def exhaust(m):
    """multi-cone welded two-stroke expansion chambers + twin riveted aluminium silencers"""
    p = K.Part('chambers')
    rad = [(0, 0.022), (0.12, 0.032), (0.30, 0.052), (0.50, 0.052), (0.64, 0.032), (0.71, 0.017), (1.0, 0.017)]
    r_pts = [(-0.03, 0.55, -0.04), (-0.06, 0.42, -0.07), (-0.085, 0.27, -0.10), (-0.10, 0.19, -0.18), (-0.12, 0.17, -0.28),
             (-0.135, 0.205, -0.36), (-0.15, 0.33, -0.47), (-0.163, 0.47, -0.597), (-0.168, 0.53, -0.65)]
    l_pts = [(0.0, 0.40, 0.33), (0.03, 0.26, 0.35), (0.06, 0.195, 0.22), (0.09, 0.185, 0.02), (0.11, 0.18, -0.16),
             (0.125, 0.18, -0.28), (0.135, 0.205, -0.36), (0.15, 0.33, -0.47), (0.163, 0.47, -0.597), (0.168, 0.53, -0.65)]
    P.pipe(p, r_pts, rad, mat='chamber', seg=20, cap1=False)
    P.pipe(p, l_pts, [(0, 0.022), (0.1, 0.032), (0.25, 0.052), (0.52, 0.052), (0.66, 0.032), (0.73, 0.017), (1.0, 0.017)],
           mat='chamber', seg=20, cap1=False)
    sil = K.Part('exhaust_silencers')
    for sgn in (1, -1):
        P.silencer(sil, (sgn * 0.17, 0.528, -0.646), (sgn * 0.17, 0.728, -0.921), 0.040, 0.044,
                   mat='exhaust', cap_mat='chrome', seg=28, oval=1.08, end_cap=0.018, tip_r=0.018, strap_s=0.46)
    return p, sil


# ---------------------------------------------------------------- steering assembly, wheels

def steer_parts(m):
    p = K.Part('forks')
    legx = 0.098
    top_t = (0.865 - RF) / ST.axis[1]
    bot_t = (0.70 - RF) / ST.axis[1]
    for sgn in (1, -1):
        x = sgn * legx
        # cast lower slider + dust seal lip + chrome upper stanchion + preload adjuster cap
        p.cylinder('fork_low', tuple(ST.leg_point(-0.035, x)), tuple(ST.leg_point(0.268, x)), 0.031, seg=22)
        p.cylinder('trim', tuple(ST.leg_point(0.265, x)), tuple(ST.leg_point(0.282, x)), 0.0315, seg=22)
        p.cylinder('fork', tuple(ST.leg_point(0.26, x)), tuple(ST.leg_point(top_t + 0.028, x)), 0.0205, seg=22)
        p.cylinder('gold', tuple(ST.leg_point(top_t + 0.026, x)), tuple(ST.leg_point(top_t + 0.038, x)), 0.0185, seg=14)
        p.obox('fork_low', tuple(ST.leg_point(0.0, x) + np.array([0, -0.01, -0.01])), (0.052, 0.072, 0.062), bevel=0.012, seg=3)
        # lower fork pinch bolts
        p.cylinder('chrome', tuple(ST.leg_point(-0.018, x) + [0, 0, 0.026]), tuple(ST.leg_point(-0.018, x) + [0, 0, 0.035]), 0.005, seg=6)
    for t, th in ((bot_t, 0.035), (top_t, 0.022)):
        c = ST.leg_point(t, 0) - ST.fwd * ST.offset * 0.5
        p.obox('frame2' if th > 0.03 else 'frame', tuple(c), (2 * legx + 0.072, th, 0.078),
               axes=((1, 0, 0), ST.axis, ST.fwd), bevel=0.012, seg=3)
    # machined steering stem nut & ignition switch barrel
    p.cylinder('chrome', tuple(ST.at_y(0.878)), tuple(ST.at_y(0.896)), 0.020, seg=6)
    p.cylinder('trim', tuple(ST.at_y(0.875) + ST.fwd * 0.036), tuple(ST.at_y(0.902) + ST.fwd * 0.036), 0.015, seg=14)
    ST.top_leg = [ST.leg_point(top_t - 0.035, legx), ST.leg_point(top_t - 0.035, -legx)]
    grips = [(0.30, 0.845, 0.325), (-0.30, 0.845, 0.325)]
    for sgn, g in ((1, grips[0]), (-1, grips[1])):
        P.clip_on(p, ST, sgn, g, reservoir=True)
    # smooth high-res red front mudguard ('livery_red' so it stays Fighting Red in-game!)
    mg = K.Part('mudguard')
    rows = []
    rad = RF + 0.022
    for k in range(25):
        a = math.radians(-38 + 98 * k / 24)
        d = np.array([0, math.cos(a), math.sin(a)])
        w = 0.066 - 0.012 * (k / 24) ** 2
        half_c = [
            (w, rad - 0.035), (w * 0.96, rad - 0.016), (w * 0.85, rad),
            (w * 0.45, rad + 0.007), (0.0, rad + 0.009),
            (-w * 0.45, rad + 0.007), (-w * 0.85, rad),
            (-w * 0.96, rad - 0.016), (-w, rad - 0.035),
        ]
        rows.append([tuple(ST.axle + d * rr + np.array([xx, 0, 0])) for xx, rr in half_c])
    faces, _ = mg.grid(rows, 'livery_red')
    P._orient(mg, faces, (0, 1, 0), lambda f: K.G(f.calc_center_median())[1] > ST.axle[1] + 0.2)
    mgi = inner_skin(mg, 0.003)
    return p, mg, mgi, grips


def wheels(m, wf_node, sf_node, wr_node, sr_node):
    sp = K.Part('wheel_front')
    P.tyre(sp, ST.axle, RF, WF, seg=64)
    P.rim(sp, ST.axle, 0.076, spokes=6, style='straight', spoke_w=0.021, spoke_depth=0.026, seg=64,
          mounts=(0.062, 0.062), axle=(0.076, 0.076))
    for sgn in (1, -1):
        P.floating_disc(sp, ST.axle, sgn * 0.066, 0.138, 0.096, carrier='disc_carrier', bobbin='chrome',
                        bolt='chrome', arms=6, bobbins=10, hub=(0.038, 0.064), hub_bolts=6, wave=0.0, n=72)
    cal = K.Part('calipers_front')
    for sgn in (1, -1):
        yoke_pt = ST.leg_point(0.36, sgn * 0.085)
        P.caliper(cal, ST.axle, sgn * 0.066, 0.138, 135, side=sgn, pots=4, line_to=tuple(yoke_pt))
    sp.build(sf_node, m.mats, sharp=35)
    cal.build(wf_node, m.mats, sharp=35)
    rp = K.Part('wheel_rear')
    rc = np.array([0.0, RR, RZ])
    P.tyre(rp, rc, RR, WR, seg=64)
    P.rim(rp, rc, 0.114, spokes=6, style='straight', spoke_w=0.023, spoke_depth=0.030, seg=64,
          mounts=(0.082, 0.068), axle=(0.1, 0.096))
    P.floating_disc(rp, rc, -0.072, 0.110, 0.078, carrier='disc_carrier', bobbin='chrome', bolt='chrome',
                    arms=5, bobbins=0, hub=(0.036, 0.056), hub_bolts=5, wave=0.0, n=64)
    cal = K.Part('caliper_rear')
    P.caliper(cal, rc, -0.072, 0.110, 115, size=(0.030, 0.085, 0.048), side=-1, pots=2, axle_block=0.095)
    rp.build(sr_node, m.mats, sharp=35)
    cal.build(wr_node, m.mats, sharp=35)


# ---------------------------------------------------------------- the whole bike

def build(o=None):
    o = o or {}
    m = materials(o.get('paint', '#f2f2ee'))
    root = K.node('nsr250r')
    body = K.node('body', root)
    steer = K.node('steer', body, origin=tuple(ST.head), y_axis=tuple(ST.axis))
    wf = K.node('wheel_f', steer, origin=tuple(ST.axle))
    sf = K.node('spin_f', wf, origin=tuple(ST.axle))
    wr = K.node('wheel_r', body, origin=(0, RR, RZ))
    sr = K.node('spin_r', wr, origin=(0, RR, RZ))
    fa, fai, fae, fab, nose = fairing(m)
    sc, sci, sct = screen(m)
    lp, hl = lamps(m, nose)
    tk, tcap = tank(m)
    seat, tail, tlamp, ltrim, hold = seat_tail(m)
    fr, sw = chassis(m)
    en = engine(m)
    ch, sil = exhaust(m)
    forks, mg, mgi, grips = steer_parts(m)
    mir = K.Part('mirrors')
    for sgn in (1, -1):
        P.mirror(mir, (sgn * 0.21, 0.95, 0.45), (sgn * 0.27, 1.04, 0.435), size=(0.13, 0.065, 0.045))
    dec = livery(fa, tk, tail)
    cp = cockpit(nose)
    for part in (fa, tk, tail):
        part.build(body, m.mats, sharp=65)
    for part in (fai, fae, fab, sc, sci, sct, lp, hl, tcap, seat, tlamp, ltrim, hold, fr, sw, en, ch, mir, dec, cp):
        part.build(body, m.mats, sharp=38)
    sil.build(body, m.mats, sharp=40)
    for part in (forks, mg, mgi):
        part.build(steer, m.mats, sharp=42)
    wheels(m, wf, sf, wr, sr)
    if o.get('rider', True):
        rn = K.node('rider', body)
        rp = K.Part('rider_body')
        info = RD.build(rp, {'hip': (0, 0.895, -0.39), 'grips': grips, 'bar_roots': ST.top_leg,
                             'peg': RIDER_PEG, 'foot_out': 0.055,
                             'reach': 0.46, 'look': 0.06})
        print('RIDER lean', round(info['lean_deg'], 1))
        rp.build(rn, m.mats, sharp=60)
    K.finalize_bike(root)
    import bpy
    bpy.context.view_layer.update()
    K.report(root)
    lamps_ = K.lamp_report(root)
    return root, m.mats, lamps_


if __name__ == '__main__':
    import bike_main
    bike_main.run(build)
