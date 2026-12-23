"""
The fittings of offices and homes: desks in rows, partitions, kitchens, sliding doors, stairs. Same rules as
room_parts.py: a part stands with its back at y = 0 and looks to -y.
"""
import math

import numpy as np

from room_kit import lamp, led, lin, skin
from room_parts import *        # noqa: F401,F403


# ------------------------------------------------------------------------------------------------ offices

def desk(p, w=1.2, d=.7, h=.72, top=skin('satin', '#cfccc4'), body=skin('satin', '#bcbebd'), mess=.6, on=True, screens=1, seat='#33363b', k=None,
         mesh=False, nits=170, away=None):
    """
    one place of work, its user looking to +y (the back of the desk): drawers, screen, keyboard, papers, chair.
    mess: how much lies about; away: how far the chair stands off, else as it was left
    """
    r = p.rng
    p.box(top, -w / 2 + .002, w / 2 - .002, -d, 0, h - .025, h, r=.004)
    p.box(body, -w / 2 + .02, w / 2 - .02, -.04, -.02, .25, h - .025)
    for x in (-w / 2 + .03, w / 2 - .03):
        p.box(body, x - .015, x + .015, -d + .05, -.02, 0, h - .025)
    x = w / 2 - .24
    p.box(body, x - .19, x + .19, -d + .06, -.05, .06, h - .05)
    for i in range(3):
        z = .08 + i * .20
        p.box(shade(body, 1.05), x - .185, x + .185, -d + .045, -d + .06, z, z + .19)
        p.box(DARK, x - .05, x + .05, -d + .040, -d + .046, z + .14, z + .152)
    for i in range(screens):
        sx = (i - (screens - 1) / 2) * .56 - (.08 if screens == 1 else 0) + r.uniform(-.04, .04)
        q = p.at(sx, -.24 + r.uniform(-.03, .03), h, r.uniform(-9, 9) - (i - (screens - 1) / 2) * 16)
        monitor(q, r.choice((.50, .54, .54, .60)), k, nits, on)
    if r.random() < .25 and screens == 1:
        laptop(p.at(-.02, -.36, h, r.uniform(-8, 8)), on)
    else:
        keyboard(p.at(-.06 + r.uniform(-.03, .03), -.50, h, r.uniform(-4, 4)))
    for _ in range(3):
        if r.random() < mess:
            desk_things(p, r.choice((-w / 2 + .04, w / 2 - .36)), r.choice((-w / 2 + .3, w / 2 - .05)), r.uniform(-.5, -.12), h)
    if r.random() < mess * .8:                          # a stack of files against the neighbour's
        q = p.at(r.choice((-1, 1)) * (w / 2 - .17), -.15, h)
        binders(q, -.14, .14, -.14, 0, .30, 1.0)
    if r.random() < mess * .5:
        papers(p, r.uniform(-.3, .3), -.42, h, r.randint(3, 7))
    if away is not False:
        office_chair(p.at(r.uniform(-.12, .12), -d - (r.uniform(.05, .35) if away is None else away), 0, 180 + r.uniform(-35, 35)), seat, mesh)
        if r.random() < .15:                            # a jacket over the back
            p.at(0, -d - .32, .72).block(skin('cloth', '#2c2e33'), 0, 0, 0, .46, .09, .42, r=.04)


def island_of_desks(p, n, w=1.2, d=.7, on=None, screen_h=.0, **kw):
    """desks face to face in two rows of n, the rows along y from 0; on: the share of screens left on"""
    for side in (-1, 1):
        for i in range(n):
            q = p.at(0, (i + .5) * w, 0, 90 if side > 0 else -90)
            desk(q, w, d, on=(on is None or p.rng.random() < on), **kw)
    if screen_h:
        for i in range(n):
            p.box(skin('cloth', '#8b9698'), -.015, .015, i * w + .02, (i + 1) * w - .02, .72, .72 + screen_h, r=.008)
    p.box(DARK, -.05, .05, .1, n * w - .1, .60, .66)


def glass_wall(p, w, h=2.7, step=1.2, frost=(.75, 1.75), colour=skin('steel', '#8e9296'), door=None):
    """an office partition of glass: slim posts, a frosted band; door: x of a glass door's middle"""
    n = max(1, round(w / step))
    p.box(colour, -w / 2, w / 2, -.05, 0, 0, .06)
    p.box(colour, -w / 2, w / 2, -.05, 0, h - .06, h)
    for k in range(n + 1):
        x = -w / 2 + k * w / n
        p.box(colour, x - .018, x + .018, -.05, 0, .06, h - .06)
    p.panel(GLASS, -w / 2, w / 2, .06, h - .06, -.025)
    if frost:
        for k in range(int((frost[1] - frost[0]) / .11)):
            z = frost[0] + k * .11
            p.panel(skin('frost', '#d5dcdc'), -w / 2 + .02, w / 2 - .02, z, z + (.09 if k % 3 else .10), -.030)
    if door is not None:
        p.box(colour, door - .45, door + .45, -.055, .005, 2.08, 2.13)
        for s in (-1, 1):
            p.box(colour, door + s * .45 - .02, door + s * .45 + .02, -.055, .005, 0, 2.1)
        p.rod(CHROME, (door + .34, -.09, .85), (door + .34, -.09, 1.35), .013, 8)


def lockers(p, w, h=1.8, d=.45, colour=skin('satin', '#c2c4c2'), rows=2):
    """steel cupboards side by side"""
    n = max(1, round(w / .45))
    ww = w / n
    p.box(shade(colour, .8), -w / 2, w / 2, -d + .02, 0, .0, h)
    for k in range(n):
        for j in range(rows):
            z0, z1 = .06 + j * (h - .08) / rows, .06 + (j + 1) * (h - .08) / rows - .008
            x = -w / 2 + k * ww
            p.box(colour, x + .004, x + ww - .004, -d, -d + .02, z0, z1)
            p.box(DARK, x + ww - .08, x + ww - .05, -d - .006, -d, (z0 + z1) / 2, (z0 + z1) / 2 + .09)
            p.box(PAPER, x + .10, x + .24, -d - .002, -d, z1 - .12, z1 - .08)


def file_cupboard(p, w=.9, h=1.85, d=.40, colour=skin('satin', '#c2c4c2'), glass=True):
    """binders behind sliding glass above, doors below: a wall of these stands in every office"""
    p.box(colour, -w / 2 + .003, w / 2 - .003, -.02, 0, 0, h - .003)
    for x in (-w / 2, w / 2 - .02):
        p.box(colour, x, x + .02, -d, 0, 0, h - .002)
    p.box(colour, -w / 2, w / 2, -d - .002, 0, h - .03, h)
    low = h * .42
    p.box(colour, -w / 2 + .021, w / 2 - .021, -d + .01, 0, .0, low)
    for x in (-w / 4, w / 4):
        p.box(shade(colour, 1.06), x - w / 4 + .006, x + w / 4 - .006, -d - .004, -d + .02, .05, low - .02)
        p.box(DARK, x - .04, x + .04, -d - .008, -d, low - .10, low - .08)
    for i in range(3):
        z = low + i * (h - low - .03) / 3
        if i:
            p.box(colour, -w / 2 + .02, w / 2 - .02, -d + .03, 0, z - .015, z)
        binders(p, -w / 2 + .04, w / 2 - .04, -d + .07, z, .30, p.rng.uniform(.75, 1))
    if glass:
        p.panel(GLASS, -w / 2 + .02, w / 2 - .02, low, h - .03, -d + .01)
        p.box(ALU, -.012, .012, -d, -d + .012, low, h - .03)
    if p.rng.random() < .7:
        boxes(p.at(0, 0, h), [(p.rng.uniform(-.2, .2), -.22, 0, .42, .32, p.rng.uniform(.2, .32), p.rng.uniform(-8, 8))])


def water_server(p):
    p.box(WHITE, -.15, .15, -.32, 0, 0, 1.0, r=.02)
    p.box(DARK, -.11, .11, -.325, -.2, .62, .82)
    p.box(led('#ff5030', 90), -.06, -.04, -.33, -.3, .86, .88)
    p.box(led('#40a0ff', 90), .04, .06, -.33, -.3, .86, .88)
    p.turn(skin('gloss', '#6fa4c8'), 0, -.16, 1.0, [(.05, 0), (.13, .05), (.135, .30), (.12, .34), (0, .35)], 18)


def vending(p, w=1.0, h=1.83, d=.72, colour='#c9cccd', nits=300):
    """a drinks machine, its shop window lit"""
    p.box(skin('satin', colour), -w / 2, w / 2, -d, 0, .03, h, r=.012)
    p.box(BLACK, -w / 2 + .05, w / 2 - .05, -d - .004, -d + .02, .22, .42)
    p.panel(lamp(5500, nits), -w / 2 + .05, w / 2 - .05, .78, h - .06, -d - .003)
    s = Stock(p)
    for j in range(3):
        z = .82 + j * .32
        p.box(ALU, -w / 2 + .05, w / 2 - .05, -d - .06, -d - .004, z - .015, z)
        for i in range(9):
            s.put('bottle' if j < 2 else 'can', s.cell('bottle' if j < 2 else 'can', i * 3 + j), -w / 2 + .11 + i * .098, -d - .036, z, .062, .062,
                  .22 if j < 2 else .13, 0, finish='semi')
        p.strip('rail', -w / 2 + .05, w / 2 - .05, z - .05, z - .015, -d - .062, metres=.8)
    s.out()
    p.box(DARK, w / 2 - .2, w / 2 - .06, -d - .02, -d, .50, .72)
    p.box(led('#ff6040', 160), w / 2 - .17, w / 2 - .10, -d - .023, -d, .64, .68)


def projector(p, drop=.35):
    p.rod(WHITE, (0, 0, -drop), (0, 0, 0), .02, 8)
    p.box(WHITE, -.17, .17, -.14, .14, -drop - .12, -drop, r=.015)
    p.cyl(BLACK, .08, .15, -drop - .08, -drop - .04, .03, seg=10)


def cable_tray(p, length, w=.3, drop=.35, colour=ALU):
    """a rack of cables under an open ceiling, along y"""
    for x in (-w / 2, w / 2):
        p.box(colour, x - .008, x + .008, 0, length, -drop, -drop + .06)
    for y in np.arange(.1, length, .3):
        p.box(colour, -w / 2, w / 2, y - .008, y + .008, -drop, -drop + .015)
    for y in np.arange(.4, length, 1.6):
        for x in (-w / 2, w / 2):
            p.rod(colour, (x, y, -drop), (x, y, 0), .005, 4)
    for k in range(6):
        x = p.rng.uniform(-w * .4, w * .4)
        p.tube(skin('matte', p.rng.choice(('#202022', '#8a8d8f', '#33537a', '#202022'))),
               [(x + .02 * math.sin(y * 2 + k), y, -drop + .03) for y in np.linspace(0, length, 9)], .010, 5)


def speaker_box(p):
    p.box(WHITE, -.15, .15, -.12, 0, 0, .22, r=.01)
    p.box(skin('matte', '#6f7274'), -.12, .12, -.122, 0, .03, .19)


def pinboard(p, w, h, z=.8, colour=skin('cloth', '#b09468'), names=('art', 'poster', 'table', 'desk')):
    """drawings and prints pinned up in loose rows"""
    r = p.rng
    p.box(colour, -w / 2, w / 2, -.02, 0, z, z + h)
    y = z + h - .06
    while y > z + .2:
        x, row = -w / 2 + .05, r.uniform(.22, .34)
        while x < w / 2 - .2:
            name = r.choice(names)
            q = p.at(x, -.022, y, 0, 0, r.uniform(-2, 2))
            hh = row * r.uniform(.75, .98)
            cell = p.room.tex['prints'][name][0]
            ww = hh * cell[4]
            if x + ww > w / 2 - .03:
                break
            if r.random() < .9:
                q.pic(name, ww / 2, -hh / 2, h=hh)
            x += ww + r.uniform(.015, .05)
        y -= row + .025


# ------------------------------------------------------------------------------------------------ kitchens, machines of a home

def kitchen(p, w=2.1, d=.60, colour=skin('grain/satin', '#cdb592'), top=STEEL, tiles=skin('tile10/gloss', '#d9d8d2'), sink=-.35, stove=.62,
            uppers=True, light=(3800, 900), hood=True, clutter=1.0, high=.62):
    """a run of kitchen along a wall: sink, stove, hood, cupboards above, and what always stands about"""
    r = p.rng
    a, b = -w / 2, w / 2
    cabinet(p, w, d, .83, colour, max(2, round(w / .45)), foot=.08)
    p.box(top, a - .01, b + .01, -d - .02, 0, .83, .86, r=.004)
    p.panel(tiles, a, b, .86, 1.60, -.004)
    # sink: a dark basin's rim, the tap, a rack of dishes beside it
    p.box(shade(STEEL, .45), sink - .30, sink + .30, -d + .08, -.12, .855, .8615)
    p.box(shade(STEEL, .8), sink - .26, sink + .26, -d + .12, -.16, .8605, .8625)
    p.tube(CHROME, [(sink, -.10, .86), (sink, -.10, 1.06), (sink, -.16, 1.12), (sink, -.28, 1.08)], .012, 8)
    x = sink - .52
    if x > a + .15:
        for k in np.linspace(-.18, .18, 5):
            p.rod(STEEL, (x + k, -.45, .87), (x + k, -.12, .87), .003, 4)
        for i in range(r.randint(3, 6)):
            q = p.at(x - .13 + i * .05, -.30, .97, 90, 80)
            q.cyl(skin('semi', r.choice(CHINA)), 0, 0, 0, .012, .10, .10, seg=16)
        bowl(p, x + .12, -.25, .88, .07, .06)
    for i, c in enumerate(('#6fae5a', '#d8d4ca', '#d9a83a')):
        if r.random() < .8 * clutter:
            p.cyl(skin('semi', c), sink + .20 + i * .07, -.07, .86, .86 + r.uniform(.14, .20), .028, .024, seg=10)
    # stove with two burners, a pot or a kettle on it
    if stove is not None:
        p.box(BLACK, stove - .29, stove + .29, -d + .02, -.08, .858, .90, r=.008)
        p.box(skin('gloss', '#1b1b1e'), stove - .28, stove + .28, -d - .024, -d + .02, .60, .84)
        for s in (-1, 1):
            q = p.at(stove + s * .14, -d / 2 - .02, .90)
            q.cyl(DARK, 0, 0, 0, .012, .08, seg=14)
            for t in range(4):
                an = t * 1.5708
                q.rod(BLACK, (.03 * math.cos(an), .03 * math.sin(an), .02), (.10 * math.cos(an), .10 * math.sin(an), .02), .006, 4)
            p.box(ALU, stove + s * .2 - .018, stove + s * .2 + .018, -d - .035, -d - .02, .76, .796)
        kettle(p.at(stove - .14, -d / 2 - .02, .925), r.choice((STEEL, skin('semi', '#a8322a'), skin('semi', '#d8d4ca'))))
        if r.random() < .7:
            pot(p.at(stove + .14, -d / 2 - .02, .925), .10, .10, r.choice((STEEL, skin('semi', '#c9702e'), skin('semi', '#dcd8ce'))), lid=True)
        if hood:
            p.box(skin('satin', '#d4d3cd'), stove - .30, stove + .30, -.42, 0, 1.62, 1.72)
            p.sheet(skin('satin', '#d4d3cd'), [[(stove - .30, -.42, 1.72), (stove + .30, -.42, 1.72)], [(stove - .30, -.05, 2.18), (stove + .30, -.05, 2.18)]])
            for s in (-1, 1):
                p.quad(skin('satin', '#c9c8c2'), (stove + s * .30, -.42, 1.72), (stove + s * .30, 0, 1.72), (stove + s * .30, 0, 2.18),
                       (stove + s * .30, -.05, 2.18))
    # the wall: a rail with ladles, spice jars, a roll of paper; cupboards with a lamp under them
    p.rod(STEEL, (a + .2, -.03, 1.42), (sink + .3, -.03, 1.42), .006, 6)
    for i in range(int(6 * clutter)):
        x = a + .26 + i * .11
        p.rod(r.choice((STEEL, BLACK, OAK)), (x, -.04, 1.40), (x, -.04, 1.20), .006, 5)
        p.ball(r.choice((STEEL, BLACK, OAK)), x, -.045, 1.17, .032, .012, .04, seg=8)
    if uppers:
        x1 = (stove - .32) if hood and stove is not None and stove > 0 else b
        x0 = (stove + .32) if hood and stove is not None and stove < 0 else a
        q = p.at((x0 + x1) / 2, 0, 1.62)
        n = max(1, round((x1 - x0) / .45))
        q.box(colour, x0 - (x0 + x1) / 2, x1 - (x0 + x1) / 2, -.34, 0, 0, high)
        for k in range(n):
            u = x0 - (x0 + x1) / 2 + k * (x1 - x0) / n
            q.box(shade(colour, 1.05), u + .004, u + (x1 - x0) / n - .004, -.355, -.34, .004, high - .004, grain=1)
        if light:
            p.box(WHITE, x0 + .12, x1 - .12, -.30, -.22, 1.590, 1.62)
            p.quad(lamp(*light), (x0 + .14, -.23, 1.588), (x1 - .14, -.23, 1.588), (x1 - .14, -.29, 1.588), (x0 + .14, -.29, 1.588))
    s = Stock(p)
    for i in range(int(7 * clutter)):
        s.put(r.choice(('jar', 'bottle', 'pump')), s.cell(r.choice(('pump', 'bottle'))),
              b - .10 - i * .075 if stove is None or stove < 0 else sink + .42 + (i % 3) * .07, -.07 - (i // 3) * .06, .86, .055, .055,
              r.uniform(.10, .22), finish='semi')
    s.out()
    towel(p.at(sink, -d - .035, .74), .32, .42, r.choice(('#c9a8a0', '#8fa6b4', '#d8cfae')))


def fridge(p, w=.62, h=1.72, d=.65, colour=skin('satin', '#cfd1d0'), notes=5):
    """a home's refrigerator, papers on its door"""
    r = p.rng
    p.box(shade(colour, .75), -w / 2 + .005, w / 2 - .005, -d + .05, 0, .03, h)
    cuts = (.03, h * .30, h * .50, h) if h > 1.5 else (.03, h * .62, h)
    for z0, z1 in zip(cuts, cuts[1:]):
        p.box(colour, -w / 2, w / 2, -d, -d + .055, z0 + .005, z1 - .005, r=.012)
        p.box(shade(colour, .5), -w / 2 + .04, w / 2 - .04, -d - .002, -d + .02, z1 - .035, z1 - .022)
    for i in range(notes):                              # (each a little before the last: in one plane they would render black)
        name, ww = r.choice((('calendar', .20), ('kids', .20), ('memo', .10), ('table', .15), ('art', .10)))
        q = p.at(r.uniform(-w * .28, w * .28), -d - .003 - i * .0006, r.uniform(h * .62, h * .92), 0, 0, r.uniform(-5, 5))
        q.pic(name, 0, 0, w=ww, k=r.randrange(3) if name == 'art' else None)
    boxes(p.at(0, 0, h), [(r.uniform(-.1, .1), -.3, 0, .36, .28, .18, r.uniform(-6, 6))]) if r.random() < .5 else None


def washer(p, w=.60, h=1.0, d=.6, drum=False):
    """a washing machine: Japanese top loader, or a drum"""
    c = skin('satin', '#dcdcd8')
    if drum:
        p.box(c, -w / 2, w / 2, -d, 0, .04, h, r=.03)
        p.at(0, -d - .002, h * .52, 0, 90).cyl(skin('gloss', '#33383c'), 0, 0, 0, .012, .21, seg=24)
        p.at(0, -d - .002, h * .52, 0, 90).cyl(CHROME, 0, 0, 0, .008, .235, seg=24)
        p.box(BLACK, -.1, w / 2 - .04, -d - .003, -d, h - .12, h - .05)
        p.box(led('#60d0ff', 70), .05, .16, -d - .004, -d, h - .10, h - .07)
    else:
        p.box(c, -w / 2, w / 2, -d, 0, .04, h - .10, r=.03)
        p.box(shade(c, .95), -w / 2, w / 2, -.14, 0, h - .12, h + .06, r=.02)
        p.quad(skin('gloss', '#8a9298'), (-w / 2 + .05, -d + .03, h - .097), (w / 2 - .05, -d + .03, h - .097), (w / 2 - .05, -.16, h - .03),
               (-w / 2 + .05, -.16, h - .03))
        p.box(DARK, -.18, .2, -d - .003, -d + .02, h - .19, h - .13)
        p.box(led('#ff7040', 60), .08, .14, -d - .004, -d, h - .17, h - .15)
    p.tube(skin('satin', '#8fa6b4'), [(-.2, -.04, h), (-.22, -.05, h + .25), (-.2, -.02, h + .32)], .012, 6)


def shoes(p, n=4, step=.24):
    """pairs left by the door, more or less side by side; the pen at the first"""
    r = p.rng
    for i in range(n):
        c = skin(r.choice(('skin', 'cloth')), r.choice(('#262528', '#3a2a20', '#d8d4ca', '#54606a', '#a84a3a', '#c9b48a')))
        for s in (-1, 1):
            q = p.at(i * step + s * .045, r.uniform(-.02, .02), 0, r.uniform(-10, 10))
            q.box(skin('matte', '#d0ccc2') if r.random() < .3 else BLACK, -.036, .036, -.13, .13, 0, .02, r=.008)
            q.box(c, -.034, .034, -.12, .02, .018, .055, r=.018)
            q.box(c, -.033, .033, -.02, .125, .018, .085, r=.022)


# ------------------------------------------------------------------------------------------------ rooms with mats

def mats(room, d=None, y0=0.0, colour='#a8a472', edge='#2c3a30'):
    """tatami over the whole floor in the usual pattern: rushes across the mat, bands of cloth along its long sides"""
    w, d = room.w, (d or room.d)
    n = max(2, round(w / .90))
    ww = w / n
    y = y0 - .4
    while y < d:
        q = min(d, y + 2 * ww)
        for i in range(n):
            x = -w / 2 + i * ww
            z = .004
            room.add(skin('rush/satin', colour), [(x, y, z), (x + ww, y, z), (x + ww, q, z), (x, q, z)], [(0, 1, 2, 3)],
                     rgb=tuple(c * room.rng.uniform(.92, 1.06) for c in lin(colour)), grain=1)
            for e in (x + .016, x + ww - .016):
                room.box(skin('cloth', edge), e - .016, e + .016, y, q, z, z + .003)
            room.box(skin('matte', '#4a4630'), x, x + ww, q - .003, q, z, z + .0015)
        y = q


def shoji(p, w=1.76, h=1.80, z=0.0, panels=2, cols=4, rows=7, wood=PINE, paper='#d9d3c2', light=None):
    """sliding paper doors: a grid of thin bars before the paper; light: (K, cd/m2) shining through from outside"""
    ww = w / panels
    p.box(wood, -w / 2 - .06, w / 2 + .06, -.10, 0, z + h, z + h + .05)
    p.box(wood, -w / 2 - .06, w / 2 + .06, -.10, 0, z - .03, z) if z else None
    for k in range(panels):
        x0, y = -w / 2 + k * ww, -.03 - .035 * (k % 2)
        x1 = x0 + ww + (.02 if k % 2 == 0 else 0)
        p.panel(lamp(*light) if light else skin('matte', paper), x0, x1, z, z + h, y)
        for x in np.linspace(x0, x1, cols + 1):
            t = .015 if x in (x0, x1) else .004
            p.box(wood, x - t, x + t, y - .022, y - .001, z, z + h)
        for zz in np.linspace(z, z + h, rows + 1):
            t = .022 if zz in (z, z + h) else .004
            p.box(wood, x0, x1, y - .022, y - .001, zz - t, zz + t)


def fusuma(p, w=1.76, h=1.80, panels=2, paper='#cfc6ae', rim=EBONY, art=None):
    """sliding doors of thick paper, black frames, a round catch each"""
    ww = w / panels
    p.box(PINE, -w / 2 - .06, w / 2 + .06, -.11, 0, h, h + .05)
    for k in range(panels):
        x0, y = -w / 2 + k * ww, -.03 - .035 * (k % 2)
        p.box(skin('paper/matte', paper), x0, x0 + ww, y - .02, y, 0, h)
        for x in (x0, x0 + ww):
            p.box(rim, x - .012, x + .012, y - .026, y, 0, h)
        for z in (0, h):
            p.box(rim, x0, x0 + ww, y - .026, y, z - .014 if z else 0, z if z else .014)
        x = x0 + ww - .10 if k % 2 == 0 else x0 + .10
        p.at(x, y - .021, .86, 0, 90).cyl(BLACK, 0, 0, 0, .004, .032, seg=14)
    if art is not None:
        p.pic('scroll', 0, h * .5, h=h * .5, y=-.09, k=art)


def floor_cushion(p, colour='#7a3a34', w=.55):
    cushion(p.at(0, 0, .035, p.rng.uniform(-14, 14), 88), w, colour, .08)


def low_table(p, w=.9, d=.6, h=.33, top=skin('grain/semi', '#7a5236'), round_=False):
    if round_:
        p.cyl(top, 0, 0, h - .03, h, w / 2, seg=30)
        for k in range(4):
            a = .785 + k * 1.5708
            p.rod(top, (w * .32 * math.cos(a), w * .32 * math.sin(a), 0), (w * .30 * math.cos(a), w * .30 * math.sin(a), h - .02), .018, 6)
    else:
        table(p, w, d, h, top)


def kotatsu(p, w=.95, quilt='#8a4a3a', top=skin('grain/semi', '#8f6a48')):
    """the heated low table under its quilt"""
    n = 33
    t = np.linspace(0, 1, n)
    s = 4 * t % 1
    k = np.minimum((4 * t).astype(int), 3)
    sq = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)], float)
    ring = sq[k] * (1 - s)[:, None] + sq[k + 1] * s[:, None]
    rows = []
    for a, z in ((.50, .36), (.53, .30), (.68, .12), (.86, .02), (.92, .015)):
        wob = 1 + .035 * np.sin(t * 6.283 * 9 + a * 5) * (a > .6)
        rows.append(np.stack([ring[:, 0] * w * a * wob, ring[:, 1] * w * a * wob, np.full(n, z)], 1))
    p.sheet(skin('cloth', quilt), np.array(rows[::-1]))
    p.box(top, -w / 2, w / 2, -w / 2, w / 2, .36, .395, r=.008)


def tv_board(p, w=1.5, h=.42, d=.38, colour=WALNUT):
    p.box(colour, -w / 2, w / 2, -d, 0, .06, h, grain=0)
    p.box(shade(colour, .4), -w / 2 + .03, w / 2 - .03, -d - .001, -d + .3, h * .56, h - .04)
    p.box(shade(colour, 1.1), -w / 2 + .01, -.01, -d - .012, -d, .08, h * .52)
    p.box(shade(colour, 1.1), .01, w / 2 - .01, -d - .012, -d, .08, h * .52)
    for x in (-w / 2 + .08, w / 2 - .08):
        p.block(colour, x, -d / 2, 0, .04, d * .8, .06)
    p.box(BLACK, -.3, .05, -d + .06, -.05, h * .58, h * .72)
    p.box(led('#40ff80', 40), -.02, -.01, -d + .058, -d + .07, h * .64, h * .66)


# ------------------------------------------------------------------------------------------------ stairs, halls, closets

def stairs(p, n=13, w=.85, rise=.205, go=.235, tread=OAK, riser=WHITE, rail=True, wall=None):
    """a straight flight going up along +x from the pen, its open side to -y (the wall at y = 0)"""
    for i in range(n):
        x, z = i * go, i * rise
        p.box(riser, x, x + go, -w, 0, 0 if i == 0 else z - .02, z + rise - .03)
        p.box(tread, x - .02, x + go, -w - .015, 0, z + rise - .03, z + rise, r=.004)
        if wall:
            p.box(wall, x, x + go, -w + .001, -w + .02, 0, z + rise - .03)
    if rail:
        p.rod(tread, (-.02, -w + .03, .95), (n * go, -w + .03, .95 + n * rise), .022, 8)
        for i in range(0, n):
            x, z = (i + .5) * go, (i + 1) * rise
            p.rod(DARK, (x, -w + .03, z), (x, -w + .03, .95 + (i + .5) * rise), .008, 6)
        p.block(tread, -.02, -w + .03, 0, .06, .06, 1.02)


def hooks(p, w=1.0, n=5, coats=True):
    """a board with coats and bags on it; the pen at the board"""
    r = p.rng
    p.box(OAK, -w / 2, w / 2, -.02, 0, -.04, .04)
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        p.rod(BLACK, (x, -.02, 0), (x, -.08, .02), .007, 6)
        if coats and r.random() < .8:
            c = r.choice(WEAR)
            if r.random() < .7:
                p.stamp(skin('cloth'), GARMENT, [(x, -.13, -.01)], [(.11, .40, r.uniform(.7, 1.0))], yaw=[90 + r.uniform(-14, 14)], rgb=[np.array(lin(c))])
            else:
                p.box(skin('skin', r.choice(('#6a4630', '#2a2a2c', '#a87a4a'))), x - .14, x + .14, -.17, -.05, -.52, -.24, r=.03)
                p.tube(skin('skin', '#2a2a2c'), [(x - .1, -.1, -.25), (x, -.08, .01), (x + .1, -.1, -.25)], .008, 6)


def shoe_cupboard(p, w=.8, h=.95, d=.36, colour=skin('grain/satin', '#cdb592')):
    cabinet(p, w, d, h, colour, 2)
    trinkets(p, -w / 2 + .05, w / 2 - .05, -d / 2, h, .3)


def ladder_shelf(p, w=.7, h=1.6, levels=4, colour=BLACK, wood=OAK, fill='mixed'):
    """an open steel rack"""
    r = p.rng
    for x in (-w / 2, w / 2):
        for y in (-.32, -.02):
            p.block(colour, x, y, 0, .018, .018, h)
    for i in range(levels):
        z = .12 + i * (h - .15) / (levels - 1)
        p.box(wood, -w / 2, w / 2, -.33, 0, z - .02, z)
        if fill == 'mixed' and r.random() < .35:
            books(p, -w / 2 + .03, w / 2 - .15, -.28, z, .3)
        else:
            trinkets(p, -w / 2 + .03, w / 2 - .02, -.17, z, .32)


def piano(p, w=1.48, h=1.21, d=.60):
    """an upright, its lid open, a book of music on it"""
    c = skin('polish', '#121113')
    p.box(c, -w / 2, w / 2, -.34, 0, .10, h)
    p.box(c, -w / 2 - .01, w / 2 + .01, -.37, .0, h, h + .03, r=.006)
    p.box(c, -w / 2, w / 2, -d, -.34, .60, .70)
    for s in (-1, 1):
        p.box(c, s * (w / 2 - .035) - .035, s * (w / 2 - .035) + .035, -d, -.30, 0, .78, r=.008)
    p.box(skin('semi', '#e6e3da'), -w / 2 + .08, w / 2 - .08, -d + .015, -.36, .70, .725)
    k = np.linspace(-w / 2 + .08, w / 2 - .08, 53)
    for i in range(52):
        p.box(skin('matte', '#33343a'), k[i] - .001, k[i] + .001, -d + .014, -.36, .70, .7255)
        if i % 7 in (0, 2, 3, 5, 6):
            p.box(BLACK, k[i + 1] - .006, k[i + 1] + .006, -d + .075, -.36, .725, .737) if i + 1 < 52 else None
    p.at(0, -.36, .74, 0, -8).box(c, -.55, .55, -.01, .01, .02, .30)
    for s in (-1, 1):
        q = p.at(s * .115, -.385, .77, s * -5, -10)
        q.box(PAPER, -.11, .11, -.004, .004, 0, .30)
        for i in range(7):
            q.box(skin('matte', '#55565c'), -.09, .09, -.0045, 0, .03 + i * .036, .034 + i * .036)
    q = p.at(0, -d - .42)
    q.box(skin('skin', '#1d1c1e'), -.28, .28, -.16, .16, .42, .50, r=.03)
    for x in (-.24, .24):
        for y in (-.12, .12):
            q.block(c, x, y, 0, .04, .04, .43)


def bunk_bed(p, w=1.0, d=2.0, h=1.65, colour=PINE):
    """head at y = 0"""
    for x in (-w / 2, w / 2):
        for y in (-.04, -d + .04):
            p.block(colour, x, y, 0, .07, .07, h)
    r = p.rng
    for z, c in ((.30, '#8fa6b4'), (1.18, '#d9b46a')):
        p.box(colour, -w / 2, w / 2, -d, 0, z, z + .12)
        p.box(skin('cloth', '#dcd8ce'), -w / 2 + .03, w / 2 - .03, -d + .04, -.04, z + .10, z + .22, r=.04)
        p.box(skin('cloth', c), -w / 2 + .01, w / 2 - .01, -d + .03, -.55, z + .18, z + .28 + r.uniform(0, .02), r=.05)
        cushion(p.at(0, -.28, z + .27, 0, 72), .5, '#dcd8ce', .13)
    for z in (1.42, 1.55):
        p.box(colour, w / 2 - .015, w / 2 + .015, -d + .5, 0, z, z + .06)
        p.box(colour, -w / 2 - .015, -w / 2 + .015, -d, 0, z, z + .06)
        p.box(colour, -w / 2, w / 2, -d + .02, -d + .05, z, z + .06)
    for k in range(5):
        p.rod(colour, (w / 2 + .03, -d + .08, .25 + k * .28), (w / 2 + .03, -d + .45, .25 + k * .28), .016, 6)
    for y in (-d + .08, -d + .45):
        p.block(colour, w / 2 + .03, y, 0, .035, .045, 1.5)


def toys(p, x0, x1, y0, y1, n=12):
    """on the floor of a child's room"""
    r = p.rng
    colours = ('#c8443a', '#3a78b8', '#d9b03a', '#4a9a5a', '#e0dcd2', '#d98a3a')
    for _ in range(n):
        q = p.at(r.uniform(x0, x1), r.uniform(y0, y1), 0, r.uniform(0, 360))
        c = skin('semi', r.choice(colours))
        k = r.randrange(4)
        if k == 0:
            q.block(c, 0, 0, 0, .06, .06, .06, r=.006)
        elif k == 1:
            q.ball(c, 0, 0, .07, .07, seg=14)
        elif k == 2:
            q.box(c, -.05, .05, -.10, .10, .025, .06, r=.015)
            q.box(skin('gloss', '#22262a'), -.04, .04, -.05, .05, .06, .09, r=.012)
            for sx in (-.05, .05):
                for sy in (-.065, .065):
                    q.at(sx, sy, .025, 0, 0, 90).cyl(BLACK, 0, 0, -.01, .01, .025, seg=10)
        else:
            q.box(c, -.10, .10, -.07, .07, 0, .02)


def floor_lamp(p, h=1.5, r=.17, t=2700, nits=420, cd=70, colour=BLACK):
    """a lamp on a tall foot with a cloth shade: the shade glows, light goes up and down"""
    p.cyl(colour, 0, 0, 0, .02, .13, seg=20)
    p.rod(colour, (0, 0, 0), (0, 0, h - .05), .010, 8)
    for k in range(5):
        a, b = h - .24 + .24 * k / 5, h - .24 + .24 * (k + 1) / 5
        f = (.75, 1.0, 1.1, .95, .7)[k]
        ra, rb = r * (1.0 - .35 * k / 5), r * (1.0 - .35 * (k + 1) / 5)
        p.turn(lamp(t, round(nits * f)), 0, 0, 0, [(ra, a), (rb, b)], 22)
    p.spot(0, 0, h - .16, (0, 0, 0), cd * 1.6, t, 130, .5, .05)
    p.spot(0, 0, h - .08, (0, 0, 3), cd * 1.6, t, 120, .5, .05)
    p.bulb(0, 0, h + .02, cd * .25, t, .06)


def table_lamp(p, h=.42, r=.13, t=2700, nits=420, cd=45, base='#c9b48a'):
    p.turn(skin('gloss', base), 0, 0, 0, [(.055, 0), (.075, .05), (.06, .14), (.015, .20), (.012, h - .15)], 16)
    for k in range(4):
        a, b = h - .18 + .18 * k / 4, h - .18 + .18 * (k + 1) / 4
        p.turn(lamp(t, round(nits * (.8, 1.1, 1.05, .75)[k])), 0, 0, 0, [(r * (1 - .28 * k / 4), a), (r * (1 - .28 * (k + 1) / 4), b)], 20)
    p.spot(0, 0, h - .12, (0, 0, 0), cd * 1.6, t, 130, .5, .04)
    p.spot(0, 0, h - .06, (0, 0, 3), cd * 1.6, t, 120, .5, .04)
    p.bulb(0, 0, h + .02, cd * .25, t, .05)


def desk_lamp(p, t=3500, cd=130, colour=BLACK):
    """a jointed lamp over a desk"""
    p.cyl(colour, 0, 0, 0, .02, .08, seg=16)
    p.tube(colour, [(0, 0, .02), (-.04, .02, .26), (.10, -.08, .44)], .008, 6)
    q = p.at(.10, -.08, .44, 0, 0, 20)
    q.turn(colour, 0, 0, -.08, [(.075, 0), (.05, .06), (.02, .09), (0, .09)], 16)
    q.cyl(lamp(t, 9000), 0, 0, -.072, -.068, .04, seg=12)
    p.spot(.12, -.08, .36, (.16, -.10, 0), cd, t, 100, .6, .03)


def drying(p, w=1.2, h=1.35):
    """the folding rack most homes have standing about, hung with washing"""
    for s in (-1, 1):
        p.rod(STEEL, (s * w / 2, -.25, 0), (s * w / 2, .02, h), .010, 6)
        p.rod(STEEL, (s * w / 2, .25, 0), (s * w / 2, -.02, h), .010, 6)
    laundry(p.at(0, 0, h), w, long=(.42, .62))
    p.rod(STEEL, (-w / 2, -.16, h * .55), (w / 2, -.16, h * .55), .008, 6)
    for k in range(3):
        towel(p.at(-w * .3 + k * w * .3, -.16, h * .55), .26, .42, p.rng.choice(('#d8d4ca', '#8fa6b4', '#c9a8a0', '#a8b09a')))
