"""Measure traced silhouettes in solved views against a delivered GLB (see decode.cjs).

At each hand-picked outline point, intersect the local outward normal with the
projected triangle edges of car0. Scale by depth/f at the outside intersection.
A positive error means the model is outside the photograph. A projected cm is
*not* a bound on the 3-D error. Measurements include the skirt and blade.
"""
import argparse
from pathlib import Path
import json
import numpy as np
from solve import HERE, OBS, project


def profile(cam, size, tri, trace):
    uv, z = project(cam, tri, size)
    q = np.array(trace, float)
    t = np.gradient(q, axis=0)
    t /= np.linalg.norm(t, axis=1)[:,None]
    normals = t[:,::-1] * [1, -1]
    if np.sum(q[:-1,0]*q[1:,1] - q[1:,0]*q[:-1,1]) + q[-1,0]*q[0,1] - q[0,0]*q[-1,1] < 0:
        normals = -normals
    flat = np.dstack((uv, z))
    a, b = flat.reshape(-1,3), np.roll(flat, -1, axis=1).reshape(-1,3)
    mid = (a[:,:2] + b[:,:2]) * .5
    half = abs(a[:,:2] - b[:,:2]) * .5
    hit = []
    for p, n, tangent in zip(q, normals, t):
        # Filter by edge bounds before intersecting the normal line.
        mask = (np.abs((mid - p) @ tangent) <= half @ abs(tangent))
        A, B = a[mask], b[mask]
        u, v = (A[:,:2]-p) @ tangent, (B[:,:2]-p) @ tangent
        ok = ((u > 0) != (v > 0))
        A, B, f = A[ok], B[ok], (u[ok]/(u[ok]-v[ok]))[:,None]
        xy = A[:,:2] + f*(B[:,:2] - A[:,:2])
        depth = 1/((1-f[:,0])/A[:,2] + f[:,0]/B[:,2])
        dist = (xy-p) @ n
        if not len(dist):
            raise ValueError(f'normal missed the model at {p}')
        j = dist.argmax()
        hit.append([*xy[j], depth[j], dist[j] * depth[j] / cam[6] * 100])
    return np.array(hit)


def crop_score(cam, v, tri, photo=None, overlay=None):
    """Compare the portion in front of the chord joining the two ends of
    the hand trace. Both masks use that cut, not a full-consist IoU."""
    import cv2 as cv
    cv.setNumThreads(2)
    x, y, w, h = v['crop']
    trace = np.asarray(v['outline'], np.int32) - [x, y]
    uv, _ = project(cam, tri, v['size'])
    uv = np.rint(uv - [x, y]).astype(np.int32)
    reference = np.zeros((h,w), np.uint8)
    model = np.zeros_like(reference)
    cv.fillPoly(reference, [trace.astype(np.int32)], 1)
    for face in uv:
        cv.fillConvexPoly(model, face, 1)
    yy, xx = np.ogrid[:h, :w]
    start, end = trace[0], trace[-1]
    dx, dy = end - start
    distance = (xx-start[0])*dy-(yy-start[1])*dx
    middle = trace[len(trace)//2]
    valid = distance * np.sign(distance[middle[1],middle[0]]) >= 0
    if photo and overlay:
        img = cv.resize(cv.imread(str(photo)), tuple(v['size']), interpolation=cv.INTER_AREA)[y:y+h, x:x+w]
        for mask, colour in ((reference,(70,255,60)), (model,(245,30,210))):
            edge = (mask - cv.erode(mask, np.ones((3,3),np.uint8))) & valid
            img[edge>0] = colour
        cv.imwrite(str(overlay), img)
    return ((reference & model) * valid).sum() / ((reference | model) * valid).sum()


def trace_distances(trace, other):
    """Point to nearest segment, every half pixel along an open trace."""
    trace, other = np.asarray(trace, float), np.asarray(other, float)
    arc = np.r_[0., np.cumsum(np.linalg.norm(np.diff(trace, axis=0), axis=1))]
    pts = np.stack([np.interp(np.arange(0, arc[-1], .5), arc, c) for c in trace.T], axis=1)
    seg = np.diff(other, axis=0)
    delta = pts[:, None] - other[:-1]
    u = np.sum(delta * seg, axis=2) / np.sum(seg * seg, axis=1)
    return np.linalg.norm(delta - np.clip(u, 0, 1)[:, :, None] * seg, axis=2).min(axis=1)


def compare(tri, verbose=False, photos=None, overlays=None):
    if overlays:
        overlays.mkdir(parents=True, exist_ok=True)
    cams = json.loads((HERE/'bundle.json').read_text())['cameras']
    tri = tri[tri[:,:,2].min(axis=1) < 17]
    errors, metrics = {}, {}
    for i, v in OBS.items():
        hit = profile(cams[i], v['size'], tri, v['outline'])
        e = hit[:,3]
        iou = crop_score(cams[i], v, tri, photos and photos/f'{int(i):02d}.jpg', overlays and overlays/f'{i}.png')
        px95 = np.percentile(np.linalg.norm(hit[:,:2]-v['outline'], axis=1),95)
        metrics[i] = f'ROI IoU {iou:.4f}   p95 {px95:5.2f} px  {np.percentile(abs(e),95)/3.35:.2f}% of width'
        if verbose:
            print(i, ' '.join(str(round(x)) for x in e))
            if 'repeat' in v:
                a, b = v['outline'], v['repeat']
                d = np.r_[trace_distances(a, b), trace_distances(b, a)] * 1920 / v['size'][0]
                e2 = abs(profile(cams[i], v['size'], tri, b)[:, 3])
                print(f'{i} repeat n={len(b)}  traces p95 {np.percentile(d,95):.2f} px at 1920  '
                      f'|cm| mean {e2.mean():.2f} p95 {np.percentile(e2,95):.2f} max {e2.max():.2f}')
        errors[i] = e
    for i,e in [*errors.items(), ('all',np.concatenate(list(errors.values())))]:
        print(f'{i:3s} n={len(e):3d}   |cm|  mean {abs(e).mean():5.2f}   p95 {np.percentile(abs(e),95):5.2f}   max {abs(e).max():5.2f}', metrics.get(i, ''))
    return errors


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('mesh', help='path to decoded .glb.bin')
    ap.add_argument('-v', action='store_true')
    ap.add_argument('--photos', type=Path)
    ap.add_argument('--overlays', type=Path)
    args = ap.parse_args()
    compare(np.fromfile(args.mesh, np.float32).reshape(-1,3,3), args.v, args.photos, args.overlays)
