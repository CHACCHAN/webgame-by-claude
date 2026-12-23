#!/usr/bin/env python3
"""
Paints what the rooms behind the city's windows are dressed with (host python3 + PIL + numpy; run by room_kit.paint):
    python3 -I room_paint.py <dir>
goods.png     fronts of packages, bottles, books: 16 x 16 cells
prints.png    posters, signs, menus, screens, boards, rugs
surf_*.png    tileable floors, walls and ceilings
tex.json      where each picture lies, how many metres a surface measures and its mean colour
Everything is drawn from numbers. No brands or names: the words are common nouns of shops and offices. At the atlas'
size a letter is a pixel or two, so what counts is how much ink stands where and in which colours.
Fonts: Noto Sans / Serif CJK JP (SIL OFL 1.1) only.
"""
import json
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

NOTO = '/usr/share/fonts/opentype/noto/'
FACES = {'g': 'NotoSansCJK-Bold.ttc', 'k': 'NotoSansCJK-Black.ttc', 'r': 'NotoSansCJK-Regular.ttc', 'm': 'NotoSerifCJK-Black.ttc'}
S = 2   # drawn this many times larger, then scaled down

# what packages are printed in, by how often a shelf shows it: whites and creams first, then the loud ones
PACK = (['#e9e7e1'] * 20 + ['#e6dcc4'] * 9 + ['#cfd2d4'] * 5 + ['#c02a2c'] * 8 + ['#84202a'] * 3 + ['#d9742c'] * 5 + ['#e5bd3c'] * 7
        + ['#8fae4a'] * 5 + ['#35794a'] * 5 + ['#1f4632'] * 2 + ['#83b6d2'] * 5 + ['#2e5f9f'] * 6 + ['#20305a'] * 4 + ['#64488a'] * 2
        + ['#dc9db0'] * 5 + ['#6b472c'] * 4 + ['#262528'] * 4 + ['#ae9250'] * 3)
INK = ['#c02a2c', '#20305a', '#262528', '#35794a', '#2e5f9f', '#6b472c', '#84202a']
WORDS = ('のど飴 ビタミン 緑茶 麦茶 珈琲 牛乳 豆乳 カレー 醤油 うす塩 抹茶 チョコ クッキー せんべい ガム グミ マスク ハミガキ 石けん 洗剤 化粧水 目薬 '
         '胃腸薬 かぜ薬 湿布 絆創膏 お米 味噌 海苔 紅茶 果汁 炭酸 天然水 ゼリー').split()


_fonts = {}


def font(px, face='g'):
    key = (max(4, int(px)), face)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(NOTO + FACES[face], key[0], index=0)
    return _fonts[key]


def rgb(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) if isinstance(c, str) else tuple(int(v) for v in c)


def mix(a, b, t):
    return tuple(int(x + (y - x) * t) for x, y in zip(rgb(a), rgb(b)))


def dark(c):
    r, g, b = rgb(c)
    return 0.3 * r + 0.59 * g + 0.11 * b < 128


def ink_on(c, r):
    return '#f2efe8' if dark(c) else r.choice(INK)


# ------------------------------------------------------------------------------------------------ noise

def noise(n, m, seed, lo=2.0, hi=512.0, power=1.0, along=1.0):
    """periodic noise (n rows, m columns), unit variance: wavelengths lo..hi px, `along` times longer in x"""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(n)[:, None]
    fx = np.fft.rfftfreq(m)[None] * along
    k = np.hypot(fy, fx)
    k[0, 0] = 1.0
    amp = np.where((k >= 1 / hi) & (k <= 1 / lo), k ** -power, 0.0)
    amp[0, 0] = 0.0
    out = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((n, m))) * amp, s=(n, m))
    return out / (out.std() + 1e-9)


# ------------------------------------------------------------------------------------------------ a picture in work

class Board:
    """a picture w x h px; every coordinate is in those px, y down"""

    def __init__(self, w, h, bg, r):
        self.w, self.h, self.r = w, h, r
        self.im = Image.new('RGB', (w * S, h * S), rgb(bg))
        self.d = ImageDraw.Draw(self.im)

    def rect(self, x0, y0, x1, y1, c, rad=0, line=None, lw=1):
        x0, x1, y0, y1 = min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1)
        box = [x0 * S, y0 * S, max(x0 * S, x1 * S - 1), max(y0 * S, y1 * S - 1)]
        c = None if c is None else rgb(c)
        self.d.rounded_rectangle(box, rad * S, fill=c, outline=None if line is None else rgb(line), width=int(max(1, lw * S)) if line else 0)

    def oval(self, cx, cy, rx, ry, c, line=None, lw=1):
        self.d.ellipse([(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S], fill=None if c is None else rgb(c),
                       outline=None if line is None else rgb(line), width=int(max(1, lw * S)) if line else 0)

    def poly(self, pts, c):
        self.d.polygon([(x * S, y * S) for x, y in pts], fill=rgb(c))

    def line(self, pts, c, lw=1.0):
        self.d.line([(x * S, y * S) for x, y in pts], fill=rgb(c), width=max(1, round(lw * S)), joint='curve')

    def text(self, x, y, s, px, c, face='g', anchor='mm', edge=None, ew=0):
        self.d.text((x * S, y * S), s, font=font(px * S, face), fill=rgb(c), anchor=anchor,
                    stroke_width=int(ew * S), stroke_fill=None if edge is None else rgb(edge))

    def fit(self, x, y, s, w, h, c, face='k', **kw):
        """text as large as the box w x h allows, about its centre"""
        px = h
        f = font(px * S, face)
        px *= min(1.0, w * S / max(1, f.getlength(s)))
        self.text(x, y, s, px, c, face, **kw)

    def down(self, x, y, s, px, c, face='g', step=1.08):
        """vertical writing from the top (x: middle of the column)"""
        for i, ch in enumerate(s):
            self.text(x, y + (i + 0.5) * px * step, ch, px, c, face)

    def body(self, x0, y0, x1, n, step, lw, c, ragged=0.35):
        """n lines of small print, as ink only"""
        for i in range(n):
            x, end = x0, x1 - (self.r.random() * ragged * (x1 - x0) if i % 4 == 3 else self.r.random() * 0.05 * (x1 - x0))
            while x < end:
                e = min(end, x + self.r.uniform(0.04, 0.16) * (x1 - x0))
                self.rect(x, y0 + i * step, e, y0 + i * step + lw, c)
                x = e + lw * 0.8

    def grad(self, x0, y0, x1, y1, a, b, across=False):
        n = 48
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            if across:
                self.rect(x0 + (x1 - x0) * t0, y0, x0 + (x1 - x0) * t1 + 0.5, y1, mix(a, b, (i + 0.5) / n))
            else:
                self.rect(x0, y0 + (y1 - y0) * t0, x1, y0 + (y1 - y0) * t1 + 0.5, mix(a, b, (i + 0.5) / n))

    def blur(self, px):
        self.im = self.im.filter(ImageFilter.GaussianBlur(px * S))
        self.d = ImageDraw.Draw(self.im)

    def paste(self, other, x0, y0, x1, y1):
        im = other.im.resize((max(1, round((x1 - x0) * S)), max(1, round((y1 - y0) * S))), Image.Resampling.LANCZOS)
        self.im.paste(im, (round(x0 * S), round(y0 * S)))

    def scene(self, x0, y0, x1, y1, kind=None):
        """a small photograph: something blurred, with a light side"""
        r = self.r
        w, h = 160, max(24, int(160 * (y1 - y0) / max(1e-6, x1 - x0)))
        kind = kind or r.choice(['hills', 'sea', 'food', 'town', 'flower', 'drink', 'room'])
        p = Board(w, h, '#888888', r)
        if kind == 'hills':
            sky = r.choice([('#5f8fc4', '#d8e4ea'), ('#28345e', '#e8a067'), ('#7fa8c8', '#f0e6cf')])
            p.grad(0, 0, w, h, *sky)
            for k in range(3):
                base, amp = h * (0.45 + 0.17 * k), h * (0.22 - 0.05 * k)
                ph = r.random() * 9
                ys = [base - amp * (math.sin(x * 0.045 * (k + 1) + ph) * 0.6 + math.sin(x * 0.11 + ph * 2) * 0.25) for x in range(0, w + 8, 8)]
                p.poly([(0, h)] + [(i * 8, y) for i, y in enumerate(ys)] + [(w, h)], mix(sky[1], ['#4c6b58', '#3d5a44', '#24382c'][k], 0.5 + 0.25 * k))
        elif kind == 'sea':
            p.grad(0, 0, w, h * 0.5, '#3f7fbf', '#f1dcb8')
            p.grad(0, h * 0.5, w, h, '#4e9ab0', '#1f4f78')
            p.oval(w * r.uniform(0.3, 0.7), h * 0.42, h * 0.07, h * 0.07, '#fff3d6')
            p.rect(0, h * 0.86, w, h, '#d9c39a')
        elif kind == 'food':
            p.grad(0, 0, w, h, '#4a3022', '#23150f')
            cx, cy, q = w * 0.5, h * 0.52, min(w, h) * 0.4
            p.oval(cx, cy, q * 1.15, q, '#e8e2d6')
            p.oval(cx, cy, q * 0.98, q * 0.84, r.choice(['#b5692c', '#8c4a20', '#d9a04a', '#7a2f1c']))
            for _ in range(26):
                a, t = r.random() * 6.28, r.random() ** 0.5 * 0.75
                p.oval(cx + math.cos(a) * t * q, cy + math.sin(a) * t * q * 0.85, q * r.uniform(0.08, 0.2), q * r.uniform(0.06, 0.14),
                       r.choice(['#e9cf8c', '#6c8f3c', '#b23a24', '#f2ead0', '#c98a48', '#5b3018']))
        elif kind == 'town':
            p.grad(0, 0, w, h, '#0f1428', '#4a3a58')
            x = 0
            while x < w:
                bw, bh = r.uniform(8, 22), r.uniform(0.3, 0.85) * h
                p.rect(x, h - bh, x + bw, h, r.choice(['#1a1f33', '#232a40', '#141826']))
                for _ in range(int(bw * bh / 60)):
                    u, v = x + r.random() * bw, h - r.random() * bh
                    p.rect(u, v, u + 2, v + 2, r.choice(['#ffd98a', '#fff0cf', '#9fc8ff', '#ff8a5a']))
                x += bw
        elif kind == 'flower':
            p.grad(0, 0, w, h, '#a8c49a', '#5c7f52')
            c = r.choice(['#e58aa6', '#f0d35a', '#d64a4a', '#f3f0ea', '#a981c8'])
            for _ in range(9):
                cx, cy, q = r.random() * w, r.random() * h, r.uniform(0.1, 0.22) * h
                for k in range(6):
                    p.oval(cx + math.cos(k * 1.05) * q * 0.6, cy + math.sin(k * 1.05) * q * 0.6, q * 0.5, q * 0.5, c)
                p.oval(cx, cy, q * 0.3, q * 0.3, '#e8c044')
        elif kind == 'drink':
            a, b = r.choice([('#173a6a', '#5f9ccf'), ('#5a1a18', '#d8762f'), ('#123a2a', '#79a85a')])
            p.grad(0, 0, w, h, a, b)
            cx = w * 0.5
            p.poly([(cx - h * 0.2, h * 0.2), (cx + h * 0.2, h * 0.2), (cx + h * 0.16, h * 0.9), (cx - h * 0.16, h * 0.9)], '#d9952a')
            p.oval(cx, h * 0.2, h * 0.22, h * 0.09, '#f6f0df')
            p.rect(cx - h * 0.21, h * 0.2, cx + h * 0.21, h * 0.32, '#f3ecd8')
            p.rect(cx - h * 0.12, h * 0.36, cx - h * 0.07, h * 0.84, '#f0bb52')
        else:
            p.grad(0, 0, w, h, '#d8cdb9', '#8d7a64')
            p.rect(w * 0.1, h * 0.55, w * 0.7, h * 0.8, '#6f7f86', 6)
            p.rect(w * 0.55, h * 0.12, w * 0.85, h * 0.45, '#f4ead0')
            p.rect(0, h * 0.8, w, h, '#9c7650')
        p.blur(1.3)
        self.paste(p, x0, y0, x1, y1)

    def done(self):
        return self.im.resize((self.w, self.h), Image.Resampling.LANCZOS)


# ------------------------------------------------------------------------------------------------ goods: 128 px cells
CELL = 128
GOODS = {}      # kind -> [painter, number of designs]


def goods(kind, n):
    def keep(fn):
        GOODS[kind] = (fn, n)
        return fn
    return keep


@goods('carton', 44)
def carton(r):
    base = r.choice(PACK)
    b = Board(CELL, CELL, base, r)
    acc = r.choice([c for c in PACK if c != base])
    ink = ink_on(base, r)
    style = r.randrange(6)
    word = r.choice(WORDS)
    if style == 0:
        b.rect(0, 0, 128, 44, acc)
        b.fit(64, 24, word, 104, 34, ink_on(acc, r))
        b.scene(16, 52, 112, 104, r.choice(['food', 'flower', 'drink', 'hills']))
        b.body(20, 110, 108, 2, 8, 3, ink)
    elif style == 1:
        b.oval(64, 52, 46, 34, acc)
        b.fit(64, 52, word, 80, 32, ink_on(acc, r), edge=base, ew=1)
        b.body(18, 96, 110, 3, 9, 4, ink)
    elif style == 2:
        b.poly([(0, 128), (128, 60), (128, 128)], acc)
        b.fit(64, 34, word, 108, 40, ink)
        b.oval(98, 98, 18, 18, '#e9e7e1')
        b.body(10, 66, 70, 3, 9, 3, ink)
    elif style == 3:
        b.rect(0, 84, 128, 128, acc)
        b.fit(64, 42, word, 112, 46, ink)
        b.body(12, 94, 116, 3, 10, 4, ink_on(acc, r))
    elif style == 4:
        b.rect(10, 10, 118, 118, None, 6, acc, 4)
        b.down(64, 14, word[:3], 32, ink)
    else:
        for i in range(6):
            b.rect(0, 74 + i * 10, 128, 79 + i * 10, mix(base, acc, 0.35 + 0.1 * i))
        b.fit(64, 36, word, 112, 44, ink, edge=mix(base, '#ffffff', 0.5), ew=1)
    if r.random() < 0.3:
        b.oval(104, 22, 17, 17, r.choice(['#e5bd3c', '#c02a2c']))
    return b


@goods('bag', 28)
def bag(r):
    base = r.choice([c for c in PACK if c not in ('#cfd2d4', '#262528')])
    b = Board(CELL, CELL, base, r)
    b.grad(0, 0, 128, 128, mix(base, '#ffffff', 0.12), mix(base, '#000000', 0.12))
    acc = r.choice([c for c in PACK if c != base])
    b.oval(64, 48, 52, 28, acc)
    b.fit(64, 47, r.choice(WORDS), 88, 34, ink_on(acc, r), edge=base, ew=1.5)
    b.scene(22, 80, 106, 114, 'food')
    b.rect(0, 0, 128, 8, mix(base, '#ffffff', 0.45))
    b.rect(0, 120, 128, 128, mix(base, '#ffffff', 0.35))
    b.line([(14, 12), (8, 60), (13, 116)], mix(base, '#ffffff', 0.5), 4)
    return b


@goods('bottle', 40)
def bottle(r):
    """the whole bottle unrolled: cap, neck, label, foot from the top"""
    liquid, cap, label = r.choice([('#5d6b24', '#2f6b3c', '#4f8f45'), ('#75803a', '#e9e7e1', '#2e6a40'), ('#7a4a1e', '#a83a22', '#c9a13c'),
                                   ('#8a5424', '#e9e7e1', '#6b2a20'), ('#2a1610', '#a52024', '#b8262a'), ('#c9dbe4', '#e9e7e1', '#4d8fc0'),
                                   ('#cfdee6', '#3b78b0', '#dfe8ea'), ('#d9b53a', '#e09a2c', '#e4872c'), ('#dfe0dc', '#3a6aa8', '#e9e7e1'),
                                   ('#b9a48c', '#5b3a26', '#3e2a20'), ('#7c2a4a', '#4a2a5a', '#6a3a80'), ('#d8d3bd', '#cfa030', '#d8c04a')])
    b = Board(CELL, CELL, liquid, r)
    b.rect(0, 0, 128, 10, cap)
    b.rect(0, 10, 128, 16, mix(liquid, '#ffffff', 0.25))
    y0, y1 = r.choice([(40, 92), (36, 100), (46, 86)])
    b.rect(0, y0, 128, y1, label)
    acc = r.choice([c for c in PACK if c != label])
    k = r.randrange(4)
    if k == 0:
        b.oval(64, (y0 + y1) / 2, 30, 18, acc)
    elif k == 1:
        b.rect(0, y0, 128, y0 + 12, acc)
        b.rect(0, y1 - 8, 128, y1, acc)
    elif k == 2:
        b.rect(38, y0, 90, y1, acc)
    b.fit(64, (y0 + y1) / 2, r.choice(WORDS), 60, 22, ink_on(acc if k in (0, 2) else label, r))
    b.line([(26, 18), (26, 126)], mix(liquid, '#ffffff', 0.45), 4)
    return b


@goods('can', 20)
def can(r):
    base = r.choice(['#c9ccce', '#c9ccce', '#d8d0b8', '#ae9250', '#20305a', '#262528', '#c02a2c', '#2e5f9f', '#e9e7e1', '#35794a', '#6b472c', '#e5bd3c'])
    b = Board(CELL, CELL, base, r)
    acc = r.choice([c for c in PACK if c != base])
    k = r.randrange(3)
    if k == 0:
        b.oval(64, 60, 34, 34, acc)
    elif k == 1:
        b.rect(0, 40, 128, 84, acc)
    else:
        b.poly([(0, 90), (128, 40), (128, 70), (0, 120)], acc)
    b.fit(64, 60, r.choice(WORDS), 62, 30, ink_on(acc if k < 2 else base, r))
    b.rect(0, 0, 128, 7, '#bfc3c6')
    b.rect(0, 121, 128, 128, '#a9adb0')
    b.line([(24, 8), (24, 120)], mix(base, '#ffffff', 0.55), 5)
    b.line([(108, 8), (108, 120)], mix(base, '#000000', 0.35), 6)
    return b


@goods('cup', 12)
def cup(r):
    base = r.choice(['#e9e7e1', '#e9e7e1', '#c02a2c', '#e5bd3c', '#262528', '#35794a', '#d9742c'])
    b = Board(CELL, CELL, base, r)
    acc = r.choice([c for c in PACK if c != base])
    b.rect(0, 20, 128, 60, acc)
    b.fit(64, 40, r.choice(WORDS), 90, 36, ink_on(acc, r))
    b.scene(34, 66, 94, 108, 'food')
    b.rect(0, 0, 128, 10, '#d5d2ca')
    return b


@goods('pump', 24)
def pump(r):
    """shampoo, detergent, lotion: one plain colour, a small label"""
    base = r.choice(['#e9e7e1'] * 5 + ['#e6dcc4', '#dcb4c0', '#a9c4d6', '#8fb39a', '#caa25a', '#3a3436', '#c7b6d6', '#2e5f9f', '#d9742c', '#e5bd3c'])
    b = Board(CELL, CELL, base, r)
    b.grad(0, 0, 128, 128, mix(base, '#ffffff', 0.1), mix(base, '#000000', 0.1))
    acc = r.choice([c for c in PACK if c != base])
    b.oval(64, 70, 36, 30, acc) if r.random() < 0.5 else b.rect(30, 44, 98, 100, acc, 6)
    b.fit(64, 66, r.choice(WORDS), 54, 22, ink_on(acc, r))
    b.body(40, 82, 88, 2, 7, 3, ink_on(acc, r))
    b.rect(0, 0, 128, 14, mix(base, r.choice(['#ffffff', '#30302f']), 0.5))
    return b


@goods('cover', 40)
def cover(r):
    """magazines and books lying face up"""
    base = r.choice(['#e9e7e1'] * 4 + PACK)
    b = Board(CELL, CELL, base, r)
    if r.random() < 0.7:
        b.scene(0, 0, 128, 128)
    c = r.choice(['#f2efe8', '#c02a2c', '#e5bd3c', '#262528', '#2e5f9f', '#dc6f92'])
    b.fit(64, 18, r.choice(['暮らし', '週刊', '旅の本', '料理', '音楽', '写真', '園芸', '鉄道', '散歩', '温泉', '手帖', '月刊']), 118, 32, c,
          edge='#262528' if not dark(c) else '#e9e7e1', ew=1)
    for i in range(r.randrange(2, 5)):
        y = 46 + i * 19
        w = r.uniform(30, 64)
        b.rect(6, y, 6 + w, y + 11, r.choice(['#c02a2c', '#f2efe8', '#e5bd3c', '#262528']))
    b.body(74, 104, 122, 2, 8, 3, '#f2efe8')
    return b


@goods('spine', 28)
def spine(r):
    """the back of a book, title from the top"""
    base = r.choice(['#e9e7e1'] * 8 + ['#e6dcc4'] * 5 + ['#8fae4a', '#83b6d2', '#dc9db0', '#e5bd3c', '#d9742c'] + PACK)
    b = Board(CELL, CELL, base, r)
    ink = ink_on(base, r)
    if r.random() < 0.6:
        b.rect(0, r.choice([0, 96, 104]), 128, r.choice([118, 128, 122]), r.choice(PACK))
    y = 12
    for _ in range(r.randrange(4, 8)):
        h = r.uniform(7, 11)
        b.rect(38, y, 90, y + h, ink)
        y += h + 2.5
    return b


@goods('binder', 8)
def binder(r):
    base = r.choice(['#2e5f9f', '#35794a', '#e9e7e1', '#c02a2c', '#cfd2d4', '#262528', '#e5bd3c', '#7a96a8'])
    b = Board(CELL, CELL, base, r)
    b.rect(24, 20, 104, 74, '#efece4')
    b.body(34, 28, 94, 4, 10, 5, '#3a3a3c')
    b.oval(64, 100, 20, 10, '#33343a')
    return b


@goods('bread', 12)
def bread(r):
    """crust, for the loaves and rolls of the bakery"""
    c = r.choice(['#b5722f', '#a45f26', '#c98d47', '#8f4f20', '#d7a767'])
    b = Board(CELL, CELL, c, r)
    for _ in range(60):
        x, y = r.random() * 128, r.random() * 128
        b.oval(x, y, r.uniform(3, 16), r.uniform(2, 7), mix(c, r.choice(['#e9c98c', '#6b3714']), r.uniform(0.1, 0.5)))
    b.blur(2)
    for i in range(3):
        b.line([(10 + i * 40, 20), (34 + i * 40, 108)], mix(c, '#efd6a4', 0.6), 5)
    return b


# ------------------------------------------------------------------------------------------------ prints
PRINTS = []     # (name, width px, height px, designs, painter)


def prints(name, w, h, n=1):
    def keep(fn):
        PRINTS.append((name, w, h, n, fn))
        return fn
    return keep


@prints('poster', 240, 340, 18)
def poster(r, k, w, h):
    b = Board(w, h, '#e9e7e1', r)
    if k in (0, 8, 14):
        b.scene(0, 0, w, h, ['hills', 'sea', 'town'][k // 7])
        b.fit(w / 2, 40, ['春の旅', '夏の海', '夜の街'][k // 7], w * 0.8, 50, '#f4f1ea', 'm')
        b.body(30, h - 40, w - 30, 3, 10, 3, '#f4f1ea')
    elif k == 1:
        b.scene(0, 0, w, h, 'drink')
        b.fit(w * 0.2, 60, '生', 80, 80, '#f4f1ea', 'm')
        b.fit(w / 2, h - 30, '冷えてます', w * 0.8, 40, '#f0d35a')
    elif k == 2:
        b.rect(0, 0, w, h, '#e5bd3c')
        b.fit(w / 2, h * 0.33, 'SALE', w * 0.92, 110, '#c02a2c')
        b.fit(w / 2, h * 0.6, '半額', w * 0.8, 100, '#c02a2c')
        b.rect(0, h * 0.8, w, h, '#c02a2c')
        b.body(24, h * 0.86, w - 24, 2, 16, 7, '#f4f1ea')
    elif k == 3:
        b.grad(0, 0, w, h, '#0d1a24', '#c06a30')
        b.oval(w * 0.6, h * 0.45, 50, 50, '#f0c080')
        b.poly([(0, h), (0, h * 0.75), (w * 0.4, h * 0.55), (w * 0.7, h * 0.7), (w, h * 0.5), (w, h)], '#120e10')
        b.fit(w / 2, h * 0.82, '夜行', w * 0.7, 60, '#f0e4d0', 'm')
        b.body(40, h * 0.92, w - 40, 2, 9, 3, '#b0a090')
    elif k == 4:
        b.rect(0, 0, w, 60, '#4f9aa8')
        b.fit(w / 2, 30, '健康診断', w * 0.85, 40, '#f4f1ea')
        b.oval(w / 2, h * 0.45, 62, 62, '#dfeeee')
        b.rect(w / 2 - 14, h * 0.45 - 44, w / 2 + 14, h * 0.45 + 44, '#4f9aa8', 4)
        b.rect(w / 2 - 44, h * 0.45 - 14, w / 2 + 44, h * 0.45 + 14, '#4f9aa8', 4)
        b.body(24, h * 0.7, w - 24, 8, 11, 4, '#4a4a4c')
    elif k == 5:
        b.rect(0, 0, w, 90, '#c02a2c')
        b.fit(w / 2, 45, 'スタッフ募集', w * 0.9, 60, '#f4f1ea')
        for i in range(6):
            b.rect(20, 110 + i * 36, 80, 134 + i * 36, '#e6dcc4')
            b.body(90, 114 + i * 36, w - 20, 2, 11, 5, '#33343a')
    elif k == 6:
        b.scene(0, 0, w, h * 0.7, 'food')
        b.rect(0, h * 0.66, w, h, '#1d1614')
        b.fit(w / 2, h * 0.76, '味噌拉麺', w * 0.88, 56, '#f0d35a', 'm')
        b.fit(w / 2, h * 0.9, '九百円', w * 0.5, 36, '#e9e7e1', 'm')
    elif k == 7:
        cols = r.sample(['#c02a2c', '#e5bd3c', '#2e5f9f', '#35794a', '#dc6f92', '#262528'], 4)
        for i in range(5):
            for j in range(7):
                x, y = i * w / 5, j * h / 7
                c = r.choice(cols)
                b.rect(x, y, x + w / 5, y + h / 7, r.choice(['#e9e7e1', c]))
                b.oval(x + w / 10, y + h / 14, w / 10, w / 10, r.choice(cols + ['#e9e7e1']))
        b.rect(24, h * 0.4, w - 24, h * 0.6, '#e9e7e1')
        b.fit(w / 2, h * 0.5, '音楽祭', w * 0.7, 54, '#262528')
    elif k == 9:
        b.grad(0, 0, w, h, '#f0d6dc', '#d79cae')
        b.rect(w / 2 - 34, h * 0.36, w / 2 + 34, h * 0.8, '#f3efec', 10)
        b.rect(w / 2 - 14, h * 0.25, w / 2 + 14, h * 0.36, '#b98a5a', 3)
        b.fit(w / 2, 44, '化粧水', w * 0.6, 44, '#84405a', 'm')
        b.body(40, h * 0.88, w - 40, 3, 10, 4, '#84405a')
    elif k == 10:
        b.rect(0, 0, w, h, '#c02a2c')
        b.oval(w / 2, h * 0.42, 100, 100, '#e5bd3c')
        b.fit(w / 2, h * 0.42, '5倍', 170, 120, '#c02a2c')
        b.fit(w / 2, h * 0.82, 'ポイント', w * 0.86, 56, '#f4f1ea')
    elif k == 11:
        b.rect(0, 0, w, h, r.choice(['#e9e7e1', '#d8d2c6']))
        b.fit(w * 0.3, h * 0.25, '静', 110, 110, '#262528', 'm')
        b.body(w * 0.55, h * 0.7, w - 20, 7, 11, 3, '#5a5a5c')
        b.rect(20, h * 0.9, 70, h * 0.92, '#c02a2c')
    elif k == 12:
        b.rect(0, 0, w, h, '#8fc0cf')
        b.oval(w * 0.5, h * 0.64, 70, 80, '#e6dcc4')
        b.oval(w * 0.5, h * 0.4, 56, 48, '#e6dcc4')
        for s in (-1, 1):
            b.poly([(w * 0.5 + s * 50, h * 0.36), (w * 0.5 + s * 46, h * 0.22), (w * 0.5 + s * 18, h * 0.29)], '#e6dcc4')
            b.oval(w * 0.5 + s * 20, h * 0.39, 6, 8, '#262528')
        b.fit(w / 2, h * 0.92, 'ねこ', 100, 40, '#f4f1ea')
    elif k == 13:
        b.rect(0, 0, w, h, '#20305a')
        for i in range(60):
            b.oval(r.random() * w, r.random() * h * 0.7, 1.6, 1.6, '#f0e8c8')
        b.oval(w * 0.65, h * 0.3, 44, 44, '#e8c98a')
        b.fit(w / 2, h * 0.84, '宇宙展', w * 0.75, 56, '#f4f1ea')
    elif k == 15:
        b.rect(0, 0, w, h, '#35794a')
        b.rect(16, 16, w - 16, h - 16, '#e9e7e1')
        b.fit(w / 2, 60, '期間限定', w * 0.74, 46, '#35794a')
        b.scene(30, 96, w - 30, h * 0.7, 'food')
        b.fit(w / 2, h * 0.82, '480円', w * 0.6, 60, '#c02a2c')
    elif k == 16:
        b.scene(0, 0, w, h * 0.72, 'flower')
        b.fit(w / 2, h * 0.82, '花の市', w * 0.6, 48, '#84405a', 'm')
        b.body(50, h * 0.92, w - 50, 2, 9, 3, '#5a5a5c')
    else:
        b.rect(0, 0, w, h * 0.16, '#2e5f9f')
        b.fit(w / 2, h * 0.08, 'お知らせ', w * 0.7, 36, '#f4f1ea')
        b.body(24, h * 0.24, w - 24, 16, 14, 5, '#3a3a3c')
        b.rect(w - 74, h - 74, w - 20, h - 20, '#262528')
    return b


@prints('pop', 120, 84, 18)
def pop(r, k, w, h):
    """price cards"""
    bg = ['#f0d23c', '#e9e7e1', '#c02a2c', '#f0d23c', '#e9e7e1', '#e98a9c'][k % 6]
    b = Board(w, h, bg, r)
    ink = '#f0d23c' if bg == '#c02a2c' else '#c02a2c'
    b.rect(3, 3, w - 3, h - 3, None, 3, ink, 2.5)
    if k % 3 == 0:
        b.fit(w / 2, 20, r.choice(['特価', 'お買得', '新商品', '人気', '限定', 'おすすめ']), 90, 24, '#262528' if bg != '#c02a2c' else '#f4f1ea')
    else:
        b.body(14, 12, w - 14, 2, 9, 5, '#3a3a3c')
    b.fit(w / 2, 56, r.choice(['98', '198', '298', '398', '498', '128', '88', '780']), 96, 48, ink)
    return b


@prints('coin', 120, 84, 3)
def coin(r, k, w, h):
    """what a go costs, on a crane machine"""
    b = Board(w, h, ['#f0d23c', '#e9e7e1', '#e98a9c'][k], r)
    b.rect(3, 3, w - 3, h - 3, None, 3, '#c02a2c', 2.5)
    b.fit(w / 2, 21, ['1回', '1回', '6回'][k], 60, 24, '#262528')
    b.fit(w / 2, 57, ['100円', '100円', '500円'][k], 104, 42, '#c02a2c')
    return b


@prints('memo', 110, 130, 8)
def memo(r, k, w, h):
    """what people pin up for themselves: notes by hand, a letter, a bill"""
    b = Board(w, h, ['#e9e7e1', '#ecd97c', '#e9e7e1', '#dde5ea', '#efc6c4', '#e9e7e1', '#d0dfc2', '#e4ddcc'][k], r)
    if k in (2, 5):
        b.rect(0, 0, w, 20, '#2e5f9f' if k == 2 else '#35794a')
        b.body(10, 32, w - 10, 7, 12, 4, '#55575c')
        return b
    pen = r.choice(['#2a3244', '#2a3244', '#2c5aa0', '#33343a'])
    for i in range(r.randrange(3, 7)):
        x, y, end = 12, 24 + i * 18, w - r.uniform(10, 44)
        while x < end:
            line = [(x + j * 4, y + r.uniform(-5, 5)) for j in range(r.randrange(3, 6))]
            b.line(line, pen if i else '#b0302c', 1.8)
            x = line[-1][0] + 6
    return b


@prints('strip', 40, 200, 20)
def strip(r, k, w, h):
    """a dish on a strip of paper, hung on the wall"""
    b = Board(w, h, r.choice(['#e8dfc8', '#e9e7e1', '#e9d79a', '#e4d2b0']), r)
    b.down(w / 2, 10, ('枝豆 冷奴 焼鳥 唐揚げ 刺身 煮込み 玉子焼 ポテト 串カツ 焼魚 漬物 天ぷら 湯豆腐 雑炊 おでん 餃子 もつ煮 酢の物 塩辛 焼そば'.split())[k], 32, '#1d1a18', 'm')
    b.down(w / 2, 146, r.choice(['三百', '四百', '五百', '六百']), 22, '#b02a22', 'm')
    return b


SIGN_WORDS = ['雑誌', '飲料', 'お弁当', '日用品', 'かぜ薬', '化粧品', '洗剤', '文庫', '新刊', 'コミック', '実用書', 'レジ', '受付', '処方せん', '目薬', 'お菓子',
              '医薬品', 'ビタミン', '健康食品', '学習参考書', '芸術', '旅行', '案内', '会計']


@prints('sign', 240, 60, 24)
def sign(r, k, w, h):
    """what stands over a shelf"""
    c = r.choice(['#c02a2c', '#2e5f9f', '#35794a', '#d9742c', '#dc6f92', '#20305a', '#4f9aa8', '#e9e7e1', '#e9e7e1', '#262528'])
    b = Board(w, h, c, r)
    b.fit(w * 0.42, h / 2, SIGN_WORDS[k], w * 0.6, 40, ink_on(c, r))
    b.oval(w * 0.88, h / 2, 17, 17, mix(c, '#ffffff', 0.5) if dark(c) else r.choice(INK))
    b.body(w * 0.7, h * 0.72, w * 0.82, 1, 8, 4, ink_on(c, r))
    return b


BANDS = [('#c65a7a', '化粧品 ヘアケア スキンケア 入浴剤'), ('#3f86b0', '洗剤 日用品 紙製品 そうじ用品'), ('#3d8a5a', '処方せん受付 お薬相談 処方せん受付 お薬相談'),
         ('#d9742c', '健康食品 ビタミン 栄養補助 ドリンク'), ('#e9e7e1', 'お弁当 おにぎり サンドイッチ サラダ'), ('#20305a', 'お会計 お会計 お会計 お会計'),
         ('#3d8a5a', 'お茶 ジュース お酒 アイス'), ('#e9e7e1', '宅配便 切手 コピー 揚げ物'), ('#c02a2c', '医薬品 かぜ薬 胃腸薬 目薬'),
         ('#2a6a54', 'お引出し お預入れ お振込み 通帳記入')]


@prints('band', 512, 40, len(BANDS))
def band(r, k, w, h):
    """a coloured header with a few words, for the top of long shelves"""
    c, words = BANDS[k]
    b = Board(w, h, c, r)
    b.rect(0, h - 5, w, h, mix(c, '#ffffff', 0.55) if dark(c) else '#d9742c')
    if k in (6, 7):
        b.rect(0, 0, w, 6, '#d9742c')
    for i, t in enumerate(words.split()):
        b.fit(70 + i * 124, h * 0.46, t, 96, 24, ink_on(c, r) if dark(c) else '#20305a')
    return b


@prints('rail', 512, 20, 6)
def rail(r, k, w, h):
    """the front edge of a shelf with its price labels"""
    b = Board(w, h, ['#d6d5d0', '#c9ccce', '#e3e0d8'][k % 3], r)
    x = 3
    while x < w - 26:
        c = r.choice(['#eeebe4'] * 5 + ['#f0d23c'] * (3 if k % 2 else 1) + ['#c02a2c'])
        ww = r.uniform(18, 26)
        b.rect(x, 2, x + ww, h - 2, c)
        b.rect(x + ww * 0.45, 5, x + ww * 0.9, h - 6, '#33343a' if c != '#c02a2c' else '#f4f1ea')
        x += ww + r.choice([2, 5, 9, 18])
    return b


def window(b, x0, y0, x1, y1, r, kind):
    """one program's window on a desktop"""
    b.rect(x0, y0, x1, y1, '#eceef0' if kind != 'code' else '#1c2028')
    b.rect(x0, y0, x1, y0 + 9, r.choice(['#3a4a60', '#2f6a4a', '#35527a', '#c9ccd0']))
    w, h = x1 - x0, y1 - y0
    if kind == 'sheet':
        for i in range(int(w // 22)):
            b.line([(x0 + i * 22, y0 + 18), (x0 + i * 22, y1)], '#c5c9cd', 0.6)
        for j in range(int(h // 8) - 2):
            y = y0 + 20 + j * 8
            b.line([(x0, y), (x1, y)], '#c5c9cd', 0.6)
            for i in range(int(w // 22)):
                if r.random() < 0.6:
                    b.rect(x0 + i * 22 + 3, y + 2.4, x0 + i * 22 + r.uniform(8, 19), y + 5.4, '#50565e')
        b.rect(x0, y0 + 18, x1, y0 + 27, r.choice(['#a8c8b0', '#a9bfd8', '#e4cfa0']))
    elif kind == 'code':
        for j in range(int(h // 6) - 2):
            x = x0 + 10 + 8 * r.randrange(0, 4)
            for _ in range(r.randrange(1, 5)):
                e = min(x1 - 4, x + r.uniform(8, 40))
                b.rect(x, y0 + 14 + j * 6, e, y0 + 17 + j * 6, r.choice(['#8fb4d8', '#c8a878', '#98b888', '#b8bcc4', '#b088b8']))
                x = e + 4
                if x > x1 - 20:
                    break
    elif kind == 'doc':
        b.rect(x0, y0 + 9, x1, y1, '#9aa0a6')
        b.rect(x0 + w * 0.2, y0 + 16, x1 - w * 0.2, y1, '#f4f4f2')
        b.body(x0 + w * 0.27, y0 + 26, x1 - w * 0.27, int((h - 30) // 6), 6, 2.4, '#585c62')
    elif kind == 'chart':
        for i in range(3):
            cx = x0 + w * (0.2 + 0.3 * i)
            for j in range(6):
                b.rect(cx - 18 + j * 7, y0 + h * 0.5 - r.uniform(6, 30), cx - 13 + j * 7, y0 + h * 0.5, r.choice(['#3f78b8', '#e08a3a', '#58a070']))
        pts = [(x0 + 10 + i * (w - 20) / 14, y0 + h * 0.8 - r.uniform(0, 1) * h * 0.18) for i in range(15)]
        b.line(pts, '#c04040', 2)
    else:
        b.scene(x0 + 4, y0 + 14, x1 - w * 0.25, y1 - 6)
        b.body(x1 - w * 0.22, y0 + 18, x1 - 6, 9, 9, 3, '#5a6068')


@prints('desk', 256, 144, 12)
def desk(r, k, w, h):
    """a computer's screen"""
    b = Board(w, h, ['#1d3a5c', '#26303c', '#305a6a', '#4a5a78'][k % 4], r)
    kinds = ['sheet', 'code', 'doc', 'chart', 'photo']
    if k % 3 == 0:
        window(b, 0, 0, w, h - 8, r, kinds[k % 5])
    else:
        window(b, w * 0.04, h * 0.06, w * 0.66, h * 0.8, r, kinds[k % 5])
        window(b, w * 0.42, h * 0.2, w * 0.97, h * 0.88, r, kinds[(k + 2) % 5])
    b.rect(0, h - 8, w, h, '#20242c')
    return b


@prints('tv', 320, 180, 5)
def tv(r, k, w, h):
    b = Board(w, h, '#101828', r)
    b.scene(0, 0, w, h, ['sea', 'town', 'hills', 'food', 'room'][k])
    if k in (0, 1, 3):
        b.rect(0, h * 0.78, w, h * 0.93, '#1f3f86' if k != 3 else '#b8322c')
        b.fit(w * 0.45, h * 0.855, ['今夜の天気', '夜の街から', '', '旬の味'][k], w * 0.7, 22, '#f4f1ea')
        b.rect(w * 0.82, h * 0.05, w * 0.97, h * 0.15, '#e9e7e1')
    return b


@prints('slide', 320, 180, 3)
def slide(r, k, w, h):
    b = Board(w, h, '#f0f0ec', r)
    b.rect(0, 0, w, 26, ['#24508a', '#2f6a5a', '#8a3a30'][k])
    b.fit(80, 13, ['事業計画', '売上報告', '工程表'][k], 130, 18, '#f4f1ea')
    if k == 2:
        for j in range(8):
            b.rect(12, 38 + j * 17, 70, 48 + j * 17, '#d0d4d8')
            a = 80 + j * 22 + r.uniform(-8, 8)
            b.rect(a, 38 + j * 17, a + r.uniform(30, 80), 48 + j * 17, r.choice(['#3f78b8', '#e08a3a', '#58a070']))
    else:
        for j in range(7):
            v = 20 + 11 * j + r.uniform(-8, 8)
            b.rect(24 + j * 20, 160 - v, 38 + j * 20, 160, '#3f78b8' if j < 6 else '#e08a3a')
        b.body(184, 44, w - 16, 11, 10, 4, '#5a6068')
    return b


@prints('wall', 256, 144, 6)
def wallscreen(r, k, w, h):
    """a shop's big display: colour that flows"""
    pal = [('#2b2f8f', '#e0589a', '#f4b45a'), ('#0b3a5c', '#28a0b8', '#d8f0e0'), ('#401850', '#c83a6a', '#ff9a5a'), ('#0a1a38', '#3a6ae0', '#a0d8ff'),
           ('#183a2a', '#48a868', '#e8f0a0'), ('#3a1010', '#d84a2a', '#ffd070')][k]
    b = Board(w, h, pal[0], r)
    n = noise(h, w, 900 + k, 24, 256, 2.0)
    m = noise(h, w, 950 + k, 30, 256, 2.0)
    t = np.clip((np.sin(n * 1.5 + np.linspace(0, 3, w)[None]) + 1) / 2, 0, 1)[..., None]
    u = np.clip((np.sin(m * 1.7) + 1) / 2, 0, 1)[..., None] ** 2
    a, c, e = (np.array(rgb(p), float) for p in pal)
    px = (a * (1 - t) + c * t) * (1 - u) + e * u
    b.im = Image.fromarray(px.astype('uint8')).resize((w * S, h * S), Image.Resampling.BICUBIC)
    b.d = ImageDraw.Draw(b.im)
    if k % 2 == 0:
        b.fit(w / 2, h / 2, ['新機種', '', '予約受付中', '', '学割'][k] or ' ', w * 0.6, 34, '#f4f1ea')
    return b


@prints('phone', 72, 150, 8)
def phone(r, k, w, h):
    pal = r.choice([('#2b2f8f', '#e0589a'), ('#0b5a7c', '#d8f0e0'), ('#401850', '#ff9a5a'), ('#0a1a38', '#a0d8ff'), ('#f0f0f2', '#b8c8e0')])
    b = Board(w, h, pal[0], r)
    b.grad(0, 0, w, h, *pal)
    for i in range(4):
        for j in range(5):
            b.rect(8 + i * 15, 60 + j * 16, 19 + i * 15, 71 + j * 16, r.choice(['#e9e7e1', '#4aa85a', '#3a7ad0', '#e07a3a', '#d04a5a', '#f0c040']), 3)
    b.text(w / 2, 28, '10:0%d' % k, 18, '#f4f1ea' if dark(pal[0]) else '#262528')
    return b


@prints('atm', 128, 100, 2)
def atm(r, k, w, h):
    b = Board(w, h, '#bfe0ea', r)
    b.rect(0, 0, w, 18, '#2a6a9a')
    b.fit(w / 2, 9, 'いらっしゃいませ', w * 0.8, 12, '#f4f1ea')
    for i in range(2):
        for j in range(3):
            b.rect(10 + i * 58, 26 + j * 24, 60 + i * 58, 45 + j * 24, ['#f4f1ea', '#f0dc8a', '#a8d0b0'][(i + j + k) % 3], 3)
            b.body(18 + i * 58, 33 + j * 24, 52 + i * 58, 1, 8, 5, '#2a3a4a')
    return b


@prints('register', 96, 72, 3)
def register(r, k, w, h):
    b = Board(w, h, ['#20303c', '#d8e4e8', '#e8e0d0'][k], r)
    for i in range(4):
        for j in range(3):
            b.rect(34 + i * 15, 8 + j * 18, 46 + i * 15, 22 + j * 18, r.choice(['#5a9ac0', '#e0a04a', '#6ab07a', '#c0c8cc', '#d0605a']), 2)
    b.body(4, 10, 28, 7, 7, 3, '#7a868e')
    return b


@prints('pachi', 192, 300, 12)
def pachi(r, k, w, h):
    """the face of a ball machine: a lit surround, the round field full of nails and lamps, a screen in its middle"""
    deco = [('#c8202a', '#ffb43a'), ('#2a48c8', '#7ae0ff'), ('#b8902a', '#fff0a0'), ('#8a28b8', '#ff8af0'), ('#c02a6a', '#ffd0e0'),
            ('#1a8a6a', '#c0ffb0')][k % 6]
    b = Board(w, h, deco[0], r)
    b.grad(0, 0, w, h * 0.5, mix(deco[0], deco[1], 0.6), deco[0])
    for i in range(16):
        a = i / 16 * 6.283
        b.oval(w / 2 + math.cos(a) * w * 0.47, h * 0.42 + math.sin(a) * h * 0.375, 9, 9, deco[1] if i % 2 else '#fff6e0')
    b.oval(w / 2, h * 0.42, w * 0.44, h * 0.35, '#1a1622')
    b.scene(w * 0.2, h * 0.2, w * 0.8, h * 0.5, r.choice(['sea', 'town', 'hills', 'flower']))
    b.rect(w * 0.18, h * 0.19, w * 0.82, h * 0.51, None, 10, deco[1], 5)
    b.fit(w / 2, h * 0.35, r.choice(['777', '大当', '333', '祭']), w * 0.5, 50, '#ffe46a', edge=deco[0], ew=3)
    for _ in range(90):
        a, t = r.random() * 6.283, r.uniform(0.62, 0.96)
        x, y = w / 2 + math.cos(a) * w * 0.42 * t, h * 0.42 + math.sin(a) * h * 0.33 * t
        q = r.choice([1.5, 1.5, 2, 4])
        b.oval(x, y, q, q, r.choice(['#e8dcb0', '#ff5a4a', '#6ad0ff', '#ffe46a', '#ffffff']))
    b.rect(w * 0.36, h * 0.66, w * 0.64, h * 0.72, deco[1], 4)
    b.rect(0, h * 0.78, w, h, mix(deco[0], '#101018', 0.35))
    b.rect(w * 0.06, h * 0.81, w * 0.74, h * 0.9, mix(deco[1], '#ffffff', 0.4), 8)
    b.oval(w * 0.4, h * 0.855, 16, 16, '#ff4a3a')
    b.oval(w * 0.87, h * 0.92, 18, 18, '#c0c4c8')
    return b


@prints('count', 128, 48, 4)
def counter(r, k, w, h):
    """the counter over a ball machine"""
    b = Board(w, h, '#14141a', r)
    b.rect(2, 2, w - 2, h - 2, None, 5, ['#ff5a3a', '#5ac8ff', '#ffd23a', '#ff6ac0'][k], 4)
    b.fit(w * 0.36, h / 2, str(r.randrange(100, 999)), 60, 34, '#ff4a2a')
    b.fit(w * 0.78, h / 2, str(r.randrange(1, 40)), 30, 28, '#5aff8a')
    return b


@prints('header', 256, 70, 6)
def header(r, k, w, h):
    """the lit head of a crane game"""
    c, a = [('#ff5aa0', '#fff0a0'), ('#3ab0f0', '#ffffff'), ('#ffd23a', '#e0402a'), ('#7a4ae0', '#a0f0ff'), ('#ffffff', '#ff5aa0'), ('#30c090', '#fff6c0')][k]
    b = Board(w, h, c, r)
    for _ in range(26):
        x, y, q = r.random() * w, r.random() * h, r.uniform(3, 11)
        b.oval(x, y, q, q, mix(c, a, r.uniform(0.3, 0.9)))
    b.fit(w / 2, h / 2, ['景品', 'ねらえ', '大きい', 'もふもふ', '新入荷', 'つかめ'][k], w * 0.7, 50, a, edge='#30204a', ew=3)
    return b


@prints('white', 360, 180, 3)
def whiteboard(r, k, w, h):
    b = Board(w, h, '#e7e8e6', r)
    inks = ['#2a3244', '#2a3244', '#b0302c', '#2c5aa0']
    if k == 0:      # a lesson: terms, a figure, a boxed result
        for j in range(6):
            x = 14
            for _ in range(r.randrange(6, 11)):
                b.text(x, 20 + j * 26, r.choice('123xyab+=-√²()48'), 17, inks[j % 3], 'r')
                x += r.uniform(11, 16)
        b.line([(210, 150), (340, 150)], '#2a3244', 2)
        b.line([(230, 168), (230, 30)], '#2a3244', 2)
        b.line([(214 + i * 6, 146 - (i - 8) ** 2 * 0.9 + 30) for i in range(18)], '#b0302c', 2.5)
        b.rect(16, 146, 130, 172, None, 2, '#b0302c', 2.5)
    elif k == 1:    # a week's plan
        for i in range(7):
            b.line([(12 + i * 56, 14), (12 + i * 56, 168)], '#5a6470', 1.4)
        for j in range(6):
            b.line([(12, 14 + j * 31), (348, 14 + j * 31)], '#5a6470', 1.4)
        for i in range(6):
            for j in range(5):
                if r.random() < 0.65:
                    b.body(18 + i * 56, 24 + j * 31, 60 + i * 56, r.choice([1, 2]), 9, 3, r.choice(inks))
        for _ in range(7):
            x, y = r.uniform(20, 320), r.uniform(20, 150)
            b.rect(x, y, x + 20, y + 16, r.choice(['#e8d060', '#e8a0b0', '#a0d0a8']))
    else:           # boxes and arrows
        pts = [(50, 40), (160, 34), (290, 44), (90, 120), (220, 130), (310, 120)]
        for (x, y), (u, v) in zip(pts, pts[1:]):
            b.line([(x, y), (u, v)], '#2c5aa0', 1.8)
        for x, y in pts:
            b.rect(x - 32, y - 14, x + 32, y + 14, '#e7e8e6', 4, r.choice(inks), 2)
            b.body(x - 24, y - 6, x + 24, 2, 7, 2.6, '#2a3244')
    return b


@prints('chalk', 300, 200, 4)
def chalk(r, k, w, h):
    """a blackboard with the day's menu"""
    b = Board(w, h, ['#22261f', '#262422', '#1f2624', '#2a2320'][k], r)
    b.rect(2, 2, w - 2, h - 2, None, 0, '#7a5a38', 5)
    c = '#dcd8cc'
    b.fit(w / 2, 28, ['本日の珈琲', '焼きたて', 'おすすめ', 'メニュー'][k], w * 0.6, 28, r.choice(['#e8c878', c]))
    for i in range(2):
        for j in range(6):
            y = 58 + j * 22
            b.body(20 + i * 142, y, 100 + i * 142, 1, 8, 6, c, 0.6)
            b.text(136 + i * 142, y + 3, r.choice(['380', '420', '450', '520', '580']), 12, '#e8c878', 'r')
    b.oval(w * 0.88, 30, 14, 10, None, c, 2)
    return b


@prints('menu', 300, 110, 5)
def menulit(r, k, w, h):
    """a lit panel with photographs of what there is"""
    c = ['#2a1a14', '#c02a2c', '#e9e7e1', '#1d2a22', '#e5bd3c'][k]
    b = Board(w, h, c, r)
    for i in range(4):
        b.scene(8 + i * 73, 10, 72 + i * 73, 66, 'food' if k != 2 else r.choice(['food', 'drink']))
        b.body(10 + i * 73, 72, 70 + i * 73, 1, 8, 7, ink_on(c, r))
        b.fit(44 + i * 73, 94, r.choice(['480', '580', '680', '750', '890']), 50, 22, '#e5bd3c' if dark(c) else '#c02a2c')
    return b


@prints('ticket', 180, 260, 2)
def ticket(r, k, w, h):
    """the buttons of a meal ticket machine"""
    b = Board(w, h, '#d5d4ce', r)
    for j in range(8):
        for i in range(5):
            c = ['#f4f1ea', '#f0d23c', '#e06a4a', '#9ac8a0', '#f4f1ea', '#8ab8dc', '#f4f1ea', '#f0b0b8'][j]
            on = r.random() < 0.88
            b.rect(8 + i * 34, 8 + j * 31, 38 + i * 34, 35 + j * 31, c if on else '#5a5a58', 3)
            b.body(12 + i * 34, 14 + j * 31, 34 + i * 34, 2, 8, 4, '#262528')
    return b


@prints('clock', 96, 96, 3)
def clock(r, k, w, h):
    b = Board(w, h, ['#e9e7e1', '#ddd5c4', '#e9e7e1'][k], r)
    b.oval(48, 48, 46, 46, '#efece4', ['#33343a', '#7a5434', '#b8bcc0'][k], 5)
    for i in range(12):
        a = i / 12 * 6.283
        b.oval(48 + math.sin(a) * 35, 48 - math.cos(a) * 35, 2.4, 2.4, '#33343a')
    b.line([(48, 48), (48 + 19, 48 - 12)], '#262528', 4.5)
    b.line([(48, 48), (48 - 6, 48 - 32)], '#262528', 3)
    return b


@prints('calendar', 150, 210, 3)
def calendar(r, k, w, h):
    b = Board(w, h, '#e9e7e1', r)
    b.scene(0, 0, w, h * 0.45, ['hills', 'flower', 'sea'][k])
    for i in range(7):
        for j in range(5):
            b.text(14 + i * 20.5, h * 0.55 + j * 18, str(1 + (i + j * 7) % 31), 11, '#b0302c' if i == 0 else '#2f5aa0' if i == 6 else '#33343a', 'r')
    return b


@prints('exit', 160, 72, 1)
def exit_lamp(r, k, w, h):
    """the green lamp over an emergency exit: someone running to a door"""
    b = Board(w, h, '#12a060', r)
    b.rect(94, 8, 150, 64, '#f4fff6')
    c = '#f4fff6'
    b.oval(58, 17, 7, 7, c)
    b.line([(56, 26), (46, 42)], c, 9)
    b.line([(55, 28), (70, 34), (78, 28)], c, 4.5)
    b.line([(54, 28), (40, 30), (34, 40)], c, 4.5)
    b.line([(46, 42), (60, 50), (60, 64)], c, 5.5)
    b.line([(45, 42), (36, 54), (22, 56)], c, 5.5)
    b.rect(100, 14, 144, 64, '#12a060')
    return b


@prints('scroll', 110, 340, 2)
def scroll(r, k, w, h):
    """a hanging scroll: ink on paper in a cloth mount"""
    b = Board(w, h, ['#6f6a4e', '#4e5a66'][k], r)
    b.rect(12, 60, w - 12, h - 50, '#ddd2b8')
    if k == 0:
        b.down(w / 2, 74, '和敬', 74, '#1b1917', 'm', 1.1)
    else:
        b.poly([(12, 210), (40, 120), (58, 160), (76, 104), (w - 12, 200), (w - 12, 230), (12, 230)], '#8b8674')
        b.line([(30, 250), (80, 244)], '#4a463c', 3)
    return b


@prints('art', 200, 150, 10)
def art(r, k, w, h):
    """a picture for a wall"""
    b = Board(w, h, r.choice(['#e4dfd2', '#d8d4ca', '#e9e7e1']), r)
    if k < 3:
        b.scene(0, 0, w, h, ['hills', 'sea', 'flower'][k])
    elif k < 6:
        for _ in range(5):
            c = r.choice(['#b8643c', '#33484e', '#cfa86a', '#8c9a88', '#262528', '#a84a3a'])
            x, y, q = r.uniform(30, w - 30), r.uniform(30, h - 30), r.uniform(18, 48)
            b.oval(x, y, q, q * r.uniform(0.5, 1.1), c) if r.random() < 0.6 else b.rect(x - q, y - q * 0.4, x + q, y + q * 0.4, c)
    elif k < 8:
        for i in range(14):
            y = 20 + i * 9
            b.line([(20 + j * 8, y + math.sin(j * 0.5 + i * 0.5 + k) * 6) for j in range(21)], '#2f3a40', 1.6)
    else:
        b.grad(0, 0, w, h, *r.choice([('#d0b48a', '#5a3a2a'), ('#a9b8b4', '#34484a')]))
        b.rect(w * 0.3, h * 0.2, w * 0.7, h * 0.8, r.choice(['#e4dfd2', '#a84a3a']))
    return b


@prints('table', 200, 280, 3)
def timetable(r, k, w, h):
    b = Board(w, h, '#e9e7e1', r)
    b.rect(0, 0, w, 40, ['#2e5f9f', '#c02a2c', '#35794a'][k])
    b.fit(w / 2, 20, ['時間割', '合格速報', '診療案内'][k], w * 0.7, 30, '#f4f1ea')
    for i in range(6):
        b.line([(10 + i * 36, 50), (10 + i * 36, h - 12)], '#7a7f86', 1)
    for j in range(9):
        b.line([(10, 50 + j * 27), (w - 10, 50 + j * 27)], '#7a7f86', 1)
        for i in range(5):
            if j < 8 and r.random() < 0.75:
                b.rect(15 + i * 36, 58 + j * 27, 15 + i * 36 + r.uniform(12, 26), 66 + j * 27, r.choice(['#33343a', '#33343a', '#c02a2c', '#2e5f9f']))
    return b


@prints('floors', 160, 360, 2)
def floors(r, k, w, h):
    """who is on which floor of an office building"""
    b = Board(w, h, '#e6e4dc', r)
    b.rect(0, 0, w, 34, '#2a3038')
    b.fit(w / 2, 17, 'フロア案内', w * 0.7, 20, '#e9e7e1')
    for i in range(6):
        y = 40 + i * 53
        b.fit(28, y + 26, '%dF' % (12 - i - 6 * k), 38, 26, '#2a3038')
        b.body(56, y + 10, w - 12, r.randint(2, 4), 11, 5, '#5a5d62', 0.5)
        b.line([(8, y + 52), (w - 8, y + 52)], '#a4a6a6', 1)
    return b


@prints('slip', 44, 200, 8)
def slip(r, k, w, h):
    """who passed, on a strip of paper: the walls of a cram school"""
    b = Board(w, h, '#ece9e2' if k % 2 else '#e9c9c4', r)
    b.rect(0, 0, w, 34, '#c02a2c')
    b.fit(w / 2, 17, '合格', w * 0.9, 20, '#f4f1ea')
    b.down(w / 2, 44, r.choice(['第一高校', '東中学校', '理工学部', '経済学部']), 24, '#262528')
    b.oval(w / 2, 178, 12, 12, '#dc6f92')
    return b


@prints('map', 320, 180, 1)
def worldmap(r, k, w, h):
    b = Board(w, h, '#a9cadb', r)
    n = noise(h, w, 77, 14, 200, 1.9)
    land = n > 0.45
    px = np.asarray(b.im.resize((w, h))).copy()
    cols = np.array([rgb(c) for c in ('#d9c37a', '#9fbf7c', '#d99a7a', '#c8a0c0', '#e0d8a8')])
    zone = np.clip(((noise(h, w, 78, 30, 200, 2) + 2) / 4 * 5).astype(int), 0, 4)
    px[land] = cols[zone][land]
    b.im = Image.fromarray(px).resize((w * S, h * S), Image.Resampling.BICUBIC)
    b.d = ImageDraw.Draw(b.im)
    for i in range(1, 8):
        b.line([(i * 40, 0), (i * 40, h)], '#88aabb', 0.7)
    b.rect(0, 0, w, h, None, 0, '#e9e7e1', 6)
    return b


@prints('kids', 150, 110, 4)
def kids(r, k, w, h):
    """a child's drawing"""
    b = Board(w, h, '#e9e7e1', r)
    b.oval(24, 22, 13, 13, '#e08030')
    b.rect(0, h - 22, w, h, '#78a850')
    if k % 2 == 0:
        b.rect(60, 44, 112, h - 18, '#d86a50')
        b.poly([(52, 46), (86, 18), (120, 46)], '#4a78b8')
        b.rect(78, 62, 92, h - 18, '#e8d070')
    else:
        b.rect(40, 50, 120, 78, r.choice(['#4a78b8', '#e0b030', '#d86a50']), 8)
        b.oval(58, 80, 11, 11, '#333338')
        b.oval(102, 80, 11, 11, '#333338')
    for _ in range(12):
        x = r.random() * w
        b.line([(x, 6 + r.random() * 20), (x + 10, 8 + r.random() * 20)], '#6aa0d0', 1.5)
    return b


@prints('rug', 256, 180, 5)
def rug(r, k, w, h):
    if k == 0:
        b = Board(w, h, '#8f8a80', r)
        for i in range(9):
            b.line([(i * 36 - 20, 0), (i * 36 + 60, h)], '#c9c3b4', 3)
            b.line([(i * 36 + 60, 0), (i * 36 - 20, h)], '#c9c3b4', 3)
    elif k == 1:
        b = Board(w, h, '#7a2a24', r)
        b.rect(10, 10, w - 10, h - 10, '#c0a068')
        b.rect(16, 16, w - 16, h - 16, '#6a2420')
        b.oval(w / 2, h / 2, 76, 52, '#26324a')
        b.oval(w / 2, h / 2, 52, 34, '#a8583a')
        for i in range(18):
            b.oval(24 + i * 12.3, 26, 3, 3, '#d0b078')
            b.oval(24 + i * 12.3, h - 26, 3, 3, '#d0b078')
    elif k == 2:
        b = Board(w, h, '#d9cfbc', r)
        for i in range(8):
            b.rect(0, i * 24, w, i * 24 + 7, r.choice(['#a9b4a8', '#c0a890', '#8a9aa4']))
    elif k == 3:
        b = Board(w, h, '#e0b8a8', r)
        for _ in range(26):
            b.oval(r.random() * w, r.random() * h, 12, 12, r.choice(['#f0e6c8', '#8ab8c0', '#e0905a', '#d86a7a']))
    else:
        b = Board(w, h, '#3f4a52', r)
        b.rect(12, 12, w - 12, h - 12, None, 0, '#8f979a', 3)
    return b


@prints('mark', 200, 200, 3)
def mark(r, k, w, h):
    """things on a floor: an arrow, feet to stand on, a mat"""
    if k == 2:
        b = Board(w, h, '#33363a', r)
        for i in range(40):
            b.line([(0, i * 5), (w, i * 5)], '#3f4347', 1.5)
        return b
    b = Board(w, h, '#c9d6dc' if k == 0 else '#e8c84a', r)
    b.poly([(100, 20), (170, 100), (125, 100), (125, 180), (75, 180), (75, 100), (30, 100)], '#2a6a9a' if k == 0 else '#262528')
    return b


@prints('noren', 300, 130, 3)
def noren(r, k, w, h):
    """a short shop curtain; the slits are cut in the model"""
    b = Board(w, h, ['#8c231f', '#26304a', '#3a3a30'][k], r)
    for i, ch in enumerate(['らあめん', '酒肴', '湯'][k]):
        n = len(['らあめん', '酒肴', '湯'][k])
        b.text(w * (i + 0.5) / n, h * 0.55, ch, 60, '#e8e0cf', 'm')
    return b


# ------------------------------------------------------------------------------------------------ surfaces
N = 1024
SURFACES = {}       # name -> (metres along u, metres along v, picture 0..1 (rows from the top), gloss 0..1 or None)


def grey(a):
    return np.repeat(np.clip(a, 0, 1)[..., None], 3, axis=2)


def surf(name, su, sv, px, gloss=None):
    SURFACES[name] = (su, sv, np.clip(px, 0.0, 1.0), gloss)


def planks(name, su, sv, rows, seed, spread, joint=0.35):
    """boards along u; each its own tone, grain and place of the joints"""
    r = random.Random(seed)
    g = noise(N, N, seed, 2, 90, 0.9, along=14.0)
    broad = noise(N, N, seed + 1, 30, 400, 1.4, along=6.0)
    out = np.zeros((N, N, 3))
    gloss = np.zeros((N, N))
    h = N // rows
    for i in range(rows):
        first = r.randrange(N)
        cuts = [first] if su < 2 else [first, first + int(N * r.uniform(0.33, 0.67))]
        for a, e in zip(cuts, cuts[1:] + [cuts[0] + N]):
            tone = 1 + r.gauss(0, spread)
            warm = min(0.05, abs(r.gauss(0, 0.028)))
            cols = np.arange(a, e) % N
            sh = r.randrange(N)
            rows_i = (np.arange(i * h, (i + 1) * h) + sh) % N
            body = 0.80 * tone * (1 + 0.055 * g[np.ix_(rows_i, cols)] + 0.05 * broad[np.ix_(rows_i, cols)])
            tile = np.stack([body * (1 + warm), body, body * (1 - warm * 1.4)], axis=2)
            tile[:, 0] *= joint
            tile[:, -1] *= 0.8
            tile[0] *= joint
            tile[1] *= 0.75
            out[i * h:(i + 1) * h][:, cols] = tile
            gloss[i * h:(i + 1) * h][:, cols] = 0.5 + r.gauss(0, 0.12) + 0.08 * g[np.ix_(rows_i, cols)]
    surf(name, su, sv, out, np.clip(gloss, 0, 1))


def tiles(count, seed, grout=0.45, width=3, spread=0.03, mottle=0.02, rows=None, shift=0.0):
    """count x rows tiles; shift: every other row moved by this share of a tile"""
    r = random.Random(seed)
    rows = rows or count
    base = 0.86 * (1 + mottle * noise(N, N, seed, 6, 300, 1.2))
    out = np.zeros((N, N))
    gloss = np.zeros((N, N))
    yy = np.arange(N)
    xx = np.arange(N)
    cw, ch = N / count, N / rows
    for j in range(rows):
        ys = yy[(yy >= j * ch) & (yy < (j + 1) * ch)]
        dx = shift * cw * (j % 2)
        for i in range(count):
            xs = xx[((xx - dx) % N >= i * cw) & ((xx - dx) % N < (i + 1) * cw)]
            t = 1 + r.gauss(0, spread)
            out[np.ix_(ys, xs)] = base[np.ix_(ys, xs)] * t
            gloss[np.ix_(ys, xs)] = 0.5 + r.gauss(0, 0.15)
        out[(ys[0] + np.arange(width)) % N] = 0.86 * grout
        gloss[(ys[0] + np.arange(width)) % N] = 1.0
        for i in range(count):
            cx = (int(i * cw + dx) + np.arange(width)) % N
            out[np.ix_(ys, cx)] = 0.86 * grout
            gloss[np.ix_(ys, cx)] = 1.0
    return out, gloss


def paint_surfaces():
    planks('planks', 2.7, 1.8, 16, 11, 0.045)
    planks('boards', 2.4, 1.8, 10, 12, 0.085, 0.25)
    g = noise(N, N, 21, 2, 120, 1.0, along=16.0)
    surf('grain', 1.6, 0.8, grey(0.82 * (1 + 0.05 * g + 0.05 * noise(N, N, 22, 60, 600, 1.5, along=5.0))), np.clip(0.5 + 0.1 * g, 0, 1))
    a, q = tiles(2, 31, 0.62, 3, 0.012, 0.018)
    surf('tile60', 1.2, 1.2, grey(a), np.clip(q + 0.08 * noise(N, N, 32, 8, 400, 1.3), 0, 1))
    a, q = tiles(4, 33, 0.55, 5, 0.045, 0.035)
    surf('tile30', 1.2, 1.2, grey(a), np.clip(q + 0.1 * noise(N, N, 34, 8, 400, 1.3), 0, 1))
    a, q = tiles(10, 35, 0.72, 5, 0.025, 0.01)
    surf('tile10', 1.0, 1.0, grey(a), q)
    a, q = tiles(5, 36, 0.66, 5, 0.03, 0.01, rows=10, shift=0.5)
    surf('subway', 1.0, 1.0, grey(a), q)
    # brick: each its own red, some burnt
    r = random.Random(41)
    a, q = tiles(4, 41, 0.9, 12, 0.10, 0.09, rows=12, shift=0.5)
    hue = np.stack([a * 1.0, a * 0.62, a * 0.48], axis=2)
    mortar = q >= 1.0
    hue[mortar] = 0.62
    surf('brick', 0.92, 0.84, hue * (1 + 0.05 * noise(N, N, 42, 3, 60, 0.6))[..., None])
    # stone: slabs with veins
    a, q = tiles(2, 51, 0.5, 3, 0.03, 0.03, rows=3)
    v = np.abs(noise(N, N, 52, 10, 500, 1.6))
    w = np.abs(noise(N, N, 53, 6, 300, 1.5))
    a = a * (1 - 0.12 * np.exp(-(v / 0.05) ** 2) - 0.05 * np.exp(-(w / 0.05) ** 2)) * (1 + 0.022 * noise(N, N, 54, 80, 700, 1.6))
    surf('stone', 1.8, 1.8, grey(a), np.clip(0.45 + 0.1 * noise(N, N, 55, 8, 300, 1.2), 0, 1))
    speck = noise(N, N, 56, 2, 7, 0.2)
    surf('granite', 1.2, 1.2, grey(0.62 * (1 + 0.16 * speck + 0.05 * noise(N, N, 57, 40, 500, 1.4))), np.clip(0.5 + 0.1 * noise(N, N, 58, 8, 300, 1.2), 0, 1))
    # terrazzo / speckled vinyl
    surf('vinyl', 1.8, 1.8, grey(0.84 * (1 + 0.035 * noise(N, N, 61, 2, 10, 0.3) + 0.03 * noise(N, N, 62, 90, 900, 1.6))),
         np.clip(0.5 + 0.16 * noise(N, N, 63, 20, 500, 1.5), 0, 1))
    # carpet tiles laid quarter-turned, flecked
    c = 0.72 * (1 + 0.10 * noise(N, N, 71, 2, 5, 0.0) + 0.04 * noise(N, N, 72, 60, 600, 1.5))
    yy, xx = np.mgrid[:N, :N]
    c = c * np.where(((xx * 4 // N) + (yy * 4 // N)) % 2, 1.045, 0.955)
    surf('carpet', 2.0, 2.0, grey(c))
    # the busy carpet of a parlour or a hotel: scrolls in two tones
    n = noise(N, N, 73, 24, 90, 1.0)
    p = np.where(np.abs(n) < 0.35, 1.0, 0.45)[..., None] * np.array([1.0, 0.72, 0.42])
    p = np.where((np.abs(noise(N, N, 74, 40, 140, 1.0)) < 0.2)[..., None], np.array([0.95, 0.55, 0.25]), p)
    surf('scrolls', 1.6, 1.6, p * (1 + 0.08 * noise(N, N, 75, 2, 5, 0.0))[..., None] * 0.8)
    # walls
    p = 0.86 * (1 + 0.018 * noise(N, N, 81, 2, 9, 0.3) + 0.009 * noise(N, N, 82, 120, 1000, 1.7))
    p[:, :2] *= 0.94
    surf('paper', 1.84, 1.84, grey(p))
    surf('plaster', 1.6, 1.6, grey(0.78 * (1 + 0.045 * noise(N, N, 83, 2, 24, 0.6) + 0.014 * noise(N, N, 84, 90, 900, 1.6))))
    c = 0.66 * (1 + 0.040 * noise(N, N, 85, 2, 40, 0.8) + 0.050 * noise(N, N, 86, 60, 900, 1.6))
    c[:4] *= 0.72
    c[:, :4] *= 0.72
    for i in range(2):
        for j in range(4):
            cy, cx = (j + 0.5) * N / 4, (i + 0.5) * N / 2
            d = np.hypot(yy - cy, xx - cx)
            c = np.where(d < 7, c * 0.5, np.where(d < 9, c * 0.85, c))
    surf('concrete', 1.8, 1.8, grey(c), np.clip(0.55 + 0.1 * noise(N, N, 87, 8, 300, 1.2), 0, 1))
    # ceilings: mineral boards in a metal grid; plaster boards with worm holes, laid without one
    f = noise(N, N, 91, 5, 26, 0.6, along=1.6)
    p = 0.88 * (1 - 0.13 * (f > 1.55) + 0.012 * noise(N, N, 92, 100, 900, 1.5))
    for k in range(2):
        a = k * N // 2
        p[a:a + 13] = 0.93
        p[:, a:a + 13] = 0.93
        p[a + 13:a + 16] = 0.60
        p[:, a + 13:a + 16] = 0.60
    surf('grid', 1.2, 1.2, grey(p))
    f = noise(N, N, 93, 7, 22, 0.4)
    p = 0.88 * (1 - 0.24 * (f > 1.75))
    p[:3] *= 0.8
    p[N // 2:N // 2 + 3] *= 0.8
    p[:, :3] *= 0.8
    surf('worm', 0.91, 0.91, grey(p))
    # tatami: rushes across, the ribs of the warp
    warp = np.sin(np.arange(N) * 2 * math.pi * 64 / N)[None]
    t = 0.80 * (1 + 0.05 * noise(N, N, 95, 2, 30, 0.3, along=30.0) + 0.03 * warp + 0.03 * noise(N, N, 96, 100, 900, 1.5))
    surf('rush', 0.9, 0.9, grey(t))
    # cloth, and the dirt everything has a little of
    yy1, xx1 = np.sin(yy * 2 * math.pi * 128 / N), np.sin(xx * 2 * math.pi * 128 / N)
    surf('weave', 0.6, 0.6, grey(0.84 * (1 + 0.05 * yy1 * xx1 + 0.05 * noise(N, N, 97, 2, 8, 0.2) + 0.03 * noise(N, N, 98, 60, 700, 1.5))))
    surf('grunge', 3.1, 3.1, grey(0.90 * (1 + 0.012 * noise(N, N, 99, 3, 60, 0.8) + 0.010 * noise(N, N, 100, 120, 1000, 1.7))),
         np.clip(0.5 + 0.09 * noise(N, N, 101, 10, 500, 1.4), 0, 1))
    del r


# ------------------------------------------------------------------------------------------------ all of it to disk

def main(out):
    os.makedirs(out, exist_ok=True)
    book = {'goods': {}, 'prints': {}, 'surfaces': {}}
    sheet = Image.new('RGB', (16 * CELL, 16 * CELL))
    k = 0
    for kind, (fn, n) in GOODS.items():
        book['goods'][kind] = []
        for i in range(n):
            sheet.paste(fn(random.Random('%s %d' % (kind, i))).done(), (k % 16 * CELL, k // 16 * CELL))
            u, v = (k % 16) / 16, 1 - (k // 16 + 1) / 16
            e = 0.012 / 16
            book['goods'][kind].append([round(x, 6) for x in (u + e, v + e, u + 1 / 16 - e, v + 1 / 16 - e)])
            k += 1
    if k > 256:
        raise SystemExit('goods: %d designs do not fit 256 cells' % k)
    sheet.save(os.path.join(out, 'goods.png'))

    # prints are packed in rows, the highest first
    todo = [(h, w, name, i, fn) for name, w, h, n, fn in PRINTS for i in range(n)]
    todo.sort(key=lambda t: (-t[0], -t[1], t[2], t[3]))
    size, pad = 3072, 2
    sheet = Image.new('RGB', (size, size))
    x = y = row = 0
    for h, w, name, i, fn in todo:
        if x + w + 2 * pad > size:
            x, y, row = 0, y + row, 0
        row = max(row, h + 2 * pad)
        if y + row > size:
            raise SystemExit('prints: the sheet is full at %s %d' % (name, i))
        im = fn(random.Random('%s %d' % (name, i)), i, w, h).done()
        sheet.paste(im.resize((w + 2 * pad, h + 2 * pad)), (x, y))      # its own edge as the margin
        sheet.paste(im, (x + pad, y + pad))
        u0, v0 = (x + pad + 0.5) / size, 1 - (y + pad + h - 0.5) / size
        book['prints'].setdefault(name, []).append((i, [round(c, 6) for c in (u0, v0, u0 + (w - 1) / size, v0 + (h - 1) / size, w / h)]))
        x += w + 2 * pad
    book['prints'] = {k: [c for _, c in sorted(v)] for k, v in book['prints'].items()}
    sheet.save(os.path.join(out, 'prints.png'))

    paint_surfaces()
    for name, (su, sv, px, gloss) in SURFACES.items():
        q = np.full((N, N), 0.5) if gloss is None else gloss
        rgba = np.concatenate([px, q[..., None]], axis=2)
        Image.fromarray(np.rint(rgba * 255).astype('uint8'), 'RGBA').save(os.path.join(out, 'surf_%s.png' % name))
        linear = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)
        book['surfaces'][name] = [su, sv, [round(float(c), 5) for c in linear.reshape(-1, 3).mean(axis=0)]]
    with open(os.path.join(out, 'tex.json'), 'w') as f:
        json.dump(book, f)


if __name__ == '__main__':
    main(sys.argv[1])
