"""Check the sightlines to the Yotsuya signals and Gyoen approach signs.

In models from frontend: python3 -I tools/city/yotsuya-verge-view.py DIR [...]
The 19 registered views are captured at dawn and night, on each backend.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import runpy

from PIL import Image

scripts = Path(__file__).parent
signal = runpy.run_path(str(scripts / 'signal-image.py'))
display = runpy.run_path(str(scripts / 'gyoen-display-view.py'))


def verify(folder, before):
    views = json.loads(Path('../docs/realism/views/yotsuya-verge.json').read_text())
    needed = {t + '-' + name for t in ('dawn', 'night') for name, *_ in views}
    for line in (folder / 'capture.log').read_text().splitlines():
        if not line.startswith(('dawn ', 'night ')):
            continue
        time, label, record = line.split(' ', 2)
        q = json.loads(record)
        name = time + '-' + label
        needed.remove(name)
        path = folder / (name + '.jpg')
        assert not q['errors'] and not q['streetErrors']
        assert q['hour'] == time and q['clock'] == 1798099792 and q['detail'] == 3
        assert q['sha256'] == sha256(path.read_bytes()).hexdigest()
        with Image.open(path) as image:
            assert image.size == (1280, 720)
            if label in ('light', 'focus', 'eight', 'walk'):
                walking = label == 'walk'
                if walking and not before:
                    # The drop at this end of the crossing also lowered
                    # the base of the walking light by 50 mm.
                    colour = list(signal['patches'](q, image, 507.4214, 35.8763, 1413.516,
                                                    138 * math.pi / 128, [(0, -.185), (0, .185)]))
                else:
                    colour = list(signal['lamps'](q, image, walking))
                active = int(walking)
                r, g, b = colour[active]
                hue = r - max(g, b) if walking else min(g, b) - r
                difference = max(r, g, b) - max(max(c) for j, c in enumerate(colour) if j != active)
                print(folder.name, name, 'lamps', round(hue, 1), round(difference, 1), colour)
                assert hue > 0 and difference > 40, name
            elif label in ('slope', 'approach', 'ramps', 'align'):
                values = display['verge'](q, image)
                print(folder.name, name, 'rim', [round(v, 1) for v in values])
                assert min(values) > 60, name
    assert not needed, sorted(needed)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--before', action='store_true')
    parser.add_argument('folders', nargs='+', type=Path)
    args = parser.parse_args()
    for folder in args.folders:
        verify(folder, args.before)
