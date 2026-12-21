"""
Kawasaki Ninja H2 (2015-, road bike) for TOUGE NOCTURNE, game id `ninjah2`: high-realism remodel of the supercharged
inline four in a welded green steel trellis frame, 3K carbon-fibre fender/ram-air duct/chin trims, mirror-coated
layered origami bodywork with lime green stripes, single-sided swingarm with 3D roller chain, exposed supercharger &
cast clutch/sight-glass detail, coiled Öhlins-style rear shock, star 5-spoke split Y-wheels with 330 mm drilled petal
discs & radial Brembo-style monobloc calipers, octagonal brushed stainless canister with stamped heat shield, boost LCD
dash, and sculpted tucked racer.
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

WB = 1.455
RF, RR = 0.300, 0.326           # 120/70ZR17, 200/55ZR17
WF, WR = 0.120, 0.200
FZ, RZ = WB / 2, -WB / 2
RIDER_PEG = (0.17, 0.434, -0.274)
ST = P.Steering(WB, RF, 24.9, 0.103, 0.86)
PIVOT = np.array([0.0, 0.43, -0.145])


def _tex(name, non_colour=False):
    import bpy
    img = bpy.data.images.load(os.path.join(HERE, '..', 'textures', 'ninjah2', name), check_existing=True)
    if non_colour:
        img.colorspace_settings.name = 'Non-Color'
    return img


def materials(paint='#64686e'):
    m = K.Materials()
    K.add_common_pbr(m)
    K.set_rider_pbr(m, suit='#16181c', trim='#55c81e', helmet='#17191d', helmet2='#55c81e')
    # Mirror-coated spark black (live 'paint' keeps bareMetal mirror coat in game!)
    m.add('paint', paint, metallic=1.0, roughness=0.05, coat=1.0, coat_rough=0.03)
    # Renamed from 'accent' -> 'livery_green' (vertex_ao=False so green pin stripes stay bright)
    m.add('livery_green', '#55c81e', metallic=0.25, roughness=0.20, coat=1.0, coat_rough=0.04, vertex_ao=False)
    m.add('glass', '#59636c', metallic=0.35, roughness=0.03)
    m.add('trim', '#131417', roughness=0.52)
    m.add('housing', '#2a2c30', metallic=1.0, roughness=0.20)
    m.add('frame', '#3cc228', metallic=0.65, roughness=0.18, coat=0.9, coat_rough=0.05)   # metallic Kawasaki green trellis
    f2b, f2o, f2n = K.pbr_metal('h2_f2', '#1d1e22', roughness=0.34, metallic=0.95, style='cast', seed=71)
    m.add('frame2', '#1d1e22', metallic=0.95, roughness=0.34, image=f2b, orm=f2o, normal=f2n, normal_strength=0.22)
    m.add('arm', '#212226', metallic=0.95, roughness=0.32, image=f2b, orm=f2o, normal=f2n, normal_strength=0.24)
    eb, eo, en = K.pbr_metal('h2_eng', '#3a3c42', roughness=0.38, metallic=0.75, style='cast', seed=72)
    m.add('engine', '#3a3c42', metallic=0.75, roughness=0.38, image=eb, orm=eo, normal=en, normal_strength=0.28)
    e2b, e2o, e2n = K.pbr_metal('h2_eng2', '#b4b8be', roughness=0.22, metallic=1.0, style='brushed', seed=73)
    m.add('engine2', '#b4b8be', metallic=1.0, roughness=0.22, image=e2b, orm=e2o, normal=e2n, normal_strength=0.16)
    e3b, e3o, e3n = K.pbr_metal('h2_eng3', '#62666c', roughness=0.30, metallic=0.84, style='cast', seed=74)
    m.add('engine3', '#62666c', metallic=0.84, roughness=0.30, image=e3b, orm=e3o, normal=e3n, normal_strength=0.24)
    exb, exo, exn = K.pbr_metal('h2_exh', '#56595e', roughness=0.18, metallic=1.0, style='brushed', seed=75)
    m.add('exhaust', '#56595e', metallic=1.0, roughness=0.18, image=exb, orm=exo, normal=exn, normal_strength=0.16)
    chb, cho, chn = K.pbr_metal('h2_chmb', '#b89c68', roughness=0.22, metallic=1.0, style='brushed', seed=76)
    m.add('chamber', '#b89c68', metallic=1.0, roughness=0.22, image=chb, orm=cho, normal=chn, normal_strength=0.16)
    m.add('duct', '#141518', metallic=0.15, roughness=0.14, coat=1.0)
    m.add('chrome', '#e4e7ec', metallic=1.0, roughness=0.05)
    m.add('headlight', '#e8ecf2', metallic=0.0, roughness=0.08, image=_tex('headlight.png'))
    m.add('taillight', '#ffffff', roughness=0.16, image=_tex('taillight.png'))
    m.add('indicator', '#e2881a', metallic=0.15, roughness=0.16, coat=0.9)
    m.add('rim', '#18191c', metallic=0.68, roughness=0.26, coat=0.5)
    m.add('rim_stripe', '#5fd326', roughness=0.26, coat=0.7)
    m.add('disc', '#94989c', metallic=1.0, roughness=0.28, image=_tex('disc.png'), normal=_tex('disc_nrm.png', True), normal_strength=1.4)
    m.add('disc_carrier', '#222428', metallic=0.75, roughness=0.35)
    m.add('gold', '#cba348', metallic=1.0, roughness=0.26)
    m.add('brake', '#bcc0c6', metallic=1.0, roughness=0.28, image=e2b, orm=e2o, normal=e2n, normal_strength=0.5)  # Brembo monobloc
    m.add('chain', '#5a5b5e', metallic=1.0, roughness=0.38)
    m.add('mirror', '#b8c2cc', metallic=1.0, roughness=0.03)
    m.add('plate', '#e8e8e2', roughness=0.42, image=_tex('plate.png'))
    m.add('dash', '#ffffff', roughness=0.16, coat=0.8, image=_tex('dash.png'))
    m.add('fork', '#d8dbe0', metallic=1.0, roughness=0.08)
    m.add('fork_low', '#25262a', metallic=1.0, roughness=0.24)
    m.add('logo', '#d2d6dc', metallic=1.0, roughness=0.16)
    m.add('sc_red', '#c6181c', metallic=0.4, roughness=0.22, coat=0.9)    # supercharger emblem accent
    return m


def _f(pts):
    return K.Pchip(pts)


# ---------------------------------------------------------------- fairing (layered origami panels)

X_TOP = _f([(0.868, 0.0), (0.80, 0.025), (0.70, 0.075), (0.66, 0.092), (0.55, 0.15), (0.45, 0.19), (0.35, 0.20), (0.25, 0.20)])
Y_TOP = _f([(0.868, 0.796), (0.80, 0.845), (0.763, 0.877), (0.66, 0.925), (0.55, 0.95), (0.45, 0.95), (0.35, 0.90), (0.25, 0.85)])
WU = _f([(0.868, 0.03), (0.84, 0.09), (0.80, 0.14), (0.70, 0.18), (0.60, 0.20), (0.50, 0.215), (0.40, 0.22), (0.25, 0.215)])
YU = _f([(0.868, 0.79), (0.84, 0.79), (0.80, 0.80), (0.70, 0.82), (0.60, 0.83), (0.50, 0.83), (0.40, 0.80), (0.25, 0.76)])
WM = _f([(0.868, 0.06), (0.84, 0.13), (0.80, 0.175), (0.75, 0.195), (0.70, 0.21), (0.60, 0.232), (0.50, 0.245), (0.40, 0.25), (0.25, 0.235)])
YM = _f([(0.868, 0.73), (0.84, 0.725), (0.80, 0.72), (0.70, 0.71), (0.60, 0.70), (0.50, 0.68), (0.40, 0.66), (0.25, 0.64)])
WL = _f([(0.868, 0.05), (0.84, 0.11), (0.80, 0.15), (0.70, 0.19), (0.60, 0.215), (0.50, 0.225), (0.40, 0.225), (0.25, 0.22)])
YL = _f([(0.868, 0.66), (0.84, 0.655), (0.80, 0.64), (0.70, 0.60), (0.60, 0.55), (0.50, 0.48), (0.40, 0.42), (0.25, 0.38)])
YB = _f([(0.868, 0.64), (0.80, 0.62), (0.70, 0.58), (0.60, 0.52), (0.50, 0.40), (0.40, 0.33), (0.25, 0.30)])

UPPER = [(0.78, 0.625), (0.79, 0.645), (0.815, 0.69), (0.845, 0.745), (0.872, 0.80), (0.82, 0.842), (0.763, 0.877), (0.66, 0.925),
         (0.56, 0.95), (0.505, 0.955), (0.498, 0.90), (0.502, 0.835), (0.505, 0.826), (0.567, 0.818), (0.653, 0.80),
         (0.715, 0.79), (0.753, 0.785), (0.768, 0.76), (0.775, 0.70), (0.775, 0.64), (0.775, 0.62)]
MID = [(0.505, 0.80), (0.621, 0.785), (0.716, 0.772), (0.761, 0.749), (0.70, 0.72), (0.644, 0.696), (0.524, 0.688),
       (0.421, 0.685), (0.30, 0.697), (0.263, 0.706), (0.346, 0.741), (0.417, 0.766)]
LOW = [(0.358, 0.648), (0.507, 0.611), (0.601, 0.607), (0.70, 0.612), (0.775, 0.624), (0.76, 0.62), (0.70, 0.60),
       (0.644, 0.565), (0.56, 0.51), (0.48, 0.45), (0.40, 0.40), (0.361, 0.37), (0.36, 0.51)]
BASE = [(0.77, 0.80), (0.502, 0.835), (0.50, 0.80), (0.417, 0.766), (0.346, 0.741), (0.263, 0.706), (0.30, 0.697),
        (0.356, 0.692), (0.358, 0.648), (0.36, 0.51), (0.361, 0.37), (0.40, 0.40), (0.48, 0.45), (0.56, 0.51),
        (0.644, 0.565), (0.70, 0.60), (0.76, 0.625), (0.77, 0.63)]


def section(z, s=1.0):
    return [(X_TOP(z) * s, Y_TOP(z)), (WU(z) * s, YU(z)), (WM(z) * s, YM(z)), (WL(z) * s, YL(z)), (0.0, YB(z))]


def section_mid(z, s=1.0):
    ridge = ((K.lerp(WU(z), WM(z), 0.4) + 0.028) * s, K.lerp(YU(z), YM(z), 0.4))
    return [(X_TOP(z) * s, Y_TOP(z)), (WU(z) * s, YU(z)), ridge, (WM(z) * s, YM(z)), (WL(z) * s, YL(z)), (0.0, YB(z))]


def section_low(z, s=1.0):
    crease = ((WM(z) + 0.012) * s, K.lerp(YM(z), YL(z), 0.35))
    return [(X_TOP(z) * s, Y_TOP(z)), (WU(z) * s, YU(z)), (WM(z) * s, YM(z)), crease, ((WL(z) - 0.03) * s, YL(z)), (0.0, YB(z))]


CAMBER = 0.02


def _panel(name, outline, z0, z1, n, scale, mat, sec=None):
    p = K.Part(name)
    zs = list(np.linspace(z0, z1, n))
    sec = sec or section
    P.hull(p, zs, lambda z: sec(z, scale), mat=mat, crease_per=6, camber=CAMBER)
    P.clip_outline(p, list(p.bm.faces), outline)
    P.delete_outside(p, outline)
    return p


def fairing(m):
    p = K.Part('fairing')
    zs = list(np.linspace(0.875, 0.70, 16)) + list(np.linspace(0.69, 0.49, 14))
    P.hull(p, zs, section, mat='paint', crease_per=6, camber=CAMBER)
    P.clip_outline(p, list(p.bm.faces), UPPER)
    P.delete_outside(p, UPPER)
    surf = cut_front_openings(p)
    mid = _panel('fairing_mid', MID, 0.78, 0.25, 30, 1.065, 'paint', sec=section_mid)
    low = _panel('fairing_low', LOW, 0.81, 0.35, 24, 1.0, 'paint', sec=section_low)
    base = _panel('fairing_base', BASE, 0.78, 0.25, 24, 0.95, 'carbon')
    inner = [inner_skin(q, 0.004) for q in (p, mid, low)]
    edges = K.Part('fairing_edges')

    def not_nose(c):
        return not (c[2] > 0.78 and 0.6 < c[1] < 0.78 and abs(c[0]) < 0.19)
    for q in (p, mid, low):
        P.edge_return(edges, q, 0.012, 'carbon', keep=not_nose)
    bolts = K.Part('fairing_bolts')
    sf_m = K.Surface(K.bvh_of_parts([mid, low, p]))
    for sgn in (1, -1):
        P.fasteners(bolts, sf_m, [(0.68, 0.74), (0.52, 0.72), (0.36, 0.71), (0.58, 0.56), (0.42, 0.48), (0.60, 0.88)],
                    sgn, r=0.0045)
    return [p, mid, low, base, edges, bolts] + inner, surf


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
    base = [(0.185, 0.952, 0.47), (0.16, 0.948, 0.53), (0.12, 0.938, 0.60), (0.06, 0.928, 0.645), (0.0, 0.924, 0.665)]
    top = [(0.13, 1.03, 0.385), (0.10, 1.07, 0.395), (0.065, 1.10, 0.41), (0.03, 1.122, 0.42), (0.0, 1.134, 0.426)]
    b = K.catmull(base + [(-x, y, z) for x, y, z in reversed(base[:-1])], 27)
    t = K.catmull(top + [(-x, y, z) for x, y, z in reversed(top[:-1])], 27)
    rows = []
    for k in range(10):
        s = k / 9
        row = []
        for (bx, by, bz), (tx, ty, tz) in zip(b, t):
            q = np.array([K.lerp(bx, tx, s), K.lerp(by, ty, s), K.lerp(bz, tz, s)])
            q[1] += 0.015 * math.sin(math.pi * s) * (1 - abs(bx) / 0.22)
            q[2] += 0.02 * math.sin(math.pi * s) * (1 - abs(bx) / 0.22)
            row.append(tuple(q))
        rows.append(row)
    faces, vs = p.grid(rows, 'glass')
    P._orient(p, faces, (0, 1, 1), lambda f: True)
    q = inner_skin(p, 0.003)
    for f in q.bm.faces:
        f.material_index = q.slot('glass')
    trim = K.Part('screen_trim')
    trim.tube(t, 0.003, 'trim', seg=8, cap0=True, cap1=True)
    for i in (4, 10, 16, 22):
        bx, by, bz = b[i]
        trim.cylinder('chrome', (bx, by - 0.002, bz - 0.002), (bx, by + 0.004, bz + 0.003), 0.0038, seg=8)
    return p, q, trim


# ---------------------------------------------------------------- the nose: projector lamp, ram-air intake, vent

LAMP_HOUSING = [(-0.05, 0.738), (-0.028, 0.765), (0.028, 0.765), (0.05, 0.738), (0.042, 0.69), (0.022, 0.664),
                (-0.022, 0.664), (-0.042, 0.69)]
LAMP_C = (0.0, 0.716)
LAMP_R = 0.029
INTAKE = [(0.064, 0.768), (0.165, 0.748), (0.175, 0.683), (0.07, 0.692)]
FANG = [(x - 0.0045, y - 0.006) for x, y in [(0.066, 0.692), (0.040, 0.700), (0.054, 0.626), (0.074, 0.664)]]
VENT = [(-x, y) for x, y in INTAKE]


def cut_front_openings(p):
    import bmesh
    surf = K.Surface(K.bvh_of_parts([p]))
    for poly in (LAMP_HOUSING, INTAKE, VENT):
        K.cut_outline(p.bm, poly, 'front', side=1, min_facing=0.05)
        dead = K.faces_in(p.bm, poly, 'front', side=1, min_facing=0.05)
        bmesh.ops.delete(p.bm, geom=dead, context='FACES')
    return surf


def nose(m, surf):
    p = K.Part('nose')
    lamp = K.Part('headlamp')

    def on(x, y, depth=0.0):
        h = surf.hit((x, y, 1.5), (0, 0, -1))
        if h is None:
            return np.array([x, y, 0.84 - depth])
        return np.array(h[0]) - np.array([0, 0, depth])

    def recess(poly, depth, mat, back_mat, bezel=None):
        rim = [on(x, y, -0.001) for x, y in K.resample(poly, 32, closed=True)]
        if bezel:
            c2 = np.mean(np.array(rim), axis=0)
            inner = [q + (c2 - q) * np.array([1, 1, 0]) * min(0.3, 0.004 / max(1e-6, np.linalg.norm((c2 - q)[:2])))
                     - np.array([0, 0, 0.003]) for q in rim]
            p.loft([rim, inner], bezel, closed=True, flip=True)
            rim = inner
        back = [q - np.array([0, 0, depth]) for q in rim]
        p.loft([rim, back], mat, closed=True, flip=True)
        c = np.mean(np.array(back), axis=0)
        p.loft([back, [tuple(c)] * len(back)], back_mat, closed=True, flip=True)
        return rim, back

    recess(LAMP_HOUSING, 0.032, 'housing', 'housing', bezel='chrome')
    recess(INTAKE, 0.095, 'carbon', 'mesh', bezel='chrome')
    recess(VENT, 0.055, 'carbon', 'mesh')
    ys = [y for _, y in VENT]
    for k in range(4):
        y = K.lerp(min(ys), max(ys), (k + 0.6) / 4.4)
        xa, xb = -0.068, -0.168
        za, zb = on(xa, y)[2] - 0.006, on(xb, y)[2] - 0.006
        p.obox('carbon', ((xa + xb) / 2, y, (za + zb) / 2 - 0.01), (abs(xb - xa), 0.004, 0.036),
               axes=((1, 0, (za - zb) / abs(xb - xa)), (0, 0.97, 0.25), (0, -0.25, 0.97)), bevel=0.001)
    # 3D domed LED projector lens + machined chrome shroud ring
    c0 = on(LAMP_C[0], LAMP_C[1]) - np.array([0, 0, 0.011])
    p.revolve('chrome', [(LAMP_R * 0.92, -0.003), (LAMP_R * 1.08, -0.003), (LAMP_R * 1.08, 0.003), (LAMP_R * 0.94, 0.003)],
              tuple(c0), axis=(0, 0, 1), seg=36)
    rings_l = []
    for k in range(5):
        s = k / 4
        rr = LAMP_R * s
        dz = 0.008 * math.cos(s * math.pi / 2)
        rings_l.append([(c0[0] + rr * math.cos(2 * math.pi * i / 36), c0[1] + rr * math.sin(2 * math.pi * i / 36), c0[2] + dz)
                        for i in range(36)])
    faces, vs = lamp.grid(rings_l, 'headlight', closed_u=True, flip=True)
    uvmap = {}
    for row in vs:
        for v in row:
            g = np.array(K.G(v.co))
            uvmap[v] = (0.8 * (0.5 + (g[0] - c0[0]) / LAMP_R * 0.43), 0.5 + (g[1] - c0[1]) / LAMP_R * 0.43)
    for f in faces:
        for lp in f.loops:
            lp[lamp.uv].uv = uvmap[lp.vert]
    # The clipped nose leaves the sides of the bucket open to the fork and sky.
    # Join the projector and both existing lens backs with a dark tapered shell.
    rings = []
    for y, w, z in ((0.621, 0.058, 0.818), (0.666, 0.079, 0.821), (0.693, 0.075, 0.818),
                    (0.755, 0.070, 0.810), (0.785, 0.088, 0.806), (0.798, 0.058, 0.794)):
        rings.append([(-w, y, z - 0.034), (-w, y, z - 0.009), (-w * 0.62, y, z),
                      (w * 0.62, y, z), (w, y, z - 0.009), (w, y, z - 0.034)])
    p.loft(rings, 'housing', cap0=True, cap1=True)
    # LED fang position lamps
    for sgn in (1, -1):
        q = [on(sgn * x, y, 0.002 if k < 2 else -0.008) for k, (x, y) in enumerate(FANG)]
        uvs = [(0.96, 0.9), (0.84, 0.9), (0.9, 0.1), (0.98, 0.5)]
        order = [0, 1, 2, 3] if sgn > 0 else [3, 2, 1, 0]
        f = lamp.face([tuple(q[i]) for i in order], 'headlight', smooth=False)
        if f is not None:
            for lp, i in zip(f.loops, order):
                lp[lamp.uv].uv = uvs[i]
        back = [tuple(v - [0, 0, 0.018]) for v in q]
        p.loft([q, back], 'housing', cap1='trim', cap_centre=False, smooth=False, flip=sgn < 0)
    # nose circular River-Mark-inspired chrome badge under beak
    e = on(0.0, 0.79, -0.004)
    p.cylinder('chrome', tuple(e - [0, 0, 0.006]), tuple(e + [0, 0, 0.0025]), 0.019, seg=24)
    p.cylinder('trim', tuple(e + [0, 0, 0.002]), tuple(e + [0, 0, 0.003]), 0.014, seg=24)
    p.obox('chrome', tuple(e + [0, 0, 0.0035]), (0.022, 0.0045, 0.002))
    # H2 boost/analog instrument cluster inside cockpit
    P.dash_panel(p, (0.0, 0.985, 0.48), (0.21, 0.10), math.radians(48), mat='dash')
    return p, lamp


def blades(m):
    p = K.Part('blades')
    for sgn in (1, -1):
        for path, w, h, edge in (
                ([(0.17, 0.709, 0.652), (0.135, 0.685, 0.74), (0.10, 0.657, 0.816)], 0.012, [0.04, 0.03, 0.006], True),
                ([(0.205, 0.554, 0.418), (0.19, 0.556, 0.537), (0.17, 0.565, 0.60)], 0.010, [0.03, 0.02, 0.004], True)):
            pts = [(sgn * x, y, z) for x, y, z in path]
            P.beam_path(p, pts, w, h, 'carbon', n=10, r=0.14)
            if edge:
                P.beam_path(p, [(x + sgn * 0.004, y - hh / 2 + 0.003, z) for (x, y, z), hh in zip(pts, h)],
                            0.006, 0.004, 'livery_green', n=10, r=0.2)
    return p


def mirrors(m):
    p = K.Part('mirrors')
    for sgn in (1, -1):
        base = np.array([sgn * 0.17, 0.90, 0.56])
        head = np.array([sgn * 0.285, 0.93, 0.54])
        # sculpted aero winglet mirror stays (carbon underside + painted upper blade)
        P.beam_path(p, [tuple(base), tuple((base + head) / 2 + np.array([0, 0.008, 0])), tuple(head)],
                    [0.075, 0.055, 0.040], 0.008, 'paint', n=10, r=0.35)
        # upturned aerodynamic endplate tip on each mirror stay
        p.obox('carbon', tuple(head + [sgn * 0.012, 0.018, 0.004]), (0.006, 0.042, 0.052),
               axes=((1, 0, 0.2 * sgn), (0, 1, 0), (-0.2 * sgn, 0, 1)), bevel=0.002)
        c = head + np.array([sgn * 0.035, 0.0, 0.0])
        ax = ((1, 0, 0.25 * sgn), (0, 1, 0), (-0.25 * sgn, 0, 1))
        p.obox('carbon', tuple(c), (0.132, 0.060, 0.060), axes=ax, bevel=0.014, seg=3)
        p.obox('mirror', tuple(c - np.array([0, 0, 0.031])), (0.112, 0.045, 0.003), axes=ax)
        p.obox('indicator', tuple(c + np.array([sgn * 0.01, -0.012, 0.031])), (0.092, 0.012, 0.005), axes=ax, bevel=0.002)
    return p


# ---------------------------------------------------------------- tank, seats, tail

T_Z = [0.36, 0.30, 0.16, 0.01, -0.06, -0.11, -0.13]
T_TOP = _f(list(zip(T_Z, [0.92, 0.958, 0.998, 0.99, 0.955, 0.89, 0.82])))
T_BOT = _f(list(zip(T_Z, [0.80, 0.77, 0.74, 0.735, 0.745, 0.76, 0.77])))
T_W = _f(list(zip(T_Z, [0.10, 0.17, 0.205, 0.20, 0.18, 0.15, 0.12])))


def tank_ring(z):
    t, b, w = T_TOP(z), T_BOT(z), T_W(z)
    h = t - b
    half = P.polyline([(0.0, t), (0.42 * w, t - 0.018), (0.8 * w, t - 0.2 * h), (w, t - 0.5 * h),
                       (0.92 * w, b + 0.22 * h), (0.6 * w, b), (0.0, b)], 4)
    return half + [(-x, y) for x, y in reversed(half[1:-1])]


def tank(m):
    p = K.Part('tank')
    rings = [[(x, y, z) for x, y in tank_ring(z)] for z in np.linspace(0.36, -0.13, 30)]
    faces = p.loft(rings, 'paint', closed=True, cap0=True, cap1=True)
    P._orient(p, faces, (1, 0, 0), lambda f: K.G(f.calc_center_median())[0] > 0.02)
    # CNC black/silver flush fuel filler cap with 6 stainless bolts + carbon tank pad
    cap = K.Part('tank_cap')
    cy, cz = T_TOP(0.14), 0.14
    cap.cylinder('frame2', (0.0, cy - 0.004, cz), (0.0, cy + 0.006, cz), 0.048, seg=28)
    cap.cylinder('engine2', (0.0, cy + 0.005, cz), (0.0, cy + 0.0085, cz), 0.032, seg=24)
    for k in range(6):
        a = 2 * math.pi * k / 6
        cap.cylinder('chrome', (0.040 * math.cos(a), cy + 0.005, cz + 0.040 * math.sin(a)),
                     (0.040 * math.cos(a), cy + 0.0085, cz + 0.040 * math.sin(a)), 0.0032, seg=6)
    return p, cap


S_Z = [-0.13, -0.20, -0.28, -0.36, -0.42, -0.46]
S_TOP = _f(list(zip(S_Z, [0.822, 0.818, 0.82, 0.83, 0.852, 0.882])))
S_W = _f(list(zip(S_Z, [0.11, 0.125, 0.13, 0.13, 0.12, 0.11])))
PS_Z = [-0.44, -0.48, -0.52, -0.57, -0.62]
PS_TOP = _f(list(zip(PS_Z, [0.925, 0.965, 0.982, 0.98, 0.975])))
TL_Z = [-0.28, -0.33, -0.40, -0.45, -0.52, -0.60, -0.68, -0.75, -0.80]
TL_TOP = _f(list(zip(TL_Z, [0.78, 0.84, 0.885, 0.91, 0.95, 0.975, 0.99, 1.005, 1.018])))
TL_BOT = _f(list(zip(TL_Z, [0.68, 0.70, 0.72, 0.735, 0.76, 0.80, 0.845, 0.895, 0.93])))
TL_W = _f(list(zip(TL_Z, [0.14, 0.14, 0.135, 0.13, 0.12, 0.105, 0.09, 0.075, 0.065])))
TAIL_END = -0.80


def seat_tail(m):
    seat = K.Part('seat')
    zs = list(np.linspace(-0.13, -0.46, 18))
    P.closed_loft(seat, zs, lambda z: P.superellipse(0.0, S_TOP(z) - 0.04, S_W(z), 0.04, 0.03, 2.0, 4.0, n=32), n=32, mat='seat')
    zs = list(np.linspace(-0.44, -0.62, 12))
    P.closed_loft(seat, zs, lambda z: P.superellipse(0.0, PS_TOP(z) - 0.04, 0.10, 0.04, 0.04, 3.0, 4.0, n=32), n=32, mat='seat')
    tail = K.Part('tail')
    zs = list(np.linspace(-0.28, TAIL_END, 38))
    P.closed_loft(tail, zs, lambda z: P.superellipse(0.0, (TL_TOP(z) + TL_BOT(z)) / 2, TL_W(z), (TL_TOP(z) - TL_BOT(z)) / 2,
                                                       (TL_TOP(z) - TL_BOT(z)) / 2, 4.0, 4.0, n=40), n=40, mat='paint')
    lamp = K.Part('taillamp')
    a, b = TL_W(TAIL_END), (TL_TOP(TAIL_END) - TL_BOT(TAIL_END)) / 2
    cy = (TL_TOP(TAIL_END) + TL_BOT(TAIL_END)) / 2
    rows = []
    for j in range(5):
        t = K.lerp(-0.8, 0.75, j / 4)
        y = cy + b * t
        half = 0.86 * a * max(0.0, 1 - abs(t) ** 4.0) ** (1 / 4.0)
        rows.append([(K.lerp(half, -half, i / 12), y, TAIL_END - 0.0015) for i in range(13)])
    faces, vs = lamp.grid(rows, 'taillight')
    for f in faces:
        for lp in f.loops:
            j = next(jj for jj, row in enumerate(vs) if lp.vert in row)
            lp[lamp.uv].uv = (vs[j].index(lp.vert) / 12, j / 4)
    hold = K.Part('plate_holder')
    P.beam_path(hold, [(0.0, 0.93, -0.66), (0.0, 0.905, -0.78), (0.0, 0.875, -0.87)], 0.06, 0.022, 'trim', n=8, r=0.3)
    P.licence_plate(hold, (0.0, 0.79, -0.892), math.radians(10), w=0.185, h=0.125)
    for sgn in (1, -1):
        hold.tube([(sgn * 0.02, 0.885, -0.83), (sgn * 0.10, 0.885, -0.845)], 0.006, 'trim', seg=10)
        hold.obox('trim', (sgn * 0.108, 0.885, -0.848), (0.030, 0.024, 0.042), bevel=0.009)
        hold.obox('indicator', (sgn * 0.114, 0.885, -0.858), (0.028, 0.020, 0.020), bevel=0.008)
    return seat, tail, lamp, hold


# ---------------------------------------------------------------- frame, swingarm, engine, exhaust

def chassis(m):
    fr = K.Part('frame')
    r = 0.014
    for sgn in (1, -1):
        def n(x, y, z):
            return (sgn * x, y, z)
        H1, H2 = n(0.04, 0.90, 0.405), n(0.04, 0.75, 0.47)
        U1, B, L1 = n(0.12, 0.80, 0.21), n(0.13, 0.69, 0.126), n(0.12, 0.62, 0.32)
        A, C, E = n(0.13, 0.661, -0.106), n(0.13, 0.55, -0.128), n(0.13, 0.368, -0.157)
        for a, b in ((H1, U1), (U1, A), (H2, L1), (L1, B), (B, A), (U1, B), (U1, L1), (A, C), (C, E), (B, C), (H1, H2)):
            fr.tube([a, b], r, 'frame', seg=16, cap0=True, cap1=True)
        # subtle spherical weld-node bosses at trellis junctions (not flat sideways coins!)
        for pt in (U1, B, L1, A, C):
            fr.obox('frame', pt, (r * 2.2, r * 2.2, r * 2.2), bevel=r * 0.95, seg=2)
        fr.obox('frame', n(0.13, 0.44, -0.145), (0.024, 0.155, 0.074), bevel=0.011, seg=3)
        fr.cylinder('chrome', n(0.140, 0.43, -0.145), n(0.154, 0.43, -0.145), 0.018, seg=14)
        fr.cylinder('trim', n(0.153, 0.43, -0.145), n(0.156, 0.43, -0.145), 0.010, seg=6)
    fr.tube([(0.13, 0.661, -0.106), (-0.13, 0.661, -0.106)], r, 'frame', seg=14)
    fr.cylinder('frame', tuple(ST.at_y(0.73)), tuple(ST.at_y(0.92)), 0.034, seg=20)
    sub = K.Part('subframe')
    # sculpted carbon-fibre side panels under the seat
    prof = [(-0.10, 0.80), (-0.30, 0.79), (-0.44, 0.77), (-0.40, 0.68), (-0.26, 0.58), (-0.12, 0.56)]
    rings = []
    for x in (-0.128, -0.12, 0.12, 0.128):
        k = 0.012 if abs(x) > 0.125 else 0.0
        rings.append([(x, y - k * 0.5, z - k * 0.5) for z, y in K.resample(prof, 32, closed=True)])
    faces = sub.loft(rings, 'carbon', closed=True, cap0=True, cap1=True)
    P._orient(sub, faces, (0, 0, -1), lambda f: K.G(f.calc_center_median())[2] < -0.40)
    for sgn in (1, -1):
        P.beam_path(sub, [(sgn * 0.12, 0.66, -0.12), (sgn * 0.10, 0.74, -0.40), (sgn * 0.06, 0.875, -0.60)],
                    0.022, 0.036, 'frame2', n=10)
        P.beam_path(sub, [(sgn * 0.13, 0.45, -0.15), (sgn * 0.11, 0.66, -0.42)], 0.018, 0.025, 'frame2', n=6)
        sub.obox('frame2', (sgn * 0.165, 0.47, -0.27), (0.009, 0.15, 0.12),
                 axes=((1, 0, 0), (0, 0.9, -0.43), (0, 0.43, 0.9)), bevel=0.004, seg=2)
        P.peg(sub, (sgn * RIDER_PEG[0], *RIDER_PEG[1:]), sgn, mat='chrome', pedal=True)
    # sculpted single-sided swingarm (left) + eccentric hub carrier + coiled Öhlins rear shock + 3D roller chain
    sw = K.Part('swingarm')
    P.beam_path(sw, [(0.11, PIVOT[1], PIVOT[2]), (0.13, 0.43, -0.32), (0.131, 0.38, -0.55), (0.12, RR + 0.01, RZ + 0.05)],
                [0.062, 0.050, 0.05, 0.06], [0.152, 0.162, 0.132, 0.112], 'arm', n=20, r=0.18)
    # cast truss recess plates along the outer face of the single-sided swingarm
    sw.obox('trim', (0.156, 0.405, -0.42), (0.004, 0.062, 0.24),
            axes=((1, 0, 0), (0, 0.98, 0.18), (0, -0.18, 0.98)), bevel=0.0015)
    P.beam_path(sw, [(-0.11, PIVOT[1], PIVOT[2]), (0.11, PIVOT[1], PIVOT[2])], 0.06, 0.10, 'arm', n=4)
    sw.cylinder('arm', (0.08, RR, RZ), (0.152, RR, RZ), 0.088, seg=32)
    sw.revolve('arm', [(0.016, 0.173), (0.031, 0.173), (0.042, 0.167), (0.050, 0.151),
                       (0.016, 0.151), (0.016, 0.173)], (0.0, RR, RZ), seg=24)
    P.axle_pin(sw, 'chrome', (0.0, RR, RZ), 0.15, 0.182, 0.024, seg=6, smooth=False)
    P.axle_pin(sw, 'arm', (0.0, RR, RZ), 0.181, 0.183, 0.014, seg=16)
    # exposed Öhlins-style rear shock with bright gold coil spring & reservoir visible through the green trellis!
    P.rear_shock(sw, (0.0, 0.35, -0.30), (0.0, 0.64, -0.15), spring_mat='shock_spring', body_mat='shock_body',
                 r_spring=0.034, wire_r=0.0064, coils=8.5, reservoir=True)
    rear, radius, x, teeth = (0.0, RR, RZ), 0.1, 0.169, 42
    P.chain(sw, (0.0, 0.33, -0.05), 0.045, rear, radius, x, teeth=teeth)
    P.sprocket(sw, rear, x, radius, teeth=teeth)
    return fr, sub, sw


def engine(m):
    """high-detail supercharged H2 inline-four: sculpted cast crankcase with ribbed sump, cylinder head & cooling fins,
    D-shaped clutch cover with bolt ring & oil sight glass, exposed supercharger volute & impeller drive with red badge,
    water pump & coolant hoses, glossy 3K carbon ram-air duct, and PBR fin-core radiator"""
    p = K.Part('engine')
    prof = K.resample([(0.30, 0.47), (0.30, 0.33), (0.25, 0.23), (0.15, 0.195), (-0.05, 0.205), (-0.115, 0.26),
                       (-0.135, 0.40), (-0.11, 0.50), (0.02, 0.52), (0.18, 0.50)], 48, closed=True)
    cz, cy = np.mean(np.array(prof), axis=0)
    rings = []
    for x, inset in ((-0.19, 0.020), (-0.175, 0.0), (0.175, 0.0), (0.19, 0.020)):
        ring = []
        for z, y in prof:
            d = np.array([cz - z, cy - y]); d = d / max(1e-6, np.linalg.norm(d)) * inset
            ring.append((x, y + d[1], z + d[0]))
        rings.append(ring)
    faces = p.loft(rings, 'engine', closed=True, cap0=True, cap1=True)
    P._orient(p, faces, (0, -1, 0), lambda f: K.G(f.calc_center_median())[1] < 0.22)
    # oil pan cooling ribs + stepped lower crankcase cover with perimeter hex bolts
    for k in range(5):
        p.obox('engine', (0.0, 0.205, -0.04 + 0.045 * k), (0.36, 0.012, 0.014), bevel=0.003)
    p.obox('engine3', (-0.190, 0.30, 0.02), (0.018, 0.12, 0.19), bevel=0.016, seg=3)
    for bz, by in ((0.09, 0.35), (0.02, 0.36), (-0.06, 0.34), (-0.07, 0.25), (0.02, 0.23), (0.09, 0.25)):
        p.cylinder('chrome', (-0.197, by, bz), (-0.203, by, bz), 0.0045, seg=6)
    # water pump & coolant pipe running forward to radiator
    p.revolve('engine3', [(0.042, 0.0), (0.042, 0.012), (0.032, 0.022), (0.0, 0.024)], (-0.185, 0.31, 0.145), axis=(-1, 0, 0), seg=20)
    P.pipe(p, [(-0.20, 0.31, 0.155), (-0.215, 0.34, 0.27), (-0.195, 0.44, 0.38)], 0.014, mat='trim', seg=12)
    # stainless hose clamps
    p.cylinder('chrome', (-0.212, 0.33, 0.23), (-0.215, 0.335, 0.25), 0.016, seg=12)
    # cylinder bank, head, cam cover & cooling fins
    ax = ((1, 0, 0), (0, 0.95, 0.31), (0, -0.31, 0.95))
    p.obox('engine', (0.0, 0.55, 0.28), (0.34, 0.24, 0.20), axes=ax, bevel=0.022, seg=3)
    p.obox('engine', (0.0, 0.69, 0.33), (0.30, 0.072, 0.175), axes=ax, bevel=0.025, seg=3)
    up = np.array([0, 0.95, 0.31])
    for k in range(8):
        c = np.array([0.0, 0.55, 0.28]) + up * (-0.098 + 0.028 * k)
        p.obox('engine', tuple(c), (0.358, 0.006, 0.218), axes=ax, bevel=0.002)
    p.obox('engine2', (0.0, 0.735, 0.345), (0.268, 0.022, 0.135), axes=ax, bevel=0.009, seg=2)
    # right side sculpted clutch cover + bolt ring + oil sight glass + oil filler cap + pulser cover
    cc = np.array([-0.19, 0.50, 0.003])
    D = [(-0.098, 0.565), (-0.06, 0.605), (0.04, 0.605), (0.098, 0.56), (0.112, 0.45), (0.07, 0.39), (-0.06, 0.39), (-0.103, 0.445)]
    ring = K.resample(D, 40, closed=True)
    rings = []
    for x, inset in ((-0.17, 0.0), (-0.198, 0.0), (-0.210, 0.014)):
        rr = []
        for z, y in ring:
            d = np.array([cc[2] - z, cc[1] - y]); d = d / max(1e-6, np.linalg.norm(d)) * inset
            rr.append((x, y + d[1], z + d[0]))
        rings.append(rr)
    p.loft(rings, 'engine', closed=True, cap1=True, smooth=True)
    p.revolve('engine3', [(0.074, 0.0), (0.074, 0.008), (0.068, 0.017), (0.050, 0.023), (0.032, 0.024), (0.0, 0.024)],
              (-0.208, cc[1], cc[2]), axis=(-1, 0, 0), seg=36)
    for k in range(12):
        t = 2 * math.pi * (k + 0.5) / 12
        q = (-0.209, cc[1] + 0.088 * math.sin(t), cc[2] + 0.088 * math.cos(t))
        if 0.395 < q[1] < 0.60:
            p.cylinder('chrome', q, (q[0] - 0.007, q[1], q[2]), 0.0052, seg=6)
    # oil sight glass window low on right crankcase
    p.cylinder('chrome', (-0.188, 0.285, 0.01), (-0.196, 0.285, 0.01), 0.017, seg=18)
    p.cylinder('fluid', (-0.195, 0.285, 0.01), (-0.198, 0.285, 0.01), 0.012, seg=16)
    # oil filler cap & pulser cover
    p.cylinder('trim', (-0.19, 0.544, 0.082), (-0.214, 0.544, 0.082), 0.018, seg=16)
    p.obox('trim', (-0.216, 0.544, 0.082), (0.008, 0.008, 0.028), bevel=0.002)
    p.revolve('engine3', [(0.036, 0.0), (0.036, 0.008), (0.028, 0.014), (0.0, 0.015)], (-0.19, 0.444, 0.125), axis=(-1, 0, 0), seg=24)
    # left side generator cover with bolt ring & sprocket cover
    p.revolve('engine3', [(0.086, 0.0), (0.086, 0.010), (0.076, 0.020), (0.052, 0.026), (0.0, 0.027)], (0.19, 0.46, 0.02),
              axis=(1, 0, 0), seg=32)
    for k in range(8):
        t = 2 * math.pi * k / 8
        q = (0.204, 0.46 + 0.074 * math.sin(t), 0.02 + 0.074 * math.cos(t))
        p.cylinder('chrome', q, (q[0] + 0.006, q[1], q[2]), 0.0045, seg=6)
    p.obox('engine', (0.19, 0.36, -0.07), (0.032, 0.125, 0.135), bevel=0.02, seg=3)
    # exposed Kawasaki supercharger behind cylinders: machined volute, planetary gear drive, red/chrome badge
    p.cylinder('engine2', (-0.16, 0.62, -0.005), (0.105, 0.62, -0.005), 0.076, seg=32)
    for xrib in (-0.12, -0.08, -0.04, 0.0, 0.04, 0.08):
        p.cylinder('engine2', (xrib - 0.004, 0.62, -0.005), (xrib + 0.004, 0.62, -0.005), 0.081, seg=28)
    p.obox('engine2', (-0.175, 0.615, 0.01), (0.042, 0.094, 0.165), bevel=0.018, seg=3)
    p.cylinder('chrome', (-0.196, 0.629, -0.008), (-0.202, 0.629, -0.008), 0.033, seg=28)
    p.cylinder('sc_red', (-0.201, 0.629, -0.008), (-0.204, 0.629, -0.008), 0.027, seg=28)
    p.cylinder('chrome', (-0.203, 0.629, -0.008), (-0.205, 0.629, -0.008), 0.011, seg=18)
    p.revolve('engine2', [(0.076, 0.0), (0.072, 0.02), (0.062, 0.036), (0.062, 0.052)], (0.10, 0.62, -0.005), axis=(1, 0, 0), seg=28)
    # 3K carbon-fibre ram-air intake duct sweeping into supercharger + silicone coupler & clamps
    P.beam_path(p, [(0.08, 0.715, 0.70), (0.13, 0.69, 0.55), (0.175, 0.645, 0.38), (0.18, 0.615, 0.22), (0.165, 0.60, 0.10),
                    (0.15, 0.61, 0.0)], [0.06, 0.07, 0.07, 0.068, 0.062, 0.06], [0.085, 0.095, 0.10, 0.095, 0.09, 0.09],
                'carbon', n=20, r=0.35)
    p.box('radiator', -0.20, 0.20, 0.40, 0.68, 0.40, 0.44, bevel=0.01)
    for sgn in (1, -1):
        p.obox('frame2', (sgn * 0.206, 0.54, 0.42), (0.020, 0.29, 0.046), bevel=0.006)
    return p


def exhaust(m):
    p = K.Part('headers')
    for x in (-0.105, -0.035, 0.035, 0.105):
        P.pipe(p, [(x, 0.52, 0.40), (x * 0.9, 0.42, 0.425), (x * 0.7, 0.28, 0.385), (x * 0.4, 0.195, 0.27), (x * 0.15, 0.175, 0.13)],
               0.022, mat='chamber', seg=16, cap1=False)
        # exhaust port collar flange
        p.cylinder('frame2', (x, 0.52, 0.39), (x, 0.52, 0.415), 0.030, seg=14)
    p.box('chamber', -0.09, 0.09, 0.14, 0.23, -0.10, 0.15, bevel=0.04, seg=3)
    P.pipe(p, [(-0.03, 0.17, -0.10), (-0.09, 0.20, -0.18), (-0.15, 0.28, -0.22), (-0.165, 0.34, -0.25)],
           [(0, 0.045), (1, 0.05)], mat='chamber', seg=18, cap1=False)
    sil = K.Part('exhaust_silencer')
    A, Bend = np.array([-0.17, 0.34, -0.235]), np.array([-0.215, 0.585, -0.79])
    end = P.chamfered_can(sil, tuple(A), tuple(Bend), [0.055, 0.068, 0.074, 0.072, 0.066, 0.06],
                          [0.07, 0.10, 0.12, 0.126, 0.124, 0.117], 'exhaust', slant=-0.02, n=12)
    c = np.mean(np.array(end), axis=0)
    d = K.unit(Bend - A)
    # twin recessed slash-cut inner outlet pipes inside dark end bezel
    sil.cylinder('trim', tuple(c - d * 0.008), tuple(c + d * 0.006), 0.044, seg=22)
    for dy in (-0.017, 0.017):
        sil.cylinder('chrome', tuple(c + [0, dy, 0] - d * 0.004), tuple(c + [0, dy, 0] + d * 0.014), 0.017, seg=18, cap=False)
        sil.cylinder('trim', tuple(c + [0, dy, 0] - d * 0.015), tuple(c + [0, dy, 0] + d * 0.012), 0.0145, seg=16)
    # multi-layer stamped carbon/black heat shield + stainless mounting bolts
    P.beam_path(sil, [(-0.240, 0.375, -0.27), (-0.269, 0.455, -0.45), (-0.278, 0.52, -0.60)],
                0.012, [0.12, 0.17, 0.16], 'carbon', n=12, r=0.25)
    P.beam_path(sil, [(-0.20, 0.44, -0.28), (-0.215, 0.573, -0.50), (-0.22, 0.62, -0.60)],
                0.075, 0.012, 'trim', n=12, r=0.25)
    # Taper the inlet and both heat shields below the right footrest before
    # flaring behind the heel. Retain the low edge, link pipe and outlet.
    def inlet_height(y, z):
        t = -z - 0.235
        lower = 0.288 + 0.14 * t
        top = 0.45 + 0.54 * t
        height = 0.404 + 0.165 * t - lower
        pinch = (1 - height / (top - lower)) * (1 - K.smoothstep(0.18, 0.43, t))
        return y - max(0.0, y - lower) * pinch

    for v in sil.bm.verts:
        x, y, z = K.G(v.co)
        v.co = K.B(x, inlet_height(y, z), z)
    for bx, by, bz in ((-0.256, 0.415, -0.34), (-0.276, 0.485, -0.52), (-0.274, 0.545, -0.57)):
        y = inlet_height(by, bz)
        sil.cylinder('chrome', (bx + 0.006, y, bz), (bx - 0.008, y, bz), 0.0055, seg=10)
    return p, sil


# ---------------------------------------------------------------- steering assembly, wheels

def steer_parts(m):
    p = K.Part('forks')
    legx = 0.105
    top_t = (0.93 - RF) / ST.axis[1]
    bot_t = (0.77 - RF) / ST.axis[1]
    for sgn in (1, -1):
        x = sgn * legx
        p.cylinder('fork_low', tuple(ST.leg_point(-0.03, x)), tuple(ST.leg_point(0.06, x)), 0.033, seg=22)
        p.cylinder('fork_low', tuple(ST.leg_point(0.04, x)), tuple(ST.leg_point(0.25, x)), 0.0215, seg=22)
        p.cylinder('trim', tuple(ST.leg_point(0.228, x)), tuple(ST.leg_point(0.244, x)), 0.0295, seg=22)   # dust seal
        p.cylinder('fork', tuple(ST.leg_point(0.23, x)), tuple(ST.leg_point(top_t + 0.03, x)), 0.029, seg=24)
        p.cylinder('livery_green', tuple(ST.leg_point(top_t + 0.028, x)), tuple(ST.leg_point(top_t + 0.040, x)), 0.021, seg=14)
        p.cylinder('chrome', tuple(ST.leg_point(-0.015, x) + [0, 0, 0.026]), tuple(ST.leg_point(-0.015, x) + [0, 0, 0.036]), 0.005, seg=6)
    for t, th in ((bot_t, 0.035), (top_t, 0.022)):
        c = ST.leg_point(t, 0) - ST.fwd * ST.offset * 0.5
        p.obox('frame2', tuple(c), (2 * legx + 0.082, th, 0.082), axes=((1, 0, 0), ST.axis, ST.fwd), bevel=0.012, seg=3)
    p.cylinder('chrome', tuple(ST.at_y(0.94)), tuple(ST.at_y(0.958)), 0.020, seg=6)
    ST.top_leg = [ST.leg_point(top_t - 0.04, legx), ST.leg_point(top_t - 0.04, -legx)]
    grips = [(0.33, 0.905, 0.335), (-0.33, 0.905, 0.335)]
    for sgn, g in ((1, grips[0]), (-1, grips[1])):
        P.clip_on(p, ST, sgn, g, mat_bar='trim', reservoir=True)
    # 3K carbon-fibre smooth front mudguard
    mg = K.Part('mudguard')
    rows = []
    rad = RF + 0.02
    for k in range(21):
        a = math.radians(-30 + 85 * k / 20)
        d = np.array([0, math.cos(a), math.sin(a)])
        w = 0.072
        half_c = [
            (w, rad - 0.030), (w * 0.95, rad - 0.014), (w * 0.85, rad),
            (w * 0.45, rad + 0.007), (0.0, rad + 0.009),
            (-w * 0.45, rad + 0.007), (-w * 0.85, rad),
            (-w * 0.95, rad - 0.014), (-w, rad - 0.030),
        ]
        rows.append([tuple(ST.axle + d * rr + np.array([xx, 0, 0])) for xx, rr in half_c])
    faces, _ = mg.grid(rows, 'carbon')
    P._orient(mg, faces, (0, 1, 0), lambda f: K.G(f.calc_center_median())[1] > ST.axle[1] + 0.2)
    mgi = inner_skin(mg, 0.003)
    return p, mg, mgi, grips


def stripe(part, centre, width, r):
    c = np.array(centre, float)
    for sgn in (1, -1):
        prof = [(r - 0.006, sgn * (width / 2 + 0.0016)), (r, sgn * (width / 2 + 0.0016))]
        part.revolve('rim_stripe', prof if sgn > 0 else prof[::-1], c, axis=(1, 0, 0), seg=64, smooth=False)


def wheels(m, wf_node, sf_node, wr_node, sr_node):
    sp = K.Part('wheel_front')
    P.tyre(sp, ST.axle, RF, WF, seg=64)
    P.rim(sp, ST.axle, 0.085, spokes=5, style='split', spoke_w=0.019, spoke_depth=0.028, seg=64,
          mounts=(0.066, 0.066), axle=(0.084, 0.084))
    stripe(sp, ST.axle, 0.085, P.BEAD_R + 0.006)
    for sgn in (1, -1):
        P.floating_disc(sp, ST.axle, sgn * 0.07, 0.165, 0.12, arms=5, bobbins=10, hub=(0.042, 0.068), hub_bolts=6, n=72)
    cal = K.Part('calipers_front')
    for sgn in (1, -1):
        yoke_pt = ST.leg_point(0.40, sgn * 0.09)
        P.caliper(cal, ST.axle, sgn * 0.07, 0.165, 140, side=sgn, size=(0.038, 0.132, 0.058),
                  pots=4, radial=True, line_to=tuple(yoke_pt))
    sp.build(sf_node, m.mats, sharp=35)
    cal.build(wf_node, m.mats, sharp=35)
    rp = K.Part('wheel_rear')
    rc = np.array([0.0, RR, RZ])
    P.tyre(rp, rc, RR, WR, seg=64)
    P.rim(rp, rc, 0.15, spokes=5, style='split', spoke_w=0.023, spoke_depth=0.034, seg=64,
          mounts=(0.069, 0.069), axle=(0.086, 0.091))
    stripe(rp, rc, 0.15, P.BEAD_R + 0.006)
    rp.cylinder('chrome', (-0.085, RR, RZ), (-0.104, RR, RZ), 0.032, seg=18)
    P.floating_disc(rp, rc, 0.07, 0.125, 0.09, carrier='disc_carrier', arms=5, bobbins=0, hub=(0.04, 0.06),
                    hub_bolts=5, bolt='chrome', wave=0.03, n=64)
    cal = K.Part('caliper_rear')
    P.caliper(cal, rc, 0.07, 0.125, 250, side=1, size=(0.032, 0.088, 0.048), pots=2)
    rp.build(sr_node, m.mats, sharp=35)
    cal.build(wr_node, m.mats, sharp=35)


# ---------------------------------------------------------------- livery and badges

def livery(fa, tk):
    d = K.Part('decals')
    sf = K.Surface(K.bvh_of_parts([fa]))
    st = K.Surface(K.bvh_of_parts([tk]))
    for side in (-1, 1):
        mir = (lambda s, t: (s, t)) if side < 0 else (lambda s, t: (-s, t))
        a, b = mir(0.62, 0.905), mir(0.84, 0.80)
        dv = np.array(b) - np.array(a)
        nv = np.array([-dv[1], dv[0]]) / np.linalg.norm(dv) * 0.0035
        quad = [tuple(np.array(a) - nv), tuple(np.array(b) - nv), tuple(np.array(b) + nv), tuple(np.array(a) + nv)]
        L.decal_polys(d, sf, [quad], side, 'livery_green')
        L.text(d, st, 'KAWASAKI', mir(0.10, 0.93), (1.0, 0.0), 0.022, 'logo', side, stroke=0.16, gap=0.2, shear=0.25)
    return d


# ---------------------------------------------------------------- the whole bike

def build(o=None):
    o = o or {}
    m = materials(o.get('paint', '#64686e'))
    root = K.node('ninjah2')
    body = K.node('body', root)
    steer = K.node('steer', body, origin=tuple(ST.head), y_axis=tuple(ST.axis))
    wf = K.node('wheel_f', steer, origin=tuple(ST.axle))
    sf = K.node('spin_f', wf, origin=tuple(ST.axle))
    wr = K.node('wheel_r', body, origin=(0, RR, RZ))
    sr = K.node('spin_r', wr, origin=(0, RR, RZ))
    fparts, surf = fairing(m)
    fa = fparts[0]
    ns, hl = nose(m, surf)
    sc, sci, sct = screen(m)
    bl = blades(m)
    mi = mirrors(m)
    tk, tcap = tank(m)
    seat, tail, tlamp, hold = seat_tail(m)
    fr, sub, sw = chassis(m)
    en = engine(m)
    hd, sil = exhaust(m)
    forks, mg, mgi, grips = steer_parts(m)
    dec = livery(fa, tk)
    for part in fparts + [ns, bl]:
        part.build(body, m.mats, sharp=22)
    for part in [hl, sc, sci, sct, mi, tk, tcap, seat, tail, tlamp, hold, fr, sub, sw, en, hd, dec]:
        part.build(body, m.mats, sharp=38)
    sil.build(body, m.mats, sharp=40)
    for part in (forks, mg, mgi):
        part.build(steer, m.mats, sharp=42)
    wheels(m, wf, sf, wr, sr)
    if o.get('rider', True):
        rn = K.node('rider', body)
        rp = K.Part('rider_body')
        info = RD.build(rp, {'hip': (0, 0.900, -0.29), 'grips': grips, 'bar_roots': ST.top_leg,
                             'peg': RIDER_PEG, 'foot_out': 0.054,
                             'reach': 0.47, 'look': 0.06})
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
