"""Independent views of the two alternative JR East vent covers.
Use ac and body edges respectively, reserving the holes for comparison.
"""
import json
from pathlib import Path

import numpy as np

from aerials import front
from cameras import fit
from openings import sheet


def fan_case(drop=.249):
    # 231b-16 at 960 x 720. Looking from the pierced end, towards -z.
    w, length, top, foot = 1.04, 1.65, 4.0435, 3.59
    edge = top-drop
    marks = [
        (-w, foot, length, 227, 581), (w, foot, length, 786, 567),
        (-w, edge, length, 231, 540), (w, edge, length, 779, 525),
        (0, top, length, 506, 450), (0, top, -length, 390, 156),
        (-w, edge, -length, 168, 226), (w, edge, -length, 578, 205),
    ]
    return fit(marks, 960, 720, low=600, high=13000)


def long_case():
    # T22 in the original image. Aerials.front uses the uncropped frame
    # scaled down to 1330 px wide. The original is very slightly wider.
    camera = front('t22')
    scale = 4677/camera['size'][0]
    camera.update(size=[4677, 3118], f=camera['f']*scale, rms=camera['rms']*scale)
    return camera


if __name__ == '__main__':
    for drop in (.224, .249, .274):
        cam = fan_case(drop)
        print('231b-16', drop, 'f px', cam['f'], 'rms px', round(cam['rms'], 2))
        for targets in [
            [(391, 422), (585, 401), (545, 330), (393, 327), (364, 345), (456, 322), (467, 413)],
            [(258, 503), (374, 455), (226, 367), (325, 320), (441, 292)],
        ]:
            print('x z m', sheet(cam, targets, 1.04, 4.0435, drop).round(3).T)
    data = {'e231-sobu': fan_case(), 'e233-saikyo': long_case()}
    print('T22 rms px', round(data['e233-saikyo']['rms'], 2))
    Path(__file__).with_suffix('.json').write_text(json.dumps(data, indent=2)+'\n')
