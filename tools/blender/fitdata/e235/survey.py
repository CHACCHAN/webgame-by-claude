"""Measure points excluded from ba.py. In the fit container run $PY tools/blender/fitdata/e235/survey.py.
RMS in cm at the centre of the face: plane equivalents, not metrology of the real vehicle.
p01, p04, p05 are checks only. p19 is the second sighting of the F-series connector.
"""
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'fit'))
sys.dont_write_bytecode = True
from subject import Subject
import camera
import numpy as np
from scipy.optimize import least_squares

s = Subject('e235')
cameras = camera.load(s, HERE / 'solved/cams.json')
clicks = s.clicks
TRAIN = ('p11', 'p07', 'p15', 'p13')
CHECK = ('p01', 'p04', 'p05')
# Top/bottom of the visible pane (inside the rubber), outer edge of the lower sill,
# four spindles, ends of blades, shelf, bumper aperture, skirt notch and F-series equipment.
NAMES = ['topR', 'topL', 'footR', 'footL', 'sillR', 'sillL',
         'pivot1', 'spare', 'pivot2', 'pivot3', 'rub1', 'tip1', 'rub2', 'tip2', 'tip3',
         'cutR', 'cutL', 'lipR', 'lipL', 'notchR', 'notchL', 'stepR', 'stepL', 'skirtR', 'skirtL',
         'boxTopR', 'boxTopL', 'boxLowR', 'boxLowL']
POINTS = {
    'p11': [(100,181),(853,185),(100,443),(852,447),(81,478),(873,481),
            (536,490),(591,491),(708,492),(736,492),(266,416),(422,424),(440,417),(596,424),(836,338),
            (118,696),(839,696),(196,744),(750,745),(390,771),(566,771),(275,898),(672,896),(326,950),(621,950)],
    'p07': [(102,193),(731,196),(102,415),(731,416),(86,442),(749,443),
            (469,454),(515,454),(612,454),(635,455),(244,384),(375,394),(388,395),(517,399),(730,312),
            (112,630),(728,628),(184,669),(650,666),(347,692),(491,691),(249,799),(581,795),(293,841),(540,840)],
    'p15': [(127,157),(713,156),(129,363),(714,361),(115,387),(730,385),
            (469,397),(514,397),(605,396),(626,396),(256,355),(379,351),(392,349),(515,347),(706,273),
            (142,562),(711,559),(207,597),(649,595),(363,617),(493,616),(270,718),(576,715),(313,758),(540,756)],
    'p13': [(65,147),(681,156),(63,360),(676,367),(47,386),(693,395),
            (417,401),(465,402),(558,403),(581,404),(199,344),(325,350),(341,348),(465,351),(659,278),
            (65,567),(668,577),(129,607),(603,614),(292,629),(435,631),(215,731),(522,736),(262,837),(468,840),
            (308,728),(419,730),(307,824),(418,826)],
    'p01': [(70,166),(617,174),(69,356),(615,365),(51,378),(628,389),
            (382,393),(423,394),(508,395),(529,395),(192,330),(306,341),(315,343),(430,347),(609,289),
            (71,538),(603,547),(142,574),(541,580),(274,596),(397,598),(190,687),(481,691),(226,724),(442,728)],
    'p04': [(145,142),(578,154),(143,286),(574,298),(128,304),(590,319),
            (392,319),(424,321),(496,324),(510,325),(235,275),(330,282),(339,279),(427,285),(569,228),
            (142,432),(563,445),(190,460),(524,470),(303,480),(409,482),(234,551),(468,560),(263,582),(438,586)],
    'p05': [(72,143),(495,165),(70,294),(492,313),(58,312),(504,332),
            (311,330),(344,333),(408,334),(425,337),(156,278),(243,291),(253,293),(341,299),(484,244),
            (72,436),(481,456),(123,464),(430,478),(228,487),(321,491),(167,550),(390,562),(192,582),(358,591)],
    'p19': [(76,134),(512,132),(75,294),(511,298),(65,311),(524,318),
            (323,322),(357,323),(425,324),(442,327),(174,273),(263,276),(273,278),(362,281),(503,228),
            (77,449),(503,453),(124,475),(451,484),None,None,(192,571),(405,578),(218,647),(363,654),
            (239,574),(318,577),(239,644),(318,646)],
}
OBS = {k: {n: np.array(clicks.native(k, p)[:2]) for n, p in zip(NAMES, row) if p} for k, row in POINTS.items()}


def bias(k, n, xyz):
    c = cameras[k]
    return (c.project(xyz) - OBS[k][n]) * c.mm() * .1


def solve(n):
    keys = ('p13', 'p19') if n.startswith('box') else TRAIN
    if n.startswith(('skirt', 'step')):
        keys = TRAIN[:-1]  # the F-35 two-deck electrical coupler needs a lower central opening
    paired = n.endswith('R')
    c = cameras[keys[0]]
    o, u = c.ray(OBS[keys[0]][n])
    initial = o + u * ((9.79 - o[2]) / u[2])

    def res(q):
        errors = [bias(k, n, q) for k in keys]
        if paired:
            errors += [bias(k, n[:-1] + 'L', q * (-1, 1, 1)) for k in keys]
        return np.ravel(errors)

    return least_squares(res, initial, loss='soft_l1', f_scale=.75).x


def fit():
    pts = {}
    for n in NAMES:
        if n.endswith('L'):
            continue
        pt = solve(n)
        pts[n] = pt
        if n.endswith('R'):
            pts[n[:-1] + 'L'] = pt * (-1, 1, 1)
    return pts


def report(pts, keys=CHECK):
    for k in keys:
        d = {n: np.linalg.norm(bias(k, n, p)) for n, p in pts.items() if n in OBS[k]}
        if not d:
            continue
        print(k, len(d), 'RMS cm', round(np.sqrt(np.mean(np.square(list(d.values())))), 2),
              'max', max(d, key=d.get), round(max(d.values()), 2))


def measure(file):
    # Marks read from the uncompressed positions after meshopt decoding and dequantization.
    data = json.loads(Path(file).read_text())
    for key in (*TRAIN, *CHECK, 'p19'):
        tag = 'e235-sobu.glb/2' if key in ('p13', 'p19') else 'e235-sobu.glb/0' if key == 'p15' else 'e235.glb/0'
        report(data[tag], (key,))


if __name__ == '__main__':
    if len(sys.argv) == 2:
        measure(sys.argv[1])
        sys.exit()
    pts = fit()
    for n, pt in pts.items():
        if n.endswith('L'):
            continue
        print(n, np.round(pt, 3).tolist(), 'errors cm', *(round(float(np.linalg.norm(bias(k, n, pt))), 1)
              for k in (*TRAIN, *CHECK) if n in OBS[k] and not (n.startswith(('skirt', 'step')) and k == 'p13')))
    report(pts)
    print('fixed (blade stops excluded)')
    report({n: pt for n, pt in pts.items() if not n.startswith(('tip', 'rub'))})
