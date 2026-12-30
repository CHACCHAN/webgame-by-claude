"""Measure a local section on Tokyo's 2024 ward point cloud (CC BY 4.0).

Source: 東京都デジタルツイン実現プロジェクト 区部点群データ, LAS.
https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024
https://creativecommons.org/licenses/by/4.0/
Keep the archives with the private references. No network or city pack writes.
In models, from frontend:
  python3 -I tools/city/tokyo_cloud.py --tile -1983.9 1949.2
  python3 -I tools/city/tokyo_cloud.py /path/to/09LD1677.zip \
    -1989 1949 -1979 1949 --min-y 56 --max-y 58 --half-width 2 --step .25

Results are summaries of returns, not a surface fit. Narrow the height range
to the deck concerned. Vehicles, walls and several decks can overlap in plan.
Class 2 alone (ground) would exclude the elevated carriageway.
"""
import argparse
import math
import struct
from pathlib import Path
from zipfile import ZipFile

import numpy as np

# tools/city/geo.ts: project(35.7, 139.71), EPSG:6677, east then north.
E0, N0 = -11161.038998749056, -33276.52852010308
COLUMNS = ('x', 'z', 'y', 'intensity', 'classification', 'r', 'g', 'b')


def tile(x, z):
    """The 400 m × 300 m sheet in the 09LD block containing a game point."""
    col, row = math.floor((x + E0 + 40000) / 400), math.floor((z - N0 - 30000) / 300)
    if not (0 <= col < 100 and 0 <= row < 100):
        raise ValueError("outside 09LD")
    return f'09LD{row // 10}{col // 10}{row % 10}{col % 10}'


def read(archive, bounds):
    """Return columns COLUMNS in x0,x1,z0,z1,y0,y1 (metres), RGB as in LAS."""
    lo, hi = np.asarray(bounds, dtype=float).reshape(3, 2).T
    if not np.all(lo < hi):
        raise ValueError("empty or inverted bounds")
    result = []
    with ZipFile(archive) as pack, pack.open(Path(archive).stem + '.las') as src:
        header = src.read(227)
        if len(header) < 227 or header[:4] != b'LASF' or header[104] != 3:
            raise ValueError('expected uncompressed LAS point format 3')
        offset, = struct.unpack_from('<I', header, 96)
        stride, count = struct.unpack_from('<HI', header, 105)
        if stride < 34 or offset < len(header) or not count:
            raise ValueError('invalid record size, point offset or count')
        sx, sy, sz, dx, dy, dz = struct.unpack_from('<6d', header, 131)
        src.seek(offset)
        dtype = np.dtype(dict(names=['xyz', 'i', 'c', 'rgb'],
                              formats=[('<i4', 3), '<u2', 'u1', ('<u2', 3)],
                              offsets=[0, 12, 15, 28], itemsize=stride))
        # Filter before accumulating. A single file can hold millions of points.
        chunk = (8 << 20) // stride
        for start in range(0, count, chunk):
            n = min(count - start, chunk)
            data = np.frombuffer(src.read(n * stride), dtype, count=n)
            xyz = data['xyz'] * [sx, -sy, sz] + [dx - E0, N0 - dy, dz]
            keep = ((xyz >= lo) & (xyz <= hi)).all(axis=1)
            if keep.any():
                result.append(np.column_stack((xyz[keep], data['i'][keep],
                                               data['c'][keep] & 31, data['rgb'][keep])))
    return np.vstack(result) if result else np.empty((0, len(COLUMNS)))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--tile', nargs=2, type=float, metavar=('X', 'Z'))
    parser.add_argument('archive', type=Path, nargs='?')
    parser.add_argument('line', nargs='*', type=float, metavar='metres')
    parser.add_argument('--min-y', type=float, default=-np.inf)
    parser.add_argument('--max-y', type=float, default=np.inf)
    parser.add_argument('--step', type=float, default=.5)
    parser.add_argument('--half-width', type=float, default=.5)
    args = parser.parse_args()
    if args.tile is not None:
        print(tile(*args.tile))
        return
    if not args.archive or len(args.line) != 4:
        parser.error('supply --tile X Z or the ZIP path and X0 Z0 X1 Z1')
    a, b = np.reshape(args.line, (2, 2))
    d = b - a
    length = np.linalg.norm(d)
    width = args.half_width
    if not (length > 0 and args.step > 0 and width > 0 and args.min_y < args.max_y):
        parser.error('check line, step, width and height range')
    bounds = [min(a[0], b[0]) - width, max(a[0], b[0]) + width,
              min(a[1], b[1]) - width, max(a[1], b[1]) + width, args.min_y, args.max_y]
    points = read(args.archive, bounds)
    along, across = ((points[:, :2] - a) @ np.array([d, [-d[1], d[0]]]).T / length).T
    on = np.abs(across) <= width
    print('s_from s_to count y10 y50 y90 intensity50 r50 g50 b50')
    for k in range(math.ceil(length / args.step)):
        start, end = k * args.step, min(length, (k + 1) * args.step)
        block = points[on & (along >= start) & (along < end)]
        values = []
        if len(block):
            values = [*np.percentile(block[:, 2], [10, 50, 90]), *np.median(block[:, [3, 5, 6, 7]], axis=0)]
        print(f'{start:.3f} {end:.3f} {len(block)}', *(f'{x:.3f}' for x in values))


if __name__ == '__main__':
    main()
