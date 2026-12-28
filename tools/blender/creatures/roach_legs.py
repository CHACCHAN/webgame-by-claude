"""
The six legs (game frame, real mm). Each segment is built round its bone in the rest pose and weighted rigidly to it,
as an insect's exoskeleton is: the flat coxa, the femur (with the trochanter at its base and spines on its ventral
margins), the spiny tibia (rows of strong spines pointing towards the foot and a crown at its end), the basitarsus
and tarsomeres 2–5 with pale pads underneath, two claws and the arolium. Left legs are built, right legs mirrored.
"""
import math

import numpy as np

import roach_anatomy as A
import roach_rig as RG
from roach_geom import Part, bristle, cap_ts, end_profile, frame, unit
from roach_tex import LAYOUT, leg_rect


def spine(part, base, d, length, radius, side_dir, region, weight):
    """A socket flares out of the cuticle under a narrow swept thorn. Keep normals smooth round its shaft."""
    X, Y, Z = frame(d, side_dir)
    th = np.arange(7) * (2 * math.pi / 7)
    radial = np.outer(np.cos(th), X) + np.outer(np.sin(th), Z)
    # The first ring is buried. The next gives a small shoulder round the shaft at its emergence.
    profile = [(0, 1.22), (0.09, 1.39), (0.145, 0.91), (0.55, 0.61)]
    curve = 0.16
    axis = lambda u: base + length * (Y * u + Z * (curve * u * u))
    rows = [axis(u) + radial * (radius * r) for u, r in profile]
    part.loft(rows, region, weight, pole0=axis(-0.04), pole1=axis(1), v_of=[u for u, _ in profile])


def claws(part, tip, X, Y, Z, radius, weight):
    """Two opposed hooks curve down past a central adhesive pad. Z points towards the ground."""
    th = np.arange(7) * (2 * math.pi / 7)
    for sign in (-1, 1):
        # out, ahead, down, radius (mm, down as fraction of the planted ankle height)
        arc = np.array([(0.06, -0.10, 0.00, .075), (0.14, .05, .04, .078),
                        (0.23, .18, .20, .061), (0.29, .26, .51, .046),
                        (0.30, .27, .77, .029), (0.27, .21, 1, 0)])
        centres = tip + arc[:, :3] @ np.array([X * sign, Y, Z * (radius + 0.26)])
        rows = []
        for c, tangent, r in zip(centres[:-1], np.gradient(centres, axis=0), arc[:-1, 3]):
            u = unit(np.cross(tangent, X))
            v = unit(np.cross(tangent, u))
            rows.append(c + np.outer(r * np.cos(th), u) + np.outer(r * np.sin(th), v))
        part.loft(rows, LAYOUT['claw'], weight, pole0=centres[0] - .05 * Y, pole1=centres[-1],
                  v_of=[0.0, .21, .42, .64, .82])
    f = (tip - Y * .16 + Z * .17, X, Y, Z)
    seg_tube(part, f, .57, lambda s: .13 + .09 * s, lambda s: .15 + .025 * s,
             LAYOUT['pad'], weight, n=8, n_mid=2, n_cap=1, cap0=.32, cap1=.36,
             offset=lambda s: (0, s * (radius * .78)))


def seg_tube(part, fr, length, hx, hz, region, weight, t0=0.0, t1=1.0, cap0=0.12, cap1=0.1, n=12, n_mid=10,
             offset=None, n_cap=3):
    """a leg segment: elliptic sections (half widths hx(t), hz(t) along X / Z) from t0·length to t1·length"""
    o, X, Y, Z = fr
    ts = cap_ts(n_mid, cap0, cap1, n_cap=n_cap)
    th = np.arange(n) / n * 2 * math.pi + math.pi / n
    rows = []
    for t in ts:
        e = end_profile(t, cap0, cap1)
        s = t0 + (t1 - t0) * t
        ox, oz = offset(s) if offset else (0.0, 0.0)
        c = o + Y * (s * length) + X * ox + Z * oz
        ax, az = hx(s) * e, hz(s) * e
        pts = c + np.outer(ax * np.cos(th), X) + np.outer(az * np.sin(th), Z)
        rows.append(pts)
    c0 = o + Y * (t0 * length)
    c1 = o + Y * (t1 * length)
    if offset:
        c0 = c0 + X * offset(t0)[0] + Z * offset(t0)[1]
        c1 = c1 + X * offset(t1)[0] + Z * offset(t1)[1]
    part.loft(rows, region, weight, pole0=c0, pole1=c1, v_of=ts)


def build_leg(k, fr):
    """one left leg from its rest frames → list of Parts (weighted to the left bones)"""
    p = A.LEGS[k]
    side = 1
    parts = []
    bn = lambda seg: RG.leg_bone(side, k, seg)
    sp_region = LAYOUT['spine']

    # ---- coxa: a broad flat plate lying against the body, narrowing to the trochanter
    part = Part(f'coxa_L{k}', 'roach_legs')
    o, X, Y, Z = fr['coxa']
    wb, wt = p['coxa_w']
    # The middle femur swings past the forward rim of the hind coxa.
    # Scallop that edge by 0.58 mm at midlength. The inner edge stays put.
    def relief(s):
        return .29 * math.sin(math.pi * s) ** 1.2 if k == 3 else 0

    seg_tube(part, (o - Y * 0.5, X, Y, Z), p['coxa'] + 0.75,
             lambda s: wb + (wt - wb) * s ** 1.2 - relief(s), lambda s: p['coxa_t'] * (1 - 0.25 * s),
             leg_rect(k, 'coxa'), {bn('coxa'): 1.0}, cap0=0.18, cap1=0.16, n=12, n_mid=6,
             offset=lambda s: (0.25 * math.sin(math.pi * s) + relief(s), 0.0))
    parts.append(part)

    # ---- femur (trochanter at its base)
    part = Part(f'femur_L{k}', 'roach_legs')
    o, X, Y, Z = fr['femur']
    Lf = p['femur']
    rx, rz = p['femur_r']

    def fx(s):
        return rx * (0.62 + 0.38 * math.sin(math.pi * min(1.0, max(0.0, (s + 0.05) / 0.95))) ** 0.5) * (1 - 0.12 * s)

    def fz(s):
        return rz * (0.55 + 0.45 * math.sin(math.pi * min(1.0, max(0.0, (s + 0.02) / 0.9))) ** 0.6) * (1 - 0.18 * s)

    L0 = -0.45
    seg_tube(part, (o + Y * L0, X, Y, Z), Lf - L0 + 0.3, lambda s: fx(s), lambda s: fz(s), leg_rect(k, 'femur'),
             {bn('femur'): 1.0}, cap0=0.06, cap1=0.06, n=12, n_mid=10)
    # trochanter: a short lobe on the femur's base, angled to the coxa
    seg_tube(part, (o - Y * 0.35 + Z * 0.12, X, unit(Y - Z * 0.3), np.cross(X, unit(Y - Z * 0.3))), 1.6,
             lambda s: rx * 0.85, lambda s: rz * 0.75, leg_rect(k, 'femur', (0.0, 0.08)), {bn('femur'): 1.0},
             cap0=0.3, cap1=0.3, n=8, n_mid=2)
    # spines on the two ventral margins (+Z side), the front femur with a full comb
    n_a, n_p = p['femur_spines']
    s0, s1 = p['spine_len']
    for count, ang in ((n_a, math.radians(55)), (n_p, math.radians(-55))):
        for i in range(count):
            s = 0.31 + 0.61 * (i + (0.55 if ang > 0 else 0.27)) / count
            th = math.pi / 2 + ang                   # around from +X towards +Z (ventral)
            radial = X * math.cos(th) + Z * math.sin(th)
            base = o + Y * (s * Lf) + X * (fx(s) * math.cos(th) * 0.85) + Z * (fz(s) * math.sin(th) * 0.85)
            ln = s0 * (0.43 + 0.35 * s) * (1.0 if k == 1 else 0.77)
            d = unit(radial * 0.85 + Y * (0.18 + 0.31 * s))
            spine(part, base, d, ln, 0.047, Y, sp_region, {bn('femur'): 1.0})
    # the apical (genicular) spines either side of the knee
    for sgn in (1, -1):
        th = math.pi / 2 + sgn * math.radians(75)
        radial = X * math.cos(th) + Z * math.sin(th)
        base = o + Y * (0.95 * Lf) + radial * (rx * 0.6)
        spine(part, base, unit(radial * 0.62 + Y * 0.79), s0 * 0.85, 0.046, Y, sp_region, {bn('femur'): 1.0})
    parts.append(part)

    # ---- tibia: rounded, thickening towards the foot, rows of strong spines
    part = Part(f'tibia_L{k}', 'roach_legs')
    o, X, Y, Z = fr['tibia']
    Lt = p['tibia']
    r0, r1 = p['tibia_r']

    def thickness(s):
        # The broadened knee, a pinched shaft and a cuff over the ankle articulation.
        knee = 0.24 * math.exp(-((s - .046) / .039) ** 2)
        cuff = 0.14 * math.exp(-((s - .95) / .044) ** 2)
        return (r0 + (r1 - r0) * s) * (0.87 + knee + cuff)

    tx = lambda s: thickness(s) * 0.94
    tz = lambda s: thickness(s) * 1.06
    seg_tube(part, (o - Y * 0.3, X, Y, Z), Lt + 0.4, tx, tz,
             leg_rect(k, 'tibia'), {bn('tibia'): 1.0}, cap0=0.05, cap1=0.04, n=12, n_mid=13)
    rows = p['tibia_rows']
    per = p['tibia_spines']
    # rows round the tibia (θ from +X towards +Z), staggered; spines lean towards the foot
    row_angles = [math.radians(a) for a in ((25, 155, 215, 325) if rows == 4 else (35, 145, 270))]
    for ri, th in enumerate(row_angles):
        for i in range(per):
            s = 0.13 + 0.78 * (i + 0.37 * (ri % 2) + 0.25 + .08 * math.cos(i * 5.1 + ri)) / per
            angle = th + .083 * math.sin(2.4 * i + ri)
            radial = X * math.cos(angle) + Z * math.sin(angle)
            r = math.hypot(tx(s) * math.cos(angle), tz(s) * math.sin(angle))
            base = o + Y * (s * Lt) + radial * (r * 0.80)
            ln = (s0 + (s1 - s0) * s) * (0.84 + 0.14 * math.sin(7.3 * i + ri))
            d = unit(radial + Y * (0.25 + 0.19 * math.sin(2.9 * i + ri)))
            spine(part, base, d, ln, 0.070, Y, sp_region, {bn('tibia'): 1.0})
    # the apical crown: a ring of long spurs at the end
    n_crown = 6 if k > 1 else 5
    for i in range(n_crown):
        th = 2 * math.pi * (i + 0.3) / n_crown
        radial = X * math.cos(th) + Z * math.sin(th)
        base = o + Y * (0.97 * Lt) + radial * (r1 * 0.75)
        # The ventral spur on the middle leg clears the ground as the ankle bends.
        ln = s1 * (.63 + .34 * (i % 2))
        if k == 2:
            ln *= 1 - .078 * max(0, math.sin(th)) ** 2
        spine(part, base, unit(radial * 0.67 + Y * 0.74), ln, 0.068, Y, sp_region,
              {bn('tibia'): 1.0})
    parts.append(part)

    # ---- tarsus: basitarsus (tarsus1) and tarsomeres 2–5 with claws (tarsus2)
    rt = p['tarsus_r']
    lens = p['tarsi']
    for seg, seglens, region in (('tarsus1', lens[:1], 'tarsus1'), ('tarsus2', lens[1:], 'tarsus2')):
        part = Part(f'{seg}_L{k}', 'roach_legs')
        o, X, Y, Z = fr[seg]
        total = sum(seglens)
        acc = 0.0
        for j, L in enumerate(seglens):
            last = seg == 'tarsus2' and j == len(seglens) - 1
            r_a = rt * (1 - 0.12 * (acc / total if total else 0)) * (0.9 if seg == 'tarsus2' else 1.0)
            rr = lambda s: r_a * ((0.56 + 0.38 * s) if not last else (0.56 + 0.35 * s))
            t_a, t_b = acc / total, (acc + L) / total
            reg = leg_rect(k, region, (t_a, t_b))
            seg_tube(part, (o + Y * (acc - 0.05), X, Y, Z), L + 0.12, rr, rr, reg, {bn(seg): 1.0},
                     cap0=0.1, cap1=0.12, n=8, n_mid=2, n_cap=2)
            # the sole's bristles: pairs of short stout setae under each tarsomere, leaning towards the claws
            if not last:
                for s_at in ((0.22, 0.48, 0.72) if seg == 'tarsus1' else (0.5,)):
                    for sgn in (1, -1):
                        base = o + Y * (acc + L * s_at) + Z * (rr(s_at) * 0.55) + X * (sgn * rr(s_at) * 0.5)
                        bristle(part, base, Z * 0.72 + X * (sgn * 0.45) + Y * 0.55, 0.35 + 0.5 * rt, 0.027,
                                LAYOUT['spine'], {bn(seg): 1.0}, side=Y)
            # pulvillus: a pale pad under the end of tarsomeres 1–4
            if not last:
                pc = o + Y * (acc + L * .50) + Z * (rr(.8) * .90)
                seg_tube(part, (pc, X, Y, Z), L * .42, lambda s: rt * (.47 + .35 * s),
                         lambda s: rt * .48, LAYOUT['pad'], {bn(seg): 1.0},
                         n=7, n_mid=1, n_cap=1, cap0=.37, cap1=.40)
            acc += L
        if seg == 'tarsus2':
            claws(part, o + Y * total, X, Y, Z, rt, {bn(seg): 1.0})
        parts.append(part)
    return parts


def build_legs():
    """all six legs: the left ones built round their rest bones, the right ones mirrored"""
    parts = []
    for k in (1, 2, 3):
        fr = RG.leg_frames(1, k, 0.0, rest=True)
        left = build_leg(k, fr)
        parts += left
        wmap = {RG.leg_bone(1, k, s): RG.leg_bone(-1, k, s) for s in RG.SEGMENTS}
        parts += [p.mirrored(p.name.replace('_L', '_R'), wmap) for p in left]
    return parts
