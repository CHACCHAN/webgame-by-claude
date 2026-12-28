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


def lens_for_car(frame, image):
    w,h = image.size
    world = np.array(frame['cars'][0]).reshape(4,4).T
    camera = np.array(frame['camera']).reshape(4,4).T
    transform = np.linalg.inv(camera) @ world
    lens = np.array(frame['projection']).reshape(4,4).T

    def project(x,points):
        pts = np.array([(x,y,z,1.) for z,y in points])
        screen = pts @ (lens @ transform).T
        assert min(screen[:,3])>0
        return screen[:,:2]/screen[:,3,None]*[w/2,-h/2]+[w/2,h/2]
    return project


def cut(image,xy):
    a = np.floor(xy.min(axis=0)).astype(int)
    b = np.ceil(xy.max(axis=0)).astype(int)
    assert min(a)>=0 and all(b<=image.size) and np.prod(b-a)>1500
    return (np.array(image.crop((*a,*b)).convert('L'))>=90).astype(np.uint8), a


def crew(frame, image):
    project = lens_for_car(frame,image)
    xy = project(1.441,[(z,y) for y in (2.15,2.795) for z in (7.90,8.298)])
    return int(cut(image,xy)[0].sum())


def inspect(frame, image, before):
    x = -1.447 if before else -1.453
    door = 6.96 if before else 6.09
    project = lens_for_car(frame,image)

    def patch(centre,half,low,high):
        return cut(image,project(x,[(door+centre+z,y) for y in (low,high) for z in (-half,half)]))

    def outside(centre,lights,start):
        # Use the actual two segments of each inner seal corner.
        # Allow one pixel of edge antialiasing and JPEG ringing.
        contour = []
        for u,v,first in ((1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)):
            cz = door+centre+u*(.190-.048)
            cy = 2.42+v*(.44-.048)
            for t in np.deg2rad([first,first+45,first+90]):
                contour.append((cz+.033*np.cos(t),cy+.033*np.sin(t)))
        polygon = np.round(project(x-.001,contour)-start).astype(np.int32)
        mask = cv2.fillConvexPoly(np.zeros_like(lights),polygon,1)
        rim = cv2.dilate(mask,np.ones((3,3),np.uint8))
        return int(lights[rim==0].sum())

    bars = [int(patch(z,.050,2.075,2.76)[0].sum()) for z in (-.65,0,.65)]
    glass, extras, leaks = [], [], []
    for centre in (-.325,.325):
        lights,start = patch(centre,.250,1.92,2.915)
        if not before:
            leaks.append(outside(centre,lights,start))
        _,_,data,_ = cv2.connectedComponentsWithStats(lights,connectivity=8)
        areas = sorted(int(r[cv2.CC_STAT_AREA]) for r in data[1:])
        assert areas and areas[-1]>5000, (centre,areas)
        glass.append(areas[-1])
        extras.append(sum(areas[:-1]))
    return bars,glass,extras,leaks


if __name__=='__main__':
    base = Path(sys.argv[1])
    for folder in sys.argv[2:] or ('game-before','game-after','webgl2','ultra'):
        for line in ('chuo','keihin','keiyo','saikyo'):
            root = base/folder/line
            data = json.loads((root/'shots.json').read_text())
            frame = next(p for p in data['photos'] if p['file']=='night-door.jpg')
            assert frame['lights']['glow']==[1.5]*3
            with Image.open(root/frame['file']) as image:
                bars,glass,isolated,leaks = inspect(frame,image,folder=='game-before')
            frame = next(p for p in data['photos'] if p['file']=='night-crew.jpg')
            with Image.open(root/frame['file']) as image:
                flare = crew(frame,image)
            print(folder,line,'seals',bars,'glass',glass,'other',isolated,'outside',leaks,'crew',flare)
