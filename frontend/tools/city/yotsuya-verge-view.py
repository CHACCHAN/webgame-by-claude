"""Check the sightlines to the Yotsuya signals and Gyoen approach signs.

In models from frontend: python3 -I tools/city/yotsuya-verge-view.py DIR [...]
The 19 registered views are captured at dawn and night, on each backend.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import runpy

import numpy as np
from PIL import Image

scripts = Path(__file__).parent
signal = runpy.run_path(str(scripts / 'signal-image.py'))
display = runpy.run_path(str(scripts / 'gyoen-display-view.py'))


def panel(u, v, d):
    return 502.45 + (3 * d - u) / math.sqrt(10), 35.43 + v, 1406.78 - (d + 3 * u) / math.sqrt(10)


def sign(frame, image):
    # The traffic side of the white plate. Project the red annulus,
    # the two blue fields and four positions across the narrow slash.
    def read(uv, d):
        return display['sample'](frame, image, lambda i, _: panel(*uv[i], d), range(len(uv)), [0])

    angles = np.arange(72) * math.tau / 72
    rim = read([(.194 * math.cos(a), .194 * math.sin(a)) for a in angles], .154)
    field = read([(s * x, s * y) for s in [-1, 1] for x in [.04, .07, .10] for y in [.04, .07, .10]], .158)
    slash = read([(x, -x) for x in np.linspace(-.09, .09, 11)], .162)

    def red(rgb):
        return np.median(rgb[:, 0] - np.maximum(rgb[:, 1], rgb[:, 2]))
    return red(rim), np.median(field[:, 2] - field[:, 0]), red(slash)


def zebra(frame, image):
    # Cross-section from above, at the last two full white stripes
    # before the missing piece, then the five that cross the tile edge
    # and approach the kerb. Take the brighter adjacent gap.
    a = 202 * math.pi / 128
    c, s = math.cos(a), -math.sin(a)

    def position(u, v):
        return 507.50 + c * v - s * u, 32.91, 1404.06 + s * v + c * u

    levels = []
    for i in range(5, 20):
        rgb = display['sample'](frame, image, position, np.linspace(-1.3, 1.3, 27), np.array([-.06, 0, .06]) + i * .45)
        levels.append(np.median(rgb.mean(axis=1)))
    return [levels[i] - max(levels[i - 1], levels[i + 1]) for i in range(1, 14, 2)]


def shoulder(frame, image):
    # Project the centre of the three spans opposite the hedge.
    # The paint is only 15 cm wide. Stay away from the mitres.
    corners = [(503.90, 1405.20), (501.90, 1405.61), (499.88, 1406.14), (497.52, 1406.65)]
    contrast = []
    for (x, z), (a, b) in zip(corners, corners[1:]):
        dx, dz = a - x, b - z
        length = math.hypot(dx, dz)

        def position(u, v):
            return x + dx * u + dz * v / length, 32.93, z + dz * u - dx * v / length

        def level(offset):
            rgb = display['sample'](frame, image, position, np.linspace(.1, .9, 25), np.array([-.02, 0, .02]) + offset)
            return np.median(rgb.mean(axis=1))

        contrast.append(level(0) - max(level(-.15), level(.15)))
    return contrast


def tactile(frame, image):
    # Western end of the uninterrupted row of yellow blocks. The
    # canopy and the signal arm hide parts of the rest from above.
    def level(x):
        rgb = display['sample'](frame, image, lambda u, v: (u, 33.09, 1415.04 + v),
                                np.linspace(x, x + .8, 25), [-.06, 0, .06])
        return np.median(rgb[:, 0] - rgb[:, 2])
    return [level(x) for x in [493.7, 494.6, 495.5]]


def photo_marks():
    # Read on n-tokyo-9.jpg. A different date from the Tokyo cloud.
    # Keep the six distant controls from the portal survey, including
    # the foreshortened beam where our supporting leg was moved.
    w, h, far = display['survey']('align')
    near = [(panel(0, 0, .154), 229, 236),
            (panel(-.3365, .541, .1445), 175, 135),
            (panel(.3365, .541, .1445), 285, 139),
            (panel(.3365, -.541, .1445), 283, 326),
            (panel(-.3365, -.541, .1445), 174, 323)]
    return w, h, near + far


def fit_camera(align, omit=None):
    # Fit a level-horizon pinhole camera, principal point at centre.
    # Parameterise the direction by its rise and shift over 45 m west.
    w, h, points = photo_marks()
    xyz = np.array([p for p, _, _ in points])
    centres = np.array([(u, v) for _, u, v in points])

    def residual(q):
        x, y, z, rise, shift, fov = q
        across = math.hypot(45, shift)
        length = math.hypot(across, rise)
        a, b, c = (xyz - [x, y, z]).T
        along = (-45 * a + shift * c) / across
        depth = (along * across + b * rise) / length
        assert min(depth) > 0
        f = (h / 2) / math.tan(math.radians(fov) / 2) / depth
        u = w / 2 - f * (shift * a + 45 * c) / across
        v = h / 2 - f * (b * across - along * rise) / length
        return (np.column_stack([u, v]) - centres).ravel()

    eye, target, opts = align
    q = np.array([*map(float, eye), float(target[1]) - float(eye[1]), target[2] - eye[2], opts['fov']])
    for _ in range(10):
        delta = np.eye(len(q)) * 1e-5
        jac = np.column_stack([(residual(q + d) - residual(q - d)) / 2e-5 for d in delta])
        rhs = -residual(q)
        if omit is not None:
            take = np.arange(len(rhs)) // 2 != omit
            jac, rhs = jac[take], rhs[take]
        step = np.linalg.lstsq(jac, rhs, rcond=None)[0]
        q += step
        if np.linalg.norm(step) < 1e-7:
            break
    return q, np.linalg.norm(residual(q).reshape(-1, 2), axis=1)


def sensitivity(align):
    # Vary the control set without moving any geometry. Several controls
    # share a plate, so these are not eleven independent measurements.
    q, errors = fit_camera(align)
    trials = [fit_camera(align, i) for i in range(len(errors))]
    held = np.array([values[i] for i, (_, values) in enumerate(trials)])
    cameras = np.array([cam for cam, _ in trials])
    drift = np.linalg.norm(cameras[:, :3] - q[:3], axis=1)
    assert np.isfinite(held).all() and np.isfinite(drift).all()
    print('held-out error px', np.round(held, 1), 'rms', round(np.sqrt((held ** 2).mean()), 1))
    print('max displacement m', round(max(drift), 3),
          'fov range', np.round([cameras[:, 5].min(), cameras[:, 5].max()], 2))


def photo_view(align):
    q, _ = fit_camera(align)
    x, y, z, rise, shift, fov = q.tolist()
    return ['photo', [round(x, 5), f'{y:.5f}', round(z, 5)],
            [round(x - 45, 5), f'{y + rise:.5f}', round(z + shift, 5)], {'fov': round(fov, 5)}]


def survey(frame, name):
    w, h, points = photo_marks()
    residuals = []
    for p, u, v in points:
        x, y = display['project'](frame, p)
        residuals.append(math.hypot((x - 640) * h / 720 + w / 2 - u, y * h / 720 - v))
    rms = np.sqrt(np.mean(np.square(residuals)))
    print(name, 'photo px', np.round(residuals, 1), 'rms', round(rms, 1))
    if name == 'photo':
        assert rms < 15 and max(residuals[:5]) < 11 and max(residuals) < 40


def cameras(weather):
    views = json.loads(Path('../docs/realism/views/yotsuya-verge.json').read_text())
    if not weather:
        return views
    photo = photo_view(next(v[1:] for v in views if v[0] == 'align'))
    return [photo] + [[n, a, b, dict(o, tod=['rain'])] for n, a, b, o in views]


def verify(folder, before, weather):
    views = cameras(weather)
    camera = {name: (eye, target, options) for name, eye, target, options in views}
    hours = ('dawn', 'night', 'rain') if weather else ('dawn', 'night')
    needed = {t + '-' + name for name, _, _, o in views for t in o.get('tod', hours)}
    sources, still, cast = set(), {}, {}
    for line in (folder / 'capture.log').read_text().splitlines():
        if not line.startswith(('dawn ', 'night ', 'rain ')):
            continue
        time, label, record = line.split(' ', 2)
        q = json.loads(record)
        name = time + '-' + label
        needed.remove(name)
        path = folder / (name + '.jpg')
        eye, target, options = camera[label]
        m = q['view']
        assert len(m) == 16 and q['entry'].endswith('.js') and q['size'] == [1280, 720]
        sources.add((q['entry'], q['backend']))
        assert still.setdefault(label, m) == m, name
        cast[name] = (m, q['cars'], q['walkers'])
        if q['backend'] == 'webgpu':
            assert q['finer'] and q['lit']
        else:
            assert q['backend'] == 'webgl2' and not q['finer'] and q['lit'] is None
        assert q['fov'] == options['fov'] and q['cars'] and q['walkers'] and q['far'] and q['near']
        assert math.hypot(eye[0] - m[12], eye[2] - m[14]) < .005
        assert not isinstance(eye[1], str) or abs(float(eye[1]) - m[13]) < .005
        dx, dz = target[0] - m[12], target[2] - m[14]
        assert -(dx * m[8] + dz * m[10]) / (math.hypot(dx, dz) * math.hypot(m[8], m[10])) > .999999
        if isinstance(target[1], str):
            dy = float(target[1]) - m[13]
            assert -(dx * m[8] + dy * m[9] + dz * m[10]) / math.hypot(dx, dy, dz) > .99999
        assert not q['errors'] and not q['streetErrors']
        assert q['hour'] == time and q['clock'] == 1798099792 and q['detail'] == 3
        assert q['sha256'] == sha256(path.read_bytes()).hexdigest()
        with Image.open(path) as image:
            assert image.size == (1280, 720)
            if label in ('light', 'focus', 'eight', 'walk'):
                walking = label == 'walk'
                colour = list(signal['lamps'](q, image, walking, before))
                active = int(walking)
                r, g, b = colour[active]
                hue = r - max(g, b) if walking else min(g, b) - r
                difference = max(r, g, b) - max(max(c) for j, c in enumerate(colour) if j != active)
                print(folder.name, name, 'lamps', round(hue, 1), round(difference, 1), colour)
                assert hue > 0 and difference > 40, name
            elif label in ('slope', 'approach', 'ramps', 'align'):
                values = display['verge'](q, image)
                print(folder.name, name, 'rim', [round(v, 1) for v in values])
                assert min(values) > 60, name
            if label in ('align', 'photo') and not before:
                survey(q, label)
            if label in ('gate', 'front', 'align', 'slope', 'photo'):
                values = sign(q, image)
                print(folder.name, name, 'plate', [round(v, 1) for v in values])
                if not before:
                    assert min(values) > 30, name
            elif label == 'plan':
                values = zebra(q, image)
                print(folder.name, name, 'zebra', [round(v, 1) for v in values])
                assert min(values[:2] if before else values) > 24, name
                paint, blocks = shoulder(q, image), tactile(q, image)
                print(folder.name, name, 'edge', [round(v, 1) for v in paint], 'guide', [round(v, 1) for v in blocks])
                if not before:
                    assert min(paint) > 24 and min(blocks) > 10, name
    assert not needed, sorted(needed)
    assert len(sources) == 1, sources
    return cast


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument('--before', action='store_true')
    flags.add_argument('--weather', action='store_true')
    flags.add_argument('--fit', action='store_true', help='emit the fitted camera and the rain views for city-look')
    parser.add_argument('folders', nargs='*', type=Path)
    args = parser.parse_args()
    if args.fit:
        print(json.dumps(cameras(True)))
    elif not args.folders:
        parser.error('provide a capture directory or use --fit')
    if args.weather:
        sensitivity(next(v[1:] for v in cameras(False) if v[0] == 'align'))
    baseline = None
    for folder in args.folders:
        observed = verify(folder, args.before, args.weather)
        if baseline is not None:
            assert observed == baseline, 'different cameras, walker or vehicle counts'
        baseline = observed
