"""
The R34's body: the shell surface (r34_shell) turned into meshes, the wheel arches cut out, glass laid back into its
openings, and the fittings on the body (lamps, grille and intakes, panel lines, handles ...).
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import r34_fit as FIT
import r34_kit as K
import r34_parts as PARTS
import r34_shell as SH

PAINT = '#2f4fa6'          # Bayside Blue-like; the game recolours `paint`


def head_optics():
    """Smoked mask, projector, high beam and the smaller clearance optic in the unrolled lens.
    The map drives the running-light glow too. Keep the housing dark between the reflectors."""
    from car_common import new_image
    u0, v0, u1, v1 = FIT.LAMP_BOX
    u, v = np.meshgrid(np.linspace(u0, u1, 1152), np.linspace(v0, v1, 288))

    def line(x, radius):
        return np.exp(-(x / radius) ** 2)

    sill = 0.604 + np.minimum(u - u0, 0.40) * 0.107 - np.maximum(0, u - 0.95) * 0.03
    mask = 0.074 + 0.052 * (v - v0) / (v1 - v0) + 0.045 * np.cos(70 * (v - sill))
    mask += 0.36 * line(v - sill - 0.011, 0.0013) + 0.08 * line(v - sill - 0.017, 0.003)
    # Fluted silver return visible from the side, with two dark mullions at the corner.
    side = 0.22 + 0.07 * np.cos(1270 * v) + 0.09 * np.cos(97 * u) + 0.04 * np.cos(526 * u)
    side += 0.19 * line(u + 0.06 * (v - 0.7) - 1.037, 0.0015)
    side *= 1 - 0.77 * line(np.minimum(abs(u - 0.952), abs(u - 1.03)) + 0.03 * (v - 0.7), 0.004)
    grey = np.where((u > 0.948) & (v > sill + 0.009) & (v < 0.751), side, mask)
    blue = np.zeros_like(grey)
    for i, (cx, cy, rx, ry) in enumerate(FIT.OPTICS):
        x, y = (u - cx) / rx, (v - cy) / ry
        r, a = np.hypot(x, y), np.arctan2(y, x)
        # Bright rolled bezel with a dark undercut. Each reflector facet picks up a strip of sky.
        rim = (0.56 - 0.33 * y + 0.12 * np.cos(6 * a)) * line(r - 0.96, 0.031)
        fan = np.sin((10 if i == 1 else 8) * a + 0.8 * r)
        band = line(r - 0.73 + 0.12 * y, 0.14)
        bowl = 0.20 + 0.07 * y + (0.19 + 0.13 * fan) * (0.45 + band)
        bowl += 0.22 * line(fan + 0.35, 0.22) + 0.10 * np.cos(38 * r + 2 * fan)
        if i == 0:
            # Rolled cowl round a cool, deeply shaded aspheric lens with a bright lower crescent.
            lens = 0.11 + 0.34 * line(r - 0.36, 0.07) * np.maximum(0, -2 * y)
            lens += 0.48 * line(r, 0.145) + 0.55 * line(x + 0.12, 0.09) * line(y - 0.21, 0.055)
            bowl = np.where(r < 0.47, lens, bowl)
            bowl += (0.39 - 0.45 * y) * line(r - 0.52, 0.028) - 0.22 * line(r - 0.58, 0.04)
            blue += 0.19 * line(r, 0.36)
        elif i == 1:
            bowl += 0.10 * np.cos(54 * r) - 0.11 * line(r - 0.39, 0.04)
            bowl = np.where(r < 0.23, 0.105 + 0.72 * line(r, 0.125) + 0.27 * line(r - 0.18, 0.025), bowl)
        else:
            bowl = 0.27 + 0.12 * y + 0.125 * np.cos(x * 62) * np.cos(y * 53) + 0.60 * line(r, 0.29)
        grey = np.where(r < 1.05, np.where(r < 0.885, bowl, 0.065 + rim), grey)
    # Keep the lamp's tint close to neutral where the bulb is white.
    rgb = np.stack([grey * 0.96, grey + 0.38 * blue, grey * 1.05 + blue], -1)
    return new_image('head_optics', rgb)


def tail_optics():
    """The two sizes use the same red annulus. Only that part is the game's taillight (map = emissiveMap).
    The red reflex and the amber indicator in the centres go into the trim atlas, so stay dark under braking.
    All three maps run to r = 1 at 48 % of the image width, with a margin for the mip levels."""
    from car_common import new_image

    def coords(n):
        t = ((np.arange(n) + 0.5) / n - 0.5) / 0.48
        x, y = np.meshgrid(t, t)
        return x, y, np.hypot(x, y), np.arctan2(y, x)

    def ridge(x, width):
        return np.exp(-(x / width) ** 2)

    # The reflector fans out in facets behind two courses of flutes moulded in the cover. Give the
    # facets a broad return, with a narrow bright fold at one edge of each and a deeper cut at the other.
    x, y, r, a = coords(320)
    sector = 18 * a + 0.08 * np.sin(24 * r)
    flute = np.sin(sector)
    bowl = ridge(r - 0.74, 0.19)
    fold = ridge(flute - 0.32, 0.21) + ridge(flute + 0.32, 0.21)
    red = (0.29 + 0.41 * bowl) * (1 - 0.20 * y + 0.07 * np.cos(6 * a))
    red += 0.19 * fold * bowl - 0.22 * ridge(flute, 0.19) + 0.04 * np.cos(132 * r)
    red += 0.17 * ridge(r - 0.59, 0.015) + 0.14 * ridge(r - 0.92, 0.018) - 0.15 * ridge(r - 0.89, 0.013)
    red *= np.interp(r, [0.51, 0.58, 0.93, 1], [0.38, 1, 1, 0.36])
    glint = np.maximum(0, red - 0.62) ** 1.5
    ring = new_image('tail_ring', np.stack([red, 0.055 * red + glint, 0.08 * red + 0.66 * glint], -1))

    x, y, r, a = coords(144)
    # Fine crossed prisms over the outer reflex, circular steps around the indicator bulb.
    ribs = np.cos(52 * r) * 0.065 + np.cos(26 * a) * 0.035
    prisms = np.cos(36 * (x + y)) * np.cos(36 * (x - y))
    edge = np.interp(r, [0, 0.62, 0.80, 0.93, 1], [1, 1, 0.52, 0.84, 0.28])
    reflex = (0.49 + 0.11 * prisms - 0.16 * y + ribs) * edge
    bulb = (0.55 + 0.32 * ridge(r, 0.23) - 0.10 * y + ribs + 0.06 * np.cos(40 * x)) * edge
    # The small red lenses in the lid and bumper have a fluted face over a dark silvered cup.
    red = (0.52 - 0.13 * y + 0.08 * np.cos(61 * x) + 0.06 * np.cos(29 * y)) * (1 - 0.38 * (x ** 4 + y ** 4))
    fluted = new_image('tail_flutes', np.stack([red, red * 0.09, red * 0.11], -1))
    return ring, fluted, new_image('tail_reflex', np.stack([reflex, reflex * 0.085, reflex * 0.095], -1)), \
        new_image('tail_turn', np.stack([bulb, 0.34 * bulb ** 2, bulb * 0.07], -1))


def materials(tex):
    def img(name):
        p = os.path.join(tex, name)
        return bpy.data.images.load(p) if os.path.exists(p) else None
    m = {}
    m['paint'] = K.material('paint', PAINT, metallic=0.55, roughness=0.32, coat=1.0)
    m['glass'] = K.material('glass', '#0d1114', metallic=0.0, roughness=0.05)
    m['trim'] = K.material('trim', '#111213', roughness=0.55)
    m['cooler'] = K.material('cooler', '#898c8e', metallic=0.48, roughness=0.48)
    m['badge'] = K.material('badge', '#c2c4c8', metallic=0.62, roughness=0.28)
    m['badge_red'] = K.material('badge_red', '#ba1420', metallic=0.25, roughness=0.26)
    m['chrome'] = K.material('chrome', '#d8dadc', metallic=1.0, roughness=0.12)
    m['headlight'] = K.material('headlight', '#dfe6ee', metallic=0.3, roughness=0.15, emissive='#fff4e0', strength=0.0,
                                image=head_optics())
    ring, fluted, reflex, turn = tail_optics()
    m['taillight'] = K.material('taillight', '#7a0a08', roughness=0.25, emissive='#ff1a10', image=ring)
    m['lens_reflex'] = K.material('lens_reflex', '#78080c', roughness=0.22, image=reflex)
    m['lens_turn'] = K.material('lens_turn', '#b43508', roughness=0.20, image=turn)
    m['tire'] = K.material('tire', '#1a1a1b', roughness=0.85, image=img('tyre.png'))
    m['rim'] = K.material('rim', '#87898c', metallic=0.68, roughness=0.39)
    m['brake'] = K.material('brake', '#c9922a', metallic=0.2, roughness=0.4)
    m['disc'] = K.material('disc', '#6c6b69', metallic=0.9, roughness=0.45)
    m['interior'] = K.material('interior', '#1c1c1e', roughness=0.8)
    m['grille'] = K.material('grille', '#0c0c0d', roughness=0.5, image=img('mesh.png'))
    m['plate'] = K.material('plate', '#f2f2ee', roughness=0.4, image=img('plate.png'))
    m['amber'] = K.material('amber', '#d9780f', roughness=0.2, emissive='#ff8a1a', strength=0.0)
    m['lens_clear'] = K.material('lens_clear', '#cdd1d5', metallic=0.1, roughness=0.18, image=img('indicator.png'))
    m['lens_red'] = K.material('lens_red', '#8a0d0c', roughness=0.2, image=fluted)
    return m


def lamps_on(m):
    for name, s in (('headlight', 6.0), ('taillight', 3.0), ('lens_red', 1.5)):
        p = m[name].node_tree.nodes['Principled BSDF']
        p.inputs['Emission Strength'].default_value = s
        img = next((n for n in m[name].node_tree.nodes if n.type == 'TEX_IMAGE'), None)
        if img is not None:
            m[name].node_tree.links.new(img.outputs['Color'], p.inputs['Emission Color'])


# ---------------------------------------------------------------- shell


def shell_grid():
    P, named = SH.cage()
    us, vs = SH.params(P, named)
    S = SH.evaluate(P, us, vs)
    return P, named, us, vs, S


def _ring(S):
    """full rings: left half v 0..17, then the mirrored right half back down (centre points once)"""
    left = S
    right = S[:, -2:0:-1].copy()
    right[..., 0] *= -1
    return np.concatenate([left, right], axis=1)


def build_shell(mats):
    P, named, us, vs, S = shell_grid()
    nv = len(vs)
    F = _ring(S)
    nr = F.shape[1]
    vfull = np.concatenate([vs, vs[-2:0:-1]])

    def row_of(z):
        return named[round(z, 3)]

    rW1, rW0 = row_of(SH.Z_ROOF_F), row_of(SH.Z_COWL)
    rR1, rR0 = row_of(SH.Z_ROOF_R), row_of(SH.Z_BACK)
    rQ, rBr, rBf, rA = row_of(SH.Z_QUARTER), row_of(SH.B_PILLAR[0]), row_of(SH.B_PILLAR[1]), row_of(SH.Z_AFOOT)
    rmid0, rmid1 = row_of(SH.MID_Z[0]), row_of(SH.MID_Z[-1]) + 1.5

    def mat(i, j):
        u = 0.5 * (us[i] + us[min(i + 1, len(us) - 1)])
        j2 = (j + 1) % nr
        v = 0.5 * (vfull[j] + vfull[j2])
        if v < 2.5 and rmid0 <= u <= rmid1:
            return 'trim'
        if 15 <= v and rW1 <= u <= rW0:
            return 'glass'
        if 15 <= v and rR0 <= u <= rR1:
            return 'glass'
        if 12 <= v <= 14:
            if rQ <= u <= rBr and v <= 13:
                return 'glass'
            if rBr <= u <= rBf:
                return 'trim'
            if rBf <= u <= rA:
                return 'glass'
        return 'paint'

    part = K.Part('shell')
    V = part.grid(F, None, closed_v=True, mats=mat)
    # On the flat part of each door the station-to-station change in slope is much
    # smaller than a packed normal step. Use longer quads to interpolate those steps.
    # Weld to the nearest retained station so the sill and shoulder stay connected.
    zs = S[:, 0, 2]
    flat = np.flatnonzero(np.abs(zs) < 0.55)
    keep = np.linspace(flat[0], flat[-1], 6).round().astype(int)
    skin = np.flatnonzero((vfull > 4) & (vfull < 9))
    weld = {}
    for i in flat:
        k = keep[np.argmin(np.abs(zs[keep] - zs[i]))]
        if i != k:
            weld.update({V[i][j]: V[k][j] for j in skin})
    bmesh.ops.weld_verts(part.bm, targetmap=weld)
    bmesh.ops.remove_doubles(part.bm, verts=part.bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    obj = part.build(mats, merge_dist=1e-5)
    return obj, (P, named, us, vs, S), mat


def rear_bumper(mats, uncut):
    # Sample before cutting the wheel openings. Some of the rim is inside the rear arch.
    def width(z, y):
        return uncut.onto(z, y, 'x', 1)[0]

    half = SH.rear_bumper_rows(width)
    P = np.concatenate([half, half[-2::-1] * (-1, 1, 1)])
    part = K.Part('rear_bumper')
    part.grid(P, 'paint', closed_v=True)
    # caps at both ends (inside the rear arches)
    for i in (0, len(P) - 1):
        part.face([tuple(p) for p in P[i]], 'paint')
    bmesh.ops.remove_doubles(part.bm, verts=part.bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    return part.build(mats)


def cut(obj, cutters):
    """boolean difference with every cutter (exact solver), applied through the evaluated mesh"""
    for c in cutters:
        mod = obj.modifiers.new('cut', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.solver = 'EXACT'
        mod.material_mode = 'TRANSFER'
        mod.object = c
        c.hide_render = True
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    obj.modifiers.clear()
    old = obj.data
    obj.data = me
    bpy.data.meshes.remove(old)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    sharpen(obj)


def sharpen(obj, angle=48.0):
    """hard edges where materials meet or faces fold (cut edges): smooth shading must not spread over them"""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    lim = math.radians(angle)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            f1, f2 = e.link_faces
            if f1.material_index != f2.material_index or f1.normal.angle(f2.normal, 0.0) > lim:
                e.smooth = False
    bm.to_mesh(obj.data)
    bm.free()


def cylinder_cutter(centre, r, x0, x1, segments=64):
    part = K.Part('cutter')
    part.cylinder('trim', ((x0 + x1) / 2, centre[1], centre[2]), r, abs(x1 - x0), axis='x', segments=segments)
    return part.build({'trim': bpy.data.materials.get('trim')})


def split_material(obj, name, new_name):
    """move the faces of one material into their own object"""
    me = obj.data
    idx = [i for i, m in enumerate(me.materials) if m.name == name]
    if not idx:
        return None
    new = obj.copy()
    new.data = me.copy()
    new.name = new_name
    bpy.context.scene.collection.objects.link(new)
    for o, keep in ((obj, False), (new, True)):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        dead = [f for f in bm.faces if (f.material_index in idx) != keep]
        bmesh.ops.delete(bm, geom=dead, context='FACES')
        bm.to_mesh(o.data)
        bm.free()
    return new


CUT_FRONT = True      # False: the nose stays uncut (fitdata tools: lamp / feature outlines carried onto the surface)


def build(mats, parent, tex):
    shell, grid, classify = build_shell(mats)
    uncut = FIT.Surface(shell)
    bumper = rear_bumper(mats, uncut)

    def arches(which):
        cs = []
        for (zc, yc, r) in which:
            for s in (1, -1):
                cs.append(cylinder_cutter((0, yc, zc), r, s * 0.50, s * 1.3))
        return cs
    cut(shell, arches((SH.ARCH_F, SH.ARCH_R)) + (FIT.front_cutters(mats, uncut) if CUT_FRONT else []))
    cut(bumper, arches((SH.ARCH_R,)) + FIT.rear_cutters(mats))
    glass = split_material(shell, 'glass', 'glass')
    fit = K.Part('fittings')
    s_shell, s_bumper = FIT.Surface(shell), FIT.Surface(bumper)
    FIT.front_fittings(fit, s_shell)
    FIT.rear_fittings(fit, s_shell, s_bumper)
    fittings = fit.build(mats, merge_dist=0)
    out = [('shell', shell), ('rear_bumper', bumper), ('fittings', fittings), ('exhaust', FIT.exhaust(mats, parent))]
    if glass is not None:
        out.append(('glass', glass))
    for _, o in out:
        o.parent = parent
    out += PARTS.build(mats, parent, shell, bumper, glass, grid, classify)
    PARTS.shut_lines(mats['paint'], out)
    return out
