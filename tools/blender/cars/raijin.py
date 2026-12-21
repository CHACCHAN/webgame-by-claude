"""
Subaru Impreza WRX STI sedan (GDB with the "tear-drop" face, 2002-11 –, stock, with the factory high rear wing) for
TOUGE NOCTURNE, game id `raijin`, built from published figures and our own measurements of photos (no outside model,
no photo pixels; the Subaru oval on the grille is our own simple drawing). Run with Blender 5.x:

  blender -t 4 --background --factory-startup --python tools/blender/cars/raijin.py -- --out <file.glb>
      [--render <dir> --views a,b --samples N --size WxH] [--night] [--noffd] [--paint #rrggbb]

GLB contract (render/CarModel.ts): metres, +Y up, +Z forward, ground at y = 0, origin midway between the axles;
node `body` (all body meshes), wheel pivots wheel_fl/fr/rl/rr at the wheel centres with spin_* children (tyre, rim,
disc) and the calipers beside spin; materials named paint, glass, trim, chrome, headlight, taillight, tire, rim, brake.
Modules: raijin_kit (frames, meshes, export), raijin_shell (the body loft), raijin_parts (lamps, grille, wing,
mirrors, trim, interior), raijin_wheels (wheels, brakes), raijin_scene (check renders).
"""
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in the repo
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import raijin_kit as K  # noqa: E402
import raijin_data as D  # noqa: E402
import numpy as np  # noqa: E402
import raijin_shell as SH  # noqa: E402
import raijin_cuts as CU  # noqa: E402
import raijin_parts as PT  # noqa: E402
import raijin_wheels as WH  # noqa: E402
import raijin_ffd as FFD  # noqa: E402
import bpy  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


OUT = opt('--out')
RENDER = opt('--render')
VIEWS = opt('--views', 'front34')
SAMPLES = int(opt('--samples', '32'))
SIZE = tuple(int(v) for v in opt('--size', '1280x720').split('x'))
NIGHT = '--night' in argv


TEX = os.path.join(os.path.dirname(HERE), 'textures', 'raijin')


def _field(box, width):
    x0, x1, y0, y1 = box
    height = round(width * (y1 - y0) / (x1 - x0))
    return np.meshgrid(x0 + (np.arange(width) + .5) * (x1 - x0) / width,
                       y0 + (np.arange(height) + .5) * (y1 - y0) / height)


def _margin(w, v, outline):
    """Depth inside one of the lamp's tapered chambers in its measured projection plane."""
    pts = D.closed_spline(outline, 5)
    i = pts.index(min(pts))
    pts = pts[i:] + pts[:i + 1]
    j = pts.index(max(pts))
    a = np.interp(w, *zip(*pts[:j + 1]))
    b = np.interp(w, *zip(*pts[j:][::-1]))
    return np.minimum(np.minimum(w - pts[0][0], pts[j][0] - w),
                      np.minimum(np.maximum(a, b) - v, v - np.minimum(a, b)))


def _ridge(d, width):
    return np.exp(-(d / width) ** 2)


def _tail_map():
    """Red return prisms and a separate silvered wedge. TAIL_BOX and the bulb centres also drive rearOptics.ts."""
    import car_common as CC
    w, v = _field(D.TAIL_BOX, 928)
    edge = _margin(w, v, D.TAIL_OUTLINE)
    wedge = _margin(w, v, D.TAIL_CLEAR)
    # The long reflector has rows of horizontal flutes over staggered facets. Leave a dark valley
    # under its clear divider and a narrow red return right at the lip of the lens.
    t = (v + .06 * (w - .035) ** 2) / .0065
    u = (w - .12 * v) / .009 + .5 * np.floor(t)
    flute = (t % 1) ** 2
    facet = np.abs(u % 1 - .5) * 2
    red = .435 + .155 * flute + .115 * facet + .035 * np.cos(w * 45 + .3) + .09 * _ridge(v + .033, .029)
    red += .12 * _ridge(t % 1 - .19, .10) * facet - .18 * _ridge(t % 1 - .04, .095)
    red *= .55 + .45 * np.clip(edge / .013, 0, 1)
    red += .18 * _ridge(edge - .007, .0013) - .19 * _ridge(wedge + .003, .002)
    # A fluted Fresnel stop optic. Unskew just its interior for the rake of the rear corner.
    cx, cy, cr = D.TAIL_ROUND2
    x, y = (w - cx - .21 * (v - cy)) * 1.03 / cr, (v - cy) / cr
    r, a = np.hypot(x, y), np.arctan2(y, x)
    step = (r * 9.5) % 1
    rays = np.cos(24 * a) * .5 + .5
    bowl = .625 + .16 * step + .115 * rays * r + .1 * np.cos(2 * a + .6) ** 6
    bowl += .25 * _ridge(r, .24) + .13 * _ridge(step - .78, .12) - .30 * _ridge(step - .12, .105)
    bowl = np.where(r < .79, bowl, .41 + .46 * rays + .13 * _ridge(r - .89, .035))
    red = np.where(r < 1.085, np.where(r < .95, bowl, .24 + .33 * _ridge(r - .97, .018)), red)
    rgb = np.stack((red, .08 * red + .42 * red ** 7, .065 * red + .19 * red ** 6), -1)
    # Cool, neutral surfaces keep the red emission mask off the reverse chamber.
    ribs = ((w - .09 * v) / .006) % 1
    silver = .285 + .255 * ribs + .12 * np.sin(205 * v + .4 * np.sin(w * 82))
    silver += .30 * _ridge(wedge - .005, .002) + .21 * _ridge(v - .068, .003) - .20 * _ridge(wedge, .003)
    for x, y, radius in D.TAIL_BULBS:
        r, a = np.hypot(w - x, v - y) / radius, np.arctan2(v - y, w - x)
        reflector = .27 + .24 * (r * 4 % 1) + .23 * np.cos(a * 7) ** 4 + .32 * _ridge(r - .79, .06)
        reflector = np.where(r < .47, .25 + .72 * _ridge(r, .32), reflector)
        silver = np.where(r < 1.04, reflector - .24 * _ridge(r - .96, .06), silver)
    clear = silver[..., None] * [.94, .98, 1.04]
    return CC.new_image('taillight', np.where((wedge > 0)[..., None], clear, rgb))


def _head_map():
    """Projector glass, high beam bowl and ridged amber inserts under the common cover."""
    import car_common as CC
    w, v = _field(D.HEAD_BOX, 896)
    edge = _margin(w, v, D.HEAD_OUTLINE)
    silver = .19 + .15 * np.cos(v * 84 + w * 4) + .39 * _ridge(edge - .012, .003)
    silver += .35 * _ridge(v + .048 - .026 * w, .004) + .25 * _ridge(v - .035, .009)
    rgb = silver[..., None] * [.9, .97, 1.05]
    for cx, cy, radius in (D.HEAD_HIGH, D.HEAD_PROJECTOR, D.HEAD_POSITION):
        x, y = .97 * (w - cx - .2 * (v - cy)) / radius, (v - cy) / radius
        r, a = np.hypot(x, y), np.arctan2(y, x)
        shell = .22 + .44 * (np.sin(a + .3) ** 4) + .24 * _ridge(r - .95, .025)
        if cx == D.HEAD_PROJECTOR[0]:
            blue = .13 + .36 * _ridge(r, .46) + .32 * _ridge(y + .38, .1) + .24 * _ridge(r - .57, .028)
            blue += .72 * _ridge(np.hypot(x - .11, y - .37), .11) + .28 * _ridge(y - .34, .055)
            glass = blue[..., None] * [.72, .88, 1.12]
            shell *= .5 + .5 * _ridge(r - .795, .065)
        else:
            cuts = (a * 14 / np.pi) % 1
            reflector = .21 + .33 * cuts + .27 * (r * 4 % 1) + .16 * np.cos(2 * a + .45)
            reflector = np.where(r < .31, .14 + .85 * _ridge(r, .16), reflector)
            glass = reflector[..., None] * [.93, .98, 1.04]
        face = np.where((r < (.65 if cx == D.HEAD_PROJECTOR[0] else .91))[..., None], glass, shell[..., None])
        rgb = np.where((r < 1.05)[..., None], face, rgb)
    amber = np.maximum(_margin(w, v, D.HEAD_AMBER), _margin(w, v, D.HEAD_STREAK))
    rib = .48 + .29 * ((w - .16 * v) / .005 % 1) + .19 * (v / .008 % 1) + .12 * _ridge(amber - .004, .002)
    rgb = np.where((amber > 0)[..., None], rib[..., None] * [1.04, .58, .16], rgb)
    return CC.new_image('headlight', rgb * np.clip(edge[..., None] / .007, .17, 1))


def materials(paint='#1f47a8'):
    m = K.Materials()
    m.add('paint', paint, metallic=0.55, roughness=0.34, coat=0.35)
    m.add('glass', '#0d1218', metallic=0.1, roughness=0.05)
    m.add('trim', '#111214', roughness=0.6)
    m.add('under', '#0b0b0c', roughness=0.9)
    # metal parts are metal (metallic 1): the chrome trim, exhaust tip and badges, the gold-painted forged alloys
    # (a metallic paint: the base reads as metal), the brake discs, the fog lamps' reflectors; the head lamps'
    # reflectors are the textured lens, chrome under a clear cover
    m.add('chrome', '#d8dade', metallic=1.0, roughness=0.12)
    m.add('indicator', '#d98c3c', roughness=0.12, metallic=0.2)
    m.add('lamp_clear', '#c9ccd2', roughness=0.14, metallic=1.0)
    m.add('lens_lip', '#720817', roughness=0.17, metallic=0.23)
    m.add('lens_ruby', '#c11116', roughness=0.13, metallic=0.22)
    m.add('reflector_rim', '#868e99', roughness=0.2, metallic=0.92)
    m.add('lamp_smoke', '#232730', roughness=0.23, metallic=0.63)
    m.add('interior', '#232325', roughness=0.85)
    m.add('rim', '#a3844c', metallic=1.0, roughness=0.32)
    m.add('rim_cut', '#bea06a', metallic=1.0, roughness=0.25)
    m.add('rim_barrel', '#514636', metallic=0.8, roughness=0.53)
    m.add('brake', '#c8a032', metallic=0.3, roughness=0.4)
    m.add('disc', '#6a6c70', metallic=1.0, roughness=0.40)
    load = lambda n: bpy.data.images.load(os.path.join(TEX, n))
    m.textured('headlight', _head_map(), roughness=0.3, metallic=1.0, emissive_map=True, coat=1.0)
    m.textured('taillight', _tail_map(), roughness=0.2, emissive_map=True, coat=1.0)
    m.textured('plate', load('plate.png'), roughness=0.5)
    m.textured('grille', load('grille.png'), roughness=0.6)
    m.mats['cowl'] = m.mats['trim']
    import car_common as CC
    for name in ('c_dash', 'c_plastic', 'c_carpet'):        # the cabin's swatches (car_common)
        CC.material_for(m.mats, name)
    return m


def finish(root, body, mats):
    """after the body's last deformation (car_common): the underside (a front engine driving all four wheels, the
    rear on arms, the rear silencer across the car behind the axle, its big tip on the left; the tank ahead of the axle), the plain materials into two painted atlases, every
    corner's share of the sky. The grille's mesh picture repeats, so it stays a material; so does the plate."""
    import car_common as CC
    import hayate_kit as HK
    CC.underseal([o for o in body.children_recursive if o.type == 'MESH'], mats)
    ub = HK.Mesh('underbody')
    x, y, z = PT.EXHAUST
    CC.underbody(ub, 0.19, SH.FRONT_AXLE, SH.REAR_AXLE, WH.TRACK_F, WH.TRACK_R, WH.R_TYRE, tip=(x, y, z + 0.10),
                 layout='AWD', axle='irs', silencer='across')
    print('TRIS underbody', ub.tris())
    CC.build(ub, body, mats)
    trim = CC.Atlas('trim')
    rim = CC.Atlas('rim', size=2048, fill=('#8a8c8f', 0.32, 0.85))
    disc_rgb, disc_orm, disc_nrm = CC.disc_maps()
    rim.region('disc', disc_rgb, 0.34, 0.92, orm=disc_orm, normal=disc_nrm)
    made = CC.consolidate(root, trim, rim, own=('tire', 'plate', 'grille'))
    tyres = [o for o in root.children_recursive
             if o.type == 'MESH' and any(mm and mm.name == 'tire' for mm in o.data.materials)]
    CC.bake_ao(root, made + tyres)


def lamp_report(root):
    """centre and size of each lamp lens (game frame), per side; also the exhaust tip"""
    out = {}
    for o in root.children_recursive:
        if o.type != 'MESH':
            continue
        names = [ms.name for ms in o.data.materials]
        for p in o.data.polygons:
            n = names[p.material_index] if p.material_index < len(names) else ''
            if n in ('headlight', 'taillight', 'indicator') or (o.name == 'exhaust' and n == 'chrome'):
                key = 'exhaust' if o.name == 'exhaust' else n
                for vi in p.vertices:
                    g = K.G(o.matrix_world @ o.data.vertices[vi].co)
                    out.setdefault((key, 'L' if g[0] > 0 else 'R'), []).append(g)
    res = {}
    for (k, side), pts in sorted(out.items()):
        lo = [min(p[i] for p in pts) for i in range(3)]
        hi = [max(p[i] for p in pts) for i in range(3)]
        c = [round((a + b) / 2, 3) for a, b in zip(lo, hi)]
        sz = [round(b - a, 3) for a, b in zip(lo, hi)]
        res[(k, side)] = c
        print('LAMP', k, side, 'centre', c, 'size', sz)
    return res


def build(o=None):
    """the whole car into the (cleared) scene; o: {'paint': '#rrggbb', 'ffd': True (fitdata/raijin/ffd.json) | False |
    a raijin_ffd.Lattice}. Returns (root, materials, lamp report)"""
    o = o or {}
    m = materials(o.get('paint', '#1f47a8'))
    root = K.empty('raijin')
    body = K.empty('body', parent=root)
    shell = K.Part('body_shell')
    _, shell_rows = SH.build(shell)
    print('TRIS shell', shell.tris())
    shell_obj = shell.build(body, m.mats, sharp=50.0)
    print('NONMANIFOLD before cuts', CU.check_manifold(shell_obj))
    clean = K.Surface(K.bvh_of([shell_obj]))     # the uncut shell: lamps follow it over the grille's opening
    CU.apply(shell_obj, m.mats)
    print('NONMANIFOLD after cuts', CU.check_manifold(shell_obj))
    K.smooth_by_angle(shell_obj, 50.0)
    surf = K.Surface(K.bvh_of([shell_obj]))
    det = K.Part('details')
    PT.lamps(det, clean)
    PT.trunk_lip(det, surf)
    PT.lips(det, shell_rows)
    PT.side_details(det, surf)
    PT.fog_covers(det, clean)
    PT.door_mirror(det, surf)
    PT.nozzles(det, surf)
    PT.arch_lips(det, surf)
    PT.mirror(det)
    PT.grilles(det, clean)
    aero = K.Part('aero')
    PT.wing(aero, surf)
    PT.mirror(aero)
    PT.hood_scoop(aero, surf)
    PT.wipers(det, surf)
    PT.plates(det, surf, clean)
    cab = K.Part('interior')
    PT.interior(cab)
    ex = K.Part('exhaust')
    PT.exhaust(ex)
    tris = {'body_shell': sum(len(p.vertices) - 2 for p in shell_obj.data.polygons), 'details': det.tris(), 'exhaust': ex.tris(),
            'aero': aero.tris(), 'interior': cab.tris()}
    cab.build(body, m.mats, sharp=40.0)
    import car_common as CC
    import hayate_kit as HK
    fur = HK.Mesh('furniture')
    PT.furnish(fur)
    tris['furniture'] = fur.tris()
    CC.build(fur, body, m.mats)
    aero.build(body, m.mats, sharp=40.0)
    det.build(body, m.mats, sharp=40.0, weld=False)
    ex.build(body, m.mats)
    PT.shut_lines(body, m.mats['paint'], shell_rows)
    pivots, wt = WH.build(root, m.mats)
    for k, v in wt.items():
        tris['wheel_' + k] = v
    for k, v in tris.items():
        print('TRIS', k, v)
    print('TRIS total', sum(tris.values()))
    used = set()
    for ob in root.children_recursive:
        if ob.type == 'MESH':
            used.update(ms.name for ms in ob.data.materials)
    print('MATERIALS', len(used), sorted(used))
    if o.get('ffd', True) is not False:
        # the fitted displacement field (fitdata/raijin/ffd.json, from the photo silhouettes) on every body mesh
        L = FFD.apply_to_body(body, None if o.get('ffd', True) is True else o['ffd'])
        print('FFD', 'none' if L is None else 'applied')
    bpy.context.view_layer.update()
    lamps = lamp_report(root)
    finish(root, body, m.mats)
    bpy.context.view_layer.update()
    return root, m.mats, lamps


def main():
    K.clear_scene()
    root, mats, lamps = build({'ffd': '--noffd' not in argv, 'paint': opt('--paint', '#1f47a8')})
    if OUT:
        K.export_glb(OUT, root)
    if RENDER:
        import raijin_scene as S
        S.scene(night=NIGHT)
        if NIGHT:
            S.night_lights(mats, lamps)
        os.makedirs(RENDER, exist_ok=True)
        for v in VIEWS.split(','):
            S.render(v, os.path.join(RENDER, f'{v}.png'), size=SIZE, samples=SAMPLES)


if __name__ == '__main__':
    main()
