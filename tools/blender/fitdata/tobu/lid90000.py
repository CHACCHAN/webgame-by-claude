"""Independent check of the close-up in the Tobu PDF, page 27.
Assume the width, shoulder drop and spacing of the four groups. Do not
use the sleeves, the two seams or the fan centre to solve this view.
The older camera for the before/after renders stays fixed.
"""
import numpy as np

from cameras import estimate
from hood_camera import obj, uv
from panel import line

# Image coordinates on the two seams, the small bars between them
# and outline of the single fan. Manual measurements on page 27.
joints = [(70,79,92),(82,71,82),(91,65,77),(100,59,72),
          (110,56,66),(120,52,61),(130,51,58)]
bars = [((70,78),(77,83)), ((96,63),(103,67))]
ring = [(155,82),(165,74),(186,65),(207,64),(235,66),(265,74),
        (294,82),(308,91),(299,98),(276,108),(248,116),(217,119),
        (186,114),(167,103),(155,92)]


def location(camera, u, v):
    """First hit on the curved lid, before the 180-degree rotation."""
    o, d = line(camera, 207.5, 102, u, v, 1.)
    a = .238 / .94**2
    roots = np.roots([a*d[0]**2, d[1]+2*a*o[0]*d[0], o[1]+a*o[0]**2-4.0993])
    if not np.isrealobj(roots) or min(roots) < 0:
        return None
    return (o + min(roots)*d)[[0, 2]]


def report(anchors):
    camera = estimate(obj[anchors], uv[anchors], 207.5, 102, 150, 800)
    print('f %d px, RMS %.2f px' % camera[:2])
    seam = np.array([[location(camera, x, y)[1], location(camera, x, v)[1]]
                     for x, y, v in joints])
    widths = seam[:, 1] - seam[:, 0]
    print('seams z (m)', np.median(seam, axis=0).round(3),
          'separation min/median/max (m)', np.quantile(widths, [0, .5, 1]).round(3))
    for ends in bars:
        pts = np.array([location(camera, *p) for p in ends])
        print('bar |x| %.3f m, length %.3f m' %
              (abs(pts[:, 0].mean()), np.linalg.norm(pts[1]-pts[0])))
    # Grazing rays past the visible crown can miss the parabola. Show
    # the count so that an invalid camera cannot silently pass this check.
    contour = [location(camera, *p) for p in ring]
    pts = np.array([p for p in contour if p is not None])
    print('fan rim: %d/%d hits' % (len(pts), len(ring)))
    if len(pts) == len(ring):
        x, z, c = np.linalg.lstsq(np.c_[2*pts, np.ones(len(pts))],
                                  np.sum(pts*pts, axis=1), rcond=None)[0]
        print('circle x %.3f m, z %.3f m, R %.3f m' % (x, z, np.sqrt(c+x*x+z*z)))


if __name__ == '__main__':
    # Local: the ten corners plus the front right edge. Then include
    # two much less legible marks on the distant end of the housing.
    report([*range(10), 15])
    report([*range(10), 13, 14, 15])
