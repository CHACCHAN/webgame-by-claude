"""Longitudinal measurements of the 1200 px side elevations at RailFile.jp.
See ../tobu/ref/list.json for each of the six car pages and stations.py
for the axle centres in the same photographs. No pixels needed here.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tobu'))
sys.dont_write_bytecode = True
from stations import SIDES

# centres of doors, range of forward large window, rear window, crew door,
# screen at the top and bottom, end of skirt and side indicator centre.
MARKS = {
    '81501a': ((199, 475, 751, 1027), (284, 390), (1112, 1151), (85, 121), (38, 32, 30, 640)),
    '81501b': ((1001, 725, 449, 173), (810, 916), (48, 87), (1079, 1115), (1161, 1168, 1170, 614)),
    '85501a': ((1002, 725, 449, 173), (810, 916), (48, 87), (1079, 1115), (1162, 1169, 1171, 613)),
    '82501a': ((176, 459, 741, 1023), (263, 371), (1110, 1150), (), (628,)),
    '91003a': ((200, 475, 752, 1027), (284, 390), (1113, 1152), (84, 121), (30, 38, 30, 638)),
    '91003b': ((1002, 725, 449, 173), (810, 916), (48, 87), (1079, 1116), (1170, 1162, 1170, 612)),
    '90003a': ((1001, 725, 449, 173), (810, 916), (48, 87), (1079, 1116), (1170, 1162, 1170, 612)),
    '92003a': ((176, 459, 741, 1023), (263, 371), (1110, 1150), (), (626,)),
}

# Silhouette in the first view of each leading car. Upper corner,
# lower end of glass, belt or front plate, bumper, pilot. Do not use
# heights from axle scale: perspective shifts vertical coordinates.
SILHOUETTE = {
    '81501a': [(121, 75), (128, 37), (140, 39), (156, 35), (239, 32),
               (245, 30), (262, 29), (273, 29), (286, 30), (319, 30)],
    '91003a': [(120, 74), (125, 29), (158, 31), (206, 37), (212, 38),
               (242, 43), (255, 47), (262, 51), (270, 61), (273, 73),
               (282, 39), (304, 32), (312, 30)],
}


def measure():
    for tag, sign, ax, *_ in SIDES:
        if tag not in MARKS:
            continue
        datum = sum(ax)*.25
        ppm = (sum(ax[2:])-sum(ax[:2]))/27.6

        def longitudinal(cx):
            return round(sign*(cx-datum)/ppm, 3)

        print(tag, 'px/m', round(ppm, 2), *[tuple(map(longitudinal, a)) for a in MARKS[tag]])
        if tag in SILHOUETTE:
            print('    silhouette', [(y, longitudinal(x)) for y, x in SILHOUETTE[tag]])


if __name__ == '__main__':
    measure()
