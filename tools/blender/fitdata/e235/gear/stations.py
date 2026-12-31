"""Read positions in the E235's local frame from 12 broadside strips.

Use fit's $PY. No photos required for the measurement. Optional --ref
only checks dimensions locally; no frames or textures are generated.
+z points to KuHa E235 on the MoHa, towards the cab on both KuHas.
"""
import argparse
import json
from math import dist
from pathlib import Path
from statistics import mean

HERE = Path(__file__).resolve().parent
# Four axle cap centres, y of rails, top of HVAC, body extremities.
# Use the bogie centre distance for z, check the axle spacing separately.
# The vertical and horizontal scales of a strip scan are independent.
SCAN = {
    'tc30a': ((134, 257, 942, 1065), 315, 86, (24, 1173)),
    'tc30b': ((135, 258, 943, 1066), 293, 64, (27, 1175)),
    'td30a': ((134, 257, 943, 1066), 316, 87, (27, 1175)),
    'td30b': ((134, 257, 943, 1066), 293, 64, (24, 1173)),
    'm88a':  ((133, 256, 942, 1065), 315, 86, (27, 1173)),
    'm88b':  ((135, 258, 943, 1066), 293, 64, (27, 1173)),
    'tc1a':  ((135, 258, 943, 1066), 294, 74, (25, 1171)),
    'tc1b':  ((135, 258, 942, 1065), 308, 83, (28, 1175)),
    'td1a':  ((134, 257, 942, 1065), 294, 74, (29, 1176)),
    'td1b':  ((135, 258, 943, 1066), 308, 83, (25, 1173)),
    'm1a':   ((135, 258, 942, 1065), 294, 74, (29, 1171)),
    'm1b':   ((134, 257, 942, 1065), 308, 83, (26, 1172)),
}

# Outside edges seen on each side. For equipment near the centre of
# the car the corresponding lid is not necessarily on the other side.
# The last number is the bottom of the visible face (not the feet).
BOX = {
    'tc30a': [(315,333,293), (355,365,287), (411,564,306), (596,731,306),
              (757,805,302), (827,855,304), (877,898,294)],
    'td30b': [(320,359,269), (377,405,281), (435,592,282), (597,731,282),
              (750,797,276), (815,898,282)],
    'tc30b': [(302,384,282), (395,442,276), (469,604,282), (609,765,282),
              (791,828,269), (846,874,282)],
    'td30a': [(313,332,293), (345,373,304), (405,452,302), (469,604,305),
              (637,790,306), (842,861,294)],
    'tc1a':  [(314,334,269), (395,578,283), (595,731,283),
              (757,803,279), (821,851,284), (875,899,272)],
    'td1b':  [(320,358,285), (377,405,299), (428,580,295), (596,731,296),
              (749,794,291), (797,900,297), (1102,1152,299)],
    'tc1b':  [(301,402,299), (403,442,291), (469,604,297), (622,771,296),
              (790,828,285), (847,877,297)],
    'td1a':  [(48,99,285), (301,325,271), (345,375,284), (405,452,279),
              (469,605,283), (621,802,284), (865,878,276)],
    'm88a':  [(333,446,306), (479,498,293), (519,551,302),
              (564,667,304), (682,738,304), (791,828,300)],
    'm88b':  [(372,409,277), (436,486,277), (502,538,276),
              (566,602,276), (648,680,282), (717,772,275), (795,823,280)],
    'm1a':   [(46,91,267), (333,447,282), (469,519,279), (521,559,282),
              (596,699,282), (717,772,281)],
    'm1b':   [(428,482,292), (502,538,294), (566,602,296),
              (648,680,297), (726,762,294), (796,825,298), (1095,1150,279)],
}

# Measured outside corners of the AU737, two insulator rows, shaft,
# knee, head pivot and wire. The height of the overhead wire varies.
COOLER = {
    'tc30a': (528, 768), 'tc30b': (432, 672), 'td30a': (433, 673), 'td30b': (528, 768),
    'tc1a': (527, 767), 'tc1b': (433, 672), 'td1a': (434, 674), 'td1b': (528, 767),
    'm88a': (432, 672), 'm88b': (528, 768), 'm1a': (433, 672), 'm1b': (528, 768),
}
PANTO = {
    'm88a': (983, 1059, (1019, 98), (1088, 65), (1004, 37), 31),
    'm88b': (215, 140, (179, 76), (110, 55), (195, 35), 29),
    'm1a':  (984, 1059, (1020, 82), (1089, 57), (1005, 34), 28),
    'm1b':  (215, 140, (179, 94), (110, 66), (196, 37), 31),
}


def view(name):
    axles, rail, top, _ = SCAN[name]
    side = (-1 if name.startswith('td') else 1) * (1 if name.endswith('a') else -1)
    px = (sum(axles[2:])-sum(axles[:2]))/27.6
    py = (rail-top)/3.93
    return side, mean(axles), px, rail, py


def measured(name):
    side, origin, px, rail, py = view(name)
    def z(x):
        return (origin-x)*side/px
    def y(row):
        return (rail-row)/py
    (a, b, c, d), _, _, (lo, hi) = SCAN[name]
    boxes = [(*sorted([z(u), z(v)]), y(row)) for u, v, row in BOX[name]]
    result = dict(side=side, origin=origin, px=px, rail=rail, py=py,
                  axle=[(b-a)/px, (d-c)/px], body=(hi-lo)/px, boxes=boxes,
                  cooler=sorted(z(x) for x in COOLER[name]))
    if name in PANTO:
        row0, row1, base, knee, shoe, contact = PANTO[name]
        points = [(z(p[0]), y(p[1])) for p in (base, knee, shoe)]
        result.update(feet=[z(row0), z(row1)], pivots=points,
                      arms=[dist(u,v) for u,v in zip(points, points[1:])],
                      contact=y(contact), lift=(shoe[1]-contact)/py)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--ref', type=Path)
    parser.add_argument('--measure', type=Path)
    opt = parser.parse_args()
    if opt.ref:
        from PIL import Image
        refs = json.loads((HERE/'ref/list.json').read_text())
        for record in refs:
            with Image.open(opt.ref/record['file']) as im:
                assert list(im.size) == record['size'], record
        print('reference sizes checked', len(refs))
    samples = {name: measured(name) for name in SCAN}
    assert set(SCAN) == set(BOX) == set(COOLER)
    for name, d in samples.items():
        assert max(abs(v-2.1) for v in d['axle']) < .04
        assert abs(d['body']-(19.5 if name.startswith('m') else 19.57)) < .09
        print(name, 'side', d['side'], 'boxes z,y',
              ' '.join('/'.join('%.3f' % x for x in box) for box in d['boxes']))
        if 'arms' in d:
            print('  ', name, 'feet, joints, arms, wire',
                  ' '.join('%.3f' % v for v in d['feet']+sum((list(p) for p in d['pivots']), [])+
                           d['arms']+[d['contact'], d['lift']]))
    def report(label, data):
        print(label, 'mean %.4f, range %.4f..%.4f' % (mean(data), min(data), max(data)))
    print('box edges', 2*sum(len(boxes) for boxes in BOX.values()))
    report('axle spacing', [v for row in samples.values() for v in row['axle']])
    report('cooler length', [b-a for a,b in (d['cooler'] for d in samples.values())])
    report('middle car cooler centre', [mean(samples[k]['cooler']) for k in PANTO])
    if opt.measure:
        opt.measure.write_text(json.dumps(samples, indent=2)+'\n')


if __name__ == '__main__':
    main()
