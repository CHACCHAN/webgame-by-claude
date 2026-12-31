"""Check the unreflected points on 91003 in two photographs from the same side.
The views are almost parallel. Check x=0 for the centreline posts separately.
"""
import numpy as np

from cameras import front_90000
from panel import line


if __name__ == '__main__':
    wide, narrow = front_90000(True), front_90000(False)
    for name, sol in [('90000-5', wide), ('90000-9', narrow)]:
        print(name, 'RMS px', round(sol[1], 2), 'f', sol[0], 'eye', sol[2].round(3))
    for label, u, v, p, q in [
        ('front post', 784, 143.5, 874, 142),
        ('white cap', 652, 169, 720, 162),
        ('rear lower', 482, 259, 566, 236),
        ('front lower', 549, 230, 620, 220),
        ('rear upper', 499, 243, 586, 215),
        ('front upper', 564, 213, 646, 192),
    ]:
        a, d = line(wide, 564.5, 376.5, u, v, 1)
        b, e = line(narrow, 640., 480., p, q, 1)
        t, s = np.linalg.lstsq(np.stack([d, -e], axis=1), b-a, rcond=None)[0]
        left, right = a+d*t, b+e*s
        print(label, ((left+right)/2).round(3), 'ray separation mm', round(np.linalg.norm(left-right)*1000))
        if label.endswith(('lower', 'upper')):
            x = -1.05 if label.endswith('lower') else -.89
            print('  x assumed', x, (a+d*((x-a[0])/d[0])).round(3), (b+e*((x-b[0])/e[0])).round(3))
    for label, p, q, x in [('front', 874, 142, 0), ('rear', 816, 161, 0),
                            ('white L', 720, 162, -.72), ('white R', 968, 164, .72)]:
        b, e = line(narrow, 640., 480., p, q, 1)
        print(label, 'assuming x', x, (b+e*((x-b[0])/e[0])).round(3))
