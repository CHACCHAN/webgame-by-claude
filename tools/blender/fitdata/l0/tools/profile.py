"""Inspect the L0 shell with the fixed cameras and masks.

python3 -B tools/profile.py ROOT [--shape candidate.json] [--full]

The free spans of outline are measured vertically on the masks. The lower
lip is measured near the inspection camera, not across the occluded floor.
The hood is the far shoulder of the short cover. On the other side c12's
power pole and a section of viaduct cut across the long shoulder.
"""
import argparse
from pathlib import Path

import cv2
import numpy as np

import sil
from cross import S, CAMS
from measure import hit_mesh

SPANS = {
    'c07': dict(lip=((330, 555),), hood=((335, 520),), rise=((680, 1030),), crest=((1050, 1290),)),
    'c12': dict(lip=((1330, 1408), (1433, 1520)), rise=((1415, 1494),), crest=((1290, 1360),)),
    'c04': dict(rise=((180, 420),), crest=((450, 690),)),
}


def metrics(d):
    return np.sqrt(np.mean(d*d)), np.percentile(abs(d), 95)


def score(root, full=False):
    cv2.setNumThreads(1)
    # The scores for the whole train remain comparable to sil.py.
    v, f = S.train_mesh()
    for key, ranges in SPANS.items():
        mask = cv2.imread(str(root/'masks'/f'{key}.png'), cv2.IMREAD_GRAYSCALE)
        *cam, (w, h) = CAMS[key]
        if mask is None or mask.shape != (h, w):
            raise ValueError(f'{key} needs the original mask, {w} x {h}')
        model = sil.raster(cam, w, h, v, f)
        print(key, sil.compare(model, mask))
        for span, intervals in ranges.items():
            xs = np.concatenate([np.arange(l, r) for l, r in intervals])
            obs, sim = mask[:, xs] == 255, model[:, xs]
            if span == 'lip':
                obs, sim = obs[::-1], sim[::-1]
            good = obs.any(axis=0) & sim.any(axis=0)
            delta = (sim.argmax(axis=0) - obs.argmax(axis=0))[good]
            rms, q = metrics(delta)
            print(f'{span:6} n={len(delta):3}/{len(xs)} RMS {rms:4.2f} px p95 {q:4.1f} px')
            if full:
                print(' '.join(f'{x}:{d:+d}' for x, d in zip(xs[good][::12], delta[::12])))
    v, f = S.shell_mesh('end')
    for x, y in [(x, S.HEAD_Y) for x in S.HEAD_X] + [S.CAM_WIN[:2], S.CAM_LOW[:2]]:
        hit = hit_mesh(np.array([x, y, 22.]), np.array([0., 0., -1.]), v, f)
        print(f'at {x:.3f},{y:.3f} d = {1000*(S.NOSE_TIP-hit[2]):.2f} mm')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('root', type=Path)
    p.add_argument('--shape', type=Path)
    p.add_argument('--full', action='store_true')
    args = p.parse_args()
    if args.shape:
        if not args.shape.is_file():
            p.error(f'missing {args.shape}')
        sil.load_shape(args.shape)
    score(args.root, args.full)
