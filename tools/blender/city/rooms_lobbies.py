"""
Eight more ways into a house (5.6 x 2.8 m at the window, as the shops): the halls behind the glass of offices, flats, clinics and small hotels. A street has
one beside the other, so no two are alike, and most are dimmer than a shop: a few lamps, one of them over the lift, the corners dark. The big hall
with its gates and the hotel's desk are in rooms_shops.py. Like there, nothing high stands in the first metre.

In the atlas they come after the homes (rooms_pack.py), in this order.
"""
import math

import numpy as np

from room_kit import glow, lamp, led, lit, room, screen, skin
from room_parts import *        # noqa: F401,F403
from room_fittings import lockers, shoes, stairs, vending

STONE = skin('stone/polish', '#6e6459')


def lift(p, w=.92, h=2.12, colour=skin('steel', '#a9acae'), frame=skin('steel', '#7f8284'), at=0, lit_by=True):
    """a lift's door in its frame, what floor it is on over it, the button beside it"""
    p.box(frame, -w / 2 - .09, w / 2 + .09, -.05, 0, 0, h + .10)
    p.box(BLACK, -w / 2, w / 2, -.052, 0, 0, h)
    for s in (-1, 1):
        p.box(colour, min(s * .004, s * w / 2), max(s * .004, s * w / 2), -.058, 0, .01, h - .004, grain=1)
    p.box(BLACK, -.15, .15, -.03, 0, h + .20, h + .32)
    p.pic('count', 0, h + .26, w=.24, h=.085, y=-.031, k=at % 4, by=screen(220))
    q = p.at(w / 2 + .24)
    q.box(skin('steel', '#9a9d9f'), -.05, .05, -.02, 0, .93, 1.22)
    for z in (1.03, 1.12):
        q.box(led('#ffb050', 240), -.016, .016, -.024, 0, z - .016, z + .016)


def mailboxes(p, cols, rows, z=.62, w=.27, h=.14, colour=skin('steel', '#b9bcbd'), seed=0):
    """letter boxes side by side in a frame, a slot and a number in each; some have a leaflet sticking out"""
    W, H = cols * w, rows * h
    p.box(shade(colour, .7), -W / 2 - .02, W / 2 + .02, -.12, 0, z - .02, z + H + .02)
    for i in range(cols):
        for j in range(rows):
            x, y = -W / 2 + i * w, z + j * h
            p.box(colour, x + .004, x + w - .004, -.135, -.11, y + .004, y + h - .004)
            p.box(BLACK, x + .03, x + w - .03, -.137, -.13, y + h - .045, y + h - .022)
            p.box(PAPER, x + .035, x + .10, -.1375, -.13, y + .03, y + .06)
            p.box(DARK, x + w - .06, x + w - .035, -.142, -.13, y + .035, y + .06)
            if p.rng.random() < .22:
                p.at(x + w / 2, -.15, y + h - .05, 0, -30).pic('memo', 0, 0, w=.12, k=p.rng.randrange(8))


def intercom(p, z=1.28):
    """the panel one rings at: a screen, keys, a lens"""
    p.box(skin('steel', '#8f9294'), -.13, .13, -.05, 0, z - .20, z + .20, r=.012)
    p.box(led('#a8c8ff', 160), -.085, .085, -.053, -.04, z + .07, z + .15)
    for i in range(3):
        for j in range(4):
            p.box(skin('semi', '#d9dbd9'), -.075 + i * .055, -.035 + i * .055, -.054, -.04, z - .15 + j * .05, z - .115 + j * .05)
    p.box(BLACK, .06, .10, -.054, -.04, z + .01, z + .05)


def glass_doors(p, w=1.8, h=2.25, frame=ALU):
    """a pair of sliding glass doors in a glass wall as wide as asked for"""
    for x in (-w / 2, -.012, w / 2 - .03):
        p.box(frame, x, x + .03, -.03, .03, 0, h)
    p.box(frame, -w / 2, w / 2, -.05, .05, h, h + .14)
    p.panel(skin('glass'), -w / 2, w / 2, .04, h, 0)
    p.box(BLACK, -.10, .10, -.07, -.05, h + .03, h + .10)
    for x in (-.45, .45):
        p.pic('mark', x, 1.05, w=.10, h=.10, y=-.012, k=2)


@room('entry', 'shop', 4.4, .17)
def entry(r):
    """a small office house: a lift, letter boxes, who is on which floor, one plant too many"""
    r.shell(skin('tile30/semi', '#9b958a'), skin('tile30/semi', '#cbc4b6'), skin('paper/matte', '#d6d3cb'), back=skin('stone/semi', '#a99c88'))
    lift(r.back(.35), at=1)
    p = r.back(2.0)
    door(p, .80, 2.05, skin('satin', '#8f938f'), skin('satin', '#7d817e'), plate=True)
    r.at(2.0, 4.36, 2.32).box(WHITE, -.2, .2, -.02, .02, 0, .02)
    exit_lamp(r.back(2.0, 2.42, .03), .30)
    mailboxes(r.left(2.7), 6, 5, .72)
    q = r.left(1.35)
    q.box(BLACK, -.36, .36, -.04, 0, .80, 2.02)
    q.pic('floors', 0, 1.41, w=.62, h=1.12, y=-.042, k=0, by=lit(5000, 60))
    p = r.back(-1.55)
    frame(p.at(0, 0, 1.55), 'art', .75, 3, ALU)
    plant(r.at(-2.35, 3.95), 1.55, 'broad', .19, potcolour='#d8d4ca')
    p = r.right(2.1)
    p.box(skin('cloth', '#6b7a74'), -.55, .55, -.02, 0, .95, 1.75)
    p.box(ALU, -.57, .57, -.03, 0, .93, .95), p.box(ALU, -.57, .57, -.03, 0, 1.75, 1.77)
    for x, z, k in ((-.33, 1.45, 1), (0, 1.40, 4), (.32, 1.48, 6), (-.2, 1.12, 3)):
        p.pic('memo', x, z, w=.21, y=-.024, k=k)
    extinguisher(r.at(2.55, 3.3, 0, -90))
    r.at(0, 2.6).box(skin('carpet/cloth', '#4a4c50'), -.9, .9, -.5, .5, 0, .012)
    bin_(r.at(-2.55, .75), .14, .55, ALU)
    r.at(2.45, .75).cyl(skin('steel', '#9a9d9f'), 0, 0, 0, .55, .13, seg=14)                                    # umbrellas
    for a in range(5):
        x, y = .06 * math.cos(a * 1.3), .06 * math.sin(a * 1.3)
        r.at(2.45, .75).rod(skin('satin', ('#23262c', '#3a4a6a', '#7a2a30', '#23262c', '#c9cccd')[a]), (x, y, .1), (x * 2.2, y * 2.2, .88), .014, 5)
    for x, y, on in ((-1.5, 1.1, 0), (.2, 1.1, 1), (1.7, 1.1, 0), (-1.5, 2.9, 1), (.35, 3.6, 1), (1.9, 3.0, 0)):
        downlight(r.at(x, y, r.h), 620, 3500, 80, .06) if on else r.at(x, y, r.h).cyl(skin('semi', '#8d8f8e'), 0, 0, -.008, 0, .075, seg=14)
    smoke(r.at(-.6, 2.2, r.h))
    camera_dome(r.at(1.0, 2.0, r.h))


@room('flats', 'shop', 4.8, .15)
def flats(r):
    """the way into a block of flats: tiles, a wooden wall, glass doors one has to be let through, the hall dim behind them"""
    r.shell(skin('granite/polish', '#6f6a63'), skin('tile60/semi', '#a89a84'), skin('paper/matte', '#cfc8ba'), left=skin('grain/satin', '#6f4a30'), back=skin('tile60/semi', '#93866f'))
    # a wall of glass across the hall at 2.9 m, the doors to the right
    q = r.at(0, 2.9)
    q.box(skin('tile60/semi', '#8d7f69'), -2.8, -.35, -.10, .10, 0, 2.8)
    glass_doors(r.at(.75, 2.9), 2.0, 2.2, DARK)
    q.box(skin('tile60/semi', '#8d7f69'), 1.80, 2.8, -.10, .10, 0, 2.8)
    q.box(skin('paper/matte', '#cfc8ba'), -.35, 1.80, -.10, .10, 2.34, 2.8)
    intercom(r.at(-.70, 2.79))
    p = r.at(-1.85, 2.79)
    p.box(BRASS, -.34, .34, -.012, 0, 1.52, 1.60)
    frame(p.at(0, 0, 1.30), 'art', .01, 0, BRASS)
    # behind it: the lift, a lamp over it
    lift(r.back(.95), at=2, colour=skin('steel', '#8d857a'), frame=skin('steel', '#6d665c'))
    downlight(r.at(.95, 4.3, r.h), 700, 2700, 75, .05)
    # this side: letter boxes on the right, a bench and a plant on the left, light washing down the wood
    mailboxes(r.right(1.75), 6, 6, .58, .25, .13, skin('steel', '#6f6a63'))
    for i in range(24):
        r.left(.15 + i * .11).box(skin('grain/satin', '#7a5236'), -.018, .018, -.030, 0, 0, 2.62, grain=1)
    p = r.left(1.35)
    p.box(skin('stone/polish', '#3f3831'), -.8, .8, -.50, -.08, .34, .42)
    p.box(skin('stone/semi', '#5a5148'), -.7, .7, -.42, -.14, 0, .34)
    p.quad(lamp(2700, 900), (-2.0, -.03, 2.70), (1.5, -.03, 2.70), (1.5, -.09, 2.70), (-2.0, -.09, 2.70))
    p.box(skin('paper/matte', '#cfc8ba'), -2.0, 1.5, -.14, -.10, 2.60, 2.80)
    plant(r.at(-2.35, 2.45), 1.5, 'sword', .17, potcolour='#3a3b3e')
    r.at(.7, 1.7).box(skin('carpet/cloth', '#3d3a36'), -1.0, 1.0, -.75, .75, 0, .014)
    for x, y in ((.75, 1.1), (.75, 2.3), (2.1, 1.75)):
        downlight(r.at(x, y, r.h), 520, 2700, 70, .045)
    camera_dome(r.at(-.6, 2.2, r.h))
    sprinkler(r.at(1.5, 1.6, r.h))


@room('late', 'shop', 6.0, .055)
def late(r):
    """an office's hall long after everybody has gone: the lamps off, the drinks machine and the way out still lit"""
    r.shell(skin('granite/polish', '#77736d'), skin('stone/semi', '#a49a8a'), skin('paper/matte', '#d9d7d1'), back=skin('stone/semi', '#8d8272'))
    for x in (-.75, .75):
        lift(r.back(x), at=0 if x < 0 else 3)
    exit_lamp(r.back(2.2, 2.42, .03), .36)
    door(r.back(2.2), .85, 2.1, skin('steel', '#8f9294'), DARK, plate=True)
    vending(r.right(4.0), 1.05, 1.83, .72, '#b8322c', 330)
    vending(r.right(2.9), .95, 1.83, .72, '#d9dbd9', 260)
    q = r.at(-1.7, 3.6)
    q.box(skin('stone/semi', '#6d6256'), -.75, .75, -.55, 0, 0, 1.02)
    q.box(skin('stone/polish', '#3f3831'), -.80, .80, -.60, .05, 1.02, 1.07)
    monitor(q.at(-.2, -.1, 1.0, 180), .5, 3, 60)
    office_chair(r.at(-1.6, 4.15, 0, 20), '#2c2e33')
    p = r.left(1.9)
    p.box(skin('skin', '#33363b'), -.85, .85, -.52, -.06, .30, .43, r=.03)
    for x in (-.7, .7):
        p.box(ALU, x - .02, x + .02, -.45, -.13, 0, .30)
    plant(r.at(-2.35, .75), 1.6, 'bush', .22, potcolour='#3a3b3e')
    plant(r.at(-2.35, 5.3), 1.7, 'palm', .22, potcolour='#3a3b3e')
    p = r.left(3.7)
    p.box(BLACK, -.42, .42, -.05, 0, .85, 2.05)
    p.pic('floors', 0, 1.45, w=.60, h=1.12, y=-.052, k=1)
    for i in range(3):                                                                  # the posts of a rope drawn across
        t = r.at(-1.1 + i * 1.1, 2.25)
        t.cyl(CHROME, 0, 0, 0, .02, .16, seg=14)
        t.cyl(CHROME, 0, 0, .02, .92, .022, seg=8)
        if i:
            cable(r, (-1.1 + i * 1.1, 2.25, .88), (-1.1 + (i - 1) * 1.1, 2.25, .88), .16, .014, skin('cloth', '#5a2026'))
    t = r.at(.35, 1.45)                                                                  # a board on the floor: come in from the back
    t.at(0, 0, 0, 0, -12).box(skin('satin', '#d8b030'), -.16, .16, -.012, .012, .02, .62)
    t.at(0, -.13, 0, 0, 12).box(skin('satin', '#d8b030'), -.16, .16, -.012, .012, .02, .62)
    for x in (-1.4, 0, 1.4):
        for y in (1.2, 3.2, 5.0):
            r.at(x, y, r.h).cyl(skin('semi', '#8d8f8e'), 0, 0, -.008, 0, .08, seg=14)
    downlight(r.at(0, 5.0, r.h), 260, 4000, 80, .05)


@room('clinic', 'shop', 5.0, .30)
def clinic(r):
    """a doctor's waiting room: benches in rows, a counter with a glass, white light"""
    r.shell(skin('vinyl/semi', '#cfc9bb'), skin('paper/satin', '#e2e0d8'), skin('grid/matte', '#dededa'), left=skin('paper/satin', '#cfdcd4'))
    for x in (-1.5, 1.2):
        for y in (1.1, 3.1):
            troffer(r.at(x, y, r.h), .32, 1.24, 2, 7000, 5000, not (x > 0 and y < 2))
    # the counter at the back
    b = r.back(-.9)
    b.box(skin('paper/satin', '#d8d6ce'), -1.9, -1.35, -.9, 0, 0, 2.8)
    counter(b.at(.25, -.45), 2.9, .5, .98, skin('grain/satin', '#cdb592'), skin('semi', '#e2e0da'))
    monitor(b.at(-.35, -.52, .95, 180), .48, 6, 90)
    monitor(b.at(.75, -.52, .95, 180), .48, 9, 90)
    file = r.back(-.6)
    for i in range(4):
        file.box(skin('satin', '#c9cbc7'), -1.2 + i * .62, -1.2 + i * .62 + .60, -.30, 0, .9, 2.05)
        binders(file, -1.18 + i * .62, -1.2 + i * .62 + .58, -.32, 1.0, .30, .9), binders(file, -1.18 + i * .62, -1.2 + i * .62 + .58, -.32, 1.5, .30, .9)
    r.at(-.65, 4.0, 2.28).pic('sign', 0, 0, w=1.5, h=.30, k=5, thick=.04)
    p = r.back(1.75)
    door(p, .95, 2.05, skin('grain/satin', '#cdb592'), WHITE, slit=True, plate=True)
    # rows of benches, magazines, a screen, notices
    bench(r.at(-1.35, 2.75), 2.2, .45, .41, '#6f9a8f')
    bench(r.at(-1.35, 1.65), 2.2, .45, .41, '#6f9a8f')
    bench(r.right(1.6), 2.0, .45, .41, '#c08a6a')
    magazines(r.right(3.35), .9, 2, .75, .35)
    tv(r.left(3.6, 1.55, .02), .95, 0, 200, foot=False)
    p = r.left(1.7)
    p.pic('calendar', .75, 1.6, w=.42, k=1)
    for x, k in ((-.75, 5), (-.15, 9), (.35, 12)):
        poster(p, x, 1.55, .62, k)
    p = r.right(2.0)
    p.pic('white', .55, 1.62, w=.9, h=.6, k=1, thick=.02)
    poster(p, -.45, 1.6, .66, 11)
    plant(r.at(2.40, 4.1), 1.5, 'broad', .18, potcolour='#d8d4ca')
    clock(r.back(.65, 2.35), .16, 1)
    r.at(-2.5, .6).cyl(ALU, 0, 0, 0, .5, .13, seg=14)
    q = r.at(2.35, .55, 0, -90)                                                          # slippers in a rack, a stand with hand rub
    cabinet(q, .9, .32, .75, skin('grain/satin', '#cdb592'), 3)
    r.at(1.45, 3.7).rod(ALU, (0, 0, 0), (0, 0, .95), .014, 6)
    r.at(1.45, 3.7).cyl(WHITE, 0, 0, .95, 1.13, .035, seg=10)
    cassette(r.at(-.1, 2.1, r.h))
    exit_lamp(r.back(1.75, 2.42, .03), .30)
    smoke(r.at(1.9, 2.2, r.h))


@room('inn', 'shop', 5.0, .19)
def inn(r):
    """a business hotel: a plain desk with a lamp at either end, armchairs, leaflets, coffee for the taking"""
    wood = skin('grain/satin', '#8a6040')
    r.shell(skin('carpet/cloth', '#5d5046'), skin('scrolls/satin', '#cdbf9f'), skin('paper/matte', '#d6cfbf'), back=wood)
    q = r.at(-.7, 3.95)
    counter(q, 3.0, .62, 1.02, skin('grain/satin', '#6b4630'), skin('stone/polish', '#c9bfae'))
    q.quad(lamp(2700, 900), (-1.45, -.64, .10), (-1.45, -.60, .10), (1.45, -.60, .10), (1.45, -.64, .10))
    b = r.back(-.7)
    b.box(skin('stone/satin', '#b89468'), -1.3, 1.3, -.05, 0, 1.0, 2.35)
    b.pic('header', 0, 1.80, w=1.5, h=.30, k=0, y=-.055, thick=.03)
    for s in (-1, 1):
        t = q.at(s * 1.28, -.28, 1.04)
        t.cyl(BRASS, 0, 0, 0, .02, .07, seg=14), t.rod(BRASS, (0, 0, 0), (0, 0, .30), .010, 6)
        t.turn(lamp(2700, 480), 0, 0, .27, [(.14, 0), (.10, .19)], 16)
        t.bulb(0, 0, .36, 40, 2700, .04)
    monitor(q.at(-.55, -.1, .95, 180), .44, 2, 50)
    monitor(q.at(.45, -.1, .95, 180), .44, 5, 50)
    q.at(.05, -.42, 1.04).pic('memo', 0, .08, w=.14, k=3)
    lift(r.back(1.75), at=0, colour=skin('steel', '#a08a5e'), frame=skin('steel', '#7a6844'))
    # to the left armchairs round a table, to the right a machine for coffee, leaflets, a rack of newspapers
    rug(r.at(-1.7, 1.6), 1.7, 2.0, 2)
    sofa(r.left(2.2, 0, .08), .85, .80, '#6a5a44', seats=1), sofa(r.left(1.0, 0, .08), .85, .80, '#6a5a44', seats=1)
    t = r.at(-1.35, 1.6)
    round_table(t, .32, .46, skin('grain/semi', '#5a3a26'), BRASS)
    t.cyl(skin('gloss', '#8a9a88'), .06, .05, .46, .58, .045, .04, seg=10)
    frame(r.left(1.6, 1.62), 'art', 1.1, 7, BRASS)
    p = r.right(2.55)
    cabinet(p, 1.3, .48, .92, wood, 3)
    p.box(BLACK, -.45, -.02, -.44, -.06, .92, 1.42, r=.01)
    p.box(led('#ffd090', 140), -.38, -.10, -.443, -.4, 1.20, 1.34)
    for i in range(6):
        p.cyl(WHITE, .15 + .09 * (i % 3), -.18 - .10 * (i // 3), .92, 1.10, .035, seg=10)
    p.pic('menu', .25, 1.62, w=.70, k=2, thick=.015)
    p = r.right(1.2)
    p.box(skin('grain/satin', '#6b4630'), -.42, .42, -.16, 0, .55, 1.72)
    for j in range(3):
        for i in range(4):
            leaflet(p.at(-.30 + i * .20, -.165 - .012 * j, .66 + j * .36, 0, -8), .17, .26)
    plant(r.at(2.4, .62), 1.35, 'bush', .18, potcolour='#3a3b3e')
    for x, y in ((-2.0, 1.6), (0, 1.0), (0, 2.6), (1.75, 4.3), (1.6, 2.2), (-.7, 3.4)):
        downlight(r.at(x, y, r.h), 430, 2700, 78, .05)
    camera_dome(r.at(.9, 2.0, r.h))
    exit_lamp(r.back(2.55, 2.50, .03), .22)


@room('stone', 'shop', 5.6, .115)
def stone(r):
    """a hall that shows nothing but stone: one long bench, one picture, light out of a slot along the wall"""
    r.shell(skin('granite/polish', '#4c4945'), skin('stone/semi', '#8f8778'), skin('paper/matte', '#b9b5ab'), back=skin('stone/satin', '#a4957d'), right=skin('grain/satin', '#4a3324'))
    b = r.back()
    b.quad(lamp(3000, 1500), (-2.8, -.05, 2.795), (1.2, -.05, 2.795), (1.2, -.13, 2.795), (-2.8, -.13, 2.795))
    r.box(skin('paper/matte', '#b9b5ab'), -2.8, 1.2, 5.38, 5.43, 2.55, 2.80)
    b.pic('art', -.8, 1.55, w=1.5, h=1.0, k=6, y=-.03, thick=.03)
    r.box(skin('stone/satin', '#8f8069'), 1.2, 2.8, 4.7, 5.6, 0, 2.8)                    # the lift stands forward, its door to the side
    lift(r.at(2.0, 4.70), at=2, colour=skin('steel', '#6f6a63'), frame=skin('steel', '#4c4945'))
    downlight(r.at(2.0, 4.1, r.h), 480, 3000, 60, .045)
    # the bench, long and low, with a light under it
    p = r.at(-1.0, 3.55)
    p.box(skin('stone/polish', '#2f2c29'), -1.4, 1.4, -.55, 0, .30, .42)
    p.box(skin('stone/semi', '#3f3b37'), -1.2, 1.2, -.45, -.10, 0, .30)
    p.quad(lamp(3000, 700), (-1.3, -.50, .296), (-1.3, -.46, .296), (1.3, -.46, .296), (1.3, -.50, .296))
    p.box(skin('skin', '#5a3f2a'), -1.35, -.35, -.52, -.03, .42, .50, r=.02)
    t = r.at(-2.25, 2.0)                                                                 # a big pot with a small tree
    t.turn(skin('satin', '#3a3835'), 0, 0, 0, [(.24, 0), (.36, .38), (.33, .55), (.30, .50)], 18)
    plant(t.at(0, 0, .30), 1.75, 'bush', .20, potcolour='#3a3835')
    t.spot(.35, -.35, 2.78, (0, 0, .8), 900, 3000, 40, .5, .03)
    r.at(-1.9, 1.65, r.h).cyl(lamp(3000, 9000), 0, 0, -.009, -.002, .035, seg=10)
    p = r.right(2.2)
    p.box(BRASS, -.42, .42, -.012, 0, 1.45, 1.62)
    for i in range(30):
        r.right(.1 + i * .15).box(skin('grain/satin', '#573c2a'), -.045, .045, -.020, 0, 0, 2.8, grain=1)
    intercom(r.at(1.32, 4.69, 0, 0), 1.28)
    for x, y in ((-.2, 1.2), (.9, 2.6)):
        downlight(r.at(x, y, r.h), 330, 3000, 60, .04)
    camera_dome(r.at(1.3, 1.6, r.h))


@room('stair', 'shop', 4.2, .16)
def stair(r):
    """the way up in an old house: a stair in its middle, letter boxes, bicycles, one tube that lights it all"""
    r.shell(skin('concrete/satin', '#8b8780'), skin('plaster/matte', '#c4bfb2'), skin('plaster/matte', '#cfcbc0'))
    n, go, rise = 12, .235, .19                                                           # straight up into the back, 1.2 m wide
    for i in range(n):
        y, z = 1.35 + i * go, i * rise
        r.box(skin('concrete/satin', '#8f8b83'), -.60, .60, y, 4.2, z, z + rise)
        r.box(skin('steel', '#a08a5e'), -.60, .60, y - .004, y + .045, z + rise - .012, z + rise + .003)
    for s in (-1, 1):
        r.box(skin('plaster/matte', '#c4bfb2'), min(s * .60, s * .72), max(s * .60, s * .72), 1.2, 4.2, 0, 2.8)
        r.box(skin('semi', '#7f9a8a'), min(s * .597, s * .60), max(s * .597, s * .60), 1.2, 4.2, 0, 1.1)
    r.rod(skin('grain/semi', '#7a5236'), (.54, 1.25, .92), (.54, 4.1, .92 + 2.85 * rise / go), .022, 8)
    for y in (1.5, 2.7, 3.9):
        r.rod(DARK, (.60, y, .86 + (y - 1.25) * rise / go), (.54, y, .90 + (y - 1.25) * rise / go), .008, 5)
    r.at(-.595, 2.3, 1.75, 90).pic('memo', 0, 0, w=.26, k=2), r.at(-.595, 1.85, 1.7, 90).pic('pop', 0, 0, w=.30, k=9)
    # left: letter boxes, a meter cupboard, a bicycle; right: the lift's narrow door, another bicycle, boxes
    p = r.at(-1.75, 1.95)
    r.box(skin('plaster/matte', '#c4bfb2'), -2.8, -.72, 1.95, 2.05, 0, 2.8)
    mailboxes(p, 6, 4, .85)
    p.pic('floors', -.55, 1.90, w=.34, h=.66, y=-.01, k=0), p.pic('strip', .55, 1.75, w=.12, h=.5, y=-.004, k=3)
    r.box(skin('plaster/matte', '#c4bfb2'), .72, 2.8, 2.55, 2.65, 0, 2.8)
    lift(r.at(1.55, 2.55), .80, 2.05, skin('semi', '#8a9a90'), skin('steel', '#9a9d9f'), at=1)
    bicycle(r.at(-2.0, .95, 0, 8), '#8a2a2c')
    bicycle(r.at(2.15, 1.45, 0, 96), '#c9cccd', basket_=False)
    boxes(r.at(2.45, 2.2), [(0, 0, 0, .42, .32, .30, 4), (.02, .02, .30, .36, .28, .22, -8)])
    line_light(r.at(0, .55, r.h), .62, .07, 6500, 4500, .05, False)
    line_light(r.at(-1.7, 1.3, r.h), .62, .07, 6, 4500, .05, False)
    line_light(r.at(0, 2.9, r.h - .02), .62, .07, 4200, 4500, .05, False)
    extinguisher(r.at(.95, 2.52))
    exit_lamp(r.at(0, 1.22, 2.60), .26)


def bicycle(p, colour, basket_=True, r=.33, long=1.06):
    """a town's bicycle on its stand, seen from the side: along x"""
    c = skin('gloss', colour)
    for x in (-long / 2, long / 2):
        a = np.linspace(0, 2 * math.pi, 17)
        p.tube(RUBBER, [(x + r * math.cos(t), 0, r + r * math.sin(t)) for t in a], .017, 5)
        for t in a[:8]:
            p.rod(CHROME, (x - r * math.cos(t), 0, r - r * math.sin(t)), (x + r * math.cos(t), 0, r + r * math.sin(t)), .002, 3)
        p.tube(DARK, [(x + (r + .035) * math.cos(t), 0, r + (r + .035) * math.sin(t)) for t in np.linspace(.3, 2.9, 9)], .016, 4)
    back, front, crank = (-long / 2, 0, r), (long / 2, 0, r), (-.08, 0, .28)
    seat, head, stem = (-.20, 0, .72), (.36, 0, .78), (.34, 0, .98)
    for a, b in ((back, crank), (crank, seat), (crank, head), (back, seat), (front, stem), (seat, (.30, 0, .60))):
        p.rod(c, a, b, .015, 6)
    p.rod(CHROME, seat, (-.22, 0, .86), .012, 6)
    p.ball(BLACK, -.24, 0, .89, .13, .08, .035, seg=10)
    p.tube(CHROME, [(.20, -.26, 1.0), (.30, -.18, 1.03), stem, (.30, .18, 1.03), (.20, .26, 1.0)], .010, 6)
    p.cyl(DARK, -.08, -.05, .19, .37, .0, .0) if False else p.rod(DARK, (-.08, -.05, .28), (-.08, .05, .28), .085, 10)
    p.rod(DARK, (-.40, .02, .30), (-.46, .22, 0), .010, 5)
    if basket_:
        for z in np.linspace(.70, .92, 5):
            p.tube(CHROME, [(.42, -.17, z), (.72, -.15, z), (.72, .15, z), (.42, .17, z), (.42, -.17, z)], .004, 4)
        for x, y in ((.42, -.17), (.57, -.16), (.72, -.15), (.72, 0), (.72, .15), (.57, .16), (.42, .17)):
            p.rod(CHROME, (x, y, .70), (x, y, .92), .003, 4)
    p.box(RED, -.90, -.87, -.02, .02, .56, .62)


@room('garden', 'shop', 5.6, .13)
def garden(r):
    """flats of the better kind: a hall of wood before a little court with bamboo, lit from below"""
    wood, dark = skin('grain/satin', '#7d5638'), skin('stone/polish', '#37332f')
    r.shell(dark, wood, skin('paper/matte', '#c9c3b6'), back=skin('plaster/matte', '#8f897d'), left=skin('stone/semi', '#7a7164'))
    # the court behind glass: gravel, stones, bamboo, a wall
    g = r.at(-.7, 4.15)
    r.box(skin('stone/satin', '#a39c8d'), -2.8, 1.2, 4.2, 5.6, 0, .06)
    for x in (-2.1, -.7, .7):
        r.box(DARK, x - .02, x + .02, 4.16, 4.20, 0, 2.6)
    r.box(DARK, -2.8, 1.2, 4.14, 4.22, 0, .05), r.box(skin('paper/matte', '#c9c3b6'), -2.8, 1.2, 4.10, 4.24, 2.55, 2.8)
    r.at(-.8, 4.18).panel(skin('glass'), -2.0, 2.0, .05, 2.55, 0)
    rng = np.random.default_rng(12)
    for i in range(15):
        x, y, h, k = rng.uniform(-2.6, 1.0), rng.uniform(4.55, 5.35), 2.75, rng.uniform(.016, .026)
        lean = rng.uniform(-.10, .10)
        r.rod(skin('semi', ('#6f8a3a', '#7d9444', '#5f7a34')[i % 3]), (x, y, .05), (x + lean, y, h), k, 7)
        for z in np.arange(.35, 2.6, .33):
            r.at(x + lean * z / h, y, z).cyl(skin('semi', '#8fa45a'), 0, 0, 0, .012, k * 1.12, seg=7)
        m = 26
        z = rng.uniform(.9, 2.7, m)
        a = rng.uniform(0, 6.283, m)
        ways = np.stack([np.cos(a), np.sin(a), np.full(m, -.45)], 1)
        off = rng.uniform(.02, .30, m)
        leaves(r, np.stack([x + lean * z / h + np.cos(a) * off, y + np.sin(a) * off * .6, z], 1), ways, .17, '#4f7030', SWORD)
    for x in (-2.2, -.9, .5):
        r.at(x, 4.42, .06).cyl(BLACK, 0, 0, 0, .10, .05, seg=10)
        r.at(x, 4.42, .165).cyl(lamp(3000, 9000), 0, 0, 0, .002, .038, seg=10)
        r.spot(x, 4.42, .20, (x + .1, 5.2, 2.2), 420, 3000, 80, .7, .04)
    for x, y, k in ((-1.6, 4.7, .20), (.1, 4.6, .15), (.75, 5.0, .23)):
        r.ball(skin('stone/matte', '#5a564e'), x, y, .06 + k * .3, k * 1.3, k, k * .62, seg=10)
    # the hall: a long table with flowers, two chairs, doors to the lift on the right
    r.box(wood, 1.2, 2.8, 4.1, 5.6, 0, 2.8)
    lift(r.at(2.0, 4.1), at=1, colour=skin('steel', '#6d5a40'), frame=skin('steel', '#4a3d2c'))
    downlight(r.at(2.0, 3.6, r.h), 460, 2700, 60, .045)
    p = r.left(2.3)
    p.box(dark, -.9, .9, -.42, 0, .74, .80), p.box(dark, -.85, -.78, -.40, 0, 0, .74), p.box(dark, .78, .85, -.40, 0, 0, .74)
    p.cyl(skin('gloss', '#c9c2b4'), -.35, -.2, .80, 1.08, .06, .09, seg=14)
    flowers(p, -.35, -.2, 1.05, .20, .55, '#e6ddd0', 18, .035, '#4a5f34')
    p.pic('art', .25, 1.55, w=.9, h=.6, k=2, y=-.03, thick=.03)
    for s in (0, 1):
        sofa(r.at(-1.0 + s * 1.05, 3.6, 0, 180 if s else 172), .80, .72, '#8a8274', seats=1, legs=BLACK)
    round_table(r.at(-.45, 2.75), .27, .44, dark, BLACK)
    mailboxes(r.right(2.2), 5, 5, .70, .27, .14, skin('steel', '#6d5a40'))
    intercom(r.right(3.35), 1.28)
    for x, y in ((1.5, 1.2), (1.5, 2.6), (-1.9, 1.9), (0, 1.3)):
        downlight(r.at(x, y, r.h), 300, 2700, 62, .04)
    camera_dome(r.at(.9, 2.0, r.h))
