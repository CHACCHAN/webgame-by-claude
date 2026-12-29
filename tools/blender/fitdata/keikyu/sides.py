"""Measure the two original end cars and one trailer on the RailFile side
views. Read the points in the unchanged 1200-pixel files in ref/list.json.
No image data needed. The side photos are line scans (the track and
background stretch), so estimate along-track and vertical scales separately.
"""
from statistics import mean, pstdev

# Image coordinates left to right. Axle centres, middle door, top edge
# and bottom step of the three doorways, drawn clear aperture of the first
# window, near end of the body. A positive direction has the cab on the right.
# Save at the resolution at which we took the observations.
CARS = {
    'c1017a': (-1, (143,279,921,1057), (249.5,600.5,951), (174,294), (183,241),
               (84,117), (138,161), (347,503), (1048,1148)),
    'c1018a': (1, (143,279,921,1057), (249,600.5,951), (173,293), (182,241),
               None, None, (697,854), (52,152)),
    # End of the same eight-car train, 2019 before the refit.
    # Tps is compared to the Tpu as both pickup cars face the same way.
    'c1023a': (1, (143,279,921,1057), (249.5,600.5,951), (174,294), (183,242),
               None, None, (697,854), (52,152)),
    'c1024a': (1, (143,279,921,1057), (249.5,600.5,951), (174,294), (183,242),
               (1083,1116), (1039,1062), (697,853), (52,152)),
    'c1401a': (-1, (143,279,921,1057), (249.5,600.5,951), (161,281), (169,229),
               (84,117), (138,161), (347,503), (1048,1148)),
    'c1401b': (1, (143,279,921,1057), (249,600,950.5), (170,290), (178,238),
               (1083,1116), (1039,1062), (697,853), (52,152)),
    'c1404a': (1, (143,279,921,1057), (249.5,600,950.5), (161,281), (169,229),
               (1083,1116), (1039,1062), (697,853), (52,152)),
    'c1404b': (-1, (142,278,921,1057), (249,599.5,950.5), (169,290), (178,237),
               (83,116), (138,161), (346,503), (1047,1147)),
}
# At the crown, at the wiper cover, the bottom tuck, and three corners
# of the white skirt. Centre of the lower coupler opening is not visible.
# Body side, from the top: red/ivory cut, lower cut, bottom red edge.
PROFILE = {
    'c1401a': ((52, 130), (33, 243), (38, 294), (41, 297), (43, 344), (66, 341), (160,239,294)),
    'c1401b': ((1148, 128), (1166, 238), (1161, 303), (1159, 303), (1156, 345), (1134,341), (168,248,302)),
    'c1404a': ((1147, 130), (1167, 243), (1162, 294), (1159,297), (1157,344), (1134,341), (160,239,294)),
    'c1404b': ((52, 124), (33, 238), (39, 302), (41, 303), (43, 345), (66,341), (167,248,302)),
}


def dimensions():
    measurements = {}
    for k, (side, axes, doors, (top, step), glass, crew, small, large, end) in CARS.items():
        # The articulated model and the bogie module use 12 m between
        # pivots. Cross-check this estimate on the 17.5 m trailer and
        # the car's 1.30 m door and 2.10 m wheelbase before keeping it.
        centre = mean(axes)
        scale = (mean(axes[2:])-mean(axes[:2]))/12
        if k == 'c1018a':
            print('trailer: body, door, truck', round((1168-32)/scale, 3),
                  round(85/scale, 3), round((axes[1]-axes[0])/scale, 3))

        def z(x):
            return side*(x-centre)/scale

        def y(v):
            return 1.14+(step-v)*1.85/(step-top)

        def take(key, *values):
            measurements.setdefault(key, []).append(values)
        take('door centres', z(doors[1]), abs(z(doors[0])), abs(z(doors[-1])))
        take('door height scale', (step-top)/1.85)
        take('glazing', *map(y, glass))
        for kind, interval in [('crew', crew), ('small', small), ('between', large), ('end', end)]:
            if interval:
                a, b = sorted(map(z, interval))
                take(kind, a, b, b-a)
        if k in PROFILE:
            for (x, v), part in zip(PROFILE[k][:-1], ('cap', 'cover', 'tuck', 'lip', 'pilot', 'side')):
                take(part, z(x), y(v))
            take('band', *map(y, PROFILE[k][-1]))
    for key, points in measurements.items():
        print(f'{key:20}', ' '.join(f'{mean(a):7.3f} ±{pstdev(a):.3f}' for a in zip(*points)))
    return measurements


if __name__ == '__main__':
    dimensions()
