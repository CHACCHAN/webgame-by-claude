"""Estimate the *view* of the 90000 cooler on slide 27, not its absolute size.
Use the assumed housing dimensions to fit 2-D locations in the 415 x 204 photo.
"""
import numpy as np

# Outer / inner corners of the 4 louvre banks, centre of fan and edges of
# the lid. Coordinates are in the cooler's local frame for both pictures.
# The width, length and shoulder fall are estimates from the 91003 views.
marks = [
    (-.9275, .460, 85, 104), (-.636, .460, 115, 80),
    (-.9275, .845, 106, 120), (-.636, .845, 139, 94),
    (-.9275, 1.272, 133, 141), (-.636, 1.272, 169, 112),
    (-.9275, 1.699, 164, 165), (-.636, 1.699, 204, 133),
    (-.9275, 2.126, 206, 195), (-.636, 2.126, 249, 155),
    (0, 1.30, 224, 86), (-.94, .075, 73, 100),
    (-.94, -.075, 64, 93), (-.94, -2.205, 14, 55),
    (0, -2.205, 90, 31), (.94, 2.39, 407, 119),
]
obj = np.array([(x, 4.1083-.009-.238*(x/.94)**2, z) for x, z, _, _ in marks])
uv = np.array([(u, v) for _, _, u, v in marks], float)
