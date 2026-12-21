#!/usr/bin/env python3
"""
python3 -I town_strip.py <tex dir> <name> <layout.json>: paints the free strips of a town building's atlas (town_kit.py)
into its four maps, <name>_{base,orm,normal,emit}.png, in place. The emissive map is written as RGBA: its alpha is the
room's number (16..255) or the nonzero value for a permanent light (8). No pixel relies on RGB at alpha 0.

Rooms: one cell each (`cell` px of the smallest map, `grid`), the pattern drawn in the cell's middle, its rim repeating
the pattern's edge (the gutter). What a room shows comes from its style and its seed:
  hotel   lace, drapes half or fully drawn (beige, brown, maroon, navy), or nothing (the room's dark); at night warm
  house   lace, curtains, a blind, or nothing; at night the cool white of a ceiling light (most Japanese homes) or warm
  shop    goods on shelves; at night cool white
  lobby   a lit interior, warm; stair / corridor: a pale wall, cool white; bath / frosted: frosted glass
Signs: <image>.png (paint_town.py) laid into its rectangle (turned a quarter in the right strip); a lit sign glows with
<image>_glow.png (or its own picture when there is none).
"""
import json
import os
import random
import sys

import numpy as np
from PIL import Image

WARM = np.array([255, 177, 100]) / 255
WARM_WHITE = np.array([255, 218, 168]) / 255
COOL = np.array([214, 232, 255]) / 255
DRAPES = [(150, 128, 100), (118, 92, 70), (120, 56, 52), (58, 66, 92), (138, 132, 108), (160, 150, 130)]
CURTAINS = [(196, 192, 180), (170, 178, 160), (182, 160, 150), (150, 166, 182), (206, 200, 184)]


def c(rgb):
    return np.array(rgb, dtype=np.float64) / 255


def glass(n):
    """what dark glass shows by day: the room's dark under a little of the sky (lighter at the top)"""
    t = np.linspace(1, 0, n)[:, None, None]
    top, bot = c((60, 68, 80)), c((26, 29, 34))
    return np.broadcast_to(bot + (top - bot) * t, (n, n, 3)).copy()


def folds(img, k, amount=0.07, rnd=None):
    """vertical folds in a curtain: brighter and darker columns"""
    n = img.shape[1]
    ph = (rnd.random() if rnd else 0.0) * 6.28
    col = 1 + amount * np.sin(np.arange(n) / max(1.0, k * 0.9) + ph)
    return img * col[None, :, None]


def room_look(r, n, k):
    """(day RGB, night RGB) of one room's window, n × n px (k = px per px of the smallest map)"""
    rnd = random.Random(r['seed'])
    st = r['style']
    light = r.get('light')
    day = glass(n)
    lit = np.ones((n, n))                       # share of the light that comes through
    if st in ('hotel', 'house'):
        pick = rnd.random()
        if pick < (0.42 if st == 'hotel' else 0.35):             # lace
            col = c(CURTAINS[rnd.randrange(len(CURTAINS))] if st == 'house' else (198, 194, 182))
            day = folds(np.broadcast_to(col * 0.67, (n, n, 3)).copy(), k, 0.13, rnd)
            lit *= 0.74
        elif pick < (0.72 if st == 'hotel' else 0.62):           # drapes, part drawn
            col = c(DRAPES[rnd.randrange(len(DRAPES))])
            share = rnd.choice([0.26, 0.47, 0.62, 0.94])
            w = max(1, int(round(n * share)))
            left = rnd.random() < 0.5
            cols = slice(0, w) if left else slice(n - w, n)
            day[:, cols] = folds(np.broadcast_to(col * 0.86, (n, w, 3)).copy(), k, 0.15, rnd)
            lit[:, cols] = 0.28
        elif st == 'house' and pick < 0.8:                       # a blind
            rows = (np.arange(n) // max(1, k)) % 2 == 0
            day[:] = c((182, 182, 176))
            day[rows] *= 0.82
            lit[:] = 0.55
            lit[rows] = 0.35
        # else: nothing drawn, the dark room
        if rnd.random() < 0.5:   # a piece of furniture low in the room (seen when lit)
            h = max(1, n // 4)
            lit[n - h:, : n // 2] *= 0.45
    elif st == 'shop':
        day[:] = c((150, 144, 132))
        for row in range(3):
            y0 = int(n * (0.12 + 0.28 * row))
            y1 = max(y0 + 1, int(n * (0.12 + 0.28 * row + 0.18)))
            x = 0
            while x < n:
                w = max(1, int(rnd.uniform(0.08, 0.22) * n))
                day[y0:y1, x:x + w] = c(rnd.choice([(170, 70, 60), (200, 180, 110), (90, 120, 90), (210, 206, 196), (120, 90, 70), (80, 100, 140)]))
                x += w + max(1, k // 2)
            day[y1:y1 + max(1, k // 2), :] = c((96, 92, 86))
        lit[:] = 1.0
        light = light or 'cool'
    elif st == 'lobby':
        day[:] = c((112, 104, 92))
        day[int(n * 0.7):, :] = c((72, 60, 50))
        lit[:] = 1.0
        lit[int(n * 0.7):, :] = 0.5
        light = light or 'warm'
    elif st in ('stair', 'corridor'):
        day[:] = c((92, 96, 96))
        day[:, : n // 3] = c((70, 72, 72))
        lit[:] = 0.85
        light = light or 'cool'
    elif st in ('bath', 'frosted'):
        t = np.linspace(1, 0, n)[:, None, None]
        day = np.broadcast_to(c((168, 176, 176)) + 0.06 * t, (n, n, 3)).copy()
        lit[:] = 0.9
        light = light or 'warm_white'
    elif st == 'bulb':
        day[:] = c((239, 226, 211))
        lit[:] = 1.0
    if light is None:
        if st == 'house':
            light = 'cool' if rnd.random() < 0.6 else 'warm'
        elif st == 'hotel':
            light = 'warm' if rnd.random() < 0.8 else 'warm_white'
        else:
            light = 'warm'
    # Upper light, drapes, furniture and a subtle view into a room, never a flat luminous rectangle.
    yy, xx = np.mgrid[0:n, 0:n] / (n - 1)
    if st in ('hotel', 'house', 'lobby', 'stair', 'corridor'):
        u = rnd.uniform(0.23, 0.77)
        overhead = np.exp(-((xx - u)**2 * 10 + (yy - 0.08)**2 * 24))
        lit *= rnd.uniform(0.61, 1.02) * (0.76 + 0.46 * overhead - yy * 0.28)
        drapes = 0.5 + 0.5 * np.cos(2 * np.pi * (xx * rnd.uniform(5, 7) + rnd.random()))
        lit *= (1 - 0.145 * drapes)
        if st in ('hotel', 'house'):
            day *= (0.65 + 0.3 * yy[:, :, None])
            if rnd.random() < 0.68:
                a = rnd.uniform(0.18, 0.41)
                lit[(xx < a) | (xx > 1 - a)] *= 0.53
            if rnd.random() < 0.5:
                lit[(yy > 0.52) & (xx > u - 0.14) & (xx < u + 0.13)] *= 0.24
            if rnd.random() < 0.3:
                lamp = (abs(xx - u) < 0.113) & (yy > 0.32) & (yy < 0.46)
                lit[lamp] = 0.94
                lit[(abs(xx - u) < 0.038) & (yy > 0.46)] *= 0.16
        if st == 'lobby':
            # Dark corners, lit ceiling, rows of pendants above tables
            day = glass(n) * np.array([1.04, 1.03, 0.93])
            ribs = ((xx < 0.08) | (xx > 0.92))
            day[ribs] *= 0.72
            day[yy > 0.72] *= 0.6
            lit[ribs] *= 0.45
            lit[yy > 0.76] *= 0.16
            for q in (0.25, 0.75):
                lit[(abs(xx - q) < 0.045) & (yy < 0.22)] *= 0.24
                lit[(abs(xx - q) < 0.095) & (yy >= 0.22) & (yy < 0.34)] = 0.98
                lit[(abs(xx - q) < 0.16) & (yy > 0.63)] *= 0.26
                day[(abs(xx - q) < 0.095) & (yy >= 0.22) & (yy < 0.34)] *= 1.8
    elif st == 'frosted':
        day *= 0.78
        lit *= 0.84 - 0.34 * yy
    elif st == 'shop':
        day *= 0.6
        lit *= 0.72 * (day.mean(axis=2) + 0.59)
    tint = {'warm': WARM, 'warm_white': WARM_WHITE, 'cool': COOL}[light]
    # a ceiling light: brighter towards the top of the window
    grad = (0.82 + 0.18 * np.linspace(1, 0, n))[:, None]
    night = (lit * grad)[..., None] * tint
    return np.clip(day, 0, 1), np.clip(night, 0, 1)


def load(path):
    im = Image.open(path).convert('RGB')
    return np.asarray(im, dtype=np.float64) / 255


def save(path, a):
    a = np.clip(np.round(a * 255), 0, 255).astype(np.uint8)
    Image.fromarray(a).save(path)


def main():
    tex, name, lay = sys.argv[1:4]
    with open(lay) as f:
        L = json.load(f)
    grid, cell = L['grid'], L['cell']
    # The common baker has already made the square below the strips at exactly this resolution.
    maps = {}
    baked = grid - L['R'] - L['gap']
    for tag, fill in (('base', (0.3, 0.3, 0.3)), ('orm', (1.0, 0.8, 0.0)), ('normal', (0.5, 0.5, 1.0))):
        src = load(os.path.join(tex, f'{name}_{tag}.png'))
        n = src.shape[0]
        if n != src.shape[1] or n % baked:
            raise ValueError(f'{name} {tag}: unexpected bake size {src.shape}')
        size = grid * (n // baked)
        img = np.empty((size, size, 3))
        img[:] = fill
        img[-n:, :n] = src
        maps[tag] = img
    maps['emit'] = np.zeros((grid, grid, 4))
    maps['emit'][..., 3] = L['always'] / 255
    for tag, img in maps.items():
        k = img.shape[0] // grid
        n = (cell - 2) * k
        for r in L['rooms']:
            x, y = r['x'] * k, r['y'] * k
            region = img[y:y + cell * k, x:x + cell * k]
            if tag in ('base', 'emit'):
                day, night = room_look(r, n, k)
            if tag == 'base':
                region[:] = np.pad(day, ((k, k), (k, k), (0, 0)), mode='edge')
            elif tag == 'orm':
                rough = {'bath': 0.35, 'frosted': 0.35}.get(r['style'], 0.18)
                region[:] = (1.0, rough, 0.0)
            elif tag == 'normal':
                region[:] = (0.5, 0.5, 1.0)
            else:
                rgb = np.zeros((n, n, 3)) if r['kind'] == 'never' else night
                a = r['id'] / 255
                block = np.concatenate([rgb, np.full((n, n, 1), a)], axis=2)
                region[:] = np.pad(block, ((k, k), (k, k), (0, 0)), mode='edge')
        for s in L['signs']:
            x0, y0, w, h, turn = s['rect']
            X0, Y0, W, H = x0 * k, y0 * k, w * k, h * k
            src = os.path.join(tex, s['image'] + '.png')
            if tag == 'base':
                im = Image.open(src).convert('RGB')
            elif tag == 'emit':
                g = os.path.join(tex, s['image'] + '_glow.png')
                im = Image.open(g if os.path.exists(g) else src).convert('RGB') if s['lit'] else Image.new('RGB', (4, 4))
            else:
                im = None
            if im is not None:
                if turn:
                    im = im.transpose(Image.Transpose.ROTATE_270)
                # one px of rim around the picture repeats its edge
                inner = im.resize((max(1, W - 2 * k), max(1, H - 2 * k)), Image.Resampling.LANCZOS)
                a = np.asarray(inner, dtype=np.float64) / 255
                a = np.pad(a, ((k, k), (k, k), (0, 0)), mode='edge')
                if tag == 'emit' and s['image'].startswith('hotel_roof'):
                    a *= 0.76
                img[Y0:Y0 + H, X0:X0 + W, :3] = a
            elif tag == 'orm':
                img[Y0:Y0 + H, X0:X0 + W] = (1.0, s['rough'], 0.0)
            else:
                img[Y0:Y0 + H, X0:X0 + W] = (0.5, 0.5, 1.0)
        save(os.path.join(tex, f'{name}_{tag}.png'), img)
    print(f'STRIP {name}: {len(L["rooms"])} rooms, {len(L["signs"])} signs painted into {", ".join(sorted(maps))}')


if __name__ == '__main__':
    main()
