"""
Tobu 80000 series (東武80000系, 2025 東武アーバンパークライン / TOBU URBAN PARK LINE),
three cars as the game shows them (クハ81501 + モハ82501 + クハ85501), photo-matched against Wikimedia Commons
photographs and built with our centralized modern Tobu roof unit (no outside model, no photo pixels).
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
import tobu80000_body as BD  # noqa: E402
import tobu30000_bogie as BG  # noqa: E402
import tobu30000_coupler as CP  # noqa: E402
import tobu89_pilot as pilot  # noqa: E402
import tobu89_side as side  # noqa: E402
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
COUPLER_FACE = 10.47  # longer forward overhang, inter-car joint still at ±10

CARS = (
    ('car0', 'cab', 0.0, False, '81501'),
    ('car1', 'middle', -CAR_LENGTH, False, '82501'),
    ('car2', 'cab', -2 * CAR_LENGTH, True, '85501'),
)


def materials(tex_dir):
    m = K.Materials()
    boxes = BD.add_materials(m, tex_dir)
    for mod in (RF, UF, BG, CP, pilot):
        mod.add_materials(m)
    return m, boxes


GEAR_MERGE = {
    'tc_dark': 't8_black', 'tu_dark': 't8_black', 'tmr_dark': 't8_black', 'cp_dark': 't8_black', 'rf_dark': 't8_black',
    'cp_rubber': 't8_rubber', 'tg_rubber': 't8_rubber',
    'tc_steel': 'tg_dark', 'tu_steel': 'tg_dark', 'tmr_metal': 'tg_dark', 'cp_grime': 'tg_dark',
    'cp_worn': 't8_chrome', 'tu_hw': 't8_chrome', 'cp_steel': 't8_skirt', 'tc_skirt': 't8_skirt',
    'tu_lid': 'tu_body', 'tc_box': 'tu_light', 'tg_shoe': 'tc_red', 'rf_ac': 'tmr_ac',
    'tb_steel': 't8_black',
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
    RF.roof(gear, kind, style='80000')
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
        pilot.build(body, gear, BD, COUPLER_FACE, flip)
    if name != 'car2':
        CP.intercar_coupler(gear, -CAR_LENGTH / 2)
        side.jumpers(gear)
    count['couplers+skirt'] = tris(gear) - n + tris(body) - count['body']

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
    tex_dir = TEX or tempfile.mkdtemp(prefix='tobu80000-tex-')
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
            S.headlamps(v in lit, material='t8_head')
            S.render(VIEWS_T.get(v, v), os.path.join(RENDER, f'{v}.png'), size=SIZE, samples=SAMPLES)


main()
