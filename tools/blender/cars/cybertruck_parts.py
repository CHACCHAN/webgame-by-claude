"""
The Cybertruck's pieces besides the stainless shell: lamps (front light bar lenses, low/high beam strips, tail light
bar), door mirrors, the single wiper, side markers, the T badge and a simple cabin (seen through the glass). Game frame
(cybertruck_shape); every piece is built for the left side and mirrored where the truck has two.
"""
import math

import cybertruck_shape as CS


def faces_to_part(part, faces, smooth=False, uv_for=None):
    """uv_for: {material: (u, v)}, one texture spot for every face of that material without its own UVs"""
    for f in faces:
        uvs = getattr(f, 'uvs', None)
        if not uvs and uv_for and f.mat in uv_for:
            uvs = [uv_for[f.mat]] * len(f.pts)
        part.face(f.pts, f.mat, smooth=smooth, uvs=uvs)


def mirrored(faces):
    res = []
    for f in faces:
        g = CS.Face([CS.mirror(p) for p in reversed(f.pts)], f.tag, f.mat)
        if getattr(f, 'uvs', None):
            g.uvs = list(reversed(f.uvs))
        res.append(g)
    return res


def convex(planes, mat):
    fs = CS.solid(planes)
    for f in fs:
        f.mat = mat
    return fs


def _meet(a, b, c):
    """the point on three planes (n, d)"""
    (n1, d1), (n2, d2), (n3, d3) = a, b, c
    det = CS.dot(n1, CS.cross(n2, n3))
    v = CS.add(CS.add(CS.mul(CS.cross(n2, n3), d1), CS.mul(CS.cross(n3, n1), d2)), CS.mul(CS.cross(n1, n2), d3))
    return CS.mul(v, 1.0 / det)


def lamp_outlines(P, S):
    """every lamp's outline in the game frame, as ordered polygons (the same vertex order as the tracings in
    fitdata/cybertruck/lamps.json): the front light bar (the chamfer between hood and face), the headlamp slits under
    the face, the tail light band, the lit corner blocks and the centre line of the tail light bar"""
    m = CS.mirror
    o = {}
    # front light bar: ends on the sides, kinks where the centre chamfer meets the corner chamfers
    Et = _meet(S.bar_k, S.hood, S.side)
    Kt = _meet(S.bar_k, S.bar_c, S.hood)
    Eb = _meet(S.bar_k, S.corner, S.side)
    Kb = _meet(S.bar_k, S.bar_c, S.front)
    o['bar'] = [Et, Kt, m(Kt), m(Et), m(Eb), m(Kb), Kb, Eb]
    # headlamp slits: just under the stainless face's lower edge, near the kinks
    zf = lambda y: (S.front[1] - S.front[0][1] * y) / S.front[0][2]
    y1 = P['y_ff'] - P['hl_gap']
    y0 = y1 - P['hl_h']
    xo, xi = P['hl_x1'], P['hl_x0']
    q = [(xo, y1, zf(y1)), (xi, y1, zf(y1)), (xi, y0, zf(y0)), (xo, y0, zf(y0))]
    o['hl_l'] = q
    o['hl_r'] = [m(p) for p in q]
    # tail: the black band across the tailgate's top, the lit corner blocks, the thin centre line
    T, tl = S.T, S.tg_tl
    zt = lambda y: T[2] + (T[1] - y) * tl          # on the tailgate plane (its foot leans forward)
    yt, yb = T[1], P['y_lb']
    sw = S.sw
    o['band'] = [(sw, yt, zt(yt)), (-sw, yt, zt(yt)), (-sw, yb, zt(yb)), (sw, yb, zt(yb))]
    x0 = sw - P['tl_kx']
    x1 = x0 - P['tl_kw']
    ya = yt - P['tl_kt']
    yc = ya - P['tl_kh']
    q = [(x0, ya, zt(ya)), (x1, ya, zt(ya)), (x1, yc, zt(yc)), (x0, yc, zt(yc))]
    o['tl_l'] = q
    o['tl_r'] = [m(p) for p in q]
    ym = yt - P['tl_cy']
    h = P['tl_ch'] / 2
    c = P['tl_cw']
    o['tl_c'] = [(c, ym + h, zt(ym + h)), (-c, ym + h, zt(ym + h)), (-c, ym - h, zt(ym - h)), (c, ym - h, zt(ym - h))]
    xl = sw - P['tk_w']
    o['tl_line'] = [(xl, ym + h, zt(ym + h)), (-xl, ym + h, zt(ym + h)), (-xl, ym - h, zt(ym - h)), (xl, ym - h, zt(ym - h))]
    return o


def _lens(pts, normal_sign_axis, sign, out, mat, uvs):
    """a lens face over the outline, standing `out` along the axis off the surface, facing outwards"""
    ax = normal_sign_axis
    q = [tuple(p[i] + (out * sign if i == ax else 0.0) for i in range(3)) for p in pts]
    f = CS.Face(q, 'lamp', mat)
    if f.normal()[ax] * sign < 0:
        f.pts.reverse()
        uvs = list(reversed(uvs))
    f.uvs = uvs
    return f


# texture layout (cybertruck_textures.py): headlight.png u < 0.5 the light bar, u > 0.5 a headlamp slit's cells;
# taillight.png u < 0.5 the light bar line (lit centre, dimmer outer parts), u > 0.5 a corner block
def lamps(P, S, lamp_spec=None):
    """lamp lenses (both sides): headlamp slits, the tail light line and corner blocks, side markers"""
    o = lamp_outlines(P, S)
    res = []
    for k in ('hl_l', 'hl_r'):
        q = o[k]
        u = [(1.0, 1.0), (0.5, 1.0), (0.5, 0.0), (1.0, 0.0)] if k == 'hl_l' else [(0.5, 1.0), (1.0, 1.0), (1.0, 0.0), (0.5, 0.0)]
        res.append(_lens(q, 2, 1, 0.003, 'headlight', u))
    q = o['tl_line']
    res.append(_lens(q, 2, -1, 0.003, 'taillight', [(0.0, 1.0), (0.5, 1.0), (0.5, 0.0), (0.0, 0.0)]))
    for k in ('tl_l', 'tl_r'):
        q = o[k]
        u = [(1.0, 1.0), (0.5, 1.0), (0.5, 0.0), (1.0, 0.0)]
        res.append(_lens(q, 2, -1, 0.004, 'taillight', u))
    # side markers: amber at the front bumper's side, red reflectors at the rear bumper's side (not lamp material: the
    # game takes the tail lamps' position from the taillight faces)
    def marker(z0, z1, y0, y1, x, mat):
        f = CS.Face([(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)], 'marker', mat)
        if f.normal()[0] < 0:
            f.pts.reverse()
        f.uvs = [(0.75, 0.5)] * 4
        return [f]
    mk = marker(P['fb_z'] - 0.20, P['fb_z'] - 0.12, P['fb_top'] - 0.035, P['fb_top'] - 0.012, P['fb_side'] + 0.003, 'indicator')
    res += mk + mirrored(mk)
    # rear reflectors: on the side just under the stainless near the tail, and facing back on the black strip between
    # the tailgate's stainless and the bumper, near the corners (photos p150, p193)
    T, tl = S.T, S.tg_tl
    yr = P['y_tgb'] - 0.012
    mk = marker(T[2] + 0.20, T[2] + 0.31, yr - 0.018, yr, S.sw + 0.002, 'reflector')
    y0, y1 = 0.5 * (P['y_tgb'] + P['rb_top']) - 0.010, 0.5 * (P['y_tgb'] + P['rb_top']) + 0.010
    zt = lambda y: T[2] + (T[1] - y) * tl - 0.003
    f = CS.Face([(S.sw - 0.04, y0, zt(y0)), (S.sw - 0.16, y0, zt(y0)), (S.sw - 0.16, y1, zt(y1)), (S.sw - 0.04, y1, zt(y1))], 'marker', 'reflector')
    if f.normal()[2] > 0:
        f.pts.reverse()
    f.uvs = [(0.75, 0.5)] * 4
    mk.append(f)
    res += mk + mirrored(mk)
    return res


def _tail_rect(S, bounds, inset, lift):
    """Clockwise in the x,y plane, on the leaning tailgate. Lift is measured rearwards."""
    x0, x1, y0, y1 = bounds
    x0, x1, y0, y1 = x0 + inset, x1 - inset, y0 + inset, y1 - inset
    return [(x, y, S.T[2] + (S.T[1] - y) * S.tg_tl - lift)
            for x, y in ((x0, y0), (x0, y1), (x1, y1), (x1, y0))]


def _tail_frame(S, bounds, section, finishes):
    rings = [_tail_rect(S, bounds, inset, lift) for inset, lift in section]
    return [CS.Face([a[i - 1], a[i], b[i], b[i - 1]], 'edge', mat)
            for a, b, mat in zip(rings, rings[1:], finishes) for i in range(4)]


def tailgate(P, S, shell):
    """Fold the stainless skin into the shut lines below the ends of the light bar.
    The broad faces stay exactly on the fitted plane, with the gaps recessed into it."""
    out = [f for f in shell if not (f.tag == 'tg' and f.mat == 'paint')]
    x = S.sw - P['tk_w']
    for a, b in ((-S.sw, -x), (-x, x), (x, S.sw)):
        bounds = (a, b, P['y_tgb'], P['y_lb'])
        out += _tail_frame(S, bounds, [(0, 0), (0.0035, -0.006), (0.005, -0.002), (0.009, 0)],
                           ['trim', 'paint', 'paint'])
        out.append(CS.Face(_tail_rect(S, bounds, 0.009, 0), 'tg', 'paint'))
    return out


def tail_optics(part, P, S):
    """Bevels around the actual emitting faces. The thin centre and the two corner lenses
    keep their original UVs, light levels and surface areas in lamps()."""
    o = lamp_outlines(P, S)
    x, top, _ = o['tl_line'][0]
    bottom = o['tl_line'][2][1]
    c = o['tl_c'][0][0]
    # A ruby edge either side of the measured bright centre. The rest of the bar is smoked.
    for a, b, mat in ((-x, -c, 'lens_smoke'), (-c, c, 'lens_tail_center'), (c, x, 'lens_smoke')):
        for y, s in ((top, 1), (bottom, -1)):
            rows = [[(u, v, S.T[2] + (S.T[1] - v) * S.tg_tl - h) for u in (a, b)]
                    for v, h in ((y, 0.003), (y + s * 0.0025, 0.006), (y + s * 0.0065, 0.0005))]
            part.grid(rows, mat, smooth=False, flip=s > 0, mats=lambda i, j: mat if j == 0 else 'trim')
    for s in (-1, 1):
        x0, y1, _ = o['tl_l'][0]
        x1, y0, _ = o['tl_l'][2]
        a, b = sorted((s * x0, s * x1))
        # Black housing, smoked outer land and polished inside bevel. The divider occupies
        # only the unlit interval at 27–33 % of the height in cybertruck_textures.taillight.
        frame = _tail_frame(S, (a, b, y0, y1), [(-0.004, 0.0005), (-0.001, 0.008),
                                               (0.002, 0.010), (0.005, 0.004)],
                            ['trim', 'lens_smoke', 'lens_ruby'])
        y = y1 - 0.30 * (y1 - y0)
        bounds = (a + 0.004, b - 0.004, y - 0.0025, y + 0.0025)
        frame += _tail_frame(S, bounds, [(0, 0.004), (0.0015, 0.009)], ['lens_ruby'])
        frame.append(CS.Face(_tail_rect(S, bounds, 0.0015, 0.009), 'divider', 'lens_smoke'))
        # Recessed surround of the existing red reflector above the bumper.
        a, b = sorted((s * (S.sw - 0.16), s * (S.sw - 0.04)))
        y = (P['y_tgb'] + P['rb_top']) / 2
        frame += _tail_frame(S, (a, b, y - 0.010, y + 0.010),
                             [(-0.005, 0.0005), (-0.002, 0.006), (0.001, 0.003)], ['under', 'lens_ruby'])
        faces_to_part(part, frame)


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


def _join_edges(f, points):
    """The pillar meets the fold midway along another face's edge. Match
    its subdivisions on both sides before rounding to the GLB grid."""
    ring = []
    for a, b in zip(f.pts, f.pts[1:] + f.pts[:1]):
        ring.append(a)
        ab = CS.sub(b, a)
        edge = []
        for p in points:
            ap = CS.sub(p, a)
            t = CS.dot(ab, ap) / CS.dot(ab, ab)
            if 1e-5 < t < 1 - 1e-5 and CS.norm(CS.sub(ap, CS.mul(ab, t))) < 1e-6:
                edge.append((t, p))
        ring.extend(p for t, p in sorted(edge))
    if len(ring) == len(f.pts):
        return [f]
    c = f.centre()
    return [CS.Face([a, b, c], f.tag) for a, b in zip(ring, ring[1:] + ring[:1])]


def panel_seams(P, S, skin, paint):
    """Form the door edges in the stainless skin, from sill to window seal."""
    import numpy as np

    def door(f):
        return (f.mat == 'paint' and f.tag[:-2] in ('lower', 'side', 'upper')
                and min(y - S.yb(z) for x, y, z in f.pts) < .001
                and min(z for x, y, z in f.pts) < P['af_br_z'] + P['cl_w']
                and max(z for x, y, z in f.pts) > P['ar_bf_z'] - P['cl_w'])

    # The rear door closes against the back corner of the seal.
    dz = (P['w_cb'] + .004 - P['z_sc']) / (S.yb(P['w_cb']) + P['w_bot'] - P['y_db'])
    cuts = [(P['z_sa'], 0.), (P['z_sb'], 0.), (P['z_sc'], dz)]
    # Map only a short run around each joint. Keep every other paint surface on white.
    band = .068
    for z, slope in cuts:
        for edge in (z - band, z + band):
            skin = CS.split(skin, CS.plane((0, -slope, 1), (0, P['y_db'], edge)), select=door)

    def distance(point, z, slope):
        return point[2] - z - slope * (point[1] - P['y_db'])

    points = list(dict.fromkeys(p for f in skin if door(f) for p in f.pts))
    result = []
    for f in skin:
        if not door(f):
            result.append(f)
            continue
        pieces = _join_edges(f, points)
        for z, slope in cuts:
            if abs(distance(f.centre(), z, slope)) <= band:
                for poly in pieces:
                    poly.uvs = [(.5 + distance(q, z, slope) / .16, .5) for q in poly.pts]
                break
        result.extend(pieces)

    # A narrow lip tucked behind the base of the seal catches the sub-mm
    # gaps between the independently quantised trim and stainless meshes.
    window = CS.window_poly(S)
    low, high = window[-1][2], window[0][2]
    pts = [CS.sub(S.up(z, P['w_bot'] + v), (.0015, 0, 0))
           for z, v in ((low, -.003), (low, .003), (high, .003), (high, -.003))]
    lip = CS.Face(pts, 'seal_l', 'trim')
    result += [lip] + mirrored([lip])

    u, v = np.meshgrid(np.arange(256) + .5, np.arange(16) + .5)
    d = (u - 128) * (160 / 256)
    shade = 1 - (.66 * np.exp(-(d / 2.35) ** 4) + .18 * np.exp(-(d / 4.35) ** 2)) * np.clip((8 - abs(v - 8)) / 4, 0, 1)
    _panel_image(paint, shade)
    return result


def edge_rounds(part, P, S, arches):
    """Catch the light on the arch returns and the back of the bumper, inside the measured extent."""
    import bmesh
    bm = part.bm
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.normal_update()

    def outside(v):
        if arches:
            return abs(abs(v.co.x) - (S.sw + P['cl_out'])) < 1e-5
        return abs(-v.co.y - P['rb_z']) < 1e-5

    edges = [e for e in bm.edges if e.is_manifold and all(outside(v) for v in e.verts) and e.calc_face_angle() > 0.5]
    if edges:
        bmesh.ops.bevel(bm, geom=edges, offset=0.005 if arches else 0.008, segments=2, affect='EDGES', clamp_overlap=True)


def bumper_details(part, P, S):
    """front: lower grille and tow-hook covers; rear: bumper treads, plate carrier and hitch receiver"""
    zf = P['fb_z']
    y0, y1 = P['fb_low'] + 0.006, P['fb_low'] + 0.072
    part.box('under', -0.56, 0.56, y0, y1, zf - 0.01, zf + 0.003)
    n = 5
    for k in range(n):
        y = y0 + (k + 0.5) * (y1 - y0) / n
        part.box('trim', -0.55, 0.55, y - 0.004, y + 0.004, zf - 0.01, zf + 0.008)
    for sx in (-1, 1):
        part.box('trim', sx * 0.72 - 0.04, sx * 0.72 + 0.04, y1 + 0.02, y1 + 0.07, zf - 0.01, zf + 0.004, bevel=0.006)
    # Shallow tread ribs on the two rear steps and an unlettered carrier in the plate recess.
    top, rear = P['rb_top'], P['rb_z']
    zc = min(rear + P['rb_cd'], S.T[2] + (S.T[1] - top) * S.tg_tl - 0.005)
    for s in (-1, 1):
        a, b = sorted((s * (P['rb_cx'] + 0.023), s * (P['rb_side'] - 0.084)))
        for k in range(3):
            z = rear + (zc - rear) * (0.22 + k * 0.27)
            part.box('trim', a, b, top - 0.002, top + 0.003, z - 0.005, z + 0.005)
    y = (top + P['rb_mid']) / 2
    part.box('under', -0.178, 0.178, y - 0.070, y + 0.070, zc - 0.012, zc + 0.002, bevel=0.005, segments=1)
    part.box('trim', -0.170, 0.170, y - 0.062, y + 0.062, zc - 0.016, zc - 0.010, bevel=0.002, segments=1)
    for s in (-1, 1):
        part.cylinder('chrome', (s * 0.10, y + 0.042, zc - 0.016), 0.006, 0.005, axis='z', segments=6)
        # Clear reversing bars either side of the plate, under the edge of the step.
        # Width from fitdata/ref p120 relative to the 305 mm plate. Opaque divider
        # ribs sit over the lens. Only the clear material receives the reverse signal.
        mid = s * 0.248
        height = top - 0.018
        part.box('under', mid - 0.072, mid + 0.072, height - 0.014, height + 0.014,
                 zc - 0.010, zc + 0.003, bevel=0.003, segments=1)
        part.box('reverse', mid - 0.064, mid + 0.064, height - 0.009, height + 0.009,
                 zc - 0.013, zc - 0.009, bevel=0.0013, segments=1)
        for k in (-2, -1, 0, 1, 2):
            x = mid + k * 0.0213
            part.box('trim', x - 0.0009, x + 0.0009, height - 0.009, height + 0.009,
                     zc - 0.014, zc - 0.012)
    # the hitch receiver under the lower block, its mouth a little behind the block's face (not past the bumper)
    zr = P['rb_z'] + P['rb_lz'] - 0.03
    part.box('trim', -0.05, 0.05, P['rb_bot'] - 0.02, P['rb_bot'] + 0.06, zr, zr + 0.35, bevel=0.006, segments=1)
    part.box('under', -0.035, 0.035, P['rb_bot'] - 0.005, P['rb_bot'] + 0.045, zr - 0.004, zr + 0.01)


def badge(P, S):
    """the small T in a triangle on the tail band's centre (our own simple drawing)"""
    T = S.T
    tl = S.tg_tl
    yc = 0.5 * (P['y_lb'] + T[1])
    z = lambda y: T[2] + (T[1] - y) * tl - 0.003
    s = 0.035
    tri = CS.Face([(-s, yc - s * 0.6, z(yc)), (s, yc - s * 0.6, z(yc)), (0.0, yc + s * 0.75, z(yc))], 'badge', 'rim')
    if tri.normal()[2] > 0:
        tri.pts.reverse()
    return [tri]


def mirror_unit(P, S):
    """door mirror: an angular housing on a short arm from the door's front corner (left)"""
    z0, z1 = P.get('mir_z0', 0.86), P.get('mir_z1', 1.12)
    y0, y1 = P.get('mir_y0', 1.205), P.get('mir_y1', 1.375)
    x0, x1 = S.sw + 0.03, P.get('mir_x', 1.235)
    pl = [('m_in', CS.plane((-1, 0, 0), (x0, 0, 0))), ('m_out', CS.plane((1, 0, 0), (x1, 0, 0))),
          ('m_bot', CS.plane((0, -1, 0), (0, y0, 0))), ('m_top', CS.plane((0, 1, 0), (0, y1, 0))),
          ('m_back', CS.plane((0, 0, -1), (0, 0, z0))),
          ('m_front', CS.plane3((0, y0, z1), (1, y0, z1), (0, y1, z1 - 0.10), (0, 0, 1))),
          ('m_tip', CS.plane3((x1 - 0.05, 0, z1), (x1, 0, z1 - 0.06), (x1, 1, z1 - 0.06), (1, 0, 1)))]
    housing = convex(pl, 'trim')
    # the glass faces backwards
    g = [CS.Face([(x0 + 0.015, y0 + 0.015, z0 - 0.002), (x1 - 0.015, y0 + 0.015, z0 - 0.002), (x1 - 0.015, y1 - 0.015, z0 - 0.002),
                  (x0 + 0.015, y1 - 0.015, z0 - 0.002)], 'mglass', 'chrome')]
    if g[0].normal()[2] > 0:
        g[0].pts.reverse()
    xa = S.sw - 0.04
    arm = convex([('a_in', CS.plane((-1, 0, 0), (xa, 0, 0))), ('a_out', CS.plane((1, 0, 0), (x0 + 0.01, 0, 0))),
                  ('a_bot', CS.plane((0, -1, 0), (0, y0 + 0.01, 0))), ('a_top', CS.plane((0, 1, 0), (0, y0 + 0.055, 0))),
                  ('a_back', CS.plane((0, 0, -1), (0, 0, z0 + 0.10))), ('a_front', CS.plane((0, 0, 1), (0, 0, z0 + 0.20)))], 'trim')
    return housing + g + arm


def wiper(P, S):
    """the single long wiper, parked along the left A-pillar"""
    f = CS.features(P, S)
    a, b = f['wsb'], f['peak']
    d = CS.unit(CS.sub(b, a))
    n = S.ws[0]
    inward = CS.unit(CS.cross(n, d))
    if inward[0] > 0:
        inward = CS.mul(inward, -1)
    p0 = CS.add(CS.add(a, CS.mul(inward, 0.10)), CS.mul(n, 0.025))
    p1 = CS.add(p0, CS.mul(d, 1.25))
    return p0, p1


def vault_ribs(part, P, S):
    """the vault cover's slats: low ribs across the cover from the cab to the tailgate"""
    T = S.T
    z0, z1 = P['z_rg'] + 0.05, T[2] + 0.06
    n = int((z0 - z1) / 0.07)
    for k in range(n + 1):
        z = z0 - k * (z0 - z1) / n
        a = S.up(z, S.v_roof(z))
        x = a[0] - P['rail'] - 0.01
        y = P['ypk'] + (z - P['zpk']) * S.tan_r
        part.box('vault', -x, x, y - 0.004, y + 0.004, z - 0.006, z + 0.006)


def underbody(part, P, S):
    """the floor pan that closes the body from below; what hangs under it (battery case, drive units, shafts, arms)
    comes from the shared kit (cybertruck.finish)"""
    # Stop the wide part of the pan at the inboard ends of the two openings.
    part.box('under', -0.80, 0.80, P['y_rk'] - 0.02, P['y_rk'] + 0.06,
             P['ar_bf_z'] + 0.025, P['af_br_z'] - 0.025, bevel=0.03, segments=2)


def cabin(part, P, S):
    """the cabin's tub: floor, dash, console, the screen, the cab's back wall; what stands in it comes from the
    shared kit (furnish)"""
    m = 'interior'
    # Start the footwell behind the arch, then step up and over it.
    foot = P['af_br_z'] - 0.025
    brow = P['af_tr_y'] + 0.03
    part.box('c_carpet', -0.92, 0.92, 0.50, 0.56, -1.05, foot)
    part.box('c_dash', -0.90, 0.90, 0.80, 1.10, 1.05, foot)
    part.box('c_dash', -0.90, 0.90, brow, 1.10, foot, 1.75)
    part.box('c_dash', -0.90, 0.90, 1.08, 1.13, 0.98, 1.30, bevel=0.01)            # dash top
    part.box('c_plastic', -0.12, 0.12, 0.56, 0.95, 0.20, 1.05, bevel=0.02)         # console
    part.box('trim', -0.22, 0.22, 1.12, 1.36, 0.98, 1.02, bevel=0.005)             # screen
    part.box(m, -0.95, 0.95, 0.56, 1.30, -1.12, -1.08)                              # cab back wall
    # Line the cab up to the window openings. The shoulder rail, the A pillar
    # and the roof rail use the very same stations as the outside skin.
    features = CS.features(P, S)
    def inset(p):
        return p[0] - 0.008, p[1] - 0.006, p[2]
    a, b, c, d = map(inset, CS.window_poly(S))
    nose, peak = inset(features['wsb']), inset(features['peak'])
    rear = inset(S.up(-1.09, S.v_roof(-1.09)))
    waist = (d[0], d[1] + 0.012, -1.09)
    low_f = (0.915, 0.55, foot)
    toe = (0.915, brow, foot)
    low_r = (0.915, 0.55, -1.09)
    for side in (1, -1):
        for corners in ((low_r, low_f, toe, waist), (toe, a, waist), (a, nose, peak, b),
                        (b, peak, rear, c), (d, c, rear, waist), (toe, nose, a)):
            part.face([(side * x, y, z) for x, y, z in corners[::side]], m, smooth=False)
    part.face([CS.mirror(waist), waist, rear, CS.mirror(rear)], m, smooth=False)
    part.face([CS.mirror(low_f), CS.mirror(toe), toe, low_f], 'c_dash', smooth=False)
    part.face([CS.mirror(toe), CS.mirror(nose), nose, toe], 'c_dash', smooth=False)
    part.face([(-0.95, 1.29, -1.09), (0.95, 1.29, -1.09), waist, CS.mirror(waist)], m, smooth=False)


def furnish(mesh):
    """car_common's furniture (left-hand drive): two front seats with the head rest in one piece, the rear bench
    for three against the cab's back wall, the wheel, the mirror under the windscreen's top (the glass runs from
    1.242 up at z 1.854 to 1.77 up at z 0.303). No instruments' hood, lever or hand brake: the truck has none"""
    import car_common as CC
    for x in (-0.43, 0.43):
        CC.seat(mesh, x, 0.56, 0.05, width=0.54, length=0.56, h=0.30, back=0.60, recline=14.0, headrest='bucket',
                bolster=0.8, cloth='c_leather', insert='c_plastic')
    CC.bench(mesh, -0.80, 0.80, 0.56, -0.95, length=0.55, h=0.28, back=0.58, recline=10.0, places=3, headrests=True,
             cloth='c_leather', insert='c_plastic')
    CC.steering_wheel(mesh, (0.43, 1.13, 0.90), tilt=22.0, R=0.180, column=0.20)
    CC.inside_mirror(mesh, 1.571, 0.600)
