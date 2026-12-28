from pathlib import Path
import sys
import cv2
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[3]/'parts'))
from jr_lettering import WIDTH, jr_mark_sd


def check(n):
    y,x = np.mgrid[-4:n+4, -4:round(WIDTH*n)+4]
    shape = np.clip(.5-n*jr_mark_sd((x+.5)/n,(y+.5)/n),0,1)
    ink = (shape>.5).astype(np.uint8)
    _, _, stats, _ = cv2.connectedComponentsWithStats(ink)
    assert len(stats)==2
    assert (ink[4+round(.42*n),4+round(.82*n)] and
            ink[4+round(.90*n),4+round(1.2*n)])
    assert not ink[4+round(.69*n),4+round(1.115*n)]
    assert not ink[4+round(.49*n),4+round(.45*n)]
    assert cv2.connectedComponents(1-ink)[0]==2
    print(n,'pulse height, width, coverage',stats[1,3],stats[1,2], round(shape.sum()/n**2,4))
    return (255*shape[::-1]).astype(np.uint8)


for size in [20,24,40,43,46,48,96,256]:
    ink = check(size)
if len(sys.argv)>1:
    assert cv2.imwrite(sys.argv[1],ink)
