"""Tobu 30000 and 50000 front surveys. +x is the viewer's right,
+y up and +z towards the cab. See ref/list.json for original frames.
Run fit/ba.py tobu-early-face --start guess with the observations below.
"""
import json
from pathlib import Path

MIDDLE = (0., 2., 9.8)
DISTANCES = (4, 6, 9, 13, 18, 25, 30, 42, 60, 85, 105, 140)
WHEEL = set()
SIZE = {p['file'].split('.')[0]: p['size'] for p in json.loads((Path(__file__).parent / 'ref/list.json').read_text())}
F0 = {  # 35 mm equivalent from EXIF where available, allow for cropped frames.
    'a47': (9041, 1450), 'a21': (3028, 350), 'a46': (8756, 1450),
    'a18': (17605, 3100), 'a08': (32500, 7200), 'a35': (12232, 2100),
}
P = {
    'atop': ((.478, 3.43, 9.775), (.014, .026, .033)),
    'abeam': ((.825, 1.44, 9.756), (.023, .026, .036)),
    'aband': ((.436, 1.63, 9.762), (.018, .02, .027)),
    'aouter': ((1.295, 1.963, 9.704), (.022, .036, .055)),
    'ahigh': ((0., 1.003, 10.), (.0002, .015, .015)),
    'alow': ((0., .754, 10.), (.0002, .015, .015)),
}
for i, z in enumerate((7.23, 2.41, -2.41, -7.23)):
    P[f'ad{i}'] = ((1.385, 3.00, z), (.003, .015, .017))
    P[f'as{i}'] = ((1.385, 1.15, z), (.003, .011, .017))

# Original pixel x, y, width, height then width during measurement.
CROP = {
    'a47': (2098, 430, 1440, 1770, 750),
    'a46': (2110, 432, 1470, 1840, 750),
    'a18': (2740, 389, 2270, 2772, 750),
    'a08': (2209, 505, 2254, 2714, 750),
    'a21': (936, 816, 1640, 2128, 750),
    'a35': (361, 2210, 581, 781, 619),
}
SIDE = {
    'a47': (1262, 599, 990, 1210, 535),
    'a46': (1140, 650, 1263, 1180, 704),
    'a18': (1642, 686, 1240, 1820, 521),
    'a08': (1591, 787, 872, 1760, 479),
    'a21': (2346, 1068, 503, 1342, 345),
    'a35': (791, 1850, 1820, 1007, 1030),
    'a48': (862, 348, 2372, 1795, 1080),
}

# Headlight lenses, top of the horizontal band at the hatch, outside
# lower corners of the glazing (to tangent intersection), coupler bolts.
FACE = {
    'a47': [(200, 564), (585, 563), (297, 519), (503, 519), (87, 432), (695, 431), (416, 669), (419, 735)],
    'a46': [(198, 587), (591, 586), (294, 541), (506, 541), (81, 450), (700, 449), (416, 697), (420, 758)],
    'a18': [(185, 567), (589, 565), (284, 519), (500, 517), (66, 429), (709, 426), (404, 677), (405, 747)],
    'a08': [(185, 550), (575, 545), (278, 503), (488, 499), (72, 417), (688, 411), (388, 655), (388, 721)],
    'a21': [(189, 573), (571, 587), (264, 534), (472, 540), (80, 441), (689, 453), (350, 706), (348, 778)],
    'a35': [(169, 543), (431, 530), (217, 506), (356, 499), (86, 437), (498, 415), (268, 627), None],
}
# On each door opening, the centre of the upper reveal and the threshold.
DOORS = {
    'a47': ('R', [(400, 151), (233, 213), (109, 259), (14, 298)],
                 [(403, 574), (236, 573), (112, 572), (16, 572)]),
    'a46': ('R', [(485, 152), (314, 217), (186, 265), (88, 300)],
                 [(488, 605), (316, 604), (188, 605), (89, 604)]),
    'a18': ('R', [(395, 142), (227, 191), (102, 228), (9, 255)],
                 [(399, 674), (230, 642), (105, 617), (12, 600)]),
    'a08': ('R', [(369, 156), (289, 163), (222, 169), (166, 177)],
                 [(377, 842), (296, 790), (228, 748), (171, 712)]),
    # The leading sliding door is open in a21. Use the reveal and the
    # threshold at the outside of the car, not the inner leaves.
    'a21': ('L', [(169, 184), (227, 226)], [(165, 654), (226, 537)]),
    'a35': ('L', [(186, 293), (463, 258), (709, 225), (929, 196)],
                 [(201, 490), (476, 441), (722, 397), (940, 361)]),
}


def native(key, pt, sd=1, crops=CROP):
    x, y, width, _, shown = crops[key]
    scale = width/shown
    return (x + (pt[0]+.5)*scale-.5, y + (pt[1]+.5)*scale-.5, sd*scale*1280/(SIZE[key][0]*.6))


OBS = {}
for key, pts in FACE.items():
    names = ('beam_R', 'beam_L', 'band_R', 'band_L', 'outer_R', 'outer_L', 'high_C', 'low_C')
    sigmas = (2., 2., 1.7, 1.7, 3.6, 3.6, 6, 5)
    OBS[key] = {'a'+n: native(key, pt, sd) for n, pt, sd in zip(names, pts, sigmas) if pt}
    # Extra height constraint for a21, whose open door jambs hardly
    # separate in projection. These two points stay out of the survey.
    upper = {
        'a47': ((284, 85), (507, 88)), 'a46': ((281, 100), (510, 102)),
        'a18': ((274, 67), (510, 66)), 'a08': ((264, 76), (493, 72)),
        'a21': ((256, 98), (482, 93)), 'a35': ((180, 148), (333, 137)),
    }
    for side, point in zip('RL', upper[key]):
        OBS[key]['atop_'+side] = native(key, point, 3.)
for key, (side, lintels, steps) in DOORS.items():
    for part, marks in [('d', lintels), ('s', steps)]:
        for i, point in enumerate(marks):
            if point:
                OBS[key][f'a{part}{i}_{side}'] = native(key, point, 7.0 if key == 'a21' else 2.2, SIDE)


def frame(key):
    return (SIDE[key[1:]] if key.startswith('s') else CROP[key])[:4]
