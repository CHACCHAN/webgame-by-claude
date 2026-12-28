"""Measure night saloon light on the E233 first passenger doorway.
Projection uses the actual image, car transform and verified lens. For
diagnosis pass the local work folder followed by the captures to read.
"""
from pathlib import Path
import json
import sys

import cv2
import numpy as np
from PIL import Image

cv2.setNumThreads(1)


def inspect(frame, image, before):
    w,h = image.size
    world = np.array(frame['cars'][0]).reshape(4,4).T
    camera = np.array(frame['camera']).reshape(4,4).T
    transform = np.linalg.inv(camera) @ world
    lens = np.array(frame['projection']).reshape(4,4).T
    x = -1.447 if before else -1.453
    door = 6.96 if before else 6.09

    def patch(centre,half,low,high):
        pts = np.array([(x,y,door+centre+z,1.) for y in (low,high) for z in (-half,half)])
        screen = pts @ (lens @ transform).T
        assert min(screen[:,3])>0
        xy = screen[:,:2]/screen[:,3,None]*[w/2,-h/2]+[w/2,h/2]
        a = np.floor(xy.min(axis=0)).astype(int)
        b = np.ceil(xy.max(axis=0)).astype(int)
        assert min(a)>=0 and all(b<=image.size) and np.prod(b-a)>1500
        return (np.array(image.crop((*a,*b)).convert('L'))>=90).astype(np.uint8)

    bars = [int(patch(z,.050,2.075,2.76).sum()) for z in (-.65,0,.65)]
    glass, extras = [], []
    for centre in (-.325,.325):
        lights = patch(centre,.250,1.92,2.915)
        _,_,data,_ = cv2.connectedComponentsWithStats(lights,connectivity=8)
        areas = sorted(int(r[cv2.CC_STAT_AREA]) for r in data[1:])
        assert areas and areas[-1]>5000, (centre,areas)
        glass.append(areas[-1])
        extras.append(sum(areas[:-1]))
    return bars,glass,extras


if __name__=='__main__':
    base = Path(sys.argv[1])
    for folder in sys.argv[2:] or ('game-before','game-after','webgl2','ultra'):
        for line in ('chuo','keihin','keiyo','saikyo'):
            root = base/folder/line
            data = json.loads((root/'shots.json').read_text())
            frame = next(p for p in data['photos'] if p['file']=='night-door.jpg')
            assert frame['lights']['glow']==[1.5]*3
            with Image.open(root/frame['file']) as image:
                bars,glass,isolated = inspect(frame,image,folder=='game-before')
            print(folder,line,'seals',bars,'glass',glass,'other',isolated)
