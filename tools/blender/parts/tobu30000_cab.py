"""30000: silver FRP shell, recessed gangway, two independent glasses
and windscreens, grilles, lighting clusters. Measurements in a47/a18,
a35 and a21 (fitdata/tobu-early-face). a08 shows the long bellows at
the joining cab of an Isesaki set; its mates carry the two-tier cover.
"""
import math

from tobu35_cab import grab, interior, lamps, return_sheet, text, window, wiper
from tobu35_form import Skin, mix, outline, rect

DOOR = .438
RED_LOW, RED_HIGH = 1.294, 1.641


def arc(s, lo, hi, count):
    return [mix((lo,), (hi,), i/count)[0] for i in range(count+1)]


def pane(c, s):
    # Higher and deeper beside the door, rounded off at the outer
    # corners. The upper reveal has a long lip beneath the roof curve.
    bounds = (.474, 1.292, 1.968, 3.421)
    boxes = (DOOR, s.edge, RED_HIGH, 3.5)
    def skew(p):
        x, y, d = p
        u = (x-.474)/.818
        return (x, y+u*(.037-.115*(y-1.968)/1.453), d)
    rim = [(x, s.top_edge(x) if y > 3. else y, d)
           for x, y, d in outline(boxes, 0., n=8, spans=(6, 2))]
    for key, inset, d in (('enamel', 0., 0.), ('metal', .005, .003),
                          ('seal', .009, .006), ('seal', .043, .004),
                          ('ink', .051, -.007)):
        loop = [skew(p) for p in outline(bounds, (.194, .116, .108, .131), d, 8, inset, (6, 2))]
        c.link(key, rim, loop, True)
        rim = loop
    window(c, rim, .015)
    # Top blind is low enough to be seen from outside the saloon.
    c.slab('dash', (.479, 1.294, 2.979, 3.451), -.247, -.088, True)
    c.slab('blind', (.524, 1.267, 2.971, 3.02), -.093, -.074, True)
    c.slab('grille', (.441, .507, 1.934, 3.348), -.145, -.019, True)


def cheek(c, s, boxes):
    pane(c, s)
    # Trim band blends around the corner at the true lamp opening.
    rim = outline((DOOR, s.edge, RED_LOW, RED_HIGH), 0., n=5, spans=(3, 1))
    lamps(c, (.651, 1.211, 1.33, 1.593), rim, 'front', s.variant)
    z = [(x, y, 0.) for x, y in ((DOOR, 1.041), (.482, 1.041), (.497, 1.034), (.506, 1.017))]
    c.face('enamel', z+[(.506, RED_LOW, 0.), (DOOR, RED_LOW, 0.)])
    for i in range(4):
        a, b = .506+(s.edge-.506)*i/4, .506+(s.edge-.506)*(i+1)/4
        c.tile('enamel', (a, b, s.lo, RED_LOW), smooth=True)
    c.moulding((.578, 1.219, 1.055, 1.142), .012, (
        ('metal', 0., -.007), ('metal', .002, .073), ('silver', .011, .081)), n=3, fill='silver')
    c.slab('sill', (.592, 1.207, 1.138, 1.145), .003, .082, True)
    grab(c, 1.124, 1.716, .152)
    grab(c, .591, 1.862, .167)
    wiper(c, (.914, 1.812), (.594, 2.373), (.586, 2.671), spacing=.044)
    if c.ccw:
        c.slab('seal', (.526, 1.203, 3.124, 3.338), -.091, -.064, True)
    else:
        c.slab('ink', (.52, 1.18, 3.091, 3.34), -.097, -.054, True)
        c.label('led', boxes['led_type'], (.554, 1.135, 3.115, 3.309), -.051, inverse=True, steps=3)


def plate(c):
    """Folding reinforcement plate across the lower face of the hatch."""
    top = [(-.299, 1.164), (-.299, 1.201), (-.168, 1.379), (-.138, 1.399),
           (-.106, 1.405), (.106, 1.405), (.138, 1.399), (.168, 1.379),
           (.299, 1.201), (.299, 1.164)]
    lip = [(x, y, .001) for x, y in top[::-1]]
    line = [(x, y, -.016) for x, y, _ in lip]
    c.link('metal', line, lip)
    c.cap('warm', lip)
    c.slab('sill', (-.12, .12, 1.39, 1.405), .001, .018)
    c.slab('chrome', (-.022, .022, 1.166, 1.222), .001, .024)
    c.boss('lock', 0., 1.195, .013, .024, .033, 7)
    for hand in (-1, 1):
        c.boss('black', .124*hand, 1.352, .008, .001, .003)
        for x in (.197, .221):
            a = hand*x
            c.slab('metal', (a-.007, a+.007, 1.154, 1.256), .0, .029, True)
        c.part.cylinder(c.p+'chrome', c.point(.21*hand, 1.183, .033), .016, .068, segments=10)


def through(c, s, bellows):
    # Outer opening, stainless weather bar with its folded corners,
    # dark return of the seal, then a silver door plane 25 mm back.
    bounds = (-DOOR, DOOR, 1.041, 3.168)
    fit = (-.433, .433, 1.079, 3.153)
    radii = (.212, .212, .145, .145)
    rim = outline(bounds, 0., n=6)
    for key, inset, z in (
        ('enamel', 0., 0.), ('metal', .004, .002), ('chrome', .009, .021),
        ('metal', .079, .018), ('black', .087, .006), ('seal', .095, -.019),
        ('seal', .119, -.022)):
        # Low threshold under the actual leaf rather than a tall lip.
        rec = (fit[0], fit[1], fit[2]-.55*inset, fit[3])
        next_loop = outline(rec, radii, z, n=6, inset=inset)
        c.link(key, rim, next_loop, True)
        rim = next_loop
    if bellows:
        rev = None
        for j in range(7):
            band = outline(fit, radii, .023+j*.019, 5, .014+(.019 if j % 2 else 0.))
            if rev:
                c.link('bellows', rev, band, True)
            rev = band
        c.moulding(fit, radii, (
            ('sill', .004, .146), ('warm', .004, .169), ('warm', .051, .169),
            ('seal', .064, .165), ('grille', .064, .022)), rev, n=5)
    else:
        # Four hinge clamps a side, and a pair along the lintel.
        for hand in (-1, 1):
            for i, y in enumerate((1.349, 2.211, 2.876)):
                x = .362*hand
                c.slab('sill', (x-.026, x+.026, y-.027, y+.024), .014, .041)
                c.boss('chrome', x, y, .021, .039, .062, n=9, r1=.014)
                b = (x-hand*.116, y-.054) if not i else (x-hand*.011, y-.131)
                c.part.beam(c.p+'chrome', c.point(x, y, .044), c.point(*b, .037), .018, .014)
            x = .182*hand
            c.boss('chrome', x, 3.064, .023, .015, .067, n=9)
            c.slab('metal', tuple(sorted((x, .071*hand)))+(3.052, 3.069), .037, .055, True)
            c.boss('case', hand*.374, 1.868, .013, .016, .034, n=8)
    inner = (-.298, .298, 1.147, 3.018)
    c.link('black', rim, outline(inner, (.073, .073, .014, .014), -.024, 6))
    c.link('metal', outline(inner, (.073, .073, .014, .014), -.024, 6), outline(inner, 0., -.021, 6), flip=True)
    for a, b, colour in ((inner[2], RED_LOW, 'enamel'), (RED_LOW, RED_HIGH, 'front')):
        c.tile(colour, (inner[0], inner[1], a, b), -.021)
    opening = (-.208, .208, 2.026, 2.92)
    border = outline((inner[0], inner[1], RED_HIGH, inner[3]), 0., -.021, 5)
    glass = c.moulding(opening, .063, (
        ('enamel', 0., -.021), ('sill', .008, -.018), ('black', .016, -.032)), border, n=5)
    window(c, glass)
    # Recessed, radiused latch pocket, handle, lock and top/bottom catches.
    c.moulding((.13, .295, 1.782, 1.972), (.005, .01, .117, .004), (
        ('sill', 0., -.02), ('metal', .009, -.013), ('case', .019, -.017)), n=4, fill='case')
    c.slab('sill', (.247, .28, 1.814, 1.957), -.017, .002)
    c.boss('metal', .259, 1.917, .02, -.017, .029)
    c.part.cylinder(c.p+'chrome', c.point(.217, 1.917, .028), .014, .106, segments=12)
    c.boss('lock', .263, 1.851, .011, .002, .006)
    for y in (1.494, 2.77):
        c.slab('sill', (.23, .274, y-.06, y+.011), -.021, -.008)
        grab(c, .254, y, .086, True)
    plate(c)


def build(part, s, boxes, number, rear):
    def face(x, y, d):
        return (x, y, s.front(x, y)+d)
    c = Skin(part, s, face)
    for h in (-1, 1):
        cheek(Skin(part, s, lambda x, y, d: face(h*x, y, d), h > 0), s, boxes)
    through(c, s, s.connect and rear)
    top = [(x, s.top_edge(x) if y > 3.4 else y, d)
           for x, y, d in outline((-DOOR, DOOR, 3.168, 3.565), 0., n=5, spans=(6, 1))]
    rim = c.moulding((-.376, .376, 3.233, 3.452), .048, (
        ('enamel', 0., 0.), ('metal', .006, -.002), ('ink', .011, -.013)), top, n=5, spans=(6, 1))
    window(c, rim, .009)
    c.slab('ink', (-.387, .387, 3.221, 3.464), -.179, -.043, True)
    c.label('led', boxes['led_dest'], (-.345, .345, 3.25, 3.433), -.04, steps=5)
    text(c, boxes, number, -1.008, 1.665, .399, .105)
    interior(part, s)
    xs = arc(s, 0., DOOR, 3)+arc(s, DOOR, s.edge, 6)[1:]
    side = [(s.top_edge(s.edge), 3.34, 'enamel'), (1.843, 1.843, 'enamel'),
            (1.661, 1.661, 'enamel'), (RED_HIGH, RED_HIGH, 'front'),
            (RED_LOW, RED_LOW, 'enamel'), (s.lo+.045, s.lo+.045, 'enamel'), (s.lo, s.lo, 'enamel')]
    base = [(0., 1.041), (.482, 1.041), (.497, 1.034), (.506, 1.017), (.506, s.lo), (s.edge, s.lo)]
    return_sheet(part, s, xs, side, base)
    # On a35 the waist stripe ends in a short wedge pointing toward
    # the lower front band. This mask is on the straight side only.
    for h in (-1, 1):
        body = Skin(part, s, lambda z, y, d: (h*(s.hw+d), y, z), h < 0)
        body.face('enamel', [(s.join-.002, RED_LOW, .0015), (s.join+.165, RED_LOW, .0015),
                              (s.join+.012, RED_HIGH, .0015), (s.join-.002, RED_HIGH, .0015)])
        body.face('claret', [(s.join, 1.661, .001), (s.join+.224, 1.661, .001),
                             (s.join+.133, 1.843, .001), (s.join, 1.843, .001)])
