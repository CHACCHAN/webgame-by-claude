"""E235 equipment in car-local metres (+z to the cab, MoHa towards KuHa E235).

The two flanks are different, and the leading and trailing cars turn in
opposite directions. See fitdata/e235/gear for the 77 outlines read from
both sides of six cars. Outboard edges, longitudinal limits and visible
lid divisions are intentional. Depths and pipe runs behind the lids are
estimates. The E235-1000's KuHa E234 has a toilet at the inner end.
"""
import sys
import math
import os

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import train_kit as K
import underfloor_n1000 as UF
import roof_n1000 as R


MATS = {
    'uf_body': ('#4a4d51', .35, .55),
    'uf_lid': ('#55595d', .35, .5),
    'uf_light': ('#a9abab', .45, .42),
    'uf_steel': ('#2c2e30', .55, .55),
    'uf_hw': ('#9b9ea1', .8, .35),
    'uf_dark': ('#121314', .2, .75),
    'eu_fan': ('#1d1e20', .3, .6),
}
TOP = .900

# (low z, high z, height of the lower edge, lid proportions in increasing
# z, treatment). These are car parts, not photo coordinates or decals.
# Long cabinets have doors on both sides with different break points.
CARS = {
    'tc0': {
        1: [(4.55,4.86,.38,'1','relay'),(4.00,4.18,.48,'','tray'),(.61,3.22,.16,'7765','panel'),
            (-2.25,.06,.16,'5675','labels'),(-3.51,-2.69,.22,'1','lid'),
            (-4.36,-3.89,.19,'1','thin'),(-5.10,-4.74,.36,'1','relay')],
        -1: [(-5.10,-3.70,.19,'1','plain'),(-3.51,-2.71,.29,'1','relay'),(-2.25,.06,.19,'955','labels'),
             (.15,2.81,.19,'111','panel'),(3.25,3.89,.41,'1','lid'),(4.19,4.67,.19,'1','thin')]},
    'td0': {
        -1: [(-4.90,-4.57,.40,'1','relay'),(-4.35,-3.87,.21,'1','thin'),(-3.33,-2.53,.24,'1','lid'),
             (-2.24,.07,.19,'955','labels'),(.63,3.24,.17,'5677','panel'),(4.13,4.45,.38,'1','relay')],
        1: [(4.11,4.78,.41,'1','lid'),(3.33,3.80,.21,'1','thin'),(.14,2.82,.19,'111','panel'),
            (-2.24,.05,.19,'5675','labels'),(-3.36,-2.56,.29,'1','relay'),(-5.08,-3.67,.19,'1','plain')]},
    'tc1': {
        1: [(4.55,4.89,.45,'1','relay'),(.38,3.51,.20,'11111','panel'),(-2.23,.09,.20,'5554','labels'),
            (-3.46,-2.67,.27,'1','lid'),(-4.28,-3.77,.18,'1','thin'),(-5.10,-4.69,.39,'1','relay')],
        -1: [(-5.11,-3.39,.16,'1','lid'),(-3.37,-2.70,.30,'1','relay'),(-2.24,.07,.19,'955','labels'),
             (.38,2.92,.21,'212','panel'),(3.25,3.90,.40,'1','lid'),(4.22,4.74,.19,'1','thin')]},
    'td1': {
        -1: [(-9.42,-8.55,.16,'1','service'),(-5.10,-4.69,.41,'1','relay'),(-4.35,-3.83,.18,'1','thin'),
             (-3.32,-2.52,.27,'1','lid'),(-2.23,.09,.20,'955','labels'),(.37,3.46,.18,'11111','panel'),
             (4.54,4.76,.32,'','tray')],
        1: [(4.14,4.79,.40,'1','lid'),(3.34,3.82,.16,'1','thin'),(.35,2.95,.23,'212','panel'),
            (-2.23,.08,.21,'5554','labels'),(-3.31,-2.54,.30,'1','relay'),(-5.11,-3.36,.19,'1','lid'),
            (-9.42,-8.57,.16,'1','service')]},
    'm0': {
        1: [(2.61,4.54,.16,'766','panel'),(1.72,2.05,.38,'1','relay'),(.82,1.37,.22,'','fins'),
            (-1.16,.60,.19,'765','converter'),(-2.37,-1.42,.19,'1','labels'),(-3.91,-3.28,.26,'','back')],
        -1: [(-3.90,-3.27,.28,'1','lid'),(-2.81,-1.96,.28,'11','labels'),(-1.68,-1.07,.29,'1','band'),
             (-.59,.03,.29,'1','band'),(.81,1.36,.19,'','fins'),(1.99,2.93,.31,'','tank'),(3.32,3.80,.22,'1','thin')]},
    'm1': {
        1: [(8.70,9.47,.48,'1','end'),(2.62,4.57,.21,'766','panel'),(1.39,2.24,.27,'11','labels'),
            (.70,1.35,.21,'','fins'),(-1.69,.07,.21,'765','converter'),(-2.94,-2.00,.23,'1','labels')],
        -1: [(-2.93,-2.01,.28,'','back'),(-1.66,-1.05,.24,'1','bright'),(-.57,.04,.21,'1','labels'),
             (.83,1.38,.19,'','fins'),(2.16,2.78,.24,'1','bright'),(3.36,3.85,.18,'1','thin'),
             (8.46,9.40,.51,'1','end')]},
}


def add_materials(m):
    for name, (col, met, rough) in MATS.items():
        if name not in m.mats:
            m.add(name, col, metallic=met, roughness=rough)
    UF.add_materials(m)


def _tris(part):
    return sum(len(f.verts) - 2 for f in part.bm.faces)


def _frame(mm, cab):
    # Clear both pivot pins, the air bellows and the suspended valve
    # brackets. Full-depth rails stop short of the wheelsets. The only
    # continuous members above the trucks are flush with the floor.
    for side in (-1, 1):
        x = 1.145*side
        # The outside return is beyond the yaw-damper plates even at
        # six degrees. The deeper inboard rail stops before the trucks.
        u = 1.367*side
        R.box(mm,'uf_steel',u-.027,u+.027,1.002,1.024,-9.36,8.887 if cab else 9.36,skip=('+y',))
        R.box(mm,'uf_steel',x-.042,x+.042,.912,1.005,-5.23,5.23,skip=('+y',))
        # Cable conduits on cleats along the inboard face.
        for u,r in ((.435,.024),(.505,.016)):
            R.cyl(mm,'uf_dark',(side*u,.959,-5.23),(side*u,.959,5.23),r,seg=7)
    for k in range(-4,5):
        z = k*1.232
        R.box(mm,'uf_steel',-1.275,1.275,.913,1.021,z-.010,z+.010,skip=('+y','-y'))
        R.box(mm,'uf_steel',-1.278,1.278,.899,.915,z-.052,z+.052)
    R.box(mm,'uf_dark',-.115,.115,.922,1.023,-5.20,5.20,skip=('+y',))


def _shroud(mm, side, surface, d, mat, a, b, low, high, trim=.009):
    """Pressing, rear open against a painted box. Avoid a second hidden lid."""
    def corners(x, t):
        return [mm.v((side*x,y,z)) for z,y in ((a+t,low+t),(b-t,low+t),(b-t,high-t),(a+t,high-t))]
    bottom = corners(surface,0)
    top = corners(surface+d,trim)
    inside = (side*(surface+.5*d),.5*(low+high),.5*(a+b))
    mm.face(top,mat,ref=inside)
    for j in range(4):
        mm.face([bottom[j-1],bottom[j],top[j],top[j-1]], mat,ref=inside)


def _hangers(mm, side, x0, x, a, b, high, n):
    half = min(.019,.035*(b-a))
    for i in range(n+1):
        z = a+(b-a)*(.08+i*.84/n)
        lo,hi = sorted((side*max(x0,x-.42),side*(x-.024)))
        R.box(mm,'uf_steel',lo,hi,high-.003,1.021,z-half,z+half,skip=('+y','-y'))


def _screen(mm, side, x, a, b, low, high, cols, rows):
    """Dark well behind a raised rim, longitudinal bars and ribs."""
    y0,y1 = low+.090,high-.106
    z0,z1 = a+.048,b-.048
    _shroud(mm,side,x,.012,'uf_steel',z0-.022,z1+.022,y0-.022,y1+.022,.005)
    _shroud(mm,side,x+.012,.020,'uf_light',z0-.012,z1+.012,y0-.012,y1+.012,.003)
    _shroud(mm,side,x+.032,.003,'uf_dark',z0,z1,y0,y1,0)
    hidden = ('-x',) if side>0 else ('+x',)
    for k in range(cols):
        z = z0+(k+.5)*(z1-z0)/cols
        R.box(mm,'uf_steel',*sorted((side*(x+.034),side*(x+.051))),
              y0,y1,z-.005,z+.005,skip=hidden+('-y','+y'))
    for k in range(rows):
        y = y0+(k+.5)*(y1-y0)/rows
        R.box(mm,'uf_body',*sorted((side*(x+.035),side*(x+.044))),
              y-.007,y+.007,z0,z1,skip=hidden+('-z','+z'))


def _recess(mm, side, x, a, b, low):
    # Semi-circular intake guard on the small end panel of the converter.
    r = min(.122,.31*(b-a))
    zc = .5*(a+b)
    cy = low+.057
    x0,x1 = side*(x+.022),side*(x+.052)
    arc = [(zc+r*math.cos(i*math.pi/10),cy+r*math.sin(i*math.pi/10)) for i in range(11)]
    ref = (side*x,cy,zc)
    mm.face([mm.v((x0,y,z)) for z,y in arc], 'eu_fan', ref=ref)
    for (z,y),(w,v) in zip(arc,arc[1:]):
        mm.face([mm.v(p) for p in [(x0,y,z),(x1,y,z),(x1,v,w),(x0,v,w)]], 'uf_lid',ref=ref)
    for k in range(-2,3):
        u = k*r*.31
        h = math.sqrt(r*r-u*u)
        R.box(mm,'uf_steel',*sorted((x0,x1)),cy,cy+h,zc+u-.004,zc+u+.004,
              skip=('+y','-y','-x' if side>0 else '+x'))


def _closures(mm,side,x,a,b,low,high,pattern,kind):
    """Unequal cover widths, clasp pads, identification plates and seams."""
    total = sum(map(int,pattern))
    left = a
    for i,ratio in enumerate(pattern):
        right = left+(b-a)*int(ratio)/total
        mid = (left+right)*.5
        if kind=='converter' and i==1:
            _screen(mm,side,x,left,right,low,high,12,6)
        else:
            mat = 'uf_light' if kind=='bright' else 'uf_steel' if kind=='relay' else 'uf_lid'
            _shroud(mm,side,x,.021,mat,left+.007,right-.007,low+.018,high-.026)
            if kind=='converter' and i==2:
                _recess(mm,side,x,left,right,low)
            if kind in ('band','bright'):
                _shroud(mm,side,x+.021,.032,'uf_steel',left,right,low+.149,low+.187,.004)
            if kind=='panel' or kind=='lid':
                # Face plates turn down at each edge. Keep the four little
                # pads on the bottom row where the side views resolve them.
                for z in (left+.080,right-.080):
                    _shroud(mm,side,x+.021,.011,'uf_hw',z-.021,z+.021,low+.047,low+.074,.003)
            elif kind not in ('plain','thin','back'):
                for z in (left+.043,right-.043):
                    _shroud(mm,side,x+.021,.012,'uf_steel',z-.015,z+.015,low+.29,low+.360,.003)
            if kind in ('labels','converter','relay','bright','service') or (kind=='panel' and i==len(pattern)//2):
                y = low+(.32 if kind=='converter' else .226)
                w = min(.104,(right-left)*.25)
                _shroud(mm,side,x+.021,.006,'uf_hw',mid-w*.5,mid+w*.5,y-.024,y+.024,.002)
        left = right


def _items(mm, side, items):
    for a,b,low,lids,kind in items:
        assert a < b and .15<=low<=.52
        # Inboard equipment is visible through a gap on the other side.
        # Keep the central cable route free below the frame.
        x = {'relay':1.112,'tray':1.196,'tank':1.158,'band':1.168,'bright':1.168,
             'back':.713,'end':1.217,'thin':1.183,'fins':1.216}.get(kind,1.249)
        x0 = .148 if kind not in ('end','service','back','relay') else .568 if kind!='back' else .15
        if kind=='tank':
            r = .205
            UF._tank(mm.part, (side*(x-r),low+r,(a+b)*.5), r,b-a,'z',straps=(-.278,.278),n=12)
            for z in (a+.20,b-.20):
                R.box(mm,'uf_steel',*sorted((side*.84,side*1.11)),.892,1.022,z-.024,z+.024,skip=('+y',))
            continue
        _hangers(mm,side,x0,x,a,b,TOP,2 if b-a>2 else 1)
        if kind=='tray':
            for z in (a+.014,b-.014):
                R.box(mm,'uf_steel',*sorted((side*(x-.36),side*x)),low,TOP,z-.014,z+.014)
            R.box(mm,'uf_steel',*sorted((side*(x-.36),side*x)),low,low+.018,a,b)
            continue
        shell = 'uf_body' if kind in ('plain','thin','end') else 'uf_steel' if kind=='back' else 'uf_dark'
        R.box(mm,shell,*sorted((side*x0,side*x)),low,TOP,a,b)
        if kind=='fins':
            _screen(mm,side,x,a,b,low,TOP,16,3)
        elif lids:
            _closures(mm,side,x,a,b,low,TOP,lids,kind)
        if kind in ('thin','end','service'):
            _shroud(mm,side,x+.021,.012,'uf_steel',a+.028,b-.028,low+.07,low+.123,.004)


def _build(part,key):
    mm = R._Mesh(part)
    count = _tris(part)
    _frame(mm, key.startswith('t'))
    for side,items in CARS[key].items():
        _items(mm,side,items)
    if key[0]=='t':
        # White terminal covers between the wheelsets and the pilot.
        for s in (-1,1):
            R.box(mm,'uf_light',*sorted((s*.477,s*1.05)),.590,.896,8.61,8.85)
            _hangers(mm,s,.477,1.05,8.61,8.85,.896,1)
    return _tris(part)-count


def underfloor_cab(part, trailing=False, rapid=False):
    return _build(part, ('td' if trailing else 'tc')+str(int(rapid)))


def underfloor_motor(part, rapid=False):
    return _build(part, 'm'+str(int(rapid)))
