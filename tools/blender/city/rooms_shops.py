"""
The sixteen shops of the atlas (interiors.py), 5.6 x 2.8 m at the window: Japanese, by night, nobody in them.

From across a street the pane shows mostly the back wall and what stands before it (the picture's middle half), from the
kerb the floor and the side walls: so the middle is the richest part, the sides are furnished from the window on, and only
low things stand in the first metre (the shader paints everything onto the box).
"""
import math

import numpy as np

from room_kit import glow, lamp, led, lit, room, screen, skin
from room_parts import *        # noqa: F401,F403


@room('konbini', 'shop', 5.8, .38)
def konbini(r):
    """a convenience store: long lamps, shelves end-on, the wall of cold drinks at the back, the till on the right"""
    r.shell(skin('tile60/gloss', '#dcdbd5'), skin('paper/satin', '#e2e2dd'), skin('grid/matte', '#dcdcd8'))
    skirting(r, .10, GREY)
    for x in (-2.05, -.68, .68, 2.05):
        light_row(r.at(x, -.1, r.h), 5.7, 4, w=.11, nits=9500, t=5000)
    fridges(r.back(-.62), 6, .70, 2.02, nits=420)
    door(r.back(2.12), .78, 2.0, skin('satin', '#c9ccca'), GREY, pane=True, window=skin('gloss', '#20262a'))
    r.back(2.12).pic('sign', 0, 2.25, w=.5, k=11, thick=.01)
    snacks = [['carton', 'pack'], ['chips', 'carton'], ['chips'], ['sweets', 'carton'], ['sweets', 'medicine']]
    island(r.at(-1.02, 2.15), 2.2, 1.36, snacks, 5, head=7)
    island(r.at(.55, 2.15), 2.2, 1.36, [['cup'], ['cup'], ['pack', 'cup'], ['jar', 'pump'], ['pouch', 'pump']], 5, head=1)
    # left wall: magazines by the window, then rice balls, sandwiches and boxed meals
    magazines(r.left(1.12), 1.9, 4, 1.32, .46)
    r.left(1.12).pic('sign', 0, 1.62, w=.9, k=0, thick=.02)
    chiller(r.left(3.6), 3.0, 1.95)
    r.at(-2.42, 2.095).pic('poster', 0, 1.32, h=.95, k=15)
    for y, k in ((.5, 10), (1.1, 2), (1.7, 1)):
        poster(r.left(y), 0, 2.32, .66, k)
    # right: the counter with two tills, hot snacks, cigarettes behind it
    c = r.right(2.75)
    q = c.at(0, -.95)
    counter(q, 3.1, .62, .92, skin('satin', '#d9dcdc'), skin('semi', '#c7c5bd'))
    for x, k in ((-1.0, 1), (-.25, 15), (.5, 10), (1.2, 6)):
        q.pic('poster', x, .47, h=.62, y=-.605, k=k)
    r.at(1.54, 1.18).pic('poster', 0, .48, h=.7, k=6)
    till(q.at(-.55, -.02, .92))
    till(q.at(.85, -.02, .92))
    hot = q.at(.15, -.08, .92)                       # the lit case of fried things
    hot.box(DARK, -.27, .27, -.40, 0, 0, .06)
    hot.box(DARK, -.27, .27, -.40, 0, .50, .56)
    hot.panel(lamp(2900, 1600), -.24, .24, .44, .49, -.36)
    for z in (.10, .28):
        hot.box(STEEL, -.25, .25, -.36, -.03, z, z + .01)
        for i in range(9):
            hot.ball(skin('semi', r.rng.choice(('#a8621f', '#c08038', '#8c4a18'))), -.21 + i * .052, -.2 + r.rng.uniform(-.08, .08), z + .035, .024,
                     .04, .02, seg=8)
    hot.panel(GLASS, -.27, .27, .06, .50, -.40)
    s = Stock(c)
    c.box(skin('satin', '#cfd2d2'), -1.6, 1.6, -.30, 0, .0, .95)
    for i in range(7):
        z = 1.0 + i * .155
        c.box(WHITE, -1.55, .25, -.12, 0, z - .012, z)
        s.shelf(-1.54, .24, -.11, z, .14, ['medicine'], 1, 1.0, .1)
    s.out()
    c.pic('menu', .92, 1.75, w=1.1, k=1, by=lit(5000, 130), thick=.04)
    c.pic('menu', .92, 1.32, w=1.1, k=2, by=lit(5000, 130), thick=.04)
    c.pic('band', 0, 2.26, w=3.2, k=7, by=lit(5000, 130), thick=.05)
    for x in (1.02, 1.42):                           # coffee machines, cups beside them
        q = c.at(x, -.02, .95)
        q.box(skin('semi', '#3a3532'), -.15, .15, -.36, 0, 0, .56, r=.012)
        q.box(skin('semi', '#8a2f26'), -.14, .14, -.365, -.3, .36, .53, r=.01)
        q.pic('register', 0, .44, w=.18, y=-.366, by=screen(170))
        q.box(BLACK, -.09, .09, -.368, -.3, .06, .30)
        q.cyl(WHITE, 0, -.33, .07, .17, .035, .042, seg=10)
    for i in range(3):
        c.cyl(WHITE, 1.22, -.12 - i * .09, .95, 1.10 + i * .06, .04, .044, seg=10)
    # by the window: bins, baskets, drinks by the box
    packs(r.at(-1.02, 1.80), 2, 1, 2, .38, .26, .16, k=3, missing=0)
    for k, col in enumerate(('#c9ccca', '#4a7ab0', '#c9b03a')):
        q = r.right(.35 + k * .36)
        q.box(skin('satin', '#d0d2d0'), -.17, .17, -.36, 0, 0, .82, r=.008)
        q.box(skin('satin', col), -.15, .15, -.365, -.3, .56, .78)
        q.box(BLACK, -.10, .10, -.367, -.3, .66, .74)
    for y, k in ((.45, 5), (.95, 17)):
        poster(r.right(y), 0, 1.45, .66, k)
    for k in range(6):
        r.at(1.72, .95, .05 + k * .045, 8).box(skin('semi', '#2f7d5a'), -.22, .22, -.15, .15, 0, .035, r=.01)
    # overhead
    for x, y, k in ((-1.4, 2.9, 15), (.1, 3.2, 1), (1.3, 3.9, 2)):
        hanging_sign(r.at(x, y, r.h), .8, 'sign', k)
    for x, k in ((-.70, 1), (.78, 3)):
        hanging_sign(r.at(x, 3.2, r.h), .32, 'pop', k, .16)
    cassette(r.at(0, 2.35, r.h))
    camera_dome(r.at(1.35, 1.2, r.h))
    smoke(r.at(-1.36, 3.7, r.h))
    speaker(r.at(1.36, 4.4, r.h))
    exit_lamp(r.back(2.12, 2.52, .02), .30)
    r.pic('mark', 1.35, .5, w=1.2, h=.7, y=.002, k=2, flat=True)


@room('drugstore', 'shop', 5.6, .40)
def drugstore(r):
    """packed to the ceiling, white light, yellow prices everywhere"""
    r.shell(skin('vinyl/gloss', '#d9d7d0'), skin('paper/satin', '#e4e3df'), skin('grid/matte', '#dededa'))
    for x in (-1.9, 0, 1.9):
        for y in (.65, 2.05, 3.45, 4.85):
            panel_light(r.at(x, y, r.h), .34, 1.22, 5200)
    low, mid, small = ['pouch', 'pump', 'carton'], ['pump', 'carton', 'medicine'], ['medicine', 'medicine', 'jar']
    shelves(r.back(-.75), 4.0, 2.0, [low, low, mid, small, small, small], 6, .36, top=('band', 8, 150))
    # the dispensary's counter
    q = r.back(2.05)
    q.pic('band', 0, 2.1, w=1.45, h=.24, k=2, by=lit(5000, 150), thick=.06)
    shelves(q, 1.4, 1.9, small, 7, .22, rail=False, base=.9)
    counter(q.at(0, -.75), 1.45, .5, .98, skin('satin', '#dfe3e0'), skin('semi', '#c9d3cf'))
    till(q.at(.2, -.80, .98))
    q.at(-.45, -.95, .98).pic('pop', 0, .10, w=.24, k=4)
    shelves(r.left(2.65), 5.3, 2.0, [low, mid, mid, small, mid, small], 6, .34, top=('band', 0, 150))
    shelves(r.right(2.3), 4.5, 2.0, [low, low, mid, small, small, mid], 6, .34, top=('band', 1, 150))
    island(r.at(-1.05, 2.25), 2.2, 1.30, [low, mid, small, small, small], 5, head=3)
    island(r.at(.62, 2.25), 2.2, 1.30, [low, low, mid, small, small], 5, head=0)
    # piles and bargains before the shelves' ends and along the sides: the floor by the window stays free
    packs(r.at(-1.24, 1.62), 2, 2, 4, .21, .12, .085, k=14)
    packs(r.at(-.80, 1.62), 2, 2, 3, .20, .12, .075, k=21, missing=.5)
    bargain_bin(r.at(.62, 1.55), .85, .45, .52)
    packs(r.at(-2.25, .55), 1, 3, 3, .24, .22, .20, 'pump', k=1)
    bargain_bin(r.at(2.12, .75, 0, 90), .8, .42, .56, ('chips', 'sweets'))
    for x, y, z, k in ((-1.05, 1.66, .36, 0), (.62, 1.62, .55, 3)):
        r.at(x, y, z).pic('pop', 0, .20, w=.32, k=k, thick=.005)
    for x, y, k in ((-1.9, 2.9, 4), (-.2, 2.9, 5), (1.5, 2.9, 6), (-1.0, 4.1, 14), (.7, 4.1, 16)):
        hanging_sign(r.at(x, y, r.h), .75, 'sign', k)
    for i, x in enumerate((-1.26, -.86, .46, .86)):
        hanging_sign(r.at(x, 2.9, r.h), .28, 'pop', i, .18)
    cassette(r.at(.95, 2.75, r.h))
    camera_dome(r.at(-.95, 2.6, r.h))
    smoke(r.at(-.95, 4.2, r.h))


@room('ramen', 'shop', 5.0, .27)
def ramen(r):
    """a noodle counter before its open kitchen: steel, steam, stacked bowls, dishes on strips of paper"""
    r.shell(skin('tile30/semi', '#5f5048'), skin('plaster/satin', '#cfc7b4'), skin('worm/matte', '#cdc6b6'), back=skin('tile10/gloss', '#d6d5cc'))
    wood = skin('grain/satin', '#7a4a2a')
    wainscot(r, 1.0, wood, 'LR')
    b = r.back()
    # the range: three stock pots over blue flames, the boiler for the noodles, a worktop with bowls ready
    b.box(STEEL, -2.8, 1.45, -.72, 0, .12, .84)
    b.box(DARK, -2.8, 1.45, -.68, 0, 0, .12)
    for x in np.arange(-2.6, 1.4, .55):
        b.box(shade(STEEL, .8), x, x + .5, -.73, -.7, .2, .72)
        b.box(ALU, x + .1, x + .4, -.755, -.73, .66, .68)
    for x, q, h in ((-.98, .25, .62), (-.38, .25, .62), (.14, .18, .40)):
        b.cyl(BLACK, x, -.38, .84, .90, q * .9, seg=16)
        b.cyl(led('#4a80ff', 90), x, -.38, .855, .885, q * .92, seg=16)
        pot(b.at(x, -.38, .90), q, h, shade(STEEL, .85), full=skin('semi', '#b08a50'))
    b.rod(OAK, (-.98, -.38, 1.40), (-.82, -.52, 1.78), .012, 6)
    b.rod(STEEL, (-.38, -.38, 1.40), (-.55, -.50, 1.74), .010, 6)
    steam(r, -.68, r.d - .52, 1.46, .8, .6, 1.3)
    q = b.at(-1.80, -.40, .84)
    q.block(STEEL, 0, 0, 0, .66, .56, .26)
    for i in range(4):
        x = -.21 + i * .14
        q.cyl(shade(STEEL, .6), x, -.05, .24, .30, .058, seg=12)
        q.rod(STEEL, (x, -.10, .30), (x, -.34, .44), .008, 6)
        q.rod(BLACK, (x, -.24, .385), (x, -.38, .465), .013, 6)
    steam(r, -1.80, r.d - .55, 1.10, .5, .7, 1.2)
    for i in range(6):
        bowls(b, .50 + (i % 3) * .30, -.20 - (i // 3) * .26, .84, r.rng.randint(5, 13), .11, ('#dcd8ce', '#dcd8ce', '#a8322a')[i % 3])
    # the hood, a tube in it, greasy filters; order slips clipped to its edge
    b.box(STEEL, -2.35, .55, -1.0, 0, 1.96, 2.12)
    b.sheet(STEEL, [[(-2.35, -1.0, 2.12), (.55, -1.0, 2.12)], [(-2.0, -.45, 2.62), (.2, -.45, 2.62)]])
    b.box(STEEL, -2.0, .2, -.45, 0, 2.55, 2.8)
    b.quad(lamp(4000, 900), (-1.9, -.30, 1.955), (.2, -.30, 1.955), (.2, -.40, 1.955), (-1.9, -.40, 1.955))
    for i in range(13):
        x = -2.2 + i * .19 + r.rng.uniform(-.05, .05)
        if r.rng.random() < .7:
            b.at(x, -1.005, 2.05, 0, r.rng.uniform(-8, 4), r.rng.uniform(-4, 4)).box(PAPER, -.035, .035, -.002, 0, -.17, 0)
    # ladles on a rail, shelves of bowls and tins, a shelf over the worktop
    b.rod(STEEL, (-2.6, -.04, 1.78), (.5, -.04, 1.78), .010, 6)
    for i in range(13):
        x = -2.5 + i * .235
        b.rod(STEEL, (x, -.06, 1.78), (x, -.06, 1.46 + r.rng.uniform(-.05, .05)), .007, 5)
        if i % 3:
            b.ball(STEEL, x, -.07, 1.42, .052, .03, .05, seg=10)
        else:
            b.cyl(STEEL, x, -.07, 1.36, 1.44, .055, .065, seg=12)
    s = Stock(b)
    for z in (1.42, 1.80):
        wall_shelf(b.at(1.02, 0, z), 1.0, .34, STEEL, .02, STEEL)
    for i in range(4):
        bowls(b, .62 + i * .24, -.17, 1.42, r.rng.randint(4, 8), .10, r.rng.choice(('#dcd8ce', '#a8322a', '#dcd8ce')))
    for i in range(7):
        s.put(('can', 'jar')[i % 2], s.cell(('can', 'pump')[i % 2], i), .56 + i * .145, -.17, 1.80, .12, .12, r.rng.uniform(.15, .22), finish='satin')
    s.out()
    fridge_ = b.at(2.12, 0)                         # the steel cold store, boxes on it
    fridge_.box(STEEL, -.58, .58, -.78, 0, .1, 1.95)
    for x in (-.29, .29):
        for z0, z1 in ((.14, 1.0), (1.04, 1.9)):
            fridge_.box(shade(STEEL, 1.08), x - .275, x + .275, -.80, -.78, z0, z1)
        fridge_.box(BLACK, x + .20, x + .22, -.83, -.80, 1.1, 1.4)
        fridge_.box(led('#50e0ff', 60), x - .16, x - .06, -.804, -.79, 1.80, 1.84)
    notices(fridge_.at(0, -.80), -.45, .1, 1.3, 1.7, 4, ('pop', 'strip'))
    boxes(fridge_.at(0, 0, 1.95), [(-.24, -.4, 0, .52, .42, .30, 4), (.32, -.42, 0, .36, .32, .24, -6)])
    # the counter of slats, its ledge full of jars, the stools
    q = r.at(.42, 2.95)
    q.box(skin('grain/satin', '#54301e'), -2.38, 2.38, -.52, 0, .08, .94, grain=1)
    q.box(DARK, -2.38, 2.38, -.46, 0, 0, .08)
    for x in np.arange(-2.34, 2.38, .095):
        q.box(shade(wood, r.rng.uniform(.85, 1.15)), x - .034, x + .034, -.545, -.50, .10, .90, grain=1)
    q.box(skin('grain/semi', '#b98a55'), -2.42, 2.42, -.60, .02, .94, .985, r=.008)
    q.box(skin('grain/satin', '#8a5a34'), -2.38, 2.38, .0, .22, 0, 1.12)
    q.box(skin('grain/semi', '#b98a55'), -2.4, 2.4, -.02, .25, 1.12, 1.155)
    for i in range(6):
        stool(r.at(-1.45 + i * .73 + r.rng.uniform(-.05, .05), 2.02 + r.rng.uniform(-.06, .06)), .64, .165, RED)
    for x in (-1.7, -.72, .28, 1.28, 2.15):
        table_kit(q, x, .10, 1.155)
        for k in range(r.rng.randint(1, 3)):
            c = r.rng.choice(('#8c231f', '#262528', '#d8d4ca', '#54707c'))
            q.cyl(skin('semi', c), x + .22 + k * .10, .11, 1.155, 1.155 + r.rng.uniform(.07, .12), .042, seg=12)
    for x in (-1.25, .78):                          # water jugs, a tower of glasses
        q.cyl(skin('gloss', '#9fb0b4'), x, .10, 1.155, 1.39, .062, .055, seg=14)
        q.tube(skin('gloss', '#9fb0b4'), [(x + .06, .10, 1.36), (x + .11, .10, 1.33), (x + .06, .10, 1.21)], .008, 5)
    for i in range(12):
        q.cyl(skin('gloss', '#b8c4c6'), -2.25 + (i % 6) * .068, .07 + (i // 6) * .07, 1.155, 1.26, .028, .032, seg=8)
    for x in (-1.10, .38):
        bowl(q, x, -.32, .985, .115, .085, '#a8322a', '#b8742e')
        q.cyl(skin('semi', '#e6dfc8'), x + .03, -.33, 1.056, 1.064, .028, seg=10)
        q.box(skin('satin', '#1f3a26'), x - .06, x - .01, -.36, -.35, 1.04, 1.10)
        steam(r, .42 + x, 2.95 - .34, 1.08, .22, .30, .5)
        q.rod(BEECH, (x + .16, -.40, .992), (x + .18, -.18, .992), .005, 4)
    # a beam over it with the dishes on strips of paper
    q.box(wood, -2.4, 2.4, .0, .12, 2.12, 2.44)
    for i in range(31):
        q.at(-2.27 + i * .151, 0, 2.28, 0, 0, r.rng.uniform(-1.5, 1.5)).pic('strip', 0, 0, h=.28, y=-.006, k=i)
    for i in range(5):
        pendant(r.at(-1.4 + i * .95, 2.55, r.h), .72, .13, .14, skin('semi', '#7a1f1c'), 2900, 5200, 330)
    # the curtain in the way to the kitchen
    p = r.at(-2.38, 3.0)
    p.rod(BEECH, (-.42, 0, 2.02), (.42, 0, 2.02), .013, 6)
    p.pic('noren', 0, 1.80, w=.78, k=0)
    # the room before the counter: ticket machine, papers, a table for four, the television
    t = r.left(.85)
    t.box(skin('semi', '#8a2a24'), -.33, .33, -.42, 0, 0, 1.62, r=.01)
    t.pic('ticket', 0, 1.12, h=.78, y=-.42, k=0, by=lit(4500, 60))
    t.box(BLACK, -.22, .22, -.43, -.4, .32, .5)
    notices(r.left(2.1), -.55, .75, 1.35, 2.25, 13, ('poster', 'pop', 'strip'), range(18))
    p = r.right(1.15)
    table(p.at(0, -.42), 1.1, .62, .72, skin('grain/semi', '#b07a48'), BLACK, 'post')
    table_kit(p, .3, -.2, .72)
    for x in (-.78, .78):
        stool(p.at(x, -.42), .44, .16, RED)
    poster(p, -.35, 1.6, .7, 1)
    poster(p, .25, 1.6, .7, 6)
    for i in range(12):
        r.right(2.45 + (i % 6) * .19, 1.95 - (i // 6) * .30).at(0, 0, 0, 0, 0, r.rng.uniform(-3, 3)).pic('art', 0, 0, w=.17, h=.2)
    tv(r.right(2.1, 2.02).at(0, -.12, 0, 0, 6), .7, 3, 90, foot=False)
    aircon(r.right(3.52, 2.62))
    line_light(r.at(.2, 3.75, r.h), 3.2, .16, 1500, 4000, along=False)
    for x in (-1.7, .0, 1.7):
        for y in (.55, 1.65):
            downlight(r.at(x, y, r.h), 420, 3000, 110)
    vent(r.at(.9, 1.2, r.h), .36)
    smoke(r.at(-.8, 1.2, r.h))
    r.pic('mark', -1.0, .6, w=1.3, h=.75, y=.002, k=2, flat=True)


@room('izakaya', 'shop', 5.6, .22)
def izakaya(r):
    """a pub: dark wood, red lanterns, strips of paper with dishes, sake bottles over the bar"""
    dark, mid = skin('boards/satin', '#4a3424'), skin('grain/satin', '#5f3f27')
    r.shell(skin('boards/semi', '#5a4230'), skin('plaster/matte', '#cbb58c'), skin('boards/matte', '#3b2a1e'), turned=True)
    wainscot(r, .85, mid, 'LR')
    for y in (.5, 1.75, 3.0, 4.25):
        r.box(dark, -2.8, 2.8, y - .07, y + .07, 2.60, 2.8)
    for x in (-2.74, 2.74):
        for y in (.5, 1.75, 3.0, 4.25):
            r.block(dark, x, y, 0, .12, .12, 2.8)
    # the bar: shelves of bottles with a warm strip under each
    b = r.back()
    b.box(mid, -2.8, 2.8, -.03, 0, 0, 2.8, grain=1)
    for i, z in enumerate((1.22, 1.68, 2.14)):
        b.box(skin('grain/satin', '#8a5c34'), -2.1, 2.1, -.26, 0, z - .03, z)
        bottles(b, -2.05, 2.05, -.13, z, (.33, .40), .052)
        b.quad(lamp(2700, 2600), (-2.05, -.20, z - .034), (2.05, -.20, z - .034), (2.05, -.235, z - .034), (-2.05, -.235, z - .034))
    for x in (-2.12, -.7, .7, 2.12):
        b.box(dark, x - .025, x + .025, -.27, 0, 1.0, 2.5)
    b.box(skin('grain/satin', '#8a5c34'), -2.1, 2.1, -.45, 0, .82, .86)
    for i in range(9):
        bowls(b, -1.9 + i * .44, -.25, .86, r.rng.randint(3, 8), .08, r.rng.choice(CHINA))
    p = r.back(2.45)
    p.rod(BEECH, (-.36, -.10, 2.02), (.36, -.10, 2.02), .013, 6)
    p.pic('noren', 0, 1.78, w=.68, k=1, y=-.10)
    p.box(skin('matte', '#1a120c'), -.33, .33, -.035, 0, 0, 1.95)
    c = r.at(-.15, 4.55)
    c.box(mid, -2.2, 2.2, -.40, 0, 0, .98, grain=1)
    lattice(c.at(0, -.40), -2.2, 2.2, .08, .92, skin('grain/satin', '#7a5230'), .11, .035, .02)
    c.box(skin('grain/semi', '#b98a55'), -2.28, 2.28, -.50, .06, .98, 1.04, r=.01)
    for x in (-1.7, -.5, .7, 1.8):
        table_kit(c, x, -.10, 1.04)
    for x, k in ((-1.2, 1), (.1, 0), (1.2, 1)):
        plate(c, x, -.28, 1.04, .09, r.rng.choice(CHINA))
        if k:
            glass(c, x + .18, -.25, 1.04)
    c.box(GLASS, .25, 1.45, -.12, .05, 1.06, 1.30)
    for i in range(5):
        stool(r.at(-1.7 + i * .80, 3.80 + r.rng.uniform(-.06, .06)), .68, .16, skin('cloth', '#7a2a22'), mid, 'legs')
    # tables along both walls, benches with cushions, screens between them
    for side in (-1, 1):
        for y in (1.12, 2.38):
            t = r.at(side * 2.02, y)
            table(t, 1.25, .62, .70, skin('grain/semi', '#a87a48'), mid)
            table_kit(t, side * .45, .0, .70)
            for _ in range(4):
                plate(t, r.rng.uniform(-.4, .4), r.rng.uniform(-.2, .2), .70, r.rng.uniform(.06, .10), r.rng.choice(CHINA))
            for _ in range(3):
                glass(t, r.rng.uniform(-.5, .5), r.rng.uniform(-.22, .22), .70)
            bottle(t, -side * .3, .1, .70, .26, .032, '#3a2412', '#d8d2c0')
            for s in (-1, 1):
                q = r.at(side * 2.05, y + s * .46)
                q.box(mid, -.62, .62, -.15, .15, .34, .40)
                for x in (-.55, .55):
                    q.box(mid, x - .03, x + .03, -.13, .13, 0, .34)
                for x in (-.3, .3):
                    q.box(skin('cloth', r.rng.choice(('#7a2a22', '#2c3a54', '#8a6a34'))), x - .2, x + .2, -.15, .15, .40, .45, r=.022)
            pendant(r.at(side * 2.0, y, 2.60), .78, .13, .2, t=2800, nits=8000, kind='globe', cord=dark)
            downlight(r.at(side * 1.55, y, r.h), 300, 2800, 90, .04)
        lattice(r.at(side * 2.1, 1.77), -.68, .68, .75, 1.55, dark, .085, .024, .03)
    # lanterns along the third beam, strips of paper round the walls
    for i in range(9):
        lantern(r.at(-2.2 + i * .55, 3.02, 2.62), .125, .27, '#d03a20' if i % 3 else '#f0dcb0', 34 if i % 3 else 40)
    for side, w in (('L', r.left), ('R', r.right)):
        n = 26
        for i in range(n):
            q = w(.30 + i * .148, 2.17 if side == 'L' else 2.12).at(0, -.004, 0, 0, 0, r.rng.uniform(-2, 2))
            q.pic('strip', 0, 0, h=.40, k=r.rng.randrange(20))
        for y, k in ((1.1, 1), (2.45, 6 if side == 'L' else 1)):
            poster(w(y), 0, 1.42, .58, k)
    p = r.right(3.65)
    clock(p.at(0, 0, 1.75), .15, 1)
    cassette(r.at(0, 1.1, r.h), .8, skin('satin', '#4a3c30'))
    for x in (-1.3, 0, 1.3):
        downlight(r.at(x, 4.2, r.h), 420, 2800, 80)
    for x in (-1.9, -.6, .6, 1.9):
        downlight(r.at(x, .15, r.h), 240, 2800, 110, .04)
    exit_lamp(r.back(2.45, 2.40, .03), .28)


@room('cafe', 'shop', 5.5, .24)
def cafe(r):
    """coffee: a tiled bar under three lamps, small tables, a long bench, a blackboard"""
    r.shell(skin('concrete/semi', '#8f877c'), skin('plaster/satin', '#d8d0c2'), skin('concrete/matte', '#6a645c'), left=skin('brick/matte', '#8a5a44'))
    b = r.back()
    b.panel(skin('subway/gloss', '#d9d6cc'), -2.8, 2.8, .9, 2.25, -.004)
    b.box(WALNUT, -2.8, 2.8, -.03, 0, 2.25, 2.8)
    for x, k in ((-1.75, 0), (-.55, 3), (.65, 2)):
        b.at(x, -.05, 2.52, 0, 6).pic('chalk', 0, 0, w=1.05, h=.46, k=k, thick=.02)
    # back worktop and shelves
    cabinet(b, 5.6, .55, .9, skin('grain/satin', '#54402e'), 9)
    b.box(skin('semi', '#c9c4b8'), -2.8, 2.8, -.57, 0, .9, .93)
    for z in (1.42, 1.80):
        wall_shelf(b.at(.95, 0, z), 2.4, .24, OAK)
        x = -.2
        while x < 2.0:
            k = r.rng.randrange(4)
            if k == 0:
                for i in range(3):
                    mug(b, x + i * .09, -.12, z, r.rng.choice(('#dcd8ce', '#dcd8ce', '#33424a', '#a86a48')))
                x += .30
            elif k == 1:
                b.cyl(skin('gloss', '#4a2a18'), x + .06, -.12, z, z + .18, .055, seg=12)
                b.cyl(OAK, x + .06, -.12, z + .18, z + .20, .05, seg=12)
                x += .15
            elif k == 2:
                bowls(b, x + .07, -.12, z, r.rng.randint(3, 6), .06)
                x += .17
            else:
                plant(b.at(x + .08, -.12, z), .24, 'trail', .055)
                x += .20
    m = b.at(-1.55, -.30, .93)                       # espresso machine, grinders
    m.box(CHROME, -.42, .42, -.24, .22, .10, .42, r=.03)
    m.box(BLACK, -.40, .40, -.26, .20, 0, .06)
    m.box(BLACK, -.36, .36, -.252, -.2, .18, .30)
    for x in (-.2, .2):
        m.cyl(STEEL, x, -.27, .14, .2, .035, seg=10)
        m.rod(BLACK, (x, -.27, .17), (x, -.42, .15), .012, 6)
    for i in range(7):
        mug(m, -.34 + i * .11, .0, .42, '#dcd8ce')
    for x in (-.68, .66):
        m.block(BLACK, x, 0, 0, .17, .26, .34, r=.02)
        m.turn(skin('gloss', '#5a3a22'), x, 0, .34, [(.05, 0), (.09, .2), (.09, .22), (0, .22)], 12)
    # the bar with its lit case of cakes
    q = r.at(.1, 3.95)
    q.box(skin('grain/satin', '#a8764a'), -2.1, 1.9, -.5, 0, 0, 1.02, grain=1)
    for x in np.arange(-2.1, 1.9, .16):
        q.box(shade(WALNUT, .5), x - .004, x + .004, -.502, -.4, .06, 1.0)
    q.box(skin('semi', '#d0cabc'), -2.15, 1.95, -.55, .05, 1.02, 1.06)
    k = q.at(.95, -.03, 0)
    k.box(BLACK, -.72, .72, -.53, .0, .28, .34)
    k.box(skin('satin', '#d8d2c4'), -.70, .70, -.485, -.4, .34, 1.0)
    for z in (.36, .60, .82):
        k.box(skin('semi', '#d8d2c4'), -.70, .70, -.53, -.03, z - .008, z)
    for z in (.36, .60, .82):
        for i in range(8):
            c = r.rng.choice(('#7a4522', '#e0cfa8', '#a8322e', '#d8b060', '#4a2a1a', '#c9a878'))
            k.block(skin('semi', c), -.61 + i * .175, -.52, z, .11, .09, .07, r=.01)
            k.block(PAPER, -.61 + i * .175, -.58, z, .06, .004, .035)
    k.panel(lamp(3000, 2400), -.68, .68, .985, 1.0, -.525)
    k.panel(GLASS, -.72, .72, .34, 1.02, -.555)
    till(q.at(-.35, .04, 1.06))
    for i in range(4):
        q.cyl(skin('semi', '#d8d2c4'), -1.0 + i * .10, -.25, 1.06, 1.06 + .1 * (i % 3 + 1), .042, seg=10)
    plant(q.at(1.65, -.25, 1.06), .34, 'bush', .06)
    q.at(-1.5, -.3, 1.06).pic('chalk', 0, .13, w=.34, k=1, thick=.012)
    for x in (-1.45, -.35, .75, 1.7):
        pendant(r.at(x, 3.65, r.h), .82, .15, .17, skin('semi', '#1f2a28'), 2700, 6000, 320)
    # left: bench along the brick, small tables; right: a high board at the wall
    p = r.left(1.85)
    p.box(skin('grain/satin', '#6a4a30'), -1.65, 1.65, -.46, 0, 0, .36, grain=1)
    p.box(skin('skin', '#6f4a30'), -1.65, 1.65, -.47, -.02, .36, .45, r=.03)
    p.at(0, -.03, .45, 0, -7).box(skin('skin', '#6f4a30'), -1.65, 1.65, -.05, .03, .06, .46, r=.03)
    for i in range(3):
        cushion(p.at(-1.1 + i * 1.15, -.22, .62, r.rng.uniform(-10, 10), -20), .38, r.rng.choice(('#c9b48a', '#54707c', '#a8563a')))
    for y in (.95, 1.95, 2.9):
        t = r.at(-1.95, y)
        round_table(t, .29, .72, skin('grain/semi', '#b98a55'))
        mug(t, .05, -.05, .72)
        if r.rng.random() < .7:
            plate(t, -.10, .08, .72, .08)
        chair(r.at(-1.38 + r.rng.uniform(-.04, .06), y, 0, -90 + r.rng.uniform(-15, 15)), OAK, BLACK, w=.4)
    pictures = ((.75, 1.55, .42, 3), (1.35, 1.78, .5, 6), (1.35, 1.36, .34, 1), (2.05, 1.6, .6, 4), (2.8, 1.72, .4, 8), (2.8, 1.34, .36, 5))
    for i, (y, z, w, kk) in enumerate(pictures):
        frame(r.left(y, z), 'art', w, kk, (EBONY, OAK, ALU)[i % 3])
    p = r.right(1.75)
    wall_shelf(p.at(0, 0, 1.03), 2.7, .36, skin('grain/semi', '#b98a55'), .045)
    for i in range(4):
        stool(p.at(-1.05 + i * .70, -.62), .70, .15, OAK, BLACK, 'legs')
    laptop(p.at(-.35, -.2, 1.03), True, k=2)
    mug(p, .1, -.2, 1.03)
    mug(p, 1.0, -.15, 1.03, '#a86a48')
    wall_shelf(p.at(.2, 0, 1.75), 1.8, .22, OAK)
    trinkets(p, -.6, 1.05, -.11, 1.75, .34)
    poster(p, -1.05, 1.75, .62, 11)
    plant(r.at(2.42, 3.35), 1.55, 'bush', .19)
    track(r.at(-1.9, .6, r.h), 2.7)
    for y, z in ((.8, 1.6), (1.7, 1.65), (2.7, 1.6)):
        track_spot(r.at(-1.9, y, r.h), (-.85, .1, z - 2.8), 900, 2900, 46)
    track(r.at(1.9, .6, r.h), 2.7)
    for y in (.9, 1.9, 2.8):
        track_spot(r.at(1.9, y, r.h), (.8, .0, -1.3), 800, 2900, 46)
    for x in (-1.75, -.55, .65):
        track_spot(r.at(x, 4.2, r.h), (0, 1.2, -.35), 420, 3000, 50)
    duct(r, (.0, .5, 2.52), (.0, 3.4, 2.52), .13, skin('steel', '#8a8d8f'))
    smoke(r.at(.8, 2.2, r.h))
    speaker(r.at(-.9, 2.8, r.h))
    papers(r.at(0, 0), .0, .0, -.5, 1)


@room('clothes', 'shop', 5.8, .32)
def clothes(r):
    """rails and folded things under spotlights"""
    r.shell(skin('planks/semi', '#b3906a'), skin('paper/matte', '#dcd8d0'), skin('paper/matte', '#d8d5ce'), turned=True)
    skirting(r, .08)
    b = r.back()
    # back wall: a niche of shelves in the middle, a rail either side, the fitting room
    b.box(skin('satin', '#cfc9bd'), -1.35, 1.35, -.05, 0, 0, 2.8)
    for i, z in enumerate((.55, .95, 1.35, 1.75, 2.15)):
        b.box(WHITE, -1.25, 1.25, -.38, -.05, z - .03, z)
        b.quad(lamp(3500, 2300), (-1.2, -.31, z - .033), (1.2, -.31, z - .033), (1.2, -.345, z - .033), (-1.2, -.345, z - .033))
        for k in range(8):
            x = -1.07 + k * .305
            if i == 4 or (i == 3 and k % 3 == 1):
                c = r.rng.choice(('#6a4630', '#2a2a2c', '#a87a4a', '#8c3a34'))          # bags
                b.box(skin('skin', c), x - .11, x + .11, -.29, -.14, z, z + .20, r=.03)
                b.tube(skin('skin', c), [(x - .06, -.21, z + .19), (x - .04, -.21, z + .31), (x + .04, -.21, z + .31), (x + .06, -.21, z + .19)], .007, 6)
            else:
                folded(b, x, -.21, z, r.rng.randint(4, 8), .25, .29)
    for x in (-1.3, 1.3):
        b.box(WHITE, x - .05, x + .05, -.38, 0, 0, 2.3)
    b.box(WHITE, -1.35, 1.35, -.38, 0, 2.55, 2.62)
    for x0, x1 in ((-2.75, -1.45),):
        for z in (1.0, 1.95):
            b.rod(CHROME, (x0, -.28, z), (x1, -.28, z), .012, 6)
            rail_of_clothes(b.at(0, -.28), x0 + .05, x1 - .05, z, (.6, .72))
    q = b.at(2.1, -.05)
    curtain_rail(q, 1.2, 2.25, BLACK)
    curtain(q, -.58, .52, .08, 2.24, '#6d6a66', 9)
    # both walls: rails with a shelf over them, a mirror, boots
    for side, w in (('L', r.left), ('R', r.right)):
        p = w(2.45)
        p.box(OAK, -2.15, 2.15, -.36, 0, 2.02, 2.06)
        for x in (-2.1, -.72, .72, 2.1):
            p.box(BLACK, x - .012, x + .012, -.36, -.0, 1.60, 1.63)
            p.box(BLACK, x - .012, x + .012, -.03, 0, .0, 2.02)
        for k in range(3):
            x0 = -2.1 + k * 1.41
            z = 1.62
            p.rod(BLACK, (x0, -.30, z), (x0 + 1.36, -.30, z), .012, 6)
            if (k, side) == (1, 'R'):
                p.box(BLACK, x0 + .2, x0 + 1.05, -.04, 0, .1, 1.98)
                p.panel(MIRROR, x0 + .225, x0 + 1.025, .125, 1.955, -.045)
                continue
            rail_of_clothes(p.at(0, -.30), x0 + .06, x0 + 1.30, z, r.rng.choice(((.62, .78), (.95, 1.15), (.7, .9))), .044)
            for j in range(4):
                x = x0 + .2 + j * .32
                if r.rng.random() < .55:
                    folded(p, x, -.18, 2.06, r.rng.randint(2, 6), .26, .28)
                else:
                    p.turn(skin('cloth', r.rng.choice(WEAR)), x, -.18, 2.06, [(.15, 0), (.15, .012), (.085, .02), (.08, .10), (0, .12)], 16)
            for j in range(4):
                for s in (-.05, .05):
                    p.box(skin('skin', r.rng.choice(('#3a2a20', '#1b1b1e', '#a87a4a', '#d8d2c4')) if s < 0 else '#2a2420'),
                          x0 + .22 + j * .3 + s - .038, x0 + .22 + j * .3 + s + .038, -.32, -.06, .02, .09, r=.03)
    # tables of folded things, two dummies
    for x, y, h in ((-.55, 1.35, .46), (.62, 2.75, .74)):
        t = r.at(x, y, 0, 0)
        table(t, 1.35, .78, h, skin('grain/semi', '#c9ab80'), skin('steel', '#33353a'), 'frame')
        for i in range(4):
            for j in range(2):
                folded(t, -.48 + i * .32, -.19 + j * .37, h, r.rng.randint(2, 6), .27, .33)
        t.at(.1, -.40, h).pic('pop', 0, .10, w=.16, k=4)
    r.at(-1.35, 2.75).box(skin('matte', '#cfc9bd'), -.45, .45, -.35, .35, 0, .12)
    torso(r.at(-1.55, 2.75, .12, 15), 1.56, '#54606a', '#c9b48a')
    torso(r.at(-1.12, 2.90, .12, -10), 1.52, '#a89a80', '#2c2e33')
    plant(r.at(1.35, 4.9), 1.5, 'bush', .17)
    for x, long in ((-1.45, 5.0), (0, 5.0), (1.45, 5.0)):
        track(r.at(x, .3, r.h), long)
    for y in (.6, 1.6, 2.6, 3.6, 4.6):
        track_spot(r.at(-1.45, y, r.h), (-1.1, r.rng.uniform(-.2, .2), -1.35), 1500, 3500, 44)
        track_spot(r.at(1.45, y, r.h), (1.1, r.rng.uniform(-.2, .2), -1.35), 1500, 3500, 44)
    for y, to in ((.9, (-.5, .45, -2.3)), (1.5, (-.6, -.1, -2.3)), (2.4, (.6, .35, -2.0)), (3.2, (-1.3, -.4, -1.7)), (4.2, (-.8, 1.4, -1.5)),
                  (4.6, (.8, 1.1, -1.4))):
        track_spot(r.at(0, y, r.h), to, 1700, 3500, 36)
    slot_vent(r.at(.72, 1.6, r.h), 1.2)
    slot_vent(r.at(-.72, 3.6, r.h), 1.2)
    smoke(r.at(.7, 3.4, r.h))


@room('books', 'shop', 5.6, .32)
def bookshop(r):
    """books to the ceiling, the new ones in piles"""
    r.shell(skin('vinyl/semi', '#a8977e'), skin('paper/matte', '#dcd8cd'), skin('worm/matte', '#dcdad2'))
    wood = skin('grain/satin', '#a9835a')
    for x in (-1.75, 0, 1.75):
        light_row(r.at(x, .0, r.h), 5.4, 4, w=.17, nits=5600, t=4500, drop=.07)

    def wall(p, w, subjects):
        """shelves to 2.1 m with a ledge of piles below, topped by their subjects"""
        n = len(subjects)
        p.box(shade(wood, .7), -w / 2 + .003, w / 2 - .003, -.02, 0, 0, 2.18)
        p.box(wood, -w / 2, w / 2, -.44, 0, 0, .60)
        piles(p, -w / 2 + .03, w / 2 - .03, -.42, -.02, .60, high=(1, 7))
        for i in range(n + 1):
            x = -w / 2 + i * w / n
            p.box(wood, x - .012, x + .012, -.24, 0, .60, 2.18)
        for i in range(n):
            x0 = -w / 2 + i * w / n + .014
            for j in range(5):
                z = .86 + j * .262
                p.box(wood, x0, x0 + w / n - .028, -.235, 0, z - .018, z)
                if r.rng.random() < .16:
                    for m in range(4):                      # some with their faces to the front
                        leaflet(p.at(x0 + .10 + m * .19, -.16, z, 0, -10), .136, .20)
                else:
                    books(p, x0 + .004, x0 + w / n - .034, -.215, z, .24)
            p.pic('sign', x0 + w / n / 2, 2.30, w=w / n - .05, k=subjects[i], thick=.02)
            if r.rng.random() < .6:
                price(p, x0 + r.rng.uniform(.1, .6), .80 + .262 * r.rng.randrange(1, 4), .12, -.25)
    wall(r.back(-.55), 4.4, (7, 8, 10, 20, 7))
    wall(r.left(2.7), 5.0, (9, 9, 9, 19, 19, 21))
    wall(r.right(2.45), 4.5, (20, 21, 10, 8, 0))
    # the till in the corner
    q = r.back(2.2)
    counter(q.at(0, -.75), 1.15, .55, .95, wood, skin('grain/semi', '#8a6644'))
    till(q.at(.1, -.8, .95))
    q.pic('band', 0, 2.1, w=1.1, h=.2, k=5, thick=.04)
    bookcase(q, 1.1, .25, 1.75, 5, wood, 'books')
    # tables of new books with their cards
    for x, y, long in ((-.95, 1.85, 1.10), (.55, 1.85, 1.10), (-.95, 3.35, 1.0), (.55, 3.35, 1.0)):
        t = r.at(x, y)
        t.box(wood, -.55, .55, 0, long, 0, .62, grain=1)
        t.box(shade(wood, .5), -.52, .52, -.004, .1, .0, .06)
        piles(t, -.53, .53, .02, long - .02, .62, high=(1, 9))
        t.box(wood, -.03, .03, .1, long - .1, .62, 1.05)
        for i in range(4):
            leaflet(t.at(-.39 + i * .26, .52, .80, r.rng.uniform(-5, 5), -8), .15, .22)
        for i in range(3):
            price(t, -.35 + i * .35 + r.rng.uniform(-.06, .06), .90 + r.rng.uniform(0, .12), .15, .01 + r.rng.uniform(0, .3))
        t.pic('poster', 0, .36, h=.42, y=-.004)
    for i, k in enumerate((3, 13, 7, 16, 11)):
        q = r.at(-1.9 + i * .95, 2.9 + (i % 2) * .5, r.h)
        for s in (-.15, .15):
            q.rod(ALU, (s, 0, -.12), (s, 0, 0), .002, 4)
        q.pic('poster', 0, -.40, h=.55, k=k)
    s = r.at(1.75, 2.3, 0, 25)                       # a step stool
    s.cyl(DARK, 0, 0, 0, .22, .20, .17, seg=16)
    s.cyl(GREY, 0, 0, .22, .40, .16, .14, seg=16)
    cassette(r.at(.87, 2.6, r.h))
    speaker(r.at(-.87, 1.9, r.h))
    camera_dome(r.at(-.87, 3.8, r.h))
    exit_lamp(r.back(2.2, 2.45), .3)


@room('salon', 'shop', 5.4, .32)
def salon(r):
    """a hairdresser's: mirrors with lit edges, black chairs, the wash basins behind a screen"""
    r.shell(skin('planks/semi', '#8f7356'), skin('paper/satin', '#dedad2'), skin('paper/matte', '#dcd9d2'), turned=True, back=skin('concrete/satin', '#a39d93'))
    for side, w in ((-1, r.left), (1, r.right)):
        for i in range(3):
            p = w(1.05 + i * 1.45)
            p.box(skin('satin', '#c9c2b4') if i % 2 else OAK, -.62, .62, -.03, 0, 0, 2.8, grain=1)
            p.box(BLACK, -.36, .36, -.055, -.03, .78, 2.12)
            p.panel(lamp(4000, 2600), -.36, -.335, .80, 2.10, -.057)
            p.panel(lamp(4000, 2600), .335, .36, .80, 2.10, -.057)
            p.panel(MIRROR, -.325, .325, .80, 2.10, -.058)
            p.box(skin('grain/satin', '#54402e'), -.48, .48, -.32, -.03, .70, .74)
            s = Stock(p)
            s.shelf(-.46, -.16, -.28, .74, .26, ['pump', 'jar'], 1, .9, .1)
            s.out()
            p.cyl(BLACK, .30, -.2, .74, .84, .045, seg=10)
            for _ in range(5):
                p.rod(ALU, (.30, -.2, .8), (.30 + r.rng.uniform(-.05, .05), -.2 + r.rng.uniform(-.04, .04), .95), .005, 4)
            c = r.at(side * (2.8 - .98), 1.05 + i * 1.45, 0, side * -90 + 180 + r.rng.uniform(-14, 14))       # facing its mirror
            k = skin('skin', '#1c1c1f')
            c.cyl(CHROME, 0, 0, 0, .03, .27, seg=22)
            c.cyl(CHROME, 0, 0, .03, .40, .045, seg=12)
            c.box(k, -.28, .28, -.28, .24, .40, .52, r=.05, n=3)
            c.at(0, .24, .50, 0, -8).box(k, -.27, .27, -.05, .05, 0, .48, r=.045, n=3)
            for s2 in (-1, 1):
                c.box(k, s2 * .30 - .035, s2 * .30 + .035, -.22, .22, .64, .70, r=.025)
                c.box(CHROME, s2 * .30 - .012, s2 * .30 + .012, .10, .14, .45, .65)
            c.box(CHROME, -.16, .16, -.52, -.30, .16, .19)
    # the back: basins behind a frosted screen, shelves of bottles, reception
    b = r.back()
    for z in (1.05, 1.42, 1.79, 2.16):
        b.box(OAK, -1.15, 1.15, -.24, 0, z - .025, z)
        s = Stock(b)
        s.shelf(-1.12, 1.12, -.21, z, .32, ['pump', 'pump', 'jar', 'pouch'], 2, .9, .16)
        s.out()
        b.quad(lamp(3500, 1500), (-1.1, -.19, z - .028), (1.1, -.19, z - .028), (1.1, -.215, z - .028), (-1.1, -.215, z - .028))
    q = r.at(0, 4.75)
    q.box(skin('grain/satin', '#8f6a48'), -.85, .85, -.5, 0, 0, 1.0, grain=1)
    q.box(skin('semi', '#d8d2c6'), -.90, .90, -.54, .04, 1.0, 1.04)
    monitor(q.at(.35, -.15, 1.04, 180), .44, 2, 150)
    flowers(q, -.55, -.25, 1.10, .11, .34, '#d8d0c0', 18, .032)
    q.cyl(skin('gloss', '#c9d3d4'), -.55, -.25, 1.04, 1.22, .055, seg=12)
    q.at(.0, -.35, 1.04).pic('memo', 0, .08, w=.13, k=7)
    for s in (-1, 1):
        p = r.at(s * 1.98, 4.45)
        for i in range(14):
            p.box(shade(skin('grain/satin', '#9a7450'), r.rng.uniform(.85, 1.12)), -.74 + i * .112, -.70 + i * .112, -.045, .045, .03, 2.8, grain=2)
        p.box(BLACK, -.76, .76, -.05, .05, 0, .03)
        downlight(r.at(s * 1.98, 4.95, r.h), 420, 3000, 90)
        towels = b.at(s * 1.98)
        for z in (1.35, 1.70, 2.05):
            wall_shelf(towels.at(0, 0, z), 1.3, .24, OAK, .024)
        for z in (1.35, 1.70):
            for i in range(5):
                folded(towels, -.52 + i * .26, -.12, z, r.rng.randint(3, 5), .22, .2, ('#d8d2c6', '#cfc6b8', '#8f9a94'))
        t = r.at(s * 1.98, 5.0)
        t.box(skin('skin', '#1c1c1f'), -.32, .32, -.3, .3, .30, .55, r=.05)
        t.box(WHITE, -.30, .30, .1, .4, .70, .95, r=.06)
    t = r.at(-.62, 2.55, 0, 20)                      # the trolley
    for z in (.18, .42, .66):
        t.box(skin('satin', '#33353a'), -.17, .17, -.14, .14, z, z + .04)
    for x in (-.16, .16):
        for y in (-.13, .13):
            t.rod(CHROME, (x, y, .03), (x, y, .78), .008, 5)
    for i in range(5):
        t.cyl(skin('satin', r.rng.choice(('#c98a9a', '#d8d2c6', '#54707c', '#262528'))), -.12 + i * .055, r.rng.uniform(-.08, .08), .70, .82, .02, seg=8)
    plant(r.at(-1.05, 5.1), 1.5, 'palm', .17)
    plant(r.at(1.12, 5.1), 1.1, 'sword', .14)
    track(r.at(-1.05, .3, r.h), 4.2, colour=WHITE)
    track(r.at(1.05, .3, r.h), 4.2, colour=WHITE)
    for i in range(3):
        for s in (-1, 1):
            track_spot(r.at(s * 1.05, 1.0 + i * 1.45, r.h), (s * .75, 0, -1.9), 1500, 4000, 46, WHITE)
    for x in (-.55, .55):
        pendant(r.at(x, 4.5, r.h), .85, .12, .2, t=3000, nits=5200, kind='globe', cord=BLACK)
    for y in (1.2, 2.8):
        panel_light(r.at(0, y, r.h), .6, .6, 3200, 4000)
    vent(r.at(0, 2.0, r.h), .42)


@room('atm', 'shop', 5.0, .36)
def atm(r):
    """a bank's cash machines after hours: clean, cold, a line on the floor"""
    r.shell(skin('stone/polish', '#b9b7b0'), skin('paper/satin', '#d9dbd9'), skin('grid/matte', '#dcdcd8'))
    green, dark = skin('satin', '#2a6a54'), skin('satin', '#4d5356')
    for x in (-1.8, -.6, .6, 1.8):
        for y in (.6, 1.9, 3.1):
            panel_light(r.at(x, y, r.h), .58, .58, 3900, 5000)
    b = r.back()
    b.box(skin('satin', '#c6cac8'), -2.8, 2.8, -.32, 0, 1.55, 2.8)
    b.box(green, -2.8, 2.8, -.36, 0, 1.92, 2.46)
    b.strip('band', -2.8, 2.8, 2.19, 2.45, -.364, 9, 2.8, lit(5000, 420))
    b.box(lamp(5000, 330), -2.8, 2.8, -.365, -.35, 2.16, 2.18)
    n = 6
    for i in range(n):
        x = -2.32 + i * .93
        p = b.at(x)
        p.box(skin('satin', '#d0d3d1'), -.36, .36, -.62, 0, 0, .82)
        p.box(dark, -.36, .36, -.66, -.02, .78, .84, r=.01)
        q = p.at(0, -.54, .84, 0, -58)
        q.box(skin('satin', '#c9cdcb'), -.36, .36, -.02, .02, 0, .50)
        on = i != 4
        if on:
            q.pic('atm', -.06, .30, w=.36, y=-.022, by=lit(6000, 260), k=i)
        else:
            q.box(skin('polish', '#0a0c0e'), -.24, .12, -.024, 0, .16, .44)
            p.at(0, -.66, .95).pic('poster', 0, .15, h=.30, k=17, thick=.01)          # out of order
        q.box(DARK, .18, .31, -.024, 0, .24, .42)
        for a in range(3):
            for c in range(3):
                q.box(WHITE, .195 + a * .038, .222 + a * .038, -.028, 0, .26 + c * .05, .29 + c * .05)
        q.box(BLACK, -.22, .10, -.024, 0, .05, .11)
        q.box(led('#40ff90', 200), .20, .29, -.026, 0, .07, .10)
        p.box(skin('satin', '#bcc1bf'), -.36, .36, -.33, 0, 1.12, 1.55)
        p.panel(MIRROR, -.14, .14, 1.36, 1.52, -.332)
        p.pic('memo', .24, 1.40, w=.12, y=-.332, k=2)
        p.pic('poster', -.24, 1.32, h=.24, y=-.332, k=17)
        p.box(BLACK, .20, .30, -.36, -.33, 1.14, 1.30)                              # the telephone
        num = p.at(0, -.36, 2.04)
        num.pic('count', 0, 0, w=.42, k=(1, 0, 3, 2, 0, 1)[i], by=lit(5000, 230))
    for i in range(n + 1):
        x = -2.785 + i * .93
        b.box(skin('frost', '#bcd0c8'), x - .01, x + .01, -.921, 0, .75, 1.95)
        b.box(ALU, x - .015, x + .015, -.95, -.92, 0, 1.95)
    # leaflets and notices on the left, the staff door on the right
    p = r.left(2.0)
    p.box(green, -1.9, 2.4, -.012, 0, 1.0, 1.06)
    for x, k in ((-1.3, 4), (-.7, 17), (-.1, 5)):
        p.box(ALU, x - .27, x + .27, -.02, 0, 1.16, 1.92)
        p.pic('poster', x, 1.54, h=.68, y=-.022, k=k)
    for j in range(4):
        p.box(ALU, .55, 1.5, -.14 + j * .02, 0, .80 + j * .26, .82 + j * .26)
        for i in range(6):
            leaflet(p.at(.63 + i * .155, -.10 + j * .02, .82 + j * .26, 0, -9), .13, .21)
    clock(r.left(4.1, 2.35), .17, 2)
    q = r.right(2.9)
    door(q, .9, 2.05, skin('satin', '#a9afac'), GREY, plate=True)
    q.box(DARK, -.75, -.62, -.04, 0, 1.15, 1.4)
    q.box(led('#ff5030', 120), -.70, -.67, -.045, 0, 1.33, 1.36)
    q = r.right(1.2)
    table(q.at(0, -.22), 1.1, .42, 1.0, skin('semi', '#c9c6bc'), ALU, 'frame')
    for i in range(4):
        q.block(skin('satin', '#dcd8ce'), -.4 + i * .16, -.2, 1.0, .12, .2, .06)
    poster(q, -.3, 1.65, .7, 17)
    poster(q, .3, 1.65, .7, 4)
    bin_(r.right(.35).at(0, -.22), .15, .55, ALU)
    # ropes, arrows
    for x in (-1.2, .1, 1.4):
        r.cyl(CHROME, x, 2.3, 0, .02, .16, seg=18)
        r.cyl(CHROME, x, 2.3, 0, .95, .022, seg=10)
    for x in (-1.2, .1):
        cable(r, (x, 2.3, .88), (x + 1.3, 2.3, .88), .10, .016, skin('cloth', '#1f4a3a'))
    for x in (-1.6, .1, 1.8):
        r.pic('mark', x, 3.3, w=.36, y=.002, k=0, flat=True)
    r.box(skin('satin', '#d8b030'), -2.4, 2.4, 2.68, 2.73, 0, .002)
    camera_dome(r.at(-1.2, 1.3, r.h))
    camera_dome(r.at(1.2, 3.6, r.h))
    smoke(r.at(0, 1.3, r.h))
    speaker(r.at(0, 3.7, r.h))
    exit_lamp(r.right(2.9, 2.32), .33)
    r.pic('mark', 0, .55, w=2.2, h=.8, y=.002, k=2, flat=True)


@room('flowers', 'shop', 5.0, .27)
def flowershop(r):
    """buckets on steps, a lit cold case with roses, ribbons and paper over the bench"""
    r.shell(skin('concrete/semi', '#8b8881'), skin('boards/matte', '#cfc8ba'), skin('paper/matte', '#cfcac0'), back=skin('plaster/matte', '#7d8a7a'))
    col = ('#c8364a', '#e08aa0', '#f0ede2', '#e8c23a', '#d8622e', '#8a5aa8', '#f0ede2', '#e6a8b4', '#5a78b8', '#b82a3a', '#d8b0c8')

    def bucket(p, x, y, z, k=None, tall=None):
        c = r.rng.choice(col) if k is None else col[k]
        h = tall or r.rng.uniform(.28, .46)
        q = r.rng.uniform(.10, .13)
        p.turn(skin('steel', '#a9acad') if r.rng.random() < .55 else skin('satin', r.rng.choice(('#33363a', '#d8d4ca', '#5a6a5a'))), x, y, z,
               [(q * .7, 0), (q, .26), (q * .95, .26), (q * .9, .2), (0, .2)], 14)
        flowers(p, x, y, z + .20, q * 1.3, h, c, r.rng.randint(20, 38), r.rng.uniform(.018, .034), kind=r.rng.choice(('bunch', 'bunch', 'tall')))
        if r.rng.random() < .7:
            p.at(x + r.rng.uniform(-.04, .04), y - q - .02, z + .10).pic('pop', 0, 0, w=.10, k=r.rng.choice((1, 4, 7)))
    # the cold case: white inside, lit from above and behind its posts, roses in rows
    b = r.back(-1.0)
    case, white = skin('satin', '#3a3d3e'), skin('satin', '#dfe4e2')
    b.panel(white, -1.46, 1.46, .16, 2.08, -.03)
    for x0, x1 in ((-1.5, -1.46), (1.46, 1.5)):
        b.box(case, x0, x1, -.72, 0, 0, 2.25)
    b.box(case, -1.46, 1.46, -.70, 0, 0, .15)
    b.box(case, -1.46, 1.46, -.72, 0, 2.08, 2.248)
    for z in (.18, .82, 1.44):
        b.box(ALU, -1.46, 1.46, -.62, -.035, z - .015, z)
        for i in range(8):
            c = r.rng.choice(col)
            for dy in (-.42, -.20):
                flowers(b, -1.26 + i * .36, dy, z + .14, .13, r.rng.uniform(.26, .38), c, 16, .026)
                b.cyl(skin('satin', r.rng.choice(('#d8dcd8', '#33363a', '#8a9a8c'))), -1.26 + i * .36, dy, z, z + .20, .085, .10, seg=12)
    b.quad(lamp(5000, 1500), (-1.4, -.55, 2.075), (1.4, -.55, 2.075), (1.4, -.63, 2.075), (-1.4, -.63, 2.075))
    for x in (-1.44, -.47, .47, 1.44):
        b.panel(lamp(5000, 420), x - .012, x + .012, .2, 2.04, -.66)
    b.panel(GLASS, -1.46, 1.46, .15, 2.08, -.715)
    for x in (-.48, .48):
        b.box(case, x - .025, x + .025, -.735, -.69, .15, 2.08)
        b.box(ALU, x + .05, x + .065, -.76, -.735, .9, 1.4)
    b.pic('chalk', 0, 2.48, w=1.3, h=.36, k=2, y=-.60, thick=.02)
    # the bench on the right with paper on rolls and ribbons
    q = r.back(1.65)
    q.box(skin('grain/satin', '#8f6a48'), -1.0, 1.0, -.7, 0, 0, .88, grain=1)
    q.box(skin('grain/semi', '#b98f62'), -1.05, 1.05, -.75, 0, .88, .93)
    for i, c in enumerate(('#a8875a', '#d8d2c4', '#c9a0a8', '#8a9a88', '#33424a')):
        q.at(0, -.12, 1.25 + i * .17).rod(skin('matte', c), (-.75, 0, 0), (.15, 0, 0), .055, 12)
    for j in range(4):
        q.rod(BLACK, (.3, -.08, 1.25 + j * .19), (.95, -.08, 1.25 + j * .19), .006, 5)
        for i in range(8):
            c = r.rng.choice(('#a8322e', '#d8d2c4', '#c98a9a', '#6a8a6a', '#d8b04a', '#54607c'))
            q.at(.35 + i * .078, -.08, 1.25 + j * .19).rod(skin('semi', c), (-.03, 0, 0), (.03, 0, 0), .062, 12)
    till(q.at(.55, -.25, .93))
    flowers(q, -.45, -.4, .95, .20, .30, '#e6a8b4', 34, .03)
    q.box(PAPER, -.85, -.05, -.65, -.25, .93, .935)
    # steps of buckets along both walls and in the middle
    for side, w in (('L', r.left), ('R', r.right)):
        p = w(1.9)
        for i, (dep, z) in enumerate(((.95, .0), (.62, .32), (.30, .64))):
            if z:
                p.box(skin('boards/matte', '#9a7a55'), -1.7, 1.55, -dep - .16, -dep + .16, z - .03, z)
                p.box(skin('boards/matte', '#8a6a48'), -1.69, 1.54, -dep - .1, -dep + .22, 0, z - .031)
            for k in range(11):
                bucket(p, -1.55 + k * .295 + r.rng.uniform(-.03, .03), -dep - .01, z)
        wall_shelf(p.at(0, 0, 1.62), 3.0, .26, skin('grain/satin', '#9a7a55'))
        for k in range(9):
            plant(p.at(-1.35 + k * .34, -.13, 1.62), r.rng.uniform(.22, .38), r.rng.choice(('trail', 'bush', 'sword', 'bush')), r.rng.uniform(.05, .07))
        frame(p.at(-1.1, 0, 2.2), 'art', .45, 2, OAK)
        p.pic('chalk', .5, 2.24, w=.8, k=1 if side == 'L' else 3, thick=.02)
    for i in range(5):
        for j in range(2):
            crate(r.at(-1.05 + i * .47, 1.45 + j * .42), .42, .34, .26 + j * .22)
            bucket(r, -1.05 + i * .47, 1.45 + j * .42, .10 + j * .22, tall=.34)
    for x, y, h, k in ((-1.15, 2.75, 1.5, 'bush'), (.95, 2.6, 1.25, 'palm'), (.05, 2.55, .95, 'broad'), (-.5, 2.6, .8, 'sword')):
        plant(r.at(x, y), h, k, .15)
    # dried bunches and ivy from a rail
    r.rod(BLACK, (-2.3, 2.45, 2.45), (2.3, 2.45, 2.45), .012, 6)
    for i in range(13):
        q = r.at(-2.1 + i * .35, 2.45, 2.43, 0, 180)
        flowers(q, 0, 0, .0, .09, r.rng.uniform(.28, .42), r.rng.choice(('#c9b48a', '#a8786a', '#8f7a9a', '#d8c8a8', '#b88a8a')), 22, .018, '#7a7a50')
    for x in (-1.6, 0, 1.6):
        pendant(r.at(x, 1.5, r.h), .62, .17, .16, skin('semi', '#d8d4ca'), 3200, 6500, 420)
    for x in (-1.5, 1.5):
        track(r.at(x, .3, r.h), 4.0)
        for y in (.7, 1.9, 3.1):
            track_spot(r.at(x, y, r.h), (x * .55, .1, -1.8), 1100, 3500, 52)
    track_spot(r.at(1.5, 3.6, r.h), (.2, .9, -1.6), 1000, 3500, 52)


@room('bakery', 'shop', 5.2, .28)
def bakery(r):
    """bread on wooden shelves and in baskets, the oven room behind the till"""
    r.shell(skin('tile30/semi', '#93705a'), skin('plaster/satin', '#d8d2c2'), skin('boards/matte', '#c6b89f'), back=skin('brick/matte', '#b9aa9a'))
    wood = skin('grain/satin', '#96703f')

    def bread(p, x, y, z, k, n=1):
        q = p.at(x, y, z, p.rng.uniform(-14, 14))
        s = Stock(q)
        c = s.cell('bread')
        t = p.rng.uniform(.85, 1.1)
        if k == 0:                                  # a loaf
            for i in range(n):
                s.put('box', c, i * .125, 0, 0, .115, .22, .10, 0, (t, t * .97, t * .9))
                s.put('roll', c, i * .125 - .0, 0, .07, .125, .23, .075, 0, (t, t, t))
        elif k == 1:                                # a baguette
            for i in range(n):
                q.ball(skin('satin', p.rng.choice(('#b06f2c', '#9c5c22', '#c48a42'))), i * .075, 0, .035, .032, .27, .032, seg=10)
        else:                                       # rolls in rows
            for i in range(n):
                for j in range(2):
                    w = p.rng.uniform(.085, .11)
                    s.put('roll', c, i * .115, (j - .5) * .12, 0, w, w * p.rng.uniform(.9, 1.2), p.rng.uniform(.05, .07), p.rng.uniform(0, 90),
                          (t, t, t), 'semi')
        s.out()

    def boards(p, w, levels, d=.42):
        """a tier of trays and baskets, a card before each"""
        for i, z in enumerate(levels):
            dd = d - .03 * i
            p.box(wood, -w / 2, w / 2, -dd, 0, z - .03, z)
            p.box(shade(wood, .8), -w / 2, w / 2, -dd - .012, -dd, z - .05, z + .015)
            x = -w / 2 + .06
            while x < w / 2 - .4:
                k = p.rng.choice((0, 1, 2, 2, 2))
                n = {0: 3, 1: 5, 2: 3}[k]
                ww = {0: .40, 1: .42, 2: .38}[k]
                if p.rng.random() < .5:
                    basket(p.at(x + ww / 2, -dd / 2, z), ww, dd * .8, .06)
                else:
                    p.box(skin('steel', '#6a6c6e') if p.rng.random() < .4 else PAPER, x, x + ww, -dd + .04, -.03, z, z + .012)
                if p.rng.random() < .93:
                    bread(p, x + .075, -dd / 2, z + .02, k, n)
                    if k == 2 and p.rng.random() < .6:
                        bread(p, x + .12, -dd / 2, z + .07, k, 2)
                p.at(x + ww * .5, -dd - .014, z + .03).pic('pop', 0, 0, w=.11, k=p.rng.choice((1, 4, 1, 7)))
                x += ww + .035
            if i:
                p.quad(lamp(3200, 380), (-w / 2, -dd * .75, z - .032), (w / 2, -dd * .75, z - .032), (w / 2, -dd * .85, z - .032),
                       (-w / 2, -dd * .85, z - .032))
        for x in (-w / 2, 0, w / 2):
            p.box(wood, x - .02, x + .02, -d + .05, 0, 0, levels[-1] + .05, grain=1)
    boards(r.left(2.2), 3.7, (.48, .88, 1.28, 1.68))
    boards(r.right(1.75), 2.8, (.48, .88, 1.28, 1.68))
    for x, w in ((2.2, r.left), (1.75, r.right)):
        w(x).pic('chalk', -.7, 2.22, w=.85, k=1, thick=.02)
        frame(w(x).at(.4, 0, 2.2), 'art', .4, 1, OAK)
    # the middle table, built up in two steps
    t = r.at(-.25, 1.55)
    t.box(wood, -.85, .85, 0, .95, .55, .59)
    for x in (-.8, .8):
        for y in (.06, .89):
            t.block(wood, x, y, 0, .06, .06, .55)
    t.box(skin('cloth', '#a84a3a'), -.42, .42, -.004, .96, .588, .594)
    t.box(wood, -.6, .6, .35, .9, .80, .83)
    t.box(wood, -.58, -.54, .4, .85, .59, .80)
    t.box(wood, .54, .58, .4, .85, .59, .80)
    for x in (-.62, -.12, .38):
        basket(t.at(x + .11, .17, .594), .42, .30, .09)
        bread(t, x - .02, .17, .62, r.rng.choice((1, 2)), 3 if x > -.5 else 5)
        t.at(x + .1, -.01, .63).pic('pop', 0, 0, w=.13, k=4)
    for x, k in ((-.45, 0), (.05, 2)):
        basket(t.at(x + .12, .62, .83), .44, .34, .10)
        bread(t, x - .02, .62, .86, k, 3)
        bread(t, x + .02, .62, .93, k, 2)
    # counter, till, the hatch to the ovens
    q = r.at(.35, 4.2)
    q.box(skin('grain/satin', '#8f5f34'), -1.7, 2.45, -.5, 0, 0, .95, grain=1)
    for x in np.arange(-1.7, 2.45, .2):
        q.box(shade(WALNUT, .4), x - .004, x + .004, -.503, -.4, .06, .92)
    q.box(skin('grain/semi', '#c49a66'), -1.75, 2.5, -.54, .04, .95, 1.0)
    till(q.at(.2, .02, 1.0))
    q.box(GLASS, .75, 2.1, -.5, -.05, 1.0, 1.32)
    for i in range(6):
        c = r.rng.choice(('#a8322e', '#e6d8b0', '#7a4522', '#d8a84a'))
        q.cyl(skin('semi', c), .88 + i * .21, -.27, 1.03, 1.10, .07, seg=14)
        q.cyl(skin('semi', '#efe6cf'), .88 + i * .21, -.27, 1.10, 1.12, .07, seg=14)
    for k in range(10):
        q.at(-1.2, -.22, 1.0 + k * .012).box(skin('grain/satin', '#b98a55'), -.2, .2, -.14, .14, 0, .010)
    for i in range(5):
        q.rod(CHROME, (-.75 + i * .03, -.2, 1.0), (-.76 + i * .03, -.2, 1.26), .007, 5)
    b = r.back()
    b.box(skin('satin', '#e0ddd4'), -.9, 1.9, -.02, 0, 1.0, 2.15)
    b.box(skin('tile10/gloss', '#d9d8d2'), -.84, 1.84, -.024, 0, 1.05, 2.10)
    ov = b.at(.05, -.03, 1.05)
    ov.box(STEEL, -.75, .65, -.10, 0, 0, 1.02)
    for z in (.10, .42, .74):
        ov.box(skin('polish', '#120c08'), -.65, .35, -.106, -.08, z, z + .2)
        ov.box(lamp(2400, 170), -.62, .32, -.108, -.10, z + .03, z + .06)
        ov.box(CHROME, -.65, .35, -.13, -.11, z + .22, z + .235)
        ov.box(led('#ff5030', 120), .45, .55, -.106, -.08, z + .08, z + .11)
    for i in range(7):
        z = 1.12 + i * .135
        b.box(STEEL, .95, 1.75, -.11, -.02, z, z + .008)
        for j in range(6):
            b.ball(skin('satin', r.rng.choice(('#b5722f', '#c98d47', '#a45f26'))), 1.02 + j * .13, -.07, z + .035, .045, .04, .03, seg=8)
    b.panel(lamp(4000, 420), -.8, 1.8, 2.05, 2.09, -.12)
    b.pic('chalk', -1.85, 1.75, w=1.3, k=3, thick=.03)
    b.pic('chalk', .5, 2.45, w=2.2, h=.42, k=2, thick=.03)
    bookcase(b.at(-2.0, 0), 1.2, .3, 1.15, 3, wood, 'mixed')
    door(b.at(2.36), .74, 2.0, skin('satin', '#c9bfa6'), wood, pane=True, window=skin('gloss', '#3b3f40'))
    for x in (-1.65, -.55, .55, 1.65):
        pendant(r.at(x, 2.0, r.h), .66, .18, .15, skin('semi', '#33483c'), 3200, 7000, 420)
    for x in (-.6, .7, 1.9):
        pendant(r.at(x, 3.85, r.h), .72, .13, .13, skin('semi', '#33483c'), 3200, 6000, 280)
    for x in (-1.6, 1.6):
        downlight(r.at(x, .7, r.h), 700, 3200, 110)
    for y in (.4, 1.6, 2.8, 4.0):
        r.box(skin('grain/matte', '#8f6a42'), -2.8, 2.8, y - .05, y + .05, 2.66, 2.8)
    q = r.at(1.42, 1.05, 0, 4)                       # trays and tongs to take
    table(q, .52, .40, .74, wood, BLACK)
    for k in range(9):
        q.at(-.03, 0, .74 + k * .02, r.rng.uniform(-3, 3)).box(skin('grain/satin', '#b98a55'), -.18, .18, -.13, .13, 0, .012)
    q.cyl(ALU, .21, 0, .74, .90, .035, .04, seg=12)
    for i in range(6):
        q.rod(CHROME, (.21, 0, .78), (.21 + r.rng.uniform(-.05, .05), r.rng.uniform(-.04, .04), 1.02), .006, 5)
    q = r.at(-1.75, .85)                             # baguettes standing in a basket
    basket(q, .42, .32, .34)
    for i in range(11):
        x, y = r.rng.uniform(-.15, .15), r.rng.uniform(-.10, .10)
        loaf = q.at(x, y, .10, 0, r.rng.uniform(-9, 9), r.rng.uniform(-9, 9))
        loaf.ball(skin('satin', r.rng.choice(('#b06f2c', '#9c5c22', '#c48a42'))), 0, 0, .28, .032, .032, .29, seg=10)


@room('phones', 'shop', 5.6, .40)
def phones(r):
    """telephones on white tables, a glowing ceiling, big coloured screens"""
    r.shell(skin('tile60/polish', '#c6c8c8'), skin('satin', '#e0e1e0'), skin('paper/matte', '#d8d9d8'))
    for x in (-1.35, 1.35):
        r.at(x, 2.6, r.h).box(WHITE, -.95, .95, -2.3, 2.3, -.03, 0)
        r.at(x, 2.6, r.h).quad(lamp(5000, 1500), (-.9, 2.25, -.032), (.9, 2.25, -.032), (.9, -2.25, -.032), (-.9, -2.25, -.032))
    b = r.back()
    b.box(skin('gloss', '#17191d'), -1.6, 1.6, -.06, 0, .95, 2.75)
    b.pic('wall', 0, 1.86, w=3.04, h=1.66, y=-.06, k=0, by=lit(6500, 190))
    b.box(WHITE, -2.8, -1.7, -.30, 0, 0, 2.8)
    b.box(WHITE, 1.7, 2.8, -.30, 0, 0, 2.8)
    for s, k in ((-1, 3), (1, 1)):
        b.pic('wall', s * 2.25, 1.75, h=1.5, w=.86, y=-.30, k=k, by=lit(6500, 170), thick=.02)
        b.box(lamp(5000, 900), s * 2.25 - .5, s * 2.25 + .5, -.305, -.29, .93, .95)
    q = r.at(0, 4.9)                                 # the desk
    q.box(skin('gloss', '#d9dbdb'), -1.35, 1.35, -.6, 0, 0, .80, r=.03)
    q.box(lamp(5000, 700), -1.3, 1.3, -.603, -.55, .06, .08)
    for x in (-.8, .0, .8):
        monitor(q.at(x, -.15, .80, 180), .46, 2, 150)
        stool(r.at(x, 3.85), .45, .18, skin('cloth', '#54606a'))
        papers(q, x + .3, -.35, .80, 2, .15, .21)
    # both walls: lit frames above, hanging cases below, a board with telephones
    for side, w, kk in ((-1, r.left, 2), (1, r.right, 4)):
        for i in range(3):
            p = w(.95 + i * 1.5)
            if i == 1 or side > 0 and i == 0:
                p.box(skin('satin', '#cfd2d2'), -.68, .68, -.03, 0, .75, 2.2)
                s = Stock(p)
                for j in range(6):
                    for k in range(12):
                        if r.rng.random() < .93:
                            s.put('box', s.cell('carton' if j % 2 else 'pump'), -.60 + k * .109, -.07, .80 + j * .23, .088, .03, .17,
                                  r.rng.gauss(0, 2), finish='semi')
                    p.strip('rail', -.66, .66, .775 + j * .23, .795 + j * .23, -.032, metres=1.1)
                s.out()
            else:
                p.pic('wall', 0, 1.62, w=1.2, h=.95, k=kk + i // 2, by=lit(6500, 170), thick=.05)
                p.pic('pop', -.4, .98, w=.24, k=0, y=-.03, thick=.004)
                p.pic('pop', .1, .98, w=.24, k=3, y=-.03, thick=.004)
            p.box(skin('gloss', '#dfe1e1'), -.72, .72, -.40, 0, .70, .74)
            p.box(WHITE, -.72, .72, -.34, 0, .0, .70)
            for k in range(6):
                phone_(p.at(-.58 + k * .23, -.24, .74), r.rng.randrange(8))
    for x, y in ((-.95, 1.7), (.95, 1.7)):
        t = r.at(x, y)
        table(t, .72, 2.0, .86, skin('gloss', '#dfe1e1'), skin('gloss', '#d4d6d6'), 'panel', .05)
        for i in range(6):
            for s in (-1, 1):
                phone_(t.at(s * .20, -.82 + i * .32, .86, 0 if s < 0 else 0), r.rng.randrange(8))
        t.at(0, .2, .86).pic('wall', 0, .22, w=.34, h=.24, k=3, thick=.02, by=lit(6500, 170))
    for x in (-2.55, -.12, .12, 2.55):
        for y in (.8, 2.2, 3.6):
            downlight(r.at(x, y, r.h), 420, 4500, 70, .04)
    speaker(r.at(0, 1.5, r.h))
    smoke(r.at(0, 2.9, r.h))
    camera_dome(r.at(0, .8, r.h))


def phone_(p, k):
    """a telephone on its little stand, its price beside it"""
    p.block(ALU, 0, .02, 0, .035, .05, .06)
    q = p.at(0, 0, .05, 0, -28)
    q.box(BLACK, -.038, .038, -.004, .006, 0, .156, r=.004)
    q.pic('phone', 0, .078, h=.146, y=-.0045, k=k, by=screen(230))
    p.block(PAPER, .072, -.02, 0, .045, .004, .05)


@room('arcade', 'shop', 6.0, .24)
def arcade(r):
    """crane games in rows, each a bright box in a dark room"""
    r.shell(skin('granite/polish', '#33323a'), skin('satin', '#2a2834'), skin('satin', '#1d1c26'), back=skin('satin', '#2e2a3c'))
    col = (('#e0508a', '#ff70b0'), ('#3a98d8', '#60c8ff'), ('#e0b030', '#ffd860'), ('#d8d6d8', '#ffffff'), ('#7a50c8', '#b080ff'), ('#38b088', '#70ffc8'))

    def crane(p, k, w=.92, d=.86, h=1.98):
        body, edge = col[k % len(col)]
        c = skin('semi', body)
        p.box(BLACK, -w / 2 + .03, w / 2 - .03, -d + .05, -.03, 0, .08)
        p.box(c, -w / 2, w / 2, -d, 0, .08, .78, r=.015)
        p.box(skin('gloss', '#15151a'), -.02, w / 2 - .08, -d - .004, -d + .02, .20, .48)                # the flap over the prizes
        p.pic('coin', -w * .28, .36, w=.22, y=-d, k=k)
        q = p.at(0, -d, .78, 0, 35)
        q.box(shade(c, .8), -w / 2, w / 2, -.05, .16, -.02, .02)
        for x, cc in ((-.22, '#ff4040'), (-.08, '#40a0ff'), (.08, '#ffe040')):
            p.cyl(led(cc, 420), x, -d + .03, .82, .845, .030, seg=12)
        p.box(BLACK, .2, .34, -d - .01, -d + .02, .56, .72)
        # the case: white light from its roof, posts, glass, prizes, claw
        p.box(WHITE, -w / 2 + .03, w / 2 - .03, -d + .10, -.03, .80, .84)
        p.box(skin('satin', '#d8d8dc'), -w / 2 + .02, w / 2 - .02, -.045, -.02, .84, h - .30)
        for x in (-w / 2 + .02, w / 2 - .02):
            for y in (-d + .08, -.03):
                p.box(c, x - .02, x + .02, y - .02, y + .02, .80, h - .26)
        for x in (-w / 2 + .045, w / 2 - .045):
            p.panel(glow(edge, 1000), x - .008, x + .008, .86, h - .30, -d + .062)
        p.box(c, -w / 2, w / 2, -d + .04, 0, h - .30, h, r=.012)
        p.quad(lamp(6000, 3300), (-w * .4, -d + .16, h - .302), (-w * .4, -.10, h - .302), (w * .4, -.10, h - .302), (w * .4, -d + .16, h - .302))
        p.pic('header', 0, h - .15, w=w - .06, y=-d + .04, k=k, by=lit(5500, 210))
        for _ in range(38):
            a, b = r.rng.uniform(-w * .39, w * .39), r.rng.uniform(-d + .20, -.12)
            toy(p, a, b, .85 + r.rng.random() * .16 + max(0, .16 - abs(a) * .4), r.rng.uniform(.040, .066),
                r.rng.choice(('#e8d8b0', '#e08aa0', '#7ab0d8', '#d8d4cc', '#c98a4a', '#e8c840', '#8ac890', '#b088c8', '#5a4a40')))
        p.rod(CHROME, (-w * .38, -d * .5, h - .36), (w * .38, -d * .5, h - .36), .010, 5)
        x, z = r.rng.uniform(-.2, .2), 1.35
        p.rod(CHROME, (x, -d * .5, h - .36), (x, -d * .5, z), .008, 5)
        p.cyl(c, x, -d * .5, z, z + .08, .06, .045, seg=12)
        for a in (0, 2.09, 4.19):
            p.tube(CHROME, [(x, -d * .5, z), (x + .09 * math.cos(a), -d * .5 + .09 * math.sin(a), z - .06),
                            (x + .05 * math.cos(a), -d * .5 + .05 * math.sin(a), z - .16)], .006, 5)
        p.panel(GLASS, -w / 2 + .04, w / 2 - .04, .84, h - .30, -d + .065)

    def toy(p, x, y, z, s, c):
        """a stuffed animal: body, head, ears, a pale snout"""
        k = skin('cloth', c)
        q = p.at(x, y, z, r.rng.uniform(-60, 60), r.rng.uniform(-30, 20), r.rng.uniform(-30, 30))
        q.ball(k, 0, 0, s * .8, s, s * .85, s * .95, seg=10)
        q.ball(k, 0, -s * .1, s * 2.1, s * .9, s * .8, s * .8, seg=10)
        for a in (-1, 1):
            q.ball(k, a * s * .62, 0, s * 2.85, s * .34, s * .2, s * (.36 if s < .08 else .62), seg=8)
            q.ball(BLACK, a * s * .34, -s * .86, s * 2.2, s * .10, seg=6)
        q.ball(skin('cloth', '#e6e0d4'), 0, -s * .75, s * 1.95, s * .36, s * .26, s * .28, seg=8)

    for i in range(5):
        crane(r.left(.75 + i * .98), i)
        crane(r.right(.75 + i * .98), i + 2)
    for i in range(3):
        crane(r.back(-.98 + i * .98), i + 1)
    # an island of small ones seen end-on, a changing machine
    for i in range(2):
        crane(r.at(-.48 + i * .96, 4.35), i * 3 + 1, h=1.78)
    # coloured lines under the ceiling, signs, a screen
    for x, c in ((-1.72, '#ff4a9a'), (1.72, '#3ac0ff')):
        r.at(x, -.3, r.h).box(glow(c, 900), -.02, .02, 0, 6.2, -.05, -.02)
    for y, c in ((1.4, '#a060ff'), (3.0, '#ff4a9a'), (4.6, '#3ac0ff')):
        r.at(0, y, r.h).box(glow(c, 700), -1.7, 1.7, -.02, .02, -.05, -.02)
    b = r.back()
    b.pic('header', 0, 2.38, w=2.4, h=.5, k=0, thick=.06, by=lit(5500, 210))
    for s in (-1, 1):
        b.pic('poster', s * 2.1, 1.5, h=1.1, k=7 if s < 0 else 13, by=lit(5500, 120), thick=.04)
        b.pic('wall', s * 2.1, 2.4, w=.9, k=5 if s < 0 else 1, thick=.05, by=lit(6500, 170))
    for i in range(4):
        hanging_sign(r.at(-1.1 + i * .73, 3.3, r.h), .62, 'header', (1, 3, 4, 5)[i], .10, nits=110)
    for x in (-.7, .7):
        for y in (1.0, 2.4, 3.9, 5.2):
            downlight(r.at(x, y, r.h), 260, 5000, 70, .04)
    for x in (-1.2, 1.2):
        duct(r, (x, .4, 2.62), (x, 6.0, 2.62), .09, skin('satin', '#17161e'))
    smoke(r.at(0, 2.2, r.h))
    exit_lamp(r.back(0, 2.72, .06), .28)


@room('parlour', 'shop', 6.0, .34)
def parlour(r):
    """rows of ball machines as far as one sees, everything lit at once"""
    r.shell(skin('scrolls/satin', '#6a2f28'), skin('semi', '#b89a62'), skin('semi', '#c9c0ae'), turned=True)
    gold = skin('steel', '#b8924a')

    def row(p, n, w=.62, d=.30):
        """n machines side by side, the drawers under them, counters over them; seats before them"""
        long = n * w
        p.box(skin('semi', '#d2c6ac'), -long / 2, long / 2, -d, 0, 0, .62)
        p.box(gold, -long / 2, long / 2, -d - .16, 0, .60, .66, r=.01)
        p.box(skin('semi', '#d8cfb8'), -long / 2, long / 2, -d + .02, 0, 1.52, 2.12)
        p.box(skin('semi', '#8a2a26'), -long / 2 + .004, long / 2 - .004, -d + .025, 0, .66, 1.50)
        p.box(gold, -long / 2, long / 2, -d - .01, 0, 1.50, 1.54)
        p.box(glow('#ffb060', 800), -long / 2, long / 2, -d - .02, -d, 2.08, 2.12)
        for i in range(n):
            x = -long / 2 + (i + .5) * w
            k = r.rng.randrange(12) if i % 3 == 0 else (i // 3 * 5 + 2) % 12
            p.pic('pachi', x - .04, 1.09, w=.52, h=.82, y=-d + .02, k=k, by=lit(5500, 330))
            p.box(CHROME, x + .225, x + .30, -d - .01, 0, .67, 1.5)                    # where the notes go in
            p.box(led('#50d0ff', 260), x + .24, x + .285, -d - .014, 0, 1.22, 1.34)
            p.box(led('#ff9040', 200), x + .25, x + .275, -d - .014, 0, .98, 1.02)
            p.box(skin('gloss', deco(k)), x - .28, x + .20, -d - .12, -d + .02, .66, .76, r=.03)
            p.pic('count', x, 1.68, w=.40, y=-d + .02, k=r.rng.randrange(4), by=lit(5000, 220), thick=.03)
            p.pic('poster', x, 1.95, w=.42, h=.20, y=-d + .02, k=(7, 13, 10)[i % 3])
            if r.rng.random() < .85:
                q = p.at(x - .02, -d - .60, 0, r.rng.uniform(-25, 25))
                q.cyl(CHROME, 0, 0, 0, .02, .19, seg=16)
                q.cyl(CHROME, 0, 0, .02, .42, .03, seg=10)
                q.box(skin('skin', '#8a1f22'), -.19, .19, -.17, .19, .42, .50, r=.035)
                q.at(0, -.18, .50, 0, 8).box(skin('skin', '#8a1f22'), -.18, .18, -.03, .03, .05, .28, r=.025)
            if r.rng.random() < .35:                                                   # boxes of balls on the floor
                for j in range(r.rng.randint(1, 5)):
                    p.block(skin('semi', r.rng.choice(('#c8302a', '#2a58b8', '#d8b030'))), x + .22, -d - .62, j * .085, .36, .24, .08, r=.01)

    def deco(k):
        return ('#b0282a', '#2a48a8', '#a07a2a', '#7a289a', '#a82a5a', '#1a7a5a')[k % 6]
    row(r.left(2.75), 9)
    row(r.right(2.75), 9)
    row(r.back(), 8)
    for s in (-1, 1):                                                                   # the island: two rows back to back, seen end-on
        row(r.at(s * -.0, 2.95, 0, 90 * s), 4)
    e = r.at(0, 1.68)
    e.box(gold, -.34, .34, 0, .04, 0, 2.16)
    e.pic('wall', 0, 1.42, w=.56, h=1.25, k=5, by=lit(5500, 260))
    e.pic('count', 0, .50, w=.5, k=2, by=lit(5000, 240))
    # the ceiling: a bright cove down each aisle, mirrors between, lamps by the dozen
    for s in (-1, 1):
        c = r.at(s * 1.38, -.3, r.h)
        c.box(gold, -.62, .62, 0, 6.3, -.10, -.0)
        c.quad(lamp(4500, 1500), (-.52, 6.25, -.104), (.52, 6.25, -.104), (.52, .05, -.104), (-.52, .05, -.104))
        for x in (-.66, .66):
            c.box(glow('#ff70a0' if s < 0 else '#60b0ff', 1100), x - .015, x + .015, 0, 6.3, -.11, -.08)
        for k in range(4):
            q = r.at(s * 1.38, .8 + k * 1.45, r.h - .10)
            q.box(gold, -.62, .62, -.03, .03, -.02, 0)
    r.at(0, -.3, r.h).box(CHROME, -.68, .68, 0, 6.3, -.03, 0)
    for k in range(9):
        r.at(0, .2 + k * .65, r.h - .03).cyl(lamp(3000, 9000), 0, 0, -.012, 0, .035, seg=10)
    for i, x in enumerate((-1.4, 1.4)):
        r.back(x, 2.42).pic('header', 0, 0, w=2.2, h=.44, k=(4, 2)[i], y=-.05, thick=.05, by=lit(5500, 240))
        for k in range(2):
            q = r.at(x, 1.7 + k * 1.9, r.h - .10)
            for s in (-.2, .2):
                q.rod(CHROME, (s, 0, -.08), (s, 0, 0), .004, 4)
            q.pic('count', 0, -.16, w=.52, h=.14, k=k + i, thick=.05, by=lit(5000, 240))
    camera_dome(r.at(-2.35, 1.4, r.h))
    camera_dome(r.at(2.35, 3.4, r.h))


@room('reception', 'shop', 5.2, .23)
def reception(r):
    """a hotel's desk: dark stone, light from hidden places, flowers"""
    stone = skin('stone/polish', '#4a4038')
    r.shell(skin('stone/polish', '#a89a86'), skin('grain/satin', '#5d412b'), skin('paper/matte', '#cfc6b6'), back=stone)
    b = r.back()
    # the wall behind the desk: a lit onyx field between slats, light falling down from a slot in the ceiling
    b.box(skin('stone/polish', '#3a322c'), -2.8, 2.8, -.02, 0, 0, 2.8)
    b.box(skin('stone/satin', '#c09a62'), -1.25, 1.25, -.06, 0, .95, 2.35)
    for x in (-1.28, 1.28):
        b.panel(lamp(2700, 2100), x - .012, x + .012, .95, 2.35, -.03)
    b.quad(lamp(2700, 2600), (-1.25, -.03, .948), (1.25, -.03, .948), (1.25, -.055, .948), (-1.25, -.055, .948))
    b.box(BRASS, -.55, .55, -.075, -.06, 1.60, 1.63)
    b.at(0, -.07, 1.82).cyl(BRASS, 0, 0, 0, .0001, .1)
    b.tube(BRASS, [(.19 * math.cos(a), -.075, 1.92 + .19 * math.sin(a)) for a in np.linspace(0, 6.283, 33)], .010, 6)
    b.tube(BRASS, [(.12 * math.cos(a), -.075, 1.92 + .12 * math.sin(a)) for a in np.linspace(0, 6.283, 33)], .006, 6)
    for s in (-1, 1):
        for i in range(17):
            x = s * (1.45 + i * .082)
            b.box(skin('grain/satin', '#7a5232'), x - .022, x + .022, -.09, -.02, 0, 2.8, grain=1)
    r.box(skin('paper/matte', '#cfc6b6'), -2.8, 2.8, 4.55, 4.60, 2.66, 2.8)
    b.quad(lamp(2700, 1900), (-2.7, -.12, 2.79), (2.7, -.12, 2.79), (2.7, -.24, 2.79), (-2.7, -.24, 2.79))
    # the desk: stone, a glowing foot
    q = r.at(0, 4.0)
    q.box(skin('stone/polish', '#2f2823'), -1.7, 1.7, -.62, 0, .10, 1.05)
    q.box(skin('stone/polish', '#b8a88e'), -1.78, 1.78, -.68, .06, 1.05, 1.10)
    q.box(BRASS, -1.7, 1.7, -.625, -.6, .60, .615)
    q.quad(lamp(2700, 1500), (-1.65, -.64, .098), (-1.65, -.60, .098), (1.65, -.60, .098), (1.65, -.64, .098))
    q.box(BLACK, -1.62, 1.62, -.55, 0, 0, .10)
    for x in (-.75, .65):
        monitor(q.at(x, -.12, .98, 180), .42, 2, 40)
    q.cyl(skin('gloss', '#33424a'), -1.30, -.30, 1.10, 1.38, .085, .11, seg=16)
    flowers(q, -1.30, -.30, 1.34, .26, .52, '#e6ddd0', 40, .042, '#3f5a30')
    q.turn(BRASS, .15, -.38, 1.10, [(.04, 0), (.045, .02), (.03, .045), (0, .05)], 14)
    q.at(.95, -.45, 1.10).pic('memo', 0, .08, w=.13, k=2)
    papers(q, 1.25, -.35, 1.10, 2, .16, .22)
    for s in (-1, 1):
        t = q.at(s * 1.52, -.3, 1.10)
        t.cyl(BRASS, 0, 0, 0, .02, .07, seg=16)
        t.rod(BRASS, (0, 0, 0), (0, 0, .30), .010, 6)
        if s > 0:
            t.turn(lamp(2700, 420), 0, 0, .28, [(.13, 0), (.09, .18)], 18)
    # left: sofas and a low table on a rug; right: pictures, a console
    rug(r.at(-1.65, 1.75), 1.9, 2.3, 4)
    sofa(r.left(1.8, 0, .10), 1.8, .82, '#4d5a58', leather=False)
    cushion(r.at(-2.35, 1.35, .60, 70, -14), .42, '#b08a4a')
    cushion(r.at(-2.35, 2.35, .60, 105, -14), .42, '#7a3a2a')
    t = r.at(-1.35, 1.8)
    t.cyl(skin('stone/polish', '#cfc4b0'), 0, 0, .36, .40, .42, seg=28)
    t.cyl(BRASS, 0, 0, 0, .36, .05, seg=12)
    t.cyl(BRASS, 0, 0, 0, .02, .25, seg=20)
    piles(t, -.28, .1, -.14, .15, .40, .21, .28, (2, 4))
    t.cyl(skin('gloss', '#8a9a88'), .2, .12, .40, .55, .05, .04, seg=12)
    p = r.left(1.8)
    for x in [*np.arange(-1.9, -1.2, .082), *np.arange(1.1, 3.2, .082)]:
        p.box(skin('grain/satin', '#7a5232'), x - .018, x + .018, -.035, 0, .0, 2.8, grain=1)
    frame(p.at(-.05, 0, 1.65), 'art', 1.25, 8, BRASS)
    for x in (-.95, .85):
        p.box(BRASS, x - .03, x + .03, -.09, -.0, 1.50, 1.75)
        p.cyl(lamp(2700, 900), x, -.09, 1.53, 1.72, .035, seg=10)
        p.bulb(x, -.16, 1.62, 30, 2700, .04)
    p = r.right(1.9)
    p.box(EBONY, -.75, .75, -.38, 0, .72, .78)
    for x in (-.7, .7):
        p.box(BRASS, x - .015, x + .015, -.36, -.02, 0, .72)
    p.cyl(skin('gloss', '#c9b48a'), -.45, -.19, .78, 1.05, .09, .06, seg=14)
    flowers(p, -.45, -.19, 1.02, .16, .42, '#b8322e', 24, .030)
    trinkets(p, .0, .65, -.19, .78, .3)
    frame(p.at(.15, 0, 1.68), 'art', .95, 5, BRASS)
    sofa(r.right(.5), .82, .80, '#6a4a34', seats=1, leather=True)
    plant(r.at(2.35, 3.35), 1.75, 'broad', .2)
    # ceiling: a raised field with a hidden light round it, a lamp of glass drops
    r.box(skin('paper/matte', '#d8d0c0'), -2.8, -1.75, .75, 4.55, 2.62, 2.80)
    r.box(skin('paper/matte', '#d8d0c0'), 1.75, 2.8, .75, 4.55, 2.62, 2.80)
    for x in (-2.1, -.7, .7, 2.1):
        downlight(r.at(x, .35, r.h), 300, 2700, 90, .04)
    for s in (-1, 1):
        a, e = (.8, 4.4) if s > 0 else (4.4, .8)                                    # (each looks to the middle)
        r.quad(lamp(2700, 1500), (s * 1.74, a, 2.66), (s * 1.74, e, 2.66), (s * 1.74, e, 2.72), (s * 1.74, a, 2.72))
    for i in range(26):
        a, q2 = i * 2.4, .05 + .30 * (i / 26) ** .6
        z = -.35 - .22 * r.rng.random()
        r.at(0, 2.1, r.h).rod(BRASS, (q2 * math.cos(a), q2 * math.sin(a), z), (q2 * math.cos(a), q2 * math.sin(a), 0), .002, 4)
        r.at(0, 2.1, r.h).ball(lamp(2700, 1700), q2 * math.cos(a), q2 * math.sin(a), z - .04, .036, seg=10)
    r.at(0, 2.1, r.h).cyl(BRASS, 0, 0, -.03, 0, .38, seg=26)
    for x, y in ((-2.3, 1.0), (-2.3, 2.6), (2.3, 1.0), (2.3, 2.6), (-.9, 3.55), (.9, 3.55), (0, 3.55)):
        downlight(r.at(x, y, 2.62 if abs(x) > 1.8 else r.h), 520, 2700, 60, .04)
    smoke(r.at(0, .7, r.h))


@room('lobby', 'shop', 6.0, .30)
def lobby(r):
    """an office building's entrance: stone, lifts, gates, a guard's desk"""
    r.shell(skin('granite/polish', '#8d8a85'), skin('stone/semi', '#bdb3a2'), skin('paper/matte', '#d9d7d1'), back=skin('stone/semi', '#a89c8a'))
    b = r.back()
    for i, x in enumerate((-1.55, 0, 1.55)):                                            # three lifts
        p = b.at(x)
        p.box(skin('steel', '#7f8284'), -.62, .62, -.05, 0, 0, 2.28)
        p.box(skin('steel', '#a9acae'), -.52, -.005, -.065, 0, 0, 2.14, grain=1)
        p.box(skin('steel', '#a9acae'), .005, .52, -.065, 0, 0, 2.14, grain=1)
        p.box(BLACK, -.005, .005, -.06, 0, 0, 2.14)
        p.box(BLACK, -.17, .17, -.04, 0, 2.36, 2.50)
        p.pic('count', 0, 2.43, w=.28, h=.10, y=-.041, k=1, by=screen(260))
        q = b.at(x + .735)
        q.box(skin('steel', '#9a9d9f'), -.05, .05, -.02, 0, .95, 1.25)
        for z in (1.05, 1.15):
            q.box(led('#ffb050', 260), -.018, .018, -.024, 0, z - .018, z + .018)
    b.panel(lamp(3500, 1700), -2.8, 2.8, 2.72, 2.76, -.04)
    b.box(skin('paper/matte', '#d9d7d1'), -2.8, 2.8, -.30, -.05, 2.66, 2.80)
    p = b.at(2.52)
    door(p, .42, 2.05, skin('stone/semi', '#8f8474'), shade(ALU, .7), plate=True)
    # security gates across the middle
    for i in range(5):
        q = r.at(-1.52 + i * .76, 3.6)
        q.box(skin('steel', '#a3a6a8'), -.10, .10, -.60, .60, 0, .95, r=.03)
        q.box(skin('gloss', '#1a1c1f'), -.09, .09, -.55, .55, .95, .975)
        q.box(led('#40ff90' if i != 2 else '#ff4030', 260), -.035, .035, -.605, -.58, .72, .80)
        if i < 4:
            for s in (0, 1):
                q.box(skin('frost', '#b8ccd0'), .12 + s * .28, .36 + s * .28, -.008, .008, .25, 1.0)
    # the guard's desk on the left
    q = r.at(-2.05, 2.35, 0, 90)
    q.box(skin('stone/semi', '#6d6256'), -.95, .95, -.60, 0, 0, 1.02)
    q.box(skin('stone/polish', '#3f3831'), -1.0, 1.0, -.66, -.10, 1.02, 1.07)
    q.box(lamp(3000, 900), -.95, .95, -.603, -.5, .08, .10)
    monitor(q.at(-.3, .0, .85, 180), .5, 3, 120)
    monitor(q.at(.35, .0, .85, 180), .5, 9, 120)
    office_chair(r.at(-2.5, 2.35, 0, -90), '#2c2e33')
    q.at(.7, -.35, 1.07).pic('memo', 0, .09, w=.15, k=2)
    # right: who is on which floor, a bench, a plant
    p = r.right(2.3)
    p.box(BLACK, -.62, .62, -.05, 0, .75, 2.15)
    p.pic('floors', -.29, 1.45, w=.54, h=1.22, y=-.052, k=0, by=lit(5000, 95))
    p.pic('floors', .29, 1.45, w=.54, h=1.22, y=-.052, k=1, by=lit(5000, 95))
    p = r.right(.95)
    p.box(skin('skin', '#33363b'), -.75, .75, -.52, -.06, .32, .43, r=.03)
    p.box(ALU, -.68, .68, -.46, -.12, .24, .32)
    for x in (-.6, .6):
        p.box(ALU, x - .02, x + .02, -.45, -.13, 0, .24)
    plant(r.at(2.30, 4.25), 1.9, 'bush', .24, potcolour='#3a3b3e')
    plant(r.at(-2.35, 4.35), 1.75, 'palm', .22, potcolour='#3a3b3e')
    frame(r.left(4.4, 1.6), 'art', .9, 4, ALU)
    r.left(1.0).pic('wall', 0, 1.6, w=.85, h=1.35, k=3, by=lit(6500, 110), thick=.06)
    # ceiling: two long lines of light, downlights
    for x in (-1.05, 1.05):
        r.at(x, -.2, r.h).box(WHITE, -.08, .08, 0, 5.6, -.01, 0)
        r.at(x, -.2, r.h).quad(lamp(4000, 3600), (-.055, 5.55, -.012), (.055, 5.55, -.012), (.055, .05, -.012), (-.055, .05, -.012))
    for x in (-2.2, 0, 2.2):
        for y in (.9, 2.4, 3.9, 5.1):
            downlight(r.at(x, y, r.h), 620, 3500, 75, .05)
    for y in (1.6, 3.2):
        sprinkler(r.at(.45, y, r.h))
        speaker(r.at(-.45, y, r.h))
    camera_dome(r.at(0, 1.2, r.h))
    exit_lamp(r.back(2.52, 2.35, .04), .33)
    r.pic('mark', 0, .75, w=3.0, h=1.0, y=.002, k=2, flat=True)
