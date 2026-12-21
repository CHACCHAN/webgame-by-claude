"""
Details of the SU7 on the shell: mirrors, the lidar, lamps, the black sections of the bumpers, the blades behind the
front wheels, shut lines, flush handles, the charge port, plates and badges.

Placed from the Commons photos (fitdata/su7/ref/list.json) with the solved cameras (fitdata/su7/fit/): outlines traced
on the photos (fitdata/su7/traces.json) are carried onto the body by rays from those cameras (tools/trace3d.py) and
kept in the design frame (su7_data.py: PATCH, LINE, HL, TL). The patch helpers are the U9's (u9_details).
"""
import math

import bmesh
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

import su7_kit as K
import su7_data as D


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


class Wrap:
    """the tail band's frame: the band runs round the car's corners onto the flanks, so its points are laid out by
    their bearing from a vertical axis through the car's middle line at z = za (u = -r x bearing: the car's left at
    u < 0, as in the frame from behind) and their height (v); a point is put on the body by a level ray from outside
    toward that axis, which meets the rear face and the flank alike at a fair angle"""
    wrap = True

    def __init__(self, za=D.TL_AXIS[0], r=D.TL_AXIS[1]):
        self.za, self.r = za, r
        self.d = Vector((0, 0, -1))

    def uv(self, p):
        return (-self.r * math.atan2(p[0], self.za - p[2]), p[1])

    def hit(self, bvh, u, v, strict=False):
        a = -u / self.r
        d = Vector((math.sin(a), 0.0, -math.cos(a)))
        o = Vector((0.0, v, self.za))
        p, n = K.project(bvh, o, d, back=1.8)
        if p is None:
            return (None, None) if strict else (o + d, d.copy())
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


def flat_patch(part, bvh, outline, fr, mat, lift=0.003, step=0.02, uvbox=None, holes=(), substrate=0.0, hem=None):
    """a patch on the surface inside a 2-D outline (any simple polygon, frame fr): constrained Delaunay over the outline
    and a grid of inner points, every vertex projected onto the body along -d and lifted along the normal; UVs planar
    in the frame, into uvbox (u0, v0, u1, v1). Substrate is the height of the panel underneath.
    For a wrap, hem is the height below which to return the edge to the shell. Returns the surface points."""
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
    # Halve edges whose chord cuts too far into the clearance over the
    # panel below. Where the valance rolls under the floor the fan also
    # stretches some edges past the cutoff for missed projections.
    clearance = lift - substrate
    limit = 6 * step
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
                    long_edge = hem is not None and (pi - pj).length > limit
                    if h[0] is not None and (long_edge or abs((h[0] - (pi + pj) * 0.5).dot(h[1])) > 0.4 * clearance):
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
        vmap.append(None if p is None else part.vert(p + n * lift))
        surf.append(p)
    idx = part.slot(mat)
    made = []
    for t in keep:
        # no surface under a corner (off the body), or the corners on different surfaces (a ray past an edge)
        if any(vmap[i] is None for i in t) or max((surf[t[i]] - surf[t[i - 1]]).length for i in range(3)) > limit:
            continue
        try:
            f = part.bm.faces.new([vmap[i] for i in t])
        except ValueError:
            continue
        f.material_index = idx
        f.smooth = True
        made.append((f, hits[t[0]][1] + hits[t[1]][1] + hits[t[2]][1]))
        for loop, i in zip(f.loops, t):
            q = vco[i]
            loop[part.uv].uv = (box[0] + (box[2] - box[0]) * (q.x - u0) / max(1e-9, u1 - u0),
                                box[1] + (box[3] - box[1]) * (q.y - v0) / max(1e-9, v1 - v0))
    part.bm.normal_update()
    if getattr(fr, 'wrap', False):          # round a corner there is no one outward direction: by the surface's own
        for f, n in made:
            if f.normal.dot(K.B(*n) - K.B(0, 0, 0)) < 0:
                f.normal_flip()
        if hem is not None:
            # Turn the exposed lower edge into the surface it sits on.
            back = {v: p - n * .001 for v, (p, n) in zip(vmap, hits) if p is not None and p.y <= hem}
            for f, _ in made:
                for loop in f.loops:
                    a, b = loop.vert, loop.link_loop_next.vert
                    if loop.edge.is_boundary and a in back and b in back:
                        part.face([K.G(b.co), K.G(a.co), back[a], back[b]], mat, smooth=False)
        return surf
    out = K.B(*fr.d) - K.B(0, 0, 0)
    # The opposite side and other panels can share this material. Orient
    # only this patch, in its own projection frame.
    for f, _ in made:
        if f.normal.dot(out) < 0:
            f.normal_flip()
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



# ------------------------------------------------------------------ frames
def frame(key, s=1):
    """the projection frames the data's outlines are laid out in (s = 1 the car's left, -1 its right)"""
    if key == 'front':
        return Frame((0, 0, 2.3), (0, 0, 1), (1, 0, 0))
    if key == 'rear':
        return Frame((0, 0, -2.3), (0, 0, -1), (-1, 0, 0))
    if key == 'side':
        return Frame((s * 1.0, 0, 0), (s, 0, 0), (0, 0, 1))
    if key == 'nose':                # the bonnet's leading edge
        return Frame((0, 0, 2.3), (0, 0.6, 0.8), (1, 0, 0))
    if key == 'top':
        return Frame((0, 1.0, 0), (0, 1, 0), (1, 0, 0))
    if key == 'fq':                 # the bumper's front corner
        return Frame((s * 0.8, 0.4, 2.2), (s * 0.62, 0.0, 0.78), (0, 1, 0))
    if key == 'rq':                 # the bumper's rear corner
        return Frame((s * 0.8, 0.5, -2.2), (s * 0.62, 0.0, -0.78), (0, 1, 0))
    raise KeyError(key)


def _sided(pts, s):
    return [(s * x, y, z) for x, y, z in pts]


def _round(path, radius, closed=False):
    """Round traced corners but keep the end points of open runs."""
    corners = []
    for i, v in enumerate(path):
        p = Vector(v)
        if not closed and i in (0, len(path) - 1):
            corners.append(p)
            continue
        a, b = Vector(path[i - 1]) - p, Vector(path[(i + 1) % len(path)]) - p
        cut = min(radius, .45 * a.length, .45 * b.length)
        a, b = a.normalized() * cut, b.normalized() * cut
        if (a + b).length < .004:
            corners.append(p)
        else:
            for t in (0., 1 / 3, 2 / 3, 1.):
                corners.append(p + a * (1 - t) ** 2 + b * t ** 2)
    return [tuple(v) for v in corners]


VALANCE_LIFT = .003


def _valance(part, mats, bvh, pts):
    # The end of the tracing is on the side, well ahead of the rearmost
    # point. A horizontal fan can see both corners, including the return at
    # the floor. Close the *whole* lower edge, not a diagonal to one side.
    fr = Wrap()
    profile = [fr.uv(p) for p in pts[:-1]]
    profile += [fr.uv((pts[-1][0], .206, -1.918))]
    top = _round([(-u, v) for u, v in profile[:0:-1]] + profile, .04)
    # At a fixed bearing the floor turns back into the wheel opening.
    # Hold the end just behind the arch as it wraps under the car.
    end = [fr.uv(K.project(bvh, (.9, y, -1.895), (1, 0, 0))[0]) for y in (.195, .188, .182, .176, .172)]
    poly = top + end + [(-.90, .190), (.90, .190)] + [(-u, v) for u, v in reversed(end)]
    flat_patch(part, bvh, poly, fr, mats['trim'], lift=VALANCE_LIFT, step=.043, hem=.207)
    moulding(part, bvh, polyline(top, 76), fr,
             [(-.0038, -.001), (.000, .0065), (.005, .008), (.010, 0.)],
             [mats['trim'], mats['trim'], mats['grille']], smooth=True, cap=mats['trim'])


def patches(part, mats, bvh):
    """D.PATCH: (name, frame, material, lift, sym, points): closed outlines on the body. sym 'LR' = the left side's
    outline, mirrored to the right; 'C' = a half outline across the centre line (centre -> outer -> centre), completed
    by its mirror image; 'F' = as given"""
    for name, key, mat, lift, sym, pts in D.PATCH:
        fine = max(math.dist(pts[i], pts[i - 1]) for i in range(len(pts))) < 0.12
        step = 0.012 if fine else 0.025
        if name == 'valance':
            _valance(part, mats, bvh, pts)
            continue
        if sym == 'LR':
            for s in (1, -1):
                fr = frame(key, s)
                outline = [fr.uv(p) for p in _sided(pts, s)]
                if name == 'insert':
                    # Follow the upper edge of the reflector pocket. Its corners
                    # must not break through the sloping painted return.
                    outline.extend(fr.uv((s * x, y, z)) for x, y, z in (
                        (.676, .364, -2.45), (.617, .382, -2.47), (.503, .39, -2.47)))
                    outline = _round(outline, .022, closed=True)
                    step = .029
                elif name == 'recess':
                    lift = .005
                elif name in ('blade', 'curtain', 'vent'):
                    outline = _round(outline, .016, closed=True)
                flat_patch(part, bvh, outline, fr, mats[mat], lift=lift, step=step,
                           substrate=VALANCE_LIFT if name == 'insert' else 0.)
                if name in ('curtain', 'vent', 'blade'):
                    edge = resample_closed(K.ccw(outline), .031)
                    # Continue the outside roll into the skin. A raised
                    # edge here left daylight under the whole blade.
                    lip = mats['paint' if name == 'curtain' else 'trim']
                    moulding(part, bvh, edge, fr,
                             [(-.0046, -.0007), (0, .007), (.004, .009), (.0075, .002)],
                             [lip, mats['trim'], mats['grille']], closed=True, smooth=True, taper=True)
                elif name in ('reflector', 'insert'):
                    finish = mats['lens_ruby'] if name == 'reflector' else mats[mat]
                    edge = resample_closed(K.ccw(outline), 0.026)
                    moulding(part, bvh, edge, fr, [(-0.003, lift - 0.001), (0, lift + 0.0025), (0.003, lift)],
                             [mats['trim'], finish], closed=True, smooth=name == 'insert')
        else:
            fr = frame(key)
            uv = [fr.uv(p) for p in pts]
            if sym == 'C':
                uv = uv + [fr.uv((-x, y, z)) for x, y, z in reversed(pts)][1:-1]
            if name == 'intake':
                # The last measured point runs past the centre. Stop the
                # half-outline there before reflecting it.
                half = [fr.uv(p) for p in pts[:-1]] + [(0., pts[-2][1])]
                uv = half + [(-u, v) for u, v in half[-2:0:-1]]
                uv = _round(uv, .026, closed=True)
                step = .043
                brim = resample_closed(K.ccw(uv), .038)
                moulding(part, bvh, brim, fr,
                         [(-.00375, -.001), (0, .0065), (.006, .010), (.014, .002)],
                         [mats['trim'], mats['trim'], mats['grille']], closed=True, smooth=True)
            flat_patch(part, bvh, uv, fr, mats[mat], lift=lift, step=step)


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
    """Assign the panel shadows in design space. The field then moves them
    exactly with the skin. Only the charge flap is asymmetric."""
    import numpy as np
    import su7_body as BD
    lines = {name: pts for name, _, _, _, _, pts in D.LINE}
    pos = abs(points[:, 0]), points[:, 1], points[:, 2]
    x, y, z = pos
    uv = np.zeros((*faces.shape, 2))

    def distance(a, b, path, closed=False):
        # Signed distance to the trace. Ease the corners of the original
        # polylines, keeping open endpoints at the adjoining parts.
        line = np.asarray(path)
        for _ in range(4 if closed else 2):
            q = np.vstack([line, line[:1]]) if closed else line
            mid = (.8 * q[:-1] + .2 * q[1:], .2 * q[:-1] + .8 * q[1:])
            smooth = np.stack(mid, axis=1).reshape(-1, 2)
            line = smooth if closed else np.vstack([line[0], smooth, line[-1]])
        if closed:
            line = np.vstack([line, line[0]])
        best = np.full_like(a, 1.e6)
        delta = np.zeros_like(a)
        for (u, v), (du, dv) in zip(line, np.diff(line, axis=0)):
            length = math.hypot(du, dv)
            if length < 1.e-8:
                continue
            dx, dy = a - u, b - v
            t = np.clip((du * dx + dv * dy) / length ** 2, 0, 1)
            d = (dx - t * du) ** 2 + (dy - t * dv) ** 2
            w = d < best
            best[w] = d[w]
            delta[w] = (du * dy[w] - dv * dx[w]) / length
        return np.sqrt(best) if closed else delta

    def near(d):
        return (d.min(axis=1) < .010) & (d.max(axis=1) > -.010)

    def stripe(test, dist, cross=None):
        f = faces[test]
        a = dist[f]
        b = cross[f] if cross is not None else np.full_like(a, -.038)
        ii = near(a) | (near(b) & (a.max(axis=1) > -.010))
        uv[np.flatnonzero(test)[ii]] = np.clip(960 * np.stack([a[ii], b[ii]], axis=-1), (-110, -42), (110, 42)) + (384, 203)

    cx, cy, cz = [a[faces].mean(axis=1) for a in pos]
    # The front seam follows the measured edge up the wing to the foot
    # of the windscreen. Use an inclined frame over the roll of the nose.
    nose = [*reversed(lines['hood']), (.764, .871, 1.85), (.791, .938, 1.53), (.774, .980, 1.20),
            (.738, 1.020, .986), (.705, 1.028, .873)]
    stripe((cz > .82) & (cy > .54),
           distance(x, .53 * y - .848 * z, [(a, .53 * b - .848 * c) for a, b, c in nose]))

    # Unroll the boot face and deck together. The stowed spoiler ends in
    # the side seam. Its T junction uses both coordinates of the mask.
    boot = [*reversed(lines['boot']), *lines['bootside'],
            (.715, 1.042, -2.096), (.686, 1.062, -2.066),
            (.598, 1.089, -2.047), (.531, 1.100, BD.Z_DECK), (.46, 1.109, -1.99)]
    lip = list(reversed(lines['spoiler']))
    height = .78 * y + .626 * z
    contour = [(a, .78 * b + .626 * c) for a, b, c in boot]
    side = distance(x, height, contour)
    edge = distance(x, z, [(a, c) for a, b, c in lip])
    stripe((cz < -1.98) & (cy > .535) & (cx < .821), side, edge)

    # Clear the existing arch cut. Two points on the tracing otherwise
    # cross the wheel opening and split the rear door in two.
    for name in ('door_f', 'door_b', 'door_r'):
        path = [(c, b) for a, b, c in lines[name]]
        if name == 'door_r':
            path[4:7] = [(-1.278, .721), (-1.158, .584), (-1.049, .426)]
            path.insert(0, (-1.233, 1.142))
        elif name == 'door_b':
            path.insert(0, (-.328, 1.09))
        else:
            path.insert(0, (.850, 1.049))
        q = path[-1]
        path.append((q[0] + (.06 if name == 'door_r' else 0), .202))
        stripe((cx > .82) & (cy < 1.132) & (abs(cz) < 1.56), distance(z, y, path))

    # The flush pulls share one contour. Store its silhouette and that
    # of the charge door separately from the straight and T sections.
    u, v = np.meshgrid(np.arange(512) + .5, np.arange(256) + .5)
    du, dv = u - 384, v - 203
    d = np.minimum(abs(du), np.hypot(np.minimum(du, 0), dv)) / .96
    d = np.where((u > 272) & (u < 496) & (v > 156) & (v < 249), d, 99.)
    # The boot corner straddles long, narrow faces. Store the arc in
    # the mask itself so it can turn smoothly within one triangle.
    corner = (cx > .410) & (cx < .68) & (cz < -2.37) & (cy > .59) & (height[faces].mean(1) < -.91)
    region = corner & near(side[faces])
    patch = np.stack((x - .525, height + .989), axis=1)[faces[region]]
    uv[region] = (384, 76) + np.clip(660 * patch, (-118, -68), (118, 68))
    zone = (u > 258) & (u < 510) & (v > 2) & (v < 150)
    d[zone] = abs(distance((u[zone] - 384) / 660 + .525, (v[zone] - 76) / 660 - .989, contour)) * 1000
    for name in ('handle_f', 'handle_r', 'charge'):
        flap = name == 'charge'
        path = np.array([(c, b) for a, b, c in lines[name][:-1]])
        centre = (path.max(axis=0) + path.min(axis=0)) / 2
        origin = (128, 175 if flap else 53)
        scale = 660
        size = np.ptp(path, axis=0) / 2
        take = (cx > .795) & (abs(cz - centre[0]) < size[0] + .048) & (abs(cy - centre[1]) < size[1] + .050)
        if flap:
            take &= points[faces, 0].mean(axis=1) > 0
        local = np.stack([z, y], axis=1)[faces[take]] - centre
        reach = (121, 72 if flap else 47)
        uv[take] = origin + np.clip(scale * local, np.negative(reach), reach)
        if name != 'handle_r':
            dist = distance(u[:, :256], v[:, :256], (path - centre) * scale + origin, True)
            d[:, :256] = np.minimum(d[:, :256], dist * (1000 / scale))
    shade = 1 - .66 * np.exp(-(d / 1.60) ** 4) - .17 * np.exp(-(d / 3.0) ** 2)
    return uv / (512, 256), shade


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


def lines(part, mats, bvh):
    """Painted arches of the lower intake. The shut lines are on the shell."""
    for name, key, mat, width, sym, pts in D.LINE:
        if name != 'arch':
            continue
        for s in (1, -1):
            fr = frame(key, s)
            path = [fr.uv(p) for p in _sided(pts, s)]
            # Both returns need a centre radius greater than half the
            # section width. Use the lower and side tangencies of the
            # tracing, avoiding folds of the inside lip at the bends.
            radius = .018

            def bend(x, y, start):
                return [(s * (x + radius * math.cos(a)), y + radius * math.sin(a))
                        for a in (math.radians(start - 22.5 * i) for i in range(7))]

            outer = bend(pts[5][0] - .014, pts[5][1] + radius, 45)
            inner = bend(pts[7][0] + radius, pts[7][1] + radius, -90)
            curve = _round(path[:4] + outer[:1], .040) + outer[1:] + [path[6]] + inner + [path[-1]]
            line = [curve[0]]
            for a, b in zip(curve, curve[1:]):
                steps = max(1, math.ceil(math.dist(a, b) / .05))
                line.extend(tuple(Vector(a).lerp(Vector(b), j / steps)) for j in range(1, steps + 1))
            # The painted arches have a return into the dark grille.
            w = width * .5
            moulding(part, bvh, line, fr,
                     [(-w, .002), (-w, .010), (-w + .003, .013), (w - .003, .013), (w, .010), (w, .002)],
                     [mats['trim'], mats[mat], mats[mat], mats[mat], mats['trim']],
                     smooth=True, cap=mats[mat])


# ------------------------------------------------------------------ mirrors
# k68 (head-on, the fitted camera): the head from 0.90 to 1.045 off the centre line, 0.13 tall; k13: 0.24 long, on a short
# black foot on the door, below the belt
MIR_X0, MIR_X1 = 0.900, 1.045
MIR_ZC, MIR_YC = 0.555, 1.030
MIR_HZ, MIR_HY = 0.105, 0.062


def mirror(part, mats, s=1):
    """one mirror (s = 1 left, -1 right): the cap (paint) with the glass on its back face, the black foot"""
    rows = []
    n = 14
    for k in range(n + 1):
        t = k / n
        env = max((1 - (2 * t - 1) ** 4) ** 0.4, 0.14)
        x = MIR_X0 + (MIR_X1 - MIR_X0) * t
        hz = MIR_HZ * env * (0.80 + 0.20 * t)
        hy = MIR_HY * env * (1.0 - 0.12 * t)
        ring = superellipse(MIR_ZC - 0.02 * t, MIR_YC + 0.008 * t, hz, hy, n=20, p=2.5)
        rows.append([(s * x, y, z) for z, y in ring])
    mp = K.Part('mirror')
    loft(mp, mats['paint'], rows)
    bmesh.ops.recalc_face_normals(mp.bm, faces=mp.bm.faces)
    mp.bm.normal_update()
    gi, ti = mp.slot(mats['chrome']), mp.slot(mats['trim'])
    for f in mp.bm.faces:
        g, nrm = K.G(f.calc_center_median()), K.G(f.normal)
        if nrm.z < -0.75 and abs(g.x) > MIR_X0 + 0.02:
            f.material_index = gi                       # the glass
        elif g.y < MIR_YC - 0.5 * MIR_HY and nrm.z > -0.75:
            f.material_index = ti                       # the cap's black underside
    part.absorb(mp)
    st = K.Part('foot')
    a, b = Vector((s * 0.86, 0.925, 0.66)), Vector((s * 0.925, 0.985, 0.585))
    rows = []
    for k in range(6):
        c = a.lerp(b, k / 5)
        rows.append([(c.x, c.y + dy, c.z + dz) for dz, dy in superellipse(0, 0, 0.055, 0.016, n=12, p=2.2)])
    loft(st, mats['trim'], rows)
    bmesh.ops.recalc_face_normals(st.bm, faces=st.bm.faces)
    part.absorb(st)


# ------------------------------------------------------------------ the lidar
LIDAR_HW, LIDAR_Z1, LIDAR_Z0, LIDAR_H = 0.155, 0.275, -0.02, 0.046      # k13 / k16: over the header, its top below the roof's peak


def lidar(part, mats, bvh):
    """the Max's lidar pod over the windscreen's header: a low rounded hump in the header's black, its window (dark
    glass) looking forward"""
    fr = frame('top')
    nx, nz = 12, 9
    rows = []
    for i in range(nx + 1):
        tx = -1 + 2 * i / nx
        x = tx * LIDAR_HW
        ex = max(0.0, 1 - abs(tx) ** 3.2) ** 0.6
        row = []
        for j in range(nz + 1):
            tz = j / nz                                        # 0 at the window, 1 at the pod's tail
            z = LIDAR_Z1 + (LIDAR_Z0 - LIDAR_Z1) * tz
            p, _n = fr.hit(bvh, x, -z)
            ez = min(1.0, tz / 0.10) ** 0.5 * (1 - K.smoothstep(0.30, 1.0, tz))
            if j == 0:
                row.append((x, p.y - 0.004, z + 0.012 * ex))                       # the window's foot
                row.append((x, p.y - 0.004 + (LIDAR_H + 0.004) * ex * 0.86, z - 0.02 * ex))
            else:
                row.append((x, p.y - 0.004 + (LIDAR_H + 0.004) * ex * ez, z))
        rows.append(row)
    lp = K.Part('lidar')
    lp.grid(rows, mats['trim'], smooth=True)
    bmesh.ops.recalc_face_normals(lp.bm, faces=lp.bm.faces)
    lp.bm.normal_update()
    up = K.B(0, 1, 0) - K.B(0, 0, 0)
    if sum(f.normal.dot(up) for f in lp.bm.faces) < 0:
        for f in lp.bm.faces:
            f.normal_flip()
    lp.bm.normal_update()
    wi = lp.slot(mats['sensor'])
    for f in lp.bm.faces:                                       # the window: the faces of the first row, mid span
        g = K.G(f.calc_center_median())
        if g.z > LIDAR_Z1 - 0.022 and abs(g.x) < LIDAR_HW * 0.72 and K.G(f.normal).z > 0.5:
            f.material_index = wi
    part.absorb(lp)


# ------------------------------------------------------------------ lamps
def head_frame(s=1):
    c, d, e = D.HL_C, D.HL_D, D.HL_E1          # the right lamp's frame mirrors the left's: u runs the other way
    return Frame((s * c[0], c[1], c[2]), (s * d[0], d[1], d[2]), (e[0], s * e[1], s * e[2]))


def headlamps(part, mats, bvh):
    """the 'water drop' lamps: one clear lens each, pointed toward the centre line, its inside (the light line along
    the upper edge, the four lens units) drawn on the texture laid over the outline's box (su7_textures)"""
    for s in (1, -1):
        fr = head_frame(s)
        uv = [fr.uv(p) for p in _sided(D.HL, s)]
        flat_patch(part, bvh, uv, fr, mats['headlight'], lift=0.004, step=0.012,
                   uvbox=(0, 0, 1, 1) if s > 0 else (1, 0, 0, 1))


def moulding(part, bvh, path, fr, section, finishes, closed=False, smooth=False, cap=None, taper=False):
    """Sweep a small section (across, height above the panel) along a fitted surface."""
    hits = [fr.hit(bvh, u, v, strict=True) for u, v in path]
    rows = []
    for i, (p, n) in enumerate(hits):
        if p is None:
            rows.append(None)
            continue
        a = hits[i - 1][0] if closed or i else p
        b = hits[(i + 1) % len(hits)][0] if closed or i + 1 < len(hits) else p
        profile = section
        if taper and a is not None and b is not None:
            # Keep the return on this side of a tight turn. The inner
            # edge must be nearer p than any other sample q of the rim.
            # Leave 15% of that distance for packing and deformation.
            side = n.cross((p - a).normalized() + (b - p).normalized()).normalized()
            span = section[-1][0]
            width = span
            for q, _ in hits:
                if q is None:
                    continue
                v = q - p
                inward = side.dot(v)
                if inward > 0:
                    width = min(width, .85 * v.length_squared / (2 * inward))
            scale = width / span
            profile = [(w * scale if w > 0 else w, h) for w, h in section]
        else:
            side = n.cross((b or p) - (a or p)).normalized()
        rows.append([p + side * w + n * h for w, h in profile])
    for i in range(0 if closed else 1, len(rows)):
        a, b = rows[i - 1], rows[i]
        if not a or not b or (a[0] - b[0]).length > 0.11:
            continue
        for j, mat in enumerate(finishes):
            part.face([a[j], b[j], b[j + 1], a[j + 1]], mat, smooth=smooth, out=hits[i][1])
    if cap is not None:
        for end, neighbour in ((0, 1), (-1, -2)):
            if rows[end] and rows[neighbour]:
                part.face(rows[end], cap, smooth=False, out=rows[end][0] - rows[neighbour][0])


# Rear frame before the final deformation. The centreline falls slightly
# towards the boot seam. The fitted lens ends up at |x| = 514 mm, y = 852 mm.
REVERSE_X, REVERSE_Y = 0.5172, 0.8543


def reverse_height(x):
    return REVERSE_Y - 0.0105 * (x - REVERSE_X)


def reverse_lenses(part, mats, bvh):
    """Inside each boot seam (k20, k21). Only the lower strip lights up.
    Across, aperture half-height and upper facet edge in mm from the inner
    tip towards the seam. The clear strip broadens slightly outwards.
    Both ends return into the dark cover."""
    rear = frame('rear')
    profile = [(-91, 1, 3), (-88, 2, 4.5), (-76.5, 2.5, 7), (-73, 3.9, 8),
               (-55, 4, 10), (-32, 4.1, 11), (-8, 4.2, 11), (16, 4.3, 10.5),
               (40, 4.4, 9), (60, 4.5, 8), (73, 4.5, 7), (76.5, 2.8, 6.5),
               (88, 2, 4), (91, 1, 3)]
    for sign in (-1, 1):
        prev = None
        for dx, h, crown in profile:
            x = REVERSE_X + dx * 0.001
            y = reverse_height(x)
            row = []
            # The lower bevel tapers into the gasket at either end.
            sill = K.lerp(7, 0.75, min(1, max(0, (abs(dx) - 70) / 20)))
            for dy, lift in ((-h - sill - 2, 3), (-h - sill, 6.5), (-h, 7.5), (h, 7.5), (crown, 6.2), (crown + 2, 3)):
                p, n = rear.hit(bvh, sign * x, y + dy * 0.001, strict=True)
                row.append(p + n * (0.003 if abs(dx) == 91 else lift * 0.001))
            if prev:
                face = 'reverse' if -76.5 < dx <= 76.5 else 'lens_prism'
                for j, key in enumerate(('lens_seal', 'reverse_sill', face, 'lens_prism', 'lens_seal')):
                    part.face([prev[j], row[j], row[j + 1], prev[j + 1]], mats[key], smooth=False, out=rear.d)
            prev = row


def taillamp(part, mats, bvh):
    """the full-width band with its looped ends: one patch across the tail and round its corners onto the flanks"""
    fr = Wrap()
    half = [fr.uv(p) for p in D.TL]
    full = half + [(-u, v) for u, v in reversed(half)][1:-1]
    flat_patch(part, bvh, full, fr, mats['taillight'], lift=0.004, step=0.016, uvbox=(0, 0, 1, 1))
    # Keep the complete emissive patch, including its UVs and area. The seal follows the wrap,
    # outside the 11 mm inset light guide in su7_textures. Its inner bevel is polished red.
    edge = resample_closed(K.ccw(full), 0.027)
    moulding(part, bvh, edge, fr, [(-0.005, 0.0005), (-0.002, 0.006), (0.001, 0.008), (0.004, 0.004)],
             [mats['trim'], mats['lens_seal'], mats['lens_ruby']], closed=True)
    # Reflecting flutes in the dark part of each lobe. Both ends taper to the traced profile.
    top = K.pchip([(-u, v) for u, v in half[:14]])
    bottom = K.pchip([(-u, v) for u, v in reversed(half[13:])])
    for sign in (-1, 1):
        for i in range(18):
            u = 0.437 + i * 0.0215
            lo, hi = bottom(u) + 0.026, top(u) - 0.026
            if hi < lo + 0.012:
                continue
            # Leave the 182 mm insert clear of the slanted ribs. Locate the
            # midpoint in the rear frame, as u here is a bearing. Keep the
            # original subdivisions and open ends on the other ribs.
            centre, _ = fr.hit(bvh, u + 0.006, REVERSE_Y)
            x = abs(centre.x)
            clipped = abs(x - REVERSE_X) < 0.096
            runs = [(lo, (lo + hi) / 2, hi)]
            if clipped:
                y = reverse_height(x)
                runs = [(lo, y - 0.013), (y + 0.015, hi)]
            for run in runs:
                if run[-1] - run[0] < 0.004:
                    continue
                path = [(sign * (u + 0.012 * (v - lo) / (hi - lo)), v) for v in run]
                moulding(part, bvh, path, fr, [(-0.0045, 0.005), (0, 0.009), (0.0045, 0.005)],
                         [mats['lens_ruby'], mats['lens_smoke']], cap=mats['lens_seal'] if clipped else None)
    guide = [(u, bottom(abs(u)) + 0.021) for u in (-0.85 + i * 0.025 for i in range(69))]
    moulding(part, bvh, guide, fr, [(-0.003, 0.005), (0, 0.008), (0.003, 0.005)],
             [mats['lens_smoke'], mats['lens_seal']])


# ------------------------------------------------------------------ plates, badges
def plate(part, mats, bvh, c, n, w=0.33, h=0.165):
    """A Japanese plate (330 x 165 mm) with the textured face on its fitted plane."""
    n = Vector(n).normalized()
    ax = Vector((0, 1, 0)).cross(n).normalized()
    ay = n.cross(ax)
    pts = [Vector(c) + ax * u * w / 2 + ay * v * h / 2 for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    front = [p + n * 0.004 for p in pts]
    part.face(front, mats['plate'], smooth=False, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)], out=n)
    lip = front
    if n.z < 0:
        # A recessed backplate, its rolled rim and the two fasteners above the lettering.
        lip = [c + ax * u * (w / 2 + 0.007) + ay * v * (h / 2 + 0.007)
               for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i in range(4):
            part.face([lip[i - 1], lip[i], front[i], front[i - 1]], mats['trim'], smooth=False, out=n)
        for s in (-1, 1):
            # Match the centres at (130, 35) and (382, 35) in su7_textures.plate.
            at = c + n * 0.005 + ax * s * (w * 126 / 512) + ay * (h * 93 / 256)
            part.cylinder(mats['chrome'], at, 0.005, 0.004, axis='z', seg=6, smooth=False)
    # Return the rim to the bumper. A 4 mm edge alone left daylight
    # behind both plates. Sink the four corners just inside the skin.
    # Follow the face winding around the rim so all four sides face out.
    out = Vector((0, 0, 1 if n.z > 0 else -1))
    back = [K.project(bvh, p, out)[0] - out * .004 for p in lip]
    for i in range(4):
        part.face([back[i - 1], back[i], lip[i], lip[i - 1]], mats['trim'], smooth=False)


def plates(part, mats, bvh):
    for key, (y, back) in (('front', D.PLATE_F), ('rear', D.PLATE_R)):
        fr = frame(key)
        p, n = fr.hit(bvh, 0.0, y)
        n = Vector((0, n.y, n.z)).normalized()
        plate(part, mats, bvh, p + n * back, n)


# our own drawing of the marks (no artwork taken): a wide rounded tile with an arch, a stem under it and a stem beside
# it; plain letters across the boot lid and for the model's name on its right
MARK = [[(-0.62, -0.55), (-0.62, 0.50), (0.10, 0.50), (0.10, -0.55)], [(-0.26, -0.55), (-0.26, 0.12)],
        [(0.56, -0.55), (0.56, 0.50)]]


def _o(cx, r=0.5, n=10):
    return [(cx + r * 0.62 * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n)) for k in range(n + 1)]


GLYPH = {   # strokes in a 1-high line, each letter's own x from 0; (advance, strokes)
    'x': (0.75, [[(0.0, -0.5), (0.62, 0.5)], [(0.0, 0.5), (0.62, -0.5)]]),
    'i': (0.30, [[(0.05, -0.5), (0.05, 0.5)]]),
    'a': (0.85, [_o(0.31), [(0.62, -0.5), (0.62, 0.5)]]),
    'o': (0.85, [_o(0.31)]),
    'm': (1.20, [[(0.0, -0.5), (0.0, 0.5), (0.48, 0.5), (0.48, -0.5)], [(0.48, 0.5), (0.96, 0.5), (0.96, -0.5)]]),
    'S': (0.85, [[(0.6, 0.32), (0.45, 0.5), (0.15, 0.5), (0.0, 0.3), (0.15, 0.05), (0.45, -0.05), (0.6, -0.3), (0.45, -0.5),
                  (0.15, -0.5), (0.0, -0.32)]]),
    'U': (0.85, [[(0.0, 0.5), (0.0, -0.3), (0.15, -0.5), (0.45, -0.5), (0.6, -0.3), (0.6, 0.5)]]),
    '7': (0.85, [[(0.0, 0.5), (0.6, 0.5), (0.2, -0.5)]]),
    'M': (0.95, [[(0.0, -0.5), (0.0, 0.5), (0.35, -0.1), (0.7, 0.5), (0.7, -0.5)]]),
    ' ': (0.35, []),
}


def lettering(part, mats, bvh, fr, text, uc, vc, h, mat, gap=0.0):
    """text in plain strokes on the surface, centred at (uc, vc) in frame fr, h high"""
    total = sum(GLYPH[c][0] + gap for c in text) * h
    u = uc - total / 2
    for c in text:
        w, strokes = GLYPH[c]
        for st in strokes:
            pts = [(u + a * h, vc + b * h) for a, b in st]
            strip(part, bvh, polyline(pts, max(4, 2 * len(pts))), fr, 0.17 * h, mats[mat], lift=0.004)
        u += (w + gap) * h


def badges(part, mats, bvh):
    fr = frame('nose')                                              # the bonnet's badge: 75 x 28 mm (k68)
    yc, hw, hh = fr.uv((0, D.BADGE_F[0], D.BADGE_F[1]))[1], 0.0375, 0.014
    flat_patch(part, bvh, superellipse(0.0, yc, hw, hh, n=24, p=4.5), fr, mats['chrome'], lift=0.004, step=0.008)
    for st in MARK:
        strip(part, bvh, polyline([(u * hh * 1.5, yc + v * hh * 0.95) for u, v in st], 10), fr, 0.22 * hh, mats['trim'], lift=0.0052)
    fr = frame('rear')                                              # the lettering on the boot lid, spaced wide (k32)
    lettering(part, mats, bvh, fr, 'xiaomi', 0.0, D.LETTER_Y, D.LETTER_H, 'chrome', gap=1.05)
    ux, uy = -D.MODEL_BADGE[0], D.MODEL_BADGE[1]                    # the model's name on the lid's right (k32)
    lettering(part, mats, bvh, fr, 'SU7', ux - 0.036, uy, 0.022, 'chrome')
    lettering(part, mats, bvh, fr, 'Max', ux + 0.042, uy, 0.020, 'reflector')


def build(body, mats, shell, bvh, count, bare=False):
    p = K.Part('mirrors')
    for s in (1, -1):
        mirror(p, mats, s)
    lidar(p, mats, bvh)
    count['mirrors'] = p.tris()
    p.build(body)
    if bare:
        return
    panel_seams(shell, mats)
    lp = K.Part('lamps')
    headlamps(lp, mats, bvh)
    taillamp(lp, mats, bvh)
    # The clear insert shares the trim draw. Collect its colours last, after
    # the underbody, to retain the addresses of all the existing atlas cells.
    windows = K.Part('window_reverse')
    reverse_lenses(windows, mats, bvh)
    count['lamps'] = lp.tris() + windows.tris()
    lp.build(body)
    windows.build(body)
    bp = K.Part('trimwork')
    patches(bp, mats, bvh)
    lines(bp, mats, bvh)
    plates(bp, mats, bvh)
    badges(bp, mats, bvh)
    count['trimwork'] = bp.tris()
    # Keep the incidental UVs of the lower painted inserts off the panel mask.
    for f in bp.bm.faces:
        if bp.slots[f.material_index] == mats['paint']:
            for loop in f.loops:
                loop[bp.uv].uv = (0, 0)
    bp.build(body)
