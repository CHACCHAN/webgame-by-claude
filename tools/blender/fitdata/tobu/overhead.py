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


def close(series, estimate):
    """Fit the view of the covers independently of the whole-car camera.
    Use the width from above and longitudinal positions from the side views. These images have no known
    scale of their own. Each set of marks is in a 3:4 crop at 'width' px.
    """
    if series == '30000':
        # 30000note-51. Surround of the first unit, access latch,
        # fan cross, mid seam and the front of the second unit.
        width = 650
        marks = [
            (-.83, 3.881, 6.315, 40, 756), (.83, 3.881, 6.315, 530, 736),
            (-.83, 3.681, 6.315, 42, 811), (.83, 3.681, 6.315, 530, 792),
            (0, 4.045, 6.315, 285, 685), (0, 4.045, 3.575, 392, 377),
            (-.59, 3.96, 5.78, 143, 628), (.59, 3.96, 5.78, 476, 619),
            (0, 4.04, 4.303, 362, 427), (0, 4.04, 5.21, 331, 523),
            (-.83, 3.881, 1.665, 273, 284), (.83, 3.881, 1.665, 577, 274),
            (0, 4.045, 1.665, 423, 239),
        ]
    else:
        # 51001-45. Casing, fan bearings and the two centre panel seams.
        width = 660
        marks = [
            (-.90, 3.875, 2.56, 182, 722), (.90, 3.875, 2.56, 645, 715),
            (-.90, 3.609, 2.56, 182, 769), (.90, 3.609, 2.56, 637, 764),
            (0, 4.05, 2.56, 414, 666), (0, 4.05, -2.56, 305, 178),
            (-.90, 3.875, -2.56, 175, 207), (.90, 3.875, -2.56, 428, 202),
            (0, 4.04, 1.416, 382, 500), (0, 4.04, -1.416, 323, 242),
            (0, 4.05, .935, 368, 440), (0, 4.05, -.935, 331, 274),
            (-.82, 3.91, .935, 196, 480), (.82, 3.91, .935, 536, 477),
        ]
    m = np.array(marks)
    return width, estimate(m[:, :3], m[:, 3:], width/2, width*2/3, 240, 3600)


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
                ([(569, 455), (551, 249), (538, 95)], 3.63),  # shoulder lip
                ([(312, 424), (439, 424)], 3.68),  # inner ribs at antenna base
            ]:
                print(h, plane(camera, pts, h).round(3))
        else:
            for pts, h in [
                ([(378, 163), (395, 86)], 4.05),
                ([(383, 143), (396, 97)], 4.04),
                ([(295, 207), (461, 205)], 3.63),
                ([(296, 184), (461, 182)], 3.85),
                ([(405, 68)], 3.99),
                ([(158, 430), (502, 430), (496, 201), (492, 74)], 3.57),  # shoulder lip
                ([(467, 428), (472, 201)], 3.59),  # shoulder step
            ]:
                print(h, plane(camera, pts, h).round(3))
