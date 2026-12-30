"""Crossing geometry at 成子坂下 from the Tokyo 2024 point cloud.

東京都デジタルツイン実現プロジェクト 区部点群データ, 09LD1627.
https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024
https://creativecommons.org/licenses/by/4.0/
From frontend, in models, with the local survey archive:
  python3 -I tools/city/naruko_crossings.py /path/to/09LD1627.zip
Print summaries of the measured widths and stripe directions in game metres.
Neither the raw returns nor a photograph are written to the city pack.
"""
import argparse
import runpy
from pathlib import Path

import numpy as np


# A baseline from each pedestrian path in people/crosswalks.json,
# intervals inside the two stop lines, spans clear of the central refuge.
CROSSINGS = {
    'west': ((-1969.8, 445.), (-1978.2, 465.2), (-4.2, 4.8), ((0, 10), (12, 22))),
    'east': ((-1935.6, 457.6), (-1943.9, 479.1), (-4., 5.6), ((0, 12), (16, 23))),
    'south': ((-1970.7, 475.3), (-1955.8, 482.3), (-5.9, 3.8), ((0, 16.5),)),
}


def boundary(u, d, strength, span, limits):
    """Across the road, look for a run of bright paint straddling the walk."""
    cuts = []
    for m in np.linspace(2, span - 2, 9):
        inside = (abs(u - m) < 1.7) & (d > limits[0]) & (d < limits[1])
        side, level = d[inside], strength[inside]
        order = np.argsort(side)
        side, level = side[order], level[order]
        mid = np.searchsorted(side, .1)
        if mid < 20 or mid + 20 > len(side):
            continue
        edges = []
        for cutoff in (950, 1200, 1450, 1700, 2000):
            # A series of stripes reflects strongly half the time. Bare
            # asphalt costs a little less than the bright returns gain.
            score = np.cumsum(np.where(level > cutoff, 1., -.6))
            a = score[:mid].argmin()
            b = mid + score[mid:].argmax()
            edges.append((side[a], side[b]))
        cuts.append((m, *np.median(edges, axis=0)))
    if len(cuts) < 5:
        raise ValueError("Not enough ground points on the crossing")
    along, left, right = np.asarray(cuts).T
    w = right - left
    good = abs(w - np.median(w)) < .45
    if good.sum() < 4:
        raise ValueError("The widths disagree along this crossing")
    # Where the median island blocks the paint, reject the narrower spans.
    slope, base = np.polyfit(along[good], ((right + left) / 2)[good], 1)
    return base, slope, np.median(w[good]) / np.hypot(1, slope), good.sum()


def pattern(t, r, strength):
    """Fit the periodic return along t + skew * r, independently of the edges."""
    pitch = np.arange(.84, .96, .001)
    skew = np.arange(-.32, .32, .005)
    along = np.exp(2j * np.pi * np.outer(1 / pitch, t))
    across = np.exp((2j * np.pi / .9) * np.outer(r, skew))
    for cutoff in (1200, 1600, 2000):
        bright = (strength > cutoff).astype(float)
        weight = bright - bright.mean()
        response = (along * weight) @ across
        i, j = np.unravel_index(abs(response).argmax(), response.shape)
        period = pitch[i]
        phase = np.angle(response[i, j]) * period / (2 * np.pi)
        yield period, skew[j] * period / .9, phase


def measure(points):
    x, z, _, level, kind = points[:, :5].T
    for name, (p, q, limits, spans) in CROSSINGS.items():
        vector = np.subtract(q, p)
        length = np.linalg.norm(vector)
        ux, uz = vector / length
        u = (x - p[0]) * ux + (z - p[1]) * uz
        d = (z - p[1]) * ux - (x - p[0]) * uz
        keep = (kind == 2) & (u > -2) & (u < length + 2) & (abs(d) < 11)
        u, d, s = u[keep], d[keep], level[keep]
        base, slope, width, count = boundary(u, d, s, length, limits)
        right = np.array([-uz, ux])
        a, b = p + base * right, q + (base + length * slope) * right
        print(f"{name} width {width:.2f} m ({count}/9), centre line", a.round(3), b.round(3))
        t = (u + (d - base) * slope) / np.hypot(1, slope)
        r = (d - base - u * slope) / np.hypot(1, slope)
        for lo, hi in spans:
            ok = (t >= lo) & (t <= hi) & (abs(r) < 2.75)
            if ok.sum() < 120:
                raise ValueError("Insufficient points on a carriageway")
            fits = np.array(list(pattern(t[ok], r[ok], s[ok])))
            pitch, skew, phase = np.median(fits, axis=0)
            print(f"  {lo}–{hi} m, pitch {pitch:.3f}, skew {skew:.3f}, phase {phase:.3f}")
            peaks = []
            for k in range(-1, 28):
                m = phase + pitch * k
                if not lo - .45 < m < hi + .45:
                    continue
                strip = (abs(t + skew * r - m) < .18) & (abs(r) < 2.75)
                if strip.sum() >= 20 and (s[strip] > 1550).mean() >= .55:
                    peaks.append(m)
            if not peaks:
                raise ValueError("No stripe centres in the span")
            print(f"  {len(peaks)} bright centres, {peaks[0]:.2f} to {peaks[-1]:.2f} m")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    read = runpy.run_path(str(Path(__file__).with_name("tokyo_cloud.py")))["read"]
    measure(read(args.archive, [-1994, -1920, 430, 498, 21, 31]))
