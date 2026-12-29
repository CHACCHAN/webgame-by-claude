#!/usr/bin/env python3
"""
What is painted on the drinks machines (python3 -I with PIL; run by vending_machine.py):
    python3 -I paint_vending.py <outdir>
Everything is drawn from numbers, no photograph's pixels. Fonts: Noto Sans and Noto Serif CJK JP (SIL OFL 1.1). Every maker and drink is invented.

For each machine <name> of vending_plan.MACHINES:
  <name>_door.png    the whole front square on, 1600 px/m: the door's print, the poster, the plates round the money, the flap, the stickers
  <name>_case.png    the display case square on (y from CASE_Y0 up): the cards behind the samples, the price strips, rails, buttons
  <name>_glow.png    the same place: what gives light itself (price figures, the ring of a button)
  <name>_goods.png   the samples' labels, 10 x 3 cells of CELL px, foot down, WRAP degrees of the way round
  <name>_side.png    the maker's name on the cabinet's side, 0.52 x 1.20 m
"""
import colorsys
import math
import os
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vending_plan as P  # noqa: E402

S = 1600                                     # px per metre
CASE_Y0, CASE_Y1 = 0.70, 1.78
SANS, SERIF = '/usr/share/fonts/opentype/noto/NotoSansCJK-%s.ttc', '/usr/share/fonts/opentype/noto/NotoSerifCJK-%s.ttc'
_fonts = {}


def font(px, weight='Bold', serif=False):
    k = (max(4, int(px)), weight, serif)
    if k not in _fonts:
        _fonts[k] = ImageFont.truetype((SERIF if serif else SANS) % weight, k[0], index=0)
    return _fonts[k]


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) if isinstance(h, str) else tuple(h)


def mix(a, b, t):
    a, b = rgb(a), rgb(b)
    return tuple(int(round(x + (y - x) * t)) for x, y in zip(a, b))


def light(c):
    r, g, b = rgb(c)
    return 0.3 * r + 0.59 * g + 0.11 * b


class Sheet:
    """a picture in metres: x from the machine's middle, y up"""

    def __init__(self, y0, y1, fill):
        self.y1 = y1
        self.im = Image.new('RGB', (round(P.W * S), round((y1 - y0) * S)), rgb(fill))
        self.d = ImageDraw.Draw(self.im)

    def x(self, v):
        return (v + P.W / 2) * S

    def y(self, v):
        return (self.y1 - v) * S

    def box(self, x0, x1, y0, y1, fill=None, r=0.0, line=None, width=0.001):
        b = [self.x(x0), self.y(y1), self.x(x1), self.y(y0)]
        self.d.rounded_rectangle(b, r * S, fill=rgb(fill) if fill else None, outline=rgb(line) if line else None, width=max(1, round(width * S)))

    def disc(self, x, y, rx, ry=None, fill=None, line=None, width=0.001):
        ry = ry or rx
        self.d.ellipse([self.x(x - rx), self.y(y + ry), self.x(x + rx), self.y(y - ry)], fill=rgb(fill) if fill else None, outline=rgb(line) if line else None,
                       width=max(1, round(width * S)))

    def text(self, x, y, s, h, fill, weight='Bold', serif=False, anchor='mm', wide=None):
        """`h` = height of the letters' square (m); `wide`: squeezed to that width"""
        f = font(h * S, weight, serif)
        if wide:
            w = self.d.textlength(s, font=f) / S
            if w > wide:
                f = font(h * S * wide / w, weight, serif)
        self.d.text((self.x(x), self.y(y)), s, font=f, fill=rgb(fill), anchor=anchor)

    def column(self, x, y, s, h, fill, weight='Bold', serif=False, pitch=1.02):
        """from the top down, `y` = the middle of the column"""
        for k, c in enumerate(s):
            c = '︱' if c == 'ー' else c
            self.text(x, y + ((len(s) - 1) / 2 - k) * h * pitch, c, h, fill, weight, serif)

    def shade(self, x0, x1, y0, y1, top, foot):
        a, b = rgb(top), rgb(foot)
        n = round((y1 - y0) * S)
        for i in range(n):
            t = i / max(1, n - 1)
            self.d.line([self.x(x0), self.y(y1) + i, self.x(x1), self.y(y1) + i], fill=tuple(int(p + (q - p) * t) for p, q in zip(a, b)))

    def paste(self, pic, x0, y1, r=0.0):
        m = Image.new('L', pic.size, 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, pic.width - 1, pic.height - 1], r * S, fill=255)
        self.im.paste(pic, (round(self.x(x0)), round(self.y(y1))), m)


# ------------------------------------------------------------------------------------------------ what the drinks look like

# word, drink's or can's colour, label, second colour, ink, cap, device, small line
GOODS = {
    'tea': ('山彦茶', '#8d9a2c', '#1d6a34', '#cfd36a', '#ffffff', '#f4f4ee', 'leaf', '急須でいれた味'),
    'dark tea': ('濃い山彦', '#5f7a1c', '#123f22', '#d8c25a', '#f4ecc8', '#123f22', 'leaf', '茶葉二倍'),
    'roast': ('焙じ茶', '#8a4a16', '#efe4c8', '#8a3a18', '#5a2412', '#efe4c8', 'steam', '石窯で焙煎'),
    'jasmine': ('茉莉花茶', '#c9b45a', '#f4f2e4', '#e7b93a', '#2c5a34', '#e7d27a', 'flower', '香りひらく'),
    'oolong': ('烏龍茶', '#7a3a12', '#3b1712', '#d0a048', '#f0d28e', '#241310', 'crest', '半発酵'),
    'barley': ('麦の茶', '#9a5418', '#f3b92a', '#c02a1c', '#8a1c10', '#ffffff', 'sun', 'カフェインゼロ'),
    'water': ('朧の水', '#dcecf2', '#2a83cc', '#ffffff', '#ffffff', '#ffffff', 'peak', '峠の湧き水'),
    'sport': ('走る水', '#e2ebee', '#1c57c0', '#ffffff', '#ffffff', '#1c57c0', 'wave', '水分補給'),
    'cola': ('コーラ', '#1c0a06', '#c1121c', '#ffffff', '#ffffff', '#c1121c', 'bubbles', '強炭酸'),
    'lemon': ('檸檬水', '#f3e27c', '#ffd61a', '#ffffff', '#1d7a3c', '#ffd61a', 'citrus', '果汁一割'),
    'cider': ('朧サイダー', '#dcf0f0', '#15935a', '#ffffff', '#ffffff', '#15935a', 'bubbles', '透きとおる'),
    'grape': ('葡萄', '#4c1a52', '#5b2a8c', '#c79be2', '#ffffff', '#f2eef6', 'grape', '皮ごとしぼり'),
    'orange': ('蜜柑', '#f38a12', '#f47d0e', '#ffe3b0', '#ffffff', '#f47d0e', 'citrus', '温州みかん'),
    'peach': ('白桃', '#f6d9d2', '#f4a6b0', '#ffffff', '#b8283c', '#ffffff', 'drop', 'もも果汁入り'),
    'energy': ('力水', '#0f2e1c', '#0f2e1c', '#8fe02c', '#8fe02c', '#0f2e1c', 'bolt', '覚醒'),
    'black': ('夜霧', '#17171a', '#17171a', '#c9a24c', '#f0dfae', '#1c1c20', 'crest', '無糖 ブラック'),
    'blue': ('朝霧', '#173f7c', '#173f7c', '#d9e1e8', '#ffffff', '#173f7c', 'peak', '無糖'),
    'fine': ('微糖', '#8c1a1c', '#8c1a1c', '#e9d6a4', '#f8ecc8', '#c9a24c', 'crest', '深煎り'),
    'gold': ('金の豆', '#bd9034', '#bd9034', '#3c1c0a', '#3c1c0a', '#bd9034', 'beans', '贅沢仕立て'),
    'latte': ('牛乳珈琲', '#ecdfc6', '#ecdfc6', '#8a5a34', '#5c3018', '#7a4a26', 'beans', 'たっぷりミルク'),
    'cocoa': ('ココア', '#6a3218', '#6a3218', '#e9cf9c', '#f8ead0', '#6a3218', 'steam', '純カカオ'),
    'corn': ('コーン', '#f4c51c', '#f4c51c', '#2c8a3c', '#1f6a2c', '#f4c51c', 'sun', 'つぶ入りスープ'),
    'azuki': ('しるこ', '#a42838', '#a42838', '#f3e3cc', '#ffffff', '#a42838', 'flower', '北の小豆'),
}


def device(d, kind, cx, cy, r, a, b):
    """a label's picture: `a` on `b`"""
    if kind == 'leaf':
        for s, k in ((-1, 1.0), (1, 0.8)):
            tip = (cx + s * r * k, cy - r * 0.75 * k)
            d.polygon([(cx, cy + r * .55), (cx + s * r * .15 * k, cy - r * .35 * k), tip, (cx + s * r * .75 * k, cy + r * .2 * k)], fill=a)
            d.line([(cx, cy + r * .55), tip], fill=b, width=max(1, int(r * .07)))
    elif kind == 'peak':
        d.polygon([(cx - r * 1.25, cy + r * .6), (cx - r * .25, cy - r * .8), (cx + r * .2, cy - r * .15), (cx + r * .5, cy - r * .5), (cx + r * 1.25, cy + r * .6)], fill=a)
        d.polygon([(cx - r * .25, cy - r * .8), (cx - r * .55, cy - r * .36), (cx - r * .3, cy - r * .46), (cx - r * .12, cy - r * .3), (cx + r * .04, cy - r * .4)], fill=b)
    elif kind == 'sun':
        for k in range(12):
            t = k * math.pi / 6
            d.line([(cx + math.cos(t) * r * .7, cy + math.sin(t) * r * .7), (cx + math.cos(t) * r * 1.1, cy + math.sin(t) * r * 1.1)], fill=a, width=max(2, int(r * .13)))
        d.ellipse([cx - r * .58, cy - r * .58, cx + r * .58, cy + r * .58], fill=a)
    elif kind == 'citrus':
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=a)
        d.ellipse([cx - r * .86, cy - r * .86, cx + r * .86, cy + r * .86], fill=mix(b, a, .25))
        for k in range(8):
            t = k * math.pi / 4
            d.line([(cx, cy), (cx + math.cos(t) * r * .86, cy + math.sin(t) * r * .86)], fill=a, width=max(2, int(r * .09)))
    elif kind == 'grape':
        for row in range(4):
            for k in range(4 - row):
                x, y = cx + (k - (3 - row) / 2) * r * .5, cy - r * .6 + row * r * .45
                d.ellipse([x - r * .27, y - r * .27, x + r * .27, y + r * .27], fill=mix(a, b, .12 * ((k + row) % 3)))
    elif kind == 'bubbles':
        q = random.Random(int(cx * 7 + cy))
        for k in range(22):
            x, y, s = cx + q.uniform(-1.4, 1.4) * r, cy + q.uniform(-1, 1) * r, q.uniform(.06, .2) * r
            d.ellipse([x - s, y - s, x + s, y + s], outline=a, width=max(1, int(r * .05)), fill=a if k % 3 == 0 else None)
    elif kind == 'wave':
        for k in range(4):
            y = cy + (k - 1.5) * r * .42
            d.line([(cx + (i / 24 - .5) * r * 3.4, y + math.sin(i * .55 + k) * r * .16) for i in range(25)], fill=a, width=max(2, int(r * .13)), joint='curve')
    elif kind == 'flower':
        for k in range(5):
            t = k * math.tau / 5 - math.pi / 2
            x, y = cx + math.cos(t) * r * .5, cy + math.sin(t) * r * .5
            d.ellipse([x - r * .38, y - r * .38, x + r * .38, y + r * .38], fill=a)
        d.ellipse([cx - r * .2, cy - r * .2, cx + r * .2, cy + r * .2], fill=b)
    elif kind == 'beans':
        for x, y in ((-.5, .1), (.45, -.15), (0, .55)):
            x, y = cx + x * r, cy + y * r
            d.ellipse([x - r * .42, y - r * .28, x + r * .42, y + r * .28], fill=a)
            d.arc([x - r * .5, y - r * .1, x + r * .5, y + r * .3], 200, 340, fill=b, width=max(1, int(r * .08)))
    elif kind == 'steam':
        for k in (-1, 0, 1):
            d.line([(cx + k * r * .5 + math.sin(i * .5 + k) * r * .16, cy - r * .7 + i * r * .11) for i in range(13)], fill=a, width=max(2, int(r * .12)), joint='curve')
    elif kind == 'drop':
        d.ellipse([cx - r * .75, cy - r * .6, cx + r * .75, cy + r * .75], fill=mix(a, '#f07a86', .5))
        d.arc([cx - r * .35, cy - r * .9, cx + r * .75, cy + r * .8], 100, 230, fill=a, width=max(2, int(r * .09)))
        d.ellipse([cx + r * .05, cy - r * 1.0, cx + r * .7, cy - r * .55], fill=(110, 160, 70))
    elif kind == 'bolt':
        d.polygon([(cx + r * .3, cy - r), (cx - r * .6, cy + r * .15), (cx - r * .05, cy + r * .15), (cx - r * .3, cy + r), (cx + r * .6, cy - r * .2), (cx + r * .05, cy - r * .2)], fill=a)
    elif kind == 'crest':
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=a, width=max(2, int(r * .1)))
        d.ellipse([cx - r * .78, cy - r * .78, cx + r * .78, cy + r * .78], outline=a, width=max(1, int(r * .04)))
        d.polygon([(cx - r * .6, cy + r * .35), (cx - r * .1, cy - r * .45), (cx + r * .15, cy - r * .05), (cx + r * .3, cy - r * .25), (cx + r * .6, cy + r * .35)], fill=a)


def goods(key, d0):
    """one sample's wrap: u over WRAP degrees, v over its height, foot down"""
    form, name = key.lstrip('+').split(' ', 1)
    word, drink, label, second, ink, cap, dev, line = GOODS[name]
    w, h = P.CELL
    c = Image.new('RGB', (w, h), rgb(drink))
    d = ImageDraw.Draw(c)
    H = P.FORMS[form][-1][1]
    y = lambda m: h - m / H * h                                   # metres above its foot
    cx = w / 2
    mm = w / (math.radians(P.WRAP) * 0.032) / 1000                # px per mm round it
    if form in ('pet', 'short'):
        # the drink through the bottle: darker to the sides, lighter where the light comes through from behind
        for x in range(w):
            t = abs(x / w - .5) * 2
            d.line([(x, 0), (x, h)], fill=mix(drink, '#000000' if light(drink) < 150 else '#5a7480', .10 + .34 * t ** 2.2))
        clear = light(drink) > 200
        for k in range(5):                                        # the bottle's own ribs
            yy = y(H * (.05 + k * .026))
            d.line([(0, yy), (w, yy)], fill=mix(drink, '#ffffff', .35), width=2)
        for k in range(9 if form == 'pet' else 5):                # and the facets of its shoulder
            x = cx + (k - (4 if form == 'pet' else 2)) * w * .085
            d.line([(x, y(H * .70)), (cx + (x - cx) * .62, y(H * .86))], fill=mix(drink, '#ffffff', .5 if clear else .28), width=2)
        l0, l1 = (.040, .128) if form == 'pet' else (.018, .079)
        neck = .1865 if form == 'pet' else .1065
        d.rectangle([0, 0, w, y(neck)], fill=rgb(cap))
        for k in range(26):
            x = k * w / 26
            d.line([(x, 0), (x, y(neck))], fill=mix(cap, '#000000', .16), width=1)
        d.rectangle([0, y(neck) - 2, w, y(neck) + 3], fill=mix(cap, '#000000', .3))
    else:
        steel = '#c9cdd0'
        l0, l1 = {'can': (.010, .110), 'slim': (.009, .095), 'neck': (.004, .112)}[form]
        d.rectangle([0, 0, w, h], fill=rgb(steel))
        if form == 'neck':
            d.rectangle([0, 0, w, y(.112)], fill=rgb(label))
            d.rectangle([0, 0, w, y(.134)], fill=rgb(cap if light(cap) > 60 else '#c9a24c'))
            for k in range(30):
                d.line([(k * w / 30, 0), (k * w / 30, y(.134))], fill=mix(cap, '#000000', .25), width=1)
    y0, y1 = y(l1), y(l0)
    lh = y1 - y0
    d.rectangle([0, y0, w, y1], fill=rgb(label))
    style = d0.randrange(4)
    if style == 0:
        d.rectangle([0, y0, w, y0 + lh * .10], fill=rgb(second))
        d.rectangle([0, y1 - lh * .15, w, y1], fill=rgb(second))
    elif style == 1:
        d.polygon([(0, y1), (0, y1 - lh * .34), (w, y1 - lh * .14), (w, y1)], fill=rgb(second))
    elif style == 2:
        d.rectangle([0, y1 - lh * .30, w, y1 - lh * .27], fill=rgb(second))
        d.rectangle([0, y1 - lh * .05, w, y1], fill=rgb(second))
    else:
        d.ellipse([cx - w * .44, y0 - lh * .20, cx + w * .44, y0 + lh * .40], fill=mix(label, second, .55))
    front = w * .40                                                # what one reads from the front
    n = len(word)
    if n <= 3 or form in ('pet', 'neck'):
        size = min(front * .56, (lh * .50 if form in ('pet', 'short') else lh * .56) / n)
        top = y0 + lh * (.32 if form in ('pet', 'short') else .35 if n <= 3 else .30)
        r = min(front * .30, lh * .125)
        device(d, dev, cx, y0 + lh * .17, r, rgb(second) if style != 3 else rgb(ink), rgb(label))
        f = font(size, 'Black', serif=dev in ('leaf', 'crest', 'steam', 'flower', 'peak'))
        for k, ch in enumerate(word):
            d.text((cx, top + size * .5 + k * size * .98), '︱' if ch == 'ー' else ch, font=f, fill=rgb(ink), anchor='mm',
                   stroke_width=max(0, int(size * .035)), stroke_fill=mix(label, '#000000', .35) if light(ink) > 140 else mix(label, '#ffffff', .6))
        foot = top + n * size * .98
    else:
        size = front * 1.08 / n
        device(d, dev, cx, y0 + lh * .30, min(front * .42, lh * .2), rgb(second) if style != 3 else rgb(ink), rgb(label))
        d.text((cx, y0 + lh * .62), word, font=font(size, 'Black'), fill=rgb(ink), anchor='mm', stroke_width=1, stroke_fill=mix(label, '#000000', .3))
        foot = y0 + lh * .72
    on = second if style == 0 else label
    fl = font(min(front * 1.3 / len(line), 6.5 * mm), 'Bold')
    d.text((cx, y1 - lh * .075), line, font=fl, fill=rgb(ink) if abs(light(ink) - light(on)) > 70 else rgb('#1c1c1c' if light(on) > 120 else '#ffffff'),
           anchor='mm')
    for k in range(5):                                             # the small print beside it
        for sx in (.15, .85):
            d.line([(w * sx - w * .06, y0 + lh * (.42 + k * .055)), (w * sx + w * (.03 + .03 * ((k * 7) % 3)), y0 + lh * (.42 + k * .055))], fill=mix(label, ink, .5), width=2)
    if d0.random() < .3 and form != 'slim':                        # a sticker: new, limited
        r = w * .115
        x, yy = cx + w * .17, y0 + r * .7
        d.ellipse([x - r, yy - r, x + r, yy + r], fill=rgb(d0.choice(['#d8161e', '#e8b800', '#d8161e'])))
        d.text((x, yy), d0.choice(['新味', '人気', '限定']), font=font(r * .82, 'Black'), fill=(255, 255, 255), anchor='mm')
    return c


# ------------------------------------------------------------------------------------------------ behind the pane

SEG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgecd', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg'}


def digits(d, x, y, w, h, s, fill, off=None):
    """seven-segment figures, the left upper corner at (x, y) px, one figure w wide"""
    t = max(2, round(w * .17))
    for k, ch in enumerate(s):
        x0, x1 = x + k * w * 1.62, x + k * w * 1.62 + w
        ym = y + h / 2
        lines = dict(a=(x0, y, x1, y), b=(x1, y, x1, ym), c=(x1, ym, x1, y + h), d=(x0, y + h, x1, y + h), e=(x0, ym, x0, y + h), f=(x0, y, x0, ym), g=(x0, ym, x1, ym))
        for n, q in lines.items():
            if n in SEG.get(ch, ''):
                d.line(q, fill=fill, width=t)
            elif off:
                d.line(q, fill=off, width=t)


PRICE = {'pet': ['160', '170', '150', '160'], 'short': ['140', '130'], 'can': ['130', '140'], 'slim': ['130', '120', '130'], 'neck': ['150', '160']}
LOOKS = {
    'yogiri': dict(cards=['#0e4aa8', '#1186cf', '#d9731a'], ring='#4aa0ff', lever='#f08a1c', accent='#c9a24c', light='#eaf1ff'),
    'yamabiko': dict(cards=['#7cc06a', '#2f9a54', '#e2882a'], ring='#5ce07a', lever='#2f9a54', accent='#1d6a34', light='#f4f8ee'),
    'oboro': dict(cards=['#e8f2f4', '#19a06a', '#f2c81e'], ring='#ff6a4a', lever='#e8e8e8', accent='#ffffff', light='#f2f4ff'),
}


def case(m, out):
    look, q = LOOKS[m['name']], random.Random(m['name'])
    s, g = Sheet(CASE_Y0, CASE_Y1, '#eef0f1'), Sheet(CASE_Y0, CASE_Y1, '#000000')
    x0, x1, wy0, wy1 = P.WINDOW
    tops = [wy1] + [r - P.RAIL[2] for _, r in P.SHELVES[:2]]
    for row, (shelf, rail) in enumerate(P.SHELVES):
        top, hot = tops[row], [k.startswith('+') for k in m['rows'][row]]
        c = rgb(look['cards'][row])
        a, b = x0 + 0.030, x1 - 0.030
        s.shade(a, b, shelf, top - 0.010, mix(c, '#ffffff', .22), mix(c, '#000000', .10))
        d = s.d
        for k in range(1, 3):                                       # three cards side by side
            s.d.line([(s.x(a + (b - a) * k / 3), s.y(top)), (s.x(a + (b - a) * k / 3), s.y(shelf))], fill=mix(c, '#000000', .35), width=2)
        if row == 0:                                                # the maker's name over the samples
            s.text((a + b) / 2 - 0.08, top - 0.040, m['word'], 0.050, '#ffffff' if light(c) < 170 else look['cards'][1], 'Black', serif=m['name'] != 'oboro')
            s.box(b - 0.20, b - 0.03, top - 0.062, top - 0.020, '#0c2f66' if m['name'] != 'oboro' else '#b3121b', r=.004)
            s.text(b - 0.115, top - 0.041, '販売中', 0.030, '#ffe93a', 'Black')
        elif c[0] > 180 and c[2] < 80:                              # warm: leaves of autumn
            for _ in range(60):
                lx, ly, r = q.uniform(a, b), q.uniform(shelf, top - .02), q.uniform(.006, .015)
                col = rgb(q.choice(['#f3b63a', '#c8401c', '#f08a2a', '#a8301a']))
                turn, lobes, pts = q.uniform(0, math.tau), (.55, .85, 1.0, 1.1, 1.0, .85, .55), []
                for i, long in enumerate(lobes):                    # a maple leaf: seven points, a stalk
                    t = turn + (i - 3) * .62
                    pts += [(s.x(lx + math.cos(t - .31) * r * .40), s.y(ly + math.sin(t - .31) * r * .40)), (s.x(lx + math.cos(t) * r * long), s.y(ly + math.sin(t) * r * long))]
                d.polygon(pts, fill=col)
                d.line([(s.x(lx), s.y(ly)), (s.x(lx - math.cos(turn) * r * .8), s.y(ly - math.sin(turn) * r * .8))], fill=col, width=2)
        else:                                                       # cold: bubbles and light
            for _ in range(130):
                lx, ly, r = q.uniform(a, b), q.uniform(shelf, top - .02), q.uniform(.001, .006)
                s.disc(lx, ly, r, fill=mix(c, '#ffffff', q.uniform(.15, .6)))
        # the strip with the prices, the rail
        s.box(x0, x1, rail + P.RAIL[2] - .001, shelf + .001, '#dfe2e4')
        s.box(P.RAIL[0], P.RAIL[1], rail - P.RAIL[2] - .004, rail + P.RAIL[2] + .002, '#d3d7da')
        for i, cx in enumerate(P.COLS):
            form = m['rows'][row][i].lstrip('+').split(' ')[0]
            price = PRICE[form][(i + row) % len(PRICE[form])]
            y1, y0 = shelf - .0005, rail + P.RAIL[2] + .001
            half, mid = P.PITCH / 2 - .003, (y0 + y1) / 2
            s.box(cx - half, cx + half, y0, y1, '#c42a1e' if hot[i] else '#1c4fae', r=.0015)
            s.text(cx - half * .40, mid, 'あったか〜い' if hot[i] else 'つめた〜い', .0092, '#ffffff', 'Black', wide=half * 1.08)
            s.box(cx + half * .20, cx + half * .97, y0 + .001, y1 - .001, '#0b0b0d')
            hh = (y1 - y0) * .54
            for im, col, off in ((s.d, (255, 150, 40), (46, 24, 10)), (g.d, (255, 128, 24), None)):
                digits(im, s.x(cx + half * .28), s.y(mid + hh / 2), min(hh * S * .40, half * S * .60 / 4.24), hh * S, price, col, off)
            # the button: a dark oval, half of it a lamp
            rx, ry = P.BUTTON
            s.disc(cx, rail, rx, ry, '#8d9296')
            s.disc(cx, rail, rx - .0015, ry - .0015, '#101114')
            on = q.random() < .82
            col = '#ff6038' if hot[i] else look['ring']
            s.disc(cx - rx * .30, rail, rx * .52, ry * .66, mix(col, '#ffffff', .35) if on else '#2a2c30')
            if on:
                g.disc(cx - rx * .30, rail, rx * .52, ry * .66, col)
            if not on and q.random() < .5:
                for im in (s, g):
                    im.text(cx + rx * .50, rail, '売切', .0085, '#ff4030', 'Black')
    # the little lights below: the money put in, the reader's window, the plate over the notes' mouth
    x0, x1, y0, y1 = P.LEDS
    s.box(x0, x1, y0, y1, '#0c0c0e')
    x0, x1, y0, y1 = P.READER
    s.box(x0, x1, y0, y1, '#1b1c20')
    for im, col in ((s, '#cfe4ff'), (g, '#6f9ce0')):
        im.box(x0 + .014, x0 + .080, y1 - .036, y1 - .014, col, r=.002)
        im.text(x0 + .047, y1 - .025, 'いらっしゃいませ', .0072, '#0a1428', 'Bold')
    x0, x1, y0, y1 = P.NOTES
    for im, col in ((s, '#f0962c'), (g, '#c8620f')):
        im.box(x0 + .012, x1 - .012, y1 - .040, y1 - .014, col, r=.002)
        im.text((x0 + x1) / 2, y1 - .027, '1000円札', .0165, '#140a02', 'Black')
    x0, x1, y0, y1 = P.LEDS
    hh = (y1 - y0) * .46
    for im, col, off in ((s.d, (255, 70, 40), (50, 12, 8)), (g.d, (255, 40, 16), None)):
        digits(im, s.x(x0 + .026), s.y((y0 + y1) / 2 + hh / 2), hh * S * .50, hh * S, '   0', col, off)
    s.im.save(os.path.join(out, f"{m['name']}_case.png"))
    g.im.save(os.path.join(out, f"{m['name']}_glow.png"))


# ------------------------------------------------------------------------------------------------ the door

def poster(m, w, h):
    im = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(im)
    if m['name'] == 'yogiri':                                       # a pass by night, a cup
        for y in range(h):
            d.line([(0, y), (w, y)], fill=mix('#0b1536', '#3c5a9c', (y / h) ** 1.6))
        d.ellipse([w * .70, h * .10, w * .86, h * .10 + w * .16], fill=(244, 236, 206))
        for k, (c, a) in enumerate((('#1d2f63', .55), ('#121e44', .68), ('#080f26', .82))):
            d.polygon([(0, h)] + [(x * w / 24, h * (a - .13 * abs(math.sin(x * .37 + k * 2.1)) - .04 * math.sin(x * 1.3 + k))) for x in range(25)] + [(w, h)], fill=rgb(c))
        d.rounded_rectangle([w * .09, h * .30, w * .27, h * .90], w * .03, fill=(23, 23, 26))
        d.rounded_rectangle([w * .12, h * .20, w * .24, h * .31], w * .012, fill=(201, 162, 76))
        device(d, 'crest', w * .18, h * .50, w * .06, (201, 162, 76), (23, 23, 26))
        d.text((w * .18, h * .72), '夜霧', font=font(w * .06, 'Black', True), fill=(240, 223, 174), anchor='mm')
        d.text((w * .60, h * .38), '峠で、一服。', font=font(w * .105, 'Bold', True), fill=(255, 255, 255), anchor='mm')
        d.text((w * .60, h * .56), '夜霧珈琲　無糖ブラック', font=font(w * .046, 'Bold'), fill=(233, 214, 164), anchor='mm')
    elif m['name'] == 'yamabiko':                                   # rows of tea on a hillside
        for y in range(h):
            d.line([(0, y), (w, y)], fill=mix('#bfe3f2', '#f4f8e6', min(1, y / h * 2)))
        d.polygon([(0, h * .48), (w * .22, h * .24), (w * .42, h * .42), (w * .66, h * .20), (w, h * .46), (w, h), (0, h)], fill=(122, 168, 120))
        for k in range(9):
            yy = h * (.46 + .065 * k)
            d.line([(x * w / 20, yy + math.sin(x * .3 + k * .2) * h * .03) for x in range(21)], fill=mix('#3f8a3a', '#1d5a28', k / 9), width=int(h * .045), joint='curve')
        d.rectangle([0, h * .80, w, h], fill=(29, 106, 52))
        d.text((w * .5, h * .895), '新茶の季節　一番茶をつかいました', font=font(w * .046, 'Bold'), fill=(255, 255, 255), anchor='mm')
        d.text((w * .5, h * .27), '山彦茶', font=font(w * .19, 'Black', True), fill=(18, 74, 36), anchor='mm', stroke_width=int(w * .008), stroke_fill=(255, 255, 255))
    else:                                                           # bubbles
        for y in range(h):
            d.line([(0, y), (w, y)], fill=mix('#0c8a58', '#7fd8b0', y / h))
        q = random.Random(4)
        for _ in range(120):
            x, y, r = q.uniform(0, w), q.uniform(0, h), q.uniform(.004, .035) * w
            d.ellipse([x - r, y - r, x + r, y + r], outline=(225, 250, 238), width=max(1, int(r * .16)))
        d.text((w * .5, h * .34), 'しゅわっと、朧。', font=font(w * .115, 'Black'), fill=(255, 255, 255), anchor='mm', stroke_width=int(w * .008), stroke_fill=(8, 96, 60))
        d.rounded_rectangle([w * .16, h * .58, w * .84, h * .80], h * .1, fill=(179, 18, 27))
        d.text((w * .5, h * .69), '朧サイダー 強炭酸', font=font(w * .068, 'Black'), fill=(255, 255, 255), anchor='mm')
    return im


def door(m, out):
    look, body = LOOKS[m['name']], m['body']
    s = Sheet(0, P.H, body)
    dark = light(body) < 128
    ink, L = ('#ffffff' if dark else '#30343a'), P.L
    # what the maker prints on the door itself
    if m['name'] == 'yamabiko':
        s.shade(L, -L, 0.085, 0.300, body, '#8fc48a')
        for k, c in enumerate(('#a9d29c', '#5aa85a', '#1d6a34')):
            pts = [(s.x(L), s.y(0))] + [(s.x(L + P.W * i / 30), s.y(.235 - .06 * k + .035 * math.sin(i * .33 + k * 1.7))) for i in range(31)] + [(s.x(-L), s.y(0))]
            s.d.polygon(pts, fill=rgb(c))
        s.text(L + 0.43, 0.262, '山彦茶', .070, '#1d6a34', 'Black', True)
        s.text(L + 0.50, 1.796, '山の水でいれたお茶', .032, '#1d6a34', 'Bold', True)
    elif m['name'] == 'oboro':
        pts = [(s.x(L), s.y(.30))] + [(s.x(L + P.W * i / 30), s.y(.300 - .055 * (i / 30) ** 1.6 + .016 * math.sin(i * .28))) for i in range(31)]
        s.d.polygon(pts + [(x, y + .030 * S) for x, y in reversed(pts)], fill=(255, 255, 255))
        s.text(L + 0.43, 0.178, '朧サイダー', .078, '#ffffff', 'Black')
        s.text(L + 0.50, 1.796, 'しゅわっと、ひとやすみ', .032, '#ffffff', 'Black')
    else:
        s.text(L + 0.43, 0.215, '夜霧珈琲', .072, look['accent'], 'Bold', True)
        s.d.line([(s.x(L + .27), s.y(.163)), (s.x(L + .59), s.y(.163))], fill=rgb(look['accent']), width=3)
        s.text(L + 0.50, 1.796, '山あいの焙煎所から', .032, look['accent'], 'Bold', True)
    # the seams of the door: the hinge's side, the lock's side
    for x in (L + 0.046, -L - 0.033):
        s.d.line([(s.x(x), s.y(P.H)), (s.x(x), s.y(P.FOOT))], fill=mix(body, '#000000', .38), width=2)
        s.d.line([(s.x(x) + 2, s.y(P.H)), (s.x(x) + 2, s.y(P.FOOT))], fill=mix(body, '#ffffff', .25), width=1)
    # the poster
    x0, x1, y0, y1 = P.POSTER
    s.paste(poster(m, round((x1 - x0) * S), round((y1 - y0) * S)), x0, y1)
    # money: the figures' window, the plate round lever and slot, the notes' mouth, the card reader
    x0, x1, y0, y1 = P.LEDS
    s.box(x0 - .003, x1 + .003, y0 - .003, y1 + .003, '#17181b', r=.004)
    lx, ly, lr = P.LEVER
    cx, cy, cr = P.COIN
    for k in range(41):
        t = k / 40
        s.disc(lx + (cx - lx) * t, ly + (cy - ly) * t, lr + (cr - lr) * t, fill='#141518')
    s.text(lx + .002, ly + .037, 'おつり・返却', .0115, '#f2f2f2', 'Bold')
    s.text(cx - .002, cy + .0375, '10・50・100・500', .0050, '#f2f2f2', 'Bold')
    s.disc(cx, cy, .0315, line=look['lever'], width=.0016)
    x0, x1, y0, y1 = P.NOTES
    s.box(x0, x1, y0, y1, '#17181b')
    s.d.polygon([(s.x((x0 + x1) / 2 + a), s.y(y1 - b)) for a, b in ((-.006, .044), (.006, .044), (0, .051))], fill=(230, 230, 230))
    x0, x1, y0, y1 = P.READER
    s.box(x0, x1, y0, y1, '#1b1c20')
    rx, ry = (x0 + x1) / 2, y0 + .065
    s.disc(rx, ry, .042, line='#b9bdc2', width=.0014)
    s.disc(rx, ry, .036, fill='#222429')
    for k in range(3):
        s.d.arc([s.x(rx - .004 - .006 * k), s.y(ry + .009 + .006 * k), s.x(rx + .008 + .006 * k), s.y(ry - .009 - .006 * k)], -55, 55, fill=(214, 218, 222), width=3)
    s.text(rx, y0 + .0135, 'タッチしてください', .0078, '#d8dadd', 'Medium')
    # the stickers: how to reach the maker, where one is, the warnings
    a, b, t = L + .790, L + .912, .838
    s.box(a, b, t - .112, t, '#f7f7f2', r=.002, line='#1d6a34', width=.0018)
    s.box(a, b, t - .022, t, '#1d6a34', r=.002)
    s.text((a + b) / 2, t - .011, 'お問い合わせ', .0125, '#ffffff')
    for k, line in enumerate(('自販機番号  2 7 0 1 3 8', '故障のときは番号を', 'お知らせください', '受付 9:00 - 18:00', f'{m["word"]}販売')):
        s.text((a + b) / 2, t - .034 - .0165 * k, line, .0098 if k else .0112, '#22262a', 'Bold' if not k else 'Medium', wide=.112)
    a, b, t = L + .518, L + .640, .700
    s.box(a, b, t - .050, t, '#1c4fae', r=.003)
    s.text((a + b) / 2, t - .015, '電子マネー', .0150, '#ffffff', 'Black')
    s.text((a + b) / 2, t - .034, 'つかえます', .0135, '#ffffff', 'Bold')
    a, b, t = L + .650, L + .745, .700
    s.box(a, b, t - .050, t, '#f8f8f4', r=.002, line='#c42a1e', width=.0016)
    s.text((a + b) / 2, t - .014, '山頂 1-27', .0135, '#1a1c20', 'Black')
    s.text((a + b) / 2, t - .029, 'ここの住所です', .0090, '#1a1c20')
    s.text((a + b) / 2, t - .041, '急病は119 事件は110', .0082, '#c42a1e', wide=.086)
    x0, x1, y0, y1 = P.CUP
    s.box(x0 + .004, x1 - .004, y0 - .058, y0 - .018, '#f7f7f2', r=.0015, line='#50555c')
    s.text((x0 + x1) / 2, y0 - .026, '⚠ 警告', .0108, '#1a1c20', 'Black')
    for k, line in enumerate(('ゆすったり倒したり', 'しないでください')):
        s.text((x0 + x1) / 2, y0 - .039 - .0105 * k, line, .0080, '#1a1c20', 'Medium')
    s.text((x0 + x1) / 2, y1 + .018, 'つり銭', .0110, ink)
    # behind the change cup's flap
    s.box(x0, x1, y0, y1, '#1a1410')
    s.box(x0, x1, y0, y0 + .036, look['lever'] if m['name'] != 'oboro' else '#d8161e')
    # the flap of the port: smoked, the inside showing through, its instructions in white
    x0, x1, y0, y1 = P.PORT
    s.shade(x0, x1, y0, y1, '#1b1c1e', '#2e3032')
    s.shade(x0, x1, y0 + .060, y1 - .030, '#4a4d50', '#35383a')
    s.shade(x0, x1, y0 + .052, y0 + .060, '#77797a', '#2a2c2e')
    s.box(x0, x1, y0, y0 + .038, '#141516')
    for x in (x0 + .070, x1 - .070):
        s.disc(x, y0 + .083, .010, fill='#8a8d90')
        s.disc(x + .002, y0 + .085, .005, fill='#d8dadb')
    a, t = (x0 + x1) / 2 - .02, y1 - .032
    s.box(a - .100, a + .100, t - .052, t, None, line='#c8cacb', width=.0009)
    for x in (a - .012, a + .042):
        s.d.line([(s.x(x), s.y(t)), (s.x(x), s.y(t - .052))], fill=(200, 202, 203), width=1)
    s.text(a - .056, t - .010, '⚠ 注意', .0092, '#d8dadb')
    for k, line in enumerate(('商品は一本ずつ', 'お取りください', '奥に手を入れないで')):
        s.text(a - .056, t - .022 - .0105 * k, line, .0074, '#c8cacb', 'Medium')
    s.text(a + .015, t - .010, '取り出し方', .0074, '#d8dadb', 'Medium')
    s.d.polygon([(s.x(a + .003), s.y(t - .042)), (s.x(a + .020), s.y(t - .022)), (s.x(a + .030), s.y(t - .026)), (s.x(a + .014), s.y(t - .046))], fill=(200, 202, 203))
    s.disc(a + .071, t - .026, .019, line='#d8dadb', width=.0016)
    s.text(a + .071, t - .026, '押す', .0130, '#d8dadb', 'Black')
    # the rating plate
    x0, x1, y0, y1 = P.BADGE
    s.box(x0, x1, y0 + .062, y1 + .062, '#b9b9ae', r=.001, line='#7c7c74')
    s.text((x0 + x1) / 2, y1 + .052, '缶・ボトル自動販売機', .0072, '#2a2a28', 'Medium', wide=.088)
    for k in range(5):
        s.d.line([(s.x(x0 + .006), s.y(y1 + .040 - k * .008)), (s.x(x1 - .006 - .012 * ((k * 5) % 3)), s.y(y1 + .040 - k * .008))], fill=(84, 84, 78), width=3)
    s.im.save(os.path.join(out, f"{m['name']}_door.png"))


def side(m, out):
    """down the side: the maker's name, 0.52 x 1.20 m at 600 px/m"""
    look, body = LOOKS[m['name']], m['body']
    w, h = 312, 720
    im = Image.new('RGB', (w, h), rgb(body))
    d = ImageDraw.Draw(im)
    word, serif = m['word'], m['name'] != 'oboro'
    ink = {'yogiri': look['accent'], 'yamabiko': '#1d6a34', 'oboro': '#ffffff'}[m['name']]
    size = min(w * .62, h * .92 / len(word) / 1.02)
    top = (h - size * 1.02 * len(word)) / 2
    for k, c in enumerate(word):
        d.text((w / 2, top + size * (.5 + 1.02 * k)), '︱' if c == 'ー' else c, font=font(size, 'Black', serif), fill=rgb(ink), anchor='mm')
    im.save(os.path.join(out, f"{m['name']}_side.png"))


def main(out):
    os.makedirs(out, exist_ok=True)
    for m in P.MACHINES:
        q = random.Random(m['name'] + ' goods')
        sheet, seen = Image.new('RGB', (P.CELL[0] * P.COLUMNS, P.CELL[1] * 3)), {}
        for r, row in enumerate(m['rows']):
            for i, key in enumerate(row):
                k = key.lstrip('+')
                if k not in seen:
                    seen[k] = goods(k, q)
                sheet.paste(seen[k], (i * P.CELL[0], r * P.CELL[1]))
        sheet.save(os.path.join(out, f"{m['name']}_goods.png"))
        case(m, out)
        door(m, out)
        side(m, out)


if __name__ == '__main__':
    main(sys.argv[1])
