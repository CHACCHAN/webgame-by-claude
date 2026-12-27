"""
selftest.py [--keep]: do the tools still work? Under a minute, without a photograph, the network, Blender or a graphics card.

A made-up body with a door is drawn into four "photographs" by the renderer; its cameras, points and the door's line are
then solved back from rough guesses and noisy clicks and held against the known answer. The renderer draws a box and the
result is measured; the gate gets a shape against itself, against the same shape 2 cm larger, and with a hole; a drawn
wheel is found again. Every line says what came out and what is allowed; the last says "all right" (exit code 1 otherwise).
"""
import os
import sys
import tempfile
import time
from pathlib import Path

START = time.time()
BOX = Path(tempfile.mkdtemp(prefix='fit-selftest-'))
os.environ.setdefault('NUMBA_CACHE_DIR', str(Path(os.environ.get('FIT_HOME') or '~/fit').expanduser() / '.numba'))      # compiled once for all runs
os.environ['FIT_HOME'], os.environ['FITDATA'] = str(BOX / 'home'), str(BOX / 'data')

from subject import Subject  # noqa: E402  (after the folders are set)
import cv2  # noqa: E402
import numpy as np  # noqa: E402

import ba  # noqa: E402
import camera  # noqa: E402
import circle  # noqa: E402
import curv  # noqa: E402
import gate  # noqa: E402
import joint  # noqa: E402
import mask  # noqa: E402
import section  # noqa: E402
import soft  # noqa: E402

failed = []


def allow(what, value, most, unit='', least=0.0):
    ok = least <= value <= most
    if not ok:
        failed.append(what)
    print(f"{'ok    ' if ok else 'WRONG '} {what}: {value:.4g}{unit} (allowed {f'{least:g} … ' if least else 'up to '}{most:g}) {time.time() - START:.0f} s", flush=True)


# ------------------------------------------------------------------ the body: a flank bent both ways, closed by a roof, two ends and a floor

def flank(y, z):
    return 0.86 * (1 - 0.10 * ((y - 0.55) / 0.5) ** 2) * (1 - 0.20 * (z / 2.1) ** 4) - 0.10 * np.clip(y - 0.80, 0, None)


def body(grow=0.0, n=61, m=141):
    y, z = np.meshgrid(np.linspace(0.22, 1.18, n), np.linspace(-2.1, 2.1, m), indexing='ij')
    parts, quad = [], lambda n, m: np.concatenate([[(a, a + 1, a + m + 1), (a, a + m + 1, a + m)] for i in range(n - 1) for a in range(i * m, i * m + m - 1)])
    left = np.stack([flank(y, z), y, z], -1).reshape(-1, 3)
    T = quad(n, m)[:, ::-1]
    parts += [(left, T), (left * [-1, 1, 1], T[:, ::-1])]
    u, z2 = np.meshgrid(np.linspace(-1, 1, 21), np.linspace(-2.1, 2.1, m), indexing='ij')
    roof = np.stack([u * flank(1.18, z2), 1.18 + 0.08 * (1 - u ** 2), z2], -1).reshape(-1, 3)
    floor = np.stack([u * flank(0.22, z2), np.full_like(u, 0.22), z2], -1).reshape(-1, 3)
    parts += [(roof, quad(21, m)[:, ::-1]), (floor, quad(21, m))]
    u, y2 = np.meshgrid(np.linspace(-1, 1, 21), np.linspace(0.22, 1.18, n), indexing='ij')
    for z0, turn in ((2.1, 1), (-2.1, -1)):
        end = np.stack([u * flank(y2, z0), y2 + 0.08 * (1 - u ** 2) * (y2 - 0.22) / 0.96, np.full_like(u, z0)], -1).reshape(-1, 3)
        parts.append((end, quad(21, n)[:, ::turn]))
    P = np.concatenate([p[t] for p, t in parts])
    middle = np.array([0, 0.7, 0])
    return P + grow * np.sign(P - middle) * [1, 1, 1]


def door():
    """a closed line on the left flank, corners rounded"""
    a = np.linspace(0, 2 * np.pi, 240)
    c, s = np.cos(a), np.sin(a)
    z, y = 0.02 + 0.56 * np.sign(c) * np.abs(c) ** 0.7, 0.62 + 0.26 * np.sign(s) * np.abs(s) ** 0.7
    return np.stack([flank(y, z), y, z], 1)


POINTS = {'A': (0.45, 1.75), 'B': (0.95, 1.5), 'C': (0.80, 0.7), 'D': (0.40, 0.62), 'E': (0.88, 0.05), 'F': (0.36, -0.5), 'G': (0.90, -0.75), 'H': (0.60, -1.2), 'I': (1.0, -1.6), 'J': (0.42, -1.85),
          'K': (0.66, 1.9), 'L': (0.72, -1.95)}
TRUE = {n: np.array([flank(y, z), y, z]) for n, (y, z) in POINTS.items()}
TRUE.update(M=np.array([0, 1.18 + 0.08, 1.0]), N=np.array([0, 1.18 + 0.08, -1.0]), HF=np.array([0.80, 0.32, 1.275]), HR=np.array([0.80, 0.32, -1.275]))
SIZE = [1600, 900]
EYES = {'a': ((9.0, 1.5, 11.0), 5000), 'b': ((8.5, 1.4, -10.0), 4600), 'c': ((12.0, 1.2, 0.4), 4000), 'd': ((3.4, 1.3, 5.6), 2100)}

rng = np.random.default_rng(7)
s_dir = BOX / 'data' / 'loaf'
(s_dir / 'masks').mkdir(parents=True)
(BOX / 'home' / 'loaf' / 'ref').mkdir(parents=True)

true, obs, traces = {}, {}, {}
np.savez(BOX / 'loaf.npz', P=body())
items = soft.scene(f'npz:{BOX / "loaf.npz"}', Subject('loaf'))
for key, (eye, f) in EYES.items():
    d = np.array([0, 0.62, 0]) - eye
    cam = camera.Photo(key, [*eye, np.arctan2(d[0], d[2]), np.arcsin(d[1] / np.linalg.norm(d)), 0.004, f, SIZE])
    true[key] = cam
    w = soft.Window(cam, 0, 0, 1.0, *SIZE)
    im = soft.picture(items, w, ss=2, mode='clay')[..., ::-1].copy()
    q = cam.project(door())
    cv2.polylines(im, [np.round(q * 16).astype(np.int32)], True, (25, 25, 25), 3, cv2.LINE_AA, 4)
    im = np.clip(cv2.GaussianBlur(im, (0, 0), 0.8) + rng.normal(0, 3, im.shape), 0, 255).astype(np.uint8)
    cv2.imwrite(str(BOX / 'home' / 'loaf' / 'ref' / f'{key}.png'), im)
    obs[key] = {}
    for n, X in TRUE.items():
        for side in ('L', 'R') if key == 'd' and n in 'ABK' else ('L',):
            u, v = cam.project(X * [1 if side == 'L' else -1, 1, 1]) + rng.normal(0, 0.3, 2)
            obs[key][f'{n}_{side}'] = (round(float(u), 1), round(float(v), 1), 0.4 if n in ('HF', 'HR') else 1)
    traces[key] = ('L', 'gap', [tuple(np.round(p, 1).tolist()) for p in q[::12] + rng.normal(0, 1.5, (20, 2))] + [tuple(np.round(q[0], 1).tolist())])

guess = {n: (tuple(np.round(X + (0 if n[0] == 'H' and len(n) == 2 else rng.normal(0, 0.04, 3)) * np.array([X[0] > 0, 1, 1]), 3).tolist()),
             (0.03, 0.0015, 0.0005) if n in ('HF', 'HR') else (0.1 if X[0] > 0 else 1e-4, 0.06, 0.06)) for n, X in TRUE.items()}
(s_dir / 'clicks.py').write_text(f"P = {guess!r}\nWHEEL = {{'HF', 'HR'}}\nOBS = {obs!r}\nSIZE = {dict.fromkeys(EYES, SIZE)!r}\n"
                                 f"F0 = {{k: (f * 1.06, f * 0.15) for k, f in {({k: f for k, (_, f) in EYES.items()})!r}.items()}}\nSIG = {{'d': 6}}\nHUBX = (0.80, 0.01)\nWX = {{'one': (0.80, 0.01)}}\n")
(s_dir / 'trace.py').write_text(f'CURVES = {{"DOOR": {{"first": "c", "knots": 14, **{traces!r}}}}}\n')

# ------------------------------------------------------------------ solved back
s, quiet = Subject('loaf'), lambda *a: None
print(f'four pictures drawn, {time.time() - START:.0f} s', flush=True)


def far(solved):
    """how far the solved points are, mm, the ones a photo set of one side can know"""
    return max(1000 * np.linalg.norm(np.array(solved[n]) - TRUE[n]) for n in TRUE if n not in ('HF', 'HR'))


got = ba.solve(s, 'guess', say=quiet)
allow('ba: worst photo', max(r[0] for r in got['rms'].values()), 0.6, ' px rms of 1280')
allow('ba: worst point', far(got['points']), 12, ' mm')
rms = curv.run(s, model='none', say=quiet)
allow('curv: the door in its worst photo', max(r[0] for r in rms['DOOR'].values()), 3, ' mm rms')
got = joint.solve(s, 6, quiet=True, say=quiet)
allow('joint: the door in the long-lens photos', max(r for k, r, _, _ in got['rms']['DOOR'] if k in 'abc'), 2.0, ' mm rms')
D = got['lines']['DOOR']
allow('joint: the door against the true one', float(np.median([1000 * np.linalg.norm(door() - p, axis=1).min() for p in D])), 5, ' mm')
allow('joint: worst point', far(got['points']), 12, ' mm')

# ------------------------------------------------------------------ the renderer: a box of 1.6 × 1.0 × 4.0 m, straight on and in perspective
c = np.array([(x, y, z) for x in (-0.8, 0.8) for y in (0.2, 1.2) for z in (-2, 2)], float)
T = [(0, 1, 3), (0, 3, 2), (4, 7, 5), (4, 6, 7), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)]
np.savez(BOX / 'box.npz', P=c[np.array(T)])
box = soft.scene(f'npz:{BOX / "box.npz"}', s)
side = soft.draw(box, soft.Ortho('x', (-2.5, 0, 2.5, 1.5), 200))['hit']
allow('soft: the box from the side', float(side.sum()) / 200 ** 2, 4.01, ' m²', 3.99)
eye = soft.draw(box, soft.View((10, 0.7, 0), (0, 0.7, 0), 800, 600, 30))
allow('soft: its near face from 10 m', float(eye['hit'].any(0).sum()) / (800 / 2 / np.tan(np.radians(15)) / 9.2), 4.02, ' m', 3.98)
allow('soft: triangles seen from behind', float((~eye['front'] & eye['hit']).sum()), 0, ' px')
O, R = soft.View((10, 0.7, 0), (0, 0.7, 0), 800, 600, 30).ray(400, 300)
allow('soft: first thing a ray meets', soft.hits(box, O, R)[0][0], 9.201, ' m', 9.199)
places, lean = section.cut(items, 'z', 0.0, np.linspace(0.3, 0.75, 10))
allow('section: half widths', 1000 * float(np.abs(places - flank(np.linspace(0.3, 0.75, 10), 0.0)).max()), 1, ' mm')

# ------------------------------------------------------------------ the gate
for key, cam in true.items():
    cv2.imwrite(str(s_dir / 'masks' / f'{key}.png'), gate.outline_of(items, cam, 1600, 900).astype(np.uint8) * 255)
    (BOX / 'true.json').write_text(__import__('json').dumps({'cams': {k: c.entry() for k, c in true.items()}}))
np.savez(BOX / 'large.npz', P=body(0.02))
same = gate.run(s, src=f'npz:{BOX / "loaf.npz"}', cams=BOX / 'true.json', say=quiet)
allow('gate: a shape against itself', min(r['iou'] for r in same.values()), 1.0, ' IoU', 1.0)
allow('gate: its outline', max(r['p95_px'] for r in same.values()), 0, ' px')
solved = gate.run(s, src=f'npz:{BOX / "loaf.npz"}', say=quiet)
allow('gate: through the cameras solved above', max(r['p95_pct'] for r in solved.values()), 0.35, ' % of the width')
large = gate.run(s, src=f'npz:{BOX / "large.npz"}', cams=BOX / 'true.json', say=quiet)
allow('gate: 2 cm larger all round', float(np.median([r['p95_cm'] for r in large.values()])), 3.5, ' cm', 1.8)
whole = np.zeros((400, 600), np.uint8)
cv2.rectangle(whole, (100, 100), (500, 300), 255, -1)
holed = whole.copy()
cv2.rectangle(holed, (200, 150), (260, 200), 0, -1)
r = gate.compare(holed > 0, whole > 0)
allow('gate: a hole only the model has is named, not measured', r['p95'] + abs(len(r['alone']) - 1), 0)
poly = [[100, 100], [500, 100], [500, 300], [100, 300]]
m = mask.paint({'shape': [poly], 'holes': [[[200, 150], [260, 150], [260, 200], [200, 200]]]}, (600, 400))
allow('mask: polygons with a hole', float(((m > 200) != (holed > 0)).sum()), 0, ' px')

# ------------------------------------------------------------------ a wheel
im = np.full((400, 400), 40, np.uint8)
cv2.ellipse(im, (round(203.3 * 16), round(197.6 * 16)), (round(120.4 * 16), round(90.2 * 16)), 20, 0, 360, 190, -1, cv2.LINE_AA, 4)
g = cv2.GaussianBlur(im.astype(np.float32), (0, 0), 1.2)
step, sign, p = circle.upright(g, 205, 195, 105, 20)[0]
mid, half, turn, n, sd = circle.free(g, p, sign, lo=.8, hi=1.2)
allow('circle: the middle', float(np.hypot(mid[0] - 203.3, mid[1] - 197.6)), 0.3, ' px')
allow('circle: the half axes', float(np.abs(np.sort(half) - [90.2, 120.4]).max()), 0.8, ' px')

if '--keep' in sys.argv:
    print('kept in', BOX)
else:
    __import__('shutil').rmtree(BOX)
print('all right' if not failed else f'{len(failed)} WRONG: {", ".join(failed)}', f'{time.time() - START:.0f} s')
sys.exit(bool(failed))
