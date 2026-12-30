"""Numerical check of the TP04 west fronts. No image needed.

The observations below are in metres, on the two planes fitted from the
photograph. Strip means over 90..128 m gave the centres of the windows.
Only use the uninterrupted rows, excluding the restaurant and the floors
occluded by the low roof. The group spacing fits better than extrapolating
individual windows through the wide structural piers.
"""
from pathlib import Path
import runpy

import numpy as np

survey = runpy.run_path(str(Path(__file__).with_name("tocho-fit.py")))

MAIN_U = [
    1.95, 3.55, 5.15, 6.75, 8.40, 9.85,
    12.70, 14.35, 16.00, 17.60, 19.25, 20.80,
    23.60, 25.25, 26.90, 28.55, 30.20, 31.80,
    34.60, 36.30, 37.95, 39.65, 41.30, 42.95,
    45.75, 47.45, 49.15, 50.80, 52.50, 54.15,
]
SOUTH_U = [
    1.10, 3.15, 4.85, 6.50, 9.40, 11.15, 12.90, 14.65,
    17.50, 19.20, 21.00, 22.75, 25.65, 27.35, 29.15, 30.85,
    33.85, 35.60, 37.35, 39.05,
]
MAIN_Y = [
    92.35, 95.65, 98.90, 102.10, 105.30, 108.50, 111.70, 114.85,
    118.00, 121.20, 124.45, 127.75, 131.00, 134.25, 137.50, 140.70,
    143.85, 147.05, 150.25, 153.40, 156.60, 159.80, 163.00, 166.15, 169.30,
]
SOUTH_Y = [
    67.70, 71.30, 74.55, 77.90, 81.25, 84.45, 87.65, 90.90, 94.10, 97.40,
    100.60, 103.70, 106.95, 110.15, 113.35, 116.55, 119.75, 122.95, 126.15,
    129.40, 132.65, 135.70, 138.90, 142.10, 145.25, 148.45, 151.65, 154.85,
]


def check(camera, a, b, columns, levels, pitch, cell, start, step):
    a, b = np.array(a), np.array(b)
    n = len(columns) // 5
    width = np.linalg.norm(b - a)
    span = pitch or width / 5
    observed = np.asarray(columns).reshape(5, n)
    centres = width / 2 + np.arange(-2, 3) * span
    model_u = (centres[:, None] + cell * (np.arange(n) - (n - 1) / 2)).ravel()
    model_y = start + (np.arange(len(levels)) + .5) * step

    def projected(u, y):
        # Evaluate at representative points along each measured strip.
        east, south = (a + np.asarray(u)[:, None] / width * (b - a)).T
        return survey['project'](np.column_stack((east, south, y)), camera, survey['SIZE'][2])

    def result(diff):
        d = np.linalg.norm(diff, axis=1)
        return f"RMS {np.sqrt(np.mean(d ** 2)):.3f} px, max {max(d):.3f} px"

    x = np.full_like(model_y, width / 2)
    y = np.full_like(model_u, 109.)
    print("median column spacing, group spacing, floor pitch (m):",
          *(round(np.median(s), 3) for s in (np.diff(observed, axis=1),
            np.diff(observed.mean(axis=1)), np.diff(levels))))
    print(len(columns), "centres", result(projected(model_u, y) - projected(columns, y)))
    print(len(levels), "rows", result(projected(x, model_y) - projected(x, levels)))


if __name__ == '__main__':
    _, _, k = survey['cameras']()
    print("TP04 Main")
    check(k, (153.95, -43.07), (154.57, 14.89), MAIN_U, MAIN_Y,
          11.4, 1.714, 61.48 + 9 * 3.3, 3.3)
    print("TP04 South")
    check(k, (179.88, 21.34), (180.08, 62.02), SOUTH_U, SOUTH_Y,
          None, 1.729, 66.04, 3.23)
