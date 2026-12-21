"""
Parts of the AE86 model and the assembly: materials, body meshes (mirrored halves), pop-up lamps on their hinges,
wheels, lamps, interior and the small details.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

import hayate_kit as K
import hayate_body as BD
import hayate_wheel as WH
import hayate_popup as PU
import hayate_ffd as FF
import hayate_details as DT
import hayate_tex as TX
import hayate_interior as IN
import hayate_extra as EX
import car_common as CC

# ---------------------------------------------------------------- materials


def _principled(name, colour, metallic=0.0, roughness=0.5, emissive=None, strength=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = K.srgb(colour)
    m.diffuse_color = K.srgb(colour)          # the Workbench check renders
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = roughness
    if coat:
        p.inputs['Coat Weight'].default_value = coat
        p.inputs['Coat Roughness'].default_value = 0.03
    if emissive:
        p.inputs['Emission Color'].default_value = K.srgb(emissive)
        p.inputs['Emission Strength'].default_value = strength
    return m


def materials():
    """the game's swappable materials by name, plus our own (≤ 16 in all)"""
    M = {}
    M['paint'] = _principled('paint', '#e9e7e2', metallic=0.0, roughness=0.3, coat=1.0)
    M['accent'] = _principled('accent', '#1a1b1e', metallic=0.15, roughness=0.45, coat=0.6)
    M['glass'] = _principled('glass', '#10161d', metallic=0.1, roughness=0.04)
    M['trim'] = _principled('trim', '#111214', roughness=0.65)
    M['chrome'] = _principled('chrome', '#d8dade', metallic=1.0, roughness=0.12)
    M['headlight'] = _principled('headlight', '#dfe6ee', metallic=0.8, roughness=0.12, emissive='#fff4e0')
    M['taillight'] = _principled('taillight', '#6a0808', roughness=0.25, emissive='#ff1a10')
    M['tire'] = _principled('tire', '#181818', roughness=0.92)
    # silver-painted alloy: flake under lacquer, part diffuse (pure metal turns black at night, with nothing to mirror)
    M['rim'] = _principled('rim', '#acaeb0', metallic=0.63, roughness=0.40)
    M['rim_pocket'] = _principled('rim_pocket', '#393a3c', metallic=0.38, roughness=0.60)
    M['rim_cut'] = _principled('rim_cut', '#bfc0c1', metallic=0.76, roughness=0.33)
    # the body's lettering: the satin silver the wheels had before they became painted alloy (light letters vanish
    # on white paint)
    M['badge'] = _principled('badge', '#8a8d92', metallic=0.85, roughness=0.34)
    M['brake'] = _principled('brake', '#55575b', metallic=1.0, roughness=0.55)   # bare cast-iron calipers
    M['popup_lens'] = _principled('popup_lens', '#dfe6ee', metallic=0.8, roughness=0.15, emissive='#fff4e0')   # fluted glass over the chrome reflector
    M['interior'] = _principled('interior', '#2a2a2d', roughness=0.85)
    M['amber'] = _principled('amber', '#e07a10', roughness=0.2, emissive='#ff8a10')
    # clear lens over a silvered reflector (part diffuse: pure mirror metal is a black hole at night)
    M['reverse'] = _principled('reverse', '#d4d8dc', metallic=0.35, roughness=0.22)
    M['lens_amber'] = _principled('lens_amber', '#b4600d', roughness=0.22, emissive='#ff8a10')
    TX.apply(M['reverse'], TX.rear_reflector(False))
    TX.emission_from(M['lens_amber'], TX.apply(M['lens_amber'], TX.rear_reflector(True)))
    M['disc'] = _principled('disc', '#77787b', metallic=1.0, roughness=0.40)
    M['plate'] = _principled('plate', '#ffffff', roughness=0.5)
    # painted textures: the lenses glow through their own pattern (as in the game: emissiveMap = map)
    for name, paint in (('taillight', TX.tail_lamp), ('headlight', TX.clear_lamp), ('popup_lens', TX.popup_lens),
                        ('amber', TX.amber_lamp)):
        img = paint()
        t = TX.apply(M[name], img)
        TX.emission_from(M[name], t)
    img = TX.plate()
    if img is not None:
        TX.apply(M['plate'], img)
    for name in CC.SWATCHES:           # the shared parts' materials (car_common)
        CC.material_for(M, name)
    return M, {}


def lamps_on(M, night, hazard=False):
    """check renders: the lamps lit (at night the pop-ups, the bumper's clearance lamps and the tail lamps; `hazard`:
    the turn lamps too, as the indicators light them, parked: the pop-ups' lenses off)"""
    for name, s in (('headlight', 3.0), ('popup_lens', 0.0 if hazard else 30.0), ('taillight', 3.0 if night else 0.12),
                    ('amber', 0.0), ('lens_amber', 0.0)):
        p = M[name].node_tree.nodes['Principled BSDF']
        p.inputs['Emission Strength'].default_value = s if night or name == 'taillight' else 0.0
    if hazard:
        for name in ('amber', 'lens_amber'):
            M[name].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 6.0 if night else 2.5


def silver(M):
    """check renders only: paint and the black accent panels in one light silver, so the surfaces read"""
    for name in ('paint', 'accent'):
        p = M[name].node_tree.nodes['Principled BSDF']
        p.inputs['Base Color'].default_value = K.srgb('#c9ccd1')
        p.inputs['Metallic'].default_value = 0.55
        p.inputs['Roughness'].default_value = 0.28
        M[name].diffuse_color = K.srgb('#c9ccd1')


# ---------------------------------------------------------------- assembly


def tris_of(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def build_all(body, root, M, count, ffd=True):
    """ffd: True = the fitted field in fitdata/hayate/ffd.json (when present), False = none, or a Lattice"""
    parts = {}
    hull = K.Mesh('hull')
    BD.build_hull(hull)
    BD.build_nose(hull)
    BD.build_tail(hull)
    hull.mirror_x()
    hull = BD.cut_arches(hull)
    bvh = K.bvh_of(hull)
    # Weld the hatch to the deck before compression. Separate paint meshes
    # quantise their common edge on different grids and leave a hairline gap.
    gh = K.Mesh('greenhouse')
    BD.build_greenhouse(gh)
    gh.mirror_x()
    _split_material(gh, 'paint', hull)
    o = hull.build(body, M, sharp_deg=50)
    count['hull'] = tris_of(o)
    liner, lip = K.Mesh('arch_liners'), K.Mesh('arch_lips')
    BD.arch_parts(liner, lip, bvh)
    for m in (liner, lip):
        m.mirror_x()
        o = m.build(body, M, sharp_deg=60)
        count[m.name] = tris_of(o)

    pod, tub, hinge = PU.build()
    parts['popups'] = []
    count['popups'] = 0
    for side, name in ((1, 'popup_l'), (-1, 'popup_r')):
        h = K.empty(name, body, (side * hinge[0], hinge[1], hinge[2]))
        h['popupClosed'] = PU.CLOSED
        m = pod if side > 0 else pod.mirrored()
        o = m.build(h, M, sharp_deg=40, name=f'{name}_pod')
        count['popups'] += tris_of(o)
        parts['popups'].append(h)
    tub.mirror_x()
    o = tub.build(body, M, name='popup_recess')
    count['popups'] += tris_of(o)

    bp = K.Mesh('bumpers')
    BD.build_bumpers(bp)
    bp.mirror_x()
    o = bp.build(body, M, sharp_deg=50)
    count['bumpers'] = tris_of(o)

    o = gh.build(body, M, sharp_deg=50)
    count['greenhouse'] = tris_of(o)

    # details laid on the body: one BVH of the outer skin
    skin = K.Mesh('skin')
    for m in (hull, bp, gh):
        skin.merge(m)
    bvh = K.bvh_of(skin)
    det = K.Mesh('details')
    lamps_f = K.Mesh('front_lamps')
    lamps_r = K.Mesh('tail_lamps')
    DT.nose(det)
    DT.bumper_front(det, bvh)
    DT.tail(det, bvh)
    DT.stripe(det, bvh)
    DT.handle(det, bvh)
    DT.mirror(det)
    DT.window_trim(det, bvh)
    DT.cowl(det, bvh)
    EX.sym(det, bvh)
    det.mirror_x()
    asym = K.Mesh('details_asym')
    DT.wipers(asym, bvh)
    DT.plates(asym, bvh)
    DT.badges(asym, bvh)
    EX.asym(asym, bvh)
    det.merge(asym)
    # the lamp lenses go to their own objects (the game finds the lamps from the bounds of the meshes using them)
    for name, target in (('headlight', lamps_f), ('taillight', lamps_r)):
        _split_material(det, name, target)
    for m in (det, lamps_f, lamps_r):
        if not len(m.bm.faces):
            # the n44 bumper has no clear lamp: no 'headlight' faces, no empty object
            continue
        o = m.build(body, M, sharp_deg=45)
        count[m.name] = tris_of(o)
    cab = K.Mesh('cabin')
    IN.build_halves(cab)
    cab.mirror_x()
    IN.furnish(cab)
    o = CC.build(cab, body, M, sharp_deg=40)
    count['cabin'] = tris_of(o)
    ex = K.Mesh('exhaust')
    DT.exhaust(ex)
    o = ex.build(body, M, name='exhaust_pipe')
    count['exhaust'] = tris_of(o)

    DT.gaps(body, M)

    # the front end drops ahead of the cowl (measured nose heights), then the fitted field (fitdata/hayate/ffd.json)
    FF.deform_body(body, parts['popups'], BD.front_drop)
    if ffd is not False:
        parts['ffd'] = FF.apply_to_body(body, parts['popups'], None if ffd is True else ffd)
        if parts['ffd'] is not None:
            _bumper_height(body)

    # under the floor (after the fitted field: it hangs from the floor as it is), and the parts added in 2026-11
    ub = K.Mesh('underbody')
    CC.underbody(ub, 0.19, BD.ZF, BD.ZR, BD.TRACK_F, BD.TRACK_R, BD.R_TYRE, tip=(DT.EXHAUST[0], DT.EXHAUST[1], BD.Z_RBUMP + 0.35),
                 layout='FR', axle='live')
    o = CC.build(ub, body, M, sharp_deg=40)
    count['underbody'] = tris_of(o)

    count['wheels'] = 0
    for name, x, z, front in (('fl', BD.TRACK_F / 2, BD.ZF, True), ('fr', -BD.TRACK_F / 2, BD.ZF, True),
                              ('rl', BD.TRACK_R / 2, BD.ZR, False), ('rr', -BD.TRACK_R / 2, BD.ZR, False)):
        pivot = K.empty(f'wheel_{name}', root, (x, BD.R_TYRE, z))
        spin = K.empty(f'spin_{name}', pivot)
        sm, cm, info = WH.wheel_meshes(front, 1 if x > 0 else -1)
        if 'tire' not in M or not M['tire'].get('car_common'):
            M['tire'] = CC.tyre_material(info, 'NOCTURNE', '185/60R14 82H')
            M['tire']['car_common'] = True
        o1 = CC.build(sm, spin, M, name=f'wheel_{name}_parts')
        o2 = CC.build(cm, pivot, M, name=f'caliper_{name}')
        count['wheels'] += tris_of(o1) + tris_of(o2)

    # one material for everything the game does not swap (per moving part), and the sky's share baked into it
    trim = CC.Atlas('trim')
    rim = CC.Atlas('rim', size=2048, fill=('#c3c6ca', 0.36, 0.6))
    disc_rgb, disc_orm, disc_nrm = CC.disc_maps(drilled=False, slotted=False)
    rim.region('disc', disc_rgb, 0.34, 0.92, orm=disc_orm, normal=disc_nrm)
    made = CC.consolidate(root, trim, rim)
    tyres = [o for o in root.children_recursive if o.type == 'MESH' and any(m and m.name == 'tire' for m in o.data.materials)]
    CC.bake_ao(root, made + tyres)
    return parts


# how far the front bumper's face stood too high after the fit (m): see _bumper_height
FACE_DROP = BD.FACE_DROP


def _bumper_height(body):
    """
    The front bumper's face goes down FACE_DROP after the fit; its lower edge stays.
    The fitted field is held by the outlines only, and the bar, the lamps and the plate are on no outline (black on
    black, under the bonnet's lip): after the fit the bar's top stood at 0.642 m in the middle. Measured 2026-11-13
    with the precision gate (tools/gate/facetest.py: the face moved as one piece against the lamps traced on r03 and
    n06, the two late cars; the plate on r03 and n24 says the same): the lenses fit best 4-5 cm lower (IoU on n06
    0.14 -> 0.45 / 0.46, on r03 0.10 -> 0.25 / 0.27, the outlines a little better too; worse again from 6.5 cm).
    The bumper's lower edge IS on the outlines (r03, n24: the apron against the floor) and is right where the field
    put it: taken down with the face it hung 3 cm under the photos' edge (n24 p95 1.65 -> 1.91 %). So the face and
    what is mounted on it go down, the lip at the bottom stays, and the apron between them is that much shorter.
    """
    import numpy as np
    bump = next(o for o in body.children_recursive if o.name == 'bumpers')
    G = FF._world_game(bump)
    front = G[:, 2] > 1.2
    top = float(G[front][:, 1].max())
    # the lower edge by x (the corners rise): the lowest point of the bumper in 5 cm columns
    cols = np.clip((np.abs(G[front, 0]) / 0.05).astype(int), 0, 19)
    floor = np.full(20, np.inf)
    np.minimum.at(floor, cols, G[front, 1])
    floor[~np.isfinite(floor)] = floor[np.isfinite(floor)].min()
    above = G[front, 1] - floor[cols]
    t = np.clip((above - 0.03) / 0.16, 0.0, 1.0)             # the lip (3 cm) stays; whole step from 19 cm above the edge
    w = t * t * (3 - 2 * t)
    G[front, 1] -= FACE_DROP * w
    FF._set_world_game(bump, G)
    # what is mounted on the bumper's face (lamps and bezels round to 45 degrees of the corner: z >= 1.99, the grille's
    # back wall 2.005, the plate, the letters) goes with it as it is, not what is on the wings' corners behind it (the
    # corner lamps: z <= 1.974)
    lip = float(floor.min()) + 0.03
    moved = []
    for name in ('details', 'front_lamps'):
        o = next((c for c in body.children_recursive if c.name == name), None)
        if o is None:
            continue
        G = FF._world_game(o)
        on = (G[:, 2] > BD.Z_NOSE + 0.014) & (G[:, 1] < top + 0.01) & (G[:, 1] > lip)
        if on.any():
            moved.append(float(G[on, 1].min()))
        G[on, 1] -= FACE_DROP
        FF._set_world_game(o, G)
    print(f'BUMPER the face {FACE_DROP * 1000:.0f} mm down (top was {top:.3f} m; lower edge {floor.min():.3f} m kept; '
          f'what is mounted on it started at {min(moved, default=0):.3f} m)')


def _split_material(src, mat, dst):
    """move the faces using material `mat` from Mesh src into Mesh dst"""
    if mat not in src.slots:
        return
    k = src.slots.index(mat)
    faces = [f for f in src.bm.faces if f.material_index == k]
    tmp = bmesh.new()
    uvl = tmp.loops.layers.uv.new('UVMap')
    vmap = {}
    for f in faces:
        vs = []
        for v in f.verts:
            if v not in vmap:
                vmap[v] = tmp.verts.new(v.co)
            vs.append(vmap[v])
        nf = tmp.faces.new(vs)
        nf.smooth = f.smooth
        for l0, l1 in zip(f.loops, nf.loops):
            l1[uvl].uv = l0[src.uv].uv
    dst.merge(tmp, mat=mat)
    bmesh.ops.delete(src.bm, geom=faces, context='FACES')


def fold_popups(parts, closed=True):
    for h in parts.get('popups', []):
        h.rotation_euler.x = h['popupClosed'] if closed else 0.0
