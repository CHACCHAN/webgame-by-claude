"""Survey the raised triangle between the ramps at 西新宿JCT.

In models from frontend, using the same private archive as tokyo_cloud.py:
  python3 -I tools/city/nishi-jct-fit.py /path/to/09LD1677.zip

東京都 区部点群データ 2024, CC BY 4.0. Horizontal distances to the top
of the beam only. These returns do not give the steel's exact section.
"""
import argparse
import json
from pathlib import Path
from runpy import run_path

import numpy as np

HERE = Path(__file__).resolve().parent
CLOUD = run_path(str(HERE / 'tokyo_cloud.py'))


def offset(points, inset):
    """Move a polyline onto its mitres. Inward is left (rims.ts)."""
    delta = np.diff(points, axis=0)
    left = delta[:, [1, 0]] * [1, -1] / np.linalg.norm(delta, axis=1)[:, None]
    bisector = np.vstack((left[0], left)) + np.vstack((left, left[-1]))
    length = np.linalg.norm(bisector, axis=1)
    return points + bisector * (np.minimum(1.5, 2 / length) * inset / length)[:, None]


def distance(points, line):
    delta = np.diff(line, axis=0)
    v = points[:, None, :] - line[None, :-1, :]
    t = np.clip(np.sum(v * delta, axis=2) / np.sum(delta**2, axis=1), 0, 1)
    return np.linalg.norm(v - t[:, :, None] * delta, axis=2).min(axis=1)


def measure(archive):
    cloud = CLOUD['read'](archive, [-1990, -1968, 1957, 1982, 56.8, 58.6])
    s, d = ((cloud[:, :2] - [-1996.34, 1981.27]) @
            np.array([[.771815, .635847], [-.635847, .771815]])).T
    h = cloud[:, 2]
    # Keep the selection independent of the fitted model. Filter out
    # vehicle roofs, the transverse screen and the parallel flyovers.
    along = (s >= 14.5) & (s < 22.5)
    inside = (d >= -.52 * (s - 14) - .45) & (d <= .66 * (s - 14) + 1.1)
    upper = along & inside & (h >= 58.14) & (h < 58.42)
    points = np.column_stack((s[upper], d[upper]))
    if len(points) < 150:
        raise ValueError(f'only {len(points)} returns, check the LAS sheet and year')
    print('s road bed rail (m) | north south (m), median near s')
    for j in range(15, 23):
        region = (np.abs(s-j) <= .25) & (np.abs(d) < min(5.3, (j-10)*.41+1.15))
        values = [np.median(h[region & (h >= a) & (h < b)])
                  for a, b in [(57., 57.54), (57.54, 57.9), (57.9, 58.4)]]
        # Bring each 90 cm strip to the centre using the local directions.
        north = d < .4 + .1*(s-14)
        for side, slope in [(north, -.46), (~north, .6)]:
            k = upper & side & (np.abs(s-j) < .45)
            if not k.any():
                raise ValueError(f'no rail returns at {j}')
            values.append(np.median(d[k] - (s[k]-j)*slope))
        print(j, *(f'{v:.3f}' for v in values))
    layout = np.array(json.loads((HERE / '../../src/game/city/nishiJctNose.json').read_text()))
    kerb = np.vstack((layout[::-1, :2], layout[:, [0, 2]]))
    setback = np.r_[layout[::-1, 3], layout[:, 4]]
    # Centre of the visible top face, between the two folds at 81 and 118 mm.
    print('position n median p95 max rms (m)')
    for label, line in [('edge', kerb), ('setback', offset(kerb, setback))]:
        residual = distance(points, offset(line, .0995))
        stats = [*np.percentile(residual, [50, 95, 100]), np.sqrt((residual**2).mean())]
        print(label, len(residual), *(f'{v:.4f}' for v in stats))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('archive', type=Path)
    measure(parser.parse_args().archive)
