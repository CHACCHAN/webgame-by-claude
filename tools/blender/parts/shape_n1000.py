"""The two faces of the 2002 aluminium Keikyu cars, in metres.

Use the photographs identified in fitdata/keikyu, especially k05–k08.
The model fixes the belt and lamp heights from the common camera solve,
the vertical joints, glazing and the skirt from separate measurements.
Use Keikyu's published roof height for the aluminium batch. The
apparent crown in the photographs also depends on camera elevation.
"""
import math

SILL = 2.032
FOOT = 1.659
LEAF = -.479
HINGE = -1.286
BASE = .961
GLASS = .012995  # nominal 13 mm, 18 position increments of the delivered glass mesh
ROOF = 3.645
COVER_RADIUS = .076
LAMP = (1.100, 3.201, .174, .121)
MARKER = (1.028, 1.353)
TAIL = (.833, 1.354)
OVAL = (.907, 1.354, .451, .178)
TOP = .952
PILOT = .208
MOUTH = .640
PLATE = .009
# The number box and both rolls, top of the black brow.
SIGNS = (('led_runno', -.729, .333, .197), ('led_type', -.197, .289, .201),
         ('led_dest', .506, .684, .204))
SIGN_Y = 3.237


def steps(a, b, n):
    return [a + (b-a)*i/n for i in range(n)] + [b]


def easing(v):
    t = max(0., min(1., v))
    return t*t*(3-2*t)


def height(x, y):
    """Depth coordinate before sealing rubber or glass. A shallow bow
    across the lower face gives way to a raked screen and flatter brow.
    The final turn into the side is separate, to match the shell ring.
    """
    p = max(0., y-SILL)
    q = min(0., y-SILL)
    cheek = max(0., abs(x)-1.12)
    return (8.743 - .157*p - .046*p*p - .018*q - .026*q*q -
            .024*(1-easing((y-BASE)/.19)) - .091*x*x - .70*cheek*cheek)


def at(x, y, lift=0.):
    return x, y, height(x, y)+lift


def nose_edge(y):
    # Width at the very bottom of the red skin. The tuck starts below
    # the access door of the crew.
    return 1.372 - .034*(1-easing((y-BASE)/.18))


def bottom(x):
    # Notch above the tight-lock head, with two radiused internal corners.
    u = abs(x)
    return 1.070 if u <= .285 else 1.017 + math.sqrt(max(0., .053**2-(u-.285)**2))


def skirt_z(x, y):
    # The lower lip is pulled back a little. The hatches wrap onto the
    # sides and the cut-back at each corner exposes the bogie behind.
    u = abs(x)
    return 8.638 + .046*(y-PILOT) - .067*x*x - 1.99*max(0., u-.974)**2


def skirt_floor(x):
    return PILOT + max(0., abs(x)-1.054)*.92


def skirt_mouth(x):
    return .452 - math.sqrt(max(0., .090**2 - max(0., abs(x)-.550)**2))


def rect(x, y, w, h, r, n=4, across=1, tall=1):
    """Counterclockwise rounded rectangle, sampled on curves AND straights."""
    c = []
    for sx, sy, start in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
        for i in range(n+1):
            t = math.pi*.5*(start+i/n)
            c.append((x+sx*(w/2-r)+r*math.cos(t), y+sy*(h/2-r)+r*math.sin(t)))
        count = across if start % 2 == 0 else tall
        a, b = c[-1]
        dx, dy = (-2*sx*(w/2-r), 0.) if start % 2 == 0 else (0., -2*sy*(h/2-r))
        for i in range(1, count):
            c.append((a+dx*i/count, b+dy*i/count))
    return c


def vents():
    """Each bar punches a separate slot. The first digit also has a
    small black painted extension at the upper left of the second row.
    The zeroes are sheared superellipses as on the old painted cover.
    Clip them horizontally and cut the two open edges of the counter.
    """
    def radius(y, w, h, exponent):
        return w*max(0., 1-abs(y/h)**exponent)**(1/exponent)

    def pair(cx, y, side, inner):
        a = (.032, .117, 2.5) if inner else (.111, .139, 2.45)
        return cx + .40*y + side*radius(y, *a), 1.873+y

    for cy in (.117, .0385, -.0385, -.115):
        h = .022 if cy > -.08 else .024
        a, b = cy-h, cy+h
        yield [(x+.45*y, 1.873+y) for x, y in ((.230, a), (.302, a), (.302, b), (.230, b))]
        for cx in (.501, .765, 1.0295):
            if abs(cy) < .08:
                for s in (-1, 1):
                    yield [pair(cx, t, s, inner) for inner, row in
                           ((False, steps(a, b, 2)), (True, steps(b, a, 2))) for t in row]
            else:
                d = 1 if cy > 0 else -1
                row = [min(abs(a), abs(b)), .109, .123, .132, .137, .139]
                inner = [row[0], .103, .112, .116, .117]
                yield ([pair(cx, d*y, -1, False) for y in row] +
                       [pair(cx, d*y, 1, False) for y in row[-2::-1]] +
                       [pair(cx, d*y, 1, True) for y in inner] +
                       [pair(cx, d*y, -1, True) for y in inner[-2::-1]])
