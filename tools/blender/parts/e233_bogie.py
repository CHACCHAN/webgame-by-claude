"""DT71A and the TR255 / TR255A family on the E233.

See fitdata/e233/gear/running.py for three close views. Centres of the
journal, lower pin, suspension, cover and cable bends are from a different
camera fit for each truck. Some depths, including the cable path between
ends, are inferred. Covered equipment, brake actuators and the transmission
are indicative. The steps down from the car sill belong to e233_underfloor.
"""
import math

from mathutils import Matrix, Vector
from train_kit import B
from bogie_th2100 import _Acc, _box, _copy, _revolve, _slab, _tube
from e231_bogie import P, add_materials
import jr_axle as A
import roof_n1000 as R

SEGS_WHEEL = 32
# Retain the E233 game palette, including the steel rolling bands.
FINISH = {'disc': 'tread', 'plate': 'tread'}


def _both(acc, mesh, paint='frame', sharp=40):
    acc.put(mesh, paint, sharp=sharp, copies='both')


def _boss(acc, x, y, z, radius, depth, n, paint='frame'):
    _both(acc, _revolve([(x,radius),(x+depth,radius),(x+depth,0.)],
                       (0,y,z), 'x', segs=n), paint)


def _side_frame(acc):
    """Spring pockets, side member, welds over two cross tubes and
    transverse cover. The casting drops at the ends of each axle beam,
    with a thinner raised centre web than on a DT80.
    """
    half = [(0,.720),(.276,.720),(.539,.776),(.906,.84),(.907,.887),
            (1.203,.887),(1.235,.852),(1.235,.640),(1.210,.600),
            (.873,.600),(.813,.593),(.702,.573),(.619,.54),(.589,.428),
            (.500,.409),(.451,.457),(.358,.457),(.203,.407),(0,.407)]
    x = A.JX + A.FW/2
    _both(acc, _slab(half + [(-z,y) for z,y in half[-2:0:-1]], x-A.FW,x, chamfer=.008))
    for s in (-1,1):
        # Flanges on the cast spring seat and socket for the upper pin.
        u, v = sorted((s*.898, s*1.208))
        _both(acc, _box(.834,1.044,.600,.632,u,v))
        _both(acc, _box(x,1.039,.705,.862,s*1.05-.029,s*1.05+.029))
        _both(acc, _box(x,1.029,.718,.746,s*1.05-.077,s*1.05+.077))
        z = s*1.267
        _both(acc, _box(.922,1.029,.661,.822,z-.056,z+.056))
        link = [(z-.033,.810),(z+.033,.810),(z+.033,.358),
                (z+.017,.31),(z-.017,.31),(z-.033,.358)]
        _both(acc, _slab(link,1.022,1.053))
        _boss(acc,1.050,.331,z,.021,.024,8,'rust')
        for h in (.73,.781):
            _boss(acc,1.052,h,z,.015,.014,6)
    # The nameplate and height-control linkage occupy opposite ends.
    _both(acc, _box(x-.002,1.023,.660,.738,.418,.544), 'plate')
    plate = [(-.313,.581),(-.251,.716),(.251,.716),(.313,.581),
             (.294,.543),(.249,.508),(-.249,.508),(-.294,.543)]
    _both(acc, _slab(plate,x-.01,1.054,chamfer=.005))
    for z in (-.222,.222):
        cap = [(1.051,.090),(1.071,.086),(1.080,.070),(1.080,.065),(1.076,.060),(1.076,0)]
        _both(acc, _revolve(cap,(0,.593,z),'x',segs=14))
    _both(acc, _box(1.052,1.078,.542,.650,-.102,.102,bevel=.006))
    _boss(acc,1.076,.596,0,.040,.018,10)
    _both(acc, _box(1.052,1.071,.636,.805,-.017,.017),'dark')
    for z in (-.079,.079):
        _boss(acc,1.075,.639,z,.011,.010,6)


def _box_body(acc, za):
    """The rocking beam rises inboard to the pivot below the side member."""
    s = math.copysign(1,za)
    _both(acc, _revolve([(.823,0),(.823,.123),(1.028,.123),(1.028,.092)],
                        (0,A.AXLE_Y,za),'x',segs=14))
    _both(acc, _box(.824,1.031,.498,.556,za-.114,za+.114))
    for z in (za-.06,za+.06):
        _both(acc, _box(.953,1.021,.287,.335,z-.026,z+.026))
    cross = [(s*z,y) for z,y in ((1.03,.509),(.94,.517),(.58,.468),
                                  (.53,.465),(.527,.400),(.955,.390),(1.026,.351))]
    _both(acc, _slab(cross,.86,1.011,chamfer=.007))
    _boss(acc,.852,.442,.558*s,.052,.178,10)
    _boss(acc,1.028,.442,.558*s,.023,.011,8,'dark')
    _both(acc,A._coil(za),sharp=80)


def _keeper(acc, za):
    """Dish, dark annular seal, centre and the three shoulders and
    hexagonal screw heads. The wheels are not locked to one phase.
    """
    rim = [(1.024,.112),(1.045,.111),(1.046,.098),(1.038,.091),
           (1.038,.084),(1.061,.077),(1.068,0)]
    _both(acc, _revolve(rim,(0,A.AXLE_Y,za),'x',segs=14,mats=[0,0,1,1,0,0]), ['frame','rubber'])
    outline = []
    for i in range(3):
        a = math.radians((119 if za>0 else 67)+120*i)
        for dt in (-.38,.38):
            outline.append((za+.067*math.cos(a+dt), A.AXLE_Y+.067*math.sin(a+dt)))
        _boss(acc,1.072,A.AXLE_Y+.046*math.sin(a),za+.046*math.cos(a),.014,.016,6)
    _both(acc,_slab(outline,1.061,1.074))
    _boss(acc,1.073,A.AXLE_Y,za,.017,.004,8,'dark')


def _pickup(acc, cab):
    """Sealed cover on both trailers. The cable clears the outer end
    links and wraps around a different termination on each bogie.
    """
    cap = [(1.021,.118),(1.054,.114),(1.071,.105),(1.079,.088),(1.079,0)]
    _both(acc, _revolve(cap,(0,A.AXLE_Y,A.AXLE_Z),'x',segs=16))
    tab = [(1.038,.555),(1.158,.563),(1.197,.541),(1.223,.434),
           (1.173,.343),(1.059,.343),(1.036,.395)]
    if cab:
        tab = [(1.035,.543),(1.166,.570),(1.212,.522),
               (1.204,.404),(1.168,.353),(1.036,.353)]
    _both(acc, _slab(tab,1.069,1.097,chamfer=.004))
    _both(acc, _slab([(1.153,.522),(1.241,.481),(1.209,.398),(1.150,.425)], 1.095,1.134))
    _both(acc, _tube((1.119,.446,1.194),(1.119,.376,1.231),.029,segs=8),'dark')
    for z,y in ((1.067,.511),(1.149,.536),(1.088,.376),(1.173,.399)):
        _boss(acc,1.095,y,z,.012,.016,6)
    upper = [(1.104,.422,1.508),(1.075,.707,1.505)] if cab else [
        (1.126,.425,1.565),(1.104,.685,1.553),(1.053,.831,1.501)]
    loop = [(1.119,.408,1.212),(1.126,.321,1.269),(1.140,.263,1.313),
            (1.144,.223,1.372),(1.144,.218,1.416),(1.135,.232,1.466),
            (1.122,.287,1.496 if cab else 1.532), *upper, (.981,.975,1.452)]
    for s in (-1,1):
        R.tube(R._Mesh(acc),'rubber',[(x*s,y,z*s) for x,y,z in loop],.013,seg=6)


def bogie(part, zc, kind, facing=1):
    assert kind in ('DT71A','TR255','TR255A') and facing in (-1,1)
    motor, cab = kind=='DT71A', kind=='TR255'
    acc = _Acc()
    _side_frame(acc)
    A._cross_beams(acc)
    A._air_spring(acc)
    A._levelling(acc)
    A.mountings(acc,.990,pickup=not motor)
    for za in (A.AXLE_Z, -A.AXLE_Z):
        _box_body(acc, za)
        if motor or za<0:
            _keeper(acc,za)
        else:
            _pickup(acc,cab)
        A._wheelset(acc,za,motor,SEGS_WHEEL)
        A._brake_unit(acc,za)
        if motor:
            A._drive(acc,za)
        else:
            A._caliper(acc,za)
    if cab:
        A._parking(acc)
    base = Matrix.Translation(B(0,0,zc))
    if facing < 0:
        base = base @ Matrix.Scale(-1,4,Vector((0,1,0)))
    names = [P+FINISH.get(m,m) for m in acc.names]
    tris = sum(len(f.verts)-2 for f in acc.bm.faces)
    _copy(part.bm,acc.bm,lambda i:part.slot(names[i]),base,flip=facing<0)
    acc.bm.free()
    return tris
