#!/usr/bin/env python3
"""
Packs the finished rooms (host python3 + PIL + numpy; run by interiors.py):
    python3 rooms_pack.py <dir> [--install] [--view name,name]
rooms.webp          2048 x 3072: rows of 256 px from the top; 0-3 shops, 4-5 offices (512 px wide), 6-7 homes (256 px), 8-9 halls (512 px),
                    10-11 what stands at the shops' windows (rooms_fronts.py): cards of 256 x 128 px, two a shop, with alpha
rooms-1k.webp       the same at half size
rooms-upper.webp    4096 x 2048: the offices and the homes alone as large as they are rendered (rows of 512 px: offices 1024 px wide, homes
                    512), for the best quality; only when cells of that size are there (rendered with --samples 28)
rooms.json          name, kind, size in metres and mean linear colour of every cell, in the order of the cells
rooms.jpg           every cell in its room's proportions, with its name
rooms-oblique.jpg   some rooms as the game's shader shows them, from the front and from the side
view/<name>.png     one room as large as it was rendered (--view)
--install copies them to frontend/public/textures/city, frontend/src/game/city and docs/visuals/city.
"""
import json
import math
import os
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
SIZE = 2048
CELL = {'shop': (512, 256), 'hall': (512, 256), 'office': (512, 256), 'home': (256, 256)}
HIGH = 3072
CARDS, CARD = 2560, (256, 128)
ROW = {'shop': 0, 'hall': 2048, 'office': 1024, 'home': 1536}
PLACE = {'rooms.webp': 'frontend/public/textures/city', 'rooms-upper.webp': 'frontend/public/textures/city', 'rooms-1k.webp': 'frontend/public/textures/city',
         'rooms.json': 'frontend/src/game/city', 'rooms.jpg': 'docs/visuals/city', 'rooms-oblique.jpg': 'docs/visuals/city'}
OBLIQUE = ('konbini', 'ramen', 'clothes', 'arcade', 'office-dense', 'studio', 'living-sofa', 'tatami')
GROUND, INK, FAINT = (24, 26, 30), (236, 236, 232), (150, 154, 160)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def linear(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def image(x):
    return Image.fromarray(np.rint(srgb(x) * 255).astype('uint8'))


def resized(px, w, h, how=Image.Resampling.BICUBIC):
    """in linear light"""
    return np.stack([np.asarray(Image.fromarray(px[..., c].astype('float32'), mode='F').resize((w, h), how)) for c in range(3)], axis=2)


def shrunk(px, k):
    """colour and cover (h, w, 4) at 1/2^k the size: colour counts as far as it is there"""
    for _ in range(k):
        h, w = px.shape[0] // 2, px.shape[1] // 2
        a = px[..., 3:]
        s = lambda x: x.reshape(h, 2, w, 2, -1).mean(axis=(1, 3))
        px = np.concatenate([s(px[..., :3] * a) / np.maximum(s(a), 1e-3), s(a)], axis=2)
    return px


def spread(px):
    """the colour (h, w, 3), carried on to where nothing is: the smaller sizes and the filter ask for it there"""
    colour, a = px[..., :3] * px[..., 3:], px[..., 3:].copy()
    out, known = colour.copy(), a.copy()
    for r in (1, 2, 4, 8, 16, 32, 64):
        c, k = colour, a
        for axis in (0, 1):
            pad = [(r, r) if i == axis else (0, 0) for i in range(3)]
            n = 2 * r + 1
            c, k = (np.apply_along_axis(lambda v: np.convolve(v, np.ones(n) / n, 'valid'), axis, np.pad(x, pad)) for x in (c, k))
        out, known = np.where(known > .02, out, c), np.where(known > .02, known, k)
    return out / np.maximum(known, 1e-4)


def places(plan):
    """(room, x, y, w, h) of every cell"""
    seen = {}
    for r in plan:
        w, h = CELL[r['kind']]
        k = seen.get(r['kind'], 0)
        seen[r['kind']] = k + 1
        n = SIZE // w
        yield r, k % n * w, ROW[r['kind']] + k // n * h, w, h


def font(size):
    for f in ('dejavu/DejaVuSans.ttf', 'liberation/LiberationSans-Regular.ttf', 'opentype/noto/NotoSansCJK-Regular.ttc'):
        for root in ('/usr/share/fonts/truetype', '/usr/share/fonts'):
            if os.path.exists(os.path.join(root, f)):
                return ImageFont.truetype(os.path.join(root, f), size)
    return ImageFont.load_default(size)


# ------------------------------------------------------------------------------------------------ the sheets

def contact_sheet(plan, atlas):
    """what is in the atlas, a line of text under every room"""
    gap, text, left = 12, 26, 16
    wide = {'shop': 608, 'hall': 608, 'office': 608, 'home': 298}
    per = {'shop': 4, 'hall': 4, 'office': 4, 'home': 8}
    rows, y = [], 60
    for kind in ('shop', 'office', 'home', 'hall'):
        rooms = [c for c in places(plan) if c[0]['kind'] == kind]
        for k in range(0, len(rooms), per[kind]):
            line = rooms[k:k + per[kind]]
            high = round(wide[kind] * line[0][0]['h'] / line[0][0]['w'])
            rows.append((y, high, line))
            y += high + text + gap
        y += 14
    sheet = Image.new('RGB', (left * 2 + 4 * 608 + 3 * gap, y), GROUND)
    pen, small, big = ImageDraw.Draw(sheet), font(17), font(24)
    pen.text((left, 18), 'rooms.webp: 16 shops, 8 offices, 16 homes, 8 halls, cut from the atlas and drawn in their rooms\' proportions', INK, big)
    for y, high, line in rows:
        for i, (r, x0, y0, w, h) in enumerate(line):
            wd = wide[r['kind']]
            x = left + i * (wd + gap)
            cell = atlas.crop((x0, y0, x0 + w, y0 + h)).resize((wd, high), Image.Resampling.LANCZOS)
            sheet.paste(cell, (x, y))
            pen.text((x, y + high + 3), r['name'], INK, small)
            size = '%.1f x %.1f x %.1f m' % (r['w'], r['h'], r['d'])
            pen.text((x + wd - pen.textlength(size, small), y + high + 3), size, FAINT, small)
    return sheet


def seen_through(r, cell, eye, across, W, H, over=3):
    """
    The game's shader in numpy: a ray from the eye through a point of the pane goes on into the box behind it, and what
    it meets (x, y, z) is looked up at 0.5 + (x / w, y / h) * d / (d + z). `across` is the width of the view at the pane.
    """
    w, h, d = r['w'], r['h'], r['d']
    eye = np.array(eye, float)
    f = -eye / np.linalg.norm(eye)                      # looks at the middle of the opening
    side = np.cross((0, 1, 0), f)
    side /= np.linalg.norm(side)
    up = np.cross(f, side)
    k = across / 2 / np.linalg.norm(eye)
    u, v = np.meshgrid((np.arange(W * over) + .5) / (W * over) * 2 - 1, 1 - (np.arange(H * over) + .5) / (H * over) * 2)
    ray = f + (u * k)[..., None] * side + (v * k * H / W)[..., None] * up
    t = -eye[2] / ray[..., 2]
    p = eye + ray * t[..., None]                        # on the wall
    x, y = p[..., 0], p[..., 1]
    inside = (np.abs(x) < w / 2) & (np.abs(y) < h / 2)
    frame = (np.abs(x) < w / 2 + .07) & (np.abs(y) < h / 2 + .07) & ~inside
    with np.errstate(divide='ignore', invalid='ignore'):
        tx = (np.sign(ray[..., 0]) * w / 2 - x) / ray[..., 0]
        ty = (np.sign(ray[..., 1]) * h / 2 - y) / ray[..., 1]
        tz = d / ray[..., 2]
    s = np.minimum(np.minimum(np.where(np.isfinite(tx), tx, 1e9), np.where(np.isfinite(ty), ty, 1e9)), tz)
    q = p + ray * s[..., None]
    far = d / (d + np.clip(q[..., 2], 0, d))
    ch, cw = cell.shape[:2]
    cx = np.clip((0.5 + q[..., 0] / w * far) * cw - .5, 0, cw - 1.001)
    cy = np.clip((0.5 - q[..., 1] / h * far) * ch - .5, 0, ch - 1.001)
    ix, iy = cx.astype(int), cy.astype(int)
    fx, fy = (cx - ix)[..., None], (cy - iy)[..., None]
    hit = (cell[iy, ix] * (1 - fx) + cell[iy, ix + 1] * fx) * (1 - fy) + (cell[iy + 1, ix] * (1 - fx) + cell[iy + 1, ix + 1] * fx) * fy
    out = np.full(hit.shape, .012)
    out[frame] = .035
    out[inside] = hit[inside]
    return out.reshape(H, over, W, over, 3).mean(axis=(1, 3))


def oblique_sheet(plan, atlas):
    """some rooms through their opening in a dark wall: from the front, from 35 and 60 degrees, and from the street below"""
    W, H, gap, left = 600, 312, 8, 16
    px = linear(np.asarray(atlas, dtype='float64') / 255)
    cells = {r['name']: (r, px[y:y + h, x:x + w]) for r, x, y, w, h in places(plan)}
    sheet = Image.new('RGB', (left * 2 + 4 * W + 3 * gap, 70 + len(OBLIQUE) * (H + 32)), GROUND)
    pen, small, big = ImageDraw.Draw(sheet), font(17), font(24)
    pen.text((left, 18), 'the same lookup as the game\'s shader: ray through the pane, box behind it, cell of rooms.webp', INK, big)
    for j, name in enumerate(OBLIQUE):
        r, cell = cells[name]
        y = 66 + j * (H + 32)
        far = 7.5 if r['kind'] != 'home' else 5.5       # metres from the eye to the opening's middle
        low = 0 if r['kind'] == 'shop' else 3.2         # shops are at the street, the others a floor up
        views = ((0, 0, 'front'), (35, 0, '35 degrees'), (60, 0, '60 degrees'), (30, low, '30 degrees, from the street below'))
        for i, (angle, down, what) in enumerate(views):
            if i == 3 and not low:
                angle, what = -48, '48 degrees from the other side'
            a = math.radians(angle)
            eye = (far * math.sin(a), -down + (0 if r['kind'] != 'shop' else -.1), -far * math.cos(a))
            across = r['w'] * (1.12 if r['w'] / r['h'] > W / H else W / H * r['h'] / r['w'] * 1.12)
            x = left + i * (W + gap)
            sheet.paste(image(seen_through(r, cell, eye, across, W, H)), (x, y))
            pen.text((x, y + H + 3), '%s, %s' % (name, what), INK, small)
    return sheet


# ------------------------------------------------------------------------------------------------ all of it

def main():
    out = sys.argv[1]
    with open(os.path.join(out, 'plan.json')) as f:
        plan = json.load(f)
    if '--view' in sys.argv:
        os.makedirs(os.path.join(out, 'view'), exist_ok=True)
        for name in sys.argv[sys.argv.index('--view') + 1].split(','):
            r = next(p for p in plan if p['name'] == name)
            px = np.load(os.path.join(out, 'cells', name + '.npy'))
            h = px.shape[0]
            image(resized(px, round(h * r['w'] / r['h']), h)).save(os.path.join(out, 'view', name + '.png'))
    atlas = np.zeros((HIGH, SIZE, 3), 'float32')
    half = np.zeros((HIGH // 2, SIZE // 2, 3), 'float32')
    there = [np.ones((HIGH >> k, SIZE >> k), 'float32') for k in (0, 1)]
    for a in there:
        a[a.shape[0] * CARDS // HIGH:] = 0
    lines, missing = [], []
    for r, x, y, w, h in places(plan):
        path = os.path.join(out, 'cells', r['name'] + '.npy')
        if not os.path.exists(path):
            missing.append(r['name'])
            continue
        px = np.load(path)
        cell = np.clip(resized(px, w, h), 0, 1)
        atlas[y:y + h, x:x + w] = cell
        half[y // 2:(y + h) // 2, x // 2:(x + w) // 2] = resized(px, w // 2, h // 2)
        lines.append(json.dumps({**r, 'mean': [round(float(c), 3) for c in cell.reshape(-1, 3).mean(axis=0)]}))
    for i, r in enumerate(r for r in plan if r['kind'] == 'shop'):
        for q in (0, 1):
            path = os.path.join(out, 'cells', '%s.%d.npy' % (r['name'], q))
            if not os.path.exists(path):
                missing.append(path)
                continue
            px, (w, h) = np.load(path), CARD
            x, y = (2 * i + q) % 8 * w, CARDS + (2 * i + q) // 8 * h
            for k, (a, b) in enumerate(zip((atlas, half), there)):
                p = shrunk(px, k)
                a[y >> k:(y + h) >> k, x >> k:(x + w) >> k], b[y >> k:(y + h) >> k, x >> k:(x + w) >> k] = spread(p), p[..., 3]
    for name, px, a in (('rooms', atlas, there[0]), ('rooms-1k', half, there[1])):
        p = image(px)
        p.putalpha(Image.fromarray(np.rint(a.clip(0, 1) * 255).astype('uint8')))
        p.save(os.path.join(out, name + '.webp'), quality=90, method=6, exact=True)
    fine = [r for r in plan if r['kind'] in ('office', 'home')]
    if not any(r['name'] in missing for r in fine):
        upper = np.zeros((2048, 4096, 3), 'float32')
        for k, r in enumerate([r for r in fine if r['kind'] == 'office'] + [r for r in fine if r['kind'] == 'home']):
            w = 1024 if r['kind'] == 'office' else 512
            i, top = (k, 0) if w == 1024 else (k - 8, 1024)
            y, x = top + i // (4096 // w) * 512, i % (4096 // w) * w
            upper[y:y + 512, x:x + w] = np.clip(resized(np.load(os.path.join(out, 'cells', r['name'] + '.npy')), w, 512), 0, 1)
        image(upper).save(os.path.join(out, 'rooms-upper.webp'), quality=88, method=6)
    if missing:
        print('no sheets yet, rooms without a render: ' + ' '.join(missing))
        return
    with open(os.path.join(out, 'rooms.json'), 'w') as f:
        f.write('[\n  ' + ',\n  '.join(lines) + '\n]\n')
    packed = Image.open(os.path.join(out, 'rooms.webp')).convert('RGB')         # (the cards' alpha dropped)
    contact_sheet(plan, packed).save(os.path.join(out, 'rooms.jpg'), quality=90)
    oblique_sheet(plan, packed).save(os.path.join(out, 'rooms-oblique.jpg'), quality=90)
    if '--install' in sys.argv:
        for name, folder in PLACE.items():
            os.makedirs(os.path.join(REPO, folder), exist_ok=True)
            shutil.copy(os.path.join(out, name), os.path.join(REPO, folder, name))


if __name__ == '__main__':
    main()
