"""
The Xiaomi SU7 Max's cabin as far as it is seen through the glass: black headliner and pillars, a dark dashboard with a hood
over the driver's small display, the wide screen on the console's front end, pale console, door trims and seats, the rear bench
and the shelf behind it (car_common's furniture, skinkit's panels). The driver sits on the car's left.
"""
import numpy as np

import car_common as CC
import driver
import fitkit as fk
import hayate_kit as HK
import meshkit as mk
import panelkit as pk
import skinkit as K
import surfkit as sk
import su7_fittings as F
import su7_surface as S
from skinkit import CUT, HOLE
from surfkit import ramp

B = S.BASE
FRONT, REAR = 0.9900, -1.4300                                              # the footwell's end, the rear bench's back


def lining(soup, L):
    """roof and pillars from within, in one skin, and its edges out to the glass"""
    IN = fk.sunk(B, 0.0220)
    top, end = L['screen_top'], L['roof_end']
    fore, aft = F.along(L, 0.930, top[-1, 2]), F.along(L, end[-1, 2], -1.905)      # both front → rear
    win = L['win_top'][::-1]                                                # the window's front tip → its rear corner
    lay = lambda q: pk.snap(IN, pk.snap(B, q, n=6), n=8)
    q = {k: lay(v) for k, v in dict(top=top, fore=fore, win=win, aft=aft, end=end).items()}
    for k in ('top', 'end'):
        q[k][0, 0] = 0.0
    mid = IN.seen(np.zeros(40), np.linspace(q['end'][0, 2], q['top'][0, 2], 40), 'y', 1, far=1.8)
    mid[:, 0] = 0.0
    mid[0], mid[-1] = q['end'][0], q['top'][0]
    link = lambda a, b: lay(np.linspace(a, b, 8))
    loop = mk.ring((mid, CUT), (q['top'], HOLE), (q['fore'][::-1], HOLE), (link(fore[0], win[0]), HOLE), (q['win'], HOLE), (link(win[-1], aft[-1]), HOLE), (q['aft'][::-1], HOLE), (q['end'][::-1], HOLE))
    soup.add('c_liner', fk.turned_in(pk.panel(IN, B, loop, h=0.14, tol=0.0015, bend=3.0, turn=30)), both=True, group='cabin')
    for a, b, look in ((q['top'], top, (0, 0.3, 1)), (q['fore'], fore, (-0.4, 0.3, 0.6)), (q['win'], win, (0.6, -0.6, 0)), (q['aft'], aft, (-0.4, 0.3, -0.6)), (q['end'], end, (0, 0.3, -1))):
        a, b = mk.even(a, 40), mk.even(b, 40)
        b = b - B.normal(b) * 0.0070
        soup.add('c_liner', fk.facing(pk.loft(np.array([a, b]), False, deg=60), look), both=True, group='cabin')


def cards(soup, L):
    """the doors' trims and the sides behind them: a dark ledge under the glass, a pale panel with an arm rest, dark below"""
    z = np.linspace(0.9200, -1.7000, 40)
    b = L['belt'][np.argsort(L['belt'][:, 2])]
    x, y = np.interp(z, b[:, 2], b[:, 0]), np.interp(z, b[:, 2], b[:, 1])
    x = np.minimum(x, np.interp(z, (-1.70, -1.40, -1.20, 0.60, 0.92), (0.66, 0.74, 0.80, 0.86, 0.80)))
    f = lambda dx, yy: np.stack([x - dx, yy, z], 1)
    rest = 0.028 * ramp(0.62, 0.50, z) * ramp(-0.12, 0.0, z) + 0.024 * ramp(-0.45, -0.55, z) * ramp(-1.05, -0.95, z)
    rows = [f(0.004, y - 0.008), f(0.044, y - 0.014), f(0.056, y - 0.036), f(0.060, y - 0.150), f(0.070 + rest, 0 * y + 0.720), f(0.074 + rest * 1.6, 0 * y + 0.690), f(0.060, 0 * y + 0.650), f(0.080, 0 * y + 0.420), f(0.110, 0 * y + 0.210)]
    for a, c, mat, look in ((0, 4, 'c_dash', (-0.6, 1, 0)), (3, 7, 'c_pale', (-1, 0.3, 0)), (6, 9, 'c_dash', (-1, 0.1, 0))):
        soup.add(mat, fk.facing(pk.loft(np.array(rows[a:c]), False, deg=40), look), both=True, group='cabin')


def dash(soup, L):
    """a dark top from door to door with a hood before the driver, a pale band under it, the screen before the console"""
    foot = F.glass_edge(L)
    xs = np.unique(np.concatenate([np.linspace(-0.80, 0.80, 41), [0.16, 0.20, 0.54, 0.58]]))
    top, band = [], []
    for x in xs:
        ax = min(abs(x), 0.720)
        far = np.array([np.interp(ax, foot[:, 0], foot[:, i]) for i in range(3)]) - [0, 0.0160, 0.0080]
        hood = float(sk.bump(0.130, 0.200, 0.545, 0.615, x))
        s = (abs(x) / 0.80) ** 2
        z0, y0 = 0.7100 - 0.050 * hood + 0.030 * s, 0.8780 - 0.004 * s
        w = max(-0.720, min(0.720, x))
        a, b = np.array([x, y0 - 0.050, z0 + 0.030 + 0.045 * hood]), np.array([w, y0 + 0.010 + 0.030 * hood, z0 + 0.120])
        top.append([a, (x, y0 - 0.012 + 0.030 * hood, z0 + 0.004), (x, y0 + 0.002 + 0.034 * hood, z0 + 0.004), (w, y0 + 0.006 + 0.034 * hood, z0 + 0.030), b, 0.5 * (b + far) + [0, 0.004, 0], far])
        band.append([(x, y0 - 0.050, z0 + 0.030 + 0.045 * hood), (x, y0 - 0.085, z0 + 0.024), (x, y0 - 0.110, z0 + 0.010), (x, y0 - 0.160, z0 + 0.026), (x, y0 - 0.200, z0 + 0.070), (x, 0.4400, z0 + 0.150)])
    soup.add('c_dash', fk.facing(pk.loft(np.array(top, float), False, deg=50), (0, 1, -0.4)), group='cabin')
    band = np.array(band, float)
    soup.add('c_pale', fk.facing(pk.loft(band[:, 1:5], False, deg=50), (0, 0.1, -1)), group='cabin')
    soup.add('c_plastic', fk.facing(pk.loft(band[:, :2], False, deg=50), (0, 0, -1)), group='cabin')
    soup.add('c_plastic', fk.facing(pk.loft(band[:, 4:], False, deg=50), (0, 0, -1)), group='cabin')
    face = lambda *a, **k: K.facet_plate(soup, *a, **k)
    face(0.275, 0.465, 0.838, 0.888, 0.7350, 'c_screen', r=0.008)                       # the driver's display
    face(-0.190, 0.190, 0.665, 0.905, 0.6300, 'c_plastic', lean=0.16, r=0.012)           # the wide screen: its frame, its face
    face(-0.184, 0.184, 0.686, 0.899, 0.6260, 'c_screen', lean=0.16, r=0.009)
    # the console: pale, rising to the screen, a dark well in it
    K.box(soup, 'c_plastic', (0.0, 0.3700, 0.1500), (0.230, 0.300, 1.000), 0.020, group='cabin')
    q = np.array([(0.6900, 0.6540), (0.5000, 0.6350), (0.2000, 0.5950), (-0.1000, 0.5750), (-0.3600, 0.5700)])
    x = np.array([-0.1300, -0.1240, -0.1100, 0.1100, 0.1240, 0.1300])
    h = np.array([-0.0900, -0.0120, 0.0, 0.0, -0.0120, -0.0900])
    soup.add('c_pale', fk.facing(pk.loft(np.array([np.stack([x, y + h, 0 * x + z], 1) for z, y in q]), False, deg=50), (0, 1, 0)), group='cabin')
    K.box(soup, 'c_dash', (0.0250, 0.6040, 0.2600), (0.095, 0.030, 0.200), 0.012, group='cabin')


def tub(soup, L):
    """floor, the footwell's end, the shelf behind the rear bench"""
    q = lambda pts, mat, look: K.cabin_face(soup, pts, mat, look)
    q([(-0.800, 0.200, FRONT), (0.800, 0.200, FRONT), (0.800, 0.200, REAR), (-0.800, 0.200, REAR)], 'c_carpet', (0, 1, 0))
    q([(-0.760, 0.200, FRONT), (0.760, 0.200, FRONT), (0.780, 0.880, FRONT - 0.080), (-0.780, 0.880, FRONT - 0.080)], 'c_carpet', (0, 0, -1))
    low = L['glass_low']
    x = np.linspace(-0.560, 0.560, 15)
    b = np.stack([x] + [np.interp(np.abs(x), low[:, 0], low[:, k]) for k in (1, 2)], 1) - [0, 0.0160, -0.0100]
    a = np.stack([x * 1.18, 0 * x + 0.9750, 0 * x - 1.3300], 1)
    soup.add('c_dash', fk.facing(pk.loft(np.array([a, 0.5 * (a + b) + [0, 0.006, 0], b]), False, deg=60), (0, 1, 0)), group='cabin')
    q([(-0.740, 0.200, REAR), (0.740, 0.200, REAR), (0.690, 0.975, REAR + 0.090), (-0.690, 0.975, REAR + 0.090)], 'c_carpet', (0, 0, 1))
    s = np.array([(0.6900, 0.9750, -1.3300), (0.7400, 0.9800, -1.4600), (0.6600, 1.0500, -1.9000), (0.5600, 1.0600, -1.9200), (0.6608, 0.9750, -1.3300)])
    soup.add('c_dash', fk.facing(pk.polygon(s), (0, 1, 0)), both=True, group='cabin')


def furniture(soup, L):
    m = HK.Mesh('furniture')
    for x in (-0.370, 0.370):
        CC.seat(m, x, 0.225, -0.130, width=0.520, length=0.530, h=0.170, back=0.630, recline=23.0, headrest='bucket', bolster=1.15, cloth='c_seat', insert='c_seat2')
    CC.bench(m, -0.640, 0.640, 0.250, -1.150, length=0.500, h=0.170, back=0.580, recline=27.0, places=3, cloth='c_seat', insert='c_seat2')
    CC.steering_wheel(m, (0.370, 0.8450, 0.4600), tilt=20.0, R=0.180)
    K.inside_mirror(soup, m, B, 1.2550, 0.3900, foot=1.3150)
    fk.add_mesh(soup, m, group='cabin', deg=45)
    K.belts(soup, [(0.7400, 1.2000, -0.3400), (0.7000, 1.0900, -0.3300), (0.5700, 0.9400, -0.2900), (0.5000, 0.6600, -0.1700), (0.5700, 0.3600, 0.0000)])
    driver.sit(soup, (0.370, 0.225, -0.130, 0.170, 23.0), ((0.370, 0.8450, 0.4600), 20.0, 0.180), B)


PARTS = {f.__name__: f for f in (lining, cards, dash, tub, furniture)}
