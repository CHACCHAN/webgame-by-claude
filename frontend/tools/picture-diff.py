"""How far two builds' pictures of the same places lie apart (`tools/still-pair.cjs`, `STILL=1 SNAPS=<dir> tools/perf-pair.cjs`).

    python3 -I tools/picture-diff.py <dir> …                      a line for each picture
    python3 -I tools/picture-diff.py <dir> --crop <name>@x,y[,width] …    <dir>/crops.png: the place in both, and the difference × 8 on grey

<dir> holds one folder for each build, `1-…` and `2-…`. Compared are the means of 12 × 12 pixels, so that an edge a hair further along does
not count: in steps of 255, over the picture, with its sign, the hundredth that lies furthest apart, and the three places where most.
"""
import glob
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

N = 12
WIDE = 640


def folders(d):
    return sorted(glob.glob(d + '/[0-9]*-*'))[:2]


def lines(d):
    a, b = folders(d)
    print(d.rstrip('/').split('/')[-1])
    for f in sorted(os.listdir(a)):
        if not os.path.exists(f'{b}/{f}'):
            print(f'  {f} only in the first')
            continue
        A, B = (np.asarray(Image.open(f'{x}/{f}').convert('RGB')).astype(float) for x in (a, b))
        h, w = A.shape[0] // N * N, A.shape[1] // N * N
        A, B = (x[:h, :w].reshape(h // N, N, w // N, N, 3).mean((1, 3)) for x in (A, B))
        apart = B - A
        most = np.abs(apart).max(2)
        worst = ' '.join(f'{most.ravel()[i]:.1f}@{i % most.shape[1] * N},{i // most.shape[1] * N}' for i in np.argsort(most.ravel())[::-1][:3])
        print(f'  {f[:-4]:28} mean {np.abs(apart).mean():.3f}  signed {apart.mean():+.3f}  99 % {np.percentile(most, 99):.2f}  over 2: {(most > 2).mean() * 100:.2f} %  most {worst}')


def crops(d, places):
    rows = []
    for place in places:
        name, at = place.split('@')
        x, y, size = ([int(v) for v in at.split(',')] + [200])[:3]
        both = [Image.open(f'{f}/{name}.png').convert('RGB') for f in folders(d)]
        w, h = both[0].size
        tall = size * 9 // 16
        x0, y0 = max(0, min(w - size, x - size // 2)), max(0, min(h - tall, y - tall // 2))
        both = [p.crop((x0, y0, x0 + size, y0 + tall)) for p in both]
        A, B = (np.asarray(p).astype(int) for p in both)
        both.append(Image.fromarray(np.clip(128 + (B - A) * 8, 0, 255).astype('uint8')))
        rows.append((place, [p.resize((WIDE, WIDE * 9 // 16), Image.NEAREST) for p in both]))
    sheet = Image.new('RGB', (3 * WIDE, WIDE * 9 // 16 * len(rows)))
    for j, (place, row) in enumerate(rows):
        for i, p in enumerate(row):
            sheet.paste(p, (i * WIDE, j * WIDE * 9 // 16))
        ImageDraw.Draw(sheet).text((6, j * WIDE * 9 // 16 + 4), place, fill=(255, 255, 0))
    sheet.save(f'{d}/crops.png')
    print(f'{d}/crops.png')


if '--crop' in sys.argv:
    at = sys.argv.index('--crop')
    crops(sys.argv[1], sys.argv[at + 1:])
else:
    for d in sys.argv[1:]:
        lines(d)
