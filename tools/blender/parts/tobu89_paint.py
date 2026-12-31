"""The two modern Tobu cars use the same door stations. The position
of the accessible door and its marking are local to the car (see
fitdata/tobu-face/sides.py). The saloon shader reads the dark glass
on *_side. Blue glass surrounds are on *_face to keep them unlit.
"""
import copy
import json
import os

import bpy
import numpy as np

import body_n1000 as BD
import tobu30000_body as T30


SIDE_UV = (-9.90, 9.90, .88, 3.38)
DOORS = (-7.23, -2.41, 2.41, 7.23)
BAYS = (-4.82, 0., 4.82)
END = 9.75
WIN = (1.944, 2.944)
DOOR = (1.13, 2.98)
CREW = (8.585, 9.222, 1.127, 3.022)
GLASS = (.075, .106, .116)
INK = (.05, .067, .09)
SASH = (.21, .23, .24)
LIME = (.44, .815, .169)
BLUE = (.006, .386, .858)
WHITE = (.917, .927, .937)
ROYAL = (.043, .079, .437)

# Boxes on a colour / roughness / metal atlas also used for the
# curved panels. Generous padding for the coarser mip levels.
COATS = {
    'blue': (BLUE, .269, .14), 'lime': (LIME, .261, .08),
    'white': (WHITE, .282, .11), 'navy': (ROYAL, .231, .17),
    'silver': ((.798, .818, .851), .341, .49), 'shadow': ((.116, .131, .155), .45, .08),
    'enamel': ((.025, .030, .043), .124, .21), 'rubber': ((.055, .057, .062), .68, .04),
    'brass': ((.688, .437, .124), .413, .79), 'seat': ((.148, .178, .226), .72, .04),
    'desk': ((.354, .408, .429), .59, .11), 'screen': ((.041, .089, .122), .207, .38),
    'orange': ((.874, .347, .168), .50, .08), 'badge': ((.03, .35, .653), .32, .18),
    'indigo': ((.061, .116, .448), .31, .10), 'sky': ((.028, .63, .897), .296, .10),
}


def solid(name):
    i = list(COATS).index(name)
    return (i % 8 + .5) / 8, (i // 8 + .5) / 4


def side_uv(cab, z, y):
    z0, z1, y0, y1 = SIDE_UV
    return ((z-z0)/(z1-z0), ((y-y0)/(y1-y0) + (0 if cab else 1))*.5)


def openings(cab):
    for z in DOORS:
        yield z-.65, z+.65, *DOOR, 'door'
    for z in BAYS:
        yield z-.923, z+.923, *WIN, 'bay'
    yield -9.395, -8.72, *WIN, 'end'
    if cab:
        yield *CREW, 'crew'
    else:
        yield 8.72, 9.395, *WIN, 'end'


def door_panes(art, centre):
    for s in (-1, 1):
        z = centre + s*.338
        if art:
            yield z-.187, z+.187, 1.933, 2.852, .083
        else:
            yield z-.207, z+.207, 1.716, 2.86, .086


def _section(canvas, z0, z1):
    # Work on one opening at a time. Keep the global texel centres so
    # the corners do not move a pixel between the two halves of the map.
    x0, x1 = np.searchsorted(canvas.U[0], [z0-.05, z1+.05])
    section = slice(x0, x1)
    cv = copy.copy(canvas)
    for field in ('U', 'V', 'rgb', 'rough', 'metal'):
        setattr(cv, field, getattr(canvas, field)[:, section])
    return cv, section


def _put(canvas, cv, section):
    for field in ('rgb', 'rough', 'metal'):
        getattr(canvas, field)[:, section] = getattr(cv, field)


def _exterior(cv, art, cab):
    z, y = cv.U, cv.V
    if not art:
        if cab:
            # r002: end of the pearl white cowling sweeps aft below the crew window.
            edge = 8.25 - .293 * np.clip((2.15-y)/1.22, 0, 1)**3
            cv.paint(cv.cover(edge-z), WHITE, .291, .105)
        return
    edge = 9.387 - (y-1.12)*.063
    cut = y - 3.065
    if cab:
        cut = np.maximum(cut, np.minimum(z-edge, y-1.12))
    cv.paint(cv.cover(-cut), BLUE, .259, .106)
    # Green band widens only at the accessible end.
    border = np.maximum(3.016-y, y-3.067-.166*np.clip((-z-7.964)*9, 0, 1))
    if cab:
        border = np.maximum(border, z-edge)
        border = np.minimum(border, np.maximum.reduce((edge-.063-z, z-edge, 1.12-y, y-3.06)))
    cv.paint(cv.cover(border), LIME, .285, .066)
    if not cab:
        # 82501 has different arrangements of discs at the two car ends.
        for s in (-1, 1):
            part, span = _section(cv, *sorted((7.87*s, 9.9*s)))
            u, v = part.U*s, part.V
            for a, b, r, c in [
                (8.50 if s > 0 else 8.29, 2.18, .15, (.02, .73, .48)),
                (8.22 if s > 0 else 8.47, 1.65 if s > 0 else 1.34, .236, (.00, .446, .781)),
                (9.45, 1.57 if s > 0 else 1.07, .597, (1., .786, .247)),
                (8.34 if s > 0 else 8.85, .89 if s > 0 else 1.923, .419 if s > 0 else .352, LIME),
            ]:
                part.paint(part.cover(np.hypot(u-a, v-b)-r), c, .302, .11)
            for i, c in enumerate((BLUE, (1., .77, .20), (.02, .77, .45), LIME)):
                u0 = 8.212 + (i % 2)*.219
                v0 = 2.69 - (i // 2)*.185
                part.paint(part.cover(np.hypot(u-u0, v-v0)-.087), c, .272, .036)
                mark = np.minimum(np.hypot(u-u0, v-v0-.038)-.014,
                                  np.maximum(abs(u-u0)-.017, abs(v-v0+.016)-.031))
                part.paint(part.cover(mark), WHITE, .36, 0.)
            _put(cv, part, span)


def _pattern(art, cab):
    cv = T30.Canvas(SIDE_UV, 4096, 544, metal=.685 if art else .48)
    cv.U, cv.V = cv.U.astype(np.float32), cv.V.astype(np.float32)
    cv.fill((.697, .718, .743) if art else (.829, .837, .848), .338)
    cv.rough += .012*np.sin(cv.V*229)*np.sin(cv.V*58+.7)
    _exterior(cv, art, cab)
    for a, b, lo, hi, kind in openings(cab):
        part, span = _section(cv, a, b)
        z, y, mid = part.U, part.V, (a+b)*.5
        if kind == 'door':
            edge = T30._rr(z, y, a, b, lo, hi, .074)
            part.paint(part.cover(edge), (.774, .790, .808) if art else (.82, .835, .853), .288, .742)
            for z0, z1, y0, y1, r in door_panes(art, mid):
                border = T30._rr(z, y, z0, z1, y0, y1, r)
                part.paint(part.cover(border-.008), INK, .49, .045)
                T30._window_glass(part, border+.007, z, y, GLASS)
                # Narrow warning strip on each pocket door.
                zc = (z0+z1)*.5 - np.sign(z0-mid)*.078
                yc = 2.226 if art else 2.277
                label = T30._rr(z, y, zc-.088, zc+.088, yc-.048, yc+.048, .007)
                part.paint(part.cover(label), (.89, .894, .862), .40, .045)
                part.paint(part.cover(np.maximum(label+.01, zc-z)), (.852, .213, .171), .38, .012)
                part.paint(part.cover(np.maximum(label+.019, abs(z-zc-.032)-.014)), WHITE, .32, .024)
            part.paint(part.cover(np.maximum(np.abs(z-mid)-.014, edge)), SASH, .49, .047)
        elif kind != 'crew':
            edge = T30._rr(z, y, a, b, lo, hi, .074)
            part.paint(part.cover(edge-.007), SASH, .40, .34)
            T30._window_glass(part, edge+.012, z, y, GLASS)
            if kind == 'bay':
                part.paint(part.cover(np.maximum(abs(z-mid)-.032, edge)), INK, .29, .34)
                part.paint(part.cover(np.maximum(abs(y-2.873)-.009, edge+.025)), (.263, .281, .3), .34, .51)
        _put(cv, part, span)
    return cv


def service_plates(face, boxes, art):
    """Small passenger-service plates at the free space. Draw in the
    same atlas, in reading order independently of the car orientation.
    The car numbers are positions on the full train, not the short set.
    """
    y, x = (np.mgrid[:80, :80].astype(np.float32)-39.5)/64

    def draw(index, name, paths, bg):
        d = np.full_like(x, 2.)
        for width, path in paths:
            for a, b in zip(path, path[1:]):
                dx, dy = b[0]-a[0], b[1]-a[1]
                u, v = x-a[0], y-a[1]
                t = np.clip((u*dx + v*dy)/max(1e-8, dx*dx+dy*dy), 0., 1.)
                d = np.minimum(d, np.hypot(u-t*dx, v-t*dy)-width)
        ink = np.clip(.5-d*64, 0., 1.)
        pad = 24+index*96
        area = np.s_[432:512, pad:pad+80]
        face.rgb[area] = np.array(bg) + (np.array(WHITE)-bg)*ink[..., None]
        face.metal[area] = .11
        face.rough[area] = .32
        boxes[name] = ((pad+8)/1024, 440/512, (pad+72)/1024, 504/512)

    def arc(a, b, r, start=0., end=360., ry=None):
        return [(a+r*np.cos(t), b+(ry or r)*np.sin(t)) for t in np.deg2rad(np.linspace(start, end, 24))]

    draw(0, 'wheelchair', [
        (.066, [(0., .322), (0., .325)]), (.028, [(.009, .19), (.056, -.094), (-.169, -.094), (-.29, -.284), (-.36, -.252)]),
        (.023, [(.025, .044), (-.141, .044)]), (.028, arc(.111, -.132, .23, 102, 412)),
    ], (.023, .32, .693))
    draw(1, 'stroller', [
        (.063, [(-.167, .303), (-.167, .304)]),
        (.035, [(-.141, .176), (-.201, -.069), (-.266, -.333)]),
        (.035, [(-.208, -.058), (-.124, -.129), (-.035, -.329)]),
        (.026, [(-.179, .135), (-.083, .041), (.004, .073)]),
        (.027, [(-.027, .079), (.071, -.161), (.268, -.161), (.33, .013), (.129, -.062), (.035, -.072)]),
        (.04, arc(.076, -.267, .033)), (.04, arc(.273, -.267, .033)),
    ], (.023, .32, .693))
    numbers = {
        '1': [[(-.125, .199), (.016, .30), (.016, -.30)]],
        '4': [[(.107, -.302), (.107, .30), (-.218, -.094), (.197, -.094)]],
        '5': [[(.167, .294), (-.141, .294), (-.16, .022), (-.034, .082), (.085, .062),
               (.171, -.019), (.16, -.195), (.067, -.29), (-.078, -.302), (-.174, -.22)]],
        '9': [arc(0., .115, .164, ry=.18), [(.163, .133), (.154, -.098), (.079, -.255),
                                            (-.018, -.307), (-.153, -.265)]],
        '10': [[(-.35, .199), (-.228, .30), (-.228, -.30)], arc(.164, 0., .167, ry=.309)],
    }
    for i, (number, paths) in enumerate(numbers.items()):
        draw(2+i, number, [(.043, path) for path in paths], (.024, .292, .652) if art else (.20, .221, .236))


def paint(m, src, directory):
    art, prefix = src.ART, src.P
    sides = [_pattern(art, cab) for cab in (True, False)]
    combined = sides[0]
    for field in ('rgb', 'rough', 'metal'):
        setattr(combined, field, np.concatenate([getattr(c, field) for c in sides], axis=0))
    combined.h *= 2
    img, mr = combined.image(prefix+'side', os.path.join(directory, 'side.png'))
    m.mats[prefix+'side'] = BD.textured_material(prefix+'side', img, mr)
    del combined, sides

    face = T30.Canvas((0., 1., 0., 1.), 1024, 512, metal=.16)
    face.fill(COATS['enamel'][0], .124)
    for i, (rgb, rough, metal) in enumerate(COATS.values()):
        j, k = i % 8, i // 8
        box = np.s_[k*128:k*128+128, j*128:j*128+128]
        face.rgb[box], face.rough[box], face.metal[box] = rgb, rough, metal
    boxes = {}
    if art:
        # Only our own supplied lettering, trimmed to the coverage in b00, b04.
        image = bpy.data.images.load(os.path.join(src.SIGNS, 'brand_front.png'))
        w, h = image.size
        pixels = np.array(image.pixels[:], dtype=np.float32).reshape(h, w, 4)
        bpy.data.images.remove(image)
        y, x = np.where(pixels[..., 3] > .28)
        rect = pixels[y.min():y.max()+1, x.min():x.max()+1]
        h, w = rect.shape[:2]
        u = np.rint(np.linspace(0, w-1, 960)).astype(int)
        v = np.rint(np.linspace(0, h-1, 96)).astype(int)
        rgb = rect[v[:, None], u[None, :]]
        bg = face.rgb[320:416, 32:992]
        bg[:] = bg*(1-rgb[:, :, 3:]) + rgb[:, :, :3]*rgb[:, :, 3:]
        boxes['brand'] = (.03125, .625, .96875, .8125)
    service_plates(face, boxes, art)
    img, mr = face.image(prefix+'face', os.path.join(directory, 'face.png'))
    m.mats[prefix+'face'] = BD.textured_material(prefix+'face', img, mr)
    pieces = [(k, bpy.data.images.load(os.path.join(src.SIGNS, k+'.png'))) for k in ('led_front', 'led_side')]
    img, layout = BD._atlas(prefix+'led', pieces, os.path.join(directory, 'led.png'))
    T30._emissive(m, prefix+'led', img)
    boxes.update(layout)
    with open(os.path.join(src.SIGNS, 'numbers.json')) as file:
        boxes['_numbers'] = json.load(file)
    return boxes
