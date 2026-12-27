"""Nearest fan in three in-game captures at the same locked camera.
Only our own game images. The reference columns are intermediate roof
variants, not the v3.9.0 baseline. The main review shows the latter.
"""
import json
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from PIL import Image

from overview import INFO, accent, labels, muted
from seams import matched_poses


# Crown, drop, half width, nearest fan centre and two bands along the car.
# Same areas on the grille as guard-pixels.cjs (pixel centres in that tool).
POSITIONS = {
    '30000': (4.039, .158, .83, -4.16, (235, 305), (420, 472)),
    '50000': (4.041, .166, .90, -1.72, (235, 305), (420, 472)),
    '80000': (4.056, .261, .865, -1.82, (310, 380), (475, 540)),
    '90000': (4.0993, .238, .94, -2.28, (330, 430), (670, 770)),
}


def sample(pixels, u, v):
    i, j = u.astype(int), v.astype(int)
    assert 0 <= i.min() and i.max()+1 < pixels.shape[1]
    assert 0 <= j.min() and j.max()+1 < pixels.shape[0]
    du, dv = u-i, v-j
    return ((1-du)*((1-dv)*pixels[j, i]+dv*pixels[j+1, i]) +
            du*((1-dv)*pixels[j, i+1]+dv*pixels[j+1, i+1]))


def contrast(label, read):
    """30000 and 50000. Mean opening brightness as a fraction of adjacent lid brightness.
    Positive z is away from the viewer. The rectangular windows avoid
    the shaft. Only the far outer band is used by the comparison sheet.
    """
    for side, tag in ((1, 'far'), (-1, 'near')):
        x = np.arange(55, 193, 2)
        x = np.r_[-x[::-1], x]
        plate = read(x, side*np.arange(420, 473, 2)[:, None])
        for r, low, high in (('inner', 60, 175), ('outer', 235, 306)):
            slots = read(x, side*np.arange(low, high, 2)[:, None])
            print(label, tag, r, 'panel', round(plate.mean(), 1), 'grille', round(slots.mean(), 1),
                  'ratio', round(slots.mean()/plate.mean(), 3), 'sd', round(slots.std(), 1),
                  'above panel %', round(100*(slots>plate.mean()).mean(), 1))


class FanView:
    """One image. Sample the curved top in mm relative to the nearest fan."""
    def __init__(self, root, series, view):
        base = root/series
        self.record = json.loads((base/'edwards-dawn.json').read_text())
        self.cam = self.record['cameras'][view]
        assert self.record['id'] == 'tobu'+series and self.cam['fov'] == 66
        self.matrix = np.array(self.cam['matrix']).reshape(4, 4).T
        self.params = POSITIONS[series]
        with Image.open(base/f'edwards-dawn-{view}.jpg') as im:
            assert im.size == (1920, 1080)
            self.pixels = np.asarray(im.convert('L'), dtype=float)
            u, v = np.rint(self.project(0., 0.)).astype(int)
            self.crop = im.crop((u-120, v-53, u+120, v+53))

    def project(self, x, z):
        crown, drop, width, station = self.params[:4]
        x, z = np.broadcast_arrays(x*.001, z*.001)
        xyz = np.stack([x, crown-drop*(x/width)**2, z+station, np.ones_like(x)], axis=-1)
        clip = xyz @ self.matrix.T
        assert (clip[..., 3] > 0).all()
        return clip[..., :2]/clip[..., 3:]*[960, -540]+[959.5, 539.5]

    def read(self, x, z):
        return sample(self.pixels, *np.moveaxis(self.project(x, z), -1, 0))

    def ratio(self):
        def brightness(bounds):
            x = np.arange(55, 192, 2)
            z = np.arange(bounds[0], bounds[1]+1, 2)
            return self.read(np.r_[-x[::-1], x], z[:, None]).mean()

        outer, cover = self.params[4:]
        return brightness(outer)/brightness(cover)


def read(root, series, quality, legacy):
    view = FanView(root, series, 'chase')
    config = view.record['settings']
    assert config == dict(quality=quality, surfaceDetail=1 if quality == 'medium' else 3,
                          shadowMapSize=1024 if quality == 'medium' else 4096, pixelRatio=1,
                          course='edwards', timeOfDay='dawn')
    # Legacy 30000: the minified constructor was checked in the JS bundle.
    backend = view.cam['backend']
    assert backend == 'WebGLBackend' or (legacy and series == '30000' and backend == 'JP')
    return view.crop, view.ratio()


def sheet(root, output):
    page = Image.new('RGB', (2304, 2070), '#101820')
    label = labels(page)
    label(48, 34, '東武 4 系列　 /　通風部の奥の明るさ', 48, bold=True)
    label(1200, 52, 'エドワーズ　夜明け　 /　1920 × 1080　 /　WebGL 2　SwiftShader', 29, muted)
    for i, title in enumerate(['試作時の最高画質', '改修案の最高画質', '改修案の中画質']):
        label(48+i*744, 123, title, 34, accent if i == 1 else muted, True)
    for row, (series, (car, desc)) in enumerate(INFO.items()):
        top = 202+425*row
        first = ('18df9e23' if series == '30000' else '3dee98c3')
        label(48, top, series+' 系　 /　'+car, 30, bold=True)
        label(436, top+3, desc, 26, muted)
        for i, folder in enumerate((root/first/'game-ultra', root/'game-ultra', root/'game-medium')):
            matched_poses(root/'game-ultra', folder, series, 'chase')
            crop, ratio = read(folder, series, 'medium' if i == 2 else 'ultra', i == 0)
            x = 48+i*744
            page.paste(crop.resize((720, 318), Image.Resampling.NEAREST), (x, top+47))
            label(x, top+376, f'天板に対する明るさ　{ratio:.3f} 倍', 25, accent if i == 1 else muted)
            print(series, folder, round(float(ratio), 3))
    label(48, 1925, '先頭台車の後方 15 m・高さ 7.5 m の追走視点。手前のファン周辺を同じ位置から切り出し、3倍に拡大しました。', 27, muted)
    label(48, 1980, '網や長穴の奥側と周囲の天板の平均輝度を各系列で比較しています。左列は屋根を作り直している途中の記録です。', 27, muted)
    page.save(output)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    sheet(args.root, args.output)
