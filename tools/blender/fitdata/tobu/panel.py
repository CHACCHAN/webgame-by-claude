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


if __name__ == '__main__':
    original, canal = front_80000(), canal_80000()
    for name, sol in [('81505', original), ('Tone Canal', canal)]:
        print(name, 'RMS px', round(sol[1], 2), 'f', sol[0], 'eye', sol[2].round(3))
    # Side-panel eave edges, then inner limits of the two fields of punched holes.
    for label, u, v, p, q in [
        ('front', 447, 148, 713, 331), ('rear', 383, 178, 873, 373),
        ('front bank', 423, 158, 773, 348), ('rear bank', 403, 168, 822, 360),
    ]:
        a, d = line(original, 452.5, 301.5, u, v, -1)
        b, e = line(canal, 800, 600, p, q, 1)
        t, s = np.linalg.lstsq(np.stack([d, -e], axis=1), b-a, rcond=None)[0]
        left, right = a+d*t, b+e*s
        print(label, ((left+right)/2).round(3), 'ray separation mm', round(np.linalg.norm(left-right)*1000))
