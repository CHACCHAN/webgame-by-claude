"""
gate.py <id> [photo …] [--src glb] [--cams file] [--masks folder] [--lift m] [--skip popup,…]: the model's outline against the outline in the
photographs, through their solved cameras: the number a shape is accepted by. For any family.

Masks: fitdata/<id>/masks/<photo>.png (white = the subject, black = not, grey 128 = not judged: people in front, the ground's
line), drawn by hand (mask.py here, or tanks/fitdata/tools/handmask.py), never grown from the model's own outline: such a mask agrees with
the model's mistakes. Cameras: camera.py's (the older fits' too: tanks with turret and gun turned as in each photo).

Per photo:  IoU   overlap / union on the judged pixels
            p95   95 % of the outline lies nearer than this, the worse of both directions (model → photo, photo → model): px, cm, % of the width
            where the outline is off for a stretch: + = the model is too large there
A good number: p95 under 1 % of the width in the long-lens photos and IoU over 0.95. Two people drawing the same mask differ
by about 0.5 %: below that the gate says nothing more, look at lines and light instead.
The whole upper outline off by the same few centimetres in every photo is no shape: the car stands higher or lower on its
springs than the photographed one. --lift -0.02 measures it 2 cm lower over its wheels.
Holes (between a wing and the tail, a mirror and the door) count only where model AND mask have them; the others are named.
Writes FIT_HOME/<id>/gate/<photo>.jpg (photo, the mask's outline green, the model's red, unjudged dark) and gate.json.
"""
import argparse
import json
import math

from subject import Subject
import cv2
import numpy as np

import camera
import soft


def silhouette(tri, W, H):
    """filled triangles (n, 3, 2) in pixels"""
    m = np.zeros((H, W), np.uint8)
    for t in np.round(tri * 8).astype(np.int32):
        cv2.fillConvexPoly(m, t, 255, shift=3)
    return m > 0


def _holes(shape):
    """[pixels] of the places enclosed by a shape"""
    n, lab = cv2.connectedComponents((~shape).astype(np.uint8), connectivity=4)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    return [lab == i for i in range(1, n) if i not in edge]


def _edge(shape):
    return cv2.morphologyEx(shape.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0


def compare(model, truth, judged=None, least=30):
    """two shapes (bool pictures) → numbers, outlines, and the holes only one of them has"""
    judged = np.ones(model.shape, bool) if judged is None else judged
    iou = (model & truth & judged).sum() / max(((model | truth) & judged).sum(), 1)
    a, b, alone = model.copy(), truth.copy(), []
    ha, hb = _holes(model), _holes(truth)
    for mine, other, shape, who in ((ha, hb, a, 'model'), (hb, ha, b, 'photo')):
        for h in mine:
            if not any((h & o).sum() > 0.2 * min(h.sum(), o.sum()) for o in other):  # an inner edge only one of them has
                shape[h] = True
                if h.sum() >= least and (h & judged).any():
                    y, x = np.nonzero(h)
                    alone.append((who, int(h.sum()), int(x.mean()), int(y.mean())))
    inside = cv2.erode(judged.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    ea, eb = _edge(a), _edge(b)
    to = lambda e: cv2.distanceTransform((~e).astype(np.uint8), cv2.DIST_L2, 5)
    da, db = to(eb)[ea & inside], to(ea)[eb & inside]
    p = lambda d, q: float(np.percentile(d, q)) if len(d) else 0.0
    xs = np.flatnonzero(truth.any(0))
    width = max(int(xs[-1] - xs[0]), 1) if len(xs) else 1
    return dict(iou=float(iou), mean=float(np.concatenate([da, db]).mean()) if len(da) + len(db) else 0.0, p95=max(p(da, 95), p(db, 95)), width=width, alone=alone,
                model_edge=ea & inside, truth_edge=eb & inside, off=np.where(ea & inside, to(eb), 0) * np.where(b, -1, 1))


def stretches(r, limit, count=3):
    """the longest stretches of the model's outline farther off than `limit` px: (px long, mean signed px, u, v)"""
    n, lab = cv2.connectedComponents((np.abs(r['off']) > limit).astype(np.uint8), connectivity=8)
    out = []
    for i in range(1, n):
        y, x = np.nonzero(lab == i)
        out.append((len(x), float(r['off'][y, x].mean()), int(x.mean()), int(y.mean())))
    return sorted(out, key=lambda o: -abs(o[0] * o[1]))[:count]


def posed(items, pose, axis):
    """a tank's turret and gun as they stand in a photo: about the traverse axis x = 0, z = tz and the trunnions (gy, gz)"""
    if not pose or 'psi_deg' not in pose:
        return items
    psi, th = math.radians(pose['psi_deg']), math.radians(pose['theta_deg'])
    out = []
    for P, N, T, mat, part, node in items:
        if node.startswith(('gun', 'turret')) or '/gun' in node or '/turret' in node:
            P = P.copy()
            if 'gun' in node:
                y, z = P[:, 1] - axis['gy'], P[:, 2] - axis['gz']
                P[:, 1], P[:, 2] = math.cos(th) * y + math.sin(th) * z + axis['gy'], -math.sin(th) * y + math.cos(th) * z + axis['gz']
            x, z = P[:, 0].copy(), P[:, 2] - axis['tz']
            P[:, 0], P[:, 2] = math.cos(psi) * x + math.sin(psi) * z, -math.sin(psi) * x + math.cos(psi) * z + axis['tz']
        out.append((P, N, T, mat, part, node))
    return out


def outline_of(items, photo, W, H, lift=0.0):
    """the model's silhouette in a photograph drawn W × H; lift: its body so much higher over its wheels"""
    s, k = np.zeros((H, W), bool), W / photo.W
    for it in items:
        if len(it[2]):
            uv, t = photo.place(it[0] + [0, 0 if soft.rolls(it) else lift, 0], not soft.rolls(it))
            tri = it[2][(t[it[2]] > 0.3).all(1)]
            s |= silhouette(uv[tri] * k, W, H)
    return s


def run(s, only=(), src='glb', cams=None, masks=None, lift=0.0, skip=(), say=print):
    from pathlib import Path
    raw, photos, items = camera.read(s, cams), camera.load(s, cams), soft.scene(src, s)
    items = [i for i in items if i[3] != 'pane' and not any(i[5].startswith(n) or n in i[3:5] for n in skip)]
    folders = [Path(masks)] if masks else [s.data / 'masks', s.work / 'masks']
    out, rows = s.work / 'gate', {}
    out.mkdir(parents=True, exist_ok=True)
    for key, p in photos.items():
        path = next((f for d in folders for f in (d / f'{key}.png', d / f'mask_{key}.png') if f.exists()), None)
        if path is None or (only and key not in only):
            continue
        m = cv2.imread(str(path), 0)
        H, W = m.shape
        truth, judged = m > 200, (m > 200) | (m < 60)
        model = outline_of(posed(items, (raw.get('pose') or {}).get(key), raw.get('axis')), p, W, H, lift)
        r = compare(model, truth, judged)
        cm = p.mm() / 10 * p.W / W
        rows[key] = dict(iou=round(r['iou'], 4), mean_px=round(r['mean'], 2), p95_px=round(r['p95'], 2), p95_cm=round(r['p95'] * cm, 1), p95_pct=round(100 * r['p95'] / r['width'], 2), unjudged=round(float((~judged).mean()), 3))
        q = rows[key]
        say(f"{key:6s} IoU {q['iou']:.3f}  p95 {q['p95_px']:5.1f} px = {q['p95_cm']:4.1f} cm = {q['p95_pct']:.2f} % of the width  (mean {q['mean_px']:.1f} px, not judged {100 * q['unjudged']:.0f} %)")
        for n, off, x, y in stretches(r, max(2.0, 0.006 * r['width'])):
            say(f'         {off * cm:+5.1f} cm for {n * cm / 100:.2f} m at ({x}, {y})')
        for who, n, x, y in r['alone'][:4]:
            say(f'         a hole of {n} px at ({x}, {y}) only in the {who}: not counted')
        photo = s.photo(key)
        im = cv2.resize(cv2.imread(str(photo)), (W, H), interpolation=cv2.INTER_AREA) if photo else np.where(truth[..., None], 90, 40).astype(np.uint8).repeat(3, 2)
        im[~judged] = (im[~judged] * .35).astype(np.uint8)
        for e, ink in ((r['truth_edge'], (60, 230, 60)), (r['model_edge'], (40, 40, 255))):
            im[cv2.dilate(e.astype(np.uint8), np.ones((2, 2), np.uint8)) > 0] = ink
        cv2.imwrite(str(out / f'{key}.jpg'), im, [cv2.IMWRITE_JPEG_QUALITY, 88])
    if not rows:
        raise SystemExit('no photograph has both a camera and a mask: mask.py')
    mean = {k: float(np.mean([r[k] for r in rows.values()])) for k in ('iou', 'p95_cm', 'p95_pct')}
    say(f"mean   IoU {mean['iou']:.3f}  p95 {mean['p95_cm']:.1f} cm = {mean['p95_pct']:.2f} %   {len(rows)} photos, pictures in {out}")
    (out / 'gate.json').write_text(json.dumps(rows, indent=1))
    return rows


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('photos', nargs='*')
    a.add_argument('--src', default='glb')
    a.add_argument('--cams')
    a.add_argument('--masks')
    a.add_argument('--lift', type=float, default=0.0)
    a.add_argument('--skip', help='nodes, parts or materials left out: popup (lamps modelled raised, folded in the photo), driver, …')
    a = a.parse_intermixed_args()
    run(Subject(a.id), a.photos, a.src, a.cams, a.masks, a.lift, a.skip.split(',') if a.skip else ())
