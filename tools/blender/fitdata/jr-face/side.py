"""Horizontal measurements on the 1,200 px side views indexed in ../jr-roofs.
Set origin and scale from the four axle centres independently for each
view. The figures describe aperture edges including the bright outer lip.
"""
import runpy
from pathlib import Path

STATIONS = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'jr-roofs/stations.py'))['SIDES']
# Door centres, clear frames from driving cab to far end, crew door, crew glazing.
MEASURED = {
    'mu20': ((193, 456, 745, 1035), ((278, 372), (541, 661), (831, 950), (1118, 1162)), (70, 105), (76, 100)),
    'k49': ((192, 456, 745, 1034), ((277, 371), (540, 661), (829, 950), (1118, 1162)), (71, 105), (76, 100)),
    'k15': ((244, 455, 745, 1034), ((328, 371), (539, 661), (829, 950), (1118, 1162)), (109, 144), (115, 138)),
    'c4384': ((186, 470, 753, 1037), ((268, 389), (552, 672), (835, 955), (1118, 1163)), (69, 102), (75, 97)),
    'c4387': ((1014, 730, 447, 163), ((813, 933), (529, 650), (246, 366), (37, 82)), (1098, 1131), (1104, 1126)),
    'c4385': ((165, 455, 744, 1034), ((248, 371), (538, 661), (828, 951), (1116, 1162)), (), ()),
}


def measure(key):
    _, direction, axles, *_ = next(row for row in STATIONS if row[0] == key)
    wheelbase = 13.3 if key.startswith('c438') else 13.8
    a, b, c, d = axles
    metres = 2 * wheelbase / (c + d - a - b)
    centre = sum(axles) / 4

    def z(x):
        return round(direction * metres * (x - centre), 3)

    doors, windows, crew, glass = MEASURED[key]
    return ([z(x) for x in doors], [sorted(map(z, w)) for w in windows], sorted(map(z, crew)), sorted(map(z, glass)))


if __name__ == '__main__':
    for view in MEASURED:
        doors, windows, crew, glass = measure(view)
        print(view, 'doors', doors, 'windows', windows, 'crew', crew, 'glass', glass)
