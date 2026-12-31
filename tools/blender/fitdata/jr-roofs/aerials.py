"""Cab fittings. Use the side-view station in stations.py, solve for x
and y separately on the front views. See README for scales and caveats.
"""
import numpy as np
from cameras import fit


# T37 (t370, 1200 px): first passenger doorway at u=243, bogie centres
# at u=196,1003. Do not take this station from the game's front car.
def front(view):
    if view == 't22':
        # 1330 x 887. Outer corners of the four doors, gutter, windscreen,
        # coupling and centre of the roof arch. +Z toward the trailing cab.
        marks = [
            (-1.475, 3.28, -9.70, 477, 302), (-1.475, 3.28, 9.24, 953, 373),
            (0, 3.62, 9.24, 1052, 347), (0, .84, 10., 1072, 555),
            (-.94, 3.32, 9.70, 1001, 372), (.94, 3.32, 9.70, 1137, 367),
            (-1.42, 1.14, 9.64, 974, 529), (1.42, 1.14, 9.64, 1147, 506),
        ]
        for z, a, b, c, d in [
            (-7.41, (510, 324), (539, 329), (512, 435), (542, 441)),
            (-2.47, (620, 344), (651, 350), (625, 459), (655, 465)),
            (2.47, (743, 364), (778, 370), (747, 486), (782, 493)),
            (6.09, (840, 380), (881, 386), (846, 507), (884, 515)),
        ]:
            for sign, top, bot in [(-1, a, c), (1, b, d)]:
                marks.append((-1.475, 2.98, z+.65*sign, *top))
                marks.append((-1.45, 1.14, z+.65*sign, *bot))
        return fit(marks, 1330, 887, low=1000, high=16000)

    # HaE134, 1000 x 750. The train is curved beyond the leading car.
    marks = [
        (1.475, 3.28, -9.70, 722, 380), (1.475, 3.28, 9.24, 516, 371),
        (0, 3.62, 9.24, 376, 341), (0, .84, 10., 363, 614),
        (-.94, 3.32, 9.70, 287, 370), (.94, 3.32, 9.70, 464, 367),
        (-1.41, 1.14, 9.64, 242, 582), (1.41, 1.14, 9.64, 510, 582),
        (1.475, 2.98, 6.09, 575, 399), (1.45, 1.14, 6.09, 575, 564),
        (1.475, 2.98, 2.47, 628, 405), (1.45, 1.14, 2.47, 628, 547),
        (1.475, 2.98, -2.47, 677, 413), (1.45, 1.14, -2.47, 677, 529),
        (1.475, 2.98, -7.41, 716, 417), (1.45, 1.14, -7.41, 716, 516),
    ]
    return fit(marks, 1000, 750, low=1000, high=16000)


def at_station(camera, pixel, station):
    uv = (np.array(pixel)-np.array(camera['size'])/2)/camera['f']
    ray = np.r_[uv, 1.] @ camera['axes']
    eye = np.array(camera['eye'])
    return eye + ray*((station-eye[2])/ray[2])


FITTINGS = {
    't22': [(8.96, 1004, 325), (8.70, 1077, 321), (5.63, 980, 312)],
    's7': [(8.96, 332, 317), (8.70, 432, 310), (5.63, 442, 329),
           (4.96, 503, 324), (3.60, 538, 332)],
}


if __name__ == '__main__':
    for name, pts in FITTINGS.items():
        camera = front(name)
        print(name, 'f, eye, rms px', camera['f'], np.round(camera['eye'], 1), round(camera['rms'], 2))
        for z, u, v in pts:
            print('x, y, z in m', at_station(camera, [u, v], z).round(3))
