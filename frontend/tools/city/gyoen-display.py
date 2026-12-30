"""Measure the signs on both approaches to the east end of the Gyoen tunnel.

With tokyo_cloud.py beside this file, in frontend in models:
    python3 -I tools/city/gyoen-display.py /path/to/09LD1753.zip

Tokyo Metropolitan Government. 東京都デジタルツイン実現プロジェクト 区部点群データ 2024
https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024 (CC BY 4.0).
Derived positions, extents and regression only. No point files are bundled.
"""
import argparse
from pathlib import Path
import runpy

import numpy as np


def band(values, lo, hi):
    return (values >= lo) & (values < hi)


def measure(archive):
    cloud = runpy.run_path(str(Path(__file__).with_name('tokyo_cloud.py')))
    assert archive.stem == cloud['tile'](475, 1394)
    data = cloud['read'](archive, [420, 568, 1340, 1427, 25, 53])
    x, z, y, intensity = data[:, :4].T

    def span(label, a, b, slope, zlo, zhi, lo, hi):
        # Start in a broad strip from the plan view. Trim tails from
        # panels and the trees close to the north end of the arm.
        area = band(z, zlo, zhi) & band(y, lo, hi)
        clip = area & (abs(x - a - slope * (z - b)) < .7)
        line = clip
        for _ in range(4):
            slope, a = np.polyfit(z[line] - b, x[line], 1)
            line = clip & (abs(x - a - slope * (z - b)) < .32)
        residual = abs(x - a - slope * (z - b))
        print(label, line.sum(), 'x z y slope', *np.round([a, b, np.median(y[line]), slope], 3),
              'absolute residual', np.percentile(residual[line], [50, 90, 95]).round(3))
        return slope, a

    def feature(label, mask, values):
        points = np.column_stack([field[mask] for field in values])
        print(label, len(points), np.percentile(points, [5, 50, 95], axis=0).round(3).tolist())

    s, a = span('guide', 475.3, 1394, .25, 1386, 1403.1, 39.13, 39.38)
    span('detector', 481.3, 1394, .3, 1385.3, 1401.2, 38.52, 39.02)
    # Coordinate along the first beam, from z=1394 m to the south.
    # The panels are on the west face, negative v. Slots give their
    # approximate widths. The lower squares have very few returns.
    length = np.hypot(1, s)
    u = ((x - a) * s + z - 1394) / length
    v = (x - a - s * (z - 1394)) / length
    for j, centre in enumerate([-3.3, 1.9, 6.62]):
        sel = band(u, centre - 2.2, centre + 2.2) & band(v, -1, .15) & band(y, 39.47, 40.36)
        feature(f'plate {j}', sel, [u, v, y])
    for j, centre in enumerate([-3.42, -.05, 3.37, 6.65]):
        sel = band(u, centre - .72, centre + .72) & band(v, -1, .18) & band(y, 37.82, 38.78)
        feature(f'arrow {j}', sel, [u, v, y])

    body = band(x, 474.35, 477.3) & band(z, 1409, 1413.7) & band(y, 38.6, 40.6)
    feature('display x z y intensity', body, [x, z, y, intensity])
    for h in [38.6, 39.1, 39.6, 40]:
        feature('level ' + str(h), body & band(y, h, h + .4), [x, z, y])

    # Uprights leave sparse vertical returns. A nearby tree or metal
    # clamp can also contribute; use these only as a check on position.
    for a, b in [(477.58, 1402.75), (478.10, 1402.50), (482.20, 1401.75), (475.86, 1413.14)]:
        post = (abs(x - a) < .65) & (abs(z - b) < .65) & band(y, 34.5, 37.8)
        feature(f'post {a} {b}', post, [x, z, y])

    # Half-metre sections from the driving lane to the service lane,
    # across the strip under the westbound message board.
    for a in np.arange(472, 481, .5):
        b = 1413.12 - (a - 475.8) * .24
        clip = (abs(x - a) < .25) & band(y, 32.8, 37.4)
        profile = []
        for j in range(-5, 5):
            points = y[clip & band(z, b + j * .25, b + (j + 1) * .25)]
            profile.append(round(np.percentile(points, 75), 2) if len(points) else '-')
        print('bank x z', a, round(b, 2), 'z-1.25 to z+1.25 in 25 cm steps', *profile)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    measure(parser.parse_args().archive)
