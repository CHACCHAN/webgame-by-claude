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

seamed = pk.beside

B, HO, D = S.BASE, S.HOUSE, S.DECK
A, G = S.AT, S.LINE
WALL = raw(0.0040, 0.0550, 0.0016, to=(0.0, -1.0, 0.0))                     # the bonnet's side where it stands over the hollow
LAMP = raw(0.0030, 0.0140)                                                 # the paint's edge round a lamp
ROLL = raw(0.0060, 0.0220)                                                 # a free edge, rolled in
EDGE = raw(0.0016, 0.0060, flat=True)                                      # a crease between two surfaces


def on(P, body=B, w=0.045):
    """a traced line drawn fair and laid on the sheet"""
    return pk.snap(body, mk.fair(P, w), n=6)


def middle(a, b, body, side):
    """the plane of symmetry from one line's end to another's"""
    q = mk.middle(a, b, body, side)
    q[0], q[-1] = a, b
    return q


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
    L['lamp_side'] = on(np.vstack([G['HLB']]), w=0.035)                                                         # outer corner → down → the lower arm's lower corner
    L['lamp_end'] = on(np.stack([L['lamp_side'][-1], 0.5 * (L['lamp_side'][-1] + A['HLB']), A['HLB']]))         # … → its inner tip
    L['blade_up'] = on(np.vstack([A['HLI'], G['BLU'][1:-1], A['BLO']]), w=0.06)
    b = on(np.vstack([A['BLO'], G['BLD'][1:-1], A['MCR']]), w=0.045)
    k = K.nearest(b, A['HLB'])
    L['blade_low'], L['mouth_joint'] = b[:k + 1], b[k:]                                                         # outer end → the lower arm's inner tip → the mouth's corner
    L['mouth'] = on(np.vstack([[0, 0.3970, 2.5480], G['MTH'][1:-1], A['MCR']]), w=0.04)
    L['tip'] = on(np.stack([A['HLI'], 0.5 * (A['HLI'] + A['BFI']), A['BFI']]))
    c = on(np.vstack([A['MCR'], [0.5006, 0.2930, 2.3824], [0.5611, 0.2481, 2.3022]]), w=0.022)
    L['chin'] = np.vstack([c, on(np.array([c[-1], [0.6255, 0.2493, 2.2475], [0.6867, 0.2558, 2.2350], [0.7264, 0.2620, 2.2271], [0.7525, 0.2677, 2.2196]]), w=0.03)[1:]])     # mouth's corner → under the lamp → the corner intake
    L['intake_in'] = on(np.stack([L['chin'][-1], [0.7550, 0.2964, 2.2155], [0.7640, 0.3240, 2.2060]]), w=0.02)
    L['intake_top'] = on(np.vstack([L['intake_in'][-1:], G['INC'][1:]]), w=0.03)                                # inner → outer corner
    s = lambda pts, **k: K.side_line(pts, B, **k)
    L['intake_out'] = s([(2.0780, 0.3420), (2.0560, 0.3400), (2.0270, 0.3300), (1.9750, 0.2960), (1.9290, 0.2640)])      # … → down to the splitter
    L['foot_f'] = s([(1.9290, 0.2640), (1.8970, 0.2710), (1.8290, 0.2820)])                                      # along the splitter → arch
    L['strip_f'] = on(np.vstack([G['STU'][:-1], [0.9680, 0.7440, -1.1500]]), w=0.10)                            # the black strip's upper edge, front → the rear arch
    q = s(S.BLADE)
    L['blade'] = q[~np.isnan(q).any(1)]                                                                        # the door's lower edge, strip → front
    # ---- the rear
    L['quarter_front'] = on(G['NTR'], w=0.03)                                                                  # strip → foot
    L['quarter_low'] = s([(-0.8490, 0.3140), (-0.9000, 0.3240), (-0.9700, 0.3330), (-1.0480, 0.3380)])           # … → the arch
    L['strip_r'] = on(np.vstack([G['STQ'], A['SQT']]), w=0.05)                                                  # arch → lamp
    L['tail_end'] = on(G['TLO'], w=0.03)                                                                       # the deck's corner → the strip
    d = on(np.vstack([G['DKE'][:-1], [[0.0, 0.9660, -2.3350]]]), D, w=0.08)
    d[-1, 0] = 0.0
    k = K.nearest(d, (0.6650, None, None))
    L['deck_edge_q'], L['deck_edge'] = d[:k + 1], d[k:]                                                         # outer corner → the split → middle
    L['deck_side'] = on(np.vstack([d[k:k + 1], G['HTC'][1:]]), D, w=0.02)                                       # trailing edge → the engine cover's corner
    e = on(np.vstack([G['ENG'][:-1], [[0.0, 0.9780, -2.0860]]]), w=0.05)
    i, k = K.nearest(e, (0.5650, None, -1.7450)), K.nearest(e, (0.5410, None, -1.8500))
    f = pk.snap(D, e[i:], n=6)
    f[-1, 0] = 0.0
    L['engine_q'], L['engine_c'], L['engine_r'] = e[:i + 1], f[:k - i + 1], f[k - i:]                            # the buttress' foot → where the deck's sheet begins → the split → middle
    c = sk.resample(S.DECK_CUT, 0.006)
    L['deck_cut'] = B.seen(c[:, 0], c[:, 1], 'y', 1, far=1.6)                                                   # across the haunch: outer end → the engine cover
    L['deck_under'] = B.seen(c[:, 0], c[:, 1] - 0.010, 'y', 1, far=1.6)
    # the shoulder's inner edge, hidden under the window, the buttress' plate and the engine cover's frame: the belt's end → the deck
    c = mk.fair(np.array([(A['DRB'][0], A['DRB'][2]), (0.7160, -0.5500), (0.7050, -0.7500), (0.6900, -0.9000), (0.6550, -1.0400), (0.6100, -1.1500), (0.5760, -1.2800), (0.5700, -1.4000), (0.5850, -1.5500), (0.6070, -1.6340)]), 0.05)
    L['shoulder'] = np.vstack([B.seen(c[:-1, 0], c[:-1, 1], 'y', 1, far=1.6), L['engine_q'][:1]])
    L['flap'] = pk.snap(B, mk.fair(G['FLP'], 0.03, closed=True), n=6)
    L['stern_low'] = on(G['WDL'], w=0.05)                                                                      # arch → inner end
    L['stern_end'] = on(np.stack([L['stern_low'][-1], 0.5 * (A['WIL'] + A['WIU']), A['WIU']]))
    r = lambda pts, **k: K.rear_line(pts, B, **k)
    L['stern_top'] = on(np.vstack([A['SQT'], r([(0.9000, 0.7880), (0.8700, 0.7660), (0.8100, 0.7490)]), G['WDU'][:-1], A['WIU']]), w=0.03)       # the strip's end → under the lamp → inner end
    L['stern_crease'] = on(np.vstack([[0.9200, 0.7700, -1.9630], [0.9170, 0.7200, -1.9930], G['WDC'][:-1], A['WIU']]), w=0.03)
    # ---- the hollow behind the black blade, the blade, the sill
    L['fin_front'] = on(s(S.FIN_FRONT), w=0.02)                                                                # strip → lower corner
    L['fin_low'] = on(s(S.FIN_LOW), w=0.05)                                                                    # … → the quarter's foot
    L['shut'] = on(s(S.SHUT), w=0.035)                                                                         # the door's rear line goes on over the blade, then along the sill
    z = np.linspace(-0.5540, 1.0850, 200)
    L['sill_low'] = s(np.stack([z, np.interp(z, [-0.554, 0.40, 0.88, 1.085], [0.1640, 0.1590, 0.1510, 0.1450])], 1), smooth=False)      # rear → front
    L['sill_front'] = s([(1.0850, 0.1450), (1.0870, 0.1800), (1.0850, 0.2110)], smooth=False)
    L['plate'] = s([(-0.5542, 0.1733), (-0.6202, 0.1872), (-0.6729, 0.2076), (-0.7386, 0.2480), (-0.8043, 0.2884), (-0.8700, 0.3209), (-0.9624, 0.3282), (-1.0417, 0.3302)], smooth=False)
    return L


def bonnet_edge(L):
    """the bonnet's side in three runs, front → rear: a shut line, the lip over the hollow, a shut line"""
    q = L['bonnet_side']
    i, j = K.nearest(q, (None, None, 2.176)), K.nearest(q, (None, None, 1.735))
    return q[:i + 1], q[i:j + 1], q[j:]


def bonnet(L):
    a, m, b = bonnet_edge(L)
    loop = mk.ring((middle(L['cowl'][0], L['nose_top'][0], S.BONNET, 'y'), CUT), (L['nose_top'], GAP), (a, GAP), (m, WALL), (b, GAP), (L['bonnet_tail'], GAP), (K.cut(L['cowl'], hi=0.64), FINE))
    z = np.linspace(2.36, 1.63, 90)
    rows = [S.BONNET.seen(S.step_x(z) + d, z, 'y', 1, far=1.6) for d in (-0.045, -0.022, 0.0, 0.050)]
    v = np.linspace(2.270, 1.690, 110)
    lip = [S.BONNET.seen(S.edge_x(v) - d, v, 'y', 1, far=1.6) for d in (0.0160, 0.0070)]
    return pk.panel(S.BONNET, B, loop, creases=[rows, lip])


def fender(L):
    side = L['bonnet_side']
    side = S.FENDER.seen(side[:, 0], side[:, 2], 'y', 1, far=1.6)            # (straight under the bonnet's edge)
    k = K.nearest(L['lamp_side'], A['FBL'])
    loop = mk.ring((side, GAP), (L['bonnet_tail'], GAP), (K.cut(L['cowl'], lo=0.60, hi=0.8100), FINE), (K.cut(L['belt'], lo=0.80, axis=2), REST), (L['door_front'], DOOR), (K.cut(L['arch_f'], lo=0.50, axis=1), ARCH),
                   (L['nose_joint'], GAP), (L['lamp_side'][:k + 1], LAMP), (L['lamp_top'], LAMP), (L['tip'], GAP))
    z = np.linspace(2.190, 1.700, 90)
    a, b = S.edge_x(z), S.crest_x(z)
    rows = [S.FENDER.seen(b - (b - a) * t, z, 'y', 1, far=1.6) for t in (-0.12, 0.0, 0.10, 0.24, 0.42, 0.62)]
    return pk.panel(S.FENDER, B, loop, creases=[rows])


def nose(L):
    loop = mk.ring((middle(L['nose_top'][0], L['mouth'][0], B, 1), CUT), (L['mouth'], ROLL), (L['mouth_joint'], GAP), (L['blade_low'], LAMP), (L['blade_up'], LAMP), (L['tip'], GAP), (L['nose_top'], GAP))
    return pk.panel(B, B, loop)


def door(L):
    loop = mk.ring((K.cut(L['belt'], hi=0.84, axis=2), REST), (L['door_rear'], DOOR), (K.cut(L['strip_f'], -0.46, -0.26, 2), CUT), (L['blade'], HEM), (K.cut(L['arch_f'], None, 0.56, 1)[-60:], ARCH), (L['door_front'], DOOR))
    y = np.linspace(0.6120, 0.3560, 60)
    crease = 0.712 + 0.458 * (0.492 - y)
    foot = crease - S.where(lambda q: q * 1.45, lambda q: S.floor_of(y, crease - q), 0 * y, 0 * y + 0.06)
    z = np.linspace(0.7450, -0.1200, 110)
    low = S.where(lambda v: S.ledge_of(v, z), lambda v: S.floor_of(v, z), S.blade_y(z) + 0.020, 0 * z + 0.620)
    line = lambda z, y: K.side_line(np.stack([z, y], 1), B, smooth=False)
    k = S.floor_of(low, z) > 0.0030
    rim = S.where(lambda v: S.ledge_of(v, z), lambda v: 0 * v, S.blade_y(z) + 0.010, S.blade_y(z) + 0.120)      # where the ledge begins, under the light the sharpest edge of all
    m = (S.floor_of(rim, z) > 0.0040) & (z < 0.712 + 0.458 * (0.492 - rim) - 0.004)
    return pk.panel(S.DOOR, B, loop, creases=[[line(crease, y)], [line(foot - 0.002, y)], [line(z[k], low[k])], [line(z[m], rim[m] - 0.0006)]])


def corner(L):
    """under the lamp, round the corner intake, back to the wheel"""
    k = K.nearest(L['lamp_side'], A['FBL'])
    loop = mk.ring((L['lamp_side'][k:], LAMP), (L['lamp_end'], LAMP), (L['mouth_joint'], GAP), (L['chin'], ROLL), (L['intake_in'], ROLL), (L['intake_top'], ROLL), (L['intake_out'], ROLL), (L['foot_f'], HEM),
                   (np.vstack([L['foot_f'][-1:], K.cut(L['arch_f'], lo=1.60, axis=2)]), ARCH), (L['nose_joint'], GAP))
    return pk.panel(B, B, loop)


def quarter(L):
    """the shoulder and the haunch, from the door to the lamps"""
    top = int(np.argmax(L['arch_r'][:, 1]))
    front, rear = L['arch_r'][:top + 1], K.cut(L['arch_r'][top:], lo=0.70, axis=1)
    loop = mk.ring((L['door_rear'], DOOR), (K.cut(L['strip_f'], -0.560, -0.434, 2), CUT), (L['quarter_front'], ROLL), (L['quarter_low'], HEM), (np.vstack([front, rear]), ARCH), (L['strip_r'], REST), (L['tail_end'], ROLL),
                   (L['deck_under'], CUT), (L['engine_q'], ROLL), (L['shoulder'], ROLL))
    return pk.panel(B, B, loop, [[(L['flap'], K.FLUSH)]])


def haunch(L):
    """the quarter's rear end on the deck's sheet: it lies on the last centimetre of `quarter`"""
    loop = mk.ring((L['deck_cut'], CUT), (L['engine_c'], ROLL), (L['deck_side'], GAP), (L['deck_edge_q'], ROLL))
    return pk.panel(D, D, loop)


def flap(L):
    return pk.panel(B, B, [(L['flap'], GAP)])


def stern(L):
    """behind the rear wheel, down from the lamps, up to a crisp crease"""
    top = int(np.argmax(L['arch_r'][:, 1]))
    loop = mk.ring((L['strip_r'], REST), (np.vstack([K.cut(L['arch_r'][top:], hi=0.80, axis=1), A['PLA']]), ARCH), (L['stern_low'], HEM), (L['stern_end'], HEM), (L['stern_crease'], EDGE))
    return pk.panel(B, B, loop)


def wedge(L):
    """the field between that crease and the lamps: a little hollow, its upper edge turned in"""
    n = 90
    even = lambda q: sk.resample(q, sk.poly_length(q) / (n - 0.5))[:n]
    a, b = even(L['stern_crease']), even(L['stern_top'])
    a = a - B.normal(a) * 0.0012
    a[-1] = b[-1] = 0.5 * (a[-1] + b[-1])
    nb = B.normal(b)
    w = np.linalg.norm(b - a, axis=1)[:, None]
    rows = [a + (b - a) * t - nb * 4 * t * (1 - t) * np.minimum(0.10 * w, 0.0140) for t in np.linspace(0, 1, 9)]
    rows += [b - nb * 0.0060 + [0, -0.0010, 0], b - nb * 0.0300 + [0, -0.0040, 0]]
    return fk.facing(pk.loft(np.array(rows), False, deg=60), (0.3, 0.2, -1.0))


def deck(L):
    loop = mk.ring((middle(L['engine_r'][-1], L['deck_edge'][-1], D, 'y'), CUT), (L['deck_edge'], ROLL), (L['deck_side'], GAP), (L['engine_r'], ROLL))
    return pk.panel(D, D, loop)


def fin(L):
    """the hollow behind the black blade: a face that leans in and goes under the quarter's edge, a ledge under it"""
    y = np.linspace(0.7000, 0.2935, 90)
    back = pk.snap(S.FIN, K.side_line(np.stack([S.quarter_z(y) - 0.050, y], 1), B, smooth=False), n=14)
    front, low = (pk.snap(S.FIN, L[k], n=8) for k in ('fin_front', 'fin_low'))
    top = pk.snap(S.FIN, K.cut(L['strip_f'], -0.620, -0.418, 2) - [0, 0.006, 0], n=14)
    loop = mk.ring((front, ROLL), (low, ROLL), (back, CUT), (top, CUT))
    z = np.linspace(-0.2500, -0.8600, 70)
    v = S.where(lambda v: S.sole_of(v, z), lambda v: S.face_of(v, z), S.fin_y(z), 0 * z + 0.60)
    crease = pk.snap(S.FIN, K.side_line(np.stack([z, v], 1), B, smooth=False), n=14)
    return pk.panel(S.FIN, B, loop, creases=[[crease]])


def flank(L):
    """the black parts under and behind the door: the blade with the front of the sill (it opens with the door), the sill behind the door's line"""
    line = K.cut(L['shut'], -0.4140, 1.0700, 2)
    front = pk.snap(S.SILL, fk_shift(L['blade'], 0.0030), n=6)
    bottom, end = pk.snap(S.SILL, L['sill_low'], n=6), pk.snap(S.SILL, L['sill_front'], n=6)
    line = pk.snap(S.SILL, line, n=6)
    coarse = dict(h=0.10, tol=0.0008, bend=3.5, turn=24)
    a = pk.panel(S.SILL, B, mk.ring((K.cut(L['strip_f'], -0.424, -0.280, 2), CUT), (front, HEM), (end, HEM), (line, DOOR)), **coarse)
    fin = np.vstack([L['fin_front'], L['fin_low'][1:]])
    foot = np.vstack([L['fin_low'][-1:], K.side_line([(-0.8400, 0.2930), (-0.8800, 0.3000), (-0.9000, 0.1700)], B, smooth=False)])
    low = pk.snap(S.SILL, K.side_line(np.stack([np.linspace(-0.9000, -0.5540, 40), np.linspace(0.1700, 0.1640, 40)], 1), B, smooth=False), n=6)
    b = pk.panel(S.SILL, B, mk.ring((line, DOOR), (fin, HEM), (foot, CUT), (np.vstack([low, bottom[1:]]), HEM)), **coarse)
    return a, b


def fk_shift(P, d):
    """a line of the flank moved to its rear / lower side by d"""
    t = unit(np.gradient(P, axis=0))
    n = unit(np.cross(t, B.normal(P)))
    s = np.where(n[:, 2:] - n[:, 1:2] * -1 > 0, -1.0, 1.0)
    return P + n * s * d


def skin_of(f):
    return lambda soup, L: K.skinned(soup, f(L), f.__name__)


PARTS = {f.__name__: skin_of(f) for f in (bonnet, fender, nose, door, corner, quarter, haunch, flap, stern, deck, fin)}
PARTS['wedge'] = lambda soup, L: K.put(soup, 'paint', wedge(L), 'stern')
