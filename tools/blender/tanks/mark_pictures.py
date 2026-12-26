"""
What is lettered on the tanks, white (or black) paint through a stencil: a mask for each place → ../textures/tanks/<name>.png

    python3 mark_pictures.py

Registration numbers and tactical signs are invented; their form is the services' own (a Japanese tank: 95- and four figures and the
company's sign on the bow; an American one: the company's letter and number in black; a German one:
a white plate painted on; a Russian one: three figures on the turret).
`tank_atlas._stencils` lays a picture on the plates (`picture=`), black where there is no paint.
"""
import os

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-%s.ttc'
# name: words, weight, spacing between letters (of the letter's height), width of the letters against the font's
MARKS = {
    'type10-number': ('95-7316', 'Medium', 0.05, 1.0), 'type10-unit': ('3戦-4', 'Medium', 0.05, 1.0),
    'm1a2-bow': ('B-24', 'Bold', 0.08, 1.0), 'm1a2-side': ('24', 'Bold', 0.1, 0.85),
    'leopard2a5-plate': ('Y-482 113', 'Medium', 0.05, 0.9),
    't14-side': ('374', 'Bold', 0.1, 0.8),
}
TALL = 256


def letters(text, weight, gap, wide):
    font = ImageFont.truetype(FONT % weight, 720, index=0)
    top, foot = 10 ** 6, 0
    boxes = [font.getbbox(c) for c in text]
    for c, b in zip(text, boxes):
        if c not in '- ':
            top, foot = min(top, b[1]), max(foot, b[3])
    high = foot - top
    boxes = [b if c != ' ' else (0, 0, high // 4, 0) for c, b in zip(text, boxes)]
    wide_all = sum(b[2] - b[0] for b in boxes) + round(gap * 1.5 * high) * (len(text) - 1)
    im = Image.new('L', (wide_all, high), 0)
    x = 0
    for c, b in zip(text, boxes):
        cell = Image.new('L', im.size, 0)
        ImageDraw.Draw(cell).text((x - b[0], -top), c, font=font, fill=255)
        im = ImageChops.lighter(im, cell)
        x += b[2] - b[0] + round(gap * 1.5 * high)
    im = im.resize((round(im.width * wide * TALL / high), TALL), Image.LANCZOS)
    # the paint: thin here and there, its edge not quite sharp
    noise = Image.effect_noise((im.width // 12 + 1, im.height // 12 + 1), 40).resize(im.size, Image.BICUBIC).point(lambda v: min(255, max(150, v + 110)))
    return ImageChops.multiply(im.filter(ImageFilter.GaussianBlur(1.6)), noise)


if __name__ == '__main__':
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures', 'tanks')
    os.makedirs(out, exist_ok=True)
    for name, how in MARKS.items():
        letters(*how).save(os.path.join(out, name + '.png'))
        print(name)
