"""
The Impreza WRX STI's outer skin: the panels cut out of the surface of raijin_surface.py along the lines read off the photos
(panelkit.panel). Everything is made for the car's left side and mirrored where the car is symmetric. The rear wing, its
pillar, the roof's side and the windscreen pillar are one skin round the side windows; the roof's middle lies between its two
black strips; the side skirt is a body of its own.
"""
import numpy as np

import fitkit as fk
import panelkit as pk
import raijin_surface as S
import skinkit as K
import surfkit as sk
from panelkit import CUT, Edge, raw
from skinkit import ARCH, DOOR, FINE, GAP, HEM, REST, cut, front_line, over, rear_line, side_line, space_line, top_line, upright

SH, LO, HO, SI = S.SHELL, S.LOWER, S.HOUSE, S.SILL

# the rims of the openings: their walls go on from the roll (an Edge each: `walls` finds its run by it)
GRILLE_RIM, MOUTH_RIM, RECESS_RIM, DUCT_RIM, SLOT_RIM = raw(0.0045), raw(0.0060), raw(0.0045), raw(0.0030), raw(0.0025)
BROW = raw(0.0040, 0.016)                                                  # the bonnet's front edge over the grille
END = raw(0.0030, 0.020)                                                   # the skirt's ends


def lines():
    """every line of the left side in space, once"""
    L = {}
    L['gap_f'], L['gap_m'], L['gap_r'] = side_line(S.GAP_F, SH), side_line(S.GAP_M, SH), side_line(S.GAP_R, SH)             # sill → window; belt → sill, twice
    zz = np.linspace(0.93, -0.93, 240)
    L['sill'] = side_line(np.stack([zz, np.full(240, S.SILL_TOP)], 1), SH, smooth=False)                                  # front → rear
    L['belt'] = side_line(S.BELT_LINE, SH)                                  # front → rear
    L['window'] = side_line(S.WINDOW, SH)                                   # front corner → over the roof → rear corner
    L['foot'] = side_line(S.FOOT, SH)                                       # front → rear
    L['wing_joint'], L['tail_joint'] = side_line(S.WING_JOINT, SH), side_line(S.TAIL_JOINT, SH)                            # lamp → arch; arch → lamp
    L['arch_f'], L['arch_r'] = side_line(S.ARCH_LINE_F, SH), side_line(S.ARCH_LINE_R, SH)                                  # rear foot → front foot; front foot → rear foot
    L['bonnet_side'] = top_line(S.BONNET_SIDE, LO)                          # rear → front
    L['bonnet_rear'] = top_line(S.BONNET_REAR, LO)                          # middle → side
    L['wing_tip'] = top_line(S.WING_TIP, SH)                                # rear → front
    L['screen'] = top_line(S.SCREEN, SH)                                    # top middle → lower corner
    L['rear_glass'] = top_line(S.REAR_GLASS, SH)                            # top middle → side → lower middle
    L['boot_front'] = top_line(S.BOOT_FRONT, SH)                            # middle → side → rear
    L['strip'] = top_line(S.STRIP, SH)                                      # front → rear
    L['grille_top'], L['nose_joint'] = front_line(S.GRILLE_TOP, LO), front_line(S.NOSE_JOINT, LO)                          # middle → corner; grille → lamp
    L['grille'] = front_line(S.GRILLE_EDGE, LO)                             # upper corner → lower middle
    seen = lambda p, ax, side, far: SH.seen(np.array(p)[:, 0], np.array(p)[:, 1], ax, side, far=far)
    out = seen(S.LAMP_OUT, 'x', 1, 1.3)
    L['lamp_top'] = space_line(np.vstack([seen(S.LAMP, 'z', 1, 2.7), out[:2]]), SH)[:-2]                                   # inner → outer
    L['lamp_out'] = space_line(np.vstack([L['lamp_top'][-8:-1:3], out]), SH)                                               # upper → lower
    L['lamp_low'] = space_line(np.vstack([out[-2:], seen(S.LAMP_LOW, 'z', 1, 2.7), seen(S.LAMP[:1], 'z', 1, 2.7)]), SH)   # outer → inner
    up, out = seen(S.TAIL_TOP, 'z', -1, 2.7), seen(S.TAIL_OUT, 'x', 1, 1.3)
    L['tail_top'] = space_line(np.vstack([up, out[:3]]), SH)                # inner tip → outer corner
    L['tail_out'] = space_line(np.vstack([up[-1:], out]), SH)               # upper → lower
    L['tail_low'] = space_line(np.vstack([out[-3:], seen(S.TAIL_LOW, 'z', -1, 2.7)]), SH)                                  # outer → inner
    L['boot_low'] = rear_line(S.BOOT_LOW, SH)                               # middle → the lamp's inner tip
    L['boot_gap'] = rear_line(S.BOOT_GAP, SH, smooth=False)                 # front → lamp
    # the bumpers' lower edges
    L['nose_low'] = space_line(np.vstack([seen(S.NOSE_LOW, 'z', 1, 2.7), seen(S.NOSE_LOW_SIDE, 'x', 1, 1.3)]), SH)         # middle → arch
    L['stern_low'] = space_line(np.vstack([seen(S.STERN_LOW, 'z', -1, 2.7), seen(S.STERN_LOW_SIDE, 'x', 1, 1.3)]), SH)     # middle → arch
    # the openings
    rnd = lambda o, r: np.array(sk.rounded([(-0.05, o[0][1])] + list(o[1:-1]) + [(-0.05, o[-1][1])], r, 10))
    L['mouth'] = K.view_line(rnd(S.MOUTH, [0, 0.022, 0.036, 0])[::-1], SH, 1)                                              # lower middle → side → upper middle
    L['recess'] = K.view_line(rnd(S.RECESS, [0, 0.020, 0.026, 0]), SH, -1)                                                 # upper middle → side → lower middle
    L['cover'] = K.ring(S.COVER, SH, 'z', 1, r=[0.022, 0.004, 0.08, 0.10, 0.08, 0.12, 0.10, 0.024], step=0.003)
    L['duct'] = K.ring(S.DUCT, SH, 'z', 1, r=[0.004, 0.004, 0.02, 0.03, 0.02, 0.006], step=0.003)
    # the skirt
    zz = np.linspace(S.SILL_ENDS[0], S.SILL_ENDS[1], 200)
    L['skirt_top'] = side_line(np.stack([zz, np.full(200, S.SILL_TOP - 0.0022)], 1), SI, smooth=False)                    # front → rear
    L['skirt_low'] = side_line(np.stack([zz, np.full(200, 0.1980)], 1), SI, smooth=False)
    yy = np.linspace(0.300, 0.190, 80)
    L['skirt_f'], L['skirt_r'] = (side_line(np.stack([np.full(80, z), yy], 1), SI, smooth=False) for z in S.SILL_ENDS)
    return L


WING_CHART = sk.Globe((0.0, 0.52, 1.12), 1, 0.85)
DOOR_CHART = sk.Around(0.10, 0.58, 0.75)
SIDE_CHART = sk.Around(0.0, 0.62, 0.80)
DOOR_LONG, SIDE_LONG = sk.Squeezed(DOOR_CHART, 0.25), sk.Squeezed(SIDE_CHART, 0.4)      # (the folds of the flanks run along the car)
SILL_CHART = sk.Squeezed(sk.Around(0.70, 0.235, 0.14), 0.3)
TOP_CHART = sk.Flat('y')
BOOT_CHART = sk.Across(0.62, -1.80, 0.45)
NOSE_CHART = sk.Globe((0.0, 0.40, 1.28), 1, 0.85)
STERN_CHART = sk.Globe((0.0, 0.46, -1.45), -1, 0.80)


def beside(z0, z1, at, offs, body=SH, n=120):
    """rows of a mesh along a fold told as a height over z"""
    zz = np.linspace(z0, z1, n)
    return [body.seen(zz, at(zz) + d, 'x', 1, far=1.3) for d in offs]


def flare_rows():
    """rows along the edge of the band round the rear arch: without them its shine is a row of steps"""
    a = np.linspace(-1.02, 1.02, 90)
    z0, y0, _ = S.ARCH_R
    r = S.FLARE_AT(a)
    return [SH.seen(z0 + (r + d) * np.sin(a), y0 + (r + d) * np.cos(a), 'x', 1, far=1.3) for d in (0.0180, 0.0125, 0.0045, -0.0045, -0.0125, -0.0180)]


STRIP_ROWS = (-0.0260, -0.0190, -0.0130, -0.0085, -0.0040, 0.0010, 0.0060, 0.0120, 0.0190)


def wing(L):
    w = cut(L['window'], 0.70, None, 2)
    w = w[w[:, 1] < 0.945]
    loop = sk.chain((L['gap_f'][::-1], DOOR), (cut(L['sill'], 0.79, None, 2)[::-1], FINE), (L['arch_f'], ARCH), (L['wing_joint'][::-1], GAP), (L['lamp_out'][::-1], GAP), (L['bonnet_side'][::-1], GAP),
                    (L['wing_tip'][::-1], FINE), (L['foot'], FINE), (w[::-1], REST), near=0.03)
    return pk.panel(SH, WING_CHART, loop)


def door_f(L, holes=()):
    loop = sk.chain((L['gap_f'][::-1], DOOR), (cut(L['sill'], -0.24, 0.82, 2), DOOR), (L['gap_m'][::-1], DOOR), (cut(L['belt'], -0.28, None, 2)[::-1], REST))
    return pk.panel(SH, DOOR_LONG, loop, holes, creases=[beside(0.785, -0.195, S.STRIP_Y, STRIP_ROWS)])


def door_r(L, holes=()):
    g = L['gap_r']
    k = K.nearest(g, (None, S.STRIP_END, None))
    loop = sk.chain((L['gap_m'], DOOR), (cut(L['sill'], -0.88, -0.21, 2), DOOR), (g[k:][::-1], ARCH), (g[:k + 1][::-1], DOOR), (cut(L['belt'], None, -0.25, 2)[::-1], REST))
    return pk.panel(SH, DOOR_LONG, loop, holes, creases=[beside(-0.230, -0.880, S.STRIP_Y, STRIP_ROWS), flare_rows()])


def skirt(L):
    loop = sk.chain((L['skirt_f'], END), (L['skirt_low'], HEM), (L['skirt_r'][::-1], END), (L['skirt_top'][::-1], DOOR))
    row = lambda line, d, z0, z1, n: SI.seen(np.linspace(z0, z1, n), line(np.linspace(z0, z1, n)) + d, 'x', 1, far=1.3)
    front = lambda z: 0.2900 - (z - 0.800) * 0.61 / 0.79                     # where its front end folds in (`S.SILL_FOLD`)
    creases = [[row(S.SILL_CREST, d, 0.780, -0.874, 90) for d in (0.0055, 0.0016, -0.0016)],
               [row(line, d, -0.290, -0.874, 40) for line, d in ((S.SILL_WEDGE, 0.0016), (S.SILL_WEDGE, -0.0016), (S.SILL_BAND, 0.0016), (S.SILL_BAND, -0.0016))],
               [row(front, d, 0.8060, 0.8900, 26) for d in (-0.0050, -0.0016, 0.0016, 0.0050)]]
    return pk.panel(SI, SILL_CHART, loop, creases=creases, lmin=0.0095)


def quarter(L, holes=()):
    """rear wing, rear pillar, the roof's side and the windscreen pillar in one piece round the side windows"""
    g = L['gap_r']
    g = g[:K.nearest(g, (None, S.STRIP_END, None)) + 1]
    a = cut(L['arch_r'], None, S.STRIP_END, 1)
    a = a[a[:, 2] > -1.2]
    end = np.stack([np.linspace(g[-1, 2], a[-1, 2], 12), np.full(12, S.STRIP_END)], 1)
    boot = L['boot_front']
    boot = np.vstack([boot[K.nearest(boot, (0.560, None, -1.60)):], L['boot_gap'][1:]])
    glass = L['rear_glass']
    side = glass[K.nearest(glass, (0.5250, None, -0.9750)):K.nearest(glass, (0.5600, None, -1.5920)) + 6]
    loop = sk.chain((g, DOOR), (side_line(end, SH, smooth=False), GAP), (L['arch_r'], ARCH), (L['tail_joint'], GAP), (L['tail_out'][::-1], GAP), (L['tail_top'][::-1], GAP), (boot[::-1], GAP), (side[::-1], REST),
                    (L['strip'][::-1], REST), (cut(L['screen'], 0.50), REST), (L['foot'], FINE), (L['window'], REST), near=0.03)
    return pk.panel(SH, SIDE_LONG, loop, holes, creases=[flare_rows()])


def roof(L):
    loop = sk.chain((over(SH, 0.262, -1.085, 160), CUT), (cut(L['rear_glass'], None, None)[:K.nearest(L['rear_glass'], (0.530, None, -0.975)) + 1], REST), (L['strip'][::-1], REST), (L['screen'][:K.nearest(L['screen'], (0.548, None, 0.252)) + 1][::-1], REST))
    return pk.panel(SH, TOP_CHART, loop, h=0.11)


def bonnet(L, holes=()):
    loop = sk.chain((over(LO, float(L['grille_top'][K.nearest(L['grille_top'], (0.0,))][2]), 1.105, 220), CUT), (L['bonnet_rear'], GAP), (L['bonnet_side'], GAP), (L['lamp_top'][::-1], GAP), (L['nose_joint'][::-1], GAP), (L['grille_top'][::-1], BROW))
    zz = np.linspace(1.105, 2.060, 200)
    fold = [top_line(np.stack([S.FOLD_IN(zz) + d, zz], 1), LO, smooth=False) for d in (-0.030, -0.014, -0.006, 0.0, 0.006, 0.014, 0.024)]
    return pk.panel(LO, TOP_CHART, loop, holes, creases=[fold])


def boot(L, holes=()):
    b = L['boot_front']
    a = over(SH, float(b[K.nearest(b, (0.0,))][2]), -2.080, 110)
    m = upright(SH, a[-1][1] - 0.004, 0.6400, -1, 90)
    loop = sk.chain((np.vstack([a, m]), CUT), (cut(L['boot_low'], lo=0.0), GAP), (L['tail_top'], GAP), (np.vstack([b, L['boot_gap'][1:]])[::-1], GAP))
    return pk.panel(SH, BOOT_CHART, loop, holes)


def front_bumper(L):
    y0 = float(L['nose_low'][K.nearest(L['nose_low'], (0.0,))][1])
    arch = side_line([p for p in S.ARCH_LINE_F if p[0] > 1.40], SH)          # downwards
    loop = sk.chain((L['grille'][::-1], GRILLE_RIM), (L['nose_joint'], GAP), (L['lamp_low'][::-1], GAP), (L['wing_joint'], GAP), (arch, ARCH), (L['nose_low'][::-1], HEM),
                    (upright(SH, y0, 0.2900, 1, 16), CUT), (L['mouth'], MOUTH_RIM), (upright(SH, 0.4550, 0.5425, 1), CUT))
    fin = [beside(1.925, 1.700, lambda z: S.FIN_LOW(z) + k * (S.FIN_TOP(z) - S.FIN_LOW(z)) + d, (0.0,), n=50)[0] for k, d in ((0, -0.0075), (0, -0.0040), (0, -0.0010), (0, 0.0025), (0.30, 0.0), (0.60, 0.0), (0.85, 0.0), (1, 0.0040))]
    return pk.panel(SH, sk.Squeezed(NOSE_CHART, 0.8), loop, [fk.loop_of(L['cover'], GAP), fk.loop_of(L['duct'], DUCT_RIM)], creases=[fin], lmin=0.004)


def rear_bumper(L, notch=None):
    """notch: the exhaust's cut-out in the lower edge, on the car's left only: points (x, y) from the rear"""
    low = L['stern_low']
    if notch is not None:
        q = rear_line(notch, SH, smooth=False)
        k = [K.nearest(low, (notch[i][0], notch[i][1])) for i in (0, -1)]
        low = np.vstack([low[:k[0]], q, low[k[1] + 1:]])
    low = low[low[:, 0] > -0.01]
    arch = side_line([p for p in S.ARCH_LINE_R if p[0] < -1.35], SH)[::-1]   # upwards
    loop = sk.chain((L['recess'], RECESS_RIM), (upright(SH, 0.3720, 0.3520, -1, 8), CUT), (low, HEM), (arch, ARCH), (L['tail_joint'], GAP), (L['tail_low'], GAP), (cut(L['boot_low'], lo=0.0)[::-1], GAP),
                    (upright(SH, 0.6400, 0.5520, -1), CUT))
    bear = lambda y, a, b, n=80: sk.level(SH, y, (0.0, -1.45), 180 - a, 180 - b, n)
    rows = [[bear(y, 0, 66) for y in (0.5860, 0.5920, 0.5975, 0.6030, 0.6100)]]
    return pk.panel(SH, STERN_CHART, loop, creases=rows, lmin=0.004)


PARTS = {f.__name__: (lambda f: lambda soup, L: K.skinned(soup, f(L), f.__name__))(f) for f in (wing, door_f, door_r, skirt, quarter, roof, bonnet, boot, front_bumper, rear_bumper)}
