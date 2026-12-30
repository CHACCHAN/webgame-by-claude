"""Return bands of high reflectance along inbound Route 4 and its exits.

From frontend in models:
  python3 -I tools/city/nishi-inbound-fit.py /path/to/private/archives

Tokyo 2024 ward LAS files, CC BY 4.0 (see tokyo_cloud.py). The axes are
the streets in the city pack in decimetres, before any adjustments for
traffic. Each section is centred on a multiple of five metres. Positive
offsets are on the driver's right. Also expect returns on joints, arrows,
cars and other markings. An isolated group does not identify a lane.
"""
import argparse
import json
import subprocess
from pathlib import Path
from runpy import run_path

import numpy as np

HERE = Path(__file__).resolve().parent
READ = run_path(str(HERE / 'tokyo_cloud.py'))['read']


def axes():
    code = """
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { readRoadSurvey } from './src/game/city/format';
const roads = readRoadSurvey(gunzipSync(readFileSync('public/city/shinjuku/roads.bin')));
const line = (id) => roads.streets[id].line;
console.log(JSON.stringify([
  [17497, [...line(17497), ...line(17191).slice(2)]],
  ...[17183,17206,16928,16919,16617,16916].map(id => [id, line(id)]),
]));
"""
    sections = subprocess.check_output(['bun', '--smol', '-e', code], cwd=HERE.parents[1])
    for street, points in json.loads(sections):
        yield street, np.array(points).reshape(-1, 2) / 10


def sections(axis, stop):
    lengths = np.linalg.norm(np.diff(axis, axis=0), axis=1)
    chain = np.r_[0, np.cumsum(lengths)]

    def at(s):
        return np.array([np.interp(s, chain, x) for x in axis.T])

    for k in range(5, min(stop, int(np.ceil(chain[-1]))), 5):
        forward = at(k+2) - at(k-2)
        yield k, at(k), forward / np.linalg.norm(forward)


def measure(cloud, centre, direction, main):
    dx, dz = direction
    left = -13 if main else -7
    local = cloud[(np.abs(cloud[:, 0] - centre[0]) < 16) & (np.abs(cloud[:, 1] - centre[1]) < 16)]
    s, d = ((local[:, :2]-centre) @ [[dx, -dz], [dz, dx]]).T
    take = (np.abs(s) < 2.5) & (d >= left) & (d <= 7)
    s, d, y = s[take], d[take], local[take, 2]
    strip = np.abs(d) < 3
    if strip.sum() < 25:
        return
    hist, bins = np.histogram(y[strip], np.arange(45, 68, .15))
    mask = strip & (np.abs(y - (bins[hist.argmax()] + .075)) < .25)
    src = np.column_stack((s, d, np.ones_like(d)))
    for cutoff in [.18, .09, .06, .05]:
        if mask.sum() < 25:
            return
        plane = np.linalg.lstsq(src[mask], y[mask], rcond=None)[0]
        dy = y - src @ plane
        mask = (np.abs(d) < (6 if main else 4.2)) & (np.abs(dy) < cutoff)
    road = np.abs(dy) < .09
    pos = np.sort(d[road & (local[take, 3] > 1100)])
    bands = []
    for q in np.split(pos, np.nonzero(np.diff(pos) > .115)[0] + 1):
        if q.size >= 6:
            bands.append([round(float(v), 2) for v in (np.median(q), q[0], q[-1])] + [q.size])
    if bands:
        return [np.round(plane, 4).tolist(), int(road.sum()), bands]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    options = parser.parse_args()
    paths = list(axes())
    for through in [True, False]:
        if through:
            limits = [-2345, -2130, 2050, 2230, 48, 71]
            suffix = ['1676', '1686']
        else:
            limits = [-2184, -1903, 1780, 2215, 54, 74]
            suffix = ['1666', '1676', '1677', '1687']
        cloud = np.vstack([READ(options.directory / f'09LD{s}.zip', limits)[:, :4].astype(np.float32)
                           for s in suffix])
        if not through:
            cloud = cloud[cloud[:, 2] > 54]  # clip off the lower, westbound ramps
        for street, axis in paths:
            if (street == 17497) != through:
                continue
            for k, centre, direction in sections(axis, 270 if through else 175):
                row = measure(cloud, centre, direction, through)
                if row:
                    print(json.dumps([street, k, *row], separators=(',', ':')))
        del cloud


if __name__ == '__main__':
    main()
