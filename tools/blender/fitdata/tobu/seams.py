"""Look for broken transverse lid seams in the 1920 x 1080 game stills.
The sample band is +/- 2 pixels around the upper surface. Reference the
brighter of two adjacent clear bands: the slotted panel can enter one
side, as can the second seam of the 90000. JPEG, grain, swatches, slopes
and shadows all affect this test. This measures visibility, not accuracy.
Run in models: OPENBLAS_NUM_THREADS=1 python3 -B seams.py ROOT/game-final ...
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image


# Half width, naked arch crown, shoulder fall, transverse joints in the
# leading car frame. On 30000 compare the middle and the nearest of three.
LIDS = {
    '30000': (.83, 4.039, .158, (.14, -5.105)),
    '50000': (.90, 4.041, .166, (-1.23, .75)),
    '80000': (.865, 4.056, .261, (-1.10, 1.10)),
    '90000': (.94, 4.0993, .238, (-1.095, -.865)),
}
# All transverse joints in the cab frame, ordered from rear to front.
JOINTS = {
    '30000': (-6.272, -5.105, -3.628, -1.027, .14, 1.617, 3.623, 5.10, 6.267),
    '50000': (-2.685, -1.23, .75, 2.205),
    '80000': (-2.435, -1.10, 1.10, 2.435),
    '90000': (-3.185, -1.095, -.865, 1.225),
}
NARROW = (-1.055, -.905)
CAMERAS = {
    'chase': ([0., 7.5, -8.1], [0., 3.68, 1.]),
    'offset': ([.035, 7.5, -8.1], [.035, 3.68, 1.]),
    'detail': ([3.5, 5.9, 4.6], [0., 3.70, 0.]),
}


def project(series, z, view, cameras=None):
    """Reproject the 12 chords per half cover as in barrel(). For
    early stills without saved poses, assume 66 degrees and zero roll.
    """
    w, h, drop, _ = LIDS[series]
    eye, at = CAMERAS[view]
    # Stay between the fasteners at the sides.
    x = np.linspace(-.34, .34, 401)
    k = np.abs(x)*12/w
    i = k.astype(int)
    y = h+.004-drop*(i*i+(k-i)*(2*i+1))/144
    if cameras is not None:
        matrix = np.array(cameras[view]['matrix']).reshape(4, 4).T
        u, v, _, w = matrix @ np.vstack((x, y, np.full_like(x,z), np.ones_like(x)))
        assert (w > 0).all()
        return np.array([960*(1+u/w), 540*(1-v/w)])
    eye = np.array(eye)
    d = at-eye
    d /= np.linalg.norm(d)
    a = np.cross(d, [0, 1, 0])
    a /= np.linalg.norm(a)
    camera = np.array([a, np.cross(a, d), d])
    u, v, depth = (np.stack((x, y, np.full_like(x, z)), 1)-eye).dot(camera.T).T
    f = 540/np.tan(np.radians(33))
    return np.array([960+f*u/depth, 540-f*v/depth])


def contrast(image, series, z, view, cameras):
    u, v = project(series, z, view, cameras)
    order = np.argsort(u)
    u, v = u[order], v[order]
    columns = np.arange(int(np.ceil(u[0])), int(u[-1]))
    y = np.interp(columns+.5, u, v).astype(int)
    assert y.min() >= 5 and y.max() < image.shape[0]-5
    values = image[y[:, None]+np.arange(-5, 6), columns[:, None]]
    light = np.maximum(values[:, :3].mean(1), values[:, -3:].mean(1))
    return light-values[:, 3:8].min(1)


def summary(diff):
    visible = diff > 15
    marked = np.flatnonzero(np.r_[True, visible, True])
    return round(100*visible.mean()), np.diff(marked).max()-1


def matched_poses(old, new, series, view):
    pair = []
    for path in (old, new):
        data = json.loads((path/series/'edwards-dawn.json').read_text())
        assert data['id'] == 'tobu'+series and data['cameras'][view]['fov'] == 66
        pair.append(data['cameras'])
    np.testing.assert_allclose(pair[0][view]['matrix'], pair[1][view]['matrix'], atol=1e-6, rtol=0)
    return pair


def comparison(old, new, output, vertical=None):
    """The same unfiltered crops at the same zoom. In the 90000 views
    measure both seams at their original and revised locations. Require
    a matched, locked lens on both sets. Use measure() for legacy views.
    """
    from overview import accent, labels, muted, still_backend

    page = Image.new('RGB', (2120, 3350 if vertical else 2140), '#101820')
    label = labels(page)
    label(48, 34, '東武4系列　 /　点検蓋の継ぎ目', 43, bold=True)
    renderer = still_backend([old, new, vertical] if vertical else [old, new], LIDS)
    label(1200, 46, f'エドワーズ　夜明け　 /　{renderer}　中画質　 /　4倍', 27, muted)
    for i, series in enumerate(LIDS):
        near = series in ('50000', '80000')
        view = 'detail' if near else 'chase'
        y = 132+i*464
        title = '斜め上　奥の継ぎ目' if near else (
            '追走　中央の装置' if series == '30000' else '追走　2本の間隔を15 cmから23 cmに変更')
        label(48, y, series+'系　 /　'+title, 28, bold=True)
        joints = LIDS[series][-1] if series == '90000' else LIDS[series][-1][:1]
        pair = matched_poses(old, new, series, view)
        projected = [project(series, z, view, pair[1]) for z in joints]
        u, v = np.mean(projected, axis=(0, 2)).round().astype(int)
        box = (u-124, v-43, u+124, v+43)
        for j, (path, name, colour) in enumerate([(old, '折返しを付ける前', muted), (new, '折返しを付けた後', accent)]):
            xs = NARROW if not j and series == '90000' else joints
            x = 48+j*1028
            with Image.open(path/series/f'edwards-dawn-{view}.jpg') as source:
                assert source.size == (1920, 1080)
                image = np.asarray(source.convert('L'), dtype=np.float32)
                crop = source.crop(box).resize((992, 344), Image.Resampling.NEAREST)
                page.paste(crop, (x, y+87))
            stats = [summary(contrast(image, series, z, view, pair[j])) for z in xs]
            text = '　・　'.join(f'{pct}%　最長 {gap} px' for pct, gap in stats)
            label(x, y+44, name+'　 /　'+text, 26, colour)
    label(48, 2000, '1920 × 1080 の画面で、各継ぎ目の中央 68 cm に沿って明暗差が15を超える列の割合と、15以下の区間が最長何画素続くかを比較。', 25, muted)
    label(48, 2056, '上下画角66°に固定し、撮影時の行列で投影。画像は同じ範囲を4倍に拡大。照り返しや粒状感、JPEGの影響も含みます。', 25, muted)
    if vertical:
        label(48, 2160, '手前の点検蓋　 /　継ぎ目の下に並ぶ点', 39, bold=True)
        label(1540, 2171, '追走　 /　同じ視点と倍率', 27, muted)
        for i, (series, z) in enumerate(RETURNS.items()):
            pair = matched_poses(vertical, new, series, 'chase')
            u, v = project(series, z, 'chase', pair[1]).mean(axis=1).round().astype(int)
            y = 2256+i*247
            box = (u-124, v-21, u+124, v+21)
            for j, (path, name, colour) in enumerate([(vertical, '垂直な縁', muted), (new, '傾斜を付けた縁', accent)]):
                x = 48+j*1028
                with Image.open(path/series/'edwards-dawn-chase.jpg') as source:
                    assert source.size == (1920, 1080)
                    image = np.asarray(source.convert('L'), dtype=np.float32)
                    crop = source.crop(box).resize((992, 168), Image.Resampling.NEAREST)
                    page.paste(crop, (x, y+47))
                dips = return_dips(image, series, 'chase', pair[j])
                label(x, y, f'{series}系　 /　{name}　 /　暗い点　{int((dips > 15).sum())} 列（全 {dips.size} 列）',
                      26, colour)
        label(48, 3248, '中央 68 cm で、継ぎ目の 2〜6 px 下に上下両隣より15階調を超えて暗い点がある列の数です。', 26, muted)
        label(48, 3292, '30000系の改修案は、中央の留め具の縁も測定範囲に入ります。', 26, muted)
    page.save(output)


# On the nearest transverse joint in chase, the vertical return on the
# camera side can darken an isolated row by tens of grey levels. Look
# 2..6 rows below the crease on both chase paths. This area also
# includes the centre fastener on the 30000.
# Mark only local dips below BOTH neighbours, not a dark slope.
RETURNS = {name: zs[1 if name == '30000' else 0] for name, zs in JOINTS.items()}


def return_dips(image, series, view, cameras):
    u, v = project(series, RETURNS[series], view, cameras)
    order = np.argsort(u)
    u, v = u[order], v[order]
    cols = np.arange(int(np.ceil(u[0])), int(u[-1]))
    y = np.interp(cols+.5, u, v).astype(int)
    assert y.min() >= 0 and y.max()+7 < image.shape[0]
    bands = image[y[:, None]+np.arange(1, 8), cols[:, None]]
    contrast = np.minimum(bands[:, :-2], bands[:, 2:])-bands[:, 1:-1]
    return np.maximum(0, contrast.max(1))


def check_returns(path):
    print(path, 'series view Z columns dips>15 P95 max')
    for series, z in RETURNS.items():
        data = json.loads((path/series/'edwards-dawn.json').read_text())
        assert data['id'] == 'tobu'+series
        for view in ('chase', 'offset'):
            assert data['cameras'][view]['fov'] == 66
            with Image.open(path/series/f'edwards-dawn-{view}.jpg') as source:
                assert source.size == (1920, 1080)
                image = np.asarray(source.convert('L'), dtype=np.float32)
            dips = return_dips(image, series, view, data['cameras'])
            print(series, view, z, dips.size, int((dips > 15).sum()),
                  round(float(np.percentile(dips, 95)), 1), int(dips.max()))


def measure(path, narrow=False, nominal=False, all_joints=False):
    print(path, 'series view Z columns visible(%) longest_gap(px) median std')
    for series, (_, _, _, joints) in LIDS.items():
        poses = path/series/'edwards-dawn.json'
        cameras = None
        if not nominal and poses.exists():
            data = json.loads(poses.read_text())
            assert data['id'] == 'tobu'+series
            cameras = data['cameras']
        if all_joints:
            joints = JOINTS[series]
        if narrow and series == '90000':
            joints = (joints[0], *NARROW, joints[-1]) if all_joints else NARROW
        for view in CAMERAS:
            if cameras is not None:
                diff = [project(series, z, view, cameras)-project(series, z, view) for z in joints]
                error = np.linalg.norm(diff, axis=1).max()
                print('projection', series, view, 'vs nominal max px', round(error, 3))
            with Image.open(path/series/f'edwards-dawn-{view}.jpg') as source:
                assert source.size == (1920, 1080)
                image = np.asarray(source.convert('L'), dtype=np.float32)
            for z in joints:
                if all_joints:
                    u, v = project(series, z, view, cameras)
                    if u.min() < 0 or u.max() >= 1920 or v.min() < 5 or v.max() >= 1075:
                        print(series, view, z, 'out of frame')
                        continue
                diff = contrast(image, series, z, view, cameras)
                share, longest = summary(diff)
                print(series, view, z, diff.size, share, longest,
                      round(float(np.median(diff)), 1), round(float(diff.std()), 1))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', nargs='+', type=Path)
    parser.add_argument('--narrow', action='store_true', help='90000 before 230 mm spacing (69b04e39)')
    parser.add_argument('--nominal', action='store_true', help='assume 66 degrees and zero roll')
    parser.add_argument('--returns', action='store_true', help='check the camera-side return of each fold')
    parser.add_argument('--compare', type=Path, help='save a sheet for two paths, 69b04e39 then current')
    parser.add_argument('--all-joints', action='store_true', help='include the more distant transverse joints')
    parser.add_argument('--vertical', type=Path, help='include the same view with vertical folds (5c681bd0)')
    args = parser.parse_args()
    if args.all_joints and (args.compare or args.returns):
        parser.error('--all-joints applies to the seam measurements')
    if args.vertical and not args.compare:
        parser.error('--vertical needs --compare')
    if args.compare:
        if len(args.path) != 2 or args.returns or args.narrow or args.nominal:
            parser.error('use --compare OUTPUT.png OLD_DIR NEW_DIR')
        comparison(*args.path, args.compare, args.vertical)
    elif args.returns:
        if args.narrow or args.nominal:
            parser.error('use --returns with recorded 66 degree poses')
        for path in args.path:
            check_returns(path)
    else:
        for path in args.path:
            measure(path, args.narrow, args.nominal, args.all_joints)
