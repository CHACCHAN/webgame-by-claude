"""
The GDB STI's wheels: 225/45R17 tyres on the stock 17 × 7.5J gold forged wheels (twelve slim spokes in six pairs), brake
discs and the Brembo calipers (four-pot front, two-pot rear). Built for the left side (+x outwards) and mirrored for
the right. Pivots at the wheel centres; tyre, rim and disc under spin_*, the caliper beside spin (it steers, it does
not roll).
"""
import math

import bmesh
from mathutils import Matrix, Vector

import raijin_kit as K
import raijin_shell as SH

R_TYRE = 0.320          # carSpecs wheelRadius (225/45R17: 0.317)
R_RIM = 0.2159          # 17 in bead seat
TRACK_F, TRACK_R = 1.485, 1.480
SEG = 48


def _lathe(part, mat, prof, seg=SEG, uv_v=None, u_tiles=12, flip=False, smooth=True, y=0., z=0.):
    """revolve a profile [(r, x)] about the wheel axis (game x); faces outwards when the profile runs inner → outer
    over the top (r increasing then decreasing ...)"""
    rows = []
    for k in range(seg + 1):
        a = 2 * math.pi * k / seg
        rows.append([(x, y + r * math.cos(a), z + r * math.sin(a)) for r, x in prof])
    uvs = None
    if uv_v is not None:
        uvs = [[(k / seg * u_tiles, uv_v[i]) for i in range(len(prof))] for k in range(seg + 1)]
    part.grid(rows, mat, smooth=smooth, uvs=uvs, flip=not flip)


def tyre(part):
    # profile: inner bead → inner sidewall → tread (with grooves) → outer sidewall → outer bead
    w = 0.1125
    p = [(R_RIM + 0.006, -0.094), (0.240, -0.106), (0.268, -w), (0.292, -0.108), (0.308, -0.098), (0.316, -0.088),
         (R_TYRE, -0.075)]
    vs = [0.02, 0.10, 0.20, 0.27, 0.32, 0.345, 0.36]
    # tread with four circumferential grooves (8 mm deep)
    grooves = (-0.048, -0.017, 0.017, 0.048)
    x = -0.075
    for g in grooves:
        for dx, r in ((-0.005, R_TYRE), (-0.004, R_TYRE - 0.008), (0.004, R_TYRE - 0.008), (0.005, R_TYRE)):
            p.append((r, g + dx))
            vs.append(0.36 + 0.28 * (g + dx + 0.075) / 0.15)
    p += [(R_TYRE, 0.075), (0.316, 0.088), (0.308, 0.098), (0.292, 0.108), (0.268, w), (0.240, 0.106), (R_RIM + 0.006, 0.094)]
    vs += [0.64, 0.655, 0.68, 0.73, 0.80, 0.90, 0.98]
    _lathe(part, 'tire', p, uv_v=vs)


def rim(part):
    """barrel, lip, the twelve spokes in six pairs, hub, nuts, cap"""
    # The cut flange reaches over the tyre's bead protector. A dull barrel catches much less light
    # through the spokes than the exterior face of the gold finish.
    lip = [(.227, .107), (.226, .111), (.224, .113), (.221, .114), (.218, .1135),
           (.214, .111), (.208, .106), (.201, .1)]
    _lathe(part, 'rim_cut', lip[:5], seg=64)
    _lathe(part, 'rim', lip[4:], seg=64)
    _lathe(part, 'rim_barrel', [lip[-1], (.195, .083), (.196, -.072), (.214, -.098)], seg=64)
    for k in range(6):
        for side in (-1, 1):
            _spoke(part, math.tau * k / 6, side)
    hub = [(.071, .035), (.071, .056), (.068, .063), (.062, .066), (.037, .066),
           (.031, .069), (.028, .071)]
    _lathe(part, 'rim', hub, seg=32)
    _lathe(part, 'rim_cut', [hub[-1], (.025, .072), (.023, .07)], seg=32)
    _lathe(part, 'rim_barrel', [(.023, .07), (.020, .072), (0., .073)], seg=32)
    for k in range(5):
        a = math.tau * (k + .5) / 5
        y, z = .050 * math.cos(a), .050 * math.sin(a)
        _lathe(part, 'rim_barrel', [(.014, .065), (.012, .0685), (.009, .067)], seg=12, y=y, z=z)
        _lathe(part, 'chrome', [(.0087, .066), (.0087, .076), (.007, .077), (0., .077)],
               seg=6, y=y, z=z, smooth=False)


def _spoke(part, a0, side):
    """A pair fans out at the barrel. The forged face rises between two rolled sides."""
    rows = []
    for t in (0., .15, .53, .875, 1.):
        r = .060 + .148 * t
        xf = .063 + .025 * t + .017 * t ** 2
        off = .008 + .046 * t
        hw = .0068 + .001 * t + .002 * (1 - t) ** 4 + .006 * t ** 13
        profile = [(-hw + .001, .024), (-hw, .005), (-hw + .001, .002),
                   (0., 0.), (hw - .001, .002), (hw, .005), (hw - .001, .024)]
        rows.append([(xf - d, r * math.cos(a0 + (side * off + u) / r),
                      r * math.sin(a0 + (side * off + u) / r)) for u, d in profile])
    part.grid(rows, 'rim', closed_u=True, flip=True,
              mats=lambda i, j: 'rim_barrel' if i == 6 else 'rim')


def disc(part, front):
    r = 0.163 if front else 0.150
    x0, x1 = -0.020, 0.008
    prof = [(0.085, x1), (r, x1), (r, x0), (0.085, x0)]
    _lathe(part, 'disc', prof, seg=32, flip=True)
    # hat
    part.cylinder('disc', (0.020, 0, 0), 0.080, 0.03, axis='x', segments=24)


def caliper(part, front):
    """Brembo block over the disc's edge, behind the axle (front) / ahead of it (rear), at the top"""
    r = 0.163 if front else 0.150
    ang = math.radians(150 if front else 30)   # from +z towards +y: 150° = rear and up
    w = 0.13 if front else 0.10                # along the disc's edge
    n = 6
    # a closed box bent along the disc: outer face, top, inner face, bottom
    seg = []
    for k in range(n + 1):
        a = ang + (k / n - 0.5) * w / r
        ry, rz = math.sin(a), math.cos(a)
        inner, outer = r - 0.040, r + 0.016
        seg.append([(0.045, inner * ry, inner * rz), (0.045, outer * ry, outer * rz), (-0.050, outer * ry, outer * rz),
                    (-0.050, inner * ry, inner * rz), (0.045, inner * ry, inner * rz)])
    part.grid(seg, 'brake', flip=False)
    for end in (0, n):
        q = seg[end][:4]
        part.face(q if end == 0 else list(reversed(q)), 'brake')


def build(root, mats):
    """four pivots with spin children; returns their names and triangle counts. Tyre, disc and caliper come from the
    shared kit (car_common: a profiled 225/45R17 with its own texture set, vented discs, gold four-pot calipers: behind
    the axle in front, ahead of it at the rear, as before); the rim is this car's own"""
    import car_common as CC
    import hayate_kit as HK
    count, pivots, made, info = {}, {}, [], None
    for name, x, z, front in (('fl', TRACK_F / 2, SH.FRONT_AXLE, True), ('fr', -TRACK_F / 2, SH.FRONT_AXLE, True),
                              ('rl', TRACK_R / 2, SH.REAR_AXLE, False), ('rr', -TRACK_R / 2, SH.REAR_AXLE, False)):
        pivot = K.empty(f'wheel_{name}', (x, R_TYRE, z), parent=root)
        spin = K.empty(f'spin_{name}', (0, 0, 0), parent=pivot)
        roll = K.Part(f'wheel_{name}_rim')
        rim(roll)
        t = HK.Mesh(f'tyre_{name}')
        # the bead sits inside the rim's lip (its crest at r 0.226 stays proud of the sidewall)
        info = CC.tyre(t, R_TYRE, R_RIM - 0.008, 0.225, 0.188, grooves=4)
        rd = 0.163 if front else 0.150
        thick = 0.028 if front else 0.020
        CC.brake_disc(t, rd, 0.004, thick=thick, r_hat=0.082, hat=0.036, vented=True, seg=48)
        c = HK.Mesh(f'caliper_{name}')
        CC.caliper(c, rd, 0.004, thick=thick, kind='4pot', angle=-60.0 if front else 60.0, colour='cal_gold')
        if x < 0:
            _mirror_x(roll)
            t, c = CC.turned(t), c.mirrored()
        count[name] = roll.tris() + t.tris() + c.tris()
        roll.build(spin, mats, sharp=54.0)
        made.append((t, spin))
        made.append((c, pivot))
        pivots[name] = pivot
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '225/45R17 91W')
    for mesh, parent in made:
        CC.build(mesh, parent, mats)
    return pivots, count


def _mirror_x(part):
    bmesh.ops.scale(part.bm, vec=(-1, 1, 1), verts=part.bm.verts)
    bmesh.ops.reverse_faces(part.bm, faces=part.bm.faces)
