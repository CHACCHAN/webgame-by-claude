"""E233 fittings on the outer sheet, door leaves and gangway.
See fitdata/e233/side.py for the stations. Profiles, fasteners, wire
routes and recess depths are estimates. Local axes are those of train_kit.
"""
import math

from coupler_n1000 import _Piece, _emit
from tobu30000_body import _rr_outline


def rim(part, side, rect, radius, outer, depth, steps=3, corners=True):
    """Roll the polished return down to the gasket. Cover the four square
    corners of the underlying rectangular aperture with the surrounding sheet.
    For a door window the trim sits entirely on the recessed door leaf.
    """
    a, b, lo, hi = rect
    face = (side, 0, 0)

    def loop(inset, lift):
        return [(side * (outer + lift), y, z) for z, y in
                _rr_outline(a+inset, b-inset, lo+inset, hi-inset, radius-inset, seg=steps)]

    prev = loop(0, 0)
    if corners:
        for j, (z, y) in enumerate(((b, hi), (a, hi), (a, lo), (b, lo))):
            for i in range(j*(steps+1), j*(steps+1)+steps):
                part.face_uv([(side * outer, y, z), prev[i], prev[i+1]], 'e3_steel',
                             [(0, 0)]*3, smooth=False, out=face)
        profile = [(.005, .004, 'e3_sill'), (.010, .003, 'e3_chrome'),
                   (.014, -.006, 'e3_jamb'), (.025, -depth+.001, 'e3_black')]
    else:
        profile = [(.006, .0045, 'e3_sill'), (.015, .001, 'e3_black')]
    for width, lift, mat in profile:
        row = loop(width, lift)
        for j in range(len(row)):
            part.face_uv([prev[j-1], prev[j], row[j], row[j-1]], mat, [(0, 0)]*4,
                         smooth=mat != 'e3_chrome', out=face)
        prev = row


def leaves(part, side, a, b, rows, side_x, depth, uv):
    """Join two leaves, their 16 mm centre lip and both 12 mm pocket
    seals along the folds. No saloon-lit texture behind the rubbers.
    """
    c = (a+b)/2
    section = [(a,.006), (a+.012,0), (c-.008,0), (c-.005,.007),
               (c+.005,.007), (c+.008,0), (b-.012,0), (b,.006)]
    prev = None
    for y in rows:
        row = [(side*(side_x(y)-depth+h),y,z) for z,h in section]
        if prev:
            for i in range(7):
                pts = [prev[i],row[i],row[i+1],prev[i+1]]
                if i in (1,5):
                    part.face_uv(pts,'e3_side',[uv(p[2],p[1]) for p in pts],out=(side,0,0))
                else:
                    part.face_uv(pts,'e3_black',[(0,0)]*4,smooth=False,out=(side,0,0))
        prev = row


def _liner(part, side, x, bounds, hole, mat):
    a,b,low,high = bounds
    u,v,s,t = hole
    assert a < u < v < b and low < s < t < high
    for z0,z1,y0,y1 in ((a,b,low,s),(a,u,s,t),(v,b,s,t),(a,b,t,high)):
        part.face_uv([(x,y,z) for z,y in ((z0,y0),(z1,y0),(z1,y1),(z0,y1))],
                     mat,[(0,0)]*4,smooth=False,out=(side,0,0))


def crew_sheet(part, side, a, b, face, high):
    _liner(part,side,side*face,(a,b,1.853,high),(a+.108,b-.108,2.055,2.89),'e3_steel')


def _pane(part, side, rect, radius, face, depth, rear):
    """Separate sealed side lights. The 9 mm pane sits 3 mm behind
    the black rolled edge. Close the tunnel down to the lining.
    """
    a,b,lo,hi = rect
    cz,cy = (a+b)/2, (lo+hi)/2

    def ring(inset, x):
        return [(side*x,y,z) for z,y in
                _rr_outline(a+inset,b-inset,lo+inset,hi-inset,radius-inset,seg=3)]

    def emit(pts,mat,out):
        part.face_uv(pts,mat,[(0,0)]*len(pts),out=out,smooth=False)

    front = ring(.021,face-depth-.002)
    back = ring(.021,face-depth-.011)
    emit(front,'e3_cab_glass',(side,0,0))
    emit(back,'e3_cab_glass',(-side,0,0))
    lip = ring(.025,face-depth+.001)
    lining = ring(.025,rear)
    for i,p in enumerate(lip):
        out = (0,p[1]-cy,p[2]-cz)
        emit([front[i-1],front[i],back[i],back[i-1]],'e3_cab_glass',out)
        emit([lip[i-1],lip[i],lining[i],lining[i-1]],'e3_frame',(0,-out[1],-out[2]))
    # Inner return to the rectangular opening in the cab lining.
    prev = ring(0,rear)
    for j,(z,y) in enumerate(((b,hi),(a,hi),(a,lo),(b,lo))):
        for i in range(j*4,j*4+3):
            emit([(side*rear,y,z),prev[i],prev[i+1]],'e3_frame',(-side,0,0))
    for i in range(len(prev)):
        emit([prev[i-1],prev[i],lining[i],lining[i-1]],'e3_frame',(-side,0,0))


def cab_side(part,side,hw,crew,cab):
    a,b,low,high = crew
    door = (a+.108,b-.108,2.055,2.89)
    for bounds,rect,rad,x,d in (
            ((7.182,8.490,1.68,3.18),door,.04,hw-.019,.013),
            ((8.490,9.301,1.68,3.18),cab,.095,hw,.016)):
        rim(part,side,rect,rad,x,d)
        _pane(part,side,rect,rad,x,d,1.418)
        _liner(part,-side,side*1.418,bounds,rect,'e3_frame')
    for z in (a,b):
        part.box('e3_under',*sorted((side*1.411,side*1.419)),1.68,high,z-.012,z+.012)
    part.box('e3_frame',*sorted((side*1.362,side*1.418)),1.21,1.681,7.182,9.297)
    part.box('e3_sill',*sorted((side*1.395,side*1.419)),2.025,2.055,a+.085,b-.085)


def apertures(part, side, doors, windows, side_x, sill, width, depth, top, win, recess, crew, cab):
    def box(mat, t0, t1, y0, y1, z0, z1, bevel=0):
        part.box('e3_'+mat, *sorted((side*t0, side*t1)), y0, y1, z0, z1, bevel=bevel, segments=1)

    def stile(edge, low, hi, width, thickness, mat, setback):
        # Continuous pressed U piece with the hidden back bonded to
        # the door. Skip the two ends between every pair of stations.
        a, b = edge-width/2, edge+width/2
        prev = None
        for y in (low, 1.25, 1.42, 1.54, 1.68, hi):
            x = side*(side_x(y)-setback+thickness/2)
            back = x-side*thickness
            row = [(back, y, a), (x, y, a), (x, y, b), (back, y, b)]
            if prev:
                for i, out in enumerate(((0, 0, -1), (side, 0, 0), (0, 0, 1))):
                    part.face_uv([prev[i], prev[i+1], row[i+1], row[i]], mat, [(0, 0)]*4, out=out)
            else:
                part.face_uv(row, mat, [(0, 0)]*4, out=(0, -1, 0))
            prev = row
        part.face_uv(prev, mat, [(0, 0)]*4, out=(0, 1, 0))

    def sill_section(a, b, base):
        # Two longitudinal stampings. The bright lip has two folded
        # corners in section, the darker mounting flange is straight.
        x = side_x(base)
        box('jamb', x-.047, x+.008, base-.067, base-.003, a-.014, b+.014)
        span = ((-.029, -.020), (.019, -.020), (.022, -.017),
                (.022, .003), (.019, .006), (-.029, .006))
        left, right = [[(side*(x+dx), base+dy, z) for dx, dy in span] for z in (a-.006, b+.006)]
        for i, out in enumerate(((0, -1, 0), (side, -1, 0), (side, 0, 0),
                                 (side, 1, 0), (0, 1, 0))):
            part.face_uv([left[i], left[i+1], right[i+1], right[i]], 'e3_sill', [(0, 0)]*4,
                         smooth=False, out=out)
        for cap, sign in ((left, -1), (right, 1)):
            part.face_uv(cap, 'e3_sill', [(0, 0)]*6, smooth=False, out=(0, 0, sign))

    hw = side_x(2.0)
    for a, b in windows:
        rim(part, side, (a, b, *win), .108, hw, recess)
        if b-a > 1.5:
            # The opening sash is narrower than the fixed pane.
            z = (a+b)/2 + side*.323
            box('frame', hw-recess-.003, hw-.006, win[0]+.017, win[1]-.017, z-.017, z+.017)
            box('sill', hw-.007, hw-.003, win[0]+.019, win[1]-.019, z-.016, z-.011)
            box('black', hw-recess-.003, hw-.008, win[0]+.029, win[0]+.056, z-.081, z+.081)
    for z in doors:
        a, b = z - width/2, z + width/2
        for centre in (z-width/4, z+width/4):
            rim(part, side, (centre-.19, centre+.19, 1.98, 2.86), .048,
                hw-depth, 0, steps=2, corners=False)
        x = side_x(sill)
        sill_section(a, b, sill)
        for offset in (.002, .013):
            t = side*(x+offset)
            row = [(t, sill+.008), (t+side*.004, sill+.008), (t+side*.004, sill+.004)]
            for i, out in enumerate(((0, 1, 0), (side, 0, 0))):
                part.face_uv([(*row[i], a+.011), (*row[i+1], a+.011),
                              (*row[i+1], b-.011), (*row[i], b-.011)], 'e3_frame',
                             [(0, 0)]*4, smooth=False, out=out)
        for edge in (a, b):
            stile(edge, sill+.005, top-.012, .008, .006, 'e3_chrome', 0)
    if not crew:
        return
    a, b, low, high = crew
    cab_side(part,side,hw,crew,cab)
    # The grip is near the rear edge on both sides. The
    # horizontal bar turns down into the mounting pads at both ends.
    grip = (a+b)/2 - .146
    for edge in (a, b):
        stile(edge, low, high, .028, .018, 'e3_frame', .007)
        stile(edge, low, high, .010, .006, 'e3_sill', -.003)
    box('steel', hw-.024, hw-.002, 2.03, 2.056, a+.084, b-.084, .002)
    for dz in (-.079, .079):
        part.cylinder('e3_chrome', (side*hw, 1.83, grip+dz), .016, .050, axis='x', segments=10)
    box('chrome', hw+.018, hw+.040, 1.818, 1.842, grip-.096, grip+.096, .006)
    part.cylinder('e3_chrome', (side*(hw-.016), 1.965, (a+b)/2), .021, .013, segments=12)
    part.cylinder('e3_black', (side*(hw-.010), 1.965, (a+b)/2), .010, .004, segments=8)
    x = side_x(low)
    box('sill', x-.03, x+.042, low-.026, low+.007, a-.039, b+.039, .004)
    for y in (1.192, 1.228, 1.264):
        x = side_x(y) - .019
        box('frame', x-.005, x+.014, y-.012, y+.012, a+.19, b-.19)
        box('sill', x+.012, x+.021, y+.006, y+.015, a+.19, b-.19)


def end_fittings(part, end, sign):
    """Rounded finger guards outboard of the continuous folded gangway."""
    def box(mat, x0, x1, y0, y1, z0, z1, bevel=0):
        start, stop = sorted((end+sign*z0, end+sign*z1))
        part.box(mat, *sorted((x0, x1)), y0, y1, start, stop, bevel=bevel, segments=1)

    for side in (-1, 1):
        box('e3_frame', side*1.228, side*1.363, 1.27, 2.99, -.009, .041)
        for a, b in ((1.28, 1.80), (2.38, 2.97)):
            box('e3_bellows', side*1.282, side*1.352, a, b, .025, .221, .022)
            box('e3_black', side*1.286, side*1.348, a+.018, b-.018, .202, .24, .012)
        for height in (1.34, 1.725, 2.45, 2.91):
            box('e3_steel', side*1.228, side*1.305, height-.017, height+.017, .027, .077)
        box('e3_frame', side*.57, side*.637, 1.106, 3.097, .005, .049)
        box('e3_steel', side*.57, side*.587, 1.106, 3.097, .04, .06)
    box('e3_sill', -.58, .58, 1.123, 1.147, 0, .229)


def leads(part, middle):
    """Add one set to each joint, alongside the existing MR and BP hoses."""
    bundle = _Piece(angle=48)
    for s in (-1, 1):
        for i in range(3):
            x = s*(.90 + i*.087)
            sag = .358 + .060*i
            pts = [(x+s*.042*math.sin(math.pi*t/10), .86-sag*math.sin(math.pi*t/10),
                    middle-.377*math.cos(math.pi*t/10)) for t in range(11)]
            bundle.tube('e3_under', pts, .020, n=6, cap=False)
            for z in (middle-.375, middle+.375):
                part.box('e3_frame', x-.041, x+.041, .84, 1.0, z-.052, z+.052)
                part.cylinder('e3_steel', (x, .853, z), .033, .051, 'y', 6, cap=False)
    _emit(part, bundle)
