"""
Packs the shops' models (`shop_models.py`) and the painted pictures they share for the game (`frontend/src/game/city/rooms/files.ts`
reads them). Plain numpy, no Blender:

    python3 tools/blender/city/shop_pack.py <dir of shop_models.py> frontend/public/city/shops
    python3 tools/blender/city/shop_pack.py <dir of shop_models.py> <scratch output> [name …]

`rooms.bin.gz`: one line of JSON (each room's name, size, first face and how many; what the layers of `surfaces.webp`, `surfaces-2.webp` and,
after them, `people.webp` are), then the faces of all rooms, column by column, a byte of all faces after the other (`rooms/unpack.ts`
puts them together again; `change` = as the change from the corner before it, the first from the first of the face before):
  24  corners 0 … 3: x to the right, y into the room, z up as (m + 2) · 8192 (x: + 4), low and high byte of the change
  16  their places in the picture: u, v from its foot as 65535ths of the picture, of a surface as 65535ths of `REPEAT` tiles, likewise
  8   the light there: that under the ceiling's lamps at the four corners, then that of what else shines: how strong (`BRIGHT`), the change
  16  its red, then its blue against that (`RED`, `BLUE`), the change
  4   how much of a white sky before the window each corner sees, 31sts, the change
  4   its colour (root of the light sent back, 8 bits each), what its picture is (`GOODS`, `PRINTS`, a surface's layer or `PLAIN`)
  4   the way it faces (an octahedron, 8 bits each), its finish (`FINISH`; + 16: one of the room's walls, + 32: its floor; the game paints them), its group (0: always there) + 128 where it shines by itself
A room's faces lie in `THIRDS`: first those one sees most of. Far off the game draws the first of them only. After them, in the same way, the
faces of the two sets of things that may stand at a shop's window (`rooms_fronts.py`; `sets`: where they begin, how many they are), their five
pieces as groups `FRONT` … in both.
"""
import gzip
import json
import os
import sys

import numpy as np

import rooms_people

THIRDS = 3
FRONT, PIECES = 8, 5     # (`rooms_fronts.GROUP`, `PIECES`)
BRIGHT, RED, BLUE = (14, 215), (4.8, 80), (13.9, 110)      # log2(y) · 14 + 215; root of (red / 4.8 y) · 80, of (blue / 13.9 y) · 110
GOODS, PRINTS, PLAIN = 255, 254, 253
REPEAT = 32
FINISH = ['matte', 'satin', 'semi', 'gloss', 'polish', 'steel', 'chrome', 'cloth', 'leaf', 'skin', 'mirror', 'lamp']
BARE = {'cloth': 'weave'}
SIDE = 512
PAGE = 2048 ** 2 // SIDE ** 2
PRINT = 1.3              # (`interiors.PRINT`)


def light(c):
    """how strong, how red, how blue, a byte each (0: none)"""
    y = np.maximum(c, 0) @ np.array([.2126, .7152, .0722])
    k = np.round(np.log2(np.maximum(y, 1e-9)) * BRIGHT[0] + BRIGHT[1]).clip(0, 255).astype(np.int64)
    y = np.maximum(y, 1e-9)
    return [k] + [np.where(k > 0, np.round(np.sqrt(np.maximum(c[..., i], 0) / y / top) * most), most // 2 - 1).clip(0, 255).astype(np.int64) for i, (top, most) in ((0, RED), (2, BLUE))]


def change(a, corners=4):
    """(faces, corners, …): each corner from the one before it, a face's first from the first of the face before"""
    d = a.copy()
    d[:, 1:] -= a[:, :-1]
    for k in range(0, a.shape[1], corners):
        d[1:, k] = a[1:, k] - a[:-1, k]
        d[0, k] = a[0, k]
    return d


def lin(h):
    v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return np.array([x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v])


def shines(slot):
    """what a lamp's material sends out (cd/m2), whether it is a print with light behind it (`room_kit.material`)"""
    head, *rest = slot.split(':')
    if head in ('glow', 'led'):
        c = lin(rest[0])
        return c / (c @ (.2126, .7152, .0722)) * float(rest[1]), False
    return kelvin(int(rest[0])) * float(rest[1]), head in ('lit', 'screen')


def white(t):
    if t <= 4000:
        x = -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.179910
    else:
        x = -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.240390
    if t <= 2222:
        y = -1.1063814 * x ** 3 - 1.34811020 * x ** 2 + 2.18555832 * x - 0.20219683
    elif t <= 4000:
        y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
    else:
        y = 3.0817580 * x ** 3 - 5.87338670 * x ** 2 + 3.75112997 * x - 0.37001483
    return np.array([x / y, 1.0, (1 - x - y) / y])


def kelvin(t):
    """as `room_kit.kelvin` has it (that file needs Blender)"""
    brad = np.array([[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]])
    d65 = np.array([0.95047, 1.0, 1.08883])
    adapt = np.linalg.inv(brad) @ np.diag((brad @ d65) / (brad @ white(4500))) @ brad
    m = np.array([[3.2404542, -1.5371385, -0.4985314], [-0.9692660, 1.8760108, 0.0415560], [0.0556434, -0.2040259, 1.0572252]])
    c = np.clip(m @ adapt @ white(t), 0.0, None)
    return c / (c @ np.array([0.2126, 0.7152, 0.0722]))


def packed(m, tex, overhead=2.02):
    """a room's faces: places (n, 4, 3), in the picture (n, 4, 2), light 3 x (n, 8), sky (n, 4), the rest (n, 8), whole numbers all of them"""
    P, N, UV, C, S, slots = m['P'], m['N'], m['UV'], m['C'], m['S'], [str(s) for s in m['slots']]
    n = len(P)
    over, rest, sky, G = m['over'].copy(), m['rest'].copy(), m['sky'].max(axis=2), m['G'] if 'G' in m else np.zeros(n, np.int64)
    k = float(m['exposure'])                                # the exposure x UNIT: from cd/m2 to the picture's light
    layers = list(tex['surfaces'])
    q = np.round((P + np.array([4, 2, 2])) * 4096).clip(0, 32767).astype(np.int64) * 2
    layer, finish, glows, tint = np.full(n, PLAIN), np.zeros(n, int), np.zeros(n, bool), C[:, :3].copy()
    uv = UV.copy()
    for s, name in enumerate(slots):
        at = np.nonzero(S == s)[0]
        if not len(at):
            continue
        head = name.split(':')[0]
        if head in ('lamp', 'glow', 'led', 'lit', 'screen'):
            e, print_ = shines(name)
            # (held back as `interiors.picture` does it: one can still read a lit sign in a dim room)
            e = e * k
            e = e * min(1, 5 / float(e @ (.2126, .7152, .0722)), *((PRINT / (float(name.split(':')[2]) * k),) if print_ else ()))
            up = (P[at][..., 2].mean(axis=1) > overhead)[:, None, None]
            over[at], rest[at] = np.where(up, e, 0), np.where(up, 0, e)
            sky[at] = 0
            glows[at], finish[at], tint[at] = True, FINISH.index('lamp'), 1
            layer[at] = PRINTS if print_ else PLAIN
            surface = None
        elif head in ('paperlight', 'frost', 'sheer', 'mirror'):
            finish[at] = FINISH.index('mirror' if head == 'mirror' else 'matte')
            if head == 'mirror':
                tint[at] = (.86, .89, .88)
            surface = None
        else:
            surface, _, end = name.rpartition('/')
            surface = surface.split('@')[0]
            finish[at] = FINISH.index(end)
            if surface in ('goods', 'prints'):
                layer[at] = GOODS if surface == 'goods' else PRINTS
                surface = None
            else:
                surface = surface or BARE.get(end, 'grunge')
        if surface:
            su, sv, _ = tex['surfaces'][surface]
            layer[at] = layers.index(surface)
            u = uv[at] / (su, sv)
            u -= np.floor(u.min(axis=1, keepdims=True))
            uv[at] = u / REPEAT
    w, h, d = (float(v) for v in m['size'])
    x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]
    plain = ~glows & (layer < PRINTS) & (finish != FINISH.index('mirror'))
    finish = finish + np.where(plain & ((x > w / 2 - 1e-3).all(axis=1) | (y > d - 1e-3).all(axis=1)), 16, 0) + np.where(plain & (z < .0065).all(axis=1), 32, 0)
    f = N.mean(axis=1)
    f /= np.maximum(np.linalg.norm(f, axis=1), 1e-9)[:, None]
    e = f[:, :2] / np.maximum(np.abs(f).sum(axis=1), 1e-9)[:, None]
    e = np.where(f[:, 2:] < 0, (1 - np.abs(e[:, ::-1])) * np.where(e >= 0, 1, -1), e)
    e = np.round((e * .5 + .5) * 255).clip(0, 255)
    look = np.concatenate([np.round(np.sqrt(tint.clip(0, 1)) * 255), layer[:, None], e, finish[:, None], (np.where(G < FRONT, G, FRONT + (G - FRONT) % PIECES) + 128 * glows)[:, None]], axis=1)
    return [q, np.round(uv * 65535).clip(0, 65535).astype(np.int64), *light(np.concatenate([over, rest], axis=1)), np.round(sky * 31).clip(0, 31).astype(np.int64), look.astype(np.int64)]


def columns(parts):
    """the bytes as the file has them"""
    q, uv, *lit, sky, look = [np.concatenate(p) for p in zip(*parts)]
    two = lambda a: (lambda d: np.stack([d & 255, d >> 8], axis=1).reshape(len(d), -1))((change(a).reshape(len(a), -1)) & 65535)
    # (low and high bytes of one number lie one after the other: like beside like)
    wide = lambda a: two(a).reshape(len(a), 2, -1).transpose(0, 2, 1).reshape(len(a), -1)
    return np.concatenate([wide(q), wide(uv), *(change(a) for a in lit), change(sky), look], axis=1) & 255


def surfaces(tex, src, out):
    """every surface divided by its own mean, half as bright (so that a spot can be twice as light as the mean), one under the other; the people's in a file of their own"""
    from PIL import Image
    names = [n for n in tex['surfaces'] if not n.startswith('person')]
    people = [n for n in tex['surfaces'] if n.startswith('person')]
    # Same indices as before, in SURFACE_SHEETS order (files.ts). One 512 px square per array layer.
    if list(tex['surfaces']) != names + people or not PAGE < len(names) <= 2 * PAGE or not 0 < len(people) <= PAGE:
        raise ValueError('expected two pages of surfaces followed by one page of clothing')
    for file, layers in [('surfaces', names[:PAGE]), ('surfaces-2', names[PAGE:]), ('people', people)]:
        Image.fromarray(sheet_of(tex, src, layers)).save(os.path.join(out, file + '.webp'), quality=86, method=6)
    for name, q in (('goods', 88), ('prints', 91)):
        paint = Image.open(os.path.join(src, name + '.png')).convert('RGB')
        # Print coordinates are fractions of the sheet. Keep the oversampled type until this last reduction.
        if name == 'prints':
            paint.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
        paint.save(os.path.join(out, name + '.webp'), quality=q, method=6)


def sheet_of(tex, src, names):
    from PIL import Image
    sheet = np.zeros((SIDE * len(names), SIDE, 3), np.uint8)
    for i, name in enumerate(names):
        mean = tex['surfaces'][name][2]
        a = np.asarray(Image.open(os.path.join(src, 'surf_%s.png' % name)).convert('RGB')).astype(np.float32) / 255
        a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
        n = a.shape[0] // SIDE
        a = a.reshape(SIDE, n, SIDE, n, 3).mean(axis=(1, 3)) / np.array(mean) * .5
        a = a.clip(0, 1)
        sheet[i * SIDE:(i + 1) * SIDE] = np.round(np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055) * 255)
    return sheet


def main():
    src, out, *names = sys.argv[1:]
    with open(os.path.join(src, 'tex', 'tex.json')) as f:
        tex = json.load(f)
    for i in range(99):                                     # (the people's clothes)
        if os.path.exists(os.path.join(src, 'tex', 'surf_person%d.png' % i)):
            tex['surfaces']['person%d' % i] = (1, 1, (1, 1, 1))
    os.makedirs(out, exist_ok=True)
    rooms, parts, first = [], [], 0
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../frontend/src/game/city/rooms.json')) as f:
        told = json.load(f)
        order = [r['name'] for kind in ('shop', 'hall') for r in told if r['kind'] == kind]
    target = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../frontend/public/city/shops')
    chosen = names or [n for n in order if os.path.isfile(os.path.join(src, 'models', n + '.npz'))]
    if os.path.realpath(out) == os.path.realpath(target) and sorted(chosen) != sorted(order):
        raise SystemExit('the game needs all shops and halls; use a scratch directory for a partial bake')
    for name in chosen:
        m = np.load(os.path.join(src, 'models', name + '.npz'))
        faces = packed(m, tex)
        group = m['G'] if 'G' in m else np.zeros(len(faces[0]), np.int64)
        part, counts, places = np.where(group < FRONT, 0, 1 + (group - FRONT) // PIECES), [], []
        for q in range(3):
            at = np.nonzero(part == q)[0]
            n, place = len(at), np.empty(len(at), np.int64)
            place[np.argsort(-m['seen'][at], kind='stable')] = np.arange(n)
            # (within a third as they were built: a box's sides lie side by side then, and pack to half)
            counts.append(n), places.append(at[np.argsort(place * THIRDS // max(n, 1), kind='stable')])
        faces = [a[np.concatenate(places)] for a in faces]
        starts = first + np.cumsum([0] + counts)
        rooms.append({'name': name, 'cell': order.index(name), 'size': [round(float(v), 3) for v in m['size']], 'first': first, 'count': counts[0], 'who': rooms_people.chances(name) if 'G' in m else [],
                      'sets': [[int(starts[q]), counts[q]] for q in (1, 2) if counts[q]]})
        parts.append(faces), print('%-10s %6d faces, at its window %d or %d' % (name, *counts))
        first += sum(counts)
    head = json.dumps({'rooms': rooms, 'surfaces': list(tex['surfaces'])}, separators=(',', ':')).encode()
    head += b'\n'
    data = head + columns(parts).T.astype(np.uint8).tobytes()
    # A new outfit can change the clothing even when the room paint and tex.json are unchanged.
    surfaces(tex, os.path.join(src, 'tex'), out)
    with open(os.path.join(out, 'rooms.bin.gz'), 'wb') as f:
        f.write(gzip.compress(data, 9, mtime=0))
    print(len(data) >> 10, 'kB,', os.path.getsize(os.path.join(out, 'rooms.bin.gz')) >> 10, 'packed')


if __name__ == '__main__':
    main()
