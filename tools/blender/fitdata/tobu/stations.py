"""Longitudinal layout read from the 1200 px RailFile.jp sides in ref/list.json.
No images are needed. Read the four axle boxes manually. Use the distance
between bogie centres in the game (13.8 m) as the scale for each photograph.
The direction of a cab is towards its nose even at the far end. Positive on
a motor car is towards the 31612, 510xx, 81501 or 91003 end respectively.
The x marks carry at least 1–2 pixels of uncertainty, about 2–4 cm.
"""

# Car-side suffix, positive to right (+1) or left (-1), axle centres,
# full extremities of AC units, other marks (same frame, in pixels).
SIDES = [
    ('31603a', -1, (135, 258, 942, 1066), [(231, 392), (504, 664), (810, 971)], [1005, 1147]),
    ('31603b',  1, (134, 257, 941, 1065), [(809, 970), (536, 697), (229, 390)], [51, 198]),
    ('31612a', -1, (134, 257, 943, 1065), [(231, 392), (503, 664), (811, 972)], [1033, 1116]),
    ('31612b',  1, (134, 257, 942, 1065), [(810, 970), (537, 698), (229, 390)], [85, 171]),
    ('32612a', -1, (134, 257, 943, 1065), [(230, 392), (502, 664), (810, 971)], []),
    ('32612b',  1, (134, 257, 942, 1065), [(810, 971), (538, 699), (231, 392)], []),
    ('34412a',  1, (135, 257, 942, 1065), [(810, 970), (538, 699), (231, 392)], []),
    ('34412b', -1, (134, 257, 942, 1065), [(231, 392), (504, 664), (810, 972)], []),
    # Ventilator centre if present, followed by the edges of the small end cover on 51xxx.
    ('51001a', -1, (134, 257, 942, 1065), [(460, 769)], [877, 1052, 1138]),
    ('51008a', -1, (134, 257, 942, 1065), [(459, 768)], [1052, 1138]),
    ('52008a', -1, (134, 257, 942, 1065), [(446, 754)], []),
    ('50008a',  1, (134, 257, 942, 1065), [(432, 741)], []),
    ('51052a', -1, (135, 258, 943, 1065), [(461, 770)], [877, 1052, 1138]),
    ('52052a', -1, (134, 257, 942, 1065), [(445, 754)], [862]),
    ('50052a',  1, (135, 258, 943, 1065), [(432, 741)], [323]),
    ('51092a', -1, (141, 263, 944, 1067), [(458, 765)], [1053, 1139]),
    ('52092a', -1, (134, 257, 943, 1065), [(446, 755)], []),
    ('50092a',  1, (134, 256, 936, 1058), [(436, 743)], []),
    # Post centres (not the ends of the flags). On 91003 the white housing
    # lies between the posts. The final mark on 90xxx is the vent bank centre.
    ('81501a', -1, (158, 278, 947, 1068), [(462, 764)], [191, 306]),
    ('81501b',  1, (131, 252, 923, 1043), [(436, 737)], [1009, 894]),
    ('82501a', -1, (133, 256, 942, 1065), [(445, 754)], []),
    ('82501b',  1, (134, 257, 942, 1066), [(446, 754)], []),
    ('85501a',  1, (131, 251, 923, 1043), [(436, 738)], [1008, 894]),
    ('85501b', -1, (158, 279, 949, 1069), [(463, 764)], [191, 306]),
    ('91003a', -1, (158, 279, 948, 1069), [(533, 807)], [217, 311, 406, 744]),
    ('91003b',  1, (131, 251, 923, 1043), [(394, 668)], [984, 889, 794, 456]),
    ('92003a', -1, (134, 257, 942, 1065), [(517, 797)], [734]),
    ('92003b',  1, (134, 257, 943, 1066), [(403, 683)], [466]),
    ('90003a',  1, (131, 251, 922, 1042), [(394, 668)], [983, 794, 456]),
    ('90003b', -1, (158, 279, 948, 1069), [(533, 806)], [217, 406, 745]),
]


def measure(sign, axles, boxes, marks):
    a, b, c, d = axles
    origin = sum(axles)/4
    scale = sign*13.8/((c+d-a-b)/2)

    def z(x):
        return (x-origin)*scale

    return ([(z((x+y)/2), abs(z(x)-z(y))) for x, y in boxes], [z(x) for x in marks])


if __name__ == '__main__':
    print('car  centre/length (m)  | other stations')
    for name, *row in SIDES:
        units, marks = measure(*row)
        print(name, ' '.join(f'{c:+.3f}/{l:.3f}' for c, l in units), '|', *(f'{m:+.3f}' for m in marks))
