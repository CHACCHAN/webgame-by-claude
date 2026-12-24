"""
The eight offices of the atlas (interiors.py), 7.2 x 2.7 m at the window. They are seen from the street, from below: the
ceiling with its lamps and the upper half of the back wall are what most panes show.
"""
import math

import numpy as np

from room_kit import lamp, led, lit, room, screen, skin
from room_fittings import *        # noqa: F401,F403


def ceiling_things(r, spots, kinds=('vent', 'smoke', 'speaker', 'sprinkler')):
    """what else is in an office's ceiling: (x, y) of each, the kinds in turn"""
    for i, (x, y) in enumerate(spots):
        {'vent': vent, 'smoke': smoke, 'speaker': speaker, 'sprinkler': sprinkler}[kinds[i % len(kinds)]](r.at(x, y, r.h))


@room('office-dense', 'office', 8.0, .30)
def office_dense(r):
    """the ordinary office: islands of grey desks under rows of tubes, files to the ceiling"""
    r.shell(skin('carpet/matte', '#6f7a80'), skin('paper/matte', '#d9d7cf'), skin('grid/matte', '#dcdcd7'))
    skirting(r, .07, GREY)
    for x in (-2.7, -.9, .9, 2.7):
        for y in (.9, 2.7, 4.5, 6.3):
            troffer(r.at(x, y, r.h), .30, 1.24, 2, 8200, 4700)
    ceiling_things(r, [(-1.8, 1.8), (0, 1.8), (1.8, 1.8), (-1.8, 3.6), (0, 3.6), (1.8, 3.6), (-1.8, 5.4), (0, 5.4), (1.8, 5.4)])
    cassette(r.at(0, 4.5, r.h), .84)
    for x, n, y0 in ((-2.05, 4, 1.3), (.1, 4, 1.5), (2.2, 4, 1.3)):
        island_of_desks(r.at(x, y0), n, 1.12, .68, on=.72, mess=.85)
        q = r.at(x, y0 - .03)                           # the end of the row: a printer's table, plants, boxes
        if x < 0:
            cabinet(q, 1.1, .36, .72, skin('satin', '#bcbebd'), 2)
            plant(q.at(-.35, -.18, .72), .42, 'bush', .08)
            boxes(q, [(.2, -.18, .72, .36, .28, .22, 5)])
        elif x > 1:
            cabinet(q, 1.1, .36, .72, skin('satin', '#bcbebd'), 2)
            papers(q, -.2, -.18, .72, 6)
            for i in range(4):
                q.box(skin('satin', ('#3a78a8', '#c9ccce', '#3a78a8', '#a84a3a')[i]), .12, .42, -.32, -.06, .72 + i * .05, .765 + i * .05)
    # left: a wall of file cupboards; right: notices, coats, a copier; back: whiteboard, door, clock
    for i in range(6):
        file_cupboard(r.left(1.35 + i * .92), .9, 1.85)
    p = r.left(7.2)
    lockers(p, 1.2, 1.8)
    p = r.right(2.4)
    whiteboard(p, 1.9, 1, .95)
    notices(r.right(4.1), -.5, .6, 1.1, 1.9, 13, ('table', 'memo', 'poster', 'calendar'))
    lockers(r.right(6.1), 1.8, 1.05)
    boxes(r.right(6.1),
          [(-.5, -.23, 1.05, .42, .32, .28, 4), (.0, -.22, 1.05, .40, .30, .24, -5), (.5, -.24, 1.05, .36, .3, .3, 3), (-.45, -.23, 1.33, .4, .3, .2, -3)])
    aircon(r.right(4.9, 2.55))
    b = r.back()
    door(b.at(-2.6), .9, 2.05, skin('satin', '#b9bdbb'), GREY, slit=True, window=skin('gloss', '#33393c'), plate=True)
    whiteboard(b.at(-.6), 2.2, 2, .9)
    clock(b.at(-.6, 0, 2.3), .16, 0)
    p = b.at(1.25)
    p.pic('calendar', 0, 1.65, w=.5, k=1)
    poster(p, .55, 1.6, .7, 17)
    printer(b.at(1.15, -.05), .64, 1.12)
    file_cupboard(b.at(2.25), .9, 1.85)
    file_cupboard(b.at(3.13), .85, 1.85)
    bin_(b.at(1.65, -.2), .15, .4, skin('satin', '#4a78a0'))
    exit_lamp(b.at(-2.6, 0, 2.38), .33)
    extinguisher(b.at(-3.25))
    for y in (2.2, 4.6):
        socket(r.right(y + .9, .25))


@room('office-half', 'office', 8.5, .19)
def office_half(r):
    """late: only the lamps at the back are on, a few screens glow in the dark half"""
    r.shell(skin('carpet/matte', '#5d6468'), skin('paper/matte', '#d3d2cb'), skin('grid/matte', '#d6d6d1'))
    skirting(r, .07, GREY)
    for i, x in enumerate((-2.4, 0, 2.4)):
        for j, y in enumerate((.9, 2.7, 4.5, 6.3, 7.8)):
            on = (j == 4) or (j == 3 and i != 0)
            troffer(r.at(x, y, r.h), .30, 1.24, 2, 8600, 4600, on)
    ceiling_things(r, [(-1.2, 1.8), (1.2, 1.8), (-1.2, 3.6), (1.2, 3.6), (-1.2, 5.4), (1.2, 5.4), (1.2, 7.2)])
    for x, y0, n in ((-1.75, 1.5, 4), (1.55, 1.5, 4)):
        island_of_desks(r.at(x, y0), n, 1.25, .72, on=.22, mess=.6, screen_h=.36, nits=260)
    desk(r.at(-.2, 7.35, 0, 180), 1.5, .75, on=True, mess=1, screens=2, nits=230)
    b = r.back()
    for i in range(3):
        file_cupboard(b.at(-3.1 + i * .92), .9, 1.85)
    door(b.at(.35), .9, 2.05, skin('satin', '#b0b5b4'), GREY, slit=True, window=skin('gloss', '#33393c'), plate=True)
    exit_lamp(b.at(.35, 0, 2.36), .33)
    whiteboard(b.at(2.1), 1.9, 1, .95)
    clock(b.at(2.1, 0, 2.25), .15, 0)
    b.pic('calendar', -.42, 1.6, w=.45, k=2)
    for i in range(5):
        p = r.left(1.4 + i * 1.25)
        if i in (1, 3):
            bookcase(p, 1.1, .33, 1.9, 5, WHITE, 'binders')
        elif i == 2:
            whiteboard(p, 1.1, 0, 1.0)
        else:
            lockers(p, 1.1, 1.05)
            boxes(p, [(-.25, -.23, 1.05, .4, .3, .26, 5), (.22, -.22, 1.05, .38, .3, .2, -4)])
    p = r.right(3.0)
    whiteboard(p, 1.8, 2, .95)
    notices(r.right(1.4), -.4, .5, 1.1, 1.8, 8, ('table', 'memo', 'poster'))
    printer(r.right(5.6), .64, 1.12)
    lockers(r.right(7.2), 1.8, 1.8)
    water_server(r.right(4.6))
    plant(r.at(3.2, .75), 1.5, 'bush', .18)
    plant(r.at(.0, 1.2), 1.2, 'palm', .16)


@room('office-lines', 'office', 8.0, .28)
def office_lines(r):
    """a newer one: lines of light under an open white ceiling, wood, plants, a glass room at the back"""
    r.shell(skin('carpet/matte', '#5a6064'), skin('paper/matte', '#d6d5cf'), skin('concrete/matte', '#b9b8b3'), left=skin('concrete/satin', '#a5a39d'))
    skirting(r, .06, DARK, sides='LR')
    for x in (-2.35, 0, 2.35):
        line_light(r.at(x, .5, r.h), 5.6, .075, 6200, 4000, drop=.32, case=DARK)
    duct(r, (-1.2, .45, 2.52), (-1.2, 6.0, 2.52), .12, skin('satin', '#c9c9c4'))
    cable_tray(r.at(1.2, .0, r.h), 6.0, .28, .16)
    for x, y in ((-1.2, 1.2), (-1.2, 3.6), (1.75, 2.4), (1.75, 4.8), (.55, 1.4), (.55, 4.2)):
        sprinkler(r.at(x + .25, y, r.h))
    wood = skin('grain/satin', '#b8946a')
    for x in (-1.75, 1.75):                              # two long tables, people on both sides
        for side in (-1, 1):
            for i in range(3):
                q = r.at(x, 1.7 + i * 1.4, 0, 90 if side > 0 else -90)
                q.box(wood, -.70, .70, -.74, 0, .70, .73, r=.004)
                for s in (-.24, .24) if r.rng.random() < .6 else (0,):
                    monitor(q.at(s * 1.1, -.18, .73, s * -40), .52, None, 170, r.rng.random() < .75, colour=DARK)
                keyboard(q.at(-.02, -.50, .73), skin('satin', '#c9ccce'))
                desk_things(q, .30, .62, -.45, .73)
                office_chair(q.at(r.rng.uniform(-.1, .1), -1.05 - r.rng.uniform(0, .25), 0, 180 + r.rng.uniform(-35, 35)),
                             r.rng.choice(('#3f5a68', '#33363b', '#8a5a3a')), True)
        q = r.at(x, 1.7)
        for y in (-.6, 1.4, 3.4):
            q.box(DARK, -.62, .62, y - .02, y + .02, .60, .70)
            for s in (-.6, .6):
                q.box(DARK, s - .02, s + .02, y - .02, y + .02, 0, .7)
        for y in (-.3, 1.05, 2.5):
            q.box(skin('satin', '#2f3a36'), -.09, .09, y - .3, y + .3, .73, .86)
            plant(q.at(0, y - .15, .80), .34, 'bush', .03)
            plant(q.at(0, y + .15, .80), .30, 'sword', .03)
    # the glass room, its table, its own lamp
    g = r.at(1.2, 6.15)
    glass_wall(g, 4.6, r.h, step=1.15, frost=(.80, 1.55), colour=DARK, door=-1.7)
    t = r.at(1.6, 7.15)
    table(t, 2.2, .85, .72, wood, DARK, 'post')
    for x in (-.8, 0, .8):
        chair(t.at(x, -.42, 0, 180), skin('cloth', '#8a5a3a'), BLACK, style='pad')
    line_light(r.at(1.6, 7.05, r.h), 2.0, .07, 5600, 3500, drop=.55, along=False, case=DARK)
    b = r.back()
    b.box(BLACK, .93, 2.27, -.05, 0, 1.12, 1.88)
    b.pic('slide', 1.6, 1.50, w=1.28, h=.72, y=-.05, k=1, by=lit(6500, 160))
    b.box(wood, -3.6, -1.15, -.03, 0, 0, 2.7, grain=1)    # a pantry against a wooden wall
    q = b.at(-2.35, -.03)
    cabinet(q, 2.2, .55, .92, skin('satin', '#33403d'), 5)
    q.box(skin('semi', '#d2cfc6'), -1.12, 1.12, -.58, 0, .92, .95)
    wall_shelf(q.at(0, 0, 1.55), 2.0, .26, OAK)
    trinkets(q, -.95, .95, -.13, 1.55, .3)
    q.box(BLACK, .45, .75, -.45, -.08, .95, 1.33, r=.01)
    q.box(lamp(3200, 500), .52, .68, -.452, -.44, 1.05, 1.06)
    for i in range(6):
        mug(q, -.3 + i * .1, -.2, .95, r.rng.choice(('#dcd8ce', '#33424a', '#a86a48')))
    for x in (-3.0, -2.35, -1.7):
        pendant(r.at(x, 7.25, r.h), .75, .11, .15, BLACK, 3000, 6000, 160)
    # left: shelves with files and plants; right: pictures, a screen of figures, sofas by the window
    p = r.left(3.3)
    ladder_shelf(p.at(-1.3), 1.2, 1.9, 5)
    ladder_shelf(p.at(0), 1.2, 1.9, 5)
    p.pic('map', 1.75, 1.55, w=1.4)
    p = r.right(3.4)
    p.box(BLACK, -.82, .82, -.05, 0, 1.15, 2.10)
    p.pic('desk', 0, 1.625, w=1.58, y=-.05, k=4, by=lit(6500, 120))
    frame(r.right(5.4, 1.6), 'art', .7, 7)
    cabinet(r.right(1.1), 1.3, .38, .75, skin('grain/satin', '#b8946a'), 3)
    trinkets(r.right(1.1), -.6, .6, -.19, .75, .34)
    for x, y, h, k in ((-3.15, .75, 1.7, 'bush'), (-1.05, 6.6, 1.6, 'broad'), (3.25, 5.75, 1.8, 'palm'), (.0, .95, .9, 'sword')):
        plant(r.at(x, y), h, k, .18)


@room('meeting', 'office', 7.0, .25)
def meeting(r):
    """a meeting room somebody has just left: chairs askew, papers, the last slide still up"""
    walnut = skin('grain/satin', '#7a583c')
    r.shell(skin('carpet/matte', '#54585c'), skin('paper/matte', '#d2cfc7'), skin('paper/matte', '#dcdad4'))
    skirting(r, .07, DARK)
    b = r.back()
    b.box(walnut, -3.6, 3.6, -.03, 0, 0, 2.7, grain=1)
    for x in np.arange(-3.6, 3.61, .6):
        b.box(shade(walnut, .4), x - .004, x + .004, -.032, 0, 0, 2.7)
    b.box(BLACK, -1.32, 1.32, -.09, -.03, .85, 2.32)
    b.pic('slide', 0, 1.585, w=2.56, h=1.40, y=-.09, k=0, by=lit(6500, 260))
    cabinet(b.at(0, -.03), 3.4, .42, .62, skin('satin', '#33363a'), 6)
    papers(b, 1.3, -.25, .62, 5)
    for i in range(4):
        glass(b, -1.45 + i * .1, -.22, .62, .11, .032, '#aebcc0', False)
    b.quad(lamp(3500, 1700), (-3.5, -.10, 2.69), (3.5, -.10, 2.69), (3.5, -.19, 2.69), (-3.5, -.19, 2.69))
    door(b.at(-2.8, -.03), .9, 2.1, walnut, DARK, plate=True)
    # the table along the room, chairs on both sides, one pushed back
    t = r.at(0, 3.6)
    t.box(skin('grain/semi', '#a57f56'), -.75, .75, -1.95, 1.95, .70, .735, r=.01)
    for y in (-1.3, 1.3):
        t.box(DARK, -.32, .32, y - .03, y + .03, 0, .70)
        t.box(DARK, -.5, .5, y - .06, y + .06, 0, .03)
    t.box(DARK, -.10, .10, -.5, .5, .735, .742)
    for side in (-1, 1):
        for i in range(5):
            q = t.at(side * 1.0, -1.56 + i * .78, 0, side * 90 + r.rng.uniform(-22, 22))
            if (i, side) == (1, 1):
                q = t.at(1.75, -1.1, 0, 140)
            office_chair(q, '#2d3036', True)
            if r.rng.random() < .75:
                p = t.at(side * .45, -1.56 + i * .78, .735, side * 90 + 180)
                papers(p, 0, .0, 0, 2)
                if r.rng.random() < .5:
                    laptop(p.at(.05, .1, .003, r.rng.uniform(-10, 10)), r.rng.random() < .6)
                else:
                    glass(p, .22, .12, 0, .11, .032, '#aebcc0', False)
    for y in (-.8, .9):
        for k in range(3):
            t.cyl(skin('gloss', '#8fb0c4'), .02 + k * .07, y, .735, .93, .03, .012, seg=10)
    # ceiling: a long lit field over the table, spots round the walls
    c = r.at(0, 3.6, r.h)
    c.box(WHITE, -.55, .55, -1.9, 1.9, -.09, 0)
    c.quad(lamp(4000, 1900), (-.5, 1.85, -.092), (.5, 1.85, -.092), (.5, -1.85, -.092), (-.5, -1.85, -.092))
    for x in (-2.7, 2.7):
        for y in (.8, 2.4, 4.0, 5.6):
            downlight(r.at(x, y, r.h), 520, 3500, 70, .05)
    slot_vent(r.at(-1.6, 1.6, r.h), 2.2, True)
    slot_vent(r.at(1.6, 1.6, r.h), 2.2, True)
    ceiling_things(r, [(-1.1, 1.0), (1.1, 1.0), (1.1, 6.1), (-1.1, 6.1)], ('speaker', 'smoke', 'sprinkler', 'speaker'))
    # left: a whiteboard and a flip chart; right: glass towards the corridor
    whiteboard(r.left(3.9), 2.6, 2, .8)
    q = r.at(-2.75, 1.25, 0, 60)
    for x in (-.3, .3):
        q.rod(ALU, (x, .0, 0), (x * .7, .05, 1.8), .012, 6)
    q.at(0, .02, .95, 0, -4).pic('memo', 0, .42, w=.66, h=.84, k=0, thick=.02)
    clock(r.left(1.7, 2.2), .16, 0)
    glass_wall(r.right(3.7), 5.4, 2.7, step=1.08, frost=(.85, 1.65), colour=DARK, door=-2.1)
    plant(r.at(3.05, .7), 1.5, 'broad', .19)
    plant(r.at(-3.1, 6.3), 1.6, 'palm', .18)


@room('corridor', 'office', 7.0, .24)
def corridor(r):
    """a floor's corridor behind the windows: doors with plates, glass towards an office still lit, a drinks machine"""
    r.shell(skin('carpet/matte', '#6a625a'), skin('paper/satin', '#d4d0c6'), skin('paper/matte', '#d9d7d0'), back=False)
    skirting(r, .10, DARK, sides='LR')
    r.box(skin('carpet/matte', '#3f444a'), -3.6, 3.6, 2.3, 2.45, 0, .003)
    wall = skin('paper/satin', '#cdc9be')
    b = r.back()
    # the wall opposite: doors in it, and two wide panes; what is seen through them goes on for another three metres
    holes = ((-1.42, .42), (1.62, 3.42))
    x0 = -3.6
    for a, e in holes:
        b.box(wall, x0, a, 0, .10, 0, 2.7)
        b.box(wall, a, e, 0, .10, 0, .62)
        b.box(wall, a, e, 0, .10, 2.34, 2.7)
        x0 = e
    b.box(wall, x0, 3.6, 0, .10, 0, 2.7)
    b.box(DARK, -3.6, 3.6, -.012, 0, 0, .10)
    room_ = r.at(0, r.d + .1)
    room_.quad(skin('carpet/matte', '#54606a'), (-3.6, 0, 0), (3.6, 0, 0), (3.6, 3.4, 0), (-3.6, 3.4, 0))
    room_.quad(skin('grid/matte', '#dcdcd7'), (-3.6, 3.4, 2.7), (3.6, 3.4, 2.7), (3.6, 0, 2.7), (-3.6, 0, 2.7))
    room_.panel(skin('paper/matte', '#d9d7cf'), -3.6, 3.6, 0, 2.7, 3.4)
    for s in (-1, 1):
        room_.box(skin('paper/matte', '#d9d7cf'), s * 3.6 - .01, s * 3.6 + .01, 0, 3.4, 0, 2.7)
    for x in (-2.4, -.5, 1.4, 3.0):
        troffer(room_.at(x, 1.7, 2.7), .30, 1.24, 2, 3600, 4400)
    for x in (-1.9, -.95, .0, .95, 1.9, 2.85):
        file_cupboard(room_.at(x, 3.39), .9, 1.85)
    clock(room_.at(.5, 3.39, 2.25), .16, 0)
    for x in (-1.2, .15, 1.7, 3.05):
        desk(room_.at(x, 1.35, 0, 180), 1.25, .7, on=r.rng.random() < .6, mess=.9, nits=110)
    for (a, e), low in zip(holes, (True, False)):
        for z in (.62, 2.34):
            b.box(DARK, a - .04, e + .04, -.03, .11, z - .025, z + .025)
        for x in np.linspace(a, e, 3):
            b.box(DARK, x - .025, x + .025, -.03, .11, .62, 2.34)
        b.panel(GLASS, a, e, .62, 2.34, .05)
        blind(b.at((a + e) / 2, .16), e - a - .06, 1.86 if low else 1.5, 2.28, skin('satin', '#cfccc2'), .05, 28)
    for x in (-2.35, 1.02):
        door(b.at(x), .88, 2.12, skin('satin', '#5f6a70'), DARK, slit=True, window=lamp(4400, 40))
        q = b.at(x - .60 if x > 0 else x + .62)
        q.box(skin('satin', '#c9cccd'), -.08, .08, -.015, 0, 1.45, 1.57)
        q.box(DARK, -.05, .05, -.016, 0, 1.49, 1.52)
        q.box(BLACK, -.04, .04, -.025, 0, 1.05, 1.2)
        q.box(led('#50ff80', 90), -.012, .012, -.03, 0, 1.12, 1.15)
    # left: the lift, posters, a bench; right: drinks, the hose cupboard with its red lamp, another door
    p = r.left(5.5)
    p.box(skin('steel', '#8a8d8f'), -.62, .62, -.05, 0, 0, 2.25)
    p.box(skin('steel', '#b0b3b5'), -.52, -.004, -.06, 0, 0, 2.12, grain=1)
    p.box(skin('steel', '#b0b3b5'), .004, .52, -.06, 0, 0, 2.12, grain=1)
    p.pic('count', 0, 2.38, w=.34, h=.12, k=0, by=screen(150), thick=.02)
    p.box(STEEL, .78, .88, -.02, 0, .95, 1.25)
    p.box(led('#ffb050', 160), .81, .85, -.024, 0, 1.12, 1.16)
    p = r.left(2.9)
    for x, k in ((-1.15, 17), (-.45, 4), (.35, 13)):
        poster(p, x, 1.55, .78, k)
    extinguisher(r.left(4.35))
    bench(r.left(2.6, 0, .05), 1.6, .45, .42, '#4d5a58', back=False)
    plant(r.at(-3.2, 1.15), 1.6, 'bush', .2)
    q = r.right(2.2)
    vending(q.at(.55), 1.0, 1.83, .72, '#c9cccd', 150)
    vending(q.at(-.52), 1.0, 1.83, .72, '#a8262a', 150)
    bin_(r.right(1.0).at(0, -.2), .17, .7, skin('satin', '#4a78a0'))
    p = r.right(4.1)
    p.box(skin('semi', '#a8262a'), -.36, .36, -.05, 0, .55, 1.85)
    p.box(PAPER, -.2, .2, -.052, 0, 1.55, 1.68)
    p.at(0, -.05, 1.95).ball(lamp(2300, 150), 0, 0, 0, .05, .05, .05, seg=12)
    extinguisher(r.right(4.7))
    door(r.right(5.8), .9, 2.1, skin('satin', '#8a8f90'), DARK, plate=True)
    # ceiling: two lines of light across, spots by the wall, the green lamp in the middle
    for y in (1.1, 3.6):
        line_light(r.at(0, y, r.h), 6.2, .10, 3400, 4200, drop=.03, along=False)
    for x in (-2.7, -.9, .9, 2.7):
        downlight(r.at(x, 6.15, r.h), 380, 3800, 75, .05)
    for x in (-1.8, 1.8):
        vent(r.at(x, 2.4, r.h), .4)
        speaker(r.at(x, 4.1, r.h))
    ceiling_things(r, [(-.6, 2.0), (.6, 4.1), (-.6, 4.1)], ('smoke', 'sprinkler', 'sprinkler'))
    for s in (-.12, .12):
        r.rod(WHITE, (s, 3.9, 2.42), (s, 3.9, 2.7), .008, 6)
    exit_lamp(r.at(0, 3.9, 2.33), .42)


@room('studio', 'office', 7.5, .24)
def studio(r):
    """a design studio: bare ceiling with ducts, brick, big tables, drawings all over a wall"""
    r.shell(skin('concrete/semi', '#8d8a84'), skin('plaster/matte', '#cfccc4'), skin('concrete/matte', '#8f8d88'), left=skin('brick/matte', '#9a5f48'))
    duct(r, (-1.9, .55, 2.36), (-1.9, 7.5, 2.36), .17)
    duct(r, (2.3, .8, 2.46), (2.3, 7.5, 2.46), .11)
    for y in (1.6, 4.2):
        duct(r, (-.6, y, 2.36), (-1.9, y, 2.36), .09)
    cable_tray(r.at(.55, .1, r.h), 7.4, .30, .22)
    for y in (2.0, 4.6, 7.0):
        r.box(skin('concrete/matte', '#848280'), -3.6, 3.6, y - .12, y + .12, 2.5, 2.7)
    for x in (-1.1, 1.35):
        track(r.at(x, .4, 2.52), 6.4)
        for y in (.7, 1.8, 2.9, 4.0, 5.1, 6.2):
            to = (r.rng.uniform(-.7, .7) + (-1.3 if x < 0 else 1.2) * (r.rng.random() < .5), r.rng.uniform(-.2, .8), -1.9)
            track_spot(r.at(x, y, 2.52), to, 1500, 3500, 48)
    # the wall of drawings, a shelf of samples, the door
    b = r.back()
    pinboard(b.at(.55), 4.4, 1.55, .85)
    for x in (-1.0, .5, 2.0):
        track_spot(r.at(x, 5.9, 2.52), (0, 1.55, -.95), 420, 3500, 64)
    cabinet(b.at(.55), 4.4, .42, .72, skin('grain/satin', '#b8946a'), 0, 3)
    for x, k in ((-1.2, 5), (.1, 6), (1.5, 4)):
        piles(b.at(x + .5), -.30, .30, -.38, -.05, .72, .21, .28, (2, k * 2))
    door(b.at(-2.6), .95, 2.1, skin('satin', '#33363a'), DARK, pane=True, window=skin('gloss', '#1c2226'))
    # two big tables: screens, models, samples, stools
    for x, y in ((-1.5, 2.1), (1.35, 2.5)):
        t = r.at(x, y)
        t.box(skin('grain/satin', '#c2a077'), -.62, .62, 0, 2.6, .72, .755, r=.004)
        for yy in (.25, 2.35):
            for s in (-1, 1):
                t.rod(BLACK, (s * .5, yy, .72), (s * .42, yy - .15, 0), .016, 6)
                t.rod(BLACK, (s * .5, yy, .72), (s * .42, yy + .15, 0), .016, 6)
        for i, (sx, sy) in enumerate(((-1, .55), (1, .95), (-1, 1.95), (1, 2.1))):
            q = t.at(sx * .60, sy, .755, 90 * sx)              # (the user sits outside, looking inwards)
            monitor(q.at(0, -.30), .62, (3 + i * 4) % 12, 170, r.rng.random() < .85, colour=skin('satin', '#c9ccce'))
            keyboard(q.at(0, -.08), skin('satin', '#c9ccce'))
            if i % 2:
                stool(t.at(sx * 1.05, sy + r.rng.uniform(-.15, .15)), .48, .17, OAK, BLACK, 'legs')
            else:
                office_chair(t.at(sx * 1.05, sy, 0, 90 * sx + r.rng.uniform(-30, 30)), '#8a5a3a', True)
        q = t.at(0, 1.35, .755)                               # a white model of houses on its board
        q.block(PAPER, 0, 0, 0, .52, .62, .02)
        for _ in range(14):
            q.block(skin('matte', '#dedbd2'), r.rng.uniform(-.2, .2), r.rng.uniform(-.25, .25), .02, r.rng.uniform(.04, .10), r.rng.uniform(.04, .10),
                    r.rng.uniform(.05, .26))
        papers(t, .1, .35, .755, 7, .30, .42)
        desk_things(t, -.4, .3, .15, .755)
        for k in range(5):
            t.rod(PAPER, (-.25 + k * .06, 2.45, .78 + (k % 2) * .05), (.45 + k * .02, 2.52, .78 + (k % 2) * .05), .022, 8)
    # left: shelves on the brick; right: rolls, books, a bench by the window
    p = r.left(2.6)
    for z in (1.15, 1.55, 1.95):
        wall_shelf(p.at(0, 0, z), 2.6, .26, skin('grain/satin', '#8a6440'))
        trinkets(p, -1.25, -.2, -.13, z, .32)
        books(p, -.1, 1.2, -.23, z, .34, rows=((.18, .25), (.20, .29), (.21, .27)))
    p = r.left(5.4)
    frame(p.at(0, 0, 1.55), 'art', .8, 5, BLACK)
    frame(p.at(.95, 0, 1.55), 'art', .8, 7, BLACK)
    p = r.right(3.1)
    bookcase(p.at(-.95), 1.8, .34, 2.1, 6, skin('grain/satin', '#c2a077'), 'mixed')
    bookcase(p.at(.95), 1.8, .34, 2.1, 6, skin('grain/satin', '#c2a077'), 'mixed')
    q = r.at(3.2, .95)
    q.cyl(skin('weave/matte', '#8d6d45'), 0, 0, 0, .5, .19, seg=20)
    for k in range(9):
        a = k * .7
        q.rod(PAPER, (.08 * math.cos(a), .08 * math.sin(a), .1), (.15 * math.cos(a), .15 * math.sin(a), r.rng.uniform(.8, 1.15)), .028, 8)
    plant(r.at(-3.1, 1.0), 1.9, 'broad', .22)
    plant(r.at(-3.1, 6.7), 1.7, 'bush', .2)
    for x in (-1.5, 1.35):
        for y in (2.7, 4.1):
            pendant(r.at(x, y, r.h), .72, .19, .16, skin('semi', '#2c3a36'), 3000, 6500, 330)


@room('classroom', 'office', 8.0, .31)
def classroom(r):
    """a cram school after the last lesson: rows of narrow desks, slips with the names of those who passed"""
    r.shell(skin('vinyl/semi', '#b9b3a4'), skin('paper/matte', '#d9d6cc'), skin('worm/matte', '#dcdad3'))
    skirting(r, .08, GREY)
    for x in (-2.4, 0, 2.4):
        light_row(r.at(x, .3, r.h), 7.0, 5, w=.18, nits=5200, t=4900, gap=.18, drop=.06)
    b = r.back()
    b.box(skin('satin', '#8a8f8e'), -2.55, 2.55, -.02, 0, .82, 2.14)
    b.box(ALU, -2.5, 2.5, -.03, 0, .86, 2.10)
    b.pic('white', -1.23, 1.48, w=2.44, h=1.22, y=-.03, k=0, by='prints/semi')
    b.pic('white', 1.23, 1.48, w=2.44, h=1.22, y=-.03, k=1, by='prints/semi')
    b.box(ALU, -2.5, 2.5, -.12, -.02, .83, .86)
    for i in range(15):
        b.at(-2.45 + i * .245, -.004, 2.40, 0, 0, r.rng.uniform(-1.5, 1.5)).pic('slip', 0, 0, h=.40, k=i)
    clock(b.at(1.65, 0, 2.38), .16, 0)
    speaker_box(b.at(2.3, 0, 2.28))
    p = b.at(-3.05)
    door(p, .85, 2.0, skin('satin', '#9aa39c'), GREY, pane=True, window=skin('gloss', '#5a686c'))
    q = r.at(-.3, 6.75, 0, 180)                            # the teacher's table
    table(q, 1.3, .55, .92, skin('grain/semi', '#a88a62'), skin('grain/satin', '#a88a62'), 'panel')
    papers(q, .2, 0, .92, 5)
    piles(q, -.55, -.1, -.2, .2, .92, .19, .27, (2, 7))
    # five rows of desks for two, stacking chairs, a few things left behind
    for i, y in enumerate((1.25, 2.3, 3.35, 4.4, 5.45)):
        for x in (-2.2, 0, 2.2):
            t = r.at(x + r.rng.uniform(-.04, .04), y + r.rng.uniform(-.04, .04), 0, r.rng.uniform(-1.5, 1.5))
            t.box(skin('grain/semi', '#c4ab84'), -.80, .80, -.21, .21, .69, .715, r=.004)
            t.box(shade(CREAM, .7), -.76, .76, .16, .18, .40, .69)
            for s in (-.74, .74):
                t.rod(ALU, (s, -.16, 0), (s, -.16, .69), .013, 6)
                t.rod(ALU, (s, .16, 0), (s, .16, .69), .013, 6)
            for s in (-.38, .38):
                if r.rng.random() < .93:
                    pipe_chair(t.at(s + r.rng.uniform(-.05, .05), -.16 - r.rng.uniform(.0, .22), 0, 180 + r.rng.uniform(-14, 14)), '#4a6a86')
                if r.rng.random() < .3:
                    papers(t, s, 0, .715, 2, .19, .26)
                if r.rng.random() < .15:
                    boxes(t, [(s, .02, .715, .12, .08, .05, 10)])
    # the walls: more slips, timetables, a map, an air conditioner; windows to the corridor on the right
    p = r.left(3.6)
    p.pic('map', -1.75, 1.60, w=1.45)
    for i in range(14):
        p.at(-.75 + i * .24, -.004, 2.12 - .02 * (i % 2), 0, 0, r.rng.uniform(-1.5, 1.5)).pic('slip', 0, 0, h=.50, k=i + 3)
    for x, k in ((-.55, 0), (0, 1), (.6, 0)):
        p.pic('table', x, 1.42, h=.62, k=k)
    poster(p, 1.25, 1.42, .74, 17)
    poster(p, 1.9, 1.42, .74, 13)
    aircon(r.left(6.9, 2.52), 1.0)
    p = r.right(3.3)
    for x in (-1.6, .5):
        window(p.at(x), 1.75, .85, 1.25, 2, skin('satin', '#b9bdbb'), skin('gloss', '#4a5658'))
    notices(p, 1.75, 2.6, 1.15, 2.1, 11, ('table', 'memo', 'poster', 'slip'))
    bookcase(r.right(6.4), 1.7, .3, 1.35, 4, skin('grain/satin', '#c4ab84'), 'books')
    r.right(6.4).pic('sign', 0, 1.55, w=.8, k=19, thick=.02)
    cassette(r.at(-1.2, 3.9, r.h))
    projector(r.at(0.0, 4.95, r.h), .3)
    ceiling_things(r, [(1.2, 2.2), (1.2, 3.9), (-1.2, 1.9), (1.2, 5.8)], ('smoke', 'vent', 'speaker', 'smoke'))
    exit_lamp(b.at(-3.05, 0, 2.28), .3)


@room('clinic', 'office', 7.0, .32)
def clinic(r):
    """a doctor's waiting room: soft colours, benches in rows, the desk with its window, a television"""
    r.shell(skin('planks/semi', '#c4a880'), skin('paper/satin', '#dcd9cf'), skin('paper/matte', '#dcdbd5'), back=skin('paper/satin', '#cfd8cf'))
    wood = skin('grain/satin', '#c0a078')
    for w_ in (r.left(3.3), r.right(3.3), ):                    # a rail and a coloured band along the walls
        w_.box(skin('satin', '#a9bfae'), -3.7, 3.7, -.012, 0, 0, .92)
        w_.box(wood, -3.7, 3.7, -.05, -.01, .84, .93, r=.01)
        w_.box(wood, -3.7, 3.7, -.02, 0, 0, .08)
    skirting(r, .08, wood, sides='B')
    for x in (-2.2, 0, 2.2):
        for y in (1.0, 2.9, 4.8):
            panel_light(r.at(x, y, r.h), .6, .6, 3400, 4200)
    b = r.back()
    # reception: a long counter with an open window into the office behind it
    p = b.at(-1.2)
    p.box(wood, -2.0, 2.0, -.62, 0, 0, .98, grain=1)
    p.box(skin('semi', '#dcd9d0'), -2.05, 2.05, -.68, .0, .98, 1.02, r=.005)
    p.box(lamp(3500, 700), -1.95, 1.95, -.625, -.5, .06, .08)
    p.box(wood, -2.0, 2.0, -.36, 0, 2.08, 2.7)
    p.pic('sign', -1.0, 2.38, w=1.1, y=-.36, k=12, thick=.03, by=lit(4500, 210))
    p.pic('sign', .75, 2.38, w=1.1, y=-.36, k=23, thick=.03, by=lit(4500, 210))
    for i in range(5):                                          # card files behind the clerk
        q = p.at(-1.6 + i * .8)
        bookcase(q.at(0, 0, 1.02), .78, .24, 1.05, 3, WHITE, 'binders')
    p.quad(lamp(4200, 1600), (-1.9, -.10, 2.075), (1.9, -.10, 2.075), (1.9, -.22, 2.075), (-1.9, -.22, 2.075))
    for x in (-1.2, .5):
        monitor(p.at(x, -.34, .98, 180), .46, 2, 120)
    q = p.at(0, -.52, 1.02)
    q.pic('memo', -.35, .09, w=.15, k=5)
    flowers(q, 1.55, .05, .16, .09, .24, '#e6b8c0', 22, .026)
    q.cyl(skin('gloss', '#c9d3d0'), 1.55, .05, 0, .18, .045, .055, seg=12)
    q.block(WHITE, .3, .0, 0, .24, .17, .06)
    q.block(PAPER, .3, .0, .06, .21, .14, .02)
    door(b.at(1.65), .95, 2.1, wood, WHITE, slit=True, window=lamp(4300, 130))
    b.pic('sign', 1.65, 2.36, w=.62, k=22, thick=.02)
    door(b.at(2.95), .95, 2.1, wood, WHITE, slit=True, window=lamp(4300, 130))
    b.pic('sign', 2.95, 2.36, w=.62, k=12, thick=.02)
    # benches facing the desk, one along each wall
    for y, x0 in ((2.0, -.55), (3.35, -.55)):
        for k in range(2):
            bench(r.at(x0 + (k - .5) * 1.95, y, 0, 180), 1.8, .45, .42, '#8fb0a4' if k else '#d8a98a')
    bench(r.left(2.5, 0, .06), 2.4, .45, .42, '#8fb0a4')
    bench(r.right(1.5, 0, .06), 1.8, .45, .42, '#d8a98a')
    # left: posters, a rack of leaflets; right: television, children's corner, water
    p = r.left(3.2)
    for x, k in ((-1.7, 4), (-1.05, 17), (-.4, 12), (.25, 16)):
        poster(p, x, 1.62, .78, k)
    p.pic('table', 1.05, 1.62, h=.78, k=2)
    frame(r.left(5.4, 1.65), 'art', .75, 2, OAK)
    rack = r.left(4.75)
    for j in range(4):
        rack.box(ALU, -.4, .4, -.14 + j * .02, 0, .95 + j * .27, .97 + j * .27)
        for i in range(5):
            leaflet(rack.at(-.32 + i * .16, -.10 + j * .02, .97 + j * .27, 0, -9), .14, .22)
    p = r.right(4.0)
    tv(p.at(0, -.03, 1.35), 1.15, 1, 190, foot=False)
    p = r.right(2.2)
    notices(p, -.7, .75, 1.2, 1.9, 9, ('kids', 'poster', 'memo'))
    water_server(r.right(5.2))
    q = r.at(2.75, 3.3)                                       # the children's corner
    q.pic('rug', 0, 0, w=1.5, h=1.5, y=.004, k=3, flat=True, thick=.01)
    toys(q, -.6, .6, -.6, .6, 11)
    low_table(q.at(.15, .1), .7, .5, .36, skin('semi', '#d9b46a'))
    basket(q.at(.5, -.45), .4, .3, .22)
    bookcase(r.right(3.0), .9, .28, .8, 2, wood, 'books')
    plant(r.at(-3.15, .75), 1.6, 'bush', .2)
    plant(r.at(3.2, 6.55), 1.6, 'broad', .19)
    plant(r.at(-3.2, 6.1), 1.2, 'sword', .17)
    umbrella = r.at(3.2, .75)
    umbrella.cyl(DARK, 0, 0, 0, .5, .13, .15, seg=16)
    for k in range(4):
        a = k * 1.7
        umbrella.rod(skin('cloth', ('#262528', '#33537a', '#c9ccce', '#8a2f26')[k]), (.05 * math.cos(a), .05 * math.sin(a), .1),
                     (.10 * math.cos(a), .10 * math.sin(a), .85), .022, 7)
    for x in (-1.1, 1.1):
        vent(r.at(x, 1.95, r.h), .4)
        speaker(r.at(x, 3.85, r.h))
    ceiling_things(r, [(-1.1, 5.7), (1.1, 5.7)], ('smoke', 'sprinkler'))
    exit_lamp(b.at(3.42, 0, 2.52), .28)
