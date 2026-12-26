"""
What a shop has standing at its window: five pieces side by side, each as wide as `WIDE`, between the glass and `DEEP` m behind it, two sets a
shop (`FRONTS`). The rooms themselves begin behind that. Which piece stands there is a throw of the front's dice in the game (`rooms/fronts.ts`
`displayOf`), and none does where the door is; so each is a group of its own like the people (`shop_models.py`), and the pictures of the
distance have them on cards of their own (`interiors.py`, `card`).

A piece is drawn by (r, x, k): the room's pen, the middle of its place, which of the five it is. y runs into the room: what looks at the
street has its back at y = `DEEP` and its front at -y, as everything of `room_parts.py`.
"""
import math

import numpy as np

import rooms_people
from room_kit import Room, glow, lamp, led, lit, screen, skin
from room_parts import *        # noqa: F401,F403

PIECES, WIDE, DEEP = 5, 1.12, .62
GROUP = 8                   # the first piece's group in the first set; the second set's come after the first's
CARD = (5.6, 1.9)           # m: what a set's card shows


def sat(r, who, x, y, turn, up=0.0):
    """somebody who belongs to the piece (`rooms_people.py` puts him there)"""
    r.folk.append((who, x, y, turn, 1, up))


# ------------------------------------------------------------------------------------------------ goods of a day

def racks(r, x, k):
    """papers and magazines for those who read them inside: from the street one sees the racks' backs and the readers' faces"""
    if k == 4:
        return convenience(r, x, 1)
    p, q = r.at(x, .14), r.facing(x, .17)
    p.box(skin('satin', '#d6d9da'), -.545, .545, 0, .02, .06, 1.16)
    for z in (.42, .79):
        p.box(skin('satin', '#b4b8ba'), -.545, .545, -.004, 0, z, z + .012)
    for s in (-1, 1):
        p.box(skin('satin', '#7d8284'), s * .545 - .012, s * .545 + .012, -.02, .30, 0, 1.24)
    magazines(q, 1.06, 3, 1.18, .36)
    x0 = -.5
    while x0 < .40:                                         # what stands in the uppermost row looks over the edge
        w, h = r.rng.uniform(.19, .23), r.rng.uniform(.25, .30)
        leaflet(q.at(x0 + w / 2, -.05, 1.02, r.rng.gauss(0, 1.5), -9), w, h)
        x0 += w + r.rng.uniform(0, .03)
    if k in (1, 3):
        sat(r, ('reader', 'looker_m')[k // 2], x + r.rng.uniform(-.12, .12), .92, r.rng.uniform(-14, 14))
    elif r.rng.random() < .6:
        p.pic('poster', r.rng.uniform(-.2, .2), .66, h=.80, y=-.006, k=(2, 5, 9, 0, 12)[k])


def convenience(r, x, k):
    """a copier, drinks by the box, ices in their chest"""
    if k == 0:
        printer(r.facing(x, .02).at(0, 0, 0, 0, 0, 0, .92))
    elif k == 1:
        for i, (n, h) in enumerate(((4, .29), (3, .24))):
            packs(r.at(x - .27 + i * .55, .16), 1, 1, n, .50, .36, h, 'carton', i * 7 + 3, missing=0)
            r.at(x - .27 + i * .55, .15, n * h + .12).pic('pop', 0, 0, w=.30, k=3 * i, thick=.004)
    elif k == 2:
        p = r.at(x, .16)
        p.box(skin('semi', '#e2e6e6'), -.53, .53, 0, .50, .05, .78, r=.03)
        p.pic('sign', 0, .44, w=.94, h=.24, y=-.002, k=1, by=lit(6000, 130))
        p.box(skin('satin', '#4a90b8'), -.54, .54, -.005, .505, .78, .86, r=.02)
        for i in range(5):
            for j in range(3):
                q = Stock(p)
                q.put('box', q.cell('carton'), -.40 + i * .20, .10 + j * .15, .80, .17, .12, r.rng.uniform(.04, .08))
                q.out()
        p.quad(GLASS, (-.51, .01, .885), (.51, .01, .885), (.51, .49, .885), (-.51, .49, .885))
    else:
        racks(r, x, k)


def bulk(r, x, k):
    """what a chemist sells by the armful, piled up, with its price on it"""
    p = r.at(x, .12 + (k % 2) * .05)
    p.box(skin('satin', '#33567a' if k % 2 else '#a8322e'), -.52, .52, 0, .46, 0, .13)
    kind = ('tissue', 'wash', 'tissue', 'water', 'wash')[k]
    if kind == 'tissue':
        packs(p.at(0, .02, .13), 4, 2, 7 - k // 2, .245, .20, .125, 'carton', 5 + k * 3, missing=.5)
    elif kind == 'water':
        packs(p.at(0, .02, .13), 3, 1, 4, .33, .40, .29, 'carton', 21, missing=.5)
    else:
        s = Stock(p)
        for row in range(3):
            z = .13 + row * .31
            c = s.cell('pump', k + row * 5)
            for i in range(8):
                for j in range(2):
                    if row < 2 or r.rng.random() < .7:
                        s.put('bag', c, -.45 + i * .128, .10 + j * .17, z, .12, .09, .27, r.rng.gauss(0, 3))
            p.box(skin('satin', '#c9ccce'), -.52, .52, .02, .40, z + .285, z + .30)
        s.out()
    top = {'tissue': .13 + .125 * (7 - k // 2), 'water': 1.29, 'wash': 1.06}[kind]
    q = p.at(r.rng.uniform(-.15, .15), .10, top - .10, r.rng.uniform(-4, 4))
    q.rod(ALU, (0, 0, 0), (0, 0, .30), .006, 4)
    q.pic('pop', 0, .38, w=.42, k=(0, 3, 2, 5, 3)[k], thick=.006)
    if k in (1, 4):
        p.pic('pop', -.25, .5, w=.30, y=-.006, k=2, thick=.004)


def chemist(r, x, k):
    """small shelves that look at the street; a wire basket of things that must go"""
    if k in (1, 3):
        bargain_bin(r.at(x, .10), .92, .50, .72, n=26)
    else:
        p = r.at(x, .52)
        shelves(p, 1.08, 1.36, [['pump', 'pouch'], ['pump', 'jar'], ['medicine', 'carton'], ['medicine', 'jar']], levels=4, d=.38, back=WHITE, rows=1)
        for i in range(3):
            p.at(-.34 + i * .33, -.24, 1.40).pic('pop', 0, .10, w=.24, k=r.rng.randrange(18), thick=.003)


def ledge(r, x, k):
    """a board along the window to eat at"""
    wood = skin('grain/semi', '#a8743f')
    p = r.at(x, .14)
    p.box(wood, -.56, .56, 0, .34, .96, 1.0)
    p.box(shade(wood, .55), -.56, .56, .0, .03, .84, .96)
    if k % 2 == 0:
        p.box(shade(wood, .5), -.03, .03, .05, .30, 0, .96)
    table_kit(p.at(0, 0, 0, 180), .30 if k % 2 else -.30, -.12, 1.0)
    for s in (-1, 1):
        stool(r.at(x + s * .28 + r.rng.uniform(-.04, .04), .74 + r.rng.uniform(-.03, .05)), .64, .165, RED)
    if k in (0, 3):
        sat(r, 'eater_b' if k else 'eater_a', x - .28, .80, 0, .19)
        bowl(p, -.28, .22, 1.0, .10, .08, '#a8322a', '#b8742e')
    if k == 2:
        p.pic('menu', 0, .55, h=.55, y=-.01, k=1, thick=.01)


def backroom(r, x, k):
    """crates, a plant, a chair for those who wait"""
    if k in (0, 3):
        p = r.at(x, .14)
        for i in range(2):
            for j in range(3 - i):
                q = p.at(-.25 + i * .50, .0, j * .30, r.rng.uniform(-3, 3))
                q.box(skin('satin', ('#a8622a', '#2f5a8a')[(i + k) % 2]), -.22, .22, 0, .34, .01, .29, r=.02)
                for h in (.08, .16):
                    q.box(DARK, -.17, .17, -.003, .01, h, h + .045)
                if j == 2 - i:
                    for a in range(8):
                        bottle(q, -.15 + (a % 4) * .10, .09 + (a // 4) * .15, .04, .29, .032, '#3a2412', None)
    elif k == 1:
        plant(r.at(x - .15, .40), 1.35, 'bush', .17)
        q = r.at(x + .34, .32)                              # umbrellas
        q.cyl(skin('steel', '#8a8c8e'), 0, 0, 0, .46, .12, seg=14)
        for i in range(4):
            a = r.rng.random() * 6.283
            q.tube(skin('satin', r.rng.choice(('#24262b', '#d8dcdc', '#33567a'))), [(.03 * math.cos(a), .03 * math.sin(a), .05), (.07 * math.cos(a), .07 * math.sin(a), .55), (.10 * math.cos(a), .10 * math.sin(a), .80)], [.018, .026, .008], 6)
    else:
        for s in (-1, 1):
            chair(r.facing(x + s * .27, .22), skin('grain/satin', '#6a4a2c'), cushion=skin('cloth', '#7a2a22'))
        if k == 2:
            sat(r, 'guest_m', x + .27, .42, 180)


def sake(r, x, k):
    """bottles on a board before the window, a lit paper behind them"""
    wood = skin('grain/satin', '#4a3322')
    p = r.at(x, .12)
    p.box(wood, -.56, .56, 0, .30, .84, .88)
    p.box(shade(wood, .8), -.56, .56, .24, .28, 0, .84)
    lattice(p.at(0, .24), -.55, .55, .05, .82, skin('grain/satin', '#6f4b2e'), .10, .03, .02)
    bottles(p, -.50, .50, .11, .88, (.38, .42), .052)
    if k % 2:
        p.at(0, .20, 1.36).pic('noren', 0, .30, w=1.0, k=1)
    for i in range(3):
        p.at(-.34 + i * .34, .26, 1.58, 0, 0, r.rng.uniform(-2, 2)).pic('strip', 0, 0, h=.36, k=r.rng.randrange(20))


def casks(r, x, k):
    """straw-bound casks of sake one on the other; a lantern before them"""
    if k in (1, 4):
        ledge_ = skin('grain/satin', '#5a3d28')
        p = r.at(x, .16)
        p.box(ledge_, -.54, .54, 0, .40, .0, .46)
        plant(p.at(-.30, .2, .46), .55, 'sword', .11)
        lantern(p.at(.22, .16, 1.62), .19, .52, '#d03a20', 60)
        p.rod(BLACK, (.22, .16, 1.60), (.22, .16, 2.75), .004, 3)
        return
    straw = skin('rush/matte', '#c9b07a')
    for z, n in ((0, 2), (.50, 2), (1.0, 1)):
        for i in range(n):
            p = r.at(x + (i - (n - 1) / 2) * .53, .38, z)
            p.turn(straw, 0, 0, 0, [(.20, 0), (.25, .06), (.255, .24), (.25, .42), (.20, .48), (0, .48)], 16)
            for h in (.07, .40):
                p.tube(skin('cloth', '#8a6f42'), [(.262 * math.cos(a), .262 * math.sin(a), h) for a in [2 * math.pi * j / 14 for j in range(15)]], .010, 4)
            p.pic('noren', 0, .24, w=.34, h=.20, y=-.262, k=1)


def bar(r, x, k):
    """a high board along the window with stools, somebody with his cup"""
    wood = skin('grain/semi', '#8f6238')
    p = r.at(x, .13)
    p.box(wood, -.56, .56, 0, .38, 1.0, 1.04)
    p.box(BLACK, -.56, .56, .02, .05, .92, 1.0)
    if k % 2 == 0:
        for s in (-.5, .5):
            p.rod(BLACK, (s, .19, 0), (s, .19, 1.0), .018, 6)
    for s in (-1, 1):
        stool(r.at(x + s * .28, .80 + r.rng.uniform(-.04, .06)), .68, .16, skin('grain/satin', '#a8764a'), BLACK, 'legs')
    if k in (0, 3):
        sat(r, ('guest_w', 'eater_a')[k // 2], x + .28, .86, 0, .23)
        mug(p, .28, .16, 1.04)
    if k == 1:
        sat(r, 'guest_m', x - .28, .86, 0, .23)
        laptop(p.at(-.28, .20, 1.04, 180))
        mug(p, -.02, .24, 1.04)
    if k in (2, 4):
        plant(p.at(-.3, .18, 1.04), .30, 'trail', .06)
        for i in range(3):
            q = p.at(.16, .19, 1.04 + i * .022, r.rng.uniform(-8, 8))
            q.box(skin('satin', ('#a8685a', '#5a7a80', '#d8c9a4')[i]), -.10, .10, -.07, .07, 0, .02)


def corner(r, x, k):
    """small tables at the window, plants between them, the day's board on its easel"""
    if k in (0, 3):
        round_table(r.at(x, .40), .29, .72, skin('grain/semi', '#b98a55'))
        mug(r, x - .1, .34, .72)
        plate(r, x + .1, .44, .72, .08)
        for s in (-1, 1):
            chair(r.at(x + s * .46, .42, 0, -90 * s), skin('grain/satin', '#6a4a2c'), BLACK)
        if k:
            sat(r, 'guest_w', x - .48, .42, 90)
    elif k == 2:
        p = r.at(x, .30, 0, 0, -7)
        for s in (-1, 1):
            p.rod(OAK, (s * .30, 0, 0), (s * .22, 0, 1.36), .016, 5)
        p.rod(OAK, (0, .45, 0), (0, .05, 1.34), .014, 5)
        p.pic('chalk', 0, .84, w=.66, h=.86, y=-.02, k=0, thick=.02)
    else:
        plant(r.at(x - .22, .40), (1.45, 1.15)[k // 4], ('palm', 'broad')[k // 4], .17)
        plant(r.at(x + .28, .34), .62, 'sword', .12)


WEARS = (('#2c2e33', '#8a7a62'), ('#c9bfa8', '#2f3a4a'), ('#7a2f2c', '#24262b'), ('#dcd8cc', '#54606a'), ('#3f5245', '#c2b28c'), ('#a8763a', '#33302b'), ('#54677c', '#d8d2c4'))


def dummies(r, x, k):
    """the season on a step before a hanging of cloth: tailors' dummies, bags at their feet"""
    p = r.at(x, .10)
    p.box(skin('grain/satin', '#b9a184'), -.56, .56, 0, .60, 0, .13)
    n = (1, 2, 1, 2, 1)[k]
    for i in range(n):
        a, b = WEARS[(k * 2 + i) % len(WEARS)]
        torso(p.at((i - (n - 1) / 2) * .56 + (.0 if n > 1 else -.12), .30, .13, r.rng.uniform(-22, 22)), 1.62, a, b)
    if n == 1:
        q = p.at(.32, .30, .13)
        q.box(skin('grain/satin', '#7a5a3c'), -.18, .18, -.16, .16, 0, .42)
        if k == 2:
            folded(q, 0, 0, .42, 5, .28, .28)
        else:
            q.box(skin('skin', '#5a3422'), -.14, .14, -.06, .06, .42, .62, r=.03)
            q.tube(skin('skin', '#5a3422'), [(-.07, 0, .61), (-.05, 0, .74), (.05, 0, .74), (.07, 0, .61)], .009, 5)


def hangers(r, x, k):
    """rails across the window, piles on a table"""
    if k in (0, 2, 4):
        clothes_rack(r.at(x, .40), 1.02, 1.42, BLACK if k else CHROME)
    elif k == 1:
        p = r.at(x, .38)
        table(p, 1.0, .5, .74, skin('grain/semi', '#c2a27a'), BLACK, 'frame')
        for i in range(3):
            folded(p, -.33 + i * .33, 0, .74, r.rng.randint(4, 8), .27, .34)
        p.at(0, -.22, .76).pic('pop', 0, .10, w=.18, k=7, thick=.003)
    else:
        for s in (-1, 1):
            a, b = WEARS[(3 + s) % len(WEARS)]
            torso(r.at(x + s * .27, .36, 0, s * 12), 1.60, a, b, BLACK)


def covers(r, x, k):
    """new books and papers with their faces to the street"""
    p = r.at(x, .56)
    wood = skin('grain/satin', '#8a6440')
    p.box(wood, -.55, .55, -.03, 0, 0, 1.42)
    for s in (-1, 1):
        p.box(wood, s * .54 - .012, s * .54 + .012, -.42, 0, 0, 1.42)
    p.box(wood, -.54, .54, -.42, 0, 0, .26)
    for i in range(4):
        z, y = .28 + i * .29, -.40 + i * .095
        p.box(wood, -.54, .54, y - .012, y + .09, z - .02, z)
        x0 = -.52
        while x0 < .36:
            w, h = r.rng.uniform(.15, .22), r.rng.uniform(.21, .27)
            for j in range(2):
                leaflet(p.at(x0 + w / 2, y + .035 + j * .014, z + j * .01, r.rng.gauss(0, 1.2), -13), w, h)
            x0 += w + r.rng.uniform(.008, .03)
    if k % 2 == 0:
        p.at(0, -.05, 1.43).pic('sign', 0, .11, w=.84, h=.20, k=(8, 0, 21)[k // 2], thick=.01)


def stalls(r, x, k):
    """tables of piled books, a poster on its stand"""
    if k == 2:
        p = r.at(x, .30, 0, 0, -5)
        p.box(ALU, -.40, .40, 0, .02, .10, 1.52)
        p.pic('poster', 0, .82, h=1.32, y=-.003, k=11)
        p.rod(ALU, (-.3, .3, 0), (-.3, .02, 1.2), .01, 4)
        p.rod(ALU, (.3, .3, 0), (.3, .02, 1.2), .01, 4)
        return
    p = r.at(x, .12)
    p.box(skin('grain/satin', '#96703f'), -.54, .54, 0, .50, 0, .60, grain=1)
    piles(p, -.52, .52, .02, .48, .60, high=(3, 12))
    for i in range(2):
        q = p.at(-.26 + i * .5, .10, .74)
        q.rod(ALU, (0, 0, 0), (0, 0, .22), .005, 4)
        q.pic('pop', 0, .30, w=.24, k=r.rng.randrange(18), thick=.004)


def bottles_row(r, x, k):
    """a hairdresser's window: green things, a shelf of bottles, the prices"""
    if k in (0, 4):
        plant(r.at(x, .40), 1.7 if k else 1.4, 'palm' if k else 'broad', .20)
        plant(r.at(x + (.38 if k == 0 else -.38), .30), .5, 'trail', .10)
    elif k == 2:
        p = r.at(x, .30)
        p.box(BLACK, -.02, .02, -.02, .02, 0, 1.0)
        p.box(BLACK, -.18, .18, -.16, .16, 0, .02)
        p.at(0, -.03, 1.22, 0, -6).pic('chalk', 0, 0, w=.50, h=.62, k=3, thick=.015)
        flowers(r, x + .36, .34, .74, .14, .44, '#e6dccb', 18, .035)
        r.cyl(skin('gloss', '#8fa0a4'), x + .36, .34, .60, .84, .06, .07, seg=12)
        r.box(OAK, x + .2, x + .52, .18, .50, 0, .60)
    else:
        p = r.at(x, .46)
        for s in (-1, 1):
            p.box(OAK, s * .50 - .015, s * .50 + .015, -.26, 0, 0, 1.30)
        for i, z in enumerate((.18, .55, .92, 1.28)):
            p.box(OAK, -.50, .50, -.26, 0, z - .024, z)
            if i < 3:
                s = Stock(p)
                s.shelf(-.47, .47, -.22, z, .33, ['pump', 'pump', 'jar'], 1, .85, .16)
                s.out()
        plant(p.at(-.2, -.13, 1.28), .32, 'trail', .06)
        q = Stock(p)
        for i in range(4):
            q.put('pump', q.cell('pump', 7), .08 + i * .10, -.12, 1.28, .075, .075, .21)
        q.out()


def waiting(r, x, k):
    """a sofa with its back to the street, magazines, a lamp"""
    if k in (1, 3):
        sofa(r.facing(x, .14), 1.08, .72, ('#5a4a3c', '#7d7f7c')[k // 2], seats=2, legs=BLACK, leather=k == 1)
        if k == 1:
            sat(r, 'guest_w', x - .22, .50, 180)
        else:
            cushion(r.at(x + .2, .42, .58, 10), .38, '#a8683c')
    elif k == 2:
        p = r.at(x, .36)
        table(p, .8, .42, .46, skin('grain/semi', '#c2a27a'), BLACK, 'frame')
        for i in range(4):
            p.at(-.24 + (i % 2) * .24, -.04 + (i // 2) * .05, .46 + (i // 2) * .012, r.rng.uniform(-9, 9), -90).pic('poster', 0, 0, h=.27, k=r.rng.randrange(18))
        flowers(p, .28, 0, .56, .12, .34, '#e08aa0', 14, .034)
        p.cyl(skin('gloss', '#c9d3d4'), .28, 0, .46, .64, .05, seg=10)
    else:
        plant(r.at(x, .38), 1.25, 'sword', .18)


def leaflets(r, x, k):
    """a bank's window: planters, stands of folders, a screen of frosted glass"""
    if k in (0, 2, 4):
        p = r.at(x, .32)
        p.box(skin('satin', '#d0d0ca'), -.52, .52, -.15, .15, 0, .50, r=.012)
        p.box(skin('matte', '#2a1c12'), -.49, .49, -.12, .12, .49, .505)
        for i in range(4):
            plant(p.at(-.37 + i * .25, 0, .36), .62, 'sword' if k != 2 else 'bush', .09, potcolour='#2a1c12', full=.6)
    else:
        p = r.at(x, .46)
        p.box(ALU, -.42, .42, -.03, 0, 0, 1.46)
        for i in range(4):
            for j in range(4):
                leaflet(p.at(-.31 + j * .205, -.10 + i * .015, .44 + i * .25, 0, -8), .17, .23)
            p.box(skin('frost', '#c9d6d2'), -.41, .41, -.125 + i * .015, -.12 + i * .015, .42 + i * .25, .55 + i * .25)
        p.at(0, -.02, 1.48).pic('band', 0, .08, w=.84, h=.15, k=9, thick=.01)


def frosted(r, x, k):
    """panes with a frosted band between the street and the machines, notices on them"""
    p, post = r.at(x, .26), skin('semi', '#d9dddd')
    p.box(skin('frost', '#c4d6d0'), -.53, .53, 0, .008, .55, 1.62)
    p.box(skin('satin', '#2a6a54'), -.53, .53, -.004, 0, 1.34, 1.42)
    p.box(post, -.56, -.53, -.02, .03, 0, 1.7)
    p.box(post, .53, .56, -.02, .03, 0, 1.7)
    p.box(post, -.53, .53, -.015, .025, .50, .55)
    p.box(post, -.53, .53, -.015, .025, 1.62, 1.66)
    if k in (1, 3):
        p.pic('poster', 0, .98, h=.62, y=-.004, k=(4, 17)[k // 2], thick=.004)


COL = ('#c8364a', '#e08aa0', '#f0ede2', '#e8c23a', '#d8622e', '#8a5aa8', '#f0ede2', '#e6a8b4', '#5a78b8', '#b82a3a', '#d8b0c8')


def bucket(p, x, y, z, c, h, n=13, q=.115):
    r = p.rng
    p.turn(skin('steel', '#a9acad') if r.random() < .55 else skin('satin', r.choice(('#33363a', '#d8d4ca', '#5a6a5a'))), x, y, z, [(q * .7, 0), (q, .26), (q * .95, .26), (q * .9, .2), (0, .2)], 14)
    flowers(p, x, y, z + .20, q * 1.45, h, c, n, r.uniform(.030, .042), kind=r.choice(('bunch', 'bunch', 'tall')))


def steps(r, x, k):
    """cut flowers in buckets on three steps that look at the street"""
    wood = skin('boards/matte', '#8a6a48')
    for i, (y, z) in enumerate(((.20, .0), (.40, .30), (.60, .60))):
        if z:
            r.box(wood, x - .55, x + .55, y - .13, y + .14, 0, z)
        for j in range(4):
            c = COL[(k * 3 + i * 5 + j * 2) % len(COL)]
            bucket(r, x - .41 + j * .275, y, z, c, r.rng.uniform(.26, .36))
            if (i + j) % 2 == 0:
                r.at(x - .41 + j * .275, y - .13, z + .09).pic('pop', 0, 0, w=.10, k=(1, 4, 7)[(i + j) % 3])


def pots(r, x, k):
    """plants in their pots on crates, the tall ones behind"""
    kinds = ('bush', 'sword', 'broad', 'palm', 'trail', 'bush')
    for i in range(2):
        plant(r.at(x - .26 + i * .54, .58), r.rng.uniform(1.0, 1.5), kinds[(k + i * 3) % 4], .15)
    crate(r.at(x, .26), 1.04, .30, .26)
    for j in range(4):
        h = r.rng.uniform(.24, .36)
        plant(r.at(x - .39 + j * .26, .26, .20), h + .12, kinds[(k + j) % 6], .075)
        if j % 2 == k % 2:
            flowers(r, x - .39 + j * .26, .24, .36, .10, .20, COL[(k * 2 + j) % len(COL)], 9, .032)


def loaves(p, x, z, kind, n, d):
    """bread of one sort in its basket or on its tray"""
    r = p.rng
    s = Stock(p)
    c, t = s.cell('bread'), r.uniform(.85, 1.1)
    if kind == 0:
        for i in range(n):
            s.put('box', c, x - .13 + i * .13, -d * .5, z, .115, .20, .10, r.uniform(-3, 3), (t, t * .97, t * .9))
            s.put('roll', c, x - .13 + i * .13, -d * .5, z + .07, .125, .21, .075, 0, (t, t, t))
    else:
        for i in range(4):
            for j in range(2):
                w = r.uniform(.085, .11)
                s.put('roll', c, x - .15 + i * .10, -d * (.3 + .4 * j), z, w, w * r.uniform(.9, 1.2), r.uniform(.05, .07), r.uniform(0, 90), (t, t, t), 'semi')
        for i in range(3):
            w = r.uniform(.085, .11)
            s.put('roll', c, x - .10 + i * .10, -d * .5, z + .045, w, w, .06, r.uniform(0, 90), (t, t, t), 'semi')
    s.out()


def bread(r, x, k):
    """three boards of loaves and rolls that look at the street, a card before each"""
    wood = skin('grain/satin', '#96703f')
    p = r.at(x, .60)
    for s in (-1, 1):
        p.box(wood, s * .545 - .015, s * .545 + .015, -.48, 0, 0, 1.24, grain=1)
    for i, (z, d) in enumerate(((.42, .48), (.76, .40), (1.08, .32))):
        p.box(wood, -.545, .545, -d, 0, z - .03, z)
        for j in range(3 if (i + k) % 2 else 2):
            n = 3 if (i + k) % 2 else 2
            w = 1.04 / n
            x0 = -.52 + (j + .5) * w
            basket(p.at(x0, -d / 2, z), w - .04, d - .06, .06)
            loaves(p, x0, z + .02, r.rng.choice((0, 1, 1)), 3, d)
            p.at(x0, -d - .006, z + .03).pic('pop', 0, 0, w=.10, k=r.rng.choice((1, 4, 7)))
        if i:
            p.quad(lamp(3200, 380), (-.53, -d * .75, z - .032), (.53, -d * .75, z - .032), (.53, -d * .85, z - .032), (-.53, -d * .85, z - .032))
    p.box(shade(wood, .7), -.53, .53, -.44, -.02, 0, .39, grain=1)


def cakes(r, x, k):
    """a low counter with cakes under glass, baguettes on end, the board"""
    wood = skin('grain/satin', '#7a5230')
    if k in (0, 2, 4):
        p = r.at(x, .12)
        p.box(wood, -.55, .55, 0, .48, 0, .74, grain=1)
        p.box(skin('semi', '#e2ddd0'), -.56, .56, -.01, .50, .74, .78)
        for i in range(3):
            c = r.rng.choice(('#a8322e', '#e6d8b0', '#7a4522', '#d8a84a', '#e8d8d0'))
            a, b = -.35 + i * .35, .24
            p.cyl(skin('semi', '#e8e4da'), a, b, .78, .88, .03, seg=8)
            p.cyl(skin('semi', '#e8e4da'), a, b, .88, .895, .15, seg=16)
            p.cyl(skin('semi', c), a, b, .895, .97, .115, seg=16)
            p.cyl(skin('semi', '#efe6cf'), a, b, .97, .985, .115, seg=16)
            for j in range(6):
                p.ball(skin('semi', '#a82a24'), a + .08 * math.cos(j * 1.047), b + .08 * math.sin(j * 1.047), .995, .016, seg=6)
            p.at(a, .03, .79).pic('pop', 0, .05, w=.10, k=(1, 4, 7)[i])
    elif k == 1:
        q = r.at(x - .22, .36)
        basket(q, .40, .34, .40)
        for i in range(12):
            a, b = r.rng.uniform(-.14, .14), r.rng.uniform(-.11, .11)
            q.at(a, b, .14, 0, r.rng.uniform(-9, 9), r.rng.uniform(-9, 9)).ball(skin('satin', r.rng.choice(('#b06f2c', '#9c5c22', '#c48a42'))), 0, 0, .30, .034, .034, .31, seg=8)
        plant(r.at(x + .30, .34), .9, 'bush', .14)
    else:
        corner(r, x, 2)


def phones(r, x, k):
    """white tables with telephones on their stands; a tall lit picture"""
    if k in (1, 4):
        p = r.at(x, .34)
        p.box(WHITE, -.40, .40, 0, .12, 0, 1.86)
        p.pic('wall', 0, .98, w=.74, h=1.62, y=-.004, k=k // 2 + 1, by=lit(6500, 170))
        return
    p = r.at(x, .12)
    p.box(WHITE, -.53, .53, 0, .46, .70, .76)
    p.box(shade(WHITE, .85), -.50, .50, .06, .42, 0, .70)
    for i in range(4):
        q = p.at(-.38 + i * .254, .24, .76)
        q.box(ALU, -.02, .02, -.02, .02, 0, .10)
        q = q.at(0, -.02, .10, 0, -28)
        q.box(BLACK, -.038, .038, -.006, .004, -.02, .14, r=.004)
        q.pic('phone', 0, .06, w=.070, h=.148, y=-.007, k=i + k, by=screen(260))
    for i in range(2):
        for j in range(r.rng.randint(2, 4)):                # (their boxes, lying)
            p.at(-.25 + i * .5, .36, .76 + j * .042, r.rng.gauss(0, 5)).box(skin('satin', r.rng.choice(('#eceeee', '#eceeee', '#2a2c30', '#c9cdd0'))), -.05, .05, -.085, .085, 0, .040)
    p.box(skin('satin', ('#c8323c', '#2a6ab8', '#2a6ab8', '#d8742a', '#38404a')[k]), -.50, .50, .055, .06, .50, .62)


def screens(r, x, k):
    """televisions looking at the street, their boxes beside them"""
    if k in (0, 2, 4):
        p = r.at(x, .50)
        for i in range(2):
            p.box(WHITE, -.54, .54, -.36, 0, .02 + i * .74, .30 + i * .56)
            tv(p.at(0, -.06, .32 + i * .74), 1.0, (k // 2 + i * 2) % 5, 210)
    else:
        p = r.at(x, .14)
        for i in range(2):                                  # (brown cartons, what is in them printed on the front)
            for j in range(3 - i):
                q = p.at(-.26 + i * .52, 0, j * .37, r.rng.gauss(0, 2))
                q.box(skin('matte', '#a98a62'), -.25, .25, 0, .40, 0, .36)
                q.pic('tv', 0, .20, w=.38, y=-.003, k=(k + i) % 5)
                q.box(skin('satin', '#d8ccb0'), -.03, .03, -.003, .403, .355, .362)
        p.at(.26, .02, .74).pic('pop', 0, .16, w=.34, k=0, thick=.004)


HUES = (('#e0508a', '#ff70b0'), ('#3a98d8', '#60c8ff'), ('#e0b030', '#ffd860'), ('#7a50c8', '#b080ff'), ('#38b088', '#70ffc8'))


def cranes(r, x, k):
    """crane games with their backs to nobody: full of stuffed animals, lit from above"""
    if k in (0, 4):
        return capsules(r, x, k)
    body, edge = HUES[k]
    c, w, d, h = skin('semi', body), .98, .56, 1.86
    p = r.at(x, .66)
    p.box(c, -w / 2, w / 2, -d, 0, .04, .66, r=.02)
    p.box(shade(c, .75), -w / 2, w / 2, -d - .05, -d + .04, .62, .70, r=.012)
    p.box(skin('gloss', '#15151a'), .02, w / 2 - .08, -d - .004, -d + .02, .16, .44)
    p.pic('coin', -w * .26, .34, w=.24, y=-d, k=k)
    p.box(WHITE, -w / 2 + .02, w / 2 - .02, -d + .03, -.02, .69, .73)
    p.box(skin('satin', '#d8d8dc'), -w / 2 + .02, w / 2 - .02, -.03, -.01, .73, h - .32)
    for a in (-w / 2 + .02, w / 2 - .02):
        for b in (-d + .03, -.03):
            p.box(c, a - .02, a + .02, b - .02, b + .02, .68, h - .28)
        p.panel(glow(edge, 1000), a - .008, a + .008, .74, h - .32, -d + .008)
    p.box(c, -w / 2, w / 2, -d, 0, h - .32, h, r=.015)
    p.quad(lamp(6000, 2600), (-w * .4, -d + .10, h - .322), (-w * .4, -.10, h - .322), (w * .4, -.10, h - .322), (w * .4, -d + .10, h - .322))
    p.pic('header', 0, h - .16, w=w - .08, y=-d, k=k, by=lit(5500, 210))
    for i in range(22):
        a, b, s = r.rng.uniform(-w * .38, w * .38), r.rng.uniform(-d + .10, -.10), r.rng.uniform(.055, .085)
        q = p.at(a, b, .74 + r.rng.random() * .14, r.rng.uniform(-60, 60), r.rng.uniform(-30, 20), r.rng.uniform(-30, 30))
        m = skin('cloth', r.rng.choice(('#e8d8b0', '#e08aa0', '#7ab0d8', '#d8d4cc', '#c98a4a', '#e8c840', '#8ac890', '#b088c8', '#5a4a40')))
        q.ball(m, 0, 0, s * .8, s, s * .85, s * .95, seg=8)
        q.ball(m, 0, -s * .1, s * 2.1, s * .9, s * .8, s * .8, seg=8)
        for e in (-1, 1):
            q.ball(m, e * s * .62, 0, s * 2.85, s * .34, s * .2, s * .5, seg=6)
            q.ball(BLACK, e * s * .34, -s * .82, s * 2.2, s * .11, seg=5)
    p.rod(CHROME, (-w * .38, -d * .5, h - .38), (w * .38, -d * .5, h - .38), .010, 5)
    a, z = r.rng.uniform(-.2, .2), 1.24
    p.rod(CHROME, (a, -d * .5, h - .38), (a, -d * .5, z), .008, 5)
    p.cyl(c, a, -d * .5, z, z + .08, .06, .045, seg=10)
    for t in (0, 2.09, 4.19):
        p.tube(CHROME, [(a, -d * .5, z), (a + .09 * math.cos(t), -d * .5 + .09 * math.sin(t), z - .06), (a + .05 * math.cos(t), -d * .5 + .05 * math.sin(t), z - .16)], .006, 5)


def capsules(r, x, k):
    """machines that sell a toy in a capsule, two high"""
    for i in range(3):
        for j in range(2):
            p, h = r.at(x - .36 + i * .36, .34, .12 + j * .68), HUES[(i + j * 2 + k) % 5][0]
            p.box(skin('semi', '#e2e0dc'), -.165, .165, -.26, 0, 0, .64, r=.012)
            p.pic('poster', 0, .45, w=.27, h=.27, y=-.262, k=(12, 7, 13, 0, 16, 8, 3, 14)[(i * 5 + j * 3 + k) % 8], by=lit(6000, 90))
            p.box(skin('semi', h), -.15, .15, -.264, -.255, .04, .27)
            p.cyl(CHROME, 0, 0, .0, .001, .001, seg=5)
            p.at(0, -.264, .19, 0, 90).cyl(WHITE, 0, 0, 0, .02, .045, seg=12)
            p.box(DARK, -.06, .06, -.268, -.26, .06, .12)
            for q in range(4):
                p.ball(skin('semi', HUES[(q + i) % 5][0]), -.09 + q * .06, -.05, .60, .028, seg=6)
    r.box(BLACK, x - .54, x + .54, .06, .34, 0, .12)
    r.at(x, .12, 1.50).pic('header', 0, .09, w=.96, h=.20, k=(0, 4, 5, 3, 4)[k], thick=.02, by=lit(6000, 60))


def wreaths(r, x, k):
    """stands of flowers sent for an opening, their ribbons with the sender's name; lit posters of machines"""
    if k % 2:
        p = r.at(x, .30)
        p.box(BLACK, -.42, .42, 0, .06, .06, 1.72)
        p.pic('poster', 0, .90, h=1.52, w=.76, y=-.004, k=(7, 13)[k // 2], by=lit(6000, 150))
        return
    p = r.at(x, .36)
    for s in (-1, 1):
        p.rod(WHITE, (s * .30, -.12, 0), (0, 0, 1.25), .012, 4)
    p.rod(WHITE, (0, .24, 0), (0, 0, 1.25), .012, 4)
    a, b = COL[(k * 2) % len(COL)], COL[(k * 2 + 3) % len(COL)]
    q = p.at(0, -.02, 1.30, 0, 78)
    for ring, c, n in ((.34, a, 26), (.20, b, 16), (.07, '#f0ede2', 6)):
        flowers(q, 0, 0, -.10, ring, .22, c, n, .050, kind='bunch')
    for s in (-1, 1):
        p.at(s * .02, -.10, .62, 0, 0, s * 3).box(skin('semi', '#d8d2c4' if s < 0 else '#b82a3a'), s * .09 - .06, s * .09 + .06, -.004, 0, 0, .42)


def green(r, x, k):
    """long planters before the glass"""
    p = r.at(x, .32)
    p.box(skin('stone/satin', '#77746e'), -.53, .53, -.17, .17, 0, .42, r=.012)
    p.box(skin('matte', '#2a1c12'), -.50, .50, -.14, .14, .415, .425)
    for i in range(3):
        plant(p.at(-.34 + i * .34, 0, .26), (.86, .62, 1.0)[(i + k) % 3], ('bush', 'sword', 'broad')[(i + k) % 3], .10, potcolour='#2a1c12', full=.7)


def lounge(r, x, k):
    """low chairs with their backs to the street, a lamp on its foot"""
    if k in (1, 3):
        sofa(r.facing(x, .12), .92, .74, '#4a5158' if k == 1 else '#8a7a68', seats=1, legs=CHROME)
        if k == 3:
            sat(r, 'guest_m', x, .52, 180)
    elif k == 2:
        round_table(r.at(x, .44), .28, .48, skin('stone/polish', '#5a5852'), CHROME)
        for i in range(2):
            r.at(x - .08 + i * .1, .44, .485 + i * .01, 20 - i * 30, -90).pic('poster', 0, 0, h=.27, k=3 + i)
    else:
        plant(r.at(x, .40), 1.55, 'broad' if k else 'palm', .20)


FRONTS = {
    'konbini': (racks, convenience), 'drugstore': (bulk, chemist), 'ramen': (ledge, backroom), 'izakaya': (sake, casks),
    'cafe': (bar, corner), 'clothes': (dummies, hangers), 'books': (covers, stalls), 'salon': (bottles_row, waiting),
    'atm': (leaflets, frosted), 'flowers': (steps, pots), 'bakery': (bread, cakes), 'phones': (phones, screens),
    'arcade': (cranes, capsules), 'parlour': (wreaths, green), 'reception': (green, lounge), 'lobby': (green, lounge),
}


def display(like, k, folder=None):
    """the set `k` of a shop as five rooms like it that hold nothing else: [(group, the piece's room, the middle of its place)]; `folder`: where the people are"""
    out = []
    for i in range(PIECES):
        g, x = GROUP + k * PIECES + i, (i - (PIECES - 1) / 2) * WIDE
        r = Room('%s %d' % (like.name, g), like.kind, like.w, like.h, like.d, like.tex)
        r.slots, r.folk = like.slots, []
        FRONTS[like.name][k](r, x, i)
        for part in r.parts:                    # (nothing grows through the glass)
            part[0][:, 1] = np.maximum(part[0][:, 1], .035)
        if folder and r.folk:
            rooms_people.stand(r, folder, [(g, p) for p in r.folk])
        out.append((g, r, x))
    return out
