"""
The commuter train of the private line along the ward's north (`src/game/city/traffic/rails.ts`): cars of 20 m with four
doors a side, 2.85 m wide, a plain body of stainless steel with one band of colour round it. No railway's own shape, badge
or name; the displays say 各停.

  blender -t 4 --background --factory-startup --python tools/blender/traffic/commuter.py -- --out frontend/public/models/traffic [--look <dir>]

writes commuter.bin (the leading and the middle car, as `trainCars.ts` reads them), commuter.webp (its picture, laid out as
the other trains' are; alpha: 1 solid … 1/2 a window with the saloon's light behind it) and commuter-skin.webp (roughness,
metal). --look: pictures of the two cars in neutral light. Doors, windows and the bulkhead lie where the saloon behind the
glass has them (`render/trainInterior.ts`, the one with a pitch of 4.94 m).

Frame: the game's: metres, +Y up from the rails' heads, +Z ahead, +X left.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

from traffic_shape import *  # noqa: E402,F403

NAME, BLOCK = 'commuter', 1024
BAND, STEEL, DOOR = '#0b7c86', (0.50, 0.505, 0.512), (0.455, 0.462, 0.470)
# the body's outline at one side from the sill to the crown (half its width, height); its ends
RING = [(1.392, 1.000), (1.425, 1.060), (1.425, 1.130), (1.425, 2.980), (1.425, 3.110), (1.416, 3.260), (1.382, 3.400), (1.300, 3.520), (1.100, 3.615), (0.700, 3.685), (0.0, 3.715)]
END, SEAT = 9.75, 8.75                                    # (SEAT: where the leading car's nose begins)
OPEN, STEP_IN, D0, D1 = 0.65, 0.050, 1.130, 2.980        # a door: half its width, how far it lies back, its heights
DOORS = {'head': (6.96, 2.47, -2.47, -7.41), 'mid': (7.41, 2.47, -2.47, -7.41)}
W0, W1 = 1.930, 2.860                                     # the windows' heights
B0, B1 = 1.450, 1.735                                     # the band's
BOGIE, AXLE, WHEEL = 6.90, 1.05, 0.430
# what hangs under the floor between the bogies: from z to z, from y to y, its kind
BOXES = [(5.00, 4.05, 0.47, 'doors'), (3.85, 1.95, 0.36, 'fins'), (1.75, 1.05, 0.52, 'plain'), (0.85, -0.95, 0.38, 'doors'), (-1.15, -2.00, 0.50, 'vents'), (-2.20, -3.55, 0.36, 'vents'), (-3.75, -4.95, 0.45, 'doors')]
# the lamps in the mask's lower corners: from x to x, from y to y
HEAD, TAIL = (0.700, 1.070, 2.035, 2.115), (1.095, 1.215, 2.035, 2.115)
MASK = (1.985, 3.345)


def windows(kind):
    """the panes between the doors, z from … to"""
    d, out = DOORS[kind], []
    if kind == 'mid':
        out.append((9.28, 8.36))
    for a, b in zip(d[:-1], d[1:]):
        a, b = a - OPEN - 0.20, b + OPEN + 0.20
        out += [(a, (a + b) / 2 + 0.045), ((a + b) / 2 - 0.045, b)]
    return out + [(-8.36, -9.28)]


class Design:
    """the square of the picture: `CHARTS` of trainCars.ts, `k` texels for each of its 1024"""

    def __init__(self, k=2):
        s = lambda x, y, w, h, a, b: Sheet(x * k, y * k, w * k, h * k, a, b)
        up, wide = (-0.05, 4.15), (-1.55, 1.55)
        self.size = (BLOCK * k, BLOCK * k)
        self.sheets = {
            'left': s(0, 0, 1024, 256, (10, -10), up), 'right': s(0, 256, 1024, 256, (-10, 10), up), 'mid': s(0, 512, 1024, 256, (10, -10), up),
            'front': s(0, 768, 256, 256, wide, up), 'end': s(896, 768, 128, 256, (1.55, -1.55), up),
            'roof': s(256, 768, 640, 96, (10, -10), wide), 'midRoof': s(256, 864, 640, 96, (10, -10), wide),
            'board': s(256, 960, 320, 64, (-0.50, 0.50), (-0.10, 0.10)), 'beside': s(580, 960, 256, 64, (-0.40, 0.40), (-0.10, 0.10)),
            # plain places, over the front's picture, where nothing of the car is
            **{n: s(3 + 24 * i, 769, 19, 16, (0, 1), (0, 1)) for i, n in enumerate(('dark', 'rubber', 'steel', 'grey', 'wheel', 'frame', 'ceramic', 'copper'))},
        }


def design():
    return Design()


# ---------------------------------------------------------------------------------------------------- the nose

def nose(x, y):
    """how far ahead the leading car's front lies there (x: from its middle)"""
    w, f, z0 = level(y)
    p = 4.5
    return z0 + (f - z0) * max(0.0, 1 - min(1.0, abs(x) / max(w, 1e-6)) ** p) ** (1 / p)


def level(y):
    """the body at a height: half its width, its foremost point, where its side begins to turn in"""
    w = float(np.interp(y, [r[1] for r in RING], [r[0] for r in RING]))
    f = float(np.interp(y, [1.0, 1.5, 1.95, 3.26, 3.40, 3.52, 3.615, 3.685, 3.715], [9.77, 9.80, 9.78, 9.43, 9.375, 9.29, 9.15, 8.90, 8.55]))
    return w, f, min(SEAT, f - 0.72 * (0.25 + 0.75 * w / 1.425))


# ---------------------------------------------------------------------------------------------------- the painter's

class Two:
    """a pen for the colours (alpha: 1 solid, 1/2 a window), and one for how they shine: roughness, metal"""

    def __init__(self, art, shine, sheet):
        self.c, self.s, self.sheet = art.pen(sheet), shine.pen(sheet), art.d.sheets[sheet]

    def fill(self, poly, colour, rough=None, metal=0.0, a=1.0, soft=0.0, k=1.0):
        self.c.fill(poly, colour, a, soft, k)
        if rough is not None:
            self.s.fill(poly, (rough, metal, 0), 1.0, soft, k)
        return self

    def line(self, pts, width, colour, rough=None, metal=0.0, k=1.0, closed=False, a=1.0):
        self.c.line(pts, width, colour, a, k, 0.0, closed)
        if rough is not None:
            self.s.line(pts, width, (rough, metal, 0), 1.0, k, 0.0, closed)
        return self

    def dim(self, poly, k, soft=0.0):
        """darker, whatever is there (a window stays one)"""
        got = self.c.mask([poly], soft)
        if got is not None:
            (rows, cols), m = got
            self.c.art.rgb[rows, cols] *= (1 - m * k)[..., None]
        return self

    def joint(self, pts, width=0.008, k=0.75, closed=False):
        got = self.c.mask(self.c.ribbon(pts, width * 4, closed), 0.012)
        if got is not None:
            (rows, cols), m = got
            self.c.art.rgb[rows, cols] *= (1 - m * 0.14)[..., None]
        return self.line(pts, width, 0.02, k=k, closed=closed)

    def places(self):
        """the rows and columns of the sheet in the drawing, and the metres there"""
        s, n = self.sheet, 3
        rows, cols = slice(round(s.y) * n, round(s.y + s.h) * n), slice(round(s.x) * n, round(s.x + s.w) * n)
        x, y = np.meshgrid((np.arange(cols.start, cols.stop) + 0.5) / n, (np.arange(rows.start, rows.stop) + 0.5) / n)
        return rows, cols, *s.at(x, y)

    def worn(self, seed, streak, by, brown=0.0, low=0.0, where=None):
        """a surface that has been out for years: streaks of `streak` (m along, m up), ± `by`; `low` … brown dust below this height"""
        import cv2
        rows, cols, a, b = self.places()
        rng, h, w = np.random.default_rng(seed), *a.shape
        n = np.zeros((h, w), np.float32)
        for k, g in ((1.0, 0.6), (0.31, 0.4)):
            size = max(2, round(abs(self.sheet.a[-1, 0] - self.sheet.a[0, 0]) / (streak[0] * k))), max(2, round(abs(self.sheet.b[-1, 0] - self.sheet.b[0, 0]) / (streak[1] * k)))
            n += g * cv2.resize(rng.normal(0, 1, (size[1], size[0])).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
        m = np.ones((h, w), np.float32) if where is None else where(a, b).astype(np.float32)
        rgb = self.c.art.rgb[rows, cols]
        rgb *= (1 + np.clip(n, -2, 2) * by * m)[..., None]
        if brown:
            k = (brown * np.clip((low - b) / 0.5, 0, 1) * np.clip(0.7 + 0.5 * n, 0, 1.2) * m)[..., None]
            rgb += (np.array([0.115, 0.088, 0.062]) - rgb) * k.astype(np.float32)
        return self


def paint(art):
    import cv2
    from traffic_paint import Art, dots
    shine = Art(Design(1), art.work)
    pens = {n: Two(art, shine, n) for n in art.d.sheets}
    every = lambda p: [(a, b) for a, b in ((-99, -99), (99, -99), (99, 99), (-99, 99))]
    for n in ('left', 'right', 'mid', 'front', 'end', 'roof', 'midRoof'):
        pens[n].fill(every(n), STEEL, 0.33, 0.88)
    for n, c, r, g in (('dark', 0.014, 0.85, 0), ('rubber', '#1b1b1c', 0.85, 0), ('steel', 0.33, 0.45, 0.8), ('grey', 0.12, 0.7, 0.1), ('wheel', (0.16, 0.13, 0.11), 0.5, 0.6), ('frame', (0.070, 0.064, 0.058), 0.8, 0.1), ('ceramic', '#8c8f8a', 0.35, 0), ('copper', (0.10, 0.075, 0.055), 0.55, 0.7)):
        pens[n].fill(every(n), c, r, g)
    for n, kind in (('left', 'head'), ('right', 'head'), ('mid', 'mid')):
        side(pens[n], kind, n == 'left' or n == 'mid')
    for n, kind in (('roof', 'head'), ('midRoof', 'mid')):
        top(pens[n], kind)
    face(pens['front'])
    back(pens['end'])
    amber, white, green = (1.0, 0.36, 0.03), (0.95, 0.95, 0.90), (0.10, 0.95, 0.30)
    for n, w, words in (('board', 0.50, [('各停', green, -0.22, 0.22, 'Bold')]), ('beside', 0.40, [('各停', green, -0.20, 0.20, 'Bold')])):
        p = pens[n]
        p.fill(every(n), 0.004, 0.25)
        for t, c, x0, x1, font in words:
            dots(p.c, t, c, (x0, -0.088, x1, 0.088), rows=24, size=24, font=font, a=1.0, off=0.010)
    # (the painter saves the colours itself)
    q = cv2.resize(shine.rgb, shine.d.size, interpolation=cv2.INTER_AREA)
    cv2.imwrite(os.path.join(art.work, 'skin.png'), np.round(np.clip(q[..., ::-1], 0, 1) * 255).astype(np.uint8))


def side(p, kind, flip):
    """a side from outside: (z, height)"""
    doors, head = DOORS[kind], kind == 'head'
    p.worn(11 if head else 12, (0.35, 6.0), 0.022), p.worn(3, (5.0, 0.05), 0.012)
    # ---- the band, the joints of the panels, the roof's edge
    p.fill(rect(-10, B0, 10, B1), BAND, 0.27, 0.03)
    for y in (B0, B1):
        p.line([(-10, y), (10, y)], 0.006, 0.12, k=0.5)
    for y, w in ((1.10, 0.010), (3.02, 0.006)):
        p.joint([(-10, y), (10, y)], w, 0.6)
    p.fill(rect(-10, 3.252, 10, 3.290), 0.30, 0.45, 0.7), p.line([(-10, 3.246), (10, 3.246)], 0.012, 0.05, k=0.8), p.dim(rect(-10, 3.14, 10, 3.25), 0.20, 0.05)
    for a, b in zip(doors[:-1], doors[1:]):
        for z in (a - OPEN - 0.11, b + OPEN + 0.11):
            p.joint([(z, 1.10), (z, 3.24)], 0.006, 0.5)
    # ---- windows: a black frame, one pane that opens downwards over a fixed one
    for a, b in windows(kind):
        r = rect(b, W0, a, W1, 0.07, 5)
        p.fill(rect(b - 0.030, W0 - 0.030, a + 0.030, W1 + 0.030, 0.095, 5), 0.030, 0.4, 0.2)
        p.fill(r, (0.011, 0.013, 0.015), 0.05, 0.0, a=0.5)
        if a - b > 1.2:
            p.line([(b, W1 - 0.30), (a, W1 - 0.30)], 0.020, 0.020, 0.4)
        p.line(r, 0.010, 0.010, 0.5, closed=True)
        # water runs down from their corners
        for z in (a - 0.03, b + 0.03):
            p.dim([(z - 0.030, 1.12), (z + 0.030, 1.12), (z + 0.012, W0 - 0.04), (z - 0.012, W0 - 0.04)], 0.13, 0.02)
    # ---- doors: two leaves in a pocket, their windows, the rubber between them
    for z in doors:
        p.dim(rect(z - OPEN - 0.10, D0, z + OPEN + 0.10, D1 + 0.06), 0.12, 0.04)
        p.fill(rect(z - OPEN, D0, z + OPEN, D1), DOOR, 0.29, 0.86)
        p.fill(rect(z - OPEN, B0, z + OPEN, B1), BAND, 0.27, 0.03)
        for m in (-1, 1):
            q = rect(*sorted((z + m * 0.105, z + m * 0.545))[:1], 1.900, sorted((z + m * 0.105, z + m * 0.545))[1], 2.800, 0.075, 5)
            p.line(q, 0.045, 0.036, 0.4, 0.2, closed=True), p.fill(q, (0.011, 0.013, 0.015), 0.05, 0.0, a=0.5), p.line(q, 0.008, 0.010, 0.5, closed=True)
            p.line([(z + m * 0.030, D0), (z + m * 0.030, D1)], 0.004, 0.10, k=0.6)
            p.fill(rect(z + m * 0.075 - 0.012, 1.98, z + m * 0.075 + 0.012, 2.10), 0.030)                      # the finger's grip
            # a triangle on the glass warns of fingers in the pocket
            t = np.array([(-0.040, -0.034), (0.040, -0.034), (0.0, 0.038)]) + [z + m * 0.165, 2.02]
            p.fill(t, (0.75, 0.50, 0.02), 0.4)
        p.line([(z, D0), (z, D1)], 0.022, 0.012, 0.8)
        p.line(rect(z - OPEN, D0, z + OPEN, D1), 0.018, 0.022, 0.7, closed=True)
        p.dim(rect(z - OPEN, D1 - 0.09, z + OPEN, D1), 0.55, 0.03), p.dim(rect(z - OPEN, D0, z - OPEN + 0.05, D1), 0.35, 0.02), p.dim(rect(z + OPEN - 0.05, D0, z + OPEN, D1), 0.35, 0.02)
        p.fill(rect(z - OPEN, 1.095, z + OPEN, D0), 0.24, 0.5, 0.7)                                          # the sill
        p.line([(z + OPEN + 0.055, 2.86), (z + OPEN + 0.055, 2.94)], 0.050, 0.09, 0.4), p.fill(disc(z + OPEN + 0.055, 2.90, 0.020, 12), (0.42, 0.02, 0.012), 0.3)   # its lamp
    # ---- what a car has once: the vents by its ends, the lids of its boxes, the display's frame
    p.fill(rect(-0.43, 3.022, 0.43, 3.218, 0.015), 0.006, 0.15)
    for z in ((-9.52, -8.95, 8.95, 9.52) if not head else (-9.52, -8.95)):
        p.joint([(z, 1.10), (z, 1.42)], 0.005, 0.5)
    if head:
        # the driver's door and window; the black of the front runs round the corner
        z0, z1 = 8.02, 8.60
        p.fill(rect(z0, 1.13, z1, 2.96, 0.03), DOOR, 0.30, 0.86), p.fill(rect(z0, B0, z1, B1), BAND, 0.27, 0.03), p.joint(rect(z0, 1.13, z1, 2.96, 0.03), 0.010, 0.85, True)
        p.fill([(SEAT + 0.545, MASK[0]), (11, MASK[0]), (11, MASK[1]), (SEAT + 0.245, MASK[1])], 0.0075, 0.07)
        for q in (rect(8.12, 2.02, 8.50, 2.80, 0.05, 4), round_poly([(8.74, 2.02, 0.04), (9.13, 2.02, 0.04), (8.955, 2.80, 0.04), (8.74, 2.80, 0.04)], 4)):
            p.line(q, 0.034, 0.030, 0.4, 0.2, closed=True), p.fill(q, (0.012, 0.014, 0.016), 0.05)
        p.fill(rect(8.13, 1.84, 8.21, 1.87), 0.05, 0.4)
        p.c.text('701', (4.715, 1.285), 0.120, 0.055, 'Medium', a=1.0, gap=0.10, flip=flip)
    p.worn(5, (0.9, 0.5), 0.02, 0.42, 1.52, lambda a, b: b > 1.0)
    under(p)


def under(p):
    """boxes and bogies below the floor, as they are seen from the side"""
    p.fill(rect(-10, -1, 10, 1.0), 0.012, 0.9)
    p.fill(rect(-9.6, 0.935, 9.6, 1.0), (0.085, 0.080, 0.074), 0.7, 0.2)
    for z1, z0, y0, look in BOXES:
        p.fill(rect(z0, y0, z1, 0.935), (0.155, 0.150, 0.142), 0.62, 0.15)
        p.line(rect(z0 + 0.012, y0 + 0.012, z1 - 0.012, 0.92), 0.014, 0.05, k=0.8, closed=True)
        if look == 'doors':
            n = max(2, round((z1 - z0) / 0.55))
            for i in range(1, n):
                z = z0 + (z1 - z0) * i / n
                p.line([(z, y0 + 0.02), (z, 0.92)], 0.012, 0.04, k=0.9)
            for i in range(n):
                z = z0 + (z1 - z0) * (i + 0.5) / n
                p.fill(rect(z - 0.05, 0.80, z + 0.05, 0.83), 0.35, 0.4, 0.7), p.fill(rect(z - 0.12, y0 + 0.10, z + 0.12, y0 + 0.16), 0.24)
        elif look == 'plain':
            p.fill(rect(z0 + 0.12, y0 + 0.10, z1 - 0.12, 0.84), 0.115, 0.7, 0.1)
        else:
            for z in np.arange(z0 + 0.10, z1 - 0.08, 0.045 if look == 'fins' else 0.075):
                p.line([(z, y0 + 0.07), (z, 0.86)], 0.020 if look == 'fins' else 0.030, 0.022, 0.8)
    for m in (-1, 1):
        c = m * BOGIE
        p.fill(rect(c - 1.5, 0.05, c + 1.5, 0.95), 0.012, 0.9)
        p.fill(bogie_frame(c), (0.110, 0.100, 0.090), 0.7, 0.15), p.line(bogie_frame(c), 0.022, 0.035, k=0.6, closed=True)
        for z in (c - AXLE, c + AXLE):
            p.fill(rect(z - 0.19, 0.27, z + 0.19, 0.60, 0.05), (0.13, 0.12, 0.108), 0.6, 0.2)
            p.fill(disc(z, 0.43, 0.115, 20), (0.20, 0.17, 0.14), 0.5, 0.5), p.line(disc(z, 0.43, 0.115, 20), 0.018, 0.03, closed=True)
            for k in range(6):
                t = math.pi * k / 3
                p.fill(disc(z + 0.080 * math.cos(t), 0.43 + 0.080 * math.sin(t), 0.013, 8), 0.05)
        p.line([(c - 0.62, 0.66), (c + 0.62, 0.66)], 0.030, 0.17, 0.5, 0.4)
        for z in (c - 0.24, c - 0.16, c + 0.16, c + 0.24):
            p.fill(disc(z, 0.53, 0.018, 8), 0.03)
    p.worn(21, (0.6, 0.4), 0.10, 0.45, 1.6, lambda a, b: b <= 1.0)
    # (little light gets there)
    p.dim(rect(-10, 0.80, 10, 1.0), 0.45, 0.05)
    # ---- over the roof: the cooler's side
    p.fill(rect(-10, 3.74, 10, 5), 0.30, 0.6, 0.2)
    for z in np.arange(-2.30, 1.66, 0.052):
        if abs(z + 0.33) > 0.13:
            p.line([(z, 3.80), (z, 3.965)], 0.026, 0.035, 0.8)
    p.line([(-9, 3.765), (9, 3.765)], 0.014, 0.08), p.line([(-9, 4.005), (9, 4.005)], 0.010, 0.16)


def bogie_frame(c):
    return np.array([(c + z, y) for z, y in ((-1.24, 0.60), (-1.24, 0.71), (-0.76, 0.75), (-0.46, 0.63), (0.46, 0.63), (0.76, 0.75), (1.24, 0.71), (1.24, 0.60), (0.74, 0.57), (0.46, 0.44), (-0.46, 0.44), (-0.74, 0.57))])


def top(p, kind):
    """the roof from above: (z, x)"""
    p.fill([(-99, -99), (99, -99), (99, 99), (-99, 99)], (0.235, 0.235, 0.228), 0.72, 0.05)
    p.worn(31, (1.6, 0.10), 0.10), p.worn(32, (0.5, 0.5), 0.05)
    for z in np.arange(-9.2, 9.3, 1.535):
        p.joint([(z, -1.4), (z, 1.4)], 0.010, 0.4)
    for m in (-1, 1):
        p.fill(rect(-10, m * 1.30 - 0.02, 10, m * 1.30 + 0.02), 0.10, 0.8, 0)
    # soot under the pantograph, the cooler with its two fans
    if kind == 'mid':
        p.dim(rect(4.2, -0.9, 7.6, 0.9, 0.5), 0.45, 0.5)
    p.dim(rect(-2.62, -1.12, 1.92, 1.12, 0.1), 0.5, 0.06)
    p.fill(rect(-2.42, -0.98, 1.72, 0.98, 0.08), (0.33, 0.33, 0.32), 0.6, 0.15)
    for z in (-1.42, 0.76):
        p.fill(disc(z, 0, 0.62, 40), 0.030, 0.8), p.line(disc(z, 0, 0.62, 40), 0.030, 0.17, 0.6, 0.3, closed=True)
        for k in range(9):
            t = 2 * math.pi * k / 9
            p.line([(z + 0.14 * math.cos(t), 0.14 * math.sin(t)), (z + 0.60 * math.cos(t + 0.35), 0.60 * math.sin(t + 0.35))], 0.075, 0.062, 0.7)
        for r in (0.22, 0.34, 0.46):
            p.line(disc(z, 0, r, 32), 0.010, 0.19, closed=True)
        p.fill(disc(z, 0, 0.13, 20), 0.15, 0.6, 0.2)
    p.joint([(-0.33, -0.98), (-0.33, 0.98)], 0.018, 0.8)


def face(p):
    """the front: (x, height)"""
    p.worn(41, (0.3, 3.0), 0.02)
    p.fill(rect(-2, B0, 2, B1), BAND, 0.27, 0.03)
    for y in (B0, B1):
        p.line([(-2, y), (2, y)], 0.006, 0.12, k=0.5)
    p.joint([(-2, 1.10), (2, 1.10)], 0.008, 0.6), p.joint([(-2, MASK[0] - 0.035), (2, MASK[0] - 0.035)], 0.007, 0.6)
    # ---- the black mask: the windscreen, the driver's desk behind it, the display's window, the lamps' beds
    p.fill(rect(-2, MASK[0], 2, MASK[1]), 0.0075, 0.07)
    glass = round_poly([(-1.07, 2.200, 0.10), (1.07, 2.200, 0.10), (1.03, 2.985, 0.12), (-1.03, 2.985, 0.12)], 5)
    p.fill(glass, (0.021, 0.024, 0.027), 0.04)
    p.fill(round_poly([(-0.98, 2.20, 0.02), (0.98, 2.20, 0.02), (0.92, 2.36, 0.06), (0.10, 2.39, 0.05), (-0.92, 2.36, 0.06)], 3), 0.009, 0.05, soft=0.012)
    for x0, x1, y0, y1, c in ((0.28, 0.62, 2.36, 2.90, 0.014), (-0.96, 0.96, 2.90, 2.98, 0.010)):
        p.fill(rect(x0, y0, x1, y1, 0.08), c, 0.05, soft=0.03)
    p.line(glass, 0.012, 0.0035, 0.5, closed=True)
    p.fill(rect(-0.515, 3.035, 0.515, 3.245, 0.02), 0.004, 0.05)
    for m in (-1, 1):
        a, b = sorted((m * (HEAD[0] - 0.03), m * (TAIL[1] + 0.03)))
        p.fill(rect(a, HEAD[2] - 0.022, b, HEAD[3] + 0.022, 0.02), 0.030, 0.25, 0.4)
    # ---- below: number, handles, the coupler's hollow, the ribs that keep trains from climbing
    p.c.text('701', (-0.98, 1.865), 0.105, 0.045, 'Medium', a=1.0, gap=0.10)
    for m in (-1, 1):
        p.line([(m * 0.86, 1.36), (m * 1.14, 1.36)], 0.020, 0.10, 0.4, 0.6), p.dim(rect(min(m * 0.86, m * 1.14), 1.30, max(m * 0.86, m * 1.14), 1.35), 0.3, 0.01)
    for y in (1.145, 1.190, 1.235):
        p.line([(-0.72, y), (0.72, y)], 0.022, 0.05, 0.5, 0.5)
    p.worn(42, (0.5, 0.4), 0.03, 0.30, 1.50, lambda a, b: b > 1.0)
    p.fill(rect(-2, -1, 2, 0.985), (0.085, 0.083, 0.080), 0.6, 0.15), p.fill(rect(-0.31, 0.30, 0.31, 1.1, 0.03), 0.010, 0.9)
    for m in (-1, 1):
        p.line([(m * 0.52, 0.25), (m * 0.52, 0.95)], 0.012, 0.03, k=0.8), p.line([(m * 0.72, 0.40), (m * 1.14, 0.40)], 0.030, 0.030, k=0.8)
    p.worn(43, (0.4, 0.3), 0.06, 0.40, 0.8, lambda a, b: b <= 0.985)


def back(p):
    """the end of a car, as the next one sees it: (x, height)"""
    p.fill([(-99, -99), (99, -99), (99, 99), (-99, 99)], (0.30, 0.30, 0.295), 0.5, 0.5)
    p.worn(51, (0.3, 2.0), 0.05, 0.5, 2.2)
    p.fill(rect(-0.62, 1.02, 0.62, 3.20, 0.05), 0.030, 0.8)
    for m in (-1, 1):
        p.line([(m * 1.12, 1.05), (m * 1.12, 3.30)], 0.040, 0.10, 0.6), p.line([(m * 0.80, 1.05), (m * 0.80, 1.90)], 0.030, 0.05)
        p.fill(rect(min(m * 0.86, m * 1.24), 2.05, max(m * 0.86, m * 1.24), 2.75, 0.05), 0.012, 0.1)


# ---------------------------------------------------------------------------------------------------- the parts

def car(k, kind):
    """a car's triangles into the kit's bags: paint = the body, gloss = displays, lamp = head and tail lamps, matte = the pantograph"""
    from traffic_kit import M, move, rounded
    head, sheets = kind == 'head', k.d.sheets
    left = lambda x, y, z: (z, y)
    turned = lambda x, y, z: (-z, y)
    # which picture a side takes: a middle car's right side is its left one turned round
    sides = {1: ('left' if head else 'mid', left), -1: ('right' if head else 'mid', left if head else turned)}
    roof, flat = 'roof' if head else 'midRoof', lambda x, y, z: (z, x)

    def put(P, N, sheet, plane, part='paint', shine=None):
        """quads (n, 4, 3) with their corners' normals"""
        P, N = np.asarray(P, float).reshape(-1, 4, 3), np.asarray(N, float).reshape(-1, 4, 3)
        # (whatever way round they were given, they look where their normals do)
        way = np.einsum('ij,ij->i', np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]) + np.cross(P[:, 2] - P[:, 0], P[:, 3] - P[:, 0]), N.sum(1)) < 0
        P[way], N[way] = P[way][:, ::-1], N[way][:, ::-1]
        T, V = (np.concatenate([a[:, [0, 1, 2]], a[:, [0, 2, 3]]]) for a in (P, N))
        a, b = plane(T[..., 0], T[..., 1], T[..., 2])
        k.put(part, T, V, np.stack(sheets[sheet].px(a, b), -1) / np.array(k.d.size), shine)

    def face(pts, n, sheet, plane, **more):
        put([pts], [[n] * 4], sheet, plane, **more)

    # ---- the outline's normals: round the shoulder they turn, over the side they do not
    R = np.array(RING)
    seg = np.stack([np.diff(R[:, 1]), -np.diff(R[:, 0])], 1)
    seg /= np.linalg.norm(seg, axis=1)[:, None]
    n = np.concatenate([seg[:1], seg[:-1] + seg[1:], [[0, 1]]])
    n /= np.linalg.norm(n, axis=1)[:, None]
    for i in (2, 3):
        n[i] = (1, 0)
    front = SEAT if head else END
    for s in (1, -1):
        sheet, plane = sides[s]
        at = lambda i, z: (s * R[i][0], R[i][1], z)
        nn = lambda i: (s * n[i][0], n[i][1], 0)
        for i in range(len(R) - 1):
            if i == 2:
                continue
            up = n[i][1] + n[i + 1][1] > 1.45
            put([[at(i, -END), at(i, front), at(i + 1, front), at(i + 1, -END)]], [[nn(i), nn(i), nn(i + 1), nn(i + 1)]], roof if up else sheet, flat if up else plane)
        # the wall between the doors, the doors back in their pockets
        cuts = [front, *(z + m * OPEN for z in DOORS[kind] for m in (1, -1)), -END]
        x, xi, out = s * R[2][0], s * (R[2][0] - STEP_IN), (s, 0, 0)
        for a, b in zip(cuts[::2], cuts[1::2]):
            face([(x, D0, a), (x, D0, b), (x, D1, b), (x, D1, a)], out, sheet, plane)
        for z in DOORS[kind]:
            a, b = z + OPEN, z - OPEN
            face([(xi, D0, a), (xi, D0, b), (xi, D1, b), (xi, D1, a)], out, sheet, plane)
            for q, nq in (([(x, D0, a), (xi, D0, a), (xi, D1, a), (x, D1, a)], (0, 0, -1)), ([(x, D0, b), (xi, D0, b), (xi, D1, b), (x, D1, b)], (0, 0, 1)), ([(x, D1, a), (xi, D1, a), (xi, D1, b), (x, D1, b)], (0, -1, 0)), ([(x, D0, a), (xi, D0, a), (xi, D0, b), (x, D0, b)], (0, 1, 0))):
                put([q], [[nq] * 4], 'grey' if nq[1] else 'steel', lambda x, y, z: (0 * x + 0.5, 0 * y + 0.5))
        # the display beside the middle door
        y0, y1, xo = 3.040, 3.200, s * (R[4][0] + 0.004)
        put([[(xo, y0, 0.40), (xo, y0, -0.40), (xo - s * 0.004, y1, -0.40), (xo - s * 0.004, y1, 0.40)]], [[out] * 4], 'beside', (lambda x, y, z: (-z, (y - 3.12) * 1.25)) if s > 0 else (lambda x, y, z: (z, (y - 3.12) * 1.25)), part='gloss')

    # ---- the ends (the leading car's front is its nose)
    for e in ((-1,) if head else (-1, 1)):
        rows = [[(-R[i][0], R[i][1], e * END), (R[i][0], R[i][1], e * END), (R[i + 1][0], R[i + 1][1], e * END), (-R[i + 1][0], R[i + 1][1], e * END)] for i in range(len(R) - 1)]
        put(rows, [[(0, 0, e)] * 4] * len(rows), 'end', lambda x, y, z: (x, y))

    m = M('parts')
    skin = {q: k.skin('paint', q) for q in ('dark', 'rubber', 'steel', 'grey', 'wheel', 'frame', 'ceramic', 'copper')}
    wall = {s: k.skin('paint', sides[s][0], plane=sides[s][1]) for s in (1, -1)}
    lid = k.skin('paint', roof, plane=flat)
    # bellows between the cars, folded
    for e in ((-1,) if head else (-1, 1)):
        rings = [[(x * (1 - 0.06 * (i % 2)), 2.12 + (y - 2.12) * (1 - 0.03 * (i % 2)), e * (END - 0.01 + 0.043 * i)) for x, y in ((-0.60, 1.06), (0.60, 1.06), (0.60, 3.02), (0.46, 3.16), (-0.46, 3.16), (-0.60, 3.02))] for i in range(7)]
        m.loft(skin['rubber'], rings, cap0=False)
        m.box(skin['frame'], -0.16, 0.16, 0.62, 0.90, *sorted((e * 9.55, e * 10.0)))
    # the gutters over the doors, the sills under them
    for s in (1, -1):
        a, b = sorted((s * 1.410, s * 1.447))
        m.box(skin['steel'], a, b, 3.250, 3.284, -END, front)
        for z in DOORS[kind]:
            z = z if s > 0 or head else -z
            m.box(skin['steel'], *sorted((s * 1.40, s * 1.470)), 1.085, 1.118, z - OPEN, z + OPEN)
    # ---- under the floor
    m.box(skin['frame'], -1.30, 1.30, 0.935, 1.002, -9.60, 9.60 if not head else 9.0)
    for s in (1, -1):
        turn = 1 if s > 0 or head else -1
        for i, (z1, z0, y0, _) in enumerate(BOXES):
            a, b = sorted((turn * z0, turn * z1))
            box = M('box')
            box.box(wall[s], *sorted((s * (0.35 if i % 3 else 0.62), s * (1.30 - 0.05 * (i % 2)))), y0, 0.936, a, b, bevel=0.018, seg=1)
            m.absorb(box)
    m.cyl(skin['grey'], (-0.22, 0.66, -4.6), (-0.22, 0.66, -2.9), 0.21, seg=12), m.cyl(skin['grey'], (0.26, 0.64, 1.2), (0.26, 0.64, 2.6), 0.18, seg=12)
    for c in (BOGIE, -BOGIE):
        for s in (1, -1):
            f = bogie_frame(c)
            m.loft(wall[s], [[(s * x, y, z) for z, y in f] for x in (1.030, 1.150)])
            for z in (c - AXLE, c + AXLE):
                m.box(wall[s], *sorted((s * 0.98, s * 1.215)), 0.270, 0.605, z - 0.19, z + 0.19, bevel=0.03, seg=1)
                # a wheel: its flange, its tread, its dished face
                ring = lambda r, x: [(s * x, WHEEL + r * math.cos(2 * math.pi * i / 18), z + r * math.sin(2 * math.pi * i / 18)) for i in range(18)]
                m.loft(skin['wheel'], [ring(WHEEL + 0.028, 0.520), ring(WHEEL + 0.026, 0.548), ring(WHEEL, 0.560), ring(WHEEL - 0.004, 0.655), ring(WHEEL - 0.075, 0.655), ring(WHEEL - 0.110, 0.620), ring(0.120, 0.640)])
            with m.at(move(s * 0.96, 0, c)):
                m.lathe(skin['rubber'], [(0.24, 0.70), (0.275, 0.76), (0.275, 0.86), (0.22, 0.935)], seg=14)
            # the brakes' and the dampers' rods, the sand's pipe before the outer wheel
            m.cyl(skin['steel'], (s * 1.190, 0.665, c - 0.62), (s * 1.190, 0.700, c + 0.20), 0.028, seg=6)
        for z in (c - AXLE, c + AXLE):
            m.cyl(skin['steel'], (-0.55, WHEEL, z), (0.55, WHEEL, z), 0.075, seg=8, caps=(False, False))
        m.box(skin['frame'], -1.05, 1.05, 0.42, 0.72, c - 0.20, c + 0.20), m.box(skin['frame'], -0.48, 0.48, 0.22, 0.60, c + 0.35, c + 0.80), m.box(skin['frame'], -0.48, 0.48, 0.22, 0.60, c - 0.80, c - 0.35)
    # ---- on the roof: the cooler, its foot, pipes; the leading car's aerials
    ring = lambda w, l, y, r: [(x, y, z - 0.35) for x, z in rounded(w, l, r, 2)]
    c1 = M('cooler')
    c1.loft(lid, [ring(1.96, 4.14, 3.62, 0.10), ring(1.96, 4.14, 3.965, 0.10), ring(1.90, 4.08, 4.015, 0.08), ring(1.76, 3.94, 4.030, 0.06)], cap0=False)
    k.take(split(c1, wall), sharp=30)
    for x in ((-1.14, 1.14) if not head else (1.14,)):
        m.box(skin['grey'], x - 0.045, x + 0.045, 3.60, 3.67, -9.4, 8.2 if head else 9.4)
    for z in (-6.2, -4.1, 3.4) if head else (-7.6, -4.2):
        m.box(lid, -0.32, 0.32, 3.70, 3.79, z - 0.30, z + 0.30, bevel=0.03, seg=1)
    if head:
        m.box(skin['grey'], -0.05, 0.05, 3.70, 3.98, 6.86, 6.98, bevel=0.02, seg=1), m.box(skin['steel'], -0.20, 0.20, 3.70, 3.735, 7.35, 7.75, bevel=0.01, seg=1)
        nose_parts(k, m, put, skin)
    k.take(m, sharp=40)
    if not head:
        pantograph(k)


def split(m, wall):
    """a part of the roof whose upright faces take their picture from the sides'"""
    m.bm.normal_update()
    for f in m.bm.faces:
        if abs(f.normal.x) > 0.7:
            f.material_index = m.slot(wall[1 if f.normal.x > 0 else -1])
    return m


def nose_parts(k, m, put, skin):
    # ---- the shell, from contour to contour: columns from the left side round to the right one
    t = np.radians([0, 9, 19, 29, 38, 47, 57, 68, 79, 90])
    t = np.concatenate([t, np.pi - t[-2::-1]])
    ys = [1.000, 1.060, 1.300, 1.620, 1.950, 2.250, 2.600, 2.950, 3.260, 3.340, 3.400, 3.460, 3.520, 3.570, 3.615, 3.655, 3.685, 3.705, 3.715]
    p, e = 4.5, 2 / 4.5

    def line(y):
        w, f, z0 = level(y)
        return np.stack([w * np.sign(np.cos(t)) * np.abs(np.cos(t)) ** e, np.full(len(t), y), z0 + (f - z0) * np.sin(t) ** e], 1)
    G = np.stack([line(y) for y in ys])
    # (at the crown a line has no width left: it is the ridge)
    G[-1, :, 0] = 0
    du, dv = np.gradient(G, axis=1), np.gradient(G, axis=0)
    N = np.cross(du, dv)
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    N *= np.where((N[..., :1] * G[..., :1] + N[..., 1:2] * 0.4 + N[..., 2:] * 1.0) < 0, -1, 1)
    N[-1] = (0, 1, 0)
    N[0, :, 1] = 0
    N[:, 0] = [(n[0], n[1], 0) for n in N[:, 0]]
    N[:, -1] = [(n[0], n[1], 0) for n in N[:, -1]]
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    bags = {}
    for j in range(len(ys) - 1):
        for i in range(len(t) - 1):
            q, v = [G[j, i], G[j, i + 1], G[j + 1, i + 1], G[j + 1, i]], [N[j, i], N[j, i + 1], N[j + 1, i + 1], N[j + 1, i]]
            mean = np.mean(v, 0)
            where = 'roof' if mean[1] > 0.72 else 'front' if 4 <= i < len(t) - 5 else 'left' if i < 4 else 'right'
            bags.setdefault(where, ([], []))
            bags[where][0].append(q), bags[where][1].append(v)
    for where, (q, v) in bags.items():
        put(q, v, where, {'roof': lambda x, y, z: (z, x), 'front': lambda x, y, z: (x, y)}.get(where, lambda x, y, z: (z, y)))

    def patch(x0, x1, y0, y1, n, out, sheet, plane, **more):
        """a piece of the front, `out` m before it"""
        xs, q, v = np.linspace(x0, x1, n + 1), [], []
        f = lambda x, y: np.array([x, y, nose(x, y) + out])
        for a, b in zip(xs[:-1], xs[1:]):
            c = [f(a, y0), f(b, y0), f(b, y1), f(a, y1)]
            nn = np.cross(c[1] - c[0], c[3] - c[0])
            nn *= np.sign(nn[2]) / np.linalg.norm(nn)
            q.append(c), v.append([nn] * 4)
        put(q, v, sheet, plane, **more)
    for s in (1, -1):
        for (x0, x1, y0, y1), shine in ((HEAD, (1, 0, 0)), (TAIL, (0, 1, 0))):
            patch(s * x0, s * x1, y0, y1, 3, 0.012, 'ceramic', lambda x, y, z: (0 * x + 0.5, 0 * y + 0.5), part='lamp', shine=shine)
            # (its frame)
            for a, b, c, d in ((x0 - 0.012, x1 + 0.012, y1, y1 + 0.014), (x0 - 0.012, x1 + 0.012, y0 - 0.014, y0)):
                patch(s * a, s * b, c, d, 3, 0.014, 'steel', lambda x, y, z: (0 * x + 0.5, 0 * y + 0.5))
    patch(-0.46, 0.46, 3.050, 3.230, 4, 0.008, 'board', lambda x, y, z: (x * 0.5 / 0.46, (y - 3.14) / 0.9), part='gloss')
    # ---- the skirt, the coupler, handrails by the driver's doors, wipers
    c = np.stack([1.30 * np.sign(np.cos(t)) * np.abs(np.cos(t)) ** e, 0 * t, 8.70 + 0.98 * np.sin(t) ** e], 1)[2:-2]
    q, v = [], []
    for a, b in zip(c[:-1], c[1:]):
        n = np.array([b[2] - a[2], -0.10, a[0] - b[0]])
        n *= np.sign(n[0] * (a[0] + b[0]) + n[2]) / np.linalg.norm(n)
        q.append([a + (0, 0.99, 0), b + (0, 0.99, 0), b * (0.97, 1, 0.995) + (0, 0.21, 0), a * (0.97, 1, 0.995) + (0, 0.21, 0)]), v.append([n] * 4)
    put(q, v, 'front', lambda x, y, z: (x, y))
    m.cyl(skin['steel'], (0, 0.86, 9.30), (0, 0.86, 9.95), 0.11, seg=10), m.box(skin['steel'], -0.17, 0.17, 0.70, 1.02, 9.88, 10.02, bevel=0.03, seg=1), m.box(skin['frame'], -0.10, 0.10, 0.60, 0.70, 9.72, 9.98)
    for s in (1, -1):
        for z in (7.985, 8.640):
            m.tube(skin['steel'], [(s * 1.425, 1.20, z), (s * 1.475, 1.24, z), (s * 1.475, 2.05, z), (s * 1.425, 2.09, z)], 0.013, seg=4)
        x0, x1 = s * 0.56, s * 0.16
        pts = [(x0, 2.165, nose(x0, 2.165) + 0.040), ((x0 + x1) / 2, 2.46, nose((x0 + x1) / 2, 2.46) + 0.035), (x1, 2.80, nose(x1, 2.80) + 0.022)]
        m.tube(skin['rubber'], pts, 0.012, seg=4)


def pantograph(k):
    """one arm, its knee towards the car's end: raised to the wire (the game folds it away on the cars that have none)"""
    from traffic_kit import M
    skin = {q: k.skin('matte', q) for q in ('steel', 'grey', 'ceramic', 'copper', 'frame')}
    m, z = M('pantograph'), 5.90
    for x in (-0.52, 0.52):
        for dz in (-0.62, 0.62):
            m.lathe(skin['ceramic'], [(0.055, 3.66), (0.075, 3.70), (0.050, 3.72), (0.075, 3.75), (0.050, 3.77), (0.070, 3.80), (0.045, 3.83)], seg=8, cx=x, cz=z + dz)
        m.box(skin['steel'], x - 0.035, x + 0.035, 3.83, 3.89, z - 0.75, z + 0.75)
    for dz in (-0.66, 0.0, 0.66):
        m.box(skin['steel'], -0.55, 0.55, 3.835, 3.885, z + dz - 0.03, z + dz + 0.03)
    knee, high = (0, 4.42, z - 1.18), HIGH
    m.cyl(skin['steel'], (0, 3.90, z + 0.35), knee, 0.052, 0.042, seg=8)
    m.cyl(skin['steel'], (-0.10, 3.90, z + 0.52), (-0.02, 4.36, z - 1.02), 0.018, seg=5)
    m.cyl(skin['steel'], knee, (0, high - 0.12, z + 0.30), 0.040, 0.028, seg=8), m.cyl(skin['steel'], (0.05, 4.44, z - 1.10), (0.05, high - 0.16, z + 0.24), 0.011, seg=4)
    m.cyl(skin['steel'], (-0.42, high - 0.11, z + 0.30), (0.42, high - 0.11, z + 0.30), 0.022, seg=6)
    for dz in (0.05, 0.55):
        m.box(skin['copper'], -0.54, 0.54, high - 0.030, high, z + dz - 0.022, z + dz + 0.022)
        for s in (1, -1):
            m.tube(skin['steel'], [(s * 0.53, high - 0.012, z + dz), (s * 0.72, high - 0.050, z + dz), (s * 0.86, high - 0.170, z + dz)], 0.012, seg=5)
    for s in (1, -1):
        m.cyl(skin['steel'], (s * 0.42, high - 0.11, z + 0.30), (s * 0.42, high - 0.03, z + 0.05), 0.012, seg=4), m.cyl(skin['steel'], (s * 0.42, high - 0.11, z + 0.30), (s * 0.42, high - 0.03, z + 0.55), 0.012, seg=4)
    m.cyl(skin['copper'], (0.52, 3.86, z - 0.75), (0.86, 3.70, z - 1.10), 0.020, seg=5), m.box(skin['grey'], -0.20, 0.20, 3.70, 3.84, z - 0.22, z + 0.12)
    k.take(m, sharp=40)


HIGH = 5.00                                               # the wire over the rails' heads


# ---------------------------------------------------------------------------------------------------- the files

def pack(meshes, lamps, source):
    """trainCars.ts `packTrains`"""
    import gzip
    import json
    import struct
    parts, heads = [], []
    for name, kit in meshes:
        P, N, T = [], [], []
        for f, part in (('paint', 0), ('lamp', None), ('gloss', 3), ('matte', 4)):
            if not kit.bags[f][0]:
                continue
            p, n, uv, c = (np.concatenate(b) for b in kit.bags[f])
            code = np.where(c[:, 0] > 0.5, 1, 2) if part is None else np.full(len(p), part)
            P.append(np.round(p * 1000)), T.append(np.round(np.clip(uv, 0, 1) * 65535)), N.append(np.c_[np.round(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9) * 127), code])
        P, N, T = np.concatenate(P), np.concatenate(N), np.concatenate(T)
        key = np.concatenate([P, N, T], 1).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        order = np.argsort(first)
        rank = np.empty(len(order), int)
        rank[order] = np.arange(len(order))
        pick, t = first[order], rank[inv.ravel()].reshape(-1, 3)
        p = P[pick]
        area = np.linalg.norm(np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), axis=1)
        t = t[area > 1.0]
        print(f'{name}: {len(t)} triangles, {len(pick)} corners; {np.abs(P).max(0) / 1000} m')
        heads.append({'name': name, 'corners': len(pick), 'faces': len(t)})
        parts += [P[pick].astype('<i2').tobytes(), N[pick].astype('i1').tobytes(), T[pick].astype('<u2').tobytes(), t.astype('<u2').tobytes()]
    pad = lambda b: b + b'\0' * (-len(b) % 4)
    text = json.dumps({'stamp': source, 'liveries': [{'id': NAME, 'model': NAME}], 'lamps': {NAME: lamps}, 'meshes': heads}, separators=(',', ':')).encode()
    return gzip.compress(struct.pack('<I', len(text)) + pad(text) + b''.join(pad(b) for b in parts), 9, mtime=0)


def main():
    import shutil
    import subprocess
    import tempfile

    import prop_kit as K
    import traffic_kit as T
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = {a.lstrip('-'): b for a, b in zip(argv[::2], argv[1::2])}
    if 'out' not in opt:
        raise SystemExit(__doc__)
    work = tempfile.mkdtemp(prefix='commuter-')
    K.clear_scene()
    kits = []
    for kind in ('head', 'mid'):
        kit = T.Kit(design())
        car(kit, kind)
        kits.append((f'{NAME}-{kind}-near', kit))
    mid = lambda b: [round((b[0] + b[1]) / 2, 3), round((b[2] + b[3]) / 2, 3), round(nose((b[0] + b[1]) / 2, (b[2] + b[3]) / 2) + 0.012, 3), round((b[1] - b[0]) / 2, 3)]
    os.makedirs(opt['out'], exist_ok=True)
    with open(os.path.join(opt['out'], f'{NAME}.bin'), 'wb') as fh:
        fh.write(pack(kits, {'head': mid(HEAD), 'tail': mid(TAIL)}, T.stamp(NAME)))
    T.painted(NAME, work, design())
    # (nothing is multiplied by the alpha: colours count under the windows too)
    save = f"from PIL import Image; Image.open(r'{work}/texture.png').save(r'{opt['out']}/{NAME}.webp', quality=86, alpha_quality=92, method=5, exact=True); Image.open(r'{work}/skin.png').save(r'{opt['out']}/{NAME}-skin.webp', quality=82, method=5)"
    subprocess.run([*T.host_python(), '-c', save], check=True)
    for f in (f'{NAME}.bin', f'{NAME}.webp', f'{NAME}-skin.webp'):
        print(f, round(os.path.getsize(os.path.join(opt['out'], f)) / 1024), 'kB')
    if 'look' in opt:
        look(kits, work, opt['look'])
    shutil.rmtree(work, ignore_errors=True)


def look(kits, work, out):
    """the two cars in neutral light"""
    import bpy

    import prop_kit as K
    from mathutils import Vector
    os.makedirs(out, exist_ok=True)
    K.clear_scene()
    images = K.load_image(os.path.join(work, 'texture.png')), K.load_image(os.path.join(work, 'skin.png'), False)
    mats = {}
    for part, glow in (('paint', 0), ('gloss', 1.6), ('matte', 0), ('head', 5), ('tail', 2)):
        mat = bpy.data.materials.new(part)
        mat.use_nodes = True
        nt = mat.node_tree
        p = nt.nodes['Principled BSDF']
        c, s = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeTexImage')
        c.image, s.image = images
        c.image.alpha_mode = 'CHANNEL_PACKED'
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(c.outputs['Color'], p.inputs['Base Color']), nt.links.new(s.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Red'], p.inputs['Roughness']), nt.links.new(sep.outputs['Green'], p.inputs['Metallic'])
        if part == 'gloss':
            nt.links.new(c.outputs['Color'], p.inputs['Emission Color'])
        elif glow:
            p.inputs['Emission Color'].default_value = (1, 0.93, 0.82, 1) if part == 'head' else (1, 0.03, 0.02, 1)
        p.inputs['Emission Strength'].default_value = glow
        mats[part] = mat
    cars = []
    for name, kit in kits:
        for f in ('paint', 'gloss', 'matte', 'lamp'):
            if not kit.bags[f][0]:
                continue
            p, n, uv, c = (np.concatenate(b) for b in kit.bags[f])
            for part, on in ((('head', c[:, 0] > 0.5), ('tail', c[:, 0] < 0.5)) if f == 'lamp' else ((f, np.ones(len(p), bool)),)):
                q, v, t = p[on], n[on], uv[on]
                me = bpy.data.meshes.new(name)
                me.from_pydata([K.B(*a) for a in q], [], [(i, i + 1, i + 2) for i in range(0, len(q), 3)])
                layer = me.uv_layers.new()
                layer.data.foreach_set('uv', np.stack([t[:, 0], 1 - t[:, 1]], 1).ravel())
                me.normals_split_custom_set([tuple(K.B(*a)) for a in v])
                me.materials.append(mats[part])
                ob = bpy.data.objects.new(name, me)
                bpy.context.scene.collection.objects.link(ob)
                cars.append((name, ob))
    for name, ob in cars:
        if '-mid-' in name:
            ob.location = K.B(0, 0, -20)
    sc = bpy.context.scene
    sc.render.engine, sc.cycles.samples, sc.cycles.device, sc.cycles.use_denoising = 'CYCLES', 40, 'CPU', True
    sc.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value, world.node_tree.nodes['Background'].inputs[1].default_value = (0.55, 0.65, 0.80, 1), 0.9
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = 3.2, 0.02
    sun.rotation_euler = (math.radians(48), 0, math.radians(35))
    sc.collection.objects.link(sun)
    ground = bpy.data.meshes.new('ground')
    ground.from_pydata([(-200, -200, -0.15), (200, -200, -0.15), (200, 200, -0.15), (-200, 200, -0.15)], [], [(0, 1, 2, 3)])
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.16, 0.155, 0.15, 1)
    ground.materials.append(gm)
    sc.collection.objects.link(bpy.data.objects.new('ground', ground))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    for n, eye, at, lens, size in (('front', (4.6, 1.9, 17.2), (0.35, 2.0, 7.0), 42, (1100, 760)), ('side', (15.0, 2.1, 5.0), (0, 2.05, 5.0), 26, (1500, 560)), ('mid', (8.2, 3.3, -11.0), (0, 2.0, -17.5), 26, (1100, 700)), ('close', (4.2, 1.6, 4.0), (1.2, 1.9, -1.0), 30, (1100, 700)), ('roof', (6.5, 8.0, -4.0), (0, 3.4, -16.0), 32, (1100, 700))):
        cam.location, cam.data.lens = K.B(*eye), lens
        cam.rotation_euler = (Vector(K.B(*at)) - Vector(K.B(*eye))).to_track_quat('-Z', 'Y').to_euler()
        sc.render.resolution_x, sc.render.resolution_y = size
        sc.render.filepath = os.path.join(out, f'{n}.png')
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
