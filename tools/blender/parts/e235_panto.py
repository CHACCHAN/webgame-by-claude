"""PS33H on the MoHa E235. Dimensions and uncertainty: fitdata/e235/gear.

u increases towards the car centre, with zero at the lower shaft.
The two tubular frames nest side by side on an offset knee pin.
In service only the 5.00 m setting is exported. Other settings are a
construction check. The auxiliary linkage is inferred from g03/g05.
"""
import math

import roof_n1000 as R

FRAME, BRIGHT = R.METAL, R.AC
PORCELAIN, CARBON = R.INSUL, R.DARK
SHAFT = 3.7759
LOWER = 1.2351
UPPER = 1.4925
HEAD = .1125
FOLDED = 3.950
WORK = 5.000
PITCH = .2416


def pivots(height):
    """Circle intersection on the car-end side. The shoe moves ~9 mm
    longitudinally from the inferred stowage stop to its working line."""
    if not FOLDED <= height <= 5.65:
        raise ValueError(height)
    dx = .25865 + .00885 * min(1., (height-FOLDED)/.70)
    dy = height - HEAD - SHAFT
    d = math.hypot(dx, dy)
    along = .5*(d*d + LOWER**2 - UPPER**2)/d
    rise = math.sqrt(LOWER**2-along**2)
    return (dx*along-dy*rise)/d, SHAFT+(dy*along+dx*rise)/d, dx, height-HEAD


def pantograph(part, zc, knee=-1, height=WORK, groups=None):
    """Append the complete assembly to a train_kit.Part in car coordinates."""
    # The photo looks across the train with the car centre to the
    # right. For this -z end, the near side of g05 is the -x side.
    # Build using positive offsets towards the viewer, then orient only
    # this assembly without disturbing the roof already in this Part.
    if knee not in (-1, 1):
        raise ValueError(knee)
    mm = R._Mesh(part)
    v0, f0 = len(mm.bm.verts), len(mm.bm.faces)
    ku, ky, hu, hy = pivots(height)

    def group(name):
        if groups is not None:
            groups[name] = len(mm.bm.faces)

    def z(u):
        return zc-knee*u

    def plate(mat, x, y, u, w, h, d):
        R.box(mm, mat, x-w/2, x+w/2, y-h/2, y+h/2, z(u)-d/2, z(u)+d/2)

    def pin(mat, x0, x1, y, u, r, seg=10):
        R.cyl(mm, mat, (x0, y, z(u)), (x1, y, z(u)), r, seg=seg)

    def rod(mat, x, y, u, y1, u1, r, seg=8):
        R.cyl(mm, mat, (x, y, z(u)), (x, y1, z(u1)), r, seg=seg, caps=(False, False))

    group('plinths')
    for side in (-1, 1):
        x = .85*side
        # Shoe rail on the roof, two four-stud sockets per side.
        plate(FRAME, x, 3.593, -.015, .318, .056, 2.180)
        for u in (-.6526, .6326):
            plate(BRIGHT, x, 3.630, u, .182, .018, .257)
            for sx in (-1, 1):
                for su in (-1, 1):
                    R.cyl(mm, FRAME, (x+sx*.067, 3.638, z(u+su*.091)),
                          (x+sx*.067, 3.666, z(u+su*.091)), .016, seg=6, caps=(False, True))
            R.lathe(mm, FRAME, (x, 3.638, z(u)), (0, 1, 0),
                    [(.042, 0), (.040, .023), (.055, .025), (.055, .036),
                     (.033, .043), (.033, .062), (.054, .066), (.054, .077),
                     (.033, .083), (.033, .130)], seg=10, cap0=False,
                    mats=[FRAME]+[PORCELAIN]*7+[FRAME])

    group('frame')
    for u in (-.6526, .6326):
        if u < 0:
            # A shallow yoke under the folding pull rod. Its lowest point
            # is above the centre line ribs, even at the two inside bends.
            plate(FRAME, 0, 3.659, u, .510, .026, .062)
            for side in (-1, 1):
                plate(FRAME, side*.602, 3.739, u, .53, .031, .062)
                R.beam(mm, FRAME, (side*.242,3.658,z(u)), (side*.351,3.742,z(u)), .062, .027)
        else:
            plate(FRAME, 0, 3.739, u, 1.734, .031, .062)
        for side in (-1, 1):
            x = side*.85
            R.cyl(mm, CARBON, (x, 3.763, z(u)), (x, 3.798, z(u)), .024, seg=6, caps=(False, True))
            R.beam(mm, FRAME, (x, 3.748, z(u)), (side*.284, 3.725, z(.48*u)), .043, .021)
    for side in (-1, 1):
        x = side*.284
        plate(FRAME, x, 3.712, -.085, .046, .050, 1.45)
        plate(FRAME, x, 3.744, 0, .062, .062, .098)
        pin(FRAME, x-.036, x+.036, SHAFT, 0, .039)
    plate(FRAME, 0, 3.692, .320, .54, .027, .486)
    # Diaphragm cover, return stop and the two insulated jumper leads.
    plate(FRAME, .383, 3.702, -.939, .252, .029, .295)
    R.lathe(mm, BRIGHT, (.383, 3.710, z(-.939)), (0, 1, 0),
            [(.127, 0), (.129, .043), (.116, .195), (.108, .202), (0, .202)], seg=16, cap0=False)
    plate(FRAME, -.212, 3.738, -.184, .085, .054, .120)
    R.beam(mm, R.TIP, (-.212, 3.764, z(-.223)), (-.212, 3.833, z(-.172)), .047, .016)
    R.beam(mm, FRAME, (-.212, 3.833, z(-.172)), (-.212, 3.775, z(-.114)), .047, .016)
    plate(CARBON, 0, 3.721, .446, .164, .028, .132)
    for u in (.407, .45, .493):
        plate(FRAME, 0, 3.743, u, .086, .018, .021)

    group('feeds')
    for side in (-1, 1):
        # Keep the bare copper links well clear of the folding head.
        x = side*1.168
        y = R.roof_profile_y(x)+.041
        for a,b in ((-2.484, -1.58), (-1.58, -.94), (-.94, -.57)):
            R.cyl(mm, FRAME, (x,y,z(a)), (x,y,z(b)), .022, seg=8, caps=(False,False))
            plate(BRIGHT, x, y-.029, a+.021, .078, .065, .032)
        R.disc(mm, CARBON, (x,y,z(-2.484)), (0,0,knee), .022, seg=8)
        R.tube(mm, CARBON, [(x,y,z(-.59)), (x,y+.020,z(-.46)), (side*1.143,3.713,z(-.36)),
                           (side*.943,3.783,z(-.41)), (side*.85,3.766,z(-.65))], .014, seg=7)
    R.tube(mm, FRAME, [(1.168,R.roof_profile_y(1.168)+.04,z(-1.45)), (1.04,3.641,z(-1.51)),
                       (.465,3.669,z(-1.52)), (.383,3.689,z(-1.45)), (.383,3.734,z(-1.044))],
           .010, seg=6)
    plate(BRIGHT, .465, 3.643, -1.519, .041, .076, .061)

    group('shaft')
    pin(FRAME, -.362, .362, SHAFT, 0, .031)
    pin(BRIGHT, .009, .098, SHAFT, 0, .047)
    pin(FRAME, .129, .191, SHAFT, 0, .042)
    for side in (-1,1):
        pin(FRAME, side*.351, side*.367, SHAFT, 0, .036, seg=6)

    group('lower')
    rod(FRAME, .052, SHAFT, 0, ky, ku, .0255, 12)
    rod(BRIGHT, .052, SHAFT, 0, SHAFT+.15*(ky-SHAFT), .15*ku, .031, 10)

    group('knee')
    pin(FRAME, -.125, .178, ky, ku, .032)
    pin(BRIGHT, .004, .096, ky, ku, .041)
    pin(BRIGHT, -.092, -.014, ky, ku, .038)
    for side in (-1, 1):
        x = .190 if side == 1 else -.134
        pin(FRAME, x, x+.016*side, ky, ku, .021, seg=6)
    pin(BRIGHT, .165, .199, ky, ku, .029)

    group('upper')
    rod(BRIGHT, -.052, ky, ku, hy, hu, .0195, 12)
    rod(FRAME, -.052, ky, ku, ky+.068*(hy-ky), ku+.068*(hu-ku), .024, 10)

    group('knee cranks')
    # The two lower pivots sit on the near side of the knee. They stay
    # displaced by the same vector from their matching ends at the frame
    # and head, which keeps each tie-rod at its original length.
    for x, offset, drop in ((.180, -.093, .083), (.225, .054, .009)):
        R.beam(mm, FRAME, (x,ky,z(ku)), (x,ky-drop,z(ku+offset)), .021, .021)
        pin(FRAME, x-.016, x+.016, ky-drop, ku+offset, .018)
    pin(FRAME, .175, .238, ky, ku, .022)
    pin(FRAME, .164, .203, SHAFT-.083, -.093, .018)
    R.beam(mm, FRAME, (.18,SHAFT,z(0)), (.18,SHAFT-.083,z(-.093)), .021, .023)

    group('drawbar')
    rod(FRAME, .180, SHAFT-.083, -.093, ky-.083, ku-.093, .0095)
    group('balance')
    rod(BRIGHT, .225, ky-.009, ku+.054, hy-.009, hu+.054, .007)

    group('carrier')
    pin(FRAME, -.414, .414, hy, hu, .024)
    pin(BRIGHT, -.103, .002, hy, hu, .035)
    R.beam(mm, FRAME, (.225,hy,z(hu)), (.225,hy-.009,z(hu+.054)), .018, .019)
    pin(FRAME, .204, .246, hy-.009, hu+.054, .016)
    for x in (-.394,.394):
        pin(BRIGHT, x-.018, x+.018, hy, hu, .031)
        plate(FRAME, x, hy+.009, hu, .049, .024, .30)
        for s in (-1,1):
            plate(FRAME, x, hy+.032, hu+s*.5*PITCH, .061, .039, .080)
            plate(CARBON, x, hy+.052, hu+s*.5*PITCH, .078, .013, .072)

    group('shoes')
    for s in (-1,1):
        u = hu+.5*s*PITCH
        plate(FRAME, 0, height-.048, u, 1.456, .020, .080)
        # Side rails, spring boxes and a narrow dark carbon running face.
        for i in (-1,1):
            plate(BRIGHT, 0, height-.034, u+i*.034, 1.370, .027, .012)
            plate(FRAME, i*.612, height-.036, u, .185, .036, .054)
            plate(FRAME, i*.729, height-.050, u, .099, .033, .074)
        plate(CARBON, 0, height-.016, u, 1.072, .032, .046)
        for i in (-1,1):
            # The end pieces curl down before the horns start.
            R.tube(mm, BRIGHT, [(i*x,height-y,z(u)) for x,y in
                ((.533,.019),(.69,.020),(.746,.024),(.780,.042),(.802,.080))],
                .016, seg=8, scale=(1.4,1), n0=(0,0,1))
    group('horns')
    for side in (-1, 1):
        for s in (-1,1):
            u = hu+s*.5*PITCH
            R.tube(mm, FRAME, [(side*x,height-y,z(u)) for x,y in
                ((.738,.042),(.806,.052),(.896,.069),(.954,.091),(.992,.132),
                 (1.023,.205),(1.073,.338))], .0115, seg=7)
    if knee < 0:
        for v in list(mm.bm.verts)[v0:]:
            v.co.x = -v.co.x
        for face in list(mm.bm.faces)[f0:]:
            face.normal_flip()
    return mm.tris
