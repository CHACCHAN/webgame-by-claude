"""
MotoGP-grade sculpted motorcycle racer for TOUGE NOCTURNE:
- Natural athletic riding tuck with realistic anatomical proportions (~1.74 m)
- Matte-satin cowhide one-piece racing leathers with perforated chest/thigh ventilation panels, real 3D ribbed
  leather accordion stretch bellows (lumbar back, rear shoulders, elbows, knees, boot instep & Achilles), central
  zipper track + YKK slider + collar throat snap, sculpted MotoGP aerodynamic speed hump with recessed vent louvers,
  and flush dual-layer carbon + brushed titanium shoulder & elbow sliders + ergonomic teardrop knee pucks
- Detailed gauntlet racing gloves with dual velcro straps, carbon knuckle shell, finger armour & articulated curled
  fingers gripping the bars
- Multi-layer MotoGP racing boots with TPU shin guard, calf ratchet strap, ribbed flex zones, moulded heel counter,
  articulated ankle torsion brace with titanium pivot bolt, lugged sole & bolted titanium toe slider
- 64x36 equirectangular UV-mapped MotoGP full-face helmet (razor-sharp graphic livery, zero polygon stair-stepping),
  sculpted chin/brow/crown vents, flush twin-channel rear crown diffuser, dark balaclava neck gaiter, 3D rubber
  eyeport perimeter seal, wrap-around glossy dark iridium-smoke visor, visor lock tab, temple ratchet plates &
  metallic tear-off posts.
"""
import math

import numpy as np

import bike_kit as K

# realistic adult MotoGP rider proportions (~1.74 m)
SPINE = 0.505
HIP_W = 0.088
SHO_W = 0.172
UPPER_ARM = 0.292
FOREARM = 0.265
THIGH = 0.435
SHIN = 0.432
NECK = 0.050


def ik2(a, t, l1, l2, pole):
    a, t = np.array(a, float), np.array(t, float)
    d = t - a
    L = float(np.linalg.norm(d))
    L = min(L, (l1 + l2) * 0.992)
    u = K.unit(d)
    t = a + u * L
    x = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    h = math.sqrt(max(0.0, l1 * l1 - x * x))
    p = np.array(pole, float)
    p = K.unit(p - u * (p @ u))
    return a + u * x + p * h, t


def _anatomical_chain(part, pts, radii_x, radii_y, mat, seg=24, mats=None, cap0=True, cap1=True,
                      rib_span=None, rib_dir=(0, 1, 0), rib_count=5, rib_amp=0.0045, strap=None):
    """continuous multi-station elliptical loft along a smooth Catmull-Rom path with optional 3D leather accordion
    ribs or subtle anatomical muscle cross-section shaping"""
    path = K.catmull(pts, max(22, (len(pts) - 1) * 7))
    # Fit the closure to the calf itself. A circular sleeve cuts in and out of this
    # curved elliptical loft, leaving broken stripes when seen from behind.
    if strap is not None:
        ds = np.linalg.norm(np.array(path) - strap, axis=1)
        j = int(np.argmin(ds[:-1] + ds[1:]))
        v = K.unit(np.array(path[j + 1]) - path[j])
        c = (np.array(path[j]) + path[j + 1]) * 0.5
        path[j], path[j + 1] = c - v * 0.012, c + v * 0.012
        under = mats

        def band_material(i, row):
            if row == j:
                return 'rider_trim'
            return under(i, row) if under else mat

        mats = band_material
    P, T, N, Bn = K.frame_along(path)
    m = len(P)
    fx = K.Pchip([(i / (len(radii_x) - 1), v) for i, v in enumerate(radii_x)])
    fy = K.Pchip([(i / (len(radii_y) - 1), v) for i, v in enumerate(radii_y)])
    rd = K.unit(rib_dir)
    rings = []
    for i in range(m):
        s = i / (m - 1)
        rx, ry = fx(s), fy(s)
        if strap is not None and i in (j, j + 1):
            rx += 0.0015
            ry += 0.0015
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            d_vec = Bn[i] * math.cos(a) * rx + N[i] * math.sin(a) * ry
            if rib_span is not None and rib_span[0] <= s <= rib_span[1]:
                u_n = K.unit(d_vec)
                align = max(0.0, float(u_n @ rd))
                if align > 0.25:
                    u_s = (s - rib_span[0]) / max(1e-6, rib_span[1] - rib_span[0])
                    env = math.sin(math.pi * u_s) ** 0.65 * K.smoothstep(0.25, 0.72, align)
                    pleat = 0.5 + 0.5 * math.sin(u_s * rib_count * 2.0 * math.pi)
                    d_vec = d_vec + u_n * (rib_amp * env * pleat)
            ring.append(tuple(P[i] + d_vec))
        rings.append(ring)
    # Bn is tangent cross normal. Wind the shell like Part.tube so the normals point out.
    return part.loft(rings, mat, closed=True, cap0=cap0, cap1=cap1, smooth=True, mats=mats, flip=True)


def _accordion_patch(part, centre, axis_rib, axis_w, out_n, length, width, ribs=6, depth=0.0048, curve_w=0.012,
                     mat='rider_stretch'):
    """real 3D sculpted leather accordion flex bellows curving flush over a joint (lumbar, shoulder, knee, elbow, boot)"""
    c = np.array(centre, float)
    ar = K.unit(axis_rib)
    aw = K.unit(axis_w - ar * float(np.array(axis_w) @ ar))
    on = K.unit(out_n)
    if float(np.cross(aw, ar) @ on) < 0:
        aw = -aw
    nu = ribs * 4 + 1
    nv = 9
    rows = []
    for iu in range(nu):
        u = iu / (nu - 1)
        su = (u - 0.5) * length
        # smooth rounded rib pleat profile + tapered start/end into suit leather
        env_u = K.smoothstep(0.0, 0.12, u) * (1.0 - K.smoothstep(0.88, 1.0, u))
        pleat = 0.5 - 0.5 * math.cos(u * ribs * 2.0 * math.pi)
        row = []
        for iv in range(nv):
            v = iv / (nv - 1)
            sv = (v - 0.5) * width
            env_v = math.sin(math.pi * v) ** 0.55
            arch = -curve_w * ((2.0 * v - 1.0) ** 2)
            lift = (0.0015 + depth * pleat) * env_u * env_v
            pt = c + ar * su + aw * sv + on * (arch + lift)
            row.append(tuple(pt))
        rows.append(row)
    faces, _ = part.grid(rows, mat, smooth=True)
    # orient outward along +on
    acc = sum(np.array(K.G(fc.normal)) @ on for fc in faces)
    if acc < 0:
        for fc in faces:
            fc.normal_flip()
    return faces


def _curved_armour_pad(part, centre, axis_l, axis_w, out_n, length, width, thick, curve_l=0.014, curve_w=0.016,
                       mat='rider_carbon', seg=16):
    """sleek flush double-curved MotoGP armour shell hugging the underlying muscle/joint surface"""
    c = np.array(centre, float)
    al = K.unit(axis_l)
    on = K.unit(out_n - al * float(np.array(out_n) @ al))
    aw = K.unit(np.cross(on, al))
    if float(aw @ np.array(axis_w)) < 0:
        aw = -aw
        al = -al
    # 5 stations along length, super-elliptical cross section with flat-curved underside
    rings = []
    for sl, rw, rh in ((-0.50, 0.24, 0.001), (-0.30, 0.45, 0.78), (0.0, 0.50, 1.00),
                       (0.30, 0.44, 0.76), (0.50, 0.22, 0.001)):
        dl = sl * length
        drop_l = -curve_l * (2.0 * sl) ** 2
        ring = []
        for ki in range(seg):
            a = 2 * math.pi * ki / seg
            ca, sa = math.cos(a), math.sin(a)
            dw = ca * rw * width
            drop_w = -curve_w * (ca ** 2)
            ho = (thick * rh * (sa ** 0.85)) if sa >= 0 else (-0.004 * abs(sa))
            ring.append(tuple(c + al * dl + aw * dw + on * (drop_l + drop_w + ho)))
        rings.append(ring)
    faces = part.loft(rings, mat, closed=True, cap0=True, cap1=True, smooth=True)
    acc = sum(np.array(K.G(fc.normal)) @ (np.array(K.G(fc.calc_center_median())) - c) for fc in faces)
    if acc < 0:
        for fc in faces:
            fc.normal_flip()
    return faces


def torso(part, hip, sho, up_hint):
    """anatomical MotoGP one-piece racing leather torso: pectoral plates, tapered waist, latissimus V-taper,
    built-in deltoid shoulder flares, sculpted aero speed hump with recessed vent louvers, real 3D ribbed lumbar
    accordion bellows, central zipper + collar velcro tab & waist kidney belt"""
    H, S = np.array(hip, float), np.array(sho, float)
    ax = K.unit(S - H)
    back = K.unit(np.cross(np.array([1.0, 0, 0]), ax))
    if back @ np.array(up_hint) < 0:
        back = -back
    L = float(np.linalg.norm(S - H))
    # pronounced athletic MotoGP crouch bow
    C = (H + S) * 0.5 + back * 0.068
    # dense longitudinal stations for crisp ribcage, waist, lumbar pleats, glutes & deltoid flare
    sec = [
        (-0.15, 0.128, 0.098, 0.098, -0.016),
        (-0.07, 0.162, 0.114, 0.120, -0.005),
        (0.02,  0.166, 0.116, 0.118,  0.000),
        (0.11,  0.158, 0.110, 0.108,  0.002),
        (0.19,  0.150, 0.106, 0.104,  0.003),
        (0.28,  0.146, 0.106, 0.104,  0.003),
        (0.37,  0.150, 0.110, 0.108,  0.002),
        (0.46,  0.160, 0.116, 0.112,  0.000),
        (0.55,  0.174, 0.122, 0.116, -0.002),
        (0.64,  0.188, 0.124, 0.118, -0.003),
        (0.73,  0.200, 0.122, 0.118, -0.004),
        (0.82,  0.210, 0.118, 0.116, -0.006),
        (0.90,  0.208, 0.108, 0.112, -0.008),
        (0.97,  0.182, 0.092, 0.100, -0.011),
        (1.03,  0.136, 0.074, 0.084, -0.013),
        (1.09,  0.092, 0.062, 0.072, -0.013),
        (1.15,  0.068, 0.054, 0.062, -0.012),
    ]
    seg = 48
    rings = []
    ss = [row[0] for row in sec]
    pts_mid, bks = [], []
    for s, hw, df, db, sh in sec:
        t = min(1.0, max(0.0, s))
        p = (1 - t) ** 2 * H + 2 * t * (1 - t) * C + t * t * S
        if s < 0:
            p = H + ax * s * L
        if s > 1:
            p = S + ax * (s - 1) * L
        tan = K.unit(2 * (1 - t) * (C - H) + 2 * t * (S - C)) if 0 <= s <= 1 else ax
        bk = K.unit(np.cross(np.array([1.0, 0, 0]), tan))
        if bk @ back < 0:
            bk = -bk
        pts_mid.append(p)
        bks.append(bk)
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            cx, cy = math.cos(a), math.sin(a)            # cx: lateral, cy: + back / - front
            e = 2.55
            fx = math.copysign(abs(cx) ** (2 / e), cx)
            fy = math.copysign(abs(cy) ** (2 / e), cy)
            d = db if cy > 0 else df
            # sculpted MotoGP aerodynamic speed hump with crisp tapered bevel
            hump = 0.0
            if cy > 0:
                h_lon = K.smoothstep(0.42, 0.78, s) * (1.0 - K.smoothstep(0.98, 1.11, s))
                h_lat = math.exp(-(abs(cx) / 0.36) ** 2.6)
                hump = 0.062 * h_lon * (max(0.0, cy) ** 2.4) * h_lat
            # sculpted gluteal contour at lower seat area
            glute = 0.014 * max(0.0, cy) ** 2 * K.smoothstep(-0.14, -0.02, s) * (1.0 - K.smoothstep(0.06, 0.16, s)) * \
                (1.0 - 0.55 * math.exp(-(cx / 0.16) ** 2))
            # anatomical spine channel below hump
            spine_dip = -0.009 * max(0.0, cy) ** 4 * math.exp(-(cx / 0.16) ** 2) * (1.0 - K.smoothstep(0.40, 0.52, s))
            # subtle pectoral & ribcage volume on chest
            chest = 0.013 * max(0.0, -cy) ** 2 * K.smoothstep(0.52, 0.78, s) * (1.0 - K.smoothstep(0.88, 0.99, s)) * \
                (1.0 - 0.38 * math.exp(-(cx / 0.20) ** 2))
            # smooth shoulder/deltoid lateral fullness blending into arms
            delt_x = 0.014 * (abs(cx) ** 2.5) * K.smoothstep(0.68, 0.84, s) * (1.0 - K.smoothstep(0.92, 1.02, s))
            q = p + np.array([1.0, 0, 0]) * (fx * (hw + delt_x)) + bk * (fy * d + sh + hump + glute + spine_dip - chest)
            ring.append(tuple(q))
        rings.append(ring)

    def mats(i, j):
        s = 0.5 * (ss[j] + ss[j + 1])
        a = 2 * math.pi * (i + 0.5) / seg
        cx, cy = math.cos(a), math.sin(a)
        # central chest zipper strip
        if cy < -0.95 and 0.12 < s < 1.06:
            return 'visor_trim'
        # perforated leather chest ventilation panels
        if cy < -0.32 and 0.44 < s < 0.88 and 0.10 < abs(cx) < 0.70:
            return 'rider_perf'
        # sleek tapered speed hump accent chevron stripes
        if cy > 0.74 and 0.54 < s < 0.96:
            sw = 0.24 - 0.06 * (s - 0.54)
            if sw - 0.08 < abs(cx) < sw:
                return 'rider_trim'
        # lateral torso racing trim swoosh (clean diagonal band along ribs)
        if abs(cx) > 0.88 and 0.30 < s < 0.80:
            return 'rider_trim'
        # stretch Kevlar underarm & inner-hip flex zones
        if abs(cx) > 0.82 and (0.82 < s < 0.96 or 0.08 < s < 0.24):
            return 'rider_stretch'
        # lumbar lower-back perforated/stretch surround
        if cy > 0.48 and 0.11 < s < 0.34 and abs(cx) < 0.72:
            return 'rider_stretch'
        return 'rider_suit'

    part.loft(rings, 'rider_suit', closed=True, cap0=True, cap1=False, mats=mats)

    # real 3D 7-rib accordion leather stretch bellows across the lower lumbar back
    s_lum = 0.22
    p_lum = (1 - s_lum) ** 2 * H + 2 * s_lum * (1 - s_lum) * C + s_lum * s_lum * S
    t_lum = K.unit(2 * (1 - s_lum) * (C - H) + 2 * s_lum * (S - C))
    bk_lum = K.unit(np.cross(np.array([1.0, 0, 0]), t_lum))
    if bk_lum @ back < 0:
        bk_lum = -bk_lum
    _accordion_patch(part, p_lum + bk_lum * 0.105, t_lum, (1, 0, 0), bk_lum,
                     length=0.115, width=0.225, ribs=7, depth=0.0052, curve_w=0.036, mat='rider_stretch')

    # flush dark aero exhaust vent louvers recessed cleanly into upper & lower MotoGP speed hump
    for s_v, db_v, sh_v, w_v, h_v in ((0.90, 0.112, -0.008, 0.052, 0.014), (0.64, 0.118, -0.003, 0.044, 0.014)):
        p_v = (1 - s_v) ** 2 * H + 2 * s_v * (1 - s_v) * C + s_v * s_v * S
        t_v = K.unit(2 * (1 - s_v) * (C - H) + 2 * s_v * (S - C))
        bk_v = K.unit(np.cross(np.array([1.0, 0, 0]), t_v))
        if bk_v @ back < 0:
            bk_v = -bk_v
        hv = 0.062 * K.smoothstep(0.42, 0.78, s_v) * (1.0 - K.smoothstep(0.98, 1.11, s_v))
        part.obox('visor_trim', tuple(p_v + bk_v * (db_v + sh_v + hv - 0.002)), (w_v, h_v, 0.008),
                  axes=((1, 0, 0), tuple(t_v), tuple(bk_v)), bevel=0.0025)

    # central 3D metallic zipper slider & race comfort collar with velcro throat tab
    col_p = S + ax * (0.115 * L) - back * 0.011
    part.cylinder('rider_stretch', tuple(col_p - ax * 0.014), tuple(col_p + ax * 0.022), 0.070, seg=28, cap=False)
    part.cylinder('rider_trim', tuple(col_p - ax * 0.018), tuple(col_p + ax * 0.006), 0.074, seg=28, cap=False)
    # front velcro collar snap tab
    part.obox('rider_trim', tuple(col_p - back * 0.072), (0.052, 0.022, 0.012),
              axes=((1, 0, 0), tuple(ax), tuple(back)), bevel=0.004)
    part.cylinder('chrome', tuple(col_p - back * 0.076 + np.array([0.016, 0, 0])),
                  tuple(col_p - back * 0.080 + np.array([0.016, 0, 0])), 0.0045, seg=10)


def helmet(part, centre, fwd, up, scale=1.0):
    """64x36 UV-mapped MotoGP full-face racing helmet (Shoei X-Fifteen / AGV Pista GP RR proportions):
    razor-sharp equirectangular livery (zero polygon stair-stepping), sculpted cheek channels & chin aero spoiler,
    flush twin-channel rear crown diffuser (no protruding ducktail), 3D rubber eyeport perimeter seal, wrap-around
    glossy iridium-smoke visor, visor lock tab, temple ratchet plates, metallic tear-off posts, chin/brow/crown vents
    & dark balaclava neck roll."""
    f = K.unit(fwd)
    u = K.unit(up - f * (np.array(up) @ f))
    l = np.cross(u, f)
    c = np.array(centre, float)
    seg, rings = 64, 34
    # realistic compact MotoGP shell proportions
    R = (0.118 * scale, 0.132 * scale, 0.156 * scale)

    def shell_pt(el, az):
        dl = math.cos(el) * math.sin(az)
        df = math.cos(el) * math.cos(az)
        du = math.sin(el)
        pf, pl, pu = df * R[2], dl * R[0], du * R[1]
        # lower neck roll taper + sculpted cheek pad indentation along lower jaw
        if du < -0.32:
            k = K.smoothstep(-0.32, -1.0, du)
            pl *= 1.0 - 0.30 * k
            pf *= 1.0 - 0.22 * k
        # sculpted aero chin bar pushing cleanly forward & subtly pointed
        if df > 0.0 and du < 0.05:
            k = K.smoothstep(0.05, -0.58, du) * (df ** 1.45)
            pf += 0.048 * scale * k
            pu -= 0.020 * scale * k
            pl *= 1.0 - 0.14 * k
        # subtle integrated MotoGP twin-channel rear crown aero profile (smooth, flush — zero ducktail!)
        if df < 0.0 and -0.15 < du < 0.68:
            kb = ((-df) ** 1.9) * K.smoothstep(-0.15, 0.28, du) * (1.0 - K.smoothstep(0.46, 0.72, du))
            # subtle twin-ridge longitudinal aero wake on upper rear
            lat_a = abs(math.sin(az))
            ridge = 1.0 + 0.28 * math.exp(-((lat_a - 0.26) / 0.14) ** 2) - 0.16 * math.exp(-(lat_a / 0.14) ** 2)
            pf -= 0.024 * scale * kb * ridge
        # sleek side aero cheek crease
        pl *= 1.0 - 0.07 * (abs(math.sin(az)) ** 3.5)
        # recessed eyeport cavity behind the separate 3D wrap-around visor
        az_max = math.radians(75)
        el_top = math.radians(23.5 - 11.0 * (min(1.0, abs(az) / az_max) ** 2))
        el_bot = math.radians(-17.5 + 6.0 * (min(1.0, abs(az) / az_max) ** 2))
        in_port = df > 0.0 and abs(az) < az_max and el_bot < el < el_top
        p = c + f * pf + l * pl + u * pu
        n = K.unit(f * df / R[2] + l * dl / R[0] + u * du / R[1])
        if in_port:
            p = p - n * (0.006 * scale)
        return p, n, in_port

    # open-seam 64x34 spherical grid so UV u runs cleanly 0.0 -> 1.0 with zero seam wrap artifact!
    rows = []
    uvs = []
    port_rows = []
    for j in range(rings + 1):
        th = math.pi * (0.018 + 0.935 * j / rings)
        el = math.pi / 2 - th
        v_uv = (el + math.pi / 2) / math.pi
        row, urow, prow = [], [], []
        for i in range(seg + 1):
            u_uv = i / seg
            az = (u_uv - 0.5) * 2.0 * math.pi
            p, _, in_p = shell_pt(el, az)
            row.append(tuple(p))
            urow.append((u_uv, v_uv))
            prow.append(in_p)
        rows.append(row)
        uvs.append(urow)
        port_rows.append(prow)

    faces, vs = part.grid(rows, 'rider_helmet', smooth=True)
    # orient shell normals outward (away from centre c)
    acc = sum(np.array(K.G(fc.normal)) @ (np.array(K.G(fc.calc_center_median())) - c) for fc in faces)
    if acc < 0:
        for fc in faces:
            fc.normal_flip()
    # assign razor-sharp equirectangular UVs + dark recessed eyeport backing material
    v_to_ij = {}
    for j in range(rings + 1):
        for i in range(seg + 1):
            v_to_ij[vs[j][i]] = (i, j)
    for fc in faces:
        ij = [v_to_ij[v] for v in fc.verts]
        if all(port_rows[jj][ii] for ii, jj in ij):
            fc.material_index = part.slot('visor_trim')
        for lp in fc.loops:
            ii, jj = v_to_ij[lp.vert]
            lp[part.uv].uv = uvs[jj][ii]

    # cap top crown & dark lower neck-roll base opening (with clean pole UVs)
    top_ring = [vs[0][i] for i in range(seg)]
    bot_ring = [vs[rings][i] for i in range(seg)]
    f_top = part.cap(top_ring, 'rider_helmet', flip=True)
    for fc in (f_top if isinstance(f_top, list) else ([f_top] if f_top else [])):
        for lp in fc.loops:
            lp[part.uv].uv = (0.5, 0.995)
    part.cap(bot_ring, 'visor_trim', flip=False)

    # separate smooth curved wrap-around 3D dark iridium-smoke visor
    v_rows = []
    nv, nu = 12, 32
    az_lim = math.radians(76)
    for j in range(nv + 1):
        tv = j / nv
        row = []
        for i in range(nu + 1):
            tu = (i / nu) * 2.0 - 1.0
            az = tu * az_lim
            el_top = math.radians(24.0 - 11.2 * (tu * tu))
            el_bot = math.radians(-18.0 + 6.2 * (tu * tu))
            el = K.lerp(el_bot, el_top, tv)
            p, n, _ = shell_pt(el, az)
            row.append(tuple(p + n * (0.0095 * scale)))
        v_rows.append(row)
    vfaces, _ = part.grid(v_rows, 'visor', smooth=True)
    acc = sum(np.array(K.G(fc.normal)) @ f for fc in vfaces)
    if acc < 0:
        for fc in vfaces:
            fc.normal_flip()

    # 3D rubber eyeport perimeter beading framing top & bottom of visor cleanly
    top_bead, bot_bead = [], []
    for i in range(25):
        tu = (i / 24) * 2.0 - 1.0
        az = tu * az_lim
        el_t = math.radians(24.6 - 11.2 * (tu * tu))
        el_b = math.radians(-18.6 + 6.2 * (tu * tu))
        pt, nt, _ = shell_pt(el_t, az)
        pb, nb, _ = shell_pt(el_b, az)
        top_bead.append(tuple(pt + nt * (0.0038 * scale)))
        bot_bead.append(tuple(pb + nb * (0.0038 * scale)))
    part.tube(top_bead, 0.0032 * scale, 'visor_trim', seg=8, cap0=True, cap1=True)
    part.tube(bot_bead, 0.0032 * scale, 'visor_trim', seg=8, cap0=True, cap1=True)

    # 3D center visor lock tab at bottom-center of shield
    vl, vn, _ = shell_pt(math.radians(-17.8), 0.0)
    part.obox('visor_trim', tuple(vl + vn * (0.010 * scale)), (0.018 * scale, 0.009 * scale, 0.006 * scale),
              axes=(tuple(l), tuple(u), tuple(f)), bevel=0.002)

    # flush temple visor ratchet base-plates, pivot screws & metallic tear-off pins
    for sgn in (1, -1):
        piv, pn, _ = shell_pt(math.radians(4.5), sgn * math.radians(80))
        part.cylinder('visor_trim', tuple(piv - pn * 0.003), tuple(piv + pn * 0.0065), 0.019 * scale, seg=18)
        part.cylinder('rider_carbon', tuple(piv + pn * 0.0055), tuple(piv + pn * 0.0085), 0.013 * scale, seg=16)
        part.cylinder('chrome', tuple(piv + pn * 0.0080), tuple(piv + pn * 0.0098), 0.0038 * scale, seg=10)
        # tear-off post on visor
        tp, tn, _ = shell_pt(math.radians(5.5), sgn * math.radians(54))
        part.cylinder('chrome', tuple(tp + tn * 0.0085), tuple(tp + tn * 0.013), 0.0028 * scale, seg=8)

    # sculpted chin intake vent scoop with recessed mesh grille
    cv, cn, _ = shell_pt(math.radians(-30), 0.0)
    part.obox('visor_trim', tuple(cv + cn * (0.002 * scale)), (0.048 * scale, 0.018 * scale, 0.012 * scale),
              axes=(tuple(l), tuple(u), tuple(f)), bevel=0.004, seg=2)
    part.obox('mesh', tuple(cv + cn * (0.0065 * scale)), (0.036 * scale, 0.010 * scale, 0.004 * scale),
              axes=(tuple(l), tuple(u), tuple(f)), bevel=0.001)
    # lower aero chin wind spoiler lip
    cl, cln, _ = shell_pt(math.radians(-46), 0.0)
    part.obox('rider_carbon', tuple(cl + cln * (0.002 * scale)), (0.072 * scale, 0.009 * scale, 0.014 * scale),
              axes=(tuple(l), tuple(u), tuple(f)), bevel=0.003)

    # twin forehead brow intake vents & dual top-crown intake scoops
    for sgn in (-1, 1):
        bv, bn, _ = shell_pt(math.radians(36), sgn * math.radians(20))
        part.obox('visor_trim', tuple(bv + bn * (0.0015 * scale)), (0.022 * scale, 0.008 * scale, 0.024 * scale),
                  axes=(tuple(l), tuple(u), tuple(f)), bevel=0.003)
        kv, kn, _ = shell_pt(math.radians(60), sgn * math.radians(32))
        part.obox('visor_trim', tuple(kv + kn * (0.0015 * scale)), (0.020 * scale, 0.008 * scale, 0.032 * scale),
                  axes=(tuple(l), tuple(u), tuple(f)), bevel=0.003)
        # flush twin rear crown exhaust extractor vents (tucked cleanly into shell, zero float)
        ev, en, _ = shell_pt(math.radians(22), sgn * math.radians(154))
        part.obox('visor_trim', tuple(ev - en * (0.002 * scale)), (0.022 * scale, 0.008 * scale, 0.016 * scale),
                  axes=(tuple(l), tuple(u), tuple(f)), bevel=0.0025)

    # lower rubber neck-roll gasket rim around bottom edge of helmet
    nr_pts = []
    for i in range(32):
        az = 2 * math.pi * i / 32 - math.pi
        pnr, nnr, _ = shell_pt(math.radians(-62), az)
        nr_pts.append(tuple(pnr + nnr * (0.002 * scale)))
    nr_pts.append(nr_pts[0])
    part.tube(nr_pts, 0.0065 * scale, 'visor_trim', seg=8, cap0=False, cap1=False)


def glove(part, grip, bar_out, fwd, up):
    """MotoGP gauntlet racing glove: overlapping cuff with dual velcro wrist straps, perforated backhand,
    sculpted dual-piece carbon knuckle shell, finger-knuckle armour & articulated curled fingers gripping the bar"""
    g = np.array(grip, float)
    o = K.unit(bar_out)
    u = K.unit(up - o * (np.array(up) @ o))
    f = np.cross(o, u)
    if f @ np.array(fwd) < 0:
        f = -f
    # Concave palm over the rubber grip. The inner face follows the 16.5 mm
    # radius of the bar, with a small allowance for compression of the leather.
    section = [(-46, -6), (-26, -10), (-17, -5), (-15, 6), (-9, 13),
               (0, 16), (10, 13), (20, 10), (26, 17), (25, 29), (15, 36),
               (-11, 39), (-32, 35), (-47, 23), (-51, 9)]
    rings = []
    for x, scale in ((-43, 0.63), (-38, 0.91), (-29, 1), (29, 1), (38, 0.91), (43, 0.63)):
        rings.append([tuple(g + 0.001 * (o * x + u * (42 + scale * (y - 42)) + f * z * scale))
                      for z, y in section])
    part.loft(rings, 'rider_glove', cap0=True, cap1=True, flip=o[0] > 0)
    # perforated leather backhand insert
    part.obox('rider_perf', tuple(g + u * 0.033 - f * 0.016), (0.066, 0.012, 0.044), axes=(o, u, f), bevel=0.005, seg=2)
    # sculpted carbon knuckle armour shell + outer titanium palm slider accent
    part.obox('rider_carbon', tuple(g + u * 0.036 + f * 0.022), (0.078, 0.018, 0.030), axes=(o, u, f), bevel=0.007, seg=3)
    part.obox('rider_titanium', tuple(g + u * 0.041 + f * 0.022), (0.058, 0.007, 0.016), axes=(o, u, f), bevel=0.003, seg=2)
    # Close the fingers onto the bar, leaving the unsqueezed levers clear at rest.
    for k, reach in enumerate((0.0005, 0.001, 0, -0.001)):
        base = g + o * (0.0195 * k - 0.029)
        knuckle = base + u * 0.019 + f * (0.028 + reach)
        points = [base + u * 0.025 + f * 0.015, knuckle,
                  base - u * 0.004 + f * (0.026 + 0.4 * reach),
                  base - u * 0.018 + f * 0.0165, base - u * 0.023 + f * 0.002]
        part.tube(points, [0.0102, 0.0094, 0.0088, 0.0082, 0.0078], 'rider_glove', seg=9)
        part.obox('rider_carbon', tuple(knuckle + u * 0.007 + f * 0.003), (0.014, 0.007, 0.013),
                  axes=(o, u, f), bevel=0.003)
    # articulated thumb wrapping cleanly underneath inboard
    thumb = [g - o * 0.035 + u * 0.009 - f * 0.027,
             g - o * 0.042 - u * 0.011 - f * 0.024,
             g - o * 0.029 - u * 0.023 - f * 0.011,
             g - o * 0.012 - u * 0.025 - f * 0.009]
    part.tube(thumb, [0.012, 0.0105, 0.0092, 0.0088], 'rider_glove', seg=10)


def boot(part, ankle, ball, out):
    """multi-layer MotoGP racing boot (Alpinestars Supertech R / Dainese style): contoured vamp & tapered toe box,
    ribbed front instep & rear Achilles accordion bellows, moulded heel counter, external articulated ankle torsion
    brace with brushed titanium pivot bolt, lugged sole with arch step & bolted titanium toe slider"""
    A, Bp = np.array(ankle, float), np.array(ball, float)
    f = K.unit(Bp - A)
    o = np.array([out, 0.0, 0.0])
    u = np.array([0.0, f[2], -f[1]])
    # sculpted main foot/vamp loft from heel to sleek tapered toe
    pts = [
        A - f * 0.056 + u * 0.006,
        A + f * 0.012 + u * 0.010,
        A + f * 0.095 + u * 0.005,
        Bp + f * 0.044 - u * 0.003,
        Bp + f * 0.094 - u * 0.007,
    ]
    _anatomical_chain(part, pts, [0.038, 0.043, 0.041, 0.039, 0.023], [0.038, 0.045, 0.042, 0.031, 0.018],
                      'rider_boot', seg=20)
    # ribbed front instep flex bellows + rear Achilles flex bellows
    _accordion_patch(part, A + f * 0.052 + u * 0.047, f - u * 0.10, o, u + f * 0.10,
                     length=0.058, width=0.068, ribs=4, depth=0.0036, curve_w=0.021, mat='rider_stretch')
    _accordion_patch(part, A - f * 0.044 + u * 0.039, f + u * 0.06, o, u,
                     length=0.036, width=0.054, ribs=4, depth=0.0034, curve_w=0.004, mat='rider_stretch')
    # moulded TPU heel counter with lateral rib
    part.obox('rider_slider', tuple(A - f * 0.045 + u * 0.008), (0.086, 0.066, 0.048), axes=(o, u, f), bevel=0.016, seg=3)
    # Moulded outsole, continuous under the heel and upturned at the toe.
    # The flat section is tangent to the peg, with a bevel for cornering clearance.
    rings = []
    for z, width, lift in ((-62, 25, 2), (-48, 38, 0), (6, 41, 0), (46, 36, 3),
                           (85, 40, 0), (153, 41, 0), (190, 37, 2), (217, 29, 6), (228, 18, 11)):
        h = lift - 44.5
        ring = [(-width + 9, h), (width - 9, h), (width, h + 9), (width, h + 15),
                (width - 6, h + 19), (-width + 6, h + 19), (-width, h + 15), (-width, h + 9)]
        rings.append([tuple(A + (o * x + u * y + f * z) * 0.001) for x, y in ring])
    part.loft(rings, 'visor_trim', cap0=True, cap1=True, flip=out < 0)
    # articulated external ankle torsion brace + brushed titanium pivot bolt
    part.obox('rider_carbon', tuple(A + o * 0.043 + u * 0.024 - f * 0.008), (0.010, 0.062, 0.036),
              axes=(o, u, f), bevel=0.004, seg=2)
    part.cylinder('rider_titanium', tuple(A + o * 0.045 + u * 0.016 - f * 0.008),
                  tuple(A + o * 0.052 + u * 0.016 - f * 0.008), 0.0095, seg=14)
    # bolted brushed titanium toe slider on outside front of boot
    part.obox('rider_titanium', tuple(Bp + f * 0.052 + o * 0.036 - u * 0.016), (0.012, 0.020, 0.054),
              axes=(o, u, f), bevel=0.005, seg=2)
    for dz in (-0.014, 0.014):
        part.cylinder('chrome', tuple(Bp + f * (0.052 + dz) + o * 0.040 - u * 0.016),
                      tuple(Bp + f * (0.052 + dz) + o * 0.044 - u * 0.016), 0.0024, seg=8)


def build(part, pose):
    H = np.array(pose['hip'], float)
    grips = [np.array(g, float) for g in pose['grips']]
    peg_x, peg_y, peg_z = pose['peg']
    reach = pose.get('reach', 0.45) - 0.032
    best = None
    for k in range(95):
        th = math.radians(15 + k)
        S = H + np.array([0, math.cos(th), math.sin(th)]) * SPINE
        d = float(np.linalg.norm(S + np.array([SHO_W, -0.02, 0]) - grips[0]))
        if best is None or abs(d - reach) < best[0]:
            best = (abs(d - reach), th, S)
    th, S = best[1], best[2]
    # slightly deeper, more natural athletic forward tuck
    S = S + np.array([0, pose.get('sho_dy', -0.042), 0.020])
    torso(part, H, S, np.array([0, 1.0, -0.45]))
    shoulders = [S + np.array([SHO_W, -0.016, 0.006]), S + np.array([-SHO_W, -0.016, 0.006])]

    # seamless sculpted arms (blended deltoid → bicep/tricep → elbow → muscular forearm → gauntlet)
    for sgn, sh, g in ((1, shoulders[0], grips[0]), (-1, shoulders[1], grips[1])):
        el, wr = ik2(sh, g, UPPER_ARM, FOREARM, (sgn * 0.62, -0.82, -0.22))
        wrist = g - K.unit(g - el) * 0.056
        # extend proximal point deeper into torso deltoid pocket so shoulder flows organically with zero step!
        arm_pts = [
            sh - np.array([sgn * 0.055, -0.010, -0.010]),
            sh + np.array([sgn * 0.005, 0.006, 0.004]),
            sh + (el - sh) * 0.34,
            sh + (el - sh) * 0.72,
            el,
            el + (wrist - el) * 0.28,
            el + (wrist - el) * 0.66,
            wrist,
        ]
        _anatomical_chain(
            part, arm_pts,
            [0.082, 0.072, 0.062, 0.054, 0.048, 0.052, 0.044, 0.036],
            [0.084, 0.075, 0.065, 0.056, 0.050, 0.053, 0.045, 0.037],
            'rider_suit', seg=22,
            mats=lambda i, j: 'rider_stretch' if (8 <= j <= 30 and 12 <= i <= 18) else
                              ('rider_trim' if (12 <= j <= 38 and i in (2, 3)) else 'rider_suit'),
        )
        # real 3D 5-rib rear shoulder / armhole leather accordion stretch gusset
        uarm = K.unit(el - sh)
        s_out = K.unit(np.array([sgn * 0.90, 0.36, 0.04]))
        s_back = K.unit(np.array([sgn * 0.35, 0.55, -0.75]))
        _accordion_patch(part, sh - np.array([sgn * 0.012, -0.012, 0.056]),
                         np.array([sgn * 0.85, -0.25, -0.45]), np.array([0, 0.85, 0.52]), s_back,
                         length=0.078, width=0.085, ribs=5, depth=0.0042, curve_w=0.016, mat='rider_stretch')
        # flush dual-layer MotoGP shoulder slider (carbon shell + brushed titanium impact plate proudly visible!)
        s_fwd = K.unit(np.cross(s_out, uarm))
        sh_c = sh + uarm * 0.028 + s_out * 0.070
        _curved_armour_pad(part, sh_c, uarm, s_fwd, s_out, length=0.092, width=0.070, thick=0.012,
                           curve_l=0.015, curve_w=0.018, mat='rider_carbon', seg=16)
        _curved_armour_pad(part, sh_c + s_out * 0.007, uarm, s_fwd, s_out, length=0.056, width=0.044, thick=0.006,
                           curve_l=0.008, curve_w=0.010, mat='rider_titanium', seg=14)

        # real 3D 4-rib elbow accordion flex bellows just above outer elbow
        farm = K.unit(wrist - el)
        el_out = K.unit(np.array([sgn * 0.72, -0.58, -0.38]))
        _accordion_patch(part, el - uarm * 0.048 + el_out * 0.050, uarm, np.cross(uarm, el_out), el_out,
                         length=0.058, width=0.068, ribs=4, depth=0.0042, curve_w=0.015, mat='rider_stretch')
        # flush dual-layer MotoGP elbow slider (carbon backing + brushed titanium puck cleanly visible!)
        el_dir = K.unit(farm - uarm)
        el_c = el + el_out * 0.048
        _curved_armour_pad(part, el_c, el_dir, np.cross(el_out, el_dir), el_out, length=0.074, width=0.054, thick=0.011,
                           curve_l=0.012, curve_w=0.013, mat='rider_carbon', seg=14)
        _curved_armour_pad(part, el_c + el_out * 0.006, el_dir, np.cross(el_out, el_dir), el_out, length=0.044,
                           width=0.032, thick=0.006, curve_l=0.006, curve_w=0.006, mat='rider_titanium', seg=12)

        # gauntlet cuff with dual velcro wrist & forearm cinch straps
        cuff_dir = K.unit(wrist - el)
        part.tube([tuple(wrist - cuff_dir * 0.092), tuple(wrist - cuff_dir * 0.032), tuple(wrist + cuff_dir * 0.012)],
                  [0.050, 0.045, 0.041], 'rider_glove', seg=18)
        part.cylinder('rider_trim', tuple(wrist - cuff_dir * 0.072), tuple(wrist - cuff_dir * 0.056), 0.0515, seg=18, cap=False)
        part.cylinder('visor_trim', tuple(wrist - cuff_dir * 0.036), tuple(wrist - cuff_dir * 0.020), 0.0465, seg=18, cap=False)
        root = pose['bar_roots'][0 if sgn > 0 else 1]
        glove(part, g, g - root, (0, 0, 1), (0, 1, 0))

    # Support the ball of the foot on the usable length of the actual footrest.
    # 44.5 mm from ankle to outsole + 11.5 mm peg radius, less 0.5 mm compression.
    f = K.unit(np.array([0.0, -pose.get('foot_pitch', 0.084), 1.0]))
    u = np.array([0.0, f[2], -f[1]])
    for sgn in (1, -1):
        peg = np.array([sgn * (peg_x + pose['foot_out']), peg_y, peg_z])
        hipj = H + np.array([sgn * HIP_W, -0.010, 0.022])
        ankle = peg + u * 0.0555 - f * pose.get('ball_reach', 0.115)
        knee, ankle = ik2(hipj, ankle, THIGH, SHIN, (sgn * pose.get('knee_out', 0.195), 0.52, 1.0))
        c_strap = knee + (ankle - knee) * 0.34
        # extend proximal hip point slightly deeper into pelvis so hip blends seamlessly!
        leg_pts = [
            hipj - np.array([sgn * 0.042, -0.006, 0.012]),
            hipj + (knee - hipj) * 0.22,
            hipj + (knee - hipj) * 0.56,
            hipj + (knee - hipj) * 0.84,
            knee,
            knee + (ankle - knee) * 0.30,
            knee + (ankle - knee) * 0.66,
            ankle,
        ]
        _anatomical_chain(
            part, leg_pts,
            [0.104, 0.096, 0.084, 0.068, 0.058, 0.062, 0.053, 0.046],
            [0.112, 0.102, 0.088, 0.071, 0.062, 0.064, 0.055, 0.048],
            'rider_suit', seg=24, strap=c_strap,
            mats=lambda i, j: 'rider_boot' if j >= 28 else
                              ('rider_perf' if (6 <= j <= 19 and 15 <= i <= 21) else 'rider_suit'),
        )
        # real 3D 5-rib leather accordion stretch panel right above the kneecap!
        th_d = K.unit(knee - hipj)
        sh_d = K.unit(ankle - knee)
        kn_up = K.unit(np.array([sgn * 0.24, 0.72, 0.65]))
        kn_lat = K.unit(np.cross(th_d, kn_up))
        _accordion_patch(part, knee - th_d * 0.072 + kn_up * 0.064, th_d, kn_lat, kn_up,
                         length=0.076, width=0.104, ribs=5, depth=0.0052, curve_w=0.024, mat='rider_stretch')

        # multi-layer TPU shin armour plate with recessed vent slots + upper calf ratchet buckle strap
        shin_fwd = K.unit(np.cross(np.array([1.0, 0, 0]), sh_d))
        if shin_fwd[2] < 0:
            shin_fwd = -shin_fwd
        sh_mid = knee + (ankle - knee) * 0.56
        _curved_armour_pad(part, sh_mid + shin_fwd * 0.046, -sh_d, (1, 0, 0), shin_fwd,
                           length=0.205, width=0.088, thick=0.013, curve_l=0.008, curve_w=0.024, mat='rider_boot', seg=16)
        # recessed shin armour vent slots + upper calf closure strap
        part.obox('visor_trim', tuple(sh_mid + shin_fwd * 0.056 - sh_d * 0.025), (0.044, 0.022, 0.006),
                  axes=((1, 0, 0), tuple(-sh_d), tuple(shin_fwd)), bevel=0.002)
        part.obox('rider_titanium', tuple(c_strap + np.array([sgn * 0.058, 0, 0])), (0.012, 0.022, 0.032),
                  axes=((sgn, 0, 0), tuple(-sh_d), tuple(shin_fwd)), bevel=0.003)

        # ergonomic MotoGP teardrop knee slider on matte velcro backing pad
        k_axis = K.unit(knee - ankle)
        k_out = K.unit(np.array([sgn * 0.94, -0.14, 0.28]))
        k_fwd = K.unit(np.cross(k_out, k_axis))
        if k_fwd[2] < 0:
            k_fwd = -k_fwd
        k_axis = K.unit(np.cross(k_fwd, k_out))
        kout = knee + k_out * 0.050 - k_axis * 0.028 + k_fwd * 0.008
        _curved_armour_pad(part, kout - k_out * 0.003, k_axis, k_fwd, k_out, length=0.118, width=0.072, thick=0.006,
                           curve_l=0.014, curve_w=0.016, mat='rider_stretch', seg=16)
        _curved_armour_pad(part, kout + k_out * 0.003, k_axis, k_fwd, k_out, length=0.098, width=0.058, thick=0.012,
                           curve_l=0.012, curve_w=0.014, mat='rider_slider', seg=16)

        ball = ankle + f * 0.133
        boot(part, ankle, ball, sgn)

    # dark balaclava neck gaiter & sculpted forward-looking MotoGP helmet (tucked down behind screen)
    nb = S + K.unit(S - H) * 0.050 + np.array([0.0, 0.008, 0.014])
    look_up = pose.get('head_up', 0.0)
    ndir = K.unit(np.array([0, math.cos(th * 0.44 - look_up), math.sin(th * 0.44 - look_up)]))
    hc = nb + ndir * (NECK + 0.068)
    part.tube([tuple(nb - ndir * 0.032), tuple(nb + ndir * (NECK + 0.012))], [0.056, 0.050], 'rider_stretch', seg=20)
    pitch = pose.get('look', 0.05)
    fwd = np.array([0, -math.sin(pitch), math.cos(pitch)])
    upv = np.array([0, math.cos(pitch), math.sin(pitch)])
    helmet(part, hc + fwd * 0.026, fwd, upv, scale=0.95)
    return {'shoulder': S, 'lean_deg': math.degrees(th), 'head': hc}
