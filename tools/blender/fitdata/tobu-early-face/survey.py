"""Independent image measurements on the two Tobu fronts. R denotes
the right side of the train, the viewer's left. Numbered corners are
upper left, upper right, lower left, lower right in the image.
"""
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'fit'))
sys.dont_write_bytecode = True
from subject import Subject
import camera
import numpy as np
from scipy.optimize import least_squares

s = Subject('tobu-early-face')
cameras = camera.load(s, HERE / 'solved/cams.json')
clicks = s.clicks

NAMES3 = """top
edgeR edgeL
tipR tipL
baseR baseL
lcdR lcdL
slotR slotL
hatchR hatchL
paneR paneL
paneBaseR paneBaseL
rimR rimL
closingR closingL
knob grip
crankR crankL
wristR wristL
barR barL
tailR tailL
lipR lipL
stepR stepL
skirtR skirtL
postR postL
beamR beamL
endR endL
footR footL
lampR lampL
lampBaseR lampBaseL""".split()
# Top, seal tangent corners (outer top, inner top and bottom), destination
# panel, hatch opening and glass, latch, handle, wipers, outer grabs, tail
# lamp, lower paint edge, step tops, lower face, skirt, lamp bezel.
THREE = {
    'a47': [
        (396, 44), (86, 104), (693, 110), (284, 85), (507, 88), (287, 440), (510, 440),
        (310, 79), (486, 80), (296, 151), (498, 152), (327, 184), (466, 184),
        (348, 209), (446, 210), (350, 425), (446, 425), (326, 638), (473, 638),
        (299, 654), (503, 653), (451, 452), (459, 555),
        (180, 478), (612, 478), (255, 341), (537, 347), (129, 502), (658, 501),
        (146, 564), (638, 562), (297, 604), (503, 603), (111, 643), (680, 641),
        (281, 693), (518, 692), (273, 867), (530, 864), (254, 867), (548, 864),
        (160, 861), (640, 855), (101, 877), (676, 874),
        (108, 533), (678, 532), (246, 595), (553, 594)],
    'a46': [
        (395, 55), (80, 118), (699, 122), (281, 100), (510, 102), (284, 458), (513, 460),
        (308, 94), (486, 96), (294, 165), (501, 166), (325, 199), (468, 200),
        (347, 225), (447, 226), (348, 445), (448, 446), (325, 660), (477, 660),
        (297, 676), (503, 676), (451, 473), (461, 578),
        (176, 499), (615, 499), (256, 362), (541, 360), (125, 524), (666, 522),
        (142, 586), (646, 586), (295, 626), (507, 625), (102, 666), (687, 664),
        (280, 718), (522, 717), (270, 896), (531, 894), (249, 894), (551, 891),
        (154, 888), (642, 884), (95, 901), (681, 898),
        (102, 555), (685, 553), (242, 618), (556, 617)],
    'a18': [
        (392, 23), (65, 91), (710, 88), (274, 67), (510, 66), (274, 437), (509, 434),
        (301, 60), (486, 60), (285, 134), (499, 133), (317, 170), (463, 169),
        (339, 197), (440, 196), (338, 420), (440, 419), (316, 640), (473, 640),
        (283, 656), (500, 656), (441, 447), (456, 572),
        (163, 477), (619, 474), (246, 334), (538, 330), (109, 501), (670, 498),
        (126, 566), (646, 561), (284, 606), (500, 603), (87, 646), (690, 643),
        (268, 698), (515, 696), (257, 880), (531, 877), (236, 879), (549, 877),
        (140, 867), (640, 867), (76, 886), (676, 884),
        (87, 532), (688, 529), (229, 597), (553, 595)],
    'a08': [
        (379, 31), (70, 96), (687, 90), (264, 76), (493, 72), (267, 424), (494, 422),
        (290, 69), (468, 66), (275, 137), (484, 136), (311, 181), (448, 178),
        (329, 199), (428, 197), (331, 411), (431, 409), (305, 621), (457, 619),
        (287, 640), (486, 639), (435, 433), (444, 534),
        (163, 464), (599, 459), (231, 323), (528, 329), (113, 487), (649, 481),
        (132, 547), (632, 540), (279, 585), (488, 582), (93, 625), (671, 618),
        (265, 673), (503, 670), (254, 843), (516, 840), (236, 842), (536, 838),
        (143, 835), (629, 833), (100, 851), (670, 847),
        (93, 517), (671, 509), (227, 578), (538, 573)],
    'a21': [
        (374, 52), (80, 121), (690, 112), (256, 98), (482, 93), (257, 454), (481, 461),
        (281, 90), (457, 89), (265, 160), (470, 159), (298, 196), (439, 195),
        (320, 224), (419, 223), (320, 442), (418, 442), (290, 660), (444, 665),
        (266, 672), (469, 679), (424, 469), (426, 575),
        (155, 490), (591, 501), (226, 358), (510, 357), (114, 511), (647, 526),
        (138, 568), (626, 587), (265, 618), (471, 627), (91, 645), (666, 671),
        (253, 708), (486, 720), (240, 881), (499, 896), (222, 876), (519, 898),
        (140, 856), (617, 890), (109, 872), (656, 911),
        (98, 539), (667, 557), (217, 607), (525, 621)],
    'a35': [
        (253, 103), (63, 170), (475, 141), (180, 148), (333, 137), (205, 439), (357, 430),
        (198, 140), (315, 132), (194, 201), (331, 192), (214, 225), (311, 218),
        (235, 247), (298, 242), (248, 424), (311, 419), (245, 607), (348, 601),
        (225, 620), (366, 612), (321, 447), (328, 522),
        (140, 474), (431, 456), None, None, (114, 494), (472, 475),
        (132, 547), (469, 528), (220, 575), (363, 566), (104, 609), (497, 590),
        (219, 648), (377, 639), (223, 791), (394, 781), (211, 791), (409, 780),
        (160, 788), (470, 774), (129, 801), (502, 785),
        (107, 519), (492, 500), (190, 569), (397, 556)],
}

TRAIN = {3: ('a47', 'a18', 'a21', 'a35')}
CHECK = {3: ('a46', 'a08')}
NAMES = {3: NAMES3}
OBS = {}
for family, data in [(3, THREE)]:
    for k, row in data.items():
        assert len(row) == len(NAMES[family]), (k, len(row), len(NAMES[family]))
        OBS[k] = {n: np.array(clicks.native(k, p)[:2]) for n, p in zip(NAMES[family], row) if p}


def bias(k, n, xyz):
    c = cameras[k]
    return (c.project(xyz) - OBS[k][n]) * c.mm() * .1


def solve(n, train):
    paired = n.endswith('R')
    keys = [k for k in train if n in OBS[k]]
    assert len(keys) > 1
    c = cameras[keys[0]]
    o, u = c.ray(OBS[keys[0]][n])
    initial = o + u * ((9.78 - o[2]) / u[2])

    def res(q):
        errors = [bias(k, n, q) for k in keys]
        if paired:
            errors += [bias(k, n[:-1] + 'L', q * (-1, 1, 1)) for k in keys if n[:-1]+'L' in OBS[k]]
        return np.ravel(errors)

    return least_squares(res, initial, loss='soft_l1', f_scale=.75).x


def fit(series):
    pts = {}
    for n in NAMES[series]:
        if n.endswith('L'):
            continue
        pt = solve(n, TRAIN[series])
        pts[n] = pt
        if n.endswith('R'):
            pts[n[:-1] + 'L'] = pt * (-1, 1, 1)
    return pts


def report(pts, keys):
    errors = []
    for k in keys:
        d = {n: np.linalg.norm(bias(k, n, p)) for n, p in pts.items() if n in OBS[k]}
        errors += list(d.values())
        print(k, len(d), 'RMS cm', round(np.sqrt(np.mean(np.square(list(d.values())))), 2),
              'max', max(d, key=d.get), round(max(d.values()), 2))
    print('all', len(errors), 'RMS cm', round(np.sqrt(np.mean(np.square(errors))), 2))


if __name__ == '__main__':
    print('camera anchors', sum(len(a) for a in clicks.OBS.values()))
    for series in NAMES:
        print(series)
        fitted = fit(series)
        for name, point in fitted.items():
            if not name.endswith('L'):
                print(name, point.round(4))
        report(fitted, TRAIN[series])
        report(fitted, CHECK[series])
