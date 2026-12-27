"""
Every shape somebody can wear or carry, laid over by its tubes (people_fit.py), and the list of them all. Clothes come from
people_tops.py and people_bottoms.py, heads from people_head.py, hair from people_hair.py; shoes, hands, bags, masks, glasses
and the telephone are here. A shape is a dict: slot, name, and per tube a `Skin` or a `Sheet`.
"""
import math

import numpy as np

import people_body as B
import people_kit as K
from people_bottoms import bottom, skirt
from people_fit import Cover, Skin, blur, unit
from people_hair import HAIR, hair
from people_head import FACES, UP, fine, head, head_middle, level, skull
from people_ink import BONE, CLASS, HAND, HANG, HEAD, Ink, arm_weights, line, noise, rigid, shares, sexof, shoe_weights, step, within
from people_tops import COLLARS, TOPS, collar, settled, sheet_mesh, top
from people_way import along

SOLE = B.SOLE


# ---- shoes and hands

#: how high a shoe's edge stands over the heel, beside the ankle and over the instep (m, a man's)
EDGE = {'leather': (.090, .072, .106), 'sneaker': (.096, .080, .114), 'pump': (.150, .150, .150), 'boot': (.215, .215, .215)}

#: the share of a shoe's rows that lie within its edge
LIP = .155


def shoe(name):
    """from its edge down over the heel and ahead to the toe; inside the edge it goes down again, dark (the pump: with the foot in it)"""
    sex, kind = name.split(':')
    j, m = B.JOINTS[sex], sex == 'm'
    size = 1.0 if m else .905
    f = K.Field((.03, -.02, -.16), (.18, .30, .26), .0020)
    B.shoe(f, sex, kind, shaft=.20 if kind == 'boot' else None)
    if kind == 'pump':
        # (the bare foot goes up inside the leg as thick as that is there: the one runs into the other without a step)
        o = j['ankle']
        f.add(K.rod(o + (0, -.004, -.006), o + (0, .026, -.005), .0325 * size, .0325 * size), .010)
    v, q = f.mesh()
    v = K.smooth(v, q, 1)
    a, b = j['ankle'], j['ball']
    z1 = v[:, 2].max()
    x = lambda z: b[0] + (z - b[2]) * .05
    back, side, front = (np.array(EDGE[kind]) * size)
    over = lambda z: K.curve([a[2] - .055 * size, a[2] - .005, a[2] + .045 * size], [back, side, front])(np.clip(z, a[2] - .055 * size, a[2] + .045 * size))
    high = max(back, front)
    line_ = [(high, a[2] - .001), (min(.090 * size, high - .012), a[2] - .003), (.056 * size, a[2] + .010), (.044 * size, a[2] + .052 * size), (.031 * size, b[2]), (.022 * size, z1 - .003)]
    ahead = [(0, .0, 1.0), (0, .18, 1.0), (0, .8, .6), (0, 1.0, .1), (0, 1.0, 0), (0, 1.0, 0)]
    c = Cover('shoe', (160, 144), along([np.array([x(z) if z > a[2] + .02 else a[0], y, z]) for y, z in line_], ahead), .20).meet((v, q))
    # (each column begins anew at the edge; within it the sock's ankle comes up out of the shoe)
    lip = LIP * c.h if kind != 'pump' else -1
    row = np.arange(c.h)[:, None]
    if kind != 'pump':
        past = c.P[..., 1] - over(c.P[..., 2])
        first = np.argmax(past <= 0, 0)
        k = np.maximum(first - 1, 0), np.arange(c.w)
        p0, p1 = past[k], past[first, k[1]]
        first = np.where(first > 0, k[0] + p0 / np.maximum(p0 - p1, 1e-9), 0)
        src = first + (row - lip) / (c.h - 1 - lip) * (c.h - 1 - first)
        i = np.clip(np.floor(src).astype(int), 0, c.h - 2)
        f_ = np.clip(src - i, 0, 1)[..., None]
        col = np.arange(c.w)[None]
        P, N = c.P[i, col] * (1 - f_) + c.P[i + 1, col] * f_, c.N[i, col] * (1 - f_) + c.N[i + 1, col] * f_
        edge = P[int(np.ceil(lip))]
        mid = np.array([a[0], 0, a[2] - .002])
        way = (edge - mid) * (1, 0, 1)
        far = np.linalg.norm(way, axis=1)[:, None]
        way = way / far
        tall = .165 * size if kind != 'boot' else high - .030
        thin = .029 * size if kind != 'boot' else .036
        at = lambda r, y_: mid + way * r + np.stack([0 * y_, y_, 0 * y_], -1)[:, :]
        rings = [at(thin * .9, np.full(c.w, tall)), at(thin, np.minimum(edge[:, 1] - .016, tall)), at(far - .009, edge[:, 1] - .014), at(far - .0065, edge[:, 1] - .003), at(far - .003, edge[:, 1] + .001), edge]
        t = np.clip(row[:, 0] / lip, 0, 1)
        inside = np.stack([np.interp(t, [0, .62, .74, .90, .96, 1], [r_[k_, x_] for r_ in rings]) for k_ in range(c.w) for x_ in range(3)], -1).reshape(c.h, c.w, 3)
        within_ = (row < lip)
        c.P = np.where(within_[..., None], inside, P)
        c.N = N
        n = N.copy()
        c.slopes()
        c.N = unit(np.where((row < lip + 1.5)[..., None], c.N, n))
    ink = Ink(c.r.shape)
    y, z = c.P[..., 1], c.P[..., 2]
    thick = {'leather': .026, 'sneaker': .030, 'pump': .022, 'boot': .028}[kind]
    sole = within(y - thick * .86, .0015)
    ink.b = sole
    ink.seam(y - thick * .86, .0014, .45)
    top_ = np.abs(c.P[..., 0] - x(z))
    if kind != 'pump':
        ink.ao *= np.where(row < lip, np.interp(row / lip, [0, .45, .62, .78, .92, 1], [.62, .5, .22, .2, .6, 1]), 1)
        ink.bright *= 1 - .45 * (row < lip * .7)
        ink.seam(np.where(row > lip, over(z) - y - .005, 9), .0008, .14)
    if kind != 'pump':
        # (none of the marks inside)
        y = np.where(row < lip, 0, y)
    if kind == 'sneaker':
        up_ = y > thick
        # (the outsole's own edge; a cap over the toes, the panels the laces hold, one round the heel, a stripe between)
        ink.bright *= 1 - .45 * within(y - .0085, .0015)
        ink.plate(within(np.where(up_, (b[2] + .034) - z - top_ * .55, 9), .0016), .0022, .40)
        stay = np.where(up_ & (z > a[2] + .030) & (z < b[2] + .012), np.maximum(.0125 - top_, top_ - .0290 - .10 * np.clip(b[2] - z, 0, .1)), 9)
        ink.plate(within(stay, .0014), .0020, .40)
        ink.plate(within(np.where(up_, np.maximum(z - (a[2] - .012) - .5 * (y - .045), (y - .074)), 9), .0016), .0020, .35)
        slant = np.where(up_ & (z > a[2] - .010) & (z < b[2] - .004) & (y < .080), np.abs((y - .058) * .80 + (z - (a[2] + .035)) * .52) - .0052, 9)
        stripe = within(slant, .0016) * (top_ > .020)
        ink.c = np.maximum(ink.c, .85 * stripe)
        ink.seam(np.where(top_ > .018, slant, 9), .0008, .16)
        tongue = within(np.where(up_ & (z > a[2] + .020) & (z < b[2] + .010), top_ - .0125, 9), .0016)
        ink.bright *= 1 - .22 * tongue
        lace = (z > a[2] + .040) & (z < b[2] + .004) & up_
        k = within(np.where(lace, top_ - .0195, 9), .0016) * step(.15, .55, np.sin(z * 2 * np.pi / .0135))
        ink.c = np.maximum(ink.c, k)
        ink.h += .0018 * k
        ink.ao *= 1 - .30 * tongue * (1 - k)
        # (padded round the ankle, dark inside)
        ink.seam(np.where(up_, y - .062 - .10 * np.clip(a[2] - z, 0, .1), 9), .0012, .22, .002)
    elif kind == 'leather':
        ink.seam(np.where(y > thick, z - (b[2] + .012), 9), .0010, .25)
        if m:
            # (laced: the two flaps over the tongue)
            up_ = (y > thick) & (z < b[2] - .012) & (z > a[2] + .020)
            ink.plate(within(np.where(up_, top_ - .031, 9), .0016) * (top_ > .006), .0016, .30)
            k = within(np.where(up_, top_ - .015, 9), .0016) * step(.2, .6, np.sin(z * 2 * np.pi / .0125))
            ink.h += .0018 * k
            ink.ao *= 1 - .25 * within(np.where(up_, top_ - .006, 9), .0016) * (1 - k)
        else:
            # (a loafer: the apron's seam, a strap over the instep)
            ink.seam(np.where((y > thick) & (z < b[2] + .030), top_ - .026 + .30 * np.clip(z - b[2] + .005, 0, .1), 9), .0013, .28)
            ink.plate(within(np.where(y > thick, np.abs(z - (b[2] - .030)) - .010, 9), .0014), .0018, .30)
    elif kind == 'pump':
        # the foot's skin above the opening
        ink.c = within(-(y - (thick + .016 + .30 * np.clip(a[2] + .02 - z, 0, .1) + .10 * np.clip(z - b[2] + .01, 0, .1))), .002) * (z < b[2] + .030)
    return dict(slot='shoes', name=name, tubes={'shoe': Skin(c, ink.marks(), closed=(True, True), weigh=shoe_weights(sex))})


def hand(name):
    """`m:rest`: hanging, the fingers a little bent; `m:grip`: round a handle, a shaft, a telephone"""
    sex, kind = name.split(':')
    j, s = B.JOINTS[sex], 1.0 if sex == 'm' else .905
    curl = 1.0 if kind == 'rest' else 2.7
    w = j['wrist']
    tubes = {}
    for part, size in (('palm', (80, 96)), ('thumb', (40, 48))):
        f = K.Field(w + (-.11, -.24, -.07), w + (.08, .05, .16), .0020)
        lines = hand_parts(f, sex, curl, part)
        v, q = f.mesh()
        v = K.smooth(v, q, 1)
        pts, ahead = lines
        c = Cover(part, size, along(pts, ahead), .065).meet((v, q), outside=part == 'palm')
        ink = Ink(c.r.shape)
        t = c.v[:, None]
        if part == 'palm':
            ink.ao *= 1 - .10 * step(.45, .60, t)
        nail = step(.90, .93, t) * (np.abs(c.u[None] - .5) < .18)
        ink.bright += .10 * nail
        # (a little redder over the knuckles and at the tips)
        for at_, how in ((.40, .34), (.66, .24), (.95, .26)) if part == 'palm' else ((.55, .24), (.95, .26)):
            ink.c = np.maximum(ink.c, how * np.exp(-((t - at_) / .055) ** 2) * np.ones(c.r.shape))
        tubes[part] = Skin(c, ink.marks(), closed=(False, True), tight=.22, weigh=arm_weights(sex))
    return dict(slot='hand', name=name, tubes=tubes)


def hand_parts(f, sex, curl, part):
    """the palm with its fingers, or the thumb alone (as people_body.hand builds them); returns the line inside it and its front"""
    j, s = B.JOINTS[sex], 1.0 if sex == 'm' else .905
    w, d = j['wrist'], unit(j['hand'] - j['wrist'])
    ahead = unit(np.array([0, 0, 1.0]) - d * d[2])
    out = np.cross(ahead, d)
    out *= np.sign(out[0])
    at = lambda along_, across, up: w + s * (d * along_ + ahead * across + out * up)
    r = lambda v: v * s
    if part == 'thumb':
        grip = curl > 2
        p = [(.004, .014, -.004), (.052, .045, -.014), (.084, .048, -.022), (.108, .044, -.030)] if not grip else [(.004, .014, -.006), (.050, .038, -.026), (.074, .026, -.046), (.088, .006, -.052)]
        f.add(K.rod(at(*p[0]), at(*p[1]), r(.0125), r(.0112)), .010)
        f.add(K.rod(at(*p[1]), at(*p[2]), r(.0104), r(.0090)), .004)
        f.add(K.rod(at(*p[2]), at(*p[3]), r(.0092), r(.0072)), .004)
        e = np.array(p[3]) + unit(np.array(p[3]) - np.array(p[2])) * .006
        return [at(*p[0]), at(*p[1]), at(*p[2]), at(*e)], ahead
    f.add(K.rod(at(-.035, 0, 0), at(.01, 0, 0), r(.0235), r(.0235)), .01)
    for i, a in enumerate((.029, .010, -.009, -.027)):
        f.add(K.rod(at(.012, a * .55, .001), at(.082 - .004 * abs(i - 1), a, .004), r(.0145), r(.0112 - .0005 * i)), .014)
    f.add(K.egg(at(.038, .026, -.012), (r(.013), r(.026), r(.015))), .014)
    mid = []
    for i, (a, long) in enumerate(((.029, .072), (.010, .080), (-.009, .075), (-.027, .058))):
        p = np.array([.082 - .004 * abs(i - 1), a, .004])
        a0 = np.radians(12 + 4 * i) * curl
        row = [p]
        for k, share in enumerate((.46, .30, .24)):
            q = p + long * share * np.array([np.cos(a0), .02 * (1.5 - i) * (k == 0), -np.sin(a0)])
            f.add(K.rod(at(*p), at(*q), r(.0092 - .0009 * k - .0005 * i), r(.0084 - .0009 * k - .0005 * i)), .004)
            p, a0 = q, a0 + np.radians(26 + 5 * i) * min(curl, 2.2)
            row.append(p)
        mid.append(row)
    m = np.array(mid)
    tip = m[1][3] + unit(m[1][3] - m[1][2]) * .009
    line_ = [np.array([-.020, 0, 0]), np.array([.035, .002, .001]), *(m[:, k].mean(0) for k in (0, 1, 2)), tip * (1, 0, 1) + m[:, 3].mean(0) * (0, 1, 0)]
    return [at(*p) for p in line_], ahead


# ---- what is carried

def box_skin(tube, size, middle_, half, round_=5.0, weigh=None, marks=None, taper=0.0, lean=0.0, bow=0.0, dome=0.0, turn=None, edge=None, open_=0.0, gusset=0.0, crumple=0.0):
    """A bag: a box with soft edges round a vertical line; half = (across, high, along); `dome`: m its top is rounded over; `turn`: its bearing.
    `edge`: how round its edges are (m); `open_`: open above, so far down it is dark; `gusset`: how far its narrow sides are folded in; `crumple`: m of dents."""
    a, h, b = half
    e = min(.018, a * .45) if edge is None else edge
    top_ = max(dome, e)
    vs = [0, .115, .140, .700, .800, .885, 1]
    prof_y = [-h, -h, -h + e, h - top_, h - top_ * .38, h, h]
    inset = [e, e, 0, 0, top_ * .16 if dome else 0, top_ * .85 if dome else e, top_ * .85 if dome else e]
    if not dome:
        prof_y[4] = h - top_
        vs[3:5] = [.700, .860]
    if open_:
        # (its lid is the way down into it)
        prof_y[-1] = h - .07
    m = np.asarray(middle_, float)
    R = np.eye(3) if turn is None else np.array([[math.cos(turn), 0, math.sin(turn)], [0, 1, 0], [-math.sin(turn), 0, math.cos(turn)]])

    def way(v, u):
        th = u * 2 * np.pi - np.pi
        y = np.interp(v, vs, prof_y)
        return m + np.stack([lean * y, y, 0 * y], -1) @ R.T, level(th) @ R.T

    def r(v, u):
        th = u * 2 * np.pi - np.pi
        y = np.interp(v, vs, prof_y) / h
        k = 1 - taper * (y * .5 + .5)
        s = (np.abs(np.sin(th) / (a * k)) ** round_ + np.abs(np.cos(th) / (b * k)) ** round_) ** (-1 / round_)
        bulge = 1 + bow * (1 - y ** 2) * np.abs(np.sin(th)) ** 2
        # (the narrow sides' fold: deepest at its middle, nothing at the bottom)
        bulge = bulge - gusset / b * np.clip(1 - np.abs(np.tan(th)) * b / a, 0, 1) * np.clip(y * .5 + .55, 0, 1) ** .7
        # (its ends are inset by the edge's own radius)
        dent = crumple * (noise(np.broadcast(v, u).shape, (4, 7), 5) + .5 * noise(np.broadcast(v, u).shape, (9, 15), 6)) * step(-1, -.7, y) if crumple and np.broadcast(v, u).ndim == 2 else 0
        return np.maximum(s * bulge + dent - np.interp(v, vs, inset), 0) * np.interp(v, vs, [0, 1, 1, 1, 1, 1, 0])
    c = Cover(tube, size, way).lay(r)
    ink = Ink(c.r.shape)
    if open_:
        # (what one sees from above: a rim, and in it the dark of its inside)
        v_ = c.v[:, None]
        in_ = step(.885 + open_, .885 + open_ + .012, v_) * np.ones(c.r.shape)
        ink.bright *= 1 - .72 * in_
        ink.ao *= 1 - .60 * in_
    if marks:
        marks(ink, (c.P - m) @ R, c)
    return Skin(c, ink.marks(), closed=(True, True), tight=.12, weigh=weigh)


def ribbon(points, outward, wide, thick, weigh, colour=1.0):
    """a strap: `outward` = where its flat side looks, per point"""
    way = along(points, outward)

    def r(v, u):
        th = u * 2 * np.pi - np.pi
        return 1 / np.sqrt((np.sin(th) / wide) ** 2 + (np.cos(th) / thick) ** 2)
    c = Cover('strap', (16, 128), way).lay(r)
    ink = Ink(c.r.shape)
    ink.b += colour
    ink.bright *= 1 - .12 * within(np.abs(np.abs(c.u[None] - .5) - .25) - .10, .05)
    return Skin(c, ink.marks(), tight=.05, weigh=weigh)


def worn(sex, folder, _kept={}):
    """rays against everything a strap can lie on: all tops of a sex without their sleeves, and the bare neck and shoulders"""
    if sex not in _kept:
        _kept[sex] = {'': K.Rays(*skull(sex))}
        for kind in dict.fromkeys(c for n, (c, _) in TOPS.items() if sexof(n) == sex):
            # (as it is drawn, not as the solver left it)
            g = settled(f'{sex}:{kind}', folder)
            arms = np.zeros(len(g.v), bool)
            for k in 'lr':
                arms[g.parts['sleeve_' + k].ravel()] = True
            v, q = g.v, g.q[~arms[g.q].any(1)]
            if COLLARS.get('wcoat' if g.name == 'w:coat' else kind, ('',))[0] == 'lapel':
                # (and over its lapels, not through them)
                v_, q_ = sheet_mesh(collar(g))
                v, q = np.vstack([v, v_]), np.vstack([q, q_ + len(v)])
            _kept[sex][kind] = K.Rays(v, q)
    return _kept[sex]


def beside(sex, folder, bearing, y, high=.10, wide=.12):
    """per top how far from the body's middle it reaches at a bearing (radians), over a bag's height and length"""
    n, t = np.array([math.sin(bearing), 0, math.cos(bearing)]), np.array([math.cos(bearing), 0, -math.sin(bearing)])
    o = np.array([n * .7 + t * a + (0, y + b, 0) for a in np.linspace(-wide, wide, 7) for b in np.linspace(-high, high, 5)])
    out = {}
    for kind, rays in worn(sex, folder).items():
        d = rays.first(o, np.tile(-n, (len(o), 1)))[0]
        if np.isfinite(d).any():
            out[kind] = .7 - float(np.nanmin(d))
    return out


#: where a shoulder bag hangs: behind the right hip, clear of the arm that swings past it
HIP_BAG = math.radians(-128)


def hip_bag(sex, folder):
    """(its height, how far out its back lies on the thinnest top, and per top how much further that one holds it)"""
    y = B.JOINTS[sex]['hip'][1] + .020
    far = beside(sex, folder, HIP_BAG, y)
    near = min(v for k, v in far.items() if k)
    return y, near, {k: v - near for k, v in far.items() if k}


def lie(sex, folder, o, d, off=.005, thin=None, among=None):
    """
    Where a strap lies on whoever wears it: a ray from outside at `o` the way `d` meets the thickest top there is there (they
    differ by a centimetre), `off` m before it; and the way outwards. (Laid over the bare body with room for a coat it stood
    three centimetres off everybody.) `thin`: how far it is the thinnest one instead, as a share of the place (where the game
    moves a strap out itself, by what is worn: `LAYER.out`). `among`: as far out as this share of the tops reach.
    """
    d = unit(np.asarray(d, float))
    o, best, n, least, all_ = np.asarray(o, float), 1.5, None, 0, []
    for kind, rays in worn(sex, folder).items():
        far, tri = rays.first(o[None], d[None])
        if far[0] < best:
            best, n = float(far[0]), rays.normal(int(tri[0]))
        if kind and np.isfinite(far[0]) and far[0] < 1.5:
            least = max(least, float(far[0]))
            all_.append(float(far[0]))
    if among is not None and all_:
        best = float(np.quantile(all_, 1 - among))
    elif thin is not None and least > best:
        best += (least - best) * float(thin(o + d * best))
    if n is None:
        raise SystemExit(f'nothing for a strap to lie on at {o}')
    n = n * -np.sign(np.dot(n, d))
    return o + d * best + n * off, n


def pack_ways(sex):
    """the rays that find where a pack's left strap lies: over the shoulder, down the chest, round the ribs under the arm"""
    s_, k_ = (1, 1) if sex == 'm' else (.9, .928)
    y1 = B.JOINTS[sex]['shoulder'][1] + .035
    ways = [((.104 * s_, y1 + .5, z - turn * .5), (0, -1, turn)) for z, turn in ((-.060, .5), (-.015, .1), (.030, -.4))]
    ways += [((x * s_, yy * k_ + SOLE, .6), (0, 0, -1)) for x, yy in ((.108, 1.390), (.112, 1.330), (.120, 1.270), (.134, 1.215))]
    for a, yy in ((57, 1.168), (76, 1.128), (97, 1.090), (118, 1.052)):
        q = np.radians(a)
        ways.append(((.6 * math.sin(q), yy * k_ + SOLE, .6 * math.cos(q)), (-math.sin(q), 0, -math.cos(q))))
    return ways


def pack_out(sex, folder):
    """per top how much further out than on the thinnest one a pack's straps lie on shoulder and chest, with its lapels (under the arm they draw the cloth in)"""
    o, d = (np.array([w[i] for w in pack_ways(sex)[:7]], float) for i in (0, 1))
    d /= np.linalg.norm(d, axis=1)[:, None]
    far = {k: r.first(o, d)[0] for k, r in worn(sex, folder).items() if k}
    thin = np.nanmax(np.stack(list(far.values())), 0)
    return {k: float(np.nanpercentile(thin - v, 80)) for k, v in far.items()}


def grip(sex):
    """where a hanging hand holds a handle"""
    j, s = B.JOINTS[sex], 1.0 if sex == 'm' else .905
    w, d = j['wrist'], unit(j['hand'] - j['wrist'])
    ahead = unit(np.array([0, 0, 1.0]) - d * d[2])
    out = np.cross(ahead, d)
    out *= np.sign(out[0])
    return w + s * (d * .100 - out * .020), d, ahead, out


def bag(name, folder):
    sex, kind = name.split(':')
    j = B.JOINTS[sex]
    # (what is carried hangs in the right hand)
    g = grip(sex)[0] * (-1, 1, 1)
    hang = rigid('right arm', HANG)
    if kind == 'briefcase':
        mid = g + (0, -.075 - .140, 0)

        def marks(ink, p, c):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            ink.seam(y - .115, .0016, .30)
            ink.plate(within(np.maximum(np.abs(z) - .150, np.abs(y + .030) - .085), .002), .0022, .30)
            ink.seam(np.where(np.abs(z) < .150, y - .040, 9), .0012, .25)
            ink.c = within(np.maximum(np.abs(np.abs(z) - .095) - .009, np.abs(y - .115) - .011), .0015)
        case = box_skin('case', (128, 96), mid, (.042, .140, .195), 6, hang, marks, bow=.10)
        pts = [mid + (0, .135, -.075), mid + (0, .185, -.070), mid + (0, .213, -.030), mid + (0, .213, .030), mid + (0, .185, .070), mid + (0, .135, .075)]
        strap = ribbon(pts, (1.0, 0, 0), .0075, .0075, hang, .6)
    elif kind in ('tote', 'shopper'):
        h = (.055, .165, .165) if kind == 'tote' else (.060, .170, .130)
        mid = g + (0, -.150 - h[1], 0)

        def marks(ink, p, c):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            ink.seam(y - h[1] + .030, .0014, .22)
            if kind == 'tote':
                ink.plate(within(np.maximum(np.abs(z) - .075, np.abs(y + .035) - .070), .002), .0016, .22)
            else:
                # (the turned-in edge above, the fold a hand over the bottom, and a printed band)
                ink.seam(y + h[1] - .070, .0007, .10)
                ink.ao *= 1 - .22 * line(np.where(np.abs(z) > h[2] * .8, x, 9), .0015, .010)
                ink.b = within(np.abs(y + .040) - .034, .001) * .85
        case = box_skin('case', (128, 96), mid, h, 16 if kind == 'shopper' else 5, hang, marks, taper=0 if kind == 'shopper' else -.06, bow=.03 if kind == 'shopper' else .10,
                        edge=.0035 if kind == 'shopper' else .009, open_=.012, gusset=.014 if kind == 'shopper' else 0, crumple=.0012 if kind == 'shopper' else .0050)
        w = .055
        pts = [mid + (0, h[1] - .03, -w), mid + (0, h[1] + .08, -w * .9), mid + (0, h[1] + .148, -.018), mid + (0, h[1] + .148, .018), mid + (0, h[1] + .08, w * .9), mid + (0, h[1] - .03, w)]
        strap = ribbon(pts, (1.0, 0, 0), .010 if kind == 'tote' else .005, .004, hang)
    elif kind == 'shoulder':
        # across the body: the bag behind the right hip, the strap over the left shoulder
        y, near, _ = hip_bag(sex, folder)
        out_, along_ = np.array([math.sin(HIP_BAG), 0, math.cos(HIP_BAG)]), np.array([math.cos(HIP_BAG), 0, -math.sin(HIP_BAG)])
        mid = out_ * (near + .040) + (0, y, 0)
        both_ = lambda p: shares(CLASS['body'], (BONE['chest'], step(y + .12, y + .36, p[:, 1])), (BONE['pelvis'], 1 - step(y + .12, y + .36, p[:, 1])))

        def marks(ink, p, c):
            x, y_, z = p[..., 0], p[..., 1], p[..., 2]
            # (a flap over the front, its edge stitched, and a clasp)
            ink.plate(within(-(y_ + .030 - .25 * np.maximum(np.abs(z) - .09, 0)), .002) * (x < .0), .0030, .35)
            ink.seam(np.where(x < 0, y_ + .024 - .25 * np.maximum(np.abs(z) - .09, 0), 9), .0010, .18)
            ink.c = within(np.maximum(np.abs(z) - .014, np.abs(y_ + .026) - .009), .0015) * (x < 0)
        case = box_skin('case', (128, 96), mid, (.036, .088, .122), 4, rigid('body', BONE['pelvis']), marks, bow=.12, dome=.022, turn=math.pi / 2 + HIP_BAG)
        # the strap lies in the plane through the shoulder and the bag, taut over what is hollow there
        ends = [mid + (0, .066, 0) + along_ * s_ * .100 for s_ in (1, -1)]
        over = .106 if sex == 'm' else .094
        top_, _ = lie(sex, folder, (over, y + 1.1, -.01), (0, -1, 0), .004)
        a_ = unit(mid - top_)
        t_ = unit(along_ - a_ * np.dot(along_, a_))
        t_ = t_ * np.sign(t_[2])
        c_ = (top_ + mid) / 2
        # (what `vertex()` moves with the bag, and by how much; before the chest it goes over lapels)
        moves = lambda p: step(.03, -.09, p[0] + .6 * p[2])
        rim = [ends[0], ends[1], top_]
        for q in np.radians(np.arange(0, 360, 9)):
            e = a_ * math.cos(q) + t_ * math.sin(q)
            if np.dot(e, unit(mid - c_)) > .80:
                continue
            p_, n_ = lie(sex, folder, c_ + e * .9, -e, 0, moves)
            rim.append(p_ + n_ * (.005 + .014 * step(.02, .07, p_[2])))
        flat = np.array([[np.dot(p - c_, a_), np.dot(p - c_, t_)] for p in rim])
        from scipy.spatial import ConvexHull
        loop = flat[ConvexHull(flat).vertices]
        turn_ = np.unwrap(np.arctan2(loop[:, 1], loop[:, 0]))
        # from the end before the body up over the shoulder to the one behind it
        at = [np.arctan2(flat[i, 1], flat[i, 0]) % (2 * np.pi) for i in (0, 1)]
        first, last = (at[0], at[1]) if at[0] < at[1] else (at[1], at[0])
        order_ = np.argsort(turn_ % (2 * np.pi))
        ang, rad = (turn_ % (2 * np.pi))[order_], loop[order_]
        keep = (ang > first + .02) & (ang < last - .02)
        path = np.vstack([flat[0 if at[0] < at[1] else 1], rad[keep], flat[1 if at[0] < at[1] else 0]])
        far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        # (its corners are few: between two of them the taut strap is straight, not an arc round the middle)
        taut = np.stack([np.interp(np.linspace(0, far[-1], 700), far, path[:, k]) for k in (0, 1)], -1)
        path = np.stack([np.interp(np.linspace(0, far[-1], 34), far, path[:, k]) for k in (0, 1)], -1)
        for _ in range(3):
            path[1:-1] = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4
        # (rounding cut the bend over the shoulder short, and the strap went through every jacket there: out again)
        round_ = np.arctan2(taut[:, 1], taut[:, 0]) % (2 * np.pi)
        far = np.argsort(round_)
        need = np.interp(np.arctan2(path[:, 1], path[:, 0]) % (2 * np.pi), round_[far], np.linalg.norm(taut, axis=1)[far])
        path *= np.maximum(1, (need + .002) / np.linalg.norm(path, axis=1))[:, None]
        way_ = np.gradient(path, axis=0)
        side = np.stack([way_[:, 1], -way_[:, 0]], -1)
        side *= np.sign((side * path).sum(1))[:, None]
        pts = [c_ + a_ * p[0] + t_ * p[1] for p in path]
        # (flat on whoever wears it: on the slope from the neck to the shoulder it leans with it, or its inner edge is in the cloth)
        lies = np.array([unit(a_ * n_[0] + t_ * n_[1]) for n_ in side])
        for k in range(2, len(pts) - 2):
            e = unit(a_ * path[k, 0] + t_ * path[k, 1])
            n_ = lie(sex, folder, c_ + e * .9, -e, 0)[1]
            lies[k] = unit(lies[k] * .25 + n_ - unit(way_[k, 0] * a_ + way_[k, 1] * t_) * np.dot(n_, unit(way_[k, 0] * a_ + way_[k, 1] * t_)))
        for _ in range(4):
            lies[1:-1] = lies[:-2] + 2 * lies[1:-1] + lies[2:]
            lies /= np.linalg.norm(lies, axis=1)[:, None]
        strap = ribbon(pts, lies, .015, .0035, both_)
    else:
        big = kind == 'cube'
        h = (.150, .225, .078) if not big else (.200, .215, .150)
        y1 = j['shoulder'][1] + .035
        back = -(.140 if sex == 'm' else .128)
        mid = np.array([0, y1 - h[1], back - h[2]])

        def marks(ink, p, c):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            rear = z < 0
            if big:
                ink.seam(np.where(rear, y - h[1] + .055, 9), .0020, .35)
                ink.c = within(np.abs(y + .060) - .013, .002)
                for s in (1, -1):
                    ink.seam(np.where(rear, x - s * (h[0] - .022), 9), .0016, .25)
            else:
                ink.plate(within(np.where(rear, np.maximum(np.abs(x) - .115, np.abs(y + .085) - .105), 9), .002), .0040, .40)
                ink.seam(np.where(rear, np.maximum(np.abs(x) - .110, 0) + np.abs(y - .010), 9), .0016, .35)
                d = np.where(rear, y - (h[1] - .070) - .35 * np.maximum(np.abs(x) - .08, 0) * -1, 9)
                ink.seam(d, .0020, .40)
                ink.c = within(np.where(rear, np.maximum(np.abs(x - .095) - .004, np.abs(y - .0) - .016), 9), .0012)
        case = box_skin('case', (128, 96), mid, h, 3.4 if not big else 9, rigid('body', BONE['chest']), marks, taper=.12 if not big else 0, dome=0 if big else .085)
        pts, out = [], []
        s_ = 1 if sex == 'm' else .9
        # up from the pack over the left shoulder, down the chest, round the ribs under the arm to the pack's lower corner, behind
        # the back, and the same on the right
        left = [((.085 * s_, y1 - .040, back - .010), (0, .5, -1))]
        # (on the thinnest top there is: over a thicker one the game moves it out, `pack_out`)
        # (under the arm nothing moves it, and there a knit stands three centimetres further out than a shirt: laid on the shirt the strap went
        # into every thicker top and ended in the middle of the chest. There it lies as most tops reach; the arm hides the gap over a thin one)
        left += [lie(sex, folder, o, d, thin=lambda p: 1.0) if k < 7 else lie(sex, folder, o, d, among=.72) for k, (o, d) in enumerate(pack_ways(sex))]
        left.append((np.array([.120 * s_, y1 - .375, back - .004]), np.array([0, 0, -1.0])))
        # (one long curve: from ray to ray it had a corner at each)
        path, face = (np.array([w[k] for w in left], float) for k in (0, 1))
        far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        at = np.linspace(0, far[-1], 34)
        path, face = (np.stack([np.interp(at, far, m[:, k]) for k in range(3)], -1) for m in (path, face))
        for _ in range(7):
            path[1:-1], face[1:-1] = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4, (face[:-2] + 2 * face[1:-1] + face[2:]) / 4
        # (rounded so often it cut the bend over the shoulder short and lay a centimetre deep in every top: out again, on the thinnest one there is)
        for turn in range(3):
            for k in range(3, 31):
                n_ = unit(face[k])
                if path[k, 2] > -.075 and path[k, 1] > y1 - .27:
                    path[k] += n_ * max(0, np.dot(lie(sex, folder, path[k] + n_ * .25, -n_, 0, lambda p: 1.0)[0] - path[k], n_) + .003)
            if turn < 2:
                path[1:-1] = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4
        left = [(p_ + unit(n_) * .0035 * min(1, 4 * min(k, 33 - k) / 33), unit(n_)) for k, (p_, n_) in enumerate(zip(path, face))]
        for p, n_ in left:
            pts.append(np.asarray(p, float)), out.append(np.asarray(n_, float))
        flip = np.array([-1, 1, 1])
        for p, n_ in left[::-1]:
            pts.append(np.asarray(p, float) * flip), out.append(np.asarray(n_, float) * flip)
        strap = ribbon(pts, np.array(out), .020, .005, rigid('body', BONE['chest']))
    return dict(slot='bag', name=name, tubes={'case': case, 'strap': strap})


def mask(name):
    sex = sexof(name)
    h0, S = head_middle(sex), 1 if sex == 'm' else .94
    j = B.JOINTS[sex]['head']

    def way(v, u):
        th = (u - .5) * 2 * 1.42
        # (highest on the bridge of the nose, deepest under the chin; its sides end before the ears, where only the loops go on)
        nose = np.exp(-(th / .26) ** 2)
        y = j[1] + S * (-.047 - .004 * nose + (.080 + .014 * nose - .006 * step(.35, .95, np.abs(th))) * v)
        ear, end = step(.98, 1.14, np.abs(th)), step(.45, 1.0, np.abs(th))
        mid = j[1] + S * (.002 + .010 * step(1.0, 1.35, np.abs(th)))
        y = mid + (y - mid) * (1 - .22 * end) * (1 - .92 * ear)
        return np.stack([0 * y, y, 0 * y + h0[2]], -1), level(th)
    # (one mask for all of them, over whichever face stands out furthest at each place: over the first and the old one alone the
    # broader cheeks came through it; it is stretched from the tip of the nose to the cheeks and the chin, and shows nothing of
    # what lies between)
    c, *others = (Cover('mask', (96, 64), way, .22).meet(fine(q)) for q in FACES if sexof(q) == sex)
    face = np.max([c.r, *(o.r for o in others)], 0)
    out = face
    for axis, n in ((0, 9), (1, 4)):
        out = np.max([np.take(out, np.clip(np.arange(out.shape[axis]) + i, 0, out.shape[axis] - 1), axis) for i in range(-n, n + 1)], 0)
    c.lay(np.maximum(blur(out, 6, 3, False), face + .0015) + .0030)
    ink = Ink(c.r.shape)
    # (the pleats are folded at the sides and open over the nose and the mouth; a wire along the top)
    th = np.abs(c.u[None, :] - .5) * 2 * 1.42
    held = (.18 + .82 * step(.20, .95, th)) * (1 - step(.98, 1.08, th))
    for q in (.36, .56, .75):
        d = (c.v[:, None] - q) * .09 * np.ones_like(c.r)
        ink.h += .0009 * held * step(-.004, .004, d)
        ink.ao *= 1 - .10 * held * line(d, .0006, .003)
    ink.seam((c.v[:, None] - .93) * .09 * np.ones_like(c.r), .0004, .06)
    ink.ao *= 1 - .12 * line(th - 1.0, .02, .05)
    return dict(slot='face', name=name, tubes={'mask': Skin(c, ink.marks(), weigh=rigid('head', HEAD), tight=.2)})


def glasses(name):
    """a wire: from the left ear to the hinge, round the glass (twelve corners), over the nose, and the same on the right"""
    sex = sexof(name)
    j, S = B.JOINTS[sex]['head'], np.array([1, 1, 1]) if sex == 'm' else np.array([.945, .930, .942])
    # (a glass is 47 × 36 mm, a little fuller above; it lies round the face)
    turn = np.radians(24 - 30 * np.arange(13))
    x, y = .0375 + .0235 * np.sign(np.cos(turn)) * np.abs(np.cos(turn)) ** .82, .0550 + .0178 * np.sign(np.sin(turn)) * np.abs(np.sin(turn)) ** .82
    front = lambda x: .0945 - 5.0 * (x - .0125) ** 2
    ring = np.stack([x, y, front(x)], -1)
    nose = ring[8]
    half = np.array([(.0765, .0600, .000), *ring, ring[-1], nose, nose, ])
    pts = j + S * np.concatenate([half, half[::-1] * (-1, 1, 1)])
    # (over to the nose the line goes unseen: as thick as nothing)
    thick = np.r_[1, np.ones(13), 0, 0, 1]
    thick = .00135 * np.r_[thick, thick[::-1]]
    n = len(pts) - 1
    T = unit(np.array([pts[min(i + 1, n)] - pts[max(i - 1, 0)] for i in range(n + 1)]))

    def way(v, u):
        s = v * n
        i = np.minimum(np.floor(s).astype(int), n - 1)
        f = (s - i)[..., None]
        t = unit(T[i] * (1 - f) + T[i + 1] * f)
        th = u * 2 * np.pi - np.pi
        Z = np.broadcast_to(np.array([0, 0, 1.0]), t.shape)
        Z = unit(Z - t * np.sum(Z * t, -1)[..., None] + np.array([1e-4, 0, 0]))
        return pts[i] * (1 - f) + pts[i + 1] * f, np.cross(Z, t) * np.sin(th)[..., None] + Z * np.cos(th)[..., None]
    c = Cover('wire', (16, 160), way).lay(lambda v, u: np.interp(v, np.linspace(0, 1, n + 1), thick) + 0 * u)
    ink = Ink(c.r.shape)
    ink.b += 1
    return dict(slot='face', name=name, tubes={'wire': Skin(c, ink.marks(), weigh=rigid('head', HEAD), tight=.02)})


def telephone(name):
    sex = sexof(name)
    g, d, ahead, out = grip(sex)
    mid = g + d * -.012 - out * .004 + ahead * .012
    half = (.0368, .0045, .0745)

    # (its eight columns: two at each of its corners)
    c0 = math.atan2(half[0], half[2])
    near, far = .067, .034
    at = np.array([c0 - math.pi - near, c0 - math.pi + far, -c0 - far, -c0 + near, c0 - near, c0 + far, math.pi - c0 - far, math.pi - c0 + near, c0 + math.pi - near])

    def round_(u):
        return np.interp(np.asarray(u) * 8, np.arange(9), at)

    def way(v, u):
        th = round_(u)
        y = np.interp(v, [0, .24, .26, .74, .76, 1], [-1, -1, -.9, .9, 1, 1]) * half[1]
        return mid - out * y[..., None], d * np.sin(th)[..., None] + ahead * np.cos(th)[..., None]

    def r(v, u):
        th = round_(u)
        s = (np.abs(np.sin(th) / half[0]) ** 24 + np.abs(np.cos(th) / half[2]) ** 24) ** (-1 / 24)
        return s * np.interp(v, [0, .24, .76, 1], [0, 1, 1, 0])
    c = Cover('thing', (64, 64), way).lay(r)
    ink = Ink(c.r.shape)
    p = c.P - mid
    a, b = np.abs(p @ d), np.abs(p @ ahead)
    ink.b = within(np.maximum(a - half[0] + .003, b - half[2] + .004), .0012) * (c.v[:, None] < .25)
    return dict(slot='thing', name=name, tubes={'thing': Skin(c, ink.marks(), closed=(True, True), weigh=rigid('arm', HAND), tight=.02)})


#: everything there is, slot by slot, in the order the game numbers it (0 = nothing)
SHAPES = {
    'head': [*FACES, *(f'{n}-under' for n in FACES)],
    'hair': list(HAIR),
    'top': list(TOPS),
    'hand': ['m:rest', 'm:grip', 'w:rest', 'w:grip'],
    'bottom': ['m:slacks', 'm:jeans', 'm:wide', 'm:tapered', 'w:slim', 'w:straight', 'w:flow', 'w:bare'],
    'skirt': ['w:flare', 'w:tight', 'w:pleats', 'w:long'],
    'shoes': ['m:leather', 'm:sneaker', 'w:pump', 'w:sneaker', 'w:leather', 'w:boot'],
    'bag': ['m:briefcase', 'm:tote', 'm:shoulder', 'm:pack', 'm:cube', 'm:shopper', 'w:tote', 'w:shoulder', 'w:pack', 'w:shopper'],
    'face': ['m:mask', 'w:mask', 'm:glasses', 'w:glasses'],
    'thing': ['m:telephone', 'w:telephone'],
}


def garments():
    """what has to be settled (people_cut.py) before the shapes can be laid"""
    return list(dict.fromkeys([*(f'{sexof(n)}:{c}' for n, (c, _) in TOPS.items()), *SHAPES['bottom'], *SHAPES['skirt']]))


def make(slot, name, folder):
    if slot == 'head':
        return head(name)
    if slot == 'hair':
        return hair(name)
    if slot == 'top':
        return top(name, folder)
    if slot == 'hand':
        return hand(name)
    if slot == 'bottom':
        return bottom(name, folder)
    if slot == 'skirt':
        return skirt(name, folder)
    if slot == 'shoes':
        return shoe(name)
    if slot == 'bag':
        return bag(name, folder)
    if slot == 'face':
        return mask(name) if name.endswith('mask') else glasses(name)
    return telephone(name)
