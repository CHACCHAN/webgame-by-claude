"""Keikyu 1st series. Equipment and pivots fitted to 1018 and 1023.

The JR and Tobu modules have their own working heights and offsets,
based on the shared early builder in roof_n1000.py. Keep Keikyu's
frame, outriggers, arm lengths, electrical equipment and cables local.
"""
import math
from mathutils import Vector

from roof_n1000 import (AC, DARK, INSUL, METAL, TIP, _Mesh, beam, box, cyl,
                        lathe, obox, roof_profile_y, tube)


# ---------------------------------------------------------------- pantograph (Toyo Denki PT7117-A)
# Station magnitudes 6.97/5.97 between the two insulator posts.
# c1018a: wheelbase-scaled shaft at 6.29; the elbow at 7.19; shoe
# centre 5.97. Hinge lengths from the arm, not the longer crank.
P_Z = 6.285
P_FEET = (-.315, .685)
P_L1, P_L2 = 1.07, 1.30
P_SHAFT_Y = 3.861
P_HEAD = 0.16                   # strip top above the head pivot
P_LOWERED = 4.050
P_LUG = .060                    # pivot on the head carrier
P_ARM = -.123                   # upper arm offset alongside the lower arm


def _insulator(mm, x, z, rotate=False):
    """a post insulator standing on the roof at (x, z); returns its top height"""
    y = roof_profile_y(x) - 0.006
    box(mm, METAL, x - 0.09, x + 0.09, y, y + 0.014, z - 0.055, z + 0.055, skip=('-y',))
    yb = y + 0.014
    prof = [(0.052, 0.0), (0.052, 0.02), (0.042, 0.02), (0.042, 0.027), (0.072, 0.036), (0.072, 0.043),
            (0.044, 0.053), (0.044, 0.063), (0.066, 0.073), (0.066, 0.080), (0.042, 0.090), (0.042, 0.102),
            (0.048, 0.102), (0.048, 0.130), (0.0, 0.130)]
    mats = [METAL, METAL, METAL] + [INSUL] * 9 + [METAL, METAL]
    lathe(mm, None, (x, yb, z), (0, 1, 0), prof, seg=12, cap0=False, mats=mats)
    return yb + 0.130


def _ik(head_u, head_y):
    """knee (u, y) for a head pivot (u, y), shaft at (0, P_SHAFT_Y); the knee lies on the +u side"""
    dx, dy = head_u, head_y - P_SHAFT_Y
    D = math.hypot(dx, dy)
    D = min(max(D, abs(P_L2 - P_L1) + 1e-4), P_L1 + P_L2 - 1e-4)
    a = math.atan2(dy, dx)
    c = (P_L1 ** 2 + D ** 2 - P_L2 ** 2) / (2 * P_L1 * D)
    b = math.acos(max(-1.0, min(1.0, c)))
    k = a - b
    return P_L1 * math.cos(k), P_SHAFT_Y + P_L1 * math.sin(k)


def pivots(top):
    """Pivot centres in the plane of motion. The hinged upper tube
    lands on the head carrier above its lower cross member. This lets
    it pass over the main shaft and beside the lower arm when folded.
    """
    hy = top-P_HEAD
    rise = max(0., min(1., (top-P_LOWERED)/.95))
    hu = -(.230 + .085*rise)
    ku, ky = _ik(hu, hy+P_LUG)
    return ku, ky, hu, hy


def pantograph(part, zc, height=5.0, knee=1, lowered=False, groups=None):
    """
    PT7117-A with its main shaft at z = zc, the knee pointing to +z (knee=+1) or −z (−1), the strips' top at
    `height` (or folded: 4.050 m, the car's height with a lowered pantograph).
    """
    mm = _Mesh(part)
    kz = 1 if knee >= 0 else -1

    def P(x, y, u):
        return (x, y, zc + kz * u)

    # Optional face offsets for the offline folding/clearance check.
    def group(name):
        if groups is not None:
            groups[name] = len(mm.bm.faces)

    group('base')
    top = P_LOWERED if lowered else max(height, P_LOWERED)
    # --- base: four post insulators on outriggers, frame of square tubes
    tops = []
    for x in (-0.50, 0.50):
        for u in P_FEET:
            tops.append(_insulator(mm, x, zc + kz * u))
    yf0 = max(tops)                  # frame members' underside
    yf1 = yf0 + 0.06
    for x in (-0.30, 0.30):          # side members
        beam(mm, METAL, P(x, (yf0 + yf1) / 2, -0.67), P(x, (yf0 + yf1) / 2, .774), 0.06, 0.06)
    for u in (-.64, -.315, .235, .741):   # cross members
        beam(mm, METAL, P(-0.27, (yf0 + yf1) / 2, u), P(0.27, (yf0 + yf1) / 2, u), 0.05, 0.05, caps=False)
    for x in (-1, 1):                # outriggers to the insulators
        for u in P_FEET:
            beam(mm, METAL, P(x * 0.33, yf0 + 0.025, u), P(x * 0.52, yf0 + 0.025, u), 0.07, 0.05)
    # bearing blocks and main shaft
    for x in (-0.30, 0.30):
        box(mm, METAL, x - 0.045, x + 0.045, yf1, P_SHAFT_Y + 0.03, *sorted((zc - 0.065, zc + 0.065)), skip=('-y',))
    group('shaft')
    cyl(mm, METAL, P(-0.36, P_SHAFT_Y, 0), P(0.36, P_SHAFT_Y, 0), 0.034, seg=12)
    group('equipment')
    # spring box (raising springs) and the lowering cylinder on the knee side, the damper
    box(mm, METAL, -.268, -.171, yf1, yf1 + 0.11, *sorted((zc + kz * 0.10, zc + kz * 0.50)), skip=('-y',))
    lathe(mm, METAL, P(0.15, P_SHAFT_Y - 0.005, 0.11), (0, 0, kz), [(0.05, 0.0), (0.058, 0.01), (0.058, 0.27), (0.05, 0.28)], seg=12)
    cyl(mm, METAL, P(0.15, P_SHAFT_Y - 0.005, 0.39), P(0.15, P_SHAFT_Y - 0.005, 0.47), 0.012, seg=6, caps=(False, True))
    for x, u in ((-.19,.155), (-.19,.44), (.15,.126), (.15,.375)):
        box(mm, METAL, *sorted((x, math.copysign(.28,x))), yf1-.025, yf1+.024,
            *sorted((zc+kz*(u-.019), zc+kz*(u+.019))))
    # rubber stops for the folded head, hooks (U-bars) at the far end
    for x in (-0.30, 0.30):
        cyl(mm, DARK, P(x, yf1, -.23), P(x, P_LOWERED - P_HEAD - .024, -.23), 0.024, seg=8, caps=(False, True))
    for x in (-0.18, 0.18):
        pts = [P(x+.035, yf1 - 0.01, -.64)]
        for k in range(7):
            a = math.pi * k / 6
            pts.append(P(x + 0.035 * math.cos(a), yf1 + 0.09 + 0.035 * math.sin(a), -.64))
        pts.append(P(x - 0.035, yf1 - 0.01, -.64))
        tube(mm, METAL, pts, 0.008, seg=6)
    # a coil spring along the frame (the head balance spring on the photo)
    coil = []
    turns, per = 6, 8
    for i in range(turns * per + 1):
        a = 2 * math.pi * i / per
        coil.append(P(0.16 + 0.028 * math.cos(a), yf1 + 0.035 + 0.028 * math.sin(a), -0.62 + 0.20 * i / (turns * per)))
    tube(mm, METAL, coil, 0.0055, seg=5)
    box(mm, METAL, .127, .194, yf1-.05, yf1+.06, *sorted((zc-.44*kz, zc-.415*kz)))
    box(mm, METAL, .182, .293, yf1-.035, yf1, *sorted((zc-.44*kz, zc-.415*kz)))
    # --- arms
    ku, ky, hu, hy = pivots(top)
    shaft = Vector((0, P_SHAFT_Y, 0))
    kn = Vector((0, ky, ku))
    hd = Vector((0, hy+P_LUG, hu))

    def G3(v, x=0.0):
        return P(x, v.y, v.z)

    group('lower')
    # lower arm: tapered, flattened octagon; a hub on the shaft
    tube(mm, METAL, [G3(shaft), G3(shaft + (kn - shaft) * 0.5), G3(kn)], [0.052, 0.042, 0.03], seg=8,
         scale=(1.0, 0.75), n0=(1, 0, 0), phase=math.pi / 8)
    group('pivots')
    cyl(mm, METAL, P(-0.07, P_SHAFT_Y, 0), P(0.07, P_SHAFT_Y, 0), 0.045, seg=12)
    # knee hinge and the lever beyond it
    cyl(mm, METAL, G3(kn, P_ARM-.027), G3(kn, .082), 0.034, seg=10)
    dlev = (kn - hd).normalized()
    lev = kn + dlev * 0.12
    beam(mm, METAL, G3(kn, 0.065), G3(lev, 0.065), 0.025, 0.04, up=(1, 0, 0))
    group('upper')
    # upper arm: round tube to the head
    tube(mm, METAL, [G3(kn, P_ARM), G3(hd, P_ARM)], [.028, .024], seg=10)
    group('headPin')
    for side in (-1, 1):
        x = P_ARM+side*.036
        box(mm, METAL, x-.008, x+.008, hy-.007, hy+P_LUG+.012,
            zc+kz*hu-.024, zc+kz*hu+.024)
    cyl(mm, METAL, G3(hd, P_ARM-.05), G3(hd, P_ARM+.05), .015, seg=8)
    group('push')
    # push rod (lower link) from the frame to the lever, with a turnbuckle
    base = Vector((0, yf1 + 0.02, .135))
    box(mm, METAL, .057, .085, yf1-.03, yf1+.045, *sorted((zc+kz*.101, zc+kz*.235)))
    tube(mm, METAL, [G3(base, 0.07), G3(lev, 0.07)], 0.011, seg=6)
    tb = base + (lev - base) * 0.25
    tube(mm, METAL, [G3(tb, 0.07), G3(tb + (lev - base).normalized() * 0.09, 0.07)], 0.018, seg=6)
    group('balance')
    # balance rod: lower arm near the knee to the underside of the head
    b0 = kn + Vector((0,-.013,-.012))
    b1 = hd + Vector((0,-.033,-.037))
    tube(mm, METAL, [G3(b0, -.064), G3(b1, -.064)], .009, seg=6)
    beam(mm, METAL, G3(b1, -.064), P(-.064, hy, hu), .018, .015, up=(1,0,0))
    group('damper')
    # damper: frame to the lower arm
    d0 = Vector((0, yf1 + 0.02, .097))
    d1 = shaft + (kn - shaft) * 0.32
    dm = d0 + (d1 - d0) * 0.6
    tube(mm, METAL, [G3(d0, -0.10), G3(dm, -0.10)], 0.022, seg=8)
    tube(mm, METAL, [G3(dm, -0.10), G3(d1, -0.10)], 0.009, seg=6)
    box(mm, METAL, -.132, -.076, yf1-.03, yf1+.038, *sorted((zc+kz*.068, zc+kz*.235)))
    cyl(mm, METAL, G3(d1,-.119), G3(d1,-.032), .014, seg=8)
    group('head')
    # --- head
    hz = hd.z
    cyl(mm, METAL, P(-0.47, hy, hz), P(0.47, hy, hz), 0.022, seg=10)
    cyl(mm, METAL, P(-.4, hy+.027, hz-.037), P(.4, hy+.027, hz-.037), .013, seg=8)
    for x in (-0.40, 0.40):
        beam(mm, METAL, P(x, hy+.027, hz-.037), P(x, hy, hz), 0.02, 0.02, up=(1, 0, 0))
    for x in (-0.42, 0.42):
        box(mm, METAL, x - 0.03, x + 0.03, hy + 0.015, hy + 0.04, *sorted((zc + kz * (hz - 0.16), zc + kz * (hz + 0.16))))
        cyl(mm, METAL, P(x, hy, hz), P(x, hy + 0.015, hz), 0.026, seg=8, caps=(False, False))
        for w in (-0.11, 0.11):
            lathe(mm, DARK, P(x, hy + 0.04, hz + w), (0, 1, 0),
                  [(0.028, 0.0), (0.034, 0.012), (0.026, 0.024), (0.034, 0.036), (0.026, 0.048), (0.028, 0.06)], seg=10,
                  cap0=False, cap1=False)
    for w in (-0.11, 0.11):
        z0, z1 = sorted((zc + kz * (hz + w - 0.035), zc + kz * (hz + w + 0.035)))
        y0, y1 = hy + 0.10, top - 0.014
        # carrier (rectangular section) with its ends bent down
        ym = (y0 + y1) / 2
        path = [(-0.70, ym - 0.075), (-0.63, ym - 0.016), (-0.57, ym), (0.57, ym), (0.63, ym - 0.016), (0.70, ym - 0.075)]
        hh, ww = (y1 - y0), 0.07
        tube(mm, METAL, [P(x, y, hz + w) for x, y in path], 1.0, seg=4, phase=math.pi / 4, smooth=False,
             scale=(hh / math.sqrt(2), ww / math.sqrt(2)), n0=(0, 1, 0))
        # carbon strip on top
        box(mm, DARK, -0.55, 0.55, y1, top, *sorted((zc + kz * (hz + w - 0.022), zc + kz * (hz + w + 0.022))), skip=('-y',))
    group('horns')
    # cross plates joining the strips near the ends, the horns
    for sx in (-1, 1):
        box(mm, METAL, sx * 0.49 - 0.025, sx * 0.49 + 0.025, hy + 0.04, hy + 0.10, *sorted((zc + kz * (hz - 0.13), zc + kz * (hz + 0.13))))
        cx, cy = sx * 0.55, top - 0.30
        main, tip = [P(sx * 0.47, top - 0.06, hz)], []
        for k in range(13):
            a = math.radians(90 - 95 * k / 12)
            pnt = P(cx + sx * 0.40 * math.cos(a), cy + 0.265 * math.sin(a), hz)
            if k <= 10:
                main.append(pnt)
            if k >= 10:
                tip.append(pnt)
        tube(mm, METAL, main, 0.0135, seg=8, caps=(True, False))
        tube(mm, TIP, tip, 0.0145, seg=8)
    return mm.tris


# ---------------------------------------------------------------- the gear round a pantograph

def pantograph_gear(part, zc, knee=None, side=1, z_end=None, z_mid=0.0):
    """
    round the pantograph at zc (same zc / knee as `pantograph`): the lightning arrester (horizontal, exposed porcelain
    on the 1st batch) beside the base, the cables from the frame, the high-voltage conduit along the roof's `side`
    (−1: −x) towards the car centre (`z_mid`, where the other pantograph's run meets it) and down into the end wall at
    the car end, a junction box on that run.
    """
    mm = _Mesh(part)
    kz = (1 if zc >= 0 else -1) if knee is None else (1 if knee >= 0 else -1)
    if z_end is None:
        z_end = kz * 8.75

    def P(x, y, u):
        return (x, y, zc + kz * u)

    sd = 1 if side >= 0 else -1
    # --- lightning arrester: porcelain body along x with sheds, metal ends, on a pedestal (opposite side)
    # Unlike the bus line, which must meet at the centre of the car,
    # the lightning arresters face opposite ways in the two end views.
    xa0, xa1 = -kz * 0.60, -kz * 0.86
    ua = .275
    ya = roof_profile_y(0.73) + 0.225
    yb = roof_profile_y(0.73) - 0.01
    box(mm, METAL, min(xa0, xa1) + 0.05, max(xa0, xa1) - 0.05, yb, ya - 0.05, *sorted((zc + kz * (ua - 0.05), zc + kz * (ua + 0.05))), skip=('-y',))
    prof = [(0.0, 0.0), (0.058, 0.0), (0.058, 0.03), (0.050, 0.03), (0.050, 0.045), (0.082, 0.06), (0.082, 0.07),
            (0.052, 0.085), (0.052, 0.105), (0.082, 0.12), (0.082, 0.13), (0.052, 0.145), (0.052, 0.165),
            (0.082, 0.18), (0.082, 0.19), (0.052, 0.205), (0.052, 0.22), (0.058, 0.22), (0.058, 0.25), (0.0, 0.25)]
    mats = [METAL, METAL, METAL] + [INSUL] * 15 + [METAL]
    lathe(mm, None, P(xa0, ya, ua), (-kz, 0, 0), prof, seg=12, mats=mats)
    # terminal stud and the cable to the frame
    cyl(mm, METAL, P(xa0, ya, ua), P(xa0 + kz * 0.05, ya, ua), 0.012, seg=6)
    cab = [P(xa0 + kz * 0.05, ya, ua), P(-kz * 0.48, ya + 0.04, ua + 0.02), P(-kz * 0.36, 3.82, ua + 0.05), P(-kz * 0.31, 3.82, ua + 0.05)]
    tube(mm, DARK, cab, 0.011, seg=6)
    # --- cable from the frame down to the conduit's terminal box on the roof
    xt = sd * 0.68
    yt = roof_profile_y(0.68)
    box(mm, METAL, xt - 0.07, xt + 0.07, yt - 0.01, yt + 0.11, *sorted((zc + kz * -1.02, zc + kz * -0.88)), skip=('-y',))
    cab = [P(sd * 0.31, 3.79, -.605), P(sd * 0.45, 3.80, -0.80), P(sd * 0.62, yt + 0.16, -0.92), P(xt, yt + 0.11, -0.95)]
    tube(mm, DARK, cab, 0.014, seg=6)
    # --- conduit to the car centre: out to the roof's edge, along it past the AC
    rp = 0.024
    xe = sd * 1.07
    ye = roof_profile_y(1.07) + 0.045
    u_mid = (z_mid - zc) * kz
    path = [P(xt, yt+.05, -1.), P(xt, yt+.05, -1.07), P(.742*sd, yt+.05, -1.115),
            P(.892*sd, roof_profile_y(.892)+.05, -1.136), P(xe, ye, -1.27), P(xe, ye, -1.53)]
    path.append(P(xe, ye, u_mid))
    tube(mm, AC, path, rp, seg=8, caps=(False, False))
    if kz > 0 and z_mid == 0:
        # Both halves end inside the same crimp sleeve, at +x.
        cyl(mm, METAL, (xe,ye,-.064), (xe,ye,.064), .031, seg=10)
    # saddles holding it every ~1.2 m
    u = -1.75
    while u > u_mid + 0.3:
        z = zc + kz * u
        nrm = Vector((sd * 0.35, 1, 0)).normalized()
        obox(mm, METAL, (xe, ye - .014, z), nrm.cross(Vector((0, 0, 1))), nrm, (0, 0, 1), .043, .043, .019)
        u -= 1.2
    # junction box on the run between the AC and the pantograph
    ub = -1.472
    xj = sd * 0.62
    yj = roof_profile_y(0.62)
    box(mm, AC, min(xj - sd * 0.17, xj + sd * 0.17), max(xj - sd * 0.17, xj + sd * 0.17), yj - 0.01, yj + 0.13,
        *sorted((zc + kz * (ub - 0.30), zc + kz * (ub + 0.30))), skip=('-y',))
    tube(mm, DARK, [P(xj + sd * 0.17, yj + 0.07, ub), P(sd * 0.95, yj + 0.05, ub - 0.05), P(xe, ye + 0.02, ub - 0.25)], 0.011, seg=6)
    # --- conduit to the car end, down into the end wall (piping there is built into the body)
    u_end = (z_end - zc) * kz
    # Clear both the ceramic feet and the +x-side arrester pedestal.
    xrun = sd*.961
    ye2 = roof_profile_y(xrun) + .051
    path = [P(xt, yt+.05, -.895), P(xt, yt+.05, -.813), P(sd*.74, yt+.05, -.716),
            P(xrun, ye2, -.52), P(xrun, ye2, u_end-.42),
            P(xrun, ye2-.005, u_end-.30), P(xrun, ye2-.04, u_end-.24), P(xrun, ye2-.12, u_end-.22)]
    tube(mm, AC, path, rp, seg=8, caps=(False, False))
    for uu in (-.04, .99, 1.79):
        if uu < u_end - 0.5:
            z = zc + kz * uu
            box(mm, METAL, xrun - 0.04, xrun + 0.04, roof_profile_y(xrun) - 0.01, ye2 - 0.01, z - 0.02, z + 0.02, skip=('-y',))
    # Terminal box close to the end (c1018a 88/1113), two bolt-on
    # covers and a looped tail to the bus. The short roof-return
    # cable is visible from the shoulder on the seaward side.
    u = 7.91 - abs(zc)
    x = .355*sd
    y = roof_profile_y(x)
    centre = zc + kz*u
    for s in (-1, 1):
        box(mm, METAL, x+s*.083-.018, x+s*.083+.018, y-.022, y+.116,
            centre-.105, centre+.105, skip=('-y',))
    box(mm, METAL, x-.117, x+.117, y+.074, y+.252, centre-.126, centre+.126)
    box(mm, AC, x-.135, x+.135, y+.245, y+.279, centre-.142, centre+.142)
    for s in (-1, 1):
        for e in (-1, 1):
            cx, cz = x+.10*s, centre+.11*e
            cyl(mm, METAL, (cx,y+.279,cz), (cx,y+.290,cz), .011, seg=6, caps=(False, True))
    tube(mm, DARK, [P(x,y+.17,u-.12), P(x,y+.17,u-.215), P(sd*.411,y+.145,u-.324),
                    P(sd*.431,y+.073,.98), P(sd*.406,3.805,.79), P(sd*.302,3.81,.74)], .013, seg=7)
    tube(mm, AC, [P(x,y+.152,u+.12), P(x,y+.152,u+.36), P(x, y+.144,u+.51),
                  P(x,y+.104,u+.57), P(x,y-.035,u+.588)], .019, seg=7, caps=(False,False))
    tube(mm, DARK, [P(sd*.456,y+.17,u), P(sd*.566,y+.15,u), P(sd*.625,y+.082,u-.02),
                    P(sd*.763,ye2+.038,u-.08), P(xrun,ye2,u-.084)], .014, seg=7)
    return mm.tris
