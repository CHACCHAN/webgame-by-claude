"""Test the two side views of 81505 independently of the roof geometry.
The right-hand cover is assumed symmetric to the left. All estimates in metres.
"""
import numpy as np

from cameras import canal_80000, front_80000


def line(solution, cx, cy, u, v, side):
    f, _, eye, rot = solution
    d = rot.T @ np.array([(u-cx)/f, (v-cy)/f, 1.])
    mirror = np.array([side, 1., 1.])
    return eye*mirror, d*mirror/np.linalg.norm(d)


def width(sol, z, offsets):
    """Horizontal span at the base of the cap in the original pixel grid."""
    f, _, eye, rot = sol
    def project(x, dz):
        v = rot @ (np.array([x, 3.84, z+dz])-eye)
        return f*v[0]/v[2]
    return round(np.ptp([project(*pt) for pt in offsets]), 1)


if __name__ == '__main__':
    original, canal = front_80000(), canal_80000()
    for name, sol in [('81505', original), ('Tone Canal', canal)]:
        print(name, 'RMS px', round(sol[1], 2), 'f', sol[0], 'eye', sol[2].round(3))
    # Reflect only the two lateral panels. The antenna tips are the very
    # same points seen from either side, so solve them without reflection.
    for label, mirror, u, v, p, q in [
        ('front', -1, 447, 148, 713, 331), ('rear', -1, 383, 178, 873, 373),
        ('front bank', -1, 423, 158, 773, 348), ('rear bank', -1, 403, 168, 822, 360),
        ('front post', 1, 616.6, 103.1, 431, 275), ('rear post', 1, 577.3, 117.8, 532, 298),
        ('front tip', 1, 609, 105, 445, 277), ('rear tip', 1, 571, 120, 545, 300),
    ]:
        a, d = line(original, 452.5, 301.5, u, v, mirror)
        b, e = line(canal, 800, 600, p, q, 1)
        t, s = np.linalg.lstsq(np.stack([d, -e], axis=1), b-a, rcond=None)[0]
        left, right = a+d*t, b+e*s
        print(label, ((left+right)/2).round(3), 'ray separation mm', round(np.linalg.norm(left-right)*1000))

    rectangle = [(x, u) for x in (-.048, .048) for u in (-.057, .055)]
    shaft = [(.047*np.sin(i*np.pi/6), .044*np.cos(i*np.pi/6)) for i in range(12)]
    print('Stem widths px, rectangular and rounded. Image widths 905 and 1600 px.')
    for name, sol in [('81505', original), ('Tone Canal', canal)]:
        for z in (7.38, 5.37):
            print(name, z, width(sol, z, rectangle), width(sol, z, shaft))
