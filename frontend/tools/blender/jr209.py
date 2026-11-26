"""
JR East 209 series (JR東日本 209系: 0番台 京浜東北線 / 500番台 中央・総武緩行線 / 2100番台 房総色),
three cars as the game shows them (クハ209 + モハ209 + クハ208), built from numbers and
our own painted textures (no outside model, no photo pixels).

Run with Blender 5.x:
  blender --background --factory-startup --python tools/blender/jr209.py -- --out <file.glb>
      [--variant sobu|boso] [--render <dir> [--views hero,head,...] [--samples N] [--size WxH]]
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
import jr209_body as BD  # noqa: E402
import e231_bogie as BG  # noqa: E402
import e231_coupler as CP  # noqa: E402
import e231_roof as RF  # noqa: E402
import e231_underfloor as UF  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


OUT = opt('--out')
RENDER = opt('--render')
VIEWS = opt('--views', opt('--view', 'hero'))
SAMPLES = int(opt('--samples', '32'))
SIZE = tuple(int(v) for v in opt('--size', '1280x720').split('x'))
TEX = opt('--tex')
VARIANT = opt('--variant', 'keihin')
assert VARIANT in ('keihin', 'sobu', 'boso'), VARIANT

CAR_LENGTH = 20.0
BOGIE_Z = 6.90
COUPLER_FACE = 10.02
PANTOGRAPH = (-7.40, -1)

NUMS = {
    'keihin': ('209-1', '209-1', '208-1'),
    'sobu':   ('209-501', '209-501', '208-501'),
    'boso':   ('209-2101', '209-2101', '208-2101'),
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
    'er_dark': 'j9_under', 'eu_dark': 'j9_under', 'ec_rubber': 'j9_under', 'ec_dark': 'j9_under',
    'er_metal': 'j9_frame', 'eu_steel': 'j9_frame', 'eb_dark': 'j9_frame',
    'ec_silver': 'j9_chrome', 'eu_hw': 'j9_chrome',
    'eu_fin': 'j9_steel',
    'eb_tread': 'j9_steel',
    'ec_white': 'j9_skirt',
    'ec_rust': 'eb_rubber',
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
    RF.air_conditioner(gear, 0.0)
    if cab:
        RF.cab_roof_details(gear, BD.CAB_JOIN + 0.3)
        RF.roof_details(gear, -BD.END, BD.CAB_JOIN, end_boxes=(-9.35,))
    else:
        zc, knee = PANTOGRAPH
        RF.pantograph(gear, zc, knee=knee)
        RF.pantograph_gear(gear, zc, knee=knee)
        RF.roof_details(gear, -BD.END, BD.END)
    count['roof'] = tris(gear) - n
    n = tris(gear)
    if cab:
        UF.underfloor_tc(gear, car='E230' if flip else 'E231')
    else:
        UF.underfloor_m(gear)
    count['underfloor'] = tris(gear) - n
    n = tris(gear)
    for zc, facing in ((BOGIE_Z, 1), (-BOGIE_Z, -1)):
        if cab:
            BG.bogie(gear, zc, 'TR246M' if zc > 0 else 'TR246', facing=facing)
        else:
            BG.bogie(gear, zc, 'DT61G', facing=facing)
    count['bogies'] = tris(gear) - n
    n = tris(gear)
    if cab:
        CP.front_coupler(gear, COUPLER_FACE, pocket=False, corner_boxes=False, electric=False)
    if name != 'car2':
        CP.intercar_coupler(gear, -CAR_LENGTH / 2)
    count['couplers'] = tris(gear) - n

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
    'rear34': ((-5.5, 2.6, -66.0), (0.0, 1.9, -44.0), 50),
}


def main():
    K.clear_scene()
    tex_dir = TEX or tempfile.mkdtemp(prefix='jr209-tex-')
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
            S.headlamps(v in lit, material='j9_head')
            S.render(VIEWS_T.get(v, v), os.path.join(RENDER, f'{v}.png'), size=SIZE, samples=SAMPLES)


main()
