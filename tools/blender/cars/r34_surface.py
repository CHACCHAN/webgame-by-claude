"""
The R34 GT-R's body as surfaces (numpy only; surfkit.py). Every number is read off photographs through their solved
cameras (fitdata/r34: r36 for everything seen from the side, r07 / r11 / r29 / r37 / r38 for the rest) and off a
four-view drawing of the V-Spec II for the plan and the end views (docs/ASSETS.md lists the sources).

Frame: the game's car frame in the stance of photo r36. The car on that photo stands lower than a standard one; the
assembly lifts the body by `LIFT` (arches and roof of r07 and r11, published height 1,360 mm).
"""
import numpy as np

from surfkit import Body, Curve, Row, Rows, bump, ramp, smax, smin

LIFT = 0.024
WHEELBASE, TRACK_F, TRACK_R, R_TYRE = 2.665, 1.480, 1.490, 0.3265
AXLE = WHEELBASE / 2
ACROSS = (-0.05, 1.20)                       # the span of rows that run across the car


# ---------------------------------------------------------------------------------------------------- the sides

# half width at y 0.60 without the wheel arches' flares
X_MID = Curve((2.30, 0.50), (2.15, 0.620), (2.05, 0.690), (1.95, 0.744), (1.88, 0.774), (1.78, 0.803), (1.70, 0.820),
              (1.50, 0.834), (1.33, 0.839), (1.00, 0.841), (0.64, 0.842), (0.30, 0.8445), (0.0, 0.8450), (-0.30, 0.8435),
              (-0.60, 0.8405), (-0.90, 0.838), (-1.33, 0.829), (-1.70, 0.806), (-2.06, 0.762), (-2.25, 0.722))
# the belt: where the side turns over into bonnet, door top and boot
BELT_Y = Curve((2.25, 0.592), (2.10, 0.659), (2.00, 0.6925), (1.90, 0.7255), (1.80, 0.7545), (1.67, 0.7810), (1.50, 0.8100), (1.33, 0.8355),
               (1.20, 0.8535), (1.00, 0.8775), (0.90, 0.8900), (0.80, 0.8990), (0.64, 0.8990), (0.50, 0.890), (0.30, 0.883), (0.0, 0.890),
               (-0.30, 0.902), (-0.58, 0.917), (-0.80, 0.932), (-1.05, 0.946), (-1.35, 0.958), (-1.70, 0.967), (-2.06, 0.970),
               (-2.25, 0.968))
# half width at the belt and 22, 55, 100 and 160 mm under it: a round shoulder over the front wheel, a tauter one along the door
BELT_X = Curve((2.25, 0.430), (2.10, 0.560), (2.00, 0.632), (1.89, 0.687), (1.70, 0.7010), (1.50, 0.7110), (1.33, 0.7180), (1.20, 0.7215), (1.00, 0.7230),
               (0.90, 0.7230), (0.80, 0.7250), (0.70, 0.7450), (0.60, 0.7540), (0.30, 0.7590), (0.0, 0.7605), (-0.30, 0.7625), (-0.60, 0.7640),
               (-1.05, 0.7570), (-1.35, 0.7490), (-1.70, 0.7350), (-2.06, 0.708), (-2.25, 0.690))
BELT_1 = Curve((2.25, 0.455), (2.10, 0.583), (2.00, 0.655), (1.90, 0.7080), (1.70, 0.7380), (1.50, 0.7450), (1.33, 0.7470), (1.20, 0.7480), (1.00, 0.7480),
               (0.90, 0.7470), (0.80, 0.7480), (0.70, 0.7650), (0.60, 0.7720), (0.30, 0.7770), (0.0, 0.7795), (-0.30, 0.7820), (-0.60, 0.7830),
               (-1.05, 0.7760), (-1.35, 0.7675), (-1.70, 0.7520), (-2.06, 0.7285), (-2.25, 0.707))
BELT_2 = Curve((2.25, 0.480), (2.10, 0.604), (2.00, 0.676), (1.90, 0.7330), (1.70, 0.7660), (1.50, 0.7660), (1.33, 0.7690), (1.20, 0.7745), (1.00, 0.7820),
               (0.90, 0.7855), (0.80, 0.7870), (0.70, 0.7895), (0.60, 0.7925), (0.30, 0.7970), (0.0, 0.7995), (-0.30, 0.8015), (-0.60, 0.8020),
               (-1.05, 0.7965), (-1.35, 0.7865), (-1.70, 0.7715), (-2.06, 0.7540), (-2.25, 0.729))
BELT_3 = Curve((2.25, 0.492), (2.10, 0.614), (2.00, 0.684), (1.90, 0.7440), (1.70, 0.7840), (1.50, 0.7860), (1.33, 0.7920), (1.20, 0.7985), (1.00, 0.8075),
               (0.90, 0.8110), (0.80, 0.8115), (0.70, 0.8115), (0.60, 0.8130), (0.30, 0.8170), (0.0, 0.8190), (-0.30, 0.8200), (-0.60, 0.8190),
               (-1.05, 0.8130), (-1.35, 0.8020), (-1.70, 0.7870), (-2.06, 0.7740), (-2.25, 0.747))
BELT_4 = Curve((2.25, 0.498), (2.10, 0.622), (2.00, 0.692), (1.90, 0.7540), (1.70, 0.8010), (1.50, 0.8130), (1.33, 0.8190), (1.20, 0.8245), (1.00, 0.8300),
               (0.90, 0.8315), (0.80, 0.8320), (0.70, 0.8325), (0.60, 0.8335), (0.30, 0.8365), (0.0, 0.8370), (-0.30, 0.8360), (-0.60, 0.8325),
               (-1.05, 0.8270), (-1.35, 0.8140), (-1.70, 0.8010), (-2.06, 0.7890), (-2.25, 0.758))

# the pressed line low on the door: a step of about 6 mm, 10 mm high, that fades into both wings
FOLD = ((1.10, 0.0), (0.86, 0.0), (0.74, 0.85), (0.60, 1.0), (-0.55, 1.0), (-0.70, 0.7), (-0.86, 0.0), (-1.2, 0.0))
FOLD_LO = Curve((1.0, 0.4955), (0.70, 0.4985), (0.0, 0.5080), (-0.55, 0.5135), (-1.0, 0.516))
FOLD_HI = Curve((1.0, 0.5055), (0.70, 0.5075), (0.0, 0.5185), (-0.55, 0.5235), (-1.0, 0.526))
_fold = Curve(*FOLD)


def fold(z):
    return np.clip(_fold(z), 0, 1)


def _side():
    """offsets from X_MID over the height (the door's section; the ends run on into the arches)"""
    door = lambda z: bump(-0.62, -0.42, 0.62, 0.74, z)
    under = lambda y, d: (lambda z: smin(y, BELT_Y(z) - d, 0.02))          # a row stays under the belt where it dives to the nose
    at = lambda c: (lambda z: c(z) - X_MID(z))
    return Rows([
        Row(0.150, -0.050),
        Row(0.200, -0.0175),
        Row(0.243, 0.0010, crease=1.0, r=0.005),
        Row(0.290, lambda z: -0.0270 + 0.006 * (1 - door(z))),
        Row(0.303, lambda z: -0.0400 + 0.016 * (1 - door(z))),
        Row(0.330, lambda z: -0.0275 + 0.006 * (1 - door(z))),
        Row(0.420, -0.0085),
        Row(FOLD_LO, lambda z: 0.0005 + 0.0030 * fold(z), crease=fold, r=0.0030),
        Row(FOLD_HI, lambda z: 0.0008 - 0.0042 * fold(z), crease=fold, r=0.0030),
        Row(under(0.605, 0.192), 0.0),
        Row(under(0.670, 0.177), at(lambda z: BELT_4(z) + (0.72 + 0.12 * ramp(0.6, 1.2, z)) * (X_MID(z) - BELT_4(z)))),
        Row(lambda z: BELT_Y(z) - 0.160, at(BELT_4)),
        Row(lambda z: BELT_Y(z) - 0.100, at(BELT_3)),
        Row(lambda z: BELT_Y(z) - 0.055, at(BELT_2)),
        Row(lambda z: BELT_Y(z) - 0.022, at(BELT_1)),
        Row(BELT_Y, at(BELT_X)),
        Row(lambda z: BELT_Y(z) + 0.06, lambda z: BELT_X(z) - X_MID(z) - 0.060),
    ], span=(-2.30, 1.95))


SIDE = _side()

# the rear wing's blister: a shoulder pulled out of the door's edge, running back over the arch to the tail
BLISTER_Y = Curve((-0.50, 0.700), (-0.66, 0.704), (-0.80, 0.712), (-1.00, 0.729), (-1.33, 0.752), (-1.70, 0.771), (-2.06, 0.783), (-2.25, 0.787))
BLISTER_X = Curve((-0.40, 0.800), (-0.55, 0.824), (-0.655, 0.8400), (-0.75, 0.8530), (-0.88, 0.8665), (-1.02, 0.8715), (-1.20, 0.8745),
                  (-1.33, 0.8755), (-1.50, 0.8760), (-1.70, 0.8650), (-1.90, 0.8400), (-2.06, 0.8110), (-2.20, 0.780))


def _blister():
    soft = lambda z: ramp(-0.72, -1.35, z)                                  # a clear edge at the door, a round shoulder over the wheel
    tail_ = lambda z: ramp(-1.75, -2.02, z)
    return Rows([
        Row(0.150, -0.075),
        Row(0.232, -0.043),
        Row(0.330, -0.024),
        Row(0.430, lambda z: -0.009 + 0.012 * tail_(z)),
        Row(0.550, lambda z: 0.0030 + 0.014 * tail_(z)),
        Row(0.630, lambda z: 0.0030 + 0.010 * tail_(z)),
        Row(lambda z: BLISTER_Y(z) - 0.050, lambda z: 0.0025 - 0.0095 * soft(z) - 0.004 * ramp(-1.5, -1.75, z) + 0.006 * tail_(z)),
        Row(BLISTER_Y, lambda z: -0.0270 * soft(z), crease=lambda z: 0.9 - 0.45 * soft(z), r=lambda z: 0.004 + 0.022 * soft(z)),
        Row(lambda z: BLISTER_Y(z) + 0.045, lambda z: -0.0500 - 0.016 * soft(z)),
        Row(lambda z: BLISTER_Y(z) + 0.110, -0.1250),
    ], span=(-2.30, -0.30))


BLISTER = _blister()

# the front arch's flare: from the arch's edge the wing falls away, straight and at 45 degrees up to the bonnet, softer ahead
# of the wheel, hardly at all towards the door; everything over the bearing round the wheel (0 = up, + = ahead)
FLARE_X = 0.8740
FLARE_EDGE = Curve((-1.75, 0.840), (-1.50, 0.8450), (-1.20, 0.8540), (-0.95, 0.8620), (-0.60, 0.8680), (-0.30, 0.8710), (0.0, 0.8725), (0.40, 0.8745), (0.80, 0.8750), (1.20, FLARE_X), (1.75, FLARE_X - 0.001))
FLARE_SLOPE = Curve((-1.75, 0.15), (-1.50, 0.13), (-1.30, 0.09), (-1.12, 0.09), (-0.98, 0.15), (-0.85, 0.28), (-0.72, 0.41), (-0.50, 0.62), (-0.29, 0.84), (0.0, 0.96), (0.30, 0.93), (0.55, 0.70), (0.80, 0.46), (1.00, 0.385), (1.20, 0.38), (1.75, 0.38))
FLARE_FROM = Curve((-1.2, 0.020), (-0.4, 0.010), (0.0, 0.008), (0.45, 0.012), (0.80, 0.022), (1.2, 0.022))


def flare(z, y):
    dz, dy = z - AXLE, y - 0.312
    r, a = np.hypot(dz, dy), np.clip(np.arctan2(dz, np.where(np.abs(dy) + np.abs(dz) < 1e-9, 1e-9, dy)), -1.75, 1.75)
    lean = 0.10 * np.maximum(0.40 - y, 0) ** 2 * 1.6
    d, k = np.maximum(r - 0.364, -0.03) - FLARE_FROM(a), 0.024
    return FLARE_EDGE(a) - FLARE_SLOPE(a) * 0.5 * (d + np.sqrt(d * d + k * k)) - lean


def side(z, y):
    """half width of the body's flank"""
    base = X_MID(z) + SIDE(z, y)
    f = flare(z, y)
    b = BLISTER_X(z) + BLISTER(z, y)
    kf = 0.008 + 0.016 * ramp(0.70, 1.02, z)
    kb = 0.003 + 0.030 * ramp(-0.70, -1.25, z)
    out = np.where(z > 0.3, smax(base, f, kf), base)
    return np.where(z < -0.35, smax(out, b, kb), out)


# ---------------------------------------------------------------------------------------------------- the top

BONNET_CREASE = Curve((2.30, 0.378), (2.142, 0.4045), (0.926, 0.6065), (0.70, 0.620))
BOOT_CREASE = Curve((-1.25, 0.560), (-2.25, 0.500))                  # (no line there: a place for the row only)
_bonnet = lambda z: ramp(0.80, 0.93, z)


def crease_x(z):
    k = ramp(-1.30, 0.60, z)
    return k * BONNET_CREASE(np.maximum(z, 0.55)) + (1 - k) * BOOT_CREASE(np.minimum(z, -1.25))


CENTRE_Y = Curve((2.32, 0.618), (2.25, 0.664), (2.20, 0.6930), (2.15, 0.7155), (2.10, 0.7350), (2.00, 0.7700), (1.85, 0.8085), (1.65, 0.8470),
                 (1.45, 0.8775), (1.25, 0.9050), (1.10, 0.9220), (1.00, 0.9295), (0.92, 0.9320), (0.80, 0.9290), (0.50, 0.910), (0.0, 0.900),
                 (-0.80, 0.940), (-1.40, 0.982), (-1.55, 0.9870), (-1.65, 0.9880), (-1.85, 0.9875), (-2.00, 0.9845), (-2.12, 0.9790), (-2.25, 0.970))
# how far the crease's inner side lies under the centre line: the bonnet's middle is a wedge that grows towards the nose
_dome = Curve((2.30, 0.0560), (2.20, 0.0520), (2.10, 0.0490), (2.00, 0.0460), (1.90, 0.0425), (1.80, 0.0395), (1.70, 0.0370), (1.60, 0.0345), (1.50, 0.0315),
              (1.40, 0.0285), (1.30, 0.0245), (1.20, 0.0190), (1.10, 0.0135), (1.00, 0.0100), (0.90, 0.0070), (0.0, 0.004), (-1.50, 0.006), (-1.80, 0.007), (-2.25, 0.007))


def _top():
    c = lambda d: (lambda z: crease_x(z) + d)
    on = _bonnet
    return Rows([
        Row(-0.30, lambda z: CENTRE_Y(z) - _dome(z) * 0.30),
        Row(0.0, CENTRE_Y),
        Row(lambda z: 0.55 * crease_x(z), lambda z: CENTRE_Y(z) - _dome(z) * 0.30),
        Row(c(-0.013), lambda z: CENTRE_Y(z) - _dome(z), crease=on, r=0.006),
        Row(c(0.013), lambda z: CENTRE_Y(z) - _dome(z) - 0.0035 - 0.0050 * on(z), crease=on, r=0.008),
        Row(lambda z: BELT_X(z) - 0.035, lambda z: BELT_Y(z) + 0.0075),
        Row(BELT_X, lambda z: BELT_Y(z) + 0.0005),
        Row(lambda z: BELT_X(z) + 0.05, lambda z: BELT_Y(z) - 0.0105),
    ], span=(-2.30, 2.19))


TOP = _top()


# ---------------------------------------------------------------------------------------------------- the ends of the shell

# the headlamps' cover: plan at the lamp's lower (y .580) and upper edge (y .700)
FACE_LO = Curve((0.0, 2.194), (0.20, 2.189), (0.383, 2.1690), (0.453, 2.1440), (0.518, 2.1170), (0.582, 2.0865), (0.642, 2.0525), (0.685, 2.0250),
                (0.712, 2.0000), (0.739, 1.9670), (0.7720, 1.9100), (0.81, 1.825))
FACE_HI = Curve((0.0, 2.156), (0.20, 2.152), (0.367, 2.1400), (0.407, 2.1280), (0.469, 2.0880), (0.545, 2.0350), (0.626, 1.9810), (0.6855, 1.9375), (0.73, 1.900),
                (0.765, 1.8600), (0.805, 1.785))


def face(x, y):
    """z of the front of the shell (lamp covers)"""
    t = (y - 0.580) / 0.120
    lo, hi = FACE_LO(x), FACE_HI(x)
    return lo + (hi - lo) * t - 0.012 * t * (t - 1)


TAIL_PLAN = Curve((0.0, 0.0), (0.30, 0.0065), (0.50, 0.027), (0.60, 0.045), (0.70, 0.077), (0.76, 0.112), (0.82, 0.170))
TAIL_Y = Curve((0.60, -2.238), (0.70, -2.240), (0.78, -2.236), (0.85, -2.222), (0.93, -2.197), (0.97, -2.181), (1.02, -2.158))


def tail(x, y):
    """z of the panel that carries the tail lamps"""
    return TAIL_Y(y) + TAIL_PLAN(x)


# ---------------------------------------------------------------------------------------------------- the glasshouse

HOUSE_X = Curve((1.00, 0.735), (0.75, 0.758), (0.40, 0.769), (0.0, 0.773), (-0.40, 0.775), (-0.80, 0.775), (-1.04, 0.7715), (-1.26, 0.7500),
                (-1.53, 0.711), (-1.80, 0.664))


def house_side(z, y):
    """half width over the belt; under it the cabin closes inside the flanks"""
    q = y - 0.895
    up = 0.5 * (q + np.sqrt(q * q + 0.004 ** 2))
    return HOUSE_X(z) - (0.560 + 0.055 * ramp(-0.50, -1.05, z)) * up - 0.02 * up * up + 0.25 * (q - up)


ROOF_Y = Curve((0.40, 1.222), (0.30, 1.254), (0.25, 1.2690), (0.20, 1.2835), (0.15, 1.2950), (0.10, 1.3040), (0.0, 1.3165), (-0.10, 1.3240), (-0.30, 1.3315),
               (-0.50, 1.3340), (-0.65, 1.3325), (-0.75, 1.3275), (-0.85, 1.3185), (-0.92, 1.3085), (-1.00, 1.290))


def roof(x, z):
    return ROOF_Y(z) - 0.007 - 0.050 * x * x - 0.13 * x ** 4


SCREEN_Z = Curve((0.88, 0.950), (0.945, 0.830), (0.990, 0.750), (1.042, 0.652), (1.095, 0.552), (1.148, 0.452), (1.205, 0.350), (1.262, 0.250), (1.32, 0.148))


def screen(x, y):
    t = np.clip((y - 0.92) / 0.34, -0.3, 1.3)
    a, b = 0.28 + 0.17 * t, 0.12 + 0.13 * t
    return SCREEN_Z(y) - a * x * x - b * x ** 4


BACK_Y = Curve((-0.80, 1.336), (-0.96, 1.2795), (-1.05, 1.2460), (-1.15, 1.2060), (-1.25, 1.1665), (-1.35, 1.1250), (-1.45, 1.0825), (-1.55, 1.0385), (-1.62, 1.0070), (-1.80, 0.926))


def back(x, z):
    return BACK_Y(z) - 0.137 * x * x


# ---------------------------------------------------------------------------------------------------- put together

def lower(x, y, z):
    f = smax(x - side(z, y), y - TOP(z, x), 0.016 + 0.010 * ramp(1.0, 1.6, z))
    # between the lamps the bonnet runs on over the grille
    inner = 0.388 + 0.19 * (y - 0.5753)
    front = face(x, y) + 0.10 * (1 - ramp(inner - 0.032, inner - 0.004, x))
    f = np.where(z > 1.4, smax(f, (z - front) * 0.86, 0.030 - 0.026 * ramp(0.60, 0.69, y)), f)
    return np.where(z < -1.5, smax(f, tail(x, y) - z, 0.026), f)


def hood(x, y, z):
    """the bonnet: the body's top without the lamps' front, so that its edge over the lamps is cut out of an even surface"""
    return smax(x - side(z, y), y - TOP(z, x), 0.016 + 0.010 * ramp(1.0, 1.6, z))


def house(x, y, z):
    f = smax(x - house_side(z, y), y - roof(x, z), 0.036)
    f = np.maximum(f, 0.55 - y)
    f = np.where(z > -0.4, smax(f, (z - screen(x, y)) * 0.48, 0.016), f)
    f = np.where(z < -0.3, smax(f, (y - back(x, z)) * 0.92, 0.016), f)
    return np.where(z < -1.6, smax(f, -1.88 - z, 0.01), f)                  # the cabin ends inside the boot


def shell(x, y, z):
    a, b = lower(x, y, z), house(x, y, z)
    k = 0.006 + 0.034 * ramp(-0.95, -1.25, z) + 0.01 * ramp(0.62, 0.75, z)
    return smin(a, b, k)


SHELL = Body(shell)
HOUSE = Body(house)
LOWER = Body(lower)
HOOD = Body(hood)


# ---------------------------------------------------------------------------------------------------- the front bumper

FB_MID = Curve((0.0, 2.2790), (0.12, 2.2755), (0.24, 2.2650), (0.35, 2.2480), (0.42, 2.2330))              # the proud middle, at its crest
FB_SIDE = Curve((0.0, 2.220), (0.20, 2.2165), (0.383, 2.1995), (0.50, 2.1635), (0.60, 2.1210), (0.69, 2.0755), (0.744, 2.0425), (0.782, 2.0130), (0.8060, 1.9870),
                (0.838, 1.9570), (0.90, 1.895))
FB_STEP = 0.365                                                                                          # |x| where the middle ends
CREST_M = 0.5225                                                                                         # the crest: the middle's, the sides' over x
CREST_F = Curve((0.0, 0.500), (0.30, 0.500), (0.36, 0.506), (0.42, 0.5135), (0.50, 0.5200), (0.60, 0.5245), (0.70, 0.5290), (0.76, 0.5370), (0.80, 0.5440), (1.0, 0.550))


def _mid_rows():
    at = lambda d: (lambda x: FB_MID(x) + d)
    return Rows([
        Row(0.150, at(-0.0480)),
        Row(0.232, at(-0.0330)),
        Row(0.2575, at(-0.0275), crease=0.7, r=0.006),
        Row(0.300, at(-0.0200)),
        Row(0.350, at(-0.0085)),
        Row(0.400, at(0.0010)),
        Row(0.450, at(0.0040)),
        Row(0.497, at(0.0035)),
        Row(CREST_M, at(0.0), crease=0.7, r=0.009),
        Row(0.5325, at(-0.0140)),
        Row(0.5410, at(-0.0320)),
        Row(0.5490, at(-0.0800)),
        Row(0.5620, at(-0.1700)),
    ], span=ACROSS)


FB_MID_Z = _mid_rows()
_deep = lambda x: np.maximum(FB_SIDE(x) - face(x, 0.5745), 0.012)


def _side_rows():
    """the bumper either side of the middle: the lower lip flares out under the scoops, a soft shelf leads up to the lamp"""
    at = lambda d: (lambda x: FB_SIDE(x) + d)
    return Rows([
        Row(0.150, at(-0.0240)),
        Row(0.222, at(-0.0040)),
        Row(0.2490, at(0.0065), crease=0.9, r=0.005),
        Row(0.2780, at(-0.0115), crease=0.6, r=0.008),
        Row(0.320, at(-0.0085)),
        Row(0.370, at(-0.0020)),
        Row(0.430, at(0.0022)),
        Row(lambda x: CREST_F(x) - 0.032, at(0.0028)),
        Row(CREST_F, at(0.0), crease=0.6, r=0.013),
        Row(lambda x: 0.45 * CREST_F(x) + 0.55 * 0.5745, lambda x: FB_SIDE(x) - 0.62 * _deep(x)),
        Row(0.5745, lambda x: FB_SIDE(x) - _deep(x), crease=0.6, r=0.005),
        Row(0.6000, lambda x: face(x, 0.600)),
        Row(0.6400, lambda x: face(x, 0.640)),
        Row(0.7000, lambda x: face(x, 0.700)),
    ], span=ACROSS)


FB_SIDE_Z = _side_rows()
PLATEAU = Curve((0.10, 1.770), (0.245, 1.747), (0.275, 1.740), (0.380, 1.716), (0.440, 1.702), (0.488, 1.690), (0.520, 1.686), (0.56, 1.690), (0.65, 1.70))
CORNER = Curve((1.40, 0.8455), (1.60, 0.8450), (1.70, 0.8430), (1.765, 0.8385), (1.828, 0.8290), (1.898, 0.8125), (1.971, 0.7930), (2.026, 0.7740), (2.069, 0.7560), (2.12, 0.728))
_wing = lambda y: (lambda z: X_MID(z) + SIDE(z, y))
_c = lambda d: (lambda z: CORNER(z) + d)
CREST_C = 0.5420                                                                                          # the crest where it has gone round the corner
FB_X = Rows([
    Row(0.150, _c(-0.0240)),
    Row(0.222, _c(-0.0040)),
    Row(0.2490, _c(0.0050), crease=0.9, r=0.005),
    Row(0.2780, _c(-0.0100), crease=0.6, r=0.008),
    Row(0.325, _c(-0.0060)),
    Row(0.400, _c(0.0005)),
    Row(0.470, _c(0.0035)),
    Row(CREST_C, _c(0.0015), crease=0.5, r=0.013),
    Row(0.5600, lambda z: 0.60 * CORNER(z) + 0.40 * _wing(0.560)(z)),
    Row(0.5775, lambda z: _wing(0.5775)(z) + 0.0015),
    Row(0.600, _wing(0.600)),
    Row(0.650, _wing(0.650)),
], span=(1.40, 2.12))


def fb_side(z, y):
    """half width of the front bumper: its own corner, and the arch's flare with the flat facet cut into its front"""
    f = smin(flare(z, y), FLARE_X - 0.0010 - 0.66 * (z - PLATEAU(y)), 0.004)
    return smax(FB_X(z, y), f, 0.006 + 0.016 * ramp(0.50, 0.58, y))


def front_bumper(x, y, z):
    side_ = smax(x - fb_side(z, y), (z - FB_SIDE_Z(x, y)) * 0.86, 0.030 + 0.012 * (1 - ramp(0.52, 0.575, y)))
    mid = smax(z - FB_MID_Z(x, y), x - FB_STEP + 0.093 * (y - 0.40), 0.010)
    return smin(side_, mid, 0.010)


# the mask round the grille: from the shelf up to the bonnet's edge
_mask = Curve((0.0, 2.2300), (0.15, 2.2245), (0.30, 2.2110), (0.36, 2.2020), (0.44, 2.182))
MASK_Z = Rows([
    Row(0.500, lambda x: _mask(x) + 0.050),
    Row(0.545, lambda x: _mask(x) + 0.0270),
    Row(0.569, lambda x: _mask(x) + 0.0165),
    Row(0.620, lambda x: _mask(x) + 0.0045),
    Row(0.6470, lambda x: _mask(x) + 0.0040),
    Row(0.6560, lambda x: _mask(x) + 0.0145),
    Row(0.6635, lambda x: _mask(x) + 0.0190, crease=1.0, r=0.0045),
    Row(0.675, lambda x: _mask(x) + 0.0045),
    Row(0.690, lambda x: _mask(x) - 0.0175),
    Row(0.7035, lambda x: _mask(x) - 0.0340),
    Row(0.730, lambda x: _mask(x) - 0.085),
], span=ACROSS)
MASK_X = Curve((0.500, 0.3500), (0.530, 0.3515), (0.550, 0.3605), (0.575, 0.3745), (0.620, 0.3835), (0.6757, 0.3950), (0.72, 0.404))      # (its foot on the edge of the step below: 9 mm beside it, it hung over the shelf)


def mask(x, y, z):
    yy = np.maximum(y, 0.505)
    zm = MASK_Z(x, yy)
    # its flank runs back to the lamp's inner edge and meets the lamp cover there
    lamp = 0.388 + 0.19 * (y - 0.5753)
    back = np.maximum(MASK_Z(lamp, yy) - face(lamp, y), 0.02)
    f = smax((z - zm) * 0.93, x - MASK_X(y) - (lamp - MASK_X(y)) / back * np.maximum(0, zm - z), 0.010)
    return smax(f, 0.526 - y, 0.010)                                      # it stands on the bumper's shelf


def nose(x, y, z):
    return smin(front_bumper(x, y, z), mask(x, y, z), 0.012)


NOSE = Body(nose)


# the lip screwed under the bumper (V-Spec: painted, with a slot either side; the splitter hangs below it)
LIP_TOP, LIP_LOW = 0.2325, 0.1630
_lip = Curve((0.140, 0.0055), (0.163, 0.0045), (0.200, 0.0020), (0.2325, 0.0))


def lip(x, y, z):
    d = _lip(np.clip(y, 0.13, 0.24))
    lvl = np.full(np.shape(y), LIP_TOP)
    side_ = smax(x - fb_side(z, lvl), (z - FB_SIDE_Z(x, lvl)) * 0.86, 0.034)
    mid = smax(z - FB_MID(x) + 0.0245, x - FB_STEP - 0.0155, 0.012)
    return smin(side_, mid, 0.012) - d


LIP = Body(lip)


# ---------------------------------------------------------------------------------------------------- the rear bumper

RB_PLAN = Curve((0.0, -2.3030), (0.20, -2.3000), (0.404, -2.2880), (0.593, -2.2640), (0.70, -2.2380), (0.77, -2.2080), (0.802, -2.1760), (0.823, -2.110), (0.850, -1.96))
CREST_R = 0.6215
RB_Z = Rows([
    Row(0.180, lambda x: RB_PLAN(x) + 0.060),
    Row(0.245, lambda x: RB_PLAN(x) + 0.034),
    Row(0.313, lambda x: RB_PLAN(x) + 0.0155),
    Row(0.417, lambda x: RB_PLAN(x) + 0.0020),
    Row(0.460, lambda x: RB_PLAN(x) - 0.0040),
    Row(0.515, lambda x: RB_PLAN(x) - 0.0070),
    Row(0.565, lambda x: RB_PLAN(x) - 0.0055),
    Row(0.604, lambda x: RB_PLAN(x) - 0.0010),
    Row(CREST_R, lambda x: RB_PLAN(x), crease=0.8, r=0.013),
    Row(0.632, lambda x: RB_PLAN(x) + 0.0160),
    Row(0.644, lambda x: RB_PLAN(x) + 0.0520),
    Row(0.655, lambda x: RB_PLAN(x) + 0.0950),
], span=ACROSS)
RB_DX = Curve((0.180, -0.045), (0.245, -0.022), (0.313, -0.012), (0.417, -0.004), (0.52, 0.0025), (0.60, 0.0035), (0.64, 0.0010), (0.70, 0.0))


# the ledge low on the corners: its height along the side and how far it stands out over (height above / under it)
LEDGE_Y = Curve((-2.30, 0.371), (-2.15, 0.369), (-2.00, 0.357), (-1.90, 0.340), (-1.80, 0.317), (-1.70, 0.290))
LEDGE = Curve((-0.12, 0.004), (-0.09, 0.0045), (-0.045, 0.0075), (-0.012, 0.0108), (0.0, 0.0112), (0.0065, 0.0092), (0.0135, 0.0045), (0.021, 0.0012), (0.030, 0.0), (0.040, 0.0), (0.060, 0.0))


def ledge(x, y, z):
    h = np.clip(y - LEDGE_Y(z), -0.12, 0.05)
    return LEDGE(h) * ramp(-1.66, -1.82, z) * np.where(z < -2.12, ramp(0.640, 0.668, x), 1.0)


def rear_bumper(x, y, z):
    out = ledge(x, y, z)
    lowr = smax(x - side(z, y) - RB_DX(y) * ramp(-1.62, -1.90, z), RB_Z(x, y) - z, 0.034) - out
    strip = smax(smax(x - side(z, y), tail(x, y) - z, 0.026), y - 0.76, 0.004)
    return smin(lowr, strip, 0.010)


STERN = Body(rear_bumper)


# ---------------------------------------------------------------------------------------------------- lines on the panels (side view: z, y)

DOOR = [(0.6515, 0.9030), (0.6614, 0.8830), (0.6905, 0.8420), (0.7145, 0.8030), (0.7300, 0.7585), (0.7375, 0.7000), (0.7397, 0.6000), (0.7362, 0.5000),
        (0.7277, 0.4200), (0.7135, 0.3610), (0.6950, 0.3240), (0.6665, 0.2990), (0.6200, 0.2905), (0.40, 0.2906), (0.0, 0.2916), (-0.38, 0.2925),
        (-0.4207, 0.2985), (-0.4511, 0.3125), (-0.4880, 0.3450), (-0.5237, 0.3930), (-0.5539, 0.4550), (-0.5771, 0.5250), (-0.5955, 0.6020),
        (-0.6111, 0.7005), (-0.6165, 0.7700), (-0.6134, 0.8300), (-0.6030, 0.8790), (-0.5846, 0.9080), (-0.5768, 0.9155)]
ARCH_F = [(0.937, 0.180), (0.940, 0.255), (0.9495, 0.3290), (0.9655, 0.4030), (0.9930, 0.4810), (1.0335, 0.5480), (1.0875, 0.6000), (1.1530, 0.6392), (1.2310, 0.6633),
          (1.3100, 0.6708), (1.3890, 0.6636), (1.4617, 0.6431), (1.5265, 0.6085), (1.5870, 0.5560), (1.6384, 0.4870), (1.6725, 0.4085), (1.6905, 0.3321), (1.6990, 0.260), (1.7020, 0.150)]
ARCH_R = [(-0.963, 0.180), (-0.9655, 0.2600), (-0.9740, 0.3610), (-0.9945, 0.4515), (-1.0340, 0.5310), (-1.0905, 0.5945), (-1.1620, 0.6376), (-1.2413, 0.6620), (-1.3350, 0.6710),
          (-1.4286, 0.6620), (-1.5076, 0.6354), (-1.5795, 0.5875), (-1.6363, 0.5205), (-1.6740, 0.4425), (-1.6960, 0.3614), (-1.7050, 0.2906), (-1.7090, 0.230)]
WING_GAP = [(1.8980, 0.5790), (1.80, 0.5822), (1.68, 0.5853), (1.553, 0.5880)]                       # wing over bumper
LAMP_SIDE = [(1.931, 0.7120), (1.905, 0.7135), (1.889, 0.7090), (1.8755, 0.6985), (1.8690, 0.6800), (1.8730, 0.6500), (1.8830, 0.6200), (1.897, 0.5810)]
QUARTER_GAP = [(-1.583, 0.5910), (-1.75, 0.6085), (-1.90, 0.6235), (-1.985, 0.6320), (-2.0205, 0.6365), (-2.0440, 0.6470), (-2.0580, 0.6690), (-2.0610, 0.6963)]
SKIRT_F = 0.3358
SKIRT_R = [(-0.512, 0.3536), (-0.75, 0.3555), (-0.982, 0.3580)]
# plan (x, z)
BONNET_SIDE = [(0.7100, 0.780), (0.7225, 1.000), (0.7210, 1.230), (0.7125, 1.507), (0.7000, 1.750), (0.6855, 1.931)]
BONNET_REAR = [(0.0, 0.946), (0.20, 0.939), (0.40, 0.914), (0.55, 0.878), (0.66, 0.822), (0.712, 0.780)]
BOOT_SIDE = [(0.690, -1.545), (0.674, -1.600), (0.641, -1.720), (0.577, -1.930), (0.517, -2.127)]
# the tail seen from behind (x, y)
BOOT_TAIL = [(0.517, 0.962), (0.440, 0.9215), (0.3750, 0.8870), (0.3530, 0.8720), (0.3425, 0.8560), (0.3390, 0.8350), (0.3334, 0.7258)]
# the glass: windscreen from the front (x, y), rear window from above (x, z), side windows with their seal (z, y)
SCREEN = [(0.0, 1.2750), (0.25, 1.2700), (0.42, 1.2610), (0.492, 1.2540), (0.514, 1.2470), (0.5265, 1.2320), (0.560, 1.1780), (0.610, 1.0930), (0.660, 1.0050), (0.712, 0.9150)]
REAR_GLASS = [(0.0, -0.925), (0.25, -0.9185), (0.42, -0.9085), (0.478, -0.9060), (0.503, -0.9150), (0.516, -0.9400), (0.560, -1.1000), (0.605, -1.2900), (0.640, -1.4550), (0.6460, -1.5050),
              (0.632, -1.5480), (0.592, -1.5830), (0.500, -1.6170), (0.300, -1.6500), (0.0, -1.6650)]
WINDOW = [(0.615, 0.9130), (0.520, 0.9680), (0.400, 1.0400), (0.250, 1.1290), (0.120, 1.1990), (0.020, 1.2330), (-0.100, 1.2515), (-0.300, 1.2600), (-0.500, 1.2600),
          (-0.620, 1.2515), (-0.720, 1.2300), (-0.800, 1.1920), (-0.900, 1.1180), (-1.000, 1.0400), (-1.055, 0.9900), (-1.072, 0.9670), (-1.066, 0.9560), (-1.045, 0.9515)]
BOOT_LOW, LAMP_LOW = 0.7258, 0.6970
TAIL_SEAM = [(0.527, 0.985, -2.088), (0.600, 0.982, -2.080), (0.655, 0.976, -2.070), (0.700, 0.964, -2.061), (0.740, 0.934, -2.055), (0.768, 0.880, -2.054),
             (0.795, 0.790, -2.057), (0.812, 0.697, -2.061)]
LAMP_OUT, LAMP_IN = (0.634, 0.832, 0.0950), (0.445, 0.8116, 0.0755)                              # x, y, radius on the panel
# the headlamp's outline from the front (x, y); its outer edge is LAMP_SIDE
LAMP_TOP = [(0.6855, 0.7115), (0.600, 0.7010), (0.500, 0.6865), (0.407, 0.6685)]
LAMP_PLAN = [(0.6870, 1.9150), (0.6600, 1.9490), (0.620, 1.9760), (0.545, 2.0280), (0.470, 2.0820), (0.407, 2.1285)]                 # the same edge from above (x, z)
LAMP_INNER = [(0.4070, 0.6685), (0.3985, 0.6260), (0.3880, 0.5735)]
LAMP_LOWER = [(0.3880, 0.5735), (0.500, 0.5740), (0.620, 0.5755), (0.720, 0.5785), (0.768, 0.5820)]
# plan (x, z): the boot lid's front edge behind the rear window, the joint between roof and side panel
BOOT_FRONT = [(0.0, -1.6860), (0.300, -1.6710), (0.500, -1.6400), (0.600, -1.6130), (0.674, -1.5800), (0.700, -1.5660)]
ROOF_JOINT = [(0.482, 0.185), (0.480, 0.100), (0.475, -0.200), (0.468, -0.600), (0.470, -0.880), (0.478, -0.915)]
