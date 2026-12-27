"""Estimate the *view* of the 90000 cooler on slide 27, not its absolute size.
Use the assumed housing dimensions to fit 2-D locations in the 415 x 204 photo.
"""
import numpy as np

# outer / inner corners of the louvre banks, centre of fan, edge of lid
marks = [
    (-.946, .19, 85, 104), (-.68, .19, 115, 80),
    (-.946, .625, 106, 120), (-.68, .625, 139, 94),
    (-.946, 1.102, 133, 141), (-.68, 1.102, 169, 112),
    (-.946, 1.579, 164, 165), (-.68, 1.579, 204, 133),
    (-.946, 2.056, 206, 195), (-.68, 2.056, 249, 155),
    (0, 1.13, 224, 86), (-.98, .075, 73, 100),
    (-.98, -.075, 64, 93), (-.98, -2.195, 14, 55),
    (0, -2.195, 90, 31), (.98, 2.38, 407, 119),
]
obj = np.array([(x, 4.1083-.009-.195*(x/.98)**2, z) for x, z, _, _ in marks])
uv = np.array([(u, v) for _, _, u, v in marks], float)
