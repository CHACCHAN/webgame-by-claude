"""
Suzuki GSX1300R Hayabusa (first generation, 1999-2007) for TOUGE NOCTURNE, game id `hayabusa`: high-realism remodel
of the wind-tunnel-sculpted mega-sport with liquid-smooth high-density organic fairing, authentic Metallic Sonic Silver
two-tone secondary panels ('livery_silver', never overwritten to black in-game), stacked dual-reflector head lamps,
authentic Gen 1 KYB 43 mm USD inverted forks, 6-piston gold Tokico calipers & 320 mm drilled gold-carrier floating
discs, sculpted twin-spar frame & bevelled cast pivot plates, coiled mono-shock, 3D roller drive chain, twin large
polished oval silencers with rivet bands & hanger straps, 4-dial 340 km/h instrument cluster, and sculpted tucked racer.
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

WB = 1.485
RF, RR = 0.300, 0.311           # 120/70ZR17, 190/50ZR17
WF, WR = 0.120, 0.190
FZ, RZ = WB / 2, -WB / 2
RIDER_PEG = (0.17, 0.452, -0.35)
ST = P.Steering(WB, RF, 24.2, 0.098, 0.88)
PIVOT = np.array([0.0, 0.432, -0.193])


def _tex(name, non_colour=False):
    import bpy
    img = bpy.data.images.load(os.path.join(HERE, '..', 'textures', 'hayabusa', name), check_existing=True)
    if non_colour:
        img.colorspace_settings.name = 'Non-Color'
    return img


def materials(paint='#18266e'):
    m = K.Materials()
    K.add_common_pbr(m)
    K.set_rider_pbr(m, suit='#1b1f2c', trim='#cfd2d8', helmet='#ecece8', helmet2='#1e2f6b')
    # Live-swapped primary colour + non-swapped Metallic Sonic Silver ('livery_silver', vertex_ao=False to match paint)
    m.add('paint', paint, metallic=0.48, roughness=0.20, coat=1.0, coat_rough=0.035)
    m.add('livery_silver', '#c6cacf', metallic=0.84, roughness=0.20, coat=1.0, coat_rough=0.04, vertex_ao=False)
    m.add('logo', '#f4f4f0', roughness=0.26, coat=0.5, vertex_ao=False)
    m.add('logo2', '#3268cf', roughness=0.24, coat=0.6, vertex_ao=False)
    m.add('logo3', '#162868', roughness=0.26, coat=0.5, vertex_ao=False)
    m.add('logo_red', '#cc1a1e', roughness=0.26, coat=0.5, vertex_ao=False)
    m.add('glass', '#3c4652', metallic=0.32, roughness=0.03)
    m.add('trim', '#151619', roughness=0.54)
    fb, fo, fn = K.pbr_metal('hb_frame', '#c6cacf', roughness=0.24, metallic=1.0, style='brushed', seed=81)
    m.add('frame', '#c6cacf', metallic=1.0, roughness=0.24, image=fb, orm=fo, normal=fn, normal_strength=0.16)
    f2b, f2o, f2n = K.pbr_metal('hb_f2', '#a8acb2', roughness=0.34, metallic=1.0, style='cast', seed=82)
    m.add('frame2', '#a8acb2', metallic=1.0, roughness=0.34, image=f2b, orm=f2o, normal=f2n, normal_strength=0.24)
    m.add('frame3', '#202124', metallic=0.55, roughness=0.46)
    eb, eo, en = K.pbr_metal('hb_eng', '#282a2e', roughness=0.42, metallic=0.65, style='cast', seed=83)
    m.add('engine', '#282a2e', metallic=0.65, roughness=0.42, image=eb, orm=eo, normal=en, normal_strength=0.26)
    e2b, e2o, e2n = K.pbr_metal('hb_eng2', '#b2b6bc', roughness=0.26, metallic=1.0, style='cast', seed=84)
    m.add('engine2', '#b2b6bc', metallic=1.0, roughness=0.26, image=e2b, orm=e2o, normal=e2n, normal_strength=0.22)
    exb, exo, exn = K.pbr_metal('hb_exh', '#dce0e4', roughness=0.10, metallic=1.0, style='brushed', seed=85)
    m.add('exhaust', '#dce0e4', metallic=1.0, roughness=0.10, image=exb, orm=exo, normal=exn, normal_strength=0.14)
    m.add('link', '#c4c8ce', metallic=1.0, roughness=0.14)
    chb, cho, chn = K.pbr_metal('hb_chmb', '#90806a', roughness=0.26, metallic=1.0, style='brushed', seed=86)
    m.add('chamber', '#90806a', metallic=1.0, roughness=0.26, image=chb, orm=cho, normal=chn, normal_strength=0.16)
    m.add('chrome', '#e4e7ec', metallic=1.0, roughness=0.05)
    m.add('housing', '#282a2e', metallic=1.0, roughness=0.22)
    m.add('headlight', '#ffffff', roughness=0.08, image=_tex('headlight.png'))
    m.add('taillight', '#ffffff', roughness=0.16, image=_tex('taillight.png'))
    m.add('indicator', '#e28618', metallic=0.20, roughness=0.14, coat=0.95)
    m.add('rim', '#18191c', metallic=0.35, roughness=0.32, coat=0.5)
    m.add('disc', '#94989c', metallic=1.0, roughness=0.28, image=_tex('disc.png'), normal=_tex('disc_nrm.png', True), normal_strength=1.4)
    m.add('disc_steel', '#8e9296', metallic=1.0, roughness=0.32)
    m.add('carrier', '#c8a656', metallic=1.0, roughness=0.26)         # gold disc carriers
    m.add('gold', '#cca852', metallic=1.0, roughness=0.26)
    m.add('brake', '#ba9e62', metallic=0.95, roughness=0.30)          # gold Tokico 6-piston calipers
    m.add('chain', '#5a5b5e', metallic=1.0, roughness=0.38)
    m.add('mirror', '#b8c2cc', metallic=1.0, roughness=0.03)
    m.add('plate', '#e8e8e2', roughness=0.42, image=_tex('plate.png'))
    m.add('dash', '#ffffff', roughness=0.16, coat=0.8, image=_tex('dash.png'))
    # Gen 1 Hayabusa KYB 43mm USD inverted forks: anodized gold-bronze upper outer tubes + TiN/chrome lower stanchions!
    m.add('fork_upper', '#8e7e5c', metallic=1.0, roughness=0.22)      # anodized bronze-gold USD outer tube
    m.add('fork', '#e2c980', metallic=1.0, roughness=0.07)            # TiN gold-tinted inner fork stanchions
    m.add('fork_low', '#9ea2a8', metallic=1.0, roughness=0.30, image=f2b, orm=f2o, normal=f2n, normal_strength=0.6)
    m.add('fork_cap', '#c6a858', metallic=1.0, roughness=0.26)
    return m


# ---------------------------------------------------------------- fairing

def _f(pts):
    return K.Pchip(pts)


X_TOP = _f([(0.952, 0.0), (0.67, 0.0), (0.62, 0.08), (0.56, 0.15), (0.50, 0.19), (0.45, 0.205), (0.40, 0.205), (0.36, 0.195),
            (0.20, 0.185), (0.0, 0.175), (-0.17, 0.165)])
Y_TOP = _f([(0.952, 0.764), (0.935, 0.81), (0.90, 0.866), (0.85, 0.926), (0.80, 0.974), (0.74, 1.022), (0.67, 1.06),
            (0.62, 1.055), (0.56, 1.03), (0.50, 1.00), (0.45, 0.97), (0.40, 0.93), (0.36, 0.885), (0.20, 0.81), (0.0, 0.725),
            (-0.17, 0.64)])
WM = _f([(0.952, 0.012), (0.935, 0.05), (0.90, 0.105), (0.85, 0.145), (0.80, 0.18), (0.74, 0.205), (0.68, 0.225), (0.60, 0.245),
         (0.50, 0.262), (0.40, 0.272), (0.30, 0.275), (0.15, 0.268), (0.0, 0.255), (-0.17, 0.235)])
YM = _f([(0.952, 0.762), (0.90, 0.775), (0.80, 0.80), (0.70, 0.80), (0.60, 0.74), (0.50, 0.64), (0.40, 0.55), (0.30, 0.48),
         (0.15, 0.44), (0.0, 0.42), (-0.17, 0.42)])
WL = _f([(0.952, 0.010), (0.90, 0.075), (0.80, 0.13), (0.70, 0.18), (0.60, 0.21), (0.50, 0.23), (0.40, 0.235), (0.30, 0.23),
         (0.15, 0.22), (0.0, 0.205), (-0.17, 0.19)])
YL = _f([(0.952, 0.745), (0.90, 0.71), (0.80, 0.665), (0.70, 0.625), (0.60, 0.575), (0.50, 0.45), (0.40, 0.24), (0.30, 0.205),
         (0.15, 0.195), (0.0, 0.195), (-0.17, 0.20)])
YB = _f([(0.952, 0.735), (0.90, 0.695), (0.80, 0.655), (0.70, 0.625), (0.60, 0.575), (0.52, 0.40), (0.45, 0.20), (0.40, 0.155),
         (0.30, 0.150), (0.15, 0.152), (0.0, 0.16), (-0.17, 0.168)])

OUTLINE = [(0.93, 0.716), (0.952, 0.745), (0.962, 0.765), (0.95, 0.82), (0.90, 0.88), (0.82, 0.975), (0.74, 1.03), (0.67, 1.07),
           (0.58, 1.08), (0.50, 1.06), (0.45, 1.02),
           (0.43, 0.975), (0.395, 0.915), (0.36, 0.875),
           (0.20, 0.815), (0.0, 0.73), (-0.04, 0.705),
           (-0.045, 0.565), (-0.09, 0.534), (-0.154, 0.459), (-0.165, 0.34), (-0.143, 0.294), (-0.10, 0.20), (-0.086, 0.15),
           (0.20, 0.15), (0.40, 0.15),
           (0.445, 0.20), (0.47, 0.30), (0.50, 0.40), (0.55, 0.48), (0.61, 0.55), (0.68, 0.60), (0.76, 0.635), (0.86, 0.672)]


def section(z):
    xt, yt = X_TOP(z), Y_TOP(z)
    wm, ym = WM(z), YM(z)
    sh = (max(xt + 0.012, 0.8 * wm), K.lerp(yt, ym, 0.45))
    return [(xt, yt), sh, (wm, ym), (WL(z), YL(z)), (0.0, YB(z))]


def inner_skin(p, t, keep=None):
    q = K.Part(p.name + '_inner')
    for f in p.bm.faces:
        if keep is not None and not keep(K.G(f.calc_center_median())):
            continue
        pts = []
        for v in reversed(f.verts):
            g = np.array(K.G(v.co)) - np.array(K.G(v.normal)) * t
            pts.append(tuple(g))
        q.face(pts, 'trim')
    return q


LAMP = [(0.0, 0.776), (0.028, 0.779), (0.047, 0.79), (0.057, 0.808), (0.059, 0.83), (0.056, 0.853), (0.064, 0.872),
        (0.074, 0.895), (0.078, 0.92), (0.075, 0.945), (0.064, 0.966), (0.042, 0.98), (0.0, 0.985)]
LAMP = LAMP + [(-x, y) for x, y in reversed(LAMP[1:-1])]
SCOOP = [(0.665, 0.815), (0.675, 0.865), (0.71, 0.895), (0.765, 0.905), (0.815, 0.88), (0.86, 0.825), (0.885, 0.775),
         (0.865, 0.745), (0.82, 0.725), (0.76, 0.72), (0.70, 0.74), (0.672, 0.775)]
INDICATOR = [(0.68, 0.868), (0.682, 0.878), (0.693, 0.881), (0.715, 0.872), (0.734, 0.847), (0.747, 0.822), (0.755, 0.794),
             (0.754, 0.775), (0.747, 0.76), (0.734, 0.763), (0.715, 0.778), (0.699, 0.802), (0.69, 0.827), (0.683, 0.849)]


def _grow(poly, k):
    c = np.mean(np.array(poly), axis=0)
    return [tuple(c + (np.array(q) - c) * k) for q in poly]


INDICATOR = _grow(INDICATOR, 1.06)
SIDE_VENT = [(0.43, 0.735), (0.445, 0.62), (0.43, 0.47), (0.395, 0.465), (0.375, 0.58), (0.355, 0.70), (0.335, 0.728)]
LOW_VENT = [(0.212, 0.43), (0.236, 0.43), (0.276, 0.33), (0.27, 0.262), (0.25, 0.262), (0.252, 0.33)]
LOW_SLOT = [(0.02, 0.232), (0.10, 0.232), (0.11, 0.214), (0.03, 0.212)]


def fairing(m):
    """high-density liquid-smooth wind-tunnel fairing with edge return & stainless fasteners"""
    p = K.Part('fairing')
    zs = list(np.linspace(0.952, 0.80, 16)) + list(np.linspace(0.79, -0.17, 48))
    P.hull(p, zs, section, n_half=28, mat='paint')
    P.clip_outline(p, list(p.bm.faces), OUTLINE)
    P.delete_outside(p, OUTLINE)
    surf = K.Surface(K.bvh_of_parts([p]))
    cut_openings(p)
    inner = inner_skin(p, 0.0045, keep=lambda c: c[2] > 0.30 or c[2] < 0.04)
    edges = K.Part('fairing_edges')
    # edge_return on outer rear/cockpit borders only (the side vents already have full 3D recessed walls in nose())
    P.edge_return(edges, p, 0.007, 'trim', keep=lambda c: c[2] < 0.05 or c[1] > 0.88)
    bolts = K.Part('fairing_bolts')
    for sgn in (1, -1):
        P.fasteners(bolts, surf, [(0.55, 0.77), (0.33, 0.76), (0.14, 0.73), (-0.02, 0.62),
                                  (0.47, 0.48), (0.34, 0.26), (0.06, 0.20), (-0.08, 0.28)], sgn, r=0.0048)
    return p, inner, edges, bolts, surf


def cut_openings(p):
    import bmesh
    K.cut_outline(p.bm, LAMP, 'front', side=1, min_facing=0.05)
    dead = K.faces_in(p.bm, LAMP, 'front', side=1, min_facing=0.05)
    bmesh.ops.delete(p.bm, geom=dead, context='FACES')
    for sgn in (1, -1):
        for poly in (SCOOP, SIDE_VENT, LOW_VENT, LOW_SLOT):
            K.cut_outline(p.bm, poly, 'side', side=sgn, min_facing=0.05)
            dead = K.faces_in(p.bm, poly, 'side', side=sgn, min_facing=0.05)
            bmesh.ops.delete(p.bm, geom=dead, context='FACES')


def nose(m, surf):
    p = K.Part('nose')
    lamp = K.Part('headlamp')

    def on_front(x, y, depth=0.0):
        h = surf.hit((x, y, 1.6), (0, 0, -1))
        if h is None:
            return np.array([x, y, 0.9 - depth])
        q, n = h
        if n[2] < 0:
            n = -n
        return q - n * depth

    def on_side(sgn, z, y, depth=0.0):
        h = surf.hit((sgn * 0.6, y, z), (-sgn, 0, 0))
        if h is None:
            return np.array([sgn * 0.15, y, z])
        q, n = h
        if n[0] * sgn < 0:
            n = -n
        return q - n * depth

    # stacked dual-beam headlamp bezel + smooth curved lens cover
    ring = K.resample(LAMP, 52, closed=True)
    rim = [on_front(x, y, -0.0005) for x, y in ring]
    back = [on_front(x, y, 0.015) for x, y in ring]
    p.loft([rim, back], 'housing', closed=True, flip=True)
    rows = []
    nv = 14
    for j in range(nv + 1):
        y = K.lerp(0.776, 0.985, j / nv)
        hw = 0.0
        for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
            if (y0 - y) * (y1 - y) <= 0 and y0 != y1:
                hw = max(hw, abs(K.lerp(x0, x1, (y - y0) / (y1 - y0))))
        hw = max(hw, 0.004)
        rows.append([tuple(on_front(K.lerp(-hw, hw, i / 18), y, 0.006)) for i in range(19)])
    faces, vs = lamp.grid(rows, 'headlight', smooth=True)
    P._orient(lamp, faces, (0, 0, 1), lambda f: True)
    for f in faces:
        for lp in f.loops:
            g = K.G(lp.vert.co)
            lp[lamp.uv].uv = ((g[0] + 0.08) / 0.16, (g[1] - 0.775) / 0.215)
    # ram-air intake scoops with hex mesh PBR, dark inner air vane & sculpted amber indicators
    for sgn in (1, -1):
        sring = K.resample(SCOOP, 40, closed=True)
        rim = [on_side(sgn, z, y, -0.0005) for z, y in sring]
        back = [q - np.array([sgn * 0.050, 0, 0]) for q in rim]
        p.loft([rim, back], 'trim', closed=True, flip=sgn > 0)
        c = np.mean(np.array(back), axis=0)
        p.loft([back, [tuple(c)] * len(back)], 'mesh', closed=True, flip=sgn > 0)
        # horizontal splitter vane inside the ram-air scoop
        v_a = on_side(sgn, 0.76, 0.805, 0.012)
        v_b = on_side(sgn, 0.85, 0.785, 0.012)
        p.obox('trim', tuple((v_a + v_b) * 0.5 - [sgn * 0.012, 0, 0]), (0.028, 0.006, 0.095), bevel=0.0015)
        iring = K.resample(INDICATOR, 32, closed=True)
        ip = [on_side(sgn, z, y, 0.006) for z, y in iring]
        # subtle dome curve on the amber indicator lens (not a flat disc!)
        ci = np.mean(np.array(ip), axis=0) + np.array([sgn * 0.009, 0, 0])
        mid_r = [tuple(q * 0.45 + ci * 0.55 + np.array([sgn * 0.003, 0, 0])) for q in ip]
        p.loft([ip, mid_r, [tuple(ci)] * len(ip)], 'indicator', closed=True, flip=sgn < 0)
        p.loft([ip, [tuple(q - np.array([sgn * 0.032, 0, 0])) for q in ip]], 'trim', closed=True, flip=sgn > 0)
        for poly, depth, bmat in ((SIDE_VENT, 0.045, 'mesh'), (LOW_VENT, 0.035, 'trim'), (LOW_SLOT, 0.025, 'trim')):
            vr = K.resample(poly, 24, closed=True)
            rim = [on_side(sgn, z, y, -0.0005) for z, y in vr]
            back = [q - np.array([sgn * depth, 0, 0]) for q in rim]
            p.loft([rim, back], 'trim', closed=True, flip=sgn > 0)
            c = np.mean(np.array(back), axis=0)
            p.loft([back, [tuple(c)] * len(back)], bmat, closed=True, flip=sgn > 0)
    return p, lamp


def screen(m):
    p = K.Part('screen')
    base = [(0.205, 0.975, 0.45), (0.19, 1.003, 0.50), (0.15, 1.034, 0.56), (0.08, 1.054, 0.62), (0.0, 1.06, 0.665)]
    top = [(0.15, 1.095, 0.405), (0.13, 1.128, 0.41), (0.09, 1.148, 0.418), (0.045, 1.158, 0.424), (0.0, 1.16, 0.428)]
    b = K.catmull(base + [(-x, y, z) for x, y, z in reversed(base[:-1])], 27)
    t = K.catmull(top + [(-x, y, z) for x, y, z in reversed(top[:-1])], 27)
    rows = []
    for k in range(10):
        s = k / 9
        row = []
        for (bx, by, bz), (tx, ty, tz) in zip(b, t):
            q = np.array([K.lerp(bx, tx, s), K.lerp(by, ty, s), K.lerp(bz, tz, s)])
            q[1] += 0.03 * math.sin(math.pi * s) * (1 - abs(bx) / 0.26)
            q[2] += 0.025 * math.sin(math.pi * s) * (1 - abs(bx) / 0.26)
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


def cockpit(surf):
    p = K.Part('cockpit')
    for sgn in (1, -1):
        rows = [[], []]
        for z in np.linspace(0.44, 0.37, 8):
            y = Y_TOP(z) - 0.006
            h = surf.hit((0.0, y, z), (sgn * 1.0, 0.0, 0.0))
            xo = abs(h[0][0]) if h is not None else 0.2
            rows[0].append((sgn * (xo - 0.002), y, z))
            rows[1].append((sgn * (xo - 0.05), y - 0.008, z))
        p.grid(rows, 'trim', flip=sgn < 0)
    # iconic Gen 1 Hayabusa 4-dial 340 km/h instrument cluster
    P.dash_panel(p, (0.0, 0.992, 0.456), (0.305, 0.135), math.radians(52), mat='dash')
    return p


def mirrors(m):
    p = K.Part('mirrors')
    for sgn in (1, -1):
        P.mirror(p, (sgn * 0.195, 0.99, 0.50), (sgn * 0.255, 1.08, 0.50), size=(0.125, 0.070, 0.048), stalk_r=0.011)
    return p


# ---------------------------------------------------------------- livery

ALL = [(1.3, 1.4), (1.3, -0.1), (-0.4, -0.1), (-0.4, 1.4)]
NOSE_BLUE = [(0.575, 1.30), (0.555, 0.902), (0.60, 0.865), (0.658, 0.83), (0.72, 0.79), (0.778, 0.759), (0.82, 0.733),
             (0.876, 0.707), (0.92, 0.70), (1.2, 0.69), (1.2, 1.30)]
BAND_BLUE = [(-0.30, 0.56), (-0.07, 0.548), (0.045, 0.51), (0.148, 0.486), (0.26, 0.463), (0.372, 0.441), (0.454, 0.457),
             (0.49, 0.50), (0.44, 0.555), (0.42, 0.59), (0.38, 0.61), (0.345, 0.66), (0.314, 0.707), (0.28, 0.73),
             (0.245, 0.766), (0.167, 0.744), (-0.006, 0.618), (-0.07, 0.59), (-0.30, 0.60)]
DUCT = [(0.40, 0.92), (0.36, 0.855), (0.0, 0.684), (-0.06, 0.66), (-0.06, 0.71), (0.0, 0.725), (0.36, 0.89)]
TANK_BLUE = [(0.142, 0.803), (0.04, 0.887), (-0.058, 0.948), (-0.14, 1.06), (-0.35, 1.06), (-0.35, 0.60), (-0.211, 0.67),
             (-0.075, 0.734), (0.019, 0.738), (0.106, 0.787)]


def livery(fa, tk, tail):
    """Metallic Sonic Silver ('livery_silver') two-tone secondary panels + primary 'paint'"""
    K.paint_region(fa, ALL, 'side', 'livery_silver', side=-1, min_facing=-1.01, cut=False)
    for poly, mat in ((NOSE_BLUE, 'paint'), (BAND_BLUE, 'paint'), (DUCT, 'trim')):
        K.paint_region(fa, poly, 'side', mat, side=-1, min_facing=-1.01)
    K.paint_region(tk, ALL, 'side', 'livery_silver', side=-1, min_facing=-1.01, cut=False)
    K.paint_region(tk, TANK_BLUE, 'side', 'paint', side=-1, min_facing=-1.01)
    d = K.Part('decals')
    sf = K.Surface(K.bvh_of_parts([fa]))
    st = K.Surface(K.bvh_of_parts([tk]))
    sl = K.Surface(K.bvh_of_parts([tail]))
    for side in (-1, 1):
        mir = (lambda s, t: (s, t)) if side < 0 else (lambda s, t: (-s, t))
        k = -side
        L.text(d, sf, '隼', mir(0.55, 0.632), (1.0, 0.0), 0.125, 'logo2', side, stroke=0.13, shear=0.22 * k)
        L.text(d, sf, 'HAYABUSA', mir(0.50, 0.556), (1.0, 0.0), 0.014, 'logo3', side, stroke=0.18, gap=0.2, shear=0.25 * k,
               condense=0.85, min_seg=0.2)
        L.text(d, st, 'SUZUKI', mir(0.17, 0.925), (1.0, -0.33 * k), 0.032, 'logo3', side, stroke=0.2, gap=0.18, min_seg=0.18)
        c, dv, h = np.array(mir(-0.80, 0.838)), np.array([1.0, -0.19 * k]), 0.025
        w = L.text(d, sl, 'GSX1300', tuple(c), tuple(dv), h, 'logo', side, stroke=0.2, gap=0.16, shear=0.2 * k, min_seg=0.2)
        cr = c + dv / np.linalg.norm(dv) * (w / 2 + 0.36 * h + 0.33 * h)
        L.text(d, sl, 'R', tuple(cr), tuple(dv), h, 'logo_red', side, stroke=0.2, shear=0.2 * k, min_seg=0.2)
    return d


# ---------------------------------------------------------------- tank, seat, tail

T_Z = [0.36, 0.30, 0.20, 0.10, 0.00, -0.10, -0.17, -0.24]
T_TOP = _f(list(zip(T_Z, [0.93, 0.962, 0.985, 0.995, 0.998, 0.962, 0.91, 0.84])))
T_BOT = _f(list(zip(T_Z, [0.86, 0.80, 0.75, 0.72, 0.70, 0.69, 0.69, 0.70])))
T_W = _f(list(zip(T_Z, [0.16, 0.19, 0.205, 0.207, 0.20, 0.185, 0.165, 0.14])))


def tank(m):
    p = K.Part('tank')
    zs = list(np.linspace(0.36, -0.24, 34))
    P.closed_loft(p, zs, lambda z: P.superellipse(0.0, (T_TOP(z) + T_BOT(z)) / 2, T_W(z), (T_TOP(z) - T_BOT(z)) / 2,
                                                   (T_TOP(z) - T_BOT(z)) / 2, 2.4, 3.5, n=42), n=42, mat='paint')
    cap = K.Part('tank_cap')
    cy, cz = T_TOP(0.08), 0.08
    cap.cylinder('frame', (0.0, cy - 0.004, cz), (0.0, cy + 0.005, cz), 0.048, seg=28)
    cap.cylinder('frame2', (0.0, cy + 0.004, cz), (0.0, cy + 0.008, cz), 0.031, seg=24)
    for k in range(6):
        a = 2 * math.pi * k / 6
        cap.cylinder('chrome', (0.040 * math.cos(a), cy + 0.004, cz + 0.040 * math.sin(a)),
                     (0.040 * math.cos(a), cy + 0.008, cz + 0.040 * math.sin(a)), 0.0032, seg=6)
    return p, cap


S_Z = [-0.22, -0.26, -0.33, -0.40, -0.46, -0.52, -0.56]
S_TOP = _f(list(zip(S_Z, [0.794, 0.796, 0.816, 0.83, 0.842, 0.852, 0.858])))
S_W = _f(list(zip(S_Z, [0.12, 0.14, 0.15, 0.15, 0.145, 0.135, 0.12])))
PS_Z = [-0.55, -0.585, -0.65, -0.75, -0.84, -0.88]
PS_TOP = _f(list(zip(PS_Z, [0.885, 0.912, 0.925, 0.937, 0.942, 0.935])))
TL_Z = [-0.24, -0.32, -0.42, -0.52, -0.62, -0.72, -0.82, -0.90, -0.96, -1.00, -1.035]
TL_TOP = _f(list(zip(TL_Z, [0.76, 0.79, 0.81, 0.83, 0.86, 0.885, 0.905, 0.94, 0.937, 0.912, 0.876])))
TL_BOT = _f(list(zip(TL_Z, [0.625, 0.632, 0.64, 0.645, 0.65, 0.66, 0.668, 0.675, 0.69, 0.725, 0.778])))
TL_W = _f(list(zip(TL_Z, [0.17, 0.16, 0.155, 0.15, 0.145, 0.135, 0.125, 0.115, 0.10, 0.085, 0.068])))
TAIL_END = -1.02
LAMP_TIP = -1.074


def tail_section(z):
    return P.superellipse(0.0, (TL_TOP(z) + TL_BOT(z)) / 2 + 0.01, TL_W(z), (TL_TOP(z) - TL_BOT(z)) / 2 - 0.01,
                          (TL_TOP(z) - TL_BOT(z)) / 2 + 0.01, 2.3, 2.6, n=42, x_scale_bot=0.78)


def seat_tail(m):
    seat = K.Part('seat')
    zs = list(np.linspace(-0.22, -0.56, 18))
    P.closed_loft(seat, zs, lambda z: P.superellipse(0.0, S_TOP(z) - 0.045, S_W(z), 0.045, 0.03, 2.6, 4.0, n=32), n=32, mat='seat')
    zs = list(np.linspace(-0.55, -0.88, 14))
    P.closed_loft(seat, zs, lambda z: P.superellipse(0.0, PS_TOP(z) - 0.04, 0.115, 0.04, 0.03, 2.6, 4.0, n=32), n=32, mat='seat')
    tail = K.Part('tail')
    zs = list(np.linspace(-0.24, TAIL_END, 44))
    P.closed_loft(tail, zs, tail_section, n=42, mat='paint', cap1=True)
    # sculpted teardrop Hayabusa taillight
    lamp = K.Part('taillamp')
    zs = list(np.linspace(TAIL_END + 0.006, LAMP_TIP, 9))

    def lamp_section(z):
        t = max(0.0, (z - TAIL_END) / (LAMP_TIP - TAIL_END))
        a = K.lerp(0.072, 0.034, t ** 1.6)
        return P.superellipse(0.0, 0.834 - 0.004 * t, a, K.lerp(0.032, 0.024, t), K.lerp(0.032, 0.022, t), 3.0, 3.0, n=36)
    P.closed_loft(lamp, zs, lamp_section, n=36, mat='taillight')
    for f in lamp.bm.faces:
        for lp in f.loops:
            g = K.G(lp.vert.co)
            lp[lamp.uv].uv = ((g[0] + 0.11) / 0.22, (g[1] - 0.79) / 0.085)
    hold = K.Part('plate_holder')
    P.beam_path(hold, [(0.0, 0.69, -0.90), (0.0, 0.665, -0.98), (0.0, 0.635, -1.03)], 0.09, 0.02, 'trim', n=8, r=0.3)
    P.licence_plate(hold, (0.0, 0.565, -1.055), math.radians(14), w=0.185, h=0.125)
    for sgn in (1, -1):
        hold.tube([(sgn * 0.03, 0.70, -0.97), (sgn * 0.11, 0.715, -0.98)], 0.0065, 'trim', seg=10)
        hold.obox('trim', (sgn * 0.118, 0.715, -0.982), (0.030, 0.028, 0.044), bevel=0.010)
        hold.obox('indicator', (sgn * 0.124, 0.715, -0.996), (0.028, 0.024, 0.024), bevel=0.009)
    # curved carbon rear tyre hugger hugging the rear tyre arc cleanly
    h_rows = []
    hrad = RR + 0.018
    for k in range(13):
        a = math.radians(-18 + 66 * k / 12)
        dd = np.array([0.0, math.cos(a), math.sin(a)])
        hw = 0.098
        h_rows.append([
            tuple(np.array([0.0, RR, RZ]) + dd * (hrad - 0.016) + [hw, 0, 0]),
            tuple(np.array([0.0, RR, RZ]) + dd * hrad + [hw * 0.65, 0, 0]),
            tuple(np.array([0.0, RR, RZ]) + dd * (hrad + 0.006)),
            tuple(np.array([0.0, RR, RZ]) + dd * hrad + [-hw * 0.65, 0, 0]),
            tuple(np.array([0.0, RR, RZ]) + dd * (hrad - 0.016) + [-hw, 0, 0]),
        ])
    hf, _ = hold.grid(h_rows, 'carbon')
    P._orient(hold, hf, (0, 1, 0), lambda f: True)
    return seat, tail, lamp, hold


# ---------------------------------------------------------------- frame, swingarm, engine, exhaust

FRAME_PLATE = [(-0.376, 0.718), (-0.277, 0.724), (-0.269, 0.67), (-0.245, 0.617), (-0.199, 0.603), (-0.138, 0.612),
               (-0.092, 0.597), (-0.13, 0.536), (-0.144, 0.482), (-0.136, 0.399), (-0.15, 0.353), (-0.203, 0.338),
               (-0.256, 0.36), (-0.273, 0.458), (-0.282, 0.533), (-0.306, 0.594), (-0.344, 0.654), (-0.376, 0.699)]

REARSET = [(-0.391, 0.538), (-0.381, 0.545), (-0.297, 0.526), (-0.287, 0.513), (-0.263, 0.476), (-0.246, 0.443),
           (-0.275, 0.412), (-0.299, 0.415), (-0.309, 0.446), (-0.318, 0.462), (-0.369, 0.464), (-0.387, 0.474), (-0.392, 0.501)]


def _plate(p, outline, sgn, x0, x1, inset, mat, n):
    ring = K.resample(outline, n, closed=True)
    cz, cy = np.mean(np.array(ring), axis=0)
    rings = []
    for x, ins in ((x0, 0.0), (x1 - inset, 0.0), (x1, inset)):
        rr = []
        for z, y in ring:
            d = np.array([cz - z, cy - y]); d = d / max(1e-6, np.linalg.norm(d)) * ins
            rr.append((sgn * x, y + d[1], z + d[0]))
        rings.append(rr)
    faces = p.loft(rings, mat, closed=True, cap0=True, cap1=True, smooth=True)
    P._orient(p, faces, (sgn, 0, 0), lambda f: abs(K.G(f.calc_center_median())[0]) > x1 - 0.002)


def chassis(m):
    p = K.Part('frame')
    for sgn in (1, -1):
        P.beam_path(p, [(sgn * 0.07, 0.84, 0.44), (sgn * 0.15, 0.79, 0.32), (sgn * 0.165, 0.71, 0.06), (sgn * 0.16, 0.66, -0.08),
                        (sgn * 0.158, 0.615, -0.14)], 0.042, [0.072, 0.112, 0.132, 0.132, 0.122], 'frame', n=14, r=0.14)
        _plate(p, FRAME_PLATE, sgn, 0.145, 0.172, 0.008, 'frame', 44)
        # recessed frame mounting bosses & bolts
        for (z, y), r, mat in (((-0.13, 0.539), 0.014, 'chrome'), ((-0.237, 0.591), 0.015, 'trim')):
            p.cylinder(mat, (sgn * 0.166, y, z), (sgn * 0.176, y, z), r, seg=14)
        P.beam_path(p, [(sgn * 0.13, 0.71, -0.36), (sgn * 0.11, 0.75, -0.55), (sgn * 0.07, 0.80, -0.90)], 0.022, 0.03, 'frame3', n=10)
        P.beam_path(p, [(sgn * 0.14, 0.48, -0.22), (sgn * 0.11, 0.66, -0.48)], 0.02, 0.022, 'frame3', n=6)
        _plate(p, REARSET, sgn, 0.168, 0.181, 0.004, 'frame2', 28)
        for (z, y) in ((-0.367, 0.504), (-0.331, 0.495)):
            p.obox('trim', (sgn * 0.1815, y, z), (0.003, 0.026, 0.011), bevel=0.004)
        for (z, y) in ((-0.302, 0.515), (-0.308, 0.458)):
            p.cylinder('chrome', (sgn * 0.178, y, z), (sgn * 0.187, y, z), 0.009, seg=10)
        P.peg(p, (sgn * RIDER_PEG[0], *RIDER_PEG[1:]), sgn, hanger=False, pedal=True)
        # sculpted pillion peg & silencer hanger bracket
        P.beam_path(p, [(sgn * 0.13, 0.68, -0.48), (sgn * 0.165, 0.55, -0.56), (sgn * 0.195, 0.51, -0.68)],
                    0.014, 0.024, 'frame2', n=8, r=0.25)
        P.peg(p, (sgn * 0.16, 0.53, -0.56), sgn, length=0.06, hanger=False, pedal=False)
    p.cylinder('frame', tuple(ST.at_y(0.70)), tuple(ST.at_y(0.88)), 0.036, seg=20)
    for sgn in (1, -1):
        p.cylinder('chrome', (sgn * 0.155, PIVOT[1], PIVOT[2]), (sgn * 0.176, PIVOT[1], PIVOT[2]), 0.018, seg=16)
        p.cylinder('trim', (sgn * 0.175, PIVOT[1], PIVOT[2]), (sgn * 0.178, PIVOT[1], PIVOT[2]), 0.010, seg=6)
    # braced box-section swingarm + coiled mono-shock + 3D roller chain + toothed sprocket
    sw = K.Part('swingarm')
    for sgn in (1, -1):
        # Provide a channel on the inner face for the upper chain run.
        left = sgn > 0
        x = 0.136 if left else -0.125
        P.beam_path(sw, [(x, PIVOT[1], PIVOT[2]), (x + sgn * 0.005, 0.40, -0.45), (x, RR + 0.01, RZ + 0.04)],
                    0.036 if left else 0.046, [0.102, 0.088, 0.062], 'frame', n=14, r=0.2)
        P.beam_path(sw, [(x + sgn * 0.005, 0.37, -0.25), (x + sgn * 0.005, 0.285, -0.50), (x, 0.29, -0.68)],
                    0.032, 0.032, 'frame', n=12, r=0.3)
        sw.obox('frame2', (0.131 if left else x, RR, RZ), (0.029 if left else 0.036, 0.052, 0.082), bevel=0.008, seg=2)
        sw.cylinder('chrome', (sgn * 0.136, RR, RZ), (sgn * 0.152, RR, RZ), 0.015, seg=6)
    P.beam_path(sw, [(0.136, 0.355, -0.25), (0.074, 0.357, -0.25), (-0.12, 0.42, -0.25)], 0.044, 0.064, 'frame', n=4)
    P.rear_shock(sw, (0.0, 0.37, -0.29), (0.0, 0.64, -0.17), spring_mat='shock_spring', body_mat='shock_body',
                 r_spring=0.032, wire_r=0.0062, coils=8.5, reservoir=True)
    rear, radius, x, teeth = (0.0, RR, RZ), 0.11, 0.105, 42
    P.chain(sw, (0.0, 0.36, -0.08), 0.045, rear, radius, x, teeth=teeth)
    P.sprocket(sw, rear, x, radius, teeth=teeth)
    return p, sw


def engine(m):
    p = K.Part('engine')
    p.box('engine', -0.16, 0.16, 0.20, 0.52, -0.16, 0.26, bevel=0.03, seg=3)
    ax = ((1, 0, 0), (0, 0.96, 0.28), (0, -0.28, 0.96))
    p.obox('engine', (0.0, 0.62, 0.24), (0.36, 0.22, 0.21), axes=ax, bevel=0.02, seg=3)
    p.obox('engine', (0.0, 0.76, 0.29), (0.33, 0.08, 0.20), axes=ax, bevel=0.025, seg=3)
    up = np.array([0, 0.96, 0.28])
    for k in range(7):
        c = np.array([0.0, 0.62, 0.24]) + up * (-0.088 + 0.029 * k)
        p.obox('engine', tuple(c), (0.374, 0.006, 0.224), axes=ax, bevel=0.002)
        p.obox('engine2', tuple(c + np.array([-0.188, 0, 0])), (0.002, 0.006, 0.224), axes=ax)
    for sgn, c, r in ((-1, (0.16, 0.40, -0.07), 0.105), (1, (0.16, 0.38, 0.12), 0.085)):
        x0 = sgn * c[0]
        p.revolve('engine2', [(r, 0.0), (r, 0.009), (r - 0.008, 0.022), (r * 0.6, 0.032), (0.0, 0.034)], (x0, c[1], c[2]),
                  axis=(sgn, 0, 0), seg=32)
        for k in range(10):
            t = 2 * math.pi * (k + 0.5) / 10
            q = (x0 + sgn * 0.012, c[1] + (r - 0.012) * math.sin(t), c[2] + (r - 0.012) * math.cos(t))
            p.cylinder('chrome', q, (q[0] + sgn * 0.007, q[1], q[2]), 0.0048, seg=6)
    p.box('engine', 0.14, 0.18, 0.30, 0.42, -0.14, -0.04, bevel=0.015)
    p.box('radiator', -0.21, 0.21, 0.42, 0.80, 0.40, 0.44, bevel=0.01)
    for sgn in (1, -1):
        p.obox('frame2', (sgn * 0.215, 0.61, 0.42), (0.020, 0.38, 0.046), bevel=0.006)
    return p


def exhaust(m):
    p = K.Part('headers')
    for x in (-0.12, -0.04, 0.04, 0.12):
        P.pipe(p, [(x, 0.66, 0.40), (x * 0.95, 0.52, 0.46), (x * 0.8, 0.34, 0.43), (x * 0.5, 0.20, 0.30), (x * 0.2, 0.16, 0.12)],
               0.022, mat='chamber', seg=14, n=14, cap1=False)
    p.box('chamber', -0.10, 0.10, 0.155, 0.245, -0.12, 0.10, bevel=0.04, seg=3)
    for sgn in (1, -1):
        P.pipe(p, [(sgn * 0.05, 0.19, -0.11), (sgn * 0.11, 0.21, -0.26), (sgn * 0.16, 0.31, -0.36), (sgn * 0.18, 0.38, -0.42)],
               [(0, 0.032), (1, 0.037)], mat='link', seg=18, cap1=False)
    sil = K.Part('exhaust_silencers')
    for sgn in (1, -1):
        P.silencer(sil, (sgn * 0.18, 0.37, -0.40), (sgn * 0.205, 0.555, -0.975), 0.064, 0.074,
                   mat='exhaust', cap_mat='chrome', seg=32, oval=1.12, end_cap=0.024, tip_r=0.028, strap_s=0.48)
    return p, sil


# ---------------------------------------------------------------- steering assembly, wheels

def steer_parts(m):
    """authentic Gen 1 Hayabusa KYB 43 mm USD inverted forks (anodized gold-bronze upper outer tubes + TiN inner tubes)"""
    p = K.Part('forks')
    legx = 0.105
    top_t = (0.925 - RF) / ST.axis[1]
    bot_t = (0.765 - RF) / ST.axis[1]
    for sgn in (1, -1):
        x = sgn * legx
        # cast lower axle lug + TiN inner stanchion (lower) + dust seal + thick anodized USD outer tube (upper)
        p.obox('fork_low', tuple(ST.leg_point(0.0, x) + np.array([0, -0.01, -0.01])), (0.052, 0.076, 0.064), bevel=0.012, seg=3)
        p.cylinder('fork', tuple(ST.leg_point(0.03, x)), tuple(ST.leg_point(0.245, x)), 0.0215, seg=22)
        p.cylinder('trim', tuple(ST.leg_point(0.232, x)), tuple(ST.leg_point(0.248, x)), 0.0305, seg=22)
        p.cylinder('fork_upper', tuple(ST.leg_point(0.24, x)), tuple(ST.leg_point(top_t + 0.022, x)), 0.0295, seg=24)
        p.cylinder('fork_cap', tuple(ST.leg_point(top_t + 0.020, x)), tuple(ST.leg_point(top_t + 0.040, x)), 0.021, seg=14)
        p.cylinder('chrome', tuple(ST.leg_point(-0.018, x) + [0, 0, 0.028]), tuple(ST.leg_point(-0.018, x) + [0, 0, 0.038]), 0.005, seg=6)
    for t, th in ((bot_t, 0.035), (top_t, 0.022)):
        c = ST.leg_point(t, 0) - ST.fwd * ST.offset * 0.5
        p.obox('frame2', tuple(c), (2 * legx + 0.075, th, 0.082), axes=((1, 0, 0), ST.axis, ST.fwd), bevel=0.012, seg=3)
    p.cylinder('chrome', tuple(ST.at_y(0.94)), tuple(ST.at_y(0.958)), 0.020, seg=6)
    ST.top_leg = [ST.leg_point(top_t + 0.01, legx), ST.leg_point(top_t + 0.01, -legx)]
    grips = [(0.33, 0.95, 0.385), (-0.33, 0.95, 0.385)]
    for sgn, g in ((1, grips[0]), (-1, grips[1])):
        P.clip_on(p, ST, sgn, g, reservoir=True)
    # ultra-smooth aerodynamic painted front mudguard (zero faceting!)
    mg = K.Part('mudguard')
    rows = []
    rad = RF + 0.018
    for k in range(27):
        a = math.radians(-40 + 95 * k / 26)
        d = np.array([0, math.cos(a), math.sin(a)])
        w = 0.071 - 0.010 * (k / 26) ** 2
        half_c = [
            (w, rad - 0.035), (w * 0.96, rad - 0.016), (w * 0.85, rad),
            (w * 0.45, rad + 0.007), (0.0, rad + 0.009),
            (-w * 0.45, rad + 0.007), (-w * 0.85, rad),
            (-w * 0.96, rad - 0.016), (-w, rad - 0.035),
        ]
        rows.append([tuple(ST.axle + d * rr + np.array([xx, 0, 0])) for xx, rr in half_c])
    faces, _ = mg.grid(rows, 'paint')
    P._orient(mg, faces, (0, 1, 0), lambda f: K.G(f.calc_center_median())[1] > ST.axle[1] + 0.2)
    mgi = inner_skin(mg, 0.003)
    return p, mg, mgi, grips


def wheels(m, wf_node, sf_node, wr_node, sr_node):
    sp = K.Part('wheel_front')
    P.tyre(sp, ST.axle, RF, WF, seg=64)
    P.rim(sp, ST.axle, 0.085, spokes=3, style='curved', spoke_w=0.048, spoke_depth=0.030, seg=64,
          mounts=(0.068, 0.068), axle=(0.084, 0.084))
    for sgn in (1, -1):
        P.floating_disc(sp, ST.axle, sgn * 0.072, 0.16, 0.115, carrier='carrier', bobbin='chrome', bolt='chrome',
                        arms=6, arm_w=0.030, bobbins=8, hub=(0.042, 0.072), hub_bolts=6, wave=0.0, n=72, seg=36)
    cal = K.Part('calipers_front')
    for sgn in (1, -1):
        yoke_pt = ST.leg_point(0.40, sgn * 0.09)
        P.caliper(cal, ST.axle, sgn * 0.072, 0.16, 140, side=sgn, size=(0.038, 0.145, 0.056),
                  pots=6, line_to=tuple(yoke_pt))
    sp.build(sf_node, m.mats, sharp=35)
    cal.build(wf_node, m.mats, sharp=35)
    rp = K.Part('wheel_rear')
    rc = np.array([0.0, RR, RZ])
    P.tyre(rp, rc, RR, WR, seg=64, bead_half=0.071)
    P.rim(rp, rc, 0.15, spokes=3, style='curved', spoke_w=0.054, spoke_depth=0.034, seg=64,
          mounts=(0.102, 0.071), axle=(0.12, 0.113))
    P.floating_disc(rp, rc, -0.075, 0.12, 0.085, carrier='disc_steel', bolt='chrome', arms=5, arm_w=0.02,
                    bobbins=0, hub=(0.04, 0.058), hub_bolts=5, wave=0.0, n=64, seg=30)
    cal = K.Part('caliper_rear')
    P.caliper(cal, rc, -0.075, 0.12, 250, side=-1, size=(0.032, 0.090, 0.048), pots=2, axle_block=0.112)
    rp.build(sr_node, m.mats, sharp=35)
    cal.build(wr_node, m.mats, sharp=35)


# ---------------------------------------------------------------- the whole bike

def build(o=None):
    o = o or {}
    m = materials(o.get('paint', '#18266e'))
    root = K.node('hayabusa')
    body = K.node('body', root)
    steer = K.node('steer', body, origin=tuple(ST.head), y_axis=tuple(ST.axis))
    wf = K.node('wheel_f', steer, origin=tuple(ST.axle))
    sf = K.node('spin_f', wf, origin=tuple(ST.axle))
    wr = K.node('wheel_r', body, origin=(0, RR, RZ))
    sr = K.node('spin_r', wr, origin=(0, RR, RZ))
    fa, fai, fae, fab, surf = fairing(m)
    ns, hl = nose(m, surf)
    sc, sci, sct = screen(m)
    mi = mirrors(m)
    tk, tcap = tank(m)
    seat, tail, tlamp, hold = seat_tail(m)
    fr, sw = chassis(m)
    en = engine(m)
    hd, sil = exhaust(m)
    forks, mg, mgi, grips = steer_parts(m)
    dec = livery(fa, tk, tail)
    cp = cockpit(surf)
    for part in (fa, fai, tk, tail):
        part.build(body, m.mats, sharp=75)
    ns.build(body, m.mats, sharp=42)
    for part in (fae, fab, hl, sc, sci, sct, mi, tcap, seat, tlamp, hold, fr, sw, en, hd, dec, cp):
        part.build(body, m.mats, sharp=38)
    sil.build(body, m.mats, sharp=42)
    for part in (forks, mg, mgi):
        part.build(steer, m.mats, sharp=48)
    wheels(m, wf, sf, wr, sr)
    if o.get('rider', True):
        rn = K.node('rider', body)
        rp = K.Part('rider_body')
        info = RD.build(rp, {'hip': (0, 0.880, -0.37), 'grips': grips, 'bar_roots': ST.top_leg,
                             'peg': RIDER_PEG, 'foot_out': 0.063,
                             'ball_reach': 0.096, 'foot_pitch': 0.124,
                             'reach': 0.49, 'look': 0.06})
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
