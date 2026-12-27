"""Estimate the *view* of the 90000 cooler on slide 27, not its absolute size.
Use the assumed housing dimensions to fit 2-D locations in the 415 x 204 photo.
"""
import numpy as np

# Outer / inner corners of the 4 louvre banks, centre of fan and edges of
# the lid. Coordinates are in the cooler's local frame for both pictures.
# The width, length and shoulder fall are estimates from the 91003 views.
marks = [
    (-.91, .32, 85, 104), (-.63, .32, 115, 80),
    (-.91, .705, 106, 120), (-.63, .705, 139, 94),
    (-.91, 1.132, 133, 141), (-.63, 1.132, 169, 112),
    (-.91, 1.559, 164, 165), (-.63, 1.559, 204, 133),
    (-.91, 1.986, 206, 195), (-.63, 1.986, 249, 155),
    (0, 1.16, 224, 86), (-.94, .075, 73, 100),
    (-.94, -.075, 64, 93), (-.94, -2.115, 14, 55),
    (0, -2.115, 90, 31), (.94, 2.30, 407, 119),
]
obj = np.array([(x, 4.1083-.009-.238*(x/.94)**2, z) for x, z, _, _ in marks])
uv = np.array([(u, v) for _, _, u, v in marks], float)
