"""
Tobu 50000 series (東武50000系: 50000型 東上線 / 50050型 伊勢崎線 / 50090型 TJライナー),
photo-matched against Wikimedia Commons photographs and built with our centralized modern Tobu roof unit.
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
import tobu50000_body as BD  # noqa: E402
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
VARIANT = opt('--variant', 'tojo')
assert VARIANT in ('tojo', 'isesaki', 'tj'), VARIANT

CAR_LENGTH = 20.0
BOGIE_Z = 6.90
COUPLER_FACE = 10.06

NUMS = {
    'tojo':    ('51007', '52007', '50007'),
    'isesaki': ('51051', '52051', '50051'),
    'tj':      ('50092', '52092', '51092'),
}[VARIANT]

CARS = (
    ('car0', 'cab', 0.0, False, NUMS[0]),
    ('car1', 'middle', -CAR_LENGTH, False, NUMS[1]),
    ('car2', 'cab', -2 * CAR_LENGTH, True, NUMS[2]),
)


def materials(tex_dir):
    m = K.Materials()
    boxes = BD.add_materials(m, tex_dir, VARIANT)
    for mod in (RF, UF, BG, CP):
        mod.add_materials(m)
    return m, boxes


GEAR_MERGE = {
    'tc_dark': 't5_black', 'tu_dark': 't5_black', 'tmr_dark': 't5_black', 'cp_dark': 't5_black', 'rf_dark': 't5_black',
    'cp_rubber': 't5_rubber', 'tg_rubber': 't5_rubber',
    'tc_steel': 'tg_dark', 'tu_steel': 'tg_dark', 'tmr_metal': 'tg_dark', 'cp_grime': 'tg_dark',
    'cp_worn': 't5_chrome', 'tu_hw': 't5_chrome', 'cp_steel': 't5_skirt', 'tc_skirt': 't5_skirt',
    'tu_lid': 'tu_body', 'tc_box': 'tu_light', 'tg_shoe': 'tc_red', 'rf_ac': 'tmr_ac',
    'tb_steel': 't5_alum',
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


def tobu50000_skirt(part, z_face):
    """Photo-matched Tobu 50000 curved U-shaped integrated grey skirt (51001/50001/51007/51051/51094):
    smooth curved-corner lower beam (y=0.22..0.40) wrapping cleanly under the aluminum nose corners,
    slanted corner skirts, twin slim vertical inner struts flanking the Shibata coupler, and recessed
    under-nose equipment boxes ('連結器格納箱' grey box + red box on left)."""
    mm = RN._Mesh(part)
    # Smooth multi-segment curved bottom U-skirt beam wrapping cleanly around both corners!
    stations = (
        (-1.33, 9.18, 0.28, 0.56),
        (-1.30, 9.48, 0.24, 0.52),
        (-1.16, 9.64, 0.22, 0.44),
        (-0.96, 9.72, 0.22, 0.38),
        (0.0,   9.74, 0.22, 0.37),
        (0.96,  9.72, 0.22, 0.38),
        (1.16,  9.64, 0.22, 0.44),
        (1.30,  9.48, 0.24, 0.52),
        (1.33,  9.18, 0.28, 0.56),
    )
    thick = 0.022
    for (x0, z0, b0, t0), (x1, z1, b1, t1) in zip(stations[:-1], stations[1:]):
        _face_out(part, [(x0, b0, z0), (x1, b1, z1), (x1, t1, z1), (x0, t0, z0)], 't5_skirt', (0, 0, 1), smooth=True)
        _face_out(part, [(x1, b1, z1 - thick), (x0, b0, z0 - thick), (x0, t0, z0 - thick), (x1, t1, z1 - thick)], 't5_skirt', (0, 0, -1), smooth=True)
        _face_out(part, [(x0, t0, z0), (x1, t1, z1), (x1, t1, z1 - thick), (x0, t0, z0 - thick)], 't5_skirt', (0, 1, 0))
        _face_out(part, [(x1, b1, z1), (x0, b0, z0), (x0, b0, z0 - thick), (x1, b1, z1 - thick)], 't5_skirt', (0, -1, 0))
    for s in (-1, 1):
        # Vertical outer corner cheek plate & inner coupler-bay post
        RN.box(mm, 't5_skirt', *sorted((s * 1.18, s * 1.28)), 0.44, 0.96, 9.46, 9.56)
        RN.box(mm, 't5_skirt', *sorted((s * 0.44, s * 0.54)), 0.35, 0.96, 9.58, 9.69)
    # Coupler carrier bar & recessed equipment behind openings (grey '連結器格納箱' box + red box on left!)
    RN.box(mm, 't5_skirt', -0.48, 0.48, 0.64, 0.74, 9.54, 9.64)
    RN.box(mm, 'tu_light', -1.00, -0.60, 0.42, 0.74, 9.38, 9.60)
    RN.box(mm, 'tc_red', -0.96, -0.78, 0.77, 0.91, 9.46, 9.62)
    RN.box(mm, 'tg_dark', 0.60, 1.00, 0.44, 0.78, 9.36, 9.58)
    RN.box(mm, 't5_black', -1.26, 1.26, 0.38, 0.98, 9.02, 9.18)
    CN._head(part, z_face, 0.88, 0.10)
    CN._draft_gear(part, z_face, 0.88)


def build_car(m, boxes, name, kind, z_offset, flip, number):
    cab = kind == 'cab'
    root = K.car_empty(name, z_offset)
    if flip:
        root.rotation_euler = (0, 0, math.pi)
    count = {}
    body = BD.UVPart(f'{name}_body')
    BD.build(body, kind)
    if cab:
        BD.cab_fittings(body, boxes, number, VARIANT)
    BD.side_fittings(body, boxes, kind, number)
    count['body'] = tris(body)

    gear = K.Part(f'{name}_gear')
    n = tris(gear)
    RF.roof(gear, kind, style='50000', number=number)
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
        tobu50000_skirt(gear, COUPLER_FACE)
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
    tex_dir = TEX or tempfile.mkdtemp(prefix='tobu50000-tex-')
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
            S.headlamps(v in lit, material='t5_head')
            S.render(VIEWS_T.get(v, v), os.path.join(RENDER, f'{v}.png'), size=SIZE, samples=SAMPLES)


main()
