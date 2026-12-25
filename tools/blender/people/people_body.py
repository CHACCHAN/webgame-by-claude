"""
The bodies under the clothes, a man of 1.715 m and a woman of 1.585 m: the means of Japanese adults of 20 to 39 (body
dimensions of the National Institute of Advanced Industrial Science and Technology, 1991-92, and the size survey of
2004-06). Heights of the joints, breadths and girths are theirs: a man's shoulder points stand 1.39 m high and 39.7 cm
apart, his chest is 88 cm round, waist 74, seat 91, thigh 54, calf 37; a woman's 1.28, 35.6, 82, 64, 89, 52, 34.
Everybody in the streets is one of the two, a little taller or shorter, slighter or stouter (`people/looks.ts`). Built of
soft solids (`people_kit.Field`); nobody's likeness.

    blender -b -P people_body.py -- <folder>      draws both, from all sides
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people_kit as K  # noqa: E402

#: what a shoe's sole lifts everybody (m)
SOLE = 0.022


def _up(j):
    return {k: np.array([v[0], v[1] + SOLE, v[2]], float) for k, v in j.items()}


#: the joints of the left side and the middle, standing, arms a little out; the body's axes (x left, y up, z ahead)
JOINTS = {
    'm': _up({
        'pelvis': (0, .930, -.010), 'spine': (0, 1.035, -.020), 'chest': (0, 1.190, -.030), 'neck': (0, 1.440, -.040), 'head': (0, 1.535, -.012), 'top': (0, 1.715, 0),
        'shoulder': (.170, 1.348, -.032), 'elbow': (.230, 1.074, -.040), 'wrist': (.246, .842, .034), 'hand': (.246, .672, .080),
        'hip': (.088, .885, -.006), 'knee': (.097, .465, .006), 'ankle': (.102, .078, -.030), 'ball': (.106, .012, .098), 'toe': (.108, .008, .172), 'heel': (.100, .010, -.084),
    }),
    'w': _up({
        'pelvis': (0, .870, -.008), 'spine': (0, .972, -.016), 'chest': (0, 1.112, -.024), 'neck': (0, 1.336, -.034), 'head': (0, 1.420, -.010), 'top': (0, 1.585, 0),
        'shoulder': (.150, 1.246, -.026), 'elbow': (.206, .990, -.034), 'wrist': (.222, .778, .034), 'hand': (.222, .622, .076),
        'hip': (.084, .824, -.004), 'knee': (.088, .434, .006), 'ankle': (.086, .072, -.026), 'ball': (.090, .011, .086), 'toe': (.092, .008, .156), 'heel': (.084, .010, -.074),
    }),
}

#: level slices of the trunk: height over the floor (barefoot), half width, front, back
_TRUNK = {
    'm': [(.775, .150, .072, -.092), (.815, .164, .084, -.112), (.860, .170, .094, -.124), (.905, .168, .098, -.122), (.950, .159, .098, -.106), (1.000, .147, .096, -.091), (1.045, .140, .096, -.085),
          (1.090, .141, .099, -.088), (1.140, .147, .104, -.098), (1.195, .153, .110, -.109), (1.250, .156, .113, -.117), (1.300, .153, .105, -.120), (1.345, .138, .086, -.115), (1.385, .108, .062, -.102), (1.420, .074, .040, -.088), (1.445, .060, .028, -.080)],
    'w': [(.720, .148, .068, -.088), (.760, .164, .080, -.108), (.805, .171, .088, -.120), (.850, .166, .090, -.116), (.892, .150, .088, -.094), (.935, .129, .083, -.076), (.975, .120, .081, -.070),
          (1.020, .121, .083, -.074), (1.065, .127, .086, -.084), (1.115, .133, .088, -.095), (1.160, .135, .086, -.102), (1.205, .132, .078, -.104), (1.248, .118, .064, -.099), (1.285, .092, .047, -.089), (1.318, .063, .030, -.077), (1.340, .050, .022, -.070)],
}
#: along the leg from the hip to the ankle: height, half width, front, back (from the leg's axis)
_LEG = {
    'm': [(.935, .050, .055, .060), (.865, .080, .086, .096), (.760, .084, .090, .088), (.630, .073, .080, .074), (.530, .060, .066, .060), (.465, .055, .062, .050), (.405, .051, .050, .055), (.335, .055, .045, .067), (.250, .044, .040, .054), (.160, .034, .034, .039), (.105, .033, .034, .038), (.070, .035, .040, .044)],
    'w': [(.872, .050, .052, .058), (.805, .080, .083, .094), (.705, .081, .085, .084), (.590, .069, .074, .070), (.495, .056, .061, .056), (.434, .051, .057, .047), (.378, .048, .046, .052), (.312, .051, .042, .062), (.232, .040, .037, .049), (.150, .031, .031, .036), (.098, .030, .031, .035), (.066, .032, .036, .041)],
}
#: along the arm: share of the way shoulder-elbow-wrist (0, 1, 2), half width, front, back
_ARM = {
    'm': [(0, .045, .052, .050), (.30, .046, .051, .048), (.70, .040, .046, .043), (1, .038, .040, .040), (1.22, .041, .043, .040), (1.6, .034, .034, .032), (1.9, .028, .024, .024), (2, .028, .022, .022)],
    'w': [(0, .038, .044, .043), (.30, .038, .043, .041), (.70, .034, .037, .036), (1, .032, .033, .034), (1.22, .035, .036, .034), (1.6, .029, .028, .027), (1.9, .024, .020, .020), (2, .024, .019, .019)],
}


def between(a, b, t):
    return a + (b - a) * t


def mirror(shape):
    f, lo, hi = shape
    return (lambda x, y, z: f(-x, y, z)), np.array([-hi[0], lo[1], lo[2]]), np.array([-lo[0], hi[1], hi[2]])


def both(field, shape, k=0.0, extra=0.0):
    field.add(shape, k, extra)
    field.add(mirror(shape), k, extra)
    return field


def leg(sex, wide=0.0, seg=slice(None)):
    j, rows = JOINTS[sex], np.array(_LEG[sex])[seg]
    axis = K.curve([-j['hip'][1] - .1, -j['hip'][1], -j['knee'][1], -j['ankle'][1]], [j['hip'] + (-.012, .1, 0), j['hip'], j['knee'], j['ankle']])
    return K.limb(axis(-(rows[:, 0] + SOLE)), rows[:, 1:] + wide)


def arm(sex, wide=0.0, joints=None):
    j, rows = joints or JOINTS[sex], np.array(_ARM[sex])
    axis = K.curve([0, 1, 2], [j['shoulder'], j['elbow'], j['wrist']])
    return K.limb(axis(rows[:, 0]), rows[:, 1:] + wide)


def trunk(sex, wide=0.0):
    rows = np.array(_TRUNK[sex])
    return K.trunk(rows[:, 0] + SOLE, rows[:, 1:] + np.array([wide, wide, -wide]), 2.25)


def torso(f, sex, wide=0.0, joints=None, caps=True):
    """trunk, seat, chest, shoulders; `caps`: with the shoulders' round (that goes with the arm)"""
    j, m = joints or JOINTS[sex], sex == 'm'
    f.add(trunk(sex, wide))
    y = lambda v: v + SOLE
    # the seat, the hips' sides
    both(f, K.egg((.070, y(.835 if m else .780), -.068), (.080 + wide, .088 + wide, .068 + wide)), .05)
    if not m:
        both(f, K.egg((.110, y(.800), -.010), (.062 + wide, .085 + wide, .075 + wide)), .05)
    if m:
        # breast muscles, shoulder blades, the broad muscles under the arms
        both(f, K.egg((.078, y(1.262), .066), (.080 + wide, .058 + wide, .044 + wide)), .04)
        both(f, K.egg((.085, y(1.255), -.078), (.070 + wide, .100 + wide, .040 + wide)), .05)
        both(f, K.rod(np.array((.128, y(1.13), -.030)), np.array((.142, y(1.27), -.032)), .034 + wide, .046 + wide), .05)
    else:
        both(f, K.egg((.070, y(1.118), .062), (.060 + wide, .062 + wide, .052 + wide)), .040)
        both(f, K.egg((.072, y(1.165), -.068), (.060 + wide, .092 + wide, .034 + wide)), .05)
    s, n = JOINTS[sex]['shoulder'], j['neck']
    # the slope from the neck to the shoulder's point (trapezius over collar bone and shoulder blade)
    tip = s + ((.012, .030, -.002) if m else (.010, .027, -.002))
    r0, r1 = (.034, .020) if m else (.027, .017)
    both(f, K.limb([n + (.022, .030, .000), between(n + (.022, .030, 0), tip, .45) + (0, -.006, -.002), tip], np.array([[r0, r0, r0], [(r0 + r1) / 2 + .003] * 3, [r1, r1 + .004, r1 + .004]]) + wide), .045)
    # what lies between it and the breast
    both(f, K.egg(s + (-.045, -.015, .012), np.array((.055, .045, .052) if m else (.047, .040, .044)) + wide), .05)
    if caps:
        s = j['shoulder']
        e = j['elbow'] - s
        e = e / np.linalg.norm(e)
        both(f, K.rod(s + (.004, .004, 0), s + e * (.075 if m else .064) + (.006, 0, 0), (.046 if m else .039) + wide, (.049 if m else .040) + wide), .035)
    return f


def neck(sex, wide=0.0):
    """36.5 cm round a man's, 31.5 a woman's; it leans ahead"""
    j, r = JOINTS[sex], .0575 if sex == 'm' else .0492
    # (its upper end stands well behind the chin)
    return K.limb([j['neck'] + (0, -.05, .000), j['neck'] + (0, .02, .006), j['head'] + (0, -.02, -.006), j['head'] + (0, .03, -.014)], np.array([[1.14 * r, r, r], [1.0 * r, r, r], [.94 * r, .98 * r, 1.0 * r], [.95 * r, r, r]]) + wide)


def body(sex, h=.005, joints=None, field=None, arms=True):
    """the bare figure without head, hands and feet, as what clothes lie on (its skin where it shows is of finer pieces)"""
    j = joints or JOINTS[sex]
    top = JOINTS[sex]['neck'][1] + .10
    f = field or K.Field((-.62, -.02, -.24), (.62, top, .24), h)
    torso(f, sex, joints=j, caps=arms)
    both(f, leg(sex), .035)
    if arms:
        both(f, arm(sex, joints=j), .030)
        both(f, K.rod(j['wrist'], j['hand'], .026, .022), .01)
    f.add(neck(sex), .03)
    return f


def spread(sex, deg):
    """the joints with the arms lifted by so many degrees sideways"""
    j = {k: v.copy() for k, v in JOINTS[sex].items()}
    R = K.rot('z', math.radians(deg))
    s = j['shoulder']
    # (the shoulder's point rises a little with the arm)
    lift = np.array([-.004, .010, 0]) * min(deg, 60) / 60
    for k in ('elbow', 'wrist', 'hand'):
        j[k] = s + R @ (j[k] - s) + lift
    j['shoulder'] = s + lift
    return j


def arms(sex, joints=None, h=.005):
    """the left arm alone with the shoulder's round, as a solid of its own (what lowers the arms while the cloth settles)"""
    j = joints or JOINTS[sex]
    f = K.Field((.06, j['hand'][1] - .06, -.16), (.40, j['shoulder'][1] + .10, .20), h)
    s = j['shoulder']
    e = j['elbow'] - s
    e = e / np.linalg.norm(e)
    m = sex == 'm'
    f.add(K.rod(s + (.004, .004, 0), s + e * (.075 if m else .064) + (.006, 0, 0), .046 if m else .039, .049 if m else .040))
    f.add(arm(sex, joints=j), .035)
    f.add(K.rod(j['wrist'], j['hand'], .026, .022), .01)
    return f


def shoe(f, sex, kind='leather', shaft=None):
    """both shoes of a pair, solid (closed over the foot); `shaft`: how high a boot's goes"""
    j, s = JOINTS[sex], 1.0 if sex == 'm' else .905
    a, b, t, h = j['ankle'], j['ball'], j['toe'], j['heel']
    thick = {'leather': .026, 'sneaker': .030, 'pump': .022, 'boot': .028}[kind]
    room = {'leather': .0045, 'sneaker': .009, 'pump': .003, 'boot': .006}[kind]
    x = lambda z: b[0] + (z - b[2]) * .05
    # the last: heel, waist, ball, toe
    long = {'leather': .012, 'sneaker': .006, 'pump': .006, 'boot': .006}[kind]
    pts = [(a[0], .036 * s + thick * .5, h[2] + .014), (a[0], .046 * s + thick * .5, h[2] + .030 * s), (x(a[2] + .045), .048 * s + thick * .5, a[2] + .050 * s), (x(b[2]), .030 * s + thick * .5, b[2]), (x(t[2]), .017 * s + thick * .5, t[2] - .022 * s + long), (x(t[2]), .010 * s + thick * .5, t[2] + long)]
    w = {'leather': .92, 'sneaker': 1.02, 'pump': .90, 'boot': .97}[kind] * s
    rows = [(.026 * w, .026 * s, .032 * s), (.031 * w, .036 * s, .044 * s), (.035 * w, .038 * s, .048 * s), (.0475 * w, .026 * s, .030 * s), (.036 * w, .017 * s, .017 * s), (.014 * w, .009 * s, .010 * s)]
    # (for a limb that runs ahead "front" is up)
    last = K.limb(pts, np.array(rows) + room, n=2.3)
    both(f, last, .01)
    top = {'leather': .055, 'sneaker': .062, 'pump': .030, 'boot': .125}[kind] * s
    # (it closes round the ankle; the pump holds a bare foot, which goes up inside the leg)
    leg, up = {'leather': (.034, .032), 'sneaker': (.037, .034), 'pump': (.031, .021), 'boot': (.043, .043)}[kind]
    both(f, K.rod(a + (0, -.035 * s, -.006), a + (0, top - .036 * s, -.006), leg * s + room, up * s + room * .6), .022)
    # (round the heel it stands upright and leans in to the leg)
    hz, r_ = h[2], {'pump': .0010, 'leather': .0045, 'sneaker': .0065, 'boot': .0065}[kind]
    both(f, K.limb([(a[0], .010, hz + .034 * s), (a[0], .034 * s, hz + .035 * s), (a[0], .062 * s, hz + .040 * s), (a[0], (.094 if kind != 'pump' else .112) * s, hz + .046 * s)], np.array([(.029 * w / s, .036, .033), (.031 * w / s, .038, .0355), (.0305, .034, .0325), (.0295, .031, .0285)]) * s + r_, n=2.2), .006)
    if shaft:
        both(f, K.limb([a + (0, -.01, -.004), a + (0, .035, -.004), a + (0, .080, -.006), (a[0], shaft + .03, a[2] - .010)], np.array([[.034, .036, .038], [.036, .037, .040], [.042, .043, .048], [.046, .048, .056]]) * s + .004), .015)
    # the sole: flat below, a little wider than the upper
    lo, hi = np.array([-.30, 0, -.2]), np.array([.30, .30, .28])
    f.cut((lambda x, y, z: y - .001 + 0 * x + 0 * z, (-.3, -.1, -.2), (.3, .001, .3)), 0)
    out = {'leather': .0030, 'sneaker': .0035, 'pump': .0010, 'boot': .0035}[kind]
    rows = np.array(rows)[:, 0] + room + out
    g, zs, xs = K.curve([p[2] for p in pts], rows), [p[2] for p in pts], K.curve([p[2] for p in pts], [p[0] for p in pts])

    def sole(x, y, z):
        q = np.clip(z, zs[0], zs[-1])
        side = np.abs(np.abs(x) - xs(q)) - g(q)
        end = np.maximum(zs[0] - out - z, z - zs[-1] - out)
        # (the heel's block, the waist off the ground, the toe a little up)
        low = .010 * K.step(.030, .055, z - zs[0]) * (1 - K.step(.030, .060, z - (b[2] - .06))) if kind != 'sneaker' else 0 * z
        low = low + .010 * K.step(b[2] + .01, t[2] + long, z)
        flat = np.maximum(y - thick * .82, low - y)
        return np.maximum(np.maximum(side, end), flat)
    f.add((sole, lo, hi), .002)
    return f


if __name__ == '__main__':
    out = sys.argv[sys.argv.index('--') + 1]
    os.makedirs(out, exist_ok=True)
    K.empty_scene()
    skin = K.paint('skin', K.srgb('#b9b4ac'), .6)
    for i, sex in enumerate('mw'):
        v, q = body(sex).mesh()
        v = K.smooth(v, q, 2)
        for n, (x, turn) in enumerate(((-1.4, 0), (-.7, 90), (0, 180))):
            p = v
            c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
            p = np.stack([p[:, 0] * c + p[:, 2] * s, p[:, 1], p[:, 2] * c - p[:, 0] * s], -1)
            o = K.blend(f'{sex}{n}', p, q, skin)
            o.location.x = x + i * 2.0 + .3
    K.stage((0, 1.0, 9), (0, .75, 0), 72, (2000, 720), 32)
    K.shoot(f'{out}/bodies.jpg')
