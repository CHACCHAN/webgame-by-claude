"""
The number plate the remodelled Japanese cars share → ../textures/plate_japan.png (1024 × 512 px for 330 × 165 mm):

    python3 plate_picture.py

A medium-sized plate as the rule draws it: the four figures 80 × 40 mm, the place, the class number and the kana 40 mm high,
green on white, all of it and the rim pressed out of the sheet (no coloured line runs round it). The figures are the
plates' own: strokes of one width, a bare 1, so they are drawn here as strokes. Place and number are invented (朧 300
さ 12-34). The two bolts are modelled (`skinkit.plate`), 105 mm to either side of the middle and 18 mm under the top.
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FINE = 1024, 512, 4
MM = W / 330.0 * FINE
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-%s.ttc'
WHITE, GREEN = np.array([239.0, 241.0, 238.0]), np.array([16.0, 80.0, 52.0])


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
}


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


def main():
    size = (W * FINE, H * FINE)
    ink, rim = Image.new('L', size, 0), Image.new('L', size, 0)
    d = ImageDraw.Draw(ink)
    sign(d, '朧', 104, 13, 40, 40)
    for i, digit in enumerate('300'):
        figure(d, digit, 176 + 27 * i, 13, 21, 40, 5.2)
    sign(d, 'さ', 17, 87, 37, 40, 'Bold')
    for digit, x in zip('1234', (72, 125, 217, 270)):
        figure(d, digit, x, 67, 40, 80, 10)
    d.rectangle([180 * MM, 102 * MM, 202 * MM, 112 * MM], fill=255)
    r = ImageDraw.Draw(rim)
    r.rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=9 * MM, fill=255)
    r.rounded_rectangle([4.2 * MM, 4.2 * MM, size[0] - 1 - 4.2 * MM, size[1] - 1 - 4.2 * MM], radius=6 * MM, fill=0)
    ink, rim = ink.resize((W, H), Image.LANCZOS), rim.resize((W, H), Image.LANCZOS)
    a = np.asarray(ink, float)[..., None] / 255
    # pressed out by about a millimetre: light from above on the upper slopes, shade under the lower ones
    high = np.asarray(Image.fromarray(np.maximum(np.asarray(ink), np.asarray(rim))).filter(ImageFilter.GaussianBlur(0.9 * W / 330)), float) / 255
    slope = np.gradient(high, axis=0) * W / 330
    out = (WHITE * (1 - a) + GREEN * a) * (1 + 0.34 * slope[..., None]).clip(0.72, 1.35)
    out += np.clip(slope, 0, None)[..., None] * a * 26
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'plate_japan.png')
    Image.fromarray(out.clip(0, 255).round().astype(np.uint8)).save(path, optimize=True)
    print(path, os.path.getsize(path), 'bytes')


if __name__ == '__main__':
    main()
