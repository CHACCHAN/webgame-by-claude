"""Guard of the 90000 on p.27. Read the private, native 415 x 204
image p45.jpg. Sample in the deck frame of lid90000.py, before rotation.
The grid is close to the sampling limit. Estimate periods, not exact counts.
"""
import json
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from PIL import Image

from cameras import estimate
from hood_camera import obj, uv
from lid90000 import location


def light_ratio(label, sample):
    # Fore and aft bands between two heavy bars. In the original, the
    # line of sight is different. The areas may show blades, not walls.
    x = np.arange(55, 192, 2)
    x = np.r_[-x[::-1], x]*.001
    for sign in (1, -1):
        slot = sample(x, sign*np.arange(.33, .431, .002)[:, None])
        panel = sample(x, sign*np.arange(.67, .771, .002)[:, None])
        print(label, 'far' if sign == 1 else 'near', 'grille', round(float(slot.mean()), 1),
              'panel', round(float(panel.mean()), 1), 'ratio', round(float(slot.mean()/panel.mean()), 3),
              'above panel %', round(float(100*(slot > panel.mean()).mean()), 1))


def game(directory, name):
    from guard80000 import sample
    base = directory/'90000'
    record = json.loads((base/'edwards-dawn.json').read_text())
    assert record['id'] == 'tobu90000'
    camera = record['cameras'][name]
    assert camera['fov'] == 66
    matrix = np.asarray(camera['matrix']).reshape(4, 4).T
    with Image.open(base/f'edwards-dawn-{name}.jpg') as source:
        assert source.size == (1920, 1080)
        pixels = np.asarray(source.convert('L'), dtype=float)

    def read(x, z):
        x, z = np.broadcast_arrays(x, z)
        frame = np.stack([x, 4.0993-.238*(x/.94)**2, z-2.28, np.ones_like(x)], axis=-1)
        clip = frame @ matrix.T
        assert (clip[..., 3] > 0).all()
        xy = clip[..., :2]/clip[..., 3:]*[960, -540]+[959.5, 539.5]
        return sample(pixels, *np.moveaxis(xy, -1, 0))

    light_ratio(str(directory)+' '+name, read)


def measure(photo):
    with Image.open(photo) as source:
        assert source.size == (415, 204)
        light = np.asarray(source.convert('L'), dtype=float)
    intersections = [(188.7, 66.1), (207.4, 72.4), (226.7, 79.7), (249.4, 87.3), (274.1, 95.6)]
    for anchors in [[*range(10), 15], [*range(10), 13, 14, 15]]:
        camera = estimate(obj[anchors], uv[anchors], 207.5, 102, 150, 800)
        f, rms, eye, rot = camera
        pos = [location(camera, u, v) for u, v in intersections]
        print('f', f, 'RMS px', round(rms, 2))
        if any(p is None for p in pos):
            print('bar missed the assumed deck')
            continue
        print('intersections x, z (m)', np.round(np.array(pos).T, 4))
        print('bar spacing mm', (1000*np.diff(np.array(pos)[:, 1])).round(1))

        # Register the measured centre to the deck before sampling.
        p = rot @ (np.array([0., 4.0993, 1.30])-eye)
        delta = [207.5, 102]+f*p[:2]/p[2]-intersections[2]
        print('offset px', delta.round(2))

        def projected(x, z):
            from guard80000 import sample
            # The hood is installed with a half turn in the game.
            x, z = np.broadcast_arrays(-x, 1.30-z)
            frame = np.stack([x, 4.0993-.238*(x/.94)**2, z], axis=-1)
            rays = (frame-eye) @ rot.T
            xy = [207.5, 102]+f*rays[..., :2]/rays[..., 2:]-delta
            return sample(light, *np.moveaxis(xy, -1, 0))

        light_ratio(f'page 27 f={f}', projected)
        data = []
        for u in range(154, 305):
            for v in range(63, 122):
                hit = location(camera, u+delta[0], v+delta[1])
                if hit is not None:
                    data.append((hit[0], hit[1]-1.30, light[v, u]))
        x, z, grey = np.array(data).T
        # Project original pixel samples onto sinusoids. No resampling
        # through another image. Keep clear of the large transverse bars.
        frequencies = np.arange(15, 83, .05)
        for region in [(-.47,-.26,.03,.19), (-.50,-.24,-.20,-.04),
                       (-.42,-.10,-.45,-.27), (-.41,-.09,.03,.19), (-.48,-.24,.29,.46)]:
            a, b, c, d = region
            mask = (x>=a) & (x<=b) & (z>=c) & (z<=d)
            if not mask.any():
                continue
            values = grey[mask]-grey[mask].mean()
            def period(q):
                wave = np.exp(2j*np.pi*q[mask]*frequencies[:, None])
                power = np.abs(wave @ values)/len(values)
                i = np.argmax(power)
                return [round(1000/frequencies[i], 2), round(power[i], 1)]

            print(region, mask.sum(), 'pitch mm, strength', period(x), period(z))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('photo', type=Path)
    parser.add_argument('--game', type=Path, nargs='+')
    args = parser.parse_args()
    measure(args.photo)
    for path in args.game or []:
        for name in ('chase', 'offset'):
            game(path, name)
