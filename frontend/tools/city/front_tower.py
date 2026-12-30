"""Shinjuku Front Tower, Kita-Shinjuku 1-2. Measurements only.
東京都デジタルツイン実現プロジェクト 区部点群データ 2024
https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024 (CC BY 4.0)
https://office.mec.co.jp/search/detail/0136A4/ (exterior and standard floor)
Run from frontend in models:
  python3 -I tools/city/front_tower.py /path/to/09LD1627.zip
"""
import argparse
import runpy
from pathlib import Path

import numpy as np


# The first survey axis follows the ground footprint. Its sides are
# not quite parallel. Fit the office grid independently of those sides.
def office(x, z, y):
    u, v = np.array([42.79, 15.42]) / np.hypot(42.79, 15.42)
    a = (x + 1899.15) * u + (z - 460.97) * v
    b = (z - 460.97) * u - (x + 1899.15) * v
    storeys = (y > 47) & (y < 177)
    slopes = []
    for side, along, out, start, end, offset, sign in [
        ('south', a, b, 1, 44.5, 0, 1), ('east', -b, a, 1, 50, 45.75, 1),
        ('north', a, -b, 2, 45, 52.4, -1), ('west', -b, -a, 1, 14, -.15, -1),
    ]:
        wall = storeys & (along > start) & (along < end) & (abs(out - offset) < 2)
        slope, intercept = np.polyfit(along[wall], out[wall], 1)
        print(side, wall.sum(), 'slope/intercept', round(slope, 5), round(intercept, 3))
        slopes.append(sign * slope)
    print('mean slope', round(np.mean(slopes), 5))
    # Adopt the common angle and the SW intersection to centimetre
    # precision. Relative positive coordinates face east and south.
    a = .0112
    x0, z0 = -1899.15 + .38*u + .29*v, 460.97 + .38*v - .29*u
    u, v = np.array([u - a*v, v + a*u]) / np.hypot(1, a)
    print('origin and direction', round(x0, 4), round(z0, 4), round(u, 8), round(v, 8))
    return (x - x0) * u + (z - z0) * v, (z - z0) * u - (x - x0) * v


def floor_edges(heights):
    # The slab lips give more returns than the smaller transoms 2.5 m
    # above them. Keep the stronger peak in a 3.2 m neighbourhood.
    counts, edges = np.histogram(heights, np.arange(44, 178, .02))
    smooth = np.convolve(counts, np.ones(13), mode='same')
    peaks = []
    for i in smooth.argsort()[::-1]:
        if smooth[i] < 45:
            break
        level = (edges[i] + edges[i+1]) / 2
        if all(abs(level - previous) > 3.2 for previous in peaks):
            peaks.append(np.median(heights[abs(heights - level) < .14]))
    if len(peaks) != 31:
        raise ValueError(f'Expected 31 levels, found {len(peaks)}')
    return np.sort(peaks)


def survey(points):
    x, z, y, _, cls, *_ = points.T
    s, d = office(x, z, y)
    for side, a, h, end in [
        ('south', s, d, 45.2), ('east', -d, s - 45.2, 52.4), ('north', s, -d - 52.4, 45.2),
    ]:
        plane = (h > -.60) & (h < .35) & (a > .7) & (a < end - .7)
        upper = plane & (y > 47) & (y < 176)
        # Centrelines of the columns are 7.2 m apart. The exterior
        # shows a second strip halfway. Test both against the glass.
        offset = abs(np.mod(a - 1 + 3.6, 7.2) - 3.6)
        strips = [offset < .45, offset > 3.15, (offset > 1) & (offset < 2.6)]
        depth = [np.median(h[upper & mask]) for mask in strips]
        print(side, 'outward at post, intermediate strip and glazing', np.round(depth, 3))
        lengths = floor_edges(y[plane])
        print('levels', lengths.round(3))
        print('pitches', np.round([np.median(np.diff(lengths[1:24])),
                                    np.median(np.diff(lengths[24:30]))], 3))
        rim = plane & (y > 188.95) & (y < 189.45)
        print('roof', rim.sum(), np.round(np.quantile(y[rim], [.1, .5, .9]), 3))
    # Isolate the podium walls above the colonnade. The first and
    # last percentiles avoid point outliers at the ends of the returns.
    for side, along, out, lo, hi in [
        ('east', -d, s-45.2, 11, 77), ('west', -d, -s, 37, 77),
        ('north', s, -d-76.45, 0, 46),
    ]:
        limit = (along > lo) & (along < hi) & (out > -.3) & (out < .45)
        face = limit & (y > 32) & (y < 43.7)
        edge = limit & (y > 30.95) & (y < 31.85)
        print('podium', side, face.sum(), 'offset', round(np.median(out[face]), 3),
              'span', np.round(np.quantile(along[face], [.01, .99]), 2),
              'ledge', round(np.median(y[edge]), 3))
    for name, along, out in [('south', s, d), ('east', -d, s - 45.2)]:
        for start in np.arange(0, 72 if name == 'east' else 43, 7.2):
            walk = (along > start) & (along < start + 7.2) & (out > 0) & (out < 3) & (cls == 2)
            print(name, round(start, 1), 'ground', walk.sum(), round(np.median(y[walk]), 3))


SOUTH_X = [548, 563, 579, 595, 613, 632, 652, 673, 694, 718, 743]
EAST_X = [818, 849, 879, 907, 933, 959, 984, 1008, 1030, 1052, 1073, 1094, 1113]


def calibrate():
    # Rectified exterior photograph on Mitsubishi Estate's page,
    # 1456 by 2000. Fit both focal lengths, a shifted principal point,
    # a level camera and yaw. Only measured coordinates are used.
    # Pixels at the top and foot of the office block. Omit the corner
    # chamfers from the vertical-strip measurements.
    posts = np.array([[0, 0, 530, 529, 1668], [45.2, 0, 778, 129, 1719],
                      [45.2, -52.4, 1135, 501, 1669]])
    marks = [[1 + n*3.6, .08, x] for n, x in enumerate(SOUTH_X, 1)]
    marks += [[45.23, -1 - n*3.6, x] for n, x in enumerate(EAST_X, 1)]
    s, d, x = np.concatenate([posts[:, :3], marks]).T

    def residual(p):
        a, b, yaw, fx, fy, cx, cy, h = p
        u, v = np.cos(yaw), np.sin(yaw)
        depth = -(s-a)*v - (d-b)*u
        screen = cx + fx * ((s-a)*u - (d-b)*v) / depth
        top = cy - fy*(189.12-h)/depth[:3]
        ledge = cy - fy*(45.75-h)/depth[:3]
        return np.r_[screen-x, top-posts[:, 3], ledge-posts[:, 4]]

    p = np.array([110, 60, .9, 1050, 1000, 728, 1550, 61])
    step = 1e-6
    for _ in range(15):
        e = residual(p)
        jac = [(residual(p+delta)-e)/step for delta in np.eye(len(p))*step]
        p += np.linalg.lstsq(np.array(jac).T, -e, rcond=None)[0]
    e = residual(p)
    print('camera s d yaw fx fy cx cy height', np.round(p, 5))
    print('rms / max pixels', np.sqrt(np.mean(e**2)), abs(e).max())
    print('vertical fov', np.degrees(2*np.arctan(1000/p[4])))
    return p


def outline(img):
    # Inside the sky beside the office, take the outermost strong
    # gradient. Intersect straight lines fitted to the roof edges. This
    # excludes the small chamfer and estimates the virtual sharp corner.
    scale = img.width//728
    rgb = np.asarray(img.convert('RGB'), dtype=np.float32)
    dx = np.linalg.norm(np.diff(rgb[320*scale:615*scale], axis=1), axis=2).mean(axis=0)
    edges = []
    for x, outer in [(265, 0), (567.5, -1)]:
        left = round((x-6)*scale)
        hit = np.flatnonzero(dx[left:left+12*scale] > 18)
        edges.append((left+1+hit[outer])/scale)
    dy = np.linalg.norm(np.diff(rgb, axis=0), axis=2)
    lines = []
    for xa, xb, ya, yb in [(265, 389, 264.5, 64.5), (389, 567.5, 64.5, 250.5)]:
        x = np.arange(int((xa+7)*scale), int((xb-7)*scale))
        y = ya*scale+(yb-ya)/(xb-xa)*(x+.5-xa*scale)
        rows = y.astype(int)[:, None]+np.arange(-8*scale, 8*scale)
        hit = dy[rows, x[:, None]] > 18
        valid = hit.any(axis=1)
        assert valid.mean() > .85
        top = (rows[:, 0]+1+np.argmax(hit, axis=1))/scale
        # Ignore isolated JPEG edges above the rim.
        delta = top-y/scale
        valid &= np.abs(delta-np.median(delta[valid])) < 2.5
        assert valid.mean() > .65
        lines.append(np.polyfit((x[valid]+.5)/scale, top[valid], 1))
    (a, b), (c, d) = lines
    corner = (d-b)/(a-c)
    return corner, a*corner+b, edges[1]-edges[0], corner-edges[0], edges[1]-corner


def columns(img, marks):
    # Average RGB over the common unoccluded height. For each marked
    # strip, sample the central 96% of its bay. Report contrast in RGB
    # levels and estimated centre offset in the 728 px wide rendering.
    scale = img.width//728
    if img.size != (728*scale, 1000*scale):
        raise ValueError(img.size)
    rgb = np.asarray(img.convert('RGB'))[330*scale:710*scale]
    light = rgb.mean(axis=(0, 2))
    px = (np.arange(img.width)+.5)/scale
    contrast, errors = [], []
    for x, pitch in zip(np.array(marks)/2, np.gradient(marks)/2):
        window = abs(px-x) < .48*pitch
        v = light[window]
        low, high = np.percentile(v, [5, 95])
        contrast.append(high-low)
        weight = np.maximum(v-(low+high)*.5, 0)
        if weight.sum() == 0:
            raise ValueError('empty contrast at '+str(x))
        errors.append(abs(np.average(px[window], weights=weight)-x))
    return np.median(contrast), np.mean(errors), np.max(errors)


def compare(root, camera):
    # Offline only. Verify the actual projection and browser records
    # first. Keep all source pixels and the viewer in the private folder.
    from PIL import Image
    import hashlib
    import json

    def frame(side):
        base = 'fit-'+side
        name = base+'/dawn-photo-fit.jpg'
        lines = (root/(base+'.log')).read_text().splitlines()
        m, = (json.loads(l.split(': ', 1)[1]) for l in lines if l.startswith(' fit: '))
        info, = (json.loads(l.split(' ', 3)[3]) for l in lines if l.startswith('TRIAL dawn photo '))
        assert info['name'] == 'fit' and info['size'] == [728, 1000]
        assert info['backend'] == 'webgpu' and info['detail'] == 3 and info['finer']
        assert not info['errors'] and not info['streetErrors']
        assert info['sha256'] == hashlib.sha256((root/name).read_bytes()).hexdigest()
        projection = [m[0]*728, m[5]*1000, (1-m[8])*728, (1+m[9])*1000]
        np.testing.assert_allclose(projection, camera[3:7], atol=.02)
        np.testing.assert_allclose(m[14]/m[10], 38, atol=1e-4)
        u, v = .93692224, .34953787
        s, d, yaw = camera[:3]
        eye = [-1898.6942+u*s-v*d, camera[7], 460.826+v*s+u*d]
        right = [u*np.cos(yaw)+v*np.sin(yaw), 0, v*np.cos(yaw)-u*np.sin(yaw)]
        np.testing.assert_allclose(info['view'][12:15], eye, atol=.001, rtol=0)
        np.testing.assert_allclose(info['view'][:3], right, atol=.00001)
        return name, [m, *(info[k] for k in ('view', 'clock', 'fov', 'hour'))]

    before, first = frame('before')
    after, second = frame('after')
    assert first == second
    pictures = [('写真　三菱地所', 'south.jpg'), ('旧版', before), ('新版', after)]
    items = []
    for title, name in pictures:
        with Image.open(root/name) as img:
            assert img.size == ((1456, 2000) if name == 'south.jpg' else (728, 1000))
            print(name, 'roof apex / width / south and east shares', np.round(outline(img), 2))
            for side, marks in [('south', SOUTH_X), ('east', EAST_X)]:
                print(name, side, 'contrast / mean and max horizontal offset',
                      np.round(columns(img, marks), 2))
        items.append(f'<figure><figcaption>{title}</figcaption><img src="{name}" alt="{title}"></figure>')
    (root/'tower-photo.html').write_text("""<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>成子坂下の新宿フロントタワー</title>
<style>
body{font:15px/1.5 system-ui;margin:1rem;background:#16202b;color:#f7fbff}a{color:#96dafa}
main{display:flex;gap:.6rem;overflow:auto}figure{margin:0;flex:1;min-width:0}figcaption{padding:.5rem 0}
img{width:100%;display:block}input:checked~main figure{min-width:728px}
</style>
<h1>南東から見た新宿フロントタワー</h1>
<p><a href="https://office.mec.co.jp/search/detail/0136A4/">三菱地所の写真</a>から推定した投影。
対向棟の壁を除くため、手前 38 m を投影から外した照合用の画面です。</p>
<input type="checkbox" id="zoom"><label for="zoom">幅 728 px 以上で見る</label><main>
"""+'\n'.join(items)+'</main></html>\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--frames', type=Path, help='private directory with south.jpg and fit-{before,after} frames')
    args = parser.parse_args()
    cloud = runpy.run_path(str(Path(__file__).with_name('tokyo_cloud.py')))
    survey(cloud['read'](args.archive, (-1916, -1808, 368, 499, 21, 203)))
    pose = calibrate()
    if args.frames:
        compare(args.frames, pose)
