"""
Who drives: one person of measured proportions sitting in the driver's seat, hands on the wheel (bare head, a zipped jacket, a belt over the
shoulder), told as signed distances (../bikes/cast.py) and seen through the panes from two metres on. No likeness of anybody.

    sit(soup, seat, wheel, roof)        at the end of a cabin's `furniture`: the same numbers as its seat and its steering wheel

The figure is node `driver` of its own (the game shows it on the road and leaves a parked car empty: `CarVisual`, option `driven`). Lengths: a man of
1.70 m sitting (AIST's body dimensions 1991-92: sitting height 0.92, shoulder breadth 0.40 over the points, upper arm 0.30, forearm 0.24 to the
wrist). The back leans as the seat's does; where the roof is too low he slides forward on the seat, as one does in a sports car.
"""
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(os.path.dirname(HERE), 'bikes'))
import cast as c  # noqa: E402
from cast import cone, egg, smax, smin, unit  # noqa: E402

LOOKS = {
    'd_skin': ('#b98a6d', 0.55, 0.0), 'd_lip': ('#a87663', 0.50, 0.0), 'd_hair': ('#15120f', 0.55, 0.0), 'd_eye': ('#1a1512', 0.25, 0.0),
    'd_coat': ('#2a2f3a', 0.85, 0.0), 'd_trouser': ('#1d1f24', 0.92, 0.0), 'd_belt': ('#0c0c0d', 0.70, 0.0), 'd_shirt': ('#b9bab6', 0.90, 0.0),
}
#: what he wears in which car
COATS = {'shiden': '#2a2f3a', 'r34': '#1b1c20', 'hayate': '#33463a', 'raijin': '#4b4238', 's15': '#5b5e63', 'supra': '#1f2b46', 'su7': '#8d8a82', 'u9': '#17181a', 'cybertruck': '#4d4a3d'}


def looks(car):
    """the materials of the driver of a car"""
    return {**LOOKS, 'd_coat': (COATS.get(car, LOOKS['d_coat'][0]), 0.85, 0.0)}


def bend(a, b, la, lb, pole):
    """the joint between a and b at la and lb from them, on the side of `pole`"""
    d = b - a
    L = min(float(np.linalg.norm(d)), (la + lb) * 0.999)
    u = unit(d)
    t = (L * L + la * la - lb * lb) / (2 * L)
    p = np.asarray(pole, float)
    p = unit(p - u * (p @ u))
    return a + u * t + p * math.sqrt(max(la * la - t * t, 1e-6))


def sit(soup, seat, wheel, roof, coat='d_coat', head_clear=0.055):
    """seat: (x, y, z, h, recline) and wheel: (centre, tilt, R) as the cabin gives them to car_common; roof: the body whose underside is over him, or a height"""
    x, y, z, h, recline = seat
    W, tilt, R = np.asarray(wheel[0], float), math.radians(wheel[1]), wheel[2]
    over = roof - head_clear if isinstance(roof, float) else float(np.nanmin(roof.seen(np.array([x, x]), np.array([z + 0.10, z - 0.10]), 'y', 1, far=2.2)[:, 1])) - 0.022 - head_clear
    X = np.array([1.0, 0, 0])
    for lean in np.arange(recline - 3.0, recline + 20.0, 1.0):
        a = math.radians(lean)
        # the farther he leans, the farther ahead he sits
        H = np.array([x, y + h + 0.058, z + 0.135 + 0.006 * (lean - recline + 3.0)])
        U, F = np.array([0, math.cos(a), -math.sin(a)]), np.array([0, math.sin(a), math.cos(a)])
        neck = H + U * 0.500 + F * 0.004
        M = neck + np.array([0, 0.118, 0.036])                                # the middle of the head: held upright
        if M[1] + 0.117 <= over:
            break
    print('DRIVER leans %.0f degrees in a seat of %.0f, his crown %.0f mm under the lining' % (lean, recline, (over + head_clear - M[1] - 0.117) * 1000))
    side = lambda s: X * s

    def add(mat, f, lo, hi, step, name, tris):
        p, n, t = c.skin(f, lo, hi, step)
        soup.add(mat, c.coarse([(p, n, t)], tris), node='driver', group=name)

    # ---- head: the frame of a man who looks down the road
    nod = math.radians(5)
    B = np.array([X, [0, math.cos(nod), math.sin(nod)], [0, -math.sin(nod), math.cos(nod)]])
    inn = lambda P: (P - M) @ B.T

    def skull(q):
        d = smin(egg(q, (0, 0.022, -0.012), (0.0745, 0.0920, 0.0950)), egg(q, (0, -0.028, 0.020), (0.0620, 0.0820, 0.0680)), 0.030)
        d = smin(d, egg(q, (0, -0.080, 0.036), (0.0400, 0.0280, 0.0420)), 0.030)
        for s in (1, -1):                                                      # cheekbones, the jaw's corners
            d = smin(d, egg(q, (s * 0.046, -0.022, 0.056), (0.0200, 0.0160, 0.0190)), 0.022)
            d = smin(d, egg(q, (s * 0.046, -0.062, 0.006), (0.0180, 0.0260, 0.0260)), 0.026)
        return d

    def face(P):
        q = inn(P)
        d = skull(q)
        d = smin(d, egg(q, (0, 0.026, 0.078), (0.0480, 0.0085, 0.0130)), 0.016)                                          # the brow
        for s in (1, -1):
            d = smax(d, -egg(q, (s * 0.0310, 0.0060, 0.0960), (0.0165, 0.0100, 0.0125)), 0.012)                         # the eyes' hollows
            d = smin(d, egg(q, (s * 0.0315, 0.0060, 0.0745), (0.0125, 0.0090, 0.0115)), 0.004)
        d = smin(d, cone(q, (0, 0.0080, 0.0860), (0, -0.0290, 0.1050), 0.0065, 0.0095), 0.010)                          # the nose
        for s in (1, -1):
            d = smin(d, egg(q, (s * 0.0125, -0.0320, 0.0950), (0.0070, 0.0065, 0.0090)), 0.006)
        d = smin(d, egg(q, (0, -0.0550, 0.0860), (0.0230, 0.0090, 0.0100)), 0.010)
        for s in (1, -1):                                                      # ears
            e = egg(q, (s * 0.0770, -0.0020, -0.0080), (0.0085, 0.0310, 0.0180), c.turned((0, 0, 1), -10 * s))
            d = smin(d, smax(e, -egg(q, (s * 0.0870, 0.0020, -0.0060), (0.0070, 0.0190, 0.0100)), 0.004), 0.007)
        throat = cone(P, neck - U * 0.050, M + np.array([0, -0.060, -0.018]), 0.0600, 0.0530)
        return smin(d, throat, 0.018)

    add('d_skin', face, M - (0.10, 0.21, 0.13), M + (0.10, 0.135, 0.14), 0.0042, 'head', 1700)

    def hair(P):
        q = inn(P)
        # strands: a parting on the left, combed over and down
        w = 0.0016 * np.sin(q[:, 0] * 260 + 30 * np.sin(q[:, 1] * 22) + q[:, 2] * 60) + 0.0020 * np.sin(q[:, 2] * 120 + q[:, 0] * 90 + 2.0)
        up = np.clip((q[:, 1] - 0.02) / 0.08, 0, 1)
        d = skull(q) - 0.0085 - 0.0125 * up + w * (0.4 + 0.6 * up)
        # where it ends: over the brow, before and behind the ear, at the nape
        t = np.arctan2(np.abs(q[:, 0]), q[:, 2])                                 # 0 = the face, π = the nape
        low = np.interp(t, [0, 0.55, 0.85, 1.15, 1.45, 1.75, 2.1, 2.6, math.pi], [0.0680, 0.0640, 0.0480, 0.0050, 0.0020, 0.0300, -0.0250, -0.0560, -0.0600])
        low = low + 0.004 * np.sin(q[:, 0] * 210) * np.clip(1 - t, 0, 1)
        return smax(d, low - q[:, 1], 0.010)

    add('d_hair', hair, M - (0.11, 0.11, 0.13), M + (0.11, 0.15, 0.12), 0.0048, 'hair', 800)
    # brows, eyes, mouth: thin skins over the face
    lay = lambda f, deep: lambda P: smax(face(P) - deep, f(inn(P)), 0.0006)
    brow = lambda q: np.minimum.reduce([egg(q, (s * 0.0330, 0.0235, 0.0850), (0.0185, 0.0042, 0.0300), c.turned((0, 0, 1), -4 * s)) for s in (1, -1)])
    eye = lambda q: np.minimum.reduce([egg(q, (s * 0.0310, 0.0060, 0.0850), (0.0115, 0.0036, 0.0300)) for s in (1, -1)])
    add('d_hair', lay(brow, 0.0016), M + (-0.06, 0.0, 0.05), M + (0.06, 0.05, 0.12), 0.0026, 'brows', 80)
    add('d_eye', lay(eye, 0.0008), M + (-0.06, -0.02, 0.05), M + (0.06, 0.03, 0.12), 0.0026, 'eyes', 60)
    add('d_lip', lay(lambda q: egg(q, (0, -0.0550, 0.0920), (0.0210, 0.0042, 0.0300)), 0.0009), M + (-0.04, -0.09, 0.05), M + (0.04, -0.03, 0.13), 0.0026, 'mouth', 60)

    # ---- arms: hands at ten to three on the rim
    d_ = np.array([0, math.sin(tilt), -math.cos(tilt)])                       # the column towards him
    down = np.cross(d_, X)
    hands, arms = [], []
    for s, clock in ((1, 80.0), (-1, 72.0)):
        t = math.radians(clock)
        out = s * math.sin(t) * X - math.cos(t) * down
        along = s * math.cos(t) * X + math.sin(t) * down                      # down the rim
        G = W + out * R
        shoulder = H + U * 0.432 + X * s * 0.172 + F * 0.010
        wrist = G + out * 0.030 + d_ * 0.052 + along * 0.034
        elbow = bend(shoulder, wrist, 0.285, 0.255, np.array([s * 0.55, -1.0, -0.15]))
        arms.append((s, shoulder, elbow, wrist))
        hands.append((s, G, out, along, wrist, elbow))
    fold = lambda P, k, big: big * (np.sin(P @ np.array([70, 95, 55.0]) * k + 1.7 * np.sin(P @ np.array([-40, 30, 60.0]) * k)) + 0.6 * np.sin(P @ np.array([-90, 60, 130.0]) * k + 0.8))

    def torso(P):
        q = np.stack([P[:, 0] - x, (P - H) @ U, (P - H) @ F], 1)
        d = egg(q, (0, 0.020, -0.010), (0.176, 0.135, 0.130))
        d = smin(d, egg(q, (0, 0.170, 0.000), (0.158, 0.170, 0.122)), 0.080)
        d = smin(d, egg(q, (0, 0.330, 0.000), (0.172, 0.150, 0.116)), 0.080)
        for s in (1, -1):
            d = smin(d, cone(q, (s * 0.060, 0.470, -0.006), (s * 0.160, 0.436, 0.004), 0.052, 0.058), 0.050)
        return d

    def jacket(P):
        d = torso(P)
        q = np.stack([P[:, 0] - x, (P - H) @ U, (P - H) @ F], 1)
        d = d - fold(P, 0.55, 0.0020) * np.clip((0.40 - q[:, 1]) / 0.2, 0, 1)
        # the stand collar, open in front
        ring = c.ring(P, neck - U * 0.012 + F * 0.002, unit(U + F * 0.22), 0.0640, 0.0110)
        ring = np.minimum(ring, c.ring(P, neck + U * 0.010 + F * 0.004, unit(U + F * 0.22), 0.0655, 0.0095))
        d = smin(d, ring, 0.014)
        for s, sh, el, wr in arms:
            cuff = wr + unit(el - wr) * 0.030
            near = np.exp(-(np.linalg.norm(P - el, axis=1) / 0.10) ** 2) + 0.35
            arm = smin(cone(P, sh, el, 0.0640, 0.0520), cone(P, el, cuff, 0.0520, 0.0400), 0.030) - fold(P, 1.0, 0.0030) * near
            d = smin(d, arm, 0.040)
        return smax(d, -(cone(P, neck - U * 0.02, neck + U * 0.10, 0.0520, 0.0600)), 0.004)

    lo = np.min([H - (0.30, 0.10, 0.20)] + [np.minimum(e, w) - 0.08 for _, _, e, w in arms], 0)
    hi = np.max([neck + (0.30, 0.05, 0.16)] + [np.maximum(e, w) + 0.08 for _, _, e, w in arms], 0)
    add(coat, jacket, lo, hi, 0.0085, 'coat', 1700)

    # the belt: over the outer shoulder to the inner hip
    s = 1.0 if x > 0 else -1.0
    a, b = H + U * 0.470 + X * s * 0.105, H + U * 0.020 - X * s * 0.170
    n = unit(np.cross(unit(b - a), F))
    add('d_belt', lambda P: smax(smax(torso(P) - 0.0085, np.abs((P - a) @ n) - 0.0235, 0.001), np.maximum(-((P - H) @ F) - 0.02, 0.012 - ((P - H) @ U)), 0.001), H + (-0.24, -0.02, -0.20), neck + (0.24, 0.04, 0.22), 0.0065, 'belt', 260)

    # ---- hands round the rim
    def hand(P):
        d = np.full(len(P), 9.0)
        for s, G, out, along, wrist, elbow in hands:
            palm = c.block(P, G + out * 0.020 + d_ * 0.024 + along * 0.004, (0.030, 0.082, 0.044), 0.012, np.stack([out, along, d_]))
            palm = smin(palm, cone(P, wrist, G + out * 0.022 + d_ * 0.030 + along * 0.010, 0.0270, 0.0240), 0.020)
            palm = smin(palm, cone(P, wrist + unit(elbow - wrist) * 0.05, wrist, 0.0290, 0.0265), 0.015)
            for k, t in enumerate((-0.0310, -0.0105, 0.0100, 0.0295)):
                r = (0.0082, 0.0088, 0.0086, 0.0076)[k]
                p0, p1, p2, p3 = (G + along * t + out * u + d_ * v for u, v in ((0.030, 0.022), (0.031, -0.012), (0.006, -0.028), (-0.018, -0.018)))
                f = np.minimum.reduce([cone(P, p0, p1, r * 1.05, r), cone(P, p1, p2, r, r * 0.95), cone(P, p2, p3, r * 0.95, r * 0.85)])
                palm = smin(palm, f, 0.005)
            thumb = smin(cone(P, G + out * 0.006 + d_ * 0.030 + along * 0.012, G - out * 0.016 + d_ * 0.018 - along * 0.018, 0.0120, 0.0100), cone(P, G - out * 0.016 + d_ * 0.018 - along * 0.018, G - out * 0.017 + d_ * 0.008 - along * 0.046, 0.0098, 0.0082), 0.004)
            d = np.minimum(d, smin(palm, thumb, 0.010))
        return d

    for s, G, out, along, wrist, elbow in hands:
        add('d_skin', hand, np.minimum(G, wrist) - 0.085, np.maximum(G, wrist) + 0.085, 0.0052, 'hand', 520)

    # ---- legs, as far as they show under the wheel
    def legs(P):
        d = np.full(len(P), 9.0)
        for s in (1, -1):
            hip = H + X * s * 0.090 + F * 0.03
            foot = np.array([x + s * 0.115, y + 0.10, min(W[2] + 0.36, H[2] + 0.76)])
            knee = bend(hip, foot, 0.400, 0.400, np.array([s * 0.12, 1.0, 0.0]))
            leg = smin(cone(P, hip, knee, 0.0880, 0.0640), cone(P, knee, foot, 0.0640, 0.0480), 0.030)
            d = np.minimum(d, leg - fold(P, 0.7, 0.0030))
        return d
    add('d_trouser', legs, H + (-0.30, -0.20, -0.10), H + (0.30, 0.34, 0.62), 0.0110, 'legs', 420)
