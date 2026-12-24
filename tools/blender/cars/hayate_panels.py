"""
The AE86 Trueno's outer skin: the panels cut out of the surface of hayate_surface.py along the lines read off the photos
(panelkit.panel). Everything is made for the car's left side and mirrored where the car is symmetric. The two-tone's black
lower half is the same surface, cut along the white's lower edge (`accent`); the bumpers are parts of their own.
"""
import numpy as np

import fitkit as fk
import hayate_surface as S
import panelkit as pk
import skinkit as K
import surfkit as sk
from panelkit import CUT, raw
from skinkit import DOOR, GAP, HEM, REST, cut, front_line, over, rear_line, side_line, top_line, upright

SH, LO, HO = S.SHELL, S.LOWER, S.HOUSE
UNDER_LIP = raw(0.0030, 0.020, to=(-1.0, 0.15, 0.0))                        # the arch's flange; the black lip lies over it
NOSE = raw(0.0045, 0.0160, dim=True)                                       # the front edge of the bonnet and of the lids
SHUT = raw(0.0035, 0.0120, dim=True)


def closed(pts):
    return list(pts) + [pts[0]]


def inwards(line, c, k):
    """a wheel arch's line drawn in a little towards the wheel: the panels end under the black lip"""
    q = np.array(line, float)
    return np.asarray(c) + (q - c) * k


ARCH_CF, ARCH_CR = (1.2000, 0.2700), (-1.2150, 0.2560)


def lines():
    """every line of the left side in space, once"""
    L = {}
    L['door_f'] = side_line(S.DOOR_FRONT, SH)                              # downwards
    L['door_r'] = side_line(S.DOOR_REAR, SH)                               # downwards
    L['door_top'] = top_line(S.DOOR_TOP, SH)                               # front → rear
    L['screen_top'] = front_line(S.SCREEN, HO)                             # middle → corner
    L['screen_side'] = front_line(S.SCREEN_SIDE, HO)                       # corner → down
    L['window'] = side_line(closed(S.WINDOW), HO)
    L['quarter'] = side_line(closed(S.QUARTER), SH)
    L['arch_f'], L['arch_r'] = side_line(S.ARCH_F, SH), side_line(S.ARCH_R, SH)      # rear foot → front foot; front foot → rear foot
    L['in_f'] = side_line(inwards(S.ARCH_F, ARCH_CF, 0.972), SH)
    L['in_r'] = side_line(inwards(S.ARCH_R, ARCH_CR, 0.972), SH)
    zz = np.linspace(1.02, -1.04, 200)
    L['white'] = side_line(np.stack([zz, S.WHITE(zz)], 1), SH, smooth=False)         # front → rear, between the wheels
    L['white_r'] = side_line(S.WHITE_REAR, SH)                             # arch → tail
    L['white_f'] = side_line(S.WHITE_NOSE, SH)                             # arch → lamp
    L['skirt'] = side_line(S.SKIRT, SH)                                    # front → rear
    L['bonnet_side'] = top_line(S.BONNET_SIDE, LO)                         # rear → front
    L['bonnet_rear'] = top_line(S.BONNET_REAR, LO)                         # middle → side
    L['lid_side'] = top_line(S.LID_SIDE, LO)                               # rear → front
    L['lid_in'] = top_line(S.LID_IN, LO)                                   # outer rear corner → round → front
    L['front_edge'] = front_line(S.FRONT_EDGE, LO)                         # middle → side
    L['foot'] = top_line(S.FOOT, SH)
    L['roof_gap'] = top_line(S.ROOF_GAP, SH)                               # middle → side
    L['hatch_side'] = side_line(S.HATCH_SIDE, SH)                          # front → rear
    L['hatch_low'] = rear_line(S.HATCH_LOW, SH)                            # middle → side
    L['glass'] = top_line(S.GLASS_TOP + S.GLASS_SIDE[1:], SH)              # top middle → side → lower middle
    L['tail_side'] = side_line(S.TAIL_SIDE, SH)                            # downwards
    L['lamp_rear'] = side_line(S.CORNER_REAR, LO)                          # the corner lamp's rear edge, upwards
    L['lamp_top'] = front_line(S.CORNER_TOP, LO)                        # rear → front
    q = L['quarter']
    a, b = K.nearest(q, (None, 1.2194, -0.9880)), K.nearest(q, (None, 0.9318, -1.7087))
    L['quarter_top'] = q[a:b + 1]                                          # the quarter window's upper edge along the hatch: front → rear
    L['quarter_rest'] = np.vstack([q[b:-1], q[:a + 1]])                    # the rest of it: rear corner → below → front → top
    return L


WING_CHART = sk.Globe((0.0, 0.52, 1.10), 1, 0.85)
SIDE_CHART = sk.Around(0.0, 0.62, 0.80)
DOOR_CHART = sk.Around(0.0, 0.62, 0.75)
DOOR_LONG, SIDE_LONG = sk.Squeezed(DOOR_CHART, 0.40), sk.Squeezed(SIDE_CHART, 0.45)
TOP_CHART = sk.Flat('y')
HATCH_CHART = sk.Across(0.55, -1.55, 0.60)
STERN_CHART = sk.Globe((0.0, 0.52, -1.45), -1, 0.80)


def fold_rows(z0, z1, n):
    """the flank's fold: level rows of the mesh along it"""
    zz = np.linspace(z0, z1, n)
    u, l = S.FOLD_U(zz), S.FOLD_L(zz)
    return [side_line(np.stack([zz, l + (u - l) * k], 1), SH, smooth=False) for k in (-1.4, -0.7, -0.15, 0.10, 0.35, 0.65, 0.95, 1.30)]


def wing(L):
    loop = sk.chain((L['door_f'], DOOR), (cut(L['white'], lo=0.60, axis=2)[::-1], CUT), (L['in_f'], UNDER_LIP), (L['white_f'], HEM), (L['lamp_rear'], REST), (L['lamp_top'], REST), (L['lid_side'][::-1], GAP),
                    (L['bonnet_side'][::-1], GAP), (L['foot'], REST))
    return pk.panel(SH, WING_CHART, loop, creases=[fold_rows(0.92, 0.690, 16)])


def wing_low(L):
    loop = sk.chain((L['door_f'][::-1], DOOR), (cut(L['white'], lo=0.60, axis=2)[::-1], CUT), (L['in_f'][::-1], UNDER_LIP), (cut(L['skirt'], lo=0.60, axis=2), REST))
    return pk.panel(SH, SIDE_CHART, loop)


def door(L, holes=()):
    loop = sk.chain((L['door_f'][::-1], DOOR), (L['screen_side'][::-1], REST), (L['door_top'], DOOR), (L['door_r'], DOOR), (cut(L['white'], -0.74, 0.74, 2)[::-1], CUT))
    window = [(L['window'], REST)]
    return pk.panel(SH, DOOR_LONG, loop, [window, *holes], creases=[fold_rows(0.665, -0.660, 70)])


def door_low(L):
    loop = sk.chain((L['door_f'], DOOR), (cut(L['skirt'], -0.74, 0.74, 2), REST), (L['door_r'][::-1], DOOR), (cut(L['white'], -0.74, 0.74, 2)[::-1], CUT))
    return pk.panel(SH, SIDE_LONG, loop)


def fuel(L):
    """the fuel lid's outline and where the two colours cut it: (upper run, lower run, the colours' line between)"""
    o = K.ring(S.FUEL, SH, r=0.0160, step=0.004)
    w = L['white_r']
    y = np.interp(-o[:, 2], -w[:, 2], w[:, 1])
    up = o[:, 1] > y
    i = np.flatnonzero(up & ~np.roll(up, 1))[0]                            # the first point over the line
    up, q = np.roll(up, -i), np.roll(o, -i, 0)
    n = int(up.sum())
    return q[:n], q[n:], cut(w, S.FUEL[7][0], S.FUEL[2][0], 2)


def quarter(L, lid=None):
    """rear wing, rear half of the pillar, roof and its edges in one piece round the quarter window; lid: the fuel lid's upper run"""
    w = L['white_r']
    low = [(w[::-1], CUT)]
    if lid is not None:                                                    # the lower edge goes round the lid
        low = [(cut(w, hi=lid[:, 2].min(), axis=2)[::-1], CUT), (lid if lid[0, 2] < lid[-1, 2] else lid[::-1], GAP), (cut(w, lo=lid[:, 2].max(), axis=2)[::-1], CUT)]
    loop = sk.chain((L['door_r'][::-1], DOOR), (L['door_top'][::-1], DOOR), (L['screen_top'][::-1], REST), (over(SH, float(L['screen_top'][0][2]), S.ROOF_GAP[0][1]), CUT), (L['roof_gap'], GAP), (L['quarter_rest'][::-1], REST), (L['hatch_side'], GAP), (L['tail_side'], REST),
                    *low, (L['in_r'][::-1], UNDER_LIP), (cut(L['white'], hi=-0.60, axis=2)[::-1], CUT))
    return pk.panel(SH, SIDE_LONG, loop)


def quarter_low(L):
    """the black between door and rear arch"""
    loop = sk.chain((L['door_r'], DOOR), (cut(L['skirt'], hi=-0.60, axis=2), REST), (L['in_r'], UNDER_LIP), (cut(L['white'], hi=-0.60, axis=2)[::-1], CUT))
    return pk.panel(SH, SIDE_CHART, loop)


def bonnet(L, holes=()):
    m = over(LO, float(L['front_edge'][0][2]), float(L['bonnet_rear'][0][2]), 160)
    loop = sk.chain((m, CUT), (L['bonnet_rear'], SHUT), (L['bonnet_side'], GAP), (L['lid_in'], GAP), (cut(L['front_edge'], hi=0.40)[::-1], NOSE))
    zz = np.linspace(0.93, 1.70, 120)
    fold = [top_line(np.stack([S.CREASE(zz) + d, zz], 1), LO, smooth=False) for d in (-0.050, -0.022, -0.008, 0.0, 0.008, 0.022, 0.050)]
    return pk.panel(LO, TOP_CHART, loop, holes, creases=[fold])


def lid(L):
    side = raw(0.0026, 0.0150, gap=0.0021)                                 # (it stands in the light when it is up: a painted flange, no gap's floor)
    loop = sk.chain((L['lid_side'], side), (cut(L['front_edge'], lo=0.36)[::-1], NOSE), (L['lid_in'][::-1], side))
    return pk.panel(LO, TOP_CHART, loop)


def hatch(L, holes=()):
    """the frame round the rear glass, the deck behind it and the tail panel down to the garnish"""
    g = L['glass']
    a = over(SH, float(g[-1][2]), -1.9860, 60)
    b = upright(SH, float(a[-1, 1]) - 0.002, S.HATCH_LOW[0][1], -1, 60)
    loop = sk.chain((over(SH, S.ROOF_GAP[0][1], float(g[0][2]), 24), CUT), (g, REST), (np.vstack([a, b]), CUT), (L['hatch_low'], GAP), (L['hatch_side'][::-1], GAP), (L['quarter_top'][::-1], REST), (L['roof_gap'][::-1], GAP))
    return pk.panel(SH, HATCH_CHART, loop, holes)


PARTS = {f.__name__: (lambda f, m: lambda soup, L: K.skinned(soup, f(L), f.__name__, mat=m))(f, 'accent' if f.__name__.endswith('_low') else 'paint') for f in (wing, wing_low, door, door_low, quarter, quarter_low, bonnet, hatch)}
