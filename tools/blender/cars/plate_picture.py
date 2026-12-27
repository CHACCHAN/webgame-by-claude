"""
The number plates, a picture for each vehicle → ../textures/plates/<id>.png (1024 px across; 330 × 165 mm, a motorcycle's 230 × 125):

    python3 plate_picture.py [id ...]

A medium-sized plate as the rule draws it: the four figures 80 × 40 mm, the place, the class number and the kana 40 mm high,
green on white, all of it and the rim pressed out of the sheet (no coloured line runs round it). The figures are the
plates' own: strokes of one width, a bare 1, so they are drawn here as strokes. The place is invented (朧). The two bolts are
modelled (`skinkit.plate`), 105 mm to either side of the middle and 18 mm under the top.
A motorcycle's plate: the place over the number, the figures 60 mm high with the small kana before them; over 250 cm³ a green
line runs round it, 4 mm inside the rim, up to 250 cm³ there is none. Its bolts (`bikeparts.plate`) are 65 mm to either side.
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FINE = 1024, 512, 4
MM = W / 330.0 * FINE
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-%s.ttc'
WHITE, GREEN = np.array([226.0, 228.0, 224.0]), np.array([16.0, 80.0, 52.0])


def arc(cx, cy, rx, ry, a, b, n=48):
    """part of an ellipse from bearing a to b (degrees, 0 = right, 90 = up)"""
    t = [math.radians(a + (b - a) * i / n) for i in range(n + 1)]
    return [(cx + rx * math.cos(x), cy - ry * math.sin(x)) for x in t]


# the figures' middle lines in a box of 40 × 80 mm (y downwards); the stroke is 10 mm wide
FIGURES = {
    '0': [arc(20, 22, 15, 17, 0, 180) + arc(20, 58, 15, 17, 180, 360) + [(35, 58), (35, 21)]],
    '1': [[(24.5, 0), (24.5, 80)], [(25.5, 3.2), (10.5, 17.5)]],
    '2': [arc(20, 22, 14.8, 17, 188, -24) + [(6.6, 72), (6.6, 75)], [(1.4, 75), (38.8, 75)]],
    '3': [arc(19.6, 21.6, 14, 16.6, 172, -90), arc(19.6, 57, 15.2, 18, 90, -172), [(13, 38.6), (21, 38.6)]],
    '4': [[(28.6, 0), (28.6, 80)], [(27.2, 1.5), (4.6, 56.5)], [(0, 57.6), (40, 57.6)]],
    '5': [[(36.5, 5), (7.6, 5)], [(7.6, 1), (6.8, 41)] + arc(19.4, 54, 15.4, 21, 145, -160)],
    '6': [arc(20, 56, 15, 19, 0, 360), arc(37, 57, 32, 52, 178, 108)],
    '7': [[(3, 5), (35, 5)], [(35, 1), (35, 6)] + arc(62, 82, 45, 82, 127, 175)],
    '8': [arc(20, 21.4, 13.2, 16.4, 0, 360), arc(20, 57, 15, 18, 0, 360)],
    '9': [arc(20, 24, 15, 19, 0, 360), arc(3, 23, 32, 52, -2, -72)],
}

# place, class, kana, number of each vehicle ('·' = a place with no figure)
CARS = {
    'r34': ('朧', '300', 'さ', '1234'), 'hayate': ('朧', '501', 'す', '4819'), 'shiden': ('朧', '330', 'ら', '1863'), 'raijin': ('朧', '33', 'ね', '7025'),
    's15': ('朧', '300', 'も', '4906'), 'supra': ('朧', '331', 'ち', '5297'), 'su7': ('朧', '310', 'に', '··25'), 'u9': ('朧', '330', 'そ', '·728'), 'cybertruck': ('朧', '130', 'ゆ', '2045'),
}
BIKES = {'nsr250r': ('1朧', 'あ', '3190', False), 'ninjah2': ('朧C', 'ま', '9982', True), 'hayabusa': ('朧', 'く', '1346', True)}


def figure(d, digit, x, y, w, h, stroke):
    """one figure in the box (x, y, w, h), millimetres from the plate's upper left corner"""
    for line in FIGURES[digit]:
        # (the middle line keeps half a stroke inside the box, whatever the box's size)
        at = [(x + stroke / 2 + (u - 5) / 30 * (w - stroke) if 5 <= u <= 35 else x + u / 40 * w, y + stroke / 2 + (v - 5) / 70 * (h - stroke) if 5 <= v <= 75 else y + v / 80 * h) for u, v in line]
        d.line([(u * MM, v * MM) for u, v in at], fill=255, width=round(stroke * MM))
        for u, v in at[1:-1]:
            q = stroke / 2 - 0.02
            d.ellipse([(u - q) * MM, (v - q) * MM, (u + q) * MM, (v + q) * MM], fill=255)


def sign(d, text, x, y, w, h, weight='Medium'):
    """one letter of the font, its ink stretched to the box"""
    font = ImageFont.truetype(FONT % weight, 640, index=0)
    a, b, c, e = font.getbbox(text)
    im = Image.new('L', (c - a, e - b), 0)
    ImageDraw.Draw(im).text((-a, -b), text, font=font, fill=255)
    im = im.resize((round(w * MM), round(h * MM)), Image.LANCZOS)
    d._image.paste(255, (round(x * MM), round(y * MM)), im)


def pressed(ink, rim, path, across, down, mm):
    """the sheet with what is pressed out of it by about a millimetre: light from above on the upper slopes, shade under the lower ones"""
    ink, rim = ink.resize((across, down), Image.LANCZOS), rim.resize((across, down), Image.LANCZOS)
    a = np.asarray(ink, float)[..., None] / 255
    high = np.asarray(Image.fromarray(np.maximum(np.asarray(ink), np.asarray(rim))).filter(ImageFilter.GaussianBlur(0.9 * mm)), float) / 255
    slope = np.gradient(high, axis=0) * mm
    out = (WHITE * (1 - a) + GREEN * a) * (1 + 0.34 * slope[..., None]).clip(0.72, 1.35)
    out += np.clip(slope, 0, None)[..., None] * a * 26
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray(out.clip(0, 255).round().astype(np.uint8)).save(path, optimize=True)
    print(path, os.path.getsize(path), 'bytes')


def frame(size, r, wide, first=0.0, fill=255):
    """a line along the rim: `wide` mm, `first` mm inside it"""
    im = Image.new('L', size, 0)
    d = ImageDraw.Draw(im)
    for q, f in ((first, fill), (first + wide, 0)):
        d.rounded_rectangle([q * MM, q * MM, size[0] - 1 - q * MM, size[1] - 1 - q * MM], radius=max(r - q, 1) * MM, fill=f)
    return im


def car_plate(name, place, cls, kana, num):
    size = (W * FINE, H * FINE)
    ink = Image.new('L', size, 0)
    d = ImageDraw.Draw(ink)
    x = 104 if len(cls) == 3 else 118
    sign(d, place, x, 13, 40, 40)
    for i, digit in enumerate(cls):
        figure(d, digit, x + 72 + 27 * i, 13, 21, 40, 5.2)
    sign(d, kana, 17, 87, 37, 40, 'Bold')
    for digit, x in zip(num, (72, 125, 217, 270)):
        if digit == '·':
            d.ellipse([(x + 14) * MM, 101 * MM, (x + 26) * MM, 113 * MM], fill=255)
        else:
            figure(d, digit, x, 67, 40, 80, 10)
    if '·' not in num:
        d.rectangle([180 * MM, 102 * MM, 202 * MM, 112 * MM], fill=255)
    pressed(ink, frame(size, 9, 4.2), picture(name), W, H, W / 330)


def bike_plate(name, place, kana, num, lined):
    size = (round(230 * MM), round(125 * MM))
    ink = Image.new('L', size, 0)
    d = ImageDraw.Draw(ink)
    if lined:
        d._image.paste(frame(size, 9, 3.4, 4.2))
    wide = 30 * len(place) + 6 * (len(place) - 1)
    for i, c in enumerate(place):
        x = 115 - wide / 2 + 36 * i
        if c.isdigit():
            figure(d, c, x + 7, 15, 15, 28, 4.2)
        elif c.isascii():
            sign(d, c, x + 4, 15.5, 22, 27, 'Bold')
        else:
            sign(d, c, x, 14, 30, 30, 'Bold')
    sign(d, kana, 15, 70, 27, 29, 'Bold')
    for digit, x in zip(num, (51, 87.5, 143, 179.5)):
        figure(d, digit, x, 52, 30, 60, 7.6)
    d.rectangle([124.5 * MM, 78.5 * MM, 136.5 * MM, 86 * MM], fill=255)
    across = 768
    pressed(ink, frame(size, 9, 3.4), picture(name), across, round(across * 125 / 230), across / 230)


def picture(name):
    return os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'plates', name + '.png')


if __name__ == '__main__':
    for name in sys.argv[1:] or [*CARS, *BIKES]:
        if name in CARS:
            car_plate(name, *CARS[name])
        else:
            bike_plate(name, *BIKES[name])
