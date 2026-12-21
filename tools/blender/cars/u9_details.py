"""
Details of the U9 on the shell: mirrors, lamps, the black bumper sections, splitter, diffuser, the Xtreme's wing,
emblems.

Measured on the Commons photos (fitdata/u9/ref/list.json) with the solved cameras (fitdata/u9/fit/): outlines traced on
the photos (fitdata/u9/traces.json) are carried onto the body by rays from those cameras (tools/trace3d.py) and kept
here in the design frame (u9_data.py). The mirror head from c12 (head-on, 0.21 m across, top at y 1.01), its centre
triangulated from c00, c12 and c14.
"""
import math

import bmesh
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

import u9_kit as K
import u9_body as BD
import u9_data as D


def loft(part, mat, sections, cap=True, smooth=True):
    """faces between closed rings of game points (same count); fans close the ends"""
    vs = part.grid(sections, mat, smooth=smooth, closed=True)
    if cap:
        idx = part.slot(mat)
        for ring, rev in ((vs[0], True), (vs[-1], False)):
            c = part.vert(sum((K.G(v.co) for v in ring), Vector()) / len(ring))
            n = len(ring)
            for k in range(n):
                q = [ring[k], ring[(k + 1) % n], c]
                if rev:
                    q.reverse()
                try:
                    f = part.bm.faces.new(q)
                except ValueError:
                    continue
                f.material_index = idx
                f.smooth = smooth
    return vs


def superellipse(cx, cy, rx, ry, n=20, p=3.0):
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n
        c, s = math.cos(a), math.sin(a)
        out.append((cx + rx * math.copysign(abs(c) ** (2 / p), c), cy + ry * math.copysign(abs(s) ** (2 / p), s)))
    return out


# ------------------------------------------------------------------ projection frames and patches on the surface
class Frame:
    """a projection frame: centre c (game), outward direction d, e1 across (u), e2 = d x e1 (v)"""

    def __init__(self, c, d, e1):
        self.c = Vector(c)
        self.d = Vector(d).normalized()
        e1 = Vector(e1)
        self.e1 = (e1 - self.d * e1.dot(self.d)).normalized()
        self.e2 = self.d.cross(self.e1).normalized()

    def outward(self, face):
        return K.B(*self.d)

    def at(self, u, v, w=0.0):
        return self.c + self.e1 * u + self.e2 * v + self.d * w

    def uv(self, p):
        q = Vector(p) - self.c
        return (q.dot(self.e1), q.dot(self.e2))

    def hit(self, bvh, u, v, strict=False):
        p, n = K.project(bvh, self.at(u, v), self.d, back=1.2)
        if p is None:
            return (None, None) if strict else (self.at(u, v), self.d.copy())
        return p, n


def resample_closed(poly, step):
    """points every ~step along a closed 2-D outline (its corners kept)"""
    out = []
    n = len(poly)
    for i in range(n):
        a, b = Vector(poly[i]), Vector(poly[(i + 1) % n])
        k = max(1, int(math.ceil((b - a).length / step)))
        for j in range(k):
            out.append(tuple(a.lerp(b, j / k)))
    return out


def flat_patch(part, bvh, outline, fr, mat, lift=0.003, step=0.02, uvbox=None, holes=(), inset=0.0, lift_delta=None):
    """a patch on the surface inside a 2-D outline (any simple polygon, frame fr): constrained Delaunay over the outline
    and a grid of inner points, every vertex projected onto the body along -d and lifted along the normal; UVs planar
    in the frame, into uvbox (u0, v0, u1, v1). An optional lift_delta(y) varies the stand-off along the height.
    With inset, turn the edges back that far under the skin. Returns the outline's surface points."""
    def height(p):
        return lift + lift_delta(p.y) if lift_delta else lift

    ring = resample_closed(K.ccw(outline), step * 0.7)
    us = [p[0] for p in ring]
    vs = [p[1] for p in ring]
    u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs)
    pts = [Vector((u, v)) for u, v in ring]
    nb = len(pts)
    edges = [(i, (i + 1) % nb) for i in range(nb)]
    faces = [list(range(nb))]
    for h in holes:
        hr = resample_closed(h, step * 0.7)
        o = len(pts)
        pts += [Vector(q) for q in hr]
        edges += [(o + i, o + (i + 1) % len(hr)) for i in range(len(hr))]
    u = u0 + step * 0.5
    while u < u1:
        v = v0 + step * 0.5
        while v < v1:
            if K.inside((u, v), ring) and all(not K.inside((u, v), h) for h in holes):
                if min((Vector((u, v)) - q).length for q in pts[:nb]) > step * 0.45:
                    pts.append(Vector((u, v)))
            v += step
        u += step
    vco, _e, tris, _ov, _oe, _of = delaunay_2d_cdt(pts, edges, faces, 1, 1e-7)
    vco = list(vco)
    hits = [fr.hit(bvh, q.x, q.y, strict=True) for q in vco]
    keep = []
    for t in tris:
        c = sum((vco[i] for i in t), Vector((0, 0))) / len(t)
        if K.inside((c.x, c.y), ring) and not any(K.inside((c.x, c.y), h) for h in holes):
            keep.append(tuple(t))
    # where the surface turns away from the projection (a bumper's corner), a flat triangle between surface points cuts
    # under the curved surface by more than the lift and the paint shows through: such edges are halved (the midpoint
    # put on the surface) and their triangles split, up to three times
    for _ in range(3):
        mid = {}

        def mid_of(i, j):
            k = (min(i, j), max(i, j))
            if k not in mid:
                mid[k] = None
                pi, pj = hits[i][0], hits[j][0]
                if pi is not None and pj is not None and (pi - pj).length > 0.25 * step:
                    q = (vco[i] + vco[j]) * 0.5
                    h = fr.hit(bvh, q.x, q.y, strict=True)
                    if h[0] is not None:
                        sag = abs((h[0] - (pi + pj) * 0.5).dot(h[1]))
                        if sag > 0.4 * min(lift, height(h[0])):
                            vco.append(q)
                            hits.append(h)
                            mid[k] = len(vco) - 1
            return mid[k]

        split = []
        for a, b, c in keep:
            loop = []
            for i, j in ((a, b), (b, c), (c, a)):
                loop.append(i)
                m = mid_of(i, j)
                if m is not None:
                    loop.append(m)
            if len(loop) == 3:
                split.append((a, b, c))
                continue
            s = next(k for k, v in enumerate(loop) if v not in (a, b, c))   # fan from a midpoint: no flat triangle
            loop = loop[s:] + loop[:s]
            split += [(loop[0], loop[k], loop[k + 1]) for k in range(1, len(loop) - 1)]
        if len(split) == len(keep):
            break
        keep = split
    box = uvbox or (0, 0, 1, 1)
    vmap = []
    surf = []
    for p, n in hits:
        vmap.append(None if p is None else part.vert(p + n * height(p)))
        surf.append(p)
    idx = part.slot(mat)
    made = []
    for t in keep:
        # no surface under a corner (off the body), or the corners on different surfaces (a ray past an edge)
        if any(vmap[i] is None for i in t) or max((surf[t[i]] - surf[t[i - 1]]).length for i in range(3)) > 6 * step:
            continue
        try:
            f = part.bm.faces.new([vmap[i] for i in t])
        except ValueError:
            continue
        f.material_index = idx
        f.smooth = True
        made.append(f)
        for loop, i in zip(f.loops, t):
            q = vco[i]
            loop[part.uv].uv = (box[0] + (box[2] - box[0]) * (q.x - u0) / max(1e-9, u1 - u0),
                                box[1] + (box[3] - box[1]) * (q.y - v0) / max(1e-9, v1 - v0))
    part.bm.normal_update()
    # The opposite side and other panels can share this material. Orient
    # only this patch, in its own projection frame.
    for f in made:
        if f.normal.dot(fr.outward(f)) < 0:
            f.normal_flip()
    if inset:
        # Bring the exposed edge back into the panel below it, including
        # any midpoints added where the body turns away.
        rim = [(l.vert, l.link_loop_next.vert) for f in made for l in f.loops if l.edge.is_boundary]
        boundary = {v for pair in rim for v in pair}
        inner = {v: part.vert(p - n * inset) for v, (p, n) in zip(vmap, hits) if v in boundary}
        for a, b in rim:
            part.bm.edges.get((a, b)).smooth = False
            part.face([b, a, inner[a], inner[b]], mat)
    return surf


def strip(part, bvh, line, fr, width, mat, lift=0.0035, uv=(0.5, 0.5)):
    """a thin band on the surface along a 2-D polyline in frame fr (a lamp's light line, a shut line); all its UVs at
    one texel"""
    hits = [fr.hit(bvh, u, v, strict=True) for u, v in line]
    prev = None
    idx = part.slot(mat)
    for i, (p, n) in enumerate(hits):
        if p is None:
            prev = None
            continue
        a = hits[max(0, i - 1)][0] or p
        b = hits[min(len(hits) - 1, i + 1)][0] or p
        t = (b - a).normalized()
        s = t.cross(n).normalized() * (width / 2)
        q = (part.vert(p + s + n * lift), part.vert(p - s + n * lift))
        if prev is not None:
            try:
                f = part.bm.faces.new([prev[0], q[0], q[1], prev[1]])
            except ValueError:
                prev = q
                continue
            f.material_index = idx
            f.smooth = True
            if K.G(f.normal).dot(n) < 0:
                f.normal_flip()
            for loop in f.loops:
                loop[part.uv].uv = uv
        prev = q


def polyline(pts, n):
    """n points evenly along an open 2-D polyline"""
    d = [0.0]
    for i in range(1, len(pts)):
        d.append(d[-1] + math.dist(pts[i], pts[i - 1]))
    out = []
    j = 0
    for k in range(n):
        s = d[-1] * k / (n - 1)
        while j < len(d) - 2 and d[j + 1] < s:
            j += 1
        L = d[j + 1] - d[j]
        t = 0.0 if L <= 0 else (s - d[j]) / L
        out.append((pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t))
    return out


# ------------------------------------------------------------------ mirrors
MIR_X0, MIR_X1 = 0.83, 1.045
MIR_ZC, MIR_YC = 0.64, 0.952      # the head's centre triangulated (c00, c12, c14): z 0.64 .. 0.69
MIR_HZ, MIR_HY = 0.085, 0.052


def mirror(part, mats, s=1):
    """one mirror (s = 1 left, -1 right): the pod (paint) with the glass on its back face, and the stalk"""
    rows = []
    n = 14
    for k in range(n + 1):
        t = k / n
        env = max((1 - (2 * t - 1) ** 4) ** 0.35, 0.12)
        x = MIR_X0 + (MIR_X1 - MIR_X0) * t
        hz = MIR_HZ * env * (0.92 + 0.08 * t)
        hy = MIR_HY * env * (1.0 - 0.15 * t)
        yc = MIR_YC + 0.012 * t
        ring = superellipse(MIR_ZC, yc, hz, hy, n=20, p=2.6)
        rows.append([(s * x, y, z) for z, y in ring])
    mp = K.Part('mirror')
    loft(mp, mats['paint'], rows)
    bmesh.ops.recalc_face_normals(mp.bm, faces=mp.bm.faces)
    mp.bm.normal_update()
    gi = mp.slot(mats['chrome'])
    for f in mp.bm.faces:
        if K.G(f.normal).z < -0.75 and abs(K.G(f.calc_center_median()).x) > MIR_X0 + 0.02:
            f.material_index = gi
    part.absorb(mp)
    st = K.Part('stalk')
    a, b = Vector((s * 0.72, 0.885, 0.74)), Vector((s * 0.86, 0.935, 0.66))
    rows = []
    for k in range(6):
        c = a.lerp(b, k / 5)
        rows.append([(c.x, c.y + dy, c.z + dz) for dz, dy in superellipse(0, 0, 0.035, 0.010, n=12, p=2.2)])
    loft(st, mats['trim'], rows)
    bmesh.ops.recalc_face_normals(st.bm, faces=st.bm.faces)
    part.absorb(st)


# ------------------------------------------------------------------ lamps
def _frame_of(pts3, d, e1):
    c = sum((Vector(p) for p in pts3), Vector()) / len(pts3)
    return Frame(c, d, e1)


UV_FIN = (0.975, 0.875)            # the headlamp texture's light grey block (u9_textures)


def headlamps(part, mats, bvh):
    """the 'Gate of Time' lamps: one dark lens round the body-coloured blade (the eyebrow above it, the outer side and
    the lower 'gate' below), the light line along the eyebrow's lower edge, the gate's slanted light bars"""
    for s in (1, -1):
        P = [(s * x, y, z) for x, y, z in D.HL]
        fr = _frame_of(P, (s * D.HL_D[0], D.HL_D[1], D.HL_D[2]), (s, 0, 0))
        uv = [fr.uv(p) for p in P]
        if s < 0:
            uv = list(reversed(uv))
        flat_patch(part, bvh, uv, fr, mats['headlight'], lift=0.004, step=0.012, uvbox=D.HL_UV)
        # the light line just inside the outer contour: the upper arm's top edge, the outer side, the lower arm's bottom
        full = [fr.uv((s * x, y, z)) for x, y, z in D.HL]
        area = sum(full[i - 1][0] * full[i][1] - full[i][0] * full[i - 1][1] for i in range(len(full)))
        outer = polyline(full[:D.HL_OUTER], 60)
        line = []
        for i, (u, v) in enumerate(outer):
            a, b = outer[max(0, i - 1)], outer[min(len(outer) - 1, i + 1)]
            t = Vector((b[0] - a[0], b[1] - a[1])).normalized()
            nrm = Vector((-t.y, t.x)) * (1 if area > 0 else -1)          # toward the lens's inside
            line.append((u + nrm.x * 0.007, v + nrm.y * 0.007))
        strip(part, bvh, line[1:-1], fr, 0.005, mats['headlight'], lift=0.0065, uv=D.UV_WHITE)
        # the gate's fins: fine, light grey (c12: chrome fins in the dark lens, not white bars)
        for a3, b3 in D.HL_BARS:
            a, b = fr.uv((s * a3[0], a3[1], a3[2])), fr.uv((s * b3[0], b3[1], b3[2]))
            strip(part, bvh, polyline([a, b], 5), fr, 0.003, mats['headlight'], lift=0.0065, uv=UV_FIN)


def edging(part, bvh, fr, line, section, finishes, taper=False, smooth=False, sink=0.0):
    """Run a section (offset to the left, lift from the skin) along a panel.
    Sink the ends of a taper to finish the section inside the panel."""
    hits = [fr.hit(bvh, u, v, strict=True) for u, v in line]
    closed = line[0] == line[-1]
    adjacent = [hits[-2] if closed else hits[0], *hits, hits[1] if closed else hits[-1]]
    prev = None
    for i, (p, n) in enumerate(hits):
        if p is None:
            prev = None
            continue
        a, b = adjacent[i][0] or p, adjacent[i + 2][0] or p
        across = n.cross(b - a).normalized()
        scale = min(1.0, (min(i, len(line) - 1 - i) + 0.5) / 3) if taper else 1.0
        row = [p + across * (d * scale) + n * (h * scale - sink * (1 - scale)) for d, h in section]
        if prev and (row[0] - prev[0]).length < 0.10:
            for j, mat in enumerate(finishes):
                part.face([prev[j], row[j], row[j + 1], prev[j + 1]], mat, smooth=smooth, out=n)
        prev = row


def taillamp(part, mats, bvh):
    """the full-width band: one patch across the tail (left and right halves meet at the emblem)"""
    fr = Frame((0, 0, -2.3), (0, 0, -1), (-1, 0, 0))
    half = [(-x, y) for x, y, z in D.TL]           # frame u = -x
    full = half + [(-u, v) for u, v in reversed(half)]
    flat_patch(part, bvh, full, fr, mats['taillight'], lift=0.004, step=0.02, uvbox=(0, 0, 1, 1))
    # At grazing incidence the rear projection misses part of the tip. Line the traced
    # return from the side, underneath the existing light guide, to close the housing.
    for s in (-1, 1):
        side = Frame((s * 1.0, 0, 0), (s, 0, 0), (0, 0, 1))
        tip = [side.uv((s * x, y, z)) for x, y, z in D.TL[3:8]]
        # Extend the backing under the lower return to the same depth as the top edge.
        a, b = D.TL[7:9]
        t = (D.TL[3][2] - a[2]) / (b[2] - a[2])
        tip.append(side.uv((s * a[0], K.lerp(a[1], b[1], t), D.TL[3][2])))
        liner = K.Part('liner')
        flat_patch(liner, bvh, tip, side, mats['lens_smoke'], lift=.00145, step=.025)
        part.absorb(liner)
        # Pick up the outer two vertical prisms where the rear projection
        # falls short of the folded corner, below the emitting surface.
        high = K.pchip([(z, y) for _, y, z in D.TL[3:6]])
        low = K.pchip([(z, y) for _, y, z in D.TL[7:4:-1]])
        for z in (-2.112, -2.242):
            a, b = low(z), high(z)
            line = [side.uv((s, K.lerp(a, b, t), z)) for t in (.14, .50, .89)]
            edging(part, bvh, side, line,
                   [(-.022, .0011), (-.014, .0020), (.000, .0023), (.014, .0020), (.022, .0011)],
                   [mats['lens_smoke'], mats['lens_ruby'], mats['lens_ruby'], mats['lens_smoke']])
        # Span the two long jumps skipped by the rear-facing seal. Keep
        # the bead outside the lens, with a short return into the liner.
        seal = [side.uv((s, .917, -2.347)), *tip, side.uv((s, .806, -2.337))]
        line = polyline(seal if s > 0 else seal[::-1], 35)
        edging(part, bvh, side, line,
               [(-.0055, .0004), (-.003, .005), (-.0015, .006), (.0002, .003)],
               [mats['trim'], mats['lens_smoke'], mats['lens_ruby']], taper=True, smooth=True)
    # The tracing turns sharply away at the corners. Follow the rear-facing part of each edge,
    # keeping the rolled seal outside the illuminated bars and the thin return at the bottom.
    for path, upper in ((half[4::-1], True), (half[:6:-1], False)):
        left = polyline(path, 41)
        right = [(-u, v) for u, v in reversed(left)]
        edge = left + right[1:] if upper else right + left[1:]
        edging(part, bvh, fr, edge,
               [(-0.002, 0.004), (0.001, 0.009), (0.005, 0.007), (0.008, 0.0005)],
               [mats['lens_ruby'], mats['lens_smoke'], mats['trim']], taper=True)
    # A pair of prismatic faces in each gap. Same UV spacing as u9_textures.taillamp:
    # 46 bars on each side of the badge. The emitting patch stays intact underneath.
    top = K.pchip([(-u, v) for u, v in half[:6]])
    bottom = K.pchip([(-u, v) for u, v in half[5:]])
    gap = int(2048 * 0.035) / 1024
    for sign in (-1, 1):
        for i in range(1, 46):
            x = -half[5][0] * (gap + (1 - gap) * i / 46)
            if x > 0.935:
                break
            lo, hi = max(0.828, bottom(x) + 0.006), top(x) - 0.006
            line = [(sign * x, v) for v in (lo, (lo + hi) / 2, hi)]
            edging(part, bvh, fr, line, [(-0.0045, 0.0045), (0, 0.009), (0.0045, 0.0045)],
                   [mats['lens_smoke'], mats['lens_ruby']])


# ------------------------------------------------------------------ the side
def side(part, mats, bvh):
    """Follow the return of the tail band along the wing, fair the rear
    wheel opening and meet both edges of the side intake at the door."""
    def cut_at_arch(points):
        # Trim after sampling the rim to keep its crown in place.
        return [(min(z, 1.037), y) for z, y in points]

    for s in (1, -1):
        fr = Frame((s, 0, 0), (s, 0, 0), (0, 0, 1))
        # Sample both sills from the floor up, on the same grid.
        fr.e2 = Vector((0, 1, 0))

        def yz(path):
            return [fr.uv((s * x, y, z)) for x, y, z in path]

        # Keep the carbon clear of the wheel cuts. The projection surface
        # is the uncut body, including the part under the front tyre.
        side = list(D.SIDE)
        side[5] = (.929, .729, -.382)
        side[-3:] = [(.923, .248, 1.043), (.95, .151, 1.034), (.95, .151, -1.001)]
        flat_patch(part, bvh, cut_at_arch(yz(side)), fr, mats['carbon'], lift=.003, step=.050, inset=.0018)

        # A dark inset and its forward-facing return inside the existing slot.
        slot = [(.96, .383, -.138), (.956, .551, -.233), (.929, .716, -.361),
                (.934, .680, -.242), (.962, .552, -.102), (.960, .403, .035)]
        flat_patch(part, bvh, yz(slot), fr, mats['grille'], lift=.005, step=.026, inset=.0008)
        for path, roll in ((side[:6], .011), (side[5:12], .016)):
            line = cut_at_arch(polyline(yz(path), 32))
            if s < 0:
                line.reverse()
            edging(part, bvh, fr, line, [(-.004, -.0015), (.000, roll), (.007, roll), (.014, .0005)],
                   [mats['trim'], mats['carbon'], mats['trim']], taper=True, smooth=True)

        # Tuck the ends into the tail housing and the paint. At the arch
        # the tracing grazed the cut, leaving a sliver over the tyre.
        trace = [(.979, .833, -2.136), *D.CHARLINE]
        trace[2] = (.994, .798, -1.625)
        trace.insert(3, (.986, .795, -1.440))
        line = K.catmull(yz(trace), 62, closed=False)
        edging(part, bvh, fr, line,
               [(-.007, -.0015), (-.005, .004), (.004, .0048), (.007, -.0015)],
               [mats['trim'], mats['grille'], mats['trim']], taper=True, smooth=True, sink=.0018)


# ------------------------------------------------------------------ black sections, splitter, diffuser
class _Bumper:
    """Project radially about an axle. Parallel rays graze the bumper's
    corners and jump past the undercut."""
    def __init__(self, end):
        self.end = end
        self.axis = end * BD.AXLE

    def outward(self, face):
        # At the corners an axial test can flip a triangle on the return.
        c = K.G(face.calc_center_median())
        return K.B(c.x, 0., c.z - self.axis)

    def hit(self, bvh, u, v, strict=False):
        return K.project(bvh, (0., v, self.axis), (self.end * math.sin(u), 0., self.end * math.cos(u)), back=1.7)


def front_black(part, mats, bvh):
    """Roll the painted upper edge down into the black lower intake."""
    fr = Frame((0, 0, 2.3), (0, 0, 1), (1, 0, 0))
    half = [(x, y) for x, y, z in D.FPAINT]
    roof = half + [(-u, v) for u, v in half[-2::-1]]
    bot = D.FRONT_BLACK_BOTTOM
    chin = _Bumper(1)
    band = [(math.atan2(x, z - chin.axis), y) for x, y, z in D.FPAINT]
    corner = abs(band[0][0]) + .10
    poly = band + [(-u, v) for u, v in band[-2::-1]] + [(corner, bot), (-corner, bot)]
    # Clear the crease where the lower corners turn under the floor.
    flat_patch(part, bvh, poly, chin, mats['trim'], lift=.0032, step=.042, inset=.0025,
               lift_delta=lambda y: .0024 * K.smoothstep(.19, .11, y))
    # The inner and outer openings are separated at the low point of
    # the measured paint edge. Keep the plate on its original surface.
    centre = [(x * .973, y - .025) for x, y in roof[6:-6]]
    rear = [(.625, .191), (.600, .157), (.51, .143)]
    aperture = centre + rear + [(.29, .142), (0, .141), (-.29, .142)] + [(-u, v) for u, v in reversed(rear)]
    aperture = K.catmull(aperture, 72)
    flat_patch(part, bvh, aperture, fr, mats['grille'], lift=.005, step=.055)
    line = K.ccw(aperture)
    edging(part, bvh, fr, line + [line[0]],
           [(-.014, .002), (-.008, .014), (-.003, .016), (.004, .014), (.010, .003)],
           [mats['trim'], mats['carbon'], mats['trim'], mats['grille']], smooth=True)
    for s in (1, -1):
        line = [(s * x, y) for x, y in half[:7]]
        edging(part, bvh, fr, polyline(line, 15),
               [(-.005, .002), (0, .010), (.006, .002)], [mats['trim'], mats['carbon']], taper=True, smooth=True)


def plate(part, mats, bvh):
    """the number plates on the black lower bumper (c12) and the carbon centre section (c18): grey panels, their
    corners rounded"""
    for key, fr in (('PLATE', Frame((0, 0, 2.3), (0, 0, 1), (1, 0, 0))),
                    ('PLATE_R', Frame((0, 0, -2.3), (0, 0, -1), (-1, 0, 0)))):
        if not getattr(D, key, None):
            continue
        hw, y0, y1, _ = getattr(D, key)
        outline = superellipse(0.0, 0.5 * (y0 + y1), hw, 0.5 * (y1 - y0), n=28, p=8.0)
        flat_patch(part, bvh, outline, fr, mats['plate'], lift=0.006, step=0.02)
        if key == 'PLATE':
            edge = resample_closed(outline, .048)
            edging(part, bvh, fr, edge + [edge[0]],
                   [(-.010, .002), (-.005, .009), (.000, .008), (.002, .006)],
                   [mats['trim'], mats['grille'], mats['trim']], smooth=True)
        else:
            edge = resample_closed(outline, 0.035)
            edging(part, bvh, fr, edge + [edge[0]],
                   [(-0.012, 0.001), (-0.008, 0.010), (-0.001, 0.012), (0.003, 0.006)],
                   [mats['trim'], mats['grille'], mats['plate']])
            for s in (-1, 1):
                p, n = fr.hit(bvh, s * hw * 0.70, y1 - 0.019)
                part.cylinder(mats['trim'], p + n * 0.007, 0.008, 0.004, axis='z', seg=10)
                part.cylinder(mats['chrome'], p + n * 0.009, 0.005, 0.004, axis='z', seg=6, smooth=False)


# our own simple emblem: a light rounded tile with one curling stroke (not the maker's drawing)
CURL = [(-0.55, 0.62), (-0.05, 0.6), (0.28, 0.42), (0.22, 0.12), (-0.18, 0.0), (-0.22, -0.25), (0.1, -0.45),
        (0.6, -0.55)]


def emblems(part, mats, bvh):
    for key, fr, (hw, hh), ink in (('BADGE_F', Frame((0, 0, 2.3), (0, 0, 1), (1, 0, 0)), (0.0275, 0.0235), 'trim'),
                                   ('BADGE_R', Frame((0, 0, -2.3), (0, 0, -1), (-1, 0, 0)), (0.025, 0.032), 'trim')):
        if not getattr(D, key, None):
            continue
        yc = getattr(D, key)[0]
        flat_patch(part, bvh, superellipse(0.0, yc, hw, hh, n=24, p=5.0), fr, mats['chrome'], lift=0.007, step=0.006)
        line = polyline([(u * hw, yc + v * hh) for u, v in CURL], 16)
        strip(part, bvh, line, fr, 0.15 * min(hw, hh) * 2, mats[ink], lift=0.0085)


def _panel_image(paint, shade):
    """Share one greyscale mask with the runtime's clear-coat slot."""
    import car_common as CC
    import numpy as np
    nt = paint.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = CC.new_image('panel_seams', np.repeat(shade[..., None], 3, axis=-1))
    base = nt.nodes['Principled BSDF'].inputs['Base Color']
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 1
    mul.inputs[6].default_value = base.default_value
    nt.links.new(tex.outputs['Color'], mul.inputs[7])
    nt.links.new(mul.outputs[2], base)


def _panel_uv(points, faces):
    """Use the original door tracings as graphs on the side, and project the
    bonnet line in the frame of the sloping nose. Keep their ends under trim."""
    import numpy as np
    x, y, z = abs(points[:, 0]), points[:, 1], points[:, 2]
    cx, cy, cz = [a[faces].mean(axis=1) for a in (x, y, z)]
    uv = np.zeros((*faces.shape, 2))

    def stripe(take, path, along, across):
        curve = K.pchip(sorted(path))
        d = np.array([v - curve(t) for t, v in zip(along, across)])
        a = d[faces]
        sel = take & (a.min(1) < .012) & (a.max(1) > -.012)
        uv[sel, :, 0] = np.clip(.5 + a[sel] / .18, .09, .91)
        uv[sel, :, 1] = .5

    rear, front = [[(b, c) for a, b, c in p] for p in D.DOOR_LINES]
    stripe((cx > .63) & (cy > .720) & (cy < 1.08) & (cz < 0),
           [(1.065, -.641), *rear, (.69, -.363)], y, z)
    stripe((cx > .72) & (cy > .23) & (cy < .966) & (cz > 0),
           [(.94, .766), *front, (.231, .879)], y, z)
    hood = [(a, b - .45 * c) for a, b, c in D.HOODLINE if a >= 0]
    end = D.HL[2]
    stripe((cz > 2.30) & (cx < .417) & (cy > .45),
           [*hood, (end[0], end[1] - .45 * end[2] - .014)], x, y - .45 * z)
    u, v = np.meshgrid(np.arange(256) + .5, np.arange(32) + .5)
    d = (u - 128) * (.18 * 1000 / 256)
    shade = 1 - (.65 * np.exp(-(d / 1.57) ** 4) + .16 * np.exp(-(d / 3.05) ** 2)) * np.clip((16 - abs(v - 16)) / 8, 0, 1)
    return uv, shade


def panel_seams(shell, mats):
    """Write only the shell's paint loops. Leave the glass, lamp UVs and trim atlas alone."""
    import numpy as np
    mesh = shell.data
    layer = mesh.uv_layers.active
    points = np.asarray([tuple(K.G(v.co)) for v in mesh.vertices])
    paint = mats['paint']
    faces = [f for f in mesh.polygons if mesh.materials[f.material_index] == paint]
    # The wheel cuts leave polygons of several sizes. Pad only for the
    # distance calculation, then write back one coordinate per real loop.
    count = max(len(f.vertices) for f in faces)
    indices = np.array([list(f.vertices) + [f.vertices[0]] * (count - len(f.vertices)) for f in faces])
    uv, shade = _panel_uv(points, indices)
    for f, row in zip(faces, uv):
        for i, value in zip(f.loop_indices, row):
            layer.data[i].uv = value
    mesh.update()
    _panel_image(paint, shade)


def rear_black(part, mats, bvh):
    """the carbon centre section under the tail band (from the band's lower edge down the inner curves to the plate) and
    the diffuser's face across the tail below it (rear frame: u = -x, v = y)"""
    fr = Frame((0, 0, -2.3), (0, 0, -1), (-1, 0, 0))
    left = [(-x, y) for x, y, z in D.RPAINT[:7]]           # lamp's outer bottom -> down the inner curve (u < 0)
    right = [(-u, v) for u, v in reversed(left)]
    top_l = [(-x, y + 0.008) for x, y, z in D.TL[7:]]       # the band's lower edge, outer end -> centre (u < 0)
    top = [(-u, v) for u, v in top_l] + list(reversed(top_l))[1:]
    edge = [(-x, y) for x, y, z in reversed(D.RPAINT[6:])]  # the diffuser's top edge, outer end -> centre (u < 0)
    # Carry the traced edges into the radial projection. The centre and
    # diffuser share one skin behind the rail, turning in behind the wheel.
    rear = _Bumper(-1)

    def radial(path):
        band = []
        for u, y in path:
            p, _ = fr.hit(bvh, u, y)
            band.append((math.atan2(u, rear.axis - p.z), y))
        return band

    half = radial(left + edge[-2::-1])
    for j in range(8):
        t = j / 7
        y = K.lerp(.42, D.DIFFUSER_BOTTOM, t)
        z = -2.06 + .12 * (2 * t - t * t)
        p, _ = K.project(bvh, (1, y, z), (1, 0, 0))
        half.append((math.atan2(-p.x, rear.axis - z), y))
    poly = half + [(-u, v) for u, v in reversed(half)] + radial(top)

    def clearance(y):
        # Clear the crease at the bottom but stay under the tail lamp.
        return .0008 * K.smoothstep(.50, .38, y) - .001 * K.smoothstep(.746, .808, y)

    flat_patch(part, bvh, poly, rear, mats['carbon'], lift=.0025, step=.039, inset=.00275, lift_delta=clearance)
    # Return the edges of the centre panel to the boot and diffuser.
    for path in (left, right):
        edging(part, bvh, fr, K.catmull(path, 22, closed=False),
               [(-.004, .0004), (.000, .007), (.005, .010), (.012, .002)],
               [mats['trim'], mats['carbon'], mats['carbon']], taper=True, smooth=True)
    # The split across the top of the diffuser, with a carbon return catching the sky.
    rail = polyline(edge + [(0, edge[-1][1])], 40)
    edging(part, bvh, fr, rail + [(-u, v) for u, v in reversed(rail)][1:],
           [(-0.016, -.002), (-0.010, 0.013), (-0.004, 0.014), (0.002, -.002)],
           [mats['trim'], mats['carbon'], mats['grille']])


def diffuser_fins(part, mats):
    """the Xtreme's diffuser strakes: vertical carbon plates from the floor up the diffuser to the tail"""
    # Take each root all the way up into the floor at its leading edge.
    for x in D.FIN_X:
        for s in (1, -1):
            prof = [(-1.95, 0.12), (-2.20, 0.16), (-2.42, 0.25), (-2.535, 0.31), (-2.535, D.DIFFUSER_TOP - 0.04),
                    (-2.44, D.DIFFUSER_TOP - 0.04), (-2.30, 0.30), (-1.95, 0.19)]
            pts = [(s * x, y, z) for z, y in prof]
            part.absorb(_plate(pts, 0.008, mats['carbon']))


def _plate(pts, t, mat):
    """a flat plate (outline in a plane x = const, game points) with thickness t"""
    p = K.Part('plate')
    a = [(x - t / 2, y, z) for x, y, z in pts]
    b = [(x + t / 2, y, z) for x, y, z in pts]
    p.face(a, mat, smooth=False, out=(-1, 0, 0))
    p.face(b, mat, smooth=False, out=(1, 0, 0))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        p.face([a[i], a[j], b[j], b[i]], mat, smooth=False)
    bmesh.ops.remove_doubles(p.bm, verts=p.bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(p.bm, faces=p.bm.faces)
    # Only roll the exposed face. The inboard contour sets the fitted length after the FFD.
    rim = [e for e in p.bm.edges if all(abs(v.co.x) > abs(pts[0][0]) for v in e.verts)]
    bmesh.ops.bevel(p.bm, geom=rim, offset=t * 0.32, segments=1, affect='EDGES', clamp_overlap=True)
    return p


def splitter(part, mats):
    """the Xtreme's carbon splitter: a thin blade under the nose, proud of the bumper by a few cm"""
    rows = []
    # Space the sections more closely at the curved ends, keeping the centre
    # of the blade after the traffic model's simplification.
    for k in range(-14, 15):
        t = math.sin(k / 14 * math.pi / 2)
        x = t * D.SPLIT_HALF
        e = abs(t) ** 2.6
        zf = D.SPLIT_Z - D.SPLIT_SWEEP * e                  # the lip sweeps back toward the corners
        # Meet the undertray, leaving the exposed ends at the original thickness.
        root = D.SPLIT_Y + .02 + .016 * K.smoothstep(1., .75, abs(t))
        rows.append([(x, D.SPLIT_Y, zf - 0.30), (x, D.SPLIT_Y, zf - 0.01), (x, D.SPLIT_Y + 0.004, zf),
                     (x, D.SPLIT_Y + 0.016, zf), (x, D.SPLIT_Y + 0.02, zf - 0.01), (x, root, zf - 0.30)])
    # Smooth across the width, with a sharp edge at each fold.
    rings = part.grid(rows, mats['carbon'], closed=True, flip=True)
    for a, b in zip(rings, rings[1:]):
        for p, q in zip(a, b):
            part.bm.edges.get((p, q)).smooth = False
    part.face(rings[0], mats['carbon'], smooth=False)
    part.face(rings[-1][::-1], mats['carbon'], smooth=False)


# ------------------------------------------------------------------ the Xtreme's engine cover
# c18 (behind) and c17: between the haunches, louvres stacked like shelves (three to four a side, dark gaps under
# them) either side of a narrow spine with two red light strips running from the roof's end to the deck's lip
LOUVRE_X = (0.10, 0.47)
LOUVRE_Z = (-1.40, -1.63, -1.86, -2.09)      # the slats' front edges; each 0.2 m deep, its rear edge level with its front
STRIP_X, STRIP_Z = 0.052, (-0.95, -2.31)


def rear_deck(part, mats, bvh):
    fr = Frame((0, 1.0, -1.8), (0, 1, 0), (1, 0, 0))          # from above (rays from y 2.2): u = x, v = -(z + 1.8)

    def surf(x, z):
        return fr.hit(bvh, x, -(z + 1.8))

    x0, x1 = LOUVRE_X
    for s in (1, -1):
        # the dark recess under the slats
        poly = [(s * x0, -(-1.33 + 1.8)), (s * x1, -(-1.33 + 1.8)), (s * x1, -(-2.31 + 1.8)), (s * x0, -(-2.31 + 1.8))]
        flat_patch(part, bvh, poly if s > 0 else list(reversed(poly)), fr, mats['grille'], lift=0.002, step=0.03)
        for zf in LOUVRE_Z:
            rows = []
            for k in range(9):
                x = s * (x0 + (x1 - x0) * k / 8)
                p, n = surf(x, zf)
                ftop = p + n * 0.006
                rtop = Vector((x, ftop.y - 0.004, zf - 0.20))
                rows.append([tuple(ftop), (x, rtop.y, rtop.z + 0.009), (x, rtop.y - 0.003, rtop.z),
                             (x, rtop.y - 0.007, rtop.z), (x, rtop.y - 0.009, rtop.z + 0.004),
                             tuple(ftop - Vector((0, 0.009, 0)))])
            if s < 0:
                rows.reverse()
            lp = K.Part('louvre')
            loft(lp, mats['carbon'], rows, smooth=False)
            bmesh.ops.recalc_face_normals(lp.bm, faces=lp.bm.faces)
            part.absorb(lp)
    # the spine and its two red strips
    rows = []
    for k in range(15):
        z = STRIP_Z[0] + (STRIP_Z[1] - STRIP_Z[0]) * k / 14
        p, n = surf(0.0, z)
        b = p - n * 0.01
        rows.append([(-0.032, b.y, z), (-0.022, p.y + 0.022, z), (0.022, p.y + 0.022, z), (0.032, b.y, z)])
    sp = K.Part('spine')
    loft(sp, mats['carbon'], rows, smooth=False)
    bmesh.ops.recalc_face_normals(sp.bm, faces=sp.bm.faces)
    part.absorb(sp)
    for s in (1, -1):
        line = [(s * STRIP_X, -(z + 1.8)) for z in
                (STRIP_Z[0] + (STRIP_Z[1] - STRIP_Z[0]) * k / 30 for k in range(31))]
        strip(part, bvh, line, fr, 0.014, mats['lightstrip'], lift=0.003)


# ------------------------------------------------------------------ the Xtreme's rear wing
# Estimated from c18 (behind: endplates at |x| ~1.0 from y 1.14 to 1.35, the mainplane a thin band at y ~1.25, the swan
# necks at |x| ~0.45), c14 (side: at roof height, its trailing edge just behind the tail) and c17
WING_X = 1.0
WING_LE = (-2.28, 1.205)          # (z, y) of the leading edge
WING_TE = (-2.585, 1.27)          # and the trailing edge (the gurney on top of it)
WING_T = 0.034                    # the section's thickness


def _airfoil(n=14):
    """a cambered section (s along the chord 0..1, offsets of the upper and lower surface, chord units)"""
    up, lo = [], []
    for k in range(n + 1):
        sx = 0.5 - 0.5 * math.cos(math.pi * k / n)
        t = 5 * 0.12 * (0.2969 * math.sqrt(sx) - 0.126 * sx - 0.3516 * sx ** 2 + 0.2843 * sx ** 3 - 0.1036 * sx ** 4)
        camber = 0.05 * (1 - (2 * sx - 1) ** 2)
        up.append((sx, camber + t))
        lo.append((sx, camber - t))
    return up, lo


def wing(part, mats):
    up, lo = _airfoil()
    (z0, y0), (z1, y1) = WING_LE, WING_TE
    ch = math.hypot(z1 - z0, y1 - y0)
    tz, ty = (z1 - z0) / ch, (y1 - y0) / ch
    nz, ny = -ty, tz                              # the section's 'up', pointing up and back
    if ny < 0:
        nz, ny = -nz, -ny
    sec = [(z0 + tz * ch * sx + nz * ch * h * (WING_T / ch / 0.12 * 0.5), y0 + ty * ch * sx + ny * ch * h * (WING_T / ch / 0.12 * 0.5))
           for sx, h in list(reversed(up)) + lo[1:-1]]
    upper = K.pchip(sec[:len(up)])
    # Fit both tips inside the end plates. Their span after the fit
    # varies along the chord.
    span = [(WING_X + .006) * k / 8 for k in range(-8, 9)]
    rows = [[(x, y, z) for z, y in sec] for x in span]
    wp = K.Part('wing')
    rings = wp.grid(rows, mats['carbon'], closed=True)
    # Close across the thickness. A fan across this concave profile
    # passes through the skin when the fit bends the chord.
    for r in (rings[0], rings[-1]):
        for j in range(len(up) - 1):
            q = [r[j], r[j + 1], r[-j - 1], r[-j]]
            wp.face(list(dict.fromkeys(q)), mats['carbon'], smooth=False)
    bmesh.ops.recalc_face_normals(wp.bm, faces=wp.bm.faces)
    part.absorb(wp)
    # The gurney's foot needs its own stations to follow the camber
    # after the fit. Keep the straight top and seat the foot halfway
    # through the thin trailing edge.
    g = K.Part('gurney')
    g.box(mats['carbon'], (0, y1 + .011, z1 + .008), (2 * WING_X - .02, .024, .006),
          bevel=.0018, seg=1, smooth=False)
    lengthwise = [e for e in g.bm.edges if e.calc_length() > WING_X and e.verts[0].co.z < y1]
    bmesh.ops.subdivide_edges(g.bm, edges=lengthwise, cuts=9, use_grid_fill=True)
    part.absorb(g)
    # endplates
    ep = [(-2.235, 1.165), (-2.30, 1.305), (-2.47, 1.355), (-2.655, 1.345), (-2.705, 1.225), (-2.625, 1.12), (-2.40, 1.11)]
    # c18, measured: the plates stand 115 px tall where these stood 133
    ep = [(z, 1.2325 + (y - 1.2325) * 0.865) for z, y in ep]
    for s in (1, -1):
        part.absorb(_plate([(s * (WING_X + 0.006), y, z) for z, y in ep], 0.012, mats['carbon']))
    # the swan necks: from the engine cover up over the leading edge, down onto the wing's upper surface
    path = [(-1.90, 1.02), (-1.97, 1.15), (-2.06, 1.29), (-2.17, 1.365), (-2.29, 1.37), (-2.38, 1.33), (-2.43, 1.27)]
    for s in (1, -1):
        rows = []
        n = len(path)
        for i, (z, y) in enumerate(path):
            a = path[max(0, i - 1)]
            b = path[min(n - 1, i + 1)]
            dz, dy = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dz, dy)
            mz, my = -dy / L, dz / L                 # normal to the path in the (z, y) plane
            wdt = 0.13 - 0.07 * i / (n - 1)
            x = s * 0.45
            rows.append([(x - 0.007, y - my * wdt / 2, z - mz * wdt / 2), (x + 0.007, y - my * wdt / 2, z - mz * wdt / 2),
                         (x + 0.007, y + my * wdt / 2, z + mz * wdt / 2), (x - 0.007, y + my * wdt / 2, z + mz * wdt / 2)])
        # Seat the entire foot in the upper skin, short of the lower skin.
        rows[-1] = [(x, upper(z) - .004, z) for x, _, z in rows[-1]]
        nk = K.Part('neck')
        loft(nk, mats['carbon'], rows, smooth=False)
        bmesh.ops.recalc_face_normals(nk.bm, faces=nk.bm.faces)
        part.absorb(nk)


WING = True        # the fit tools leave the wing out (two of the photos show the U9 without it)
AERO = True        # and the splitter and the diffuser's strakes (the Xtreme's; the regular U9's photos have neither)


def build(body, mats, shell, bvh, count):
    p = K.Part('mirrors')
    for s in (1, -1):
        mirror(p, mats, s)
    count['mirrors'] = p.tris()
    p.build(body)
    if WING:
        wp = K.Part('wing')
        wing(wp, mats)
        count['wing'] = wp.tris()
        wp.build(body)
    if getattr(D, 'HL', None):
        lp = K.Part('lamps')
        headlamps(lp, mats, bvh)
        taillamp(lp, mats, bvh)
        count['lamps'] = lp.tris()
        lp.build(body)
        bp = K.Part('bumpers')
        # Preserve the trim atlas before the intake first uses the grille.
        for key in ('trim', 'plate', 'grille'):
            bp.slot(mats[key])
        front_black(bp, mats, bvh)
        plate(bp, mats, bvh)
        panel_seams(shell, mats)
        emblems(bp, mats, bvh)
        rear_black(bp, mats, bvh)
        if getattr(D, 'SIDE', None):
            side(bp, mats, bvh)
        if AERO:
            diffuser_fins(bp, mats)
            splitter(bp, mats)
            rear_deck(bp, mats, bvh)
        count['bumpers'] = bp.tris()
        bp.build(body)
