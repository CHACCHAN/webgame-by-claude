"""
Hair: a shell round the head whose edges run out in the tips of its locks or in single hairs. It is the dark that lies under
the strips one sees (`people_groom.py`, `GROOM`), which make the outline, the fringe and the light on it.
"""
import numpy as np

import people_body as B
import people_kit as K
from people_fit import SPLIT, Cover, Skin, unit
from people_head import HAIRLINE, OVER_EAR, UP, head_middle, level, skull, within_hair
from people_ink import Ink, head_weights, line, noise, sexof, within
from people_groom import TOP, Locks, Scalp
from people_way import along

step = K.step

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


def thickness(q, th, g, skin):
    """m from the skin to the outside of the hair, by bearing and height"""
    thick = by_side(th, *(K.curve(q['g'], q[k])(np.clip(g, q['g'][0], None)) for k in ('front', 'side', 'back')))
    if not q.get('falls'):
        return thick
    # hair that hangs falls straight from where the head is widest
    r = skin + thick
    k = np.abs(g - .006).argmin(0)
    wide = np.take_along_axis(r, k[None], 0)
    long = step(.0, -.05, g)
    # (and stands the wider the further down: over the cheeks, on the shoulders. As narrow as the crown it hung in two curtains beside the face)
    wider = 1 + K.curve(*zip(*q['flare'][::-1]))(np.clip(g, q['flare'][-1][0], 0)) * np.abs(np.sin(th)) ** .7 if 'flare' in q else 1
    return (r * (1 - long * q['falls']) + np.maximum(wide * .97, r) * long * q['falls']) * wider - skin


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


#: `flare`: how much wider hair that hangs gets, by height; `blunt`: at which share of the length of its hairs a strip is cut off (scissors leave a hem, not points).
#: Each: lowest edge, the opening of the face by height, thickness (m) before, beside, behind by height, locks (how many,
#: how deep), tufts (how far one from the next, how high), how far the lower part falls free, seed. `fringe`, `ends`: how
#: broad the locks are whose tips end over the forehead and at the bottom, and how far up the gaps between them reach;
#: without: the hair ends in single hairs, over `thins` m.
SHORT = (-.08, -.02, .03, .088, .115, TOP)
HAIR = {
    'm:short': dict(low=-.082, open=OVER_EAR, g=SHORT, front=(.004, .004, .006, .012, .030, .031), side=(.001, .003, .007, .021, .028, .031), back=(.001, .003, .010, .024, .029, .031), locks=(15, .0030), tuft=(.050, .0060), seed=1, thins=.009),
    'm:parted': dict(low=-.082, open=OVER_EAR, g=SHORT, front=(.004, .004, .006, .015, .036, .034), side=(.001, .004, .009, .024, .031, .034), back=(.001, .005, .013, .026, .031, .034), locks=(13, .0030), tuft=(.070, .0030), seed=2, part=.45, thins=.009),
    'm:messy': dict(low=-.088, open=[(-.088, 2.30), (-.050, 2.05), (-.018, 1.90), (.000, 1.66), (.012, 1.45), (.030, 1.14), (.049, .88), (.057, .77), (.064, .56), (.069, .30), (.071, .0)], g=(-.09, -.02, .03, .07, .11, TOP), front=(.006, .009, .013, .022, .034, .035), side=(.003, .012, .021, .028, .034, .035), back=(.003, .012, .022, .029, .034, .035), locks=(12, .0045), tuft=(.052, .0070), seed=3, ends=(.014, .010)),
    'm:thin': dict(low=-.080, open=[(-.080, 2.40), (-.045, 2.12), (.010, 1.99), (.024, 1.88), (.034, 1.50), (.060, 1.14), (.085, .95), (.104, .70), (.116, .0)], g=(-.08, -.02, .03, .07, .11, TOP), front=(.002, .003, .003, .003, .004, .005), side=(.001, .005, .009, .009, .006, .005), back=(.001, .006, .011, .011, .007, .005), locks=(20, .0012), tuft=(.05, .0012), seed=4, thins=.026),
    'w:bob': dict(low=-.118, open=[(-.118, .92), (-.06, .84), (.0, .90), (.030, .92), (.049, .88), (.057, .77), (.064, .56), (.069, .30), (.071, .0)], g=(-.12, -.04, .02, .07, .11, TOP), front=(.012, .014, .014, .018, .024, .025), side=(.036, .032, .024, .020, .022, .025), back=(.020, .028, .028, .027, .025, .025), locks=(15, .0024), tuft=(.080, .0022), seed=5, falls=.9, flare=[(0, 0), (-.045, .075), (-.085, .10), (-.12, .045)], blunt=.70, ends=(.016, .006)),
    'w:medium': dict(low=(-.165, -.128, -.190), open=[(-.185, 1.05), (-.12, .88), (-.04, .84), (.000, .88), (.030, .92), (.049, .88), (.057, .77), (.064, .56), (.069, .30), (.071, .0)], g=(-.19, -.10, -.02, .06, .11, TOP), front=(.012, .012, .012, .014, .024, .027), side=(.040, .037, .025, .020, .023, .027), back=(.036, .031, .026, .027, .027, .027), locks=(12, .0034), tuft=(.080, .0030), seed=6, falls=.9, flare=[(0, 0), (-.05, .055), (-.12, .13), (-.20, .11)], blunt=.76, part=.18, thins=.007, ends=(.018, .022)),
    'w:long': dict(low=-.330, open=[(-.330, 1.95), (-.22, 1.50), (-.14, 1.12), (-.06, .90), (.016, .93), (.039, .92), (.049, .88), (.057, .77), (.064, .56), (.069, .30), (.071, .0)], g=(-.33, -.22, -.13, -.04, .05, TOP), front=(.012, .012, .012, .012, .016, .026), side=(.034, .036, .037, .031, .021, .026), back=(.068, .056, .036, .027, .026, .026), locks=(13, .0030), tuft=(.090, .0024), seed=7, falls=.95, flare=[(0, 0), (-.06, .05), (-.16, .11), (-.33, .09)], blunt=.80, ends=(.018, .036)),
    'w:tied': dict(low=-.062, open=[(-.062, 2.60), (-.030, 2.10), (.008, 1.98), (.024, 1.90), (.032, 1.44)] + OVER_EAR[5:], g=(-.06, -.02, .03, .07, .11, TOP), front=(.002, .003, .004, .006, .011, .014), side=(.002, .004, .006, .008, .012, .014), back=(.004, .007, .010, .013, .014, .014), locks=(34, .0022), tuft=(.070, .0018), seed=8, tail='pony', thins=.018, part=.32),
    'w:bun': dict(low=-.062, open=[(-.062, 2.60), (-.030, 2.10), (.008, 1.98), (.024, 1.90), (.032, 1.44)] + OVER_EAR[5:], g=(-.06, -.02, .03, .07, .11, TOP), front=(.002, .003, .005, .008, .014, .017), side=(.002, .004, .007, .010, .015, .017), back=(.004, .007, .010, .014, .017, .017), locks=(30, .0022), tuft=(.070, .0018), seed=9, tail='bun', thins=.018),
    'w:perm': dict(low=-.088, open=[(-.088, 1.95), (-.05, 1.50), (-.02, 1.22), (.02, 1.08), (.039, .97), (.049, .88), (.057, .77), (.064, .56), (.069, .30), (.071, .0)], g=(-.09, -.02, .03, .07, .11, TOP), front=(.008, .012, .016, .022, .032, .034), side=(.010, .022, .028, .032, .034, .034), back=(.010, .022, .031, .035, .035, .034), locks=(11, .0060), tuft=(.040, .0050), seed=10, curls=1, ends=(.016, .010)),
    'm:cap': dict(low=-.082, open=[(-.082, 2.42), (-.045, 2.12), (.008, 2.00), (.018, 1.90), (.028, 1.55), (.038, 1.1), (.0425, .6), (.045, .0)], g=(-.08, -.02, .03, .07, .11, TOP), front=(.004, .004, .008, .016, .022, .024), side=(.001, .005, .011, .016, .022, .024), back=(.001, .006, .014, .018, .023, .024), locks=(17, .0018), seed=11, tail='visor', cap=.0375),
    'w:beanie': dict(low=-.160, open=[(-.160, 1.10), (-.10, .86), (-.03, .86), (.018, .94), (.034, .74), (.045, .45), (.049, .0)], g=(-.16, -.06, .02, .05, .11, TOP), front=(.010, .010, .010, .016, .022, .036), side=(.016, .018, .020, .024, .026, .036), back=(.020, .022, .024, .026, .030, .038), locks=(12, .0030), seed=12, falls=.9, flare=[(0, 0), (-.05, .04), (-.12, .11), (-.18, .10)], blunt=.76, cap=.047, knit=1, ends=(.018, .022)),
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
    whole = thickness(q, th, g, skin)
    # (what is under the strips: thinner on the head, nearly as thick where the hair hangs)
    thick = whole * (1 - .22 * step(q['cap'], q['cap'] - .02, g) if q.get('cap') else .42 + .38 * step(-.02, -.09, g) - (.20 if q.get('falls') or q.get('tail') else 0) * step(.055, .100, g))
    r = skin + thick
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
        edge = .10 * np.arctan2(cap + .0105 * np.cos(th), .0885 + .0165 * np.cos(th) ** 2) if not q.get('knit') else cap + .004 * np.cos(th)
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
    if not cap:
        # (and it lies in their shade: where it looks out between them it is the darkest)
        ink.bright *= .66
        ink.ao *= .74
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
    if name in GROOM:
        tubes['locks'] = Locks(Scalp(sex, lowest - .07, lambda th, g, r: thickness(q, th, g, r)), groups(name), sex, lowest < -.2, q['seed'])
        tubes['locks'].blunt = q.get('blunt', 1)
    return dict(slot='hair', name=name, tubes=tubes)


# ---- how each cut is combed

def zone(a0, a1, g0, g1, soft=.08):
    """1 between two bearings (from the front, to either side) and two heights"""
    return lambda th, g, *_: step(a0 - soft, a0 + soft, np.abs(th)) * step(a1 + soft, a1 - soft, np.abs(th)) * step(g0 - soft * .06, g0 + soft * .06, g) * step(g1 + soft * .06, g1 - soft * .06, g)


def by_place(top, front, side, back):
    """m: how long hair is on top, over the brow, beside and behind (from over the ears, or the crown, down to its edge)"""
    def f(th, g):
        A = np.abs(th)
        up, ahead = step(.035, .085, g), step(1.25, .80, A)
        low = side[0] + (side[1] - side[0]) * step(.0, .06, g), back[0] + (back[1] - back[0]) * step(-.06, .06, g)
        behind = step(1.8, 2.6, A)
        return up * (front * ahead + top * (1 - ahead)) + (1 - up) * (front * ahead + (1 - ahead) * (low[0] * (1 - behind) + low[1] * behind))
    return f


#: per cut: how many strips, and how they grow and lie (`people_groom.grow`)
ANY = lambda th, g, line: 1 + 0 * g
#: hair that hangs is the thicker the nearer to the parting its roots are
HANGS = lambda th, g, line: 1 + 2.2 * step(.055, .110, g)
#: along the whole hairline, and that line a few millimetres nearer to the face (a strip begins as nothing)
FROM_LINE = lambda th, g, line: step(.012, .004, line) * step(2.3, 2.0, np.abs(th))
BEFORE = [(g - .005, max(w - .055, 0) if g < .071 else 0) for g, w in HAIRLINE]
AT_LINE = lambda th, g, line: step(.030, .004, line) * step(1.5, 1.2, np.abs(th))
BROW = lambda th, g: ((np.abs(th) < 1.5) & (within_hair(th, g, HAIRLINE) <= 0)).astype(float)
#: under a cap: the back of the head, over the ears, and before them a finger's breadth that begins at its edge
BELOW_CAP = lambda th, g, line: ((np.abs(th) > 1.98) & (g > -.085) | (np.abs(th) > 1.36) & (g > np.where((np.abs(th) > 1.64) & (np.abs(th) < 1.98), .030, .020)) | (np.abs(th) > 1.42) & (np.abs(th) < 1.60) & (g > .002)).astype(float) * (g < .036)
#: from the crown, and from the front of a parting
WHORL = (.006, .088, -.052)
GROOM = {
    'm:short': [(316, dict(flow='swept', part=.50, where=ANY, long=by_place(.058, .048, (.012, .032), (.014, .038)), wide=.0128, turn=.20, lift=.003, rise=.012)),
                (34, dict(flow='swept', part=.50, where=zone(0, 1.1, .055, .12), long=lambda th, g: .046 + 0 * g, wide=.0104, turn=.30, lift=.004, rise=.009, depth=(.80, 1.02))),
                (50, dict(few=1, flow='swept', part=.50, where=ANY, long=by_place(.052, .046, (.016, .032), (.016, .034)), wide=.0122, turn=.38, lift=.004, rise=.011, depth=(.86, 1.02)))],
    'm:parted': [(294, dict(flow='parted', part=.42, where=ANY, long=by_place(.090, .105, (.018, .045), (.020, .055)), wide=.0140, turn=.22, lift=.006, rise=.013, ends=([(0, .030), (.6, .024), (.95, .012), (1.3, -.012), (1.6, -.004), (1.95, .004), (2.3, -.040), (2.7, -.078), (np.pi, -.080)], .009), out=BROW, drop=.25)),
                 (56, dict(flow='parted', part=.42, where=AT_LINE, long=lambda th, g: .092 + 0 * g, wide=.0122, turn=.28, lift=.006, rise=.007, depth=(.75, 1.1), ends=([(0, .034), (.6, .026), (.95, .010), (1.3, -.014), (np.pi, -.02)], .011), out=BROW, drop=.25)),
                 (50, dict(few=1, flow='parted', part=.42, where=ANY, long=by_place(.085, .10, (.020, .045), (.020, .050)), wide=.0122, turn=.40, lift=.008, rise=.011, depth=(.9, 1.08), ends=([(0, .030), (.6, .020), (.95, .004), (1.3, -.020), (1.6, -.010), (1.95, .0), (2.3, -.045), (np.pi, -.085)], .010), out=BROW))],
    # (tousled, but in tufts: single tips that stood 2 cm over all the others were torn scraps against the sky)
    'm:messy': [(280, dict(flow='down', aside=.25, where=ANY, long=by_place(.085, .085, (.045, .070), (.040, .075)), wide=.0140, turn=.42, tuft=1.15, lift=.005, rise=.012, ends=([(0, .031), (.5, .028), (.8, .016), (1.15, -.008), (1.45, -.016), (1.75, -.002), (2.0, -.004), (2.3, -.045), (2.7, -.082), (np.pi, -.086)], .010), out=BROW, drop=.30)),
                (66, dict(flow='down', aside=.30, where=zone(0, .95, .066, .115), long=lambda th, g: .110 + 0 * g, wide=.0116, turn=.36, lift=.004, rise=.010, depth=(.6, 1.0), ends=([(0, .029), (.5, .025), (.8, .010), (1.3, -.010), (np.pi, -.02)], .012), out=BROW, drop=.30)),
                (54, dict(few=1, flow='down', aside=.2, where=ANY, long=by_place(.080, .085, (.045, .060), (.040, .065)), wide=.0122, turn=.50, tuft=1.0, lift=.005, rise=.011, depth=(.88, 1.0), ends=([(0, .026), (.5, .020), (.8, .008), (1.3, -.018), (1.9, -.004), (2.3, -.050), (np.pi, -.090)], .010), out=BROW))],
    'm:thin': [(320, dict(flow='thin', part=.70, where=lambda th, g, line: 1 - .94 * step(.076, .104, g), line=[(-.120, 2.60), (-.078, 2.25), (-.040, 1.98), (-.018, 1.90), (.000, 1.55), (.029, 1.25), (.055, 1.08), (.075, .95), (.092, .80), (.104, .60), (.112, .0)], long=by_place(.060, .050, (.016, .028), (.018, .032)), wide=.0104, turn=.18, lift=.003, rise=.012)),
               (80, dict(few=1, flow='thin', part=.70, where=lambda th, g, line: 1 - step(.050, .078, g), line=[(-.120, 2.60), (-.078, 2.25), (-.040, 1.98), (-.018, 1.90), (.000, 1.55), (.029, 1.25), (.055, 1.08), (.075, .95), (.092, .80), (.104, .60), (.112, .0)], long=by_place(.060, .045, (.018, .028), (.018, .030)), wide=.0134, turn=.30, lift=.006, rise=.010, depth=(.7, 1.2)))],
    'w:bob': [(294, dict(flow='fall', part=.0, where=HANGS, long=lambda th, g: .24 + 0 * g, wide=.0152, turn=.07, tuft=.5, lift=.002, rise=.020, ends=([(0, -.02), (.8, -.108), (1.2, -.112), (2.2, -.116), (np.pi, -.112)], .007))),
              (62, dict(flow='fringe', where=zone(0, .62, .071, .100, .05), long=lambda th, g: .11 + 0 * g, wide=.0122, turn=.08, tuft=.4, lift=.0, rise=.012, depth=(.7, 1.05), ends=([(0, .026), (.55, .024), (.80, .010), (1.2, -.01), (np.pi, -.01)], .0045), out=BROW, drop=.35)),
              (44, dict(few=1, flow='fall', part=.0, where=HANGS, long=lambda th, g: .23 + 0 * g, wide=.0146, turn=.14, tuft=.6, lift=.006, rise=.016, depth=(.98, 1.12), ends=([(0, -.02), (.8, -.112), (1.2, -.116), (np.pi, -.120)], .008)))],
    'w:medium': [(312, dict(flow='fall', part=.24, where=HANGS, long=lambda th, g: .33 + 0 * g, wide=.0165, turn=.09, tuft=.6, lift=.003, rise=.018, wave=(.0035, .10), ends=([(0, -.05), (.8, -.155), (1.2, -.160), (1.8, -.150), (2.4, -.185), (np.pi, -.190)], .012))),
                 # (some shorter ones frame the face)
                 (30, dict(flow='parted', part=.24, where=zone(0, .80, .068, .104, .04), long=lambda th, g: .185 + 0 * g, wide=.0128, turn=.12, tuft=.5, lift=.004, rise=.012, depth=(.8, 1.1), ends=([(0, .020), (.5, .004), (.8, -.040), (1.1, -.066), (1.4, -.080), (np.pi, -.08)], .016), out=BROW, drop=.30)),
                 (58, dict(few=1, flow='fall', part=.24, where=HANGS, long=lambda th, g: .33 + 0 * g, wide=.0146, turn=.16, tuft=.8, lift=.008, rise=.014, wave=(.005, .09), depth=(.98, 1.15), ends=([(0, -.05), (.8, -.160), (1.2, -.168), (1.8, -.158), (2.4, -.190), (np.pi, -.196)], .012)))],
    'w:long': [(316, dict(flow='fall', part=.0, where=HANGS, long=lambda th, g: .47 + 0 * g, wide=.0171, turn=.05, tuft=.4, lift=.002, rise=.020, ends=([(0, -.05), (.8, -.20), (1.3, -.28), (1.9, -.315), (np.pi, -.325)], .014))),
               (34, dict(few=1, flow='fringe', where=zone(0, .56, .071, .092, .05), long=lambda th, g: .10 + 0 * g, wide=.0134, turn=.12, tuft=.4, lift=.0, rise=.012, depth=(.7, 1.05), ends=([(0, .027), (.5, .023), (.80, .004), (1.2, -.02), (np.pi, -.02)], .006), out=BROW, drop=.35)),
               (50, dict(few=1, flow='fall', part=.0, where=HANGS, long=lambda th, g: .47 + 0 * g, wide=.0159, turn=.10, tuft=.6, lift=.006, rise=.016, depth=(.98, 1.10), ends=([(0, -.05), (.8, -.21), (1.3, -.29), (1.9, -.325), (np.pi, -.335)], .014)))],
    'w:tied': [(214, dict(flow='back', pole=np.array((0, .038, -.086)), where=ANY, long=lambda th, g: .20 + 0 * g, wide=.0110, turn=.05, tuft=.35, lift=.0, rise=.022)),
               # (from the hairline itself, close to the head: where the others rise off it one saw a band of scalp)
               (70, dict(flow='back', pole=np.array((0, .038, -.086)), where=FROM_LINE, line=BEFORE, long=lambda th, g: .11 + 0 * g, wide=.0125, turn=.06, tuft=.3, lift=.0, rise=.007, depth=(.55, .95))),
               # (a thin fringe combed to the side, longer towards the ears)
               (70, dict(flow='parted', part=.30, where=zone(0, .74, .068, .100, .04), long=lambda th, g: .150 + 0 * g, wide=.0116, turn=.09, tuft=.5, lift=.002, rise=.011, depth=(.7, 1.1), ends=([(0, .030), (.4, .026), (.62, .010), (.85, -.022), (1.05, -.052), (1.3, -.070), (np.pi, -.07)], .012), out=BROW, drop=.35)),
               (46, dict(few=1, flow='back', pole=np.array((0, .038, -.086)), where=ANY, long=lambda th, g: .10 + 0 * g, wide=.0110, turn=.16, tuft=.5, lift=.005, rise=.012, depth=(.98, 1.15)))],
    'w:bun': [(240, dict(flow='back', pole=np.array((0, .086, -.066)), where=ANY, long=lambda th, g: .20 + 0 * g, wide=.0104, turn=.05, tuft=.5, lift=.0, rise=.022)),
              (90, dict(flow='back', pole=np.array((0, .086, -.066)), where=FROM_LINE, line=BEFORE, long=lambda th, g: .11 + 0 * g, wide=.0125, turn=.06, tuft=.3, lift=.0, rise=.007, depth=(.55, .95))),
              (70, dict(few=1, flow='back', pole=np.array((0, .086, -.066)), where=ANY, long=lambda th, g: .09 + 0 * g, wide=.0110, turn=.22, tuft=.5, lift=.006, rise=.012, depth=(.98, 1.15)))],
    'w:perm': [(342, dict(flow='down', aside=.30, where=ANY, long=by_place(.115, .095, (.075, .115), (.080, .120)), wide=.0140, turn=.35, tuft=1.2, lift=.004, rise=.012, wave=(.0062, .062), ends=([(0, .030), (.5, .024), (.8, .004), (1.1, -.040), (1.6, -.070), (np.pi, -.086)], .012), out=BROW, drop=.25)),
               (58, dict(few=1, flow='down', aside=.2, where=ANY, long=by_place(.115, .095, (.075, .115), (.080, .120)), wide=.0134, turn=.5, tuft=1.1, lift=.006, rise=.010, wave=(.0075, .058), depth=(.86, 1.02), ends=([(0, .024), (.5, .018), (.8, -.004), (1.1, -.050), (np.pi, -.095)], .012), out=BROW))],
    # (under a hat: what comes out below its edge)
    'w:beanie': [(330, dict(flow='fall', part=.0, where=zone(.8, 3.2, -.012, .036), long=lambda th, g: .24 + 0 * g, wide=.0150, turn=.09, tuft=.6, lift=.002, rise=.010, line=[(-.12, .5), (.03, .5), (.04, .0)], depth=(.80, 1.10), wave=(.003, .10), ends=([(0, -.05), (.8, -.150), (1.2, -.160), (2.2, -.172), (np.pi, -.172)], .010))),
                 (70, dict(few=1, flow='fall', part=.0, where=zone(.8, 3.2, -.012, .036), long=lambda th, g: .24 + 0 * g, wide=.0140, turn=.16, tuft=.8, lift=.006, rise=.008, line=[(-.12, .5), (.03, .5), (.04, .0)], depth=(1.0, 1.2), ends=([(0, -.05), (.8, -.155), (1.2, -.165), (np.pi, -.178)], .012)))],
    'm:cap': [(330, dict(flow='swept', where=BELOW_CAP, long=lambda th, g: np.where(np.abs(th) < 1.75, .020, .030), wide=.0110, turn=.20, lift=.003, rise=.008)),
              (70, dict(few=1, flow='swept', where=BELOW_CAP, long=lambda th, g: np.where(np.abs(th) < 1.75, .018, .030), wide=.0100, turn=.34, lift=.005, rise=.008, depth=(.9, 1.2)))],
}


def groups(name):
    sex, q = sexof(name), HAIR[name]
    face = K.curve([p[0] for p in q['open']], [p[1] for p in q['open']])
    lo, hi = q['open'][0][0], q['open'][-1][0]
    more = dict(whorl=np.array(WHORL), mid=head_middle(sex), face=lambda g: np.where(g > hi, 0, face(np.clip(g, lo, hi))))
    return [(n, dict(more, **o)) for n, o in GROOM[name]]


def tail(sex, kind, seed):
    h0 = head_middle(sex)
    if kind == 'visor':
        # a stiff leaf round its middle (as a telephone: the rays go out in its own plane), bowed down to its sides: it leaves
        # the cap from temple to temple, 7 cm deep, its corners round
        mid, ahead, up = h0 + (0, .0555, .095), unit(np.array([0, -.12, 1.0])), unit(np.array([0, 1.0, .12]))

        def r(v, u):
            th = u * 2 * np.pi - np.pi
            deep = np.where(np.cos(th) > 0, .073, .046)
            s = (np.abs(np.sin(th) / .077) ** 2.15 + np.abs(np.cos(th) / deep) ** 2.15) ** (-1 / 2.15)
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
        prof = K.curve([0, .2, .55, .85, 1], [.020, .040, .044, .029, .002])
    else:
        # (out of its band, over at once, and down along the nape and the back)
        p = [h0 + (0, .038, -.078), h0 + (0, .043, -.100), h0 + (0, .030, -.121), h0 + (0, -.010, -.131), h0 + (0, -.070, -.132), h0 + (0, -.140, -.127), h0 + (0, -.205, -.119), h0 + (0, -.235, -.116)]
        prof = K.curve([0, .07, .12, .28, .55, .80, .94, 1], [.010, .0135, .015, .0225, .0235, .0185, .0120, .006])
    way = along(p, (1.0, 0, 0))
    c = Cover('tail', (64, 96), way)
    lock = noise((96, 64), (4, 9) if kind == 'bun' else (3, 11), seed + 5)
    c.lay(lambda v, u: prof(v * np.ones_like(u)) * (1 + (.16 if kind == 'bun' else .20) * lock))
    ink = Ink(c.r.shape)
    fine = noise(c.r.shape, (6, 32), seed + 71)
    ink.h += .0009 * fine
    ink.bright *= 1 + .16 * fine
    ink.ao *= 1 + .25 * np.minimum(lock, 0)
    if kind == 'pony':
        ink.c = within(np.abs(c.v[:, None] - .075) - .025, .008)
        # (its end is no cut: locks of unlike length, with air between them)
        ends, v = noise(c.r.shape, (2, 17), seed + 83), c.v[:, None]
        ink.b = np.clip((v - .86 - .10 * ends) / .02, 0, 1) * (ends < .9)
    return Skin(c, ink.marks(), closed=(False, True), weigh=head_weights(sex))


