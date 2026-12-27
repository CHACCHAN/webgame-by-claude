"""
Tobu 90000 series (東武90000系, 2026 東上線「わたし舟」/ Takasebune reverse-slant prow),
three cars as the game shows them (クハ91003 + モハ92003 + クハ90003), photo-matched against Wikimedia Commons
photographs and built with our centralized modern Tobu roof unit & signature twin pure-white boat-prow skirt fins!
"""
import math
import os
import sys
import tempfile

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, 'parts'))
import train_kit as K  # noqa: E402
import tobu90000_body as BD  # noqa: E402
import tobu30000_bogie as BG  # noqa: E402
import tobu30000_coupler as CP  # noqa: E402
import coupler_n1000 as CN  # noqa: E402
import roof_n1000 as RN  # noqa: E402
import tobu_modern_roof as RF  # noqa: E402
import tobu30000_underfloor as UF  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


OUT = opt('--out')
RENDER = opt('--render')
VIEWS = opt('--views', opt('--view', 'hero'))
SAMPLES = int(opt('--samples', '32'))
SIZE = tuple(int(v) for v in opt('--size', '1280x720').split('x'))
TEX = opt('--tex')

CAR_LENGTH = 20.0
BOGIE_Z = 6.90
COUPLER_FACE = 9.94     # positioned cleanly in the open center bay between the twin white boat-prow skirt fins

CARS = (
    ('car0', 'cab', 0.0, False, '91003'),
    ('car1', 'middle', -CAR_LENGTH, False, '92003'),
    ('car2', 'cab', -2 * CAR_LENGTH, True, '90003'),
)


def materials(tex_dir):
    m = K.Materials()
    boxes = BD.add_materials(m, tex_dir)
    for mod in (RF, UF, BG, CP):
        mod.add_materials(m)
    return m, boxes


GEAR_MERGE = {
    'tc_dark': 't9_black', 'tu_dark': 't9_black', 'tmr_dark': 't9_black', 'cp_dark': 't9_black', 'rf_dark': 't9_black',
    'cp_rubber': 't9_rubber', 'tg_rubber': 't9_rubber',
    'tc_steel': 'tg_dark', 'tu_steel': 'tg_dark', 'tmr_metal': 'tg_dark', 'cp_grime': 'tg_dark',
    'cp_worn': 't9_chrome', 'tu_hw': 't9_chrome', 'cp_steel': 't9_skirt_bar', 'tc_skirt': 't9_skirt_bar',
    'tu_lid': 'tu_body', 'tc_box': 'tu_light', 'tg_shoe': 'tc_red', 'rf_ac': 'tmr_ac',
    'tb_steel': 't9_black',
}


def merge_slots(part, remap):
    names = [remap.get(n, n) for n in part.slots]
    new = list(dict.fromkeys(names))
    idx = [new.index(n) for n in names]
    for f in part.bm.faces:
        f.material_index = idx[f.material_index]
    part.slots = new


def tris(part):
    return sum(len(f.verts) - 2 for f in part.bm.faces)


def _face_out(part, pts, mat, out, smooth=False):
    from mathutils import Vector
    f = part.face(pts, mat, smooth=smooth)
    f.normal_update()
    if Vector(K.G(f.normal)).dot(Vector(out)) < 0:
        f.normal_flip()
    return f


def watashibune_skirt_and_coupler(part, z_face):
    """THE SIGNATURE TOBU 90000 TWIN PURE-WHITE BOAT-PROW SKIRT FINS (90001.jpg & 91003.jpg!):
    - Left & right sculpted pearl-white curved triangular riverboat-prow cheek plates (|x| = 0.44..1.35)
      curving gracefully down-inward from y=0.72 at outer edge to rounded prow tips at |x|=0.44, y=0.22
    - Dark-grey horizontal lower bar across the open center bay (|x| <= 0.48, y=0.21..0.34)
    - Exposed Shibata tight-lock coupler + carrier frame + small red under-bumper box on viewer's left."""
    mm = RN._Mesh(part)
    # Build each pure-white boat-prow cheek fin as a smooth multi-station thick curved plate
    # Stations from inner prow tip (ax=0.44) out to outer cheek corner (ax=1.35)
    # (ax, y_bot, y_top, z_front)
    fin_stations = (
        (0.44, 0.21, 0.28, 9.72),
        (0.54, 0.20, 0.40, 9.71),
        (0.68, 0.20, 0.52, 9.69),
        (0.86, 0.20, 0.62, 9.66),
        (1.06, 0.20, 0.68, 9.61),
        (1.22, 0.22, 0.71, 9.54),
        (1.35, 0.26, 0.72, 9.42),
    )
    thick = 0.024
    for s in (-1, 1):
        for (ax0, b0, t0, z0), (ax1, b1, t1, z1) in zip(fin_stations[:-1], fin_stations[1:]):
            x0, x1 = s * ax0, s * ax1
            _face_out(part, [(x0, b0, z0), (x1, b1, z1), (x1, t1, z1), (x0, t0, z0)], 't9_white', (0, 0, 1), smooth=True)
            _face_out(part, [(x1, b1, z1 - thick), (x0, b0, z0 - thick), (x0, t0, z0 - thick), (x1, t1, z1 - thick)], 't9_white', (0, 0, -1), smooth=True)
            _face_out(part, [(x0, t0, z0), (x1, t1, z1), (x1, t1, z1 - thick), (x0, t0, z0 - thick)], 't9_white', (0, 1, 0))
            _face_out(part, [(x1, b1, z1), (x0, b0, z0), (x0, b0, z0 - thick), (x1, b1, z1 - thick)], 't9_white', (0, -1, 0))
        # Inner end cap of each white boat-prow fin
        ax_in, bi, ti, zi = fin_stations[0]
        xi = s * ax_in
        _face_out(part, [(xi, bi, zi), (xi, ti, zi), (xi, ti, zi - thick), (xi, bi, zi - thick)], 't9_white', (-s, 0, 0))
        # Side cheek return wrapping neatly back along the car side
        CP._panel(mm, 't9_white', (s * 1.35, 9.42), (s * 1.35, 9.04), 0.28, 0.72, t=0.020)
        # Vertical mounting struts behind the white boat-prow fin up to the bumper
        RN.box(mm, 't9_skirt_bar', *sorted((s * 0.74, s * 0.80)), 0.56, 0.98, 9.44, 9.52)
        RN.box(mm, 't9_skirt_bar', *sorted((s * 1.12, s * 1.18)), 0.64, 0.98, 9.38, 9.46)

    # Dark-grey horizontal center connecting bar across the open coupler bay (|x| <= 0.48, y = 0.21..0.34)
    RN.box(mm, 't9_skirt_bar', -0.48, 0.48, 0.21, 0.34, 9.54, 9.65)
    # Recessed dark equipment bay behind coupler + grey carrier beam + small red box on viewer's left (91003.jpg!)
    RN.box(mm, 't9_skirt_bar', -0.60, 0.60, 0.56, 0.66, 9.48, 9.58)
    RN.box(mm, 'tc_red', -0.78, -0.62, 0.74, 0.88, 9.44, 9.58)
    RN.box(mm, 't9_black', -1.24, 1.24, 0.42, 0.98, 8.95, 9.18)
    CN._head(part, z_face, 0.84, 0.09)
    CN._draft_gear(part, z_face, 0.84)


def build_car(m, boxes, name, kind, z_offset, flip, number):
    cab = kind == 'cab'
    root = K.car_empty(name, z_offset)
    if flip:
        root.rotation_euler = (0, 0, math.pi)
    count = {}
    body = BD.UVPart(f'{name}_body')
    BD.build(body, kind)
    if cab:
        BD.cab_fittings(body, boxes, number)
    BD.side_fittings(body, boxes, kind, number)
    count['body'] = tris(body)

    gear = K.Part(f'{name}_gear')
    n = tris(gear)
    RF.roof(gear, kind, style='90000', number=number)
    count['roof'] = tris(gear) - n
    n = tris(gear)
    UF.underfloor(gear, kind)
    count['underfloor'] = tris(gear) - n
    n = tris(gear)
    for zc in (BOGIE_Z, -BOGIE_Z):
        BG.bogie(gear, zc, motor=not cab, facing=1 if zc > 0 else -1)
    count['bogies'] = tris(gear) - n
    n = tris(gear)
    if cab:
        watashibune_skirt_and_coupler(gear, COUPLER_FACE)
    if name != 'car2':
        CP.intercar_coupler(gear, -CAR_LENGTH / 2)
    count['couplers+skirt'] = tris(gear) - n

    merge_slots(gear, GEAR_MERGE)
    body.build(root, m.mats)
    gear.build(root, m.mats)
    mats = {s.material.name for o in root.children for s in o.material_slots if s.material}
    print(f'TRIS {name}: {sum(count.values())} ' + ' '.join(f'{k} {v}' for k, v in count.items()) + f' (materials {len(mats)})')
    return root


VIEWS_T = {
    'hero': ((-8.0, 3.2, 38.0), (0.3, 1.9, -4.0), 85),
    'head': ((0.0, 2.3, 27.0), (0.0, 2.0, 9.8), 105),
    'front34': ((-5.6, 2.0, 16.5), (0.0, 1.9, 7.0), 40),
    'side': ((-15.0, 1.8, -1.0), (0.0, 1.9, -1.0), 30),
}


def main():
    K.clear_scene()
    tex_dir = TEX or tempfile.mkdtemp(prefix='tobu90000-tex-')
    m, boxes = materials(tex_dir)
    RF.set_roof_profile(BD.roof_half())
    cars = [build_car(m, boxes, *c) for c in CARS]
    used = set()
    for c in cars:
        for o in c.children:
            used.update(s.material.name for s in o.material_slots if s.material)
    print('MATERIALS', len(used))
    if OUT:
        K.export_glb(OUT, cars)
    if RENDER:
        import bpy
        import showcase as S
        S.scene(z0=-75.0, z1=45.0)
        bpy.context.scene.render.threads_mode = 'FIXED'
        bpy.context.scene.render.threads = 4
        lit = {'hero', 'head', 'front34'}
        views = VIEWS.split(',')
        os.makedirs(RENDER, exist_ok=True)
        for v in views:
            S.headlamps(v in lit, material='t9_head')
            S.render(VIEWS_T.get(v, v), os.path.join(RENDER, f'{v}.png'), size=SIZE, samples=SAMPLES)


main()
