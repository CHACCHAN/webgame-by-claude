"""
The hotel of Kirifuri's lakeside town (and its twin across the lake, site F1): a seven-storey reinforced-concrete
lakeside hotel of the 1970s-80s as 十和田湖, 洞爺湖 or 阿寒湖 have them. 46.35 x 15 m, 23.4 m to the roof (24.5 m to the
parapet, 27.6 m to the top of the rooftop name board).

  lake face (+Z)  eleven 4.2 m bays a storey, floors 2-7 (3.15 m): every guest room on the lake with its balcony (concrete
                  fins between the balconies, a low parapet with an aluminium railing, bronze-anodised sliding windows
                  with a transom light; outdoor units on some balconies), the ground floor (4.5 m) a glazed front on
                  granite pilasters (restaurant, lobby, lounge, the hotel's shop) under the first floor's balconies, a
                  porte-cochère before the lobby with the hotel's name on its fascia
  street (-Z)     the rooms on the hill side (smaller windows, a slab line each storey, bathroom vents), the stair core's
                  windows lit all night; on the ground floor the guests' entrance from the street under a flat canopy
                  with the name again, the staff's door and the delivery shutter, offices
  ends (+-X)      corridor windows and a rainwater stack on the approach, a switchback fire escape on the +X end
  roof            waterproofed, parapets, the stair house and lift machine room, the FRP water tank on its stand, a
                  cooling tower, outdoor units, and the name board on its steel frame, lit at night, double-sided
Keep town_hotel plus sign_0 (the town's promenade, main entrance on the street side) or sign_1 (the hotel across
the lake, with an extra drive, raised island and canopy on the lake side). Both sets use the body's material.
The two rooftop signs are double-sided and lit at night. The lettering on each entrance fascia is unlit.
Y = 0 at the ground, footing to -0.3 m and lift house to 28.7 m. +Z faces the lake.
Local anchors (m) are the street doorway (0, 0, -7.6), the rooftop sign (0, 26.3, 3.6)
and the lake-side canopy sign (-0.075, 3.775, 13.012) on sign_1.

    blender -t 4 --background --factory-startup --python town_hotel.py -- --out <dir>

One baked material (town_kit modules: a bay is baked once and repeated; panes and signs in the atlas's strips).
"""
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import prop_kit as K  # noqa: E402
import prop_bake as PB  # noqa: E402
import town_kit as T  # noqa: E402

BAY = 4.2            # a guest room's width on the lake
NB = 11              # bays
FIN = 0.15           # the concrete fins between balconies
W = NB * BAY + FIN   # 46.35
HW = W / 2
GF = 4.5             # the ground floor's height
FH = 3.15            # a guest floor's height
NF = 6               # guest floors (2F-7F)
ROOF = GF + NF * FH  # 23.4
ZF = 6.0             # the lake face's wall line
BAL = 1.4            # balcony depth
ZB = -7.6            # the street face's wall line
PAR = 1.1            # parapet above the roof
WB = W / NB          # a bay on the street side (the street face spans the whole width)
SB = WB / BAY        # its scale against a module built BAY wide


def build(out):
    kit = T.Kit('town_hotel', seed=7)
    S = T.surfaces(wall='#d5cbb5', trim='#e4e0d6', plinth='#4f4b48', bronze='#3f362f', alu='#a7aaab')
    S['rail'] = PB.surface('rail', '#817567', metallic=0.6, roughness=0.45, vary=0.04, dirt=0.4, streak=0.3,
                           custom=T._slats(0.11, gap=0.56))
    S['lamp'] = PB.surface('lamp', '#f4eee0', roughness=0.3, vary=0.02, dirt=0.15)
    S['frp'] = PB.surface('frp', '#c6c1ab', roughness=0.6, vary=0.06, dirt=0.55, streak=0.5, dust=0.3,
                          custom=T._rows(1.0, 1.0, joint='#8b8673', amount=0.45, relief=0.5, offset=False))
    S['shutter'] = PB.surface('shutter', '#9a9e9f', metallic=0.5, roughness=0.5, vary=0.05, dirt=0.55, streak=0.5, rust=0.1,
                              custom=T._louvre(0.075))
    S['door'] = PB.surface('door', '#5b5d5e', metallic=0.35, roughness=0.5, vary=0.05, dirt=0.5, streak=0.4, rust=0.1)
    S['grating'] = PB.surface('grating', '#3d4043', metallic=0.4, roughness=0.65, vary=0.08, dirt=0.5, rust=0.3, wear=0.2,
                              custom=T._rows(0.03, 0.03, joint='#121314', amount=0.5, relief=0.4, offset=False))

    # ------------------------------------------------------------------ lake face: the guest rooms' bays
    def room(key, ac=None):
        m = kit.module(key, y=GF + 2 * FH, tile=(BAY, FH))
        # the balcony's slab (a step down from the room), its end cap, the fin on its left
        T.cuboid(m, S['trim'], 0, BAY, -0.3, -0.05, 0, BAL, 'fd')
        T.face_py(m, S['concrete'], FIN, BAY, -0.05, 0, BAL - 0.15)
        T.cuboid(m, S['trim'], 0, FIN, -0.05, FH - 0.3, 0, BAL, 'flr')
        # the parapet: a low concrete upstand, the railing's panel of bars, the handrail
        T.cuboid(m, S['trim'], FIN, BAY, -0.05, 0.42, BAL - 0.15, BAL, 'fbt')
        # One light gap beneath the cap, three posts per bay, a little clear above the upstand.
        with m.dense(1.65):
            T.cuboid(m, S['rail'], FIN, BAY, 0.465, 0.94, BAL - 0.10, BAL - 0.07, 'fb')
        for x in (1.09, 2.17, 3.25):
            T.face_pz(m, S['bronze'], x - 0.03, x + 0.03, 0.42, 1.04, BAL - 0.058)
        T.cuboid(m, S['bronze'], FIN, BAY, 1.04, 1.1, BAL - 0.13, BAL - 0.04, 'ft')
        # the wall with the window, its sash (two sliding leaves, a transom light)
        T.opening(m, S['wall'], FIN, BAY, -0.05, FH - 0.3, (0.45, BAY - 0.3, 0.0, 2.3), 0.15, reveal=S['trim'])
        T.sash(kit, key, m, S['bronze'], 0.45, BAY - 0.3, 0.0, 2.3, -0.07, n=2, transom=1.95, slot='r', style='hotel', lean=True)
        if ac:
            x = 0.25 if ac == 'l' else BAY - 1.05
            T.outdoor_unit(m, S, x, -0.05, 0.06, w=0.78, h=0.55, d=0.27)
            # the drain hose down to the balcony's gutter
            T.face_pz(m, S['dark'], x + 0.71, x + 0.73, -0.05, 0.08, 0.352)
        return m

    room('room_a')
    room('room_b', ac='l')
    room('room_c', ac='r')
    # the last fin, at the +X end; the balcony slab's end at the -X end
    m = kit.module('fin_end', y=GF + 2 * FH, tile=(0, FH))
    T.cuboid(m, S['trim'], 0, FIN, -0.3, FH - 0.3, 0, BAL, 'flrd')
    m = kit.module('slab_end', y=GF + 2 * FH, tile=(0, FH))
    T.face_nx(m, S['trim'], 0, -0.3, -0.05, 0, BAL)
    # the roof's edge over each bay: the slab over the top balconies, the parapet, the roof's skin behind it
    m = kit.module('roof_edge', y=ROOF, tile=(BAY, 0))
    T.cuboid(m, S['trim'], 0, BAY, -0.3, 0.0, 0, BAL, 'fd')
    T.cuboid(m, S['trim'], 0, BAY, 0.0, PAR, BAL - 0.2, BAL, 'fbt')
    with m.dense(0.4):
        T.face_py(m, S['membrane'], 0, BAY, 0.0, 0, BAL - 0.2)

    # ------------------------------------------------------------------ lake face: the ground floor
    def gf_bay(key, door=False):
        """a bay of the glazed ground floor: granite pilaster, glass in an aluminium frame, transom, spandrel"""
        m = kit.module(key, y=0.0, tile=(BAY, 0))
        T.cuboid(m, S['plinth'], 0, 0.5, 0, 4.2, 0, 0.12, 'flr')
        if not door:
            T.face_pz(m, S['plinth'], 0.5, BAY, 0, 0.25, 0.0)
        else:
            T.face_pz(m, S['bronze'], 0.5, BAY, 0.0, 0.05, -0.048)
            kit.pane(key, [(0.50, 0.05, -0.10), (BAY, 0.05, -0.10), (BAY, 0.31, -0.10), (0.50, 0.31, -0.10)],
                     slot='g', style='lobby', kind='always', sub=(0, 1, 0.02, 0.07))
        T.face_pz(m, S['trim'], 0.5, BAY, 3.6, 4.2, 0.0)
        T.face_px(m, S['plinth'], 0.5, 0.25, 3.6, -0.12, 0.0)
        T.face_nx(m, S['plinth'], BAY, 0.25, 3.6, -0.12, 0.0)
        T.face_ny(m, S['bronze'], 0.5, BAY, 3.6, -0.12, 0.0)
        if not door:
            T.face_py(m, S['plinth'], 0.5, BAY, 0.25, -0.12, 0.0)
        gz = -0.1
        xm = (0.5 + BAY) / 2
        for y0, y1 in ((0.25, 0.31), (2.77, 2.83), (3.54, 3.6)):
            T.cuboid(m, S['bronze'], 0.50, BAY, y0, y1, gz, gz + 0.05, 'ftd')
        for x in (0.53, xm, BAY - 0.03):
            T.cuboid(m, S['bronze'], x - 0.03, x + 0.03, 0.31, 3.54, gz, gz + 0.05, 'flr')
        for k, (a, b) in enumerate(((0.56, xm - 0.03), (xm + 0.03, BAY - 0.06))):
            for y0, y1, v0, v1 in ((0.31, 2.77, 0.0, 0.75), (2.83, 3.54, 0.77, 1.0)):
                kit.pane(key, [(a, y0, gz), (b, y0, gz), (b, y1, gz), (a, y1, gz)], slot='g', style='lobby', kind='always',
                         sub=(k * 0.5, k * 0.5 + 0.5, v0, v1))
        if door:
            # the automatic doors: a header, the leaves' frames, a mat
            T.bar(m, S['bronze'], 0.8, BAY - 0.35, 2.35, 2.45, gz, gz + 0.07)
            for x in (0.85, xm - 0.02, xm + 0.02, BAY - 0.4):
                T.bar(m, S['bronze'], x - 0.025, x + 0.025, 0.05, 2.35, gz, gz + 0.07)
            T.face_py(m, S['rubber'], 0.9, BAY - 0.45, 0.012, 0.05, 1.6)
        return m

    gf_bay('gf_a')
    gf_bay('gf_door', door=True)
    m = kit.module('gf_end', y=0.0, tile=(0, 0))
    T.cuboid(m, S['plinth'], 0, FIN, 0, 4.2, 0, 0.12, 'flr')

    # the porte-cochère: slab on two columns, downlights, the name on its fascia
    m = kit.module('canopy', y=0.0)
    T.cuboid(m, S['trim'], -5.5, 5.5, 3.5, 4.05, 0.0, 7.0, 'flrd')
    with m.dense(0.5):
        T.face_py(m, S['membrane'], -5.5, 5.5, 4.05, 0.0, 7.0)
    for x in (-4.9, 4.9):
        T.cuboid(m, S['plinth'], x - 0.25, x + 0.25, 0.0, 3.5, 5.9, 6.4, 'fblr')
    for x in (-3.6, -1.2, 1.2, 3.6):
        for z in (2.2, 4.8):
            T.cuboid(m, S['lamp'], x - 0.14, x + 0.14, 3.488, 3.5, z - 0.14, z + 0.14, 'flrd')
    # the drive's kerbed island under it
    T.cuboid(m, S['concrete'], -5.2, 5.2, 0.0, 0.12, 5.7, 6.6, 'fblrt')
    CANOPY = T.gmat(-HW + 5.5 * BAY, 0.0, ZF)
    # At (-95,988) even the columns of the drive are outside the town flat. At F1 it faces the road.
    z = 7.012
    kit.sign([(-4.0, 3.55, z), (4.0, 3.55, z), (4.0, 4.0, z), (-4.0, 4.0, z)], 8.0, 0.45, 'hotel_canopy_1', node=2,
             rough=0.45, at=CANOPY)

    # ------------------------------------------------------------------ the street face
    def back(key, vent=False, core=False):
        m = kit.module(key, y=GF + 2 * FH, tile=(BAY, FH))
        if core:
            hole = (1.65, 2.55, 0.55, 2.75)
            T.opening(m, S['wall'], 0, BAY, 0.0, FH, hole, 0.12, reveal=S['trim'])
            T.sash(kit, key, m, S['alu'], *hole, -0.05, n=1, slot='s', style='stair', kind='always', sill=S['trim'])
        else:
            hole = (1.2, 3.0, 0.85, 2.25)
            T.opening(m, S['wall'], 0, BAY, 0.0, FH, hole, 0.12, reveal=S['trim'])
            T.sash(kit, key, m, S['bronze'], *hole, -0.05, n=2, slot='r', style='hotel', sill=S['trim'], lean=True)
        # the slab line, a little proud
        T.cuboid(m, S['trim'], 0, BAY, -0.10, 0.12, 0.0, 0.143, 'ftd')
        if vent:
            T.cuboid(m, S['alu'], 3.4, 3.62, 2.45, 2.62, 0.0, 0.12, 'flrtd')
            T.face_ny(m, S['pit'], 3.42, 3.6, 2.447, 0.01, 0.11)
        return m

    back('back_a')
    back('back_b', vent=True)
    back('back_core', core=True)

    def back_gf(key, kind):
        m = kit.module(key, y=0.0, tile=(BAY, 0) if kind != 'entry' else None)
        if kind == 'office':
            hole = (0.6, 3.6, 2.15, 3.25)
            T.opening(m, S['wall'], 0, BAY, 0.3, GF, hole, 0.12, reveal=S['trim'])
            T.sash(kit, key, m, S['alu'], *hole, -0.05, n=3, slot='o', style='stair', kind='room', light='cool', sill=S['trim'])
            T.face_pz(m, S['plinth'], 0, BAY, -0.3, 0.3, 0.0)
        elif kind == 'service':
            T.face_pz(m, S['wall'], 0, BAY, 3.35, GF, 0.0)
            T.face_pz(m, S['wall'], 3.0, BAY, 0.3, 3.35, 0.0)
            T.face_pz(m, S['plinth'], 3.0, BAY, -0.3, 0.3, 0.0)
            T.face_pz(m, S['plinth'], 0.0, 0.25, -0.3, 0.3, 0.0)
            T.face_pz(m, S['wall'], 0.0, 0.25, 0.3, 3.35, 0.0)
            # the delivery shutter, its box over it
            T.face_pz(m, S['shutter'], 0.25, 3.0, 0.0, 3.0, -0.12)
            T.face_px(m, S['trim'], 0.25, 0.0, 3.35, -0.12, 0.0)
            T.face_nx(m, S['trim'], 3.0, 0.0, 3.35, -0.12, 0.0)
            T.face_ny(m, S['trim'], 0.25, 3.0, 3.35, -0.12, 0.0)
            T.cuboid(m, S['steel'], 0.2, 3.05, 3.0, 3.35, -0.12, 0.08, 'ftd')
            T.face_py(m, S['concrete'], 0.25, 3.0, 0.0, -0.12, 0.0)
            # the staff's door with its small light, the meter boxes
            T.face_pz(m, S['door'], 3.3, 4.05, 0.0, 2.05, 0.012)
            T.cuboid(m, S['lamp'], 3.55, 3.8, 2.25, 2.4, 0.0, 0.1, 'flrtd')
            T.cuboid(m, S['white'], 3.35, 4.0, 2.6, 3.2, 0.0, 0.18, 'flrtd')
        else:   # the guests' entrance from the street: three bays clad in granite, glass doors, a flat canopy
            L = 3 * BAY
            T.face_pz(m, S['plinth'], 0, 4.4, 0.0, 3.4, 0.0)
            T.face_pz(m, S['plinth'], L - 4.4, L, 0.0, 3.4, 0.0)
            T.face_pz(m, S['wall'], 0, L, 3.4, GF, 0.0)
            T.face_pz(m, S['plinth'], 0, L, -0.3, 0.0, 0.0)
            gz = -0.25
            T.face_px(m, S['plinth'], 4.4, 0.0, 3.4, gz, 0.0)
            T.face_nx(m, S['plinth'], L - 4.4, 0.0, 3.4, gz, 0.0)
            T.face_ny(m, S['bronze'], 4.4, L - 4.4, 3.4, gz, 0.0)
            T.face_py(m, S['plinth'], 4.4, L - 4.4, 0.0, gz, 0.0)
            xs = [4.4 + (L - 8.8) * k / 4 for k in range(5)]
            for x in xs:
                T.bar(m, S['bronze'], x - 0.03, x + 0.03, 0.0, 3.4, gz, gz + 0.06)
            T.bar(m, S['bronze'], 4.4, L - 4.4, 2.4, 2.48, gz, gz + 0.06)
            for k in range(4):
                a, b = xs[k] + 0.03, xs[k + 1] - 0.03
                for y0, y1, v0, v1 in ((0.0, 2.4, 0.0, 0.7), (2.48, 3.4, 0.73, 1.0)):
                    kit.pane(key, [(a, y0, gz), (b, y0, gz), (b, y1, gz), (a, y1, gz)], slot='e', style='lobby', kind='always',
                             sub=(k / 4, (k + 1) / 4, v0, v1))
            T.face_py(m, S['rubber'], 5.0, L - 5.0, 0.012, gz + 0.02, 1.4)
            # the canopy: a steel slab hung from the wall, its fascia with the name, downlights
            T.cuboid(m, S['trim'], 1.6, L - 1.6, 3.0, 3.5, 0.0, 2.6, 'flrd')
            with m.dense(0.5):
                T.face_py(m, S['membrane'], 1.6, L - 1.6, 3.5, 0.0, 2.6)
            for x in (2.6, L / 2 - 2.0, L / 2 + 2.0, L - 2.6):
                T.cuboid(m, S['lamp'], x - 0.12, x + 0.12, 2.988, 3.0, 1.2, 1.44, 'flrd')
            for x in (1.8, L - 1.8):
                m.tube(S['steel'], [(x, 3.5, 2.5), (x, 4.3, 0.02)], 0.03, seg=5)
            for k in range(2):
                z = 2.612
                kit.sign([(L / 2 - 4.0, 3.025, z), (L / 2 + 4.0, 3.025, z), (L / 2 + 4.0, 3.475, z), (L / 2 - 4.0, 3.475, z)], 8.0, 0.45,
                         f'hotel_canopy_{k}', node=k + 1, rough=0.45, at=ENTRY)
        return m

    ENTRY = T.gmat(HW - 4 * WB, 0.0, ZB, math.pi, SB)
    back_gf('back_office', 'office')
    back_gf('back_service', 'service')
    back_gf('back_entry', 'entry')

    # ------------------------------------------------------------------ the ends (face frame: x across the end, 13.6 m)
    DEPTH = ZF - ZB
    hd = DEPTH / 2

    # The road approaches the -X end. Each length meets its neighbour
    # on the floor line, clear of the slab nosing and fixed back to the wall.
    pipe, offset = -5.23, 0.265

    def drain(m, y, h):
        m.cyl(S['steel'], (pipe, y, offset), (pipe, h, offset), 0.084, seg=8, caps=(False, False))
        T.bar(m, S['steel_dark'], pipe - 0.10, pipe + 0.10, h - 0.65, h - 0.58, 0, offset + 0.10)

    def service_end():
        m = kit.module('service_end')
        # The louvred plant-room intake sits back in the render, below a drip cap.
        vent = (-3.82, -1.56, 1.28, 2.61)
        T.opening(m, S['wall'], -hd, 1.5, 0.3, GF, vent, 0.22, reveal=S['concrete'])
        T.ring(m, S['steel'], *vent, 0.085, -0.22, -0.08)
        T.face_pz(m, S['pit'], -3.74, -1.64, 1.36, 2.53, -0.21)
        for j in range(8):
            y = 1.36 + j * 0.143
            m.quad(S['louvre'], [(-3.74, y, -0.065), (-1.64, y, -0.065),
                                 (-1.64, y + 0.11, -0.18), (-3.74, y + 0.11, -0.18)])
        T.bar(m, S['steel'], -2.73, -2.65, 1.365, 2.525, -0.2, -0.035)
        T.bar(m, S['trim'], -3.95, -1.43, 2.61, 2.71, 0, 0.24)
        # Retain the landing and canopy. Return the jambs all the way to the threshold.
        T.opening(m, S['wall'], 1.5, hd, 0.3, GF, (2.86, 4.04, 0.12, 2.28), 0.32, reveal=S['trim'])
        T.face_pz(m, S['plinth'], -hd, 2.86, -0.30, 0.30, 0)
        T.face_pz(m, S['plinth'], 4.04, hd, -0.30, 0.30, 0)
        T.cuboid(m, S['concrete'], 2.65, 4.25, -0.3, 0.12, 0, 0.9, 'flrt')
        T.face_pz(m, S['door'], 2.86, 4.04, 0.12, 2.28, -0.3)
        T.ring(m, S['steel_dark'], 2.86, 4.04, 0.12, 2.28, 0.065, -0.30, -0.225)
        T.bar(m, S['alu'], 3.79, 3.84, 1.09, 1.33, -0.3, -0.18)
        T.bar(m, S['steel_dark'], 2.65, 4.25, 2.35, 2.44, 0, 0.9)
        for x in (2.78, 4.12):
            m.tube(S['steel'], [(x, 2.43, 0.77), (x, 2.92, 0)], 0.027, seg=5)
        # Cast shoe returns into the wall above the plinth. Keep the path at grade clear.
        drain(m, 1.0, GF)
        m.sweep(S['steel_dark'], [(pipe, 0.46, -0.02), (pipe, 0.46, 0.15),
                                  (pipe, 0.57, offset), (pipe, 1.01, offset)],
                K.circle_pts(0, 0, 0.11, 8), up=(1, 0, 0), cap0=False)
        T.bar(m, S['steel'], pipe - 0.14, pipe + 0.14, 0.84, 0.93, 0, 0.39)
        T.cuboid(m, S['trim'], -1.08, 1.08, GF - 0.10, GF, 0, 0.22, 'flrd')
        T.face_py(m, S['trim'], -0.88, 0.88, GF, 0, 0.22)

    def end(key, escape=False, ground=False):
        h = GF if ground else FH
        m = kit.module(key, y=0.0 if ground else GF + 2 * FH, tile=None if ground else (0, FH))
        if ground:
            d0, d1 = 3.0, 3.9
            T.opening(m, S['wall'], -hd, hd, 0.3, h, (d0, d1, 0.3, 2.1), 0.1, reveal=S['trim'])
            T.face_pz(m, S['plinth'], -hd, d0, -0.3, 0.3, 0.0)
            T.face_pz(m, S['plinth'], d1, hd, -0.3, 0.3, 0.0)
            T.face_pz(m, S['door'], d0, d1, 0.0, 2.1, -0.08)
            T.face_py(m, S['concrete'], d0, d1, 0.0, -0.1, 0.0)
            T.cuboid(m, S['concrete'], d0 - 0.35, d1 + 0.35, -0.3, 0.12, 0.0, 0.9, 'flrt')
            T.cuboid(m, S['steel_dark'], d0 - 0.35, d1 + 0.35, 2.35, 2.42, 0.0, 0.9, 'flrtd')
        else:
            # The street slab turns the corner at opposite ends of these two modules.
            left, right = (-hd, hd + 0.143) if escape else (-hd - 0.143, hd)
            spans = [(left, right)] if escape else [(left, -1.08), (1.08, right)]
            for a, b in spans:
                T.cuboid(m, S['trim'], a, b, -0.10, 0.12, 0, 0.143, 'ftd')
            with m.dense(2):
                T.face_nx(m, S['trim'], left, -0.10, 0.12, 0, 0.143)
                T.face_px(m, S['trim'], right, -0.10, 0.12, 0, 0.143)
            if escape:
                # the corridor ends in the fire door: steel, a wired-glass light in it
                T.opening(m, S['wall'], -hd, hd, 0.0, h, (-0.45, 0.45, 0.0, 2.05), 0.1, reveal=S['trim'])
                T.face_pz(m, S['door'], -0.45, 0.45, 0.0, 2.05, -0.06)
                kit.pane(key, [(-0.2, 1.15, -0.05), (0.2, 1.15, -0.05), (0.2, 1.8, -0.05), (-0.2, 1.8, -0.05)], slot='c', style='corridor',
                         kind='always')
                T.face_py(m, S['concrete'], -0.45, 0.45, 0.0, -0.1, 0.0)
            else:
                # Vertical cheeks and deep sills around the existing corridor lights.
                for a, b in ((-hd, -1.08), (1.08, hd)):
                    T.face_pz(m, S['wall'], a, b, 0, h, 0)
                for a in (-1.08, 0.88):
                    T.cuboid(m, S['trim'], a, a + 0.20, 0, h, 0, 0.22, 'flr')
                hole = (-0.45, 0.45, 0.9, 2.3)
                T.opening(m, S['concrete'], -0.88, 0.88, 0, h, hole, 0.12, reveal=S['trim'])
                T.sash(kit, key, m, S['alu'], *hole, -0.05, n=1, slot='c', style='corridor', kind='always')
                T.ring(m, S['trim'], -0.55, 0.55, 0.8, 2.4, 0.10, 0, 0.095, outer=True)
                T.bar(m, S['trim'], -0.67, 0.67, 0.72, 0.8, 0, 0.20)
                # A hooded extract on the other side of the corridor.
                T.cuboid(m, S['alu'], 3.72, 4.16, 2.08, 2.38, 0, 0.21, 'flrt')
                T.face_ny(m, S['pit'], 3.72, 4.16, 2.08, 0, 0.21)
                drain(m, 0, h)
        return m

    service_end()
    end('end_floor')
    end('end_escape', escape=True)
    end('end_gf', ground=True)

    # the fire escape: a switchback of steel flights against the +X end (face frame as the end's), per storey
    def escape(key, foot=False):
        m = kit.module(key, y=GF + 2 * FH if not foot else 0.0)
        g, st = S['grating'], S['steel_dark']

        def flight(xa, ya, xb, yb, z0, z1):
            """a flight from (xa, ya) down to (xb, yb) between z0 and z1: its steps' top, its underside, the stringers"""
            t = 0.25
            # Real steps down to the next landing, a folded steel stringer below.
            count = round((ya - yb) / 0.175)
            for i in range(count):
                a = xa + (xb - xa) * i / count
                b = xa + (xb - xa) * (i + 1) / count
                y = ya + (yb - ya) * i / count
                yn = ya + (yb - ya) * (i + 1) / count
                T.face_py(m, g, min(a, b), max(a, b), y, z0, z1)
                (T.face_px if xb > xa else T.face_nx)(m, st, b, yn, y, z0, z1)
            m.quad(st, [(xa, ya - t, z1), (xa, ya - t, z0), (xb, yb - t, z0), (xb, yb - t, z1)] if xa < xb else
                   [(xa, ya - t, z0), (xa, ya - t, z1), (xb, yb - t, z1), (xb, yb - t, z0)])
            for z, fwd in ((z1, True), (z0, False)):
                pts = [(xa, ya - t, z), (xb, yb - t, z), (xb, yb + 0.18, z), (xa, ya + 0.18, z)]
                m.quad(st, pts if (xb > xa) == fwd else pts[::-1])

        def landing(x0, x1, y):
            T.cuboid(m, st, x0, x1, y - 0.15, y, 0.0, 2.08, 'flrd')
            T.face_py(m, g, x0, x1, y, 0.0, 2.08)

        def rail(x0, y0, x1, y1, z):
            # thin open horizontal guard rails
            for h in (0.39, 0.72, 1.08):
                pts = [(x0, y0 + h, z), (x1, y1 + h, z), (x1, y1 + h + 0.048, z), (x0, y0 + h + 0.048, z)]
                m.quad(st, pts)
                m.quad(st, pts[::-1])
            for x, y in ((x0, y0), ((x0 + x1) / 2, (y0 + y1) / 2), (x1, y1)):
                T.face_pz(m, st, x - 0.03, x + 0.03, y, y + 1.12, z + 0.003)

        def end_rail(x, y):
            for zz in (0.065, 1.02, 2.02):
                T.cuboid(m, st, x - 0.024, x + 0.024, y, y + 1.128, zz - 0.024, zz + 0.024, 'fblrt')
            for h in (0.39, 0.72, 1.08):
                T.face_px(m, st, x, y + h, y + h + 0.048, 0, 2.02)
                T.face_nx(m, st, x, y + h, y + h + 0.048, 0, 2.02)

        # Centre the upper landing on the corridor's fire door.
        with m.at(K.move(-2.6, 0.0, 0.0)):
            if not foot:
                landing(1.4, 3.4, 0.0)
                landing(-2.5, -0.9, -FH / 2)
                flight(1.4, 0.0, -0.9, -FH / 2, 0.06, 1.02)
                flight(-0.9, -FH / 2, 1.4, -FH, 1.06, 2.02)
                rail(1.4, 0.0, 3.4, 0.0, 2.045)
                rail(-2.5, -FH / 2, -0.9, -FH / 2, 2.045)
                rail(-0.9, -FH / 2, 1.4, -FH, 2.045)
                rail(-0.9, -FH / 2, 1.4, 0.0, 1.035)
                end_rail(-2.45, -FH / 2)
                end_rail(3.35, 0.0)
                for x in (3.35, -2.45):
                    T.cuboid(m, st, x - 0.05, x + 0.05, -FH, 0.0, 1.98, 2.08, 'fblr')
                for x, y in ((1.5, 0.0), (3.3, 0.0), (-2.4, -FH / 2)):
                    T.cuboid(m, st, x - 0.04, x + 0.04, y - 0.4, y - 0.15, 0.0, 2.0, 'flrd')
            else:
                y = GF - FH
                landing(1.4, 3.4, y)
                flight(1.4, y, -0.6, 0.0, 0.06, 1.02)
                rail(-0.6, 0.0, 1.4, y, 1.035)
                rail(1.4, y, 3.4, y, 2.045)
                end_rail(3.35, y)
                for x in (3.35, 1.45, -2.45):
                    T.cuboid(m, st, x - 0.05, x + 0.05, 0.0, y, 1.98, 2.08, 'fblr')
                T.cuboid(m, S['concrete'], -2.6, 3.6, -0.20, 0.08, 0.0, 2.2, 'flrt')
        return m

    escape('escape')
    escape('escape_foot', foot=True)

    # ------------------------------------------------------------------ the roof
    m = kit.module('roof', y=ROOF)
    # The outlet through the parapet feeds the hopper at the head of the stack.
    with m.at(T.gmat(-HW, 0, (ZF + ZB) / 2, -math.pi / 2)):
        T.bar(m, S['steel'], pipe - 0.21, pipe + 0.21, -0.12, 0.24, 0, 0.45)
        T.bar(m, S['steel_dark'], pipe - 0.24, pipe + 0.24, 0.22, 0.29, 0, 0.48)
        T.cuboid(m, S['trim'], -1.08, 1.08, 0, 0.10, 0, 0.22, 'flrt')
        T.face_ny(m, S['trim'], -0.88, 0.88, 0, 0, 0.22)
    with m.dense(0.22):
        T.face_py(m, S['membrane'], -HW, HW, 0.0, ZB, ZF)
    with m.dense(0.6):
        # Run each outer face through both corners. Separate 15 cm caps
        # would get less than one texel in the occlusion bake.
        T.cuboid(m, S['trim'], -HW, HW, 0.0, PAR, ZB, ZB + 0.15, 'fbt')
        T.cuboid(m, S['trim'], -HW, -HW + FIN, 0.0, PAR, ZB + 0.15, ZF + BAL - 0.2, 'rt')
        T.cuboid(m, S['trim'], HW - FIN, HW, 0.0, PAR, ZB + 0.15, ZF + BAL, 'ltf')
        T.face_nx(m, S['trim'], -HW, 0, PAR, ZB, ZF + BAL)
        T.face_px(m, S['trim'], HW, 0, PAR, ZB, ZF + BAL)
        T.face_nx(m, S['trim'], -HW, -0.3, 0, ZF, ZF + BAL)
        T.cuboid(m, S['trim'], HW - FIN, HW, -0.3, 0.0, ZF, ZF + BAL, 'rfd')
        # the stair house and the lift's machine room
        T.cuboid(m, S['wall'], -7.0, 1.0, 0.0, 3.4, -7.0, -2.6, 'fblr')
        T.cuboid(m, S['trim'], -7.15, 1.15, 3.4, 3.65, -7.15, -2.45, 'fblrtd')
        T.cuboid(m, S['wall'], -7.0, -3.6, 3.65, 5.1, -7.0, -4.2, 'fblr')
        T.cuboid(m, S['trim'], -7.1, -3.5, 5.1, 5.3, -7.1, -4.1, 'fblrtd')
        T.face_pz(m, S['door'], -1.5, -0.6, 0.0, 2.05, -2.588)
        T.cuboid(m, S['steel_dark'], -1.7, -0.4, 2.3, 2.36, -2.6, -1.9, 'flrtd')
        T.face_pz(m, S['louvre'], -5.8, -4.6, 1.6, 2.4, -2.588)
        T.face_px(m, S['louvre'], 1.012, 1.4, 2.0, -6.0, -5.0)
        # the water tank (FRP panels, 4 x 2.5 x 2.5 m) on its steel stand, the ladder
        for x in (3.6, 7.6):
            for z in (-6.8, -4.2):
                T.cuboid(m, S['steel'], x - 0.08, x + 0.08, 0.0, 1.5, z - 0.08, z + 0.08, 'fblr')
        T.cuboid(m, S['steel'], 3.5, 7.7, 1.38, 1.5, -6.9, -4.1, 'fblrd')
        T.cuboid(m, S['frp'], 3.6, 7.6, 1.5, 4.0, -6.8, -4.3, 'fblrt')
        T.cuboid(m, S['frp'], 5.3, 5.9, 4.0, 4.12, -5.8, -5.2, 'fblrt')
        for x in (6.55, 6.95):
            T.cuboid(m, S['steel'], x - 0.02, x + 0.02, 0.0, 4.2, -4.25, -4.21, 'fblr')
        for k in range(13):
            T.cuboid(m, S['steel'], 6.55, 6.95, 0.3 + k * 0.3 - 0.015, 0.3 + k * 0.3 + 0.015, -4.24, -4.22, 'f')
    # the cooling tower (round, FRP), the outdoor units' row
    m.lathe(S['frp'], [(0.0, 0.0), (1.15, 0.0), (1.15, 0.5), (1.05, 2.1), (0.75, 2.4), (0.75, 2.75), (0.0, 2.75)], seg=14, cx=12.5, cz=-5.0)
    m.cyl(S['louvre'], (12.5, 0.55, -5.0), (12.5, 1.6, -5.0), 1.162, seg=14, caps=(False, False))
    m.cyl(S['pit'], (12.5, 2.76, -5.0), (12.5, 2.77, -5.0), 0.7, seg=14, caps=(False, True))
    for k in range(4):
        x = -16.0 + k * 1.05
        T.cuboid(m, S['concrete'], x - 0.05, x + 0.95, 0.0, 0.2, -6.4, -5.5, 'flrt')
        T.outdoor_unit(m, S, x, 0.2, -6.3, w=0.9, h=0.75, d=0.34)
        T.face_nz(m, S['white'], x, x + 0.9, 0.2, 0.95, -6.3)
    m.tube(S['white'], [(-16.0, 0.6, -6.5), (-16.0, 0.6, -7.3), (-16.0, 0.0, -7.3)], 0.06, seg=5)
    # the name board: a lit box sign 18 x 2.6 m on a steel frame, both faces showing the name
    SY0, SY1, SZ0, SZ1 = 1.6, 4.2, 3.4, 3.8
    with m.dense(0.6):
        T.cuboid(m, S['steel_dark'], -9.05, 9.05, SY0 - 0.05, SY1 + 0.05, SZ0, SZ1, 'lrtd')
        for x in (-9.05, 9.0):
            T.cuboid(m, S['steel_dark'], x, x + 0.05, SY0, SY1, SZ0, SZ1, 'fb')
        T.face_pz(m, S['steel_dark'], -9.05, 9.05, SY0 - 0.05, SY0, SZ1)
        T.face_pz(m, S['steel_dark'], -9.05, 9.05, SY1, SY1 + 0.05, SZ1)
        T.face_nz(m, S['steel_dark'], -9.05, 9.05, SY0 - 0.05, SY0, SZ0)
        T.face_nz(m, S['steel_dark'], -9.05, 9.05, SY1, SY1 + 0.05, SZ0)
        for x in (-8.4, -2.8, 2.8, 8.4):
            T.cuboid(m, S['steel'], x - 0.1, x + 0.1, 0.0, SY0 - 0.05, SZ0 + 0.1, SZ1 - 0.1, 'fblr')
            m.tube(S['steel'], [(x, 0.05, SZ0 - 1.6), (x, SY0 - 0.1, SZ0 + 0.1)], 0.05, seg=5)
            T.cuboid(m, S['concrete'], x - 0.3, x + 0.3, 0.0, 0.2, SZ0 - 0.2, SZ1 + 0.2, 'flrt')
        m.tube(S['steel'], [(-8.4, 0.8, SZ0 + 0.2), (8.4, 0.8, SZ0 + 0.2)], 0.05, seg=5)
    ROOFM = T.gmat(0.0, ROOF, 0.0)
    for k in range(2):
        z, zb = SZ1 + 0.012, SZ0 - 0.012
        kit.sign([(-9.0, SY0, z), (9.0, SY0, z), (9.0, SY1, z), (-9.0, SY1, z)], 18.0, 2.6, f'hotel_roof_{k}', node=k + 1, lit=True,
                 rough=0.35, ppm=36, at=ROOFM)
        kit.sign([(9.0, SY0, zb), (-9.0, SY0, zb), (-9.0, SY1, zb), (9.0, SY1, zb)], 18.0, 2.6, f'hotel_roof_{k}', node=k + 1, lit=True,
                 rough=0.35, ppm=36, at=ROOFM)

    # ------------------------------------------------------------------ the building put together
    rnd = kit.rnd
    for f in range(NF):
        y = GF + f * FH
        for b in range(NB):
            kit.place(rnd.choice(['room_a', 'room_a', 'room_b', 'room_c']), T.gmat(-HW + b * BAY, y, ZF))
        kit.place('fin_end', T.gmat(HW - FIN, y, ZF))
        kit.place('slab_end', T.gmat(-HW, y, ZF))
        for b in range(NB):
            x = HW - b * WB
            kit.place('back_core' if b == 5 else rnd.choice(['back_a', 'back_a', 'back_b']), T.gmat(x, y, ZB, math.pi, SB))
        kit.place('end_escape', T.gmat(HW, y, (ZF + ZB) / 2, math.pi / 2))
        kit.place('end_floor', T.gmat(-HW, y, (ZF + ZB) / 2, -math.pi / 2))
        kit.place('escape', T.gmat(HW, y, (ZF + ZB) / 2, math.pi / 2))
    kit.place('escape_foot', T.gmat(HW, 0.0, (ZF + ZB) / 2, math.pi / 2))
    for b in range(NB):
        kit.place('roof_edge', T.gmat(-HW + b * BAY, ROOF, ZF))
    # the ground floor on the lake: restaurant (bays 0-2), lobby (3-7, the doors in 5), the shop (8), lounge (9-10)
    for b in range(NB):
        rooms = {'g': kit.room('lobby', 'always' if 3 <= b <= 7 else 'room', 'warm')}
        if b == 8:
            rooms = {'g': kit.room('shop', 'room', 'warm_white')}
        kit.place('gf_door' if b == 5 else 'gf_a', T.gmat(-HW + b * BAY, 0.0, ZF), rooms)
    kit.place('gf_end', T.gmat(HW - FIN, 0.0, ZF))
    kit.place('canopy', CANOPY, node=2)
    # the street side's ground floor: offices, the guests' entrance (bays 4-6), the service yard's shutter (bay 1)
    b = 0
    while b < NB:
        x = HW - b * WB
        if b == 4:
            kit.place('back_entry', ENTRY)
            b += 3
            continue
        kit.place('back_service' if b == 1 else 'back_office', T.gmat(x, 0.0, ZB, math.pi, SB))
        b += 1
    kit.place('end_gf', T.gmat(HW, 0.0, (ZF + ZB) / 2, math.pi / 2))
    kit.place('service_end', T.gmat(-HW, 0.0, (ZF + ZB) / 2, -math.pi / 2))
    kit.place('roof', ROOFM)
    return kit.build(out, size=1024, orm_size=512, normal_size=512, emit_size=512, sign_ppm=48, near=0.15, wide=1.2, edge=0.02,
                     max_len=9.0)


SPEC = K.Spec('town_hotel.glb', build, [
    dict(name='front', eye=(45.0, 20.0, 70.0), target=(0, 11, 0), lens=35),
])

if __name__ == '__main__':
    K.run(SPEC)
