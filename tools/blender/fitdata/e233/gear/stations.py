"""E233 equipment in a local frame, in metres. Input coordinates are the
1200 px wide side scans in ref/list.json. No photo data required.
"""
import argparse
import json
from math import dist
from pathlib import Path
from statistics import mean


# Axle centres x4, top of rail, top of cooler. Treat the two directions of
# the strip camera separately. Wheelbase and cap height verify its scale.
SCAN = {
    'tc37a': ((134,257,942,1065),313,76), 'tc37b': ((134,257,943,1066),306,77),
    'td37a': ((134,257,942,1065),313,77), 'td37b': ((134,257,942,1065),306,77),
    'tc103a': ((134,257,943,1066),300,75), 'tc103b': ((134,257,942,1065),293,65),
    'td103a': ((134,257,942,1065),300,75), 'td103b': ((134,257,942,1065),293,65),
    'tc110a': ((134,257,942,1065),322,90), 'tc110b': ((134,257,943,1066),326,95),
    'td110a': ((134,257,942,1065),322,90), 'td110b': ((134,257,942,1065),326,95),
    'm437a': ((134,257,942,1065),313,78), 'm437b': ((134,257,942,1065),306,77),
    'm1403a': ((135,258,942,1065),300,75), 'm1403b': ((134,257,943,1066),293,65),
    'm7410a': ((134,257,942,1065),322,90), 'm7410b': ((134,257,942,1065),326,95),
}

# Two edges and bottom in px. Split panels on a single base are one
# cabinet. Include the large cylinders and the small box behind the truck
# on the MoHa. Avoid treating plates seen through from behind as the face.
BOX = {
    'tc37a': [(311,331,296),(369,405,292),(413,431,289),(459,545,291),
              (561,766,305),(791,828,284),(853,881,301)],
    'td37a': [(334,362,301),(379,416,285),(433,638,305),(654,739,291),
              (767,785,289),(788,824,292),(868,889,296)],
    'tc37b': [(312,335,290),(435,483,290),(495,578,298),(608,681,297),
              (729,765,279),(795,824,295),(867,889,287)],
    'td37b': [(311,332,279),(376,405,295),(435,472,278),(520,592,297),
              (622,706,298),(725,773,290),(865,887,290)],
    'tc103a': [(311,332,283),(369,404,286),(436,571,289),(621,772,289),
               (792,829,273),(853,881,288)],
    'td103a': [(334,362,289),(379,416,273),(428,580,289),(629,764,289),
               (787,823,286),(867,889,283)],
    'tc103b': [(311,334,277),(436,483,278),(495,578,280),(605,625,274),
               (728,765,265),(795,824,281),(868,889,274)],
    'td103b': [(311,332,274),(377,405,281),(435,472,265),(574,594,274),
               (623,706,280),(725,773,278),(865,887,277)],
    'tc110a': [(311,332,304),(369,404,308),(436,504,306),(508,531,309),
               (534,602,306),(621,772,310),(792,829,294),(853,881,309)],
    'td110a': [(334,362,309),(379,416,295),(428,580,310),(599,665,306),
               (669,691,309),(695,764,306),(788,823,308),(868,889,304)],
    'tc110b': [(311,334,309),(365,406,305),(435,483,311),(494,578,314),
               (606,625,305),(661,700,303),(728,765,297),(795,824,313),(868,889,308)],
    'td110b': [(311,333,307),(376,405,313),(435,472,297),(501,539,304),
               (575,594,305),(622,706,314),(725,773,311),(788,831,300),(865,887,309)],
    'm437a': [(46,80,291),(324,426,304),(478,498,289),(525,707,304),
              (716,770,303),(791,859,304)],
    'm437b': [(324,344,289),(372,410,290),(429,511,297),(534,570,297),
              (623,673,295),(718,772,285),(795,823,296),(856,877,292),(1095,1118,281)],
    'm1403a': [(46,80,274),(324,426,289),(478,498,280),(525,707,289),
               (716,770,289),(791,859,289)],
    'm1403b': [(324,344,278),(372,410,278),(429,511,281),(534,570,282),
               (623,673,282),(718,772,273),(795,823,281),(856,877,277),(1095,1118,265)],
    'm7410a': [(46,80,298),(324,426,310),(478,498,298),(525,707,312),
               (716,770,309),(791,859,310)],
    'm7410b': [(324,344,308),(372,410,308),(434,511,315),(534,570,313),
               (623,673,316),(718,772,306),(795,823,313),(856,877,308),(1095,1118,296)],
}

# Feet (towards car centre first), lower shaft, elbow, head, wire.
PANTO = {
    'm437a': (983,1059,(1020,88),(1086,60),(1004,36),29),
    'm437b': (216,140,(179,91),(111,58),(196,35),28),
    'm1403a': (983,1059,(1020,88),(1086,60),(1004,36),28),
    'm1403b': (215,140,(179,79),(111,54),(196,36),29),
    'm7410a': (983,1059,(1020,104),(1084,67),(1004,37),30),
    'm7410b': (215,140,(179,106),(116,68),(196,37),30),
}


def measured(name):
    (a,b,c,d),rail,top = SCAN[name]
    side = (-1 if name.startswith('td') else 1)*(1 if name.endswith('a') else -1)
    px = (c+d-a-b)/27.6
    py = (rail-top)/4.0165
    origin = mean([a,b,c,d])
    def z(u):
        return (origin-u)*side/px
    def y(v):
        return (rail-v)/py
    data = dict(side=side, px=px, py=py, origin=origin, rail=rail,
                axle=[(b-a)/px,(d-c)/px],
                boxes=[(*sorted((z(u),z(w))),y(v)) for u,w,v in BOX[name]])
    if name in PANTO:
        near,far,p0,p1,p2,h = PANTO[name]
        pts = [(z(u),y(v)) for u,v in (p0,p1,p2)]
        data.update(feet=[z(near),z(far)],pivots=pts,contact=y(h),
                    arms=[dist(p,q) for p,q in zip(pts,pts[1:])])
    return data


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--ref',type=Path)
    parser.add_argument('--out',type=Path)
    args = parser.parse_args()
    assert SCAN.keys()==BOX.keys()
    if args.ref:
        from PIL import Image
        records = json.loads((Path(__file__).parent/'ref/list.json').read_text())
        for record in records:
            with Image.open(args.ref/record['file']) as im:
                assert list(im.size)==record['size'], (record,im.size)
        print('references',len(records))
    items = {k:measured(k) for k in SCAN}
    for name,row in items.items():
        print(name,row['side'],' '.join('/'.join('%.3f'%v for v in box) for box in row['boxes']))
        assert all(abs(n-2.10)<.025 for n in row['axle'])
        if 'feet' in row:
            print('  arm',name,*(round(n,3) for n in row['feet']+sum((list(p) for p in row['pivots']),[])
                                  +row['arms']+[row['contact']]))
    print('cabinets',sum(len(row['boxes']) for row in items.values()))
    if args.out:
        args.out.write_text(json.dumps(items,indent=2)+'\n')
