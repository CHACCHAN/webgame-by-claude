"""Photo measurements. Pixel coordinates in the native frame. Front view
left to right on screen, independent of the vehicle's orientation in game.
Doors given in order away from the cab, at centre top and centre sill.
Each view has a calibration set followed by a disjoint set of checks.
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOURCES = {p['file'].split('.')[0]: p for p in json.loads((HERE/'ref/list.json').read_text())}

# Half width, roof crown, side and sill heights, door stations. Dimensions in m.
SIDE = {
    'low': (1.475, 3.655, 3.015, 1.15, [6.96, 2.47, -2.47, -7.41]),
    'tozai': (1.390, 3.655, 3.015, 1.15, [6.96, 2.47, -2.47, -7.41]),
    'kinkou': (1.475, 3.655, 3.015, 1.15, [6.08, 2.47, -2.47, -7.41]),
    '209': (1.40, 3.670, 2.98, 1.14, [7.41, 2.47, -2.47, -7.41]),
}

# Provisional control points for camera calibration. Lights and roof depth
# from the previous photographic estimates, except 209 lamp centres re-read
# with a scale of 0.183 px/mm in the reduced view j28. The two circular ports of
# the tight lock are independent of the body shell and its trim.
HEADS = {
    'low': (.790, 1.367, 9.790),
    'tozai': (.800, 1.439, 9.795),
    'kinkou': (.920, 3.325, 9.755),
    '209': (.670, 1.450, 9.815),
}

VIEWS = {
    'j00': dict(variant='musashino', shape='low', lamps='head', crop=[963, 22, 2326, 2580],
                cap=(2124, 136), ports=[(2219, 1921), (2224, 2090)],
                heads=[(1656, 1688), (2675, 1664)], sign=-1,
                doors=[(1037, 619, 1087, 1682), (871, 675, 924, 1514),
                       (751, 718, 792, 1394), (668, 751, 702, 1306)],
                check=dict(
                    top=(2141, 202), bottom=(2188, 1298),
                    pivot1=(2350, 1160), pivot2=(2817, 1152), arm1=(1990, 1040), arm2=(2469, 1031),
                    blade1=(1786, 1006), blade2=(2247, 1017), run=(1589, 365), dest=(2165, 359),
                    visor=(2158, 493), desk=(2160, 1097), notch1=(1839, 2247), notch2=(2548, 2223),
                    tip1=(1494, 2479), tip2=(2869, 2425), fold=(2201, 2477))),
    'j08': dict(variant='tozai', shape='tozai', lamps='head', crop=[1772, 192, 1920, 2260],
                width=1350, cap=(965, 147), ports=[(976, 668), (976, 713)],
                heads=[(814, 577), (1123, 578)], sign=-1,
                doors=[(650, 270, 647, 618), (568, 281, 568, 593),
                       (488, 290, 487, 569), (426, 295, 425, 550)],
                check=dict(
                    top=(971, 163), bottom=(974, 516), door=(866, 628), doorbar=(868, 252),
                    pivot1=(1054, 447), pivot2=(1178, 447), arm1=(947, 427), arm2=(1084, 427),
                    blade1=(886, 419), blade2=(1015, 417), run=(806, 226), dest=(978, 215),
                    visor=(1064, 261), desk=(1059, 431), notch1=(861, 748), notch2=(1078, 749),
                    tip1=(762, 821), tip2=(1174, 821), fold=(970, 824))),
    'j16': dict(variant='kinkou', shape='kinkou', lamps='head', crop=[1490, 348, 1216, 1345],
                cap=(2135, 475), ports=[(2169, 1335), (2168, 1416)], heads=[(1859, 578), (2429, 586)], sign=-1,
                doors=[(1529, 710, 1541, 1251), (1404, 726, 1417, 1229),
                       (1256, 755, 1266, 1205), (1132, 779, 1144, 1188)],
                check=dict(
                    top=(2148, 513), bottom=(2148, 1038), pivot1=(2247, 982), pivot2=(2475, 983),
                    arm1=(2036, 914), arm2=(2268, 906), blade1=(1929, 912), blade2=(2156, 901),
                    run=(1847, 919), dest=(2148, 580), visor=(2143, 632), desk=(2145, 881),
                    notch1=(2040, 1553), notch2=(2261, 1554), tip1=(1808, 1598), tip2=(2479, 1599),
                    fold=(2163, 1603), tail1=(1856, 1220), tail2=(2426, 1224))),
    'j24': dict(variant='nambu', shape='209', lamps='head', crop=[1690, 270, 1140, 1335],
                width=1350, cap=(1112, 177), ports=[(1157, 604), (1158, 644)],
                heads=[(1041, 529), (1213, 518)], sign=-1,
                doors=[(753, 282, 755, 542), (537, 295, 537, 480),
                       (411, 305, 411, 447), (331, 314, 331, 427)],
                check=dict(
                    top=(1120, 191), bottom=(1136, 551), pivot1=(1173, 422), pivot2=(1260, 418),
                    arm1=(1084, 394), arm2=(1187, 394), blade1=(1045, 386), blade2=(1146, 384),
                    run=(1017, 236), dest=(1128, 229), visor=(1128, 262), desk=(1132, 405),
                    notch1=(1000, 707), notch2=(1227, 681), tip1=(989, 741), tip2=(1244, 714),
                    fold=(1149, 727), band=(1130, 455), foot=(1159, 581), tag=(1007, 283))),
    'j28': dict(variant='boso', shape='209', lamps='head', crop=[2775, 383, 2960, 3130],
                width=1350, cap=(1026, 134), ports=[(1040, 621), (1041, 666)],
                heads=[(907, 537), (1150, 537)], sign=-1,
                doors=[(727, 270, 727, 595), (655, 303, 655, 602),
                       (593, 333, 594, 607), (541, 359, 541, 615)],
                check=dict(
                    top=(1030, 149), bottom=(1031, 566), pivot1=(1100, 423), pivot2=(1231, 423),
                    arm1=(977, 387), arm2=(1113, 388), blade1=(918, 380), blade2=(1050, 378),
                    run=(880, 204), dest=(1019, 194), visor=(1029, 233), desk=(1032, 397),
                    notch1=(961, 747), notch2=(1106, 747), tip1=(838, 773), tip2=(1228, 770),
                    fold=(1036, 774), band=(1031, 455), foot=(1035, 600), tag=(866, 258))),
    'j04': dict(variant='sobu', shape='low', lamps='head', crop=[1596, 319, 1812, 1970],
                width=1350, cap=(972, 185), ports=[(974, 676), (974, 719)],
                heads=[(827, 613), (1114, 615)], sign=-1,
                doors=[(665, 295, 666, 634), (595, 299, 598, 606),
                       (536, 301, 537, 584), (486, 300, 486, 568)],
                check=dict(
                    top=(971, 205), bottom=(974, 508), pivot1=(1017, 469), pivot2=(1149, 471),
                    arm1=(920, 446), arm2=(1047, 438), blade1=(858, 444), blade2=(990, 426),
                    run=(817, 249), dest=(978, 249), visor=(971, 285), desk=(970, 453),
                    notch1=(872, 767), notch2=(1073, 767), tip1=(775, 828), tip2=(1166, 830),
                    fold=(975, 831), band=(971, 524), foot=(974, 657), tag=(801, 310))),
    'j01': dict(variant='musashino', shape='low', lamps='head', crop=[1665, 325, 1765, 1891],
                width=1350, cap=(1006, 189), ports=[(1022, 653), (1021, 698)],
                heads=[(874, 592), (1143, 592)], sign=-1,
                doors=[(703, 300, 711, 608), (624, 310, 635, 580),
                       (557, 318, 565, 564), (498, 324, 506, 546)],
                check=dict(
                    top=(1013, 211), bottom=(1013, 494), pivot1=(1057, 458), pivot2=(1178, 459),
                    arm1=(962, 424), arm2=(1088, 426), blade1=(910, 415), blade2=(1037, 413),
                    run=(861, 251), dest=(1012, 250), visor=(1011, 285), desk=(1011, 445),
                    notch1=(921, 738), notch2=(1103, 738), tip1=(829, 794), tip2=(1193, 793),
                    fold=(1019, 798), band=(1011, 507), foot=(1016, 633), tag=(848, 307))),
    'j06': dict(variant='joban', shape='low', rear=True, lamps='head', crop=[68, 390, 1755, 1895],
                width=1350, cap=(300, 211), ports=[(306, 626), (306, 665)],
                heads=[(190, 579), (432, 572)], sign=1,
                doors=[(571, 314, 576, 602), (639, 328, 638, 600),
                       (702, 346, 700, 592), (760, 359, 759, 591)],
                check=dict(
                    top=(299, 228), bottom=(304, 485), pivot1=(340, 453), pivot2=(454, 447),
                    arm1=(258, 439), arm2=(372, 437), blade1=(211, 436), blade2=(323, 434),
                    run=(167, 273), dest=(304, 265), visor=(301, 303), desk=(305, 439),
                    notch1=(228, 708), notch2=(397, 701), tip1=(150, 763), tip2=(479, 753),
                    fold=(311, 758), band=(302, 498), foot=(306, 610), tag=(159, 324))),
    'j09': dict(variant='tozai', shape='tozai', lamps='head', crop=[1550, 355, 1730, 1915],
                width=1350, cap=(959, 197), ports=[(964, 680), (964, 725)],
                heads=[(817, 598), (1105, 598)], sign=-1,
                doors=[(675, 310, 675, 636), (610, 312, 609, 613),
                       (555, 314, 555, 598), (506, 321, 506, 580)],
                check=dict(
                    top=(960, 212), bottom=(962, 540), door=(865, 646), doorbar=(867, 299),
                    pivot1=(1040, 478), pivot2=(1155, 479), arm1=(943, 456), arm2=(1062, 457),
                    blade1=(883, 451), blade2=(1003, 451), run=(813, 270), dest=(971, 262),
                    visor=(1051, 310), desk=(1049, 458), notch1=(861, 756), notch2=(1062, 757),
                    tip1=(766, 824), tip2=(1152, 825), fold=(964, 827), tag=(758, 449),
                    band=(962, 562), foot=(965, 660))),
    'j17': dict(variant='kinkou', shape='kinkou', lamps='head', crop=[95, 520, 1465, 1749],
                width=1350, cap=(279, 269), ports=[(281, 645), (284, 679)],
                heads=[(160, 321), (407, 312)], sign=1,
                doors=[(566, 342, 565, 597), (637, 337, 634, 576),
                       (721, 334, 717, 558), (797, 332, 795, 541)],
                # K04 is a main set without the deep cut of the S set.
                check=dict(
                    top=(280, 286), bottom=(285, 515), pivot1=(319, 487), pivot2=(416, 482),
                    arm1=(233, 456), arm2=(330, 456), blade1=(189, 454), blade2=(287, 454),
                    run=(155, 469), dest=(276, 312), visor=(284, 337), desk=(284, 450),
                    tip1=(153, 762), tip2=(442, 755), fold=(295, 761), tag=(137, 444),
                    band=(288, 525), foot=(286, 630), tail1=(165, 599), tail2=(414, 593))),
    'j05': dict(variant='joban', shape='low', rear=True, lamps='head', crop=[110, 371, 1610, 1987],
                width=1350, cap=(313, 206), ports=[(310, 638), (310, 677)],
                heads=[(203, 590), (454, 575)], sign=1,
                doors=[(594, 308, 601, 601), (660, 323, 666, 600),
                       (725, 340, 730, 599), (784, 356, 789, 602)],
                check=dict(
                    top=(318, 225), bottom=(322, 491), pivot1=(358, 458), pivot2=(476, 448),
                    arm1=(267, 439), arm2=(385, 439), blade1=(220, 432), blade2=(338, 434),
                    run=(173, 273), dest=(311, 263), visor=(311, 306), desk=(319, 448),
                    notch1=(246, 724), notch2=(418, 714), tip1=(166, 781), tip2=(507, 762),
                    fold=(333, 775), band=(321, 503), foot=(324, 623), tag=(163, 326))),
    'j11': dict(variant='tozai', shape='tozai', held=True, lamps='head', crop=[2240, 112, 1610, 2000],
                width=1350, f0=4400, cap=(1033, 78), ports=[(1089, 525), (1098, 559)],
                heads=[(941, 456), (1122, 425)], sign=-1,
                doors=[(627, 189, 629, 443), (422, 208, 424, 379),
                       (306, 215, 308, 345), (240, 221, 241, 327)],
                check=dict(
                    top=(1051, 94), bottom=(1058, 391), door=(985, 501), doorbar=(983, 174),
                    pivot1=(1107, 331), pivot2=(1164, 326), arm1=(1034, 306), arm2=(1108, 307),
                    blade1=(998, 301), blade2=(1071, 303), run=(939, 136), dest=(1053, 131),
                    visor=(1091, 183), desk=(1093, 321), notch1=(983, 604), notch2=(1119, 571),
                    tip1=(914, 683), tip2=(1147, 616), fold=(1075, 662), tag=(907, 315),
                    band=(1059, 411), foot=(1063, 497))),
    'j25': dict(variant='nambu', shape='209', held=True, lamps='tail', crop=[193, 202, 1342, 1606],
                width=1350, cap=(410, 187), ports=[(424, 725), (428, 777)],
                heads=[(307, 641), (570, 622)], sign=1,
                doors=[(789, 313, 813, 666), (927, 362, 948, 650),
                       (1023, 402, 1040, 643), (1094, 429, 1108, 632)],
                check=dict(
                    top=(411, 205), bottom=(436, 662), pivot1=(466, 491), pivot2=(611, 480),
                    arm1=(338, 474), arm2=(487, 465), blade1=(302, 467), blade2=(443, 461),
                    run=(263, 280), dest=(412, 255), visor=(422, 301), desk=(424, 481),
                    notch1=(269, 857), notch2=(620, 838), tip1=(269, 900), tip2=(625, 878),
                    fold=(442, 890), band=(431, 540), foot=(436, 703), tag=(253, 341),
                    tail1=(265, 643), tail2=(616, 621))),
    'j30': dict(variant='boso', shape='209', lamps='tail', held=True, crop=[2490, 640, 1990, 2340],
                width=1350, cap=(957, 230), ports=[(980, 657), (981, 699)],
                heads=[(862, 574), (1063, 572)], sign=-1,
                doors=[(700, 345, 701, 574), (657, 369, 658, 520),
                       (634, 381, 635, 487), (617, 388, 618, 468)],
                check=dict(
                    top=(959, 238), bottom=(968, 600), pivot1=(1010, 468), pivot2=(1122, 465),
                    arm1=(914, 445), arm2=(1028, 445), blade1=(872, 439), blade2=(985, 438),
                    run=(837, 286), dest=(960, 279), visor=(964, 320), desk=(966, 454),
                    notch1=(909, 758), notch2=(1033, 754), tip2=(1126, 765), fold=(977, 784),
                    band=(968, 504), foot=(973, 637), tag=(825, 331),
                    tail1=(825, 574), tail2=(1099, 570))),
    'j12': dict(variant='tozai', shape='tozai', held=True, lamps='head', crop=[1651, 262, 1932, 2199],
                width=1350, cap=(956, 179), ports=[(964, 675), (965, 723)],
                heads=[(812, 592), (1107, 593)], sign=-1,
                doors=[(662, 292, 662, 635), (594, 293, 593, 613),
                       (529, 294, 528, 592), (475, 296, 475, 572)],
                check=dict(
                    top=(958, 195), bottom=(961, 533), door=(861, 641), doorbar=(862, 297),
                    pivot1=(1041, 469), pivot2=(1161, 471), arm1=(935, 446), arm2=(1065, 450),
                    blade1=(877, 441), blade2=(1001, 444), run=(806, 256), dest=(967, 247),
                    visor=(1032, 300), desk=(1035, 452), notch1=(856, 756), notch2=(1065, 756),
                    tip1=(759, 825), tip2=(1158, 826), fold=(962, 828), tag=(751, 438),
                    band=(962, 556), foot=(964, 656))),
    'j19': dict(variant='kinkou', shape='kinkou', held=True, lamps='tail', crop=[463, 228, 1836, 2302],
                width=1350, cap=(440, 163), ports=[(417, 698), (421, 750)],
                heads=[(300, 241), (601, 202)], sign=1,
                doors=[(902, 296, 903, 545), (992, 312, 991, 490),
                       (1051, 329, 1050, 452), (1087, 331, 1087, 430)],
                check=dict(
                    top=(441, 176), bottom=(451, 501), pivot1=(481, 462), pivot2=(609, 460),
                    arm1=(379, 420), arm2=(508, 422), blade1=(336, 418), blade2=(446, 418),
                    run=(305, 434), dest=(447, 219), visor=(443, 267), desk=(451, 406),
                    notch1=(391, 811), tip1=(311, 810), fold=(436, 860), tag=(273, 396),
                    band=(458, 518), foot=(445, 670), tail1=(331, 599), tail2=(619, 615))),
    'j21': dict(variant='kinkou', shape='kinkou', held=True, lamps='tail', crop=[18, 571, 1802, 2058],
                width=1350, f0=14900, cap=(293, 284), ports=[(272, 659), (273, 692)],
                heads=[(168, 327), (413, 328)], sign=1,
                doors=[(602, 376, 591, 615), (689, 384, 679, 593),
                       (779, 393, 770, 571), (849, 398, 842, 555)],
                check=dict(
                    top=(291, 300), bottom=(285, 530), pivot1=(318, 502), pivot2=(417, 502),
                    arm1=(229, 471), arm2=(330, 471), blade1=(188, 470), blade2=(285, 471),
                    run=(158, 480), dest=(293, 326), visor=(291, 353), desk=(287, 465),
                    notch1=(232, 760), notch2=(327, 760), tip1=(142, 775), tip2=(432, 781),
                    fold=(274, 782), tag=(164, 366), band=(286, 542), foot=(279, 649),
                    tail1=(168, 610), tail2=(413, 613))),
}

# Secondary crops in the same photographs. j18 only shows the car side.
CROPS = {
    's00': (417, 312, 890, 1530),
    's11': (650, 312, 2110, 1260),
    's25': (1220, 357, 994, 1080),
    's18': (1190, 531, 2160, 857),
}
SIDE_VIEW = dict(variant='kinkou', shape='kinkou', lamps='head', sign=-1,
                 cap=None, ports=[None, None], heads=[None, None],
                 width=1350, doors=[(931, 286, 928, 413), (697, 282, 696, 405),
                                    (406, 278, 407, 394), (148, 276, 150, 384)])
