"""Nose return, thickness of glazing, pantograph wipers and the
unoccupied space visible behind the two cabs' windows. Interior depth,
switches and the reverse of the dash are estimates, see a21 and b26.
"""
import math

import numpy as np

from tobu35_form import Skin, circle, mix, outline, rect
from tobu35_paint import panel_uv
from tobu35_side import section
import tobu30000_body as T30


def sample(points):
    """Arc-length parameter of a folded section, keeping all the knots."""
    lengths = [0.]
    for a, b in zip(points, points[1:]):
        lengths.append(lengths[-1]+math.dist(a, b))
    knots = [v/lengths[-1] for v in lengths]

    def interp(u):
        return tuple(float(np.interp(u, knots, p)) for p in zip(*points))
    return knots, interp


def patch(part, s, mat, pts, out, smooth=False):
    tex = panel_uv(mat, pts) if mat not in ('under', 'roof') else [(0., 0.)]*len(pts)
    part.face_uv(pts, s.p+(mat if mat in ('under', 'roof') else 'face'), tex, smooth=smooth, out=out)


def return_sheet(part, s, xs, side, base, corner=(), *, wedges=None):
    """Use the measured roof section at the join and the new silhouette
    at the face. The return follows a quarter ellipse between them. The
    paint changes course on the short straight extension behind the turn.
    side: ordered triples of front y, back-edge y, material below.
    base: ordered pairs x, y from centre to the outside cheek.
    wedges: (upper y, lower y) → distances from the join and rear paint.
    """
    rear = [(x, y) for x, y, _, _ in list(s.profile(0.))[::-1]]
    if side[0][0] < s.top_edge(s.edge):
        raise ValueError('side starts below brow')
    front = [(x, s.top_edge(x)) for x in xs]
    kr, rear_at = sample(rear)
    kf, front_at = sample(front)
    stations = [(front_at(k), rear_at(k), 'enamel' if s.old else 'silver')
                for k in sorted(set(kr+kf))]
    stations.pop()
    for x, h, y, colour in [(s.edge, *v) for v in side]+list(corner):
        inset = .019*max(0., (s.lo+.045-y)/.045)
        stations.append(((x, h), (s.hw-inset, y), colour))

    for hand in (-1, 1):
        prev = None
        for (x, y), (rx, ry), mat in stations:
            z = s.front(x, y)
            roll = .107 if s.old else .081
            ring = [(hand*rx, ry, s.join)]
            for j in range(7):
                a = (6-j)*math.pi/12
                q = math.sin(a)
                ring.append((hand*(x+q*(rx-x)), y+q*(ry-y), z-roll*(1-math.cos(a))))
            if prev:
                for i in range(len(ring)-1):
                    poly = [prev[i], ring[i], ring[i+1], prev[i+1]]
                    yy = .5*(prev[i][1]+ring[i][1])
                    normal = (hand*min(1., x), max(0., yy-3.33)*9., .1+i*.13)
                    # Partition the flat section. A second painted sheet
                    # only 1 mm forward can share depth with the first
                    # after quantization and projection into the game.
                    if i == 0 and wedges and (prev[0][1], ry) in wedges:
                        a, b, aft = wedges[prev[0][1], ry]
                        top = (*prev[0][:2], s.join+a)
                        bottom = (*ring[0][:2], s.join+b)
                        assert s.join < top[2] < prev[1][2] and s.join < bottom[2] < ring[1][2]
                        patch(part, s, aft, [prev[0], ring[0], bottom, top], normal, True)
                        poly = [top, bottom, ring[1], prev[1]]
                    patch(part, s, paint, poly, normal, True)
            prev, paint = ring, mat
        # Close the cheek and notch, following the step over the coupler.
        base_line = [(hand*x, y, s.front(x, y)) for x, y in base]
        ref = (0., s.lo, s.join)
        line = base_line+ring[-2::-1]
        for a, b in zip(line, line[1:]):
            patch(part, s, 'under', [a, b, ref], (0, -1, .12))


def window(skin, rim, depth=.014):
    # Laminate with outward-facing skins separated by the actual edge.
    # Backface culling shows one tint in either direction.
    # The two materials have independent position quantizers in the
    # shipped mesh. Set each pane 2 mm behind the lip and run it under
    # the rubber by 4 mm. A butt joint lets daylight through after packing.
    ax, ay, _ = zip(*rim)
    x0, y0 = (min(ax)+max(ax))*.5, (min(ay)+max(ay))*.5
    sx, sy = .008/(max(ax)-min(ax)), .008/(max(ay)-min(ay))
    glass = [(x+sx*(x-x0), y+sy*(y-y0), d-.002) for x, y, d in rim]
    edge = [(x, y, d-depth-.002) for x, y, d in rim]
    skin.link('grille', rim, edge, True)
    skin.link('seal', edge, [(x, y, d-.051) for x, y, d in edge], True)
    skin.cap('cab_glass', glass, smooth=True)
    skin.cap('cab_glass', [(x, y, d-depth) for x, y, d in glass], smooth=True, flip=True)


def text(skin, boxes, number, x0, y0, w, h):
    tris, (width, height) = T30.number_tris(boxes, number)
    for tri in tris:
        xyz = [skin.point(x0+x*w/width, y0+y*h/height, .0028) for x, y in tri]
        skin.part.face_uv(xyz, skin.p+'letter', [(0., 0.)]*3, smooth=False, out=(0, 0, 1))


def grab(skin, x, y, w, vertical=False):
    def pos(u, d):
        return (x, y+u, d) if vertical else (x+u, y, d)
    for k in (-1, 1):
        a, b, _ = pos(k*w*.5, 0.)
        skin.boss('chrome', a, b, .016, -.001, .007)
    path = [(u*w, d) for u, d in ((-.5, 0.), (-.5, .023), (-.45, .034),
                                    (.45, .034), (.5, .023), (.5, 0.))]
    skin.rail('chrome', [pos(u, d) for u, d in path], .0085, 7)


def wiper(skin, root, arm, blade, spacing=.042, stand=.033):
    """Parallel links, two pins at the motor, two at the yoke,
    bowed backing strip, squeegee, hinges. Coordinates before mirroring.
    """
    x, y = root
    a, b = arm
    u, v = blade
    length = math.hypot(u-a, v-b)
    da, db = (u-a)/length, (v-b)/length
    for i in (-1, 1):
        dx, dy = db*spacing*.5*i, -da*spacing*.5*i
        skin.boss('seal', x+dx, y+dy, .026, -.001, .018, 9)
        skin.boss('grille', x+dx, y+dy, .016, .017, stand+.008, 7)
        skin.part.beam(skin.p+'black', skin.point(x+dx, y+dy, stand),
                       skin.point(a+dx*.56, b+dy*.56, stand+.003), .013 if i > 0 else .009, .012)
    first, last = (2*a-u, 2*b-v), (u, v)
    for i, d, w in (('rubber', .004, .0085), ('black', .011, .010)):
        skin.part.beam(skin.p+i, skin.point(*first, d), skin.point(*last, d), w, .012)
    for h in (-1, 1):
        for off, rise, end, foot in ((0., .029, .35, .021), (.35, .021, .78, .011)):
            skin.part.beam(skin.p+'black',
                           skin.point(a+off*da*length*h, b+off*db*length*h, rise),
                           skin.point(a+end*da*length*h, b+end*db*length*h, foot), .009, .009)
        skin.boss('grille', a+db*h*.012, b-da*h*.012, .011, .021, stand+.009, n=6)


def lamps(skin, bounds, rim, edge, kind):
    """Reflector bowls and the independent illuminated surfaces.
    The red lens sits outboard and retains its dark grille when off.
    """
    shape = skin.shape
    old = shape.old
    r = .041 if old else (.017, .128, .017, .128)
    count = 5 if old else 6
    trim = 'chrome' if old else 'lampblack'
    skirt = .034 if old else .032
    hole = skin.moulding(bounds, r, (
        (edge, 0., 0.), ('seal', .005, .002), (trim, .009, .012), (trim, skirt, .012),
        ('seal', skirt+.007, .003), ('grille', skirt+.014, -.065)), rim, n=count, spans=(3, 1))
    skin.cap('saddle' if old else 'lampblack', hole)
    a, b, lo, hi = bounds
    if old:
        for x in (a+.018, b-.018):
            for y in (lo+.067, hi-.067):
                skin.boss('bowl', x, y, .009, .011, .018, n=7, r1=.006)
    x, y = shape.beam
    led = old and kind == 'tojo'
    if led:
        screen = (x-.071, x+.071, y-.059, y+.059)
        skin.moulding(screen, .019, (
            ('metal', 0., -.066), ('bowl', .002, -.029), ('silver', .005, -.033)), n=3, fill='head')
        for i in range(5):
            for j in range(3):
                a0, b0 = x+.024*(i-2), y+.032*(j-1)
                skin.boss('bowl', a0, b0, .012, -.034, -.021, 7)
                skin.boss('head', a0, b0, .009, -.022, -.019, 7)
    else:
        radius = .056 if old else .066
        n = 16
        prev = circle(x, y, radius, -.066, n)
        for colour, scale, depth in [('ink', 1., -.025), ('bowl', .89, -.021),
                                     ('bowl', .78, -.038), ('bowl', .52, -.056)]:
            line = circle(x, y, radius*scale, depth, n)
            skin.link(colour, prev, line, True)
            prev = line
        skin.cap('head', prev)
        skin.boss('head', x, y, .018, -.057, -.038, n=10, r1=.012)
    x, y = shape.tail
    w = .081 if old else .077
    h = .057 if old else .047
    lens = skin.moulding((x-w, x+w, y-h, y+h), .014, (
        ('grille', 0., -.066), ('seal', .002, -.037), ('dim', .009, -.038)), n=2)
    skin.cap('tail', lens)
    for j in (-2.5, -1.5, -.5, .5, 1.5, 2.5):
        z = x+j*.017
        skin.tile('dim', (z-.0015, z+.0015, y-h+.01, y+h-.01), -.035)
    for j in (-1.5, -.5, .5, 1.5):
        u = y+j*.019
        skin.tile('dim', (x-w+.01, x+w-.01, u-.0015, u+.0015), -.034)
    # Clear outer cover is recessed under the bezel.
    skin.cap('cab_glass', outline(bounds, r, .004, count, skirt+.005, (3, 1)), True)


def partition(back, field, trim, lip, opening, depth, posts):
    # A millimetre between superimposed quads can quantise to zero:
    # the grille shows through the lighter partition as a striped patch.
    # Cut through the sheet and gasket. Seat the panel inside the well.
    outer = rect(field, depth)
    back.link('door', outer, rect(field, .0))
    for key, bounds, lift in (('door', trim, 0.), ('desk', lip, .004),
                              ('grille', opening, .004), ('seal', opening, -.019)):
        inner = rect(bounds, depth+lift)
        back.link(key, outer, inner)
        outer = inner
    back.tile('wall', opening, depth-.019)
    for x in posts:
        back.slab('blind', (x, x+.024, opening[2]-.006, opening[3]+.006), depth, depth+.011)


def interior(part, s):
    """Bulkhead, passage, driving desk and equipment. The roller shades
    stop above the primary sight line. No occupants in the model.
    """
    z0 = s.crew[0]-.068
    z1 = s.front(0., 2.)
    wall = Skin(part, s, lambda x, y, d: (x, y, z0+d))
    # The straight floor, side linings and ceiling must end inside
    # the rolled cheek, even where the turn is shallow at the floor.
    # Follow the inset wall up to the brow and chamfer the last 6 cm.
    wall_x, wide_x = s.hw-.072, s.hw-.015
    post = s.front(wall_x, 3.34)-.039
    wall.tile('wall', (-wide_x, wide_x, s.sill, 3.34))
    # As viewed from outside: the driver and the solid wall behind
    # the seat are on the right (+x). The passage lines up with the
    # front hatch, central on the 30000 and on the left on the 50000.
    door_x = 0. if s.old else -.895
    door = Skin(part, s, lambda x, y, d: (x+door_x, y, z0+d))
    door.slab('grille', (-.389, .389, s.sill, 3.065), 0., .019)
    partition(door, (-.36, .36, s.sill, 3.033), (-.255, .255, 2.004, 2.873),
              (-.246, .246, 2.074, 2.865), (-.234, .234, 2.208, 2.825), .052, (-.172, .11))
    door.slab('seal', (-.239, .242, 2.677, 2.761), .062, .071)
    # The central pane visible through the e51 and b26 windscreens
    # covers about 100 px at 225 px/m. Scale its entire surround with it.
    fixed_x, width = (-.848, 1.) if s.old else (-.036, .74)
    fixed = Skin(part, s, lambda x, y, d: (fixed_x-width*x, y, z0+d), False)
    partition(fixed, (-.355, .355, 1.9, 3.064), (-.318, .307, 1.985, 2.894),
              (-.307, .305, 2.111, 2.889), (-.298, .294, 2.168, 2.801), .037, (-.278, -.074, .222))

    desk = Skin(part, s, lambda x, y, d: (x, y, z1+d))
    left = .443 if s.old else .147
    desk.slab('desk', (left, 1.28, 1.246, 1.984), -.59, -.17, True)
    desk.slab('wall', (left, 1.28, 1.98, 2.012), -.644, -.135, True)
    hood = 2.18 if s.old else 2.244
    desk.slab('dash', (left+.038, 1.16, 2.009, hood), -.567, -.326, True)
    desk.slab('grille', (left+.017, 1.193, hood-.004, hood+.022), -.604, -.296, True)
    desk.slab('dash', (.54, 1.018, hood+.021, hood+.062), -.534, -.324, True)
    desk.slab('seal', (.736, .804, 2.008, 2.043), -.637, -.578, True)
    # T handle and its pivot housing just behind the instrument hood.
    desk.rail('chrome', [(.77, 2.018, -.61), (.76, 2.142, -.691)], .014)
    part.cylinder(s.p+'rubber', (.76, 2.142, z1-.691), .019, .214, axis='x', segments=8)
    desk.slab('desk', (.548, .804, s.sill-.004, 1.445), -.942, -.708, True)
    desk.slab('seal', (.461, .891, 1.442, 1.549), -.966, -.673, True)
    desk.slab('seal', (.493, .853, 1.531, 2.06), -.956, -.874, True)
    if s.old:
        for x in (.65, .962):
            desk.slab('metal', (x-.013, x+.013, 2.027, 2.104), -.164, -.147, True)
        desk.slab('metal', (.641, .977, 2.093, 2.112), -.164, -.147, True)
        # The conductor's low cabinet leaves the central door clear.
        desk.slab('desk', (-1.28, -.464, 1.246, 1.977), -.472, -.17, True)
        desk.slab('wall', (-1.28, -.458, 1.973, 2.015), -.499, -.135, True)
        desk.slab('dash', (-.904, -.54, 2.011, 2.059), -.303, -.181, True)
        for y in (2.024, 2.041):
            desk.slab('door', (-.89, -.554, y, y+.009), -.185, -.174, True)
    for sign in (-1, 1):
        # Side lining and the inner frame around the crew's window.
        side = Skin(part, s, lambda a, b, d: (sign*(wall_x+d), b, a), sign > 0)
        a, b = s.crew
        side.tile('door', (z0, post, s.sill, 1.997))
        side.tile('wall', (z0, post, 2.812, 3.34))
        side.tile('door', (z0, a+.141, 1.997, 2.812))
        side.tile('door', (b-.141, post, 1.997, 2.812))
        for zz in (a+.141, b-.141):
            part.cylinder(s.p+'chrome', (sign*(s.hw-.105), 2.355, zz), .013, .93, axis='y', segments=6)
    for key, y, up in (('wall', 3.327, -1), ('desk', s.sill, 1)):
        back = s.front(s.edge, y)-(.107 if s.old else .081)-.015
        side = [(wide_x, y, z0), (wide_x, y, back), (wall_x, y, post)]
        lip = [(0., y, s.front(0., y)-.071)]
        turn = side+lip+[(-x, h, z) for x, h, z in reversed(side)]
        patch(part, s, key, turn, (0, up, 0))
