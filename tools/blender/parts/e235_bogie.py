"""
JR East E235 series 0 and 1000: the bolsterless bogies DT80 (motor, モハ) and TR264 / TR264B (trailer, the クハ cab cars). A part
module for the Blender model (train_kit.Part, the game's car frame, material prefix `eb_`).

  add_materials(m)
  bogie(part, zc, motor, facing=1, parking=False, rapid=False) -> triangles added

One bogie centred at z = zc, rails at y = 0, gauge 1,067 mm. `motor` adds the traction motors and gear units (DT80);
otherwise the axles carry brake discs (TR264). `facing` = −1 turns the bogie front to back. `parking` adds the
parking brake under the cab. The 1000 series (rapid) has yaw dampers on both sides and TR273 / TR273A trailer bogies.

Mesh helpers (`_Acc`, `_slab`, `_revolve`, `_helix`, `_box`, `_tube`, `_hull`) are the Keikyu bogie module's
(bogie_th2100), imported.

Figures and where they come from
- fitdata/e235/gear, running.py: g00 (DT80), g01, g02 and both sides of the F-01 cars. Estimate widths and concealed parts.
- ja.wikipedia JR東日本E235系電車 (read 2026-11-03): bolsterless bogies with axle-beam (軸はり式) axle-box
  suspension, DT80 (motor) / TR264, TR264A, TR264B (trailer); anisotropic air springs; motor bogies: tread unit
  brakes; trailer bogies: tread unit brakes and axle-mounted disc brakes; the front bogie of a cab car (TR264) has a
  parking brake; axle dampers prepared but not fitted, no yaw dampers on the 0 series; MT79 motors, 4 per motor car,
  gear ratio 7.07.
- Commons "JReast-E235-DT80.jpg" (Stealth3327, CC0): a close side view of a DT80 under a car. Scale at the frame
  plane from the axle-box caps (wheelbase 2.1 m → 696 px/m at the 1920 px thumbnail), heights from the cap centre
  (axle, y 0.43). Measured there:
  - side frame: ends (spring caps over the axle boxes) z 0.91…1.26 from the centre, y 0.60…0.90; the side beam's top
    falls from y 0.85 at the ends to 0.72 under the air spring, its underside from 0.60 to 0.415; the centre block
    (cross-beam ends) z ±0.37, y 0.42…0.72, with two round bosses ∅ 0.22 at z ±0.255 and a bolted plate with a round
    boss between them;
  - axle box: a round cap ∅ 0.24 with a three-armed cover; the axle beam runs from the box inwards and slightly up to
    a rubber-bushed pivot under the side beam at z ±0.56, y 0.48; the axle spring sits on the box under the spring
    cap (only its lowest turns show, y 0.56…0.60);
  - air spring: bellows ∅ 0.70, y 0.79…0.93, upper plate 0.93…0.97, on a laminated rubber stack ∅ 0.36 (y 0.72…0.79);
  - a link bar hangs at each frame end (z ±1.27…1.37, y 0.33…0.83; two bolts at the top, a pin at the bottom);
    the levelling valve rod (0.55 m right) and a bracket plate with a cranked foot (y 0.33…0.67) on one side.
  - colour: mid grey paint (#707377 on the fresh frame; ours a little darker for service dust).
- Published / standard figures: wheel ∅ 860 mm; wheelbase 2,100 mm (JR East's bolsterless bogies DT71 / DT80 family);
  1,067 mm gauge, back-to-back 990 mm, wheel width 125 mm.
- Estimates: axle-box / side-beam centre line x ±0.93 (journal centres 1,860 mm), side beam 0.17 wide; motors ∅ 0.46
  on the cross beams, 0.42 from the axle; brake discs ∅ 0.60 inside the wheels (trailer); the far (−x) side is the
  near side turned round (point symmetric).
"""
import math
import os
import sys

from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import train_kit as K  # noqa: E402
from train_kit import B  # noqa: E402
import bogie_th2100 as BG  # noqa: E402
import roof_n1000 as R  # noqa: E402
from jr_axle import (AXLE_Y, AXLE_Z, JX, FW, SEGS_WHEEL, _air_spring, _brake_unit, _caliper,
                     _coil, _cross_beams, _drive, _levelling, _parking, _wheelset, mountings)

_Acc, _slab, _revolve, _helix, _box, _tube, _hull, _copy, _arc = (BG._Acc, BG._slab, BG._revolve, BG._helix, BG._box,
                                                                  BG._tube, BG._hull, BG._copy, BG._arc)

P = 'eb_'
MATERIALS = {
    # name: colour, metallic, roughness
    'frame': ('#5f6266', 0.05, 0.55),  # mid grey paint: frame, axle boxes, axle beams, springs
    'dark': ('#2f3134', 0.2, 0.6),     # motors, gear units, brake units, discs' calipers, rods
    'wheel': ('#55575a', 0.4, 0.5),    # wheel web and axle (painted grey on the photo)
    'tread': ('#a9a6a0', 1.0, 0.32),   # polished tread and flange
    'rubber': ('#1c1c1e', 0.0, 0.8),   # air spring bellows, bushes
    'disc': ('#7d7a76', 0.9, 0.4),     # brake discs
    'plate': ('#c9cbc8', 0.6, 0.35),   # name plates
}

END = 1.26


def _side_frame(acc):
    """the +x side beam: spring caps at the ends, the beam dropping to the air spring seat in the middle"""
    x0, x1 = JX - FW / 2, JX + FW / 2
    # half outline (z ≥ 0) from the top centre round to the bottom centre, then mirrored
    top = [(0.0, 0.72), (0.30, 0.72), (0.40, 0.735), (0.52, 0.765), (0.66, 0.80), (0.80, 0.83), (0.905, 0.848),
           (0.91, 0.885), (0.93, 0.90), (1.22, 0.90), (1.26, 0.86)]
    bot = [(1.26, 0.60), (0.91, 0.60), (0.86, 0.595), (0.78, 0.585), (0.70, 0.56), (0.62, 0.52), (0.54, 0.475),
           (0.46, 0.44), (0.40, 0.425), (0.34, 0.415), (0.0, 0.415)]
    half = top + bot
    poly = half + [(-z, y) for z, y in reversed(half) if z > 0]
    acc.put(_slab(poly, x0, x1, chamfer=0.014, seg=1), 'frame', sharp=40, copies='both')
    # the spring cap's outer face: a raised panel with the stop lug (the "H" on the photo)
    for s in (-1, 1):
        za, zb = sorted((s * 0.95, s * 1.21))
        acc.put(_box(x1, x1 + 0.012, 0.64, 0.87, za, zb), 'frame', sharp=40, copies='both')
        zl = s * 1.05
        acc.put(_box(x1 + 0.012, x1 + 0.05, 0.70, 0.82, zl - 0.035, zl + 0.035, bevel=0.008), 'frame', sharp=40,
                copies='both')
        acc.put(_box(x1 + 0.012, x1 + 0.03, 0.74, 0.78, zl - 0.07, zl + 0.07), 'frame', sharp=40, copies='both')
    # centre block: the cross-beam ends standing out of the beam, with two round bosses and the plate between
    acc.put(_box(x1 - 0.01, x1 + 0.035, 0.425, 0.70, -0.37, 0.37, bevel=0.02, seg=2), 'frame', sharp=40, copies='both')
    for zb in (-0.255, 0.255):
        prof = [(x1+.034,.112), (x1+.062,.108), (x1+.070,.092),
                (x1+.070,.084), (x1+.065,.080), (x1+.065,0.)]
        acc.put(_revolve(prof, (0, 0.565, zb), 'x', segs=16), 'frame', sharp=40, copies='both')
    plate = [(-0.11, 0.48), (0.11, 0.48), (0.11, 0.63), (0.04, 0.63), (0.04, 0.665), (-0.04, 0.665), (-0.04, 0.63),
             (-0.11, 0.63)]
    acc.put(_slab(plate, x1 + 0.03, x1 + 0.055, chamfer=0.006), 'frame', sharp=40, copies='both')
    acc.put(_revolve([(x1 + 0.055, 0.045), (x1 + 0.075, 0.045), (x1 + 0.08, 0.0)], (0, 0.555, 0.0), 'x', segs=12),
            'frame', sharp=40, copies='both')
    for dz in (-0.085, 0.085):
        for yb in (0.495, 0.615):
            acc.put(_box(x1 + 0.055, x1 + 0.067, yb - 0.01, yb + 0.01, dz - 0.01, dz + 0.01), 'frame', sharp=40,
                    copies='both')
    # bracket from the body above the plate (two bolts on its foot)
    acc.put(_box(x1 + 0.03, x1 + 0.05, 0.665, 0.80, -0.022, 0.022), 'dark', sharp=40, copies='both')
    # name plate on the beam
    acc.put(_box(x1, x1 + 0.006, 0.653, 0.733, 0.416, 0.543), 'plate', sharp=40, copies='both')


def _journal(acc, za, xc):
    """Recessed dust seal, dished cover and three-lug keeper (g00).

    Bolt centres at about 4 cm from the axle. The two caps are installed
    at slightly different angles in the side view.
    """
    profile = [(xc,.121),(xc+.014,.121),(xc+.018,.108),(xc+.014,.102),
               (xc+.014,.092),(xc+.027,.090),(xc+.038,.073),(xc+.038,.0)]
    acc.put(_revolve(profile, (0,AXLE_Y,za), 'x', segs=16, mats=[0,0,1,1,0,0,0]),
            ['frame','rubber'], sharp=38, copies='both')
    shape = []
    for j in range(3):
        a = math.radians((49 if za<0 else 32)+120*j)
        for d in (-.29,.29):
            shape.append((za+.054*math.cos(a+d),AXLE_Y+.054*math.sin(a+d)))
        v = AXLE_Y+.038*math.sin(a)
        u = za+.038*math.cos(a)
        acc.put(_tube((xc+.046,v,u),(xc+.060,v,u),.011,segs=6,caps=False),
                'frame', sharp=35, copies='both')
        acc.put(_revolve([(xc+.060,.011),(xc+.060,0)],(0,v,u),'x',segs=6),
                'dark', sharp=35, copies='both')
    acc.put(_slab(shape,xc+.036,xc+.047),'frame',sharp=36,copies='both')
    acc.put(_revolve([(xc+.046,.022),(xc+.050,.022),(xc+.050,.017),(xc+.049,0)],
                     (0,AXLE_Y,za),'x',segs=9,mats=[0,0,1]), ['frame','dark'], sharp=40,copies='both')


def _axle_box(acc, za, pickup=False):
    """axle box with the axle beam reaching inwards to its pivot, the spring on top; +x side"""
    s = -1 if za > 0 else 1                 # towards the bogie centre
    x0, x1 = JX - 0.10, JX + 0.10
    # box body: a short cylinder along x round the bearing, flats above for the spring seat
    acc.put(_revolve([(x0, 0.0), (x0, 0.126), (x1, 0.126), (x1, 0.0)], (0, AXLE_Y, za), 'x', segs=16), 'frame',
            sharp=40, copies='both')
    acc.put(_box(x0, x1, AXLE_Y + 0.06, 0.556, za - 0.12, za + 0.12, bevel=0.015), 'frame', sharp=40, copies='both')
    # axle beam: from the box towards the centre, slightly rising, to the pivot eye (z = s·0.56 from the centre)
    zp = math.copysign(0.56, za)
    beam = [(za, AXLE_Y + 0.07), (za + s * 0.10, AXLE_Y + 0.085), (zp - s * 0.0, 0.53), (zp + s * 0.06, 0.52),
            (zp + s * 0.06, 0.44), (zp, 0.425), (za + s * 0.16, AXLE_Y - 0.035), (za, AXLE_Y - 0.09)]
    if s > 0:
        beam.reverse()
    acc.put(_slab(beam, JX - 0.07, JX + 0.07, chamfer=0.016, seg=1), 'frame', sharp=40, copies='both')
    # the pivot: rubber bush in a bracket under the side beam
    acc.put(_revolve([(JX - 0.10, 0.0), (JX - 0.10, 0.055), (JX + 0.10, 0.055), (JX + 0.10, 0.0)], (0, 0.48, zp), 'x',
                     segs=12), 'frame', sharp=40, copies='both')
    acc.put(_box(JX - 0.09, JX + 0.09, 0.48, 0.60, zp - 0.05, zp + 0.05), 'frame', sharp=40, copies='both')
    if pickup:
        _speed_pickup(acc)
    else:
        _journal(acc, za, x1)
    acc.put(_coil(za), 'frame', sharp=80, copies='both')


def _speed_pickup(acc):
    """Cap and loop on the cab bogie. The visible cable crosses the
    link in projection but passes outside it, with the sheath folded
    back under the termination at the lower edge of the cap."""
    acc.put(_revolve([(1.03,.121),(1.059,.120),(1.076,.101),(1.076,0)],
                     (0,AXLE_Y,AXLE_Z),'x',segs=14), 'frame',sharp=38,copies='both')
    edge = [(.998,.547),(1.142,.546),(1.226,.341),(1.212,.309),
            (1.137,.282),(1.059,.293),(1.019,.334)]
    acc.put(_slab(edge,1.072,1.098,chamfer=.006),'frame',sharp=40,copies='both')
    for z,y in ((1.054,.524),(1.126,.517),(1.095,.371),(1.123,.319),(1.192,.340)):
        acc.put(_tube((1.097,y,z),(1.114,y,z),.013,segs=6),'dark',sharp=38,copies='both')
    acc.put(_tube((1.132,.495,1.144),(1.132,.401,1.180),.030,segs=7),'dark',sharp=40,copies='both')
    acc.put(_box(1.092,1.137,.422,.483,1.107,1.175),'frame',sharp=40,copies='both')
    loop = [(1.132,.409,1.18),(1.133,.353,1.208),(1.142,.271,1.264),
            (1.153,.231,1.326),(1.161,.219,1.392),(1.160,.235,1.462),
            (1.155,.293,1.508),(1.138,.418,1.523),(1.087,.736,1.490),(.981,.993,1.452)]
    # Sweep the continuous sheath with shared sections across all bends.
    for sign in (-1,1):
        R.tube(R._Mesh(acc), 'rubber', [(x*sign,y,z*sign) for x,y,z in loop], .013, seg=6)


def _yaw(acc):
    """Longitudinal damper fitted on both flanks of the 1000 series.
    Shaft dimensions from g01. Unlike the height valve and end rods,
    the car-body hangers are reflected in x, not rotated halfway round.
    The plates are stationary in the game, like the truck itself.
    """
    out,centre = 1.180,.445
    def add(mesh, mat='frame', sharp=45):
        acc.put(mesh,mat,sharp=sharp,copies='mirror')
    # The triangular bracket descends from the inward side of the bogie.
    poly = [(-.856,.985),(-.572,.985),(-.670,.490),(-.745,.490)]
    add(_slab(poly,1.137,1.22,chamfer=.005))
    add(_box(1.124,1.234,.409,.526,-.750,-.661))
    add(_box(1.124,1.239,.945,.985,-.86,-.566),'dark')
    # Load transfer via a cranked arm off the centre plate of the frame.
    bracket = [(-.126,.593),(.057,.593),(.145,.491),(.146,.427),
               (.080,.427),(.064,.485),(.011,.531),(-.126,.531)]
    add(_slab(bracket,1.138,1.222,chamfer=.006))
    add(_tube((1.042,.562,.015),(1.232,.562,.015),.047,segs=10))
    for u in (-.706,.110):
        add(_tube((1.109,centre,u),(1.253,centre,u),.029,segs=9),'dark')
        add(_tube((1.250,centre,u),(1.267,centre,u),.020,segs=6))
        add(_box(1.148,1.212,.423,.467,u-.057,u+.057),'frame')
    # The two diameters and short exposed piston end are distinct even in a side view.
    profile = [(-.664,.018),(-.622,.018),(-.622,.046),(-.603,.046),
               (-.603,.0425),(-.309,.0425),(-.309,.052),(-.294,.052),
               (-.294,.050),(.049,.050),(.059,.044),(.059,.021),(.093,.021)]
    add(_revolve(profile,(out,centre,0),'z',segs=10,
                 mats=[1,2,2,2,0,1,1,1,0,0,0,2]),['frame','plate','dark'],45)


def _end_links(acc):
    """the link bars hanging at the frame ends (two bolts above, a pin below), +x side, both ends"""
    x0 = JX + FW / 2 + 0.005
    for s in (-1, 1):
        z = s * 1.32
        bar = [(z - 0.04, 0.83), (z + 0.04, 0.83), (z + 0.04, 0.36), (z + 0.02, 0.33), (z - 0.02, 0.33), (z - 0.04, 0.36)]
        acc.put(_slab(bar, x0, x0 + 0.03, chamfer=0.006), 'frame', sharp=40, copies='both')
        acc.put(_box(JX - 0.05, x0, 0.66, 0.84, min(z, s * END), max(z, s * END) + (0.04 if s > 0 else 0)),
                'frame', sharp=40, copies='both')
        for yb in (0.74, 0.80):
            acc.put(_revolve([(x0 + 0.03, 0.018), (x0 + 0.045, 0.018), (x0 + 0.045, 0.0)], (0, yb, z), 'x', segs=6),
                    'frame', sharp=40, copies='both')
        acc.put(_revolve([(x0 - 0.03, 0.024), (x0 + 0.06, 0.024), (x0 + 0.06, 0.0)], (0, 0.37, z), 'x', segs=8),
                'frame', sharp=40, copies='both')


def bogie(part, zc, motor, facing=1, parking=False, rapid=False):
    """one DT80 (motor) / TR264 (trailer) bogie centred at z = zc; returns the triangles added"""
    acc = _Acc()
    _side_frame(acc)
    _cross_beams(acc)
    _air_spring(acc)
    _levelling(acc)
    mountings(acc, 1.02, pickup=parking, yaw=rapid)
    for za in (AXLE_Z, -AXLE_Z):
        _axle_box(acc, za, pickup=parking and za>0)
        _wheelset(acc, za, motor)
        _brake_unit(acc, za)
        if motor:
            _drive(acc, za)
        else:
            _caliper(acc, za)
    _end_links(acc)
    if parking:
        _parking(acc)
    if rapid:
        _yaw(acc)
    m = Matrix.Translation(B(0, 0, zc))
    flip = facing < 0
    if flip:
        m = m @ Matrix.Scale(-1, 4, Vector((0, 1, 0)))
    names = acc.names
    tris = sum(len(f.verts) - 2 for f in acc.bm.faces)
    _copy(part.bm, acc.bm, lambda i: part.slot(P + names[i]), m, flip=flip)
    acc.bm.free()
    return tris


def add_materials(m):
    for name, (colour, metal, rough) in MATERIALS.items():
        if P + name not in m.mats:
            m.add(P + name, colour, metallic=metal, roughness=rough)
