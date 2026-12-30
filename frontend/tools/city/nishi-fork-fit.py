"""Measure the top fork at 西新宿JCT in the 2024 Tokyo LAS (CC BY 4.0).

In models, from frontend:
  python3 -I tools/city/nishi-fork-fit.py /path/to/private/archives

See tokyo_cloud.py for source and projection. Output is one JSON array
per section, then per search window and per section of wall. For the windows the three triplets
are 5th, 50th and 95th percentiles of station, right offset and height
above pavement, in metres. Some windows overlap. The measurements include
objects on the carriageway. They cannot identify the object or its paint.
"""
import argparse
import json
from pathlib import Path
from runpy import run_path

import numpy as np

HERE = Path(__file__).resolve().parent
READ = run_path(str(HERE / 'tokyo_cloud.py'))['read']

# The middle of the two s=18 m knots in nishiJctInboundPlan. Look
# straight ahead here, even after the two carriageways diverge.
ORIGIN = (-2021.855, 1971.18)
DX, DZ = .8221020879655908, -.5693401065818356
STATIONS = np.arange(5, 39)
WINDOWS = {
    'gantry': (6, 10, -6, 5, 4, 10),
    'beam': (7, 9, -4, 4, 5, 7.8),
    'display': (7, 9, -4, 4, 8, 10),
    'nose': (26, 28, -1.1, 0, .2, 1.3),
    'cushion': (29, 30.7, -2, .3, .22, 1.1),
    'beacon': (30.7, 32, -1.7, .25, 1.3, 2.05),
    'sign': (31, 33.5, -2.3, .5, 2, 3.9),
    'left rail': (30.6, 33.5, -3.7, -1.6, .95, 1.9),
    'right rail': (30.6, 33.5, .25, 1.8, .95, 1.9),
    'left drums': (35, 38.3, -6.3, -4, .2, 1.1),
    'right drums': (35, 38.3, 2.2, 3.7, .2, 1.1),
}


def pavement(s, d, y):
    # Separate cross slopes, common crown and longitudinal grade.
    # Leave the central island out of the fit. The raised pavement at
    # the base of the sign alone would shift the centre by about 9 cm.
    fits = []
    for k in STATIONS:
        section = (abs(s-k) < .75) & (abs(d) > 1.9) & (abs(d) < 7)
        a = np.column_stack((np.ones_like(s), s-k, d, abs(d)))
        mask = section & (abs(y - (62.5 + (s-9)*.086)) < .30)
        for cutoff in (.16, .11, .07, .045):
            if min((mask & (d < 0)).sum(), (mask & (d > 0)).sum()) < 10:
                raise ValueError(f'insufficient returns at {k} m')
            plane, _, rank, _ = np.linalg.lstsq(a[mask], y[mask], rcond=None)
            if rank != 4:
                raise ValueError(f'underdetermined at {k} m')
            mask = section & (abs(y - a @ plane) < cutoff)
        print(json.dumps(['pavement', int(k), int(mask.sum()), plane.round(4).tolist()]))
        fits.append(plane)
    height, _, cross, crown = np.asarray(fits).T
    return (np.interp(s, STATIONS, height) + d*np.interp(s, STATIONS, cross)
            + abs(d)*np.interp(s, STATIONS, crown))


def rear_wall(s, d, y):
    # Over the last 38 m the deck gains more than three metres. Use
    # absolute elevations on the two bends. Separate the upper screens
    # by the large gap in station. Take the further of the two groups.
    for offset in np.arange(-24, 31, .5):
        keep = (abs(d-offset) < .25) & (s > 29) & (s < 70) & (y > 66.8)
        ss = np.sort(s[keep])
        runs = np.split(ss, np.flatnonzero(np.diff(ss) > .8) + 1)
        for group in reversed(runs):
            if len(group) >= 4:
                yield ['wall', float(offset), len(group), np.round(np.median(group), 3).item()]
                break


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    options = parser.parse_args()
    points = READ(options.directory / '09LD1677.zip', [-2050, -1940, 1907, 2010, 57, 75])
    s, d = ((points[:, :2] - ORIGIN) @ [[DX, -DZ], [DZ, DX]]).T
    y = points[:, 2]
    h = y - pavement(s, d, y)
    for name, (s0, s1, d0, d1, h0, h1) in WINDOWS.items():
        mask = (s >= s0) & (s < s1) & (d >= d0) & (d < d1) & (h >= h0) & (h < h1)
        if not mask.any():
            raise ValueError(f'empty window for {name}')
        group = np.column_stack([s[mask], d[mask], h[mask]])
        values = np.quantile(group, [.05, .5, .95], axis=0).T.round(3).tolist()
        print(json.dumps([name, len(group), *values]))
    for row in rear_wall(s, d, y):
        print(json.dumps(row))


if __name__ == '__main__':
    main()
