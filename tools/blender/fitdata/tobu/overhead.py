"""Two overhead photographs of the cab cars. Run with OPENBLAS_NUM_THREADS=2.
The end of the car, lights, front corners and brow constrain the camera.
Intersect separate, withheld roof marks with planes at known or estimated heights.
"""
import numpy as np


def front(series, estimate):
    if series == '30000':
        # 31607, viewed from Ikebukuro. Measurements at 780 x 1040.
        width = 780
        marks = [
            (-1.385, 3.34, 9.52, 158, 529), (1.385, 3.34, 9.52, 593, 511),
            (-1.36, 1.10, 9.63, 190, 859), (1.36, 1.10, 9.63, 600, 845),
            (-.825, 1.435, 9.79, 268, 791), (.825, 1.435, 9.79, 516, 778),
            (0, 3.68, 9.64, 374, 473), (0, .88, 10., 389, 883),
            (-1.335, 3.51, -9.68, 352, 69), (1.335, 3.51, -9.68, 536, 62),
        ]
    else:
        # 51001, same direction. Measurements at 704 x 939.
        width = 704
        marks = [
            (-1.385, 3.34, 9.56, 126, 500), (1.385, 3.34, 9.56, 527, 497),
            (-1.36, 1.10, 9.63, 149, 783), (1.36, 1.10, 9.63, 526, 782),
            (-.80, 1.335, 9.78, 212, 763), (.80, 1.335, 9.78, 460, 760),
            (0, 3.62, 9.62, 326, 440), (0, .88, 10., 332, 834),
            (-1.335, 3.47, -9.68, 346, 46), (1.335, 3.47, -9.68, 493, 46),
        ]
    m = np.array(marks)
    return width, estimate(m[:, :3], m[:, 3:], width/2, width*2/3, 500, 4800)


def plane(camera, points, y):
    w, (f, _, eye, rot) = camera
    rays = np.array([((x-w/2)/f, (v-w*2/3)/f, 1.) for x, v in points]) @ rot
    return (eye + rays*((y-eye[1])/rays[:, 1:2]))[:, [0, 2]]


if __name__ == '__main__':
    from cameras import estimate
    for series in ('30000', '50000'):
        camera = front(series, estimate)
        f, rms, eye, rot = camera[1]
        print(series, 'rms', round(rms, 2), 'f', f, 'eye', eye.round(3))
        if series == '30000':
            for pts, h in [
                ([(387, 288), (414, 175), (433, 95)], 4.045),
                ([(402, 231), (415, 167), (433, 88)], 4.04),
                ([(278, 350), (501, 341), (325, 226), (501, 219)], 3.68),
                ([(283, 324), (501, 315)], 3.88),
                ([(317, 373), (438, 369), (482, 368)], 3.68),
            ]:
                print(h, plane(camera, pts, h).round(3))
        else:
            for pts, h in [
                ([(378, 163), (395, 86)], 4.05),
                ([(383, 143), (396, 97)], 4.04),
                ([(295, 207), (461, 205)], 3.63),
                ([(296, 184), (461, 182)], 3.85),
                ([(405, 68)], 3.99),
            ]:
                print(h, plane(camera, pts, h).round(3))
