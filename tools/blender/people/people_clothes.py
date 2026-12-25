"""
What the people wear: each garment cut as a shell round the body with the room its kind has (girths as such things are
sold), then draped by Blender's cloth over the body and the shoes, so that its folds lie where they lie on somebody who
stands: over the shoe, behind the knee, in the crook of the arm, round the waist.
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people_body as B  # noqa: E402
import people_kit as K  # noqa: E402

SOLE = B.SOLE


def girth(c):
    """a round tube's radius from its girth"""
    return c / (2 * math.pi)


# ---- shoes

def shoe(f, sex, kind='leather'):
    """both shoes of a pair, solid (closed over the foot)"""
    j, s = B.JOINTS[sex], 1.0 if sex == 'm' else .905
    a, b, t, h = j['ankle'], j['ball'], j['toe'], j['heel']
    thick = {'leather': .026, 'sneaker': .030, 'pump': .022, 'boot': .028}[kind]
    room = {'leather': .0045, 'sneaker': .009, 'pump': .003, 'boot': .006}[kind]
    x = lambda z: b[0] + (z - b[2]) * .05
    # the last: heel, waist, ball, toe
    long = {'leather': .012, 'sneaker': .006, 'pump': .006, 'boot': .006}[kind]
    pts = [(a[0], .036 * s + thick * .5, h[2] - .004), (a[0], .046 * s + thick * .5, h[2] + .030 * s), (x(a[2] + .045), .048 * s + thick * .5, a[2] + .050 * s), (x(b[2]), .030 * s + thick * .5, b[2]), (x(t[2]), .017 * s + thick * .5, t[2] - .022 * s + long), (x(t[2]), .010 * s + thick * .5, t[2] + long)]
    w = {'leather': .92, 'sneaker': 1.02, 'pump': .90, 'boot': .97}[kind] * s
    rows = [(.026 * w, .034 * s, .036 * s), (.032 * w, .044 * s, .046 * s), (.036 * w, .040 * s, .048 * s), (.0475 * w, .026 * s, .030 * s), (.036 * w, .017 * s, .017 * s), (.014 * w, .009 * s, .010 * s)]
    # (for a limb that runs ahead "front" is up)
    last = K.limb(pts, np.array(rows) + room, n=2.3)
    B.both(f, last, .01)
    top = {'leather': .055, 'sneaker': .062, 'pump': .030, 'boot': .125}[kind] * s
    leg = {'leather': .036, 'sneaker': .040, 'pump': .030, 'boot': .043}[kind] * s
    B.both(f, K.rod(a + (0, -.035 * s, -.004), a + (0, top - .040 * s, -.004), leg + room, leg + room * .6), .022)
    # the sole: flat below, a little wider than the upper
    lo, hi = np.array([-.30, 0, -.2]), np.array([.30, .30, .28])
    f.cut((lambda x, y, z: y - .001 + 0 * x + 0 * z, (-.3, -.1, -.2), (.3, .001, .3)), 0)
    out = {'leather': .0030, 'sneaker': .0035, 'pump': .0010, 'boot': .0035}[kind]
    rows = np.array(rows)[:, 0] + room + out
    g, zs, xs = K.curve([p[2] for p in pts], rows), [p[2] for p in pts], K.curve([p[2] for p in pts], [p[0] for p in pts])

    def sole(x, y, z):
        q = np.clip(z, zs[0], zs[-1])
        side = np.abs(np.abs(x) - xs(q)) - g(q)
        end = np.maximum(zs[0] - out - z, z - zs[-1] - out)
        # (the heel's block, the waist off the ground, the toe a little up)
        low = .010 * K.step(.030, .055, z - zs[0]) * (1 - K.step(.030, .060, z - (b[2] - .06))) if kind != 'sneaker' else 0 * z
        low = low + .010 * K.step(b[2] + .01, t[2] + long, z)
        flat = np.maximum(y - thick * .82, low - y)
        return np.maximum(np.maximum(side, end), flat)
    f.add((sole, lo, hi), .002)
    return f


# ---- cutting

def shell(field, planes, rim=()):
    """
    The surface of a solid as a sheet of cloth, open where a plane cuts it. planes: functions of points (n × 3), positive
    where nothing is left; the edge is drawn onto the plane.
    """
    v, q = field.mesh()
    v = K.smooth(v, q, 3)
    d = np.stack([p(v) for p in planes], -1) if planes else np.full((len(v), 1), -1.0)
    gone = (d > 0).any(1)
    keep = ~gone[q].any(axis=1)
    # (where an edge of the sheet runs from what stays to what goes: the place between them where the plane is)
    e = np.vstack([q[:, [i, (i + 1) % 4]] for i in range(4)] + [q[:, [(i + 1) % 4, i]] for i in range(4)])
    e = e[~gone[e[:, 0]] & gone[e[:, 1]]]
    a, b = d[e[:, 0]], d[e[:, 1]]
    t = np.where(b > 0, -a / np.maximum(b - a, 1e-9), 1).min(1)[:, None]
    at = v[e[:, 0]] * (1 - t) + v[e[:, 1]] * t
    n = np.maximum(np.bincount(e[:, 0], minlength=len(v)), 1)[:, None]
    to = np.stack([np.bincount(e[:, 0], weights=at[:, c], minlength=len(v)) for c in range(3)], -1) / n
    rim = np.bincount(e[:, 0], minlength=len(v)) > 0
    v = np.where(rim[:, None], to, v)
    q = q[keep]
    # (only the largest piece: a cut may leave crumbs)
    label = np.arange(len(v))
    while True:
        m = label[q].min(1)
        new = label.copy()
        for i in range(4):
            np.minimum.at(new, q[:, i], m)
        new = new[new]
        if (new == label).all():
            break
        label = new
    names, count = np.unique(label[q[:, 0]], return_counts=True)
    q = q[label[q[:, 0]] == names[np.argmax(count)]]
    used = np.unique(q)
    to = np.full(len(v), -1)
    to[used] = np.arange(len(used))
    v, q = v[used], to[q]
    return hemmed(v, q, planes, field.h), q


def hemmed(v, q, planes, h):
    """the sheet's edges drawn onto the planes that cut them, evenly along the edge"""
    e = edges(q)
    n, rim = len(v), np.zeros(len(v), bool)
    rim[e.ravel()] = True
    ids = np.nonzero(rim)[0]
    if not len(ids) or not planes:
        return v
    both_ = np.vstack([e, e[:, ::-1]])
    count = np.maximum(np.bincount(both_[:, 0], minlength=n), 1)[:, None]
    grid = np.vstack([q[:, [i, (i + 1) % 4]] for i in range(4)])
    grid = np.vstack([grid, grid[:, ::-1]])
    ring = np.maximum(np.bincount(grid[:, 0], minlength=n), 1)[:, None]
    mean = lambda x, pairs, c: np.stack([np.bincount(pairs[:, 0], weights=x[pairs[:, 1], k], minlength=n) for k in range(3)], -1) / c
    v = v.copy()
    which = np.stack([np.abs(p(v[ids])) for p in planes], -1).argmin(1)
    near = np.zeros(n, bool)
    near[grid[rim[grid[:, 0]], 1]] = True
    near |= rim
    near[grid[near[grid[:, 0]], 1]] = True
    for turn in range(14):
        # along the edge, then back onto the plane; the rows behind it follow
        m = mean(v, both_, count)
        v[ids] += .5 * (m[ids] - v[ids])
        x = v[ids]
        for k, p in enumerate(planes):
            on = which == k
            if not on.any():
                continue
            y, eps = x[on], 5e-4
            d = p(y)
            g = np.stack([(p(y + eps * u) - p(y - eps * u)) / (2 * eps) for u in np.eye(3)], -1)
            size = np.sum(g * g, -1)
            ok = (size > .05) & (size < 20) & (np.abs(d) < 3 * h)
            y = y - np.where(ok, d / np.maximum(size, .05), 0)[:, None] * g
            x[on] = y
        v[ids] = x
        inner = near & ~rim
        m = mean(v, grid, ring)
        v[inner] += .4 * (m[inner] - v[inner])
    return v


def edges(q):
    e = np.vstack([q[:, [i, (i + 1) % 4]] for i in range(4)])
    k = np.sort(e, 1)
    _, first, count = np.unique(k, axis=0, return_index=True, return_counts=True)
    return e[first[count == 1]]


def drape(v, q, body, hold, frames=45, grow=0.0, stiff=1.0, bend=1.0, mass=.25, gap=.0035, wind=None, name='cloth', self_hits=False, quality=7):
    """cloth over a body (vertices, faces): `hold` 0 … 1 per vertex = how firmly it stays where it was cut"""
    o = K.blend(name, v, q)
    g = o.vertex_groups.new(name='hold')
    for w in np.unique(np.round(hold, 2)):
        ids = np.nonzero(np.round(hold, 2) == w)[0]
        if w > 0:
            g.add([int(i) for i in ids], float(w), 'REPLACE')
    b = K.blend(name + '-body', *body)
    c = b.modifiers.new('hit', 'COLLISION')
    b.collision.thickness_outer = gap
    b.collision.thickness_inner = .02
    b.collision.cloth_friction = 12
    b.collision.damping = .4
    m = o.modifiers.new('cloth', 'CLOTH')
    s = m.settings
    s.quality = quality
    s.mass = mass
    s.tension_stiffness = s.compression_stiffness = 45 * stiff
    s.shear_stiffness = 14 * stiff
    s.bending_stiffness = .6 * bend
    s.tension_damping = s.compression_damping = s.shear_damping = 8
    s.bending_damping = .8
    s.air_damping = 2.5
    s.vertex_group_mass = 'hold'
    s.pin_stiffness = 1.5
    if grow:
        s.shrink_min = -grow
    m.collision_settings.collision_quality = 4
    m.collision_settings.distance_min = gap * .6
    m.collision_settings.use_self_collision = self_hits
    m.collision_settings.self_distance_min = .003
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    out = K.back(o, True)
    for x in (o, b):
        me = x.data
        bpy.data.objects.remove(x)
        bpy.data.meshes.remove(me)
    return out


#: the body and the thighs beside it as one hull, under a jacket's skirts: height (barefoot), half width, front, back
_HULL = {
    'm': [(.30, .160, .080, -.095), (.50, .166, .086, -.100), (.70, .173, .094, -.112), (.80, .174, .098, -.128), (.88, .169, .101, -.142), (.93, .164, .101, -.128), (.98, .152, .100, -.102), (1.03, .143, .099, -.090),
          (1.08, .142, .101, -.092), (1.14, .149, .110, -.102), (1.20, .158, .118, -.112), (1.255, .164, .121, -.118), (1.310, .164, .108, -.118), (1.360, .152, .080, -.108), (1.405, .110, .050, -.094), (1.440, .066, .028, -.084)],
    'w': [(.25, .140, .070, -.080), (.46, .150, .076, -.088), (.64, .166, .086, -.104), (.74, .171, .091, -.122), (.815, .170, .093, -.138), (.86, .162, .093, -.124), (.905, .143, .091, -.094), (.955, .123, .086, -.076),
          (1.000, .120, .087, -.075), (1.055, .128, .100, -.085), (1.110, .136, .116, -.096), (1.160, .139, .108, -.102), (1.210, .138, .084, -.103), (1.262, .127, .064, -.097), (1.305, .094, .040, -.085), (1.338, .057, .022, -.076)],
}

#: Every top: how far the cloth stands off the body at hem, hip, waist, chest and shoulder (m), the hem's height over the
#: ground, the sleeve's room at shoulder, elbow and cuff, where it ends (0 shoulder, 1 elbow, 2 wrist), the collar's
#: height behind and before (0 = none: a neckline `low` m under the neck's pit), how stiff, how much spare cloth.
TOPS = {
    'm:suit': dict(ease=(.024, .017, .020, .018, .012), hem=.800, sleeve=(.012, .014, .017), end=2.02, collar=(.044, .040, .036), wide=.008, bend=14, stiff=2.2, grow=.002, pad=.010, firm=.42),
    'm:shirt': dict(ease=(.010, .012, .022, .018, .006), hem=.985, sleeve=(.009, .015, .011), end=2.0, collar=(.044, .040, .036), wide=.006, bend=1.6, stiff=1.3, grow=.014),
    'm:knit': dict(ease=(.016, .022, .030, .024, .010), hem=.840, sleeve=(.018, .022, .010), end=2.05, low=.022, bend=2.2, stiff=.9, grow=.012, rib=.05),
    'm:tee': dict(ease=(.030, .026, .034, .024, .010), hem=.800, sleeve=(.018, .030, .030), end=.84, low=.030, bend=1.0, stiff=.9, grow=.010),
    'm:hoodie': dict(ease=(.016, .028, .040, .030, .012), hem=.830, sleeve=(.020, .026, .012), end=2.06, collar=(.050, .044, .022), wide=.022, bend=4.5, stiff=1.1, grow=.016, rib=.06, hood=1),
    'm:blouson': dict(ease=(.014, .026, .036, .028, .013), hem=.850, sleeve=(.020, .026, .013), end=2.04, collar=(.050, .050, .048), wide=.014, bend=6, stiff=1.6, grow=.018, rib=.05),
    'm:coat': dict(ease=(.050, .034, .032, .026, .016), hem=.500, sleeve=(.017, .019, .023), end=2.08, collar=(.050, .044, .036), wide=.013, bend=10, stiff=2.0, grow=.002, pad=.006, firm=.34),
    'w:blouse': dict(ease=(.010, .012, .024, .016, .006), hem=.930, sleeve=(.014, .020, .011), end=1.98, low=.030, bend=.7, stiff=.9, grow=.020),
    'w:knit': dict(ease=(.018, .024, .034, .020, .010), hem=.770, sleeve=(.018, .024, .011), end=2.06, low=.026, bend=2.4, stiff=.8, grow=.012, rib=.05),
    'w:tee': dict(ease=(.024, .022, .030, .016, .008), hem=.760, sleeve=(.016, .028, .030), end=.95, low=.034, bend=.9, stiff=.9, grow=.010),
    'w:jacket': dict(ease=(.022, .015, .018, .016, .010), hem=.735, sleeve=(.011, .013, .015), end=2.0, collar=(.030, .016, .000), wide=.008, low=.012, bend=10, stiff=2.0, grow=.002, pad=.005, firm=.40),
    'w:cardigan': dict(ease=(.024, .024, .034, .020, .010), hem=.720, sleeve=(.016, .020, .011), end=2.04, low=.034, bend=2.0, stiff=.8, grow=.012, rib=.04),
    'w:coat': dict(ease=(.075, .036, .028, .022, .013), hem=.360, sleeve=(.016, .020, .022), end=2.04, collar=(.040, .026, .004), wide=.012, low=.010, bend=7, stiff=1.8, grow=.002, pad=.004, firm=.30),
    'w:hoodie': dict(ease=(.024, .030, .044, .030, .014), hem=.680, sleeve=(.022, .030, .011), end=2.12, collar=(.046, .040, .020), wide=.020, bend=4.0, stiff=1.0, grow=.016, rib=.05, hood=1),
}


def collar_foot(t):
    """how much wider a collar is where it is sewn on"""
    return .013 if t['collar'][2] == .036 and t['wide'] < .012 else .009


def collar(t, th):
    """how high a collar stands over its seam, round the neck"""
    return K.curve([0, 1.5, math.pi], t['collar'][::-1])(np.abs(np.arctan2(np.sin(th), np.cos(th))))


def seam(sex, t, th):
    """where a collar meets the shoulders, round the neck (th 0 ahead, half a turn behind): n × 3"""
    j, m = B.JOINTS[sex], sex == 'm'
    n, r = j['neck'], (.064 if m else .055) + t.get('wide', .004)
    c, s = np.cos(th), np.sin(th)
    low, k = t.get('low', 0), 1 if m else .88
    # (highest at the neck's sides, a little lower behind, deepest before)
    away = np.abs(np.arctan2(s, c))
    y = K.curve([0, .7, 1.5, 2.3, math.pi], [-.058 * k - low, -.034 * k - low * .7, .016 * k - low * .25, .016 * k - low * .2, .003 * k - low * .2])(away)
    r = r + low * K.curve([0, 1.5, math.pi], [.25, .75, .45])(away)
    return np.stack([r * 1.02 * s, n[1] + y, n[2] + .010 + r * c * (1.02 + .12 * (c > 0) * c)], -1)


def top_field(sex, kind, h):
    """the solid whose skin is the garment before it is draped"""
    t, j, m = TOPS[f'{sex}:{kind}'], B.JOINTS[sex], sex == 'm'
    f = K.Field((-.40, .10, -.30), (.40, j['neck'][1] + .16, .30), h)
    rows = np.array(_HULL[sex])
    ys = rows[:, 0] + SOLE
    hip, waist, chest, top = j['hip'][1], j['spine'][1], j['chest'][1] + .05, j['shoulder'][1]
    low = min(t['hem'], hip - .05)
    e = K.curve([low - .02, hip, waist, chest, top], [t['ease'][k] for k in range(5)])(np.clip(ys, low - .02, top))
    f.add(K.trunk(ys, rows[:, 1:] + np.stack([e, e, -e], -1), 2.3))
    s, pad = j['shoulder'], t.get('pad', 0)
    r = (.050 if m else .043) + t['sleeve'][0]
    B.both(f, K.ball(s + (.002 + pad * .6, -.020 + pad * .5, 0), r), .045)
    n = j['neck']
    B.both(f, K.rod(n + (.030, .006, .004), s + (pad * 1.2, .002 + pad * .8, -.002), (.030 if m else .025) + t['ease'][4], (.028 if m else .024) + t['ease'][4]), .05)
    # (whatever the cut: over chest and shoulder blades, never under them)
    B.torso(f, sex, .006)
    # sleeves
    a = np.array(B._ARM[sex])
    ease = K.curve([0, 1, 2], t['sleeve'])(np.minimum(a[:, 0], t['end']) * (2 / max(t['end'], 1.99) if t['end'] >= 1.99 else 1))
    if t['end'] < 1.5:
        ease = np.where(a[:, 0] <= t['end'] + .2, ease, .004)
    a[:, 1:] += ease[:, None]
    axis = sleeve_axis(sex)
    tail = np.array([[2.4, *a[-1, 1:]]])
    a = np.vstack([a, tail])
    B.both(f, K.limb(axis(a[:, 0]), a[:, 1:]), .034)
    if 'collar' in t:
        # A band round the neck, wider at its foot: a shirt's leaf folded over it, a coat's collar, a zipped one standing.
        rr = (.064 if m else .055) + t['wide']
        foot = collar_foot(t)
        f.add(K.limb([n + (0, -.062, .012), n + (0, -.02, .013), n + (0, .03, .016), n + (0, .09, .020)],
                     [[rr + foot] * 3, [rr + foot * .9] * 3, [rr + .001] * 3, [rr - .003] * 3]), .010 if not t.get('hood') else .03)
    if t.get('hood'):
        # the hood, down on the back: a soft roll round the neck and a bag behind
        w = .052 if m else .048
        f.add(K.egg(n + (0, -.020, -.070), (.100, .075, w)), .03)
        B.both(f, K.limb([n + (0, .012, -.070), n + (.070, .000, -.030), n + (.070, -.040, .045), n + (.018, -.090, .085)], [[.030] * 3, [.027] * 3, [.021] * 3, [.013] * 3]), .02)
    return f


def sleeve_axis(sex):
    j = B.JOINTS[sex]
    return K.curve([0, 1, 2, 2.4], [j['shoulder'], j['elbow'], j['wrist'], j['wrist'] + (j['hand'] - j['wrist']) * .55])


def of_sleeve(sex, kind, p):
    """whether a point of a top belongs to a sleeve, not to the body beside it"""
    t, rows, a = TOPS[f'{sex}:{kind}'], np.array(_HULL[sex]), np.array(B._ARM[sex])
    fine = np.linspace(0, 2.4, 97)
    line = sleeve_axis(sex)(fine)
    q = np.abs(p[:, None, 0]) - line[None, :, 0], p[:, None, 1] - line[None, :, 1], p[:, None, 2] - line[None, :, 2]
    d = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2)
    k = d.argmin(1)
    far = d[np.arange(len(p)), k] - np.interp(fine[k], a[:, 0], a[:, 2]) - np.interp(fine[k], [0, 1, 2], t['sleeve'])
    body = np.abs(p[:, 0]) - np.interp(p[:, 1] - SOLE, rows[:, 0], rows[:, 1]) - np.mean(t['ease'][:3])
    return far < body


def top_planes(sex, kind):
    t, j = TOPS[f'{sex}:{kind}'], B.JOINTS[sex]
    n, hem = j['neck'], t['hem']
    axis = sleeve_axis(sex)
    c, d = axis(t['end']), axis(t['end'] + .02) - axis(t['end'] - .02)
    d = d / np.linalg.norm(d)

    def cuff(p):
        q = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], -1)
        return np.where(of_sleeve(sex, kind, p) & (p[:, 1] < j['shoulder'][1] - .1), (q - c) @ d, -1)

    def edge(p):
        return np.where(of_sleeve(sex, kind, p) & (p[:, 1] < j['shoulder'][1] - .1), -1, hem - p[:, 1])

    def neck(p):
        th = np.arctan2(p[:, 0], p[:, 2] - (n[2] + .010))
        s = seam(sex, t, th)
        out = np.linalg.norm(p[:, [0, 2]] - [0, n[2] + .010], axis=1) - np.linalg.norm(s[:, [0, 2]] - [0, n[2] + .010], axis=1)
        if 'collar' in t:
            return np.where((p[:, 1] > n[1] - .10) & (out < .035), p[:, 1] - s[:, 1] - collar(t, th), -1)
        return np.where((p[:, 1] > n[1] - .20) & (np.abs(p[:, 0]) < .16), np.minimum(-out, p[:, 1] - s[:, 1] + .006), -1)
    return [edge, cuff, neck]


def top(sex, kind, body, h=.0085, frames=34):
    t, j = TOPS[f'{sex}:{kind}'], B.JOINTS[sex]
    v, q = shell(top_field(sex, kind, h), top_planes(sex, kind))
    n = j['neck']
    d = np.linalg.norm((v - (n + (0, -.02, .01))) * (1, 1, 1), axis=1)
    hold = 1 - K.step(.085, .15, d)
    if t.get('pad'):
        s = j['shoulder'] + (0, .03, 0)
        hold = np.maximum(hold, .55 * (1 - K.step(.06, .13, np.linalg.norm(np.abs(v) * (1, 1, 0) + v * (0, 0, 1) - s, axis=1))))
    if t.get('firm'):
        # (a tailored piece is built on canvas: it keeps the shape it was cut in, and folds only a little)
        hold = np.maximum(hold, t['firm'])
    if t.get('hood'):
        hold = np.maximum(hold, .8 * (1 - K.step(.10, .16, np.linalg.norm(v - (n + (0, -.03, -.07)), axis=1))))
    if t.get('rib'):
        # a ribbed hem and cuffs hug what is under them
        w = np.array([1.0 if y < t['hem'] + t['rib'] else 0 for y in v[:, 1]])
        hold = np.maximum(hold, .25 * w)
    if kind in ('shirt', 'blouse'):
        hold = np.maximum(hold, 1 - K.step(.0, .02, v[:, 1] - t['hem']))
    return drape(v, q, body, hold, frames, t['grow'], t['stiff'], t['bend'], .22 if t['bend'] < 5 else .4), q


#: girths (m) at thigh, knee and hem; how high over the ground the hem hangs; room at the seat; spare cloth, stiffness
TROUSERS = {
    'm:slacks': ((.620, .450, .400), .052, .014, .000, 7.0, 8.0), 'm:jeans': ((.590, .430, .400), .046, .010, .006, 6.0, 10.0), 'm:wide': ((.690, .600, .580), .046, .016, .000, 6.0, 6.0),
    'w:slim': ((.545, .370, .310), .078, .007, .004, 6.0, 6.0), 'w:flow': ((.690, .720, .780), .050, .014, .001, 4.0, 1.8),
}


def trousers(sex, kind, body, h=.0085, frames=36):
    j = B.JOINTS[sex]
    (thigh, knee, hem), low, seat, grow, stiff, bend = TROUSERS[f'{sex}:{kind}']
    f = K.Field((-.34, -.03, -.24), (.34, j['spine'][1] + .06, .24), h)
    top = j['spine'][1] - .006
    B.torso(f, sex, seat)
    ys = np.array([j['hip'][1] + .02, j['hip'][1] - .08, j['knee'][1] + .12, j['knee'][1], j['knee'][1] - .20, low - .02])
    r = np.array([girth(thigh) - .006, girth(thigh), girth(thigh * .45 + knee * .55), girth(knee), girth(knee * .5 + hem * .5), girth(hem)])
    axis = K.curve([-j['hip'][1], -j['knee'][1], -j['ankle'][1], .1], [j['hip'], j['knee'], j['ankle'] + (0, 0, .012), j['ankle'] * (1, 0, 1) + (0, -.1, .012)])
    spread = np.array([0, .004, .006, .004, .004, .004]) * (2.2 if kind in ('wide', 'flow') else 1)
    pts = axis(-ys) + np.stack([spread, 0 * spread, 0 * spread], -1)
    B.both(f, K.limb(pts, np.stack([r * .97, r * 1.02, r * 1.05], -1)), .030)
    # (the two legs stay apart below the crotch)
    crotch = j['hip'][1] - .085
    f.cut((lambda x, y, z: np.maximum(np.abs(x) - .0045, y - crotch) + 0 * z, (-.01, -.1, -.3), (.01, crotch, .3)), .004)
    v, q = shell(f, [lambda p: p[:, 1] - top, lambda p: low - p[:, 1]])
    return drape(v, q, body, K.step(top - .07, top - .02, v[:, 1]), frames, grow, stiff, bend, .16), q


#: half width, front and back at waist, hip and hem; the hem's height; pleats round it and how deep; stiffness
SKIRTS = {
    'w:flare': ((.128, .094, -.084), (.182, .112, -.150), (.300, .240, -.255), .340, 9, .034, 1.0, 1.6, .002),
    'w:tight': ((.128, .094, -.084), (.176, .102, -.144), (.172, .112, -.140), .480, 0, 0, 2.2, 6.0, .002),
    'w:pleats': ((.128, .094, -.084), (.178, .108, -.148), (.225, .170, -.190), .500, 24, .012, 1.6, 4.0, .000),
    'w:long': ((.128, .094, -.084), (.180, .112, -.152), (.250, .200, -.215), .190, 14, .010, .9, .9, .004),
}


def skirt(sex, kind, body, h=.0085, frames=34):
    j = B.JOINTS[sex]
    w, hip, hem, low, pleats, deep, stiff, bend, grow = SKIRTS[f'{sex}:{kind}']
    top = j['spine'][1] - .004
    ys = [low - .03, (low + j['hip'][1]) / 2, j['hip'][1] - .01, j['hip'][1] + .05, j['spine'][1] - .02, j['spine'][1] + .03]
    mix = lambda a, b, t: tuple(x + (y - x) * t for x, y in zip(a, b))
    base = K.trunk(ys, [hem, mix(hip, hem, .5), hip, mix(hip, w, .38), mix(hip, w, .92), w], 2.1)

    def folded(x, y, z):
        d = base[0](x, y, z)
        if not pleats:
            return d
        a = np.arctan2(x, z + .02) * pleats / (2 * math.pi)
        t = np.abs((a % 1) - .5) * 2
        return d - deep * (t - .5) * K.step(j['spine'][1] - .06, low, y) * 1.6
    f = K.Field((-.36, low - .06, -.32), (.36, j['spine'][1] + .06, .32), h)
    f.add((folded, np.array(base[1]) - .03, np.array(base[2]) + .03))
    v, q = shell(f, [lambda p: p[:, 1] - top, lambda p: low - p[:, 1]])
    return drape(v, q, body, K.step(top - .05, top - .01, v[:, 1]), frames, grow, stiff, bend, .22), q


def bare(sex, shoes, h=.0085, over=0.0):
    """the body with its shoes, as what the cloth lies on; `over`: what is worn under a top round the hips"""
    f = B.body(sex, h, hands=False, feet=False)
    j = B.JOINTS[sex]
    B.both(f, K.rod(j['wrist'], j['hand'], .026, .022), .01)
    if over:
        rows = np.array(_HULL[sex])[:7]
        f.add(K.trunk(rows[:, 0] + SOLE, rows[:, 1:] + np.array([over, over, -over * .6]) - np.array([.004, .004, -.004]), 2.3), .01)
        B.both(f, B.leg(sex, over), .02)
    shoe(f, sex, shoes)
    v, q = f.mesh()
    return K.smooth(v, q, 2), q


def cut(what):
    """one garment by its name (`m:suit`, `w:flare`, …), draped: vertices, faces"""
    sex, kind = what.split(':')
    if what in TROUSERS:
        return trousers(sex, kind, bare(sex, 'leather' if what in ('m:slacks', 'm:wide') else 'sneaker'))
    if what in SKIRTS:
        return skirt(sex, kind, bare(sex, 'pump'))
    return top(sex, kind, bare(sex, 'leather', over=.010 if TOPS[what]['hem'] < .9 else 0))


if __name__ == '__main__':
    # people_clothes.py -- <folder> <garment> …: drapes them and keeps them there (<sex>-<kind>.npz)
    import time
    out = sys.argv[sys.argv.index('--') + 1]
    for what in sys.argv[sys.argv.index('--') + 2:]:
        t = time.time()
        K.empty_scene()
        v, q = cut(what)
        np.savez(f'{out}/{what.replace(":", "-")}.npz', v=v, q=q)
        print(what, len(v), f'{time.time() - t:.0f} s', v.min(0).round(2), v.max(0).round(2), flush=True)
