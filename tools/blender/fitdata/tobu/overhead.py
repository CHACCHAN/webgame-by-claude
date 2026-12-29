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


def close(series, estimate, drop_delta=0):
    """Cabinet edges in 750 x 1000 versions of 30000note-51 and 51001-45.
    Withhold grilles, seams and handles. The height and barrel section are
    estimated; openings.py checks sensitivity to a steeper shoulder.
    """
    width = 750
    if series == '30000':
        marks = []
        # Five end plates. Top corners and approximate centre of the arc.
        for z, left, centre, right in [
            (6.315, (44, 866), (323, 793), (609, 850)),
            (3.575, (241, 479), (435, 435), (648, 478)),
            (1.665, (315, 325), (487, 276), (666, 314)),
            (-1.075, (396, 161), (541, 123), (685, 151)),
            (-3.580, (443, 56), (573, 19), (696, 49)),
        ]:
            edge = 3.881-drop_delta
            marks.extend([(-.83, edge, z, *left), (0, 4.039, z, *centre), (.83, edge, z, *right)])
        for z, left, right in [
            (6.315, (49, 932), (611, 914)),
            (1.665, (319, 366), (666, 356)),
            (-3.58, (449, 87), (694, 79)),
        ]:
            marks.extend([(-.83, 3.682, z, *left), (.83, 3.682, z, *right)])
    else:
        edge = 3.875-drop_delta
        marks = [
            (-.90, edge, 2.39, 207, 820), (0, 4.041, 2.39, 469, 756), (.90, edge, 2.39, 733, 813),
            (-.90, 3.609, 2.39, 207, 875), (0, 3.64, 2.39, 471, 855), (.90, 3.609, 2.39, 724, 866),
            (-.90, edge, -2.87, 200, 235), (0, 4.041, -2.87, 345, 201), (.90, edge, -2.87, 485, 233),
        ]
    m = np.array(marks)
    return width, estimate(m[:, :3], m[:, 3:], width/2, width*2/3, 380, 5400)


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
