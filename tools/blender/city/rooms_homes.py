"""
The sixteen homes of the atlas (interiors.py), 3.4 x 2.5 m at the window: ordinary Japanese flats by night, warm light,
walls of off-white paper. From the street the ceiling and the upper half of the back wall are what one sees; the lamp in the
middle of the ceiling is in nearly every picture.
"""
import math

import numpy as np

from room_kit import lamp, led, room, skin
from room_fittings import *        # noqa: F401,F403

WALL = skin('paper/matte', '#d6d1c5')
CEILING = skin('paper/matte', '#d9d6cd')
FLOOR = skin('planks/semi', '#b48a5c')
LIGHT_FLOOR = skin('planks/semi', '#c9a981')
DARK_FLOOR = skin('planks/semi', '#7f5a3c')
WHITE_DOOR = skin('grain/satin', '#d3cbbb')
WOOD_DOOR = skin('grain/satin', '#a07850')


def home(r, floor=FLOOR, wall=WALL, ceiling=CEILING, turned=True, board=WHITE, **kw):
    """floor, papered walls, skirting and the thin moulding under the ceiling"""
    r.shell(floor, wall, ceiling, turned=turned, **kw)
    skirting(r, .06, board)
    cornice(r, .035, board, .02)


def lamp_light(r, y, cd, t=2900, z=.14):
    """what a ceiling lamp's cover throws into the room (its own surface is the picture of it)"""
    r.spot(0, y, r.h - z, (0, y, 0), cd, t, 165, .9, .16)


@room('living-sofa', 'home', 4.2, .20)
def living_sofa(r):
    """a living room: sofa against the wall, television, curtains left open"""
    home(r)
    ceiling_lamp(r.at(0, 2.0, r.h), .27, 2900, 1500)
    lamp_light(r, 2.0, 170)
    b = r.back()
    # back wall: door to the hall, shelf, a calendar, the switch
    door(b.at(1.15), .76, 1.98, WHITE_DOOR, WHITE, slit=True, window=skin('gloss', '#8a8f86'))
    switch(b.at(.62, 0, 1.15))
    bookcase(b.at(-1.15), .85, .30, 1.75, 5, OAK, 'mixed')
    b.pic('calendar', .22, 1.55, w=.32, k=0)
    clock(b.at(-.28, 0, 1.95), .14, 1)
    frame(b.at(-.32, 0, 1.42), 'art', .36, 3, OAK)
    plant(b.at(-.42, -.25), .85, 'bush', .13)
    # left: the sofa, a lamp beside it, pictures; right: television on its board, an air conditioner
    sofa(r.left(2.0, 0, .04), 1.75, .80, '#8a8f86')
    cushion(r.at(-1.34, 1.45, .58, 78, -16), .40, '#b8794a')
    cushion(r.at(-1.32, 2.55, .57, 104, -14), .38, '#54707c')
    p = r.left(2.0)
    p.at(.25, -.30, .47).box(skin('cloth', '#c9b48a'), -.30, .30, -.24, .26, 0, .05, r=.02)      # a blanket
    frame(p.at(-.35, 0, 1.52), 'art', .42, 4, OAK)
    frame(p.at(.25, 0, 1.60), 'art', .30, 8, OAK)
    floor_lamp(r.at(-1.42, 3.35), 1.5, .16, 2700, 330, 45)
    q = r.right(1.95)
    tv_board(q, 1.6, .42, .38, WALNUT)
    tv(q.at(0, -.12, .42), 1.12, 2, 120)
    trinkets(q, .62, .80, -.2, .42, .24)
    aircon(r.right(3.2, 2.38), .8)
    curtain(r.right(.55), -.3, .28, .05, 2.25, '#b9a88a', 5)
    rug(r.at(-.1, 2.0), 1.5, 1.9, 1)
    low_table(r.at(-.12, 2.05, 0, 90), .95, .5, .36, skin('grain/semi', '#a87a4c'))
    t = r.at(-.12, 2.05)
    mug(t, .08, .22, .36, '#a86a48')
    t.at(-.05, -.15, .36, 20).block(BLACK, 0, 0, 0, .05, .17, .02, r=.006)
    piles(t, -.2, .2, .28, .48, .36, .2, .19, (2, 4))
    socket(r.right(1.0, .22))
    r.at(.95, 1.05).block(skin('cloth', '#a89a80'), 0, 0, 0, .38, .30, .26, r=.10)                # a bag on the floor
    smoke(r.at(.75, 3.2, r.h))


@room('living-books', 'home', 4.0, .16)
def living_books(r):
    """walls of books, a reading chair under its lamp"""
    home(r, DARK_FLOOR, skin('paper/matte', '#cfc6b4'))
    b = r.back()
    for x in (-1.24, -.36, .52):
        bookcase(b.at(x), .87, .30, 2.18, 7, WALNUT, 'books', full=.98)
    door(b.at(1.33), .62, 1.98, WOOD_DOOR, skin('satin', '#b9ab92'))
    p = r.left(2.6)
    for x in (-1.0, -.1, .8):
        bookcase(p.at(x), .88, .28, 2.1, 7, WALNUT, 'mixed')
    for x, y, n in ((-1.2, .75, 14), (-.95, .95, 8), (-1.25, 1.05, 10)):                 # and piles on the floor
        lying(r.at(x, y, 0, r.rng.uniform(-20, 20)), n)
    # the chair, a small table, the lamp
    q = r.at(.75, 2.15, 0, -38)
    sofa(q, .84, .82, '#7a4a34', .40, .92, .13, 1, leather=True)
    floor_lamp(r.at(1.32, 2.55), 1.55, .19, 2700, 420, 95)
    t = r.at(1.28, 1.42)
    round_table(t, .22, .50, WALNUT, BLACK)
    mug(t, .05, -.04, .50, '#33424a')
    piles(t, -.16, .02, -.1, .1, .50, .13, .19, (2, 4))
    rug(r.at(.35, 1.9), 1.7, 1.3, 0)
    p = r.right(2.9)
    frame(p.at(0, 0, 1.55), 'art', .62, 6, WALNUT)
    frame(p.at(.72, 0, 1.62), 'art', .34, 5, WALNUT)
    desk_ = r.right(3.4)
    cabinet(desk_, .9, .36, .74, WALNUT, 0, 3)
    table_lamp(desk_.at(.15, -.2, .74), .44, .14, 2700, 420, 60)
    trinkets(desk_, -.4, -.05, -.18, .74, .25)
    square = r.at(0, 1.9, r.h)
    square.cyl(WHITE, 0, 0, -.05, 0, .07, seg=18)
    square.cyl(lamp(2700, 1500), 0, 0, -.052, -.05, .055, seg=16)
    for y in (.6, 1.9, 3.2):
        downlight(r.at(-.5, y, r.h), 85, 2700, 100, .045)
    plant(r.at(1.35, .62), .8, 'bush', .12)
    aircon(r.right(1.35, 2.38), .78)


@room('dining', 'home', 4.4, .21)
def dining(r):
    """a kitchen behind its counter, the table with a lamp over it"""
    home(r, LIGHT_FLOOR)
    b = r.back()
    kitchen(b.at(-.35), 2.3, .60, skin('grain/satin', '#cdb592'), STEEL, skin('tile10/gloss', '#d9d8d2'), -.25, .72, light=(3600, 650))
    fridge(b.at(1.28), .64, 1.75, .66)
    # the counter before it, things on it
    q = r.at(-.62, 3.0)
    q.box(skin('paper/matte', '#d2cdc0'), -1.08, 1.0, -.12, .06, 0, 1.0)
    q.box(skin('grain/semi', '#b98f5f'), -1.08, 1.04, -.20, .12, 1.0, 1.035)
    for x, k in ((-.8, 'jar'), (-.45, 'plant'), (.55, 'tissue')):
        if k == 'plant':
            plant(q.at(x, -.05, 1.035), .26, 'bush', .055)
        elif k == 'jar':
            q.cyl(skin('gloss', '#54707c'), x, -.05, 1.035, 1.20, .05, .035, seg=12)
            flowers(q, x, -.05, 1.16, .07, .20, '#e0b8a0', 9, .024)
        else:
            q.block(skin('satin', '#8fb0a4'), x, -.05, 1.035, .24, .11, .07)
    papers(q, .1, -.05, 1.035, 3, .15, .21)
    # the table for four
    t = r.at(-.35, 1.85)
    table(t, 1.35, .80, .71, skin('grain/semi', '#b98f5f'))
    for x in (-.32, .32):
        chair(t.at(x, -.50, 0, 180 + r.rng.uniform(-10, 10)), OAK, cushion=skin('cloth', '#6b8072'))
        chair(t.at(x, .52, 0, r.rng.uniform(-10, 10)), OAK, cushion=skin('cloth', '#6b8072'))
    bowl(t, .1, .02, .71, .13, .07, '#d8cfae', '#c9702e')
    for x, y in ((-.42, -.2), (.45, .18)):
        mug(t, x, y, .71)
    t.box(skin('cloth', '#c9b48a'), -.62, -.24, -.36, -.08, .71, .713)
    pendant(r.at(-.35, 1.85, r.h), .92, .20, .16, skin('semi', '#d8d4ca'), 2800, 5200, 230)
    for x in (-.9, .2):
        downlight(r.at(x, 3.7, r.h), 170, 3000, 110, .045)
    ceiling_lamp(r.at(.95, .8, r.h), .16, 2900, 900, .07)
    # left: a dresser with plates and a radio; right: the board with papers, a chest
    p = r.left(1.9)
    cabinet(p, 1.1, .36, .82, OAK, 0, 3)
    p.box(OAK, -.55, .55, -.26, 0, .82, 1.75)
    p.panel(skin('gloss', '#3c3a34'), -.52, .52, .90, 1.70, -.262)
    for i in range(3):
        for k in range(4):
            bowls(p, -.40 + k * .26, -.265, .93 + i * .26, 1, .07, r.rng.choice(CHINA))
    for x in (-.02,):
        p.box(OAK, x - .02, x + .02, -.28, -.26, .86, 1.75)
    p = r.right(2.3)
    notices(p, -.55, .5, 1.05, 1.75, 11, ('calendar', 'kids', 'table', 'memo'))
    cabinet(p.at(0), 1.2, .34, .74, WHITE, 3)
    trinkets(p, -.55, .1, -.17, .74, .30)
    microwave(p.at(.32, 0, .74))
    basket(r.at(1.35, 1.0), .42, .32, .28)
    curtain(r.left(.45), -.30, .22, .05, 2.25, '#c9bda4', 5)
    curtain_rail(r.left(.45), .8, 2.27, OAK)
    clock(r.right(3.35, 2.02), .14, 2)
    smoke(r.at(.55, 2.7, r.h))


@room('kitchen', 'home', 3.6, .22)
def kitchen_room(r):
    """a small old kitchen with everything in it"""
    r.shell(skin('vinyl/semi', '#a98f6c'), WALL, CEILING)
    skirting(r, .06, skin('satin', '#b9ab92'))
    b = r.back()
    kitchen(b.at(-.42), 2.5, .60, skin('satin', '#b9c4b4'), STEEL, skin('tile10/gloss', '#d6d8d0'), -.45, .78, light=(4200, 900), clutter=1.3, high=.66)
    fridge(b.at(1.27), .66, 1.78, .66, skin('satin', '#d3d4d0'), 8)
    window(b.at(-.95, 0, 0), .62, .42, 1.12, 2, ALU, skin('gloss', '#2a3436'))
    line_light(r.at(-.05, 1.7, r.h), 1.2, .16, 3400, 3500, drop=.08, along=False)
    lamp_light(r, 1.7, 120, 3500)
    # left: a rack with the rice cooker, microwave, tins; a table with two stools
    p = r.left(2.2)
    ladder_shelf(p, .95, 1.55, 4, skin('satin', '#c9ccce'), WHITE, 'things')
    microwave(p.at(-.18, 0, .60))
    rice_cooker(p.at(.28, 0, .60))
    p.at(0, 0, 1.55).block(CARD, -.2, -.18, 0, .42, .30, .24)
    basket(p.at(.26, -.18, 1.55), .36, .28, .20)
    p = r.right(1.55)
    table(p.at(0, -.36), 1.0, .66, .71, skin('semi', '#d8d4ca'), CHROME, 'frame')
    for y in (-.25, .3):
        chair(r.at(.62, 1.55 + y * 1.3, 0, 90 + r.rng.uniform(-12, 12)), skin('skin', '#a8563a'), CHROME, style='pad')
    t = p.at(0, -.36, .71)
    bowl(t, -.1, .02, 0, .12, .06, '#dedbd2', '#d9a83a')
    s = Stock(t)
    for i in range(6):
        s.put(('bottle', 'jar', 'box')[i % 3], s.cell(('bottle', 'pump', 'carton')[i % 3]), .2 + (i % 3) * .08, .10 + (i // 3) * .10, 0, .06, .06,
              r.rng.uniform(.09, .22), finish='semi')
    s.out()
    papers(t, -.3, -.12, 0, 4, .15, .21)
    notices(r.right(1.55), -.5, .5, 1.05, 1.75, 9, ('calendar', 'memo', 'kids', 'table'))
    aprons = r.left(1.25, 1.62)
    hooks(aprons, .6, 3)
    for k in range(2):
        bin_(r.at(-1.42 + k * .36, .72), .14, .42, (GREY, skin('satin', '#6b8072'))[k])
    p = r.right(2.75)
    wall_shelf(p.at(-.1, 0, 1.75), .7, .22, WHITE)
    trinkets(p, -.42, .22, -.11, 1.75, .28)
    vent(r.at(.9, 2.6, r.h), .24)
    mats_ = r.at(-.45, 2.65)
    mats_.pic('rug', 0, 0, w=1.4, h=.45, y=.004, k=2, flat=True, thick=.008)


@room('bedroom', 'home', 4.0, .16)
def bedroom(r):
    """two bedside lamps, the ceiling lamp off"""
    home(r, skin('carpet/matte', '#a59a88'), skin('paper/matte', '#cdc5b6'), back=skin('paper/matte', '#7f8c8a'))
    b = r.back()
    bed(b.at(0), 1.45, 2.0, .42, WALNUT, '#8a9aa4', headboard=.95)
    b.at(.02, -1.52, .50, 2).box(skin('cloth', '#b8794a'), -.62, .60, -.20, .20, 0, .035, r=.015)
    for s in (-1, 1):
        q = b.at(s * 1.12, 0)
        cabinet(q, .46, .38, .48, WALNUT, 0, 2)
        table_lamp(q.at(0, -.2, .48), .45, .14, 2700, 420, 75, ('#c9b48a', '#54707c')[s > 0])
    mug(b, 1.24, -.30, .48)
    piles(b, -1.32, -1.14, -.36, -.14, .48, .13, .19, (2, 4))
    frame(b.at(-.32, 0, 1.58), 'art', .44, 5, EBONY)
    frame(b.at(.32, 0, 1.58), 'art', .44, 7, EBONY)
    p = r.left(2.3)                                   # the wardrobe's sliding doors; a chair with clothes
    p.box(WHITE_DOOR, -1.15, 1.15, -.06, 0, 0, 2.25, grain=1)
    for x in (-1.15, 0, 1.15):
        p.box(shade(WHITE_DOOR, .6), x - .008, x + .008, -.064, 0, 0, 2.25)
    p.panel(MIRROR, .08, 1.08, .06, 2.18, -.064)
    q = r.at(-1.2, .85, 0, 60)
    chair(q, OAK)
    folded(q, 0, -.22, .47, 3, .34, .36, same=False)
    p = r.right(2.2)
    window(p, 1.7, 1.15, .85, 2)
    curtain(p, -.98, -.35, .15, 2.18, '#8a8f86', 6)
    curtain(p, .40, .98, .15, 2.18, '#8a8f86', 6)
    curtain_rail(p, 2.05, 2.20, WALNUT)
    c = r.right(.75)
    cabinet(c, .85, .40, .78, WALNUT, 0, 3)
    trinkets(c, -.38, .38, -.2, .78, .3)
    aircon(r.right(3.55, 2.38), .7)
    ceiling_off = r.at(0, 1.8, r.h)
    ceiling_off.cyl(WHITE, 0, 0, -.03, 0, .27, seg=28)
    ceiling_off.turn(skin('semi', '#dcd9d0'), 0, 0, 0, [(0, -.10), (.15, -.097), (.23, -.08), (.27, -.03)], 28)
    r.at(.3, .95).box(skin('cloth', '#c9c2b2'), -.45, .45, -.3, .3, 0, .012)


@room('oneroom', 'home', 4.4, .22)
def oneroom(r):
    """a student's single room: bed, desk, washing, the kitchen in the passage"""
    home(r, LIGHT_FLOOR)
    ceiling_lamp(r.at(.05, 1.7, r.h), .25, 3000, 1700)
    lamp_light(r, 1.7, 190, 3000)
    b = r.back()
    # the passage to the door: a dark opening with a strip of kitchen
    b.box(skin('paper/matte', '#8f887a'), -.42, .55, -.01, 0, 0, 2.02)
    b.box(WHITE, -.48, -.42, -.04, 0, 0, 2.08)
    b.box(WHITE, .55, .61, -.04, 0, 0, 2.08)
    b.box(WHITE, -.42, .55, -.04, 0, 2.02, 2.08)
    b.box(skin('satin', '#7d8a86'), -.02, .50, -.014, 0, 0, 1.92)
    b.box(skin('steel', '#9a9d9f'), .02, .05, -.03, 0, .95, 1.05)
    b.box(skin('satin', '#a89a80'), -.40, -.10, -.016, 0, .0, .80)
    b.box(STEEL, -.41, -.08, -.02, 0, .80, .84)
    b.quad(lamp(2900, 420), (-.30, -.012, 1.94), (.40, -.012, 1.94), (.40, -.03, 1.97), (-.30, -.03, 1.97))
    # left: the bed along the wall, posters, a shelf over it
    bed(r.at(-1.16, 4.0), .97, 2.0, .38, PINE, '#5f7486', '#d3cfc4', headboard=.62)
    w = r.left(2.9)
    wall_shelf(w.at(.1, 0, 1.55), 1.3, .22, PINE)
    trinkets(w, -.5, .2, -.11, 1.55, .26)
    books(w, .25, .72, -.2, 1.55, .25)
    poster(w, -.95, 1.55, .72, 7)
    poster(w, 1.15, 1.80, .55, 3)
    # right: desk with a screen, chair, rack of clothes
    d = r.right(2.55)
    table(d.at(0, -.30), 1.15, .58, .71, skin('grain/semi', '#c4a57c'), BLACK, 'frame')
    monitor(d.at(-.12, -.16, .71), .56, 6, 150)
    keyboard(d.at(-.12, -.42, .71))
    desk_things(d, .22, .54, -.3, .71)
    desk_lamp(d.at(-.48, -.18, .71), 3500, 60)
    office_chair(r.at(.62, 2.62, 0, 90 + 25), '#3f5a68', True)
    notices(d, -.5, .5, 1.25, 1.75, 9, ('memo', 'table', 'art', 'calendar'))
    wall_shelf(d.at(.0, 0, 2.02), 1.1, .22, PINE)
    books(d, -.5, .1, -.2, 2.02, .26)
    trinkets(d, .15, .5, -.11, 2.02, .22)
    clothes_rack(r.at(1.36, 3.75, 0, 90), .85, 1.45)
    aircon(r.right(1.25, 2.38), .75)
    curtain(r.right(.55), -.25, .3, .05, 2.2, '#8fa6b4', 5)
    # the floor: a low table with a meal's remains, a bag, a gaming console, cables
    rug(r.at(.18, 1.55), 1.3, 1.1, 2)
    t = r.at(.12, 1.55)
    low_table(t, .75, .5, .32, skin('grain/semi', '#c4a57c'))
    s = Stock(t)
    s.put('cup', s.cell('cup'), -.18, .05, .32, .12, .12, .10, finish='satin')
    s.put('bottle', s.cell('bottle'), .06, .12, .32, .066, .066, .21, finish='semi')
    s.put('can', s.cell('can'), .16, -.08, .32, .064, .064, .12, finish='semi')
    s.put('bag', s.cell('bag'), .26, .10, .32, .17, .08, .20, 20, finish='semi')
    s.out()
    laptop(t.at(-.08, -.10, .32, 8), False)
    r.at(1.15, .95, 0, 30).box(skin('cloth', '#33424a'), -.17, .17, -.11, .11, 0, .42, r=.07)
    cable(r, (1.4, 2.1, .3), (.45, 1.75, .02), .05)
    boxes(r, [(-1.38, .75, 0, .42, .32, .30, 8), (-1.40, .75, .30, .34, .28, .2, -12)])


@room('tatami', 'home', 4.0, .19)
def tatami(r):
    """a room with mats: paper doors, an alcove with a scroll, the square lamp"""
    r.shell(skin('rush/satin', '#a8a472'), skin('plaster/matte', '#a99a72'), skin('boards/matte', '#a98a5e'), turned=True)
    mats(r)
    post = skin('grain/satin', '#8a6440')
    for x in (-1.66, 1.66):
        for y in (2.0, 3.95):
            r.block(post, x, y, 0, .09, .09, 2.5)
    r.box(post, -1.7, -1.62, -.4, 4.0, 1.864, 1.96)
    r.box(post, 1.62, 1.7, -.4, 4.0, 1.864, 1.96)
    r.box(post, -1.61, 1.61, 3.93, 4.0, 1.864, 1.96)
    for x in np.arange(-1.49, 1.6, .425):
        r.box(post, x - .012, x + .012, -.4, 4.0, 2.475, 2.5)
    square_lamp(r.at(0, 1.95, r.h), .50, 2900, 1300, .30)
    lamp_light(r, 1.95, 120, 2900, .52)
    b = r.back()
    # the alcove on the left, cupboard doors on the right
    b.at(-.84).box(skin('plaster/matte', '#8f8a68'), -.80, .72, -.012, 0, .10, 2.35)
    b.box(skin('grain/semi', '#5f3f27'), -1.66, -.10, -.42, 0, 0, .10)
    b.block(skin('grain/semi', '#6a4730'), -.08, -.36, 0, .11, .11, 2.5)
    b.pic('scroll', -.92, 1.32, h=1.35, y=-.02, k=0)
    b.rod(EBONY, (-1.16, -.03, .64), (-.68, -.03, .64), .014, 8)
    q = b.at(-.45, -.22, .10)
    q.turn(skin('gloss', '#5a6a58'), 0, 0, 0, [(.05, 0), (.085, .06), (.06, .15), (.03, .18), (.045, .21)], 14)
    flowers(q, 0, 0, .18, .10, .30, '#d88a9a', 7, .030)
    b.at(-1.42, -.22, .10).block(skin('semi', '#8a3a2a'), 0, 0, 0, .18, .14, .10)
    fusuma(b.at(.80), 1.62, 1.86, 2, '#cfc6ae')
    # left: paper doors to the veranda; right: a chest, the family's altar shut, a clock
    shoji(r.left(1.9), 3.5, 1.86, 0, 4, 4, 7, PINE)
    p = r.right(2.75)
    cabinet(p, 1.0, .42, .95, skin('grain/satin', '#6a4730'), 0, 4, BLACK)
    p.box(skin('grain/semi', '#33251c'), -.36, .02, -.36, 0, .95, 1.42)
    p.box(BRASS, -.175, -.165, -.364, 0, 1.1, 1.25)
    trinkets(p, .10, .48, -.2, .95, .25)
    clock(r.right(1.6, 2.18), .14, 1)
    fusuma(r.right(1.05), 1.7, 1.86, 2, '#cfc6ae')
    # the low table, cushions, tea
    t = r.at(-.05, 1.85)
    low_table(t, 1.05, .75, .33, skin('grain/gloss', '#5a3520'))
    for x, y in ((0, -.62), (0, .64), (-.80, 0), (.82, .05)):
        floor_cushion(t.at(x, y), r.rng.choice(('#7a3a34', '#3f5468', '#7a3a34')))
    q = t.at(.12, .05, .33)
    q.cyl(skin('grain/satin', '#8a5c34'), 0, 0, 0, .02, .17, seg=22)
    q.turn(skin('semi', '#6a4a34'), -.04, .02, .02, [(.05, 0), (.07, .04), (.055, .09), (0, .10)], 14)
    for x, y in ((.09, .0), (.06, -.09)):
        q.cyl(skin('semi', '#c9c4b0'), x, y, .02, .075, .024, .03, seg=10)
    bowl(t, -.25, -.05, .33, .10, .06, '#7a3a2a', '#d9802e')
    r.at(-1.35, 3.2).block(skin('cloth', '#c9b48a'), 0, 0, 0, .5, .5, .02)


@room('child', 'home', 3.8, .23)
def child(r):
    """a child's room: bunk bed, drawings, toys on the floor"""
    home(r, LIGHT_FLOOR, skin('paper/matte', '#d8d3c4'), back=skin('paper/matte', '#a9c0c4'))
    ceiling_lamp(r.at(0, 1.75, r.h), .26, 3000, 1700)
    lamp_light(r, 1.75, 180, 3000)
    b = r.back()
    bunk_bed(b.at(-1.15), .98, 2.0, 1.68, PINE)
    # desk with its shelf, a satchel hanging at the side
    d = b.at(.45)
    table(d.at(0, -.28), 1.05, .56, .68, PINE, PINE, 'panel')
    d.box(PINE, -.52, .52, -.24, 0, 1.10, 1.125)
    d.box(PINE, -.52, -.50, -.24, 0, .68, 1.45)
    d.box(PINE, .50, .52, -.24, 0, .68, 1.45)
    books(d, -.49, .15, -.22, 1.125, .30)
    trinkets(d, .18, .48, -.12, 1.125, .26)
    desk_lamp(d.at(.38, -.2, .68), 4000, 70, skin('semi', '#3a78b8'))
    papers(d, -.1, -.34, .68, 4, .18, .25)
    desk_things(d, -.45, -.1, -.18, .68)
    q = d.at(.60, -.30, .36)
    q.box(skin('skin', '#a8262a'), -.05, .13, -.15, .15, 0, .34, r=.05)
    chair(r.at(.42, 2.85, 0, 180 + 16), PINE, cushion=skin('cloth', '#d9a83a'))
    for x, z, k in ((.05, 1.88, 0), (.42, 1.80, 1), (.80, 1.90, 2), (1.2, 1.72, 3), (1.25, 1.25, 1)):
        b.at(x, -.002, z, 0, 0, r.rng.uniform(-5, 5)).pic('kids', 0, 0, w=.33, k=k)
    # right: low shelves with boxes and toys, a map; left: hooks, a growth chart; ceiling: paper planes
    p = r.right(2.0)
    bookcase(p, 1.4, .32, .86, 2, WHITE, 'none')
    for i in range(3):
        for j in range(2):
            q = p.at(-.45 + i * .45, 0, .07 + j * .40)
            if (i + j) % 2:
                q.box(skin('weave/matte', ('#c9702e', '#5a8a9a', '#d9b46a')[i]), -.19, .19, -.30, -.02, 0, .26, r=.02)
            else:
                books(q, -.2, .2, -.26, 0, .33)
    for x, c in ((-.45, '#c98a4a'), (-.05, '#e0d8c8'), (.38, '#8a9ab8')):
        q = p.at(x, -.16, .88)
        q.ball(skin('cloth', c), 0, 0, .09, .085, .08, .09, seg=12)
        q.ball(skin('cloth', c), 0, -.02, .22, .07, .065, .065, seg=12)
        for s in (-1, 1):
            q.ball(skin('cloth', c), s * .05, 0, .28, .025, seg=8)
    p.pic('map', .05, 1.62, w=1.15)
    p = r.left(1.0)
    hooks(p.at(0, 0, 1.45), .8, 4)
    toys(r.at(0, 0), -.8, 1.2, .75, 2.2, 22)
    r.pic('rug', .15, 1.5, w=1.3, h=1.3, y=.004, k=3, flat=True, thick=.01)
    q = r.at(-.35, 1.2, 0, 25)                         # a train on its ring of rails
    q.tube(skin('satin', '#5a8a9a'), [(.32 * math.cos(a), .32 * math.sin(a), .02) for a in np.linspace(0, 6.283, 25)], .016, 6)
    for k, c in enumerate(('#c8443a', '#d9b03a', '#3a78b8')):
        a = .4 + k * .36
        q.at(.32 * math.cos(a), .32 * math.sin(a), .03, math.degrees(a)).box(skin('semi', c), -.03, .03, -.05, .05, 0, .07, r=.01)
    aircon(r.right(3.2, 2.38), .7)
    for x, y in ((-.8, 1.0), (.75, 1.2)):
        r.rod(PAPER, (x, y, 2.2), (x, y, 2.5), .002, 3)
        r.at(x, y, 2.17, 35).box(PAPER, -.10, .10, -.02, .02, -.004, .004)


@room('stairs', 'home', 4.2, .17)
def stair_hall(r):
    """a house's hall: the flight going up along the back, the front door's shoes, coats"""
    home(r, FLOOR, skin('paper/matte', '#d3cdbf'))
    b = r.back()
    stairs(b.at(-.95), 13, .90, .205, .232, skin('grain/semi', '#a07448'), skin('satin', '#d8d3c6'), True, skin('satin', '#cfc9bb'))
    # on the left the way to the rooms, with light in it
    door(r.left(2.85), .78, 1.98, WHITE_DOOR, WHITE, slit=True, window=lamp(2800, 30))
    for i, (x, z, k, w) in enumerate(((-.55, 1.75, 3, .34), (-.05, 2.05, 6, .30))):
        frame(b.at(x, 0, z), 'art', w, k, (OAK, EBONY)[i])
    # right: shoe cupboard with a mirror and a vase; left: coats, an umbrella stand
    p = r.right(1.7)
    shoe_cupboard(p, 1.15, .95, .36, skin('grain/satin', '#c4a57c'))
    p.box(OAK, -.24, .24, -.03, 0, 1.12, 1.92)
    p.panel(MIRROR, -.21, .21, 1.15, 1.89, -.032)
    flowers(p, .38, -.18, .95, .08, .30, '#e6ddd0', 9, .028)
    p = r.left(1.25, 1.62)
    hooks(p, .95, 5)
    r.box(skin('tile30/semi', '#7d746a'), -1.7, 1.7, -.4, .95, 0, .004)
    r.box(skin('grain/semi', '#a07448'), -1.7, 1.7, .95, 1.02, 0, .03)
    shoes(r.at(-.75, .68), 5, .27)
    shoes(r.at(.85, .42, 0, 12), 2, .26)
    q = r.at(1.42, .55)
    q.cyl(skin('gloss', '#54707c'), 0, 0, 0, .48, .11, .13, seg=18)
    for k in range(4):
        a = k * 1.7
        q.rod(skin('cloth', ('#262528', '#33537a', '#c9ccce', '#8a2f26')[k]), (.04 * math.cos(a), .04 * math.sin(a), .1),
              (.09 * math.cos(a), .09 * math.sin(a), .88), .022, 7)
    r.at(.05, 1.35).pic('rug', 0, 0, w=.9, h=.55, y=.004, k=4, flat=True, thick=.01)
    downlight(r.at(0, .7, r.h), 190, 2800, 110, .05)
    downlight(r.at(0, 2.2, r.h), 190, 2800, 110, .05)
    pendant(r.at(-1.05, 3.6, r.h), .42, .13, .2, t=2800, nits=6500, kind='globe')
    r.bulb(-.6, 3.0, 2.2, 14, 2800, .1)
    plant(r.at(.72, 2.98), .75, 'bush', .12)
    switch(r.left(2.2, 1.15))
    boxes(r, [(1.15, 2.75, 0, .42, .34, .32, 8), (1.18, 2.78, .32, .34, .28, .2, -9)])


@room('empty', 'home', 4.2, .17)
def empty(r):
    """moved in today: boxes, a bare bulb, no curtains"""
    home(r, LIGHT_FLOOR, skin('paper/matte', '#d8d4c9'))
    pendant(r.at(.05, 1.9, r.h), .30, .1, .1, t=2700, nits=9000, cd=130, kind='bare')
    b = r.back()
    door(b.at(-.95), .76, 1.98, WHITE_DOOR, WHITE)
    b.box(WHITE, .10, 1.62, -.045, 0, 0, 2.10)           # an open closet
    b.box(skin('paper/matte', '#a59f90'), .16, 1.56, -.05, 0, .0, 2.04)
    b.box(shade(OAK, .9), .16, 1.56, -.06, 0, .98, 1.02)
    b.rod(STEEL, (.16, -.09, 1.75), (1.56, -.09, 1.75), .014, 8)
    for x in (.35, .42, .55):
        b.tube(BLACK, [(x - .01, -.09, 1.76), (x, -.09, 1.70), (x + .01, -.09, 1.66)], .004, 4)
    boxes(r, [(.95, 3.45, 0, .52, .42, .38, 4), (.97, 3.45, .38, .46, .38, .34, -6), (.42, 3.55, 0, .44, .36, .34, -3), (1.32, 2.85, 0, .42, .36, .42, 12),
              (-1.25, 2.55, 0, .50, .40, .36, 10), (-1.28, 2.55, .36, .40, .34, .28, -7), (-1.15, 1.75, 0, .42, .36, .30, -16)])
    q = r.at(.42, 3.55, .34, 5)                          # one is open, paper sticking out
    q.at(0, .18, 0, 0, -40).box(CARD, -.22, .22, 0, .16, 0, .006)
    q.at(0, -.18, 0, 0, 40).box(CARD, -.22, .22, -.16, 0, 0, .006)
    for _ in range(6):
        q.at(r.rng.uniform(-.12, .12), r.rng.uniform(-.1, .1), .02, r.rng.uniform(0, 90), r.rng.uniform(-40, 40)).box(PAPER, -.06, .06, -.05, .05, 0, .05)
    futon = r.at(-.95, 3.35)
    for k, c in enumerate(('#8fa6b4', '#dcd8ce', '#c9a8a0')):
        futon.box(skin('cloth', c), -.40, .40, -.30, .30, .02 + k * .12, .14 + k * .12, r=.05)
    cushion(futon.at(0, 0, .44, 10, 82), .5, '#dcd8ce', .12)
    r.at(.05, 1.15, 0, 25).box(skin('semi', '#c9702e'), -.10, .10, -.06, .06, 0, .10, r=.01)       # tape, a tool box, a phone
    r.at(.45, 1.35, 0, -20).block(RED, 0, 0, 0, .34, .16, .16, r=.01)
    q = r.at(1.2, 1.35, 0, -25)                          # a step ladder
    for s in (-1, 1):
        q.rod(ALU, (s * .22, -.28, 0), (s * .16, 0, 1.05), .014, 6)
        q.rod(ALU, (s * .22, .30, 0), (s * .16, 0, 1.05), .014, 6)
    for k in range(4):
        z = .22 + k * .27
        y = -.28 + .28 * z / 1.05
        q.box(ALU, -.21 + .05 * z, .21 - .05 * z, y - .04, y + .04, z, z + .02)
    aircon(r.right(3.35, 2.38), .75)
    socket(r.right(2.2, .22))
    socket(r.left(2.9, .22))
    switch(b.at(-.42, 0, 1.15))
    window(r.right(1.7), 1.1, 1.05, .95, 2)
    curtain_rail(r.right(1.7), 1.3, 2.12, ALU)
    r.at(-.2, .8).box(skin('matte', '#cfc9b8'), -.5, .4, -.02, .3, 0, .004)


@room('tv', 'home', 4.0, .11)
def tv_only(r):
    """dark but for the television"""
    home(r, FLOOR, skin('paper/matte', '#cfcbc2'))
    b = r.back()
    tv_board(b.at(-.05), 1.7, .44, .40, WALNUT)
    tv(b.at(-.05, -.14, .44), 1.36, 0, 330, lights=True)
    speaker_box(b.at(-.95, 0, .44))
    speaker_box(b.at(.88, 0, .44))
    ladder_shelf(b.at(1.32), .55, 1.75, 5, BLACK, OAK)
    plant(b.at(-1.35, -.35), 1.25, 'bush', .15)
    frame(b.at(-.05, 0, 1.80), 'art', .5, 6, EBONY)
    led_ = b.at(.62, -.30, .52)
    led_.box(led('#40a0ff', 30), 0, .02, -.002, 0, 0, .006)
    sofa(r.at(-.15, 1.15, 0, 180), 1.85, .82, '#54606a', .38, .66)
    r.box(BLACK, -1.02, .72, .80, 1.50, 0, .14)            # closed below: the lit floor beyond would shine through
    low_table(r.at(-.05, 2.35), 1.0, .5, .34, WALNUT)
    t = r.at(-.05, 2.35, .34)
    glass(t, -.2, .05, 0)
    s = Stock(t)
    s.put('bag', s.cell('bag'), .05, .02, 0, .18, .09, .22, 10, finish='semi')
    s.put('can', s.cell('can'), .26, -.06, 0, .064, .064, .12, finish='semi')
    s.out()
    p = r.left(2.6)
    bookcase(p, 1.3, .28, 1.1, 3, OAK, 'mixed')
    frame(p.at(.1, 0, 1.6), 'art', .6, 5, EBONY)
    p = r.right(1.9)
    window(p, 1.5, 1.2, .9, 2)
    curtain(p, -.95, .9, .08, 2.2, '#6d6a66', 14)
    curtain_rail(p, 2.0, 2.24, WALNUT)
    aircon(r.right(3.35, 2.38), .75)
    ceiling_off = r.at(0, 1.9, r.h)
    ceiling_off.turn(skin('semi', '#dcd9d0'), 0, 0, 0, [(0, -.10), (.15, -.097), (.23, -.08), (.27, -.0)], 28)


@room('lamp', 'home', 4.0, .10)
def lamp_only(r):
    """one small lamp, somebody reading late"""
    home(r, DARK_FLOOR, skin('paper/matte', '#cfc4b0'))
    b = r.back()
    q = b.at(-1.0)
    cabinet(q, .8, .40, .62, WALNUT, 0, 2)
    table_lamp(q.at(.02, -.22, .62), .52, .17, 2600, 380, 95)
    piles(q, .16, .34, -.34, -.1, .62, .13, .19, (2, 5))
    mug(q, -.24, -.22, .62, '#33424a')
    frame(b.at(-1.0, 0, 1.72), 'art', .46, 8, BRASS)
    p = r.at(-.10, 3.52, 0, -14)
    sofa(p, .86, .80, '#8a5a3a', .40, .95, .14, 1, leather=True)
    p.at(.05, -.42, .46, 0, 0).box(skin('cloth', '#c9b48a'), -.30, .34, -.22, .22, 0, .045, r=.02)
    stool(r.at(-.22, 2.45), .38, .24, skin('skin', '#8a5a3a'), WALNUT, 'legs')
    bookcase(b.at(1.08), 1.05, .30, 1.95, 6, WALNUT, 'mixed')
    rug(r.at(-.2, 2.4), 1.8, 1.5, 0)
    w = r.left(1.7)
    window(w, 1.4, 1.2, .85, 2)
    curtain(w, -.95, -.38, .06, 2.18, '#7a4a3a', 5)
    curtain(w, .42, .95, .06, 2.18, '#7a4a3a', 5)
    curtain_rail(w, 2.0, 2.20, WALNUT)
    p = r.right(1.9)
    cabinet(p, 1.3, .40, .80, WALNUT, 3)
    trinkets(p, -.6, .6, -.2, .80, .32)
    frame(p.at(0, 0, 1.55), 'art', .75, 4, EBONY)
    plant(r.at(1.32, .75), 1.3, 'broad', .16)
    ceiling_off = r.at(0, 1.9, r.h)
    ceiling_off.cyl(BLACK, 0, 0, -.03, 0, .05, seg=14)
    ceiling_off.turn(skin('semi', '#cfc6b4'), 0, 0, -.38, [(.2, 0), (.19, .02), (.05, .13), (0, .14)], 24)
    ceiling_off.rod(BLACK, (0, 0, -.25), (0, 0, 0), .004, 4)


@room('laundry', 'home', 3.6, .22)
def laundry_room(r):
    """wash-basin, washing machine, washing hung up to dry indoors"""
    r.shell(skin('tile30/semi', '#a9a49a'), skin('paper/satin', '#d8d5cb'), CEILING)
    skirting(r, .06)
    b = r.back()
    p = b.at(-.85)                                      # basin with its mirror cupboard
    cabinet(p, .90, .50, .74, WHITE, 2)
    p.box(skin('gloss', '#dcdad2'), -.45, .45, -.54, 0, .74, .80, r=.01)
    p.box(skin('gloss', '#b9b7af'), -.28, .28, -.44, -.12, .795, .803)
    p.tube(CHROME, [(0, -.09, .80), (0, -.09, .95), (0, -.20, .97)], .013, 8)
    p.box(WHITE, -.45, .45, -.13, 0, 1.0, 1.92)
    q = p.at(-.28, -.15, 0, -8)                         # its door ajar: shut, the mirror shows only the dark street
    q.box(WHITE, 0, .56, .002, .018, 1.03, 1.81)
    q.panel(MIRROR, .005, .555, 1.04, 1.80)
    p.panel(lamp(3500, 2600), -.40, .40, 1.83, 1.89, -.135)
    s = Stock(p)
    for z in (1.02, 1.28, 1.54):
        s.shelf(.29, .44, -.12, z, .24, ['pump', 'jar'], 1, 1, .1)
        s.shelf(-.44, -.29, -.12, z, .24, ['jar', 'pump'], 1, 1, .1)
    s.put('pump', s.cell('pump'), .30, -.2, .80, .07, .07, .18, finish='satin')
    s.out()
    towel(b.at(-.20, -.06, 1.35), .30, .62, '#8fa6b4')
    b.rod(CHROME, (-.36, -.06, 1.35), (-.04, -.06, 1.35), .008, 6)
    m = b.at(.42)
    washer(m, .62, 1.02, .60)
    m.box(ALU, -.36, -.34, -.42, -.02, 0, 1.95)
    m.box(ALU, .34, .36, -.42, -.02, 0, 1.95)
    s = Stock(m)
    for z in (1.42, 1.80):
        m.box(WHITE, -.35, .35, -.40, -.02, z - .02, z)
        s.shelf(-.33, .0, -.38, z, .33, ['pump', 'pouch'], 2, 1, .3)
    s.out()
    basket(m.at(.17, -.2, 1.42), .30, .32, .22)
    folded(m, .17, -.2, 1.80, 5, .28, .30, ('#d8d4ca', '#8fa6b4', '#c9a8a0'), same=False)
    door(b.at(1.28), .70, 1.98, skin('frost', '#cfd6d4'), WHITE)
    # washing across the room, a basket, scales, a mat
    pole = r.at(.1, 1.75, 2.12)
    laundry(pole, 2.7, long=(.5, .72))
    for x in (-1.25, 1.25):
        pole.rod(STEEL, (x, 0, 0), (x, 0, .38), .008, 6)
    p = r.right(1.9)
    drying(r.at(1.05, 2.35, 0, 78), 1.0, 1.05)
    poster(p, -.5, 1.5, .4, 4)
    p = r.left(1.7)
    ladder_shelf(p, .8, 1.6, 4, skin('satin', '#c9ccce'), WHITE, 'things')
    tub = r.at(-.55, 1.35, 0, 15)                         # a plastic basket of dry things
    for z in np.arange(.02, .34, .045):
        tub.box(skin('satin', '#c3ccd0'), -.27, .27, -.20, .20, z, z + .026, r=.01)
    tub.box(skin('satin', '#d5dcde'), -.30, .30, -.23, .23, .33, .355, r=.012)
    tub.box(skin('satin', '#7f8a90'), -.255, .255, -.185, .185, .01, .33)
    for k in range(5):
        q = r.at(-.55 + r.rng.uniform(-.12, .12), 1.35 + r.rng.uniform(-.08, .08), .30 + k * .03, r.rng.uniform(0, 90))
        q.block(skin('cloth', r.rng.choice(WEAR)), 0, 0, 0, .28, .24, .07, r=.03)
    r.at(-.80, 2.45).pic('rug', 0, 0, w=.75, h=.5, y=.004, k=2, flat=True, thick=.012)
    r.at(.05, 2.75).block(WHITE, 0, 0, 0, .30, .28, .04, r=.01)
    ceiling_lamp(r.at(-.2, 2.55, r.h), .15, 3300, 2600, .08)
    lamp_light(r, 2.4, 120, 3300, .12)
    vent(r.at(.8, 2.7, r.h), .25)


@room('study', 'home', 3.8, .16)
def study(r):
    """a desk in the light of its lamp and two screens, records and a guitar"""
    home(r, DARK_FLOOR, skin('paper/matte', '#cfcabd'), back=skin('paper/matte', '#5a6468'))
    b = r.back()
    d = b.at(-.35)
    d.box(skin('grain/semi', '#8a6440'), -.95, .95, -.70, 0, .70, .735)
    for x in (-.88, .88):
        d.box(BLACK, x - .02, x + .02, -.66, -.03, 0, .70)
    monitor(d.at(-.33, -.2, .735, 10), .60, 1, 130)
    monitor(d.at(.33, -.2, .735, -10), .60, 7, 130)
    keyboard(d.at(0, -.48, .735))
    desk_lamp(d.at(-.78, -.22, .735), 2900, 150)
    desk_things(d, .60, .90, -.35, .735)
    mug(d, .52, -.46, .735)
    speaker_box(d.at(.80, -.05, .735))
    office_chair(r.at(-.22, 2.65, 0, 180 + 24), '#262528', True)
    for z in (1.50, 1.88):
        wall_shelf(d.at(0, 0, z), 1.75, .24, skin('grain/satin', '#8a6440'))
        books(d, -.85, .25, -.22, z, .33)
        trinkets(d, .30, .85, -.12, z, .26)
    d.quad(lamp(2900, 900), (-.8, -.20, 1.465), (.8, -.20, 1.465), (.8, -.225, 1.465), (-.8, -.225, 1.465))
    door(b.at(1.25), .74, 1.98, WHITE_DOOR, WHITE)
    # right: records and an amplifier, a guitar on its stand; left: a daybed, posters
    p = r.right(1.75)
    bookcase(p, 1.35, .36, .78, 2, WALNUT, 'books')
    p.block(BLACK, -.3, -.18, .78, .44, .32, .12, r=.006)
    p.block(DARK, .3, -.18, .78, .44, .34, .09, r=.006)
    p.cyl(BLACK, .27, -.18, .87, .885, .15, seg=24)
    for x in (-.45, -.38):
        p.box(led('#ffb050', 60), x, x + .02, -.345, -.3, .83, .85)
    for x, k in ((-.42, 7), (.12, 13), (.62, 11)):
        poster(p, x, 1.65, .58, k)
    g = r.at(1.38, .72, 0, -60, -10)
    g.ball(skin('gloss', '#a8622c'), 0, 0, .32, .19, .045, .20, seg=16)
    g.ball(skin('gloss', '#a8622c'), 0, 0, .58, .14, .045, .15, seg=16)
    g.at(0, -.047, .42, 0, 90).cyl(BLACK, 0, 0, 0, .003, .05, seg=14)
    g.box(EBONY, -.025, .025, -.055, -.03, .50, 1.05)
    g.box(EBONY, -.035, .035, -.05, -.03, 1.05, 1.18)
    p = r.left(1.9)
    sofa(p, 1.7, .78, '#3f5468', .36, .72)
    cushion(r.at(-1.30, 1.35, .55, 80, -16), .4, '#b8794a')
    frame(p.at(-.35, 0, 1.55), 'poster', .46, 0, BLACK)
    frame(p.at(.30, 0, 1.55), 'poster', .46, 14, BLACK)
    rug(r.at(.0, 1.75), 1.5, 1.7, 0)
    downlight(r.at(-.9, 1.2, r.h), 60, 2800, 90, .045)
    downlight(r.at(.9, 1.2, r.h), 60, 2800, 90, .045)
    plant(r.at(-1.35, 3.25), 1.35, 'broad', .16)
    aircon(r.right(3.2, 2.38), .7)


@room('dining-old', 'home', 4.0, .21)
def dining_old(r):
    """an older flat: a low table with its quilt, papered cupboard doors, the television in the corner"""
    r.shell(skin('rush/satin', '#a39d70'), skin('plaster/matte', '#c4b896'), skin('boards/matte', '#b59a70'), turned=True)
    mats(r, None, 0.0, '#a39d70', '#4a4a3a')
    ring = r.at(0, 1.85, r.h)                             # the round tube lamp with its cord
    ring.rod(BLACK, (0, 0, -.42), (0, 0, 0), .004, 4)
    ring.cyl(skin('satin', '#d8d4ca'), 0, 0, -.44, -.41, .24, .20, seg=26)
    for q, rad in ((3600, .19), (3600, .135)):
        ring.tube(lamp(3700, q), [(rad * math.cos(a), rad * math.sin(a), -.47) for a in np.linspace(0, 6.283, 33)], .014, 7)
    ring.rod(DARK, (.1, 0, -.86), (.1, 0, -.45), .003, 4)
    ring.ball(DARK, .1, 0, -.87, .010, .010, .016, seg=8)
    lamp_light(r, 1.85, 190, 3700, .50)
    b = r.back()
    fusuma(b.at(.72), 1.72, 1.82, 2, '#c9bfa0')
    b.box(skin('grain/satin', '#7a5a3a'), -1.7, 1.7, -.05, 0, 1.87, 1.95)
    p = b.at(-.92)                                       # the dresser
    cabinet(p, 1.15, .42, .80, skin('grain/satin', '#8a6038'), 0, 3, BLACK)
    p.box(skin('grain/satin', '#8a6038'), -.575, .575, -.34, 0, .80, 1.72)
    p.panel(skin('gloss', '#4a4438'), -.54, .54, .86, 1.66, -.342)
    s = Stock(p)
    for z in (.88, 1.15, 1.42):
        p.box(OAK, -.54, .54, -.36, -.342, z - .01, z)
        for k in range(6):
            bowls(p, -.44 + k * .175, -.40, z, r.rng.randint(1, 3), .055, r.rng.choice(CHINA))
    s.out()
    p.box(skin('grain/satin', '#8a6038'), -.02, .02, -.36, -.34, .82, 1.70)
    boxes(p.at(0, 0, 1.72), [(-.25, -.17, 0, .44, .28, .22, 3), (.25, -.17, 0, .40, .28, .26, -4)])
    # left: the small television on a chest, a calendar; right: kitchen things on a sideboard, a fan
    q = r.left(2.55)
    cabinet(q, .95, .42, .62, skin('grain/satin', '#7a5230'), 0, 2, BLACK)
    tv(q.at(.05, -.18, .62), .74, 3, 150)
    q.pic('calendar', -.72, 1.45, w=.38, k=1)
    clock(q.at(.25, 0, 1.65), .15, 1)
    q = r.right(2.3)
    cabinet(q, 1.2, .40, .85, WHITE, 3)
    microwave(q.at(-.3, 0, .85))
    rice_cooker(q.at(.12, 0, .85))
    s = Stock(q)
    s.shelf(.30, .58, -.36, .85, .3, ['bottle', 'jar', 'carton'], 2, 1, .3)
    s.out()
    notices(q, -.5, .5, 1.35, 1.80, 8, ('calendar', 'memo', 'kids', 'table'))
    fan = r.at(1.25, 1.05, 0, -35)
    fan.cyl(WHITE, 0, 0, 0, .04, .17, seg=20)
    fan.rod(WHITE, (0, 0, .04), (0, 0, .62), .018, 8)
    for rad in (.17, .11, .05):
        fan.tube(ALU, [(rad * math.cos(a), -.06, .76 + rad * math.sin(a)) for a in np.linspace(0, 6.283, 25)], .004, 4)
    for k in range(3):
        a = k * 2.094
        fan.ball(skin('gloss', '#6f9fb8'), .075 * math.cos(a), -.03, .76 + .075 * math.sin(a), .07, .008, .055, seg=10)
    # the table and what is on it
    t = r.at(-.05, 1.8)
    kotatsu(t, .95, '#8a4438')
    bowl(t, -.12, .05, .395, .13, .07, '#c9a878', '#d9802e')
    mug(t, .28, -.18, .395, '#54707c')
    mug(t, -.30, .28, .395, '#dedbd2')
    papers(t, .22, .20, .397, 2, .30, .20)
    t.at(.05, -.32, .395, 30).block(BLACK, 0, 0, 0, .05, .18, .022, r=.006)
    for x, y in ((-.95, .1), (.1, -.92)):
        floor_cushion(t.at(x, y), '#54606a')
    zab = r.at(-1.25, .85)
    for k in range(4):
        zab.box(skin('cloth', ('#7a3a34', '#54606a')[k % 2]), -.26, .26, -.26, .26, k * .07, .07 + k * .07, r=.03)


@room('piano', 'home', 4.2, .20)
def piano_room(r):
    """a living room with an upright piano, wall lamps, the good curtains"""
    home(r, FLOOR, skin('paper/matte', '#d8d0be'))
    b = r.back()
    piano(b.at(-.45, -.02), 1.48, 1.21, .60)
    q = b.at(-.45, -.18, 1.24)
    table_lamp(q.at(-.55), .38, .12, 2700, 420, 45, '#8a4a34')
    frame_ = q.at(.05, 0, 0, 0, -10)
    frame_.box(BRASS, -.08, .08, -.008, 0, 0, .20)
    frame_.pic('art', 0, .10, w=.12, y=-.009, k=2)
    q.cyl(skin('gloss', '#c9d3d4'), .52, 0, 0, .20, .045, .055, seg=12)
    flowers(q, .52, 0, .16, .11, .26, '#e0a0a8', 13, .030)
    q.box(EBONY, .24, .32, -.05, .03, 0, .20)             # the metronome
    for s, k in ((-1, 3), (1, 7)):
        frame(b.at(-.45 + s * .42, 0, 1.88), 'art', .36, k, BRASS)
    door(b.at(1.05), .78, 1.98, WHITE_DOOR, WHITE, slit=True, window=lamp(2800, 30))
    # left: sofa and a cabinet of glasses; right: window with heavy curtains, a plant
    sofa(r.left(1.85, 0, .04), 1.6, .80, '#a88a62')
    cushion(r.at(-1.32, 1.4, .58, 78, -16), .4, '#7a4a3a')
    p = r.left(3.35)
    cabinet(p, .95, .36, 1.75, skin('grain/satin', '#7a5236'), 2)
    p.panel(skin('gloss', '#3a342c'), -.42, .42, .85, 1.68, -.372)
    for z in (.88, 1.15, 1.42):
        p.box(OAK, -.42, .42, -.39, -.37, z - .01, z)
        for k in range(6):
            p.cyl(skin('gloss', r.rng.choice(('#c9d3d4', '#b9c4c6', '#d8d0b8'))), -.35 + k * .14, -.405, z, z + .12, .02, .03, seg=8)
    p = r.right(2.0)
    window(p, 1.7, 1.35, .75, 2)
    p.box(skin('sheer', '#d8d4c8'), -.84, .84, -.06, -.058, .3, 2.1)
    curtain(p, -1.18, -.52, .04, 2.22, '#8a3f38', 6)
    curtain(p, .55, 1.18, .04, 2.22, '#8a3f38', 6)
    curtain_rail(p, 2.5, 2.24, BRASS)
    plant(r.at(1.32, 3.5), 1.45, 'palm', .16)
    rug(r.at(-.1, 1.75), 1.6, 1.7, 4)
    low_table(r.at(-.2, 1.8, 0, 90), .95, .52, .38, skin('grain/semi', '#8a6040'))
    t = r.at(-.2, 1.8, .38)
    flowers(t, 0, .12, .10, .08, .18, '#e6ddd0', 9, .026)
    t.cyl(skin('gloss', '#54707c'), 0, .12, 0, .12, .04, .05, seg=12)
    piles(t, -.12, .12, -.30, -.05, 0, .21, .24, (2, 3))
    c = r.at(0, 1.9, r.h)                                 # a lamp with five glass shades
    c.cyl(BRASS, 0, 0, -.04, 0, .07, seg=16)
    c.rod(BRASS, (0, 0, -.34), (0, 0, 0), .010, 6)
    for k in range(5):
        a = k * 1.2566 + .3
        x, y = .23 * math.cos(a), .23 * math.sin(a)
        c.tube(BRASS, [(0, 0, -.32), (x * .6, y * .6, -.40), (x, y, -.34)], .007, 6)
        c.turn(lamp(2800, 1500), x, y, -.34, [(.022, 0), (.055, -.03), (.075, -.10), (0, -.075)][::-1], 14)
    lamp_light(r, 1.9, 170, 2800, .46)
    r.bulb(0, 1.9, r.h - .22, 22, 2800, .08)
