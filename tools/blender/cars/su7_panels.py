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


def levelled(P, x1, y0):
    """a line across the car whose height near the middle (up to x1) is told: one even crown up to y0"""
    P = np.array(P, float)
    near = np.abs(P[:, 0]) < x1
    y1 = np.interp(x1, P[:, 0], P[:, 1])
    P[near, 1] = y1 + (y0 - y1) * (1 - (P[near, 0] / x1) ** 2) ** 2
    return P


def reaching(P, line, far=0.09, first=False):
    """a line cut where it meets another one, or carried on straight from its end (its start) to there"""
    P = sk.resample(P[::-1] if first else P, 0.004)
    q = sk.resample(line, 0.002)
    gap = np.linalg.norm(P[:, None] - q[None], axis=2)
    gap[:len(P) // 2] = 9.0
    i, j = np.unravel_index(gap.argmin(), gap.shape)
    if gap[i, j] > 0.0035:
        d = unit(P[-1] - P[max(0, len(P) - 1 - max(3, len(P) // 12))])
        way = P[-1] + d * np.arange(0.0, far, 0.001)[:, None]
        gap = np.linalg.norm(way[:, None] - q[None], axis=2)
        k, j = np.unravel_index(gap.argmin(), gap.shape)
        P, i = np.vstack([P, way[4:max(k - 3, 0):4]]), len(P) + 9999
    P = np.vstack([P[:max(i - 1, 1)], q[j]])
    return P[::-1] if first else P


def spread(X, d=0.012):
    """a grid carried on straight over its four sides, so that a panel's outline lies inside its sheet"""
    for axis in (0, 1):
        X = np.moveaxis(X, axis, 0)
        a, b = (e + unit(e - f) * d for e, f in ((X[0], X[1]), (X[-1], X[-2])))
        X = np.moveaxis(np.concatenate([a[None], X, b[None]]), 0, axis)
    return X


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
    L['door_r'] = on(np.vstack([Q['drr_top'], r[r[:, 1] < 0.78]]), w=0.035)                                     # belt → past the arch → sill
    L['sill'] = on(G['SIL'], w=0.10)                                                                           # front → rear
    L['arch_f'], L['arch_r'] = (on(g[g[:, 1] > 0.235], w=0.08) for g in (G['ARF'], G['ARR']))
    L['arch_f'] = pk.snap(B, mk.run_on(L['arch_f'], 0.0, 0.030), n=6)                                           # (the trace of its rear foot ends over the sill)                                        # front foot → over the top → rear foot
    # ---- the side windows' opening: one closed line from the front tip along the belt, round the rear corner, back along the top
    tip = np.array([0.8390, 0.9515, 0.8720])
    e = Q['win_rear']
    b = G['DLB']
    low = np.vstack([tip, b[(b[:, 2] < 0.80) & (b[:, 2] > -1.02)], e[2:9]])
    t = G['DLT']
    top = np.vstack([e[9:14], t[(t[:, 2] > -1.03) & (t[:, 2] < 0.79)][::-1], tip])
    L['belt'], L['win_top'] = on(low, w=0.05), on(np.vstack([low[-1:], top]), w=0.05)                             # tip → rear corner; … → tip
    # ---- the rail's inner edge beside windscreen, roof and rear window, then their lower edge
    q, r = Q['rear_side'], G['RLI']
    L['rail'] = on(np.vstack([A['WSF'], r[2:-3], q[q[:, 2] < -0.62], G['BSI'][:1]]), w=0.08)                       # pillar's foot → the glass' lower corner
    z = lambda q: q[q[:, 0] > 0.04]
    L['glass_low'] = at_middle(on(np.vstack([[0, 1.0740, -2.0880], z(G['RGB'])]), w=0.05))                        # middle → that corner
    L['screen_top'] = at_middle(on(np.vstack([[0, 1.3640, 0.3450], G['WSH'][::-1]]), w=0.06))
    L['roof_end'] = at_middle(on(np.vstack([[0, 1.3500, -1.3800], z(G['RGT'])]), w=0.06))
    # ---- the tail
    L['boot_side'] = on(np.vstack([G['BSI'][:-1], A['BSC']]), w=0.035)                                           # the glass' corner → the tail's upper corner
    L['flap'] = at_middle(on(np.vstack([[0, 1.0430, -2.1880], G['SPT']]), w=0.05))                               # the wing's front edge
    L['lip'] = at_middle(mk.fair(np.vstack([[0, z(G['DKE'])[0, 1], z(G['DKE'])[0, 2]], z(G['DKE'])[:-1], A['BSC']]), 0.06))                # the tail's edge: middle → corner
    L['under'] = at_middle(mk.fair(np.vstack([[0, z(G['SPU'])[0, 1], z(G['SPU'])[0, 2]], z(G['SPU'])]), 0.06))
    L['lip'] = levelled(L['lip'], 0.22, 0.9906)
    L['under'] = levelled(L['under'], 0.24, np.interp(0.0, L['lip'][:, 0], L['lip'][:, 1]) - 0.0150)
    # (a level line across the car has no depth in the photographs: the field begins right under the edge)
    L['under'][:, 2] = np.interp(L['under'][:, 0], L['lip'][:, 0], L['lip'][:, 2]) - 0.0020
    s = G['TLS']
    split = np.interp(0.0, [0, 1], [0, 1]) + s
    L['split'] = on(split, w=0.05)                                                                             # the lamps' joint, up → down
    u, v = G['TLU'][::-1], G['TLV'][::-1]
    L['lamp_up'] = at_middle(on(np.vstack([[0, 0.8405, -2.4470], z(v), u[1:-1], A['TLP']]), w=0.022))              # middle → outer tip
    L['lamp_low'] = at_middle(on(np.vstack([[0, 0.7780, -2.4740], G['TLD'][::-1][:-1], A['TLP']]), w=0.05))
    for k, x1, y0 in (('lamp_up', 0.30, 0.8412), ('glass_low', 0.12, 1.0724)):
        L[k] = at_middle(pk.snap(B, levelled(L[k], x1, y0), n=4))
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
    # (its corners measured from straight ahead: its edges, a few degrees off that direction, had no depth in the other views)
    q = sk.rounded([(0.8120, 0.5000), (0.8520, 0.2990), (0.8700, 0.2990), (0.8900, 0.5320)], [0.020, 0.0085, 0.0085, 0.012], 7)
    L['intake'] = pk.snap(B, mk.fair(B.seen(*sk.resample(np.asarray(q), 0.004, closed=True).T, 'z', 1, far=2.9), 0.010, closed=True), n=6)
    L['mouth'] = at_middle(on(np.vstack([[0, 0.4430, 2.4600], [0.20, 0.4430, 2.4530], [0.40, 0.4420, 2.4250], G['ITU'][:-1], A['INC']]), w=0.03))       # the black band's upper edge: middle → its lower corner
    p = G['LPT']
    L['chin'] = on(np.vstack([A['INC'], p[p[:, 0] > 0.735]]), w=0.05)                                           # … → the arch
    L['vent'] = pk.snap(B, mk.fair(sk.rounded(0.5 * (Q['vent'] + Q['vent']), 0.010, 4), 0.008, closed=True), n=6)
    L['handle_f'], L['handle_r'] = (pk.snap(B, mk.fair(Q[k], 0.010, closed=True), n=6) for k in ('handle_f', 'handle_r'))
    L['port'] = pk.snap(B, mk.fair(Q['port'], 0.016, closed=True), n=6)
    for k, other in (('sill', 'arch_r'), ('door_f', 'sill'), ('door_m', 'sill'), ('door_r', 'sill'), ('flap', 'boot_side'), ('cheek', 'arch_f'), ('haunch', 'arch_r'), ('bridge', 'lamp'), ('boot_low', 'lamp_low'), ('split', 'lamp_low'), ('valance_side', 'arch_r'), ('chin', 'arch_f')):
        L[k] = reaching(L[k], L[other])
    for k, other in (('sill', 'arch_f'), ('cheek', 'lamp'), ('bridge', 'hood'), ('split', 'lamp_up'), ('door_f', 'foot'), ('door_m', 'belt'), ('door_r', 'belt')):
        L[k] = reaching(L[k], L[other], first=True)
    a, b = L['arch_f'][-1], L['arch_r'][0]
    q = L['sill'][:, 2:]
    L['sill_low'] = np.hstack([L['sill'][:, :1] - 0.030, np.full_like(q, 0.150), q])                              # the black sill's lower edge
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
    # behind the wheel the arch turns back into the sill: the measured sheet ends there, and beyond its last centimetre it is crumpled
    foot = pk.snap(B, np.array([(0.944, 0.2760, 1.0805), (0.940, 0.2640, 1.0740), (0.937, 0.2520, 1.0665), (0.934, 0.2440, 1.0600)]), n=8)
    sill = L['sill'][(L['sill'][:, 2] < 1.0530) | (np.arange(len(L['sill'])) > k)][:k + 1]
    sill = sill[:K.nearest(sill, L['door_f'][-1]) + 1]
    rear = np.vstack([rear[rear[:, 1] > 0.2880], foot, sill[:1]])
    loop = mk.ring((hood_parts(L)[1], GAP), (L['foot'], FINE), (L['door_f'], DOOR), (sill, HEM), (rear, ARCH), (L['cheek'], GAP), (lamp, LAMP), (L['bridge'], GAP))
    return pk.panel(B, B, loop, [[(L['vent'], ROLL)]])


def door_front(L):
    i, j = K.nearest(L['belt'], L['door_m'][0]), K.nearest(L['belt'], L['door_f'][0])
    a, b = K.nearest(L['sill'], L['door_f'][-1]), K.nearest(L['sill'], L['door_m'][-1])
    loop = mk.ring((L['belt'][j:i + 1], REST), (L['door_m'], DOOR), (L['sill'][a:b + 1], HEM), (L['door_f'], DOOR))
    return pk.panel(B, B, loop, [[(L['handle_f'], K.FLUSH)]])


def door_rear(L):
    i, j = K.nearest(L['belt'], L['door_m'][0]), K.nearest(L['belt'], L['door_r'][0])
    a, b = K.nearest(L['sill'], L['door_m'][-1]), K.nearest(L['sill'], L['door_r'][-1])
    loop = mk.ring((L['belt'][i:j + 1], REST), (L['door_r'], DOOR), (L['sill'][a:b + 1], HEM), (L['door_m'], DOOR))
    return pk.panel(B, B, loop, [[(L['handle_r'], K.FLUSH)]])


def side(L, port=True):
    """pillar, roof rail and rear wing, in one piece from the windscreen's foot to the tail lamp"""
    _, _, front, _ = arch_parts(L)
    j = K.nearest(L['belt'], L['door_r'][0])
    i = K.nearest(L['lamp_up'], L['split'][0])
    f = K.nearest(L['foot'], A['WSF'])
    b, e = K.nearest(L['sill'], L['door_r'][-1]), K.nearest(L['sill'], front[0])
    end = on(np.stack([L['boot_side'][-1], 0.5 * (L['boot_side'][-1] + L['lamp_up'][i]), L['lamp_up'][i]]))
    loop = mk.ring((L['rail'], REST), (L['boot_side'], GAP), (end, GAP), (L['lamp_up'][i:], LAMP), (L['haunch'], GAP), (front, ARCH), (L['sill'][b:e + 1], HEM), (L['door_r'], DOOR), (L['belt'][j:], REST), (L['win_top'], REST), (L['foot'][f:], FINE))
    corner, _ = tail_corner(L)
    return cornered(pk.panel(B, B, loop, [[(L['port'], K.FLUSH)]] if port else [], [(corner, (0.010, 0.022, 0.038, 0.058, 0.082))]), L)


def tail_corner(L):
    """the end of the tail's edge, from the flap's front over the edge down to the lamp: where the sheet has it, how far off it stands"""
    k, i = K.nearest(L['boot_side'], L['flap'][-1]), K.nearest(L['lamp_up'], L['split'][0])
    a = pk.snap(tail_sheet(L, 'wing'), L['boot_side'][k:], n=4)
    b = pk.snap(tail_sheet(L, 'boot'), np.linspace(L['under'][-1], L['lamp_up'][i], 12), n=4)
    X = np.vstack([mk.even(a, 24), mk.even(b, 16)])
    Y = pk.snap(B, X, n=8)
    return Y, X - Y


def cornered(p, L, reach=0.110):
    """the wing's skin drawn out to the end of the tail's edge, which runs out in it"""
    Y, D = tail_corner(L)
    q = sk.resample(np.hstack([Y, D]), 0.002)

    def off(P):
        near = (P[:, 2] < -2.05) & (P[:, 1] > 0.85) & (P[:, 0] > 0.5)
        out = np.zeros_like(P)
        if near.any():
            d2 = ((P[near][:, None] - q[None, :, :3]) ** 2).sum(2)
            m = d2.min(1)[:, None]
            k = np.exp(-(d2 - m) / (0.0030 + 0.5 * np.sqrt(m)) ** 2)            # the nearest place's; further off more and more of all of them
            out[near] = k @ q[:, 3:] / k.sum(1)[:, None] * np.clip(1 - m / reach ** 2, 0, 1) ** 2
        return out

    N = p.N
    a = unit(np.cross(N, np.where(np.abs(N[:, 1:2]) < 0.8, [[0.0, 1, 0]], [[1.0, 0, 0]])))
    b, h = np.cross(N, a), 0.004
    turn = lambda t: t * 2 * h + off(p.P + t * h) - off(p.P - t * h)
    n = unit(np.cross(turn(a), turn(b)))
    p.N = np.where((n * N).sum(1)[:, None] < 0, -n, n)
    p.P = p.P + off(p.P)
    return p


def deck(L):
    k = K.nearest(L['boot_side'], L['flap'][-1])
    loop = mk.ring((middle(L['flap'][0], L['glass_low'][0], B, 'y'), CUT), (L['glass_low'], REST), (L['boot_side'][:k + 1], GAP), (L['flap'], GAP))
    return pk.panel(B, B, loop)


def tail_sheet(L, name):
    """
    The sheet is rounder at the tail's edge than the car: the flap's top and the field below are laid as grids that follow
    the sheet and reach the traced edge itself.
    """
    if name == 'wing':
        k = K.nearest(L['boot_side'], L['flap'][-1])
        a, b, end, out = L['flap'], L['lip'], L['boot_side'][k:], (0, 1, -0.2)
    else:
        i = K.nearest(L['lamp_up'], L['split'][0])
        a, b, end, out = L['lamp_up'][:i + 1], L['under'], None, (0, 0, -1)
    n, m = 60, 24
    p, q = mk.even(a, n), mk.even(b, n)
    t = np.linspace(0, 1, m)[:, None, None]
    X = p[None] * (1 - t) + q[None] * t
    if end is not None:                                                     # the side runs along the boot's joint, not straight across
        w = np.linspace(0, 1, n)[None, :, None] ** 4
        X += (mk.even(end, m)[:, None] - X[:, -1:]) * w
    Y = pk.snap(B, X.reshape(-1, 3), n=6).reshape(X.shape)
    Y += (q[None] - Y[-1:]) * t ** 2 + (p[None] - Y[:1]) * (1 - t) ** 4
    Y[:, 0, 0] = 0.0
    return mk.woven(spread(Y), out)


def wing(L):
    """the flap that rises at speed, down to the tail's edge"""
    k = K.nearest(L['boot_side'], L['flap'][-1])
    W = tail_sheet(L, 'wing')
    lay = lambda P: pk.snap(W, P, n=4)
    loop = mk.ring((mk.middle(L['lip'][0], L['flap'][0], W, 'y'), CUT), (lay(L['flap']), GAP), (lay(L['boot_side'][k:]), GAP), (lay(L['lip']), LIP))
    return pk.panel(W, W, loop)


def boot(L):
    """the field with the maker's name between the tail's edge and the lamps"""
    i = K.nearest(L['lamp_up'], L['split'][0])
    W = tail_sheet(L, 'boot')
    lay = lambda P: pk.snap(W, P, n=4)
    end = lay(np.linspace(L['under'][-1], L['lamp_up'][i], 12))
    loop = mk.ring((mk.middle(L['under'][0], L['lamp_up'][0], W, -1), CUT), (lay(L['lamp_up'][:i + 1]), LAMP), (end, GAP), (lay(L['under']), HEM))
    return pk.panel(W, W, loop)


def boot_low(L):
    i = K.nearest(L['lamp_low'], L['boot_low'][-1])
    loop = mk.ring((middle(L['lamp_low'][0], L['boot_low'][0], B, -1), CUT), (L['boot_low'], GAP), (L['lamp_low'][:i + 1], LAMP))
    return pk.panel(B, B, loop)


def bumper(L):
    _, _, _, rear = arch_parts(L)
    i = K.nearest(L['lamp_low'], L['boot_low'][-1])
    loop = mk.ring((middle(L['boot_low'][0], L['valance'][0], B, -1), CUT), (L['valance'], ROLL), (L['valance_side'], HEM), (rear, ARCH), (L['haunch'], GAP), (L['lamp_low'][i:], LAMP), (L['boot_low'], GAP))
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
