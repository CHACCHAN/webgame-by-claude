"""Independent estimates of the 80000 roof shoulder. Run in models.
The low view gives a tangent, the high view a section through the end cap.
Neither is a direct survey of the sheet beside the air conditioner.
"""
import numpy as np

from cameras import canal_80000, estimate
from deck import fit
from panel import line


# Top of the end flashing in 106975. The last four marks follow the
# silver edge down the blue shoulder. All marks in the 1320 x 880 frame.
END = [(161, 712), (185, 713), (281, 715), (434, 727),
       (505, 736), (566, 743), (592, 747), (643, 758),
       (668, 777), (686, 787), (692, 798), (693, 817)]


def end_profile(above, z):
    f, _, eye, rotation = above

    def locate(u, v):
        o, d = line(above, 660, 440, u, v, 1)
        return (o+(z-o[2])/d[2]*d)[:2]

    measured = np.array([locate(*p) for p in END])
    x, y = measured[:8].T
    regress = np.c_[np.ones_like(x), -(x/1.215)**2]
    centre, drop = np.linalg.lstsq(regress, y, rcond=None)[0]
    print('section z %.3f, fitted centre %.4f, drop %.4f' % (z, centre, drop))

    # Stations from the 69b04e39 nominal roof section (millimetres).
    distances = np.array([0, 123, 246, 369, 492, 615, 738, 861, 984, 1107, 1162, 1215])/1000
    heights = np.array([3620, 3619, 3616, 3611, 3604, 3596, 3585, 3573, 3559, 3544, 3534, 3520])/1000
    xs = np.r_[-distances[:0:-1], distances]
    old = np.c_[xs, .022+np.interp(abs(xs), distances, heights)]
    broad = np.c_[xs, 3.642-.060*(xs/1.215)**2]
    new = np.vstack((broad, [(1.313, 3.511), (1.355, 3.485), (1.377, 3.459),
                             (1.389, 3.420), (1.393, 3.360)]))

    def errors(curve):
        # Minimum pixel distance to the projected piecewise-linear edge.
        p = (np.c_[curve, np.full(len(curve), z)]-eye) @ rotation.T
        uv = p[:, :2]*f/p[:, 2:]+[660, 440]
        d = np.diff(uv, axis=0)
        target = np.asarray(END)[:, None]-uv[:-1]
        along = np.clip((target*d).sum(2)/(d*d).sum(1), 0., 1.)
        return np.linalg.norm(target-along[:, :, None]*d, axis=2).min(1)

    def rms(values):
        return np.mean(values**2)**.5

    after = errors(new)
    print('  broad RMS px %.2f -> %.2f, rolled edge RMS px %.2f' %
          (rms(errors(old)[:8]), rms(after[:8]), rms(after[8:])))
    print('  broad max abs vertical difference mm %.1f' %
          (1000*np.max(abs(y-np.interp(x, xs, broad[:, 1])))))


if __name__ == '__main__':
    canal = canal_80000()
    print('81505 silhouette, centre intercept y, -dy/dx, z at x = 1.215 m')
    for u, v in [(430, 284), (472, 298), (500, 304), (529, 310),
                 (546, 314), (600, 325), (695, 344)]:
        eye, d = line(canal, 800, 600, u, v, 1)
        centre = eye - eye[0]/d[0]*d
        edge = centre + 1.215/d[0]*d
        print((u, v), round(centre[1], 3), round(-d[1]/d[0], 3), round(edge[2], 2))

    above = fit(estimate)
    print('83505 end cap, (x, y) at z = 9.60 / 9.70 m')
    for u, v in END:
        eye, d = line(above, 660, 440, u, v, 1)
        print((u, v), *((eye + (z-eye[2])/d[2]*d)[:2].round(3) for z in (9.60, 9.70)))
    for z in (9.605, 9.686, 9.705):
        end_profile(above, z)
