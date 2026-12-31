"""209-2200. Direct measurements in native images, without photo pixels.
Naha 53 photo 6 is nearly parallel to the wall of the AU720A. Check whether
the stagger also occurs above the corner in the oblique view of another unit.
"""
import numpy as np

from cameras import fit, hood, rays


def wall():
    # n53-unit.jpg, width 800. Ends x=129..698. Centres of the first
    # and last openings in each run and the visible number per row.
    for row in [
        [(152,195,4), (409,438,3), (472,573,8), (603,676,6)],
        [(158.5,201.5,4), (402,431,3), (479,566,7), (595.5,669,6)],
    ]:
        for first, last, n in row:
            a, b = (np.array([first, last])-413.5)*3340/569
            print('%d at %+.0f..%+.0f mm, pitch %.1f' % (n, a, b, (b-a)/(n-1)))


def edge():
    # 209-8.jpg, 1200 x 857. First/last visible centres for each file.
    camera, (width, top, drop) = hood('jr209')
    for row in [
        [(917,116), (917,148), (918,337), (918,365),
         (919,404), (918,525), (919,567), (919,668)],
        [(923,124), (923,155), (926,333), (926,362),
         (926,416), (928,520), (928,560), (930,666)],
    ]:
        uv = np.array(row)*camera['size']/[1200,857]
        p = rays(camera, uv, 3.82)
        for _ in range(10):
            p = rays(camera, uv, top-drop*(p[:, 0:1]/width)**2)
        print('upper file, x and station (mm)', np.rint(1000*p.T).astype(int))


def cases():
    # n52-cab.jpg, 800 x 520. Four passenger doors and front corners.
    # The model's door pattern and the train in the photo are not identical.
    pts = []
    for z, near, far in [
        (7.2, (296,182,320), (362,186,318)),
        (2.4, (499,198,311), (542,201,310)),
        (-2.4, (634,210,305), (664,212,304)),
        (-7.2, (731,219,301), (754,221,300)),
    ]:
        for offset, (x, a, b) in zip((.65,-.65), (near,far)):
            pts.extend([(1.4,2.98,z+offset,x,a), (1.4,1.14,z+offset,x,b)])
    pts.extend([(-1.26,1.,9.82,41,334), (1.26,1.,9.82,194,343),
                (-1.26,3.26,9.82,46,147), (1.26,3.26,9.82,200,144)])
    camera = fit(pts, 800, 520, 420, 3000)
    rot = np.array(camera['axes'])
    # Intersect the vertical image planes of the two lid centres with
    # the car's axis. Keep vertical disagreement as a separate check.
    d = rot[:, 2]
    r = rot @ (np.array([0., 3.898, 0.])-camera['eye'])
    u = (np.array([689,764])-400)/camera['f']
    z = (r[0]-r[2]*u)/(d[2]*u-d[0])
    err = 260+camera['f']*(r[1]+z*d[1])/(r[2]+z*d[2])-[187,196]
    print('camera rms (px)', round(camera['rms'], 2), 'cases (m)', z.round(2),
          'vertical discrepancy (px)', err.round(1))


if __name__ == '__main__':
    wall()
    edge()
    cases()
