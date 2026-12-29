"""Measure the facades east of the railway bridge and at the Shinjuku-sanchome crossing without copying photo pixels.

In frontend, in models: python3 -I tools/city/yasukuni-fit.py [department|oiwake|marue|southeast]
Camera xyz in town metres, heading from +x towards +z, pitch up, focal in px.
"""
import argparse
import json
from math import atan, cos, degrees, hypot, sin, tan
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3] / 'docs/realism'


def fit(desc):
    width, height = desc['size']
    points = np.asarray(desc['points'], dtype=float)

    def residual(q):
        x, y, z, yaw, pitch, f = q
        u, v, t = points[:, 0] - x, points[:, 1] - y, points[:, 2] - z
        ahead = cos(yaw)*u + sin(yaw)*t
        scale = f / (cos(pitch)*ahead + sin(pitch)*v)
        px = width/2 + scale*(cos(yaw)*t - sin(yaw)*u)
        py = height/2 - scale*(cos(pitch)*v - sin(pitch)*ahead)
        return (np.column_stack([px, py]) - points[:, 3:]).ravel()

    q = np.asarray(desc['initial'], dtype=float)
    steps = np.eye(len(q))[desc['free']]
    err = residual(q)
    damping = .0002
    for _ in range(80):
        jac = np.column_stack([(residual(q + d*1e-6) - err)*1e6 for d in steps])
        lhs = jac.T @ jac
        move = np.linalg.solve(lhs + damping*np.diag(lhs.diagonal()), jac.T @ err)
        new = q - move @ steps
        diff = residual(new)
        if diff @ diff < err @ err:
            q, err = new, diff
            damping *= .45
        else:
            damping *= 5
        if damping > 1e5 or np.linalg.norm(move) < 1e-8:
            break
    return q, err.reshape(-1, 2)


def grid(spec):
    """Recover spacing on a wall from a perspective-corrected photograph."""
    span, height = spec['metres']
    system = []
    for (x, y), (u, v) in zip(spec['corners'], [(0, height), (0, 0), (span, height), (span, 0)]):
        system.append([x, y, 1, 0, 0, 0, -u*x, -u*y, u])
        system.append([0, 0, 0, x, y, 1, -v*x, -v*y, v])
    system = np.asarray(system)
    uv = np.linalg.solve(system[:, :8], system[:, 8])

    def metres(points):
        pixels = np.column_stack((points, np.ones(len(points))))
        projected = pixels @ np.append(uv, 1).reshape(3, 3).T
        return projected[:, :2] / projected[:, 2:]

    for name, points in spec['entrances'].items():
        print(name, 'wall coordinates', np.round(metres(points), 2))
    if 'lights' not in spec:
        return
    measured = metres(spec['lights'])
    pitch = np.asarray(spec['pitch'])
    origin = np.asarray(spec['origin'])
    lattice = np.rint((measured - origin) / pitch).astype(int)
    assert len(np.unique(lattice, axis=0)) == len(lattice)
    error = np.sqrt(np.mean((measured - (origin + pitch * lattice))**2, axis=0))
    print(len(lattice), 'lights, x and y RMS (m)', np.round(error, 3))
    print('grid positions', lattice.ravel().tolist())


def measure(label, spec):
    (x, y, z, yaw, pitch, f), errors = fit(spec)
    w, h = spec['size']
    norms = np.linalg.norm(errors, axis=1)
    print(label, len(norms), 'marks, RMS %.3f px, peak %.3f px' %
          (np.sqrt(np.mean(norms**2)), norms.max()))
    print('  camera %.3f %.3f %.3f, heading %.3f°, tilt %.3f°, focal %.3f px' %
          (x, y, z, degrees(yaw), degrees(pitch), f))
    # Compare with the camera actually requested in the game. Keep the
    # image height when going from a photograph to a 16:9 canvas.
    view = spec.get('view', 'bridgefit' if label == 'day' else 'avenuefit')
    eye, aim, opts = next(row[1:] for row in views if row[0] == view)
    dx, dy, dz = np.float64(aim) - np.float64(eye)
    assert np.allclose(np.float64(eye), (x, y, z), rtol=0, atol=.001)
    assert np.linalg.norm([dx/hypot(dx, dz)-cos(yaw), dy/hypot(dx, dz)-tan(pitch),
                           dz/hypot(dx, dz)-sin(yaw)]) < .00003
    assert abs(opts['fov'] - 2*degrees(atan(h/(2*f)))) < .001

    # Intersect a scanline with an upright edge at fixed town x,z.
    for name, a, c, row in spec.get('elevations', []):
        depth = (a-x)*cos(yaw) + (c-z)*sin(yaw)
        level = y + depth*tan(pitch + atan((h/2-row)/f))
        print('  %-14s altitude %.2f m' % (name, level))

    # Intersect a ray with the vertical plane through a wall segment.
    for name, col, row, ax, az, bx, bz in spec.get('panels', []):
        side, up = (col-w/2)/f, (h/2-row)/f
        ahead = cos(pitch) - up*sin(pitch)
        rx = ahead*cos(yaw) - side*sin(yaw)
        rz = ahead*sin(yaw) + side*cos(yaw)
        ux, uz = bx-ax, bz-az
        dist = ((x-ax)*uz - (z-az)*ux)/(rz*ux - rx*uz)
        assert dist > 0
        along = ((x + dist*rx - ax)*ux + (z + dist*rz - az)*uz)/hypot(ux, uz)
        level = y + dist*(sin(pitch) + up*cos(pitch))
        print('  %-14s along %.2f m of %.2f m, altitude %.2f m' %
              (name, along, hypot(ux, uz), level))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('area', nargs='?', choices=['yasukuni', 'department', 'oiwake', 'marue', 'southeast'], default='yasukuni')
    area = parser.parse_args().area
    views = json.loads((ROOT / 'views' / (area + '.json')).read_text())
    for key, data in json.loads((ROOT / area / 'marks.json').read_text()).items():
        if 'grid' in data:
            grid(data['grid'])
        else:
            measure(key, data)
