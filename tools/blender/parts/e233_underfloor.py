"""E233 underfloor. Dimensions in the local coordinates of each car.

See fitdata/e233/gear/stations.py. Use T37, Sai103 and Hae110 scans on
both sides. KeiYo has the older bank of lids, tank and pair of cooler
screens in the oblique views. Use the T37 stations for that series where
measurements are unavailable. Differences between individual formations,
inboard equipment depths, harness routing and the small latches are estimates.
"""
import roof_n1000 as R
from e231_underfloor import add_materials, _tank, _tris

TOP, DECK = .895, .990


def _cab(variant, tail):
    # Each entry is (z0, z1, base, lid widths as integer ratios, shape).
    # On a KuHa E232 the two banks swap sides. Several auxiliaries move
    # independently of that swap. All z positions still refer to the cab.
    early = variant in ('chuo','keiyo')
    green = variant == 'saikyo'
    a = [(-4.535 if tail else -4.80,-4.055 if tail else -4.325,
          .205 if early else .225 if green else .205,'1','strap'),
         (-3.765 if tail else -3.91,-3.135 if tail else -3.28,.481,'','tank')]
    b = [(-4.92,-4.53,.295 if green else .28,'1','relay'),
         (-2.96 if tail else -2.805,-2.14 if tail else -1.995,.28 if early else .263,'1','plate'),
         (-1.82 if tail else -1.79,-.39 if tail else -.375,
          .145 if early else .209 if green else .229,'1','plain'),
         (2.18 if tail else 2.19,2.815,.485 if early else .50,'','tank'),
         (3.33,3.815,.193 if early else .226 if green else .211,'1','strap'),
         (4.57,4.93,.475 if tail and early else .327,'1','relay')]
    a.append((4.58,4.935,.29 if early else .307,'1','relay'))
    if early:
        a.extend([(-2.844,.658,.14,'766636','panel'),(.931,2.394,.374,'','tank'),
                  (2.87,3.175,.408,'1','relay'),
                  (3.22 if tail else 3.32,3.835 if tail else 3.94,.356,'1','plain')])
        b.append((.132,1.37,.159,'12','panel'))
    else:
        a.extend([(-2.935,-.345 if tail else -.364,.208 if green else .196,'6555','panel'),
                  (3.21 if tail else 3.34,3.817 if tail else 3.94,.246,'1','plain')])
        b.append((.098,.43,.365 if green else .335,'1','relay'))
        if green:
            a.extend([(-.01 if tail else -.043,1.119,.277,'1','plain'),
                      (1.18,1.563,.225,'1','relay'),(1.631,2.80,.277,'1','plain')])
            b.extend([(-3.955 if tail else -4.01,-3.22 if tail else -3.31,
                       .452 if tail else .365,'1','plate'),
                      (1.035,1.69,.39,'1','plate')])
        else:
            a.append((.50,2.805,.196,'11','panel'))
    return {-1:a,1:b} if tail else {1:a,-1:b}


def _motor(variant):
    # One pantograph on the MoHa E233-400 / 1400 / 5400 / 7400.
    series = 1 if variant=='keihin' else 2 if variant=='saikyo' else 0
    def h(a,b,c):
        return (a,b,c)[series]
    return {
        1:[(8.88,9.46,h(.375,.464,.415),'1','end'),
           (2.968,4.71,h(.154,.196,.208),'111','panel'),
           (1.737,2.08,h(.410,.357,.415),'1','relay'),
           (-1.834,1.277,h(.154,.196,.173),'5445','inverter'),
           (-2.91,-1.988,h(.171,.196,.225),'1','plate'),
           (-4.431,-3.268,h(.154,.196,.208),'1','panel')],
        -1:[(-4.705,-4.365,h(.298,.264,.313),'1','strap'),
            (-3.887,-3.239,h(.281,.264,.313),'1','bright'),
            (h(-2.914,-2.914,-2.827),-1.515,h(.158,.211,.191),'12','cooler'),
            (-1.122,-.508,h(.158,.194,.226),'1','plate'),
            (.398,1.25,h(.193,.194,.174),'1','screen'),
            (2.02,2.94,h(.368,.352,.348),'','tank'),
            (3.333,3.81,h(.175,.211,.226),'1','strap'),
            (4.375,4.73,h(.246,.282,.313),'1','strap'),
            (8.457,8.848,h(.438,.493,.522),'1','end')]
    }


def _frame(mm,cab):
    for s in (-1,1):
        x = s*1.367
        R.box(mm,'eu_steel',x-.025,x+.025,.967,.992,-9.54,8.76 if cab else 9.54,skip=('+y',))
        x = s*1.106
        R.box(mm,'eu_steel',x-.038,x+.038,.912,.991,-5.23,5.23,skip=('+y',))
        for u,r in ((.361,.024),(.45,.018)):
            R.cyl(mm,'eu_dark',(s*u,.946,-5.21),(s*u,.946,5.21),r,seg=7)
    R.box(mm,'eu_dark',-.09,.09,.922,.992,-5.19,5.19,skip=('+y',))
    for k in range(-4,5):
        z = 1.234*k
        R.box(mm,'eu_steel',-1.263,1.263,.898,.992,z-.021,z+.021,skip=('+y',))


def _step(mm,s,u,v,y):
    # Folded stainless step hung from the body, outside the swept
    # envelope of the wheelset. The wide crew step has the lower tread.
    lo,hi = sorted((1.319*s,1.394*s))
    for z in (u,v):
        R.box(mm,'eu_fin',lo,hi,y,.992,z-.006,z+.006,skip=('+y',))
    for h in (y,y+.365 if v-u>.3 else y+.343):
        R.box(mm,'eu_fin',lo,hi,h,h+.014,u+.006,v-.006,skip=('-z','+z'))


def _lid(mm,s,x,z0,z1,y0,y1,mat='eu_lid',d=.019,trim=.008):
    """Pressed cover with four sloping edges and an open back."""
    def rim(u,t):
        return [mm.v((u*s,y,z)) for z,y in ((z0+t,y0+t),(z1-t,y0+t),(z1-t,y1-t),(z0+t,y1-t))]
    rear,front = rim(x,0),rim(x+d,trim)
    inner = ((x+d*.5)*s,(y0+y1)*.5,(z0+z1)*.5)
    mm.face(front,mat,ref=inner)
    for j in range(4):
        mm.face([rear[j-1],rear[j],front[j],front[j-1]],mat,ref=inner)


def _screen(mm,s,x,a,b,low,large):
    z0,z1 = a+.078,b-.078
    y0,y1 = low+.174,TOP-.164
    _lid(mm,s,x,z0-.04,z1+.04,y0-.04,y1+.04,'eu_box',.018)
    _lid(mm,s,x+.018,z0-.027,z1+.027,y0-.027,y1+.027,'eu_fin',.019,.006)
    _lid(mm,s,x+.037,z0,z1,y0,y1,'eu_dark',.003,0)
    # On the pair of power converter guards, webs divide the mesh
    # into two rows and three columns. The rear cooler has thin fins.
    lo,hi = sorted((s*(x+.039),s*(x+.055)))
    skip = ('-x',) if s>0 else ('+x',)
    n = 17 if large else 12
    for i in range(1,n):
        w = .010 if (large or i%4==0) else .0025
        z = z0+(z1-z0)*i/n
        R.box(mm,'eu_steel' if w<.01 else 'eu_box' if large else 'eu_fin',lo,hi,
              y0,y1,z-w,z+w,skip=skip+('-y','+y'))
    y = .5*(y0+y1)
    if not large:
        R.box(mm,'eu_fin',*sorted((s*(x+.041),s*(x+.057))),y-.012,y+.012,
              z0,z1,skip=skip+('-z','+z'))


def _case(mm,s,item):
    a,b,low,pattern,kind = item
    assert a<b and .137<=low<=.54
    x = {'strap':1.149,'bright':1.171,'end':1.215,
         'relay':1.142,'plate':1.217,'cooler':1.22}.get(kind,1.246)
    inside = .595 if kind in ('relay','end') else .161
    if kind=='tank':
        r = min(.245,(TOP-low)*.465)
        centre = (.915*s,low+r,.5*(a+b))
        _tank(mm.part,centre,r,b-a,'z',n=12,drain=False)
        for f in (-.30,.30):
            z = centre[2]+(b-a)*f
            R.box(mm,'eu_steel',centre[0]-.06,centre[0]+.06,centre[1]+.7*r,.992,z-.03,z+.03,skip=('+y',))
        return
    R.box(mm,'eu_box' if kind in ('plain','end') else 'eu_dark',
          *sorted((inside*s,x*s)),low,TOP,a,b)
    for f in ([.08,.50,.92] if b-a>2 else [.13,.87]):
        z = a+(b-a)*f
        R.box(mm,'eu_steel',*sorted(((x-.348)*s,(x-.044)*s)),TOP-.002,.991,
              z-.016,z+.016,skip=('+y','-y'))
    left = a
    for i,width in enumerate(pattern):
        right = left+(b-a)*int(width)/sum(map(int,pattern))
        centre = .5*(left+right)
        if kind=='screen' or (kind=='inverter' and i in (0,3)):
            _screen(mm,s,x,left,right,low,kind=='screen')
            left = right
            continue
        _lid(mm,s,x,left+.007,right-.007,low+.012,TOP-.019,'eu_fin' if kind=='bright' else 'eu_lid')
        if kind=='cooler' and i==1:
            _lid(mm,s,x+.019,left+.131,right-.131,low+.242,TOP-.09,'eu_fin',.033)
        if kind not in ('plain','bright','end'):
            for z in (left+.045,right-.045):
                _lid(mm,s,x+.019,z-.015,z+.015,low+.267,low+.38,'eu_steel',.017,.004)
        if kind in ('strap','bright'):
            _lid(mm,s,x+.019,left+.002,right-.002,low+.191,low+.235,'eu_fin',.031,.006)
        elif i==len(pattern)//2 or kind=='inverter':
            _lid(mm,s,x+.019,centre-.057,centre+.057,low+.263,low+.306,'eu_hw',.007,.002)
        if kind in ('panel','inverter','cooler','plate'):
            for z in (left+.072,right-.072):
                _lid(mm,s,x+.019,z-.024,z+.024,low+.081,low+.104,'eu_hw',.013,.003)
        left = right


def underfloor(part, variant, motor, tail=False):
    mm = R._Mesh(part)
    _frame(mm,not motor)
    equipment = _motor(variant) if motor else _cab(variant,tail)
    for side,items in equipment.items():
        items = sorted(items)
        assert all(b<c for (_,b,*_),(c,*_) in zip(items,items[1:]))
        for item in items:
            _case(mm,side,item)
        if not motor:
            _step(mm,side,7.904,8.224,.357)
        # The other access steps are diagonally opposed at the
        # inboard and outboard ends. The position of the far-side
        # rung follows the angular views of M5401 and M5215.
        _step(mm,side,-7.74,-7.53,.424)
        if motor:
            _step(mm,side,7.535,7.749,.410)
