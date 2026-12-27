"""Independent estimates of the 80000 roof shoulder. Run in models.
The low view gives a tangent, the high view a section through the end cap.
Neither is a direct survey of the sheet beside the air conditioner.
"""
from cameras import canal_80000, estimate
from deck import fit
from panel import line


if __name__ == '__main__':
    canal = canal_80000()
    print('81505 silhouette, centre intercept y, -dy/dx, z at x = 1.215 m')
    for u, v in [(430, 284), (472, 298), (500, 304), (529, 310),
                 (546, 314), (600, 325), (695, 344)]:
        eye, d = line(canal, 800, 600, u, v, 1)
        centre = eye - eye[0]/d[0]*d
        edge = centre + 1.215/d[0]*d
        print((u, v), round(centre[1], 3), round(-d[1]/d[0], 3), round(edge[2], 2))

    above = fit(estimate)
    print('83505 end cap, (x, y) at z = 9.60 / 9.70 m')
    for u, v in [(161, 712), (185, 713), (281, 715), (434, 727),
                 (505, 736), (566, 743), (592, 747), (643, 758),
                 (668, 777), (686, 787), (692, 798), (693, 817)]:
        eye, d = line(above, 660, 440, u, v, 1)
        print((u, v), *((eye + (z-eye[2])/d[2]*d)[:2].round(3) for z in (9.60, 9.70)))
