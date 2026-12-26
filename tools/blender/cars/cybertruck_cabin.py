"""
The Cybertruck's cabin as far as it is seen through the glass: a flat dark dashboard with a pale band from door to door, the wide
screen that stands before its middle, the squared steering wheel, seats, the rear bench, dark pillars, the dark wall to the bed.
"""
import numpy as np

import car_common as CC
import driver
import cybertruck_surface as S
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import skinkit as K
from cybertruck_surface import meet
from panelkit import unit

FRONT, REAR, FLOOR = 1.3800, -1.0700, 0.5000                               # the footwell's end, the wall to the bed, the floor
UPPER, SCREEN, ROOF = S.PLANE['upper'][0], S.PLANE['screen'][0], S.PLANE['roof'][0]


def _strip(soup, mat, a, b, look, both=True):
    soup.add(mat, fk.facing(pk.loft(np.array([a, b]), False, deg=30), look), both=both, group='cabin')


def lining(soup, L):
    """pillars and roof frame from within, the roof's dark pane from below"""
    z = np.r_[np.linspace(S.Z_END - 0.05, S.Z_PEAK, 8), np.linspace(S.Z_PEAK, S.Z_TIP, 10)[1:]]
    head = np.array([S.on_upper(S.head(min(v, S.Z_TIP)), v) for v in z]) - UPPER * 0.0160
    edge = np.array([meet('upper', 'screen' if v > S.Z_PEAK else 'roof', z=v) for v in z]) - UPPER * 0.0160
    inner = edge - np.array([0.0700, 0, 0]) - np.array([(SCREEN if v > S.Z_PEAK else ROOF) * 0.0140 for v in z])
    deep = 0.5 * (head + inner) - UPPER * 0.0420 - np.array([0, 0.0150, 0])
    for a, b, look in ((head, deep, (-1, -1.0, 0)), (deep, inner, (-0.6, -1, 0))):
        _strip(soup, 'c_liner', a, b, look)
    out = edge - np.array([0.0300, 0, 0]) - np.array([(SCREEN if v > S.Z_PEAK else ROOF) * 0.0090 for v in z])
    k = z >= S.Z_PEAK
    _strip(soup, 'c_liner', out[k], inner[k], SCREEN)
    a, b = meet('upper', 'roof', z=S.Z_PEAK - 0.03) - ROOF * 0.0300, meet('upper', 'roof', z=REAR) - ROOF * 0.0300
    q = np.array([a * [-1, 1, 1], a, b, b * [-1, 1, 1]]) * [0.95, 1, 1]
    soup.add('c_liner', fk.facing(pk.polygon(q), (0, -1, 0)), group='cabin')
    # the header over the windscreen
    h = lambda z_, d: meet('upper', 'screen', z=z_) * np.array([0.95, 1, 1]) - SCREEN * d
    r = np.array([[h(S.Z_PEAK + 0.002, 0.0110) * [s, 1, 1] for s in (-1, 1)], [h(S.Z_PEAK + 0.115, 0.0110) * [s, 1, 1] for s in (-1, 1)], [h(S.Z_PEAK + 0.110, 0.0300) * [s, 1, 1] for s in (-1, 1)], [h(S.Z_PEAK - 0.02, 0.0420) * [s, 1, 1] for s in (-1, 1)]])
    soup.add('c_liner', fk.facing(pk.loft(r[:2], False, deg=30), SCREEN), group='cabin')
    soup.add('c_liner', fk.facing(pk.loft(r[1:], False, deg=30), (0, -1, 0.2)), group='cabin')


def cards(soup, L):
    """the doors' trims: a dark ledge under the glass, a pale band with the arm rest, dark below"""
    z = np.r_[np.linspace(S.Z_TIP - 0.20, 0.10, 12), np.linspace(0.08, S.Z_END, 8)]
    sill = np.array([S.on_upper(S.sill(v), v) for v in z])
    f = lambda dx, y: np.stack([np.minimum(sill[:, 0], 0.965) - dx, y, z], 1)
    y = sill[:, 1]
    arm = 0.050 * np.clip((0.98 - z) / 0.10, 0, 1)
    rows = [f(0.0060, y - 0.0060), f(0.0500, y - 0.0100), f(0.0600, y - 0.0300), f(0.0640, 0 * y + 1.0650), f(0.0640 + arm, 0 * y + 1.0450), f(0.0640 + arm, 0 * y + 0.9650), f(0.0700, 0 * y + 0.9450), f(0.0900, 0 * y + FLOOR)]
    for a, b, mat, look in ((0, 4, 'c_dash', (-0.6, 1, 0)), (3, 6, 'c_pale', (-1, 0.4, 0)), (5, 8, 'c_dash', (-1, -0.1, 0))):
        soup.add(mat, fk.facing(pk.loft(np.array(rows[a:b]), False, deg=30), look), both=True, group='cabin')


def dash(soup, L):
    """a flat shelf from the windscreen's foot, its edge, the pale band, the screen before the middle, the console"""
    w = 0.9000
    x = np.array([-w, w])
    row = lambda y, z: np.stack([x, 0 * x + y, 0 * x + z], 1)
    foot = meet('upper', 'screen', z=S.Z_BASE - 0.03)
    top = [np.array([[-0.93, foot[1] - 0.0200, foot[2]], [0.93, foot[1] - 0.0200, foot[2]]]), row(1.1350, 1.4200), row(1.1450, 1.1200), row(1.1400, 1.1000), row(1.1250, 1.0960)]
    soup.add('c_dash', fk.facing(pk.loft(np.array(top), False, deg=30), (0, 1, -0.2)), group='cabin')
    soup.add('c_plastic', fk.facing(pk.loft(np.array([row(1.1250, 1.0960), row(1.1120, 1.1240), row(1.0980, 1.1100)]), False, deg=30), (0, 0, -1)), group='cabin')
    soup.add('c_pale', fk.facing(pk.loft(np.array([row(1.0980, 1.1100), row(1.0900, 1.0860), row(1.0200, 1.0700), row(1.0060, 1.0800)]), False, deg=30), (0, 0, -1)), group='cabin')
    soup.add('c_dash', fk.facing(pk.loft(np.array([row(1.0060, 1.0800), row(0.9900, 1.1500), row(0.8200, 1.2200), row(FLOOR, FRONT)]), False, deg=30), (0, 0, -1)), group='cabin')
    K.facet_plate(soup, -0.2100, 0.2100, 0.9250, 1.1650, 1.0000, 'c_plastic', lean=0.12, r=0.010)
    K.facet_plate(soup, -0.2050, 0.2050, 0.9310, 1.1600, 0.9960, 'c_screen', lean=0.12, r=0.008)
    K.box(soup, 'c_plastic', (0, 1.0300, 1.0500), (0.1000, 0.0800, 0.0700), 0.010, group='cabin')
    K.box(soup, 'c_dash', (0, 0.6300, 0.4000), (0.3300, 0.2600, 1.0000), 0.020, group='cabin')
    K.box(soup, 'c_pale', (0, 0.7700, 0.1300), (0.3100, 0.0400, 0.4400), 0.014, group='cabin')
    for s in (-1, 1):
        K.box(soup, 'c_pale', (s * 0.1560, 0.7700, 0.6200), (0.0180, 0.0320, 0.5200), 0.006, group='cabin')
    K.cabin_face(soup, [(-0.1450, 0.7610, 0.3600), (0.1450, 0.7610, 0.3600), (0.1450, 0.7610, 0.8900), (-0.1450, 0.7610, 0.8900)], 'c_carpet', (0, 1, 0))


def tub(soup, L):
    q = lambda pts, mat, look: K.cabin_face(soup, pts, mat, look)
    q([(-0.900, FLOOR, FRONT), (0.900, FLOOR, FRONT), (0.900, FLOOR, REAR), (-0.900, FLOOR, REAR)], 'c_carpet', (0, 1, 0))
    e = meet('upper', 'roof', z=REAR)
    q([(-0.920, FLOOR, REAR), (0.920, FLOOR, REAR), (0.920, 1.1800, REAR), (e[0] - 0.03, e[1] - 0.0200, REAR), (-e[0] + 0.03, e[1] - 0.0200, REAR), (-0.920, 1.1800, REAR)], 'c_liner', (0, 0, 1))


def furniture(soup, L):
    m = HK.Mesh('furniture')
    for x in (-0.430, 0.430):
        CC.seat(m, x, FLOOR, 0.0300, width=0.560, length=0.540, h=0.330, back=0.660, recline=22.0, headrest='bucket', bolster=0.9, cloth='c_seat', insert='c_seat2')
    CC.bench(m, -0.740, 0.740, FLOOR, -0.9200, length=0.500, h=0.340, back=0.640, recline=20.0, places=3, cloth='c_seat', insert='c_seat2')
    c, tilt = np.array([0.430, 1.1200, 0.8600]), 24.0
    w = HK.Mesh('wheel')
    CC.steering_wheel(w, tuple(c), tilt=tilt, R=0.182, stalks=False, spokes=(0.0, 90.0, -90.0))
    t = np.radians(tilt)
    d, u = np.array([0.0, np.sin(t), -np.cos(t)]), np.array([1.0, 0, 0])
    v = np.cross(d, u)
    for q in w.bm.verts:                                                    # a circle drawn into a flattened square (the mesh is in Blender's axes)
        p = np.array([q.co[0], q.co[2], -q.co[1]]) - c
        a, b, h = p @ u, p @ v, p @ d
        r = np.hypot(a, b)
        if h < -0.03 or r < 1e-6:
            continue
        k = (abs(a / r) ** 4 + abs(b / r) ** 4) ** -0.25
        s = min(1.0, r / 0.10)
        g = c + u * a * (1 + (k * 1.02 - 1) * s) + v * b * (1 + (k * 0.80 - 1) * s) + d * h
        q.co = (g[0], -g[2], g[1])
    fk.add_mesh(soup, w, group='cabin', deg=45)
    K.inside_mirror(soup, m, S.Planes('screen'), 1.5710, 0.6000, foot=1.6300)
    fk.add_mesh(soup, m, group='cabin', deg=45)
    K.belts(soup, [(0.8800, 1.4600, -0.2200), (0.8400, 1.3600, -0.2100), (0.6800, 1.2100, -0.1700), (0.6000, 0.9400, -0.0500), (0.6700, 0.6400, 0.1000)])
    driver.sit(soup, (0.430, FLOOR, 0.0300, 0.330, 22.0), (c, tilt, 0.182), 1.7000)


PARTS = {f.__name__: f for f in (lining, cards, dash, tub, furniture)}
