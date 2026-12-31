"""Exercise the actual generated trucks and the gear under the three bodies.
Run with models' Blender, -t 4 -b --factory-startup --python-exit-code 1.
No textures, photos, glTF files or running game are needed.
"""
import sys
from collections import Counter
from math import radians
from pathlib import Path

from mathutils import Matrix
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
# An older state can be checked from an unmodified archive of tools/blender.
OLD = '--old' in sys.argv
BASE = Path(sys.argv[sys.argv.index('--old')+1]) if OLD else Path(__file__).resolve().parents[3]
sys.path[:0] = [str(BASE/'parts'), str(BASE)]
import train_kit as K
import e235_bogie as BG
import e235_underfloor as UF
import e235_coupler as CP
import e235_body as B
import e235_roof as RF
import roof_n1000 as R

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


def parts():
    # The two changes outside the floor. For a quick estimate of
    # triangle cost before the full GLB build, compare this count with
    # --old d476ba19/tools/blender. The packed counts are definitive.
    R.set_roof_profile([(x,y) for x,y,*_ in B.half_profile()])
    collector = K.Part('collector')
    RF.pantograph(collector,*((-7.4,-1) if OLD else RF.PANTOGRAPH))
    door, shell = B.UVPart('door'), B.Body('middle')
    shell.door(door,2.465,1)
    B.trim.doorway(door,1,B.side_x,2.465,.65,B.SILL,B.DOOR_TOP,B.DOOR_DEPTH)
    n,m = UF._tris(collector), UF._tris(door)
    print('collector',n,'one door',m,'all',n+24*m)
    collector.bm.free()
    door.bm.free()


def floor(rapid):
    """Trial swing of a complete bogie around both pins at one-degree
    intervals. The game itself does not swing a bogie inside a car.
    In the straight pose, include both the car and bogie yaw-damper mounts.
    """
    total = 0
    for i in range(3):
        motor = i == 1
        label = (rapid,i)
        floor = K.Part('underfloor')
        if motor:
            UF.underfloor_motor(floor, **({} if OLD else {'rapid': rapid}))
        else:
            UF.underfloor_cab(floor, **({} if OLD else {'trailing':i==2,'rapid':rapid}))
        pts = [K.G(p.co) for p in floor.bm.verts]
        n = UF._tris(floor)
        total += n
        print('floor', label, n, 'y min', min(p[1] for p in pts), 'lateral', max(abs(p[0]) for p in pts))
        assert min(p[1] for p in pts)>.143 and max(abs(p[0]) for p in pts)<1.405
        body = tree(floor.bm)
        floor.bm.free()
        coupling = K.Part('coupler')
        if not motor:
            CP.skirt(coupling,electric=rapid and i==2)
            CP.front_coupler(coupling,10.,electric=rapid and i==2)
        # Include the other half of the previous car's drawbar and sockets.
        CP.intercar_coupler(coupling,-10.)
        if motor:
            CP.intercar_coupler(coupling,10.)
        ends = tree(coupling.bm)
        coupling.bm.free()
        test('floor/coupler', body, ends, label)
        for end in (-1,1):
            truck = K.Part('bogie')
            origin = K.B(0,0,6.9*end)
            BG.bogie(truck, 6.9*end, motor=motor, facing=end, parking=not motor and end>0,
                     **({} if OLD else {'rapid':rapid}))
            total += UF._tris(truck)
            print('bogie',label,end,UF._tris(truck))
            # Look down at the pin, both seats, levelling valves and
            # the optional cable and yaw damper anchors. The rail must
            # not mask a missing mount, so sample the truck mesh alone.
            contact = tree(truck.bm)
            anchors = [(0.,0.)]
            for side in (-1,1):
                anchors.extend([(side*.93,0.),(side*.995,-side*.535)])
                if not motor and end>0:
                    anchors.append((side*.981,side*1.452))
                if rapid:
                    anchors.append((side*1.17,-.716))
            gaps = []
            for x,z in anchors:
                hit = contact.ray_cast(K.B(x,1.15,(6.9+z)*end),K.B(0,-1,0))[0]
                assert hit is not None
                gaps.append(1000*(B.BOTTOM-hit.z))
            print('mounts', label, end, 'floor gaps mm', [round(v,2) for v in gaps])
            if not OLD:
                assert min(gaps)>=-2.2 and max(gaps)<=0
            for deg in range(-6,7):
                rot = Matrix.Rotation(radians(deg), 3, 'Z')
                bent = tree(truck.bm, transform=lambda p:origin+rot@(p-origin))
                test('swing/floor', bent, body, (label,end,deg))
                test('swing/coupler', bent, ends, (label,end,deg))
            truck.bm.free()
    print('floor+bogie triangles',total)


def rotate():
    """All four wheels and tread and flange against the brake
    unit, drive and stationary fittings. Exclude the axle press-fits.
    """
    wheels = BG._Acc()
    parts = {key:BG._Acc() for key in ('brake','frames','drive','boxes','parking','links','spring','level')}
    for z in (-BG.AXLE_Z,BG.AXLE_Z):
        BG._wheelset(wheels,z,True)
        BG._brake_unit(parts['brake'],z)
        BG._axle_box(parts['boxes'],z)
        BG._drive(parts['drive'],z)
    BG._side_frame(parts['frames'])
    BG._cross_beams(parts['frames'])
    BG._air_spring(parts['spring'])
    BG._levelling(parts['level'])
    BG._end_links(parts['links'])
    if OLD:
        for s in (-1,1):
            parts['parking'].put(BG._tube((s*.62,.62,.75),(s*.62,.62,.55),.07,segs=10),'dark')
    else:
        BG._parking(parts['parking'])
        parts['yaw'] = BG._Acc()
        BG._yaw(parts['yaw'])
        parts['pickup'] = BG._Acc()
        BG._speed_pickup(parts['pickup'])
    groups = {k:tree(p.bm) for k,p in parts.items()}
    for i in range(32):
        r = Matrix.Rotation(radians(360*i/(BG.SEGS_WHEEL*32)), 3, 'X')
        def spin(p):
            c = K.B(0, BG.AXLE_Y, BG.AXLE_Z if p.y < 0 else -BG.AXLE_Z)
            return c + r @ (p-c)
        band = tree(wheels.bm, lambda f: abs(f.calc_center_median().x)>.47, spin)
        for name, stationary in groups.items():
            test('wheel/'+name, band, stationary, i)
    for a,b in [('brake','drive'),('drive','boxes'),('boxes','brake'),('links','boxes'),
                ('parking','boxes'),('parking','links'),('spring','level'),('boxes','spring')]:
        test(a+'/'+b, groups[a], groups[b], 'fixed')
    if not OLD:
        for b in ['spring','boxes','brake','level','links','parking','pickup']:
            test('yaw/'+b, groups['yaw'], groups[b], '1000')
        for b in ['links','level','spring','parking']:
            test('pickup/'+b, groups['pickup'], groups[b], 'cab')
    for p in list(parts.values())+[wheels]:
        p.bm.free()


def disc():
    # In the previous builder the caliper block was part of the rotating
    # wheel set. Isolate the two boxes per axle by material ('dark').
    wheels, pads = BG._Acc(), BG._Acc()
    for z in (-BG.AXLE_Z,BG.AXLE_Z):
        BG._wheelset(wheels,z,False)
        if not OLD:
            BG._caliper(pads,z)
    def dark(f):
        return wheels.names[f.material_index] == 'dark'
    fixed = tree(wheels.bm,dark) if OLD else tree(pads.bm)
    for i in range(32):
        r = Matrix.Rotation(radians(360*i/(20*32)),3,'X')
        def spin(p):
            c = K.B(0,BG.AXLE_Y,BG.AXLE_Z if p.y < 0 else -BG.AXLE_Z)
            return c+r@(p-c)
        band = tree(wheels.bm,lambda f: not dark(f),spin)
        test('disc/caliper',band,fixed,i)
    for p in (wheels,pads):
        p.bm.free()


def coil():
    mesh = BG._helix(BG.JX, BG.AXLE_Z, .555,.620,.085,.017, 2.2, per_turn=10,
                     sides=4) if OLD else BG._coil(BG.AXLE_Z)
    mesh.verts.index_update()
    indices = [set(v.index for v in f.verts) for f in mesh.faces]
    bvh = tree(mesh)
    hits = [(a,b) for a,b in bvh.overlap(bvh) if a < b and indices[a].isdisjoint(indices[b])]
    print('spring self-intersections',len(hits),hits[:3])
    pairs['coil/coil'] += 1
    if hits:
        errors['coil/coil'] += 1
    mesh.free()


parts()
floor(False)
floor(True)
rotate()
disc()
coil()
print('tests',dict(pairs),'checked',sum(pairs.values()),'failed',sum(errors.values()))
print('contacts',dict(errors))
if not OLD:
    assert not errors, errors
