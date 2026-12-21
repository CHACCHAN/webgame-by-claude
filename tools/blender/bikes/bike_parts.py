"""
High-detail shared mechanical parts for the motorcycles of TOUGE NOCTURNE (nsr250r, ninjah2, hayabusa):
wheels (UV-mapped sport tyre with valve stem, sculpted spoked rim, 72-seg floating discs with 3D hollow bobbins and
countersunk hex bolts, sculpted multi-piston calipers with braided brake lines), steering geometry, clip-on race
controls (billet clamps, switch cubes, levers, fluid reservoirs), coiled helical rear shocks with piggyback
reservoirs, toothed rear sprockets with lightening cutouts, 3D roller-link drive chains, knurled rear-set pegs with
brake/shift pedals and linkage, fairing fastener bolts, aerodynamic mirrors, licence plate assemblies, and lofts.
"""
import math

import bmesh
import numpy as np

import bike_kit as K

BEAD_R = 0.2159     # 17" rim bead seat radius


# ---------------------------------------------------------------- steering geometry

class Steering:
    """rake (rad), trail (m), front axle (z, y): the steering axis, fork offset, head stock"""

    def __init__(self, wb, rf, rake_deg, trail, head_y):
        self.rake = math.radians(rake_deg)
        self.trail = trail
        self.fz = wb / 2
        self.rf = rf
        self.axis = np.array([0.0, math.cos(self.rake), -math.sin(self.rake)])   # up the steering axis
        self.ground = np.array([0.0, 0.0, self.fz + trail])
        self.offset = rf * math.sin(self.rake) - trail * math.cos(self.rake)
        self.head = self.at_y(head_y)
        self.axle = np.array([0.0, rf, self.fz])
        self.fwd = np.array([0.0, math.sin(self.rake), math.cos(self.rake)])

    def at_y(self, y):
        t = y / self.axis[1]
        return self.ground + self.axis * t

    def leg_point(self, y_along, x):
        return self.axle + self.axis * y_along + np.array([x, 0, 0])


# ---------------------------------------------------------------- wheels, tyres, rims, brakes

def tyre(part, centre, R, width, mat='tire', seg=64, rim_r=BEAD_R + 0.011, repeats=6, bead_half=None):
    """high-res motorcycle sport tyre with proper sidewall/tread UVs for pbr_sport_tyre()"""
    h = R - rim_r
    w2 = width / 2
    bead = w2 * 0.64 if bead_half is None else bead_half
    pts = [
        (rim_r - 0.002, bead),
        (rim_r + h * 0.14, w2 * 0.84),
        (rim_r + h * 0.34, w2 * 0.96),
        (rim_r + h * 0.56, w2 * 1.00),
        (rim_r + h * 0.76, w2 * 0.94),
        (R - h * 0.10, w2 * 0.72),
        (R - h * 0.03, w2 * 0.42),
        (R, w2 * 0.14),
        (R, -w2 * 0.14),
        (R - h * 0.03, -w2 * 0.42),
        (R - h * 0.10, -w2 * 0.72),
        (rim_r + h * 0.76, -w2 * 0.94),
        (rim_r + h * 0.56, -w2 * 1.00),
        (rim_r + h * 0.34, -w2 * 0.96),
        (rim_r + h * 0.14, -w2 * 0.84),
        (rim_r - 0.002, -bead),
    ]
    prof_2d = K.catmull([(p[1], p[0]) for p in pts], 25)
    prof = [(p[1], p[0]) for p in prof_2d]
    # build ring grid with explicit UV mapping (v = arc length fraction 0..1 across profile)
    c = np.array(centre, float)
    arc = [0.0]
    for a, b in zip(prof[:-1], prof[1:]):
        arc.append(arc[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    vs_uv = [s / arc[-1] for s in arc]
    rows = []
    for i in range(seg):
        t = 2 * math.pi * i / seg
        ct, st = math.cos(t), math.sin(t)
        rows.append([(c[0] + x, c[1] + r * ct, c[2] + r * st) for r, x in prof])
    faces, vs = part.grid(rows, mat, smooth=True, closed_v=True, closed_u=False)
    where = {}
    for j, row in enumerate(vs):
        for i, v in enumerate(row):
            where[v] = (j, i)
    for f in faces:
        js = [where[v][0] for v in f.verts]
        seam = 0 in js and (seg - 1) in js
        for lp in f.loops:
            j, i = where[lp.vert]
            if seam and j == 0:
                j = seg
            lp[part.uv].uv = (j / seg * repeats, vs_uv[i])
    return faces


def axle_pin(part, mat, centre, x0, x1, radius, seg, cap=True, smooth=True):
    """Outward-facing sleeve or fastener parallel to the wheel axle."""
    lo, hi = sorted((x0, x1))
    profile = [(radius, hi), (radius, lo)]
    if cap:
        profile = [(0.0, hi), *profile, (0.0, lo)]
    part.revolve(mat, profile, centre, seg=seg, smooth=smooth)


def rim(part, centre, width, spokes=7, style='straight', mat='rim', seg=64, hub_w=None, spoke_w=0.026, phase=0.0,
        spoke_depth=0.03, offset=0.0, *, mounts, axle):
    """high-detail rim: stepped bead lips, barrel, machined hub with dust seals, sculpted tapered spokes & valve stem"""
    c = np.array(centre, float)
    w2 = width / 2
    lip = BEAD_R + 0.014
    prof = [
        (lip - 0.004, w2 + 0.006), (lip + 0.001, w2 + 0.003), (lip + 0.001, w2 - 0.003),
        (BEAD_R + 0.002, w2 - 0.007), (BEAD_R - 0.005, w2 * 0.56), (BEAD_R - 0.022, w2 * 0.24),
        (BEAD_R - 0.022, -w2 * 0.24), (BEAD_R - 0.005, -w2 * 0.56), (BEAD_R + 0.002, -w2 + 0.007),
        (lip + 0.001, -w2 + 0.003), (lip + 0.001, -w2 - 0.003), (lip - 0.004, -w2 - 0.006),
        (lip - 0.011, -w2 - 0.002), (BEAD_R - 0.031, -w2 * 0.25),
        (BEAD_R - 0.031, w2 * 0.25), (lip - 0.011, w2 + 0.002),
    ]
    # Spend the centre loop of the flat well on closing the previously open lip.
    prof = [(r, a + offset) for r, a in prof + prof[:1]]
    part.revolve(mat, prof, c, axis=(1, 0, 0), seg=seg)
    # machined hub with bearing bosses, axle bore & wheel spacers
    hw = hub_w if hub_w is not None else width * 0.92
    # Left and right boss faces meet the disc or sprocket carrier. Extend
    # the spacers to the fork legs / adjuster blocks, retaining the axle line.
    left, right = mounts
    hp = [
        (0.014, left + 0.010), (0.024, left + 0.010), (0.024, left + 0.002),
        (0.052, left), (0.062, hw * 0.35), (0.064, hw * 0.18),
        (0.064, -hw * 0.18), (0.062, -hw * 0.35), (0.052, -right),
        (0.024, -right - 0.002), (0.024, -right - 0.010), (0.014, -right - 0.010),
    ]
    part.revolve(mat, hp, c, axis=(1, 0, 0), seg=32, cap0=True, cap1=True)
    for sgn, boss, end in ((1, left, axle[0]), (-1, right, axle[1])):
        if end > boss + 0.010:
            axle_pin(part, 'chrome', c, sgn * (boss + 0.008), sgn * end, 0.016, seg=16, cap=False)
    # 90-degree valve stem on the rim well
    va = phase + math.pi / spokes
    vd = np.array([0.0, math.cos(va), math.sin(va)])
    vb = c + np.array([offset, 0, 0]) + vd * (BEAD_R - 0.028)
    part.cylinder('chrome', tuple(vb), tuple(vb - vd * 0.022), 0.0045, seg=10)
    part.cylinder('trim', tuple(vb - vd * 0.020), tuple(vb - vd * 0.029), 0.0055, seg=10)
    # sculpted tapered spokes (10-sided chamfered aerodynamic beam section with hub & rim fillets)
    rin, rout = 0.054, BEAD_R - 0.024
    for k in range(spokes):
        a0 = 2 * math.pi * k / spokes + phase
        if style == 'split':
            # Y-split spoke: leaves hub close together and fans outward to rim
            for side_s in (-1, 1):
                path, wv, dv = [], [], []
                n = 9
                for i in range(n):
                    s = i / (n - 1)
                    r = K.lerp(rin, rout, s)
                    aa = a0 + side_s * (0.022 + 0.095 * (s ** 1.15))
                    path.append(c + np.array([offset, r * math.cos(aa), r * math.sin(aa)]))
                    flare = 1.0 + 0.28 * (1 - s) ** 3 + 0.20 * s ** 4
                    wv.append(spoke_w * K.lerp(1.15, 0.78, s) * flare)
                    dv.append(spoke_depth * K.lerp(1.10, 0.72, s) * flare)
                part.tube(path, wv, mat, seg=10, ry=dv, twist_ref=(1, 0, 0), cap0=False, cap1=False)
        else:
            path, wv, dv = [], [], []
            n = 9
            for i in range(n):
                s = i / (n - 1)
                r = K.lerp(rin, rout, s)
                aa = a0 + (0.24 * math.sin(math.pi * s * 0.9) if style == 'curved' else 0.0)
                path.append(c + np.array([offset, r * math.cos(aa), r * math.sin(aa)]))
                flare = 1.0 + 0.25 * (1 - s) ** 3 + 0.18 * s ** 4
                wv.append(spoke_w * K.lerp(1.22, 0.85, s) * flare)
                dv.append(spoke_depth * K.lerp(1.12, 0.75, s) * flare)
            part.tube(path, wv, mat, seg=10, ry=dv, twist_ref=(1, 0, 0), cap0=False, cap1=False)


def disc(part, centre, x, r_out, r_in=None, thick=0.005, mat='disc', carrier='rim', bolts=6, holes=True, seg=60,
         wave=False):
    """fallback wrapper forwarding to floating_disc for consistent realism"""
    r_in = r_in if r_in is not None else r_out - 0.04
    floating_disc(part, centre, x, r_out, r_in, thick=thick, ring=mat, carrier=carrier, bobbin='chrome',
                  bolt='chrome', arms=bolts, bobbins=bolts * 2 if holes else 0, hub=(0.040, 0.064),
                  hub_bolts=bolts, wave=0.02 if wave else 0.0, n=seg)


def floating_disc(part, centre, x, r_out, r_in, thick=0.0055, ring='disc', carrier='disc_carrier', bobbin='gold',
                  bolt='gold', arms=5, bobbins=10, hub=(0.042, 0.068), hub_bolts=6, wave=0.02, reps=12, n=72, arm_w=0.014,
                  seg=40):
    """high-detail floating brake disc: 72-seg drilled steel ring with chamfered edges, sculpted carrier spider with
    thickness, real 3D hollow floating bobbins (outer collar + dark centre recess), and countersunk hex hub bolts"""
    c = np.array(centre, float) + np.array([x, 0, 0])
    s = 1.0 if x >= 0 else -1.0
    t2 = thick / 2
    rows = [[], [], [], []]
    for i in range(n):
        a = 2 * math.pi * i / n
        ro = r_out * (1 - wave * (0.5 + 0.5 * math.cos(a * reps))) if wave else r_out
        dv = np.array([0, math.cos(a), math.sin(a)])
        rows[0].append(tuple(c + dv * r_in + [t2, 0, 0]))
        rows[1].append(tuple(c + dv * ro + [t2, 0, 0]))
        rows[2].append(tuple(c + dv * ro - [t2, 0, 0]))
        rows[3].append(tuple(c + dv * r_in - [t2, 0, 0]))
    faces, vs = part.grid(rows, ring, smooth=False, closed_u=True, closed_v=True)
    where = {}
    for j, row in enumerate(vs):
        for i, v in enumerate(row):
            where[v] = (i, j)
    for f in faces:
        ids = [where[v][0] for v in f.verts]
        seam = 0 in ids and (n - 1) in ids
        for lp in f.loops:
            i, j = where[lp.vert]
            if seam and i == 0:
                i = n
            lp[part.uv].uv = (i / n * reps, 0.012 if j in (0, 3) else 0.988)
    _orient(part, faces, (1, 0, 0), lambda f: K.G(f.calc_center_median())[0] > c[0] + t2 * 0.5)
    # 3D carrier rings with chamfered depth
    xc = -s * 0.0012
    cr0, cr1 = r_in - 0.013, r_in + 0.001
    for (ra, rb), t, sg in (((cr0, cr1), 0.0032, seg), ((hub[0], hub[1]), 0.0038, max(18, seg * 2 // 3))):
        prof = [(ra, t), (rb, t), (rb, -t), (ra, -t), (ra, t)]
        part.revolve(carrier, prof, tuple(c + [xc, 0, 0]), axis=(1, 0, 0), seg=sg, smooth=False)
    for k in range(arms):
        a = 2 * math.pi * (k + 0.25) / arms
        dv = np.array([0, math.cos(a), math.sin(a)])
        tv = np.array([0, -math.sin(a), math.cos(a)])
        r0, r1 = hub[1] - 0.006, cr0 + 0.004
        part.obox(carrier, tuple(c + [xc, 0, 0] + dv * (r0 + r1) / 2), (0.0065, r1 - r0, arm_w),
                  axes=((1, 0, 0), tuple(dv), tuple(tv)), bevel=0.0016, seg=2)
    # 3D hollow floating bobbins (machined flange + dark recessed centre bore)
    for k in range(bobbins):
        a = 2 * math.pi * (k + 0.5) / bobbins
        q = c + np.array([0, math.cos(a), math.sin(a)]) * (r_in - 0.0015)
        bprof = [(0.0032, 0.0048), (0.0072, 0.0048), (0.0072, -0.0048), (0.0032, -0.0048)]
        part.revolve(bobbin, bprof, tuple(q), axis=(1, 0, 0), seg=12, smooth=False)
        part.cylinder('trim', tuple(q - [0.0036, 0, 0]), tuple(q + [0.0036, 0, 0]), 0.0035, seg=10)
    # countersunk Allen hub bolts
    for k in range(hub_bolts):
        a = 2 * math.pi * (k + 0.5) / hub_bolts
        q = c + [xc, 0, 0] + np.array([0, math.cos(a), math.sin(a)]) * (hub[0] + hub[1]) / 2
        part.cylinder(bolt, tuple(q + [s * 0.003, 0, 0]), tuple(q + [s * 0.0075, 0, 0]), 0.0060, seg=12)
        part.cylinder('trim', tuple(q + [s * 0.0072, 0, 0]), tuple(q + [s * 0.0080, 0, 0]), 0.0030, seg=6)


def caliper(part, centre, x, r_disc, angle_deg, size=(0.036, 0.11, 0.055), mat='brake', side=1,
            pots=4, radial=False, line_to=None, axle_block=None):
    """sculpted multi-piston motorcycle caliper: split body halves, cooling ribs, piston caps, bridge bolts,
    pad backing plates, bleed nipple, banjo bolt & optional braided stainless brake hose"""
    a = math.radians(angle_deg)
    dv = np.array([0.0, math.sin(a), math.cos(a)])        # radially outward
    tv = np.array([0.0, math.cos(a), -math.sin(a)])       # tangent along disc
    c = np.array(centre, float) + np.array([x, 0, 0]) + dv * (r_disc - 0.018)
    s = 1.0 if side >= 0 else -1.0
    w, L, h = size[0], size[1], size[2]
    ax = ((1.0, 0, 0), tuple(dv), tuple(tv))
    if axle_block is not None:
        # The two double-sided rear arms need a fixed carrier between the
        # adjuster and the outboard caliper half. Leave the rotating spacer free.
        inside = abs(x) + 0.012
        boss = [(0.017, inside), (0.026, inside), (0.026, axle_block),
                (0.017, axle_block), (0.017, inside)]
        part.revolve(mat, boss[::-1], centre, axis=(s, 0, 0), seg=16)
        end = r_disc - 0.018 - h * 0.34
        for sign in (-1, 1):
            outline = [(0.017, 0.001), (end, L * 0.15), (end, L * 0.37), (0.014, 0.016)]
            rings = [[tuple(centre + dv * r + tv * (sign * t) + [s * a, 0, 0]) for r, t in outline]
                     for a in (inside + 0.001, inside + 0.009)]
            part.loft(rings, mat, smooth=False, cap0=True, cap1=True, flip=s * sign > 0)
    # outer & inner cast halves straddling the disc
    part.obox(mat, tuple(c + [s * (w * 0.44), 0, 0]), (w * 0.62, h * 0.94, L * 0.96), axes=ax, bevel=0.009, seg=3)
    part.obox(mat, tuple(c - [s * (w * 0.36), 0, 0]), (w * 0.48, h * 0.88, L * 0.90), axes=ax, bevel=0.008, seg=2)
    # outer bridge arches (open window over the pads in the middle)
    for ts in (-L * 0.33, L * 0.33):
        part.obox(mat, tuple(c + [s * 0.003, 0, 0] + dv * (h * 0.38) + tv * ts), (w * 0.98, h * 0.28, L * 0.28),
                  axes=ax, bevel=0.005, seg=2)
    # visible brake pad backing plates & retaining pin
    part.obox('brake_pad', tuple(c + dv * 0.005), (0.014, h * 0.66, L * 0.72), axes=ax, bevel=0.002)
    part.cylinder('chrome', tuple(c - [w * 0.55, 0, 0] + dv * (h * 0.28)), tuple(c + [w * 0.55, 0, 0] + dv * (h * 0.28)),
                  0.0035, seg=8)
    # machined circular piston bosses on the outer face (2 per side for 4-pot, 3 for 6-pot)
    n_p = 3 if pots >= 6 else (2 if pots >= 4 else 1)
    for k in range(n_p):
        frac = 0.0 if n_p == 1 else -0.28 + 0.56 * k / (n_p - 1)
        pr = 0.0155 if n_p == 2 else (0.0125 if n_p == 3 else 0.017)
        pc = c + [s * (w * 0.72), 0, 0] + dv * (-h * 0.04) + tv * (L * frac)
        part.cylinder(mat, tuple(pc), tuple(pc + [s * 0.0045, 0, 0]), pr, seg=14)
        part.cylinder('trim', tuple(pc + [s * 0.0042, 0, 0]), tuple(pc + [s * 0.0052, 0, 0]), pr * 0.72, seg=14)
        part.cylinder(mat, tuple(pc + [s * 0.0048, 0, 0]), tuple(pc + [s * 0.0062, 0, 0]), pr * 0.62, seg=14)
    # bridge bolts + mounting ears + hex bolts
    for ts in (-L * 0.42, L * 0.42):
        bp = c + [s * (w * 0.70), 0, 0] + dv * (h * 0.34) + tv * ts
        part.cylinder('chrome', tuple(bp), tuple(bp + [s * 0.006, 0, 0]), 0.0045, seg=6)
    if radial:
        for ts in (-L * 0.38, L * 0.38):
            ep = c + [s * (w * 0.15), 0, 0] - dv * (h * 0.52) + tv * ts
            part.cylinder(mat, tuple(ep), tuple(ep - dv * 0.018), 0.011, seg=12)
            part.cylinder('chrome', tuple(ep - dv * 0.018), tuple(ep - dv * 0.025), 0.006, seg=6)
    # bleed nipple + rubber cap & banjo fitting at the upper end
    bn = c + [s * (w * 0.25), 0, 0] + dv * (h * 0.48) + tv * (L * 0.36)
    part.cylinder('chrome', tuple(bn), tuple(bn + dv * 0.012), 0.0045, seg=8)
    part.cylinder('trim', tuple(bn + dv * 0.011), tuple(bn + dv * 0.020), 0.005, seg=8)
    bj = c + [s * (w * 0.35), 0, 0] + dv * (h * 0.44) - tv * (L * 0.24)
    part.cylinder('chrome', tuple(bj), tuple(bj + [s * 0.014, 0, 0]), 0.0075, seg=10)
    if line_to is not None:
        end = np.array(line_to, float)
        mid1 = bj + [s * 0.012, 0, 0] + dv * 0.04
        mid2 = (mid1 + end) * 0.5 + np.array([s * 0.015, 0.02, -0.02])
        pipe(part, [tuple(bj + [s * 0.008, 0, 0]), tuple(mid1), tuple(mid2), tuple(end)], 0.0042, mat='brake_line', seg=8, n=12)


def sprocket(part, centre, x, r, teeth=40, mat='chain', carrier_mat='frame2'):
    """realistic toothed rear sprocket with protruding teeth, sculpted lightening windows & 6 flange nuts"""
    c = np.array(centre, float) + np.array([x, 0, 0])
    # outer toothed ring (alternating root / tooth tip around perimeter)
    n = teeth * 2
    r_root = r - 0.0055
    r_in = r - 0.015
    t2 = 0.0036
    rows = [[], [], [], []]
    for i in range(n):
        a = 2 * math.pi * i / n
        rr = r if i % 2 == 0 else r_root
        dv = np.array([0.0, math.cos(a), math.sin(a)])
        rows[0].append(tuple(c + dv * r_in + [t2, 0, 0]))
        rows[1].append(tuple(c + dv * rr + [t2, 0, 0]))
        rows[2].append(tuple(c + dv * rr - [t2, 0, 0]))
        rows[3].append(tuple(c + dv * r_in - [t2, 0, 0]))
    part.grid(rows, mat, smooth=False, closed_u=True, closed_v=True, flip=True)
    # inner hub flange + 6 spokes (leaving real open lightening windows between spokes!)
    hub_r0, hub_r1 = 0.036, 0.056
    part.revolve(carrier_mat, [(hub_r0, t2), (hub_r1, t2), (hub_r1, -t2), (hub_r0, -t2), (hub_r0, t2)],
                 tuple(c), axis=(1, 0, 0), seg=24, smooth=False)
    for k in range(6):
        a = 2 * math.pi * k / 6
        dv = np.array([0.0, math.cos(a), math.sin(a)])
        tv = np.array([0.0, -math.sin(a), math.cos(a)])
        part.obox(carrier_mat, tuple(c + dv * (hub_r1 + r_in) * 0.5), (t2 * 1.9, r_in - hub_r1 + 0.008, 0.016),
                  axes=((1, 0, 0), tuple(dv), tuple(tv)), bevel=0.0015)
        q = c + dv * ((hub_r0 + hub_r1) * 0.5)
        s = 1.0 if x >= 0 else -1.0
        axle_pin(part, 'chrome', q, 0, s * 0.009, 0.0065, seg=6)


def chain(part, front_c, r_front, rear_c, r_rear, x, teeth, mat='chain', pin_mat='gold'):
    """Roller centres in the rear tooth valleys, with common external tangents
    and an even number of alternating links around the hidden front sprocket."""
    f, r = np.array(front_c, float), np.array(rear_c, float)
    gap = float(np.linalg.norm(f - r))
    rf, rr = r_front + 0.002, r_rear + 0.001
    tilt = math.atan2(f[1] - r[1], f[2] - r[2])
    beta = math.asin((rr - rf) / gap)
    upper, lower = beta - tilt, math.pi - beta - tilt
    step = 2 * math.pi / teeth
    first = (math.ceil(lower / step - 0.5) + 0.5) * step
    last = (math.floor((upper + 2 * math.pi) / step - 0.5) + 0.5) * step

    def normal(a):
        return np.array([0.0, math.cos(a), math.sin(a)])

    loop = [r + rr * normal(a) for a in np.arange(first, last + step * 0.5, step)]
    line = gap * math.cos(beta)
    start = (upper + 2 * math.pi - last) * rr
    turn = (lower - upper) * rf
    length = start + 2 * line + turn + (first - lower) * rr
    pitch = 2 * rr * math.sin(step * 0.5)
    count = 2 * round((len(loop) - 1 + length / pitch) / 2)
    upper_point = r + rr * normal(upper)
    lower_point = f + rf * normal(lower)
    upper_run = f + rf * normal(upper) - upper_point
    lower_run = r + rr * normal(lower) - lower_point

    def free_run(s):
        if s < 0:
            return r + rr * normal(upper + s / rr)
        if s < line:
            return upper_point + upper_run * (s / line)
        s -= line
        if s < turn:
            return f + rf * normal(upper + s / rf)
        s -= turn
        if s < line:
            return lower_point + lower_run * (s / line)
        return r + rr * normal(lower + (s - line) / rr)

    intervals = count - len(loop) + 1
    loop.extend(free_run(length * k / intervals - start) for k in range(1, intervals))
    for i, p0 in enumerate(loop):
        p1 = loop[(i + 1) % count]
        centre = (p0 + p1) * 0.5
        tangent = K.unit(p1 - p0)
        across = np.array([0.0, -tangent[2], tangent[1]])
        outer = i % 2 == 0
        offset = 0.0081 if outer else 0.006
        h = 0.0058 if outer else 0.0053
        d = np.linalg.norm(p1 - p0) * 0.5
        # Waisted stamped plates, rounded around each rivet. Thin enough to
        # clear the sidewall even on the two narrow double-sided swingarms.
        end = [(0, 0.7 * h), (d, h), (d + 0.004, 0.65 * h),
               (d + 0.004, -0.65 * h), (d, -h), (0, -0.7 * h)]
        outline = end + [(-u, v) for u, v in reversed(end[1:-1])]
        edge = [centre + tangent * u + across * v for u, v in outline]
        for side in (-offset, offset):
            rings = [[tuple(v + [x + side + dx, 0, 0]) for v in edge] for dx in (-0.001, 0.001)]
            part.loft(rings, pin_mat if outer else mat, cap0=True, cap1=True, smooth=False, flip=True)
        # Both ends of each plate are pinned. The plates cover the roller ends.
        axle_pin(part, 'chrome', (x, *p0[1:]), -0.0052, 0.0052, 0.0048, seg=8, cap=False)
        axle_pin(part, 'chrome', (x, *p0[1:]), -0.0095, 0.0095, 0.0026, seg=6)


# ---------------------------------------------------------------- rear shock & fasteners

def rear_shock(part, bot, top, spring_mat='shock_spring', body_mat='shock_body', r_spring=0.033, wire_r=0.0062,
               coils=8.5, reservoir=True):
    """realistic mono-shock with coiled helical spring, damper body, chrome piston rod, collars & piggyback reservoir"""
    A, Bv = np.array(bot, float), np.array(top, float)
    ax = K.unit(Bv - A)
    L = float(np.linalg.norm(Bv - A))
    ref = np.array([1.0, 0, 0])
    e1 = K.unit(ref - ax * (ref @ ax))
    e2 = np.cross(ax, e1)
    # damper body (upper), chrome shaft (lower), clevis eyes
    part.cylinder(body_mat, tuple(A + ax * (L * 0.42)), tuple(Bv - ax * 0.018), 0.022, seg=16)
    part.cylinder('chrome', tuple(A + ax * 0.015), tuple(A + ax * (L * 0.46)), 0.0085, seg=12)
    part.cylinder('trim', tuple(A + ax * (L * 0.25)), tuple(A + ax * (L * 0.36)), 0.016, seg=12)   # bump stop
    # threaded preload collar rings
    for s in (0.16, 0.84, 0.87):
        part.cylinder('chrome', tuple(A + ax * (L * s - 0.005)), tuple(A + ax * (L * s + 0.005)), r_spring + 0.004, seg=18)
    # helical spring coil
    n_pts = int(coils * 14)
    s0, s1 = L * 0.17, L * 0.83
    helix = []
    for i in range(n_pts + 1):
        t = i / n_pts
        ang = 2 * math.pi * coils * t
        p = A + ax * K.lerp(s0, s1, t) + (e1 * math.cos(ang) + e2 * math.sin(ang)) * r_spring
        helix.append(tuple(p))
    part.tube(helix, wire_r, spring_mat, seg=8, cap0=True, cap1=True)
    if reservoir:
        # gold piggyback gas reservoir tucked beside the upper mount
        rc = Bv - ax * 0.045 + e1 * 0.032 - e2 * 0.042
        part.cylinder(body_mat, tuple(rc - e2 * 0.045), tuple(rc + e2 * 0.045), 0.018, seg=14)
        part.cylinder('trim', tuple(rc + e2 * 0.044), tuple(rc + e2 * 0.052), 0.019, seg=14)


def fasteners(part, surf, pts_zy, side, r=0.0052, mat='chrome'):
    """domed stainless fairing bolts / Dzus fasteners placed onto a fairing surface by raycast"""
    for z, y in pts_zy:
        h = surf.hit((side * 0.7, y, z), (-side, 0, 0))
        if h is None:
            continue
        p, n = h
        if n[0] * side < 0:
            n = -n
        # dark nylon washer + domed stainless button head + hex recess
        part.cylinder('trim', tuple(p - n * 0.001), tuple(p + n * 0.0012), r * 1.25, seg=10)
        part.cylinder(mat, tuple(p + n * 0.0008), tuple(p + n * 0.0032), r, seg=10)
        part.cylinder('trim', tuple(p + n * 0.0029), tuple(p + n * 0.0036), r * 0.42, seg=6)


# ---------------------------------------------------------------- hull (fairing) and other lofts

def u_ring(half, z):
    left = [(x, y, z) for x, y in half]
    right = [(-x, y, z) for x, y in reversed(half[:-1])]
    return left + right


def polyline(ctl, per, camber=0.0):
    out = []
    segs = list(zip(ctl, ctl[1:]))
    for si, (a, b) in enumerate(segs):
        a2, b2 = np.array(a[:2], float), np.array(b[:2], float)
        d = b2 - a2
        L = float(np.linalg.norm(d))
        nrm = np.array([d[1], -d[0]]) / max(L, 1e-9)
        mid = (a2 + b2) / 2
        if nrm[0] * mid[0] < 0 or (abs(mid[0]) < 1e-6 and nrm[0] < 0):
            nrm = -nrm
        bow = min(camber, 0.15 * L) if (camber and si < len(segs) - 1) else 0.0
        for k in range(per):
            t = k / per
            q = [a[i] + (b[i] - a[i]) * t for i in range(len(a))]
            off = bow * math.sin(math.pi * t)
            q[0] += nrm[0] * off
            q[1] += nrm[1] * off
            out.append(tuple(q))
    out.append(tuple(ctl[-1]))
    return out


def hull(part, zs, section, n_half=24, mat='paint', outline=None, sharp_rows=None, crease_per=None, camber=0.0):
    rings = []
    for z in zs:
        ctl = section(z)
        half = polyline(ctl, crease_per, camber) if crease_per else K.catmull(ctl, n_half)
        half[-1] = (0.0, half[-1][1])
        rings.append(u_ring(half, z))
    faces, vs = part.grid(rings, mat, smooth=True)
    _orient(part, faces, (1, 0, 0), lambda f: K.G(f.calc_center_median())[0] > 0.05)
    if outline is not None:
        clip_outline(part, faces, outline)
    return rings


def _orient(part, faces, outward, sel):
    part.bm.normal_update()
    acc = 0.0
    for f in faces:
        if f.is_valid and sel(f):
            n = K.G(f.normal)
            acc += n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2]
    if acc < 0:
        for f in faces:
            if f.is_valid:
                f.normal_flip()
        part.bm.normal_update()


def clip_outline(part, faces, outline):
    K.cut_outline(part.bm, outline, 'side', side=1, keep=None, margin=0.03, min_facing=-2.0)
    dead = []
    for f in part.bm.faces:
        u, v = K._uv(f.calc_center_median(), 'side')
        if not K.inside(outline, u, v):
            dead.append(f)
    return dead


def delete_outside(part, outline, keep=None):
    dead = []
    for f in part.bm.faces:
        if keep is not None and not keep(f):
            continue
        u, v = K._uv(f.calc_center_median(), 'side')
        if not K.inside(outline, u, v):
            dead.append(f)
    bmesh.ops.delete(part.bm, geom=dead, context='FACES')


def closed_loft(part, zs, section, n=36, mat='paint', cap0=True, cap1=True, mats=None):
    rings = []
    for z in zs:
        s = K.resample(section(z), n, closed=True)
        rings.append([(x, y, z) for x, y in s])
    faces = part.loft(rings, mat, closed=True, cap0=cap0, cap1=cap1, mats=mats)
    _orient(part, faces, (1, 0, 0), lambda f: K.G(f.calc_center_median())[0] > 0.02)
    return rings


def superellipse(cx, cy, a, b_top, b_bot, e_top=2.4, e_bot=2.4, n=36, x_scale_bot=1.0):
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n
        c, s = math.cos(t), math.sin(t)
        e = e_top if s >= 0 else e_bot
        x = math.copysign(abs(c) ** (2 / e), c) * a * (1 if s >= 0 else x_scale_bot)
        y = math.copysign(abs(s) ** (2 / e), s) * (b_top if s >= 0 else b_bot)
        out.append((cx + x, cy + y))
    return out


# ---------------------------------------------------------------- pipes, silencers

def pipe(part, pts, radii, mat='exhaust', seg=18, n=None, cap0=False, cap1=True):
    m = n or max(10, int(sum(np.linalg.norm(np.subtract(pts[i + 1], pts[i])) for i in range(len(pts) - 1)) / 0.025))
    path = K.catmull(pts, m)
    P = np.array(path)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    s /= s[-1]
    if isinstance(radii, (int, float)):
        rr = [radii] * len(path)
    else:
        f = K.Pchip(radii)
        rr = [f(t) for t in s]
    return part.tube(path, rr, mat, seg=seg, cap0=cap0, cap1=cap1)


def silencer(part, a, b, r0, r1, mat='exhaust', cap_mat='chrome', seg=28, oval=1.0, end_cap=0.022, tip_r=0.02,
             strap_s=0.55, rivets=True):
    """high-detail silencer canister: smooth oval body, riveted inlet & outlet bands, mounting strap, rolled end cap
    and deep dark inner exhaust bore"""
    a, b = np.array(a, float), np.array(b, float)
    d = K.unit(b - a)
    L = float(np.linalg.norm(b - a))
    up = K.unit(np.array([0.0, 1.0, 0.0]) - d * d[1])
    sd = np.cross(d, up)
    path, rad = [], []
    n = 12
    for i in range(n):
        s = i / (n - 1)
        path.append(a + (b - a) * s)
        rad.append(K.lerp(r0, r1, s) * (0.94 + 0.06 * math.sin(math.pi * min(1, s * 1.15))))
    part.tube(path, rad, mat, seg=seg, ry=[r * oval for r in rad], twist_ref=(0, 1, 0), cap0=True, cap1=False)
    # stainless rivet bands at inlet & outlet + rubber-lined mounting strap
    for s_band, bw, bmat in ((0.03, 0.016, cap_mat), (0.97, 0.016, cap_mat), (strap_s, 0.024, 'trim')):
        p0 = a + d * (L * s_band - bw / 2)
        p1 = a + d * (L * s_band + bw / 2)
        rb = K.lerp(r0, r1, s_band) * 1.035
        part.tube([tuple(p0), tuple(p1)], rb, bmat, seg=seg, ry=rb * oval, twist_ref=(0, 1, 0), cap0=False, cap1=False)
        if rivets and bmat == cap_mat:
            pc = a + d * (L * s_band)
            for k in range(8):
                ang = 2 * math.pi * k / 8
                off = sd * math.cos(ang) * rb + up * math.sin(ang) * rb * oval
                nrm = K.unit(off)
                part.cylinder('chrome', tuple(pc + off), tuple(pc + off + nrm * 0.0028), 0.0024, seg=6)
    # stepped rolled end cap, tailpipe & deep dark exhaust bore
    part.tube([tuple(b - d * 0.003), tuple(b + d * (end_cap * 0.55)), tuple(b + d * end_cap)],
              [rad[-1] * 1.01, rad[-1] * 0.96, rad[-1] * 0.78], cap_mat, seg=seg,
              ry=[rad[-1] * 1.01 * oval, rad[-1] * 0.96 * oval, rad[-1] * 0.78 * oval],
              twist_ref=(0, 1, 0), cap0=False, cap1=True)
    part.tube([tuple(b + d * (end_cap - 0.004)), tuple(b + d * (end_cap + 0.022))], tip_r, cap_mat, seg=18, cap1=False)
    # rolled lip & recessed dark inner pipe
    part.tube([tuple(b + d * (end_cap + 0.021)), tuple(b + d * (end_cap + 0.023)), tuple(b + d * (end_cap - 0.025))],
              [tip_r, tip_r * 0.84, tip_r * 0.80], 'trim', seg=18, cap0=False, cap1=True)


# ---------------------------------------------------------------- controls, mirrors, pegs, plates

def clip_on(part, st, side, grip_c, mat_bar='chrome', lever=True, reservoir=None):
    """high-detail race clip-on: billet fork clamp + pinch bolt, bar, ribbed grip + flange, tapered bar-end weight,
    switch cube with red kill switch, sculpted curved lever with ball end, and brake fluid reservoir cup"""
    g = np.array(grip_c, float)
    sgn = 1 if side > 0 else -1
    base = np.array(st.top_leg[0 if sgn > 0 else 1], float)
    out = K.unit(g - base)
    up = np.array([0.0, 1.0, 0.0])
    fwd = K.unit(np.cross(out, up) * (-sgn))
    # billet fork clamp collar & pinch bolt
    part.cylinder('frame2', tuple(base - st.axis * 0.016), tuple(base + st.axis * 0.016), 0.032, seg=16)
    part.cylinder('chrome', tuple(base - out * 0.025 + fwd * 0.022), tuple(base - out * 0.025 + fwd * 0.036), 0.005, seg=6)
    part.tube([tuple(base), tuple(g - out * 0.065)], 0.0112, mat_bar, seg=14)
    # grip flange + grip + tapered bar-end weight
    part.cylinder('grip', tuple(g - out * 0.068), tuple(g - out * 0.061), 0.024, seg=16)
    part.tube([tuple(g - out * 0.064), tuple(g + out * 0.062)], 0.0165, 'grip', seg=16)
    part.tube([tuple(g + out * 0.062), tuple(g + out * 0.082), tuple(g + out * 0.090)], [0.0155, 0.0145, 0.011],
              'chrome', seg=14)
    # handlebar switch cube + red kill rocker (right) / horn & turn buttons (left)
    sw = g - out * 0.088 + np.array([0, 0.004, 0.008])
    part.obox('trim', tuple(sw), (0.034, 0.044, 0.046), axes=(tuple(out), (0, 1, 0), tuple(fwd)), bevel=0.007, seg=2)
    if sgn < 0:
        part.obox('kill_red', tuple(sw + np.array([0, 0.016, -0.020])), (0.016, 0.014, 0.008),
                  axes=(tuple(out), (0, 1, 0), tuple(fwd)), bevel=0.002)
    else:
        part.obox('indicator', tuple(sw + np.array([0, -0.008, -0.022])), (0.014, 0.010, 0.007),
                  axes=(tuple(out), (0, 1, 0), tuple(fwd)), bevel=0.002)
    if lever:
        # master cylinder perch + sculpted curved lever with ball end
        perch = g - out * 0.115 + np.array([0, 0.006, 0.018])
        part.obox('trim', tuple(perch), (0.028, 0.030, 0.046), axes=(tuple(out), (0, 1, 0), tuple(fwd)), bevel=0.006)
        p0 = perch + out * 0.012 + np.array([0, -0.002, 0.028])
        p1 = g - out * 0.015 + np.array([0, -0.006, 0.056])
        p2 = g + out * 0.055 + np.array([0, -0.010, 0.064])
        p3 = g + out * 0.074 + np.array([0, -0.012, 0.056])
        pipe(part, [tuple(p0), tuple(p1), tuple(p2), tuple(p3)], [(0, 0.006), (0.5, 0.0052), (1.0, 0.0048)],
             mat='chrome', seg=10, n=12)
        part.cylinder('chrome', tuple(p3 - [0, 0.008, 0]), tuple(p3 + [0, 0.008, 0]), 0.0075, seg=12)
    if reservoir is not None and sgn < 0:
        # translucent-look fluid reservoir cup with cap & bracket on right (brake) bar
        rc = g - out * 0.105 + np.array([0, 0.046, 0.024])
        part.cylinder('fluid', tuple(rc - [0, 0.020, 0]), tuple(rc + [0, 0.016, 0]), 0.0175, seg=16)
        part.cylinder('trim', tuple(rc + [0, 0.015, 0]), tuple(rc + [0, 0.024, 0]), 0.0195, seg=16)
        part.tube([tuple(rc - [0, 0.018, 0]), tuple(g - out * 0.115 + np.array([0, 0.016, 0.018]))], 0.0045, 'trim', seg=8)


def mirror(part, base, head, size=(0.14, 0.072, 0.042), mat='trim', glass='mirror', stalk_r=0.0085, yaw=0.0):
    """sculpted aerodynamic mirror: rubber mounting boot + bolts, tapered aero stalk, contoured housing & recessed glass"""
    b, h = np.array(base, float), np.array(head, float)
    sgn = 1 if h[0] > 0 else -1
    # rubber base boot on fairing
    part.obox('trim', tuple(b), (0.026, 0.022, 0.054), bevel=0.007, seg=2)
    # tapered aerodynamic stalk (elliptical blade section)
    mid = (b + h) * 0.5 + np.array([0, 0.006, 0.008])
    part.tube([tuple(b), tuple(mid), tuple(h)], [stalk_r * 1.15, stalk_r * 0.95, stalk_r * 0.85], mat, seg=12,
              ry=[stalk_r * 1.8, stalk_r * 1.5, stalk_r * 1.3], twist_ref=(0, 0, 1))
    # contoured tapered mirror shell
    ax = (1.0, 0, 0)
    fwd = (math.sin(yaw) * sgn, 0, math.cos(yaw))
    hc = h + np.array([sgn * size[0] * 0.28, 0, 0.012])
    part.obox(mat, tuple(hc), (size[0], size[1], size[2]), axes=(ax, (0, 1, 0), fwd), bevel=min(size) * 0.44, seg=4)
    part.obox('trim', tuple(hc - np.array([0, 0, size[2] * 0.44])), (size[0] * 0.90, size[1] * 0.84, 0.006),
              axes=(ax, (0, 1, 0), fwd), bevel=0.003)
    part.obox(glass, tuple(hc - np.array([0, 0, size[2] * 0.48 + 0.001])), (size[0] * 0.84, size[1] * 0.76, 0.003),
              axes=(ax, (0, 1, 0), fwd), bevel=0.001)


def peg(part, p, side, mat='chrome', length=0.078, hanger=True, pedal=True):
    """knurled racing footpeg with clevis, end cap, optional hanger plate, and forged brake/shift pedal"""
    p = np.array(p, float)
    s = 1 if side > 0 else -1
    # pivot clevis + knurled peg + tapered tip
    part.obox('frame2', tuple(p - [s * 0.011, 0, 0]), (0.024, 0.024, 0.024), bevel=0.004)
    part.tube([tuple(p), tuple(p + [s * (length - 0.010), 0, 0])], 0.0115, mat, seg=14)
    part.cylinder('grip', tuple(p + [s * (length - 0.010), 0, 0]), tuple(p + [s * (length + 0.004), 0, 0]), 0.010, seg=12)
    # feeler hero blob underneath
    part.cylinder('chrome', tuple(p + [s * (length - 0.016), -0.008, 0]), tuple(p + [s * (length - 0.016), -0.024, 0]), 0.0035, seg=8)
    if hanger:
        part.obox('frame2', tuple(p + [-s * 0.012, 0.032, -0.036]), (0.012, 0.11, 0.125), bevel=0.006)
    if pedal:
        # forged brake pedal (right, s=-1) or gear shift lever + linkage rod (left, s=+1)
        toe = p + np.array([s * 0.042, -0.014, 0.105])
        mid = p + np.array([s * 0.018, -0.018, 0.052])
        beam_path(part, [tuple(p + [-s * 0.005, -0.004, 0.004]), tuple(mid), tuple(toe - [s * 0.026, 0, 0])],
                  0.009, 0.014, 'chrome', n=6, r=0.25)
        part.cylinder('grip', tuple(toe - [s * 0.028, 0, 0]), tuple(toe + [s * 0.018, 0, 0]), 0.0085, seg=12)
        if s > 0:
            # shift linkage rod forward to gearbox shaft
            joint = p + [0.006, 0.026, 0.012]
            end = p + [0.006, 0.026, 0.175]
            part.tube([p + [0.006, -0.006, 0.008], joint, end], 0.004, 'chrome', seg=8)
            part.cylinder('chrome', end - [0.018, 0, 0], end + [0.005, 0, 0], 0.006, seg=6)


def licence_plate(part, centre, tilt_rad, w=0.185, h=0.125, mat='plate'):
    """UV-mapped Japanese motorcycle licence plate + backing bracket + red rear reflector below"""
    c = np.array(centre, float)
    up = np.array([0.0, math.cos(tilt_rad), -math.sin(tilt_rad)])
    bk = np.array([0.0, -math.sin(tilt_rad), -math.cos(tilt_rad)])   # faces rearward (-Z)
    rt = np.array([1.0, 0.0, 0.0])
    # backing plate
    part.obox('trim', tuple(c - bk * 0.008), (w + 0.018, h + 0.022, 0.012), axes=(tuple(rt), tuple(up), tuple(-bk)), bevel=0.003)
    # UV-mapped front face of plate (viewed from rear: left = -x, right = +x)
    hw, hh = w / 2, h / 2
    p00 = c + bk * 0.001 - rt * hw - up * hh   # bottom-left (seen from rear = +x? wait: from -z looking +z, left is +x)
    # from behind the bike looking +Z: +X is left, -X is right!
    bl = c + bk * 0.001 + rt * hw - up * hh
    br = c + bk * 0.001 - rt * hw - up * hh
    tr = c + bk * 0.001 - rt * hw + up * hh
    tl = c + bk * 0.001 + rt * hw + up * hh
    f = part.face([tuple(bl), tuple(br), tuple(tr), tuple(tl)], mat, smooth=False)
    if f is not None:
        for lp, uv in zip(f.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
            lp[part.uv].uv = uv
    # red rear reflector strip underneath + plate light pod above
    part.obox('reflector_red', tuple(c - up * (hh + 0.022) + bk * 0.004), (0.085, 0.018, 0.008),
              axes=(tuple(rt), tuple(up), tuple(-bk)), bevel=0.002)
    part.obox('trim', tuple(c + up * (hh + 0.018) + bk * 0.012), (0.052, 0.022, 0.026),
              axes=(tuple(rt), tuple(up), tuple(-bk)), bevel=0.005)


def dash_panel(part, centre, size, tilt_rad, mat='dash'):
    """UV-mapped instrument cluster screen/face facing the rider"""
    c = np.array(centre, float)
    w, h = size
    up = np.array([0.0, math.cos(tilt_rad), math.sin(tilt_rad)])
    nrm = np.array([0.0, math.sin(tilt_rad), -math.cos(tilt_rad)])    # faces back & up toward rider
    rt = np.array([-1.0, 0.0, 0.0])                                   # rider's right = -X
    # sculpted housing bezel behind the face
    part.obox('trim', tuple(c - nrm * 0.014), (w + 0.026, h + 0.022, 0.026),
              axes=((1, 0, 0), tuple(up), tuple(-nrm)), bevel=0.008, seg=2)
    hw, hh = w / 2, h / 2
    bl = c + nrm * 0.001 - rt * hw - up * hh
    br = c + nrm * 0.001 + rt * hw - up * hh
    tr = c + nrm * 0.001 + rt * hw + up * hh
    tl = c + nrm * 0.001 - rt * hw + up * hh
    f = part.face([tuple(bl), tuple(br), tuple(tr), tuple(tl)], mat, smooth=False)
    if f is not None:
        for lp, uv in zip(f.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
            lp[part.uv].uv = uv


def beam_path(part, path, w, h, mat, up=(0, 1, 0), r=0.25, n=None, mats=None):
    pts = K.catmull(path, n) if n else [tuple(p) for p in path]
    P, T, N, Bn = K.frame_along(pts)
    upv = np.array(up, float)
    m = len(P)
    ws = w if isinstance(w, (list, tuple)) else [w] * m
    hs = h if isinstance(h, (list, tuple)) else [h] * m
    if len(ws) != m:
        f = K.Pchip([(i / (len(ws) - 1), v) for i, v in enumerate(ws)])
        ws = [f(i / (m - 1)) for i in range(m)]
    if len(hs) != m:
        f = K.Pchip([(i / (len(hs) - 1), v) for i, v in enumerate(hs)])
        hs = [f(i / (m - 1)) for i in range(m)]
    rings = []
    for i in range(m):
        t = T[i]
        u = K.unit(upv - t * (upv @ t))
        sd = np.cross(t, u)
        rr = r * min(ws[i], hs[i])
        corners = [(ws[i] / 2, hs[i] / 2), (-ws[i] / 2, hs[i] / 2), (-ws[i] / 2, -hs[i] / 2), (ws[i] / 2, -hs[i] / 2)]
        poly = K.round_poly(corners, rr, seg=3)
        rings.append([tuple(P[i] + sd * a + u * b) for a, b in poly])
    faces = part.loft(rings, mat, closed=True, cap0=True, cap1=True, mats=mats, flip=True)
    return faces


def edge_return(part, src, depth, mat, keep=None):
    bm = src.bm
    bm.normal_update()
    for e in bm.edges:
        if len(e.link_faces) != 1:
            continue
        lp = e.link_loops[0]
        a, b = lp.vert, lp.link_loop_next.vert
        A, Bv = np.array(K.G(a.co)), np.array(K.G(b.co))
        if keep is not None and not keep((A + Bv) / 2):
            continue
        na, nb = np.array(K.G(a.normal)), np.array(K.G(b.normal))
        part.face([tuple(Bv), tuple(A), tuple(A - na * depth), tuple(Bv - nb * depth)], mat, smooth=False)


def chamfered_can(part, a, b, half_w, half_h, mat, chamfer=0.45, slant=0.0, n=None):
    a, b = np.array(a, float), np.array(b, float)
    d = K.unit(b - a)
    up = K.unit(np.array([0.0, 1.0, 0.0]) - d * d[1])
    side = np.cross(d, up)
    m = n or len(half_w)
    fw = K.Pchip([(i / (len(half_w) - 1), v) for i, v in enumerate(half_w)])
    fh = K.Pchip([(i / (len(half_h) - 1), v) for i, v in enumerate(half_h)])
    rings = []
    for i in range(m):
        s = i / (m - 1)
        w, h = fw(s), fh(s)
        c = a + (b - a) * s
        poly = [(w, chamfer * h), (chamfer * w, h), (-chamfer * w, h), (-w, chamfer * h), (-w, -chamfer * h),
                (-chamfer * w, -h), (chamfer * w, -h), (w, -chamfer * h)]
        ring = []
        for u, v in poly:
            q = c + side * u + up * v
            if i == m - 1:
                q = q + d * slant * (v / h)
            ring.append(tuple(q))
        rings.append(ring)
    part.loft(rings, mat, closed=True, cap0=True, cap1=True, smooth=False)
    return rings[-1]
