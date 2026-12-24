"""
The Yangwang U9's outer skin: the panels cut out of the sheets of u9_surface.py along the lines traced in the photographs.
Everything is made for the car's left side and mirrored where the car is symmetric.
"""
import numpy as np

import fitkit as fk
import meshkit as mk
import panelkit as pk
import skinkit as K
import surfkit as sk
import u9_surface as S
from panelkit import CUT, raw, unit
from skinkit import ARCH, DOOR, FINE, GAP, HEM, REST

B, HO = S.BASE, S.HOUSE
A, G = S.AT, S.LINE
WALL = pk.Edge(0.0021, 0.0015, 0.050)                                      # the bonnet's side: it stands over the pocket
LAMP = raw(0.0030, 0.0140)                                                 # the paint's edge round a lamp
ROLL = raw(0.0060, 0.0220)                                                 # a free edge, rolled in


def on(P, body=B, w=0.045):
    """a traced line drawn fair and laid on the sheet"""
    return pk.snap(body, mk.fair(P, w), n=6)


def lines():
    L = {}
    L['nose_top'] = on(np.vstack([[0, 0.5620, 2.3790], G['BFE'][1:], A['BFI']]))                               # middle → lamp: the bonnet's front edge
    L['bonnet_side'] = on(S.BSE)                                                                               # front → rear
    c = np.vstack([[0, 0.858, 1.599], G['COW'][1:]])
    L['cowl'] = on(c, w=0.06)                                                                                  # middle → the pillar's foot
    k = K.nearest(L['cowl'], (0.622, None, None))
    L['bonnet_tail'] = on(np.vstack([S.BSE[-1:], G['BSE2'][1:], L['cowl'][k:k + 1]]), w=0.03)                    # the bonnet's side line turns up to the cowl
    L['belt'] = on(G['BLT'], w=0.09)                                                                           # the pillar's foot → rear
    L['door_front'] = on(np.vstack([G['DFR'], A['DFA']]), w=0.06)                                               # belt → arch
    L['door_rear'] = on(np.vstack([A['DRB'], G['DRR'][1:]]), w=0.035)                                           # belt → strip
    f = G['ARF']
    L['arch_f'] = on(f, w=0.08)                                                                                # front foot → over the top → rear foot
    L['arch_r'] = on(G['ARR'], w=0.08)
    L['nose_joint'] = on(np.vstack([A['FBL'], G['FBJ'][1:-1], A['FBA']]), w=0.05)                               # lamp → arch
    L['lamp_top'] = on(np.vstack([A['HLI'], G['HLA'][1:-1], A['HLT']]), w=0.05)                                  # inner tip → outer corner
    L['lamp_side'] = on(np.vstack([G['HLB']]), w=0.035)                                                         # outer corner → down → inner end
    L['blade_up'] = on(np.vstack([A['HLI'], G['BLU'][1:-1], A['BLO']]), w=0.06)
    L['blade_low'] = on(np.vstack([A['BLO'], G['BLD'][1:]]), w=0.045)
    L['mouth'] = on(np.vstack([[0, 0.3970, 2.5480], G['MTH'][1:-1], A['MCR']]), w=0.04)
    L['tip'] = on(np.stack([A['HLI'], 0.5 * (A['HLI'] + A['BFI']), A['BFI']]))
    s = lambda pts: K.side_line(pts, B)
    L['strip_f'] = on(np.vstack([G['STU'][:-1], [0.9680, 0.7440, -1.1500]]), w=0.10)                            # the black strip's upper edge, front → the rear arch
    q = s(S.BLADE)
    L['blade'] = q[~np.isnan(q).any(1)]                                                                        # the door's lower edge, strip → front
    return L


def bonnet(L):
    loop = mk.ring((mk.middle((0, 0.858, 1.599), (0, 0.562, 2.379), S.BONNET, 'y'), CUT), (L['nose_top'], GAP), (L['bonnet_side'], WALL), (L['bonnet_tail'], GAP), (K.cut(L['cowl'], hi=0.64), FINE))
    return pk.panel(S.BONNET, B, loop)


def fender(L):
    side = pk.snap(S.FENDER, L['bonnet_side'], n=9)
    k = K.nearest(L['lamp_side'], A['FBL'])
    loop = mk.ring((side, GAP), (L['bonnet_tail'], GAP), (K.cut(L['cowl'], lo=0.60), FINE), (K.cut(L['belt'], lo=0.80, axis=2), REST), (L['door_front'], DOOR), (K.cut(L['arch_f'], lo=0.50, axis=1), ARCH),
                   (L['nose_joint'], GAP), (L['lamp_side'][:k + 1], LAMP), (L['lamp_top'], LAMP), (L['tip'], GAP))
    return pk.panel(S.FENDER, B, loop)


def nose(L):
    loop = mk.ring((mk.middle((0, 0.562, 2.379), (0, 0.397, 2.548), B, 1), CUT), (L['mouth'], ROLL), (L['blade_low'], LAMP), (L['blade_up'], LAMP), (L['tip'], GAP), (L['nose_top'], GAP))
    return pk.panel(B, B, loop)


def door(L):
    loop = mk.ring((K.cut(L['belt'], hi=0.84, axis=2), REST), (L['door_rear'], DOOR), (K.cut(L['strip_f'], -0.46, -0.26, 2), CUT), (L['blade'], HEM), (K.cut(L['arch_f'], None, 0.56, 1)[-60:], ARCH), (L['door_front'], DOOR))
    return pk.panel(S.DOOR, B, loop)


PARTS = {f.__name__: (lambda f: lambda soup, L: K.skinned(soup, f(L), f.__name__))(f) for f in (bonnet, fender, nose, door)}
