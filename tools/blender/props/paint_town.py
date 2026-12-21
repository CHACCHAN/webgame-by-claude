#!/usr/bin/env python3
"""
Painted signs of Kirifuri's lakeside town (host python3 + PIL), all drawn from numbers here: no photo pixels.
Lettering: Noto Sans / Serif CJK (SIL OFL 1.1) only. Every name is invented (the lake, 霧降湖, is the game's own); no
brands, no logos, no English. What is lit at night (a hotel's rooftop sign, a shop's lit sign box) also gets
<name>_glow.png: the light it gives (black where it gives none).

    python3 -I paint_town.py <outdir> [names...]        (default: every sign)

Each picture is drawn at PX px per metre of the sign's size as the building script gives it (town_kit lays it into the
atlas at the resolution the building asks for).
"""
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

SANS_B = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
SANS_K = '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc'
SERIF_B = '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'
PX = 100


def font(path, size):
    return ImageFont.truetype(path, max(1, int(round(size))), index=0)


def canvas(w_m, h_m, colour):
    return Image.new('RGB', (int(round(w_m * PX)), int(round(h_m * PX))), colour)


def fit_row(d, text, box, path, colour, spacing=0.12):
    """Fit one row of evenly spaced characters into the given box."""
    x0, y0, x1, y1 = box
    step = (x1 - x0) / len(text)
    f = font(path, min(y1 - y0, step / (1 + spacing)))
    for k, ch in enumerate(text):
        d.text((x0 + step * (k + 0.5), (y0 + y1) / 2), ch, font=f, fill=colour, anchor='mm')


def grime(img, amount=0.08, seed=1):
    """weather a sign a little: rain runs from its top, a dull film"""
    rnd = random.Random(seed)
    w, h = img.size
    over = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(over)
    for _ in range(int(w / 6)):
        x = rnd.uniform(0, w)
        d.line([(x, 0), (x + rnd.uniform(-2, 2), rnd.uniform(0.2, 1.0) * h)],
               fill=int(255 * amount * rnd.uniform(0.5, 1.5)), width=max(1, int(w / 300)))
    over = over.filter(ImageFilter.GaussianBlur(max(1, w / 500)))
    dark = Image.new('RGB', (w, h), (40, 36, 30))
    return Image.composite(dark, img, over)


def save(img, out, name, glow=None):
    img.save(os.path.join(out, name + '.png'))
    if glow is not None:
        glow.save(os.path.join(out, name + '_glow.png'))


# ------------------------------------------------------------------------------------------------ hotel
HOTEL = ['霧降湖観光ホテル', 'ホテル霧ノ浦']


def hotel_roof(out, k):
    """the rooftop sign (18.0 x 2.6 m), lit from inside: v0 deep red on white, v1 white on a dark green-blue"""
    w, h = 18.0, 2.6
    if k == 0:
        img = canvas(w, h, (236, 234, 226))
        glow = canvas(w, h, (250, 246, 236))
        fg = (168, 28, 24)
        fgl = (190, 40, 30)
    else:
        img = canvas(w, h, (24, 58, 62))
        glow = canvas(w, h, (4, 12, 14))
        fg = (240, 238, 228)
        fgl = (255, 246, 226)
    for im, col in ((img, fg), (glow, fgl)):
        d = ImageDraw.Draw(im)
        fit_row(d, HOTEL[k], (0.5 * PX, 0.25 * PX, (w - 0.5) * PX, (h - 0.25) * PX), SANS_K, col, spacing=0.08)
        d.rectangle([0, 0, im.width - 1, im.height - 1], outline=(90, 92, 94), width=int(0.08 * PX))
    save(grime(img, 0.1, 3 + k), out, f'hotel_roof_{k}', glow)


def hotel_canopy(out, k):
    """the porte-cochère's fascia (8.0 x 0.5 m): the name in cut metal letters on the aluminium panel"""
    w, h = 8.0, 0.5
    img = canvas(w, h, (178, 182, 184))
    d = ImageDraw.Draw(img)
    fit_row(d, HOTEL[k], (1.0 * PX, 0.06 * PX, (w - 1.0) * PX, (h - 0.06) * PX), SERIF_B if k == 0 else SANS_B, (52, 44, 36), spacing=0.25)
    save(img, out, f'hotel_canopy_{k}')


PAINTERS = {
    'hotel_roof_0': lambda o: hotel_roof(o, 0), 'hotel_roof_1': lambda o: hotel_roof(o, 1),
    'hotel_canopy_0': lambda o: hotel_canopy(o, 0), 'hotel_canopy_1': lambda o: hotel_canopy(o, 1),
}

if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for n in (sys.argv[2:] or PAINTERS):
        PAINTERS[n](out)
