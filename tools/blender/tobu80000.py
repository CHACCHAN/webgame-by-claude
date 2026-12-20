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
COUPLER_FACE = 10.02

CARS = (
    ('car0', 'cab', 0.0, False, '81501'),
    ('car1', 'middle', -CAR_LENGTH, False, '82501'),
    ('car2', 'cab', -2 * CAR_LENGTH, True, '85501'),
)


def materials(tex_dir):
    m = K.Materials()
    boxes = BD.add_materials(m, tex_dir)
    for mod in (RF, UF, BG, CP):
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


def _face_out(part, pts, mat, out, smooth=False):
    from mathutils import Vector
    f = part.face(pts, mat, smooth=smooth)
    f.normal_update()
    if Vector(K.G(f.normal)).dot(Vector(out)) < 0:
        f.normal_flip()
    return f


def tobu80000_skirt(part, z_face):
    """Photo-matched Tobu 80000 solid continuous light-silver-grey sculpted wedge skirt (81502.jpg, 85501/02/03.jpg):
    smooth solid continuous lower plate (y=0.22..0.66) tapering slightly inward at bottom with crisp wraparound
    corners, recessed dark coupler bay (y=0.66..0.96), Shibata tight-lock coupler, and small red box on right."""
    mm = RN._Mesh(part)
    # Sculpted continuous solid lower skirt (sloped slightly inward from top y=0.66 down to bottom y=0.22)
    xs = [-1.32, -1.04, -0.52, 0.0, 0.52, 1.04, 1.32]

    def z_top(x):
        ax = abs(x)
        if ax <= 0.52:
            return 9.72
        if ax <= 1.04:
            return 9.72 - 0.10 * (ax - 0.52) / 0.52
        return 9.62 - 0.24 * (ax - 1.04) / 0.28

    def z_bot(x):
        return z_top(x) - 0.08

    def y_bot(x):
        ax = abs(x)
        return 0.22 if ax <= 1.04 else 0.22 + 0.08 * (ax - 1.04) / 0.28

    thick = 0.022
    for xa, xb in zip(xs[:-1], xs[1:]):
        zt_a, zt_b = z_top(xa), z_top(xb)
        zb_a, zb_b = z_bot(xa), z_bot(xb)
        ba, bb = y_bot(xa), y_bot(xb)
        ya, yb = 0.66, 0.66
        _face_out(part, [(xa, ba, zb_a), (xb, bb, zb_b), (xb, yb, zt_b), (xa, ya, zt_a)], 't8_skirt', (0, 0, 1))
        _face_out(part, [(xb, bb, zb_b - thick), (xa, ba, zb_a - thick), (xa, ya, zt_a - thick), (xb, yb, zt_b - thick)], 't8_skirt', (0, 0, -1))
        _face_out(part, [(xa, ya, zt_a), (xb, yb, zt_b), (xb, yb, zt_b - thick), (xa, ya, zt_a - thick)], 't8_skirt', (0, 1, 0))
        _face_out(part, [(xb, bb, zb_b), (xa, ba, zb_a), (xa, ba, zb_a - thick), (xb, bb, zb_b - thick)], 't8_skirt', (0, -1, 0))
    # Side skirt returns wrapping neatly back behind the cab cheek
    for s in (-1, 1):
        CP._panel(mm, 't8_skirt', (s * 1.32, 9.38), (s * 1.32, 8.95), 0.30, 0.68, t=0.018)
        # Side corner struts connecting skirt to silver bumper
        RN.box(mm, 't8_skirt', *sorted((s * 1.04, s * 1.32)), 0.64, 0.96, 9.34, 9.56)
    # Recessed dark bay behind coupler (y=0.64..0.96) + small red box on viewer's right (visible in 85501/02/03!)
    RN.box(mm, 't8_black', -1.24, 1.24, 0.56, 0.96, 9.10, 9.30)
    RN.box(mm, 'tc_red', 0.68, 0.86, 0.70, 0.84, 9.42, 9.58)
    RN.box(mm, 'tg_dark', -0.88, -0.64, 0.68, 0.86, 9.40, 9.56)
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
        tobu80000_skirt(gear, COUPLER_FACE)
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
