"""
Hair: a shell round the head whose edges run out in the tips of its locks or in single hairs, and over it a hundred and more
loose locks (`locks`): flat strips, two edges each, that follow the shell down from their roots, lift off it and go on past its
end. They break the outline and the light, as hair does; their picture is of single hairs, thinner to the tip.
"""
import numpy as np

import people_body as B
import people_kit as K
from people_fit import INSIDE, LEVELS, SPLIT, Cover, Skin, blur, unit
from people_head import OVER_EAR, UP, head_middle, level, skull, within_hair
from people_ink import Ink, head_weights, line, noise, sexof, within
from people_way import along

step = K.step

TOP = .1 * np.pi / 2
#: which way from the head's middle the hair is tied (as `BAND` and `BUN` in `PeopleView.ts`)
POLES = {'pony': (0, .41, -.912), 'bun': (0, .80, -.60)}


def hair_way(sex, low, opening):
    """low: the lowest edge, one number or (before, beside, behind); the opening of the face closes at `SPLIT`"""
    h0 = head_middle(sex)
    op = K.curve([q[0] for q in opening], [q[1] for q in opening])
    ends = K.curve([0, .5, 1], [low, low, low] if np.ndim(low) == 0 else low)
    top = opening[-1][0]

    def rise(v, u):
        lo = ends(np.clip(1 - np.abs(np.asarray(u, float) - .5) * 2, 0, 1))
        return np.where(v < SPLIT, lo + (top - lo) * v / SPLIT, top + (TOP - top) * (v - SPLIT) / (1 - SPLIT))

    def way(v, u):
        g = rise(v, u)
        a = np.where(v < SPLIT - 1e-6, op(g), 0)
        th = a + u * (2 * np.pi - 2 * a)
        e = np.maximum(g, 0) / .10
        D = level(th) * np.cos(e)[..., None] + UP * np.sin(e)[..., None]
        O = h0 + np.stack([0 * g, np.minimum(g, 0), 0 * g], -1)
        return O, D

    def place(v, u):
        g = rise(v, u)
        return np.where(v < SPLIT - 1e-6, op(g), 0) * (1 - 2 * u) + 2 * np.pi * u, g
    way.place = place
    return way


def crown_of(q):
    """how high the opening of the face goes"""
    return q['open'][-1][0]


def by_side(th, front, side, back):
    c = np.cos(th)
    f, b = np.clip(c, 0, 1) ** 1.4, np.clip(-c, 0, 1) ** 1.4
    return front * f + back * b + side * (1 - f - b)


def lump(P, size, seed, turns=10):
    """soft lumps all round a head (about −1.6 … 1.6), `size` (m, by axis) from one to the next"""
    rng, out = np.random.default_rng(seed), 0
    for _ in range(turns):
        d = unit(rng.normal(size=3)) / np.asarray(size, float)
        out = out + np.sin(P @ d * 2 * np.pi + rng.uniform(0, 2 * np.pi))
    return out / np.sqrt(turns / 2)


#: Each: lowest edge, the opening of the face by height, thickness (m) before, beside, behind by height, locks (how many,
#: how deep), tufts (how far one from the next, how high), how far the lower part falls free, seed. `fringe`, `ends`: how
#: broad the locks are whose tips end over the forehead and at the bottom, and how far up the gaps between them reach;
#: without: the hair ends in single hairs, over `thins` m.
SHORT = (-.08, -.02, .03, .088, .115, TOP)
HAIR = {
    'm:short': dict(loose=(130, (.022, .040), .011, .0050, (.028, .150), .25, .5), low=-.082, open=OVER_EAR, g=SHORT, front=(.004, .004, .006, .012, .030, .031), side=(.001, .003, .007, .021, .028, .031), back=(.001, .003, .010, .024, .029, .031), locks=(15, .0030), tuft=(.050, .0060), seed=1, thins=.009),
    'm:parted': dict(loose=(130, (.035, .065), .013, .0048, (.020, .150), .30, .35), low=-.082, open=OVER_EAR, g=SHORT, front=(.004, .004, .006, .015, .036, .034), side=(.001, .004, .009, .024, .031, .034), back=(.001, .005, .013, .026, .031, .034), locks=(13, .0030), tuft=(.070, .0030), seed=2, part=.45, thins=.009),
    'm:messy': dict(loose=(150, (.040, .075), .014, .0095, (-.010, .150), .45, .5), low=-.088, open=[(-.088, 2.30), (-.050, 2.05), (-.018, 1.90), (.000, 1.66), (.012, 1.28), (.024, 1.00), (.033, .66), (.038, .0)], g=(-.09, -.02, .03, .07, .11, TOP), front=(.006, .009, .013, .022, .034, .035), side=(.003, .012, .021, .028, .034, .035), back=(.003, .012, .022, .029, .034, .035), locks=(12, .0045), tuft=(.052, .0070), seed=3, fringe=(.017, .017), ends=(.014, .010)),
    'm:thin': dict(loose=(60, (.015, .030), .010, .0030, (-.030, .045), .3, .3), low=-.080, open=[(-.080, 2.40), (-.045, 2.12), (.010, 1.99), (.024, 1.88), (.034, 1.50), (.060, 1.14), (.085, .95), (.104, .70), (.116, .0)], g=(-.08, -.02, .03, .07, .11, TOP), front=(.002, .003, .003, .003, .004, .005), side=(.001, .005, .009, .009, .006, .005), back=(.001, .006, .011, .011, .007, .005), locks=(20, .0012), tuft=(.05, .0012), seed=4, thins=.026),
    'w:bob': dict(loose=(130, (.060, .110), .015, .0050, (-.070, .135), .9, .12), low=-.118, open=[(-.118, .86), (-.06, .78), (.0, .80), (.024, .74), (.034, .46), (.040, .0)], g=(-.12, -.04, .02, .07, .11, TOP), front=(.012, .014, .014, .018, .024, .025), side=(.014, .020, .023, .024, .025, .025), back=(.012, .024, .028, .027, .025, .025), locks=(15, .0024), tuft=(.080, .0022), seed=5, falls=.9, fringe=(.015, .008), ends=(.016, .006)),
    'w:medium': dict(loose=(140, (.080, .140), .016, .0070, (-.110, .130), .8, .2), low=(-.165, -.128, -.190), open=[(-.185, 1.05), (-.12, .84), (-.04, .78), (.000, .80), (.030, .80), (.052, .72), (.070, .54), (.084, .32), (.092, .0)], g=(-.19, -.10, -.02, .06, .11, TOP), front=(.012, .012, .012, .014, .024, .027), side=(.022, .020, .020, .022, .026, .027), back=(.034, .026, .026, .027, .027, .027), locks=(12, .0034), tuft=(.080, .0030), seed=6, falls=.9, part=.18, thins=.007, ends=(.018, .022)),
    'w:long': dict(loose=(140, (.110, .190), .017, .0070, (-.240, .125), .9, .12), low=-.330, open=[(-.330, 1.95), (-.22, 1.72), (-.14, 1.22), (-.06, .82), (.016, .84), (.030, .58), (.040, .0)], g=(-.33, -.22, -.13, -.04, .05, TOP), front=(.012, .012, .012, .012, .016, .026), side=(.012, .010, .012, .019, .022, .026), back=(.068, .054, .028, .027, .026, .026), locks=(13, .0030), tuft=(.090, .0024), seed=7, falls=.95, fringe=(.015, .012), ends=(.018, .036)),
    'w:tied': dict(loose=(34, (.025, .050), .005, .0030, (-.030, .030), .7, .20), low=-.062, open=[(-.062, 2.60), (-.030, 2.10), (.008, 1.98), (.024, 1.90), (.032, 1.44)] + OVER_EAR[5:], g=(-.06, -.02, .03, .07, .11, TOP), front=(.002, .003, .004, .006, .011, .014), side=(.002, .004, .006, .008, .012, .014), back=(.004, .007, .010, .013, .014, .014), locks=(34, .0022), tuft=(.070, .0018), seed=8, tail='pony', thins=.018, part=.32),
    'w:bun': dict(loose=(34, (.025, .045), .005, .0035, (-.030, .030), .6, .3), low=-.062, open=[(-.062, 2.60), (-.030, 2.10), (.008, 1.98), (.024, 1.90), (.032, 1.44)] + OVER_EAR[5:], g=(-.06, -.02, .03, .07, .11, TOP), front=(.002, .003, .005, .008, .014, .017), side=(.002, .004, .007, .010, .015, .017), back=(.004, .007, .010, .014, .017, .017), locks=(30, .0022), tuft=(.070, .0018), seed=9, tail='bun', thins=.018),
    'w:perm': dict(loose=(150, (.035, .065), .015, .0110, (-.050, .140), .5, .9), low=-.088, open=[(-.088, 1.95), (-.05, 1.50), (-.02, 1.22), (.02, 1.04), (.044, .92), (.056, .70), (.064, .38), (.068, .0)], g=(-.09, -.02, .03, .07, .11, TOP), front=(.008, .012, .016, .022, .032, .034), side=(.010, .022, .028, .032, .034, .034), back=(.010, .022, .031, .035, .035, .034), locks=(11, .0060), tuft=(.040, .0050), seed=10, curls=1, fringe=(.016, .012), ends=(.016, .010)),
    'm:cap': dict(low=-.082, open=[(-.082, 2.42), (-.045, 2.12), (.008, 2.00), (.018, 1.90), (.024, 1.55), (.029, 1.1), (.033, .6), (.035, .0)], g=(-.08, -.02, .03, .07, .11, TOP), front=(.004, .004, .008, .016, .022, .024), side=(.001, .005, .011, .016, .022, .024), back=(.001, .006, .014, .018, .023, .024), locks=(17, .0018), seed=11, tail='visor', cap=.036),
    'w:beanie': dict(low=-.160, open=[(-.160, 1.10), (-.10, .86), (-.03, .86), (.018, .94), (.028, .74), (.035, .45), (.038, .0)], g=(-.16, -.06, .02, .05, .11, TOP), front=(.010, .010, .010, .016, .022, .036), side=(.016, .018, .020, .024, .026, .036), back=(.020, .022, .024, .026, .030, .038), locks=(12, .0030), seed=12, falls=.9, cap=.036, knit=1, ends=(.018, .022)),
}


#: texels of a head of hair: across, down
HAIR_SQUARE = (448, 256)


def hair(name):
    """
    Hair is a shell round the head that ends where its texels are marked (`b`, the game leaves those pixels out): in the
    tips of its locks, or in single hairs over a scalp of the hair's own colour (`head`). `c`: a hat, a hair tie.
    """
    sex = sexof(name)
    q = HAIR[name]
    way = hair_way(sex, q['low'], q['open'])
    c = Cover('hair', HAIR_SQUARE, way, .40).meet(skull(sex, False))
    lowest = np.min(q['low'])
    th, g = (np.array(a) for a in np.broadcast_arrays(*way.place(c.v[:, None], c.u[None])))
    bottom = np.broadcast_to(way.place(np.zeros((1, 1)), c.u[None])[1], g.shape)
    skin = c.r.copy()
    thick = by_side(th, *(K.curve(q['g'], q[k])(g) for k in ('front', 'side', 'back')))
    r = skin + thick
    if q.get('falls'):
        # hair that hangs falls straight from where the head is widest
        at = np.abs(g - .006).argmin(0)
        wide = (skin + thick)[at[0]] if np.ndim(at) == 0 else np.array([(skin + thick)[at[k], k] for k in range(c.w)])
        long = step(.0, -.05, g)
        r = r * (1 - long * q['falls']) + np.maximum(wide[None] * .97, r) * long * q['falls']
    ink = Ink(r.shape)
    u, v = c.u[None], c.v[:, None]
    rng = np.random.default_rng(q['seed'])
    crown, fringe = crown_of(q), q.get('fringe')
    # locks: ridges that run down from the crown, no two alike, each with a way of its own
    n, deep = q['locks']
    # (long smooth hair bends less: it would lie in rings)
    warp = (1.15 * noise(r.shape, (4, 7), q['seed']) + .4 * noise(r.shape, (9, 13), q['seed'] + 1)) * (.42 if q.get('falls') else 1)
    # (they run down from the crown; what is tied back runs to its band)
    run = th
    if q.get('tail') in POLES:
        d, pole = c.O + c.D * r[..., None] - head_middle(sex), np.array(POLES[q['tail']])
        run = np.arctan2(d[..., 0], d @ np.array([0, -pole[2], pole[1]]))
        warp = warp * .5
    # (no two alike: soft swellings of three sizes, broad ones over a finger's breadth, and where two meet a narrow furrow. Even
    # ridges with sharp valleys between them looked carved)
    a = run * n / (2 * np.pi) + warp + rng.uniform()
    k_, f_ = np.floor(a).astype(int), a - np.floor(a)
    own, off = rng.uniform(.25, 1.0, 97), rng.uniform(-.22, .22, 97)
    f_ = np.clip((f_ + off[k_ % 97] * 4 * f_ * (1 - f_)), 0, 1)
    ridge = ((4 * f_ * (1 - f_)) ** .5 - .78) * own[k_ % 97]
    strips = lambda cells, seed: noise(r.shape, cells, seed) if run is th else np.interp(np.angle(np.exp(1j * (run + .25 * warp))), np.linspace(-np.pi, np.pi, 1024), noise((1, 1024), (1, cells[1]), seed)[0])
    ridge2 = .55 * strips((4, 34), q['seed'] + 90) + .40 * strips((5, 84), q['seed'] + 91)
    fade = step(TOP, TOP - .05, g) * (.35 + .65 * step(-.02, .03, thick - .006) + .3)
    size, high = q.get('tuft', (.05, 0))
    # (tufts: what breaks the outline)
    P = c.O + c.D * r[..., None]
    tuft = lump(P, (size, size, size * 1.5), q['seed'] + 31) + .45 * lump(P, (size * .42, size * .5, size * .6), q['seed'] + 32)
    r = r + high * tuft * step(.003, .016, thick)
    ink.bright *= 1 + .10 * tuft.clip(-1.5, 1.5) * min(high / .004, 1)
    if q.get('curls'):
        curl = noise(r.shape, (11, 17), 21) + .6 * noise(r.shape, (19, 29), 22)
        r = r + deep * curl * fade
        ink.ao *= 1 + .22 * curl.clip(-1, 0)
    else:
        r = r + deep * (.50 * ridge + .38 * ridge2) * fade
        ink.ao *= 1 - .22 * np.exp(-(ridge + .78 * own[k_ % 97]) / .14) * fade
    if 'part' in q:
        # a parting: a line from the front to the crown
        d = (np.angle(np.exp(1j * (th - q['part'])))) * np.cos(np.clip(g, 0, TOP) / .10) * .09
        up = step(.070, .092, g) * (np.cos(th) > 0)
        r = r - (.010 if not q.get('tail') else .004) * np.exp(-(d / .010) ** 2) * up
        ink.ao *= 1 - .35 * line(d, .0008, .004) * up
    cap = q.get('cap')
    hat = None
    if cap:
        edge = .10 * np.arctan2(cap + .003 * np.cos(th), .0885 + .0165 * np.cos(th) ** 2) if not q.get('knit') else cap + .004 * np.cos(th)
        hat = step(-.002, .002, g - edge)
        smooth_ = skin + K.curve([0, .06, TOP], [.007, .0125, .0145] if not q.get('knit') else [.013, .020, .042])(np.clip(g, 0, TOP))
        if not q.get('knit'):
            # (its front stands up stiffly)
            smooth_ = smooth_ + .008 * np.exp(-(np.angle(np.exp(1j * th)) / .75) ** 2) * np.exp(-((g - .088) / .034) ** 2)
        r = np.where(hat > .5, smooth_, np.minimum(r, smooth_ - .003 + .02 * step(edge, edge - .03, g)))
    # how the edges lie: hair combed off the face rises from its line, a fringe hangs a finger's breadth before the skin
    rim = np.minimum(u, 1 - u)
    if hat is None:
        # (combed off the face it rises from its line over a hand's breadth, not as a ledge)
        away_ = within_hair(th, g, q['open'])
        close = step(-.001, .024, away_) if fringe else step(-.002, .050, away_) ** .7
        lie = .0070 * step(1.05, .5, np.abs(np.angle(np.exp(1j * th)))) if fringe else .0015
        r = np.where(g > -.02, skin + lie + np.maximum(r - skin - lie, 0) * np.maximum(close, step(-.02, -.06, g)), r)
    c.lay(np.maximum(r, skin + .001))
    # single hairs, as far as a texel shows them
    fine = noise(r.shape, (6, 160), q['seed'] + 40) * .6 + noise(r.shape, (10, 72), q['seed'] + 60) * .5
    # (combed back off the face it lies in strands: smooth it would be a cap)
    ink.h += (.0014 if q.get('tail') in ('pony', 'bun') else .0008) * fine
    ink.bright *= 1 + (.36 if q.get('tail') in ('pony', 'bun') else .26) * fine
    if not q.get('curls'):
        # the locks' backs catch the light, and round the crown runs the band where straight hair shines
        ink.bright *= 1 + (.22 * np.clip(ridge + .2, -.4, .5) + .10 * ridge2.clip(-1.2, 1.2)) * fade
        ink.bright *= 1 + .45 * np.exp(-((g - .104 - .010 * warp) / .017) ** 2) * (.75 + .5 * fine).clip(0, 1.4)
    # ---- where it ends
    side_, away = np.abs((th + np.pi) % (2 * np.pi) - np.pi), within_hair(th, g, q['open'])

    def tips(size, long_, seed):
        """how far up the gaps between the locks' ends reach"""
        def locks(size, seed):
            # (they lie a little aslant, and run out in points)
            at = (th * .088 + .22 * g) / size + .8 * noise(r.shape, (3, 9), seed)
            k = np.floor(at).astype(int)
            lock, one = np.abs(at - k - .5) * 2, np.random.default_rng(seed + 4).uniform(.25, 1, 128)
            # (and no two locks are of one length)
            return one[k % 128] * lock ** 1.15 + .45 * np.random.default_rng(seed + 8).uniform(0, 1, 128)[k % 128]
        return long_ * (.72 * locks(size, seed) + .42 * locks(size * .37, seed + 50))
    single = .40 * noise(r.shape, (6, 160), q['seed'] + 21) + .25 * noise(r.shape, (11, 78), q['seed'] + 22)
    bare = lambda d, over_: step(.42, -.42, d / over_ - .5 + single)
    if fringe:
        front = step(1.05, .62, side_)
        cut = step(.0034, -.0034, away - tips(*fringe, q['seed'] + 5) * front - .0025 * (1 - front) - .0036 * fine)
        if 'thins' in q:
            cut = cut * front + bare(away, q['thins']) * (1 - front)
    else:
        cut = bare(away, q.get('thins', .008))
    if 'ends' in q:
        cut = np.maximum(cut, step(.0034, -.0034, g - bottom - tips(*q['ends'], q['seed'] + 15) - .0036 * fine))
    else:
        cut = np.maximum(cut, bare(g - bottom, .014))
    if hat is not None:
        cut = cut * (1 - hat)
        ink.c = hat
        ink.h *= 1 - hat
        ink.bright = ink.bright * (1 - hat) + hat
        ink.ao = ink.ao * (1 - hat) + hat
        ink.ao *= 1 - .5 * np.exp(-(np.clip(edge - g, 0, 1) / .006)) * (1 - hat)
        if q.get('knit'):
            turn = within(np.abs(g - edge - .024) - .024, .002)
            ink.plate(turn, .0045, .35)
            ink.h += .0012 * np.sin(u * 2 * np.pi * 64) * hat
        else:
            for k in range(6):
                ink.seam(np.where(hat > .5, np.angle(np.exp(1j * (th - k * np.pi / 3))) * .07, 9), .0010, .14)
            ink.dot(np.where(hat > .5, (TOP - g), 9), .008, .85)
    ink.b = cut
    tubes = {'hair': Skin(c, ink.marks(), closed=(False, True), turn_in=.010, tight=.22, weigh=head_weights(sex, lowest < -.2))}
    if q.get('tail'):
        tubes['tail'] = tail(sex, q['tail'], q['seed'])
    if q.get('loose'):
        tubes['locks'] = Locks(c, np.maximum(cut, hat if hat is not None else 0), q, sex, lowest < -.2)
    return dict(slot='hair', name=name, tubes=tubes)


# ---- loose locks

#: strips per level and points along each; pictures side by side
STRIPS, ALONG, KINDS = [150, 64, 1, 1], [6, 4, 2, 2], 8
LOCK_SQUARE = (512, 192)
_lock = {}


def lock_picture():
    """eight bundles of single hairs from root (below) to tip: relief, where nothing is, light and dark"""
    if _lock:
        return _lock
    w, h = LOCK_SQUARE
    rng = np.random.default_rng(77)
    v = np.linspace(0, 1, h)[:, None]
    one = w // KINDS
    slope, hole, bright = np.zeros((h, w)), np.ones((h, w)), np.ones((h, w))
    for k in range(KINDS):
        x = (np.arange(one) + .5) / one * 2 - 1
        best, s, b = np.zeros((h, one)), np.zeros((h, one)), np.ones((h, one))
        n = 40 + 6 * (k % 3)
        for i in range(n):
            at = rng.uniform(-.72, .72)
            # (they start together and run apart or cross; each ends at its own length, in a point)
            way = at * (.62 + .30 * v) + rng.uniform(-.22, .22) * v ** 2 + .05 * np.sin(v * rng.uniform(3, 8) + rng.uniform(0, 6))
            long, wide = rng.uniform(.62, 1.0), rng.uniform(.016, .042)
            thick = wide * np.clip((long - v) / .45, 0, 1) ** .7 * (.6 + .4 * np.clip(v / .10, 0, 1))
            d = (x[None] - way) / np.maximum(thick, 1e-3)
            there = np.clip((1.15 - np.abs(d)) / .5, 0, 1) * (thick > .006)
            over = there * rng.uniform(.6, 1) > best
            best = np.maximum(best, there)
            s = np.where(over, np.clip(d, -1, 1), s)
            b = np.where(over, rng.uniform(.86, 1.14) * (1 - .12 * np.abs(d).clip(0, 1)), b)
        c = slice(k * one, (k + 1) * one)
        slope[:, c], hole[:, c], bright[:, c] = s, 1 - best, b
    # (its corners are nothing, whatever is drawn beside it)
    edge = np.abs((np.arange(w) + .5) % one / one * 2 - 1)
    hole = np.maximum(hole, step(.90, .97, edge)[None])
    _lock.update(normal=np.stack([slope * .16, 0 * slope], -1), ao=np.ones((h, w)), b=hole, c=np.zeros((h, w)), bright=bright)
    return _lock


class Locks:
    """
    `loose` of a cut: how many, how long (m, from … to), how broad, how far their tips stand off, over which heights they grow
    (m of arc over the head's middle), how much they bend down once they hang free, how far they turn aside.
    """

    def __init__(self, c, cut, q, sex, falls):
        n, long, wide, lift, where, drop, turn = (q['loose'] + (0,))[:7]
        rng = np.random.default_rng(q['seed'] + 500)
        th, g = (np.array(a) for a in np.broadcast_arrays(*c.way.place(c.v[:, None], c.u[None])))
        P, N = c.P, c.N
        h, w = g.shape
        area = np.linalg.norm(np.gradient(P, axis=0), axis=-1) * np.linalg.norm(np.gradient(P, axis=1), axis=-1)
        weight = area * (cut < .25) * step(where[0] - .006, where[0] + .006, g) * step(where[1] + .006, where[1] - .006, g)
        # (on top of the head they would lie flat like chips: few there)
        weight = weight * (1 - .7 * step(.55, .88, N[..., 1]))
        weight[:INSIDE + 1] = weight[-INSIDE - 3:] = 0
        if weight.sum() <= 0:
            raise SystemExit('nowhere for loose locks')
        # (evenly over the head: by the running sum, one a share)
        order = np.cumsum(weight.ravel()) / weight.sum()
        pick = np.searchsorted(order, (np.arange(n) + rng.uniform(0, 1, n)) / n)
        rng.shuffle(pick)
        self.rows = []
        m = 25
        # (they lie as all hair does: down from the crown, or back to the band or the bun it is tied into)
        tied = q.get('tail') in ('pony', 'bun')
        pole = np.array(POLES.get(q.get('tail'), (0, 1.0, 0)))
        mid = head_middle(sex)
        for i, k in enumerate(pick):
            r, col = float(k // w), float(k % w)
            L, W = rng.uniform(*long), wide * rng.uniform(.7, 1.3)
            # (over the forehead they end with the fringe, not before the eyes)
            ahead = step(1.35, .85, abs(np.angle(np.exp(1j * th.flat[k]))))
            L = min(L, L + (max(g.flat[k] - crown_of(q), 0) * 1.02 + rng.uniform(.006, .018) - L) * ahead) if ahead and q.get('fringe') else min(L, .060) if ahead else L
            up_, side = lift * rng.uniform(.25, 1) ** 1.3, turn * rng.uniform(-1, 1)
            # (at the line over the brow they lie close, and come off the face: backwards, or to both sides of the parting)
            brow = 0 if q.get('fringe') else step(1.25, .70, abs(np.angle(np.exp(1j * th.flat[k])))) * step(crown_of(q) + .075, crown_of(q) + .030, g.flat[k])
            up_ *= 1 - .75 * brow
            p, ds, free = P[int(r), int(col)].copy(), L / (m - 1), False
            ps, ns, ts = [], [], []
            t0 = None
            for a in range(m):
                t = a / (m - 1)
                i0, j0 = min(max(int(round(r)), INSIDE), h - INSIDE - 2), int(round(col)) % w if not c.tube.sheet else min(max(int(round(col)), 0), w - 1)
                if not free:
                    base, nn = P[i0, j0], N[i0, j0]
                    down = P[max(i0 - 1, 0), j0] - P[i0 + 1, j0]
                    j1 = min(max(j0 + 1, 1), w - 1)
                    across = P[i0, j1] - P[i0, j1 - 1]
                    d = (1 if tied else -1) * pole - .35 * unit(base - mid) * (1 if tied else 0)
                    if brow and not tied:
                        d = d * (1 - brow) + brow * np.array([(.9 if np.sin(th.flat[k] - q['part']) > 0 else -.9) if 'part' in q else .25 * np.sin(th.flat[k]), .55 if 'part' not in q else .10, -.75])
                    d = unit(d - nn * np.dot(d, nn))
                    d = unit(d + side * np.cross(nn, d))
                    # (its root lies in the shell, not on it: an end that stands out is a stub)
                    p = base + nn * (.0050 * step(0, .25, t) - .0015 + up_ * t ** 1.4)
                    # (so many rows and columns that way)
                    net = np.stack([-down / 2, across], 1)
                    step_ = np.linalg.lstsq(net, d * ds, rcond=1e-3)[0]
                    r += float(np.clip(step_[0], -3, 3))
                    col += float(np.clip(step_[1], -9, 9))
                    if r <= INSIDE + 1 or cut[i0, j0] > .55:
                        free, v_ = True, (d + nn * up_ / L * 1.4)
                else:
                    v_ = unit(v_ + np.array([0, -1.0, 0]) * drop * ds / .02 - nn * .05 * ds / .02)
                    p = p + v_ * ds
                ps.append(p.copy()), ns.append(nn.copy())
            ps, ns = np.array(ps), np.array(ns)
            # (what jumped from texel to texel becomes a line)
            for _ in range(6):
                ps[1:-1] = (ps[:-2] + 2 * ps[1:-1] + ps[2:]) / 4
                ns[1:-1] = (ns[:-2] + 2 * ns[1:-1] + ns[2:]) / 4
            T = unit(np.gradient(ps, axis=0))
            S = unit(np.cross(T, unit(ns)))
            twist = rng.uniform(-.5, .5) * np.linspace(0, 1, m)[:, None]
            Nn = unit(np.cross(S, T))
            S = unit(S * np.cos(twist) + Nn * np.sin(twist))
            Nn = np.cross(S, T)
            Nn *= np.sign(np.sum(Nn * ns, -1, keepdims=True) + 1e-9)
            # (it takes the light as the hair it lies on: by its own plane a lock that turns away is a black chip in the shine)
            Nn = unit(unit(ns) + .30 * Nn)
            self.rows.append((ps, S * W / 2, Nn))
        self.levels, self.gap = [], 0.0
        self.weigh = head_weights(sex, falls)
        for l in range(LEVELS):
            many, points = STRIPS[l], ALONG[l]
            at = np.round(np.linspace(0, m - 1, points)).astype(int)
            A, Nn, u = np.zeros((points, many * 2, 3)), np.zeros((points, many * 2, 3)), np.zeros(many * 2)
            for i in range(many):
                ps, S, nn = self.rows[i % n]
                if l > 1:
                    ps, S = ps * 0 + ps[:1], S * 0
                big = 1.25 if l == 1 else 1
                for e, sgn in ((0, -1), (1, 1)):
                    A[:, 2 * i + e] = ps[at] + S[at] * sgn * big
                    Nn[:, 2 * i + e] = unit(nn[at] + unit(S[at] + 1e-9) * sgn * .14)
                    u[2 * i + e] = (i % KINDS + (.04 if e == 0 else .96)) / KINDS
            v = (INSIDE + np.linspace(0, 1, points) * (LOCK_SQUARE[1] - 2 * INSIDE)) / LOCK_SQUARE[1]
            uv = np.stack([np.broadcast_to(u[None], A.shape[:2]), np.broadcast_to(v[:, None], A.shape[:2])], -1)
            self.levels.append(dict(P=A, N=Nn, uv=uv))
        for k_, x in lock_picture().items():
            setattr(self, k_, x)


def tail(sex, kind, seed):
    h0 = head_middle(sex)
    if kind == 'visor':
        # a stiff leaf round its middle (as a telephone: the rays go out in its own plane), bowed down to its sides: it leaves
        # the cap from temple to temple, 7 cm deep, its corners round
        mid, ahead, up = h0 + (0, .0440, .096), unit(np.array([0, -.12, 1.0])), unit(np.array([0, 1.0, .12]))

        def r(v, u):
            th = u * 2 * np.pi - np.pi
            deep = np.where(np.cos(th) > 0, .072, .046)
            s = (np.abs(np.sin(th) / .080) ** 2.15 + np.abs(np.cos(th) / deep) ** 2.15) ** (-1 / 2.15)
            return s * np.interp(v, [0, .24, .76, 1], [0, 1, 1, 0])

        def way(v, u):
            th = u * 2 * np.pi - np.pi
            x, z = r(v, u) * np.sin(th), r(v, u) * np.cos(th)
            # (flat where it is sewn on, bent the more the farther out)
            out = np.clip((z + .100 - np.sqrt(np.maximum(.105 ** 2 - (1.15 * x) ** 2, 0))) / .060, 0, 1)
            y = np.interp(v, [0, .24, .26, .74, .76, 1], [1, 1, .9, -.9, -1, -1]) * .0022 - 4.6 * x ** 2 * out
            return mid + up * y[..., None], np.array([1.0, 0, 0]) * np.sin(th)[..., None] + ahead * np.cos(th)[..., None]
        c = Cover('tail', (64, 96), way).lay(r)
        ink = Ink(c.r.shape)
        ink.c += 1
        return Skin(c, ink.marks(), closed=(True, True), weigh=head_weights(sex), tight=.02)
    if kind == 'bun':
        p = [h0 + (0, .072, -.050), h0 + (0, .100, -.071), h0 + (0, .128, -.092)]
        prof = K.curve([0, .2, .55, .85, 1], [.018, .034, .038, .024, .002])
    else:
        p = [h0 + (0, .036, -.080), h0 + (0, .040, -.118), h0 + (0, -.010, -.148), h0 + (0, -.090, -.150), h0 + (0, -.170, -.140), h0 + (0, -.215, -.134)]
        prof = K.curve([0, .10, .3, .65, .92, 1], [.012, .015, .024, .022, .010, .001])
    way = along(p, (1.0, 0, 0))
    c = Cover('tail', (64, 96), way)
    lock = noise((96, 64), (4, 9), seed + 5)
    c.lay(lambda v, u: prof(v * np.ones_like(u)) * (1 + .16 * lock))
    ink = Ink(c.r.shape)
    fine = noise(c.r.shape, (6, 32), seed + 71)
    ink.h += .0009 * fine
    ink.bright *= 1 + .16 * fine
    ink.ao *= 1 + .25 * np.minimum(lock, 0)
    if kind == 'pony':
        ink.c = within(np.abs(c.v[:, None] - .085) - .035, .01)
    return Skin(c, ink.marks(), closed=(False, True), weigh=head_weights(sex))


