"""Visual check after changing the tessellation. Compare the same camera,
lights and number of samples on both meshes. A render is noisy. These are
indicators of where to look, not geometric error bounds.
"""
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageOps

a, b, out = map(Path, sys.argv[1:])
names = sorted(p.stem for p in a.glob('*.png'))
assert names and names == sorted(p.stem for p in b.glob('*.png'))
w, h = 576, 324
canvas = Image.new('RGB', (3*w, len(names)*(h+24)), '#181821')
draw = ImageDraw.Draw(canvas)
for i, name in enumerate(names):
    images = [Image.open(folder/(name+'.png')).convert('RGB') for folder in (a, b)]
    diff = np.abs(np.asarray(images[0], dtype=np.int16)-np.asarray(images[1], dtype=np.int16))
    peak = diff.max(axis=2)
    frac = (peak > 48).mean()*100
    label = f'{name}     mean abs {diff.mean():.2f} /255     max channel >48: {frac:.2f}%     difference x4'
    print(label)
    draw.text((8, i*(h+24)+4), label, fill='white')
    heat = Image.fromarray(np.minimum(255, diff*4).astype(np.uint8))
    for j, pic in enumerate([*images, heat]):
        thumb = ImageOps.contain(pic, (w, h), method=Image.Resampling.LANCZOS)
        canvas.paste(thumb, (w*j+(w-thumb.width)//2, i*(h+24)+24+(h-thumb.height)//2))
canvas.save(out, quality=93)
