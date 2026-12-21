"""Paint the internal surfaces visible through train glass. All panels are original.
    python3 tools/blender/train_interior.py [output.webp]
PIL + numpy. 5 m along by 2.20 m up. The first two strips depict a commuter bay,
the next two a high-speed saloon. Each pair has a wall and a sheet with clear gaps.
RGB on the latter is premultiplied in linear light for the mipmaps.
"""
import sys
from pathlib import Path
import math

import numpy as np
from PIL import Image, ImageDraw

W, H, SCALE = 512, 256, 4
WALL, STAND, SALOON, SEATS = range(4)


def panel(kind):
    image = Image.new('RGBA', (W * SCALE, H * SCALE), (0, 0, 0, 0))
    pen = ImageDraw.Draw(image)
    sx, sy = image.width / 5, image.height / 2.2

    def pt(x, y):
        return round(sx * x), round(image.height - sy * y)

    def box(x, y, w, h, colour, r=0):
        pen.rounded_rectangle((pt(x - w / 2, y + h / 2), pt(x + w / 2, y - h / 2)), round(sx * r), colour)

    def panel_joint(x, y, h):
        box(x, y, .018, h, '#685d53')
        box(x + .012, y, .008, h, '#f7efdd')

    def pipe(x, y, h, w=.035):
        box(x, y, w, h, '#363338', .01)
        box(x - w * .15, y, w * .46, h, '#f3ebd7')
        box(x + w * .22, y, w * .17, h, '#9da8a4')

    def pane(x, y, w, h, r):
        box(x, y, w + .090, h + .096, '#f8e8ca', r + .031)
        box(x, y + .017, w + .085, h + .095, '#655850', r + .030)
        box(x, y - .006, w + .068, h + .054, '#9d9283', r + .019)
        box(x, y, w + .038, h + .042, '#272628', r + .014)
        box(x, y, w, h, '#303b40', r)
        box(x, y - .06, w - .027, h - .149, '#21282e', r)
        box(x, y + h * .37, w - .035, .017, '#71726c')

    if kind == WALL:
        box(2.5, 1.1, 5, 2.2, '#dbd0bd')
        for x in (0, 5):
            box(x, 1, 1.445, 2, '#7d766f')
            box(x, .937, 1.344, 1.873, '#aea9a3')
            box(x, .95, .048, 1.9, '#242329')
            box(x, .07, 1.34, .14, '#73726e')
            for s in (1, -1):
                cx = x + s * .331
                pane(cx, 1.16, .385, .811, .076)
                box(cx, .824, .37, .036, '#b7944f')
                box(cx, .605, .204, .072, '#ededda')
                box(cx, .606, .157, .028, '#7e4e36')
            box(x, 2.036, 1.45, .328, '#f1ecd8')
            box(x, 1.915, 1.45, .012, '#807365')
            for s, colour in ((1, '#345451'), (-1, '#4c4d58')):
                cx = x + s * .326
                box(cx, 2.043, .622, .296, '#6f6d69', .019)
                box(cx, 2.043, .56, .245, colour)
                box(cx, 2.012, .441, .057, '#bdbfab')
                box(cx, 2.115, .483, .022, '#e5ad56')
        for x in (.79, 4.21):
            panel_joint(x, 1.1, 2.2)
            box(x, 1.27, .105, .221, '#524942', .008)
            box(x, 1.29, .078, .063, '#b6230f')
        pane(2.5, 1.228, 2.77, .876, .073)
        box(2.5, 1.231, .070, .93, '#b2a890')
        panel_joint(2.49, 1.223, .90)
        # Luggage rack, notices and trim above the glazing.
        for i, colour in enumerate(('#4a6c72', '#bda681', '#7a443e', '#779693', '#62775a')):
            x = 1.323 + .591 * i
            box(x, 1.98, .535, .345, '#f0e5c4')
            box(x, 1.969, .49, .239, colour)
            box(x - .117, 1.963, .201, .163, '#e0c797')
            for j in range(4):
                box(x + .119, 1.906 + j * .04, .167, .016, '#efe2bb')
        box(2.5, 1.765, 3.39, .073, '#615c55')
        box(2.5, 1.779, 3.39, .021, '#f6efd1')
        box(2.5, .346, 3.38, .71, '#414146')
        for i in range(7):
            x = 1.108 + .464 * i
            box(x, .604, .46, .474, '#264053', .046)
            box(x, .765, .46, .133, '#416072', .042)
            box(x, .446, .46, .090, '#77888a', .038)
            box(x, .389, .46, .078, '#395766', .023)
        for x in (.831, 4.169):
            box(x, .651, .105, 1.036, '#a79481', .043)
            box(x, .804, .052, .674, '#e8ddc6', .021)

        for x in (1.4, 3.6):
            box(x, 1.142, .34, .094, '#83765f')
            box(x - .089, 1.147, .13, .069, '#d3c297')
            for j in range(2):
                box(x + .06, 1.165 - .038 * j, .135, .015, '#cac3ac')
        for i in range(7):
            x = 1.108 + .464 * i
            for j in range(10):
                box(x - .18 + j * .04, .636, .009, .194, '#32515e')
            box(x, .275, .35, .083, '#23262c', .012)
            for j in range(4):
                box(x, .246 + j * .016, .332, .007, '#525052')
        for x in (1.813, 3.187):
            pipe(x, 1.31, 1.3)
        box(2.5, 2.187, 5, .022, '#f6ebcf')

    if kind == STAND:
        box(2.5, 1.904, 5, .042, '#615950')
        box(2.5, 1.911, 5, .015, '#fcf2d4')
        # Loop handles with an insulated sleeve and a rivet.
        for i in range(16):
            x = (i + .5) * 5 / 16
            bottom = 1.649 if i in (0, 1, 14, 15) else 1.548
            box(x, 1.905, .076, .082, '#534941', .012)
            box(x, (1.944 + bottom) / 2, .038, 1.854 - bottom, '#706851')
            box(x + .006, (1.944 + bottom) / 2, .015, 1.854 - bottom, '#b8a780')
            box(x, bottom + .072, .047, .052, '#524e48')
            box(x, bottom + .083, .016, .016, '#d9ceb5')
            a, b = pt(x - .069, bottom + .059), pt(x + .069, bottom - .079)
            pen.ellipse((a, b), outline='#5e574e', width=round(.032 * sx))
            pen.ellipse((a, b), outline='#ece1bd', width=round(.019 * sx))
        for x in (.814, 1.814, 3.186, 4.186):
            pipe(x, 1.1, 2.2, .031)
            box(x, 1.93, .082, .109, '#524a40', .016)
            box(x, 1.942, .055, .008, '#f4e0cb')
            box(x, 1.12, .042, .182, '#b79743')

    if kind in (SALOON, SEATS):
        if kind == SALOON:
            box(2.5, 1.10, 5, 2.20, '#ebd8b4')
            box(2.5, .38, 5, .76, '#71655d')
            for y, h, colour in ((1.623, .062, '#564f45'), (1.68, .073, '#968877'),
                                 (1.71, .013, '#fff6d9'), (1.97, .416, '#a89e8e')):
                box(2.5, y, 5, h, colour)
        for i in range(4):
            x = (.5 + i) * 1.25
            if kind == SALOON:
                pane(x, 1.104, .51, .45, .091)
                box(x, 1.457, .557, .026, '#99856c')
                panel_joint(x + .618, 1.084, 1.06)
                box(x, 1.838, .477, .053, '#fff4da', .021)
            else:
                # Seat in profile, antimacassar, head wings and arm rest.
                u = x + .429
                box(u + .031, .218, .133, .436, '#28272a', .021)
                box(u - .10, .421, .699, .237, '#39394b', .053)
                box(u, .856, .268, .94, '#202438', .095)
                box(u - .03, 1.086, .211, .386, '#515873', .042)
                box(u, 1.28, .223, .178, '#ded3bd', .038)
                box(u - .06, 1.164, .264, .283, '#30344c', .067)
                box(u - .149, 1.188, .076, .192, '#5b6377', .034)
                box(u - .213, .671, .558, .08, '#726960', .023)

    return image.resize((W, H), Image.Resampling.LANCZOS)


def bake():
    atlas = Image.new('RGBA', (W, 4 * H))
    for k in range(4):
        pixels = np.asarray(panel(k), dtype=float)
        x, y = np.mgrid[:H, :W] / np.array([H, W])[:, None, None]
        light = (1.06 - .54 * x) * (1 - .13 * np.cos(4 * np.pi * y))
        if k in (WALL, SALOON):
            # Ceiling wash, light reflected in the windows, shadow under the rack,
            # under the backrests and by the jambs. Keep the seam periodic.
            wave = np.cos(8 * math.pi * y)
            light *= .87 + .068 * wave + .056 * np.cos(2 * math.pi * y)
            light += .21 * np.exp(-((x - .11) / .082)**2)
            light -= .32 * np.exp(-((x - .227) / .034)**2)
            light -= .12 * np.exp(-((x - .84) / .038)**2)
            light -= .21 * np.exp(-((x - .947) / .047)**2)
            if k == WALL:
                light -= .21 * np.exp(-((abs(y - .5) - .344) / .029)**2)
                light += .11 * np.cos(2 * math.pi * y * 11) * np.exp(-((x - .708) / .078)**2)
            light = np.clip(light, .083, 1.2)
        else:
            light *= .84 + .125 * np.cos(10 * math.pi * y)
            light *= np.clip((1 - x) * 2.5, .24, 1)
        # Store RGB in sRGB and coverage in alpha. Apply the mask only once.
        pixels[:, :, :3] *= (light * pixels[:, :, 3] / 255)[:, :, None] ** (1 / 2.2)
        tile = Image.fromarray(np.rint(pixels.clip(0, 255)).astype('uint8'))
        atlas.paste(tile, (0, H * k))
    return atlas


if __name__ == '__main__':
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / 'frontend/public/textures/train-interior.webp'
    bake().save(target, quality=94, method=6, exact=True)
