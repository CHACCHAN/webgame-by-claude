"""Common load path and wheelsets for the E233 and E235 families.

Geometry in metres in the local frame of one bogie. The visible castings,
brackets, caps, pickups and cabling remain specific to the bogie. See the
gear measurements in both fitdata folders. Brake and drive details hidden
behind the frames are representative, not surveyed internal dimensions.
"""
import math

from train_kit import B
import bogie_th2100 as BG

_slab, _revolve, _box, _tube, _hull, _arc = BG._slab, BG._revolve, BG._box, BG._tube, BG._hull, BG._arc

AXLE_Z = 1.05        # half the 2.1 m wheelbase
AXLE_Y = 0.43        # wheel radius 0.43
JX = 0.93            # axle box / side beam centre line
FW = 0.17            # side beam width
SEGS_WHEEL = 40


def _cross_beams(acc):
    """the two transverse pipes joining the side beams, the traction centre between them"""
    for zb in (-0.255, 0.255):
        acc.put(_tube((-JX, 0.565, zb), (JX, 0.565, zb), 0.10, segs=12, caps=False), 'frame', sharp=50)
    acc.put(_box(-0.30, 0.30, 0.50, 0.66, -0.17, 0.17), 'frame', sharp=40)
    acc.put(_box(-0.10, 0.10, 0.66, 0.98, -0.10, 0.10), 'dark', sharp=40)          # centre pin from the body
    # traction link (single link) from the pin to the cross beam
    acc.put(_box(0.12, 0.20, 0.53, 0.58, -0.20, 0.20), 'dark', sharp=40)


def _coil(za):
    """Just the exposed windings between the axle box and spring housing.

    Reserve a short bearing arc at both ends, with a constant active
    pitch. Clamping a tall helix to this 44 mm slot crashed its turns.
    """
    import bmesh
    bm = bmesh.new()
    wire = .0086
    rows = []
    for i in range(17):
        az = 2*math.pi*(1.25*i/16-.125)
        y = .556+wire+(.044-2*wire)*min(1.,max(0.,(i-2)/12))
        ring = []
        for j in range(6):
            phase = math.pi*(.5+j/3)
            radius = .085+wire*math.cos(phase)
            ring.append(bm.verts.new(B(JX+radius*math.cos(az), y+wire*math.sin(phase), za+radius*math.sin(az))))
        if rows:
            prev = rows[-1]
            for j in range(6):
                bm.faces.new([prev[j-1],prev[j],ring[j],ring[j-1]])
        rows.append(ring)
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    BG._orient_closed(bm)
    return bm


def _wheelset(acc, za, motor, segs=SEGS_WHEEL):
    """two wheels and the axle at z = za (1,067 mm gauge)"""
    prof = [(0.495, 0.079), (0.507, 0.447), (0.521, 0.459), (0.549, 0.431), (0.627, 0.424), (0.627, 0.372),
            (0.595, 0.20), (0.622, 0.079)]
    mats = [0, 1, 1, 1, 0, 0, 0]
    acc.put(_revolve(prof, (0, AXLE_Y, za), 'x', segs=segs, mats=mats), ['wheel', 'tread'], sharp=28,
            copies='both')
    acc.put(_tube((-0.83, AXLE_Y, za), (0.83, AXLE_Y, za), 0.085, segs=12, caps=False), 'wheel', sharp=50)
    if not motor:
        # two brake discs on the axle with their calipers (trailer)
        for xd in (-0.24, 0.24):
            acc.put(_revolve([(xd - 0.035, 0.0), (xd - 0.035, 0.30), (xd + 0.035, 0.30), (xd + 0.035, 0.0)],
                             (0, AXLE_Y, za), 'x', segs=20), 'disc', sharp=40)


def _caliper(acc, za):
    """Plug-in axle-disc brake on the trailer. Separate the fixed pads
    from the rotating disc. Connect them outside its 300 mm radius."""
    sign = -1 if za > 0 else 1
    for xd in (-.24,.24):
        lo,hi = sorted((za+sign*.309,za+sign*.36))
        acc.put(_box(xd-.071,xd+.071,.472,.641,lo,hi),'dark',sharp=40)
        for face in (-1,1):
            xa,xb = sorted((xd+face*.040,xd+face*.072))
            z0,z1 = sorted((za+sign*.205,za+sign*.340))
            acc.put(_box(xa,xb,.49,.646,z0,z1),'dark',sharp=40)
        # The rigid yoke hangs from the frame cross tube over the pad.
        z0,z1 = sorted((za+sign*.332,sign*-.255))
        acc.put(_box(xd-.037,xd+.037,.545,.597,z0,z1),'frame',sharp=40)


def _brake_unit(acc, za):
    """Tread brake. Stay outside both the motor's fan case and the
    wheel flange. The curved shoe backs up against the push rod."""
    s = -1 if za > 0 else 1
    def span(a,b):
        return sorted((za+s*a,za+s*b))
    acc.put(_box(.505, .694, .378, .538, *span(.505,.669), bevel=.013),
            'dark', sharp=40, copies='both')
    acc.put(_tube((.687,.465,za+s*.586),(.805,.465,za+s*.586),.061,segs=10),
            'dark',sharp=50,copies='both')
    acc.put(_box(.565,.600,.408,.466,*span(.461,.515)), 'frame',sharp=40,copies='both')
    acc.put(_box(.783,.873,.450,.614,*span(.565,.645)), 'dark',sharp=40,copies='both')
    shoe = [(za+s*r*math.cos(math.radians(a)),AXLE_Y+r*math.sin(math.radians(a)))
            for r,angles in ((.438,(-16,-8,0,8,16)),(.474,(16,0,-16))) for a in angles]
    acc.put(_slab(shoe,.552,.618), 'dark', sharp=40, copies='both')


def _parking(acc):
    # Auxiliary cylinder on the cab-end brake of the driving trailer.
    acc.put(_tube((.738,.647,.739),(.738,.647,.505),.064,segs=10),
            'dark',sharp=50,copies='mirror')
    acc.put(_box(.705,.771,.468,.639,.492,.535),'frame',sharp=40,copies='mirror')


def _drive(acc, za):
    """Traction motor on the cross beam, gear unit on the axle (gear side alternates)"""
    s = -1 if za > 0 else 1
    sx = -1 if za > 0 else 1
    zm = za + s * 0.42
    ym = 0.46
    hull = _hull(_arc(za, AXLE_Y, 0.27, 0, 360, 12)[:-1] + _arc(zm, ym, 0.14, 0, 360, 8)[:-1])
    gx0, gx1 = sorted((sx * 0.46, sx * 0.33))
    acc.put(_slab(hull, gx0, gx1), 'dark', sharp=40)
    mx0, mx1 = sx * 0.30, -sx * 0.40
    a0, a1 = min(mx0, mx1), max(mx0, mx1)
    prof = [(a0, 0.0), (a0, 0.17), (a0 + 0.05, 0.23), (a1 - 0.05, 0.23), (a1, 0.18), (a1, 0.0)]
    acc.put(_revolve(prof, (0, ym, zm), 'x', segs=16), 'dark', sharp=40)
    # the motor's external fan cover (外扇) on the far end and its mounting lugs to the cross beam
    xf = a0 if sx > 0 else a1
    acc.put(_revolve([(0, 0.0), (0, 0.20), (0.06, 0.20), (0.06, 0.0)], (xf - (0.06 if sx > 0 else 0), ym, zm), 'x',
                     segs=16), 'dark', sharp=40)
    zb = 0.255 if za > 0 else -0.255
    acc.put(_box(-0.25, 0.20, 0.55, 0.63, min(zb, zm), max(zb, zm)), 'dark', sharp=40)


def _air_spring(acc):
    prof = [(.72,0.),(.72,.18),(.79,.18),(.79,.26),(.802,.30),(.825,.336),(.854,.35),
            (.887,.345),(.91,.33),(.93,.30),(.93,.36),(.97,.36),(.97,0.)]
    bands = [0,1,0,1,1,1,1,1,1,0,0,0]
    acc.put(_revolve(prof, (JX,0,0), 'y', segs=20, mats=bands),
            ['frame','rubber'], sharp=48, copies='both')


def _levelling(acc):
    """On the right of the frame as seen in g00. At the +x side that
    means negative z. The far side is rotated with the name plate.
    """
    x = JX + FW / 2 + .060
    acc.put(_tube((x,.329,-.557),(x,.980,-.535),.008,segs=6),
            'plate',sharp=50,copies='both')
    acc.put(_box(x-.024,x+.018,.315,.350,-.575,-.539),'frame',sharp=40,copies='both')
    plate = [(-.485,.67),(-.590,.67),(-.590,.40),(-.655,.36),(-.655,.32),
             (-.590,.32),(-.485,.40)]
    acc.put(_slab(plate,x-.058,x-.032,chamfer=.004),'frame',sharp=40,copies='both')
    acc.put(_box(x-.05,x-.012,.32,.35,-.616,-.55),'frame',sharp=40,copies='both')
    for h in (.577,.636):
        acc.put(_tube((x-.039,h,-.519),(x-.024,h,-.519),.013,segs=6),
                'plate',sharp=36,copies='both')


def mountings(acc, floor, pickup=False, yaw=False):
    """Fixed upper seats at the body interface. Model the overlap
    inside the sill by 2 mm to tolerate quantisation of separate meshes.
    The swinging check turns these plates too, despite the static game.
    """
    assert .988 <= floor <= 1.025
    top = floor+.002
    acc.put(_box(-.152,.152,.971,top,-.173,.173),'dark',sharp=40)
    # A shallow plate transfers the spring load into the underside.
    acc.put(_box(JX-.264,JX+.264,.967,top,-.214,.214),'dark',sharp=40,copies='both')
    # The height control lever and valve straddle the upright link.
    acc.put(_box(.952,1.049,.932,top,-.590,-.488),'frame',sharp=40,copies='both')
    acc.put(_box(1.04,1.093,.963,.989,-.569,-.495),'dark',sharp=40,copies='both')
    if pickup:
        acc.put(_box(.943,1.018,.961,top,1.417,1.489),'dark',sharp=40,copies='both')
    if yaw:
        acc.put(_box(1.132,1.226,.978,top,-.844,-.582),'dark',sharp=40,copies='mirror')
