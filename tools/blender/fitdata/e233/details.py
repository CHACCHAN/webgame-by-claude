"""E233, second measurements. All positions in the scaled crop of clicks.py.
tip3 in the first survey is the end of the arm. Here the blade itself
can be seen, along the outer edge of the glass. Measure its two ends.
"""
from survey import cameras, clicks, np, TRAIN, CHECK, OBS

# Lower left and upper right of lettering, with the visible top of the
# wiper drive moulding at the centre. These are additional measurements.
PRINT = {
    'p01': ((447, 533), (615, 523), (416, 467)),
    'p02': ((481, 483), (638, 476), (447, 419)),
    'p04': ((413, 496), (565, 490), (383, 434)),
    'p06': ((450, 470), (577, 454), (420, 414)),
    'p07': ((434, 604), (532, 589), (420, 565)),
    'p10': ((387, 481), (538, 474), (357, 426)),
    'p00': ((476, 495), (660, 485), (440, 419)),
    'p05': ((418, 435), (569, 429), (390, 375)),
    'p11': ((475, 519), (651, 512), (438, 449)),
}
# Edges much clearer on the right than on the left. Only act on samples
# with discernible endpoints. Backlit p02 and p05 look like a double line
# because the flat strip and the bowed spring are both in view.
BLADES = {
    'p01': ((681, 388), (693, 289)),
    'p02': ((699, 351), (710, 259)),
    'p04': ((630, 360), (643, 261)),
    'p10': ((600, 365), (610, 273)),
    'p05': ((637, 319), (653, 229)),
    'p08': ((648, 423), (662, 337)),
    'p11': ((725, 373), (742, 268)),
}


def project(k, pixel, depth):
    camera = cameras[k]
    origin, ray = camera.ray(clicks.native(k, pixel)[:2])
    p = origin
    for _ in range(8):
        p = origin + ray*((depth(*p[:2])-origin[2])/ray[2])
    return p


def screen(x, y):
    d = y-2.015
    return 9.83-d*(.139+.045*d)-.016*x*x


def ink(x, y):
    return 9.838-.016*x*x


def survey(data, depths):
    for group in (TRAIN, CHECK):
        rows = []
        for k in group:
            if k not in data:
                continue
            points = np.array([project(k, pix, depth) for pix, depth in zip(data[k], depths)])
            print(k, points.round(3).flatten())
            rows.append(points)
        print('mean', np.mean(rows, axis=0).round(3).flatten())


def heel():
    # At the lower tip of the dark wedge. The point is read on an
    # apparent contour, so this over-estimates forward projection.
    for step in (104, 74, 49, 35, 12, 0):
        for keys in (TRAIN, CHECK):
            err = []
            for k in keys:
                c = cameras[k]
                for side, x in [('R', -.366), ('L', .366)]:
                    if (uv := OBS[k].get('heel'+side)) is not None:
                        d = c.project([x, .157, 9.938-.001*step])-uv
                        err.append(np.linalg.norm(d)*c.mm()*.1)
            print(step, 'train' if keys is TRAIN else 'check',
                  round(float(np.mean(np.square(err)))**.5, 2), round(float(max(err)), 2))


if __name__ == '__main__':
    survey(PRINT, [ink, ink, screen])
    survey(BLADES, [screen, screen])
    heel()
