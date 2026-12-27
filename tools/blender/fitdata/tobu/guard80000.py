"""Outer fan guard and transverse bars, 2nd-train 106976 and 106975.

Inspect the private 1320 x 880 originals of 83505. Output estimates and
diagnostics only. The measurements use the aperture centres and an assumed
curved deck, and do not establish the exact plate thickness or slot count.
"""
from pathlib import Path
import argparse
import json

import numpy as np
from PIL import Image

from cameras import estimate
from deck import fit


def near():
    # Assume two cars on a straight. Four corners of each of three doors
    # on the second car and the two facing ends of the AC units.
    marks = np.array([
        (1.385, 2.98, -12.12, 1119, 286), (1.385, 2.98, -13.42, 1146, 245),
        (1.385, 1.13, -12.12, 1118, 604), (1.385, 1.13, -13.42, 1147, 544),
        (1.385, 2.98, -16.94, 1217, 142), (1.385, 2.98, -18.24, 1238, 112),
        (1.385, 1.13, -16.94, 1219, 407), (1.385, 1.13, -18.24, 1239, 366),
        (1.385, 2.98, -21.76, 1292, 48), (1.385, 2.98, -23.06, 1309, 20),
        (1.385, 1.13, -21.76, 1292, 269), (1.385, 1.13, -23.06, 1309, 234),
        (.865, 3.795, -2.61, 617, 585), (.865, 3.61, -2.61, 617, 646),
        (.865, 3.795, -17.39, 1160, 6), (.865, 3.61, -17.39, 1157, 39),
    ])
    return estimate(marks[:, :3], marks[:, 3:], 660, 440, 700, 7100)


def reader(path, camera, station, centre):
    f, rms, eye, rot = camera
    with Image.open(path) as image:
        assert image.size == (1320, 880)
        pixels = np.array(image.convert('L'), dtype=float)

    def project(x, z):
        x, z = np.broadcast_arrays(x, z)
        world = np.stack([x, 4.056-.261*(x/.865)**2, z+station], axis=-1)
        rays = (world-eye) @ rot.T
        return [660, 440]+f*rays[..., :2]/rays[..., 2:]

    delta = centre-project(0., 0.)
    print(path.name, station, 'f', f, 'RMS', round(rms, 2), 'centre offset (px)', delta.round(2))

    def read(x, z):
        u, v = np.moveaxis(project(x*.001, z*.001)+delta, -1, 0)
        return sample(pixels, u, v)

    return read


def tone(label, read, shift=0):
    """Right of the shaft, clear of the crossbars. Compare with the sheet
    immediately outside the guard at the same x. Lighting, response and
    subpixel grids differ: these are appearance checks, not albedo values.
    """
    ratios = []
    xs = np.arange(150, 321, 2)
    for sign in (-1, 1):
        panel = read(xs, sign*np.arange(475, 541, 2)[:, None]+shift)
        grille = read(xs, sign*np.arange(70, 191, 2)[:, None]+shift)
        ratios.append(float(grille.mean()/panel.mean()))
        print(label, sign, 'panel mean', round(float(panel.mean()), 1), 'grille mean',
              round(float(grille.mean()), 1), 'ratio', round(ratios[-1], 3),
              'grille sd', round(float(grille.std()), 1))
    # Look separately under the far ends of the long slots. The other
    # samples above are centred on the impeller. The real camera can
    # see a different part of the inner wall, particularly at grazing
    # angles. Keep both the bilateral and less reflective side figures.
    for name, side in [('right', [1]), ('both', [-1, 1])]:
        xs = np.concatenate([s*np.arange(55, 192, 2) for s in side])
        bars = read(xs, np.arange(310, 381, 2)[:, None]+shift)
        cover = read(xs, np.arange(475, 541, 2)[:, None]+shift)
        print(label, 'outer', name, 'panel', round(float(cover.mean()), 1),
              'grille', round(float(bars.mean()), 1), 'ratio', round(float(bars.mean()/cover.mean()), 3),
              'above panel %', round(float(100*(bars > cover.mean()).mean()), 1))
    return ratios


def game(root, view):
    """Sample corresponding points on the guard in the actual chase views.
    Aim at the surface of the punched sheet. Parts below it show parallax.
    """
    path = root/'80000'
    data = json.loads((path/'edwards-dawn.json').read_text())
    assert data['id'] == 'tobu80000'
    camera = data['cameras'][view]
    assert camera['fov'] == 66
    matrix = np.array(camera['matrix']).reshape(4, 4).T
    with Image.open(path/f'edwards-dawn-{view}.jpg') as image:
        assert image.size == (1920, 1080)
        pixels = np.array(image.convert('L'), dtype=float)

    def read(x, z):
        x, z = np.broadcast_arrays(x*.001, z*.001)
        world = np.stack([x, 4.056-.261*(x/.865)**2, z-1.82, np.ones_like(x)], axis=-1)
        clip = world @ matrix.T
        assert (clip[..., 3] > 0).all()
        uv = clip[..., :2]/clip[..., 3:]*[960, -540]+[959.5, 539.5]
        return sample(pixels, *np.moveaxis(uv, -1, 0))

    return read


def compare_shift(root):
    # Resample both pictures on the same 2 mm grid in the plane of
    # the pierced sheet. Blur by 40 mm (more than two pitches) to
    # isolate broad changes in the pattern. The impeller is below
    # this surface, so this also includes physical parallax.
    metrics = {}
    first = game(root, 'chase')
    moved = game(root, 'offset')
    for name, z0 in [('fan', 55), ('cover', 460)]:
        changes = []
        for side in (-1, 1):
            x = side*np.arange(45, 301, 2)
            for end in (-1, 1):
                z = end*np.arange(z0, z0+(152 if name == 'fan' else 100), 2)[:, None]
                diff = first(x, z)-moved(x, z)
                smooth = np.lib.stride_tricks.sliding_window_view(diff, (20, 20)).mean(axis=(-1, -2))
                changes.append(smooth)
        values = np.array(changes)
        rms = float(values.std())
        p95 = float(np.percentile(np.abs(values-values.mean()), 95))
        metrics[name] = (rms, p95)
        print(root, name, '40 mm, centred RMS and absolute p95', round(rms, 2), round(p95, 2))
    return metrics


def sample(pixels, u, v):
    i, j = u.astype(int), v.astype(int)
    assert 0 <= i.min() and i.max()+1 < pixels.shape[1]
    assert 0 <= j.min() and j.max()+1 < pixels.shape[0]
    du, dv = u-i, v-j
    return ((1-du)*((1-dv)*pixels[j, i]+dv*pixels[j+1, i]) +
            du*((1-dv)*pixels[j, i+1]+dv*pixels[j+1, i+1]))


def spacing(read):
    # Across the shoulder of the fan, clear of the central rib, rim
    # and the reflection on the left. Find the strongest spatial period.
    x = np.arange(160, 350)
    periods = np.arange(10, 27, .02)
    values = []
    for z in (-210, -175, -150, -125, -95, -70, -45):
        p = np.mean([read(x, z+d) for d in range(-10, 11, 2)], axis=0)
        p -= np.linspace(p[:12].mean(), p[-12:].mean(), len(p))
        power = np.abs(np.exp(2j*np.pi*x[None, :]/periods[:, None]) @ p)
        values.append(periods[power.argmax()])
    print('pitch (mm)', np.round(values, 2))

    # Centre offset of the widest vertical stripe, then its width
    # relative to the mean brightness in the adjacent openings.
    xs = np.arange(-50, 460)
    for z in (-180, -140, -100, -60):
        p = np.mean([read(xs, z+d) for d in range(-7, 8)], axis=0)
        mid = np.argmax(p[26:70])+26
        shade = np.mean([p[mid-34:mid-23].mean(), p[mid+23:mid+34].mean()])
        width = (p[mid-22:mid+23]-shade).sum()/(p[mid-2:mid+3].mean()-shade)
        edge = xs[(xs>200) & (p<135)][-1]
        print('z', z, 'bar centre', xs[mid], 'width', round(width, 1), 'outer dark edge', edge)

    # Estimate the total span and phase from the central bar and rim.
    # Score how much brighter the webs are than their two adjacent slots.
    for n in (21, 22, 23, 24):
        pitch = (391+5-11.5)/n
        scores = []
        for mid in (-10, -6, -2):
            edges = 11.5+np.arange(1, n)*pitch-2.5+mid
            x = edges[(edges>134) & (edges<360)]
            z = np.arange(-185, -50, 5)[:, None]
            contrast = read(x, z)-.5*(read(x+pitch/2, z)+read(x-pitch/2, z))
            scores.append(contrast.mean())
        print('columns', n, 'mean contrast at centres -10/-6/-2 mm', np.round(scores, 2))


def steps(read):
    # Follow 23 lanes outwards. Measure the strongest brightness change
    # on the plate edge. The shorter slots end before the outer crossbar.
    ends = []
    z = np.arange(-470, 0)
    for j in range(23):
        x = 11.5+(j+.5)*(391+5-11.5)/23-2.5-6
        p = np.mean([read(x+d, z) for d in (-1., 0., 1.)], axis=0)
        i = np.arange(15, 160) if x <= 265 else np.arange(174, 420)
        contrast = np.mean([p[i-b]-p[i+b] for b in range(6, 15)], axis=0)
        ends.append(-z[i[contrast.argmax()]])
    print('tips along z (mm)', np.array(ends))


def crossbars(read, shift=0):
    # Use intervals broad enough to include inner and outer alternatives.
    for x in (60, 96, 120, 152, 180):
        z = np.arange(-520, 481)
        p = np.mean([read(x+d, z) for d in range(-14, 15, 2)], axis=0)
        peaks = []
        for lo, hi in [(-330, -180), (-50, 50), (180, 330)]:
            a, b = lo+520+shift, hi+520+shift
            peaks.append(z[a+np.argmax(p[a:b])])
        print('x', x, 'bar offsets (mm)', np.array(peaks), 'spacing', np.diff(peaks))


def comparison(out, results):
    """Matched medium-quality previews. No reference pixels on this sheet."""
    from overview import accent, labels, muted
    from seams import matched_poses

    page = Image.new('RGB', (1960, 1650), '#101820')
    label = labels(page)
    label(48, 35, '東武 80000系　 /　通風部に出る縞', 43, bold=True)
    label(1074, 47, 'エドワーズ　夜明け　 /　WebGL 2　中画質　 /　4倍', 27, muted)
    label(48, 116, '追走', 30, bold=True)
    label(996, 116, '視点を左へ 35 mm 移動', 30, bold=True)
    stages = ['試作　網と横桟', '試作　長穴と明るい羽根', '改修案　縦桟と切り口を調整']
    for i, ((root, ratios, (rms, p95)), title) in enumerate(zip(results, stages)):
        y = 180+i*425
        label(48, y, title, 29, accent if i == 2 else muted, True)
        label(688, y, f'天板との比　手前 {ratios[0]:.3f}　奥 {ratios[1]:.3f}', 26)
        label(1300, y, f'差の RMS {rms:5.2f}　95百分位 {p95:5.2f}', 26)
        data = json.loads((root/'80000'/'edwards-dawn.json').read_text())
        assert data['settings']['quality'] == 'medium'
        assert data['cameras']['chase']['backend'] == data['cameras']['offset']['backend'] == 'WebGLBackend'
        for j, view in enumerate(('chase', 'offset')):
            matched_poses(results[0][0], root, '80000', view)
            # At the guard centre the move is four pixels to the right.
            with Image.open(root/'80000'/f'edwards-dawn-{view}.jpg') as im:
                box = (846+4*j, 586, 1074+4*j, 668)
                crop = im.crop(box).resize((912, 328), Image.Resampling.NEAREST)
            page.paste(crop, (48+j*948, y+49))
    label(48, 1460, '実車写真3か所で、通風部と天板の明るさの比は手前 0.61〜0.65、奥 0.73〜0.83。試作と改修案は左の追走画像で比較。', 26)
    label(48, 1518, '左右の画面の同じ場所を板の上に投影し、輝度差を 40 mm 角で平均。全体の平均差を引き、二乗平均平方根と絶対差の95百分位を表示。', 24, muted)
    label(48, 1570, '1920 × 1080・上下画角 66°。右の切り出しを 4 画素右にずらして表示。視差、影、粒状感、JPEG 圧縮の影響を含みます。', 24, muted)
    page.save(out)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--game', type=Path, nargs='+', help='compare 1920 x 1080 inspection images')
    parser.add_argument('--sheet', type=Path, help='compare three --game directories at the same zoom')
    args = parser.parse_args()
    if args.sheet and len(args.game or []) != 3:
        parser.error('--sheet needs --game WIRE PUNCHED FINAL')
    root = args.root
    image = reader(root/'80000-106976.jpg', near(), -1.82, (315., 565.))
    spacing(image)
    steps(image)
    crossbars(image)
    other = fit(estimate)
    first = reader(root/'80000-106975.jpg', other, 1.82, (770., 245.5))
    second = reader(root/'80000-106975.jpg', other, -1.82, (883., 150.))
    crossbars(first, -65)
    crossbars(second)
    tone('106976', image)
    tone('106975 near', first, -65)
    tone('106975 far', second)
    results = []
    for path in args.game or []:
        ratios = {}
        for view in ('chase', 'offset', 'detail'):
            ratios[view] = tone(str(path)+' '+view, game(path, view))
        results.append((path, ratios['chase'], compare_shift(path)['fan']))
    if args.sheet:
        comparison(args.sheet, results)
