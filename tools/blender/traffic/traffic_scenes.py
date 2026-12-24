"""
The small scenes behind the pictures on the town's vehicles (`traffic_kit.snapshot`): wheels, the seats and the dashboard
behind the glass, what lies in a lamp or a grille. Everything in the game's frame, metres.
"""
import math

import bpy
from mathutils import Matrix

import prop_kit as K
from prop_kit import M, move, rot_x, rot_y, rot_z
from traffic_kit import plain, snapshot

BACK, AHEAD, FROM_LEFT, FROM_RIGHT = (0, 0, -1), (0, 0, 1), (-1, 0, 0), (1, 0, 0)
AXLE = rot_z(-math.pi / 2)     # a lathe's axis (up) turned outwards


# ---------------------------------------------------------------------------------------------------- wheels

def spokes(m, mat, n, at, twist=0.0, pair=0.0, turn=0.0):
    """n spokes round the axle (+y here): at = [(radius, width, height over the hub's plane, thickness)] from the hub out; pair: two side by side, rad apart"""
    for k in range(n):
        for off in ((-pair / 2, pair / 2) if pair else (0.0,)):
            a = 2 * math.pi * k / n + off + turn
            with m.at(rot_y(a)):
                rings = []
                for i, (r, w, y, t) in enumerate(at):
                    s = twist * i / max(1, len(at) - 1)
                    x, z = r * math.cos(s), r * math.sin(s)
                    b = min(w, t) * 0.32
                    rings.append([(x, y + dy, z + dz) for dz, dy in ((-w / 2, -t), (-w / 2, -b), (-w / 2 + b, 0), (w / 2 - b, 0), (w / 2, -b), (w / 2, -t))])
                m.loft(mat, rings)


def ring_of(m, mat, n, r, size, y0, y1, seg=6, turn=0.0):
    """n small cylinders in a circle: nuts, holes"""
    for k in range(n):
        a = 2 * math.pi * k / n + turn
        x, z = r * math.cos(a), r * math.sin(a)
        m.cyl(mat, (x, y0, z), (x, y1, z), size, seg=seg)


def tyre(m, R, rim, width=0.18):
    rubber = plain('rubber', '#1b1b1c', 0.85)
    h = R - rim
    prof = [(rim - 0.004, -0.014), (rim + 0.10 * h, -0.004), (rim + 0.16 * h, -0.006), (rim + 0.30 * h, -0.001), (rim + 0.32 * h, 0.0015), (rim + 0.37 * h, 0.0015), (rim + 0.39 * h, -0.001),
            (rim + 0.72 * h, -0.003), (rim + 0.74 * h, -0.0015), (rim + 0.80 * h, -0.004), (rim + 0.9 * h, -0.012), (R, -0.034), (R, -width)]
    m.lathe(rubber, prof[::-1], seg=96, caps=(False, False))
    # (the size and so on, moulded into the rubber: blocks too small to be read)
    for k in range(26):
        if k % 13 in (4, 5, 6, 11, 12):
            continue
        with m.at(rot_y(2 * math.pi * k / 26)):
            m.box(rubber, rim + 0.48 * h, rim + 0.62 * h, -0.002, 0.0005, -0.007, 0.006)


def wheel_picture(path, R, rim, face, px=700):
    """a wheel from outside: face(m) puts what is inside the rim's lip into it (the axle is +y, its plane y = 0 the lip's)"""
    m = M('wheel')
    with m.at(AXLE):
        tyre(m, R, rim)
        dark = plain('well', '#0b0b0c', 0.9)
        m.lathe(dark, [(0.001, -0.12), (rim - 0.012, -0.12), (rim - 0.010, -0.02)], seg=64, caps=(False, False))
        face(m)
    ob = m.build(sharp=40)
    snapshot(path, [ob], (0, 0, 0), FROM_LEFT, 2 * R + 0.02, 2 * R + 0.02, px / (2 * R), samples=48)


def lip(m, mat, rim, deep=0.03, wide=0.012):
    m.lathe(mat, [(rim - wide - 0.004, -deep), (rim - wide, -0.004), (rim - wide * 0.7, 0.0), (rim - 0.002, 0.0), (rim + 0.001, -0.006)], seg=96, caps=(False, False))


# ---------------------------------------------------------------------------------------------------- the inside of a cabin

def seat(m, cloth, frame, x, z, y=0.62, w=0.50, high=0.60, lean=20, rest=True, cover=None, depth=0.50):
    """z = where the back begins, y = the cushion's top"""
    m.box(cloth, x - w / 2, x + w / 2, y - 0.13, y, z - 0.02, z + depth, bevel=0.04)
    with m.at(move(x, y - 0.03, z)):
        with m.at(rot_x(math.radians(-lean))):
            s = [(-0.5, 0.0), (-0.52, 0.45), (-0.46, 0.85), (-0.36, 1.0), (0.36, 1.0), (0.46, 0.85), (0.52, 0.45), (0.5, 0.0)]
            m.loft(cloth, [[(a * w * k, b * high + (0.01 if k < 1 else 0), q) for a, b in s] for q, k in ((-0.055, 0.94), (-0.03, 1.0), (0.03, 1.0), (0.055, 0.93))])
            if cover:
                m.box(cover, -w * 0.40, w * 0.40, high * 0.52, high * 1.015, -0.062, 0.062, bevel=0.01)
            if rest:
                for q in (-0.05, 0.05):
                    m.cyl(frame, (q, high * 0.97, 0), (q, high + 0.06, 0), 0.006, seg=8)
                m.box(cover or cloth, -0.13, 0.13, high + 0.04, high + 0.21, -0.045, 0.05, bevel=0.035, seg=3)


def bench(m, cloth, frame, z, y=0.62, w=1.22, high=0.56, lean=22, rests=(-0.38, 0.38), cover=None, depth=0.50):
    m.box(cloth, -w / 2, w / 2, y - 0.13, y, z - 0.02, z + depth, bevel=0.04)
    with m.at(move(0, y - 0.03, z)):
        with m.at(rot_x(math.radians(-lean))):
            m.box(cloth, -w / 2, w / 2, 0, high, -0.06, 0.06, bevel=0.04)
            for x in rests:
                m.box(cover or cloth, x - 0.13, x + 0.13, high + 0.02, high + 0.17, -0.045, 0.045, bevel=0.035, seg=3)


def helm(m, mat, x, y, z, r=0.185, tilt=26):
    """the steering wheel, its middle"""
    with m.at(move(x, y, z) @ rot_x(math.radians(-tilt))):
        m.torus(mat, (0, 0, 0), r, 0.015, 'z', 40, 10)
        m.box(mat, -0.075, 0.075, -0.06, 0.055, 0.0, 0.05, bevel=0.02)
        for a, b in ((-1, 0), (1, 0)):
            m.box(mat, min(a * r, 0), max(a * r, 0), -0.018, 0.022, 0.008, 0.028, bevel=0.006)
        m.box(mat, -0.02, 0.02, -r, 0, 0.008, 0.028, bevel=0.006)
        m.cyl(mat, (0, 0, 0.03), (0, -0.05, 0.38), 0.035, seg=12)


class Cabin:
    """
    The inside of a vehicle between its glass: hulls (floor, roof, the panels under the windows, pillars) and what is
    put in by `add`. `shots` takes it from the left, the front and the back; the hull nearest to the camera is left out, and
    where one looks through a far window the picture stays open.
    """

    def __init__(self, half, floor, roof, belt, z0, z1, screen, tail, pillars=(), top=0.60, trim='#3a3a3c', lining='#a8a59e', back_belt=None):
        """z0, z1: the back and the front wall under the glass; screen, tail: z of the roof's front and rear edge; pillars: [(z at the belt, z at the roof, width)]. What the pictures show: `cabin_frame` (traffic_shape.py)"""
        self.half, self.floor, self.roof, self.belt, self.z0, self.z1 = half, floor, roof, belt, z0, z1
        t, l, c = plain('trim', trim, 0.8), plain('lining', lining, 0.9), plain('carpet', '#161617', 0.95)
        self.walls = {}
        m = M('body')
        m.quad(c, [(-half, floor, z0), (-half, floor, z1), (half, floor, z1), (half, floor, z0)])
        m.box(l, -top, top, roof, roof + 0.02, tail, screen)
        self.walls['body'] = m
        for name, s in (('left', 1), ('right', -1)):
            m = M(name)
            m.box(t, min(s * half, s * (half + 0.05)), max(s * half, s * (half + 0.05)), floor, belt, z0, z1)
            for a, b, w in pillars:
                m.loft(l, [[(s * half, belt, a - w / 2), (s * half, belt, a + w / 2), (s * (half + 0.04), belt, a + w / 2), (s * (half + 0.04), belt, a - w / 2)],
                           [(s * top, roof, b - w / 2), (s * top, roof, b + w / 2), (s * (top + 0.04), roof, b + w / 2), (s * (top + 0.04), roof, b - w / 2)]])
            m.box(l, min(s * top, s * (top + 0.05)), max(s * top, s * (top + 0.05)), roof - 0.05, roof + 0.02, tail, screen, bevel=0.01)
            self.walls[name] = m
        m = M('front')
        m.box(t, -half, half, floor, belt, z1, z1 + 0.05)
        for s in (-1, 1):
            m.loft(l, [[(s * half, belt, z1 - 0.03), (s * half, belt, z1 + 0.03), (s * (half + 0.05), belt, z1 + 0.03), (s * (half + 0.05), belt, z1 - 0.03)],
                       [(s * top, roof, screen - 0.03), (s * top, roof, screen + 0.03), (s * (top + 0.05), roof, screen + 0.03), (s * (top + 0.05), roof, screen - 0.03)]])
        self.walls['front'] = m
        m = M('rear')
        bb = back_belt or belt
        m.box(t, -half, half, floor, bb, z0 - 0.05, z0)
        for s in (-1, 1):
            m.loft(l, [[(s * (half - 0.05), bb, z0 - 0.03), (s * (half - 0.05), bb, z0 + 0.03), (s * (half + 0.05), bb, z0 + 0.03), (s * (half + 0.05), bb, z0 - 0.03)],
                       [(s * (top - 0.05), roof, tail - 0.03), (s * (top - 0.05), roof, tail + 0.03), (s * (top + 0.05), roof, tail + 0.03), (s * (top + 0.05), roof, tail - 0.03)]])
        self.walls['rear'] = m
        self.things = M('things')

    def shots(self, out, sides=('left', 'front', 'rear'), px=330, light=1.0, samples=64, rise=(0.0, 0.0)):
        """rise: how steeply one looks up into it (m a metre inwards; from the sides, from the ends): from the street one sees the ceiling of a bus and the lamps there"""
        obs = {k: m.build(sharp=35) for k, m in self.walls.items()}
        obs['things'] = self.things.build(sharp=35)
        ym, h = (self.floor + self.roof) / 2, self.roof - self.floor + 0.10
        for side in sides:
            for n, o in obs.items():
                o.hide_render = n == side
            look = {'left': FROM_LEFT, 'right': FROM_RIGHT, 'front': BACK, 'rear': AHEAD}[side]
            wide = self.z1 - self.z0 + 0.2 if side in ('left', 'right') else 2 * self.half + 0.16
            # (what lies d behind the glass sinks by k · d; Blender's x, y, z = the game's x, -z, y)
            a, b, c = {'left': (-1, 0, self.half), 'right': (1, 0, self.half), 'front': (0, 1, self.z1), 'rear': (0, -1, -self.z0)}[side]
            k = rise[side in ('front', 'rear')]
            sunk = Matrix(((1, 0, 0, 0), (0, 1, 0, 0), (-k * a, -k * b, 1, -k * c), (0, 0, 0, 1)))
            for o in obs.values() if k else ():
                o.data.transform(sunk)
            snapshot(out(side), [], (0, ym, (self.z0 + self.z1) / 2), look, wide, h, px, dark=light, samples=samples)
            for o in obs.values() if k else ():
                o.data.transform(sunk.inverted())
        for o in obs.values():
            bpy.data.objects.remove(o)
