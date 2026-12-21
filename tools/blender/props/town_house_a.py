"""
House A of Kirifuri's lakeside town: a two-storey wooden house of the 1970s-80s as Japanese towns have them by the
thousand. 9.1 x 7.28 m (the 910 mm module), mortar walls painted cream on a concrete footing with its vents, a hipped
roof (寄棟) of smoked clay tiles (いぶし瓦, 4.5 寸) with ridge and hip tiles, gutters and downpipes; in front a tiled pent
roof (下屋) over the living room's window, the entrance's aluminium sliding door under a small canopy with its lamp,
three steps; upstairs an aluminium balcony on two legs with its drying poles. Silver aluminium sashes, storm-shutter
boxes (戸袋) beside the big windows, a grille on the toilet's and the bathroom's frosted windows. At the back the
kitchen window with its range hood's vent, the back door, the gas water heater, two LP gas cylinders, the air
conditioner's outdoor unit with its pipe cover, the electricity meter.
Origin at the middle of the walls on the ground, +Z at the entrance. Y ranges from -0.30 to 8.113 m.
The front door threshold is at (2.425, 0.45, 3.64) and the porch light faces +Z at (3.65, 2.15, 3.78).

    blender -t 4 --background --factory-startup --python town_house_a.py -- --out <dir> [--render <dir>]

One baked material (town_kit: one module, the panes and nothing else in the strips).
"""
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import prop_kit as K  # noqa: E402
import prop_bake as PB  # noqa: E402
import town_kit as T  # noqa: E402

W, D = 9.1, 7.28
FOOT = 0.45          # the footing's top: the ground floor's walls start here
F2 = 3.2             # the upper floor's level (its walls start here)
TOP = 5.9            # the walls' top = the eaves' soffit
EAVE = 0.6
PITCH = 0.45


def build(out):
    kit = T.Kit('town_house_a', seed=31)
    S = T.surfaces(render='#d2c6a8', trim='#4b3a2d', roof='#474a4b', alu='#a4a8aa')
    S['tobukuro'] = PB.surface('tobukuro', '#6f604f', roughness=0.55, metallic=0.2, vary=0.06, dirt=0.5, streak=0.5, rust=0.12,
                               custom=T._seams(0.11, amount=0.4, relief=0.5))
    S['door'] = PB.surface('door', '#5a4c40', metallic=0.3, roughness=0.5, vary=0.04, dirt=0.4, streak=0.3)
    S['lamp'] = PB.surface('lamp', '#f2ead8', roughness=0.3, vary=0.02, dirt=0.2)
    m = kit.module('house', y=0.0)
    hw, hd = W / 2, D / 2
    R = S['render']

    # --- the footing (into the ground), its vents under the ground floor
    T.cuboid(m, S['concrete'], -hw - 0.03, hw + 0.03, -0.3, FOOT, -hd - 0.03, hd + 0.03, 'fblrt')
    for face, wid, at in (('+z', W, (0, 0, hd + 0.03)), ('-z', W, (0, 0, -hd - 0.03)), ('+x', D, (hw + 0.03, 0, 0)), ('-x', D, (-hw - 0.03, 0, 0))):
        with T.Face(m, face, at, wid):
            for k in range(-1, 2):
                x = k * wid / 3.2
                T.face_pz(m, S['steel_dark'], x - 0.17, x + 0.17, 0.14, 0.32, 0.007)
                T.face_pz(m, S['louvre'], x - 0.15, x + 0.15, 0.16, 0.30, 0.013)

    def window(face, key, x0, x1, y0, y1, style='house', n=2, slot=None, frosted=False, grille=False, shutter=None, sill=True):
        """a hole with its aluminium sash; shutter = 'l' / 'r': the storm-shutter box on that side"""
        st = 'frosted' if frosted else style
        T.sash(kit, 'house', m, S['alu'], x0, x1, y0, y1, -0.06, n=n, slot=slot or key, style=st, kind='room', sill=S['alu'] if sill else None)
        if grille:
            for k in range(5):
                x = x0 + 0.06 + (x1 - x0 - 0.12) * k / 4
                T.cuboid(m, S['alu'], x - 0.013, x + 0.013, y0 - 0.02, y1 + 0.02, 0.02, 0.05, 'flr')
            T.bar(m, S['alu'], x0 - 0.02, x1 + 0.02, y1 - 0.02, y1 + 0.03, 0.0, 0.055)
            T.bar(m, S['alu'], x0 - 0.02, x1 + 0.02, y0 - 0.05, y0, 0.0, 0.055)
        if shutter:
            bw = min(0.95, (x1 - x0) * 0.5 + 0.1)
            a, b = (x0 - bw - 0.04, x0 - 0.04) if shutter == 'l' else (x1 + 0.04, x1 + 0.04 + bw)
            T.cuboid(m, S['tobukuro'], a, b, y0 - 0.05, y1 + 0.12, 0.0, 0.16, 'flrtd')
            # the shutters' rail over the window
            T.bar(m, S['tobukuro'], min(a, x0) - 0.02, max(b, x1) + 0.02, y1 + 0.04, y1 + 0.12, 0.0, 0.17)
        return (x0, x1, y0, y1)

    def band(f, y):
        """a thin trim between the storeys, along face f"""
        T.bar(m, S['trim'], f.w0, f.w1, y - 0.06, y + 0.04, 0.0, 0.035)

    # --- front (+Z)
    with T.Face(m, '+z', (0, 0, hd), W) as f:
        h1 = [window(f, 'living', -3.85, -1.25, FOOT + 0.1, FOOT + 1.95, n=2, shutter='r'),
              window(f, 'stair', 0.25, 0.85, FOOT + 1.05, FOOT + 1.95, frosted=True, n=1, grille=True),
              (1.55, 3.30, FOOT, FOOT + 2.05)]
        f.wall(R, FOOT, F2, h1)
        # the entrance: an aluminium sliding door (two leaves, frosted lights over a kick panel), a canopy, its lamp, steps
        T.ring(m, S['alu'], 1.55, 3.30, FOOT, FOOT + 2.05, 0.05, -0.12, -0.06)
        for k, (a, b) in enumerate(((1.60, 2.45), (2.40, 3.25))):
            zz = -0.09 + 0.02 * k
            T.face_pz(m, S['door'], a, b, FOOT + 0.05, FOOT + 0.55, zz)
            T.ring(m, S['alu'], a, b, FOOT + 0.05, FOOT + 2.0, 0.045, zz - 0.01, zz + 0.012)
            T.bar(m, S['alu'], a + 0.04, b - 0.04, FOOT + 0.53, FOOT + 0.58, zz, zz + 0.012)
            yb, yt = FOOT + 0.58, FOOT + 1.95
            kit.pane('house', [(a + 0.045, yb, zz), (b - 0.045, yb, zz), (b - 0.045, yt, zz), (a + 0.045, yt, zz)], slot='hall',
                     style='frosted', kind='room', sub=(k * 0.5, k * 0.5 + 0.5, 0.0, 1.0))
        T.cuboid(m, S['lamp'], 3.55, 3.75, FOOT + 1.55, FOOT + 1.85, 0.0, 0.14, 'flrtd')
        T.cuboid(m, S['steel_dark'], 3.53, 3.77, FOOT + 1.85, FOOT + 1.89, 0.0, 0.16, 'flrtd')
        for k in range(3):
            T.cuboid(m, S['concrete'], 1.0 + k * 0.09, 3.82 - k * 0.09, 0.145 * k - 0.02, 0.145 * (k + 1), 0.0, 1.48 - 0.31 * k, 'flrt')
        # Pull, intercom and inset letter slot beside the entrance
        T.bar(m, S['steel_dark'], 2.405, 2.45, FOOT + 0.79, FOOT + 1.22, -0.06, 0.012)
        T.cuboid(m, S['steel_dark'], 1.20, 1.36, 1.29, 1.5, 0.0, 0.058, 'flrtd')
        T.cuboid(m, S['steel_dark'], 1.05, 1.41, 1.04, 1.13, 0.0, 0.077, 'flrtd')
        T.face_pz(m, S['alu'], 1.08, 1.38, 1.07, 1.11, 0.08)
        # upstairs: a window with its shutter box, the balcony's door window
        h2 = [window(f, 'room2a', -3.35, -1.65, F2 + 0.8, F2 + 1.9, n=2, shutter='l'),
              window(f, 'room2b', 0.9, 3.5, F2 + 0.12, F2 + 1.95, n=2)]
        f.wall(R, F2, TOP, h2)
        band(f, F2)
        # the pent roof (下屋) over the living room's window
        ya, run, PX = F2 + 0.32, 0.8, -0.05
        yb = ya - run * 0.35
        m.quad(S['kawara'], [(-hw - 0.15, yb, run), (PX, yb, run), (PX, ya, 0.0), (-hw - 0.15, ya, 0.0)])
        T.face_pz(m, S['trim'], -hw - 0.15, PX, yb - 0.12, yb, run)
        m.quad(S['trim'], [(PX, yb - 0.12, run), (PX, ya - 0.12, 0.0), (PX, ya, 0.0), (PX, yb, run)])
        m.quad(S['trim'], [(-hw - 0.15, ya - 0.12, 0.0), (-hw - 0.15, yb - 0.12, run), (-hw - 0.15, yb, run), (-hw - 0.15, ya, 0.0)])
        m.quad(S['trim'], [(PX, yb - 0.12, run), (-hw - 0.15, yb - 0.12, run), (-hw - 0.15, ya - 0.12, 0.0), (PX, ya - 0.12, 0.0)])
        T.gutter(m, S['alu'], (-hw - 0.15, yb - 0.04, run + 0.07), (PX, yb - 0.04, run + 0.07), r=0.05)
        # the balcony: two legs, beams, a deck, a slatted front, a top rail, the drying poles
        bx0, bx1, bz = 0.55, 3.85, 0.95
        yd = F2 - 0.05
        for x in (bx0 + 0.04, bx1 - 0.04):
            T.cuboid(m, S['alu'], x - 0.04, x + 0.04, -0.05, yd, bz - 0.08, bz, 'fblrt')
        T.cuboid(m, S['alu'], bx0, bx1, yd, yd + 0.12, 0.0, bz, 'flrtd')
        T.cuboid(m, S['dark'], bx0 + 0.03, bx1 - 0.03, yd + 0.12, yd + 0.13, 0.03, bz - 0.03, 't')
        # Open balcony with a U-shaped cap and upright aluminium pickets.
        for a, b, z0, z1, n in ((bx0, bx1, bz - 0.05, bz, 26), (bx0, bx0 + 0.05, 0, bz - 0.05, 7), (bx1 - 0.05, bx1, 0, bz - 0.05, 7)):
            T.cuboid(m, S['alu'], a, b, yd + 1.05, yd + 1.12, z0, z1, 'fblrtd')
            T.cuboid(m, S['alu'], a, b, yd + 0.17, yd + 0.22, z0, z1, 'fblrt')
            for k in range(n + 1):
                x = a + 0.025 + (b - a - 0.05) * k / n
                z = z0 + 0.025 + (z1 - z0 - 0.05) * k / n
                T.cuboid(m, S['alu'], x - 0.017, x + 0.017, yd + 0.21, yd + 1.05, z - 0.017, z + 0.017, 'flr' if n == 26 else 'lr')
        for x in (bx0 + 0.1, bx1 - 0.1):
            T.cuboid(m, S['alu'], x - 0.02, x + 0.02, yd + 1.12, yd + 1.55, bz - 0.04, bz, 'flr')
            T.cuboid(m, S['alu'], x - 0.017, x + 0.017, yd + 1.445, yd + 1.485, bz - 0.43, bz - 0.02, 'blrtd')
        for z in (bz - 0.03, bz - 0.38):
            m.tube(S['alu'], [(bx0 - 0.05, yd + 1.5, z), (bx1 + 0.05, yd + 1.5, z)], 0.017, seg=6)

    # --- back (-Z): kitchen, bathroom, back door; two windows upstairs
    with T.Face(m, '-z', (0, 0, -hd), W) as f:
        h1 = [window(f, 'kitchen', -3.6, -2.4, FOOT + 1.0, FOOT + 1.9, n=2),
              (-1.6, -0.8, FOOT, FOOT + 2.0),
              window(f, 'bath', 0.6, 1.4, FOOT + 1.35, FOOT + 1.95, frosted=True, grille=True),
              window(f, 'wc', 2.9, 3.4, FOOT + 1.35, FOOT + 1.95, frosted=True, n=1, grille=True)]
        f.wall(R, FOOT, F2, h1)
        # the back door (勝手口): a steel door with a small light, its canopy and step
        T.ring(m, S['alu'], -1.6, -0.8, FOOT, FOOT + 2.0, 0.05, -0.1, -0.05)
        T.face_pz(m, S['door'], -1.55, -0.85, FOOT + 0.02, FOOT + 1.95, -0.08)
        kit.pane('house', [(-1.4, FOOT + 1.3, -0.075), (-1.0, FOOT + 1.3, -0.075), (-1.0, FOOT + 1.8, -0.075), (-1.4, FOOT + 1.8, -0.075)],
                 slot='kitchen', style='frosted', kind='room')
        T.bar(m, S['alu'], -0.98, -0.94, FOOT + 0.95, FOOT + 1.05, -0.08, -0.04)
        T.cuboid(m, S['steel_dark'], -1.8, -0.6, FOOT + 2.2, FOOT + 2.26, 0.0, 0.6, 'flrtd')
        T.cuboid(m, S['concrete'], -1.85, -0.55, -0.1, 0.20, 0.0, 0.89, 'flrt')
        T.cuboid(m, S['concrete'], -1.75, -0.65, 0.20, FOOT - 0.05, 0.0, 0.55, 'flrt')
        # the range hood's vent over the kitchen window, the water heater, the cylinders, the outdoor unit
        T.cuboid(m, S['alu'], -2.25, -1.95, FOOT + 2.15, FOOT + 2.4, 0.0, 0.16, 'flrtd')
        T.water_heater(m, S, 1.75, FOOT + 0.75, 0.0)
        T.gas_cylinders(m, S, 2.45, 0.0)
        T.outdoor_unit(m, S, -4.4, 0.08, 0.15, fan=True)
        T.cuboid(m, S['concrete'], -4.45, -3.55, 0.0, 0.08, 0.1, 0.5, 'flrt')
        T.cuboid(m, S['white'], -4.3, -4.22, 0.5, FOOT + 2.3, 0.0, 0.08, 'flrt')
        h2 = [window(f, 'room2c', -3.2, -1.6, F2 + 0.8, F2 + 1.9, shutter='r'),
              window(f, 'room2d', 1.2, 2.8, F2 + 0.8, F2 + 1.9, shutter='l')]
        f.wall(R, F2, TOP, h2)
        band(f, F2)

    # --- the ends
    with T.Face(m, '+x', (hw, 0, 0), D) as f:
        f.wall(R, FOOT, F2, [window(f, 'wc2', -0.4, 0.2, FOOT + 1.35, FOOT + 1.95, frosted=True, n=1, grille=True)])
        f.wall(R, F2, TOP, [window(f, 'room2b', -1.6, -0.4, F2 + 0.8, F2 + 1.9)])
        band(f, F2)
        # the electricity meter by the front corner
        T.cuboid(m, S['white'], 2.6, 2.95, 1.45, 1.95, 0.0, 0.16, 'flrtd')
        T.face_pz(m, S['pit'], 2.66, 2.89, 1.6, 1.82, 0.162)
    with T.Face(m, '-x', (-hw, 0, 0), D) as f:
        f.wall(R, FOOT, F2, [window(f, 'living', -0.6, 1.0, FOOT + 0.8, FOOT + 1.9, shutter='l')])
        f.wall(R, F2, TOP, [window(f, 'room2a', -1.2, 0.4, F2 + 0.8, F2 + 1.9)])
        band(f, F2)
        # the upstairs unit's outdoor unit on a bracket
        T.outdoor_unit(m, S, 1.2, F2 + 0.2, 0.12, fan=True)
        T.cuboid(m, S['steel'], 1.15, 2.05, F2 + 0.14, F2 + 0.2, 0.0, 0.45, 'flrtd')
    # --- the roof
    x0, x1, z0, z1 = -hw - EAVE, hw + EAVE, -hd - EAVE, hd + EAVE
    with m.dense(0.75):
        ridge, eaves = T.hip_roof(m, S['kawara'], x0, x1, z0, z1, TOP, PITCH, t=0.2, fascia=S['trim'], inset=EAVE)
    T.ridge_tiles(m, S['kawara'], ridge, r=0.14)
    rl, rr = ridge
    for e, r in ((eaves[0], rl), (eaves[3], rl), (eaves[1], rr), (eaves[2], rr)):
        T.ridge_tiles(m, S['kawara'], [e, r], r=0.09, seg=6)
    for (a, b) in ((eaves[0], eaves[1]), (eaves[2], eaves[3])):
        s = 1 if a[2] > 0 else -1
        T.gutter(m, S['alu'], (a[0] - 0.05, TOP + 0.02, a[2] + s * 0.07), (b[0] + 0.05 * (1 if b[0] > 0 else -1), TOP + 0.02, b[2] + s * 0.07))
    for (a, b) in ((eaves[1], eaves[2]), (eaves[3], eaves[0])):
        s = 1 if a[0] > 0 else -1
        T.gutter(m, S['alu'], (a[0] + s * 0.07, TOP + 0.02, a[2]), (b[0] + s * 0.07, TOP + 0.02, b[2]))
    for (x, z, sx, sz) in ((-hw, hd, -1, 1), (hw, -hd, 1, -1)):
        T.downpipe(m, S['alu'], [(x + sx * 0.6, TOP, z + sz * 0.6), (x + sx * 0.12, TOP - 0.4, z + sz * 0.12), (x + sx * 0.06, 0.15, z + sz * 0.06)])
        for h in (1.85, 4.65):
            reach = 0.06 + h * 0.011
            m.tube(S['steel_dark'], [(x, h, z), (x + sx * reach, h, z + sz * reach)], 0.02, seg=4, cap0=False, cap1=False)
    kit.place('house', T.gmat())
    return kit.build(out, size=1024, orm_size=512, normal_size=512, emit_size=256, near=0.12, wide=0.9, edge=0.02, max_len=9.0)


SPEC = K.Spec('town_house_a.glb', build, [
    dict(name='front', eye=(9.0, 4.0, 15.0), target=(0, 3.2, 0), lens=35),
    dict(name='back', eye=(-10.0, 5.0, -14.0), target=(0, 3.2, 0), lens=35),
    dict(name='night', eye=(9.0, 4.0, 15.0), target=(0, 3.2, 0), lens=35, night=True),
])

if __name__ == '__main__':
    K.run(SPEC)
