"""
L0 series: what is under the body: articulated Jacobs bogies tucked cleanly inside the aerodynamic lower hull envelope
(no protruding side blocks), with compact recessed support wheel pods touching y = 0 below 150 km/h (the game lifts
the model by 0.1 m above that when levitating) and a smooth continuous underbelly floor between bogies.
"""
import train_kit as K
import l0_shape as S

P = 'l0_'
BOGIE_LEN = 3.8
# Tucked cleanly inside the lower hull envelope (body keel bot=0.42, lower tuck |x|~1.20) so nothing juts out sideways
CRYO = (0.72, 1.06, 0.26, 0.46)            # x0, x1, y0, y1 of recessed superconducting bogie housing
TYRE_R = 0.21
TYRE_W = 0.16
TYRE_X = 0.52
TYRE_Z = 1.10


def bogie(part, zc):
    """one low-profile articulated bogie centred at zc (car frame), cleanly tucked beneath the hull"""
    h = BOGIE_LEN / 2
    # recessed central bogie beam
    part.box(P + 'frame', -0.76, 0.76, 0.22, 0.42, zc - h + 0.35, zc + h - 0.35, bevel=0.04)
    for s in (1, -1):
        x0, x1, y0, y1 = CRYO
        a, b = sorted((s * x0, s * x1))
        part.box(P + 'cryostat', a, b, y0, y1, zc - h, zc + h, bevel=0.06, segments=3)
        # compact rubber support wheels tucked under the belly (resting at y = 0 at low speed)
        for e in (-1, 1):
            z = zc + e * TYRE_Z
            part.cylinder(P + 'tyre', (s * TYRE_X, TYRE_R, z), TYRE_R, TYRE_W, axis='x', segments=20)
            part.cylinder(P + 'hub', (s * (TYRE_X + TYRE_W / 2 + 0.004), TYRE_R, z), TYRE_R * 0.52, 0.010, axis='x',
                          segments=16)
            part.box(P + 'frame', s * (TYRE_X - 0.04) - 0.05, s * (TYRE_X - 0.04) + 0.05, TYRE_R, 0.42,
                     z - 0.06, z + 0.06)


def underfloor(part, kind):
    """the bogies a car carries (the middle car carries the two under its joints) and its smooth belly floor"""
    if kind == 'end':
        bogie(part, S.BOGIE_FRONT)
        z0, z1 = S.JOINT_END + 2.2, S.BOGIE_FRONT - BOGIE_LEN / 2 - 0.05
        part.box(P + 'floor', -0.95, 0.95, 0.36, 0.45, z0, z1, bevel=0.03)
        part.box(P + 'floor', -0.78, 0.78, 0.36, 0.45, S.BOGIE_FRONT + BOGIE_LEN / 2 + 0.05, S.NOSE_TIP - 3.2, bevel=0.03)
    else:
        for zc in (-S.JOINT_MID, S.JOINT_MID):
            bogie(part, zc)
        part.box(P + 'floor', -0.95, 0.95, 0.36, 0.45, -S.JOINT_MID + 2.1, S.JOINT_MID - 2.1, bevel=0.03)


def add_materials(m):
    m.add(P + 'frame', '#2c2f34', roughness=0.62)
    m.add(P + 'cryostat', '#484c52', metallic=0.65, roughness=0.45)
    m.add(P + 'tyre', '#151515', roughness=0.9)
    m.add(P + 'hub', '#9aa0a6', metallic=0.85, roughness=0.32)
    m.add(P + 'floor', '#3a3d42', roughness=0.78)
