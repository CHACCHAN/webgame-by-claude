"""
Stock BNR34 wheels: 18 x 9J five-spoke (slender, slightly swept spokes, gunmetal), 245/40R18 tyres (outer radius
0.33 as in the game's carSpecs; real 0.327), ventilated discs (front 324 mm, rear 300 mm) and gold four-pot Brembo
calipers at the rear of the front discs, two-pot at the rear.

Each wheel is built for the car's left side (outboard = +x) in its pivot's frame and mirrored for the right side.
The tyre, rim and disc hang under spin_*; the caliper under wheel_* (it does not turn).
"""
import math

import bmesh
import numpy as np

import car_common as CC
import hayate_kit as HK
import r34_kit as K

TRACK_F, TRACK_R = 1.48, 1.49
WHEELBASE = 2.665
R_TYRE = 0.33


# The exposed lip follows the tyre's 64-sided bead. Separate the painted face, turned edge and the
# dusty inner barrel in the existing rim atlas. A shared ring of vertices keeps each reflection smooth.
def rim(part):
    lip = [(0.245, 0.112), (0.244, 0.117), (0.242, 0.120), (0.238, 0.121), (0.234, 0.120),
           (0.231, 0.118), (0.228, 0.113), (0.223, 0.108), (0.219, 0.103)]
    part.lathe(lip[:5], 'rim_cut', (0, 0, 0), segments=64)
    part.lathe(lip[4:], 'rim', (0, 0, 0), segments=64)
    barrel = [lip[-1], (0.213, 0.082), (0.209, -0.103), (0.233, -0.112)]
    part.lathe(barrel, 'rim_barrel', (0, 0, 0), segments=64)
    # Face of the hub, rolled edge of the cap and its inset graphite centre.
    hub = [(0.077, 0.030), (0.077, 0.068), (0.072, 0.076), (0.065, 0.079),
           (0.039, 0.080), (0.033, 0.082), (0.030, 0.085)]
    part.lathe(hub, 'rim', (0, 0, 0), segments=32)
    part.lathe([hub[-1], (0.027, 0.086), (0.025, 0.084)], 'rim_cut', (0, 0, 0), segments=32)
    part.lathe([(0.025, 0.084), (0.022, 0.086), (0, 0.087)], 'rim_barrel', (0, 0, 0), segments=32)
    for i in range(5):
        th = 2 * math.pi * i / 5 + math.pi / 2
        spoke(part, th)
        # Five tapered seats between the spokes. The hex heads sit down in them.
        a = th + math.pi / 5
        y, z = 0.057 * math.cos(a), 0.057 * math.sin(a)
        seat = [(0.017, 0.076), (0.015, 0.082), (0.013, 0.083), (0.009, 0.080)]
        part.lathe(seat, 'rim_barrel', (0, y, z), segments=10)
        part.lathe([(0.010, 0.079), (0.010, 0.089), (0.0085, 0.091), (0, 0.091)],
                   'rim_cut', (0, y, z), segments=6, smooth=False)


def spoke(part, th0):
    """A shallow crown between two rolled edges, flaring into the hub and the rim seat.
    The sections run along the spoke and are joined around the back of the casting."""
    loops = []
    for t in (0, 0.09, 0.35, 0.76, 0.88, 0.96, 1):
        r = 0.057 + 0.168 * t
        w = 0.016 + 0.013 * (1 - t) ** 3 + 0.014 * t ** 12
        x = 0.074 + 0.020 * t + 0.015 * t ** 2
        depth = 0.027 - 0.007 * math.sin(t * math.pi)
        sweep = th0 + 0.115 * t ** 1.4
        profile = [(-w + 0.002, depth), (-w, 0.008), (-w + 0.0015, 0.0035), (-w + 0.005, 0.001),
                   (0, 0), (w - 0.005, 0.001), (w - 0.0015, 0.0035), (w, 0.008), (w - 0.002, depth)]
        loops.append([(x - d, r * math.cos(sweep + u / r), r * math.sin(sweep + u / r)) for u, d in profile])
    part.grid(np.array(loops), 'rim', closed_v=True, mats=lambda i, j: 'rim_barrel' if j == 8 else 'rim')


def _mirror(part):
    bmesh.ops.scale(part.bm, vec=(-1.0, 1.0, 1.0), verts=part.bm.verts)
    bmesh.ops.reverse_faces(part.bm, faces=part.bm.faces)


def build(mats, root, tex):
    """tyre, disc and caliper come from the shared kit (car_common: a profiled 245/40R18 with its own texture set,
    scored discs, gold four-pot calipers); the rim is this car's own"""
    mats['rim_barrel'] = K.material('rim_barrel', '#3b3b3d', metallic=0.47, roughness=0.61)
    mats['rim_cut'] = K.material('rim_cut', '#acafb3', metallic=0.74, roughness=0.35)
    out, made = [], []
    info = None
    for name, x, z in (('fl', TRACK_F / 2, WHEELBASE / 2), ('fr', -TRACK_F / 2, WHEELBASE / 2),
                       ('rl', TRACK_R / 2, -WHEELBASE / 2), ('rr', -TRACK_R / 2, -WHEELBASE / 2)):
        front = name[0] == 'f'
        pivot = K.empty(f'wheel_{name}', (x, R_TYRE, z), parent=root)
        spin = K.empty(f'spin_{name}', (0, 0, 0), parent=pivot)
        w = K.Part(f'wheel_{name}_turning')
        rim(w)
        t = HK.Mesh(f'tyre_{name}')
        # the bead sits inside the rim's lip (its crest at r 0.246 stays proud of the sidewall, as before)
        info = CC.tyre(t, R_TYRE, 0.228, 0.245, 0.207, grooves=4)
        rd = 0.162 if front else 0.150
        thick = 0.030 if front else 0.022
        CC.brake_disc(t, rd, 0.010, thick=thick, r_hat=0.088, hat=0.024, vented=True, seg=48)
        c = HK.Mesh(f'caliper_{name}')
        CC.caliper(c, rd, 0.010, thick=thick, kind='4pot', angle=-73.0, colour='cal_gold')
        if x < 0:
            _mirror(w)
            t, c = CC.turned(t), c.mirrored()
        out.append(('wheels', w.build(mats, parent=spin, sharp=50)))
        made.append(('wheels', t, spin))
        made.append(('calipers', c, pivot))
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '245/40R18 93W')
    for kind, mesh, parent in made:
        out.append((kind, CC.build(mesh, parent, mats)))
    return out
