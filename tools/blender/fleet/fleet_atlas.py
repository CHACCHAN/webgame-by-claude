"""
The one picture all of the town's vehicles share (2048 × 2048): what is written on them, what is too fine to be a shape. Run by the
host's python (PIL, numpy): `python3 fleet_atlas.py <out dir>` → `atlas.png` and `atlas.json` (each cell's place; row 0 at the top, as
the game reads it). All names on it are invented; the districts on the plates are those of Tokyo's real plates.
"""
import json
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

N = 2048
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-{}.ttc'
out = Image.new('RGBA', (N, N), (128, 128, 128, 255))
cells = {}
rng = np.random.default_rng(7)


def font(size, w='Bold'):
    return ImageFont.truetype(FONT.format(w), size)


class Shelf:
    """places from left to right, row by row, 6 px apart"""
    x, y, h = 4, 4, 0

    def take(self, w, h):
        if self.x + w + 4 > N:
            self.x, self.y, self.h = 4, self.y + self.h + 8, 0
        at = (self.x, self.y)
        self.x += w + 8
        self.h = max(self.h, h)
        if self.y + self.h > N:
            raise SystemExit('the atlas is full')
        return at


shelf = Shelf()


def put(name, im, step=0, bleed=3):
    """a cell; step: px from one of its pictures to the next"""
    im = im.convert('RGBA')
    w, h = im.size
    x, y = shelf.take(w, h)
    for d in range(bleed, 0, -1):                                            # its edge goes on round it: the smaller levels of the texture read there
        out.paste(im.resize((w + 2 * d, h + 2 * d), Image.NEAREST), (x - d, y - d))
    out.paste(im, (x, y))
    cells[name] = [x / N, y / N, (x + w) / N, (y + h) / N, step / N]


def word(size, s, colour, back, f=None, wide=1.0, at=(0.5, 0.5), high=0.8, stroke=0):
    """a word in the middle of a picture, `high` of it high"""
    k = 4
    W, H = size[0] * k, size[1] * k
    f = f or 'Bold'
    big = font(int(H * high), f)
    box = big.getbbox(s, stroke_width=stroke * k)
    t = Image.new('L', (max(1, box[2] - box[0] + 8), max(1, box[3] - box[1] + 8)))
    ImageDraw.Draw(t).text((4 - box[0], 4 - box[1]), s, 255, big, stroke_width=stroke * k)
    r = min(H * high / t.size[1], W * 0.94 / (t.size[0] * wide))
    t = t.resize((max(1, int(t.size[0] * wide * r)), max(1, int(t.size[1] * r))), Image.LANCZOS)
    im = Image.new('RGBA', (W, H), back)
    im.paste(Image.new('RGBA', t.size, colour), (int(W * at[0] - t.size[0] / 2), int(H * at[1] - t.size[1] / 2)), t)
    return im.resize(size, Image.LANCZOS)


# ---------------------------------------------------------------------------------------------------- number plates
WHITE, GREEN, YELLOW, BLACK = (236, 238, 234, 255), (12, 74, 40, 255), (240, 196, 24, 255), (18, 18, 18, 255)
INK = (10, 66, 38, 255)
PLATES = {'white': (WHITE, INK), 'green': (GREEN, WHITE), 'yellow': (YELLOW, BLACK)}
AREAS = ['品川 500', '練馬 330', '足立 583', '世田谷 301', '杉並 502', '江東 331', '板橋 480', '品川 334']
SOLD = ['品川 501', '練馬 502', '足立 500', '世田谷 500', '品川 500', '江東 500', '板橋 501', '練馬 100']
KANA = list('さすせそたちつて')
TRADE = list('あいうえかきくけ')


def digit(ch, ink, back):
    """a plate's digit: high, narrow, of an even stroke"""
    return word((52, 84), ch, ink, back, 'Medium', wide=0.86, high=0.98, stroke=1)


for k, (back, ink) in PLATES.items():
    p = Image.new('RGBA', (330, 165), back)
    d = ImageDraw.Draw(p)
    d.rounded_rectangle((3, 3, 326, 161), 12, outline=tuple(int(c * 0.86) for c in back[:3]) + (255,), width=3)
    for x in (72, 258):                                                       # the two bolts
        d.ellipse((x - 7, 12, x + 7, 26), fill=(150, 150, 150, 255)); d.ellipse((x - 4, 15, x + 4, 23), fill=(84, 84, 84, 255))
    put(f'plate_{k}', p)
    strip = Image.new('RGBA', (52 * 10, 84), back)
    for i in range(10):
        strip.paste(digit(str(i), ink, back), (52 * i, 0))
    put(f'digit_{k}', strip, 52)
    areas = SOLD if k == 'green' else [a[:-3] + b for a, b in zip(AREAS, ('580', '581', '480', '580', '583', '480', '582', '581'))] if k == 'yellow' else AREAS
    strip = Image.new('RGBA', (170 * 8, 36), back)
    for i, a in enumerate(areas):
        strip.paste(word((170, 36), a, ink, back, 'Bold', high=0.92), (170 * i, 0))
    put(f'area_{k}', strip, 170)
    strip = Image.new('RGBA', (40 * 8, 40), back)
    for i, a in enumerate(TRADE if k == 'green' else KANA):
        strip.paste(word((40, 40), a, ink, back, 'Bold', high=0.9), (40 * i, 0))
    put(f'kana_{k}', strip, 40)
    put(f'dash_{k}', word((40, 84), '-', ink, back, 'Black', high=0.12, wide=1.1))

# ---------------------------------------------------------------------------------------------------- a taxi's words
FIRMS = ['宵待交通', '朧自動車', '霧笛タクシー', '灯町交通']
# (stuck on the paint: alpha 0 is the paint)
GOLD = (214, 178, 92)


def stuck(size, s, ink, f='Medium', **k):
    return word(size, s, (*ink, 255), (*ink, 0), f, **k)


strip = Image.new('RGBA', (300 * 4, 58), (*GOLD, 0))
for i, a in enumerate(FIRMS):
    strip.paste(stuck((300, 58), a, GOLD, high=0.82), (300 * i, 0))
put('firm', strip, 300)
put('taxi_word', stuck((210, 58), 'TAXI', GOLD, 'Bold', high=0.84))
put('radio', stuck((130, 58), '無線', GOLD, high=0.8))
strip = Image.new('RGBA', (52 * 10, 84), (*GOLD, 0))
for i in range(10):
    strip.paste(word((52, 84), str(i), (*GOLD, 255), (*GOLD, 0), 'Medium', wide=0.86, high=0.9), (52 * i, 0))
put('digit_gold', strip, 52)
# … what a firm has written on its van's door: some have, some have not
strip = Image.new('RGBA', (320 * 6, 96), (20, 30, 60, 0))
for i, (a, ink) in enumerate((('朝霧ベーカリー', (120, 52, 24)), ('(有)月見工務店', (20, 34, 86)), None, ('夜長電設', (24, 92, 60)), None, ('白樺クリーニング', (26, 80, 150)))[j] or ('', (20, 30, 60)) for j in range(6)):
    if a:
        cell = Image.new('RGBA', (320, 96), (*ink, 0))
        cell.paste(stuck((320, 58), a, ink, 'Bold', high=0.8), (0, 0))
        cell.paste(stuck((320, 30), 'TEL 03-0000-0000', ink, 'Medium', high=0.8), (0, 62))
        strip.paste(cell, (320 * i, 0))
put('trade', strip, 320)
# … and an advert on a taxi's door: a white board, or none
# … what hauliers write on their boxes: two firms, the third is a rented one
strip = Image.new('RGBA', (512 * 3, 176), (20, 40, 110, 0))
for i, (a, b, ink) in enumerate((('霧笛運輸', 'MUTEKI TRANSPORT', (18, 44, 120)), ('はなの木', '花と緑のおとどけ', (24, 108, 62)))):
    cell = Image.new('RGBA', (512, 176), (*ink, 0))
    cell.paste(stuck((512, 116), a, ink, 'Black', high=0.86), (0, 0))
    cell.paste(stuck((512, 44), b, ink, 'Bold', high=0.8), (0, 126))
    strip.paste(cell, (512 * i, 0))
put('haul', strip, 512)
strip = Image.new('RGBA', (300 * 4, 220), (236, 236, 232, 0))


def board(top, low, ink, back):
    im = Image.new('RGBA', (300, 220), (*back, 255))
    im.paste(word((280, 96), top, (*ink, 255), (*back, 255), 'Black', high=0.8), (10, 26))
    im.paste(word((280, 44), low, (*ink, 255), (*back, 255), 'Medium', high=0.8), (10, 146))
    return im


strip.paste(board('夜でも来る', 'アプリで呼べるタクシー', (24, 40, 110), (238, 238, 234)), (0, 0))
strip.paste(board('ヨル', '迎車はアプリから', (240, 236, 210), (190, 60, 34)), (600, 0))
put('board', strip, 300)
strip = Image.new('RGBA', (300 * 4, 92), WHITE)
for i, a in enumerate(FIRMS):
    strip.paste(word((300, 92), a, (24, 40, 110, 255), (250, 246, 226, 255), 'Black', high=0.62), (300 * i, 0))
put('roof', strip, 300)
strip = Image.new('RGBA', (240 * 2, 96), BLACK)


def led(size, s, colour):
    """a display of light dots"""
    w, h = size[0] // 4, size[1] // 4
    f = font(int(h * 1.02), 'Medium')
    t = Image.new('L', (w * 4, h * 4))
    big = font(int(h * 3.7), 'Medium')
    b = big.getbbox(s)
    if b[2] - b[0] > w * 3.8:                                                # (as wide as its place at most: smaller, not cut off)
        big = font(int(h * 3.7 * w * 3.8 / (b[2] - b[0])), 'Medium')
        b = big.getbbox(s)
    ImageDraw.Draw(t).text(((w * 4 - b[2] - b[0]) / 2, (h * 4 - b[3] - b[1]) / 2), s, 255, big)
    a = np.asarray(t.resize((w, h), Image.BOX), float) / 255
    a = np.clip((a - 0.25) * 2.2, 0, 1)
    a = np.kron(a, np.ones((4, 4)))
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    dot = np.clip(1.5 - np.hypot(xx % 4 - 1.5, yy % 4 - 1.5) * 0.75, 0.12, 1)
    c = np.array(colour, float)[None, None] * (a * dot)[..., None] + 10
    return Image.fromarray(np.clip(np.dstack([c, np.full(a.shape, 255)]), 0, 255).astype(np.uint8), 'RGBA').resize(size, Image.LANCZOS)


strip.paste(led((240, 96), '空車', (255, 60, 36)), (0, 0))
strip.paste(led((240, 96), '賃走', (70, 240, 120)), (240, 0))
put('fare', strip, 240)
# the bus: its line, by what and to where; before, beside the door, behind
LINES = [('若31', '曙橋・四谷三丁目', '新宿駅西口'), ('曙52', '若松町・曙橋', '四谷駅'), ('戸18', '大久保・戸山', '高田馬場駅')]
WHITE_LED, ORANGE = (255, 244, 226), (255, 150, 40)
for name, w, h, parts in (('dest', 512, 88, ((0.0, 0.24, 0), (0.24, 0.5, 1), (0.5, 1.0, 2))), ('aside', 256, 88, ((0.0, 0.32, 0), (0.32, 1.0, 2))), ('behind', 256, 64, ((0.0, 0.32, 0), (0.32, 1.0, 2)))):
    strip = Image.new('RGBA', (w * 3, h), (10, 10, 10, 255))
    for i, line in enumerate(LINES):
        for a, b, k in parts:
            strip.paste(led((int(w * (b - a)) // 4 * 4, h), line[k], ORANGE if k == 0 else WHITE_LED), (w * i + int(w * a), 0))
    put(name, strip, w)
put('busfirm', stuck((420, 60), 'ときわ木バス', (24, 58, 40), 'Bold', high=0.84))
put('price', word((300, 80), '初乗 500円', (30, 40, 90, 255), (240, 240, 236, 255), 'Bold', high=0.7))

# ---------------------------------------------------------------------------------------------------- fine metal and glass
SS = 4


def tile(w, h, f):
    yy, xx = np.mgrid[0:h * SS, 0:w * SS]
    a = f((xx + 0.5) / SS, (yy + 0.5) / SS)
    a = a.reshape(h, SS, w, SS, -1).mean((1, 3))
    return Image.fromarray(np.clip(np.dstack([a, np.ones((h, w))]) * 255, 0, 255).astype(np.uint8), 'RGBA')


def comb(x, y):
    """a grille of six-cornered holes"""
    s = 16.0
    u, v = x / s, y / s / math.sqrt(3)
    a = np.hypot((u + 0.5) % 1 - 0.5, ((v + 0.5) % 1 - 0.5) * math.sqrt(3))
    b = np.hypot(u % 1 - 0.5, (v % 1 - 0.5) * math.sqrt(3))
    d = np.minimum(a, b)
    bar = np.clip((d - 0.40) * 14, 0, 1)
    return np.repeat((0.012 + 0.15 * bar)[..., None], 3, -1)


def slats(x, y):
    d = np.abs((y / 18) % 1 - 0.5) * 2
    return np.repeat((0.012 + 0.17 * np.clip((d - 0.55) * 5, 0, 1) * (0.55 + 0.45 * ((y / 18) % 1)))[..., None], 3, -1)


def prisms(x, y):
    """a tail lamp's inside: little lenses round a hot middle"""
    u, v = x / 128 - 0.5, y / 128 - 0.5
    q = np.hypot((x / 9) % 1 - 0.5, (y / 9) % 1 - 0.5)
    r = np.hypot(u, v)
    # (bright round the bulb, a deep red out to the edge: a lens as bright all over is a sticker)
    a = (0.20 + 0.62 * np.exp(-(r / 0.24) ** 2) + 0.18 * np.exp(-(r / 0.5) ** 2)) * (1.25 - 1.1 * q)
    return np.repeat(a[..., None], 3, -1)


def ribs(x, y):
    """an indicator's or a reversing lamp's glass: fine upright ribs"""
    a = 0.66 + 0.20 * np.cos(x / 7 * 2 * math.pi) + 0.12 * np.exp(-((x / 128 - 0.5) ** 2 + (y / 128 - 0.5) ** 2) / 0.06)
    return np.repeat(a[..., None], 3, -1)


def reflex(x, y):
    a = 0.55 + 0.35 * (np.abs((x / 10 + y / 17) % 1 - 0.5) + np.abs((x / 10 - y / 17) % 1 - 0.5))
    return np.repeat(a[..., None], 3, -1)


put('comb', tile(256, 128, comb))
put('slats', tile(128, 128, slats))
put('prisms', tile(128, 128, prisms))
put('ribs', tile(128, 128, ribs))
put('reflex', tile(128, 64, reflex))
put('white', Image.new('RGBA', (16, 16), (255, 255, 255, 255)))


def dials():
    """what glows on a dashboard: speed, a map"""
    im = Image.new('RGBA', (256, 96), (6, 7, 9, 255))
    d = ImageDraw.Draw(im)
    d.arc((14, 10, 90, 86), 140, 400, (190, 210, 230, 255), 3)
    d.line((52, 48, 30, 66), (250, 80, 40, 255), 3)
    d.rectangle((112, 8, 246, 88), fill=(24, 40, 52, 255))
    for k in range(5):
        d.line((112, 16 + 17 * k, 246, 8 + 20 * k), (92, 110, 120, 255), 2)
    d.line((170, 8, 188, 88), (230, 170, 60, 255), 4)
    d.text((40, 60), '42', (220, 230, 240, 255), font(18))
    return im


put('dials', dials())


def sticker():
    """the round and the square ones behind every windscreen"""
    im = Image.new('RGBA', (64, 64), (210, 226, 240, 255))
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 63, 63), outline=(120, 160, 200, 255), width=3)
    d.text((14, 6), '9', (40, 90, 160, 255), font(40, 'Black'))
    return im


put('sticker', sticker())
# … and what is written on a motorway lorry's trailer: two hauliers, the third is a hired one
strip = Image.new('RGBA', (512 * 3, 104), (20, 40, 110, 0))
for i, (a, b, ink) in enumerate((('NEBELHORN', 'SPEDITION · LOGISTIK', (150, 26, 22)), ('Altmoor & Söhne', 'Kühltransporte seit 1961', (16, 60, 116)))):
    cell = Image.new('RGBA', (512, 104), (*ink, 0))
    cell.paste(stuck((512, 72), a, ink, 'Black', high=0.84), (0, 0))
    cell.paste(stuck((512, 26), b, ink, 'Bold', high=0.84), (0, 76))
    strip.paste(cell, (512 * i, 0))
put('sped', strip, 512)
# … and in what is left of the last row: the names on the tail gates (nobody's cars), the round sticker of a low consumption
x0, y0 = shelf.x, shelf.y
CHROME = (118, 121, 126)
for i, a in enumerate(('ASANAGI', 'KONOHA', 'Hinata', 'YUNAGI', 'MINAMO', 'TSUBAME', 'TSUGUMI', 'Suzume')):
    w, h = 150, 30
    x, y = x0 + (w + 8) * (i % 3), y0 + (h + 6) * (i // 3)
    im = stuck((w, h), a, CHROME, 'Bold', wide=1.25, high=0.80)
    for d in (3, 2, 1):
        out.paste(im.resize((w + 2 * d, h + 2 * d), Image.NEAREST), (x - d, y - d))
    out.paste(im, (x, y))
    cells[f'name{i}'] = [x / N, y / N, (x + w) / N, (y + h) / N, 0]
k = 4
im = Image.new('RGBA', (30 * k, 30 * k), (236, 240, 240, 255))
d = ImageDraw.Draw(im)
d.ellipse((0, 0, 30 * k - 1, 30 * k - 1), fill=(38, 132, 74, 255))
d.pieslice((0, 0, 30 * k - 1, 30 * k - 1), 180, 360, fill=(30, 104, 170, 255))
d.rectangle((3 * k, 11.5 * k, 27 * k, 19 * k), fill=(238, 242, 240, 255))
d.ellipse((12 * k, 4 * k, 18 * k, 10 * k), fill=(236, 214, 70, 255))
im = im.resize((30, 30), Image.LANCZOS)
x, y = x0 + 158 * 2, y0 + 36 * 2
out.paste(im, (x, y))
cells['eco'] = [x / N, y / N, (x + 30) / N, (y + 30) / N, 0]

folder = sys.argv[1]
out.save(f'{folder}/atlas.png')
json.dump(cells, open(f'{folder}/atlas.json', 'w'), ensure_ascii=False, indent=0)
print('atlas', shelf.y + shelf.h, 'of', N)
