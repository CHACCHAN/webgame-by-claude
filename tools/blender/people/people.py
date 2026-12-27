"""
The people of Shinjuku's streets: builds `public/models/people/` (the shapes, the atlas, the clips).

    python people.py --work <folder> [--out <folder>] [--only <slot>[:<name>],…] [--jobs 4]

Runs in a Python with numpy, scipy, numba, trimesh and embreex (`requirements.txt`), not in Blender. `--work` keeps the
settled clothes (`cloth/`, half an hour of the solver) and the laid shapes (`shapes/`) between runs; only what is missing
there, or named by `--only`, is made anew. Everything is made here from numbers: bodies of measured proportions
(people_body.py), clothes cut from patterns (people_cut.py, people_legs.py) and hung on them by a cloth solver
(people_solve.py), faces sculpted from proportions (people_head.py), gaits by the textbook (people_walk.py). No scan, no
photograph, nobody's likeness.
"""
import argparse
import gzip
import hashlib
import json
import multiprocessing
import os
import pickle
import sys
import time

import numpy as np
import trimesh
from scipy import ndimage
from scipy.spatial import cKDTree
from trimesh.ray.ray_pyembree import RayMeshIntersector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people_body as B  # noqa: E402
import people_cut  # noqa: E402
import people_shapes as S  # noqa: E402
import people_walk as W  # noqa: E402
from people_head import HAIRLINE, arc, head_middle, within_hair  # noqa: E402
from people_fit import LEVELS, TUBES, grid, outwards  # noqa: E402

#: the atlas' width, and how high it may get
SIZE = (2048, 2048)


# ---- making the shapes

def one(job):
    slot, name, cloth, path = job
    t = time.time()
    made = S.make(slot, name, cloth)
    keep = dict(slot=slot, name=name, tubes={})
    for tube, skin in made['tubes'].items():
        levels = []
        for l in skin.levels:
            p = l['P'].reshape(-1, 3)
            cls, bones, w = skin.weigh(p) if l.get('a') is None or slot != 'top' or tube == 'sleeve' else skin.weigh(p, l['a'])
            levels.append(dict(P=l['P'].astype(np.float32), N=l['N'].astype(np.float32), uv=l['uv'].astype(np.float32), cls=cls, bones=bones, w=w.astype(np.float32)))
        keep['tubes'][tube] = dict(levels=levels, **{k: np.asarray(getattr(skin, k), np.float32) for k in ('normal', 'ao', 'b', 'c', 'bright')}, gap=skin.gap, blunt=getattr(skin, 'blunt', 1))
    pickle.dump(keep, open(path, 'wb'))
    return f'{slot} {name} {time.time() - t:.0f} s, the net off the real surface by ' + ', '.join(f'{k} {t["gap"] * 1000:.1f}' for k, t in keep['tubes'].items()) + ' mm'


def shapes(work, only, jobs):
    """{slot: [shape]}: levels with places, normals, uv, class, bones, shares; and the squares of the atlas"""
    cloth, kept = f'{work}/cloth', f'{work}/shapes'
    os.makedirs(cloth, exist_ok=True)
    os.makedirs(kept, exist_ok=True)
    path = lambda slot, name: f'{kept}/{slot}-{name.replace(":", "-")}.pickle'
    todo = [(slot, name, cloth, path(slot, name)) for slot, names in S.SHAPES.items() for name in names if slot in only or f'{slot}:{name}' in only or not os.path.exists(path(slot, name))]
    if any(slot in ('top', 'bottom', 'skirt', 'bag') for slot, *_ in todo):
        missing = [n for n in S.garments() if not os.path.exists(f'{cloth}/{n.replace(":", "-")}.npz')]
        if missing:
            people_cut.settle(missing, cloth, jobs)
    if todo:
        with multiprocessing.get_context('spawn').Pool(min(jobs, len(todo))) as pool:
            for said in pool.imap_unordered(one, todo):
                print(said, flush=True)
    return {slot: [pickle.load(open(path(slot, name), 'rb')) for name in names] for slot, names in S.SHAPES.items()}


def rim(size):
    """which points of a net lie on its border"""
    r, c = np.indices(size)
    return ((r == 0) | (r == size[0] - 1) | (c == 0) | (c == size[1] - 1)).ravel()


def armholes(made):
    """
    The right sleeve is the left one in a mirror, the trunk's right side is not: it was sewn and hung by itself and fell up to 7 mm otherwise.
    There one looked through a slit beside the arm. The trunk's edge goes to the sleeve, and what lies near it follows.
    """
    for top in made['top']:
        t = top['tubes']
        if 'sleeve' not in t:
            continue
        for l, sleeve in enumerate(t['sleeve']['levels']):
            trunk = [t[n]['levels'][l] for n in ('low', 'front_l', 'front_r', 'back') if n in t]
            P = np.concatenate([v['P'].reshape(-1, 3) for v in trunk]).astype(float)
            ends = [sleeve['P'][i].astype(float) for i in (0, -1)]
            near = [np.linalg.norm(P[None] - e[:, None], axis=-1).min(1).mean() for e in ends]
            ring = ends[int(np.argmin(near))] * (-1, 1, 1)
            edge = np.concatenate([rim(v['P'].shape[:2]) for v in trunk])
            i = np.array([np.argmin(np.where(edge, np.linalg.norm(P - r, axis=-1), 9)) for r in ring])
            way = ring - P[i]
            far = np.linalg.norm(P[:, None] - P[i][None], axis=-1)
            k = far.argmin(1)
            q = np.clip(1 - far.min(1) / .05, 0, 1)
            P += way[k] * (q * q * (3 - 2 * q))[:, None]
            # (and where the two meet both go with the arm by the same share)
            first = 0 if np.argmin(near) == 0 else len(sleeve['cls']) - ring.shape[0]
            meets = [np.linalg.norm(P[:, None] - (ring * (m, 1, 1))[None], axis=-1) for m in (1, -1)]
            at = 0
            for v in trunk:
                n = v['P'].shape[0] * v['P'].shape[1]
                v['P'] = P[at:at + n].reshape(v['P'].shape).astype(np.float32)
                for right, d in zip((1, 0), meets):
                    k = np.nonzero(d[at:at + n].min(1) < 2e-4)[0]
                    j = first + d[at:at + n].argmin(1)[k]
                    v['bones'][k], v['w'][k], v['cls'][k] = sleeve['bones'][j], sleeve['w'][j], sleeve['cls'][j] + right
                at += n


#: tops whose collar is a band that is sewn on (the others' lie open over the cloth)
BANDS = ('knit', 'crop', 'tee', 'blouson', 'rider')


def bands(made):
    """A band round the neck ends in the cloth it is sewn to: it stood 3 to 6 mm off it, and from beside one saw the neck through that."""
    def reach(band, sex):
        """and inside it goes on to the neck, out of sight: a wide one stood open before the throat, with the street behind it"""
        v = band['P'][:, 0].astype(float)
        way = (B.JOINTS[sex]['neck'] - v) * (1, 0, 1)
        way *= np.minimum(1, .016 / np.maximum(np.linalg.norm(way, axis=-1), 1e-6))[:, None]
        band['P'][:, 0] += (way + (0, -.006, 0)).astype(np.float32)

    for top in made['top']:
        t = top['tubes']
        if 'under' in t and top['name'] not in ('m:suit', 'm:open', 'm:coat'):
            for band in t['under']['levels']:
                reach(band, top['name'][0])
        if top['name'].endswith(':hoodie'):
            for hood in t['collar']['levels']:
                # (its two ends meet before the throat: there was a chink)
                P = hood['P']
                P[[0, -1]] = (P[0] + P[-1] * (-1, 1, 1)) / 2 * (0, 1, 1)
                reach(hood, top['name'][0])
        if top['name'].split(':')[1] not in BANDS or 'collar' not in t:
            continue
        for l, band in enumerate(t['collar']['levels']):
            dots = []
            for n in ('front_l', 'front_r', 'back'):
                Q = t[n]['levels'][l]['P'].astype(float)
                u = np.linspace(0, 1, 17)[:, None, None, None, None]
                v = np.linspace(0, 1, 17)[:, None, None, None]
                dots.append(((1 - u) * ((1 - v) * Q[:-1, :-1] + v * Q[:-1, 1:]) + u * ((1 - v) * Q[1:, :-1] + v * Q[1:, 1:])).reshape(-1, 3))
            edge = band['P'][:, -1].astype(float)
            far, k = cKDTree(np.concatenate(dots)).query(edge)
            way = np.concatenate(dots)[k] - edge
            # (on it, not into it: where it dips under the opening's edge that edge throws a black line)
            way *= np.clip(1 - .0005 / np.maximum(far, 1e-5), 0, 1)[:, None]
            band['P'][:, -1] += way.astype(np.float32)
            if band['P'].shape[1] > 3:
                band['P'][:, -2] += (.4 * way).astype(np.float32)
            reach(band, top['name'][0])


def coarse_rows(made):
    """
    From a few metres on a collar had one point at the nape and the next beside the ear: the straight line between them ran through the neck. The coarser
    nets take their rows from the finest one, closer together where the collar goes round (of 45 and 29 rows; alike in all tops). The front of a shirt under
    a jacket (15 rows) missed its widest place: beside the tie one looked through the chest.
    """
    # (the finest net has seven columns, the coarser ones some of these: see `people_tops.py`)
    both = lambda r, half: (*half, *(r - 1 - i for i in half[-2::-1]))
    ROWS = {
        'collar': {1: both(45, (0, 2, 4, 7, 10, 12, 14, 15, 17, 19, 21, 22)), 2: both(45, (0, 4, 10, 14, 17, 20, 22))},
        'under': {1: both(29, (0, 1, 3, 6, 8, 10, 12, 14)), 2: both(29, (0, 5, 9, 14))},
        'bib': {2: (0, 7, 10, 12, 14), 3: (0, 12)},
    }
    for top in made['top']:
        for tube, levels in ROWS.items():
            if tube not in top['tubes']:
                continue
            fine = top['tubes'][tube]['levels'][0]
            r, c = fine['P'].shape[:2]
            for l, rows in levels.items():
                old = top['tubes'][tube]['levels'][l]
                columns = [int(np.argmin(np.abs(fine['uv'][0, :, 0] - u))) for u in old['uv'][0, :, 0]]
                at = np.ix_(rows, columns)
                flat = np.arange(r * c).reshape(r, c)[at].ravel()
                top['tubes'][tube]['levels'][l] = dict(old, P=fine['P'][at].copy(), N=fine['N'][at].copy(), uv=fine['uv'][at].copy(), **{k: fine[k][flat].copy() for k in ('cls', 'bones', 'w')})


def nested(made):
    """
    From a few metres on a figure is made of fewer points, and what lies closely one over the other changes places: necks stood through the collars of
    shirts, shirts and shoulders through those of suits and coats. There every row of a collar steps out, whole, by as much as it lacks.
    """
    def surface(*nets):
        V, F, o = [], [], 0
        for net, tube in nets:
            for side in (1, -1) if TUBES[tube].mirrored else (1,):
                V.append(net['P'].reshape(-1, 3).astype(float) * (side, 1, 1))
                F.append(grid(*net['P'].shape[:2], TUBES[tube].pairs) + o)
                o += len(V[-1])
        return RayMeshIntersector(trimesh.Trimesh(np.concatenate(V), np.concatenate(F), process=False))

    def step(net, tube, inner, most, sign=1):
        P0, N = net['P'].astype(float), net['N'].astype(float)
        rows, columns = P0.shape[:2]
        tri = grid(rows, columns, TUBES[tube].pairs)
        # (the leaf one sees: from the fold outwards)
        fold = min(int(np.argmax(P0[rows // 2, :, 1])), columns - 2)
        tri = tri[(tri % columns).min(1) >= fold]
        way = N[:, fold:].mean(1)
        way /= np.maximum(np.linalg.norm(way, axis=1), 1e-9)[:, None]
        w = np.array([(i, j, 6 - i - j) for i in range(7) for j in range(7 - i)]) / 6
        row = tri // columns
        n = np.einsum('sk,tkx->tsx', w, way[row])
        n /= np.maximum(np.linalg.norm(n, axis=-1), 1e-9)[..., None]
        by = np.zeros(rows)
        for _ in range(6):
            at = np.einsum('sk,tkx->tsx', w, (P0 + sign * (way * by[:, None])[:, None]).reshape(-1, 3)[tri])
            hit, i, face = inner.intersects_location(at.reshape(-1, 3), sign * n.reshape(-1, 3), multiple_hits=True)
            d = np.linalg.norm(hit - at.reshape(-1, 3)[i], axis=1)
            # (what looks the same way lies over it; what looks another way is the far side of something)
            near = (d < most + .004) & (np.sum(inner.mesh.face_normals[face] * n.reshape(-1, 3)[i], 1) > .35)
            far = np.zeros(len(tri) * len(w))
            np.maximum.at(far, i[near], d[near])
            far = far.reshape(len(tri), len(w))
            if far.max() < .0003:
                break
            need = np.zeros(rows)
            for k in range(3):
                np.maximum.at(need, row[:, k], np.where(w[None, :, k] > .16, far, 0).max(1))
            by = np.minimum(by + need + (.001 if sign > 0 else .0025) * (need > 0), most)
            by = np.maximum(by, by[::-1])
            by[1:-1] = np.maximum(by[1:-1], .5 * (by[2:] + by[:-2]))
        net['P'] = (P0 + sign * (way * by[:, None])[:, None]).astype(np.float32)
        return sign * by

    heads = {h['name'][0]: h['tubes']['head'] for h in made['head'] if h['name'] in ('m:a', 'w:a')}
    for top in made['top']:
        t = top['tubes']
        if top['name'].endswith((':hoodie', ':parka')):
            continue
        for l, most in ((1, .009), (2, .013 if 'under' in t else .022)):
            neck = (heads[top['name'][0]]['levels'][l], 'head')
            under = [(t['under']['levels'][l], 'under')] if 'under' in t else []
            chest = [(t[n]['levels'][l], n) for n in ('front_l', 'front_r', 'back', 'low') if n in t]
            # (a man's shirt has a collar of its own over the neck; the rim of what a woman wears under a jacket stays inside that)
            by = [step(net, tube, surface(neck), .7 * most) if top['name'][0] == 'm' else step(net, tube, surface(*chest), most, -1) for net, tube in under]
            if 'collar' in t:
                by.append(step(t['collar']['levels'][l], 'collar', surface(neck, *chest, *under), most))
            print('nested', top['name'], l, *((1000 * b).round(1) for b in by))


def blots(made):
    """Where the cloth hung a hair inside the leg that wears it, the light worked out for it was none: an oval as dark as a burn on a pale trouser leg."""
    for it in made['bottom']:
        t = it['tubes'].get('leg')
        if t is None or it['name'].endswith(':bare'):
            continue
        ao = t['ao'] = t['ao'].astype(float)
        n, m = ao.shape
        rows = np.arange(n)[:, None] / n
        # (the leg's ring is closed: three times beside itself, so that a blot over the seam is one)
        dark = np.tile((ao < .66) & (rows > .5) & (rows < .84), 3)
        lab, k = ndimage.label(dark)
        size = np.bincount(lab.ravel(), minlength=k + 1)
        hole = ndimage.binary_dilation((lab > 0) & (size[lab] > 90), iterations=4)
        q = np.tile(ao, 3)
        q[hole] = np.nan
        near = ndimage.distance_transform_edt(hole, return_distances=False, return_indices=True)
        q = q[tuple(near)]
        for _ in range(400):
            q[hole] = ndimage.uniform_filter(q, 3)[hole]
        # (and where it lies in folds on the shoe the same made black stitches of them: folds are darker below, not cut out)
        low = np.clip((rows - .80) / .03, 0, 1) * (rows < .985)
        soft = np.maximum(ndimage.gaussian_filter(q, 1.6), .70)
        q = q * (1 - low) + np.maximum(np.minimum(q, soft + .06), soft - .04) * low
        t['ao'] = q[:, m:2 * m].astype(np.float32)


#: cuts that nowhere hang over their own border
CROPPED = ('m:short', 'm:thin', 'm:cap')


def napes(made):
    """
    Below the last locks the skin was painted as hair down to one height, and as dark as under them: a black collar on a fair-haired man, a cut edge on
    everybody else. A nape's hair is short, lies in the light and ends in single ones.
    """
    for it in made['head']:
        sex, t = it['name'][0], it['tubes']['head']
        P, uv = t['levels'][0]['P'].astype(float), t['levels'][0]['uv']
        n, m = t['b'].shape
        at = np.meshgrid(np.interp((np.arange(n) + .5) / n, uv[:, 0, 1], np.arange(len(uv))), np.interp((np.arange(m) + .5) / m, uv[0, :, 0], np.arange(uv.shape[1])), indexing='ij')
        th, g = arc(np.stack([ndimage.map_coordinates(P[..., k], at, order=1) for k in range(3)], -1), sex)
        rng = np.random.default_rng(7)
        hairs = ndimage.gaussian_filter1d(rng.normal(0, 1, m), .7, mode='wrap') * 1.6 + ndimage.gaussian_filter1d(rng.normal(0, 1, m), 9, mode='wrap') * 2.5
        # (behind; over the ears and before them it stays as it was)
        behind = np.clip((np.abs(th) - 1.75) / .35, 0, 1)
        ends = -.0815 + .0032 * hairs[None]
        cut = np.clip((g - ends) / .0050 + .5, 0, 1)
        t['b'] = (t['b'] * (1 - behind * (1 - cut))).astype(np.float32)
        if it['name'].startswith('m:old'):
            # (and over a bald crown it thins out: before the edge of his hair stand single ones, each of its own length, right across that edge)
            open_ = S.HAIR['m:thin']['open']
            before = within_hair(th, g, [(h - .013, max(w - .13, .01)) for h, w in open_[2:-1]] + [(open_[-1][0] - .013, .0)])
            across = np.arctan2(g - .02, np.abs(th) * .088 + 1e-6) / (np.pi / 2)
            one = np.random.default_rng(9).uniform(0, 1, (2, 420))
            k = np.clip((across + .4) / 1.4 * 420, 0, 419).astype(int)
            far = one[0][k] ** 1.5 * .018
            stands = np.clip((before - far) / .0015, 0, 1) * (before > 0) * (.30 + .35 * one[1][k]) * np.clip((g - .012) / .012, 0, 1)
            # (at the edge itself they stand close, and under the hair the skin is as dark as that: it showed between the hair's edge and the locks)
            stands = np.maximum(stands, .95 * np.clip((before - .013 - .010 * one[1][k]) / .005, 0, 1) * np.clip((g - .020) / .010, 0, 1))
            t['bright'] = (t['bright'] * (1 + .7 * (one[0][k] - .5) * np.clip(stands * 1.6 - .5, 0, 1))).astype(np.float32)
            t['b'] = np.maximum(t['b'], stands).astype(np.float32)
        light = behind * np.clip((-.052 - g) / .030, 0, 1)
        t['bright'] = (t['bright'] * (1 - light) + np.maximum(t['bright'], .92) * light).astype(np.float32)


def strands(made):
    """
    The locks on a head end where hair ends. Some went on down the neck, over the ears or into the brow, half in the skin, and what stood out of it were
    dark flakes; and single ones stood 2 cm over all the others, torn scraps against the sky.
    """
    def surface(tube):
        P = tube['levels'][0]['P'].astype(float)
        return RayMeshIntersector(trimesh.Trimesh(P.reshape(-1, 3), grid(*P.shape[:2]), process=False))

    skin = {h['name']: surface(h['tubes']['head']) for h in made['head'] if h['name'] in ('m:a', 'w:a', 'm:old')}
    for it in made['hair']:
        if 'locks' not in it['tubes']:
            continue
        name, q, cut, most = it['name'], S.HAIR[it['name']], 0, .0
        mid, low = head_middle(name[0]), q['low'] if np.isscalar(q['low']) and q['low'] > -.10 else -9
        head, hair = skin['m:old' if name == 'm:thin' else f'{name[0]}:a'], surface(it['tubes']['hair'])
        far = .009 if name in ('m:messy', 'w:perm') else .005
        for level in it['tubes']['locks']['levels']:
            P, N = level['P'].astype(float), level['N'].astype(float)
            FINE = 4

            def look(C):
                """height over the head's skin and over the hair (0 where there is none), bearing, height on the head"""
                r = np.linalg.norm(C - mid, axis=-1)
                way = (C - mid) / np.maximum(r, 1e-6)[..., None]
                out = []
                for rays in (head, hair):
                    at, i = rays.intersects_location(np.broadcast_to(mid, (r.size, 3)), way.reshape(-1, 3), multiple_hits=True)[:2]
                    f = np.zeros(r.size)
                    np.maximum.at(f, i, np.linalg.norm(at - mid, axis=1))
                    out.append(np.where(f.reshape(r.shape) > 0, r - f.reshape(r.shape), 0))
                th, g = arc(C, name[0])
                return *out, np.abs(th), g, way

            # over the others: only a little
            above, over, th, g, way = look((P[:, ::2] + P[:, 1::2]) / 2)
            # (over the hair or the skin, whichever is further out: below the hairline the hair's own shell lies in the head)
            over = np.where(over != 0, np.minimum(over, above - .003), 0)
            over = np.where(g > (-.07 if low > -1 else .03), np.maximum(over - far, 0), 0)
            most = max(most, over.max())
            P -= np.repeat(way * (over * .85)[..., None], 2, axis=1)
            # out of the skin and into it again; below the cut; over an ear, which a short cut leaves free, and before it (there the skin's picture has it)
            n = len(P)
            k = np.arange((n - 1) * FINE + 1) / FINE
            i0 = np.minimum(k.astype(int), n - 2)
            Q = P[i0] * (1 - (k - i0))[:, None, None] + P[i0 + 1] * (k - i0)[:, None, None]
            above, _, th, g, _ = look((Q[:, ::2] + Q[:, 1::2]) / 2)
            sides = look(Q)[0]
            # (on the head: what hangs goes down before the neck and the shoulders)
            under = np.logical_or.accumulate(above > .0020, 0) & (above < .0008) & (g > (-.10 if low > -1 else .0))
            # (on the brow, below the hairline, a lock lies on it with both its edges or not at all)
            under |= (th < 1.1) & (within_hair(th, g + .003, HAIRLINE) <= 0) & (np.minimum(sides[:, ::2], sides[:, 1::2]) < .0004)
            under |= (g < low - .004) & (th > 1.75)
            if name in CROPPED:
                beyond = within_hair(th + .05, g + .004, q['open']) <= 0
                under |= beyond & ~beyond[:1]
                under |= (th > 1.0) & (th < 1.98) & (g < .024)
            if name == 'w:bob':
                # (a few hung longer than all the others, half in the jumper: dashes on its back)
                under |= g < q['low'] - .001
            if name == 'm:thin':
                # (round a bald crown the hair thins out: its edge is the shell's, single hairs painted; locks that stood there with their broad ends were a torn wig)
                each = np.random.default_rng(5).uniform(-1, 1, th.shape[1])
                under |= within_hair(th, g, q['open']) < .013 + .007 * each
            if name == 'm:parted':
                # (and one single lock lay across the brow, its end a black dot between the eyes)
                under |= (th > 1.5) & (th < 1.98) & (g < .016) | (th > 1.1) & (th < 1.98) & (g < .004) | (th < .5) & (g < .062)
            if name == 'w:tied':
                # (combed back it goes over the ear and behind it, never through it; the few locks at the temple end beside the eye, each at its own height: longer they lay half
                # in the cheek as dark blocks; no single lock like a scar on the brow)
                each = np.random.default_rng(3).uniform(-1, 1, th.shape[1])
                under |= (th > 1.15) & (th < 1.80) & (g < .024 + .006 * each) | (th < 1.2) & (g < -.012 + .016 * each) | (th < .55) & (g < .056)
            for i in np.nonzero(under.any(0))[0]:
                to = max(k[int(under[:, i].argmax())] - 1 / FINE, 0)
                near = np.round(np.arange(n) * to / (n - 1)).astype(int)
                for c in (2 * i, 2 * i + 1):
                    for A in (P, N):
                        A[:, c] = np.stack([np.interp(np.arange(n) * to / (n - 1), np.arange(n), A[:, c, e]) for e in range(3)], -1)
                    # (and it moves with the bones of where it is now: with those of where it was, a head bent forward drew it out again, a row of dashes on the nape)
                    for key in ('bones', 'w', 'cls'):
                        level[key].reshape(*level['P'].shape[:2], -1)[:, c] = level[key].reshape(*level['P'].shape[:2], -1)[near, c]
                cut += 1
            level['P'], level['N'] = P.astype(np.float32), N.astype(np.float32)
        print('strands', name, cut, 'cut,', round(most * 1000), 'mm too high')


def shod(made):
    """
    Trousers were hung over one kind of shoe, and people wear them with any: a sneaker's heel stood through every pair of slacks as a torn white patch.
    Behind and beside the foot the leg goes out round whatever shoe there is for that sex, before it the hem lies on the shoe.
    """
    clear, most = .007, .030
    for sex in 'mw':
        shoes = []
        for s in made['shoes']:
            # (a boot is worn over slim ones and under skirts: nobody has it under these)
            if s['name'].startswith(sex) and not s['name'].endswith(':boot'):
                P = s['tubes']['shoe']['levels'][0]['P'].astype(float)
                shoes.append(RayMeshIntersector(trimesh.Trimesh(P.reshape(-1, 3), grid(*P.shape[:2]), process=False)))
        mid = B.JOINTS[sex]['ankle'] * (1, 0, 1)
        for it in made['bottom']:
            if not it['name'].startswith(sex) or it['name'].endswith(':bare'):
                continue
            far = 0
            for level in it['tubes']['leg']['levels']:
                P = level['P'].astype(float)
                p = P[:-1].reshape(-1, 3)
                d = (p - mid) * (1, 0, 1)
                r = np.linalg.norm(d, axis=1)
                d /= np.maximum(r, 1e-6)[:, None]
                out, up = np.zeros(len(p)), np.zeros(len(p))
                low = p[:, 1] < .20
                for ray in shoes:
                    at, i = ray.intersects_location(p * (0, 1, 0) + mid, d, multiple_hits=True)[:2]
                    reach = np.zeros(len(p))
                    np.maximum.at(reach, i, np.linalg.norm((at - mid) * (1, 0, 1), axis=1))
                    out = np.maximum(out, np.where(low & (reach > 0), reach + clear - r, 0))
                    at, i = ray.intersects_location(p * (1, 0, 1) + (0, .4, 0), np.tile((0, -1.0, 0), (len(p), 1)), multiple_hits=False)[:2]
                    top = np.zeros(len(p))
                    np.maximum.at(top, i, at[:, 1])
                    up = np.maximum(up, np.where(low & (top > 0), top + .004 - p[:, 1], 0))
                # (the shorter way out of the shoe; ahead of the ankle that is up: and the hem goes round in one line, not from point to point)
                shape, ring = P[:-1].shape, lambda a: np.concatenate([a[:, -3:-1], a, a[:, 1:3]], 1)
                before = d[:, 2] > .45
                side = np.minimum(np.where(before, 0, np.where(out > .045, 0, out)), most).reshape(shape[:2])
                rise = np.minimum(np.where(before, up, 0), most).reshape(shape[:2])

                def even(a):
                    soft = ndimage.maximum_filter(ring(a), (1 if len(a) < 8 else 3, 3), mode='nearest')
                    return np.maximum(ndimage.gaussian_filter(soft, (.6, .8), mode='nearest')[:, 2:-2], a)
                side, rise = even(side), even(rise)
                move = d.reshape(shape) * side[..., None] + rise[..., None] * (0, 1.0, 0)
                P[:-1] += move
                P[-1] += move[-1]
                level['P'] = P.astype(np.float32)
                far = max(far, np.linalg.norm(move, axis=-1).max())
            print('shod', it['name'], round(far * 1000), 'mm')


def bared(made):
    """A bare thigh above every hem is thinner than it is: at every step a sliver of skin came through the seat of a skirt, where the cloth lies on it."""
    for it in made['bottom']:
        if not it['name'].endswith(':bare'):
            continue
        for level in it['tubes']['leg']['levels']:
            P = level['P'].astype(float)
            mid = P.mean(1, keepdims=True)
            t = np.clip((P[..., 1:2] - .54) / .16, 0, 1)
            level['P'] = (mid + (P - mid) * (1 - .30 * t * t * (3 - 2 * t))).astype(np.float32)


# ---- the atlas

def picture_size(slot, tube, h, w):
    """Spend the pixels where one sees a difference up close. A head keeps 336 of its 512 samples across.
    The finest patterns of a coat (weave, stripes and checks) are drawn in the shader, outside these pictures.
    """
    scale = 336 / 512 if tube == 'head' else .5 if slot == 'hair' else .45 if slot in ('top', 'bottom', 'skirt') else .75
    return tuple(max(2, 2 * round(d * scale / 2)) for d in (h, w))


def smaller(tile, h, w, sheet):
    """Filter the six linear channels before laying them together. A sleeve wraps around the arm, a sheet ends at its edge.
    Two lobes of a windowed sinc keep eyelashes and seams thin without sharpening one atlas entry against its neighbour.
    """
    def axis(a, n, wrap):
        step = len(a) / n
        centre = (np.arange(n) + .5) * step - .5
        radius = int(np.ceil(2 * step))
        index = np.floor(centre[:, None]).astype(int) + np.arange(1 - radius, radius + 1)
        x = (centre[:, None] - index) / step
        weight = np.sinc(x) * np.sinc(.5 * x) * (np.abs(x) < 2)
        weight /= weight.sum(axis=1, keepdims=True)
        sample = index % len(a) if wrap else index.clip(0, len(a) - 1)
        return np.einsum('ik,ikjc->ijc', weight.astype(np.float32), a[sample])
    return axis(axis(tile, h, False).swapaxes(0, 1), w, not sheet).swapaxes(0, 1)


def pack(made, size=SIZE):
    """places every square on shelves; returns {(slot, name, tube): (x, y, w, h)} and the pictures (rows from v = 0 up)"""
    items, seen, like = [], {}, {}
    for slot, list_ in made.items():
        for s in list_:
            for tube, t in s['tubes'].items():
                # (alike pictures are there once: a head without its ears, the picture of loose locks)
                key = hashlib.sha1(b''.join(np.round(t[k] * 255).astype(np.int16).tobytes() for k in ('normal', 'ao', 'b', 'c', 'bright'))).hexdigest()
                if key in seen:
                    like[slot, s['name'], tube] = seen[key]
                    continue
                seen[key] = slot, s['name'], tube
                items.append((slot, s['name'], tube, *picture_size(slot, tube, *t['ao'].shape), t))
    items.sort(key=lambda i: (-i[3], -i[4], i[0], i[1], i[2]))
    gap, where, shelves = 4, {}, []
    for slot, name, tube, h, w, _ in items:
        for shelf in shelves:
            if shelf[1] >= h and shelf[1] <= h * 1.35 and shelf[2] + w + gap <= size[0]:
                break
        else:
            y = shelves[-1][0] + shelves[-1][1] + gap if shelves else 0
            if y + h > size[1]:
                raise SystemExit(f'the atlas is full at {slot} {name} {tube}')
            shelf = [y, h, 0]
            shelves.append(shelf)
        where[slot, name, tube] = (shelf[2], shelf[0], w, h)
        shelf[2] += w + gap
    used = (shelves[-1][0] + shelves[-1][1] + 15) // 16 * 16
    a, b = np.zeros((used, size[0], 3), np.float32), np.zeros((used, size[0], 3), np.float32)
    a[:] = (.5, .5, 1)
    b[:] = (0, 0, .5)
    for slot, name, tube, h, w, t in items:
        x, y, _, _ = where[slot, name, tube]
        for img, tile in ((a, np.stack([t['normal'][..., 0] * .5 + .5, t['normal'][..., 1] * .5 + .5, np.clip(t['ao'], 0, 1.1) / 1.1], -1)), (b, np.stack([t['b'], t['c'], t['bright'] * .5], -1))):
            tile = smaller(tile, h, w, TUBES[tube].sheet)
            # (its edges go on into the gap, so that a smaller picture of it does not mix with its neighbours)
            p = np.pad(tile, ((2, 2), (2, 2), (0, 0)), 'edge')
            if not TUBES[tube].sheet:
                p[2:-2, :2], p[2:-2, -2:] = tile[:, -2:], tile[:, :2]
            y0, x0 = max(y - 2, 0), max(x - 2, 0)
            q = p[y0 - (y - 2):, x0 - (x - 2):]
            q = q[:used - y0, :size[0] - x0]
            img[y0:y0 + q.shape[0], x0:x0 + q.shape[1]] = q
    for k, v in like.items():
        where[k] = where[v]
    return where, a, b, used


# ---- the file the game reads

#: 0.1 mm a step
STEP = 1e4
#: where the slots' vertices lie: slots that are drawn twice (the hands) are stored once
STORES = [k for k in dict.fromkeys(t.slot for t in TUBES.values())]


def nets(made):
    """per tube and level its rows and columns, where they lie on its square, and which way its faces look: alike in all shapes"""
    out = {}
    for list_ in made.values():
        for s in list_:
            for n, t in s['tubes'].items():
                net = [dict(size=l['P'].shape[:2], u=np.round(l['uv'][0, :, 0], 5).tolist(), v=np.round(l['uv'][:, 0, 1], 5).tolist()) for l in t['levels']]
                if out.setdefault(n, dict(net=net, flip=0))['net'] != net:
                    raise SystemExit(f'{s["name"]} {n}: another net than the others of its kind')
                # (the coarser ones have the same net, and few points that lie nearly in a line)
                for i, l in enumerate(t['levels'][:2]):
                    k = outwards(l, grid(*net[i]['size'], TUBES[n].pairs))
                    if out[n]['flip'] not in (0, k):
                        raise SystemExit(f'{s["name"]} {n} level {i}: its faces look inwards')
                    out[n]['flip'] = k
    return out


def layers(made, cloth):
    """
    What lies over what, per top: the height of its hem (0: it is tucked in), how much narrower a skirt has to be under it, m a
    shoulder bag and a pack's straps are held further out by it. Clothes were hung on bodies, not on each other: `PeopleView.ts` `vertex` draws in what
    is out of sight.
    """
    def reach(tubes, y, share=100):
        """per bearing (24 of them) how far tubes come from the middle at a height (`share`: their folds left out)"""
        p = np.vstack([t['levels'][0]['P'].reshape(-1, 3) for t in tubes])
        p = np.vstack([p, p * (-1, 1, 1)])
        p = p[np.abs(p[:, 1] - y) < .022]
        far, at, out = np.hypot(p[:, 0], p[:, 2]), np.arctan2(p[:, 0], p[:, 2]), np.full(24, np.nan)
        for i in range(24):
            k = np.abs(np.angle(np.exp(1j * (at - i * np.pi / 12)))) < .16
            if k.any():
                out[i] = np.percentile(far[k], share)
        return out
    out = {}
    hips, packs = {sex: S.hip_bag(sex, cloth)[2] for sex in 'mw'}, {sex: S.pack_out(sex, cloth) for sex in 'mw'}
    for top in made['top']:
        name, low = top['name'], top['tubes']['low']['levels'][0]['P']
        sex, tucked = name[0], name in TUCKED
        hem = 0 if tucked else float(np.percentile(low[..., 1].min(0), 90))
        skirts = {}
        for s in made['skirt'] if sex == 'w' and not tucked else []:
            k = [reach([top['tubes']['low']], y, 30) / reach(list(s['tubes'].values()), y) for y in np.arange(hem + .02, 1.02, .03)]
            skirts[s['name']] = round(float(np.clip(1.03 - np.nanmin(k), 0, .56)), 3)
        out[name] = dict(hem=round(hem, 3), skirts=skirts, hip=round(hips[sex][S.TOPS[name][0]], 4), pack=round(packs[sex][S.TOPS[name][0]], 4))
    return out


#: tops worn inside the trousers or the skirt
TUCKED = ('m:shirt', 'w:blouse')


def store(made, where, used, over):
    """
    `people.bin`: a line of JSON, then the blocks it names (little endian). A slot's vertices are those of its tubes one
    after the other (`TUBES`' order), ring by ring; a shape that lacks a tube has it drawn together in one point.
    """
    blocks, known = [], nets(made)

    def block(name, a):
        blocks.append((name, a))
    for l in range(LEVELS):
        P, N, B_, C_, W_ = [], [], [], [], []
        for slot in STORES:
            tubes = [n for n, t in TUBES.items() if t.slot == slot and n in known]
            for s in made[slot]:
                for n in tubes:
                    r, c = known[n]['net'][l]['size']
                    if n in s['tubes']:
                        v = s['tubes'][n]['levels'][l]
                        p, m = v['P'].reshape(-1, 3), v['N'].reshape(-1, 3)
                        cls, bones, w = v['cls'], v['bones'], v['w']
                    else:
                        p, m = np.zeros((r * c, 3)), np.tile([0, 1.0, 0], (r * c, 1))
                        cls, bones, w = np.zeros(r * c, int), np.zeros((r * c, 3), int), np.tile([1.0, 0, 0], (r * c, 1))
                    P.append(p), N.append(m), C_.append(cls), B_.append(bones), W_.append(w)
        P, N, C_, B_, W_ = (np.concatenate(x) for x in (P, N, C_, B_, W_))
        block(f'place{l}', np.round(P * STEP).astype('<i2'))
        # a normal on an octahedron
        n = N / np.abs(N).sum(1)[:, None]
        o = np.where((n[:, 1] >= 0)[:, None], n[:, [0, 2]], (1 - np.abs(n[:, [2, 0]])) * np.where(n[:, [0, 2]] >= 0, 1, -1))
        block(f'normal{l}', np.round(o * 127).astype('i1'))
        block(f'bones{l}', (B_[:, 0] + 32 * B_[:, 1] + 1024 * B_[:, 2]).astype('<u2'))
        block(f'class{l}', C_.astype('u1'))
        block(f'share{l}', np.round(W_[:, :2] * 255).astype('u1'))
    # the clips: a row a frame (the first once more at the end), three texels a bone
    figures, rows, at, bodies, overs = {}, [], 0, [], []
    clips = {s: W.clips(B.JOINTS[s], s) for s in 'mw'}

    def lay(m):
        """bones × frames × 3 × 4 → frames × (3 · bones) × 4"""
        nonlocal at
        m = np.concatenate([m, m[:, :1]], 1)
        rows.append(np.moveaxis(m, 0, 1).reshape(m.shape[1], -1, 4))
        first, at = at, at + 3 * len(m)
        return first
    for sex, c in clips.items():
        arm = {k: {n: m for n, m in c[k]} for k in ('arm_l', 'arm_r')}
        head = {n: m for n, m in c['head']}
        for name, stride, speed, m in c['body']:
            bodies.append(dict(sex=sex, name=name, stride=round(stride, 4), speed=speed, at=lay(np.concatenate([m, arm['arm_l'][name], arm['arm_r'][name], head[name]]))))
        names = [n for n, *_ in c['body']]
        for n in arm['arm_l']:
            if n not in names:
                overs.append(dict(sex=sex, part='arm', name=n, at=lay(np.concatenate([arm['arm_l'][n], arm['arm_r'][n]]))))
        for n in head:
            if n not in names:
                overs.append(dict(sex=sex, part='head', name=n, at=lay(head[n])))
        j = B.JOINTS[sex]
        figures[sex] = dict(high=round(float(j['top'][1]), 4), eye=round(float(j['head'][1] + .057), 4), grip=[round(float(x), 4) for x in c['figure'].grip])
    block('clips', np.concatenate(rows, 1).astype('<f2'))
    head = dict(
        about="the people of Shinjuku's streets: tools/blender/people/people.py", atlas=[SIZE[0], int(used)], step=STEP, clip=[at, W.FRAMES + 1], body=len(W.BODY), arm=len(W.ARM), head=len(W.HEAD),
        tubes=[dict(name=n, slot=t.slot, mirrored=t.mirrored, pairs=t.pairs, flip=known[n]['flip'] or 1, u=[k['u'] for k in known[n]['net']], v=[k['v'] for k in known[n]['net']]) for n, t in TUBES.items() if n in known],
        slots=STORES, shapes={k: S.SHAPES[k] for k in STORES},
        # (`blunt`: of the locks' picture only so much is on a strip: its hairs are cut there)
        squares={k: [{n: (lambda x, y, w, h: [x, y, w, round(h * t.get('blunt', 1))])(*where[k, s['name'], n]) for n, t in s['tubes'].items()} for s in made[k]] for k in STORES},
        figures=figures, clips=bodies, overs=overs, over=over, blocks=[],
    )
    body, pos = [], 0
    for name, a in blocks:
        # (columns of alike numbers side by side pack better)
        q = a if a.ndim == 1 or name == 'clips' else a.T
        raw = np.ascontiguousarray(q).tobytes()
        raw += b'\0' * (-len(raw) % 4)
        head['blocks'].append(dict(name=name, type=a.dtype.str.lstrip('|<'), at=pos, count=int(a.size), of=1 if a.ndim == 1 else a.shape[-1]))
        body.append(raw)
        pos += len(raw)
    line = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode()
    line += b' ' * (-(len(line) + 4) % 4)
    return len(line).to_bytes(4, 'little') + line + b''.join(body)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--work', required=True)
    p.add_argument('--out')
    p.add_argument('--only', default='')
    p.add_argument('--jobs', type=int, default=4)
    a = p.parse_args()
    if os.environ.get('PEOPLE_KEEP'):
        os.makedirs(os.environ['PEOPLE_KEEP'], exist_ok=True)
    made = shapes(a.work, set(filter(None, a.only.split(','))), a.jobs)
    coarse_rows(made)
    armholes(made)
    bands(made)
    nested(made)
    blots(made)
    shod(made)
    bared(made)
    napes(made)
    strands(made)
    where, first, second, used = pack(made)
    print('atlas', SIZE[0], 'x', used, flush=True)
    for l in range(LEVELS):
        print('level', l, 'triangles', sum((2 if TUBES[n].mirrored else 1) * len(grid(*k['net'][l]['size'], TUBES[n].pairs)) for n, k in nets(made).items()))
    if a.out:
        os.makedirs(a.out, exist_ok=True)
        over = layers(made, f'{a.work}/cloth')
        json.dump(over, open(f'{a.work}/over.json', 'w'))
        data = store(made, where, used, over)
        with open(f'{a.out}/people.bin', 'wb') as f:
            f.write(gzip.compress(data, 9, mtime=0))
        # (the two pictures as bytes, rows from v = 0; `frontend/tools/people-atlas.cjs` makes WebP of them)
        for name, px in (('cloth', first), ('dye', second)):
            np.round(np.clip(px, 0, 1) * 255).astype(np.uint8).tofile(f'{a.work}/{name}-{SIZE[0]}x{used}.rgb')
        print('people.bin', os.path.getsize(f'{a.out}/people.bin'), 'bytes', flush=True)
