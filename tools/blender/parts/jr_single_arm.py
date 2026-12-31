"""Articulation shared by the PS33D and PS33H models.

Metres in car coordinates. Positive u runs from the knee end towards
the middle of the car. The export has fixed joints at a 5 m contact.
Build the near half on +x, then turn the assembly to the observed end.
"""
import math

import roof_n1000 as R


def solve(height, shaft, lower, upper, head, folded, offset, travel, run):
    """Intersect the constant-length arms on the car-end side."""
    if not folded <= height <= 5.65:
        raise ValueError(height)
    dx = offset + travel * min(1., (height-folded)/run)
    dy = height - head - shaft
    d = math.hypot(dx, dy)
    along = .5*(d*d + lower**2 - upper**2)/d
    rise = math.sqrt(lower**2-along**2)
    return (dx*along-dy*rise)/d, shaft+(dy*along+dx*rise)/d, dx, height-head


class Assembly:
    def __init__(self, part, zc, knee, groups=None):
        if knee not in (-1,1):
            raise ValueError(knee)
        self.mm = R._Mesh(part)
        self.zc, self.knee, self.groups = zc, knee, groups
        self.v0, self.f0 = len(part.bm.verts), len(part.bm.faces)

    def group(self, name):
        if self.groups is not None:
            self.groups[name] = len(self.mm.bm.faces)

    def z(self, u):
        return self.zc-self.knee*u

    def plate(self, mat, x, y, u, w, h, d):
        z = self.z(u)
        R.box(self.mm, mat, x-w/2, x+w/2, y-h/2, y+h/2, z-d/2, z+d/2)

    def pin(self, mat, x0, x1, y, u, r, seg=10):
        R.cyl(self.mm, mat, (x0, y, self.z(u)), (x1, y, self.z(u)), r, seg=seg)

    def rod(self, mat, x, y, u, y1, u1, r, seg=8):
        R.cyl(self.mm, mat, (x,y,self.z(u)), (x,y1,self.z(u1)), r, seg=seg, caps=(False,False))

    def finish(self):
        if self.knee < 0:
            for v in list(self.mm.bm.verts)[self.v0:]:
                v.co.x = -v.co.x
            for face in list(self.mm.bm.faces)[self.f0:]:
                face.normal_flip()
        return self.mm.tris


def linkage(assembly, joints, shaft, pitch, frame, bright, carbon, top_colour, lower_radius=.0255):
    """The side rods maintain a level contact shoe as the tubes fold."""
    mm, group, z = assembly.mm, assembly.group, assembly.z
    plate, pin, rod = assembly.plate, assembly.pin, assembly.rod
    ku,ky,hu,hy = joints
    group('shaft')
    pin(frame, -.362, .362, shaft, 0, .031)
    pin(bright, .009, .098, shaft, 0, .047)
    pin(frame, .129, .191, shaft, 0, .042)
    for side in (-1,1):
        pin(frame, side*.351, side*.367, shaft, 0, .036, seg=6)

    group('lower')
    rod(frame, .052, shaft, 0, ky, ku, lower_radius, 12)
    rod(bright, .052, shaft, 0, shaft+.15*(ky-shaft), .15*ku, .031, 10)

    group('knee')
    pin(frame, -.125, .178, ky, ku, .032)
    pin(bright, .004, .096, ky, ku, .041)
    pin(bright, -.092, -.014, ky, ku, .038)
    for side in (-1, 1):
        x = .190 if side == 1 else -.134
        pin(frame, x, x+.016*side, ky, ku, .021, seg=6)
    pin(bright, .165, .199, ky, ku, .029)

    group('upper')
    rod(top_colour, -.052, ky, ku, hy, hu, .0195, 12)
    rod(frame, -.052, ky, ku, ky+.068*(hy-ky), ku+.068*(hu-ku), .024, 10)

    group('knee cranks')
    # The two lower pivots sit on the near side of the knee. They stay
    # displaced by the same vector from their matching ends at the frame
    # and head, which keeps each tie-rod at its original length.
    for x, offset, drop in ((.180, -.093, .083), (.225, .054, .009)):
        R.beam(mm, frame, (x,ky,z(ku)), (x,ky-drop,z(ku+offset)), .021, .021)
        pin(frame, x-.016, x+.016, ky-drop, ku+offset, .018)
    pin(frame, .175, .238, ky, ku, .022)
    pin(frame, .164, .203, shaft-.083, -.093, .018)
    R.beam(mm, frame, (.18,shaft,z(0)), (.18,shaft-.083,z(-.093)), .021, .023)

    group('drawbar')
    rod(frame, .180, shaft-.083, -.093, ky-.083, ku-.093, .0095)
    group('balance')
    rod(bright, .225, ky-.009, ku+.054, hy-.009, hu+.054, .007)

    group('carrier')
    pin(frame, -.414, .414, hy, hu, .024)
    pin(bright, -.103, .002, hy, hu, .035)
    R.beam(mm, frame, (.225,hy,z(hu)), (.225,hy-.009,z(hu+.054)), .018, .019)
    pin(frame, .204, .246, hy-.009, hu+.054, .016)
    for x in (-.394,.394):
        pin(bright, x-.018, x+.018, hy, hu, .031)
        plate(frame, x, hy+.009, hu, .049, .024, .30)
        for s in (-1,1):
            plate(frame, x, hy+.032, hu+s*.5*pitch, .061, .039, .080)
            plate(carbon, x, hy+.052, hu+s*.5*pitch, .078, .013, .072)
