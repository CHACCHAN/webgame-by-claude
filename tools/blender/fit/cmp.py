"""
cmp.py <id> <out.jpg> CROP … : the photograph and the model through its solved camera, beside each other: the first look
at any shape or part, and the last.

CROP  photo                          the whole photograph
      photo@x0,y0,x1,y1              a part of it, in shares of its width and height
      photo#x0,x1,y0,y1,z0,z1[:R]    the part that shows a box in the subject's frame (metres); :R = the same box on the right side
--width 900      width of a cell; boxes are fitted into --cell WxH (default width × 2/3)
--cols 1         comparisons in a row            --under     the model under the photo instead of beside it
--over           between them the photo with the model's outlines drawn on it (red: another material; yellow: a step in depth)
--lines SPEC     draws lines on the photo as well: wires:all | wires:DOOR,ARF (the solved lines) | panels:door,sill (the car's own,
                 lines.py closed) | a file.json {name: [[x, y, z], …]}
--alone          the photo only (reading, no model)      --gamma 1.4   the photo brighter (dark corners)
and soft.py's --src --mode --skip --only --paint. lamp_cover is left out unless --skip is given, so that one looks into the lamps.
What cannot be judged here: colour, gloss, light. What can: shape, place, size, where a line runs.
"""
import argparse
import json

from subject import Subject
import cv2
import numpy as np

import camera
import soft

INKS = [(0, 0, 255), (255, 60, 0), (0, 160, 0), (255, 0, 255), (0, 200, 255), (255, 255, 0)]


def window(photo, crop, width, cell):
    """'@…' / '#…' / '' → a soft.Window on the photograph"""
    if crop.startswith('#'):
        box, _, side = crop[1:].partition(':')
        x0, x1, y0, y1, z0, z1 = map(float, box.split(','))
        q = photo.project(np.array([(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]) * [-1 if side == 'R' else 1, 1, 1])
        (a0, b0), (a1, b1) = q.min(0), q.max(0)
        zoom = min(cell[0] / (a1 - a0), cell[1] / (b1 - b0))
        return soft.Window(photo, (a0 + a1 - cell[0] / zoom) / 2, (b0 + b1 - cell[1] / zoom) / 2, zoom, *cell)
    x0, y0, x1, y1 = map(float, crop[1:].split(',')) if crop else (0, 0, 1, 1)
    zoom = width / ((x1 - x0) * photo.W)
    return soft.Window(photo, x0 * photo.W, y0 * photo.H, zoom, width, int((y1 - y0) * photo.H * zoom))


def cut(photo, w, gamma=1.0):
    """the photograph in that window, RGB"""
    c = cv2.warpAffine(photo.image(), np.array([[w.zoom, 0, -w.x0 * w.zoom], [0, w.zoom, -w.y0 * w.zoom]]), (w.W, w.H), flags=cv2.INTER_AREA if w.zoom < 0.8 else cv2.INTER_CUBIC, borderValue=(60, 60, 60))
    return (((c / 255.0) ** (1 / gamma)) * 255).astype(np.uint8)[..., ::-1].copy()


def outlines(items, b, ss):
    who, near = b['who'][::ss, ::ss], b['near'][::ss, ::ss]
    mats = sorted({i[3] for i in items})
    m = np.array([mats.index(i[3]) for i in items] + [-1])[who]
    depth = np.where(near > 0, 1 / np.maximum(near, 1e-9), 1e3)
    a, d = np.zeros(m.shape, bool), np.zeros(m.shape, bool)
    a[1:] |= m[1:] != m[:-1]
    a[:, 1:] |= m[:, 1:] != m[:, :-1]
    d[1:] |= np.abs(depth[1:] - depth[:-1]) > .04
    d[:, 1:] |= np.abs(depth[:, 1:] - depth[:, :-1]) > .04
    return a, d & ~a


def lines_of(s, spec):
    kind, _, names = spec.partition(':')
    if kind.endswith('.json'):
        got = json.load(open(kind))
    elif kind == 'panels':
        got = {k: v for k, v in np.load(s.work / 'lines.npz').items()}
    else:
        got = s.solved('wires') or {}
    want = got if names in ('', 'all') else names.split(',')
    if any(n not in got for n in want):
        raise SystemExit(f'no such line; there are: {" ".join(got)}')
    return {n: np.asarray(got[n], float) for n in want}


def draw_lines(im, w, lines, near=None):
    """near: the renderer's 1 / distance per pixel: what the model hides is not drawn"""
    for i, (n, P) in enumerate(lines.items()):
        P = P[np.isfinite(P).all(1)]
        middle = np.abs(P[:, 0]).max() < 0.02
        side = 1 if w.photo.left() or middle else -1
        for sg in (side,) if middle else (side, -side):
            Q = P * [sg, 1, 1]
            if sg != side and abs(P[:, 0]).min() > 0.35:                             # the far flank is hidden
                continue
            q = (w.photo.project(Q) - [w.x0, w.y0]) * w.zoom
            seen = np.ones(len(q), bool)
            if near is not None:
                x, y = np.clip(np.round(q).astype(int), 0, [w.W - 1, w.H - 1]).T
                seen = near[y, x] * (w.photo.place(Q)[1] - 0.05) < 1                 # nothing more than 5 cm before it
            for a in range(len(q) - 1):
                if seen[a] and seen[a + 1]:
                    cv2.line(im, *(tuple(int(v) for v in np.round(q[k] * 8)) for k in (a, a + 1)), INKS[i % 6][::-1], 1, cv2.LINE_AA, 3)
            if sg == side and seen.any():
                cv2.putText(im, n, tuple(int(v) for v in q[np.flatnonzero(seen)[seen.sum() // 2]]), 0, .45, INKS[i % 6][::-1], 1, cv2.LINE_AA)


def compare(s, photos, items, crop, width=900, cell=(900, 600), over=False, lines=None, gamma=1.0, under=False, ss=2, **look):
    at = min([crop.index(c) for c in '@#' if c in crop] or [len(crop)])
    key, part = crop[:at], crop[at:]
    if key not in photos:
        raise SystemExit(f'no camera for photo {key}: {" ".join(photos)}')
    w = window(photos[key], part, width, cell)
    pic = cut(photos[key], w, gamma)
    cells = [pic]
    if items is not None:
        b = soft.draw(items, w, look.get('skip', ()), look.get('only'), ss)
        model = soft.finish(soft.shade(items, b, look.get('mode', 'paint'), look.get('colour')), ss, look.get('mode', 'paint') in ('paint', 'clay'))
        if over:
            o = pic.copy()
            a, d = outlines(items, b, ss)
            o[d], o[a] = (255, 220, 0), (255, 0, 0)
            cells.append(o)
        cells.append(model)
    if lines:
        pic = cells[1] if over else pic.copy()
        draw_lines(pic, w, lines, None if items is None else b['near'][::ss, ::ss])
        cells[1 if over else 0] = pic
    cells[0] = cells[0].copy()
    cv2.putText(cells[0], f'{key} x{w.zoom:.2f}', (8, 24), 0, .7, (255, 0, 0), 2, cv2.LINE_AA)
    return soft.sheet(cells, 1 if under else len(cells), gap=4)


if __name__ == '__main__':
    a = soft.common(argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter))
    a.set_defaults(skip='pane,lamp_cover')
    a.add_argument('id')
    a.add_argument('out')
    a.add_argument('crops', nargs='+')
    a.add_argument('--width', type=int, default=900)
    a.add_argument('--cell')
    a.add_argument('--cols', type=int, default=1)
    a.add_argument('--gamma', type=float, default=1.0)
    a.add_argument('--lines')
    a.add_argument('--cams', help='another file of cameras')
    for flag in ('--over', '--under', '--alone'):
        a.add_argument(flag, action='store_true')
    a = a.parse_intermixed_args()
    s = Subject(a.id)
    photos = camera.load(s, a.cams)
    items = None if a.alone else soft.scene(a.src, s)
    cell = tuple(map(int, a.cell.split('x'))) if a.cell else (a.width, a.width * 2 // 3)
    ims = [compare(s, photos, items, c, a.width, cell, a.over, lines_of(s, a.lines) if a.lines else None, a.gamma, a.under, **soft.options(a)) for c in a.crops]
    im = soft.sheet(ims, a.cols)
    out = s.out(a.out)
    soft.save(out, im)
    print(out, im.shape)
