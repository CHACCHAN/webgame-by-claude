"""Stainless surrounds, slides and gangway fittings. Estimates from the strip scan in fitdata/e235.
The luminous panes remain the original side and door materials. Only their surrounds protrude.
"""
import math

import coupler_n1000 as CP


def moulding(part, side, x, z, width, low, high, r, rubber=False, steps=4):
    """Sweep the bright rolled edge and black lip together, from inside out. No coplanar trim."""
    def ring(d, dx):
        return [(side*(x+dx), y, zz) for zz, y in CP._rounded_rect(
            z-width/2-d, z+width/2+d, low-d, high+d, r+d, steps)]
    profile = ((-.002, -.003), (.001, .005), (.009, .006), (.014, -.003)) if rubber else (
        (-.004, -.003), (-.001, .005), (.005, .006), (.012, .012), (.023, .010), (.030, -.002))
    rows = [ring(d, dx) for d, dx in profile]
    for i, (a, b) in enumerate(zip(rows, rows[1:])):
        mat = 'e_bellows' if rubber or i < 2 else 'e_chrome' if i == 2 else 'e_sill'
        for j in range(len(a)):
            pts = [a[j-1], a[j], b[j], b[j-1]]
            part.face_uv(pts, mat, [(0,0)]*4, smooth=True, out=(side, 0, 0))


def upright(part, side, x, z, low, high):
    part.box('e_dark', *sorted((side*(x-.002), side*(x+.013))), low, high, z-.015, z+.015)
    part.box('e_frame', *sorted((side*(x+.01), side*(x+.016))), low, high, z+.006, z+.013)


def threshold(part, side, sx, z, half, y, crew=False):
    """The pressed kick plate has its own turned edge. Two runners and a centre stop sit inside it."""
    plate = CP._Piece(angle=26)
    x = sx(y)
    section = [(side*a, b) for a,b in ((sx(y-.105)-.004, y-.105), (sx(y-.105)+.010, y-.105),
                                         (x+.011, y-.004), (x+.008, y+.001), (x-.039, y+.001),
                                         (x-.039, y-.009), (x-.008, y-.009))]
    plate.prism('e_sill', 'z', section, z-half, z+half)
    for dx in (-.021, -.006):
        plate.box('e_chrome', *sorted((side*(x+dx), side*(x+dx+.005))), y, y+.007, z-half+.044, z+half-.044)
    if not crew:
        plate.box('e_sill', *sorted((side*(x-.038), side*x)), y, y+.023, z-.073, z+.073, ch=.002)
    CP._emit(part, plate)


def leaves(z, hw, inset):
    # Dark 12 mm seals at the jambs, raised 22 mm meeting stile.
    # Join them edge to edge so there is no emissive underlay even
    # at oblique angles. Keep the texture UV domain on each leaf.
    points = [(-hw, .006), (-hw+.012, 0), (-.011, 0), (-.008, .007),
              (.008, .007), (.011, 0), (hw-.012, 0), (hw, .006)]
    for i, ((u,a),(v,b)) in enumerate(zip(points,points[1:])):
        yield z+u, inset-a, z+v, inset-b, 'e_bay' if i in (1,5) else 'e_bellows'


def doorway(part, side, sx, z, hw, y0, y1, inset):
    threshold(part, side, sx, z, hw+.043, y0)
    for end in (-1, 1):
        moulding(part, side, sx(2.)-inset, z+end*hw/2, .39, 1.94, 2.85, .04, True, steps=2)
        # Curved return between the jamb and lintel, extending into the original rectangular recess.
        zc = z+end*(hw-.132)
        cy = y1-.132
        curve = [(cy+.132*math.sin(i*math.pi/10), zc+end*.132*math.cos(i*math.pi/10)) for i in range(6)]
        corner = CP._Piece(angle=32)
        corner.prism('e_sill', 'x', curve+[(y1, z+end*hw)], *sorted((side*(sx(y1)-inset+.003), side*(sx(y1)+.005))))
        CP._emit(part, corner)
        # Recessed emergency release on the door leaf. Only the leaf on the viewer's left carries it.
        if end == side:
            x = side*(sx(1.315)-inset)
            part.box('e_frame', *sorted((x-side*.013, x+side*.010)), 1.274, 1.362, z+end*.076-.013, z+end*.076+.013,
                     bevel=.008, segments=1)
    part.box('e_sill', *sorted((side*(sx(y1)-.001), side*(sx(y1)+.006))), y1-.004, y1+.037, z-hw-.044, z+hw+.044)


def crew(part, side, sx, door, window, cab):
    za, zb, y0, y1 = door
    x, z = sx(2.), (za+zb)*.5
    threshold(part, side, sx, z, (zb-za)*.5+.045, y0, True)
    for w, r, dark in ((window, .033, False), (cab, .096, True)):
        a, b, low, high = w
        moulding(part, side, x, (a+b)*.5, b-a, low, high, r, dark)
        if dark:
            upright(part, side, x, a+(b-a)*(.47 if side < 0 else .53), low, high)
            # The opening pane slides over the fixed pane, the second frame
            # showing as a line of rubber inside the aft radii.
            left = a+.043 if side > 0 else a+.47*(b-a)
            right = b-.47*(b-a) if side > 0 else b-.043
            moulding(part, side, x+.003, (left+right)*.5, right-left,
                     low+.023, high-.024, .089, True)
    pc = CP._Piece(angle=40)
    for dz in (za+.011, zb-.011):
        jamb = [(side*(sx(h)+.016), h) for h in (y0, 1.30, 1.52, 1.75, y1)]
        jamb += [(side*(x-.003), y1), (side*(sx(y0)-.011), y0)]
        pc.prism('e_sill', 'z', jamb, dz-.034, dz+.034)
    pc.box('e_sill', *sorted((side*(x-.002), side*(x+.022))), y1-.006, y1+.032, za-.048, zb+.048)
    for dz in (za+.026, zb-.026):
        # Each rail has a return into the tucked-in sheet and a washer at both feet.
        path = [(side*(sx(1.31)+.011),1.31,dz),(side*(sx(1.31)+.034),1.31,dz),
                (side*(sx(1.31)+.042),1.322,dz),(side*(x+.041),1.77,dz),
                (side*(x+.041),2.496,dz),(side*(x+.030),2.51,dz),(side*x,2.51,dz)]
        pc.tube('e_chrome', path, .0115, n=9)
        for h in (1.31, 2.51):
            pc.cyl('e_sill', (side*(sx(h)-.006),h,dz), (side*(sx(h)+.022),h,dz), .019, n=10)
    # Handle, lock, kick ventilator and two suspended steps with folded return legs.
    hand = za+.097 if side > 0 else zb-.097
    pc.box('e_frame', *sorted((side*(x-.002), side*(x+.008))), 1.784, 1.932, hand-.021, hand+.021, ch=.005)
    pc.cyl('e_chrome', (side*x,1.89,hand), (side*(x+.041),1.89,hand), .019, n=10)
    pc.cyl('e_chrome', (side*(x+.038),1.89,hand), (side*(x+.038),1.89,hand+side*.098), .011, n=8)
    pc.cyl('e_sill', (side*x,1.807,hand), (side*(x+.013),1.807,hand), .011, n=10)
    for h, r in ((1.417, .022), (1.864, .012)):
        pc.cyl('e_sill', (side*(sx(h)-.009),h,hand), (side*(sx(h)+.013),h,hand), r, n=10)
        pc.cyl('e_dark', (side*(sx(h)+.012),h,hand), (side*(sx(h)+.015),h,hand), r*.38, n=8)
    for h in (1.19, 1.24, 1.29):
        pc.box('e_sill', *sorted((side*(sx(h)-.006), side*(sx(h)+.012))), h, h+.012, z-.124, z+.124)
    for dz in (z-.122, z+.122):
        pc.beam('e_sill', (side*(sx(1.19)+.004), 1.19, dz), (side*(sx(1.3)+.004), 1.3, dz), .015, .012)
    for h in (.803, .474):
        pc.box('e_frame', *sorted((side*(x-.185), side*(x-.044))), h, h+.018, z-.168, z+.168)
        pc.box('e_sill', *sorted((side*(x-.052), side*(x-.042))), h, h+.013, z-.166, z+.166)
    for dz in (-.158, .158):
        pc.box('e_frame', *sorted((side*(x-.061), side*(x-.047))), .475, 1.037, z+dz-.012, z+dz+.012)
    CP._emit(part, pc)


def gangway(part, end, direction):
    """Half of the flexible gangway, its end plates and the two short outer guards.
    Keep the rubber centre to centre, but stop the two outer barriers short of the mid-plane.
    """
    def station(d):
        return end+direction*d

    z0, z1 = sorted([end, station(.017)])
    part.box('e_frame', -.623, .623, 1.095, 3.147, z0, z1)
    last = None
    for i in range(17):
        d = .016+.234*i/16
        depth = (.0, .021, .033, .021)[i % 4]
        # Slight droop on the horizontal folds and a narrow stitched return across the top.
        w = .548+depth
        contour = CP._rounded_rect(-w, w, 1.144-depth, 3.094+depth, .072+depth, 3)
        row = [(x, y, station(d)) for x,y in contour]
        row.append((0., row[-1][1]-.018, station(d)))
        row.insert(8, (0., row[7][1]-.018, station(d)))
        if last:
            for j in range(len(row)):
                pts = [last[j-1], last[j], row[j], row[j-1]]
                x, y = ((last[j-1][k]+last[j][k])*.5 for k in (0, 1))
                part.face_uv(pts, 'e_bellows', [(0,0)]*4, out=(x,y-2.12,0))
        last = row
    part.box('e_dark', -.558, .558, 1.115, 3.105, *sorted((station(.239), station(.25))))
    for side in (-1, 1):
        def across(a, b):
            return sorted((a*side, b*side))

        part.box('e_sill', *across(1.393, 1.441), 1.059, 3.288, *sorted((station(-.017), station(.012))))
        # A mildly curved shield. The open side is rolled in, with a dark rubber return.
        post = CP._Piece(angle=24)
        profile = [(1.406, .006), (1.433, .008), (1.436, .077), (1.429, .139),
                   (1.413, .18), (1.40, .184), (1.407, .133), (1.416, .075)]
        post.prism('e_end', 'y', [(side*x, station(d)) for x,d in profile], 1.40, 2.487)
        post.cyl('e_bellows', (side*1.403,1.397,station(.184)), (side*1.403,2.491,station(.184)), .009, n=8)
        for y in (1.456, 2.426):
            post.box('e_frame', *across(1.222, 1.420), y-.021, y+.021, *sorted((station(-.002), station(.063))))
        CP._emit(part, post)
