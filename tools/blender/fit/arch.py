"""
arch.py <id> [--src glb] [--steer 0.35] [--mat paint,accent]: how far the wheels of a car can rise before a tyre meets the painted
edge of its arch, in mm, front (at every steering angle up to --steer, radians) and rear. The game stops the body there: the two
figures go into ARCH in frontend/src/game/render/rideClearance.ts, a millimetre or two less than measured. Needs a model whose
tyres are the material `tire` under nodes `spin_fl`, `spin_rl` … (any source of soft.py: the packed file, or parts). An edge of
another material (black flares) is named with --mat paint,accent,trim,…
"""
import argparse

from subject import Subject
import numpy as np

import soft


def travel(items, wheel, steers, mats):
    tyre = np.concatenate([i[0][np.unique(i[2])] for i in items if i[3] == 'tire' and f'spin_{wheel}' in i[5]] or [np.zeros((0, 3))])
    if not len(tyre):
        raise SystemExit(f'no tyre (material `tire`) under spin_{wheel}')
    hub = (tyre.min(0) + tyre.max(0)) / 2
    q = tyre - hub
    # the tyre's profile: its largest radius in every 4 mm across
    k = np.round(q[:, 0] * 250).astype(int)
    prof = np.zeros(k.max() - k.min() + 1)
    np.maximum.at(prof, k - k.min(), np.hypot(q[:, 1], q[:, 2]))
    across = np.arange(k.min(), k.max() + 1) / 250
    across, prof = across[prof > 0], prof[prof > 0]
    # the skin over and beside the wheel: every triangle's corners and places between them
    tri = np.concatenate([i[0][i[2]] for i in items if i[3] in mats and not soft.rolls(i)])
    tri = tri[(tri[:, :, 0].max(1) > hub[0] + 0.04) & (np.abs(tri[:, :, 2] - hub[2]).max(1) < 0.5)]
    w = np.array([(u, v, 4 - u - v) for u in range(5) for v in range(5 - u)]) / 4
    p = np.einsum('kc,tcx->tkx', w, tri).reshape(-1, 3) - hub
    p = p[(p[:, 1] > 0.1) & (p[:, 0] > 0) & (np.abs(p[:, 2]) < 0.36)]
    out = []
    for a in steers:
        x, z = np.cos(a) * p[:, 0] - np.sin(a) * p[:, 2], np.sin(a) * p[:, 0] + np.cos(a) * p[:, 2]
        r = np.interp(x, across, prof, left=0, right=0)
        over = r > np.abs(z)
        room = p[over, 1] - np.sqrt(r[over] ** 2 - z[over] ** 2)
        out.append((room.min() * 1000, z[over][room.argmin()] * 1000) if len(room) else (np.nan, np.nan))
    return hub, out


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('--src', default='glb')
    a.add_argument('--steer', type=float, default=0.35)
    a.add_argument('--mat', default='paint,accent')
    a = a.parse_args()
    items = soft.scene(a.src, Subject(a.id))
    for wheel, steers in (('fl', np.linspace(-a.steer, a.steer, 15)), ('rl', [0.0])):
        hub, got = travel(items, wheel, steers, a.mat.split(','))
        if np.isnan([g[0] for g in got]).all():
            print('front' if wheel == 'fl' else 'rear', ' no painted edge over this wheel')
            continue
        worst = int(np.nanargmin([g[0] for g in got]))
        print(f'{"front" if wheel == "fl" else "rear":<6} {got[worst][0]:5.1f} mm, {abs(got[worst][1]):.0f} mm {"ahead of" if got[worst][1] > 0 else "behind"} the hub'
              + (f', steered {steers[worst]:+.2f} rad' if wheel == 'fl' else '') + f'   (hub {hub[0]:.3f} {hub[1]:.3f} {hub[2]:.3f})')
