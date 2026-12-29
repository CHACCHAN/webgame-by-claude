"""MoHa E233 PS33D, fitted on T37, 103, 110 and a close view.

See fitdata/e233/gear. The supports on the end side carry a second
insulator. Two pairs of contact strips share curved approach horns.
The roof cables, links behind the main tube and stowage trajectory
are estimates. Only the 5 m working pose is delivered.
"""
import e231_roof as R
from jr_single_arm import Assembly, linkage, solve

FRAME, STEEL, DARK = R.METAL, R.AC, R.DARK
WHITE, LIGHT = R.INSUL, R.LIGHT
SHAFT, LOWER, UPPER, HEAD = 3.77585, 1.25551, 1.47584, .11449
FOLDED, WORK, PITCH = 3.945, 5.000, .24604
STATION = (-7.18188, -1)
FAR, NEAR, HALF = -.6676, .6279, .5411


def pivots(height):
    # Head drift towards the car end in the last 63 cm is inferred
    # from the folded envelope and clearance above the main shaft.
    return solve(height,SHAFT,LOWER,UPPER,HEAD,FOLDED,.2234399,.0574601,.63)


def _base(a):
    mm, z, plate = a.mm, a.z, a.plate
    a.group('plinths')
    for sign in (-1,1):
        x = sign*HALF
        # Cover the web with a pressed sheet, with two separate sockets
        # and four studs on the base of each insulator.
        plate(STEEL, x,3.606,-.020,.318,.041,2.102)
        for u in (FAR,NEAR):
            plate(LIGHT,x,3.632,u,.188,.017,.243)
            for j in (-1,1):
                for k in (-1,1):
                    R.cyl(mm,STEEL,(x+j*.068,3.64,z(u+.089*k)),(x+j*.068,3.675,z(u+.089*k)),
                          .017,seg=6,caps=(False,True))
            R.lathe(mm,FRAME,(x,3.641,z(u)),(0,1,0),
                    [(.049,0),(.046,.026),(.033,.027),(.042,.046),(.067,.055),
                     (.067,.066),(.034,.078),(.031,.091),(.043,.093),(.043,.109)],
                    seg=10,cap0=False,mats=[FRAME]*2+[WHITE]*5+[FRAME]*2)
            if u<0:
                R.lathe(mm,FRAME,(x,3.741,z(u)),(0,1,0),
                        [(.032,0),(.032,.022),(.057,.032),(.057,.045),(.034,.053),
                         (.057,.061),(.057,.073),(.032,.081),(.032,.101),(.0,.101)],
                        seg=10,cap0=False,mats=[DARK]+[WHITE]*6+[DARK]*2)
    a.group('frame')
    # Stringers, centre box, shaft pedestals, air lines and stops.
    for sign in (-1,1):
        x = sign*.288
        plate(FRAME,x,3.706,-.063,.050,.052,1.494)
        plate(FRAME,x,3.739,.006,.068,.064,.123)
        a.pin(FRAME,x-.036,x+.036,SHAFT,0,.039)
        R.beam(mm,STEEL,(x,3.710,z(NEAR-.049)),(sign*.464,3.769,z(NEAR)),.064,.027)
        plate(STEEL,sign*.50,3.769,NEAR,.188,.029,.116)
        R.cyl(mm,FRAME,(sign*HALF,3.748,z(NEAR)),(sign*HALF,3.797,z(NEAR)),
              .024,seg=6,caps=(False,True))
        for u in (.522,-.448):
            R._ubolt(mm,FRAME,sign*.311,3.712,z(u),.062,.098,.0055,along_z=True,seg=5)
    for u in (.421,-.501):
        # The drawbar sweeps above the rear tie when lowering the pan.
        plate(FRAME,0,3.664 if u < 0 else 3.690,u,.606,.043,.095)
    for sign in (-1,1):
        plate(FRAME,sign*.431,3.717,FAR,.322,.026,.112)
        R.beam(mm,FRAME,(sign*.447,3.716,z(FAR)),(sign*.291,3.703,z(-.449)),.067,.028)
    plate(STEEL,0,3.696,.333,.418,.036,.192)
    plate(FRAME,0,3.701,.570,.252,.066,.224)
    plate(STEEL,-.136,3.719,.404,.145,.052,.111)
    R.beam(mm,FRAME,(-.16,3.733,z(.227)),(-.16,3.808,z(.132)),.048,.026)
    R.beam(mm,FRAME,(-.16,3.808,z(.132)),(-.16,3.777,z(.11)),.024,.023)
    # Air cylinder with a small dark cover over its inspection slot.
    plate(FRAME,.36,3.703,-.922,.253,.032,.317)
    R.lathe(mm,LIGHT,(.36,3.712,z(-.922)),(0,1,0),
            [(.121,0),(.121,.190),(.117,.202),(0,.202)],seg=18,cap0=False)
    plate(DARK,.412,3.785,-.813,.082,.102,.018)


def _feeds(a):
    mm, z, plate = a.mm, a.z, a.plate
    a.group('feeds')
    for sign in (-1,1):
        # Two conductors on one side, one on the other. The visible
        # end of the roof houses a drop into the car-end junction.
        for index in range(2 if sign>0 else 1):
            x = sign*(1.026+.073*index)
            y = R.roof_profile_y(x)+.054
            end = -.94-.223*index if sign>0 else -.268
            a.rod(LIGHT,x,y,-2.414,y,end,.021)
            R.cyl(mm,FRAME,(x,y,z(-2.44)),(x,y,z(-2.38)),.023,seg=7)
            for u in (-2.1,-1.48,end-.044):
                plate(FRAME,x,y-.027,u,.062,.067,.024)
                a.rod(STEEL,x,y,u-.01,y,u+.01,.026)
            if sign>0:
                u = -.477-.258*index
                path = [(x,y,end),(x,y+.023,end+.068),(.936,y+.042,end+.116),
                        (.815,3.634,u-.055),(.759,3.679,u),(.554,3.711,u),(.47,3.717,u)]
            else:
                path = [(x,y,end),(-.983,y+.02,-.194),(-.874,3.584,-.152),
                        (-.842,3.60,-.055),(-.843,3.6,.17),(-.759,3.64,.33),(-.545,3.73,.621)]
            R.tube(mm,DARK,[(xx,h,z(u)) for xx,h,u in path],.013,seg=7)
            R.tube(mm,FRAME,[(xx,h,z(u)) for xx,h,u in path[:3]],.019,seg=7)
    plate(FRAME,.459,3.716,-.553,.065,.026,.391)
    R.tube(mm,LIGHT,[(-.855,3.592,z(-2.401)),(-.854,3.596,z(-1.572)),
                     (-.820,3.636,z(-1.514)),(.229,3.643,z(-1.512)),
                     (.332,3.666,z(-1.45)),(.359,3.767,z(-1.03))],.011,seg=6)
    for x in (-.788,.213):
        plate(STEEL,x,3.625,-1.513,.047,.067,.061)


def _shoes(a, height, hu):
    mm,z,plate = a.mm,a.z,a.plate
    a.group('shoes')
    for sign in (-1,1):
        u = hu+sign*.5*PITCH
        # Split running surfaces. The polished twin rows curl down
        # independently either side of the single round horn.
        plate(FRAME,0,height-.044,u,1.220,.026,.078)
        for slot in (-1,1):
            v = u+slot*.025
            plate(STEEL,0,height-.014,v,1.083,.028,.034)
            for side in (-1,1):
                edge = [(side*x,height-y,z(v)) for x,y in
                        ((.539,.014),(.601,.015),(.646,.020),(.681,.037),(.702,.062))]
                R.tube(mm,STEEL,edge,.013,seg=6,scale=(1.27,1),n0=(0,0,1))
        for side in (-1,1):
            plate(DARK,side*.515,height-.040,u,.058,.037,.072)
    a.group('horns')
    for side in (-1,1):
        for sign in (-1,1):
            u = hu+sign*.5*PITCH
            R.tube(mm,FRAME,[(side*x,height-y,z(u)) for x,y in
                   ((.565,.035),(.671,.034),(.716,.045),(.771,.074),
                    (.817,.124),(.898,.215),(.972,.301))],.011,seg=7)


def pantograph(part, zc, knee=-1, height=WORK, groups=None):
    a = Assembly(part,zc,knee,groups)
    joints = pivots(height)
    _base(a)
    _feeds(a)
    linkage(a,joints,SHAFT,PITCH,FRAME,STEEL,DARK,FRAME,lower_radius=.029)
    _shoes(a,height,joints[2])
    return a.finish()
