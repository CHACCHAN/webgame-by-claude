"""Read the night door seals separately from the panes they surround.
The measured boxes are projected from the saved car and camera matrices.
Run with models' python3 -I, passing the local comparison root as argument.
"""
import json
import math
from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image


def beyond_seal(frame, image):
    # The rounded metal opening has two segments per corner. Test
    # pixels within 25 cm of each pane centre over the full glass height,
    # leaving one pixel for AA and image compression.
    world = np.array(frame['cars'][0]).reshape(4,4).T
    camera = np.array(frame['camera']).reshape(4,4).T
    lens = np.array(frame['projection']).reshape(4,4).T
    mapping = lens @ np.linalg.inv(camera) @ world
    w,h = image.size
    light = (np.asarray(image.convert('L'))>=90).astype(np.uint8)
    def pixel(z,y):
        p = mapping @ [-1.44,y,z,1.]
        return p[:2]/p[3]*[w/2,-h/2]+[w/2,h/2]
    counts = []
    for z in (2.47-.325,2.47+.325):
        pts = []
        for s,t,first in ((1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)):
            for a in np.deg2rad([first,first+45,first+90]):
                pts.append(pixel(z+s*.155+.040*np.cos(a),2.395+t*.415+.040*np.sin(a)))
        box = np.array([pixel(z+d,y) for d in (-.25,.25) for y in (1.89,2.90)])
        x0,y0 = np.floor(box.min(axis=0)).astype(int)
        x1,y1 = np.ceil(box.max(axis=0)).astype(int)
        assert 0<x0<x1<w and 0<y0<y1<h
        bright = light[y0:y1,x0:x1]
        outline = np.round(np.array(pts)-[x0,y0]).astype(np.int32)
        mask = cv2.fillConvexPoly(np.zeros_like(bright),outline,1)
        mask = cv2.dilate(mask,np.ones((3,3),np.uint8))
        counts.append(int(bright[mask==0].sum()))
    return counts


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
