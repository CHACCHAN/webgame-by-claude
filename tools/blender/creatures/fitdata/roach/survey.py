"""Read only local photographs in .devcontainer/data/fit/roach/ref. Produce review copies
under .devcontainer/data/review. None of these pixels enter Blender or the GLB.
"""
import json
from pathlib import Path
import sys

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[4] / '.devcontainer/data'
OBS = json.loads((HERE / 'observations.json').read_text())
PX = (OBS['apexY'] - OBS['headY']) / OBS['bodyMM']
cv2.setNumThreads(1)


def rectify(im, size, scale, centre):
    """One rotation, translation and uniform scale for the dorsal plan view."""
    n, a = np.array(OBS['axis'], float)
    x, y = a - n
    basis = np.array(((y, -x), (x, y))) * (scale * OBS['bodyMM'] / (x*x + y*y))
    shift = np.array(size)/2 - scale * np.array(centre) - basis @ n
    return cv2.warpAffine(im, np.column_stack((basis, shift)), size, flags=cv2.INTER_CUBIC,
                          borderValue=(255, 255, 255))


def profile(image, xy, window):
    """Diameter estimate by half contrast against white paper along normals to xy.
    Report only contiguous pixels around the local minimum to avoid adjacent parts.
    Samples within a few pixels of each other are correlated.
    """
    a, b = np.array(xy).reshape(2, 2)
    length = np.linalg.norm(b - a)
    axis = (b - a) / length
    c = a + np.arange(0, length, 1.5)[:, None] * axis
    span = 22 if window == 'tibia' else 8
    x = np.arange(-span, span+.01, .125)
    points = c[:, None, :] + x[None, :, None] * np.array((-axis[1], axis[0]))
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    rows = cv2.remap(gray, points.astype(np.float32), None, cv2.INTER_LINEAR)
    diameters = []
    for row in rows:
        # Keep the minimum on the broad shin even where it carries black spurs.
        if window == 'tibia':
            mid = len(row) // 2
            j = mid - 40 + np.argmin(row[mid-40:mid+41])
        else:
            j = np.argmin(row)
        ink = row < (244 + float(row[j])) / 2
        k, l = j, j
        while k > 0 and ink[k-1]:
            k -= 1
        while l < len(row)-1 and ink[l+1]:
            l += 1
        if k > 0 and l < len(row)-1:
            diameters.append((l-k+1) * .125 / PX)
    print(f'{window} {xy}, projected span {length/PX:.3f} mm, '
          f'median width {np.median(diameters):.3f} mm ({len(diameters)} sections)')


def study(data):
    out = data / 'review'
    out.mkdir(parents=True, exist_ok=True)

    def save(key, image):
        assert cv2.imwrite(str(out / f'ref-{key}.jpg'), image, [cv2.IMWRITE_JPEG_QUALITY, 95])

    def detail(image, centre, width, angle):
        # A rigid crop at the angle of the body in the Blender view.
        m = cv2.getRotationMatrix2D(centre, angle, 1280 / width)
        m[:, 2] += (640 - centre[0], 360 - centre[1])
        return cv2.warpAffine(image, m, (1280, 720), flags=cv2.INTER_AREA,
                              borderMode=cv2.BORDER_CONSTANT, borderValue=(255, 255, 255))

    for item in json.loads((HERE / 'ref/list.json').read_text()):
        name = item['file']
        im = cv2.imread(str(data / 'fit/roach/ref' / name))
        if im is None:
            raise FileNotFoundError(f'{name} from {item["url"]}')
        assert list(im.shape[1::-1]) == item['original_size']
        size = (1280, round(1280 * im.shape[0] / im.shape[1]))
        save(Path(name).stem, cv2.resize(im, size, interpolation=cv2.INTER_AREA))
        if name == 'close.jpg':
            save('closehead', im[1160:1810, 1940:2720])
            save('scapes', detail(im, (2380, 1450), 1490, 0))
        elif name == 'oblique.jpg':
            save('closeleg', detail(im, (2815, 2885), 1525, 25))
            save('profile', detail(im, (2865, 2610), 2130, 29))
        elif name == OBS['image']:
            save('shell', rectify(im, (740, 1600), 39, (0, 19)))
            whole = rectify(im, (1160, 1500), 28, (0, 18))
            save('whole', whole)
            print(f'{PX:.4f} px/mm in the dorsal view')
            marked = whole.copy()
            front, rear = OBS['pronotumY']
            y, left, right = max(OBS['pronotum'], key=lambda row: row[2] - row[1])
            print(f'pronotum {(rear-front)/PX:.2f} x {(right-left)/PX:.2f} mm, '
                  f'widest sample {(y-front)/(rear-front):.1%} back')
            for k in ('shaft', 'spines', 'tibia'):
                for line in OBS[k]:
                    profile(whole, line, k)
                    cv2.line(marked, tuple(line[:2]), tuple(line[2:]), (190, 132, 0), 1)
            for k in ('pronotum', 'tegmina'):
                for y, left, right in OBS[k]:
                    cv2.line(marked, (left, y), (right, y), (190, 132, 0), 1)
                    cv2.putText(marked, f'{(right-left)/PX:.2f}', (right+5, y+3),
                                cv2.FONT_HERSHEY_SIMPLEX, .45, (75, 48, 0), 1, cv2.LINE_AA)
            save('samples', marked)


if __name__ == '__main__':
    study(Path(sys.argv[1]) if len(sys.argv) > 1 else DATA)
