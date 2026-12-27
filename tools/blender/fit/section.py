"""
section.py <id> AT [AT …] [--axis z] [--from 0.2] [--to 1.3] [--step 0.02] [--src glb] [--src parts …] [--mat paint,glass]:
cuts through models, as figures: the outermost place and which way the surface leans there. The lean says more than the
place: a flank reads concave or convex by 2° between two rows; a photograph's bright band bends where the lean jumps.

  --axis z  (default) a cut across at z = AT: against the height y, the half width x and the lean in degrees (+ = the surface looks up)
  --axis x  a cut along at x = AT, seen from above: against z, the height y and the lean (+ = it looks ahead)
  --axis y  a cut level at y = AT, seen from the side: against z, the half width x and the lean (+ = it looks ahead)
Several --src are printed under each other: the model being made against the one before.
"""
import argparse

from subject import Subject
import numpy as np

import soft

CUT = {'z': ('x', 2, 1, 0, 1), 'x': ('y', 0, 2, 1, 2), 'y': ('x', 1, 2, 0, 2)}       # seen from, axis of the cut, against, printed, lean towards


def cut(items, axis, at, values):
    """(places, leans in degrees) along a cut; nan where there is nothing"""
    seen, a, v, p, up = CUT[axis]
    lo, hi, n = values[0], values[-1], len(values)
    step = (hi - lo) / max(n - 1, 1)
    along = [0.0, 0.0, 0.0]
    # an orthographic picture whose pixels lie exactly on the places asked for: one pixel wide across the cut
    cam = soft.Ortho(seen, (0, 0, 1, 1), 1.0, W=1, H=n)

    def place(P, body=True, back=cam.back):
        return (P[:, a] - at) / 1e-3 + 0.5, (hi - P[:, v]) / step + 0.5, 1 + 1e-7 * (P @ back)

    cam.place = place
    b = soft.draw(items, cam)
    X, N, hit = b['P'][:, 0][::-1], b['N'][:, 0][::-1], b['hit'][:, 0][::-1]
    return np.where(hit, X[:, p], np.nan), np.where(hit, np.degrees(np.arcsin(np.clip(N[:, up], -1, 1))), np.nan)


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('at', nargs='+', type=float)
    a.add_argument('--axis', choices='xyz', default='z')
    a.add_argument('--from', dest='lo', type=float, default=0.2)
    a.add_argument('--to', dest='hi', type=float, default=1.3)
    a.add_argument('--step', type=float, default=0.02)
    a.add_argument('--src', action='append')
    a.add_argument('--mat', default='paint,glass', help='materials that count ("all": every one)')
    a = a.parse_args()
    s, values, want = Subject(a.id), np.arange(a.lo, a.hi + 1e-9, a.step), a.mat.split(',')
    scenes = []
    for spec in a.src or ['glb']:
        items = [i for i in soft.scene(spec, s) if not soft.rolls(i)]
        chosen = [i for i in items if i[3] in want]
        scenes.append((spec, chosen or items))
    row = lambda head, v, f: print(f'  {head:<14}' + ' '.join('     .' if np.isnan(q) else f % q for q in v))
    for at in a.at:
        print(f'{a.axis} = {at:.3f}')
        row('yzz'['zxy'.index(a.axis)], values, '%6.2f')
        for spec, items in scenes:
            x, lean = cut(items, a.axis, at, values)
            row(spec[-14:], x, '%6.3f')
            row('  lean', lean, '%6.1f')
