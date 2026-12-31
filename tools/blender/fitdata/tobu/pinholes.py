"""Isolated dark pixels on otherwise uninterrupted portions of the hoods.

Use the 1920 x 1080 shots in README.md, including the original JPEG
encoding on Edwards. A count is specific to a viewpoint, backend and light.
It is a comparison of pictures, not proof of holes in the underlying surface.
"""
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def spots(path, corners, quiet=False):
    with Image.open(path) as frame:
        assert frame.size == (1920, 1080)
        mask = Image.new('1', frame.size)
        ImageDraw.Draw(mask).polygon(corners, fill=1)
        y, x = np.nonzero(mask)
        a = np.array(frame.convert('L'), dtype=np.int16)
    # Compare to all four neighbours. Exclude lines and edges by also
    # requiring the centre to be darker than the darkest neighbour.
    adj = np.array([a[y+u, x+v] for u, v in [(1, 0), (-1, 0), (0, 1), (0, -1)]])
    diff = adj-a[y, x]
    dark = (diff.min(axis=0) > 12) & (diff.mean(axis=0) > 52)
    if not quiet:
        print(path.name, 'pixels', x.size, 'isolated dark', dark.sum())
    return np.c_[x[dark]+.5, y[dark]+.5]


def lid(points):
    # Project each column boundary (mm) onto the 66 degree vertical field
    # of view of the "detail" probe. Assume zero roll on the runway.
    eye = np.array([3.5, 5.9, 4.6])
    fwd = [0, 3.7, 0]-eye
    fwd /= np.linalg.norm(fwd)
    right = np.cross(fwd, [0, 1, 0])
    right /= np.linalg.norm(right)
    camera = np.array([right, np.cross(right, fwd), fwd])
    f = 540/np.tan(np.radians(33))

    def project(x, z):
        i = x*12/.865
        a = int(i)
        y = 4.056-.261*(a*a+(i-a)*(2*a+1))/144
        u, v, d = camera @ ([x, y, z]-eye)
        return np.array([960+f*u/d, 540-f*v/d])

    cols = [464+i*41+d for i in range(6) for d in (0, 25)]
    distances = []
    for mm in cols:
        a, b = project(mm/1000, 1), project(mm/1000, -1)
        normal = np.array([b[1]-a[1], a[0]-b[0]])
        distances.append(abs((points-a) @ normal)/np.linalg.norm(normal))
    best = np.min(distances, axis=0)
    print('80000 within 0.5 px of the twelve projected edges', (best < .5).sum())


STILL = [(912, 554), (953, 585), (1111, 502), (1075, 479)]
ROLLING = {
    50000: [(821, 684), (1100, 684), (1118, 816), (802, 816)],
    80000: [(821, 662), (1099, 662), (1119, 795), (801, 795)],
}


def comparison(old, new):
    """Compare the same frame number and sampled pixels in both builds.
    Pick the frame with the largest count in the first run. Also print
    the sum over all ten frames, independent of this choice.
    """
    page = Image.new('RGB', (2120, 1860), '#101820')
    draw = ImageDraw.Draw(page)
    white, muted, accent = '#f4f6f7', '#b0c3d1', '#72ddd1'

    def label(x, y, msg, size, colour=white):
        weight = 'Bold' if size > 26 else 'Medium'
        font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-'+weight+'.ttc', size)
        assert x + font.getlength(msg) < page.width, msg
        draw.text((x, y), msg, fill=colour, font=font, anchor='lt')

    label(48, 34, '東武 50000系・80000系　 /　点検蓋の暗点', 42)
    from overview import backend
    renderer = backend(root/path for root in (old, new)
                       for path in ['game-final/80000/edwards-dawn.json',
                                    *(f'motion/tobu{n}.json' for n in ROLLING)])
    label(1220, 49, f'1920 × 1080　 /　{renderer}　中画質　 /　夜明け', 26, muted)
    examples = [
        ('80000系　エドワーズの近接', ['game-final/80000/edwards-dawn-detail.jpg'], STILL, 4),
        *[(f'{n}系　霧降湖の走行', [f'motion/tobu{n}-{i}.png' for i in range(10)], mask, 3)
          for n, mask in ROLLING.items()],
    ]
    for row, (title, files, corners, scale) in enumerate(examples):
        counts = [[len(spots(folder/f, corners, quiet=True)) for f in files] for folder in (old, new)]
        k = int(np.argmax(counts[0]))
        print(files[k], counts[0], '->', counts[1])
        cx, cy = (np.min(corners, axis=0)+np.max(corners, axis=0))//2
        width, height = 996//scale, 444//scale
        left, top = cx-width//2, cy-height//2
        mask = Image.new('1', (width, height))
        polygon = [(x-left, y-top) for x, y in corners]
        assert all(0 <= x < width and 0 <= y < height for x, y in polygon)
        ImageDraw.Draw(mask).polygon(polygon, fill=1)
        y = 116+row*542
        note = f'　 /　{k+1} 枚目' if len(files) > 1 else ''
        label(48, y, f'{title}　 /　{scale} 倍{note}', 26)
        for i, (folder, name, colour) in enumerate([(old, '初稿', muted), (new, '修正後', accent)]):
            x = 48+1028*i
            with Image.open(folder/files[k]) as frame:
                crop = frame.crop((left, top, left+width, top+height)).convert('RGB')
            # Outside the measurement area leave only a dim margin for context.
            crop = Image.composite(crop, crop.point(lambda t: t//3), mask)
            page.paste(crop.resize((996, 444), Image.Resampling.NEAREST), (x, y+72))
            total = f'　 /　10 枚合計 {sum(counts[i])} 点' if len(files) > 1 else ''
            label(x, y+34, f'{name}　{counts[i][k]} 点{total}', 28, colour)
    label(48, 1750, '測定領域の外を暗く表示。走行は初稿で暗点が最も多いコマを選び、修正後の同じコマと比較。各組で倍率は同じです。', 24, muted)
    label(48, 1803, '上下左右の最も暗い画素より 12 超、平均より 52 超暗い画素を計数（輝度 0 〜 255）。', 24, muted)
    page.save(new/'pinholes.png')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--game', type=Path, help='Edwards shots, folder containing 80000/')
    parser.add_argument('--motion', type=Path, help='Kirifuri shots, folder for tobu50000 and tobu80000')
    parser.add_argument('--compare', nargs=2, type=Path, metavar=('OLD', 'NEW'),
                        help='two roots containing game-final/ and motion/; write NEW/pinholes.png')
    opt = parser.parse_args()
    if opt.compare:
        comparison(*opt.compare)
    if opt.game:
        # |x| 0.39..0.71 m, longitudinal station ±1 m. No bolt or seam here.
        lid(spots(opt.game/'80000'/'edwards-dawn-detail.jpg', STILL))
    if opt.motion:
        for car, mask in ROLLING.items():
            for i in range(10):
                spots(opt.motion/f'tobu{car}-{i}.png', mask)
    if not (opt.game or opt.motion or opt.compare):
        parser.error('specify --motion, --game or --compare')
