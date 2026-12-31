"""Fast triangle accounting before material baking and compression.
Blender with -t 4 -b --factory-startup --python-exit-code 1 -P counts.py.
"""
from collections import Counter
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
root = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(root), str(root / 'parts')]
import train_kit as K
import tobu80000_body as E
import tobu90000_body as N
import tobu89_cab as cab
import tobu89_side as side


def inspect(src, i, number):
    totals = Counter()
    b = src.UVPart('body')
    boxes = dict.fromkeys(('brand', 'led_front', 'led_side'), (0., 0., 1., 1.))
    boxes['_numbers'] = json.loads((Path(src.SIGNS)/'numbers.json').read_text())

    def count(where):
        totals[where] += sum(len(f.verts)-2 for f in b.bm.faces)-sum(totals.values())

    kind = 'middle' if i == 1 else 'cab'
    src.build(b, kind)
    count('side')
    src.side_fittings(b, boxes, kind, number)
    count('trim')
    if i != 1:
        c = cab.Cab(b, src)
        lower, upper = c.chin(), c.grid()
        c.fairing((*lower, *upper[1:]))
        c.hatch()
        count('cab')
        c.lamps(boxes)
        count('lamp')
        c.lettering(boxes, number)
        count('lettering')
        c.desk()
        count('desk')
        c.hardware()
        count('wiper')
    b.bm.free()
    g = K.Part('gear')
    if i != 2:
        side.jumpers(g)
    totals['jumpers'] = sum(len(f.verts)-2 for f in g.bm.faces)
    g.bm.free()
    print(number, sum(totals.values()), dict(totals))
    return sum(totals.values())


for module, cars in [(E, ('81501', '82501', '85501')), (N, ('91003', '92003', '90003'))]:
    print('total side, cab and jumpers', sum(inspect(module, i, car) for i, car in enumerate(cars)))
