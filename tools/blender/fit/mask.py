"""
mask.py <id> [photo …]: masks for gate.py out of outlines drawn by hand, fitdata/<id>/outlines.json (pixels of SIZE):

  {"n07": {"shape":    [[[u, v], …], …],      the subject: one polygon or several (mirrors, an aerial)
           "holes":    [[[u, v], …], …],      what one sees through (between wing and tail)
           "unjudged": [[[u, v], …], …]}}     what the photograph does not tell: somebody in front, tyres against the shadow

Writes fitdata/<id>/masks/<photo>.png (at most 1920 wide; may go into git: it holds no pixel of the photograph) and the photo
with the outline over it into FIT_HOME/<id>/gate/<photo>_mask.jpg: look at it once at full size.
  --against <other.json>    a second drawing of the same photos: IoU and p95 between the two = how sure the hand is
Read the points off `photos.py <id> tile` in native pixels, 30–80 points round a vehicle, closer where it bends; put the
line on the middle of the edge's blur. The ends of the vehicle first and best: a wrong end once hid a tail 13–20 cm off.
"""
import argparse
import json

from subject import Subject
import cv2
import numpy as np


def paint(entry, size, widest=1920):
    """grey picture: 255 the subject, 0 not, 128 not judged"""
    k = min(1.0, widest / size[0])
    m = np.zeros((round(size[1] * k), round(size[0] * k)), np.uint8)
    for name, value in (('shape', 255), ('holes', 0), ('unjudged', 128)):
        for poly in entry.get(name, []):                                             # one after another: overlapping polygons add up
            cv2.fillPoly(m, [np.round((np.array(poly, float) * k) * 16).astype(np.int32)], value, shift=4)
    return m


def size_of(s, key):
    size = s.option('SIZE', {}).get(key)
    if size:
        return size
    if s.photo(key) is None:
        raise SystemExit(f'{key}: no SIZE in clicks.py and no photograph: photos.py {s.id} fetch {key}')
    return cv2.imread(str(s.photo(key))).shape[1::-1]


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('photos', nargs='*')
    a.add_argument('--against')
    a = a.parse_args()
    s = Subject(a.id)
    drawn = json.loads((s.data / 'outlines.json').read_text())
    other = json.load(open(a.against)) if a.against else {}
    (s.data / 'masks').mkdir(exist_ok=True)
    (s.work / 'gate').mkdir(parents=True, exist_ok=True)
    for key, entry in drawn.items():
        if a.photos and key not in a.photos:
            continue
        m = paint(entry, size_of(s, key))
        if a.against:
            if key in other:
                from gate import compare
                n = paint(other[key], size_of(s, key))
                r = compare(m == 255, n == 255, (m != 128) & (n != 128))
                print(f"{key} IoU {r['iou']:.4f} p95 {r['p95']:.1f} px = {100 * r['p95'] / r['width']:.2f} % of the width")
            continue
        cv2.imwrite(str(s.data / 'masks' / f'{key}.png'), m)
        print(key, m.shape[::-1], f'{100 * (m == 255).mean():.1f} % subject, {100 * (m == 128).mean():.1f} % not judged')
        if s.photo(key):
            im = cv2.resize(cv2.imread(str(s.photo(key))), m.shape[::-1], interpolation=cv2.INTER_AREA)
            im[m == 128] = (im[m == 128] * .4).astype(np.uint8)
            im[cv2.morphologyEx((m == 255).astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0] = (60, 230, 60)
            cv2.imwrite(str(s.work / 'gate' / f'{key}_mask.jpg'), im, [cv2.IMWRITE_JPEG_QUALITY, 90])
