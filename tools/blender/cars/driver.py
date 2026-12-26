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

import driver_head

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(os.path.dirname(HERE), 'bikes'))
import cast as c  # noqa: E402
from cast import cone, egg, smax, smin, unit  # noqa: E402

LOOKS = {
    'd_skin': ('#b98a6d', 0.55, 0.0), 'd_lip': ('#a87663', 0.50, 0.0), 'd_hair': ('#15120f', 0.55, 0.0), 'd_eye': ('#1a1512', 0.25, 0.0),
    'd_coat': ('#2a2f3a', 0.85, 0.0), 'd_trouser': ('#1d1f24', 0.92, 0.0), 'd_belt': ('#0c0c0d', 0.70, 0.0), 'd_shirt': ('#999b97', 0.90, 0.0),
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
        if M[1] + 0.131 <= over:
            break
    print('DRIVER leans %.0f degrees in a seat of %.0f, his crown %.0f mm under the lining' % (lean, recline, (over + head_clear - M[1] - 0.131) * 1000))

    def add(mat, f, lo, hi, step, name, tris):
        p, n, t = c.skin(f, lo, hi, step)
        soup.add(mat, c.coarse([(p, n, t)], tris), node='driver', group=name)

    # ---- head: the frame of a man who looks down the road
    nod = math.radians(5)
    B = np.array([X, [0, math.cos(nod), math.sin(nod)], [0, -math.sin(nod), math.cos(nod)]])
    driver_head.head(soup, M, B)
    add('d_skin', lambda P: cone(P, neck - U * .046, M + (0, -.055, -.015), .056, .048),
        neck - (.08, .09, .08), M + (.08, .02, .08), .006, 'head', 136)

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

    def cloth(P):
        d = torso(P)
        q = np.stack([P[:, 0] - x, (P - H) @ U, (P - H) @ F], 1)
        d = d - fold(P, 0.55, 0.0020) * np.clip((0.40 - q[:, 1]) / 0.2, 0, 1)
        # Compression below the armhole and at the belt, stretched up to the shoulder.
        crease = q[:, 1] - .47 * np.abs(q[:, 0]) - .27
        d += .006 * np.exp(-(crease / .020)**2) * np.clip(q[:, 2] / .08, 0, 1)
        return d

    def jacket(P):
        d = cloth(P)
        for s, sh, el, wr in arms:
            cuff = wr + unit(el - wr) * 0.030
            near = np.exp(-(np.linalg.norm(P - el, axis=1) / 0.10) ** 2) + 0.35
            along = (P - el) @ unit(cuff - el) + .24 * ((P - el) @ U)
            wrinkles = .004 * np.sin(117 * along) * np.exp(-((along - .045) / .069)**2)
            arm = smin(cone(P, sh, el, 0.0640, 0.0520), cone(P, el, cuff, 0.0520, 0.0400), 0.030)
            arm -= fold(P, .93, .0024) * near + wrinkles
            d = smin(d, arm, 0.040)
        return smax(d, -(cone(P, neck - U * 0.02, neck + U * 0.10, 0.0520, 0.0600)), 0.004)

    lo = np.min([H - (0.30, 0.10, 0.20)] + [np.minimum(e, w) - 0.08 for _, _, e, w in arms], 0)
    hi = np.max([neck + (0.30, 0.05, 0.16)] + [np.maximum(e, w) + 0.08 for _, _, e, w in arms], 0)
    add(coat, jacket, lo, hi, 0.0085, 'coat', 1610)

    # Continuous finished edges. The shoulder belt lies on the cloth, never
    # over the steering arm. Cast from the chest plane to the front surface.
    def strip(mat, group, sections):
        p, t = driver_head.grid(np.asarray(sections))
        driver_head.add(soup, H, np.array([X, U, F]), mat, group, p, t, scale=1.)

    def front(lateral, rise, depth):
        z = np.zeros_like(rise)
        base = H + lateral[:, None] * X + rise[:, None] * U
        for _ in range(14):
            z -= cloth(base + z[:, None]*F)
        return np.column_stack([lateral, rise, z + depth])

    # Stand collar and a pale inner facing, lower at the throat than at the nape.
    a = np.linspace(.22, 2*math.pi - .22, 21)
    def edge(r, h):
        return np.column_stack([r*np.sin(a), h - .018*np.cos(a), r*np.cos(a) + .004])
    strip(coat, 'coat', [edge(.082, .423), edge(.074, .499), edge(.068, .519), edge(.059, .517), edge(.052, .47)])
    strip('d_shirt', 'coat', [edge(.057, .465), edge(.055, .516), edge(.049, .517)])
    u = np.linspace(.018, .453, 16)
    zip_edge = [front(np.full_like(u, dx), u, dz) for dx, dz in
                ((-.006, .002), (-.0013, .005), (.0013, .005), (.006, .002))]
    # A field of rows along U, each row across the tape.
    for i, mat in enumerate(('d_belt', 'd_shirt', 'd_belt')):
        strip(mat, 'coat', np.stack(zip_edge[i:i+2], 1))

    s = 1 if x > 0 else -1
    up = np.linspace(.018, .476, 26)
    across = s * (-.142 + (up - .018) * .565)
    belt = [front(across + offset*.87, up - s*offset*.49, lift)
            for offset, lift in ((-.024, .005), (-.022, .010), (0, .012), (.022, .010), (.024, .005))]
    # Follow the roll over the trapezius to the seat back.
    belt = np.stack(belt, 1)
    turn = np.array([(.502, .028), (.523, .001), (.523, -.038), (.470, -.112)])
    over = np.tile(belt[-1:], (len(turn), 1, 1))
    over[:, :, 0] += s * np.linspace(.006, .066, len(turn))[:, None]
    over[:, :, 1] = turn[:, 0, None] + np.array([-.004, -.001, 0, -.001, -.004])
    over[:, :, 2] = turn[:, 1, None]
    strip('d_belt', 'belt', np.concatenate((belt, over)))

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
    add('d_trouser', legs, H + (-0.30, -0.20, -0.10), H + (0.30, 0.34, 0.62), 0.0110, 'legs', 342)
