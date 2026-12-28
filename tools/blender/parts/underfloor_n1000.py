"""
Keikyu New 1000 series, 1st batch: the underfloor equipment of the motor car (Muc / Msc) and the pantograph trailer
(Tpu). A part module for the Blender model (train_kit.Part, the game's car frame, material prefix `uf_`).

  underfloor_motor_car(part, cab_at_plus_z=True)  car0 / car2: the traction container, CP and auxiliary cabinets
  underfloor_trailer_pantograph(part)             car1: SIV, battery box, air tanks, BCU
  underframe(part, z0, z1)                        cross members, pipes and conduits between the boxes
  add_materials(m)

Each returns the number of triangles it added. The two car functions call `underframe` for the whole car themselves
(`with_frame=False` leaves it out); the boxes hang below the mounting rails, 0.324 ≤ y ≤ 0.90 incl. bottom stiffeners.
`cab_at_plus_z=False` turns the car round (180° about the vertical axis, x → −x and z → −z), for the in-file test.
In the three-car build only car2 sets trailing=True. Its equipment is built facing the other way
because the game turns its root round and the actual cabinets face the same way in both motors.

Run directly with Blender it renders test images:
  blender -t 4 --background --factory-startup --python parts/underfloor_n1000.py -- <outdir> [--clay]

Figures and where they come from (reference photos of the contract's folder; "est." = estimated from known sizes):
- Equipment hangs from y = 0.90 (frame bottom) down to y = 0.34 (box bottom; the limit given was 0.30): photo 16
  (traction container on 1009) has the box bottom about 0.3 m above the rail head and its top at the sole bar; the
  container is ≈ 0.68 m high incl. mounting rails (est. from the door pocket in the same photo, ≈ 2 mm per pixel).
- Boxes are 2.56 m wide at most (x = ±1.28; the body is 2.83 m, the bogie zone is limited to ±1.30 by the brief); a
  box that only has lids on one side is 1.25 m deep (x from the side to the centre line); the opposite side holds
  other equipment: est., the photos only show one side each.
- Longitudinal positions: 1017 and 1024 (motors), 1018 and 1023 (trailers) on the sea side (+x, in
  train coordinates). See fitdata/keikyu/gear.py. Box A ≈ 3.35 m, dark olive-brown, grille at −z on both
  sides. On the opposite face the door split follows the 1009 close-up. Estimated height and depth.
- 8-car set: SL-22 compressor on both end motors, 150 kVA NC-EAT150A SIV on the second car.
  Cases on the far side of the car estimated from component photographs, space available and
  1001 and 1002 after renewal. Not a survey of the wiring or the as-built mountain side.
- Handles: lever latches (tapered catch 64 mm), hinge brackets and recessed pocket handles after photos
  05 and 16; plates are blank (no lettering or logos).
- Tanks: ∅ 0.30–0.40 m, domed ends, 2 straps each; the air tanks lie along z, the main reservoir across the car (est.).
- Frame: cross members every 1.2 m, 2 brake / air pipes (∅ 40 mm at x = ±0.55), 2 conduits (∅ 30 mm at x = ±0.646):
  est., photo 16 shows hangers, pipes and a conduit above the container (right end).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    import train_kit as K
except ImportError:
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    import train_kit as K

B = K.B
X = 1.28            # half width of the equipment
TOP = 0.90          # the boxes' top (the frame's lower edge)
BOT = 0.34          # the boxes' bottom

MATS = {
    # name: (colour, metallic, roughness)
    'uf_body': ('#5f5441', 0.35, 0.62),    # box shells: olive-brown paint (photos 16, 07)
    'uf_lid': ('#706550', 0.35, 0.55),     # lids, a shade lighter
    'uf_light': ('#9fa09b', 0.50, 0.45),   # CP and battery box: light stainless-like grey (photo 05)
    'uf_steel': ('#3a3a3b', 0.60, 0.55),   # frame, hangers, pipes, straps
    'uf_hw': ('#a4a7aa', 0.85, 0.32),      # latches, hinges, plates: bright steel
    'uf_dark': ('#141516', 0.20, 0.75),    # grille depth, pockets, cables
}


def add_materials(m):
    for name, (colour, metallic, rough) in MATS.items():
        if name not in m.mats:
            m.add(name, colour, metallic, rough)


# ---------------------------------------------------------------- primitives (game frame, flat shaded unless noted)
def _tris(part):
    return sum(len(f.verts) - 2 for f in part.bm.faces)


def _box(p, mat, x0, x1, y0, y1, z0, z1, c=0.0):
    """box with chamfered edges (one segment: flat faces stay flat)"""
    if x0 > x1:
        x0, x1 = x1, x0
    bm = bmesh.new()
    r = bmesh.ops.create_cube(bm, size=1.0)
    for v in r['verts']:
        v.co = B((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.z * (y1 - y0), (z0 + z1) / 2 - v.co.y * (z1 - z0))
    if c > 0:
        c = min(c, 0.4 * (x1 - x0), 0.4 * (y1 - y0), 0.4 * (z1 - z0))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=c, segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
    p.merge(bm, mat, smooth=False)


def _solid(p, mat, verts, faces, smooth=False):
    """convex solid from game-frame points; faces get outward normals"""
    bm = bmesh.new()
    vs = [bm.verts.new(B(*v)) for v in verts]
    cen = sum((Vector(v) for v in verts), Vector()) / len(verts)
    for f in faces:
        pts = [Vector(verts[i]) for i in f]
        n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
        fc = sum(pts, Vector()) / len(pts)
        idx = list(f) if n.dot(fc - cen) >= 0 else list(reversed(f))
        bm.faces.new([vs[i] for i in idx])
    p.merge(bm, mat, smooth)


def _extrude(p, mat, axis, poly, a0, a1):
    """a convex polygon extruded: axis 'x' → poly in (z, y) from x = a0 to a1; 'z' → poly in (x, y) from z = a0 to a1"""
    n = len(poly)
    if axis == 'x':
        verts = [(a0, y, z) for z, y in poly] + [(a1, y, z) for z, y in poly]
    else:
        verts = [(x, y, a0) for x, y in poly] + [(x, y, a1) for x, y in poly]
    faces = [list(range(n)), list(range(n, 2 * n))]
    faces += [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    _solid(p, mat, verts, faces)


def _ngon(cx, cy, r, n, rot=0.0):
    return [(cx + r * math.cos(rot + 2 * math.pi * i / n), cy + r * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)]


def _lathe(p, mat, axis, c, prof, n=16, smooth=True):
    """surface of revolution around a game axis through c; prof = [(t along the axis, radius)]; convex bodies only"""
    bm = bmesh.new()
    rings = []
    for t, r in prof:
        if r < 1e-9:
            pt = (c[0], c[1], c[2] + t) if axis == 'z' else (c[0] + t, c[1], c[2])
            rings.append([bm.verts.new(B(*pt))] * n)
            continue
        ring = []
        for j in range(n):
            a = 2 * math.pi * j / n
            u, v = r * math.cos(a), r * math.sin(a)
            pt = (c[0] + u, c[1] + v, c[2] + t) if axis == 'z' else (c[0] + t, c[1] + u, c[2] + v)
            ring.append(bm.verts.new(B(*pt)))
        rings.append(ring)
    cb = B(*c)
    for i in range(len(prof) - 1):
        for j in range(n):
            j1 = (j + 1) % n
            vs = []
            for v in (rings[i][j], rings[i][j1], rings[i + 1][j1], rings[i + 1][j]):
                if v not in vs:
                    vs.append(v)
            if len(vs) < 3:
                continue
            f = bm.faces.new(vs)
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - cb) < 0:
                f.normal_flip()
    p.merge(bm, mat, smooth)


def _pipe(p, mat, axis, centre, r, length, n=8):
    p.cylinder(mat, centre, r, length, axis=axis, segments=n, cap=False)


# ---------------------------------------------------------------- small hardware on a side face
# a face has its outward direction s (+1: x > 0, the left side) and sits at x = xf; "xo" is the surface of a panel on it
def _lever(p, s, xo, zc, yc, vertical=False):
    """lever latch: round base and a bar"""
    _extrude(p, 'uf_hw', 'x', [(z, y) for z, y in _ngon(zc, yc, 0.021, 6)], xo, xo + s * 0.007)
    if vertical:
        _box(p, 'uf_hw', xo + s * 0.007, xo + s * 0.024, yc - 0.045, yc + 0.030, zc - 0.009, zc + 0.009, c=0.003)
    else:
        _box(p, 'uf_hw', xo + s * 0.007, xo + s * 0.024, yc - 0.009, yc + 0.009, zc - 0.045, zc + 0.030, c=0.003)


def _pocket(p, s, xo, zc, yc, w=0.07, h=0.09):
    """recessed pocket handle: dark opening in a frame"""
    _box(p, 'uf_dark', xo, xo + s * 0.002, yc - h / 2, yc + h / 2, zc - w / 2, zc + w / 2)
    b = 0.010
    for z0, z1, y0, y1 in ((zc - w / 2 - b, zc - w / 2, yc - h / 2 - b, yc + h / 2 + b), (zc + w / 2, zc + w / 2 + b, yc - h / 2 - b, yc + h / 2 + b),
                           (zc - w / 2, zc + w / 2, yc + h / 2, yc + h / 2 + b), (zc - w / 2, zc + w / 2, yc - h / 2 - b, yc - h / 2)):
        _box(p, 'uf_steel', xo, xo + s * 0.010, y0, y1, z0, z1)


def _press(p, s, x, z, y, sections, cap, edges=range(4)):
    """Nested drawn rectangular sections against a solid backing.
    Each section gives the outward offset, width, height and material
    of the fold leading up to this section. No hidden backs or partitions.
    """
    prev = None
    for offset,w,h,mat in sections:
        row = [(x+s*offset, y+v*h, z+u*w*s)
               for u,v in ((.5,-.5),(-.5,-.5),(-.5,.5),(.5,.5))]
        if prev:
            for i in edges:
                p.face([prev[i-1],prev[i],row[i],row[i-1]],mat)
        prev = row
    if cap:
        p.face(prev,cap)


def _tongue(p, s, xo, zc, yc, vertical=False):
    """Lever catch with a wider socket at the short end of a tapered tongue."""
    # A stepped, forged outline. Socket sits on a solid sheet on the back.
    tongue = [(-.043,-.005),(-.032,-.011),(.007,-.015),(.021,-.009),
              (.021,.009),(.007,.015),(-.032,.011),(-.043,.005)]
    if vertical:
        tongue = [(-v,u) for u,v in tongue]
    def edge(t):
        return [(xo+s*t,yc+y,zc-s*z) for z,y in tongue]
    base, top = edge(-.001), edge(.015)
    for i in range(len(tongue)):
        p.face([base[i-1],base[i],top[i],top[i-1]],'uf_hw')
    p.face(top,'uf_hw')


def _recess(p, s, xo, zc, yc, w=.07, h=.09):
    _press(p,s,xo,zc,yc,[(-.001,w+.021,h+.021,None),(.013,w+.018,h+.018,'uf_steel'),
                          (.013,w,h,'uf_steel'),(.002,w-.006,h-.006,'uf_steel')],'uf_dark')


def _plate(p, s, xo, zc, yc, w=0.15, h=0.035, dark=False):
    """a blank name plate"""
    _box(p, 'uf_dark' if dark else 'uf_hw', xo, xo + s * 0.003, yc - h / 2, yc + h / 2, zc - w / 2, zc + w / 2)


def _lid(p, s, xf, z0, z1, y0, y1, mat='uf_lid', plates=0, pockets=None, levers=None, t=0.013, *, pressed=False, hinge_inset=None):
    """a raised lid panel with hinges on top, lever latches and optional pocket handles / plates"""
    w, h = z1 - z0, y1 - y0
    xo = xf + s * t
    if pressed:
        _press(p,s,xf,(z0+z1)/2,(y0+y1)/2,
               [(-.001,w+.014,h+.014,None),(.004,w+.014,h+.014,'uf_dark'),
                (.004,w,h,'uf_dark'),(t-.004,w,h,mat),(t,w-.008,h-.008,mat)],mat)
        latch, pocket = _tongue, _recess
        lz, hinge = min(0.07, w * 0.21), 0.21 * w
    else:
        _box(p, 'uf_dark', xf, xf + s * 0.004, y0 - 0.007, y1 + 0.007, z0 - 0.007, z1 + 0.007)      # the gap round the lid
        _box(p, mat, xf, xo, y0, y1, z0, z1, c=0.004)
        latch, pocket = _lever, _pocket
        lz, hinge = (0.07 if w >= 0.5 else 0.0), 0.12 * w + 0.04
    if levers is None:
        levers = 4 if w >= 0.5 else 2
    zc, yc = (z0 + z1) / 2, (y0 + y1) / 2
    top, bot = y1 - 0.07, y0 + 0.07
    if levers >= 4:
        for zz, yy in ((z0 + lz, top), (z1 - lz, top), (z0 + lz, bot), (z1 - lz, bot)):
            latch(p, s, xo, zz, yy)
    elif levers or not pressed:
        latch(p, s, xo, zc, top)
        latch(p, s, xo, zc, bot)
    if hinge_inset is not None:
        hinge = hinge_inset
    for zz in (z0 + hinge, z1 - hinge):      # two hinge brackets on the top edge
        _box(p, 'uf_steel', xf, xo + s * 0.006, y1 - 0.030, y1 + 0.012, zz - 0.025, zz + 0.025)
    if pockets is None:
        pockets = w >= 0.7
    if pockets:
        for zz in (z0 + 0.22 * w, z1 - 0.22 * w):
            pocket(p, s, xo, zz, yc - 0.06 * h)
    for k in range(plates):
        _plate(p, s, xo, zc, yc + h * 0.22 - k * 0.055, dark=bool(k % 2))


def _screen(p, s, xo, z0, z1, y0, y1, pitch, divider):
    """Two layers of thin strips. Return each long edge towards the
    backing plate. Their ends are buried in the frame, backs face the
    inside of the cabinet. Avoid square bar caps and internal faces.
    """
    nz, ny = round((z1-z0)/pitch), round((y1-y0)/pitch)
    wire = .004 if divider else .0035
    for i in range(1, nz):
        if divider and abs((i/nz-.5)*(z1-z0)) < .012:
            continue
        z = z0+(z1-z0)*i/nz
        h = y1-y0+.002
        _press(p, s, xo, z, (y1+y0)/2,
               [(-.006,wire,h,None),(-.002,wire,h,'uf_steel')], 'uf_steel', (0,2))
    for i in range(1, ny):
        y = y0+(y1-y0)*i/ny
        w = z1-z0+.002
        _press(p, s, xo, (z1+z0)/2, y,
               [(-.010,w,wire,None),(-.006,w,wire,'uf_steel')], 'uf_steel', (1,3))


def _grille(p, s, xf, z0, z1, y0, y1, pitch=0.042, depth=0.05, bar=0.032, divider=False, *, pressed=False):
    """a mesh-covered intake in a proud frame: frame bars, dark depth, real wire bars at the front"""
    xo = xf + s * depth
    if pressed:
        w,h = z1-z0,y1-y0
        inner = w-2*bar, h-2*bar
        _press(p,s,xf,(z0+z1)/2,(y0+y1)/2,
               [(-.002,w,h,None),(depth-.004,w,h,'uf_lid'),(depth,w-.008,h-.008,'uf_lid'),
                (depth,*inner,'uf_lid'),(.003,*inner,'uf_steel')],'uf_dark')
    else:
        _box(p, 'uf_dark', xf, xf + s * 0.004, y0, y1, z0, z1)
        for a0, a1, b0, b1 in ((z0, z0 + bar, y0, y1), (z1 - bar, z1, y0, y1), (z0 + bar, z1 - bar, y1 - bar, y1), (z0 + bar, z1 - bar, y0, y0 + bar)):
            _box(p, 'uf_lid', xf, xo, b0, b1, a0, a1, c=0.004)
    iz0, iz1, iy0, iy1 = z0 + bar, z1 - bar, y0 + bar, y1 - bar
    if pressed:
        _screen(p, s, xo, iz0, iz1, iy0, iy1, pitch, divider)
    else:
        nz, ny = int((iz1 - iz0) / pitch), int((iy1 - iy0) / pitch)
        wire = 0.004
        for k in range(1, nz):
            zz = iz0 + (iz1 - iz0) * k / nz
            _box(p, 'uf_steel', xo - s * 0.010, xo - s * 0.002, iy0, iy1, zz - wire / 2, zz + wire / 2)
        for k in range(1, ny):
            yy = iy0 + (iy1 - iy0) * k / ny
            _box(p, 'uf_steel', xo - s * 0.012, xo - s * 0.004, yy - wire / 2, yy + wire / 2, iz0, iz1)
    if divider:       # photo 07: a fatter vertical bar in the middle of each grille
        zc = (z0 + z1) / 2
        _box(p, 'uf_lid', xf, xo, iy0, iy1, zc - 0.012, zc + 0.012, c=0.003)


def _louvre(p, s, xf, z0, z1, y0, y1, n=12):
    """a louvred intake: frame and slanted slats (outer edge lower)"""
    xo = xf + s * 0.05
    _box(p, 'uf_dark', xf, xf + s * 0.004, y0, y1, z0, z1)
    b = 0.03
    for a0, a1, b0, b1 in ((z0, z0 + b, y0, y1), (z1 - b, z1, y0, y1), (z0 + b, z1 - b, y1 - b, y1), (z0 + b, z1 - b, y0, y0 + b)):
        _box(p, 'uf_lid', xf, xo, b0, b1, a0, a1, c=0.004)
    pitch = (y1 - y0 - 2 * b) / n
    for k in range(n):
        yk = y0 + b + pitch * (k + 0.5)
        poly = [(xf + s * 0.012, yk + 0.021), (xf + s * 0.012, yk + 0.015), (xf + s * 0.046, yk - 0.015), (xf + s * 0.046, yk - 0.009)]
        _extrude(p, 'uf_body', 'z', poly, z0 + b, z1 - b)


def _hangers(p, s, xf, z0, z1, zs, *, pressed=False):
    """mounting rail along the top edge of a face and hanger plates up to the frame"""
    # Plain rectangular stock on the small junction boxes.
    _box(p, 'uf_steel', xf, xf - s * 0.09, TOP, TOP + 0.04, z0 - 0.02, z1 + 0.02,
         c=0.0 if pressed else 0.004)
    for z in zs:
        _extrude(p, 'uf_steel', 'x', [(z - 0.055, TOP), (z + 0.055, TOP), (z + 0.03, TOP + 0.075), (z - 0.03, TOP + 0.075)],
                 xf - s * 0.014, xf)


def _bars(p, s, xf, zs, y0, y1, mat='uf_body', *, pressed=False):
    """vertical stiffener bars of a cabinet face, between the lids"""
    for z in zs:
        if pressed:
            h = y1-y0
            _press(p,s,xf,z,(y0+y1)/2,
                   [(-.001,.04,h,None),(.007,.04,h,mat),(.01,.034,h-.006,mat)],mat)
        else:
            _box(p, mat, xf, xf + s * 0.010, y0, y1, z - 0.02, z + 0.02, c=0.003)


def _flange(p, x0, x1, z0, z1, mat='uf_steel'):
    """the bottom flange of a big box (darker, brake dust)"""
    _box(p, mat, x0 - 0.01, x1 + 0.01, BOT - 0.004, BOT + 0.05, z0 - 0.01, z1 + 0.01, c=0.004)


def _run(p, mat, start, moves, r, n=8):
    """an axis-aligned pipe run: start (x, y, z), moves [(axis, delta)]; the segments overlap at the elbows"""
    cur = list(start)
    for axis, d in moves:
        i = 'xyz'.index(axis)
        end = list(cur)
        end[i] += d
        centre = tuple((a + b) / 2 for a, b in zip(cur, end))
        _pipe(p, mat, axis, centre, r, abs(d) + 2 * r, n)
        cur = end
    return cur


def _tank(p, centre, r, length, axis, straps=(-0.3, 0.3), n=14, mat='uf_body'):
    """air tank with domed ends, straps and hanger bars up to the frame"""
    d = 0.42 * r
    half = length / 2
    prof = [(-half + d * (1 - math.cos(a)), r * math.sin(a)) for a in (0, 0.5, 1.0, 1.35, math.pi / 2)]
    prof += [(-t, rr) for t, rr in reversed(prof[:-1])]
    prof = [(t, rr) for t, rr in prof]
    prof = sorted(prof, key=lambda q: q[0])
    _lathe(p, mat, axis, centre, prof, n=n, smooth=True)
    # drain boss at the low end and a valve stub on top
    for k in straps:
        t0 = k * length
        prof_s = [(t0 - 0.03, r), (t0 - 0.03, r + 0.012), (t0 + 0.03, r + 0.012), (t0 + 0.03, r)]
        _lathe(p, 'uf_steel', axis, centre, prof_s, n=n, smooth=False)
        cx, cy, cz = centre
        if axis == 'z':
            _box(p, 'uf_steel', cx - 0.02, cx + 0.02, cy + r * 0.7, TOP, cz + t0 - 0.015, cz + t0 + 0.015)
        else:
            _box(p, 'uf_steel', cx + t0 - 0.015, cx + t0 + 0.015, cy + r * 0.7, TOP, cz - 0.02, cz + 0.02)
    cx, cy, cz = centre
    if axis == 'z':
        _box(p, 'uf_steel', cx - 0.025, cx + 0.025, cy - r - 0.03, cy - r + 0.005, cz + half * 0.6 - 0.025, cz + half * 0.6 + 0.025)
    else:
        _box(p, 'uf_steel', cx + half * 0.6 - 0.025, cx + half * 0.6 + 0.025, cy - r - 0.03, cy - r + 0.005, cz - 0.025, cz + 0.025)


def _cable_box(p, s, x0, x1, y0, y1, z0, z1, lids=2, mat='uf_body', lidmat='uf_lid', *, pressed=False):
    """a small junction box with lids on its outer face"""
    _box(p, mat, x0, x1, y0, y1, z0, z1, c=0.008)
    xf = x1 if s > 0 else x0
    n = max(1, lids)
    zw = (z1 - z0 - 0.04) / n
    for k in range(n):
        a = z0 + 0.02 + k * zw
        _lid(p, s, xf, a + 0.01, a + zw - 0.01, y0 + 0.04, y1 - 0.04, mat=lidmat, levers=2, pockets=False, pressed=pressed)
    _hangers(p, s, xf, z0, z1, (z0 + 0.06, z1 - 0.06), pressed=pressed)


# ---------------------------------------------------------------- the frame between the boxes
def _frame(p, z0, z1, *, th2100=False):
    # Other builders use this frame for their own wheelbase and conduit runs.
    conduit = 0.646 if th2100 else 1.22
    # cross members (I section), every 1.2 m
    k0, k1 = math.ceil(z0 / 1.2 - 1e-9), math.floor(z1 / 1.2 + 1e-9)
    for k in range(k0, k1 + 1):
        if th2100 and abs(k) == 5:  # two air springs bear directly against the body
            continue
        z = k * 1.2
        _box(p, 'uf_steel', -X, X, 0.915, 0.955, z - 0.004, z + 0.004)
        _box(p, 'uf_steel', -X, X, 0.955, 0.972, z - 0.05, z + 0.05)
        _box(p, 'uf_steel', -X, X, 0.898, 0.915, z - 0.05, z + 0.05)
        for x in (-0.55, 0.55):         # pipe clamps
            _box(p, 'uf_steel', x - 0.028, x + 0.028, 0.894, 0.936, z - 0.012, z + 0.012)
        for x in (-conduit, conduit):         # conduit clamps
            _box(p, 'uf_steel', x - 0.022, x + 0.022, 0.912, 0.948, z - 0.012, z + 0.012)
    L = z1 - z0
    zc = (z0 + z1) / 2
    for x in (-0.55, 0.55):
        _pipe(p, 'uf_steel', 'z', (x, 0.915, zc), 0.020, L, n=8)
    for x in (-conduit, conduit):
        _pipe(p, 'uf_dark', 'z', (x, 0.93, zc), 0.015, L, n=8)
    # a cable tray along the centre line
    _box(p, 'uf_dark', -0.10, 0.10, 0.905, 0.95, z0, z1)


def underframe(part, z0, z1):
    tmp = K.Part('uf_tmp')
    _frame(tmp, z0, z1, th2100=True)
    return _emit(part, tmp, False)


def _emit(part, tmp, rotate):
    """copy tmp's faces into part (rotated half a turn about the vertical axis when asked); returns the triangles"""
    n = _tris(tmp)
    vmap = {}
    names = tmp.slots
    for v in tmp.bm.verts:
        co = v.co.copy()
        if rotate:
            co.x, co.y = -co.x, -co.y        # Blender (x, y, z) = game (x, −z, y): the half turn negates x and y
        vmap[v] = part.bm.verts.new(co)
    for f in tmp.bm.faces:
        nf = part.bm.faces.new([vmap[v] for v in f.verts])
        nf.material_index = part.slot(names[f.material_index])
        nf.smooth = f.smooth
    tmp.bm.free()
    return n


# ---------------------------------------------------------------- 1st-series underfloor layout
def _lead(p, path, r=0.017, mat='uf_dark'):
    """Swept hose with both ends inside the fittings."""
    from roof_n1000 import _Mesh, tube
    tube(_Mesh(p), mat, path, r, seg=5, caps=(False, False))


def _junctions(p):
    # Both end plates carry junction boxes behind the couplers' hoses.
    for z in (-7.97, 7.97):
        for s in (-1, 1):
            _cable_box(p, s, min(s*.55, s*.98), max(s*.55, s*.98), .655, TOP, z-.157, z+.157, lids=1, pressed=True)
            _lead(p, [(s*.55,.76,z),(s*.46,.756,z),(s*.41,.77,z),(s*.37,.82,z),
                      (s*.35,.88,z),(s*.35,.954,z)], .018)


def _blade(p, z, bottom, w=.2):
    """A narrow case whose cover wraps around the ends."""
    a, b = z-w/2, z+w/2
    _box(p, 'uf_body', .48, 1.214, bottom, TOP, a, b, c=.009)
    _box(p, 'uf_lid', 1.21, 1.232, bottom+.015, TOP-.013, a+.003, b-.003, c=.004)
    _hangers(p, 1, 1.214, a, b, (z,))
    for y in (bottom+.083, TOP-.065):
        _box(p, 'uf_steel', 1.112, 1.241, y-.014, y+.014, a-.009, b+.009)


def _container_lids(p, x):
    """The four non-identical doors in the close-up of 1009. Locate
    the latches by their centres, in metre stations on the complete box.
    The two handles on a wide cover sit close to its ends.
    """
    xo = x-.013
    for a, b, plates, locks, grips in [
            (-.219, 1.009, 2, (-.174,.340,.969), (-.084,.877)),
            (1.071, 1.647, 1, (1.101,1.613), (1.186,1.526)),
            (1.680, 2.234, 0, (1.706,2.197), (1.784,2.113)),
            (2.287, 2.523, 0, (2.324,2.495), ())]:
        _lid(p,-1,x,a,b,.368,.805,plates=plates,levers=0,pockets=False,pressed=True,
             hinge_inset=min(.092,(b-a)*.18))
        for z in locks:
            for y in ((.473,.688) if not grips else (.410,.758)):
                _tongue(p,-1,xo,z,y,vertical=not grips)
            if grips and z in (locks[0],locks[-1]):
                _tongue(p,-1,xo,z,.572,vertical=True)
        for z in grips:
            _recess(p,-1,xo,z,.514,.066,.106)


def _traction(p):
    """Grilles at the same end of the box in the *train* frame, different
    doors on the two sides. 1017 and 1024 for +x, close-up of 1009 for −x.
    """
    a, b, xf = -.787, 2.560, 1.219
    _box(p, 'uf_body', -xf, xf, BOT, .825, a, b, c=.012)
    _flange(p, -xf, xf, a, b)
    for z in (-.262, 1.05, 2.35):
        _box(p, 'uf_steel', -1.06, 1.06, BOT-.016, BOT-.002, z-.03, z+.03)
        _box(p, 'uf_steel', -1.075, 1.075, .812, .958, z-.055, z+.055)
    for s in (-1, 1):
        x = s * xf
        # Mesh over dark vanes. Short plinth, visible strip of light above the box.
        _grille(p, s, x, -.776, -.279, .392, .816, pitch=.016, depth=.043, bar=.023, pressed=True)
        _box(p, 'uf_lid', x, x+s*.044, .354, .392, -.776, -.279)
        divisions = (-.261,1.05,2.345) if s>0 else (-.261,1.037,2.262)
        for z in divisions:
            _extrude(p, 'uf_steel', 'z', [(x,.798),(x-s*.118,.815),(x-s*.20,.951),(x,.951)], z-.023,z+.023)
        for z in (-.750, -.326):
            _box(p, 'uf_steel', x-.014, x+.014, .80, .959, z-.017,z+.017)
        _bars(p, s, x, divisions, .353, .81, pressed=True)
        if s < 0:
            _container_lids(p, x)
        else:
            for a,b,plates in [(-.231,1.020,1),(1.08,2.314,2)]:
                _lid(p,s,x,a,b,.376,.79,plates=plates,pressed=True)
                for z in (a+.045,b-.045):
                    _tongue(p,s,x+s*.013,z,.566,vertical=True)
    # Service leads behind both ends, including the low loop on 1009.
    for x in (-1.083, -.96, .585, .737):
        _lead(p, [(x,.521,2.54),(x,.519,2.627),(x,.487,2.68),(x,.441,2.708),
                  (x,.423,2.742),(x,.44,2.779),(x,.493,2.789),(x,.576,2.745),
                  (x,.716,2.675),(x,.814,2.651),(x,.962,2.652)], .018)
        _lead(p, [(x,.603,-.77),(x,.605,-.90),(x,.63,-.98),
                  (x,.7,-1.025),(x,.83,-1.05),(x,.959,-1.05)], .022)
    _lead(p, [(-1.22,.952,-.37),(-1.22,.87,-.37),(-1.237,.843,-.398),
              (-1.245,.84,-.446),(-1.245,.84,-.734),(-1.23,.83,-.809),
              (-1.17,.79,-.855),(-1.06,.785,-.855),(-1.06,.785,-.771)], .011, 'uf_steel')


def _handle(p, x, z, y):
    """Pull handle attached at both ends, with daylight behind the grip."""
    _lead(p, [(x+.005,y-.064,z),(x-.023,y-.064,z),(x-.037,y-.051,z),
              (x-.037,y+.051,z),(x-.023,y+.064,z),(x+.005,y+.064,z)], .012)


def _compressor(p):
    # SL-22 on the mountain side, with a hinged door and a bolted panel.
    # Proportions and fittings from bg02, extent estimated from 1001b.
    x, a, b = -1.221, -3.253, -1.804
    _box(p, 'uf_light', x, -.137, .367, TOP, a, b, c=.012)
    _flange(p, x, -.137, a, b)
    _lid(p,-1,x,a+.021,-2.548,.396,.868,mat='uf_light',levers=0,pockets=False, pressed=True)
    for z in (-3.145,-2.63):
        _handle(p,x-.013,z,.652)
    for z in (-3.08,-2.679):
        _tongue(p,-1,x-.013,z,.442)
    _box(p,'uf_light',x-.012,x,.396,.868,-2.531,b-.017,c=.003)
    for z in (-2.487,-2.18,-1.873):
        for y in (.425,.852):
            _extrude(p,'uf_steel','x',_ngon(z,y,.011,6),x-.018,x-.012)
    for z in (-2.512,-1.854):
        _extrude(p,'uf_steel','x',_ngon(z,.625,.010,6),x-.018,x-.012)
    for z,w,h in [(-2.911,.081,.108),(-2.183,.096,.069)]:
        _plate(p,-1,x-.013,z,.637,w=w,h=h,dark=True)
    # Air slots on the end, not on the access door.
    for i in range(13):
        y = .436 + i*.032
        _extrude(p, 'uf_body', 'x', [(b,y+.009),(b,y+.014),(b+.018,y+.003),(b+.018,y-.002)],
                 -1.15,-.626)
    _hangers(p,-1,x,a,b,(-3.155,-1.907))
    _cable_box(p,-1,-1.137,-.419,.428,TOP,-4.067,-3.562,lids=1, pressed=True)
    _cable_box(p,-1,-1.107,-.358,.492,TOP,-1.601,-.997,lids=1, pressed=True)
    for x in (-.712,-.815,-.921):
        _lead(p, [(x,.72,-3.231),(x,.714,-3.309),(x,.684,-3.366),(x,.603,-3.422),
                  (x,.56,-3.488),(x,.596,-3.55),(x,.635,-3.604)], .021)
    _lead(p, [(-.55,.555,-1.857),(-.55,.555,-1.741),(-.55,.587,-1.702),
              (-.55,.645,-1.676),(-.55,.923,-1.676)], .019, 'uf_steel')
    _pipe(p, 'uf_hw', 'y', (-.55,.745,-1.676), .032, .074)



def _muc(p, trailing):
    _traction(p)
    _compressor(p)
    # Seven cases at the stations measured on 1017 and 1024.
    _blade(p, 4.203, .367)
    _cable_box(p, 1, .253, 1.231,.402, TOP, 3.44,4.010,lids=1, pressed=True)
    _cable_box(p, 1, .492, 1.184,.504, TOP, 2.823,3.239,lids=1, pressed=True)
    _blade(p, -1.442,.354,.232)
    _cable_box(p, 1, .242,1.256,.393, TOP, -2.499,-1.728,lids=1, pressed=True)
    _box(p, 'uf_body', .285,1.219,.356,TOP,-3.362,-2.684,c=.011)
    _lid(p, 1, 1.219,-3.323,-2.723,.404,.845,levers=4, pressed=True)
    _hangers(p, 1, 1.219,-3.362,-2.684,(-3.27,-2.78))
    if not trailing:
        # Pressed vents across the lid of the forward cabinet.
        for i in range(7):
            z = -3.195 + i*.057
            _box(p,'uf_dark',1.231,1.237,.558,.696,z-.014,z+.014)
            _box(p,'uf_lid',1.231,1.249,.686,.704,z-.023,z+.023)
    _cable_box(p, 1, .185,1.219,.354,TOP,-4.180,-3.548,lids=1, pressed=True)
    _cable_box(p, -1, -1.19,-.047,.492,TOP,2.867,3.39,lids=1, pressed=True)
    for x in (-.926,-.435):
        _tank(p, (x,.656,3.843), .184,.756,'z',straps=(-.24,.24),n=12)
        _lead(p, [(x,.675,3.29),(x,.678,3.395),(x,.656,3.439),(x,.656,3.536)], .014,'uf_steel')
        _lead(p, [(x,.809,3.847),(x,.863,3.847),(.5*x-.275,.896,3.847),
                  (-.55,.916,3.847)],.013,'uf_steel')
    _tank(p, (.188,.734,-1.064), .145,.703,'x',n=12)
    _lead(p, [(.292,.698,-1.057),(.306,.660,-1.169),(.324,.645,-1.231),
              (.339,.643,-1.298),(.339,.643,-1.767)], .014,'uf_steel')


def underfloor_motor_car(part, cab_at_plus_z=True, with_frame=True, *, trailing=False):
    tmp = K.Part('uf_tmp')
    _muc(tmp, trailing)
    n = _emit(part, tmp, (not cab_at_plus_z) != trailing)
    ends = K.Part('uf_ends')
    _junctions(ends)
    if with_frame:
        _frame(ends, -8.3, 8.2, th2100=True)
    return n + _emit(part, ends, not cab_at_plus_z)


# ---------------------------------------------------------------- the pantograph trailer
def _tpu(p):
    # Mountain side. NC-EAT150A with two heat exchanger screens, based
    # on the older close-up. The refitted 1002 gives approximate stations.
    x = -1.218
    _box(p,'uf_body',x,-.055,.376,TOP,-.247,2.654,c=.012)
    _box(p,'uf_steel',x-.012,-.04,.365,.392,-.257,2.662,c=.005)
    _box(p,'uf_light',x-.016,x,.403,.88,-.236,.322,c=.006)
    for z in (-.211,.296):
        for y in (.451,.562,.685,.818):
            _extrude(p,'uf_steel','x',_ngon(z,y,.012,6),x-.022,x-.016)
    for a in (.373,1.087):
        _grille(p,-1,x,a,a+.678,.482,.870,pitch=.017,divider=True,bar=.024, pressed=True)
    for z in (.381,1.066,1.76):
        _box(p,'uf_steel',x-.008,-.17,.38,.487,z-.010,z+.010)
    _lid(p,-1,x,1.817,2.624,.401,.886,plates=3,pockets=False,levers=0,pressed=True,hinge_inset=.113)
    for z in (1.936,2.126,2.452):
        _tongue(p,-1,x-.013,z,.430)
    for z in (1.943,2.503):
        _handle(p,x-.013,z,.638)
    _bars(p,-1,x,(.350,1.788),.422,.86,pressed=True)
    _hangers(p,-1,x,-.247,2.654,(-.179,.359,1.067,1.789,2.557))
    _box(p,'uf_body',-1.166,-.109,.422,TOP,-1.831,-.355,c=.009)
    _lid(p,-1,-1.166,-1.798,-.387,.456,.86,pockets=False,plates=1, pressed=True)
    _hangers(p,-1,-1.166,-1.83,-.355,(-1.699,-.481))
    # Battery cases visible from the sea side of 1018.
    x = 1.238
    _box(p,'uf_light',.078,x,.355,TOP,-.848,1.234,c=.010)
    _flange(p,.083,x,-.848,1.234)
    _hangers(p,1,x,-.848,1.234,(-.807,-.247,.478,1.152))
    for z in (-.247,.478):
        _box(p,'uf_steel',x-.022,x+.012,.368,.885,z-.010,z+.010)
        for y in (.481,.781):
            _tongue(p,1,x+.012,z,y)
    for a,b in ((-.823,-.268),(-.225,.457)):
        _lid(p,1,x,a,b,.402,.853,mat='uf_light',levers=0,pockets=False, pressed=True)
    _lid(p,1,x,.509,1.201,.415,.856,mat='uf_light',plates=1,pockets=True, pressed=True)
    _cable_box(p,1,.192,1.223,.398,TOP,1.326,1.897,lids=1,mat='uf_light',lidmat='uf_light', pressed=True)
    _cable_box(p,1,.246,1.228,.367,TOP,2.067,2.761,lids=1, pressed=True)
    _blade(p,4.003,.429)
    _blade(p,-2.152,.377,.262)
    _cable_box(p,1,.166,1.246,.366,TOP,-3.409,-2.761,lids=1, pressed=True)
    _cable_box(p,1,.282,1.112,.451,TOP,-4.072,-3.563,lids=1, pressed=True)
    # Air reservoirs and stowage at both ends. Supply lines to the cabinets.
    for s in (-1,1):
        _cable_box(p,-1,-1.216,-.759,.411,TOP,s*3.755-.119,s*3.755+.119,lids=1, pressed=True)
        _cable_box(p,-1,-1.15,-.81,.480,TOP,s*3.218-.173,s*3.218+.173,lids=1, pressed=True)
        _tank(p,(-.411,.675,s*3.434),.164,1.165,'z',n=12)
        _lead(p,[(-.41,.685,s*2.951),(-.41,.703,s*2.803),(-.453,.734,s*2.767),
                 (-.528,.776,s*2.753),(-.55,.828,s*2.754),(-.55,.918,s*2.754)],.017,'uf_steel')
    _tank(p,(.518,.726,-1.405),.137,.986,'z',n=12)
    _lead(p,[(.546,.74,-1.81),(.546,.747,-1.944),(.55,.778,-1.968),(.55,.91,-1.981)],.014,'uf_steel')
    _tank(p,(.634,.769,3.312),.113,1.026,'z',n=12)
    for x in (.856,1.044):
        for a,b in ((1.226,1.34),(1.878,2.092),(-2.036,-2.822),(-3.388,-3.628),(2.749,3.923)):
            _lead(p,[(x,.738,a),(x,.721,.75*a+.25*b),(x,.71,.5*(a+b)),
                     (x,.721,.25*a+.75*b),(x,.739,b)],.018)


def underfloor_trailer_pantograph(part, with_frame=True):
    tmp = K.Part('uf_tmp')
    _tpu(tmp)
    _junctions(tmp)
    if with_frame:
        _frame(tmp, -8.3, 8.3, th2100=True)
    return _emit(part, tmp, False)


# ================================================================ test harness (Blender only)
def _placeholders(mats):
    """body, rails, bogies at z = ±6.0 ± 1.05"""
    m = mats
    m.add('ph_body', '#c8102e', 0.0, 0.4)
    m.add('ph_steel', '#555a60', 0.7, 0.5)
    m.add('ph_rail', '#6e5f55', 0.6, 0.5)
    m.add('ph_sleeper', '#4a4a48', 0.0, 0.9)
    body = K.Part('ph_body')
    body.box('ph_body', -1.415, 1.415, 1.0, 3.6, -8.75, 8.75)
    p = K.Part('placeholders')
    for x in (-0.75, 0.75):
        p.box('ph_rail', x - 0.0315, x + 0.0315, 0.0, 0.16, -30, 30)
    for k in range(-50, 51):
        p.box('ph_sleeper', -1.3, 1.3, 0.0, 0.14, k * 0.6 - 0.1, k * 0.6 + 0.1)
    for bz in (-6.0, 6.0):
        for dz in (-1.05, 1.05):
            for x in (-0.75, 0.75):
                p.cylinder('ph_steel', (x, 0.43, bz + dz), 0.43, 0.13, axis='x', segments=28)
            p.cylinder('ph_steel', (0, 0.43, bz + dz), 0.06, 1.7, axis='x', segments=10)
        for x in (-0.92, 0.92):
            p.box('ph_steel', x - 0.05, x + 0.05, 0.50, 0.80, bz - 1.5, bz + 1.5)
        p.box('ph_steel', -0.9, 0.9, 0.55, 0.75, bz - 0.2, bz + 0.2)
        for dz in (-1.05, 1.05):          # a motor-like block on each axle
            p.box('ph_steel', -0.35, 0.35, 0.28, 0.58, bz + dz - 0.2, bz + dz + 0.2)
    return p, body


def _render(path, eye, target, lens, size=(1600, 760), samples=40):
    scene = bpy.context.scene
    cam = scene.camera
    cam.location = B(*eye)
    cam.rotation_euler = (B(*target) - B(*eye)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.cycles.samples = samples
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def _setup_scene(clay):
    scene = bpy.context.scene
    world = bpy.data.worlds.new('sky')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.42, 0.52, 0.68, 1.0)
    bg.inputs['Strength'].default_value = 0.9
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=120)
    me = bpy.data.meshes.new('ground')
    bm.to_mesh(me)
    g = bpy.data.objects.new('ground', me)
    scene.collection.objects.link(g)
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = K.srgb('#6b6862')
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
    me.materials.append(gm)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.data.angle = math.radians(3)
    sun.rotation_euler = (math.radians(45), 0, math.radians(-35))
    scene.collection.objects.link(sun)
    # a soft fill from the other side so that both flanks read
    fill = bpy.data.objects.new('fill', bpy.data.lights.new('fill', 'SUN'))
    fill.data.energy = 1.2
    fill.data.angle = math.radians(20)
    fill.rotation_euler = (math.radians(55), 0, math.radians(145))
    scene.collection.objects.link(fill)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = 'CYCLES'
    scene.cycles.use_denoising = True
    scene.cycles.device = 'CPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 4
    scene.view_settings.view_transform = 'Standard'
    scene.cycles.max_bounces = 4


def _check(part):
    """print the extents of what was built, in the game frame"""
    pts = [K.G(v.co) for v in part.bm.verts]
    ys = [q[1] for q in pts]
    print('  y range %.3f .. %.3f' % (min(ys), max(ys)))
    print('  z range %.3f .. %.3f' % (min(q[2] for q in pts), max(q[2] for q in pts)))
    print('  x range %.3f .. %.3f' % (min(q[0] for q in pts), max(q[0] for q in pts)))
    zone = [q for q in pts if 4.4 < abs(q[2]) < 7.6]
    print('  bogie zone: max |x| %.3f, max y %.3f, min y %.3f' % (max(abs(q[0]) for q in zone), max(q[1] for q in zone), min(q[1] for q in zone)))


def _main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    outdir = argv[0] if argv else '/tmp'
    clay = '--clay' in argv
    only = [a for a in argv[1:] if not a.startswith('--')]
    os.makedirs(outdir, exist_ok=True)
    K.clear_scene()
    _setup_scene(clay)
    m = K.Materials()
    add_materials(m)
    ph, body = _placeholders(m)
    if clay:
        for name, mat in m.mats.items():
            if name.startswith('uf_'):
                mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = K.srgb('#b0aca4')
                mat.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.0
                mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.7
    ph.build(None, m.mats)
    bodyobj = body.build(None, m.mats)
    cars = {}
    for name, fn in (('muc', lambda t: underfloor_motor_car(t, True)), ('tpu', underfloor_trailer_pantograph),
                     ('msc', lambda t: underfloor_motor_car(t, False, trailing=True))):
        if only and name not in only:
            continue
        part = K.Part('uf_' + name)
        n = fn(part)
        print('TRIANGLES', name, n)
        _check(part)
        cars[name] = part.build(None, m.mats)
    tag = '_clay' if clay else ''
    views = {
        # name: (eye, target, lens)
        'right': ((-17.0, 0.55, 0.0), (0.0, 0.85, 0.0), 70),
        'left': ((17.0, 0.55, 0.0), (0.0, 0.85, 0.0), 70),
        'q_right': ((-13.0, 0.8, 11.0), (-0.8, 0.65, 0.8), 50),
        'q_left': ((13.0, 0.8, 11.0), (0.8, 0.65, 0.8), 50),
        'q_right2': ((-13.0, 0.8, -11.0), (-0.8, 0.65, -0.8), 50),
        'q_left2': ((13.0, 0.8, -11.0), (0.8, 0.65, -0.8), 50),
        'top': ((0.0, 14.0, 0.1), (0.0, 0.0, 0.0), 40),
        'top_a': ((-5.0, 6.0, 8.0), (0.0, 0.6, 0.0), 40),
        'close_r': ((-6.5, 0.6, 1.0), (-1.3, 0.62, 0.0), 40),
        'close_l': ((6.5, 0.6, 1.0), (1.3, 0.62, 0.0), 40),
    }
    want = os.environ.get('UF_VIEWS')
    for name, obj in cars.items():
        for other, o in cars.items():
            o.hide_render = other != name
        for vn, (eye, tgt, lens) in views.items():
            if want and vn not in want.split(','):
                continue
            bodyobj.hide_render = vn.startswith('top')
            _render(os.path.join(outdir, f'{name}_{vn}{tag}.png'), eye, tgt, lens, samples=36)


if __name__ == '__main__':
    _main()
