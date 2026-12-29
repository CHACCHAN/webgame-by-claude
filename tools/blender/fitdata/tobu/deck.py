"""Photograph of 83505 at 1320 x 880 (2nd-train 106975).
Only the air conditioner, roof and doors are shared with our cars. Omit
the monitoring equipment, which belongs to a different subseries.
"""
import numpy as np


def fit(estimate):
    # Near and far corners beside the blue shoulder, door and sill corners
    # on this side, then the casing corners from the 81505 stereo estimate.
    marks = [
        (1.385, 3.34, 9.69, 692, 823), (1.385, 3.34, -9.69, 1215, 103),
        (1.385, 2.98, 3.06, 966, 493), (1.385, 2.98, 1.76, 996, 439),
        (1.385, 2.98, -1.76, 1078, 319), (1.385, 2.98, -3.06, 1106, 286),
        (1.385, 1.13, -1.76, 1078, 580), (1.385, 1.13, -3.06, 1105, 536),
        (1.385, 2.98, -6.58, 1161, 201), (1.385, 2.98, -7.88, 1177, 178),
        (1.385, 1.13, -6.58, 1161, 424), (1.385, 1.13, -7.88, 1177, 393),
        (.865, 3.795, 2.61, 893, 319), (.865, 3.61, 2.61, 892, 358),
        (.865, 3.795, -2.61, 1028, 171), (.865, 3.61, -2.61, 1027, 197),
    ]
    pts = np.array(marks)
    return estimate(pts[:, :3], pts[:, 3:], 660, 440, 750, 8000)


if __name__ == '__main__':
    from cameras import estimate
    f, rms, eye, rot = fit(estimate)
    print('83505 RMS px', round(rms, 2), 'f', f, 'eye', eye.round(3))
    # The aperture centres are not camera marks.
    for x, v, y in [(769, 246, 4.065), (883, 150, 4.065),
                    (839, 273, 3.97), (874, 248, 3.97),
                    (871, 290, 3.89), (906, 261, 3.89),
                    (949, 172, 3.97), (997, 166, 3.89),
                    (649, 752, 3.57), (560, 737, 3.60), (590, 743, 3.60)]:
        ray = rot.T @ np.array([(x-660)/f, (v-440)/f, 1.])
        print((x, v), 'at y', y, (eye+ray*((y-eye[1])/ray[1])).round(3))
