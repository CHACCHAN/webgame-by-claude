"""Count the triangles at source, before glTF triangulation and compression.
Can be run without textures and without drawing. Use Blender as in render.py.
"""
import collections
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'parts'))
import train_kit as K
import e233_body as B
import e233_cab as C
import e233_side as S
import e233_skirt as P
import e231_bogie as G
import e231_coupler as J
import e231_roof as R
import e231_underfloor as U

variant = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'keihin'
R.set_roof_profile(B, crown=3.62)
B.SIDE_ATLAS = {'cab': (0, 1), 'middle': (0, 1)}
boxes = dict.fromkeys(('led_front', 'led_run', 'led_side'), (0, 0, 1, 1))


def inspect(car):
    cab, flip = car != 1, car == 2
    kind = 'cab' if cab else 'middle'
    count = collections.Counter()

    def profile(part, label):
        n = sum(len(f.verts) - 2 for f in part.bm.faces)
        count[label] += n - sum(count.values()) + body_total

    body = B.UVPart('body')
    body_total = 0
    B.build(body, kind)
    R.form_roof(body)
    profile(body, 'skin')
    if cab:
        C.outer(body, B, variant)
        profile(body, 'shell')
        C.fittings(body, boxes, variant, B.LIVERIES[variant]['setcard'])
        profile(body, 'fittings')
        P.build(body, flip)
        profile(body, 'pilot')
    B.side_fittings(body, boxes, kind)
    profile(body, 'trim')
    body_total = sum(count.values())
    gear = K.Part('gear')
    R.roof_set(gear, cab, variant, B.END, B.RIB_END, (-7.40, -1), flip)
    profile(gear, 'roof')
    if cab:
        U.underfloor_tc(gear, car='E230' if flip else 'E231')
    else:
        U.underfloor_m(gear)
    profile(gear, 'underfloor')
    for z, facing in ((6.9, 1), (-6.9, -1)):
        G.bogie(gear, z, ('TR246M' if z > 0 else 'TR246') if cab else 'DT61G', facing=facing)
    profile(gear, 'bogies')
    if cab:
        P.coupler(gear, 10.04)
        profile(gear, 'coupler')
    if not flip:
        J.intercar_coupler(gear, -10.)
        S.leads(gear, -10.)
        profile(gear, 'leads')
    print('SOURCE', car, sum(count.values()), dict(count), flush=True)
    for name, part in (('body', body), ('gear', gear)):
        stats = collections.Counter()
        for face in part.bm.faces:
            stats[part.slots[face.material_index]] += len(face.verts)-2
        print(name, dict(stats.most_common()), flush=True)
        part.bm.free()
    return sum(count.values())


print('Total without side marks', sum(inspect(i) for i in range(3)))
