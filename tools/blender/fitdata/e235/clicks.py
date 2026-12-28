"""Native photograph coordinates from measurements on the listed crops. No image decoder required.
The divider corners, headlight centres and two drawhead bolt centres locate the near plane.
Passenger door seams and the side of the cab constrain its depth. The wipers, glazing, recess,
skirt and electric coupler are held out. See README.md for the limitations of near-frontal views.
"""
import json
from pathlib import Path

MIDDLE = (0., 1.9, 9.7)
DISTANCES = (8, 14, 20, 26, 33, 42, 55, 70, 95, 140)
WHEEL = set()
SIZE = {p['file'].split('.')[0]: p['size'] for p in json.loads((Path(__file__).parent / 'ref/list.json').read_text())}
F0 = {  # pixels; 35 mm equivalent EXIF, loose for possible in-camera correction/crop. p11 and p01 estimated.
    'p11': (14200, 3200), 'p07': (18536, 2700), 'p15': (24117, 3000), 'p01': (48200, 10200),
    'p04': (11450, 2000), 'p05': (9333, 1200), 'p13': (29840, 4500), 'p19': (7096, 1900),
}

# height and z refer to the painted face or the front of the fitting as appropriate.
P = {
    'beam': ((.914, 3.37, 9.763), (.005, .007, .020)),
    'bar': ((1.365, 3.205, 9.685), (.015, .015, .045)),
    'cap': ((.0, 3.620, 9.48), (.0002, .004, .040)),
    'high': ((.0, 1.003, 10.), (.0002, .012, .015)),
    'low': ((.0, .754, 10.), (.0002, .012, .015)),
    'toe': ((1.338, .924, 9.590), (.028, .016, .10)),
    'split': ((1.475, 2.985, 9.420), (.002, .015, .04)),
    'end': ((1.475, 3.30, -9.69), (.002, .025, .04)),
}
for i, z in enumerate((6.08, 2.47, -2.46, -7.39)):
    P[f'd{i}'] = ((1.475, 2.985, z), (.002, .012, .035))
    P[f's{i}'] = ((1.42, 1.155, z), (.012, .012, .035))

# crop at x,y of width native, measured on an enlargement of width shown
CROP = {
    'p11': (1450, 470, 2180, 922), 'p07': (2880, 745, 2180, 827),
    'p15': (2790, 860, 2170, 812), 'p13': (237, 675, 1270, 750),
    'p19': (0, 466, 1730, 635), 'p01': (90, 1580, 1600, 696),
    'p04': (290, 300, 775, 655), 'p05': (1740, 2670, 1120, 706),
}
LANDMARKS = ('beam_R', 'beam_L', 'bar_R', 'bar_L', 'cap_C', 'high_C', 'low_C', 'toe_R', 'toe_L')
# Measured centres include the unlit lower row. A bolt malpositioned by play in the coupling
# can shift both readings. Cap is the crown above the midpoint, best seen from above.
FACE = {
    'p11': [(208,114), (743,117), (81,160), (871,164), (469,43), (481,805), (481,878), (92,812), (840,812)],
    'p07': [(193,138), (640,140), (87,175), (748,178), (415,76), (428,718), (429,780), (87,729), (723,725)],
    'p15': [(212,107), (627,107), (114,140), (728,139), (418,49), (432,639), (434,696), (114,655), (715,651)],
    'p13': [(156,94), (593,100), (51,128), (697,137), (375,36), (363,657), (363,715), (56,662), (687,670)],
    'p19': [(141,95), (453,93), (66,119), (526,117), (310,49), (278,516), (278,560), (87,516), (534,526)],
    'p01': [(150,120), (539,126), (56,149), (631,160), (344,70), (334,618), (333,671), (56,624), (617,633)],
    'p04': [(208,99), (520,108), (136,125), (595,139), (365,60), (355,498), (354,541), (123,500), (573,514)],
    'p05': [(136,110), (437,122), (62,132), (508,151), (290,67), (266,511), (266,550), (72,498), (500,517)],
}
# Additional detail enlargements of the same photographs. The centres of the top edge of the
# passenger door openings stay identifiable even when perspective hides the sliding joint.
SIDE = {
    'p11': ((773, 889, 800, 634), 'R', dict(split=(625,91), d0=(529,125), d1=(448,151), d2=(365,178), d3=(303,199), end=(282,106))),
    'p07': ((1880, 910, 1180, 413), 'R', dict(split=(399,157), d0=(304,168), d1=(223,176), d2=(134,185), d3=(64,192),
                                                  s0=(320,536), s1=(237,510), s2=(145,480), s3=(75,455), end=(37,146))),
    'p15': ((1910, 1010, 1180, 426), 'R', dict(split=(398,135), d0=(308,172), d1=(226,205), d2=(132,247), d3=(54,283), end=(22,245))),
    'p13': ((1400, 726, 1060, 500), 'L', dict(split=(30,129), d0=(65,130), d1=(99,132), d2=(142,134), d3=(182,137),
                                                  s0=(48,466), s1=(81,452), s2=(126,435), s3=(167,420), end=(200,90))),
    'p19': ((1450, 630, 1650, 520), 'L', dict(split=(27,89), d0=(149,105), d1=(242,120), d2=(331,136), d3=(393,149),
                                                  s0=(137,343), s1=(230,319), s2=(322,300), s3=(386,285), end=(416,130))),
    'p04': (CROP['p04'], 'R', dict(d0=(89,163), d1=(64,172), d2=(31,180))),
    'p05': (CROP['p05'], 'L', dict(split=(532,177), d0=(610,106), d1=(685,35), s0=(597,371), s1=(670,292))),
}


def native(p, pt, sd=1, crop=None):
    x, y, width, shown = crop or CROP[p]
    a = width / shown
    return (x + (pt[0] + .5) * a - .5, y + (pt[1] + .5) * a - .5, sd * a * 1280 / (SIZE[p][0] * .6))


OBS = {}
for key, pts in FACE.items():
    OBS[key] = {n: native(key, pt, sd) for n, pt, sd in zip(LANDMARKS, pts, (1.2, 1.2, 2, 2, 5, 2, 2, 5, 5))}
for key, (c, side, pts) in SIDE.items():
    OBS[key].update({n + '_' + side: native(key, pt, {'end': 6, 'split': 3.5}.get(n, 2.3), c) for n, pt in pts.items()})

# Dllu's side scan. Four measured door seams in a 1340 px wide detail, native x=1340..14340.
# z from DOORS_CAB, y calibration independent of its time scale, from the door height.
SCAN_X = 7741.202
SCAN_Y = 2907.
SCAN_PPZ = 612.156
SCAN_PPY = 650.
STRIP = {
    'crew': (1480, 1200, 1780, 2350),
    'sill': (3340, 1350, 2080, 1780),
    'window': (6730, 1340, 1970, 1780),
    'end': (11670, 1240, 1730, 2040),
    'joint': (13130, 1150, 1450, 2480),
    'arch': (1310, 1165, 4660, 2420),
}
