"""Airfield operations 4x4. Full wheel openings, two rows of checkerboard,
a tall glazed greenhouse and a low amber light bar. The engine is at -X."""
import math

import prop_kit as K


def build(m, s):
    paint = s['yellow']
    trim, void = s['trim'], s['black']

    def width(x):
        return 1.116 - 0.20*max(0, abs(x)-2.15) - 0.023*max(0, abs(x)-2.39)

    def belt(x):
        return 1.297 + 0.018*x - 0.145*max(0, -1.21-x) - 0.42*max(0, abs(x)-2.395)

    # Run a succession of half-ellipses through the arches, closing each
    # sill against a narrow frame behind the wheel wells.
    m.box(trim, -2.44, 2.415, 0.304, 0.885, -0.9, 0.9, 0.063)
    stations = [(-2.494, 0.434), (-2.465, 0.415), (-2.396, 0.383), (-2.24, 0.38)]
    for axle in (-1.68, 1.68):
        for i in range(13):
            a = i*math.pi/12
            stations.append((axle-0.503*math.cos(a), 0.38+0.562*math.sin(a)))
        if axle < 0:
            stations.extend([(-1.125, 0.38), (0, 0.38), (1.125, 0.38)])
    stations.extend([(2.254, 0.38), (2.39, 0.38), (2.452, 0.4), (2.488, 0.446)])
    rings = []
    for x, lower in stations:
        w = width(x)
        y = belt(x)
        row = [(0.89, lower), (w-0.036, lower), (w-0.012, lower+0.034),
               (w, 0.989), (w-0.008, y-0.091), (w-0.03, y-0.044),
               (w-0.104, y-0.012), (w-0.299, y+0.002), (0.632, y+0.033)]
        rings.append([(x, yp, zp) for zp, yp in row] + [(x, yp, -zp) for zp, yp in reversed(row)])
    m.loft(paint, rings)

    # Wheel wells, pressed flares and rear stone guards.
    for hand in (-1, 1):
        for axle in (-1.68, 1.68):
            rings = []
            for i in range(15):
                a = i*math.pi/14
                x, y = axle-0.504*math.cos(a), 0.378+0.562*math.sin(a)
                rings.append([(x-d*math.cos(a), y+d*math.sin(a), hand*z) for d, z in
                              [(-0.016, 0.91), (-0.016, 1.211), (-0.006, 1.223), (0.052, 1.22),
                               (0.084, 1.158), (0.087, 1.095), (0.051, 1.062)]])
            m.loft(trim, rings)
            z = 1.073*hand
            m.box(trim, axle+0.456, axle+0.51, 0.164, 0.474, z-0.143, z+0.143, 0.013, 1)
        z = 1.095*hand
        m.box(trim, -1.226, 1.22, 0.296, 0.469, z-0.044, z+0.044, 0.017, 1)
        m.box(s['brushed'], -1.161, 1.092, 0.291, 0.326, z-0.093, z+0.093, 0.014, 1)
        m.box(trim, -1.125, 1.049, 0.323, 0.34, z-0.08, z+0.08)

    # The greenhouse narrows on three axes. Mark the rakes along the glass so
    # each seal lies on its own plane, including the two sweeping windshields.
    def window(t):
        return -1.178+0.687*t, 2.401-0.175*t, 1.268+0.724*t, 1.016-0.137*t

    def ring(t):
        left, right, y, z = window(t)
        corner = 0.114
        return [(x, y, d) for x, d in K.rounded_rect((right+left)/2, 0, right-left, 2*z, corner, 3)]

    m.loft(s['glass'], [ring(0), ring(0.51), ring(1)])
    m.loft(paint, [[(x, y, z) for x, z in K.rounded_rect((a+b)/2, 0, b-a, 2*w, 0.124, 3)]
                   for y, w, a, b in [(1.957, 0.908, -0.538, 2.25), (1.995, 0.934, -0.539, 2.257),
                                      (2.039, 0.911, -0.515, 2.236), (2.084, 0.747, -0.408, 2.147)]])

    def pillar(hand, lo, hi, mat, outer=0.027):
        sections = []
        for t, (a, b) in ((-0.039, lo), (0.994, hi)):
            _, _, y, z = window(t)
            height = y+min(0, t)*0.45
            sections.append([(a, height, hand*(z-0.105)), (a, height, hand*(z+outer-0.018)),
                             (a+0.02, height, hand*(z+outer)), (b-0.02, height, hand*(z+outer)),
                             (b, height, hand*(z+outer-0.018)), (b, height, hand*(z-0.105))])
        m.loft(mat, sections)

    for h in (-1, 1):
        pillar(h, (-1.197, -0.974), (-0.52, -0.37), paint, 0.054)
        pillar(h, (0.272, 0.42), (0.323, 0.48), trim)
        pillar(h, (1.349, 1.474), (1.337, 1.485), trim)
        pillar(h, (2.155, 2.402), (2.033, 2.25), paint, 0.05)
        m.cyl(trim, (-1.127, 1.301, 1.036*h), (2.28, 1.366, 1.026*h), 0.021, seg=6)
        m.cyl(trim, (-0.441, 1.949, 0.913*h), (2.1, 1.949, 0.913*h), 0.019, seg=6)
        # Slender, inset door lines. The two rows of checks follow the taper.
        for x0, x1, end in [(-1.109, -1.068, 0.496), (0.307, 0.339, 0.496), (1.185, 1.399, 0.897)]:
            m.tube(trim, [(x0, end, 1.109*h), (x1, 0.978, 1.119*h),
                          (x1, 1.192, 1.111*h), (x1, belt(x1)-0.038, 1.091*h)], 0.006, 4)
        for x in (0.049, 1.112):
            m.box(trim, x-0.115, x+0.097, 0.849, 0.934, h*1.102-0.027, h*1.102+0.027, 0.021, 1)
            m.box(s['brushed'], x-0.107, x+0.072, 0.882, 0.92, h*1.136-0.014, h*1.136+0.014, 0.011, 1)
        # End at the cowl, where the hood falls away. 2–4 mm proud of the
        # paint to keep the two surfaces separate in the quantised mesh.
        for i in range(29):
            x = -1.09+i*0.11
            y0 = 0.956+0.11*(i % 2)

            def check(u, y):
                z = 1.116-0.008*max(0, y-0.989)/(belt(u)-1.08)
                return u, y, h*(z+0.003)

            m.quad(void, [check(x, y0), check(x+0.11, y0), check(x+0.11, y0+0.11),
                          check(x, y0+0.11)], flip=h < 0)
        # Door mirrors and roof rack.
        m.cyl(trim, (-0.929, 1.294, h*1.022), (-0.976, 1.411, h*1.249), 0.043, seg=7)
        m.box(trim, -1.072, -0.928, 1.345, 1.542, h*1.28-0.149, h*1.28+0.149, 0.047)
        m.box(s['chrome'], -0.964, -0.917, 1.379, 1.511, h*1.286-0.119, h*1.286+0.119, 0.019, 1)
        m.tube(trim, [(-0.341, 2.048, h*0.708), (-0.206, 2.145, h*0.708),
                      (1.861, 2.145, h*0.708), (2.068, 2.054, h*0.708)], 0.038, 7)


    # The raised centre of the hood tapers away at the radiator.
    stamp = []
    for x, lift in [(-2.418, 0.0), (-2.331, 0.017), (-2.14, 0.028), (-1.459, 0.053),
                    (-1.243, 0.047), (-1.179, 0.015)]:
        w = 0.68+0.091*(x+2.24)
        y = belt(x)+0.033
        curve = [(w, -0.046), (w-0.037, -0.011), (w-0.102, lift-0.003), (w-0.148, lift)]
        stamp.append([(x, y+d, z) for z, d in curve] + [(x, y+d, -z) for z, d in reversed(curve)])
    m.loft(paint, stamp)
    for h in (-1, 1):
        m.tube(trim, [(x, belt(x)+0.002, h*(width(x)-0.256)) for x in
                      (-2.38, -2.22, -1.89, -1.214)], 0.005, 4)
    # Weather strips, windscreen cowl, wipers and rear stop-light visor.
    m.box(trim, -1.255, -1.102, 1.278, 1.355, -0.924, 0.924, 0.026, 1)
    for x in (-0.442, 0.388):
        m.cyl(trim, (-1.151, 1.341, x-0.331), (-1.094, 1.402, x+0.3), 0.012, seg=5)
        m.cyl(trim, (-1.167, 1.314, x-0.293), (-1.125, 1.373, x), 0.014, seg=5)
    m.box(trim, 2.205, 2.427, 1.953, 2.007, -0.889, 0.889, 0.021, 1)
    m.box(s['stop'], 2.42, 2.437, 1.96, 1.995, -0.26, 0.26)
    m.cyl(trim, (2.331, 1.412, -0.107), (2.426, 1.412, -0.107), 0.037, seg=8)
    m.cyl(trim, (2.409, 1.412, -0.107), (2.378, 1.52, 0.599), 0.016, seg=5)

    for h in (-1, 1):
        m.cyl(s['brushed'], (0.016, 2.14, h*0.674), (0.024, 2.054, h*0.642), 0.045, seg=6)
    # Air intake between projector lights. The cladding wraps both ends.
    m.box(trim, -2.581, -2.237, 0.30, 0.711, -1.144, 1.144, 0.081)
    m.box(void, -2.587, -2.552, 0.421, 0.599, -0.569, 0.569, 0.016, 1)
    m.box(s['brushed'], -2.572, -2.292, 0.259, 0.383, -0.709, 0.709, 0.053, 1)
    m.box(s['iron'], -2.54, -2.451, 0.671, 1.091, -0.634, 0.634, 0.034)
    m.box(void, -2.55, -2.47, 0.709, 1.048, -0.593, 0.593, 0.027, 1)
    for y in (0.773, 0.84, 0.907, 0.974):
        m.box(s['brushed'], -2.559, -2.537, y-0.008, y+0.008, -0.59, 0.59)
    for h in (-1, 1):
        z = h*0.836
        m.box(trim, -2.541, -2.37, 0.74, 1.039, z-0.223, z+0.223, 0.052)
        m.box(s['lamp'], -2.552, -2.48, 0.778, 1.011, z-0.192, z+0.192, 0.031)
        for b in (0.757, 0.901):
            m.cyl(s['chrome'], (-2.537, 0.895, b*h), (-2.563, 0.895, b*h), 0.078, seg=10)
            m.cyl(s['lamp'], (-2.558, 0.895, b*h), (-2.574, 0.895, b*h), 0.059, seg=10)
        m.box(s['amber'], -2.554, -2.385, 0.816, 0.982, h*1.032-0.027, h*1.032+0.027, 0.017, 1)
        m.box(s['iron'], -2.59, -2.536, 0.426, 0.594, z-0.163, z+0.163, 0.027, 1)
        m.cyl(s['lamp'], (-2.583, 0.514, z), (-2.601, 0.514, z), 0.068, seg=10)

    # Liftgate, inset number plate, reflectors and hitch.
    m.box(trim, 2.245, 2.578, 0.287, 0.628, -1.148, 1.148, 0.068)
    m.box(trim, 2.47, 2.497, 0.736, 1.072, -0.345, 0.345, 0.011, 1)
    m.box(s['white'], 2.489, 2.506, 0.758, 0.955, -0.225, 0.225, 0.006, 1)
    m.box(s['brushed'], 2.485, 2.538, 1.036, 1.114, -0.474, 0.474, 0.022, 1)
    m.box(s['iron'], 2.291, 2.615, 0.209, 0.31, -0.099, 0.099, 0.014, 1)
    for h in (-1, 1):
        z = h*0.924
        m.box(trim, 2.354, 2.504, 0.66, 1.284, z-0.158, z+0.158, 0.048)
        m.box(s['stop'], 2.381, 2.516, 0.686, 1.257, z-0.14, z+0.14, 0.037)
        for y, role in ((0.815, 'lamp'), (1.169, 'amber')):
            m.box(s[role], 2.411, 2.524, y-0.044, y+0.044, z-0.109, z+0.109, 0.018, 1)
        m.box(s['stop'], 2.566, 2.589, 0.425, 0.499, z-0.148, z+0.148, 0.011, 1)

    # Amber covers over six reflectors. The vehicles are parked with lamps off.
    m.box(trim, -0.21, 0.159, 2.135, 2.197, -0.821, 0.821, 0.025, 1)
    m.box(s['amber'], -0.186, 0.138, 2.183, 2.299, -0.805, 0.805, 0.05)
    m.box(s['brushed'], -0.171, 0.129, 2.281, 2.307, -0.746, 0.746, 0.012, 1)
    for i in range(-2, 3):
        m.box(trim, -0.193, 0.144, 2.186, 2.285, 0.262*i-0.012, 0.262*i+0.012)
