"""
The cabin seen through the glass: carpeted floor, door cards with arm rests, firewall and dash with the instruments'
hood, two front seats with bolsters and head rests on posts, the rear bench, the luggage deck under the hatch, the
grey headliner, the three-spoke wheel on the right (RHD), gear lever, hand brake and the mirror at the screen's top.
The shell is built as a half and mirrored (build_halves); the furniture comes from car_common (furnish).
"""
import math

from mathutils import Vector

import car_common as CC
import hayate_kit as K
import hayate_body as BD

FLOOR_Y = 0.30
Z_FRONT = BD.Z_COWL - 0.01         # firewall / dash front
Z_BACK = BD.Z_HATCH + 0.03         # behind the luggage deck
DECK_Y = 0.64
X_REAR_IN = 0.56                   # rear trim panels inboard of the wheel houses


def x_in(z):
    """half width of the cabin's side trim at z"""
    x = BD.HULL('h8', z)[0] - 0.055
    if z < -0.70:
        return min(x, K.lerp(x, X_REAR_IN, K.smoothstep(-0.70, -0.85, z)))
    return x


def y_belt(z):
    return BD.HULL('h8', z)[1] - 0.012


def _zs(z0, z1, n):
    return [K.lerp(z0, z1, k / n) for k in range(n + 1)]


def shell(mesh):
    """left half: floor, door card, firewall, rear wall (normals into the cabin)"""
    zs = _zs(Z_FRONT, Z_BACK, 16)
    # side trim from the floor to the belt
    for a, b in zip(zs[:-1], zs[1:]):
        q = [(x_in(a), FLOOR_Y, a), (x_in(b), FLOOR_Y, b), (x_in(b), y_belt(b), b), (x_in(a), y_belt(a), a)]
        mesh.face(q, 'interior', out=(-1, 0, 0))
        # the top of the door card meets the hull's belt (a narrow ledge)
        xa, xb = BD.HULL('h8', a)[0], BD.HULL('h8', b)[0]
        q = [(x_in(a), y_belt(a), a), (x_in(b), y_belt(b), b), (xb - 0.004, y_belt(b) + 0.004, b), (xa - 0.004, y_belt(a) + 0.004, a)]
        mesh.face(q, 'trim', out=(0, 1, 0))
        # floor (the rear part rises to the luggage deck behind the rear seat)
        ya = FLOOR_Y if a > -1.40 else DECK_Y
        yb = FLOOR_Y if b > -1.40 else DECK_Y
        mesh.face([(0, ya, a), (x_in(a), ya, a), (x_in(b), yb, b), (0, yb, b)], 'c_carpet', out=(0, 1, 0))
    # firewall up to the dash
    xf = x_in(Z_FRONT)
    mesh.face([(0, FLOOR_Y, Z_FRONT), (xf, FLOOR_Y, Z_FRONT), (xf, 0.64, Z_FRONT), (0, 0.64, Z_FRONT)], 'interior', out=(0, 0, -1))
    # rear wall behind the deck, up to the hull top
    yb = BD.HULL('h10', Z_BACK)[1] - 0.01
    xb = x_in(Z_BACK)
    mesh.face([(0, DECK_Y, Z_BACK), (xb, DECK_Y, Z_BACK), (xb, y_belt(Z_BACK), Z_BACK), (0, yb, Z_BACK)], 'interior', out=(0, 0, 1))


def dash(mesh):
    """dash: a slab from the windscreen base back over the knees (left half); the console between the seats"""
    xf = x_in(Z_FRONT)
    z0, z1 = Z_FRONT, 0.40
    top = 0.86
    # top surface: under the windscreen, slightly higher at the back edge
    mesh.face([(0, top - 0.04, z0), (xf, top - 0.04, z0), (xf, top, z1), (0, top, z1)], 'c_dash', out=(0, 1, 0))
    # rear face down to the knee panel, then back to the firewall
    mesh.face([(0, top, z1), (xf, top, z1), (xf, 0.64, z1 + 0.06), (0, 0.64, z1 + 0.06)], 'trim', out=(0, 0, -1))
    mesh.face([(0, 0.64, z1 + 0.06), (xf, 0.64, z1 + 0.06), (xf, 0.64, z0), (0, 0.64, z0)], 'interior', out=(0, -1, 0))
    mesh.face([(xf, 0.64, z0), (xf, 0.64, z1 + 0.06), (xf, top, z1), (xf, top - 0.04, z0)], 'interior', out=(-1, 0, 0))
    # centre console (half)
    mesh.box('interior', 0.0, 0.095, FLOOR_Y, 0.52, -0.45, 0.46)


def seats(mesh):
    """left half: the luggage deck's front edge (closes the step behind the rear seat)"""
    mesh.face([(0, FLOOR_Y, -1.40), (X_REAR_IN, FLOOR_Y, -1.40), (X_REAR_IN, DECK_Y, -1.40), (0, DECK_Y, -1.40)], 'interior', out=(0, 0, 1))


def headliner(mesh):
    """the roof's inside, a little under the roof skin (normals down)"""
    zs = _zs(BD.Z_ATOP - 0.02, BD.Z_CTOP - 0.01, 8)
    rows = []
    for z in zs:
        row = []
        for k in range(6):
            s = k / 5
            x, y = BD.g_top(z, s)
            row.append((x, y - 0.03, z))
        rows.append(row)
    for j in range(len(rows) - 1):
        for i in range(len(rows[0]) - 1):
            q = [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]]
            mesh.face(q, 'c_lining', out=(0, -1, 0))


def furnish(mesh):
    """the whole cabin's furniture (not mirrored: the driver sits on the right, −x)"""
    for x in (-0.36, 0.36):
        CC.seat(mesh, x, FLOOR_Y, -0.52, width=0.50, length=0.50, h=0.20, back=0.60, recline=20.0, headrest='posts')
    CC.bench(mesh, -0.54, 0.54, FLOOR_Y, -1.30, length=0.44, h=0.18, back=0.46, recline=28.0)
    CC.steering_wheel(mesh, (-0.36, 0.78, 0.25), tilt=28.0, R=0.180)
    CC.binnacle(mesh, -0.36, 0.858, 0.40, width=0.42, height=0.070, depth=0.22, drop=0.030)
    CC.gear_lever(mesh, 0.0, 0.52, 0.12)
    CC.hand_brake(mesh, 0.0, 0.52, -0.42)
    CC.inside_mirror(mesh, 1.147, 0.200)
    for s in (1, -1):
        CC.arm_rest(mesh, s * x_in(-0.15), 0.60, -0.40, 0.12, s)


def reveals(mesh):
    """Turn the door and hatch trim up to the inside of the existing glazing."""
    rows, _, _ = BD.greenhouse_grid()
    a, b, c, q = (sum(BD.G_COUNTS[:i]) for i in range(1, 5))
    last = q + BD.G_GLASS_END

    def inset(row, i, dx=0.012, dy=0.012):
        x, y, z = rows[row][i]
        return max(x - dx, 0.0), y - dy, z

    def join(left, right, mat='interior', out=(-1, 0, 0)):
        for u, v, w, r in zip(left, left[1:], right[1:], right):
            mesh.face([u, v, w, r], mat, smooth=False, out=out)

    steps = [0, 3, 6, a, 14, b, c, 22, 25, 28, q]
    # Sill return and the door tops. The trim narrows over the rear wheel.
    bottom = [inset(1, i, 0.007, 0.006) for i in steps]
    join(bottom, [(x_in(z), y_belt(z) - 0.012, z) for _, _, z in bottom])
    # Upper side window reveal and pillars follow the differing slopes of
    # the quarter window, roof and hatch glass.
    top = [inset(2, i, 0.011, 0.0) for i in steps]
    rail = [inset(3, i, 0.013, 0.009) if i < q else inset(3, i, 0.024, 0.022) for i in steps]
    join(top, rail)
    join(rail, [inset(6, i, 0.003, 0.006) for i in steps], 'c_lining', (-1, -1, 0))
    join([inset(1, i, 0.014, 0.010) for i in (b, c)],
         [inset(2, i, 0.017, 0.0) for i in (b, c)])
    # Meet the existing headlining and the rear window surround.
    across = [6, 8, 10, 13]
    for end, z in ((a, BD.Z_ATOP - 0.02), (q, BD.Z_CTOP - 0.01)):
        edge = [inset(j, end, 0.0, 0.005) for j in across]
        join(edge, [(x, y - 0.026, z) for x, y, _ in edge], 'c_lining', (0, -1, 0))
    hatch = [q, 33, 36, 39, last]
    join([inset(3, i, 0.024, 0.022) for i in hatch],
         [inset(7, i, 0.0, 0.015) for i in hatch], 'interior', (-1, -1, 0))
    join([inset(1, i, 0.016, 0.01) for i in hatch], [inset(3, i, 0.024, 0.022) for i in hatch])
    rear = [inset(j, last, 0.014, 0.016) for j in (1, 3, 7, 10, 13)]
    join(rear, [(min(x, 0.555), 0.80, -1.927) for x, _, _ in rear], 'interior', (0, 0, 1))
    # Carry the dash up to the base of the windscreen.
    lip = [inset(j, 0, 0.006, 0.012) for j in (1, 6, 8, 10, 13)]
    join(lip, [(min(x, x_in(Z_FRONT)), 0.810, Z_FRONT) for x, _, _ in lip], 'c_dash', (0, 0, -1))
    join([lip[0], (x_in(Z_FRONT), 0.810, Z_FRONT)], [bottom[1], (x_in(0.52), 0.817, 0.52)])


def build_halves(mesh):
    shell(mesh)
    dash(mesh)
    seats(mesh)
    headliner(mesh)
    reveals(mesh)
