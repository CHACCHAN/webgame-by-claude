"""Exercise the actual generated trucks and the gear under the three bodies.
Run with models' Blender, -t 4 -b --factory-startup --python-exit-code 1.
No textures, photos, glTF files or running game are needed.
"""
import sys
from collections import Counter
from math import radians
from pathlib import Path

from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
BASE = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(BASE/'parts'), str(BASE)]
import train_kit as K
import bogie_th2100 as BG
import underfloor_n1000 as UF
import coupler_n1000 as CP

errors, pairs = Counter(), Counter()


def tree(mesh, subset=lambda f: True, transform=None):
    """Copy the current production faces. BVH keeps the original polygon numbers."""
    mesh.verts.index_update()
    vertices = [transform(v.co.copy()) if transform else v.co.copy() for v in mesh.verts]
    faces = [[v.index for v in f.verts] for f in mesh.faces if subset(f)]
    return BVHTree.FromPolygons(vertices, faces)


def test(name, a, b, where):
    pairs[name] += 1
    hits = a.overlap(b)
    if hits:
        if errors[name] == 0:
            print('first hit', name, where, 'faces', len(hits), hits[:3])
        errors[name] += 1


def floor():
    """Static check at all 6 pivots. Also rotate the *running gear* through
    an illustrative ±6 degrees. Keep body brackets with the car and check
    against the floor. The game does not animate these joints.
    """
    for i in range(3):
        motor = i != 1
        part = K.Part('floor')
        if motor:
            UF.underfloor_motor_car(part, trailing=i==2)
        else:
            UF.underfloor_trailer_pantograph(part)
        v = [K.G(p.co) for p in part.bm.verts]
        print('floor', i, 'tris', UF._tris(part), 'min Y', min(p[1] for p in v), 'lateral', max(abs(p[0]) for p in v))
        assert min(p[1] for p in v) > .30 and max(abs(p[0]) for p in v) <= 1.301
        body = tree(part.bm)
        part.bm.free()
        coupler = K.Part('coupler')
        if motor:
            CP.front_coupler(coupler, 9.)
        if i != 2:
            CP.intercar_coupler(coupler, -9.)
        ends = tree(coupler.bm)
        coupler.bm.free()
        test('floor/coupler', body, ends, i)
        for end in (-1,1):
            truck = K.Part('bogie')
            origin = K.B(0,0,6.*end)
            BG.bogie(truck, 6.*end, motor=motor, facing=end, ceramic_jet=motor and end>0)
            straight = tree(truck.bm)
            test('bogie/floor', straight, body, (i,end))
            test('bogie/coupler', straight, ends, (i,end))
            # The running portion of a bolster bogie turns under the bolster.
            moving = BG._Acc()
            BG._side_frame(moving)
            for z in (BG.AXLE_Z, -BG.AXLE_Z):
                BG._axle_box(moving,z)
                BG._wheelset(moving,z)
                BG._brake_unit(moving,z)
                if motor:
                    BG._drive(moving,z)
            if motor and end > 0:
                BG._ceramic_jet(moving)
            for deg in range(-6,7):
                rot = Matrix.Rotation(radians(deg), 3, 'Z')
                bent = tree(moving.bm, transform=lambda p: origin + rot @ Vector((p.x, end*p.y, p.z)))
                test('swing/floor', bent, body, (i,end,deg))
                test('swing/coupler', bent, ends, (i,end,deg))
            moving.bm.free()
            truck.bm.free()


def wheel():
    """Rotate both wheel pairs relative to the stationary fittings over
    one full segment period of the tread. Omit the axle through the bearings.
    No clearance test is implied for intended bolted or press-fit joints.
    """
    wheels = BG._Acc()
    parts = {key: BG._Acc() for key in ('brake','frames','bolster','drive','boxes','jet','anchor')}
    for z in (-BG.AXLE_Z,BG.AXLE_Z):
        BG._wheelset(wheels,z)
        BG._brake_unit(parts['brake'],z)
        BG._axle_box(parts['boxes'],z)
        BG._drive(parts['drive'],z)
    BG._ceramic_jet(parts['jet'])
    BG._side_frame(parts['frames'])
    BG._body_brackets(parts['anchor'])
    BG._bolster(parts['bolster'],True)
    groups = {k:tree(p.bm) for k,p in parts.items()}
    for i in range(32):
        r = Matrix.Rotation(radians(360*i/(BG.SEGS_WHEEL*32)), 3, 'X')

        def spin(p):
            c = K.B(0, BG.AXLE_Y, BG.AXLE_Z if p.y < 0 else -BG.AXLE_Z)
            return c + r @ (p-c)

        band = tree(wheels.bm, lambda f: abs(f.calc_center_median().x)>.64, spin)
        for name, stationary in groups.items():
            test('wheel/'+name, band, stationary, i)
    for a,b in [('brake','drive'),('drive','boxes'),('boxes','brake'),('jet','boxes')]:
        test(a+'/'+b, groups[a], groups[b], 'fixed')
    for p in list(parts.values())+[wheels]:
        p.bm.free()


floor()
wheel()
print('tests',dict(pairs),'checked',sum(pairs.values()),'failed',sum(errors.values()))
assert not errors, errors
