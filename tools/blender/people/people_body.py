"""
The two bodies under the clothes, a man of 1.715 m and a woman of 1.585 m: the means of Japanese adults of 20 to 39
(body dimensions of the National Institute of Advanced Industrial Science and Technology, 1991-92, and the size survey
of 2004-06: heights of the joints, breadths, girths). Everybody in the streets is one of the two, a little taller or
shorter, slighter or stouter (`people/looks.ts`). Built of soft solids (`people_kit.Field`); nobody's likeness.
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
        'pelvis': (0, .930, -.010), 'spine': (0, 1.035, -.020), 'chest': (0, 1.190, -.030), 'neck': (0, 1.445, -.038), 'head': (0, 1.535, -.012), 'top': (0, 1.715, 0),
        'shoulder': (.170, 1.368, -.026), 'elbow': (.232, 1.092, -.034), 'wrist': (.246, .860, .042), 'hand': (.246, .690, .088),
        'hip': (.088, .885, -.006), 'knee': (.097, .465, .006), 'ankle': (.102, .078, -.030), 'ball': (.106, .012, .098), 'toe': (.108, .008, .172), 'heel': (.100, .010, -.084),
    }),
    'w': _up({
        'pelvis': (0, .870, -.008), 'spine': (0, .972, -.016), 'chest': (0, 1.112, -.024), 'neck': (0, 1.342, -.034), 'head': (0, 1.420, -.010), 'top': (0, 1.585, 0),
        'shoulder': (.150, 1.270, -.024), 'elbow': (.208, 1.012, -.032), 'wrist': (.222, .800, .036), 'hand': (.222, .644, .078),
        'hip': (.084, .824, -.004), 'knee': (.088, .434, .006), 'ankle': (.086, .072, -.026), 'ball': (.090, .011, .086), 'toe': (.092, .008, .156), 'heel': (.084, .010, -.074),
    }),
}

#: level slices of the trunk: height over the floor (barefoot), half width, front, back
_TRUNK = {
    'm': [(.795, .140, .078, -.100), (.835, .160, .094, -.120), (.880, .168, .100, -.126), (.930, .163, .100, -.114), (.980, .151, .099, -.095), (1.030, .141, .098, -.087),
          (1.080, .140, .100, -.090), (1.140, .147, .106, -.100), (1.200, .155, .113, -.109), (1.255, .159, .115, -.114), (1.310, .160, .104, -.114), (1.360, .150, .078, -.106), (1.405, .108, .048, -.092), (1.440, .064, .026, -.082)],
    'w': [(.735, .140, .074, -.096), (.775, .163, .088, -.116), (.815, .169, .092, -.122), (.860, .161, .092, -.110), (.905, .142, .090, -.088), (.955, .122, .084, -.074),
          (1.000, .119, .083, -.073), (1.055, .127, .088, -.083), (1.110, .134, .092, -.094), (1.160, .137, .090, -.100), (1.210, .137, .080, -.101), (1.262, .126, .062, -.095), (1.305, .092, .038, -.083), (1.338, .055, .020, -.074)],
}
#: along the leg from the hip to the ankle: height, half width, front, back (from the leg's axis)
_LEG = {
    'm': [(.935, .050, .055, .060), (.865, .080, .088, .094), (.760, .083, .089, .086), (.630, .072, .078, .073), (.530, .060, .065, .060), (.465, .054, .060, .052), (.405, .051, .050, .056), (.335, .055, .046, .066), (.250, .045, .041, .053), (.160, .034, .034, .039), (.105, .033, .034, .038), (.070, .035, .040, .044)],
    'w': [(.872, .050, .052, .058), (.805, .081, .085, .094), (.705, .082, .085, .084), (.590, .070, .074, .071), (.495, .057, .061, .057), (.434, .051, .056, .049), (.378, .048, .046, .053), (.312, .051, .042, .062), (.232, .041, .037, .049), (.150, .031, .031, .036), (.098, .030, .031, .035), (.066, .032, .036, .041)],
}
#: along the arm: share of the way shoulder-elbow-wrist (0, 1, 2), half width, front, back
_ARM = {
    'm': [(0, .046, .052, .050), (.35, .045, .050, .047), (.75, .041, .045, .043), (1, .039, .042, .040), (1.25, .040, .044, .040), (1.6, .034, .036, .033), (1.9, .027, .026, .025), (2, .026, .024, .023)],
    'w': [(0, .040, .044, .043), (.35, .038, .043, .041), (.75, .035, .038, .037), (1, .033, .035, .034), (1.25, .034, .037, .034), (1.6, .028, .030, .028), (1.9, .023, .021, .021), (2, .022, .020, .020)],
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


def arm(sex, wide=0.0):
    j, rows = JOINTS[sex], np.array(_ARM[sex])
    axis = K.curve([0, 1, 2], [j['shoulder'], j['elbow'], j['wrist']])
    return K.limb(axis(rows[:, 0]), rows[:, 1:] + wide)


def trunk(sex, wide=0.0):
    rows = np.array(_TRUNK[sex])
    return K.trunk(rows[:, 0] + SOLE, rows[:, 1:] + np.array([wide, wide, -wide]), 2.25)


def torso(f, sex, wide=0.0):
    """trunk, seat, chest, shoulders"""
    j, m = JOINTS[sex], sex == 'm'
    f.add(trunk(sex, wide))
    y = lambda v: v + SOLE
    both(f, K.egg((.070, y(.838 if m else .782), -.066), (.080 + wide, .088 + wide, .066 + wide)), .05)
    if m:
        both(f, K.egg((.072, y(1.262), .070), (.082 + wide, .062 + wide, .045 + wide)), .04)
        both(f, K.egg((.085, y(1.235), -.070), (.072 + wide, .115 + wide, .045 + wide)), .05)
    else:
        both(f, K.egg((.064, y(1.128), .058), (.060 + wide, .066 + wide, .058 + wide)), .045)
        both(f, K.egg((.072, y(1.150), -.062), (.060 + wide, .100 + wide, .038 + wide)), .05)
    s = j['shoulder']
    r = (.050 if m else .043) + wide
    both(f, K.ball(s + (.002, -.020, 0), r), .045)
    # from the neck down to the shoulder's point
    n = j['neck']
    both(f, K.rod(n + (.030, .012, .004), s + (-.012, .000, -.002), (.032 if m else .026) + wide, (.030 if m else .025) + wide), .05)
    return f


def neck(sex, wide=0.0):
    j, r = JOINTS[sex], .0545 if sex == 'm' else .0450
    # (its upper end stands well behind the chin)
    return K.limb([j['neck'] + (0, -.05, .004), j['neck'] + (0, .02, .006), j['head'] + (0, -.02, -.010), j['head'] + (0, .03, -.014)], np.array([[1.12 * r, r, r], [r, r, r], [.96 * r, .96 * r, 1.0 * r], [.96 * r, r, r]]) + wide)


def hand(f, sex, side=1, curl=1.0):
    """a hand at rest: the palm towards the thigh, the thumb ahead, the fingers a little bent"""
    j, s = JOINTS[sex], 1.0 if sex == 'm' else .905
    w, d = j['wrist'], j['hand'] - j['wrist']
    d = d / np.linalg.norm(d)
    # across the palm: ahead; out of the palm's back: away from the thigh
    ahead = np.array([0, 0, 1.0]) - d * d[2]
    ahead /= np.linalg.norm(ahead)
    out = np.cross(ahead, d)
    out *= np.sign(out[0])
    at = lambda along, across, up: (w + s * (d * along + ahead * across + out * up)) * (1, 1, 1)
    put = (lambda shape, k: f.add(shape if side > 0 else mirror(shape), k))
    r = lambda v: v * s
    put(K.rod(at(-.03, 0, 0), at(.01, 0, 0), r(.0235), r(.0235)), .01)
    # the palm: four bones side by side
    for i, a in enumerate((.029, .010, -.009, -.027)):
        put(K.rod(at(.012, a * .55, .001), at(.082 - .004 * abs(i - 1), a, .004), r(.0145), r(.0112 - .0005 * i)), .014)
    put(K.egg(at(.038, .026, -.012), (r(.013), r(.026), r(.015))), .014)
    # fingers: three links each, bent towards the palm
    for i, (a, long) in enumerate(((.029, .072), (.010, .080), (-.009, .075), (-.027, .058))):
        p, along, up = np.array([.082 - .004 * abs(i - 1), a, .004]), 1.0, 0.0
        turn = math.radians(12 + 4 * i) * curl
        a0 = turn
        for k, share in enumerate((.46, .30, .24)):
            q = p + long * share * np.array([math.cos(a0), .02 * (1.5 - i) * (k == 0), -math.sin(a0)])
            put(K.rod(at(*p), at(*q), r(.0092 - .0009 * k - .0005 * i), r(.0084 - .0009 * k - .0005 * i)), .004)
            p, a0 = q, a0 + math.radians(26 + 5 * i) * curl
    # the thumb, along the index finger's side
    put(K.rod(at(.018, .026, -.006), at(.052, .045, -.014), r(.0125), r(.0105)), .010)
    put(K.rod(at(.052, .045, -.014), at(.084, .048, -.022), r(.0102), r(.0088)), .004)
    put(K.rod(at(.084, .048, -.022), at(.108, .044, -.030), r(.0090), r(.0070)), .004)
    return f


def foot(f, sex):
    j = JOINTS[sex]
    s = 1.0 if sex == 'm' else .905
    a, b, t, h = j['ankle'], j['ball'], j['toe'], j['heel']
    both(f, K.rod(a + (0, .03, .002), a + (0, -.02, .004), .036 * s, .036 * s), .02)
    both(f, K.egg(h + (0, .024 * s, .022 * s), (.030 * s, .034 * s, .034 * s)), .02)
    both(f, K.limb([a + (0, -.012, .012), between(a, b, .5) + (.002, .010, 0), b + (0, .012 * s, 0), t + (-.004, .006 * s, -.02 * s)],
                   [[.032 * s, .036 * s, .036 * s], [.036 * s, .027 * s, .022 * s], [.044 * s, .021 * s, .019 * s], [.036 * s, .012 * s, .013 * s]]), .02)
    f.cut((lambda x, y, z: y - SOLE + 0 * x + 0 * z, (-.3, 0, -.2), (.3, SOLE, .25)), .004)
    return f


def head(f, sex, k=1.0, features=True, old=False, ears=True):
    """
    a head without hair: skull, face, ears; the lids closed over the eyes' balls down to a slit that is painted. The lower
    face is a loft through measured breadths (cheekbones 14.4 cm, the jaw's corners 11, a man's; a woman's 13.2 and 9.8)
    """
    j = JOINTS[sex]['head']
    m = sex == 'm'
    # (a man's head is 23.4 cm high, 15.8 wide, 19.0 long; a woman's 21.8, 15.0, 17.9)
    S = np.array([1, 1, 1]) if m else np.array([.945, .930, .942])
    at = lambda x, y, z: j + S * (x, y, z)
    e = lambda c, r, turn=None: K.egg(at(*c), S * np.asarray(r, float), turn)
    r = lambda v: v * float(S.mean())
    f.add(e((0, .087, -.004), (.0765, .092, .0935)), 0)
    f.add(e((0, .066, .036), (.0640, .070, .0580)), .03)
    # (the back of the head falls steeply to the neck)
    f.add(e((0, .035, -.045), (.060, .060, .052)), .03)
    # from the cheekbones to the chin: height, half the breadth, front, back
    n = 1.0 if m else .955
    face = np.array([(-.0555, .0100, .0700, .0440), (-.0500, .0190, .0795, .0360), (-.0400, .0290, .0830, .0220), (-.0250, .0405, .0820, .0020), (-.0080, .0500, .0830, -.0140), (.0150, .0570, .0840, -.0240), (.0420, .0610, .0840, -.0280), (.0700, .0580, .0840, -.0280)])
    face[:, 1] *= np.where(face[:, 0] < .02, n, 1)
    g, lo, hi = K.trunk(face[:, 0], face[:, 1:], 2.15)
    f.add((lambda x, y, z: g((x - j[0]) / S[0], (y - j[1]) / S[1], (z - j[2]) / S[2]) * float(S.mean()), j + S * np.array(lo), j + S * np.array(hi)), .016)
    both(f, K.rod(at(.0455 * n, .010, -.004), at(.0390 * n, -.0140, .020), r(.0105 if m else .0095), r(.0085)), .020)
    both(f, K.ball(at(.0480, .036, .054), r(.0155)), .021)
    # the cheeks' flesh between the bone and the jaw: without it every lamp from above threw two dark wedges beside the mouth
    both(f, K.egg(at(.0360, .0060, .0525 if not old else .0495), S * (.0190, .0270, .0185)), .016)
    # the chin's knob
    f.add(e((0, -.0405, .0745), (.0150 if m else .0125, .0110, .0125)), .012)
    if features:
        # brow, sockets, lids
        both(f, K.rod(at(.012, .073, .0885), at(.045, .072, .074), r(.0080 if m else .0066), r(.0072)), .014)
        for s in (1, -1):
            c = at(s * .0315, .0585, .0985)
            f.cut(K.egg(c, S * (.0170, .0092, .0095)), .010)
            f.add(K.egg(at(s * .0312, .0580, .0778), S * (.0150, .0118, .0120)), .004)
            # the upper lid's fold over the lower one
            f.cut(K.rod(at(s * .0200, .0555, .0915), at(s * .0445, .0572, .0845), r(.0010)), .0022)
        # nose
        f.add(K.rod(at(0, .062, .0900), at(0, .030, .1070), r(.0060), r(.0080)), .010)
        both(f, K.ball(at(.0100, .0232, .0968), r(.0066)), .007)
        both(f, K.ball(at(.0048, .0200, .1015), r(.0046)), .005)
        for s in (1, -1):
            f.cut(K.ball(at(s * .0056, .0165, .0995), r(.0018)), .003)
        # mouth
        f.add(e((0, -.006, .0780), (.0300, .0190, .0125)), .018)
        f.add(e((0, -.0012, .0905), (.0200, .0042, .0048)), .006)
        f.add(e((0, -.0108, .0893), (.0170, .0050, .0052)), .006)
        f.cut(K.limb([at(-.0235, -.0042, .0840), at(-.010, -.0056, .0932), at(0, -.0062, .0946), at(.010, -.0056, .0932), at(.0235, -.0042, .0840)], np.full((5, 3), r(.0008))), .0022)
        if old:
            # (a crease from the nose's wing to the corner of the mouth)
            for s in (1, -1):
                f.cut(K.rod(at(s * .0185, .0215, .0965), at(s * .0315, -.0030, .0855), r(.0010)), .0060)
        # ears: a shell with its bowl (the game's are pieces of their own: `people_shapes.ear`)
        for s in (1, -1) if ears else ():
            t = K.rot('y', -s * .42) @ K.rot('x', -.16)
            f.add(K.egg(at(s * .0775, .040, -.012), S * (.0068, .0305, .0180), t), .006)
            f.cut(K.egg(at(s * .0848, .044, -.0085), S * (.0055, .0200, .0100), t), .004)
            f.add(K.ball(at(s * .0745, .036, .0025), r(.0050)), .005)
    return f


def body(sex, h=.004, hands=True, feet=True):
    """the whole bare figure"""
    j = JOINTS[sex]
    top = j['top'][1] + .03
    f = K.Field((-.36, -.02, -.22), (.36, top, .24), h)
    torso(f, sex)
    both(f, leg(sex), .035)
    both(f, arm(sex), .030)
    f.add(neck(sex), .03)
    head(f, sex, features=h < .003)
    if hands:
        for s in (1, -1):
            hand(f, sex, s)
    if feet:
        foot(f, sex)
    return f


if __name__ == '__main__':
    out = sys.argv[sys.argv.index('--') + 1]
    K.empty_scene()
    skin = K.paint('skin', K.srgb('#c89f86'), .5, **{'Subsurface Weight': .15, 'Subsurface Scale': .01})
    for i, sex in enumerate('mw'):
        j = JOINTS[sex]['head']
        f = K.Field(j + (-.10, -.16, -.13), j + (.10, .20, .14), .0016)
        head(f, sex)
        f.add(neck(sex), .02)
        v, q = f.mesh()
        v = K.smooth(v, q, 1)
        o = K.blend(sex, v - j, q, skin)
        o.location.x = .14 if i == 0 else -.14
        w = JOINTS[sex]['wrist']
        f = K.Field(w + (-.08, -.24, -.10), w + (.08, .06, .14), .0016)
        hand(f, sex)
        v, q = f.mesh()
        o = K.blend(sex + 'hand', v - w, q, skin)
        o.location.x = .34 if i == 0 else -.34
    for name, eye in (('front', (0, .04, 3)), ('side', (3, .04, 0.4)), ('three', (-1.9, .3, 2.3)), ('low', (1.6, -.1, 2.4))):
        K.stage(eye, (0, .01, 0), 110, (1100, 560), 24, ground=False)
        K.shoot(f'{out}/head-{name}.png')
