"""
Packs the shops' models (`shop_models.py`) and the painted pictures they share for the game (`frontend/src/game/city/rooms/files.ts`
reads them). Plain numpy, no Blender:

    python3 tools/blender/city/shop_pack.py <dir of shop_models.py> frontend/public/city/shops [name …]

`rooms.bin.gz`: one line of JSON (each room's name, size, first face and how many; what the layers of `surfaces.webp` and,
after them, `people.webp` are), then the faces of all rooms, `WORDS` 32-bit words each:
  0–5    corners 0 … 3: x to the right, y into the room, z up as (m + 2) · 8192 (x: + 4), 16 bits each
  6–9    their places in the picture: u, v from its foot as 65535ths of the picture, of a surface as 65535ths of `REPEAT` tiles
  10–13  the light under the ceiling's lamps there, 14–17 that of what else shines: three mantissas and an exponent (`rgbe`)
  18     how much of a white sky before the window each corner sees, 255ths
  19     its colour (root of the light sent back, 8 bits each), what its picture is (`GOODS`, `PRINTS`, a surface's layer or `PLAIN`)
  20     the way it faces (an octahedron, 8 bits each), its finish (`FINISH`), its group (0: always there) + 128 where it shines by itself
"""
import gzip
import json
import os
import sys

import numpy as np

import rooms_people

WORDS = 21
GOODS, PRINTS, PLAIN = 255, 254, 253
REPEAT = 32
FINISH = ['matte', 'satin', 'semi', 'gloss', 'polish', 'steel', 'chrome', 'cloth', 'leaf', 'skin', 'mirror', 'lamp']
BARE = {'cloth': 'weave'}
SIDE = 512
PRINT = 1.3              # (`interiors.PRINT`)


def rgbe(c):
    c = np.maximum(c, 0)
    top = c.max(axis=-1)
    e = np.ceil(np.log2(np.maximum(top, 1e-9)) + 1e-6).clip(-100, 100)
    m = np.round(c / 2.0 ** e[..., None] * 255).clip(0, 255).astype(np.uint32)
    return m[..., 0] | m[..., 1] << 8 | m[..., 2] << 16 | (e + 128).astype(np.uint32) << 24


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
    P, N, UV, C, S, slots = m['P'], m['N'], m['UV'], m['C'], m['S'], [str(s) for s in m['slots']]
    n = len(P)
    over, rest, sky, G = m['over'].copy(), m['rest'].copy(), m['sky'].max(axis=2), m['G'] if 'G' in m else np.zeros(n, np.int64)
    k = float(m['exposure'])                                # the exposure x UNIT: from cd/m2 to the picture's light
    layers = list(tex['surfaces'])
    out = np.zeros((n, WORDS), np.uint32)
    q = np.round((P + np.array([4, 2, 2])) * 8192).clip(0, 65535).astype(np.uint32).reshape(n, 12)
    for i in range(6):
        out[:, i] = q[:, 2 * i] | q[:, 2 * i + 1] << 16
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
    w = np.round(uv * 65535).clip(0, 65535).astype(np.uint32)
    out[:, 6:10] = w[..., 0] | w[..., 1] << 16
    out[:, 10:14], out[:, 14:18] = rgbe(over), rgbe(rest)
    b = np.round(sky * 255).clip(0, 255).astype(np.uint32)
    out[:, 18] = b[:, 0] | b[:, 1] << 8 | b[:, 2] << 16 | b[:, 3] << 24
    t = np.round(np.sqrt(tint.clip(0, 1)) * 255).astype(np.uint32)
    out[:, 19] = t[:, 0] | t[:, 1] << 8 | t[:, 2] << 16 | layer.astype(np.uint32) << 24
    f = N.mean(axis=1)
    f /= np.maximum(np.linalg.norm(f, axis=1), 1e-9)[:, None]
    e = f[:, :2] / np.abs(f).sum(axis=1)[:, None]
    e = np.where(f[:, 2:] < 0, (1 - np.abs(e[:, ::-1])) * np.where(e >= 0, 1, -1), e)
    e = np.round((e * .5 + .5) * 255).clip(0, 255).astype(np.uint32)
    out[:, 20] = e[:, 0] | e[:, 1] << 8 | finish.astype(np.uint32) << 16 | (G + 128 * glows).astype(np.uint32) << 24
    return out


def surfaces(tex, src, out):
    """every surface divided by its own mean, half as bright (so that a spot can be twice as light as the mean), one under the other; the people's in a file of their own"""
    from PIL import Image
    for file, names in (('surfaces', [n for n in tex['surfaces'] if not n.startswith('person')]), ('people', [n for n in tex['surfaces'] if n.startswith('person')])):
        Image.fromarray(sheet_of(tex, src, names)).save(os.path.join(out, file + '.webp'), quality=86, method=6)
    for name, q in (('goods', 88), ('prints', 86)):
        Image.open(os.path.join(src, name + '.png')).convert('RGB').save(os.path.join(out, name + '.webp'), quality=q, method=6)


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
    for name in names or [n for n in order if os.path.exists(os.path.join(src, 'models', n + '.npz'))]:
        m = np.load(os.path.join(src, 'models', name + '.npz'))
        faces = packed(m, tex)
        # (those most often seen first: where the faces have to end somewhere, they end with the least)
        faces = faces[np.argsort(-m['seen'], kind='stable')]
        rooms.append({'name': name, 'cell': order.index(name), 'size': [round(float(v), 3) for v in m['size']], 'first': first, 'count': len(faces), 'who': rooms_people.chances(name) if 'G' in m else []})
        parts.append(faces), print('%-10s %6d faces' % (name, len(faces)))
        first += len(faces)
    head = json.dumps({'rooms': rooms, 'surfaces': list(tex['surfaces'])}, separators=(',', ':')).encode()
    head += b' ' * (-(len(head) + 1) % 4) + b'\n'
    # (word by word, not face by face: like lies beside like, and it packs to little more than half)
    data = head + np.concatenate(parts).T.astype('<u4').tobytes()
    with open(os.path.join(out, 'rooms.bin.gz'), 'wb') as f:
        f.write(gzip.compress(data, 9, mtime=0))
    if not os.path.exists(os.path.join(out, 'people.webp')) or os.path.getmtime(os.path.join(out, 'people.webp')) < os.path.getmtime(os.path.join(src, 'tex', 'tex.json')):
        surfaces(tex, os.path.join(src, 'tex'), out)
    print(len(data) >> 10, 'kB,', os.path.getsize(os.path.join(out, 'rooms.bin.gz')) >> 10, 'packed')


if __name__ == '__main__':
    main()
