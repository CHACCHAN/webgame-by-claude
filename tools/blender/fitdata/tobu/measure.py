"""Estimate the three hood positions on 31603. Run with python3 in models.
Coordinates in the 1320 px wide view of the original region (371,1769,2865,1025).
Keep the principal point of the original 5306 x 3537 frame.
"""
import cv2
import numpy as np

# Near-side door corners, clockwise from the top forward corner.
world, pixels = [], []
for z, corners in zip((7.23, 2.41, -2.41, -7.23), (
        [(310, 280), (380, 272), (394, 436), (325, 449)],
        [(539, 249), (601, 241), (614, 392), (552, 402)],
        [(744, 222), (798, 215), (809, 355), (755, 364)],
        [(924, 198), (974, 192), (985, 324), (935, 333)])):
    for (dz, y), uv in zip(((.65, 2.98), (-.65, 2.98), (-.65, 1.13), (.65, 1.13)), corners):
        world.append([1.385, y, z + dz])
        pixels.append(uv)
for x, y, u, v in [(0, 3.39, 106, 269), (0, 3.68, 107, 247),
                   (-.90, 1.44, 55, 436), (.90, 1.44, 186, 431)]:
    world.append([x, y, 9.80 - .04 * (x / 1.385)**2])
    pixels.append((u, v))
world, pixels = np.array(world), np.array(pixels, float)


def fit(f):
    k = np.array([[f, 0, (2653-371)*1320/2865], [0, f, 0], [0, 0, 1.]])
    ok, r, t = cv2.solvePnP(world, pixels, k, None)
    assert ok
    uv = cv2.projectPoints(world, r, t, k, None)[0][:, 0]
    rot = cv2.Rodrigues(r)[0]
    eye = -rot.T @ t[:, 0]
    err = np.sqrt(np.mean(np.sum((uv-pixels)**2, axis=1)))
    return err, eye, rot, k


if __name__ == '__main__':
    f = min(range(1400, 14000, 5), key=lambda f: fit(f)[0])
    err, eye, rot, k = fit(f)
    print('rms px', err, 'eye', eye, 'lens px', f, 'axes', rot)
    uvw = (world-eye) @ rot.T @ k.T
    print(np.round(uvw[:, :2]/uvw[:, 2:] - pixels, 1))
    # Intersect rays with the plane of the near side, estimating width from the end.
    # Include the initial side estimate and the width from 31607 above.
    for x in (.78, .83, .90, 1.0):
        for a, b in [((337, 209), (466, 194)), ((552, 184), (668, 169)), ((769, 160), (870, 146))]:
            rays = rot.T @ np.linalg.inv(k) @ np.array([(*a, 1), (*b, 1)]).T
            p = eye[:, None] + rays * (x - eye[0]) / rays[0]
            print('x, y, z, length', x, p[1].round(3), p[2].round(3), round(p[2, 0]-p[2, 1], 3))
