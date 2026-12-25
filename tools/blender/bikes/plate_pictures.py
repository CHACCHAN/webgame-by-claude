"""
The motorcycles' number plates (deterministic; no photo pixels) → ../textures/<id>/plate.png:

    /usr/bin/python3 plate_pictures.py [nsr250r ...]

Up to 250 cm³ a plate has no green border, above it has one. Place and numbers are invented (朧).
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures')
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
PLATES = {'nsr250r': ('朧 250', '21-90', False), 'ninjah2': ('朧 1000', '99-82', True), 'hayabusa': ('朧 1300', '13-00', True)}


def plate(code, num, green_border):
    w, h = 512, 320
    im = Image.new('RGB', (w, h), (238, 238, 232))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([10, 10, w - 10, h - 10], radius=16, outline=(22, 102, 54) if green_border else (180, 182, 176), width=12 if green_border else 4)
    ink = (20, 96, 50)
    for text, size, y in ((code, 62, 34), (num, 148, 126)):
        font = ImageFont.truetype(FONT, size)
        box = d.textbbox((0, 0), text, font=font)
        d.text(((w - (box[2] - box[0])) / 2, y), text, fill=ink, font=font)
    for x in (110, w - 110):                                                    # the two bolts' heads
        d.ellipse([x - 12, 52, x + 12, 76], fill=(150, 154, 160), outline=(85, 88, 92), width=2)
    return im


if __name__ == '__main__':
    for bike in (sys.argv[1:] or list(PLATES)):
        plate(*PLATES[bike]).save(os.path.join(ROOT, bike, 'plate.png'), optimize=True)
        print('wrote', bike)
