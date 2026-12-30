"""Measure the top fork at 西新宿JCT in the 2024 Tokyo LAS (CC BY 4.0).

In models, from frontend:
  python3 -I tools/city/nishi-fork-fit.py /path/to/private/archives
  python3 -I tools/city/nishi-fork-fit.py /path/to/private/archives --north
  python3 -I tools/city/nishi-fork-fit.py /path/to/private/archives --right

For the second command add 09LD1666 and 09LD1676 to 09LD1677. It
extends the measurements along the descending curve and checks all
422 half-metre samples in nishi-fork-sections.json.
The third command needs 09LD1676, 1677 and 1687. It adds the 251
sections of the opposite wall along the approach and the right turn.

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
    'left post': (7.3, 8.8, -5.6, -4.6, 4.3, 4.65),
    'right post': (7.3, 8.8, 4, 5, 4.3, 4.65),
    'left disc': (6.8, 7.85, -5.6, -4.3, 4.65, 5.24),
    'right disc': (7, 7.95, 3.95, 4.9, 4.65, 5.24),
    'left panel': (7.2, 8.35, -4.45, 0, 5.2, 7.18),
    'right panel': (7.2, 8.35, .15, 3.95, 5.2, 7.18),
    'speed disc': (39.6, 41, -8.2, -6.75, 5.4, 6.52),
    'blue arrow': (39.6, 41, -8.2, -6.75, 6.65, 7.25),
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


def descent(directory):
    # A coarse grade estimate selects the upper deck. The screen rises
    # 3.15–4.10 m above it. Demand some returns above 2.4 m, otherwise
    # an isolated strip 1.8 m high on the far side can win the vote.
    bounds = [-2137, -1977, 1711, 1944, 52, 75]
    points = np.vstack([READ(directory / f'09LD{key}.zip', bounds)[:, :3].copy()
                        for key in ('1676', '1677', '1666')])
    s, d = ((points[:, :2] - ORIGIN) @ [[DX, -DZ], [DZ, DX]]).T
    y = points[:, 2]
    for offset in np.arange(-180, -24, .5):
        drop = .001*(offset+45)**2 if offset > -85 else 1.6-(offset+85)*.088
        road = 66.45-drop
        keep = (abs(d-offset) < .25) & (s > 29) & (s < 62) & (y > road+1.75) & (y < road+4.85)
        ss, yy = s[keep], y[keep]
        ids = np.argsort(ss)
        runs = np.split(ids, np.flatnonzero(np.diff(ss[ids]) > .8) + 1)
        for run in reversed(runs):
            if len(run) >= 4 and yy[run].max() > road+2.4:
                yield ['wall', float(offset), len(run), np.round(np.median(ss[run]), 3).item()]
                break


def outside(directory):
    # The concrete parapet is below the acoustic screen. Cut the
    # screen above the parapet on the right of the rising carriageway.
    # The grade only selects a band, it is not a deck height.
    bounds = [-2110, -1951, 1900, 2040, 51, 75]
    points = np.vstack([READ(directory / f'09LD{key}.zip', bounds)[:, :3].copy()
                        for key in ('1676', '1677', '1687')])
    s, d = ((points[:, :2] - ORIGIN) @ [[DX, -DZ], [DZ, DX]]).T
    for station in np.arange(-85, 40.5, .5):
        road = 62.48 + .086*(station-8)
        h = points[:, 2]-road
        # At the turn S cuts both the rear wall and this one.
        near = 10 if station > 35 else 3.4
        keep = (abs(s-station) < .25) & (d > near) & (d < 26) & (h > 1.4) & (h < 4.5)
        dd, hh = d[keep], h[keep]
        order = np.argsort(dd)
        for run in np.split(order, np.flatnonzero(np.diff(dd[order]) > .54) + 1):
            if len(run) >= 5 and hh[run].max() > 2.7:
                yield ['right', float(station), len(run), np.round(np.median(dd[run]), 3).item()]
                break
        else:
            raise ValueError(f'missing screen at {station}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--north', action='store_true')
    parser.add_argument('--right', action='store_true')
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
    sections = list(rear_wall(s, d, y))
    if options.north:
        sections = list(descent(options.directory)) + sections
    for row in sections:
        print(json.dumps(row))
    if options.north:
        expected = json.loads((HERE / 'nishi-fork-sections.json').read_text())
        if len(sections) != 422 or len(expected) != len(sections):
            raise ValueError('missing sections')
        for j, (_, d, _, observed) in enumerate(sections):
            if d != j/2-180 or abs(observed-expected[j]) > .001:
                raise ValueError(f'changed station at {d}: {observed} vs {expected[j]}')
    if options.right:
        right = list(outside(options.directory))
        expected = json.loads((HERE / 'nishi-fork-right.json').read_text())
        if len(right) != 251 or len(right) != len(expected):
            raise ValueError('missing outer sections')
        for j, row in enumerate(right):
            print(json.dumps(row))
            _, station, _, d = row
            if station != j/2-85 or abs(expected[j]-d) > .001:
                raise ValueError(f'changed screen at {station}: {d} vs {expected[j]}')


if __name__ == '__main__':
    main()
