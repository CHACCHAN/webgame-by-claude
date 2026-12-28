"""50000 / 50050 / 50090 cabs. Formed silver rim, an off-centre
evacuation door, two curved panes and their black surrounds, corner
lamp wells, coupling opening and equipment under the screen.
See fitdata/tobu-early-face for photographs and dimensional choices.
"""
import math

import train_kit as K
from tobu35_paint import coat
from tobu35_form import Skin, mix, outline
from tobu35_cab import interior, lamps, return_sheet, text, window, wiper

JAMB = .636
WAIST = 1.855
FOOT = 1.105
POD_TOP = 1.584
N = 6


def upper(c, s, door, xs):
    """The 11 cm black dividing bar is made from the two seals, a
    channel for the emergency door and a painted reveal on each side.
    On both sheets the outside is toward positive local x.
    """
    n = N if door else 3*N
    a = JAMB if door else -JAMB
    b = s.edge-.026
    # Rectangular envelope of the silver and black fascia on one half.
    # Keep the x stations identical to those of the rolled metal return.
    stations = xs[N:] if door else [-v for v in xs[N:0:-1]]+xs
    foot = [JAMB+(b-JAMB)*j/3 for j in range(4)]
    if not door:
        foot = [-JAMB+JAMB*j/3 for j in range(6)]+foot
    rim = []
    for x, y, d in outline((a, s.edge, WAIST, 3.61), n=6, spans=(n, 1)):
        if y > 3.5:
            x = stations[round(n*(x-a)/(s.edge-a))]
            y = s.top_edge(x)
        elif x < s.edge-1e-5:
            x = foot[round(n*(x-a)/(s.edge-a))//2]
        rim.append((x, y, d))

    def ring(bounds, arc, d, inset=0., slope=.077):
        return [(x, y-slope*x*x*max(0., (y-bounds[2])/(bounds[3]-bounds[2])), z)
                for x, y, z in outline(bounds, arc, d, 6, inset, (n, 1))]

    # Outer polished lip with a black return. At the foot the black
    # surrounds line up with the top of the orange (or indigo) vinyl.
    for colour, off, depth in (('silver', .0, .0), ('metal', .004, .006), ('ink', .009, .004)):
        band = ring((a-off, b, WAIST-off, 3.551), (.209, .0, .0, .0), depth, off)
        # Follow the same bottom knots as the colour fields below.
        # Consecutive rings meet in a single narrow edge there.
        band = [(foot[round(n*(x-a)/(b-off-a))//2], WAIST, .0) if y <= WAIST+.0001
                else (x, y, z) for x, y, z in band]
        c.link(colour, rim, band, True)
        rim = band

    # The main screen sits a little behind the perimeter reveal. In the
    # door the edge is a few mm deeper. The windows have two faces and
    # intervening dark cut edges, including the long curved top edge.
    pane = (a+.055, b-.061, 2.057, 3.484)
    for colour, off, depth in (('ink', .0, .004), ('grille', .008, .008),
                                ('ink', .016, .002), ('seal', .023, -.006 if door else -.003)):
        band = ring(pane, (.184, .023, .021, .027), depth, off)
        c.link(colour, rim, band, off != .008)
        rim = band
    window(c, rim)
    c.slab('dash', (a+.02, b-.044, 3.013, 3.394), -.238, -.104, True)
    c.slab('blind', (a+.043, b-.059, 2.976, 3.022), -.165, -.091, True)
    c.slab('grille', (a, a+.055, 1.957, 3.348), -.198, -.028, True)
    for j in range(n//2+1):
        x = a+.061+(b-a-.186)*j/(n//2)
        c.boss('pad', x, 3.522-.081*x*x-.047*(max(x-1.08, 0.)/.174)**2, .0051, .002, .007, 6)


def fascia(c, s, boxes):
    # The destination board and service indicator have separate sockets.
    # On b26 and e51 a shorter third unit sits at the right.
    for key, lo, hi in (('led_type', -.492, -.081), ('led_dest', -.077, .448)):
        c.slab('grille', (lo-.007, hi+.007, 3.119, 3.347), -.121, -.057)
        c.label('led', boxes[key], (lo, hi, 3.133, 3.333), -.053, steps=4)
    if not s.tj:
        c.slab('grille', (.663, .968, 3.122, 3.347), -.107, -.066)
        c.tile('dash', (.675, .956, 3.136, 3.335), -.062)
    # Pantograph arms mounted above the rubbing strip. The blades slope
    # toward the centre of the pane and park one above the other.
    wiper(c, (.462, 1.953), (.003, 2.113), (-.433, 2.139), .033, .041)
    wiper(c, (1.048, 1.953), (.439, 2.079), (.711, 2.097), .034, .032)
    for x in (-.945, -.003, .945):
        c.moulding((x-.171, x+.171, 1.873, 1.921), .023, (
            ('seal', .0, .003), ('ink', .004, .018), ('grille', .012, .024)), n=3, fill='ink')
    # Emergency door seal with the keeper tongue at the bottom.
    for y0, y1, d in ((FOOT, WAIST, .002), (WAIST, 2., .006), (2., 3.516, .007)):
        c.slab('seal', (-JAMB-.005, -JAMB+.005, y0, y1), -.009, d)
    c.slab('rub', (-JAMB-.022, -JAMB-.005, 1.48, 1.642), -.002, .003)
    c.slab('orange', (-JAMB-.018, -JAMB-.005, 1.484, 1.638), .003, .004)


def apron(c, s, door):
    # Form the orange return around the lower coupling cut-out.
    # Both curves run from the crown of the notch to the outside.
    b = s.edge-.026
    base = [(0., FOOT), (.441, FOOT), (.46, 1.102), (.476, 1.094),
            (.486, 1.079), (.49, 1.061), (.49, s.lo), (.52, s.lo)]
    inner = [(0., 1.138), (.441, 1.138), (.474, 1.133), (.497, 1.117),
             (.516, 1.094), (.523, 1.062), (.523, s.lo+.036), (.541, s.lo+.036)]
    for x in (JAMB, .853, 1.047, b-.172):
        base.append((x, s.lo))
        inner.append((x, s.lo+.036))
    for i in range(1, 7):
        t = i*math.pi/12
        base.append((s.edge-.216+.216*math.sin(t), s.lo+.216*(1-math.cos(t))))
        inner.append((b-.172+.172*math.sin(t), s.lo+.036+.172*(1-math.cos(t))))
    base.append((s.edge, 1.16))
    inner.append((b, 1.16))

    def loop(pairs, d=0.):
        return [(x, y, d) for x, y in pairs]

    top = loop(base)
    for key, at, d in (('silver', .47, .005), ('silver', .79, .005), ('metal', 1., .0)):
        nxt = loop([mix(u, v, at) for u, v in zip(base, inner)], d)
        nxt[-1] = (*nxt[-1][:2], 0.)
        c.link(key, top, nxt, True, False)
        top = nxt
    # Skin the centre and the wing independently. The same x stations
    # run through both sides of each join, including the foot of the
    # recessed lamp panel and the vertical edge of the hatch.
    def fill(boundary, centre):
        pivot = (*centre, 0.)
        for j, p in enumerate(boundary):
            c.face('orange', [(*boundary[j-1], 0.), (*p, 0.), pivot], True)
    middle = inner[:9]+[(JAMB, 1.16)]+[(JAMB*j/3, POD_TOP) for j in range(3, -1, -1)]
    wing = inner[8:]+[(JAMB+(b-JAMB)*j/3, 1.16) for j in (2, 1, 0)]
    fill(middle, (.545, 1.303))
    fill(wing, (.934, 1.047))
    if door:
        for j in range(6):
            x, w = JAMB+j*(b-.015-JAMB)/6, (b-.015-JAMB)/6
            c.tile('ink', (x, x+w, FOOT, FOOT+.008), .005)
    # Separate chrome-plated parabolic reflector and rectangular LED
    # tail behind the diagonal corners of each dark pod.
    rim = outline((JAMB, b, 1.16, POD_TOP), n=6, spans=(3, 1))
    lamps(c, (.681, b-.035, 1.161, 1.504), rim, 'orange', s.variant)
    bands = ((POD_TOP, 1.649, 'orange'), (1.649, 1.745, 'label'),
             (1.745, WAIST, 'indigo')) if s.tj else ((POD_TOP, WAIST, 'orange'),)
    for lower, upper, coat in bands:
        for a, w in ((0., JAMB/3), (JAMB, (b-JAMB)/3)):
            for j in range(3):
                c.tile(coat, (a+w*j, a+w*(j+1), lower, upper), smooth=True)
    c.tile('silver', (b, s.edge, 1.16, WAIST), smooth=True)
    return base


def build(part, s, boxes, number, rear):
    xs = [JAMB*i/N for i in range(N)]+[JAMB+(s.edge-JAMB)*i/N for i in range(N+1)]
    for hand in (-1, 1):
        c = Skin(part, s, lambda x, y, d: (hand*x, y, s.front(x, y)+d), hand > 0)
        upper(c, s, hand < 0, xs)
        base = apron(c, s, hand < 0)
    fascia(c, s, boxes)
    text(c, boxes, number, -1.16, 1.756 if s.tj else 1.698, .382, .091 if s.tj else .097)
    interior(part, s)
    vertical = [(s.top_edge(s.edge), 3.34, 'silver'),
                (WAIST, WAIST, 'silver'), (1.16, 1.16, 'silver')]
    corner = [(x, y, y, 'metal') for x, y in base[-2:-9:-1]]
    return_sheet(part, s, xs, vertical, base[:-7], corner)


def polish(obj, s):
    # The large colour fields meet narrow returns. A normal averaged
    # with those of the returns produces rays of light emanating from
    # each corner. On the uninterrupted sheet use its exact tangent.
    mesh = obj.data
    uv = mesh.uv_layers.active.data
    colours = {coat(key) for key in ('orange', 'ink', 'label', 'indigo')}
    normals = [(0., 0., 0.)]*len(mesh.loops)
    for face in mesh.polygons:
        mat = mesh.materials[face.material_index].name
        if mat == s.p+'face':
            u, v = uv[face.loop_start].uv
            if (u, v*.5) not in colours:
                continue
            lower, upper = -.0001, .0042
        elif mat == s.p+'cab_glass':
            lower, upper = -.024, .005
        else:
            continue
        pts = [K.G(mesh.vertices[i].co) for i in face.vertices]
        if any(not lower <= z-s.front(x, y) <= upper for x, y, z in pts):
            continue
        for i, (x, y, z) in zip(face.loop_indices, pts):
            dx = 500*(s.front(x-.001, y)-s.front(x+.001, y))
            dy = 500*(s.front(x, y-.001)-s.front(x, y+.001))
            v = K.B(dx, dy, 1.).normalized()
            normals[i] = -v if v.dot(face.normal) < 0 else v
    mesh.normals_split_custom_set(normals)
