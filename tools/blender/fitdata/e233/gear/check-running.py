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
BASE = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(BASE/'parts'), str(BASE)]
import train_kit as K
import e233_body as B
import e233_bogie as BG
import e233_underfloor as UF
import e231_coupler as CP
import e233_skirt as SK
import e231_bogie as old
import jr_axle as A

OLD = '--compare-old' in sys.argv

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


def floor(variant):
    """Swing two trucks per car around their pins. Include both the
    crew and service steps on the body and the conduits and couplers.
    In the game the trucks remain straight within each car.
    """
    total = 0
    for i in range(3):
        motor = i == 1
        label = (variant,i)
        floor = K.Part('underfloor')
        if OLD:
            import e231_underfloor as before
            if motor:
                before.underfloor_m(floor)
            else:
                before.underfloor_tc(floor, car='E230' if i==2 else 'E231')
        else:
            UF.underfloor(floor,variant,motor,i==2)
        pts = [K.G(p.co) for p in floor.bm.verts]
        n = UF._tris(floor)
        total += n
        print('floor', label, n, 'y min', min(p[1] for p in pts), 'lateral', max(abs(p[0]) for p in pts))
        assert min(p[1] for p in pts)>.130 and max(abs(p[0]) for p in pts)<1.405
        body = tree(floor.bm)
        floor.bm.free()
        coupling = B.UVPart('coupler')
        if not motor:
            SK.build(coupling,i==2)
            SK.coupler(coupling,10.04)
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
            if OLD:
                kind = 'DT61G' if motor else 'TR246M' if end>0 else 'TR246'
                old.bogie(truck,6.9*end,kind,facing=end)
            else:
                kind = 'DT71A' if motor else 'TR255' if end>0 else 'TR255A'
                BG.bogie(truck,6.9*end,kind,facing=end)
            total += UF._tris(truck)
            print('bogie',label,end,UF._tris(truck))
            # Look down at the pin, both seats, levelling valves and
            # the cable anchors. The rail must
            # not mask a missing mount, so sample the truck mesh alone.
            contact = tree(truck.bm)
            anchors = [(0.,0.)]
            for side in (-1,1):
                anchors.extend([(side*.93,0.),(side*.995,-side*.535)])
                if not motor and not OLD:
                    anchors.append((side*.981,side*1.452))

            gaps = []
            for x,z in anchors:
                hit = contact.ray_cast(K.B(x,1.15,(6.9+z)*end),K.B(0,-1,0))[0]
                if OLD and hit is None:
                    continue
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


def running():
    """Compare only pairs which should be clear. Axle ends in the
    bearings, fasteners on brackets and similar joints are intentional.
    Sample wheels and discs through one polygon interval at 32 phases.
    """
    wheels, discs, pads = BG._Acc(), BG._Acc(), BG._Acc()
    keys = ('tread','frame','drive','boxes','parking','spring','level','pickup','pickupA')
    parts = {k:BG._Acc() for k in keys if not OLD or k not in ('pickup','pickupA','level')}
    for z in (-A.AXLE_Z,A.AXLE_Z):
        if OLD:
            old._wheelset(wheels,z)
            old._disc(discs,z)
            old._brake_unit(parts['tread'],z)
            old._axle_box(parts['boxes'],z)
            old._drive(parts['drive'],z)
        else:
            A._wheelset(wheels,z,True,BG.SEGS_WHEEL)
            A._wheelset(discs,z,False,BG.SEGS_WHEEL)
            A._caliper(pads,z)
            A._brake_unit(parts['tread'],z)
            A._drive(parts['drive'],z)
            BG._box_body(parts['boxes'],z)
            BG._keeper(parts['boxes'],z)
    if OLD:
        old._side_frame(parts['frame'])
        old._cross_beams(parts['frame'])
        old._air_spring(parts['spring'])
        old._parking(parts['parking'])
        fixed = tree(discs.bm,lambda f:discs.names[f.material_index] in ('dark','frame'))
    else:
        BG._side_frame(parts['frame'])
        A._cross_beams(parts['frame'])
        A._air_spring(parts['spring'])
        A._levelling(parts['level'])
        A._parking(parts['parking'])
        BG._pickup(parts['pickup'],True)
        BG._pickup(parts['pickupA'],False)
        fixed = tree(pads.bm)
    groups = {k:tree(p.bm) for k,p in parts.items()}
    for i in range(32):
        def spin(count):
            r = Matrix.Rotation(radians(360*i/(count*32)),3,'X')
            def apply(p):
                c = K.B(0,A.AXLE_Y,A.AXLE_Z if p.y<0 else -A.AXLE_Z)
                return c+r@(p-c)
            return apply
        band = tree(wheels.bm,lambda f: abs(f.calc_center_median().x)>.47,
                    spin(old.SEGS_WHEEL if OLD else BG.SEGS_WHEEL))
        for name,stationary in groups.items():
            test('wheel/'+name,band,stationary,i)
        disc = tree(discs.bm,lambda f: discs.names[f.material_index]==('wheel' if OLD else 'disc'),spin(20))
        test('disc/pads',disc,fixed,i)
        test('wheel/pads',band,fixed,i)
    for a,b in [('tread','drive'),('drive','boxes'),('boxes','tread'),('parking','boxes'),
                ('spring','boxes'),('level','spring'),('level','boxes')]:
        if a in groups and b in groups:
            test(a+'/'+b,groups[a],groups[b],'fixed')
    if not OLD:
        for a in ('pickup','pickupA'):
            for b in ('level','spring','parking','frame'):
                test(a+'/'+b,groups[a],groups[b],'trailer')
    for p in list(parts.values())+[wheels,discs,pads]:
        p.bm.free()


def spring():
    if OLD:
        return
    mesh = A._coil(A.AXLE_Z)
    mesh.verts.index_update()
    indices = [set(v.index for v in f.verts) for f in mesh.faces]
    bvh = tree(mesh)
    hits = [(a,b) for a,b in bvh.overlap(bvh) if a < b and indices[a].isdisjoint(indices[b])]
    print('spring self-intersections',len(hits))
    pairs['spring/spring'] += 1
    if hits:
        errors['spring/spring'] += 1
    mesh.free()


for variant in ('chuo','keihin','keiyo','saikyo'):
    floor(variant)
running()
spring()
print('pairs',dict(pairs),'tested',sum(pairs.values()),'failed',sum(errors.values()),dict(errors))
if not OLD:
    import runpy
    runpy.run_path(str(Path(__file__).with_name('measure.py')))
    assert not errors, errors
