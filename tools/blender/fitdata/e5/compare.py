"""Measure traced silhouettes in solved views against a delivered GLB (see decode.cjs).

At each hand-picked outline point, intersect the local outward normal with the
projected triangle edges of car0. Scale by depth/f at the outside intersection.
A positive error means the model is outside the photograph. A projected cm is
*not* a bound on the 3-D error. Measurements include the skirt and blade.
"""
import argparse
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
    # A face need only be tested from one side. Collapse repeated edges of triangles.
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


def compare(tri, verbose=False):
    cams = json.loads((HERE/'bundle.json').read_text())['cameras']
    tri = tri[tri[:,:,2].min(axis=1) < 17]
    errors = {}
    for i, v in OBS.items():
        hit = profile(cams[i], v['size'], tri, v['outline'])
        e = hit[:,3]
        if verbose:
            print(i, ' '.join(str(round(x)) for x in e))
        errors[i] = e
    for i,e in [*errors.items(), ('all',np.concatenate(list(errors.values())))]:
        print(f'{i:3s} n={len(e):3d}   |cm|  mean {abs(e).mean():5.2f}   p95 {np.percentile(abs(e),95):5.2f}   max {abs(e).max():5.2f}')
    return errors


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('mesh', help='path to decoded .glb.bin')
    ap.add_argument('-v', action='store_true')
    args = ap.parse_args()
    compare(np.fromfile(args.mesh, np.float32).reshape(-1,3,3), args.v)
