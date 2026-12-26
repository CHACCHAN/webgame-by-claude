"""
lay.py <id> <out.jpg> PIECE … [--ppm 400] [--cols 2] [--gamma 1.25] [--src glb]: photographs laid flat, straight on and to
scale, with a 5 cm grid (figures every 10 cm). Photos of several sides beside each other in one measure: what is a line of
the subject lies at the same place in all of them; what is a reflection does not.

PIECE  photo:AXIS=at:u0,v0,u1,v1    on a plane: x=0.86 a flank, z=2.2 the nose, y=1.0 a roof   (true only where the surface is near that plane)
       photo:AXIS:u0,v0,u1,v1       on the model's own surface (soft.py's sources; `surf` for a car's bare surface): a line then has its real height
AXIS   x  a flank (u = z, v = y), the one the photo shows; the right flank comes out as itself, nose to the right
       z  seen from ahead, -z from behind (u = x, v = y);  y  from above (u = x, v = z, the nose upwards)
Units: metres. 400 px a metre = 2.5 mm a pixel: more than most photographs hold.
"""
import argparse

from subject import Subject
import cv2
import numpy as np

import camera
import soft

FLANK = {'x': (2, 1, 0), 'z': (0, 1, 2), '-z': (0, 1, 2), 'y': (0, 2, 1)}            # which coordinates u, v and the depth are


def surface(items, cam, skip):
    """places on the model under every pixel of a straight view; its narrow gaps (shut lines) are bridged"""
    b = soft.draw([i for i in items if not soft.rolls(i)], cam, skip)
    depth, hit = np.where(b['hit'], -(np.nan_to_num(b['P']) @ cam.back), 1e3).astype(np.float32), b['hit']
    n = max(3, int(0.014 * cam.ppm) | 1)
    closed = cv2.morphologyEx(depth, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n)))
    return np.where(closed < 900, closed, depth), hit | (closed < 900)


def lay(photo, axis, at, box, ppm, items=None, gamma=1.25, skip=()):
    """RGB picture of the photograph on a plane (at = its place) or on the model (at None)"""
    left = photo.left()
    seen = axis if axis != 'x' or left else '-x'
    cam = soft.Ortho(seen, box, ppm)
    i, j, k = FLANK[axis]
    U, V = cam.grid(1)
    X = np.empty((cam.H, cam.W, 3))
    X[..., i], X[..., j] = U, V
    if at is not None:
        X[..., k], ok = (-abs(at) if seen == '-x' else at), np.ones(U.shape, bool)
    else:
        depth, ok = surface(items, cam, skip)
        X[..., k] = -depth * cam.back[k]
    q = photo.project(X.reshape(-1, 3)).reshape(*U.shape, 2).astype(np.float32)
    q[~ok] = -99
    im, step = photo.image(), np.median(np.abs(np.diff(q[..., 0], axis=1))[ok[:, 1:] & ok[:, :-1]]) if ok.any() else 1
    if step > 1.4:
        im = cv2.GaussianBlur(im, (0, 0), step * .45)
    c = cv2.remap(im, q[..., 0], q[..., 1], cv2.INTER_CUBIC, borderValue=(60, 60, 60))
    c = ((c / 255.0) ** (1 / gamma) * 255).astype(np.uint8)[..., ::-1].copy()
    # the grid
    X_ = lambda u: int(((cam.left - u) if cam.flip else (u - cam.left)) * ppm)
    for values, horizontal in ((np.arange(np.ceil(box[0] / .05 - 1e-6), box[2] / .05 + 1e-6), False), (np.arange(np.ceil(box[1] / .05 - 1e-6), box[3] / .05 + 1e-6), True)):
        for n in values:
            t, bold = n * .05, int(n) % 2 == 0
            p = (0, int((cam.top - t) * ppm)) if horizontal else (X_(t), 0)
            cv2.line(c, p, (cam.W, p[1]) if horizontal else (p[0], cam.H), (255, 255, 0) if bold else (170, 170, 0), 1)
            if bold:
                cv2.putText(c, f'{t:.1f}', (2, p[1] - 2) if horizontal else (p[0] + 2, 11), 0, .38, (0, 255, 0), 1)
    cv2.putText(c, f'{photo.key} {seen}' + ('' if at is None else f' = {at:.2f}'), (max(4, cam.W - 150), cam.H - 6), 0, .5, (255, 0, 0), 1, cv2.LINE_AA)
    return c


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('out')
    a.add_argument('pieces', nargs='+')
    a.add_argument('--ppm', type=float, default=400)
    a.add_argument('--cols', type=int, default=2)
    a.add_argument('--gamma', type=float, default=1.25)
    a.add_argument('--src', default='glb')
    a.add_argument('--skip', default='pane')
    a = a.parse_args()
    s = Subject(a.id)
    photos, items, ims = camera.load(s), None, []
    for piece in a.pieces:
        key, axis, box = piece.split(':')
        axis, _, at = axis.partition('=')
        if not at and items is None:
            items = soft.scene(a.src, s)
        ims.append(lay(photos[key], axis, float(at) if at else None, tuple(map(float, box.split(','))), a.ppm, items, a.gamma, a.skip.split(',')))
    im = soft.sheet(ims, a.cols)
    out = s.out(a.out)
    soft.save(out, im)
    print(out, im.shape)
