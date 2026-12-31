"""Independent estimates of the 30000 and 50000 grille positions and radii.
Marks in the same 750 x 1000 images as overhead.close. No image files used.
"""
import numpy as np

from cameras import estimate
from overhead import close, plane


# Trace the edge of each opening clockwise. The first one is nearest the viewer.
EDGES = {
    '30000': [
        [(319,514), (322,502), (333,486), (359,467), (394,456), (429,453),
         (468,456), (497,468), (516,485), (513,502), (506,512), (487,523),
         (452,531), (403,533), (358,533), (329,527)],
        [(425,253), (431,241), (448,227), (478,218), (507,215), (531,217),
         (558,224), (573,236), (572,245), (558,254), (538,260), (500,264),
         (460,264), (432,261)],
    ],
    '50000': [
        [(338,573), (357,544), (389,526), (426,518), (455,519), (499,536),
         (527,561), (534,580), (527,599), (510,610), (474,619), (438,622),
         (394,616), (353,602), (341,587)],
        [(297,280), (303,269), (325,254), (353,247), (384,250), (412,258),
         (432,271), (439,284), (433,294), (418,301), (389,303), (345,302),
         (315,294)],
    ],
}


def circle(xz):
    x, z = xz.T
    a, b, c = np.linalg.lstsq(np.c_[2*x, 2*z, np.ones_like(x)], x*x+z*z, rcond=None)[0]
    radius = np.sqrt(a*a+b*b+c)
    residual = np.hypot(x-a, z-b)-radius
    print('  x, z, radius, radial RMS (m)', np.round([a, b, radius, np.mean(residual**2)**.5], 4))
    return b


def brace(camera, change):
    """51001-45. Compare a straight crossbar with one following the cover.
    The first three marks are the fasteners, then the two ends and the hub.
    Infer depth relative to the rim on the assumption of a centred bar.
    """
    for outline, marks in zip(EDGES['50000'], [
        [(371.5,572.5), (435.5,569), (499.5,572), (345,578), (528,578), (434,584)],
        [(322,278), (368,276), (415,279), (298,282), (438,284), (367,288)],
    ]):
        def panel(points, depth, curved):
            p = plane(camera, points, 4.041-depth)
            if curved:
                for _ in range(10):
                    p = plane(camera, points, 4.041-depth-(.166+change)*(p[:, 0:1]/.90)**2)
            return p

        x, z = panel(outline, 0, True).T
        centre = np.linalg.lstsq(np.c_[2*x, 2*z, np.ones_like(x)], x*x+z*z, rcond=None)[0][:2]
        for label, points, curved in [
            ('straight', marks[:5], False), ('arched', marks[:5], True), ('hub', marks[5:], False)
        ]:
            # Adjust the distance below the outer skin until the mean station
            # matches the centre of the measured rim. A few pixels matter here.
            d = 0
            for _ in range(3):
                a = np.mean(panel(points, d, curved)[:, 1])-centre[1]
                b = np.mean(panel(points, d+.01, curved)[:, 1])-centre[1]
                d += .01*a/(a-b)
            coords = panel(points, d, curved)-centre
            print(' ', label, 'depth mm', round(1000*d), 'x mm',
                  np.round(1000*coords[:3, 0]).astype(int), 'max station residual mm',
                  round(1000*max(abs(coords[:,1]))))


def measure(series, change):
    view = close(series, estimate, change)
    print(series, 'extra drop', change, 'camera RMS (px)', round(view[1][1], 2))
    top, drop, width = (4.039, .158, .83) if series == '30000' else (4.041, .166, .90)

    def deck(points):
        # Intersect the sight lines with the curved top, not a flat plane.
        p = plane(view, points, top)
        for _ in range(12):
            p = plane(view, points, top-(drop+change)*(p[:, 0:1]/width)**2)
        return p

    a, b = (circle(deck(pts)) for pts in EDGES[series])
    if series == '30000':
        # Opposing cabinets. Differences cancel a common longitudinal error.
        def u(near, far):
            return ((6.315-near)+(far+1.075))/2

        print('  opening offset from each cabinet centre (m)', round(u(a,b)-1.37, 4))
        for label, marks in [
            ('top seam', [(398,603), (520,183)]),
            ('outer grille, start', [(588,601), (646,219)]),
            ('outer grille, end', [(608,469), (632,293)]),
            ('handle', [(549,713), (639,165)]),
        ]:
            print(' ', label, 'from closed end (m)', round(u(*deck(marks)[:,1]), 4))
    else:
        brace(view, change)
        seam = deck([(414,504), (366,311)])[:,1]
        print('  opening offset (m)', round((a-b)/2, 4), 'seam offset (m)', round((seam[0]-seam[1])/2, 4))


if __name__ == '__main__':
    for series in EDGES:
        for change in (0., .04):
            measure(series, change)
