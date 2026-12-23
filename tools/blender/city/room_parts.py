"""
What the rooms are furnished with. Every part is a function of the pen it draws with (room_kit.Pen): it stands with its
back at y = 0, looks to -y, x to its right, on z = 0; sizes in metres. Ceiling parts are given a pen at the ceiling and
draw downwards. Nothing smaller than about a centimetre is modelled: at the atlas' size it is not there.
"""
import math

import numpy as np
from mathutils import Vector

from room_kit import Shape, _turned, glow, lamp, led, lin, lit, screen, skin

WHITE = skin('satin', '#e4e2db')
CREAM = skin('satin', '#ddd3bd')
GREY = skin('satin', '#9b9d9e')
DARK = skin('satin', '#3a3b3e')
BLACK = skin('semi', '#17171a')
RUBBER = skin('matte', '#202022')
STEEL = skin('steel', '#b4b7ba')
ALU = skin('steel', '#a3a6a9')
CHROME = skin('chrome', '#c4c6c8')
BRASS = skin('steel', '#b08a48')
PAPER = skin('matte', '#e3e0d6')
CARD = skin('matte', '#a9825a')
GLASS = skin('glass')
MIRROR = skin('mirror')
OAK = skin('grain/satin', '#b98f5f')
BEECH = skin('grain/satin', '#c9a679')
PINE = skin('grain/satin', '#d2b283')
WALNUT = skin('grain/satin', '#6a4730')
EBONY = skin('grain/satin', '#33251c')
RED = skin('semi', '#a8262a')


def shade(sk, k):
    """the same skin, lighter or darker"""
    return sk[0], tuple(min(0.85, c * k) for c in sk[1])


# ------------------------------------------------------------------------------------------------ goods

#          shape     cells     width            depth (None: round)  height          finish
STOCK = {
    'medicine': ('box', 'carton', (.045, .105), (.025, .05), (.065, .125), 'satin'),
    'carton':   ('box', 'carton', (.10, .18), (.04, .08), (.13, .21), 'satin'),
    'pack':     ('box', 'carton', (.14, .24), (.08, .14), (.07, .12), 'satin'),
    'chips':    ('bag', 'bag', (.13, .19), (.06, .09), (.18, .26), 'semi'),
    'sweets':   ('bag', 'bag', (.09, .13), (.02, .035), (.11, .16), 'semi'),
    'pouch':    ('bag', 'pump', (.11, .16), (.05, .075), (.18, .25), 'satin'),
    'bottle':   ('bottle', 'bottle', (.064, .070), None, (.20, .23), 'semi'),
    'litre':    ('bottle', 'bottle', (.088, .104), None, (.27, .31), 'semi'),
    'can':      ('can', 'can', (.062, .067), None, (.115, .125), 'semi'),
    'shortcan': ('can', 'can', (.052, .054), None, (.100, .106), 'semi'),
    'cup':      ('cup', 'cup', (.09, .125), None, (.075, .115), 'satin'),
    'jar':      ('jar', 'pump', (.055, .085), None, (.06, .10), 'semi'),
    'pump':     ('pump', 'pump', (.065, .09), None, (.17, .25), 'satin'),
    'bento':    ('flat', 'cover', (.18, .23), (.15, .18), (.035, .05), 'semi'),
    'wrap':     ('box', 'carton', (.07, .09), (.06, .07), (.07, .09), 'semi'),
}


class Stock:
    """goods, gathered so that each shape is stamped once"""

    def __init__(self, p):
        self.p, self.by = p, {}

    def cell(self, kind, k=None):
        cells = self.p.room.tex['goods'][kind]
        return cells[self.p.rng.randrange(len(cells)) if k is None else k % len(cells)]

    def put(self, shape, cell, x, y, z, w, d, h, yaw=0.0, rgb=(1, 1, 1), finish='satin'):
        self.by.setdefault((shape, finish), []).append((x, y, z, w, d, h, yaw, *cell, *rgb))

    def out(self):
        for (shape, finish), rows in self.by.items():
            a = np.array(rows, np.float32)
            self.p.stamp(('goods/' + finish, (1, 1, 1)), shape, a[:, :3], a[:, 3:6], a[:, 6], a[:, 7:11], a[:, 11:])
        self.by = {}

    def shelf(self, x0, x1, y0, z, clear, kinds, rows=2, full=0.96, depth=0.4):
        """
        one shelf filled from x0 to x1: a product takes a few places side by side, stands two deep and, when it is low,
        on itself; now and then one is missing. y0: the front row's front, clear: the height there is
        """
        r = self.p.rng
        x = x0 + r.uniform(0, .02)
        while x < x1 - .04:
            shape, cells, ws, ds, hs, finish = STOCK[r.choice(kinds)]
            w, h = r.uniform(*ws), r.uniform(*hs)
            d = w if ds is None else r.uniform(*ds)
            if h > clear - .015:
                k = (clear - .015) / h
                w, d, h = (w * k, d * k, h * k) if ds is None else (w, d, h * k)
            pile = max(1, int((clear - .02) / h)) if shape in ('box', 'flat', 'can', 'cup') and h < .13 else 1
            pile = min(pile, 4)
            cell = self.cell(cells)
            n = max(1, min(int((x1 - x) / (w + .004)), r.choice((1, 2, 2, 3, 3, 4, 5)) if w < .12 else r.choice((1, 2, 2, 3))))
            if x + w > x1:
                break
            tone = r.uniform(.86, 1.0)
            for _ in range(n):
                if r.random() < full:
                    back = r.random() * .02 if r.random() < .85 else r.random() * .10
                    up = pile if r.random() < .75 else r.randrange(1, pile + 1)
                    for row in range(min(rows, max(1, int(depth / d)))):
                        for q in range(up):
                            self.put(shape, cell, x + w / 2, y0 + back + d * (row + .5) + row * .004, z + q * h, w * .97, d * .97, h * .99,
                                     r.gauss(0, 1.6), (tone, tone, tone), finish)
                x += w + r.uniform(.001, .006)
            x += r.uniform(.002, .016)


def books(p, x0, x1, y0, z, tall, rows=((.105, .148), (.128, .188), (.15, .21), (.11, .175)), full=.97):
    """a run of books with their backs to the front (y0), as series and single volumes"""
    r = p.rng
    s, leaves = Stock(p), []
    x = x0
    while x < x1 - .012:
        d, h = r.choice(rows)
        h = min(h * r.uniform(.96, 1.04), tall - .01)
        cell = s.cell('spine')
        n = r.choice((1, 1, 2, 3, 5, 8, 12))
        w = r.uniform(.009, .017) if n > 4 else r.uniform(.011, .038)
        for _ in range(n):
            if x + w > x1:
                break
            if r.random() < full:
                t = r.uniform(.82, 1)
                back = max(0, r.gauss(.004, .005))
                s.put('box', cell, x + w / 2, y0 + back + d / 2, z, w * .94, d, h, 0, (t, t, t))
                leaves.append((x + w / 2, y0 + back + d / 2 + .003, z, w * .8, d - .004, h + .0015))
            x += w
            if n < 5:
                w = r.uniform(.011, .034)
        if r.random() > full:
            x += r.uniform(.03, .16)
    s.out()
    if leaves:
        a = np.array(leaves, np.float32)
        p.stamp(PAPER, 'box', a[:, :3], a[:, 3:])


def piles(p, x0, x1, y0, y1, z, w=.13, d=.19, high=(1, 9), kind='cover', turn=2.0, gap=.012, thick=.018):
    """books or magazines lying face up in piles, row behind row"""
    r = p.rng
    s, under = Stock(p), []
    y = y0
    while y + d <= y1 + 1e-6:
        x = x0
        while x + w <= x1 + 1e-6:
            n = r.randint(*high)
            h = n * thick
            yaw = r.gauss(0, turn)
            under.append((x + w / 2, y + d / 2, z, w, d, h, yaw))
            s.put('flat', s.cell(kind), x + w / 2, y + d / 2, z + h, w * 1.01, d * 1.01, .003, yaw, finish='semi')
            x += w + gap
        y += d + gap
    a = np.array(under, np.float32)
    p.stamp(PAPER, 'box', a[:, :3], a[:, 3:6], a[:, 6])
    s.out()


def boxes(p, spots):
    """cardboard boxes: (x, y, z, w, d, h, yaw)"""
    for x, y, z, w, d, h, yaw in spots:
        q = p.at(x, y, z, yaw)
        q.box(shade(CARD, p.rng.uniform(.85, 1.1)), -w / 2, w / 2, -d / 2, d / 2, 0, h)
        q.box(skin('semi', '#b79c6c'), -w / 2 - .001, w / 2 + .001, -.025, .025, h * .75, h + .0015)
        if w > .3:
            q.pic('art', 0, h * .45, w=w * .3, y=-d / 2, k=6)


# ------------------------------------------------------------------------------------------------ shop fittings

def shelves(p, w, h, kinds, levels=5, d=.42, base=.14, rail=True, body=WHITE, back=None, goods_on_top=False, rows=2, top=None, full=.96):
    """
    a shop's shelving, back to the wall: plinth, boards that get narrower upwards, price rails along their edges.
    kinds: what stands on it, one list for all boards or one per board from below
    """
    r = p.rng
    x0, x1 = -w / 2, w / 2
    p.box(back or shade(body, .92), x0, x1, -.02, 0, 0, h)
    p.box(shade(body, .75), x0, x1, -d + .03, -.02, 0, base - .03)
    s = Stock(p)
    step = (h - base - (0 if goods_on_top else .04)) / levels
    for i in range(levels):
        z = base + i * step
        dd = d if i == 0 else d * (.88 - .03 * i)
        p.box(body, x0, x1, -dd, -.02, z - .025, z)
        if rail:
            p.strip('rail', x0, x1, z - .034, z + .004, -dd - .004)
        ks = kinds[min(i, len(kinds) - 1)] if isinstance(kinds[0], (list, tuple)) else kinds
        s.shelf(x0 + .01, x1 - .01, -dd + .015, z, step - .035, ks, rows, full, dd)
        if r.random() < .5 and rail:
            p.at(r.uniform(x0 + .08, x1 - .08), -dd - .012, z - .02, 0, r.uniform(-6, 6)).pic('pop', 0, 0, w=.11)
    for x in np.arange(x0, x1 + .01, .9 if w > 1.2 else w):
        p.box(shade(body, .8), x - .012, x + .012, -.03, -.018, 0, h)
    if goods_on_top:
        s.shelf(x0 + .02, x1 - .02, -d * .7, h, .3, kinds if not isinstance(kinds[0], (list, tuple)) else kinds[-1], 1, .8, d)
    if top:
        name, k, nits = top
        p.box(body, x0, x1, -d * .72, -.0, h, h + .2)
        p.strip(name, x0, x1, h + .01, h + .19, -d * .72 - .003, k, 2.2, lit(5000, nits) if nits else 'prints/satin')
    s.out()


def island(p, length, h, kinds, levels=4, d=.40, body=WHITE, end=True, pops=True, head=None):
    """a two-sided shelf in the room, its long sides along y from 0 to `length`; the end shelf looks to -y, `head`: its header"""
    for side in (-1, 1):
        q = p.at(side * .0, length / 2, 0, 90 * side)
        shelves(q, length, h, kinds, levels, d, body=body, goods_on_top=False)
    if end:
        shelves(p.at(0, -.0, 0), d * 2, h, kinds, levels, .34, body=body)
    p.box(body, -.05, .05, 0, length, h - .03, h + .003)
    if head is not None:
        p.box(body, -d, d, -.26, -.24, h - .10, h + .05)
        p.strip('band', -d, d, h - .095, h + .045, -.264, head, 1.35)
    if pops:
        for k in range(int(length / .8)):
            q = p.at(p.rng.uniform(-.05, .05), .3 + k * .8, h, p.rng.uniform(-10, 10))
            q.rod(WHITE, (0, 0, 0), (0, 0, .12), .004, 5)
            q.pic('pop', 0, .2, w=.22, thick=.004)


def fridges(p, doors, w=.70, h=2.0, d=.62, band=6, nits=620):
    """a wall of cooled drinks behind glass doors, lit from the sides of each door"""
    x0 = -doors * w / 2
    frame = skin('satin', '#4a4d50')
    p.box(skin('satin', '#dfe4e6'), x0, -x0, -.02, 0, .1, h)
    p.box(DARK, x0, -x0, -d, 0, 0, .12)
    p.box(WHITE, x0, -x0, -d, 0, h, h + .02)
    s = Stock(p)
    rows = [['litre', 'litre', 'bottle'], ['bottle'], ['bottle', 'bottle', 'can'], ['bottle'], ['can', 'shortcan', 'bottle'], ['can', 'shortcan']]
    zs = [.16, .52, .81, 1.10, 1.39, 1.65]
    for i in range(doors):
        a = x0 + i * w
        for j, z in enumerate(zs):
            p.box(skin('satin', '#c9ced0'), a + .02, a + w - .02, -d + .10, -.05, z - .012, z)
            p.strip('rail', a + .03, a + w - .03, z - .026, z + .006, -d + .096, metres=.8)
            s.shelf(a + .035, a + w - .035, -d + .11, z, (zs[j + 1] if j < 5 else h - .03) - z - .02, rows[j], 3, .97, .4)
        # the light: upright tubes behind the door posts, and one over the door
        for x in (a + .022, a + w - .022):
            p.panel(lamp(6000, nits * 9), x - .008, x + .008, .2, h - .06, -d + .055)
        p.box(frame, a, a + .03, -d, -d + .05, .12, h)
        p.box(frame, a + w - .03, a + w, -d, -d + .05, .12, h)
        p.box(frame, a, a + w, -d, -d + .05, h - .05, h)
        p.box(frame, a, a + w, -d, -d + .05, .12, .17)
        p.panel(GLASS, a + .03, a + w - .03, .17, h - .05, -d + .01)
        hx = a + w - .07 if i % 2 == 0 else a + .07
        p.rod(ALU, (hx, -d - .035, .85), (hx, -d - .035, 1.35), .011, 6)
    s.out()
    p.box(WHITE, x0, -x0, -d + .02, 0, h + .004, h + .3)
    p.strip('band', x0, -x0, h + .03, h + .28, -d + .016, band, 2.6, lit(5500, 230))


def chiller(p, w, h=1.9, kinds=(['bento'], ['wrap', 'bento'], ['wrap'], ['cup', 'wrap'], ['jar', 'cup']), d=.75, band=4, body=skin('satin', '#d7dadb')):
    """an open cooled shelf with a lamp under every board"""
    x0, x1 = -w / 2, w / 2
    p.box(body, x0 + .031, x1 - .031, -.05, 0, 0, h - .002)
    for x in (x0, x1 - .03):
        p.box(body, x, x + .03, -d, 0, 0, h)
    p.box(shade(body, .7), x0 + .031, x1 - .031, -d + .01, 0, 0, .28)
    p.box(body, x0 + .031, x1 - .031, -d * .8, 0, h - .2, h - .002)
    p.strip('band', x0 + .031, x1 - .031, h - .2, h - .002, -d * .8 - .004, band, 2.2, lit(5000, 210))
    p.quad(lamp(5000, 4200), (x0 + .04, -d * .76, h - .202), (x0 + .04, -d * .70, h - .202), (x1 - .04, -d * .70, h - .202), (x1 - .04, -d * .76, h - .202))
    s = Stock(p)
    n = len(kinds)
    step = (h - .5) / n
    for i, ks in enumerate(kinds):
        z, dd = .30 + i * step, d * (.95 - .10 * i)
        p.box(body, x0 + .03, x1 - .03, -dd, -.05, z - .02, z)
        p.strip('rail', x0 + .03, x1 - .03, z - .03, z + .008, -dd - .004)
        if i:
            p.quad(lamp(5000, 2600), (x0 + .05, -dd + .03, z - .022), (x0 + .05, -dd + .055, z - .022), (x1 - .05, -dd + .055, z - .022),
                   (x1 - .05, -dd + .03, z - .022))
        s.shelf(x0 + .04, x1 - .04, -dd + .02, z, step - .04, list(ks), 3, .92, dd - .1)
    s.out()


def leaflet(p, w, h):
    """a magazine or a folder seen from the front, its foot at the pen"""
    u0, v0, u1, v1 = Stock(p).cell('cover')
    p.add(('goods/semi', (1, 1, 1)), [(-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, 0, h), (-w / 2, 0, h)], [(0, 1, 2, 3)],
          [[(u0, v0), (u1, v0), (u1, v1), (u0, v1)]])


def magazines(p, w, tiers=2, h=.75, d=.35):
    """a low stand with magazines leaning in steps"""
    r = p.rng
    p.box(shade(WHITE, .85), -w / 2, w / 2, -d, 0, 0, .12)
    p.box(shade(WHITE, .7), -w / 2, w / 2, -.02, 0, 0, h)
    for t in range(tiers):
        z, y = .14 + t * (h - .22) / max(1, tiers - .35), -d + .03 + t * (d - .12) / max(1, tiers)
        p.box(ALU, -w / 2, w / 2, y - .015, y, z, z + .05)
        x = -w / 2 + .02
        while x < w / 2 - .2:
            ww, hh = r.uniform(.19, .23), r.uniform(.25, .30)
            for k in range(2):
                leaflet(p.at(x + ww / 2, y + .02 + k * .012, z + .01 + k * .012, r.gauss(0, 1), -14), ww, hh)
            x += ww + r.uniform(.0, .02)


def counter(p, w, d=.6, h=.92, front=WHITE, top=skin('semi', '#d9d6cd'), kick=True, lip=.02):
    p.box(front, -w / 2, w / 2, -d + .02, 0, .08 if kick else 0, h - .04)
    if kick:
        p.box(DARK, -w / 2, w / 2, -d + .06, 0, 0, .08)
    p.box(top, -w / 2 - lip, w / 2 + lip, -d - lip, 0, h - .04, h, r=.006)


def till(p):
    """a cash register with its two screens"""
    p.block(BLACK, 0, -.2, 0, .42, .4, .11, .01)
    p.block(DARK, 0, -.15, .11, .05, .05, .14)
    q = p.at(0, -.18, .25, 0, 14)
    q.block(BLACK, 0, 0, 0, .34, .03, .25, .008)
    q.pic('register', 0, .125, w=.30, y=.016, by=screen(260))
    p.at(.0, .04, .25, 180).pic('register', 0, .11, w=.28, y=-.03, by=screen(260))
    p.block(BLACK, .30, -.25, 0, .09, .16, .06, .01)
    p.block(PAPER, -.28, -.2, 0, .10, .14, .02)


def price(p, x, z, w=.11, y=0.0, k=None):
    p.at(x, y, z, p.rng.uniform(-5, 5), p.rng.uniform(-8, 4)).pic('pop', 0, 0, w=w, k=k, thick=.002)


def hanging_sign(p, w, name='sign', k=None, drop=.25, nits=0):
    """a board hanging from the ceiling (the pen is at the ceiling)"""
    for x in (-w * .4, w * .4):
        p.rod(ALU, (x, 0, -drop), (x, 0, 0), .003, 4)
    hh = w / p.room.tex['prints'][name][0][4]
    p.pic(name, 0, -drop - hh / 2, w=w, y=.012, k=k, thick=.02, by=lit(5000, nits) if nits else 'prints/satin')


def packs(p, nx, ny, nz, w, d, h, kind='carton', k=None, gap=.004, missing=.12, finish='satin'):
    """the same package piled up in rows, the top ones partly gone; the pen at the middle of the pile's front edge"""
    r = p.rng
    s = Stock(p)
    cell = s.cell(kind, k)
    for i in range(nx):
        for j in range(ny):
            top = nz - (r.randint(1, 2) if r.random() < missing and nz > 2 else 0)
            for q in range(top):
                s.put('box', cell, (i - (nx - 1) / 2) * (w + gap), (j + .5) * (d + gap), q * h, w, d, h * .985, r.gauss(0, 1.2), finish=finish)
    s.out()


def bargain_bin(p, w=.9, d=.6, h=.62, kinds=('sweets', 'carton', 'medicine'), n=46, colour=skin('satin', '#c9ccce')):
    """a wire basket on legs with goods tipped into it, and a big price"""
    r = p.rng
    for x in (-w / 2, w / 2):
        for y in (0, d):
            p.rod(colour, (x, y, 0), (x, y, h), .012, 5)
    for z in np.linspace(h * .45, h, 6):
        for a, b in (((-w / 2, 0), (w / 2, 0)), ((w / 2, 0), (w / 2, d)), ((w / 2, d), (-w / 2, d)), ((-w / 2, d), (-w / 2, 0))):
            p.rod(colour, (*a, z), (*b, z), .004, 4)
    p.box(shade(colour, .8), -w / 2, w / 2, 0, d, h * .45, h * .47)
    s = Stock(p)
    for i in range(n):
        _, cells, *_, finish = STOCK[r.choice(kinds)]
        t = r.uniform(.9, 1.2)
        s.put('flat', s.cell(cells), r.uniform(-.42, .42) * w, r.uniform(.12, .88) * d, h * .47 + (i / n) * h * .5, .13 * t, .17 * t, .05,
              r.uniform(-60, 60), finish=finish)
    s.out()
    q = p.at(0, d * .9, h)
    q.rod(colour, (0, 0, 0), (0, 0, .30), .006, 5)
    q.pic('pop', 0, .40, w=.40, k=r.choice((0, 3, 2)), thick=.006)


def lattice(p, x0, x1, z0, z1, colour=EBONY, step=.075, w=.022, d=.03, rails=2):
    """upright slats in a frame"""
    for x in np.arange(x0 + step / 2, x1, step):
        p.box(colour, x - w / 2, x + w / 2, -d, 0, z0, z1)
    for z in np.linspace(z0, z1, max(2, rails)):
        p.box(colour, x0, x1, -d - .004, .004, z - .02, z + .02)


def wainscot(room, h=1.0, colour=WALNUT, sides='LRB', step=.18):
    """boards on the lower part of the walls"""
    d = room.d
    for side, q, n in (('L', room.left(d / 2 - .2), d + .4), ('R', room.right(d / 2 - .2), d + .4), ('B', room.back(), room.w)):
        if side in sides:
            q.box(colour, -n / 2, n / 2, -.02, 0, 0, h, grain=1)
            q.box(shade(colour, .8), -n / 2, n / 2, -.04, 0, h, h + .035)
            for x in np.arange(-n / 2, n / 2, step):
                q.box(shade(colour, .35), x - .004, x + .004, -.0215, 0, .05, h)


# ------------------------------------------------------------------------------------------------ ceilings: the pen is at the ceiling

def line_light(p, length, w=.09, nits=7000, t=5000, drop=.05, along=True, case=WHITE):
    """a slim fitting under the ceiling, lit below; along: runs in y from 0 to length, else in x about 0"""
    a = (-w / 2, w / 2, 0, length) if along else (-length / 2, length / 2, -w / 2, w / 2)
    if drop > .1:
        for k in (.12, .88):
            x = 0 if along else -length / 2 + k * length
            y = k * length if along else 0
            p.rod(ALU, (x, y, -drop + .03), (x, y, 0), .003, 4)
        p.box(case, *a, -drop, -drop + .04)
    else:
        p.box(case, *a, -drop, 0)
    e = .012
    x0, x1, y0, y1 = a[0] + e, a[1] - e, a[2] + e, a[3] - e
    p.quad(lamp(t, nits), (x0, y1, -drop - .002), (x1, y1, -drop - .002), (x1, y0, -drop - .002), (x0, y0, -drop - .002))


def light_row(p, length, n, w=.09, nits=7000, t=5000, gap=.10, dead=(), **kw):
    """fittings end to end along y; dead: the ones that are off"""
    one = (length - gap * (n - 1)) / n
    for k in range(n):
        line_light(p.at(0, k * (one + gap), 0), one, w, nits if k not in dead else 6, t, **kw)


def panel_light(p, w=.6, d=.6, nits=3200, t=5000, trim=WHITE):
    """a recessed panel flush with the ceiling"""
    p.box(trim, -w / 2 - .02, w / 2 + .02, -d / 2 - .02, d / 2 + .02, -.012, 0)
    p.quad(lamp(t, nits), (-w / 2, d / 2, -.014), (w / 2, d / 2, -.014), (w / 2, -d / 2, -.014), (-w / 2, -d / 2, -.014))


def troffer(p, w=.3, d=1.24, tubes=2, nits=9000, t=5000, on=True):
    """an office's sunk fitting: bare tubes before a white reflector"""
    p.box(WHITE, -w / 2 - .015, w / 2 + .015, -d / 2 - .015, d / 2 + .015, -.008, 0)
    if on:
        p.quad(lamp(t, nits * .22), (-w / 2, d / 2, -.010), (w / 2, d / 2, -.010), (w / 2, -d / 2, -.010), (-w / 2, -d / 2, -.010))
    for k in range(tubes):
        x = (k - (tubes - 1) / 2) * w * .5
        p.tube(lamp(t, nits) if on else skin('gloss', '#b9bcbd'), [(x, -d / 2 + .02, -.03), (x, d / 2 - .02, -.03)], .014, 6)


def downlight(p, cd=900, t=3000, cone=95, r=.055, nits=None):
    """a sunk lamp: a bright disc in a ring, and the light it throws down"""
    p.cyl(WHITE, 0, 0, -.006, 0, r * 1.35, seg=14)
    p.cyl(lamp(t, nits or cd / (math.pi * r * r) * .28), 0, 0, -.009, -.007, r, seg=12)
    p.spot(0, 0, -.03, (0, 0, -3), cd, t, cone, .8, r)


def track(p, length, along=True, colour=BLACK):
    if along:
        p.box(colour, -.017, .017, 0, length, -.03, 0)
    else:
        p.box(colour, -length / 2, length / 2, -.017, .017, -.03, 0)


def track_spot(p, to, cd=2200, t=3500, cone=38, colour=BLACK, body=.12, r=.038, drop=.10):
    """a spotlight on a track; `to` in the pen's own metres"""
    way = np.array(to, float) - (0, 0, -drop)
    way /= np.linalg.norm(way)
    a = np.array([0, 0, -drop])
    p.rod(colour, (0, 0, -.03), tuple(a), .008, 5)
    b = a + way * body * .6
    p.tube(colour, [tuple(a - way * body * .4), tuple(b)], r, 10)
    s = _turned([(r * .86, 0), (0, 0.001)], 10)
    m = np.array(Vector(way).to_track_quat('Z', 'Y').to_matrix())
    p.add(lamp(t, 26000), (s.v @ m.T) + b + way * .002, s.f)
    p.spot(*(b + way * .01), to, cd, t, cone, .55, r)


def pendant(p, drop, shade_r=.14, shade_h=.16, colour=BLACK, t=2700, nits=5000, cd=160, kind='cone', cord=BLACK):
    """a lamp on a cord: `drop` = how far under the ceiling its lower edge hangs"""
    z = -drop
    p.cyl(cord, 0, 0, -.025, 0, .045, seg=10)
    p.rod(cord, (0, 0, z + shade_h), (0, 0, 0), .004, 5)
    if kind == 'cone':
        p.turn(colour, 0, 0, z, [(shade_r, 0), (shade_r * .97, .012), (shade_r * .34, shade_h * .86), (shade_r * .22, shade_h), (0, shade_h)], 18)
        p.turn(skin('satin', '#e6dfcf'), 0, 0, z, [(shade_r * .33, shade_h * .82), (shade_r * .95, .008)], 18)
        p.ball(lamp(t, nits), 0, 0, z + shade_h * .30, .032, seg=10)
        p.spot(0, 0, z + shade_h * .25, (0, 0, z - 2), cd * 1.6, t, 150, .5, .05)
        p.bulb(0, 0, z + .01, cd * .25, t, .06)
    elif kind == 'globe':
        p.ball(lamp(t, nits * .18), 0, 0, z + shade_r, shade_r, seg=16)
        p.cyl(BRASS, 0, 0, z + shade_r * 1.9, z + shade_r * 1.9 + .05, .03, seg=8)
    elif kind == 'drum':
        # cloth round the lamp: it glows itself, brightest in its middle, and throws its light up and down
        for k in range(4):
            a, b = z + shade_h * k / 4, z + shade_h * (k + 1) / 4
            p.turn(lamp(t, nits * (.055 if k in (0, 3) else .085)), 0, 0, 0, [(shade_r, a), (shade_r, b)], 22)
        p.turn(lamp(t, nits * .13), 0, 0, z + .01, [(0, 0), (shade_r * .98, .001)], 22)
        p.spot(0, 0, z - .01, (0, 0, z - 2), cd, t, 150, .6, .08)
    elif kind == 'bare':
        p.cyl(BLACK, 0, 0, z + .07, z + .13, .02, seg=8)
        p.ball(lamp(t, nits * 2), 0, 0, z + .035, .032, .032, .042, seg=12)
        p.bulb(0, 0, z + .03, cd, t, .04)


def ceiling_lamp(p, r=.26, t=2900, nits=2600, h=.10):
    """the round flat lamp nearly every Japanese room has"""
    p.cyl(WHITE, 0, 0, -.03, 0, r * 1.03, seg=28)
    p.turn(lamp(t, nits), 0, 0, 0, [(0, -h), (r * .55, -h * .97), (r * .85, -h * .80), (r, -.03)], 28)


def square_lamp(p, w=.46, t=2900, nits=1500, drop=.35):
    """the square wooden lamp of a tatami room, with its pull cord"""
    z = -drop - .13
    for x, y in ((-.3, 0), (.3, 0), (0, .3), (0, -.3)):
        p.rod(EBONY, (x * w, y * w, z + .13), (0, 0, 0), .003, 4)
    p.box(lamp(t, nits), -w / 2, w / 2, -w / 2, w / 2, z, z + .12)
    for s in (-1, 1):
        for zz in (z - .005, z + .115):
            p.box(PINE, -w / 2 - .02, w / 2 + .02, s * w / 2 - .012, s * w / 2 + .012, zz, zz + .018)
            p.box(PINE, s * w / 2 - .012, s * w / 2 + .012, -w / 2 - .02, w / 2 + .02, zz, zz + .018)
        p.box(PINE, -.008, .008, s * w / 2 - .004, s * w / 2 + .004, z, z + .12)
        p.box(PINE, s * w / 2 - .004, s * w / 2 + .004, -.008, .008, z, z + .12)
    p.rod(PAPER, (0, 0, z - .45), (0, 0, z), .003, 4)
    p.ball(PINE, 0, 0, z - .46, .014, seg=8)


def cassette(p, w=.92, colour=WHITE):
    """an air conditioner in the ceiling: four slots round a grille"""
    a = w / 2
    p.box(colour, -a, a, -a, a, -.035, 0, r=.012)
    dark = skin('matte', '#4d4f51')
    for s in (-1, 1):
        p.box(dark, -a * .62, a * .62, s * a * .80 - .028, s * a * .80 + .028, -.037, -.03)
        p.box(dark, s * a * .80 - .028, s * a * .80 + .028, -a * .62, a * .62, -.037, -.03)
    p.box(skin('matte', '#a9aaa8'), -a * .56, a * .56, -a * .56, a * .56, -.038, -.03)
    for k in range(9):
        y = -a * .5 + k * a / 8
        p.box(skin('matte', '#5d5f60'), -a * .54, a * .54, y - .008, y + .008, -.0395, -.03)


def vent(p, w=.42, colour=WHITE):
    """a square air outlet in steps"""
    for k in range(4):
        q = w / 2 * (1 - k * .24)
        p.box(colour if k % 2 == 0 else skin('matte', '#6a6c6d'), -q, q, -q, q, -.012 - k * .004, 0)


def slot_vent(p, length=1.2, along=False):
    a = (-.05, .05, 0, length) if along else (-length / 2, length / 2, -.05, .05)
    p.box(WHITE, *a, -.008, 0)
    b = (-.03, .03, .02, length - .02) if along else (-length / 2 + .02, length / 2 - .02, -.03, .03)
    p.box(skin('matte', '#2c2d2e'), *b, -.0095, 0)


def smoke(p):
    p.cyl(WHITE, 0, 0, -.045, 0, .05, .055, seg=12)
    p.cyl(led('#ff3020', 60), 0, 0, -.048, -.045, .006, seg=6)


def sprinkler(p):
    p.cyl(CHROME, 0, 0, -.012, 0, .035, seg=10)
    p.rod(CHROME, (0, 0, -.05), (0, 0, 0), .009, 6)


def speaker(p):
    p.cyl(WHITE, 0, 0, -.012, 0, .10, seg=16)
    p.cyl(skin('matte', '#8d8f8f'), 0, 0, -.014, -.01, .08, seg=16)


def camera_dome(p):
    p.cyl(WHITE, 0, 0, -.03, 0, .065, seg=14)
    p.ball(skin('gloss', '#101114'), 0, 0, -.03, .05, .05, .045, seg=12)


def exit_lamp(p, w=.33):
    """on a wall or hanging; the pen at its middle"""
    h = w * 72 / 160
    p.box(WHITE, -w / 2 - .01, w / 2 + .01, -.05, 0, -h / 2 - .01, h / 2 + .01)
    p.pic('exit', 0, 0, w=w, y=-.05, by=lit(5000, 420))


def duct(p, a, b, r, colour=skin('steel', '#9fa3a6'), rings=.9):
    """a round air duct with its joints; its end at `a` is a grille"""
    p.tube(colour, [a, b], r, 16)
    a, b = np.array(a, float), np.array(b, float)
    way = (b - a) / np.linalg.norm(b - a)
    q = p.at(*a, math.degrees(math.atan2(-way[0], way[1])), 90)
    q.cyl(skin('satin', '#8f9294'), 0, 0, -.012, .012, r * 1.05, seg=18)
    for k in range(4):
        q.cyl((skin('matte', '#3f4143'), skin('satin', '#a9acad'))[k % 2], 0, 0, .012, .014 + k * .003, r * (.88 - .2 * k), seg=18)
    n = int(np.linalg.norm(b - a) / rings)
    for k in range(1, n + 1):
        c = a + (b - a) * k / (n + 1)
        d = (b - a) / np.linalg.norm(b - a) * .012
        p.tube(colour, [tuple(c - d), tuple(c + d)], r * 1.04, 16)


# ------------------------------------------------------------------------------------------------ walls

def skirting(room, h=.07, colour=WHITE, t=.012, sides='LRB'):
    w, d = room.w / 2, room.d
    if 'B' in sides:
        room.box(colour, -w, w, d - t, d, 0, h)
    if 'L' in sides:
        room.box(colour, -w, -w + t, -.4, d, 0, h)
    if 'R' in sides:
        room.box(colour, w - t, w, -.4, d, 0, h)


def cornice(room, h=.05, colour=WHITE, t=.03):
    w, d, z = room.w / 2, room.d, room.h
    room.box(colour, -w, w, d - t, d, z - h, z)
    room.box(colour, -w, -w + t, -.4, d, z - h, z)
    room.box(colour, w - t, w, -.4, d, z - h, z)


def socket(p):
    p.box(WHITE, -.035, .035, -.008, 0, 0, .12)
    for z in (.035, .08):
        for x in (-.010, .010):
            p.box(BLACK, x - .002, x + .002, -.0095, 0, z, z + .012)


def switch(p):
    p.box(WHITE, -.035, .035, -.008, 0, 0, .12)
    p.box(shade(WHITE, .9), -.018, .018, -.013, 0, .03, .09)


def door(p, w=.85, h=2.05, colour=skin('grain/satin', '#8a6a4a'), frame=WHITE, handle=ALU, slit=False, pane=False, window=None, plate=False):
    """a door in its frame. slit: a glazed strip; window: a lit or dark pane (skin)"""
    f = .06
    p.box(frame, -w / 2 - f, -w / 2, -.04, 0, 0, h + f)
    p.box(frame, w / 2, w / 2 + f, -.04, 0, 0, h + f)
    p.box(frame, -w / 2, w / 2, -.04, 0, h, h + f)
    p.box(colour, -w / 2 + .005, w / 2 - .005, -.02, 0, .008, h - .005, grain=1)
    if slit:
        p.box(window or BLACK, -.05, .05, -.024, 0, .55, h - .3)
    if pane:
        p.box(window or BLACK, -w * .3, w * .3, -.024, 0, h * .5, h - .22)
    x = w / 2 - .08
    p.box(handle, x - .02, x + .02, -.027, -.02, .92, 1.10)
    p.rod(handle, (x, -.06, 1.02), (x - .11, -.06, 1.02), .010, 6)
    p.rod(handle, (x, -.06, 1.02), (x, -.02, 1.02), .010, 6)
    if plate:
        p.box(skin('satin', '#c9cccd'), -.13, .13, -.026, 0, h * .77, h * .77 + .07)
        p.box(DARK, -.08, .06, -.027, 0, h * .77 + .025, h * .77 + .045)


def window(p, w=1.7, h=1.2, z=.9, panes=2, frame=ALU, night=skin('polish', '#07090d')):
    """a window seen from inside at night: black, a mirror of the room"""
    p.box(frame, -w / 2 - .04, w / 2 + .04, -.03, 0, z - .04, z + h + .04)
    p.box(night, -w / 2, w / 2, -.032, 0, z, z + h)
    for k in range(panes + 1):
        x = -w / 2 + w * k / panes
        p.box(frame, x - .02, x + .02, -.045, 0, z, z + h)
    for zz in (z, z + h):
        p.box(frame, -w / 2, w / 2, -.045, 0, zz - .02, zz + .02)


def curtain(p, x0, x1, z0, z1, colour, folds=None, depth=.045, y=-.08, mat=None, gather=1.0):
    """cloth hanging in folds"""
    r = p.rng
    n = max(12, int((x1 - x0) / .018))
    folds = folds or (x1 - x0) / .11
    u = np.linspace(0, 1, n)
    ph, a2, ph2 = r.random() * 6, r.uniform(.2, .5), r.random() * 6
    rows = []
    for t in np.linspace(0, 1, 5):
        amp = depth * (.55 + .45 * (1 - t)) * gather
        wave = np.sin(u * folds * 6.283 + ph) + a2 * np.sin(u * folds * 2.7 * 2.4 + ph2 + t * .8)
        x = x0 + (x1 - x0) * u + .010 * np.cos(u * folds * 6.283 + ph)
        rows.append(np.stack([x, y + amp * wave * .6, np.full(n, z0 + (z1 - z0) * t)], axis=1))
    p.sheet(mat or skin('cloth', colour), np.array(rows))


def curtain_rail(p, w, z, colour=WALNUT, box=False):
    if box:
        p.box(colour, -w / 2, w / 2, -.14, 0, z - .02, z + .10)
    else:
        p.rod(colour, (-w / 2, -.08, z), (w / 2, -.08, z), .014, 8)
        for s in (-1, 1):
            p.ball(colour, s * w / 2, -.08, z, .025, seg=10)
            p.rod(colour, (s * w * .45, -.08, z), (s * w * .45, 0, z), .008, 6)


def blind(p, w, z0, z1, colour=skin('satin', '#cfccc2'), slat=.05, open_=35):
    """slats across a window"""
    for z in np.arange(z0, z1, slat * .85):
        q = p.at(0, -.05, z, 0, open_)
        q.quad(colour, (-w / 2, -slat / 2, 0), (w / 2, -slat / 2, 0), (w / 2, slat / 2, 0), (-w / 2, slat / 2, 0))
    p.box(colour, -w / 2, w / 2, -.08, -.02, z1, z1 + .05)
    for x in (-w * .35, w * .35):
        p.rod(PAPER, (x, -.07, z0), (x, -.07, z1), .002, 4)


def aircon(p, w=.80, colour=skin('satin', '#e6e4de')):
    """a wall unit; the pen at its upper edge's middle"""
    p.box(colour, -w / 2, w / 2, -.23, 0, -.29, 0, r=.03)
    p.box(skin('matte', '#3f4143'), -w / 2 + .04, w / 2 - .04, -.215, -.05, -.292, -.26)
    p.box(shade(colour, .82), -w / 2 + .01, w / 2 - .01, -.232, -.2, -.085, -.081)
    p.box(led('#50ff70', 40), w / 2 - .09, w / 2 - .08, -.2325, -.2, -.23, -.225)
    p.tube(colour, [(w / 2 - .03, -.05, -.2), (w / 2 + .07, -.045, -.22), (w / 2 + .10, -.045, -.12), (w / 2 + .10, -.045, .3)], .03, 8)


def clock(p, r=.16, k=0):
    p.at(0, -.03, 0).pic('clock', 0, 0, w=r * 2.0, k=k)
    p.tube([DARK, WALNUT, CHROME][k % 3], [(r * math.cos(a), -.03, r * math.sin(a)) for a in np.linspace(0, 6.283, 25)], .014, 6)


def frame(p, name='art', w=.5, k=None, colour=EBONY, mat=.03, h=None):
    """a framed picture, the pen at its middle"""
    q = p.at(0, -.02, 0)
    ww, hh = q.pic(name, 0, 0, w=w, h=h, k=k)
    a, b, t = ww / 2 + mat, hh / 2 + mat, .015
    p.box(PAPER, -a, a, -.018, 0, -b, b)
    for s in (-1, 1):
        p.box(colour, s * a - t, s * a + t, -.03, 0, -b - t, b + t)
        p.box(colour, -a, a, -.03, 0, s * b - t, s * b + t)


def poster(p, x, z, h=.72, k=None, y=0.0, name='poster', turn=1.0):
    p.at(x, y - .002, z, 0, 0, p.rng.uniform(-turn, turn)).pic(name, 0, 0, h=h, k=k)


QUIET = (0, 4, 7, 8, 11, 12, 13, 14, 16, 17)      # posters that sell nothing: offices, schools, homes


def notices(p, x0, x1, z0, z1, n, name, posters=QUIET):
    """papers pinned up as they came"""
    r = p.rng
    for k in range(n):
        q = p.at(r.uniform(x0, x1), -.002 - k * .0006, r.uniform(z0, z1), 0, 0, r.uniform(-4, 4))
        what = r.choice(name)
        w = {'poster': .24, 'table': .21, 'pop': .15, 'memo': .13, 'strip': .07, 'slip': .08, 'calendar': .22, 'kids': .28, 'art': .2}[what]
        q.pic(what, 0, 0, w=w, k=r.choice(posters) if what == 'poster' else None)


def whiteboard(p, w=1.8, k=0, z=.95):
    h = w / 2
    p.box(ALU, -w / 2 - .02, w / 2 + .02, -.025, 0, z - .02, z + h + .02)
    p.pic('white', 0, z + h / 2, w=w, y=-.025, k=k, by='prints/semi')
    p.box(ALU, -w / 2, w / 2, -.09, -.02, z - .035, z - .02)
    for i, c in enumerate(('#2a3244', '#b0302c', '#2c5aa0')):
        p.rod(skin('satin', c), (-.3 + i * .16, -.06, z - .01), (-.18 + i * .16, -.06, z - .01), .009, 6)
    p.box(DARK, .3, .44, -.085, -.045, z - .02, z + .02)


def extinguisher(p):
    p.cyl(RED, 0, -.12, .02, .42, .07, seg=14)
    p.ball(RED, 0, -.12, .42, .07, seg=12)
    p.cyl(BLACK, 0, -.12, .46, .53, .02, seg=8)
    p.box(BLACK, -.02, .10, -.135, -.105, .53, .55)
    p.tube(BLACK, [(.02, -.12, .5), (.10, -.12, .42), (.09, -.13, .2)], .010, 6)
    p.box(PAPER, -.05, .05, -.193, -.185, .15, .32)


# ------------------------------------------------------------------------------------------------ tables, seats

def table(p, w=.8, d=.8, h=.72, top=OAK, legs=None, style='legs', t=.03):
    legs = legs or top
    p.box(top, -w / 2, w / 2, -d / 2, d / 2, h - t, h, r=.006)
    if style == 'legs':
        for x in (-w / 2 + .05, w / 2 - .05):
            for y in (-d / 2 + .05, d / 2 - .05):
                p.block(legs, x, y, 0, .045, .045, h - t)
        p.box(legs, -w / 2 + .07, w / 2 - .07, -d / 2 + .045, -d / 2 + .06, h - t - .07, h - t)
    elif style == 'post':
        p.cyl(legs, 0, 0, .02, h - t, .03, seg=10)
        p.cyl(legs, 0, 0, 0, .02, min(w, d) * .33, seg=18)
    elif style == 'frame':
        for x in (-w / 2 + .04, w / 2 - .04):
            for y in (-d / 2 + .04, d / 2 - .04):
                p.block(legs, x, y, 0, .03, .03, h - t)
            p.box(legs, x - .015, x + .015, -d / 2 + .04, d / 2 - .04, h - t - .04, h - t)
    elif style == 'panel':
        for x in (-w / 2 + .02, w / 2 - .02):
            p.box(legs, x - .015, x + .015, -d / 2 + .03, d / 2 - .03, 0, h - t)
        p.box(legs, -w / 2 + .03, w / 2 - .03, d / 2 - .1, d / 2 - .08, h * .35, h - t)


def round_table(p, r=.3, h=.72, top=OAK, foot=BLACK):
    p.cyl(top, 0, 0, h - .025, h, r, seg=28)
    p.cyl(foot, 0, 0, .02, h - .025, .025, seg=10)
    p.cyl(foot, 0, 0, 0, .02, r * .65, seg=20)


def chair(p, seat=OAK, legs=None, h=.44, back=.80, w=.42, cushion=None, style='slats'):
    """a wooden or steel chair looking to -y"""
    legs = legs or seat
    d = .42
    t = .018 if legs[0].startswith(('steel', 'chrome')) else .032
    for x in (-w / 2 + t / 2, w / 2 - t / 2):
        p.block(legs, x, -d + t / 2, 0, t, t, h)
        p.tube(legs, [(x, -.01, 0), (x, -.02, h), (x, .05, back)], t * .55, 6)
    p.box(seat, -w / 2, w / 2, -d, 0, h, h + .025, r=.01)
    if cushion:
        p.box(cushion, -w / 2 + .01, w / 2 - .01, -d + .01, -.02, h + .022, h + .06, r=.02)
    q = p.at(0, .02, h, 0, -7)
    if style == 'slats':
        for z in (.16, .25, .34):
            q.box(seat, -w / 2 + .01, w / 2 - .01, -.008, .010, z - .025, z + .02)
    else:
        q.box(cushion or seat, -w / 2 + .01, w / 2 - .01, -.012, .012, .12, back - h, r=.01)


def stool(p, h=.45, r=.17, seat=RED, foot=CHROME, style='post'):
    p.cyl(skin('satin', '#2a2a2c'), 0, 0, h - .05, h - .03, r, seg=20)
    p.turn(seat, 0, 0, h - .035, [(r, 0), (r * 1.02, .02), (r * .9, .04), (0, .046)], 20)
    if style == 'post':
        p.cyl(foot, 0, 0, 0, h - .04, .024, seg=10)
        p.cyl(foot, 0, 0, 0, .018, r * .95, seg=20)
        if h > .6:
            p.tube(foot, [(r * .75 * math.cos(a), r * .75 * math.sin(a), .24) for a in np.linspace(0, 6.283, 17)], .010, 6)
    else:
        for k in range(4):
            a = math.pi / 4 + k * math.pi / 2
            p.rod(foot, (r * .7 * math.cos(a), r * .7 * math.sin(a), h - .04), (r * 1.05 * math.cos(a), r * 1.05 * math.sin(a), 0), .013, 6)


def office_chair(p, colour='#33363b', mesh=False, arms=True, shell=BLACK, h=.45):
    """a desk chair looking to -y"""
    c = skin('cloth', colour)
    p.box(c, -.24, .24, -.26, .22, h, h + .08, r=.035)
    q = p.at(0, .24, h + .06, 0, -10)
    q.box(c, -.22, .22, -.03, .03, .10, .58, r=.028)
    q.box(shell, -.04, .04, .02, .05, -.05, .35)
    p.cyl(CHROME if mesh else shell, 0, 0, .12, h, .025, seg=8)
    for k in range(5):
        a = k * 1.2566 + .3
        p.rod(shell, (0, 0, .11), (.29 * math.cos(a), .29 * math.sin(a), .07), .018, 6)
        p.ball(RUBBER, .29 * math.cos(a), .29 * math.sin(a), .03, .03, seg=8)
    if arms:
        for s in (-1, 1):
            p.tube(shell, [(s * .25, .12, h + .02), (s * .29, .10, h + .2), (s * .28, -.12, h + .22)], .014, 6)
            p.box(shell, s * .28 - .03, s * .28 + .03, -.16, .08, h + .21, h + .235, r=.01)


def pipe_chair(p, colour='#54708c'):
    """a stacking chair on a bent tube"""
    c = skin('semi', colour)
    for s in (-1, 1):
        x = s * .20
        p.tube(CHROME, [(x, -.36, 0), (x, -.34, .43), (x, .0, .44), (x, .06, .80)], .011, 6)
        p.tube(CHROME, [(x, .04, 0), (x, -.02, .44)], .011, 6)
    p.box(c, -.2, .2, -.38, 0, .43, .455, r=.01)
    p.at(0, .03, .44, 0, -8).box(c, -.2, .2, -.01, .01, .18, .37, r=.008)


def sofa(p, w=1.7, d=.85, colour='#7d7f7c', h=.40, back=.80, arms=.16, seats=2, legs=WALNUT, leather=False):
    c = skin('skin' if leather else 'cloth', colour)
    for x in (-w / 2 + .08, w / 2 - .08):
        for y in (-d + .08, -.08):
            p.block(legs, x, y, 0, .04, .04, .12)
    p.box(shade(c, .92), -w / 2 + .014, w / 2 - .014, -d + .026, -.01, .10, h - .10, r=.03)
    in_w = w - 2 * arms
    for k in range(seats):
        x0 = -in_w / 2 + k * in_w / seats
        p.box(c, x0 + .004, x0 + in_w / seats - .004, -d, -.18, h - .12, h + .03, r=.045, n=3)
        p.at(x0 + in_w / seats / 2, -.20, h - .02, 0, -9).box(c, -in_w / seats / 2 + .006, in_w / seats / 2 - .006, -.10, .10, 0, back - h + .02, r=.055, n=3)
    p.box(shade(c, .95), -w / 2 + .01, w / 2 - .01, -.17, 0, .10, back - .06, r=.05)
    if arms:
        for s in (-1, 1):
            x = s * (w / 2 - arms / 2)
            p.box(c, x - arms / 2, x + arms / 2, -d + .02, -.02, .10, h + .18, r=.05, n=3)


def cushion(p, w=.42, colour='#a8683c', h=.13, mat='cloth'):
    """a pillow standing on its edge or lying: thick in the middle, drawn out at the corners; the pen at its middle"""
    n = 9
    u = np.linspace(-1, 1, n)
    x, z = np.meshgrid(u, u)
    fat = (1 - np.abs(x) ** 2.6) * (1 - np.abs(z) ** 2.6)
    pull = 1 - .10 * (1 - np.abs(x * z)) * (np.maximum(np.abs(x), np.abs(z)) ** 3)
    for s in (-1, 1):
        p.sheet(skin(mat, colour), np.stack([x * pull * w / 2, s * fat ** .6 * h / 2, z * pull * w / 2], axis=2))


def bench(p, w=1.6, d=.42, h=.42, colour='#7b9a94', back=True, legs=ALU):
    """a waiting room's bench"""
    c = skin('skin', colour)
    n = max(1, round(w / .55))
    for k in range(n):
        x0 = -w / 2 + k * w / n
        p.box(c, x0 + .006, x0 + w / n - .006, -d - .06, -.06, h - .09, h, r=.03)
        if back:
            p.at(0, -.05, h, 0, -8).box(c, x0 + .006, x0 + w / n - .006, -.035, .035, .04, .38, r=.03)
    for x in (-w / 2 + .12, w / 2 - .12):
        p.tube(legs, [(x, -d, 0), (x, -d + .02, h - .1), (x, -.1, h - .1), (x, -.06, 0)], .015, 6)


# ------------------------------------------------------------------------------------------------ cupboards and shelves

def cabinet(p, w=.9, d=.4, h=1.0, colour=WHITE, doors=2, drawers=0, handle=ALU, foot=.05, gap='#2a2a2a'):
    """a cupboard: the joints between its doors are dark lines"""
    p.box(shade(colour, .55), -w / 2 + .02, w / 2 - .02, -d + .03, 0, 0, foot)
    p.box(colour, -w / 2, w / 2, -d + .02, 0, foot, h)
    p.box(skin('matte', gap), -w / 2 + .004, w / 2 - .004, -d + .012, -d + .02, foot + .004, h - .004)
    if drawers:
        hh = (h - foot) / drawers
        for k in range(drawers):
            p.box(colour, -w / 2 + .003, w / 2 - .003, -d, -d + .015, foot + k * hh + .003, foot + (k + 1) * hh - .003)
            p.box(handle, -.06, .06, -d - .018, -d, foot + (k + .72) * hh - .006, foot + (k + .72) * hh + .006)
    else:
        ww = w / doors
        for k in range(doors):
            a = -w / 2 + k * ww
            p.box(colour, a + .003, a + ww - .003, -d, -d + .015, foot + .003, h - .003, grain=1)
            x = a + ww - .04 if k % 2 == 0 else a + .04
            z = h - .22 if h < 1.3 else 1.0
            p.box(handle, x - .006, x + .006, -d - .018, -d, z, z + .12)


def bookcase(p, w=.8, d=.28, h=1.8, levels=5, colour=OAK, fill='mixed', back=True, full=.94):
    """open shelves of a home or an office. fill: 'books', 'mixed', 'binders', 'none'"""
    r = p.rng
    t = .02
    for s in (-1, 1):
        p.box(colour, s * (w / 2 - t / 2) - t / 2, s * (w / 2 - t / 2) + t / 2, -d, 0, 0, h, grain=1)
    if back:
        p.box(shade(colour, .85), -w / 2 + .003, w / 2 - .003, -.008, 0, 0, h - .003)
    step = (h - .06) / levels
    for i in range(levels + 1):
        z = .05 + i * step
        p.box(colour, -w / 2 + t, w / 2 - t, -d + .004, 0, min(z - t, h - t), min(z, h))
        if i == levels or fill == 'none':
            continue
        a, b = -w / 2 + t + .005, w / 2 - t - .005
        if fill == 'books' or (fill == 'mixed' and r.random() < .55):
            cut = b if r.random() < .5 else r.uniform(a + .3 * (b - a), b)
            books(p, a, cut, -d + r.uniform(.03, .07), z, step - .03, full=full)
            if cut < b - .12:
                trinkets(p, cut + .03, b, -d * .55, z, step - .04)
        elif fill == 'binders':
            binders(p, a, b, -d + .02, z, min(step - .03, .31))
        else:
            trinkets(p, a, b, -d * .55, z, step - .04)


def binders(p, x0, x1, y0, z, h=.31, full=.9):
    """office files in runs of one colour"""
    r = p.rng
    s = Stock(p)
    x = x0
    while x < x1 - .05:
        cell = s.cell('binder')
        w = r.choice((.045, .06, .08))
        for _ in range(r.randint(2, 7)):
            if x + w > x1:
                break
            if r.random() < full:
                t = r.uniform(.85, 1)
                s.put('box', cell, x + w / 2, y0 + .13 + r.random() * .01, z, w * .95, .26, h * r.uniform(.97, 1), 0, (t, t, t))
            x += w
        if r.random() < .25:
            x += r.uniform(.03, .14)
    s.out()


def trinkets(p, x0, x1, y, z, h):
    """what people put on shelves: boxes, a vase, a photograph, a small plant, a basket"""
    r = p.rng
    x = x0 + r.uniform(0, .04)
    while x < x1 - .06:
        k = r.randrange(7)
        w = min(r.uniform(.09, .22), x1 - x)
        q = p.at(x + w / 2, y, z, r.uniform(-12, 12))
        top = max(.05, h * r.uniform(.35, .85))
        if k == 0:
            q.block(skin('satin', r.choice(('#c9bfa8', '#7d8d8a', '#a8683c', '#d8d4ca', '#54606a'))), 0, 0, 0, w, .18, top)
        elif k == 1:
            v = min(.07, w / 2)
            q.turn(skin('gloss', r.choice(('#dcd8ce', '#54707c', '#8a4a34', '#c9b48a'))), 0, 0, 0,
                   [(v * .5, 0), (v, top * .35), (v * .8, top * .7), (v * .3, top * .85), (v * .4, top)], 14)
        elif k == 2:
            hh = min(top, .2)
            q.at(0, 0, 0, 0, -12).box(EBONY, -hh * .4, hh * .4, -.006, .006, 0, hh)
            q.at(0, 0, 0, 0, -12).pic('art', 0, hh / 2, h=hh * .8 * .62, y=-.007)
        elif k == 3 and h > .16:
            plant(q, min(h * .85, .24), 'bush', pot=min(.05, w / 2))
        elif k == 4:
            q.block(skin('weave/matte', r.choice(('#b99a6a', '#8d6d45', '#c9c2b2'))), 0, 0, 0, w, .2, min(top, .16), r=.02)
        elif k == 5:
            for j in range(r.randint(1, 4)):
                q.block(skin('satin', r.choice(('#c9bfa8', '#33484e', '#a84a3a', '#e0dcd2'))), r.uniform(-.01, .01), 0, j * .028, min(w, .2), .15, .026)
        else:
            q.cyl(skin('semi', r.choice(('#e0dcd2', '#262528', '#8a9a88'))), 0, 0, 0, min(top, .12), min(.045, w / 2), seg=14)
        x += w + r.uniform(.02, .10)


def wall_shelf(p, w=.9, d=.22, colour=OAK, t=.03, brackets=BLACK):
    p.box(colour, -w / 2, w / 2, -d, 0, -t, 0)
    for x in (-w * .38, w * .38):
        p.box(brackets, x - .01, x + .01, -d * .8, 0, -t - .012, -t)
        p.box(brackets, x - .01, x + .01, -.012, 0, -t - .15, -t)


# ------------------------------------------------------------------------------------------------ machines

def monitor(p, w=.54, k=None, nits=230, on=True, stand=True, z=.12, colour=BLACK):
    """a display on its foot; the pen on the table under it"""
    h = w * 9 / 16
    if stand:
        p.block(colour, 0, .04, 0, .22, .17, .012, r=.004)
        p.box(colour, -.03, .03, .05, .07, .01, z + h * .5)
    p.box(colour, -w / 2 - .008, w / 2 + .008, .015, .045, z - .008, z + h + .008, r=.004)
    if on:
        p.pic('desk', 0, z + h / 2, w=w, y=.015, k=k, by=screen(nits))
    else:
        p.panel(skin('polish', '#08090b'), -w / 2, w / 2, z, z + h, .013)


def keyboard(p, colour=DARK):
    p.at(0, 0, 0, 0, 3).block(colour, 0, 0, 0, .42, .13, .018, r=.005)
    p.block(colour, .29, 0, 0, .06, .10, .03, r=.013)


def laptop(p, on=True, colour=ALU, k=None):
    p.block(colour, 0, 0, 0, .33, .23, .016, r=.004)
    q = p.at(0, .115, .016, 0, -18)
    q.block(colour, 0, 0, 0, .33, .008, .215, r=.003)
    if on:
        q.pic('desk', 0, .108, w=.31, y=-.004, k=k, by=screen(230))


def printer(p, w=.62, h=1.1):
    """an office copier"""
    c = skin('satin', '#cdcfce')
    p.block(DARK, 0, -.33, 0, w, .6, .06)
    p.box(c, -w / 2, w / 2, -.63, -.02, .06, h * .62, r=.012)
    for k in range(3):
        p.box(shade(c, .8), -w / 2 + .03, w / 2 - .03, -.638, -.62, .12 + k * .17, .27 + k * .17)
    p.box(DARK, -w / 2 + .04, w / 2 - .04, -.60, -.06, h * .62, h * .80)
    p.box(c, -w / 2, w / 2, -.63, -.02, h * .80, h * .90, r=.012)
    p.box(DARK, -w / 2 + .03, w / 2 - .03, -.56, -.05, h * .90, h, r=.015)
    q = p.at(w * .28, -.62, h * .88, 0, -30)
    q.block(BLACK, 0, 0, 0, .24, .02, .15)
    q.pic('register', 0, .075, w=.2, y=-.011, by=screen(240))
    p.box(PAPER, -w * .3, w * .2, -.5, -.2, h * .625, h * .64)


def tv(p, w=1.1, k=None, nits=260, on=True, z=.08, lights=False, foot=True):
    """a television; the pen on what it stands on. lights: whether it lights the room"""
    h = w * 9 / 16
    p.box(BLACK, -w / 2 - .012, w / 2 + .012, -.055, -.02, z - .012, z + h + .012, r=.004)
    if on:
        p.pic('tv', 0, z + h / 2, w=w, y=-.055, k=k, by=lit(6500, nits) if lights else screen(nits))
    else:
        p.panel(skin('polish', '#0a0b0d'), -w / 2, w / 2, z, z + h, -.057)
    if foot:
        for s in (-1, 1):
            p.box(BLACK, s * w * .34 - .012, s * w * .34 + .012, -.14, .06, 0, z)


def microwave(p, w=.46):
    c = p.rng.choice((WHITE, DARK, BLACK))
    p.box(c, -w / 2, w / 2, -.36, 0, 0, .28, r=.012)
    p.box(skin('gloss', '#101214'), -w / 2 + .03, w * .24, -.366, -.35, .04, .24)
    p.box(led('#60ffb0', 60), w * .30, w * .42, -.366, -.35, .20, .225)


def rice_cooker(p):
    p.block(WHITE, 0, -.16, 0, .25, .32, .20, r=.06, n=3)
    p.block(DARK, 0, -.31, .10, .12, .02, .05)


def kettle(p, colour=STEEL):
    p.turn(colour, 0, 0, 0, [(.085, 0), (.09, .02), (.075, .12), (.03, .15), (0, .16)], 16)
    p.tube(BLACK, [(-.07, 0, .12), (-.05, 0, .20), (.05, 0, .20), (.07, 0, .12)], .009, 6)
    p.rod(colour, (.07, 0, .06), (.14, 0, .12), .014, 8)


def pot(p, r=.18, h=.36, colour=STEEL, lid=False, full=None):
    p.cyl(colour, 0, 0, 0, h, r, seg=20)
    if full:
        p.cyl(full, 0, 0, h, h + .002, r * .93, seg=20)
    p.tube(colour, [(r * math.cos(a), r * math.sin(a), h) for a in np.linspace(0, 6.283, 21)], .007, 5)
    for s in (-1, 1):
        p.tube(colour, [(s * r, -.04, h * .8), (s * (r + .035), -.03, h * .8), (s * (r + .035), .03, h * .8), (s * r, .04, h * .8)], .007, 5)
    if lid:
        p.turn(colour, 0, 0, h, [(r, 0), (r * .9, .02), (0, .035)], 20)
        p.ball(BLACK, 0, 0, h + .05, .018, seg=8)


# ------------------------------------------------------------------------------------------------ table ware

CHINA = ('#dedbd2', '#d9d5ca', '#30384a', '#7a3a2a', '#26282a', '#8a9a88')


def bowl(p, x, y, z, r=.075, h=.07, colour='#dedbd2', food=None):
    p.turn(skin('semi', colour), x, y, z, [(r * .45, 0), (r * .5, .01), (r * .92, h * .7), (r, h)], 16)
    p.turn(skin('semi', food or '#c9c4b8'), x, y, z + h * (.82 if food else .4), [(r * (.95 if food else .7), 0), (0, .004)], 16)


def bowls(p, x, y, z, n, r=.09, colour='#dedbd2'):
    """a stack"""
    for k in range(n):
        p.turn(skin('semi', colour), x, y, z + k * .022, [(r * .45, 0), (r * .92, r * .55), (r, r * .75)], 14)


def plate(p, x, y, z, r=.10, colour='#dedbd2', food=True):
    p.turn(skin('semi', colour), x, y, z, [(r * .6, 0), (r, .015), (r * .97, .018), (r * .6, .006), (0, .006)], 18)
    if food:
        rng = p.rng
        for _ in range(rng.randint(3, 7)):
            a, t, q = rng.random() * 6.283, rng.random() * r * .5, rng.uniform(.012, .026)
            p.ball(skin('satin', rng.choice(('#a8682c', '#6c8f3c', '#b23a24', '#d9b46a', '#e0d4b0', '#5b3018'))), x + t * math.cos(a),
                   y + t * math.sin(a), z + .012, q, q * 1.2, q * .7, seg=8)


def glass(p, x, y, z, h=.13, r=.033, drink='#c98a1e', foam=True):
    """a tumbler or a beer glass"""
    p.cyl(skin('gloss', drink), x, y, z, z + h * .82, r * .86, r, seg=12)
    p.cyl(skin('matte', '#e6e1d3') if foam else skin('gloss', drink), x, y, z + h * .82, z + h, r, seg=12)


def mug(p, x, y, z, colour='#dedbd2', r=.04, h=.09):
    p.cyl(skin('semi', colour), x, y, z, z + h, r, seg=12)
    p.cyl(skin('gloss', '#2a1810'), x, y, z + h, z + h + .001, r * .85, seg=12)
    p.tube(skin('semi', colour), [(x + r, y, z + h * .75), (x + r + .028, y, z + h * .7), (x + r + .028, y, z + h * .35), (x + r, y, z + h * .25)], .006, 5)


def table_kit(p, x=0.0, y=0.0, z=0.0):
    """what stands on an eating house's table all day: sauces, chopsticks, napkins, a menu"""
    r = p.rng
    q = p.at(x, y, z, r.uniform(-10, 10))
    q.cyl(skin('gloss', '#2a140c'), -.07, 0, 0, .10, .022, .018, seg=10)
    q.cyl(RED, -.07, 0, .10, .125, .014, seg=8)
    q.cyl(skin('gloss', '#c9b48a'), -.02, .01, 0, .09, .020, .018, seg=10)
    q.cyl(skin('semi', '#8c231f'), .03, -.01, 0, .075, .022, seg=10)
    q.block(WALNUT, .10, 0, 0, .055, .055, .09)
    for _ in range(7):
        q.rod(skin('satin', '#c9a878'), (.10 + r.uniform(-.018, .018), r.uniform(-.018, .018), .05),
              (.10 + r.uniform(-.03, .03), r.uniform(-.03, .03), .20), .004, 4)
    q.at(-.16, .03, 0, 0, -14).box(skin('semi', r.choice(('#8c231f', '#262528', '#b98a48'))), -.05, .05, -.004, .004, 0, .21)


def bottle(p, x, y, z, h=.30, r=.037, colour='#1d3018', label='#d8d2c0', cap='#b08a48'):
    p.turn(skin('gloss', colour), x, y, z, [(r * .95, 0), (r, .01), (r, h * .60), (r * .45, h * .76), (r * .36, h * .95), (0, h * .95)], 12)
    p.cyl(skin('semi', cap), x, y, z + h * .92, z + h, r * .42, seg=8)
    if label:
        p.cyl(skin('matte', label), x, y, z + h * .14, z + h * .46, r * 1.02, seg=12)


def bottles(p, x0, x1, y, z, h=(.36, .40), r=.050, step=(.108, .125), palette=None, full=.96):
    """a row on a bar's shelf"""
    rng = p.rng
    palette = palette or (('#1d3018', '#d8d2c0'), ('#3a2412', '#c9a85a'), ('#1a2a30', '#d8d2c0'), ('#26421e', '#2a2a2c'), ('#bcc8c4', '#d8d2c0'),
                          ('#4a1a14', '#d8b04a'), ('#141416', '#a8262a'))
    x = x0 + r
    c = rng.choice(palette)
    while x < x1 - r:
        if rng.random() < .55:
            c = rng.choice(palette)
        if rng.random() < full:
            hh = rng.uniform(*h)
            bottle(p, x, y + rng.uniform(-.006, .006), z, hh, r * rng.uniform(.9, 1.0), c[0], c[1], rng.choice(('#d8d4ca', '#b08a48', '#a8262a', '#262528')))
        x += rng.uniform(*step)


# ------------------------------------------------------------------------------------------------ plants

def _leaf(n=3, bend=.35, wide=.5):
    """a leaf along +z from its stalk, bending to -y"""
    v, f, uv = [], [], []
    for i in range(n + 1):
        t = i / n
        w = wide * (math.sin(math.pi * min(1, .12 + .88 * t)) ** .8) * .5 if i < n else .02
        y, z = -bend * t * t, t * (1 - .25 * bend * t)
        v += [(-w, y - .10 * w, z), (0, y + .06 * w, z), (w, y - .10 * w, z)]
        if i:
            a = (i - 1) * 3
            for k in (0, 1):
                f.append((a + k, a + k + 1, a + k + 4, a + k + 3))
                uv.append([(0, 0), (1, 0), (1, 1), (0, 1)])
    return Shape(v, f, uv, True)


LEAF, SWORD, FROND = _leaf(3, .35, .5), _leaf(4, .10, .13), _leaf(5, .65, .10)


def _aim(ways, spin):
    """rotations that send +z along `ways`"""
    z = ways / (np.linalg.norm(ways, axis=1)[:, None] + 1e-9)
    ref = np.where(np.abs(z[:, 2:3]) < .95, np.array([[0, 0, 1.0]]), np.array([[1.0, 0, 0]]))
    x = np.cross(ref, z)
    x /= np.linalg.norm(x, axis=1)[:, None]
    y = np.cross(z, x)
    c, s = np.cos(spin)[:, None], np.sin(spin)[:, None]
    return np.stack([x * c + y * s, y * c - x * s, z], axis=2)


def leaves(p, pos, ways, length, colour, shape=LEAF, spread=.28):
    n = len(pos)
    g = np.random.default_rng(p.rng.randrange(1 << 30))
    c = np.array(lin(colour))[None] * (1 + spread * g.standard_normal((n, 1))) * (1 + .10 * g.standard_normal((n, 3)))
    size = (np.broadcast_to(np.asarray(length, float), (n,)) * g.uniform(.7, 1.15, n))[:, None] * np.ones((1, 3))
    p.stamp(('leaf', (1, 1, 1)), shape, pos, size, turn=_aim(np.asarray(ways, float), g.normal(0, .5, n)), rgb=np.clip(c, .004, .6))


def plant(p, h=1.2, kind='bush', pot=.14, colour=None, potcolour=None, full=1.0):
    """a plant in its pot. kinds: bush, palm, sword, broad, trail (hanging down from its pot)"""
    r = p.rng
    g = np.random.default_rng(r.randrange(1 << 30))
    ph = pot * 1.7
    p.turn(skin('satin', potcolour or r.choice(('#d8d4ca', '#8a4a30', '#3a3b3e', '#b9a88a'))), 0, 0, 0,
           [(pot * .72, 0), (pot, ph), (pot * .9, ph), (pot * .86, ph * .9)], 18)
    p.turn(skin('matte', '#2a1c12'), 0, 0, ph * .9, [(pot * .88, 0), (0, .004)], 18)
    green = colour or r.choice(('#3f5f2c', '#4a6a30', '#35552f', '#56702f'))
    if kind == 'sword':
        n = int(12 * full)
        a = g.uniform(0, 6.283, n)
        pos = np.stack([np.cos(a) * pot * .4, np.sin(a) * pot * .4, np.full(n, ph * .9)], 1)
        ways = np.stack([np.cos(a) * .16, np.sin(a) * .16, np.ones(n)], 1)
        leaves(p, pos, ways, (h - ph), green, SWORD)
    elif kind == 'palm':
        for _ in range(int(9 * full)):
            a, lean = r.random() * 6.283, r.uniform(.25, .8)
            pts = [(math.cos(a) * lean * t ** 1.6 * h * .55, math.sin(a) * lean * t ** 1.6 * h * .55,
                    ph * .9 + (h - ph) * (t - .28 * lean * t ** 3)) for t in np.linspace(0, 1, 9)]
            p.tube(skin('leaf', '#5a6a34'), pts, np.linspace(.008, .003, 9), 5)
            q = np.array(pts)
            t = np.linspace(.35, 1, 26)
            c = np.stack([np.interp(t, np.linspace(0, 1, 9), q[:, k]) for k in range(3)], 1)
            way = np.gradient(c, axis=0)
            side = np.cross(way, (0, 0, 1.0))
            side /= np.linalg.norm(side, axis=1)[:, None] + 1e-9
            for s in (-1, 1):
                leaves(p, c, side * s + way / np.linalg.norm(way, axis=1)[:, None] * .7 + (0, 0, .1), h * .20 * np.sin(np.linspace(.6, 2.9, 26)),
                       green, FROND, .15)
    elif kind == 'trail':
        n = int(70 * full)
        a = g.uniform(0, 6.283, n)
        t = g.random(n) ** .8
        pos = np.stack([np.cos(a) * (pot * .8 + .04 * t), np.sin(a) * (pot * .8 + .04 * t), ph - t * h], 1)
        leaves(p, pos, np.stack([np.cos(a), np.sin(a), -.3 - t], 1), .085, green)
    else:
        big = kind == 'broad'
        for _ in range(3 if big else 4):
            a = r.random() * 6.283
            p.tube(skin('matte', '#5a4630'), [(0, 0, ph * .8), (math.cos(a) * .05, math.sin(a) * .05, h * .5),
                                              (math.cos(a) * h * .14, math.sin(a) * h * .14, h * .85)], .009 if h > .5 else .004, 5)
        n = int((34 if big else 170 if h > .5 else 46) * full)
        d = g.standard_normal((n, 3))
        d /= np.linalg.norm(d, axis=1)[:, None]
        t = g.random(n) ** .45
        mid = ph + (h - ph) * .62
        pos = d * t[:, None] * np.array([h * .30, h * .30, (h - ph) * .40]) + (0, 0, mid)
        pos[:, 2] = np.maximum(pos[:, 2], ph * .95)
        leaves(p, pos, d + (0, 0, -.25 if big else .1), h * (.22 if big else .085 if h > .5 else .2), green)


def _bloom():
    """a flower's head: a ruffled bowl of petals round a darker middle"""
    v, f, uv = [], [], []
    seg, rings = 10, ((.10, .0), (.40, .10), (.52, .42), (.40, .62), (.16, .46), (0, .40))
    for i, (r, z) in enumerate(rings):
        for k in range(seg):
            a = 2 * math.pi * k / seg
            q = r * (1 + (.22 if i in (1, 2, 3) else 0) * math.cos(5 * a + i * .9))
            v.append((q * math.cos(a), q * math.sin(a), z + (.10 if i in (2, 3) else 0) * math.cos(5 * a + i)))
    for i in range(len(rings) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            f.append((i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k))
            uv.append([(0, 0), (1, 0), (1, 1), (0, 1)])
    return Shape(v, f, uv, True)


BLOOM = _bloom()


def flowers(p, x, y, z, r=.10, h=.30, colour='#c04a5a', n=22, size=.030, green='#4a6a35', kind='bunch'):
    """cut flowers standing in something: heads of one kind, their stalks and leaves. kinds: bunch, tall (single stalks)"""
    g = np.random.default_rng(p.rng.randrange(1 << 30))
    a, t = g.uniform(0, 6.283, n), g.random(n) ** .5
    wide = 1.0 if kind == 'bunch' else .8
    drop = .22 * t * t if kind == 'bunch' else g.uniform(0, .38, n)
    head = np.stack([x + np.cos(a) * t * r * wide, y + np.sin(a) * t * r * wide, z + h * (1 - drop) + g.normal(0, .012, n)], 1)
    c = np.array(lin(colour))[None] * (1 + .20 * g.standard_normal((n, 1))) * (1 + .07 * g.standard_normal((n, 3)))
    s = size * g.uniform(1.3, 2.1, n)
    way = np.stack([np.cos(a) * t * .8, np.sin(a) * t * .8 - .35, np.ones(n)], 1)
    p.stamp(('satin', (1, 1, 1)), BLOOM, head, np.stack([s, s, s * g.uniform(.7, 1.1, n)], 1), turn=_aim(way, g.uniform(0, 6, n)), rgb=np.clip(c, .004, .8))
    for i in range(0, n, 2):                            # the stalks between
        p.rod(skin('leaf', '#55703a'), (x + (head[i][0] - x) * .35, y + (head[i][1] - y) * .35, z), tuple(head[i]), .0028, 4)
    m = int(n * 1.5)
    a, t = g.uniform(0, 6.283, m), g.random(m) ** .5
    pos = np.stack([x + np.cos(a) * t * r * .8, y + np.sin(a) * t * r * .8, z + h * g.uniform(.15, .80, m)], 1)
    leaves(p, pos, np.stack([np.cos(a), np.sin(a), g.uniform(.5, 1.8, m)], 1), h * .20, green)


# ------------------------------------------------------------------------------------------------ cloth and clothes

def _garment():
    """a shirt or coat on its hanger, hung on a rail along x: its flat side is y-z, so a rail shows sleeves and edges"""
    rows = [(0, .10, .30), (-.03, .30, .45), (-.09, .50, .8), (-.30, .46, 1.0), (-.65, .47, 1.05), (-1.0, .50, 1.1)]
    v, f, uv = [], [], []
    n = 12
    for z, hw, fat in rows:
        for k in range(n):
            a = 2 * math.pi * k / n
            fold = 1 + .35 * math.sin(3 * a + z * 9)
            v.append((.5 * fat * fold * math.copysign(abs(math.sin(a)) ** .8, math.sin(a)), -hw * math.cos(a), z))
    for i in range(len(rows) - 1):
        for k in range(n):
            k2 = (k + 1) % n
            f.append(((i + 1) * n + k, (i + 1) * n + k2, i * n + k2, i * n + k))
            uv.append([(k / n, 0), ((k + 1) / n, 0), ((k + 1) / n, 1), (k / n, 1)])
    for s in (-1, 1):                               # sleeves, hanging before and behind the body
        base = len(v)
        for z, y, q in ((-.07, .47, .055), (-.25, .53, .062), (-.55, .54, .055), (-.80, .53, .045)):
            for k in range(6):
                a = 2 * math.pi * k / 6
                v.append((.62 * math.sin(a), s * (y - q * math.cos(a)), z))
        for i in range(3):
            for k in range(6):
                k2 = (k + 1) % 6
                q = (base + (i + 1) * 6 + k, base + (i + 1) * 6 + k2, base + i * 6 + k2, base + i * 6 + k)
                f.append(q)
                uv.append([(0, 0), (1, 0), (1, 1), (0, 1)])
    return Shape(v, f, uv, True)


GARMENT = _garment()
WEAR = ('#d9d5ca', '#c9c2b2', '#2c2e33', '#2c2e33', '#1b1c20', '#3a4660', '#54606a', '#8a7a62', '#a89a80', '#6a5a4a', '#5b6650', '#8c3a34', '#b8794a',
        '#a3adb0', '#7a7f86', '#c4a8a0')


def rail_of_clothes(p, x0, x1, z, long=(.62, .80), step=.045, palette=WEAR, runs=(2, 6), yaw=6, sizes=(.40, .46)):
    """garments on a rail along x at height z"""
    r = p.rng
    pos, size, turn, rgb = [], [], [], []
    x = x0
    while x < x1:
        c, ln = np.array(lin(r.choice(palette))), r.uniform(*long)
        for _ in range(r.randint(*runs)):
            if x > x1:
                break
            pos.append((x, 0, z - .03))
            size.append((r.uniform(.04, .065), r.uniform(*sizes), ln * r.uniform(.97, 1.03)))
            turn.append(r.gauss(0, yaw))
            rgb.append(c * r.uniform(.85, 1.1))
            x += step * r.uniform(.7, 1.35)
    if pos:
        p.stamp(skin('cloth'), GARMENT, pos, size, yaw=turn, rgb=np.clip(np.array(rgb), .005, .8))
        for q in pos:
            p.rod(STEEL, (q[0], 0, z - .035), (q[0], 0, z + .012), .003, 4)


def clothes_rack(p, w=1.2, h=1.45, metal=BLACK, **kw):
    """a free-standing rail"""
    for x in (-w / 2, w / 2):
        p.rod(metal, (x, 0, .03), (x, 0, h), .013, 6)
        p.rod(metal, (x, -.22, .03), (x, .22, .03), .013, 6)
    p.rod(metal, (-w / 2, 0, h), (w / 2, 0, h), .013, 6)
    p.rod(metal, (-w / 2, 0, .12), (w / 2, 0, .12), .010, 6)
    rail_of_clothes(p, -w / 2 + .06, w / 2 - .06, h, **kw)


def folded(p, x, y, z, n=5, w=.27, d=.34, palette=WEAR, same=True, h=.028):
    """a pile of folded clothes"""
    r = p.rng
    c = r.choice(palette)
    for k in range(n):
        if not same:
            c = r.choice(palette)
        q = p.at(x + r.uniform(-.006, .006), y + r.uniform(-.006, .006), z + k * h, r.uniform(-2.5, 2.5))
        q.box(shade(skin('cloth', c), r.uniform(.85, 1.1)), -w / 2, w / 2, -d / 2, d / 2, 0, h * 1.06, r=.013)


def torso(p, h=1.62, wear='#2c2e33', legs='#54606a', stand=ALU):
    """a tailor's dummy without head or limbs, dressed"""
    c, b = skin('cloth', wear), skin('cloth', legs)
    p.cyl(stand, 0, 0, 0, .015, .15, seg=20)
    p.rod(stand, (0, 0, 0), (0, 0, h * .5), .012, 8)
    rings = [(.52, .155, .10), (.58, .17, .12), (.66, .15, .105), (.76, .175, .115), (.84, .205, .115), (.89, .19, .10), (.915, .08, .065), (.955, .055, .055)]
    n = 18
    pts = [[(q[1] * math.sin(a), -q[2] * math.cos(a), h * q[0]) for a in np.linspace(0, 6.283, n + 1)] for q in rings]
    p.sheet(c, pts[:7])
    p.sheet(skin('matte', '#cfc6b4'), pts[5:])
    p.ball(skin('matte', '#cfc6b4'), 0, 0, h * .955, .055, .055, .02, seg=12)
    pts = [[(q[1] * math.sin(a), -q[2] * math.cos(a), h * q[0]) for a in np.linspace(0, 6.283, n + 1)]
           for q in ((.20, .24, .17), (.40, .20, .14), (.56, .165, .115))]
    p.sheet(b, pts)
    for s in (-1, 1):
        p.tube(c, [(s * .19, 0, h * .87), (s * .235, .01, h * .74), (s * .24, -.02, h * .58)], [.055, .048, .038], 8)


def towel(p, w=.35, h=.75, colour='#c9c2b2', y=0.0):
    """hanging over a bar; the pen at the bar"""
    for s, k in ((-1, 1.0), (1, .8)):
        u = np.linspace(-.5, .5, 9)
        rows = [np.stack([u * w, np.full(9, y + s * .012) + .006 * np.sin(u * 14 + t * 4), np.full(9, -h * k * t)], 1) for t in np.linspace(0, 1, 5)]
        p.sheet(skin('cloth', colour), np.array(rows))


def laundry(p, w=1.6, long=(.45, .75)):
    """washing on a pole: shirts, towels, small things on a square of pegs; the pen at the pole's middle"""
    r = p.rng
    p.rod(STEEL, (-w / 2, 0, 0), (w / 2, 0, 0), .014, 8)
    x = -w / 2 + .12
    while x < w / 2 - .1:
        k = r.random()
        if k < .45:
            c = np.array(lin(r.choice(WEAR + ('#dcd8ce', '#dcd8ce', '#8fb0c4'))))
            p.stamp(skin('cloth'), GARMENT, [(x, 0, -.06)], [(.10, .40, r.uniform(*long))], yaw=[r.uniform(55, 100)], rgb=[c])
            p.tube(WHITE, [(x, 0, .02), (x, 0, -.06)], .004, 4)
            x += r.uniform(.28, .40)
        elif k < .8:
            ww = r.uniform(.25, .36)
            towel(p.at(x + ww / 2 - .06, 0, .012), ww, r.uniform(.4, .75), r.choice(('#d8d4ca', '#8fa6b4', '#c9a8a0', '#a8b09a', '#d9c9a0')))
            x += ww + .05
        else:
            for i in range(4):
                xx = x + i * .07
                p.box(skin('satin', '#d8d4ca'), xx - .01, xx + .01, -.01, .01, -.16, -.10)
                c = r.choice(WEAR)
                p.box(skin('cloth', c), xx - .028, xx + .028, -.012, .012, -.38, -.15, r=.01)
            p.box(skin('satin', '#8fb0c4'), x - .04, x + .26, -.12, .12, -.10, -.09)
            x += .36


def rug(p, w=1.4, d=1.0, k=None):
    p.pic('rug', 0, 0, w=w, h=d, y=.004, k=k, flat=True, thick=.008, by='prints/matte')


def bed(p, w=1.0, d=2.0, h=.42, head=OAK, duvet='#8a9aa4', sheet='#dcd8ce', pillow='#dcd8ce', headboard=.9):
    """head at y = 0, foot towards -y; the cover lies as someone left it"""
    r = p.rng
    p.box(head, -w / 2 - .02, w / 2 + .02, -.04, 0, 0, headboard, r=.01)
    p.box(head, -w / 2 - .02, w / 2 + .02, -d, -.03, .10, h - .18)
    for x in (-w / 2 + .05, w / 2 - .05):
        p.block(head, x, -d + .06, 0, .05, .05, .12)
    p.box(skin('cloth', sheet), -w / 2, w / 2, -d + .01, -.05, h - .20, h, r=.05)
    n, m = 22, 26
    u, t = np.linspace(-1, 1, n), np.linspace(0, 1, m)
    g = np.random.default_rng(r.randrange(1 << 30))
    f1, f2, f3 = g.uniform(1, 6, 3), g.uniform(0, 6, 3), g.uniform(.5, 1, 3)
    pts = []
    for a in t:
        y = -d * .30 - a * (d * .70 + .02)
        edge = np.maximum(0, np.abs(u) - .86) / .14
        z = h + .075 - edge ** 1.6 * .22 - (max(0, a - .95) / .05) ** 1.5 * .18
        z = z + .014 * sum(f3[i] * np.sin(u * f1[i] + a * 9 * f3[i] + f2[i]) for i in range(3))
        pts.append(np.stack([u * (w / 2 + .05), np.full(n, y), z], 1))
    p.sheet(skin('cloth', duvet), np.array(pts))
    p.box(skin('cloth', sheet), -w / 2 - .03, w / 2 + .03, -d * .36, -d * .29, h + .02, h + .085, r=.03)
    k = 2 if w > 1.3 else 1
    for i in range(k):
        x = 0 if k == 1 else (-.25 + .5 * i) * w
        q = p.at(x + r.uniform(-.03, .03), -.28, h + .07, r.uniform(-5, 5), 72)
        cushion(q, .55, pillow, .16)


# ------------------------------------------------------------------------------------------------ odds and ends

def bin_(p, r=.13, h=.32, colour=DARK):
    p.turn(colour, 0, 0, 0, [(r * .8, 0), (r, h), (r * .94, h), (r * .8, h * .3), (0, h * .3)], 18)


def basket(p, w=.45, d=.32, h=.24, colour='#a8874f'):
    c = skin('weave/matte', colour)
    p.box(c, -w / 2, w / 2, -d / 2, d / 2, 0, .02)
    n = max(2, round(h / .035))
    for k in range(n):                                  # its canes, every other row standing out
        t, z = .012 + .006 * (k % 2), h * k / n
        k2 = shade(c, 1.0 - .18 * (k % 2))
        for a in ((-w / 2 - t, -w / 2, -d / 2 - t, d / 2 + t), (w / 2, w / 2 + t, -d / 2 - t, d / 2 + t), (-w / 2, w / 2, -d / 2 - t, -d / 2),
                  (-w / 2, w / 2, d / 2, d / 2 + t)):
            p.box(k2, *a, z, z + h / n)


def crate(p, w=.45, d=.32, h=.24, colour=PINE):
    """a slatted wooden box"""
    for z in np.arange(.02, h - .04, .085):
        for a in ((-w / 2, w / 2, -d / 2, -d / 2 + .012), (-w / 2, w / 2, d / 2 - .012, d / 2), (-w / 2, -w / 2 + .012, -d / 2, d / 2),
                  (w / 2 - .012, w / 2, -d / 2, d / 2)):
            p.box(colour, *a, z, z + .07)
    p.box(shade(colour, .8), -w / 2, w / 2, -d / 2, d / 2, 0, .015)


def cable(p, a, b, sag=.15, r=.005, colour=BLACK):
    a, b = np.array(a, float), np.array(b, float)
    p.tube(colour, [tuple(a + (b - a) * t - np.array([0, 0, sag * 4 * t * (1 - t)])) for t in np.linspace(0, 1, 9)], r, 4)


def lying(p, n, w=.15, d=.21):
    """books in a pile on their sides, their backs to the front"""
    r = p.rng
    z = 0.0
    for _ in range(n):
        h, ww, dd = r.uniform(.012, .035), w * r.uniform(.85, 1.2), d * r.uniform(.9, 1.15)
        q = p.at(r.gauss(0, .006), r.gauss(0, .006), z, r.gauss(0, 5))
        c = skin('semi', r.choice(('#d8d2c4', '#33424a', '#8c3a34', '#c9b48a', '#54707c', '#6b8072', '#262528', '#b8794a', '#d8d2c4')))
        q.box(c, -dd / 2, dd / 2, -ww / 2, ww / 2, 0, h)
        q.box(PAPER, -dd / 2 + .003, dd / 2 + .001, -ww / 2 + .004, ww / 2 + .001, .002, h - .002)
        z += h
    return z


def papers(p, x, y, z, n=4, w=.21, d=.29):
    """loose sheets and a pile"""
    r = p.rng
    for k in range(n):
        q = p.at(x + r.uniform(-.05, .05), y + r.uniform(-.04, .04), z + k * .004, r.uniform(-25, 25))
        q.box(shade(PAPER, r.uniform(.9, 1.05)), -w / 2, w / 2, -d / 2, d / 2, 0, .003 + (r.random() * .02 if k == 0 else 0))


def desk_things(p, x0, x1, y, z):
    """pens, a cup, notes, a telephone: what collects on a desk"""
    r = p.rng
    x = x0
    while x < x1 - .06:
        k = r.randrange(6)
        if k == 0:
            q = p.at(x + .05, y, z)
            q.cyl(skin('satin', r.choice(('#33363b', '#c9c2b2', '#54606a'))), 0, 0, 0, .10, .035, seg=10)
            for _ in range(5):
                q.rod(skin('satin', r.choice(('#2c5aa0', '#b0302c', '#262528', '#d9a83a'))), (r.uniform(-.02, .02), r.uniform(-.02, .02), .05),
                      (r.uniform(-.035, .035), r.uniform(-.03, .03), .16), .004, 4)
        elif k == 1:
            mug(p, x + .05, y, z, r.choice(CHINA))
        elif k == 2:
            papers(p, x + .1, y, z, r.randint(2, 5))
            x += .1
        elif k == 3:
            q = p.at(x + .09, y, z, r.uniform(-10, 10))
            q.block(DARK, 0, 0, 0, .17, .19, .035, r=.01)
            q.block(BLACK, -.055, 0, .035, .045, .18, .03, r=.012)
        elif k == 4:
            for i in range(r.randint(2, 6)):
                q = p.at(x + .09, y, z + i * .02, r.uniform(-8, 8))
                q.block(skin('satin', r.choice(('#c9ccce', '#dcd8ce', '#8a9aa4', '#c9a878'))), 0, 0, 0, .19, .26, .018)
            x += .08
        else:
            p.block(skin('satin', r.choice(('#d9c04a', '#c98a9a', '#8ab0a0'))), x + .04, y, z, .07, .07, .012)
        x += r.uniform(.12, .24)


def steam(p, x, y, z, w=.5, h=.8, thick=2.6):
    """vapour over a pot: cards of it, one behind the other"""
    for k in range(4):
        yy = y + (k - 1.5) * .05
        p.add(skin('steam:%g' % thick), [(x - w / 2, yy, z), (x + w / 2, yy, z), (x + w / 2 * 1.3, yy, z + h), (x - w / 2 * 1.3, yy, z + h)],
              [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]])


def lantern(p, r=.13, h=.30, colour='#c03020', nits=260):
    """a paper lantern: ribs, black rings, brightest in its middle; the pen where it hangs from"""
    z = -h - .06
    p.rod(BLACK, (0, 0, -.06), (0, 0, 0), .004, 4)
    n = 9
    prof = [(r * (.55 + .45 * math.sin(math.pi * (i + .3) / (n + .6)) ** .7), z + h * i / n) for i in range(n + 1)]
    for i in range(n):
        k = .45 + .75 * math.sin(math.pi * (i + .5) / n)
        a = [prof[i], (prof[i][0] * 1.03, (prof[i][1] + prof[i + 1][1]) / 2), prof[i + 1]]
        p.turn(glow(colour, round(nits * k, -1)), 0, 0, 0, a, 16)
    p.cyl(BLACK, 0, 0, z - .025, z + .004, r * .52, seg=14)
    p.cyl(BLACK, 0, 0, z + h - .004, z + h + .03, r * .52, seg=14)
