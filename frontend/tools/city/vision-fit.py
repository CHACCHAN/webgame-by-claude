"""Estimate cabinet heights, curve proportions and viewpoints from the
manually sighted correspondences in docs/realism/vision-screens.md.
From frontend in fit: "$PY" tools/city/vision-fit.py
No image files are read. Pixel centres are in a 1:4 preview, starting at
the top left. Metres here are those of the photographs, before fitting
the whole cabinet to the game's simplified outline. No camera distortion
model, no guarantee of absolute geolocation.
"""
import numpy as np
from scipy.optimize import least_squares


def bend(s, tangent, radius):
    """Left to right, metres of skin, one quarter turn around the corner."""
    s = np.atleast_1d(s)
    q = s - tangent
    a = np.clip(q / radius, 0, np.pi / 2)
    u = tangent + np.minimum(q, 0) + radius * np.sin(a)
    v = radius * (np.cos(a) - 1) - np.maximum(q - radius * np.pi / 2, 0)
    return u, v


def flat(s, *_):
    return np.atleast_1d(s), np.zeros_like(np.atleast_1d(s))


def fit(label, spec, corners, foot, params, limits, guess, model, ribbons=()):
    w, h, mm, sw, sh = spec
    focal = np.hypot(w, h) * mm / np.hypot(36, 24)

    def residual(p, prior=True):
        x, z, yaw, pitch, roll, f, centre, *shape = p
        slope, edges = model(sw, shape)
        alpha, beta, rho = np.deg2rad([yaw, pitch, roll])

        def screen(s, y):
            u, v = slope(s, *shape[:2])
            u, v = u - x, v - z
            forward = u * np.sin(alpha) - v * np.cos(alpha)
            horiz = u * np.cos(alpha) + v * np.sin(alpha)
            rise = y - 1.6
            up = rise * np.cos(beta) - forward * np.sin(beta)
            depth = forward * np.cos(beta) + rise * np.sin(beta)
            return np.array([
                w / 2 + f * (horiz * np.cos(rho) + up * np.sin(rho)) / depth,
                h / 2 - f * (up * np.cos(rho) - horiz * np.sin(rho)) / depth,
            ])

        err = []
        for y, points in zip([centre + sh / 2, centre - sh / 2], corners):
            err.extend((screen(edges, y).T - points).flatten())

        # Ground contacts are seen through trees, railings and people. The
        # plane directly under the face can differ from the recessed doors.
        def along(points, y):
            left = 0 if label != 'square' else -2
            right = 52.8 if label == 'avenue' else sw
            xx, yy = screen(np.linspace(left, right, 400), y)
            return [np.interp(i, xx, yy) - j for i, j in points]

        if ribbons:
            err.extend(along(ribbons, centre - sh / 2 - 1.28))
        feet = along(foot, 0)
        if not prior:
            return np.array(err), np.array(feet)
        # The outline in the supplied survey fixes the radius more
        # reliably than any single photograph. Use the display's outside
        # radius, including standoff. See vision-walls.ts.
        if label == 'avenue':
            err.append((shape[1] - 24.68) * 14)
        if label == 'corner':
            err.append((shape[1] - 2.70) * 14)
        # A modest prior from 35 mm equivalent EXIF, and a level camera.
        return np.r_[err, np.array(feet) / 2.5, (f / focal - 1) * 48, roll]

    lo, hi = limits
    solve = least_squares(residual, [*guess, 0, focal, *params],
                          bounds=([-100, 2, -80, -5, -5, focal * .78, *lo],
                                  [150, 180, 80, 50, 5, focal * 1.22, *hi]),
                          x_scale="jac", loss="soft_l1", f_scale=2.0)
    err, feet = residual(solve.x, False)
    print(label, 'camera u,v yaw pitch roll focal / centre / profile',
          list(np.round(solve.x, 3).tolist()))
    print('   screen rms per axis, peak and feet residuals [px at 1:4]',
          round(np.sqrt(np.mean(err**2)), 2), round(abs(err).max(), 2),
          np.round(feet, 2))


fit('square', (864, 648, 20, 12.806, 7.204),
    [[(388, 243), (515, 236)], [(388, 313), (517, 308)]],
    [(394, 438), (500, 441)], [16.0], ([10], [26]), [0, 47, 5, 13],
    lambda w, _: (flat, [0, w]))

# For the shorter return on the left, turn the *same* curve by 90 degrees.
# The camera's u is measured along the entry wall, v along the long façade.
fit('corner', (1368, 912, 27, 18.96, 8.16),
    [[(517, 250), (869, 349)], [(507, 455), (872, 519)]],
    [(556, 866), (783, 867)], [18, .5, 2.6],
    ([10, .05, 1.1], [26, 1.65, 3.8]), [31, 20, -46, 20],
    lambda w, _: (bend, [0, w]))

fit('avenue', (756, 1008, 29, 13.12, 7.36),
    [[(206, 518), (306, 494), (355, 484), (506, 477), (565, 484), (656, 511)],
     [(201, 589), (303, 568), (355, 564), (509, 560), (568, 565), (662, 587)]],
    [(226, 810), (464, 814), (635, 816)], [24, 22, 15, 2.3],
    ([16, 11, 8, 1], [31, 28, 26, 4.2]), [66, 52, -39, 17],
    lambda w, p: (bend, [p[2], p[2] + w, 26.4 - w / 2, 26.4 + w / 2,
                         52.8 - p[2] - w, 52.8 - p[2]]),
    [(193, 609), (300, 594), (450, 581), (626, 592), (660, 604)])
