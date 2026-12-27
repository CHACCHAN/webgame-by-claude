"""
The people in the shops: takes what `frontend/tools/city/room-people.ts` wrote (the town's own people, stood still, their faces and
which piece of cloth lies where on their picture) and

    python3 tools/blender/city/room_people.py <dir of room-people.ts> <dir of shop_models.py>/tex

paints a picture of 512 px a person (`surf_person<n>.png`; the folds and hollows of `cloth.webp`, dyed as `PeopleView.ts` does it). `rooms_people.py` says who
stands where.
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))


def paint(src, out):
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    with open(os.path.join(src, 'people.json')) as f:
        told = json.load(f)
    models = os.path.join(HERE, '../../../frontend/public/models/people')
    fold, ink = (Image.open(os.path.join(models, n + '.webp')) for n in ('cloth', 'dye'))
    if fold.size != ink.size or fold.size != tuple(told['atlas']):
        raise ValueError('Atlas mismatch. Run room-people.ts again with the current people.bin, cloth.webp and dye.webp.')
    side = told['side']
    for i, who in enumerate(told['people']):
        sheet = np.full((side, side, 3), .25, np.float32)
        for q in who['squares']:
            x, y, w, h = q['from']
            X, Y, U, V = q['to']
            box = (x, y, x + w, y + h)
            F, D = (np.asarray(im.resize((U, V), Image.LANCZOS, box=box).convert('RGB'), np.float32) / 255 for im in (fold, ink))
            a, b, c = (np.array(q[k], np.float32) / 255 for k in 'abc')
            a, b, c = a * a, b * b, c * c
            cloth, slot = q['cloth'], q['slot']
            hair, skin = cloth in (8, 10, 11), cloth == 7
            both = np.zeros(F.shape[:2]) if hair else np.clip((np.minimum(D[..., 0], D[..., 1]) - .55) / .35, 0, 1)
            both = both * both * (3 - 2 * both)
            head = skin and slot == 'head'
            k0, k1 = D[..., 0:1], D[..., 1:2] * (1 - both[..., None])
            col = (a * (1 - k0) + b * k0) * (1 - k1) + c * k1
            col = col * D[..., 2:3] * 2
            if head:
                t = np.clip((D[..., 2:3] - .22) / .25, 0, 1)
                t = t * t * (3 - 2 * t)
                iris = (np.array([.62, .36, .22]) * (1 - t) + np.array([.8, .76, .73]) * t) * D[..., 2:3]
                col = col * (1 - both[..., None]) + iris * both[..., None]
            col = col * np.minimum(F[..., 2:3] * 1.1, 1)
            sheet[Y:Y + V, X:X + U] = col[:, :]
            # (a pixel more on every side: what is read between two)
            for s, d in (((slice(Y, Y + 1), slice(X, X + U)), (slice(Y - 1, Y), slice(X, X + U))), ((slice(Y + V - 1, Y + V), slice(X, X + U)), (slice(Y + V, Y + V + 1), slice(X, X + U))),
                         ((slice(Y - 1, Y + V + 1), slice(X, X + 1)), (slice(Y - 1, Y + V + 1), slice(X - 1, X))), ((slice(Y - 1, Y + V + 1), slice(X + U - 1, X + U)), (slice(Y - 1, Y + V + 1), slice(X + U, X + U + 1)))):
                sheet[d] = sheet[s]
        sheet = sheet.clip(0, 1)
        s = np.where(sheet <= .0031308, sheet * 12.92, 1.055 * sheet ** (1 / 2.4) - .055)
        Image.fromarray(np.round(s * 255).astype(np.uint8)).save(os.path.join(out, 'surf_person%d.png' % i))
    print(len(told['people']), 'people painted')


if __name__ == '__main__':
    paint(*sys.argv[1:3])
