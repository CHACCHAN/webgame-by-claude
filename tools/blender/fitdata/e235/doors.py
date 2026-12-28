"""Read the night door seals separately from the panes they surround.
The measured boxes are projected from the saved car and camera matrices.
Run with models' python3 -I, passing the local comparison root as argument.
"""
import json
import math
from pathlib import Path
import sys

import numpy as np
from PIL import Image


def seals(frame, image):
    world = np.array(frame['cars'][0]).reshape(4,4).T
    camera = np.array(frame['camera']).reshape(4,4).T
    transform = np.linalg.inv(camera) @ world
    focal = image.height/2/math.tan(math.radians(frame['fov']*.5))
    def pixels(centre, half):
        corners = np.array([(-1.440,y,centre+d,1) for y in (2.064,2.756) for d in (-half,half)])
        pts = corners @ transform.T
        assert max(pts[:,2]) < 0
        uv = (pts[:,:2] / -pts[:,2,None])*[focal,-focal] + np.array(image.size)/2
        lo,hi = np.floor(uv.min(axis=0)).astype(int),np.ceil(uv.max(axis=0)).astype(int)
        assert all(lo>=0) and all(hi<=image.size) and np.prod(hi-lo)>3000
        hist = image.crop((*lo,*hi)).convert('L').histogram()
        return sum(hist[90:])
    bars = [pixels(2.47+z,.051) for z in (-.65,0,.65)]
    glass = [pixels(2.47+z,.114) for z in (-.325,.325)]
    assert min(glass) > 2500, glass
    return bars, glass


if __name__ == '__main__':
    for folder in ('game-before','game-after','webgl2','ultra'):
        for line in ('yamanote','sobu','chuosobu'):
            base = Path(sys.argv[1])/folder/line
            shots = json.loads((base/'shots.json').read_text())
            frame = next(p for p in shots['photos'] if p['file']=='night-door.jpg')
            assert frame['lights']['glow'] == [1.5]*3
            with Image.open(base/frame['file']) as image:
                bars,glass = seals(frame,image)
                print(folder,line,'seals',bars,'lit glass',glass)
