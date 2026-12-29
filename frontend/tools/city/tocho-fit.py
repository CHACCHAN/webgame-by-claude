"""Reconstruct three views of the Assembly Building and the hotel.

The only inputs here are the landmark measurements and survey data. Run
in the fit service, without a photograph or a network connection. Height
is absolute and azimuth turns clockwise from the plaza's own east axis.
"""
import math

import numpy as np
from scipy.optimize import least_squares


# Building east, south, elevation (metres), original photograph x, y (pixels).
# The outer two pairs at the lower edge are solved with the camera in TP00.
EAST = np.array([
    [92.18, 16.25, 70.5, 383, 424], [92.16, 9.55, 70.5, 665, 427],
    [92.11, -8.83, 70.5, 1366, 429], [92.09, -16.32, 70.5, 1649, 428],
    [88.46, 25.73, 70.5, 109, 507], [88.17, -26.11, 70.5, 1920, 512],
    [92.16, 9.55, 65.7, 645, 552], [92.11, -8.83, 65.7, 1382, 557],
    [92.18, 16.25, 55, 249, 914], [92.09, -16.32, 55, 1785, 918],
])
WEST = np.array([
    [52.63, 0, 70.5, 1242, 486], [59.7, 20.6, 70.5, 1673, 565],
    [61.06, -21.59, 70.5, 818, 580], [61.3, 25.44, 70.5, 1739, 556],
    [61.14, -25.96, 70.5, 751, 565],
    [153.95, -43.07, 203.2, 965, 53], [154.57, 14.89, 203.2, 1336, 49],
    [162.42, -66.11, 203.2, 838, 102], [179.88, 21.34, 165.7, 1368, 366],
    [180.08, 62.02, 165.7, 1610, 363],
])
HOTEL = np.array([
    [154.57, 14.89, 203.2, 533, 280], [153.95, -43.07, 203.2, 246, 850],
    [172.17, 14.84, 203.2, 730, 485], [179.88, 21.34, 165.7, 844, 920],
    [180.08, 62.02, 165.7, 1289, 455], [190.97, 61.97, 165.7, 1377, 587],
    [208.68, 61.88, 165.7, 1501, 780],
])
SIZE = [(2000, 1500), (2500, 1698), (1639, 2500)]


def project(points, camera, size):
    x, z, h, az, pitch, roll, focal, shift, k = camera[:9]
    c, s = np.cos(az), np.sin(az)
    v, w = np.cos(pitch), np.sin(pitch)
    basis = np.array([[c * v, s * v, w], [-s, c, 0], [-c * w, -s * w, v]])
    d, u, t = basis @ (np.asarray(points) - [x, z, h]).T
    a = (u * np.cos(roll) + t * np.sin(roll)) / d
    b = (u * np.sin(roll) - t * np.cos(roll)) / d
    f = focal * (1 + k * (a * a + b * b))
    return np.array([size[0] / 2 + a * f, size[1] / 2 + shift + b * f]).T


def east_rim(params):
    # Centre the notch and the two projecting shoulders on the common axis.
    first, second, wide, notch, side = params[9:]
    ref = EAST.copy()
    ref[6:8, 2], ref[8:10, 2] = first, second
    ref[:4, 1] = [wide, notch, -notch, -wide]
    ref[4:6, 1] = [side, -side]
    return ref


def fit(label, size, reference, init, prior, bounds=(-np.inf, np.inf)):
    def error(p):
        landmarks = reference(p)
        return (project(landmarks[:, :3], p, size) - landmarks[:, 3:]).ravel()

    result = least_squares(lambda p: np.r_[error(p), prior(p)], init, bounds=bounds, max_nfev=10000)
    if not result.success:
        raise RuntimeError(result.message)
    p = result.x
    residual = error(p)
    rms = np.sqrt(np.mean(residual ** 2))
    peak = np.max(np.abs(residual))
    print(label, p, 'RMS %.3f px, max %.3f px' % (rms, peak))
    print('nominal vertical field %.3f deg' % np.degrees(2 * np.arctan(size[1] / (2 * p[6]))))
    assert rms < 7 and peak < 13
    return p[:9]


def cameras():
    # The pack constrains the width of the projection and the two wings.
    east = fit('TP00', SIZE[0], east_rim,
               [122, 0, 41, math.pi, .56, .003, 1400, 0, 0, 65.7, 55, 16.3, 9.2, 25.9],
               lambda p: [(p[2] - 41.5) * 4, p[7] * .5, p[8] * 200, (p[11] - 16.29) * 20,
                          (p[12] - 9.19) * 20, (p[13] - 25.92) * 20])
    west = fit('TP02', SIZE[1], lambda _: WEST,
               [1, 0, 46, 0, .21, 0, 1230, 0, 0],
               lambda p: [p[7] / 28, p[8] * 330, (p[2] - 45) * 5],
               ([-20, -10, 40, -.2, -.2, -.08, 800, -280, -.08],
                [25, 10, 51, .2, .4, .08, 1800, 280, .08]))
    # Near-parallel vertical edges constrain pitch and roll. TP04 has a large shift.
    hotel = fit('TP04', SIZE[2], lambda _: HOTEL,
                [105, 104, 40, -.83, .001, 0, 1420, 1130, 0],
                lambda p: [(p[2] - 40) * 5, p[8] * 1800, p[4] * 1000, p[5] * 1300],
                ([0, 62, 35, -1.56, -.2, -.12, 800, 600, -.1],
                 [154, 260, 45, 0, .7, .12, 5000, 1350, .1]))
    return east, west, hotel


def heights(camera, size, east, u, readings):
    def invert(v):
        def residual(p):
            return project([east, *p], camera, size) - [u, v]
        return least_squares(residual, [0, 58]).x[1]

    return np.array([invert(v) for v in readings])


def plaza_entry(west):
    # TP02. The photographed column bases lie around the original plaza
    # arc (measured independently from 32 plan vertices, sigma = .434 m).
    feet = [(167, 1325), (360, 1312), (536, 1298), (699, 1290), (842, 1283),
            (1650, 1284), (1800, 1289), (1960, 1300), (2145, 1312), (2335, 1325)]

    def point(uv, z):
        return least_squares(lambda p: project([*p, z], west, SIZE[1]) - uv, [58, 0]).x

    # A side-to-side term absorbs the residual camera roll. This is
    # a photographic datum only and does not alter the game terrain.
    def rim(uv, p):
        z, tilt = p
        return least_squares(lambda q: project([*q, z + q[1] * tilt], west, SIZE[1]) - uv, [58, 0]).x

    def radii(p):
        return np.array([np.linalg.norm(rim(uv, p)) for uv in feet])

    params = least_squares(lambda p: radii(p) - 58.507, [35.2, 0]).x
    z = params[0]
    rms = np.sqrt(np.mean((radii(params) - 58.507) ** 2))
    print('Plaza reference plane', params, 'column base RMS in plan (m)', rms)
    assert rms < .8
    for label, picks in [('jambs', [(863, 1282), (1622, 1282)]),
                          ('columns', [(1023, 1279), (1472, 1279)]),
                          ('doors', [(1082, 1248), (1417, 1248)])]:
        print(label, np.array([rim(uv, params) for uv in picks]))
    # Midpoints between the two narrow dark strips framing a light band.
    # The third and fourth columns are not constrained to be mirror images.
    spokes = [[1294, 1111.5, 1244.5, 1377.5], [1328, 1107.5, 1243.5, 1381.5],
              [1350, 1104, 1244, 1383.5], [1384, 1099.5, 1243, 1387.5],
              [1431, 1094, 1242.5, 1391.5], [1474, 1087, 1242, 1399.5],
              [1554, 1078, 1237.5, 1402.5], [1622, 1066, 1234.5, 1409],
              [1678, 1059, 1234, 1419.5]]
    points = np.array([[rim((u, v), params) for u in row] for v, *row in spokes])
    angles = np.arctan2(points[:, :, 1], points[:, :, 0])
    gap = np.degrees(.5 * (angles[:, 2] - angles[:, 0]))
    print('TP02 three spokes (deg) mean, stdev', np.degrees(angles).mean(axis=0), np.degrees(angles).std(axis=0))
    print('TP02 paving pitch (deg) mean, stdev', gap.mean(), gap.std())
    assert 5.35 < gap.mean() < 5.6 and gap.std() < .09
    for u, vs in [(1237, [1298, 1307, 1310, 1318, 1365, 1494, 1506, 1520, 1536]),
                  (845, [1314, 1328, 1376, 1498, 1508, 1518, 1533])]:
        print('TP02 band radii (m) at', u, np.array([np.linalg.norm(rim((u, v), params)) for v in vs]))
    # Allow for uncertainty of a plinth under the doors or a sloping apron.
    for h in (z - .25, z, z + .25):
        print('Centreline east at door feet, reference plane %+.2f m' % (h-z), point((1244, 1248), h)[0])


if __name__ == '__main__':
    np.set_printoptions(suppress=True, precision=3)
    e, w, k = cameras()
    plaza_entry(w)
    print('East oculus and parapet', heights(e, SIZE[0], 91.37, 1014, [447, 478, 553]))
    print('East projections', heights(e, SIZE[0], 92.15, 1014,
                                      [428, 482, 553, 613, 694, 744, 758, 844, 914, 1073, 1153, 1285, 1378]))
    print('East side vents', heights(e, SIZE[0], 88.27, 1664,
                                    [590, 607, 616, 661, 675, 695, 712, 728, 741, 786]))
    print('West oculus and soffit', heights(w, SIZE[1], 52.63, 1241, [538, 561, 585, 620]))
    print('West glazing', heights(w, SIZE[1], 58.5, 1244,
                                  [691, 733, 778, 814, 859, 897, 945, 986, 1026, 1074, 1134, 1172, 1271]))
