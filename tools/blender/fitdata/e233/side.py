"""Side dimensions independent of the perspective crops.
Original 1200 px views of T37 KuHa E233-37, both sides, from RailFile.jp.
No source file needed. Also intersect rays from three oblique views with
the outer metal and recess. Depth of a return is especially influential
at grazing angles, so compare with the side dimensions, not just a mean.
"""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from survey import cameras, clicks, np

# First view facing left. Reverse the second view's pixel scale.
# Horizontal stations of exposed metal around the openings.
Z = {
    'cab window': ((55, 97), (1145, 1103)),
    'cab door': ((108, 142), (1091, 1057)),
    'door glass': ((113, 137), (1086, 1062)),
    'first doorway': ((204, 282), (996, 918)),
    'small light': ((327, 370), (873, 830)),
    'centre light': ((538, 660), (661, 539)),
    'end light': ((1117, 1160), (81, 38)),
}
AXLES = (134, 257, 941, 1065)
# Relative to the same scale as the first picture. On the reverse side the
# far car and perspective can move the fitted centre by one or two pixels.
CENTRE = sum(AXLES)/4
PPM = np.diff(np.reshape(AXLES, (2, 2)).mean(axis=1))[0]/13.80


def side():
    for name, (a, b) in Z.items():
        za = (CENTRE - np.array(a))/PPM
        zb = (np.array(b) - CENTRE)/PPM
        print(name, 'z', za.round(3), zb.round(3), 'width', round(np.mean([*np.diff(za), *np.diff(zb)])*-1, 3))


# Top edges of the crew window, door and first, narrow saloon window.
# Inner edges of the windows are set back. Values from the two visible
# corners are imprecise near the rounded corners.
CORNERS = {
    'p06': [(985, 194), (1042, 202), (948, 189), (991, 195), (735, 165), (775, 171)],
    'p09': [(483, 273), (509, 273), (455, 274), (479, 273), (341, 295), (365, 294)],
    'p04': [(145, 227), (121, 227), (171, 229), (148, 228), (266, 247), (249, 246)],
    'p02': [(548, 216), (578, 210), (518, 225), (544, 217), (398, 280), (421, 274)],
}


def oblique():
    for k, points in CORNERS.items():
        crop, side, _ = clicks.SIDE[k]
        cam = cameras[k]
        uv = np.array([clicks.native(k, pt, crop=crop)[:2] for pt in points])
        o, ray = cam.ray(uv)
        for inset in [0, .018]:
            x = (1.475 - inset) * (-1 if side == 'R' else 1)
            pts = o + ray * ((x - o[0])/ray[:, 0])[:, None]
            print(k, inset, 'z', pts[:, 2].round(2), 'y', pts[:, 1].round(2))


if __name__ == '__main__':
    side()
    oblique()
