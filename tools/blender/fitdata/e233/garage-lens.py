"""Optional diagnosis of garage pictures taken before projection checks.

Compare local game captures at the same camera pose. Recover a radial
scale about the lens centre using feature matches. This estimates the
effect of a stale projection in previous shots. Capture checks themselves
use matrix entries and require no optional OpenCV modules.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np


def garage(path):
    data = json.loads((path/'shots.json').read_text())
    frame = next(s for s in data['photos'] if s['file']=='garage.jpg')
    return frame, cv2.imread(str(path/'garage.jpg'),cv2.IMREAD_GRAYSCALE)


def scale(a,b):
    extractor = cv2.SIFT_create(nfeatures=2200)
    ka,fa = extractor.detectAndCompute(a,None)
    kb,fb = extractor.detectAndCompute(b,None)
    centre = (np.array(a.shape[::-1])-1)*.5
    pairs = [(ka[m.queryIdx].pt,kb[m.trainIdx].pt)
             for m,n in cv2.BFMatcher().knnMatch(fa,fb,k=2) if m.distance < n.distance*.69]
    if len(pairs)<20:
        return None
    points = np.array(pairs)-centre
    u,v = points[:,0,:],points[:,1,:]
    norm = np.sum(u*u, axis=1)
    samples = norm>130**2
    if samples.sum()<15:
        return None
    k = np.median(np.sum(u*v,axis=1)[samples]/norm[samples])
    good = samples & (np.linalg.norm(v-u*k,axis=1)<2)
    if good.sum()<15:
        return None
    k = np.sum(u[good]*v[good])/norm[good].sum()
    return int(good.sum()), k, np.median(np.linalg.norm((v-u*k)[good],axis=1))


if __name__=='__main__':
    cv2.setNumThreads(1)
    parser = argparse.ArgumentParser()
    parser.add_argument('review',type=Path)
    parser.add_argument('folders',nargs='*',default=['game-before','game-after','webgl2','ultra'])
    args = parser.parse_args()
    prior = args.review.parent/'prior-projection'
    count = stale = 0
    for folder in args.folders:
        for file in sorted((prior/folder).rglob('garage.jpg')):
            rel = file.parent.relative_to(prior)
            a,old = garage(file.parent)
            b,new = garage(args.review/rel)
            assert abs(np.max(np.abs(np.subtract(a['camera'], b['camera']))))<1.e-10, rel
            assert 'projection' in b and a['fov']==b['fov'], rel
            result = scale(old,new)
            if result is None:
                print(rel,'not enough matches')
                continue
            n,k,err = result
            oldfov = np.rad2deg(2*np.arctan(k*np.tan(np.deg2rad(b['fov']/2))))
            print(rel,n,'matches, new/old %.5f, old field %.3f degrees, residual %.2f px'%(k,oldfov,err))
            count+=1
            stale+=int(abs(k-1)>.002)
    print('usable', count, 'different by > 0.2 %',stale)
