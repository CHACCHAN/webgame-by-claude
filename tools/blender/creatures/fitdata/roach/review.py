"""Sheets for the owner. The only tracked image contains our own renders.
The three-column comparison and the small contact proofs always stay in the review folder.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[5]
R = ROOT / '.devcontainer/data/review'
V = ROOT / 'docs/visuals/roach'
BG = (25, 19, 16)
TEXT = (241, 242, 243)
GOLD = (111, 185, 253)
cv2.setNumThreads(1)


def load(path):
    img = cv2.imread(str(path))
    if img is None:
        raise FileNotFoundError(path)
    return img


def label(dst, pos, text, size=.63, colour=TEXT):
    cv2.putText(dst, text, pos, cv2.FONT_HERSHEY_SIMPLEX, size, colour, 1, cv2.LINE_AA)


def fit(dst, left, top, img, width, height):
    h, w = img.shape[:2]
    scale = min(width / w, height / h)
    tw, th = round(w * scale), round(h * scale)
    x, y = left + (width - tw) // 2, top + (height - th) // 2
    dst[y:y+th, x:x+tw] = cv2.resize(img, (tw, th), interpolation=cv2.INTER_AREA if scale <= 1 else cv2.INTER_CUBIC)


def save(path, img, quality):
    path.parent.mkdir(parents=True, exist_ok=True)
    assert cv2.imwrite(str(path), img, [cv2.IMWRITE_JPEG_QUALITY, quality])
    print(path.name, img.shape[1], img.shape[0], path.stat().st_size)


def proofs(before, after):
    views = ['top', 'plan', 'head', 'face', 'leg', 'shield', 'cover', 'knee', 'feet', 'lateral',
             'chase', 'side', 'front34', 'below', 'anterior', 'oblique']
    for i in range(0, len(views), 4):
        names = views[i:i+4]
        img = np.full((230 * len(names), 820, 3), BG, np.uint8)
        for row, name in enumerate(names):
            for col, folder in enumerate((before, after)):
                src = R / folder / (name + '.png')
                if src.exists():
                    fit(img, col * 410, row * 230, load(src), 406, 227)
                label(img, (col * 410 + 8, row * 230 + 20), folder + ' / ' + name, .48)
        save(R / ('proof-' + str(i // 4) + '.jpg'), img, 95)


def specimen(name):
    def ref(k):
        return load(R / ('ref-' + k + '.jpg'))
    if name == 'plan':
        return np.rot90(ref('whole')[143:1413, 185:992])
    if name == 'shield':
        return ref('shell')[89:456, 117:685]
    if name == 'cover':
        return ref('shell')[507:1100, 84:680]
    if name in ('leg', 'oblique'):
        return ref('closeleg' if name == 'leg' else 'profile')
    if name == 'face':
        return ref('face')
    if name in ('head', 'anterior'):
        return ref('closehead' if name == 'anterior' else 'scapes')
    return ref('whole')


def own(folder, name):
    im = load(R / folder / (name + '.png'))
    assert im.shape[:2] == (720, 1280)
    if name == 'top':
        return im[191:599, 376:904]
    return np.rot90(im[:, 411:869]) if name == 'plan' else im


def sheet(before, after, references=False):
    rows = [
        ('plan', 'Dorsal outline and overlap', 'dorsal'),
        ('shield', 'Pronotal shield and rear lip', 'dorsal'),
        ('head', 'Compound eyes and scapes', 'anterior'),
        ('leg', 'Hind tibia, spurs and articulated foot', 'oblique'),
        ('cover', 'Longitudinal veins and crossveins', 'dorsal'),
    ]
    if references:
        rows.insert(0, ('top', 'Whole animal', 'dorsal'))
        rows.insert(4, ('anterior', 'Frontal view of the head', 'anterior'))
        rows.insert(5, ('face', 'Eye lobes, sockets and flagellomeres', 'USGS'))
        rows.insert(7, ('oblique', 'Hind leg in profile', 'oblique'))
        headings = ['BEFORE    /    3efc3496', 'AFTER    /    MODEL', 'PHOTO    /    LOCAL REVIEW ONLY']
    else:
        rows.extend([('webgpu/head', 'Foreleg clearance and eye lamps     /     WebGPU', ''),
                     ('webgpu/back', 'On the road     /     WebGPU', ''),
                     ('webgl2/road', 'Chase camera     /     WebGL 2', '')])
        headings = ['BEFORE    /    3efc3496', 'AFTER    /    MODEL']
    w, h = 1280, 720
    width = (w + 16) * len(headings) + 16
    height = 105 + len(rows) * (h + 52) + 54
    img = np.full((height, width, 3), BG, np.uint8)
    label(img, (18, 42), 'PERIPLANETA AMERICANA     /     38 mm     /     TOUGE NOCTURNE', .94, GOLD)
    for col, title in enumerate(headings):
        x = 16 + (w + 16) * col
        label(img, (x, 86), title, .65)
        cv2.line(img, (x, 100), (x + w - 1, 100), GOLD, 2)
    for row, (name, title, source) in enumerate(rows):
        y = 105 + row * (h + 52)
        label(img, (16, y + 33), f'{row+1:02d}   /   {title}', .78)
        for col, folder in enumerate((before, after)):
            fit(img, 16 + (w + 16) * col, y + 45, own(folder, name), w, h)
        if references:
            x = 16 + (w + 16) * 2
            credit = ('Sam Droege   /   USGS Bee Inventory and Monitoring Lab   /   CC BY 2.0'
                      if source == 'USGS' else 'Alex Wild   /   Insects Unlocked   /   CC0   /   ' + source)
            label(img, (x, y + 32), credit)
            fit(img, x, y + 45, specimen(name), w, h)
    if references:
        line = 'Reference crops and in-plane rotations   /   projection, specimen pose and lighting differ   /   sources in fitdata/roach/ref/list.json'
        save_as = R / 'roach-reference.jpg'
    else:
        line = 'Matched cameras   /   Cycles PBR Neutral   /   Game captures at Kirifuri, dawn, high   /   1280 x 720'
        save_as = V / '01-legs-shell.jpg'
    label(img, (16, height-17), line, .64, GOLD)
    save(save_as, img, 95 if references else 91)
    save(R / ('reference-small.jpg' if references else 'model-small.jpg'),
         cv2.resize(img, (width//3, height//3), interpolation=cv2.INTER_AREA), 96)


def ledger(before, after):
    """Compare by eye with the owner's three links, locally. No photo pixels leave this folder."""
    rows = [
        ('side', 'Jinaa ibraheem', '142644274', 'All rights reserved'),
        ('front', 'NABU | naturgucker geG', '12537361983', 'All rights reserved'),
        ('top', 'Len Worthington', '24516346287', 'CC BY-SA 2.0'),
    ]
    w, h = 1280, 720
    img = np.full((2450, 3904, 3), BG, np.uint8)
    label(img, (16, 40), 'PERIPLANETA AMERICANA     /     PHOTO LOG     /     PRIVATE REVIEW ONLY', .96, GOLD)
    for c, title in enumerate(('BEFORE / 3efc3496', 'AFTER / MODEL', 'PHOTO / docs/realism/reference-photos.md')):
        label(img, (16 + (w + 16) * c, 82), title)
    for j, (name, author, photo_id, rights) in enumerate(rows):
        y = 117 + (h + 55) * j
        label(img, (16, y), 'roach-' + name, .78)
        label(img, (2608, y), f'{author}   /   Flickr {photo_id}   /   {rights}', .67)
        for c, folder in enumerate((before, after)):
            fit(img, 16 + (w + 16) * c, y + 15, own(folder, 'ledger_' + name), w, h)
        fit(img, 2608, y + 15, load(R / 'ref' / ('roach-' + name + '.jpg')), w, h)
    label(img, (16, 2432), 'Direction estimated by eye   /   poses, lighting and specimen differ   /   no photographic textures', .65, GOLD)
    save(R / 'roach-ledger.jpg', img, 94)
    save(R / 'ledger-small.jpg', cv2.resize(img, (1301, 817), interpolation=cv2.INTER_AREA), 96)


def game_check(before, after):
    for backend in ('webgpu', 'webgl2'):
        a, b = [R / folder / backend for folder in (before, after)]
        def poses(d):
            p = json.loads((d / 'poses.json').read_text())
            assert p['renderer']['name'] == backend and p['errors'] == []
            for state in p['states'].values():
                assert state['model'] and state['boneCount'] == 61
                # Both versions missing the foot would also give a zero delta.
                assert np.linalg.norm(state['foot']) > .01
            return p['states']
        old, new = poses(a), poses(b)
        for name in ('road', 'back', 'leg', 'head', 'wings'):
            delta = max(float(np.max(np.abs(np.array(new[name][k]) - old[name][k])))
                        for k in ('s', 'fov', 'from', 'rotation', 'root'))
            A, B = load(a / (name + '.png')), load(b / (name + '.png'))
            diff = (cv2.absdiff(A, B).max(axis=2) > 12).mean()
            feet = np.linalg.norm(np.array(new[name]['foot']) - old[name]['foot'])
            print(backend, name, 'camera delta', delta, 'foot delta', feet, 'changed share', round(diff, 4))
            assert delta < .0001 and feet < .008 and diff > .0003
        img = np.full((5 * 256, 920, 3), BG, np.uint8)
        for row, name in enumerate(('road', 'back', 'leg', 'head', 'wings')):
            for col, folder in enumerate((a, b)):
                fit(img, 460 * col, 256 * row, load(folder / (name + '.png')), 456, 254)
        save(R / (backend + '-pairs.jpg'), img, 96)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--before', default='before')
    parser.add_argument('--after', default='after')
    parser.add_argument('--references', action='store_true')
    parser.add_argument('--pair', action='store_true')
    parser.add_argument('--ledger', action='store_true')
    args = parser.parse_args()
    proofs(args.before, args.after)
    if args.references:
        sheet(args.before, args.after, references=True)
    if args.ledger:
        ledger(args.before, args.after)
    if args.pair:
        game_check(args.before, args.after)
        sheet(args.before, args.after)
