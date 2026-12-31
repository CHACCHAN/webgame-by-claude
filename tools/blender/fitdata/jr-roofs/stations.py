"""Axles, AC ends, side grille and fittings on the RailFile.jp photographs.
Measure in the original 1,200 pixel view. One pixel is about 17 mm.
The 209 uses the estimated spacing of the original 0 series, not the
13.8 m of our game. Do not infer a change to the underframe from this.
"""

# id in ref/list.json, forward sign (towards the nose; motor cars:
# away from our raised pantograph), four axles, both ends of the hood,
# end with the ventilation grilles (-1 = image left), other features.
SIDES = [
    ('mu20', -1, (134, 258, 943, 1066), (531, 725),  1, [111, 1061]),
    ('mu21', -1, (134, 257, 942, 1065), (477, 670), -1, [140]),
    ('mu27',  1, (134, 257, 942, 1065), (475, 669), -1, [1090, 139]),
    ('c4384', -1, (169, 290, 932, 1053), (538, 730),  1, [108, 1044]),
    ('c4385', -1, (148, 271, 928, 1051), (478, 673), -1, [160]),
    ('c4387',  1, (147, 268, 910, 1031), (470, 662), -1, [1092, 157]),
    ('t370', -1, (134, 257, 941, 1065), (527, 767),  1, [75, 90, 270, 1058]),
    ('t371', -1, (134, 257, 943, 1066), (432, 672), -1, [714]),
    ('t379',  1, (134, 257, 941, 1065), (431, 671), -1, [1109, 929, 1125, 140]),
    ('k15', -1, (134, 257, 941, 1066), (527, 767),  1, [134, 1058]),
    ('k16', -1, (134, 257, 942, 1066), (433, 673), -1, [142]),
    ('k114',  1, (134, 257, 942, 1066), (433, 673), -1, [1067, 142]),
    ('k49', -1, (134, 258, 942, 1066), (527, 767),  1, [112, 311]),
    ('k48', -1, (134, 258, 942, 1066), (432, 673), -1, []),
    ('k40',  1, (134, 258, 943, 1066), (433, 673), -1, [1090, 890]),
    ('mt1049', -1, (134, 257, 942, 1065), (531, 724),  1, [111, 1060]),
    ('mt1047', -1, (134, 257, 942, 1065), (477, 669), -1, [140]),
    ('mt1040',  1, (134, 257, 943, 1066), (477, 670), -1, [1090, 140]),
    ('b420', -1, (134, 256, 943, 1065), (531, 725),  1, [109, 1060]),
    ('b422', -1, (134, 256, 943, 1065), (479, 673), -1, [139]),
    ('b429',  1, (134, 257, 943, 1066), (476, 670), -1, [1090, 140]),
    ('s1039', -1, (133, 257, 942, 1066), (527, 767),  1, [76, 92, 267, 1061]),
    ('s1034', -1, (134, 258, 942, 1065), (433, 672), -1, [715]),
    ('s1030',  1, (134, 257, 943, 1066), (433, 673), -1, [1109, 934, 1125, 137]),
    ('h1100', -1, (133, 256, 941, 1065), (528, 767),  1, [75, 91, 271, 309, 389]),
    ('h1105', -1, (134, 257, 942, 1066), (433, 672), -1, []),
    ('h1109',  1, (134, 257, 942, 1065), (433, 672), -1, [1125, 1109, 929, 891, 811, 233]),
]


def measure(key, forward, axles, hood, vent, fittings):
    wheelbase = 13.3 if key.startswith('c438') else 13.8
    a, b, c, d = axles
    origin = sum(axles) / 4
    scale = wheelbase * 2 / (c+d-a-b)

    def along(x):
        return forward * scale * (x-origin)

    lo, hi = hood
    return along((lo+hi)/2), scale*(hi-lo), forward*vent, [along(x) for x in fittings]


if __name__ == '__main__':
    print('source  AC centre, length, vent direction, fittings (m)')
    for row in SIDES:
        z, length, direction, stations = measure(*row)
        print(f'{row[0]:7} {z:+.3f} {length:.3f} {direction:+}  ', *(f'{x:+.3f}' for x in stations))
