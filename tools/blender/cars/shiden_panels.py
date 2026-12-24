"""
The RX-7's outer skin: the panels cut out of the surface of shiden_surface.py along the lines read off the photos
(panelkit.panel). Everything is made for the car's left side and mirrored where the car is symmetric. Roof, rear pillar, rear
wing, sill and windscreen pillar are one skin: no joint is seen on them. The lines are told in space (`S.LINES`, the shut lines
solved from the photos) and laid on the surface here.
"""
import numpy as np

import fitkit as fk
import panelkit as pk
import shiden_surface as S
import skinkit as K
import surfkit as sk
from panelkit import CUT, raw
from skinkit import ARCH, DOOR, GAP, HEM, REST, cut, over, space_line, upright

SH, LO, NO = S.SHELL, S.LOWER, S.NOSE

# the rims of the openings: their walls go on from the roll (an Edge each: `walls` finds its run by it)
MOUTH_RIM, DUCT_RIM, INSERT_RIM, LAMP_RIM, RECESS_RIM = raw(0.0080), raw(0.0070), raw(0.0030, 0.012, dim=True), raw(0.0030, 0.012, dim=True), raw(0.0060)
SEAL = raw(0.0030)                                                          # the band of the tail lamps: a hairline of black round it
LID = raw(0.0030, 0.0120, dim=True)                                        # round the pop-up lamps


def seen(p, axis, side, far):
    q = np.array(p, float)
    return SH.seen(q[:, 0], q[:, 1], axis, side, far=far)


def middle(body, y0, y1, side):
    """the car's middle on a body seen from ahead or behind, evenly spaced along it"""
    return sk.resample(upright(body, y0, y1, side, 500), 0.004)


def nose_lamp(L):
    """the closed outline of the lamp in the nose"""
    q = L['lamp_low']
    k = K.nearest(q, (0.6000, None, None))
    return fk.closed(sk.chain((L['lamp_top'], GAP), (q[:k + 1], GAP), (q[k:], GAP), near=0.05))


def lines():
    """every line of the left side in space, once"""
    W, L = S.LINES, {}

    def ln(*parts, **k):
        P = np.vstack([np.array(p, float).reshape(-1, 3) for p in parts])
        keep = [0]
        for i in range(1, len(P)):                                          # where two parts meet a point may stand twice
            if np.linalg.norm(P[i] - P[keep[-1]]) > 0.004:
                keep.append(i)
        return space_line(P[keep], SH, **k)

    L['gap_f'] = ln(W['DOFR'])                                              # window's front corner → sill
    L['gap_r'] = ln(W['DORR'])                                              # window's rear corner → down → forwards over the sill
    L['window'] = ln(W['WINT'])                                             # rear corner → over the top → front corner
    L['belt'] = ln(W['WINB'], S.BELT_FRONT)                                 # rear → front corner
    L['foot'] = ln(S.FOOT)                                                  # the window's front corner → the windscreen's lower corner
    L['screen'] = ln(W['WSC'])                                              # head's middle → corner → foot
    L['screen_low'] = ln(W['WSB'])                                          # middle → side: the bonnet's rear edge
    L['bonnet_front'] = ln(W['BGF'])                                        # middle → lamp
    L['bonnet_side'] = ln(S.WING_TIP, W['BGS'][::-1])                       # windscreen → lamp
    L['lid_in'] = ln(W['LID1'])                                             # front inner corner → rear → outer rear corner
    L['lid_out'] = ln(W['LID2'])                                            # outer rear corner → front → inner front corner
    L['wing_joint'] = ln(W['WJ'])                                           # lamp lid → arch
    # the lid's inner front corner is a long soft bend between the two traced lines; the joints that come to the lid end on its outline
    L['lid_out'] = ln(W['LID2'], [(0.4506, 0.6222, 1.7935), (0.4500, 0.6270, 1.7840), (0.4503, 0.6320, 1.7740)], L['lid_in'][:1])
    L['lid_in'] = ln(W['LID1'], L['lid_out'][:1])
    L['bonnet_front'] = ln(W['BGF'], [(0.4500, 0.6250, 1.7875)])
    q = L['lid_out']
    L['wing_joint'] = ln(q[K.nearest(q, L['wing_joint'][0])][None], W['WJ'])
    L['arch_f'], L['arch_r'] = ln(W['ARF']), ln(W['ARR'])                   # rear foot → front foot; front foot → rear foot
    # the bumper's joint runs on into the arch: both panels then begin their arch at that one point
    q = L['arch_f'][L['arch_f'][:, 2] > S.AXLE]
    L['wing_joint'] = ln(L['wing_joint'][:1], W['WJ'], q[K.nearest(q, (None, W['WJ'][-1][1], None))][None])
    L['hatch_front'] = ln(S.HATCH_FRONT)                                    # middle → corner
    L['hatch'] = ln(W['HTCH'], S.HATCH_REAR)                                # corner → the tail band
    L['glass'] = ln(S.GLASS_TOP, W['RGL'], S.GLASS_LOW)                     # top middle → side → lower middle
    L['band_low'] = ln(W['TBL'])                                            # middle → under the lamps → outer corner
    L['band_out'] = ln(W['TBU'])                                            # outer corner → up
    L['band_top'] = ln(W['TBE'])                                            # middle → outer end
    L['tail_joint'] = ln(W['RBJ'])                                          # downwards
    L['sill'] = ln(W['SILB'])                                               # front → rear
    L['wing_foot'] = ln(S.WING_FOOT)                                        # the wing's joint with the sill, downwards
    L['nose_low'] = ln(S.NOSE_LOW)                                          # middle → arch
    L['stern_low'] = ln(S.STERN_LOW)                                        # middle → the joint with the rear wing
    L['heel'] = ln(S.HEEL)                                                  # the rear wing's lower end behind the wheel: joint → arch
    L['mouth'] = K.view_line(sk.rounded(S.MOUTH, S.MOUTH_R, 10), NO, 1)      # lower middle → side → upper middle
    L['lamp_top'] = ln(W['FLA'])                                            # the lamp in the nose: inner corner → over it → outer corner
    L['lamp_low'] = ln(W['FLB'])                                            # outer corner → under it → inner corner
    x, y0, y1 = S.RECESS[1][0], S.RECESS[2][1], S.RECESS[1][1]
    L['recess'] = K.view_line(sk.rounded([(-0.05, y1), (0.0, y1), (x, y1), (S.RECESS[2][0], y0), (0.0, y0), (-0.05, y0)], [0, 0, 0.012, 0.012, 0, 0], 5), SH, -1)      # the plate's recess: upper middle → side → lower middle
    L['duct'] = K.ring(S.DUCT, SH, 'z', 1, r=S.DUCT_R, step=0.003)
    L['insert'] = K.ring(S.INSERT, SH, 'x', 1, r=0.018, step=0.003)
    return L


WING_CHART = sk.Globe((0.0, 0.50, 1.10), 1, 0.85)
SIDE_CHART = sk.Around(0.0, 0.62, 0.80)
DOOR_LONG, SIDE_LONG = sk.Squeezed(SIDE_CHART, 0.30), sk.Squeezed(SIDE_CHART, 0.45)
TOP_CHART = sk.Flat('y')
HATCH_CHART = sk.Across(0.55, -1.50, 0.60)
NOSE_CHART = sk.Globe((0.0, 0.40, 1.24), 1, 0.85)
STERN_CHART = sk.Globe((0.0, 0.50, -1.40), -1, 0.80)


def wing(L):
    joint = L['wing_joint']
    lid = L['lid_out'][:K.nearest(L['lid_out'], joint[0]) + 1]
    loop = sk.chain((L['gap_f'][::-1], DOOR), (L['foot'], REST), (L['bonnet_side'], GAP), (lid, LID), (joint, GAP), (L['arch_f'][:K.nearest(L['arch_f'], joint[-1]) + 1][::-1], ARCH), (cut(L['sill'], 0.45, None, 2), HEM), (L['wing_foot'][::-1], GAP), near=0.05)
    return pk.panel(SH, WING_CHART, loop, [fk.loop_of(L['insert'], INSERT_RIM)])


def door(L):
    loop = sk.chain((L['gap_f'], DOOR), (L['gap_r'][::-1], DOOR), (L['belt'], REST), near=0.04)
    return pk.panel(SH, DOOR_LONG, loop)


def quarter(L, holes=()):
    """roof, pillars, rear wing and sill round the door's opening"""
    f, h = L['hatch_front'], L['screen']
    loop = sk.chain((over(SH, float(h[K.nearest(h, (0.0,))][2]), float(f[0][2]), 120), CUT), (f, GAP), (L['hatch'], GAP), (L['band_out'][::-1], SEAL), (L['tail_joint'], GAP), (L['heel'], HEM), (L['arch_r'][::-1], ARCH),
                    (L['sill'][::-1], HEM), (L['wing_foot'][::-1], GAP), (L['gap_r'][::-1], DOOR), (L['window'], REST), (L['foot'], REST), (h[::-1], REST), near=0.05)
    return pk.panel(SH, SIDE_LONG, loop, holes)


def bonnet(L):
    b, r = L['bonnet_front'], L['screen_low']
    loop = sk.chain((over(LO, float(b[K.nearest(b, (0.0,))][2]), float(r[K.nearest(r, (0.0,))][2]), 200), CUT), (cut(r, lo=0.0), GAP), (L['bonnet_side'], GAP), (L['lid_in'][::-1], LID), (cut(b, lo=0.0)[::-1], GAP), near=0.05)
    return pk.panel(LO, TOP_CHART, loop)


def lid(L):
    """the cover of a pop-up lamp: it folds with the lamp"""
    q = L['lid_out']
    k = K.nearest(q, (0.7000, None, 1.7300))
    loop = sk.chain((L['lid_in'], LID), (q[:k + 1], LID), (q[k:], LID), near=0.05)
    return pk.panel(LO, TOP_CHART, loop)


def hatch(L):
    """the painted frame round the rear window and the tail's top"""
    f, g, t = L['hatch_front'], L['glass'], L['band_top']
    k = K.nearest(g, (0.45, None, -1.70))
    loop = sk.chain((over(SH, float(f[0][2]), float(g[0][2]), 12), CUT), (g, REST), (over(SH, float(g[-1][2]), float(t[0][2]), 60), CUT), (t, SEAL), (L['hatch'][::-1], GAP), (f[::-1], GAP), near=0.04)
    return pk.panel(SH, HATCH_CHART, loop)


def front_bumper(L):
    m, b = L['mouth'], L['bonnet_front']
    joint = L['wing_joint']
    lid = L['lid_out'][K.nearest(L['lid_out'], joint[0]):]
    arch = L['arch_f'][K.nearest(L['arch_f'], joint[-1]):]
    loop = sk.chain((cut(b, lo=0.0), GAP), (lid[::-1], LID), (joint, GAP), (arch, ARCH), (L['nose_low'][::-1], HEM), (middle(NO, float(L['nose_low'][0][1]), float(m[0][1]), 1), CUT), (m, MOUTH_RIM), (middle(NO, float(m[-1][1]), float(b[0][1]), 1), CUT), near=0.05)
    return pk.panel(NO, sk.Squeezed(NOSE_CHART, 0.8), loop, [fk.loop_of(L['duct'], DUCT_RIM), fk.loop_of(nose_lamp(L), LAMP_RIM)], lmin=0.004)


def rear_bumper(L):
    t, low, r = L['band_low'], L['stern_low'], L['recess']
    loop = sk.chain((middle(SH, float(t[0][1]), float(r[0][1]), -1), CUT), (r, RECESS_RIM), (middle(SH, float(r[-1][1]), float(low[0][1]), -1), CUT), (low, HEM), (L['tail_joint'][::-1], GAP), (t[::-1], SEAL), near=0.05)
    return pk.panel(SH, STERN_CHART, loop, lmin=0.004)


PARTS = {f.__name__: (lambda f: lambda soup, L: K.skinned(soup, f(L), f.__name__))(f) for f in (wing, door, quarter, bonnet, lid, hatch, front_bumper, rear_bumper)}
