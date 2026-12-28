"""Recover approximate dimensions from photographs of 新宿駅南口.

Run with python3 -I tools/city/south-profile.py from frontend in models.
No photograph pixels enter the game. The marks are sufficient by themselves.
"""
import json
from pathlib import Path

import cv2
import numpy as np

DOC = Path(__file__).resolve().parents[3] / 'docs/realism/koshu'


def profile(desc, width, height):
    # Solve against the foot and top of the known wall outline. An unknown
    # focal length at infinity makes a front-on planar fit ambiguous. Limit
    # the search to a plausible range of focal lengths.
    anchors = np.float64(desc['anchors'])
    marks = anchors[:, 2:].copy()
    model = np.column_stack((anchors[:, 0], -anchors[:, 1], np.zeros(len(anchors))))
    best = float('inf')
    for f in np.arange(.55, 1.05, .01) * width:
        camera = np.float64([[f, 0, width/2], [0, f, height/2], [0, 0, 1]])
        ok, rv, t = cv2.solvePnP(model, marks, camera, None)
        if not ok:
            continue
        R = cv2.Rodrigues(rv)[0]
        eye = -R.T @ t[:, 0]
        if eye[2] > -8:
            continue
        projected = cv2.projectPoints(model, rv, t, camera, None)[0].reshape(-1, 2)
        score = np.sqrt(np.square(projected-marks).sum(axis=1).mean())
        if score < best:
            best = score
            solution = eye, R, f, projected
    eye, R, f, predicted = solution

    def recover(points):
        pcs = np.float64(points) - [width/2, height/2]
        rays = np.column_stack((pcs, np.full(len(points), f))) @ R
        q = eye[:2] - eye[2]*rays[:, :2]/rays[:, 2,None]
        return np.round(q*[1, -1], 3).tolist()

    def world(v):
        a, b = np.float64(desc['corners'])
        axis = (a-b)/np.linalg.norm(a-b)
        x, z = b + axis*v[0] - np.array([-axis[1], axis[0]])*v[2]
        return np.round([x, -v[1], z], 3).tolist()

    return dict(rms_px=round(best, 2), residuals_px=np.round(predicted-marks, 1).tolist(),
                eye=world(eye), aim=world(eye+50*R[2]),
                fov16_9=round(np.degrees(2*np.arctan(width*9/(32*f))), 2),
                focal_over_width=round(f/width, 3),
                estimated={name: recover(p) for name, p in desc['features'].items()})


if __name__ == '__main__':
    data = json.loads((DOC/'marks.json').read_text())
    ref = json.loads((DOC/'references.json').read_text())
    sizes = {s['file']: s['size'] for s in ref}
    print(json.dumps({name: profile(d, *sizes[d['file']]) for name, d in data.items()}, indent=2))
