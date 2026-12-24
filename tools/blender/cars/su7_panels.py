"""
The Xiaomi SU7 Max's outer skin: the panels cut out of the sheet of su7_surface.py along the lines traced in the photographs.
Everything is made for the car's left side and mirrored where the car is symmetric.
"""
import numpy as np

import fitkit as fk
import meshkit as mk
import panelkit as pk
import skinkit as K
import surfkit as sk
import su7_surface as S
from panelkit import CUT, raw, unit
from skinkit import ARCH, DOOR, FINE, GAP, HEM, REST

seamed = pk.beside

B = S.BASE
A, G, Q = S.AT, S.LINE, S.PLACE
LAMP = raw(0.0030, 0.0140)                                                 # the paint's edge round a lamp
ROLL = raw(0.0060, 0.0220)                                                 # a free edge, rolled in
LIP = raw(0.0080, 0.0200)                                                  # the tail's sharp edge


def on(P, body=B, w=0.045):
    """a traced line drawn fair and laid on the sheet"""
    return pk.snap(body, mk.fair(P, w), n=6)


def middle(a, b, body, side):
    """the plane of symmetry from one line's end to another's"""
    q = mk.middle(a, b, body, side)
    q[0], q[-1] = a, b
    return q


def at_middle(q):
    """a line whose first place lies in the car's middle"""
    q[0, 0] = 0.0
    return q


def parted(loop, *places):
    """a closed line cut at the places nearest to those given: the runs from each to the next"""
    k = [int(np.argmin(((loop - p) ** 2).sum(1))) for p in places]
    out = []
    for i, a in enumerate(k):
        b = k[(i + 1) % len(k)]
        out.append(loop[a:b + 1] if b > a else np.vstack([loop[a:], loop[:b + 1]]))
    return out


def lines():
    L = {}
    hood, turn = Q['hood'][::-1], Q['hood_corner']
    L['hood'] = at_middle(on(np.vstack([[0, 0.6980, 2.3445], hood[1:-2], turn[0:3], turn[3:4]]), w=0.05))         # the bonnet's edge: middle ahead → past the lamp → along the wing → its corner by the pillar
    w = G['WSB']
    w = w[(w[:, 0] > 0.10) & (w[:, 0] < 0.66)]
    L['cowl'] = at_middle(on(np.vstack([[0, 0.9770, 1.2130], w + [0, 0, 0.0080], turn[5], turn[4]]), w=0.05))      # … its rear edge: middle → that corner
    L['foot'] = on(np.stack([turn[3], 0.5 * (turn[4] + A['WSF']) + [0.008, 0, 0], A['WSF'] + [0.004, 0, -0.012], Q['dff_top'][0]]), w=0.03)      # … on along the pillar's foot → the door
    f = G['DFF']
    L['door_f'] = on(np.vstack([Q['dff_top'], f[f[:, 1] < 0.70]]), w=0.05)                                       # belt → sill
    L['door_m'] = on(G['DFR'], w=0.06)
    r = G['DRR']
    L['door_r'] = on(np.vstack([Q['drr_top'], r[r[:, 1] < 0.78]]), w=0.035)                                     # belt → arch
    L['sill'] = on(G['SIL'], w=0.10)                                                                           # front → rear
    L['arch_f'], L['arch_r'] = on(G['ARF'], w=0.08), on(G['ARR'], w=0.08)                                        # front foot → over the top → rear foot
    # ---- the side windows' opening: one closed line from the front tip along the belt, round the rear corner, back along the top
    tip = np.array([0.8390, 0.9515, 0.8720])
    e = Q['win_rear']
    b = G['DLB']
    low = np.vstack([tip, b[(b[:, 2] < 0.80) & (b[:, 2] > -1.02)], e[2:9]])
    t = G['DLT']
    top = np.vstack([e[9:14], t[(t[:, 2] > -1.03) & (t[:, 2] < 0.79)][::-1], tip])
    L['belt'], L['win_top'] = on(low, w=0.05), on(np.vstack([low[-1:], top]), w=0.05)                             # tip → rear corner; … → tip
    # ---- the rail's inner edge beside windscreen, roof and rear window, then their lower edge
    q, r = Q['rear_side'][::-1], G['RLI']
    L['rail'] = on(np.vstack([A['WSF'], r[2:-3], q[q[:, 2] < -0.62], G['BSI'][:1]]), w=0.08)                       # pillar's foot → the glass' lower corner
    z = lambda q: q[q[:, 0] > 0.04]
    L['glass_low'] = at_middle(on(np.vstack([[0, 1.0740, -2.0880], z(G['RGB'])]), w=0.05))                        # middle → that corner
    L['screen_top'] = at_middle(on(np.vstack([[0, 1.3640, 0.3450], G['WSH'][::-1]]), w=0.06))
    L['roof_end'] = at_middle(on(np.vstack([[0, 1.3500, -1.3800], z(G['RGT'])]), w=0.06))
    # ---- the tail
    L['boot_side'] = on(np.vstack([G['BSI'][:-1], A['BSC']]), w=0.035)                                           # the glass' corner → the tail's upper corner
    L['flap'] = at_middle(on(np.vstack([[0, 1.0430, -2.1880], G['SPT']]), w=0.05))                               # the wing's front edge
    L['lip'] = at_middle(on(np.vstack([[0, 0.9880, -2.4050], z(G['DKE'])[:-1], A['BSC']]), w=0.05))                # the tail's edge: middle → corner
    L['under'] = at_middle(on(np.vstack([[0, 0.9780, -2.4050], z(G['SPU'])]), w=0.05))
    s = G['TLS']
    split = np.interp(0.0, [0, 1], [0, 1]) + s
    L['split'] = on(split, w=0.05)                                                                             # the lamps' joint, up → down
    u, v = G['TLU'][::-1], G['TLV'][::-1]
    L['lamp_up'] = at_middle(on(np.vstack([[0, 0.8405, -2.4470], z(v), u[1:-1], A['TLP']]), w=0.022))              # middle → outer tip
    L['lamp_low'] = at_middle(on(np.vstack([[0, 0.7780, -2.4740], G['TLD'][::-1][:-1], A['TLP']]), w=0.05))
    L['boot_low'] = at_middle(on(np.vstack([[0, 0.6590, -2.4920], G['BOT'][::-1]]), w=0.035))                     # middle → up to the lamp
    L['haunch'] = on(np.vstack([A['TLP'], G['QBJ'][1:]]), w=0.05)                                                # the lamp's tip → the arch
    c = 0.5 * (G['VAL'][-1] + G['LPR'][0])
    v = G['VAL']
    L['valance'] = at_middle(on(np.vstack([[0, 0.5640, -2.4700], [0.25, 0.5640, -2.4690], v[v[:, 1] > 0.34], c]), w=0.05))         # the paint's lower edge: middle → the corner before the wheel
    L['valance_side'] = on(np.vstack([c, G['LPR'][2:]]), w=0.05)                                                 # … → the arch
    L['vent_r'] = pk.snap(B, mk.fair(np.vstack([G['VNO'], G['VNI'][::-1]]), 0.012, closed=True), n=6)
    # ---- the front
    L['lamp'] = pk.snap(B, mk.fair(np.vstack([G['HLU'], G['HLO'], G['HLD'][:-1]]), 0.014, closed=True), n=6)       # closed: inner tip → over the top → outer corner → back below
    L['bridge'] = on(np.vstack([L['hood'][K.nearest(L['hood'], G['BFU'][0])], G['BFU'][1:]]), w=0.04)            # bonnet → lamp
    L['cheek'] = on(G['BFJ'], w=0.04)                                                                          # lamp → arch
    L['intake'] = pk.snap(B, mk.fair(np.vstack([G['CUT'], G['CUO'], G['CUN'][::-1]]), 0.012, closed=True), n=6)
    L['mouth'] = at_middle(on(np.vstack([[0, 0.4430, 2.4600], [0.20, 0.4430, 2.4530], [0.40, 0.4420, 2.4250], G['ITU'][:-1], A['INC']]), w=0.03))       # the black band's upper edge: middle → its lower corner
    p = G['LPT']
    L['chin'] = on(np.vstack([A['INC'], p[p[:, 0] > 0.735]]), w=0.05)                                           # … → the arch
    L['vent'] = pk.snap(B, mk.fair(sk.rounded(0.5 * (Q['vent'] + Q['vent']), 0.010, 4), 0.008, closed=True), n=6)
    L['handle_f'], L['handle_r'] = (pk.snap(B, mk.fair(Q[k], 0.010, closed=True), n=6) for k in ('handle_f', 'handle_r'))
    L['port'] = pk.snap(B, mk.fair(Q['port'], 0.016, closed=True), n=6)
    return L


def lamp_parts(L):
    """the lamp's outline: the bumper's share (from the wheel's side round below and up to the bonnet's joint) and the wing's"""
    a, b = L['cheek'][0], L['bridge'][-1]
    return parted(L['lamp'], a, b)


def hood_parts(L):
    i = K.nearest(L['hood'], L['bridge'][0])
    return L['hood'][:i + 1], L['hood'][i:]


def arch_parts(L):
    """(front arch: foot → the cheek's end, … → rear foot; rear arch: front foot → the haunch's end, … → rear foot)"""
    i, j = K.nearest(L['arch_f'], L['cheek'][-1]), K.nearest(L['arch_r'], L['haunch'][-1])
    return L['arch_f'][:i + 1], L['arch_f'][i:], L['arch_r'][:j + 1], L['arch_r'][j:]


def bonnet(L):
    loop = mk.ring((middle(L['cowl'][0], L['hood'][0], B, 'y'), CUT), (L['hood'], GAP), (L['cowl'], FINE))
    return pk.panel(B, B, loop)


def nose(L):
    front, _, _, _ = arch_parts(L)
    lamp, _ = lamp_parts(L)
    loop = mk.ring((middle(L['hood'][0], L['mouth'][0], B, 1), CUT), (L['mouth'], ROLL), (L['chin'], HEM), (front, ARCH), (L['cheek'], GAP), (lamp, LAMP), (L['bridge'], GAP), (hood_parts(L)[0], GAP))
    return pk.panel(B, B, loop, [[(L['intake'], ROLL)]])


def fender(L):
    _, rear, _, _ = arch_parts(L)
    _, lamp = lamp_parts(L)
    k = K.nearest(L['sill'], L['door_f'][-1])
    loop = mk.ring((hood_parts(L)[1], GAP), (L['foot'], FINE), (L['door_f'], DOOR), (L['sill'][:k + 1], HEM), (rear, ARCH), (L['cheek'], GAP), (lamp, LAMP), (L['bridge'], GAP))
    return pk.panel(B, B, loop, [[(L['vent'], ROLL)]])


def door_front(L):
    i, j = K.nearest(L['belt'], L['door_m'][0]), K.nearest(L['belt'], L['door_f'][0])
    a, b = K.nearest(L['sill'], L['door_f'][-1]), K.nearest(L['sill'], L['door_m'][-1])
    loop = mk.ring((L['belt'][j:i + 1], REST), (L['door_m'], DOOR), (L['sill'][a:b + 1], HEM), (L['door_f'], DOOR))
    return pk.panel(B, B, loop, [[(L['handle_f'], K.FLUSH)]])


def door_rear(L):
    _, _, front, _ = arch_parts(L)
    i, j = K.nearest(L['belt'], L['door_m'][0]), K.nearest(L['belt'], L['door_r'][0])
    a = K.nearest(L['sill'], L['door_m'][-1])
    k = K.nearest(front, L['door_r'][-1])
    loop = mk.ring((L['belt'][i:j + 1], REST), (L['door_r'], DOOR), (front[:k + 1], ARCH), (L['sill'][a:], HEM), (L['door_m'], DOOR))
    return pk.panel(B, B, loop, [[(L['handle_r'], K.FLUSH)]])


def side(L, port=True):
    """pillar, roof rail and rear wing, in one piece from the windscreen's foot to the tail lamp"""
    _, _, front, _ = arch_parts(L)
    k = K.nearest(front, L['door_r'][-1])
    j = K.nearest(L['belt'], L['door_r'][0])
    i = K.nearest(L['lamp_up'], L['split'][0])
    f = K.nearest(L['foot'], A['WSF'])
    end = on(np.stack([L['boot_side'][-1], 0.5 * (L['boot_side'][-1] + L['lamp_up'][i]), L['lamp_up'][i]]))
    loop = mk.ring((L['rail'], REST), (L['boot_side'], GAP), (end, GAP), (L['lamp_up'][i:], LAMP), (L['haunch'], GAP), (front[k:], ARCH), (L['door_r'], DOOR), (L['belt'][j:], REST), (L['win_top'], REST), (L['foot'][f:], FINE))
    return pk.panel(B, B, loop, [[(L['port'], K.FLUSH)]] if port else [])


def deck(L):
    k = K.nearest(L['boot_side'], L['flap'][-1])
    loop = mk.ring((middle(L['flap'][0], L['glass_low'][0], B, 'y'), CUT), (L['glass_low'], REST), (L['boot_side'][:k + 1], GAP), (L['flap'], GAP))
    return pk.panel(B, B, loop)


def wing(L):
    """the flap that rises at speed, down to the tail's edge"""
    k = K.nearest(L['boot_side'], L['flap'][-1])
    loop = mk.ring((middle(L['lip'][0], L['flap'][0], B, 'y'), CUT), (L['flap'], GAP), (L['boot_side'][k:], GAP), (L['lip'], LIP))
    return pk.panel(B, B, loop)


def boot(L):
    """the field with the maker's name between the tail's edge and the lamps"""
    i = K.nearest(L['lamp_up'], L['split'][0])
    end = on(np.stack([L['under'][-1], 0.5 * (L['under'][-1] + L['lamp_up'][i]), L['lamp_up'][i]]))
    loop = mk.ring((middle(L['under'][0], L['lamp_up'][0], B, 1), CUT), (L['lamp_up'][:i + 1], LAMP), (end, GAP), (L['under'], HEM))
    return pk.panel(B, B, loop)


def boot_low(L):
    i = K.nearest(L['lamp_low'], L['boot_low'][-1])
    loop = mk.ring((middle(L['lamp_low'][0], L['boot_low'][0], B, 1), CUT), (L['boot_low'], GAP), (L['lamp_low'][:i + 1], LAMP))
    return pk.panel(B, B, loop)


def bumper(L):
    _, _, _, rear = arch_parts(L)
    i = K.nearest(L['lamp_low'], L['boot_low'][-1])
    loop = mk.ring((middle(L['boot_low'][0], L['valance'][0], B, 1), CUT), (L['valance'], ROLL), (L['valance_side'], HEM), (rear, ARCH), (L['haunch'], GAP), (L['lamp_low'][i:], LAMP), (L['boot_low'], GAP))
    return pk.panel(B, B, loop, [[(L['vent_r'], ROLL)]])


def skin_of(f):
    return lambda soup, L: K.skinned(soup, f(L), f.__name__)


def sides(soup, L):
    """the rear wings: the charging port's lid only on the car's left"""
    for port in (True, False):
        soup.add('paint', side(L, port), group='side', mirror=not port)


def lids(soup, L):
    for k in ('handle_f', 'handle_r'):
        K.skinned(soup, pk.panel(B, B, [(L[k], GAP)]), k)
    soup.add('paint', pk.panel(B, B, [(L['port'], GAP)]), group='port')


PARTS = {f.__name__: skin_of(f) for f in (bonnet, nose, fender, door_front, door_rear, deck, wing, boot, boot_low, bumper)}
PARTS['sides'], PARTS['lids'] = sides, lids
