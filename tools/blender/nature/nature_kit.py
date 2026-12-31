"""
Building blocks for the game's vegetation (trees, bushes): Blender 5 (bpy), run headless by the per-species scripts.

A species script describes a tree in numbers (a branching recipe, its twigs, its bark) and `run()` makes of it:
  1. the twig sprites: the script's modelled twigs (needles / leaves as geometry) rendered from above with Cycles
     into cells of the leaf texture: colour + cutout, normal, and a thickness mask (how much light passes);
  2. the bough sprites: one of the tree's own boughs with its twig cards, rendered from above and from the side
     into two more cells (what the reduced levels of detail are made of);
  3. the bark: a tiling band at the bottom of the same texture (numpy, periodic), so a whole tree is one material;
  4. per shape variant (a seed) the meshes lod0 (boughs as tubes, twig cards), lod1 (bough cards + thick boughs),
     lod2 (few big cards; also what throws the shadow), and an impostor: eight views around the tree in an atlas
     (colour + cutout, normals in the view's frame);
  5. the GLB (geometry only: `v<k>_lod<n>`, `v<k>_imp`) and the textures as PNG files next to it, which
     tools/blender-models.cjs puts into the GLB's materials (`foliage`, `impostor`) and compresses.

Frame: the game's (metres, +Y up); written to Blender as (x, -z, y) so the glTF exporter with export_yup gives the
game's axes back.
Vertex data of the meshes: normal = the crown's volume normal for foliage (so a crown shades as a volume, not as
cards), colour = (ambient occlusion, sway weight of the branch, flutter weight of the leaf, phase).

Fields a species may leave out (the forest's trees do; the street trees need them), each explained where it is read:
  recipe: `canopy` (light and shade by the crown's own leaf masses), `clump_pick` / `clump_mirror` / `clump_trim` (the
  bough sprites), `clump_mass` (a heap of leaves in place of a bough's picture: every broadleaf), `lod2_branch_r` / `lod2_up` (the far level), `limb_bark` (the limbs' bark to the scale of their
  thickness), a level's `knob` (limbs cut back every winter);
  recipe: `light` (a clipped shrub's own light and way out at a point of it, instead of the crown's masses);
  recipe['leaf']: `laid` (the cards laid by the species itself, on no twig of the skeleton), `clear` (no leaves below this height), `lone` (no leaves that hang free of the crown), `afloat` (nor
  any that look so from the street), `way` / `shears` / `tip_angle` (a clipped shrub);
  recipe: `wood` (stems that are seen from a few metres off: `timber.py`, which says what is in it), the trunk's and a level's `way` (its
  own centrelines: `timber.sweep`);
  species: `veil` (keeps the bark's relief through the compression of the normal map).
"""
import math
import os
import sys

import bpy
import numpy as np

import timber

TEX = 1024            # the leaf texture (sprites above, the bark band below)
BARK_H = 256          # rows of the bark band, PAD of them at each edge repeat the band's far side (mip bleeding)
PAD = 8
SPR_H = TEX - BARK_H


class Cell:
    """a rectangle of the leaf texture in pixels (y down)"""

    def __init__(self, x, y, w, h):
        self.x, self.y, self.w, self.h = x, y, w, h

    def uv(self, s, t):
        """s across (0 left … 1 right), t from the bottom of the cell (0, the stem's base) to its top"""
        return ((self.x + s * self.w) / TEX, (self.y + (1 - t) * self.h) / TEX)


CELLS = {
    'twig0': Cell(0, 0, 256, 384),
    'twig1': Cell(0, 384, 256, 384),
    'top': Cell(256, 0, 448, 768),
    'side': Cell(704, 0, 320, 768),
}
BARK_V = ((SPR_H + PAD) / TEX, (TEX - PAD) / TEX)


class Rng:
    def __init__(self, seed):
        self.g = np.random.default_rng(seed)

    def u(self, a=0.0, b=1.0):
        return float(self.g.uniform(a, b))

    def n(self, s=1.0):
        return float(self.g.normal(0, s))

    def vec(self):
        v = self.g.normal(0, 1, 3)
        return v / np.linalg.norm(v)

    def child(self):
        return Rng(int(self.g.integers(1 << 31)))


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-12)


UP = np.array([0.0, 1.0, 0.0])


def perp(t):
    """a unit vector across `t`, as level as it gets"""
    s = np.cross(UP, t)
    if np.linalg.norm(s) < 1e-4:
        s = np.cross(np.array([1.0, 0, 0]), t)
    return unit(s)


# ------------------------------------------------------------------------------------------------ geometry

class Geo:
    """triangles with per-vertex position, normal, uv (image coordinates, v down), colour and a leaf flag"""

    def __init__(self):
        self.P, self.N, self.UV, self.C, self.T, self.L, self.S = [], [], [], [], [], [], []
        self.n = 0

    def add(self, P, N, UV, C, T, leaf, at=None):
        """`at`: where in the crown the vertices take their light from (`Canopy`), if not where they are"""
        P = np.asarray(P, float).reshape(-1, 3)
        self.P.append(P)
        self.S.append(P if at is None else np.asarray(at, float).reshape(-1, 3))
        self.N.append(np.asarray(N, float).reshape(-1, 3))
        self.UV.append(np.asarray(UV, float).reshape(-1, 2))
        self.C.append(np.asarray(C, float).reshape(-1, 4))
        self.T.append(np.asarray(T, int).reshape(-1, 3) + self.n)
        self.L.append(np.full(len(P), 1.0 if leaf else 0.0))
        self.n += len(P)

    def arrays(self):
        cat = lambda a, w: np.concatenate(a) if a else np.zeros((0, w))
        return cat(self.P, 3), cat(self.N, 3), cat(self.UV, 2), cat(self.C, 4), cat(self.T, 3).astype(int), (np.concatenate(self.L) if self.L else np.zeros(0))

    def tris(self):
        return sum(len(t) for t in self.T)


def tube(geo, pts, rad, sides, rep, ao, sway, phase, collar=0, rings=False, foot=None, root_h=1.65):
    """
    A branch: rings of `sides` around the path. Bark: u runs along the branch and turns back every `rep` metres
    (mirrored repeat: the texture needs no wrap and the mesh no seam rings), v once around inside the bark band.
    `rings`: it turns at rings only, as it does on a trunk with a `collar`. `foot` = (flare, its height): the spans at the ground
    get rings of their own, and the roots run out into it (a trunk of half-metre spans stood on a lawn like a cut-off cone).
    `root_h`: how high the roots' ridges climb the stem (m; a planted tree's in a street or a park: to the knee, or it wears a skirt).
    """
    pts = np.asarray(pts, float)
    n = len(pts)
    at = np.arange(n, dtype=float)
    if foot:
        y0, whole = pts[:, 1], n
        fine = [i + k / 5 for i in range(n - 1) if y0[i] < 0.75 for k in range(1, 5)]
        t = np.sort(np.concatenate([at, fine]))
        bare = rad / (1 + foot[0] * np.exp(-np.maximum(y0, 0) / foot[1]))
        pts = np.stack([np.interp(t, at, pts[:, k]) for k in range(3)], axis=1)
        rad = np.interp(t, at, bare) * (1 + foot[0] * np.exp(-np.maximum(pts[:, 1], 0) / foot[1]))
        ao, sway = np.interp(t, at, ao), np.interp(t, at, sway)
        at, n = t, len(t)
    tang = np.gradient(pts, axis=0)
    tang /= np.linalg.norm(tang, axis=1, keepdims=True) + 1e-12
    side = perp(tang[0])
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    rings = rings or bool(collar)
    if rings:
        # Turn the mirrored bark at rings. Folding a repeat midway through a span
        # could map both rings to the same texel, stretching it over metres of trunk.
        steps = max(1, round(rep * (at[-1]) / arc[-1]))
    P, N, UV, C = [], [], [], []
    for i in range(n):
        # carry the frame along (no twist)
        side = unit(side - tang[i] * np.dot(side, tang[i]))
        bi = np.cross(tang[i], side)
        x = at[i] / steps if rings else arc[i] / rep
        u = 1 - abs((x % 2) - 1)
        for k in range(sides + 1):
            a = 2 * math.pi * k / sides
            d = math.cos(a) * side + math.sin(a) * bi
            P.append(pts[i] + d * rad[i])
            N.append(d)
            UV.append((u, BARK_V[0] + (BARK_V[1] - BARK_V[0]) * k / sides))
            C.append((ao[i], sway[i], 0.0, phase))
    T = []
    for i in range(n - 1):
        for k in range(sides):
            a, b = i * (sides + 1) + k, (i + 1) * (sides + 1) + k
            T += [(a, a + 1, b + 1), (a, b + 1, b)]
    if collar:
        # Carry the same bark over the root flutes. Keep the seam vertex
        # identical on both sides and let the normals follow the taper.
        around = np.reshape(P, (n, sides + 1, 3))
        angles = np.arange(sides + 1) * (2 * math.pi / sides)
        flutes = (0.5 + 0.5 * np.cos(4 * angles + 0.65 * np.sin(3 * angles))) ** 2
        height = np.maximum(pts[:, 1], 0)
        root = np.clip(1 - height / root_h, 0, 1) ** 2
        scale = 1 + collar * root[:, None] * (flutes - 0.2)
        if foot:
            # (the roots themselves, each its own size: they leave the stem a hand above the ground. Rounded and more than the flutes:
            # four pointed ones stood on a lawn like the corners of a tent)
            more = 0.5 + 0.5 * np.cos(6 * angles + 1.1 * np.sin(2 * angles) + 2)
            scale = scale + collar * np.exp(-height / 0.17)[:, None] * (np.sqrt(flutes) * 0.55 + more * (0.42 + 0.2 * np.sin(angles + 1)) - 0.2)
        P = pts[:, None] + (around - pts[:, None]) * scale[:, :, None]
        along = np.gradient(P[:, :-1], axis=0)
        across = np.roll(P[:, :-1], -1, 1) - np.roll(P[:, :-1], 1, 1)
        N = np.cross(across, along)
        N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
        N = np.concatenate([N, N[:, :1]], axis=1)
        C = np.reshape(C, (n, sides + 1, 4))
        C[:, :, 0] *= 1 - root[:, None] * (0.5 - 0.25 * flutes)
    geo.add(P, N, UV, C, T, False)


def card(geo, base, axis, side, nrm, length, width, cell, ao, sway, phase, bend=0.0, segs=2, flutter=(0.15, 1.0), mirror=False, fold=0.0):
    """
    a twig card: a strip from `base` along `axis`, `width` across, sagging by `bend` × length at its tip. `fold`: its two
    halves hang down from the middle like a roof by this angle (rad), or a crown seen from under it is a pile of sheets
    """
    P, N, UV, C, T = [], [], [], [], []
    if fold:
        hang, reach = math.sin(fold), math.cos(fold)
        for j in range(segs + 1):
            t = j / segs
            c = base + axis * (length * t) - nrm * (bend * length * t * t)
            for e in (0, 0.5, 1):
                P.append(c + side * (width * (e - 0.5) * reach) - nrm * (width * abs(e - 0.5) * hang))
                N.append(unit(nrm * reach + side * ((e - 0.5) * 2 * hang)))
                UV.append(cell.uv((1 - e) if mirror else e, t))
                C.append((ao, sway[0] + (sway[1] - sway[0]) * t, flutter[0] + (flutter[1] - flutter[0]) * t, phase))
        for j in range(segs):
            for a in (j * 3, j * 3 + 1):
                T += [(a, a + 1, a + 4), (a, a + 4, a + 3)]
        geo.add(P, N, UV, C, T, True)
        return
    for j in range(segs + 1):
        t = j / segs
        c = base + axis * (length * t) - nrm * (bend * length * t * t)
        for e in (0, 1):
            P.append(c + side * (width * (e - 0.5)))
            N.append(nrm)
            UV.append(cell.uv((1 - e) if mirror else e, t))
            C.append((ao, sway[0] + (sway[1] - sway[0]) * t, flutter[0] + (flutter[1] - flutter[0]) * t, phase))
    for j in range(segs):
        a = j * 2
        T += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
    geo.add(P, N, UV, C, T, True)


def quad(geo, corners, cell, ao, sway, phase, flutter=0.5, mirror=False, trim=0):
    """
    A flat card on four corners (bottom-left, bottom-right, top-right, top-left of the cell). `trim`: the card and its
    picture end this many texels short of the cell's foot (a third of it at the other sides): under the foot lies the
    bark band, and from far off its opaque edge stood as a thin line in the air.
    """
    P = np.asarray(corners, float)
    n = unit(np.cross(P[1] - P[0], P[3] - P[0]))
    UV = [cell.uv(0, 0), cell.uv(1, 0), cell.uv(1, 1), cell.uv(0, 1)]
    if trim:
        s0, t0, t1 = trim / 3 / cell.w, trim / cell.h, 1 - trim / 3 / cell.h
        at = ((s0, t0), (1 - s0, t0), (1 - s0, t1), (s0, t1))
        UV = [cell.uv(*q) for q in at]
        P = np.array([(P[0] * (1 - u) + P[1] * u) * (1 - v) + (P[3] * (1 - u) + P[2] * u) * v for u, v in at])
    if mirror:
        UV = [UV[1], UV[0], UV[3], UV[2]]
    C = [(ao, sway[0], flutter * 0.3, phase), (ao, sway[0], flutter * 0.3, phase), (ao, sway[1], flutter, phase), (ao, sway[1], flutter, phase)]
    # (its corners are air: the leaves on it stand further in)
    mid = P.mean(axis=0)
    geo.add(P, [n] * 4, UV, C, [(0, 1, 2), (0, 2, 3)], True, at=mid + (P - mid) * 0.55)


# ------------------------------------------------------------------------------------------------ the skeleton

class Branch:
    def __init__(self, level, pts, rad, plane, parent=None, sway0=0.0, flex=0.0):
        self.level, self.pts, self.rad, self.plane, self.parent = level, np.asarray(pts, float), np.asarray(rad, float), plane, parent
        self.children, self.sites = [], []
        self.arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(self.pts, axis=0), axis=1))])
        self.length = float(self.arc[-1])
        self.sway0, self.flex = sway0, flex
        self.phase = 0.0

    def at(self, t):
        """position, tangent, radius and sway weight at the fraction t of the length"""
        s = t * self.length
        i = int(np.clip(np.searchsorted(self.arc, s) - 1, 0, len(self.pts) - 2))
        f = (s - self.arc[i]) / max(self.arc[i + 1] - self.arc[i], 1e-9)
        p = self.pts[i] + (self.pts[i + 1] - self.pts[i]) * f
        return p, unit(self.pts[i + 1] - self.pts[i]), self.rad[i] + (self.rad[i + 1] - self.rad[i]) * f, min(1.0, self.sway0 + self.flex * t)

    def sway(self):
        return np.minimum(1.0, self.sway0 + self.flex * self.arc / max(self.length, 1e-9))

    def walk(self):
        yield self
        for c in self.children:
            yield from c.walk()

    def ancestor(self, level):
        b = self
        while b is not None and b.level > level:
            b = b.parent
        return b


class Site:
    """a twig card: where, which way, how big"""

    def __init__(self, base, axis, side, nrm, length, width, cell, sway, phase, branch, bend):
        self.base, self.axis, self.side, self.nrm, self.length, self.width = base, axis, side, nrm, length, width
        self.cell, self.sway, self.phase, self.branch, self.bend = cell, sway, phase, branch, bend

    def corners(self):
        tip = self.base + self.axis * self.length
        h = self.side * (self.width / 2)
        return np.array([self.base - h, self.base + h, tip + h, tip - h])


def path(rng, start, d, length, segs, droop=0.0, upturn=0.0, wiggle=0.0):
    """a branch's centreline: it starts along d, sags by `droop`, turns up at the tip by `upturn`, wanders by `wiggle`"""
    pts = [np.asarray(start, float)]
    d = unit(d)
    for k in range(segs):
        t = (k + 0.5) / segs
        d = d + UP * (-droop / segs) + rng.vec() * wiggle / segs
        if t > 0.6:
            d = d + UP * (upturn / segs / 0.4)
        d = unit(d)
        pts.append(pts[-1] + d * (length / segs))
    return np.array(pts)


def grow(spec, rng):
    """the trunk and its branches from the recipe (see a species script for the fields)"""
    tk = spec['trunk']
    H = tk['height'] * rng.u(1 - tk.get('vary', 0.08), 1 + tk.get('vary', 0.08))
    segs = tk['segs']
    lean = rng.vec() * tk.get('lean', 0.03)
    lean[1] = 0
    pts = [np.array([0.0, -0.6, 0.0])]
    d = unit(UP + lean)
    for k in range(segs):
        d = unit(d + rng.vec() * tk.get('wiggle', 0.02) + UP * tk.get('straighten', 0.02))
        pts.append(pts[-1] + d * ((H + 0.6) / segs))
    # (`way`: how it grows is told by the species, from its foot 0.6 m under the origin)
    pts = tk['way'](rng, H) if 'way' in tk else np.array(pts)
    # the foot stands on the origin
    pts[:, 0] -= np.interp(0, pts[:, 1], pts[:, 0])
    pts[:, 2] -= np.interp(0, pts[:, 1], pts[:, 2])
    y = np.clip((pts[:, 1]) / H, 0, 1)
    rad = tk['radius'] * (1 - y) ** tk.get('taper', 0.9) + tk.get('tip', 0.012)
    rad *= 1 + tk.get('flare', 0.45) * np.exp(-np.maximum(pts[:, 1], 0) / tk.get('flare_h', 0.5))
    trunk = Branch(0, pts, rad, np.array([1.0, 0, 0]))
    trunk.height = H
    _spawn(spec, rng, trunk, H)
    return trunk


def _spawn(spec, rng, parent, H):
    lv = parent.level + 1
    if lv > len(spec['levels']):
        return
    L = spec['levels'][lv - 1]
    n = L['n'](parent, rng) if callable(L['n']) else L['n']
    t0, t1 = L.get('span', (0.2, 0.97))
    turn = rng.u(0, 2 * math.pi)
    if 'way' in L:
        # (`way`: the level tells its branches' lines and thickness itself: the stems of a stool, which do not leave one line one after another)
        for i, (pts, rad) in enumerate(L['way'](n, parent, rng)):
            br = Branch(lv, pts, rad, unit(np.cross(unit(pts[-1] - pts[0]), perp(unit(pts[-1] - pts[0])))), parent, 0.0, L.get('flex', 0.0))
            br.phase, br.f = 0.0, (i + 0.5) / n
            parent.children.append(br)
            _spawn(spec, rng, br, H)
        return
    for i in range(n):
        f = (i + rng.u(0.2, 0.8)) / n            # 0 … 1 along the span
        f = f ** L.get('bias', 1.0)
        t = t0 + (t1 - t0) * f
        p, tang, r, sw = parent.at(t)
        ang = math.radians(L['angle'](f, rng) if callable(L['angle']) else L['angle'])
        if L.get('planar'):
            sidev = np.cross(parent.plane, tang) * (1 if i % 2 else -1)
            d = math.cos(ang) * tang + math.sin(ang) * unit(sidev) + parent.plane * rng.n(L.get('lift', 0.06))
            plane = unit(parent.plane + rng.vec() * L.get('twist', 0.1))
        else:
            turn += math.radians(L.get('turn', 137.5)) + rng.n(0.25)
            a = perp(tang)
            b = np.cross(tang, a)
            radial = math.cos(turn) * a + math.sin(turn) * b
            d = math.cos(ang) * tang + math.sin(ang) * radial
            if 'pull' in L:
                # (`pull`: a way all branches of this level lean to, on top of their own)
                d = unit(d + np.asarray(L['pull'](f, rng), float))
            plane = None
        length = L['length'](f, parent, rng)
        env = spec.get('envelope')
        if env:
            length = env(p, unit(d), length, H)
        if length < L.get('min', 0.15):
            continue
        droop = L.get('droop', 0.0) * (L['droop_by'](f) if 'droop_by' in L else 1)
        pts = path(rng, p, d, length, L['segs'], droop, L.get('upturn', 0.0), L.get('wiggle', 0.0))
        if plane is None:
            # the fan plane of a bough: its own direction and the level line across it
            ch = unit(pts[-1] - pts[0])
            plane = unit(np.cross(ch, perp(ch)))
            if plane[1] < 0:
                plane = -plane
        r0 = min(r * 0.9, max(L.get('rmin', 0.004), r * L.get('radius', 0.4)))
        if 'radius_per_m' in L:
            r0 = min(r * 0.9, max(L.get('rmin', 0.004), L['radius_per_m'] * length))
        rad = r0 + (L.get('tip', 0.004) - r0) * (np.linspace(0, 1, len(pts)) ** 0.8)
        if 'knob' in L:
            # cut back to the same place every winter: the limb ends in a fist (its radius in metres), closed at the end
            fist, e = L['knob'] * rng.u(0.8, 1.2), unit(pts[-1] - pts[-2])
            pts = np.concatenate([pts, [pts[-1] + e * (fist * k) for k in (0.8, 1.7, 2.3)]])
            rad = np.concatenate([rad, [fist, fist * 0.9, 0.0]])
        br = Branch(lv, pts, rad, plane, parent, sw, L.get('flex', 0.3))
        br.phase = rng.u()
        br.f = f
        parent.children.append(br)
        _spawn(spec, rng, br, H)


def foliage(spec, rng, trunk):
    """the twig cards (sites) on the branches of the recipe's leaf level"""
    lf = spec['leaf']
    if 'laid' in lf:
        trunk.sites = lf['laid'](rng, trunk)
        return
    for br in trunk.walk():
        tip_only = br.level in lf.get('tips', [])
        if br.level != lf['level'] and not tip_only:
            continue
        start = lf.get('start', 0.1)
        # (`tips`: branches of those levels carry one card at their end)
        # (`more_by`: closer together towards the top, where few boughs carry them and the stem stood bare like a pole)
        close = lf['more_by'](br.pts[0][1] / trunk.height) if 'more_by' in lf else 1.0
        n = 0 if tip_only else max(1, int(round(lf['per_m'] * close * br.length * (1 - start))))
        for i in range(n + 1):
            tip = i == n
            t = 1.0 if tip else start + (1 - start) * (i + rng.u(0.1, 0.9)) / n
            p, tang, r, sw = br.at(min(t, 0.999))
            length = lf['size'] * rng.u(0.75, 1.2) * (lf.get('tip_scale', 1.0) if tip else 1.0)
            # (`size_by`: smaller sprays towards the top, or a spire ends as a broom)
            length *= lf['size_by'](p[1] / trunk.height) if 'size_by' in lf else 1.0
            width = length * lf.get('aspect', 0.66)
            if lf.get('mode', 'fan') == 'fan':
                plane = UP if lf.get('face') == 'up' else br.plane
                sidev = unit(np.cross(plane, tang)) * (1 if i % 2 else -1)
                ang = 0.0 if tip else math.radians(lf.get('angle', 50) + rng.n(10))
                axis = unit(math.cos(ang) * tang + math.sin(ang) * sidev + UP * lf.get('rise', 0.0))
                roll = rng.n(math.radians(lf.get('roll', 25)))
                nrm = unit(plane - axis * np.dot(plane, axis))
                s = np.cross(nrm, axis)
                nrm = unit(math.cos(roll) * nrm + math.sin(roll) * s)
                s = unit(np.cross(nrm, axis))
            else:
                # around the branch; the card's face turned up and outwards
                a = perp(tang)
                b = np.cross(tang, a)
                phi = rng.u(0, 2 * math.pi)
                radial = math.cos(phi) * a + math.sin(phi) * b
                ang = math.radians(lf.get('tip_angle', 0.0)) if tip else math.radians(lf.get('angle', 55) + rng.n(12))
                axis = unit(math.cos(ang) * tang + math.sin(ang) * radial + UP * lf.get('rise', 0.0))
                want = unit(UP * lf.get('face_up', 1.0) + unit(p * np.array([1, 0, 1]) + 1e-6) * lf.get('face_out', 0.5) + rng.vec() * lf.get('face_rand', 0.5))
                if 'way' in lf:
                    # (`way`: the way out of a clipped plant's outline at a point: its leaves lie in the skin)
                    want = unit(lf['way'](p, trunk.height) + rng.vec() * lf.get('face_rand', 0.5))
                nrm = unit(want - axis * np.dot(want, axis))
                s = unit(np.cross(nrm, axis))
            cell = lf['cells'][int(rng.u(0, len(lf['cells']) - 1e-6))]
            sway = (sw, min(1.0, sw + lf.get('flex', 0.25)))
            site = Site(p - axis * (length * 0.06), axis, s, nrm, length, width, cell, sway, rng.u(), br, lf.get('bend', 0.12) * rng.u(0.4, 1.4))
            if 'shears' in lf:
                # (`shears`: is a point inside the outline? A card that reaches out is drawn back until it ends there,
                # or goes)
                held = lambda: all(lf['shears'](q, trunk.height) for q in site.corners())
                for _ in range(12):
                    if held():
                        break
                    site.base = site.base - axis * (length * 0.05)
                if not held():
                    continue
            # (`clear`: a street tree is kept clear of leaves up to this height, m)
            if 'clear' in lf and site.corners()[:, 1].min() - site.bend * length < lf['clear']:
                continue
            br.sites.append(site)


def drop_loners(spec, trunk):
    """
    Leaf cards that hang free of the crown go, alone or a few together (`leaf['lone']` = (from the nearest other leaf,
    from the others on the whole), m): a few steps off the twig that holds them is thinner than a pixel, and they float
    """
    near, whole = spec['leaf']['lone']
    cards = [(b, s) for b in trunk.walk() for s in b.sites]
    n = len(cards)
    # each as points spread over it; how far every point is from every card, and one card from another on the whole
    spread = [(v, u) for v in (0.15, 0.4, 0.65, 0.9) for u in (-0.3, 0, 0.3)]
    pts = np.array([[s.base + s.axis * (s.length * v) + s.side * (s.width * u) for v, u in spread] for _, s in cards])
    far = np.stack([np.linalg.norm(p[:, None, None] - pts[None], axis=3).min(axis=2) for p in pts])
    apart = np.median(far, axis=1)
    apart = np.minimum(apart, apart.T)
    left = np.ones(n, bool)
    while True:
        groups, todo = [], left.copy()
        while todo.any():
            g, size = np.arange(n) == np.argmax(todo), 0
            while g.sum() > size:
                size = g.sum()
                g |= todo & (apart[g].min(axis=0) < whole)
            groups.append(g)
            todo &= ~g
        main, lone = max(groups, key=np.sum), []
        for g in groups:
            if g is not main and g.sum() <= left.sum() * 0.025:
                d = far[g][:, :, left & ~g].min(axis=2)
                if d.min() > near and np.median(d) > whole:
                    lone.append(g)
        if not lone:
            break
        left &= ~np.any(lone, axis=0)
    for i in np.flatnonzero(~left):
        b, s = cards[i]
        b.sites = [x for x in b.sites if x is not s]


def close_up(geo, cutout, gap):
    """
    Leaf masses that still hang more than `gap` (m) clear of the crown at one level of detail are moved up to it
    (species with `leaf['lone']`): from lod1 on a bough is a picture of another bough, fuller or thinner at its foot,
    and the twig that holds it is not drawn. Judged by what is seen, the leaf texture's opaque texels; wood counts as crown.
    """
    seen, start = [], 0
    for P, UV, T, L in zip(geo.P, geo.UV, geo.T, geo.L):
        tri, uv = P[T - start], UV[T - start]
        start += len(P)
        n = max(2, math.ceil(np.linalg.norm(tri - np.roll(tri, 1, axis=1), axis=2).max() / 0.04))
        a, b = (q.ravel() for q in np.meshgrid((np.arange(n) + 1 / 3) / n, (np.arange(n) + 1 / 3) / n))
        w = np.stack([1 - a - b, a, b], axis=1)[a + b < 1]
        at = np.einsum('kc,tcd->tkd', w, tri).reshape(-1, 3)
        if L[0] > 0.5:
            px = (np.einsum('kc,tcd->tkd', w, uv).reshape(-1, 2) * TEX).astype(int)
            at = at[cutout[np.clip(px[:, 1], 0, len(cutout) - 1), np.clip(px[:, 0], 0, TEX - 1)] > 0.5]
        seen.append(at[np.unique(np.floor(at / 0.04).astype(int), axis=0, return_index=True)[1]])
    # what touches for certain (neighbouring cells), and the parts those pieces belong to
    cell = gap / 2
    lo = np.concatenate(seen).min(axis=0) - 2 * cell
    cells = [np.floor((q - lo) / cell).astype(int) for q in seen]
    room = np.zeros(np.concatenate(cells).max(axis=0) + 3, bool)
    for c in cells:
        room[tuple(c.T)] = True
    step = np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if abs(x) + abs(y) + abs(z) in (1, 2)])
    piece, k = np.zeros(room.shape, int), 0
    for at in np.argwhere(room):
        if room[tuple(at)]:
            k += 1
            front = at[None]
            while len(front):
                room[tuple(front.T)], piece[tuple(front.T)] = False, k
                near = (front[:, None] + step).reshape(-1, 3)
                front = np.unique(near[room[tuple(near.T)]], axis=0)
    bodies = []
    for i, c in enumerate(cells):
        own, parts = set(piece[tuple(c.T)]), [i]
        for q in [q for q in bodies if q[0] & own]:
            bodies.remove(q)
            own, parts = own | q[0], parts + q[1]
        if own:
            bodies.append((own, parts))
    # from the biggest body on: what lies within `gap` belongs to the crown; when nothing does, the nearest is moved
    bodies = [dict(parts=q[1], leaf=sum(len(seen[i]) for i in q[1] if geo.L[i][0] > 0.5), far=math.inf) for q in bodies]
    loose = sorted(bodies, key=lambda q: -q['leaf'])
    new = [loose.pop(0)]
    while loose:
        add = np.concatenate([seen[i] for q in new for i in q['parts']])
        for q in loose:
            own = np.concatenate([seen[i] for i in q['parts']])
            by = add[np.all((add > own.min(axis=0) - 1.5) & (add < own.max(axis=0) + 1.5), axis=1)]
            for some in np.array_split(own, len(own) // 100 + 1) if len(by) else ():
                d = np.linalg.norm(some[:, None] - by[None], axis=2)
                i, j = np.unravel_index(np.argmin(d), d.shape)
                if d[i, j] < q['far']:
                    q.update(far=d[i, j], way=by[j] - some[i])
        new = [q for q in loose if q['far'] <= gap] or [min(loose, key=lambda q: q['far'])]
        if new[0]['far'] == math.inf:
            break
        for q in new:
            loose.remove(q)
            for i in q['parts']:
                if q['far'] > gap and geo.L[i][0] > 0.5:
                    # (so far that the leaves run into each other)
                    move = q['way'] * (1 + 0.1 / q['far'])
                    geo.P[i], geo.S[i], seen[i] = geo.P[i] + move, geo.S[i] + move, seen[i] + move


def prune(branch):
    """what is left bare where leaves were taken away (`clear`, `lone` …) goes too: whole branches, and the ends of others"""
    branch.children = [c for c in branch.children if prune(c)]
    if not (branch.children or branch.sites):
        return False
    if branch.level:
        arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(branch.pts, axis=0), axis=1))])
        fine = np.linspace(0, arc[-1], 60)
        line = np.stack([np.interp(fine, arc, branch.pts[:, k]) for k in range(3)], axis=1)
        held = [c.pts[0] for c in branch.children] + [s.base for s in branch.sites]
        end = max(fine[np.argmin(np.linalg.norm(line - p, axis=1))] for p in held) + 0.08
        if end < arc[-1] * 0.85:
            keep = arc < end - 0.02
            branch.pts = np.concatenate([branch.pts[keep], [[np.interp(end, arc, branch.pts[:, k]) for k in range(3)]]])
            branch.rad = np.append(branch.rad[keep], branch.rad[-1])
            branch.arc = np.append(arc[keep], end)
    return True


def drop_floating(tree, alpha, gap, views=24, far=14.0, cell=0.04):
    """
    Twig cards that are seen to float go (`leaf['afloat']` = the gap that shows, m). The game's town leaves out a card
    that it sees edge-on (`streetLeaves` in render/vegetation.ts), and a twig thinner than 2 cm is a broken line from
    across the street: leaves that their twig does hold can hang in the air from one side. Judged from `views`
    directions at a driver's height, `far` m off, by the leaf texture as it is there; the crown is what hangs together
    with the trunk.
    """
    soft = np.pad(alpha, 2, mode='edge')
    soft = sum(soft[y:y + alpha.shape[0], x:x + alpha.shape[1]] for y in range(5) for x in range(5)) / 25
    grid = [((i + 0.5) / 9, (j + 0.5) / 14) for j in range(14) for i in range(9)]
    leafy = {}
    for name in {s.cell for s in tree.sites}:
        px = (np.array([CELLS[name].uv(u, v) for u, v in grid]) * TEX).astype(int)
        leafy[name] = np.array(grid)[soft[px[:, 1], px[:, 0]] > 0.45] - (0.5, 0)
    stem = []
    for b in tree.trunk.walk():
        for k in np.flatnonzero(np.minimum(b.rad[:-1], b.rad[1:]) > 0.01):
            n = max(2, math.ceil(np.linalg.norm(b.pts[k + 1] - b.pts[k]) / cell * 1.5))
            stem.append(b.pts[k] + (b.pts[k + 1] - b.pts[k]) * np.linspace(0, 1, n)[:, None])
    stem = np.concatenate(stem)
    foot, mid = np.argmin(stem[:, 1]), np.array([0, stem[:, 1].max() * 0.45, 0])
    while True:
        held = [(b, s) for b in tree.trunk.walk() for s in b.sites]
        leaf = np.concatenate([s.base + s.side * (s.width * leafy[s.cell][:, :1]) + s.axis * (s.length * leafy[s.cell][:, 1:]) for _, s in held])
        card = np.repeat(np.arange(len(held)), [len(leafy[s.cell]) for _, s in held])
        heart = np.array([s.base + s.axis * (s.length * 0.5) for _, s in held])
        nrm = np.cross([s.axis for _, s in held], [s.side for _, s in held])
        nrm /= np.linalg.norm(nrm, axis=1)[:, None]
        loose = np.zeros(len(held), bool)
        for a in 2 * math.pi * np.arange(views) / views:
            eye = np.array([math.sin(a) * far, 1.5, math.cos(a) * far])
            f = unit(mid - eye)
            r = unit(np.array([-f[2], 0, f[0]]))
            up = np.cross(r, f)
            to = heart - eye
            seen = np.abs((nrm * to).sum(axis=1)) > 0.3 * np.linalg.norm(to, axis=1)
            shown = seen[card]
            P = np.concatenate([stem, leaf[shown]]) - eye
            P = np.stack([P @ r, P @ up], axis=1) / (P @ f)[:, None] * far
            P = ((P - P.min(axis=0)) / cell).astype(int) + 4
            on = np.zeros(P.max(axis=0) + 5, bool)
            on[tuple(P.T)] = True
            for _ in range(round(gap / 2 / cell)):
                on[1:-1, 1:-1] |= on[:-2, 1:-1] | on[2:, 1:-1] | on[1:-1, :-2] | on[1:-1, 2:]
            crown, front = np.zeros(on.shape, bool), P[[foot]]
            while len(front):
                crown[tuple(front.T)] = True
                near = (front[:, None] + np.array([(0, 1), (1, 0), (0, -1), (-1, 0)])).reshape(-1, 2)
                front = np.unique(near[on[tuple(near.T)] & ~crown[tuple(near.T)]], axis=0)
            fast = np.zeros(len(held), bool)
            fast[card[shown][crown[tuple(P[len(stem):].T)]]] = True
            loose |= seen & ~fast
        if not loose.any():
            break
        for (b, s), q in zip(held, loose):
            if q:
                b.sites = [x for x in b.sites if x is not s]
    prune(tree.trunk)
    tree.sites = [s for b in tree.trunk.walk() for s in b.sites]


class Canopy:
    """
    The crown as the light finds it (`recipe['canopy']`): the leaf area of the twig cards on a grid. From it come, for
    every level of detail alike, `light` (the share of the sky that still reaches a place through the leaves above and
    around it, 1 = as on the crown's outside) and `out` (the way out of the foliage there, down the density's slope).
    A crown is lit mass by mass then, with the dark gaps between its boughs; without it `Tree.finish` takes the crown
    as one round body about the trunk.
    fill: the share of a card that is leaf; cell: the grid (m); soft: how far the masses are smoothed for `out` (m);
    lift: how far the leaves turn up to the sky from there.
    """

    def __init__(self, sites, cell=0.22, soft=0.42, fill=0.5, reach=5.0, lift=0.35):
        self.lift = lift
        P, W = [], []
        for s in sites:
            for v in (0.15, 0.4, 0.65, 0.9):
                for u in (-0.3, 0.0, 0.3):
                    P.append(s.base + s.axis * (s.length * v) + s.side * (s.width * u) - s.nrm * (s.bend * s.length * v * v))
                    W.append(s.length * s.width * fill / 12)
        P, W = np.array(P), np.array(W)
        self.cell, pad = cell, 1.0
        self.lo = P.min(axis=0) - pad
        n = np.ceil((P.max(axis=0) + pad - self.lo) / cell).astype(int) + 2
        rho = np.zeros(n)
        i, w = self._corners(P, n)
        for k in range(8):
            np.add.at(rho, tuple(i[k].T), W * w[k])
        rho /= cell ** 3
        near = self._blur(rho, 0.6)
        # the sky's light: from above and the sides, through what stands in the way
        m = int(reach / cell)
        far = np.pad(near, m)
        light, total = np.zeros(n), 0.0
        gold = math.pi * (3 - math.sqrt(5))
        for d in range(40):
            y = 1 - (d + 0.5) * 1.15 / 40
            r = math.sqrt(1 - y * y)
            way = np.array([math.cos(d * gold) * r, y, math.sin(d * gold) * r])
            thick = np.zeros(n)
            for step in range(1, m + 1):
                o = m + np.rint(way * step).astype(int)
                thick += far[o[0]:o[0] + n[0], o[1]:o[1] + n[1], o[2]:o[2] + n[2]]
            share = 0.3 + 0.7 * max(y, 0)
            light += share * np.exp(-0.5 * cell * thick)
            total += share
        self.light = light / total
        self.slope = np.stack(np.gradient(self._blur(rho, soft / cell)), axis=-1)
        # 1 = where the outer leaves stand
        self.full = float(np.percentile(self._at(self.light, P), 92))
        self.steep = float(np.percentile(np.linalg.norm(self._at(self.slope, P), axis=1), 50)) + 1e-9

    def _corners(self, P, n):
        q = np.clip((P - self.lo) / self.cell, 0, np.array(n) - 1.001)
        i = np.floor(q).astype(int)
        f = q - i
        idx, w = [], []
        for k in range(8):
            o = np.array([k & 1, k >> 1 & 1, k >> 2 & 1])
            idx.append(i + o)
            w.append(np.prod(np.where(o, f, 1 - f), axis=1))
        return idx, w

    def _at(self, field, P):
        i, w = self._corners(P, field.shape[:3])
        return sum((field[tuple(i[k].T)].T * w[k]).T for k in range(8))

    @staticmethod
    def _blur(a, sigma):
        """a Gaussian over the grid (sigma in cells)"""
        r = max(1, int(math.ceil(sigma * 2.5)))
        g = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
        g /= g.sum()
        for ax in range(3):
            p = np.pad(a, [(r, r) if x == ax else (0, 0) for x in range(3)])
            a = sum(g[k] * p[tuple(slice(k, k + a.shape[ax]) if x == ax else slice(None) for x in range(3))] for k in range(2 * r + 1))
        return a

    def at(self, P):
        """(light 0…1, the way out as a unit vector, how clear that way is 0…1)"""
        g = -self._at(self.slope, P)
        size = np.linalg.norm(g, axis=1, keepdims=True)
        return np.clip(self._at(self.light, P) / self.full, 0, 1), g / (size + 1e-9), size / (size + 0.5 * self.steep)


def mottled(rng):
    """a stem's own light and dark (what rain and moss leave on it: long runs down it, broken across)"""
    w = [(1 + int(rng.u(0, 3.9)), rng.u(0.5, 1.8), rng.u(0, 6.28), rng.u(0, 6.28)) for _ in range(5)]
    return lambda s, a, p: np.clip(0.9 + 0.05 * sum(np.cos(n * a + q + 0.6 * np.sin(k * s)) * np.sin(k * 1.7 * s + o) for n, k, q, o in w), 0.6, 1.0)


class Tree:
    """a grown tree: its skeleton, the height, the crown's radius by height (for normals and occlusion)"""

    def __init__(self, spec, seed):
        self.spec, self.seed = spec, seed
        rng = Rng(seed)
        self.trunk = grow(spec, rng.child())
        foliage(spec, rng.child(), self.trunk)
        if 'lone' in spec['leaf']:
            drop_loners(spec, self.trunk)
        if 'clear' in spec['leaf']:
            prune(self.trunk)
        self.H = self.trunk.height
        sites = [s for b in self.trunk.walk() for s in b.sites]
        self.sites = sites
        pts = np.concatenate([s.corners() for s in sites])
        self.y0, self.y1 = float(pts[:, 1].min()), float(pts[:, 1].max())
        # the crown's radius in bands of height, from the cards themselves
        bands = 12
        self.bands = np.zeros(bands)
        yb = np.clip(((pts[:, 1] - self.y0) / max(self.y1 - self.y0, 1e-6) * bands).astype(int), 0, bands - 1)
        rr = np.hypot(pts[:, 0] - self.axis_x(pts[:, 1]), pts[:, 2] - self.axis_z(pts[:, 1]))
        for b in range(bands):
            m = yb == b
            self.bands[b] = np.percentile(rr[m], 92) if m.any() else 0
        for b in range(bands):   # no empty bands
            if self.bands[b] == 0:
                self.bands[b] = max(self.bands[max(b - 1, 0)], self.bands[min(b + 1, bands - 1)], 0.3)
        self.radius = float(np.hypot(pts[:, 0], pts[:, 2]).max())
        self.top = float(max(pts[:, 1].max(), self.trunk.pts[-1, 1]))
        self.canopy = Canopy(sites, **spec['canopy']) if 'canopy' in spec else None
        self.cutout = None   # the leaf texture's alpha, for close_up()

    def axis_x(self, y):
        return np.interp(y, self.trunk.pts[:, 1], self.trunk.pts[:, 0])

    def axis_z(self, y):
        return np.interp(y, self.trunk.pts[:, 1], self.trunk.pts[:, 2])

    def crown_r(self, y):
        f = np.clip((y - self.y0) / max(self.y1 - self.y0, 1e-6), 0, 1) * (len(self.bands) - 1)
        return np.interp(f, np.arange(len(self.bands)), self.bands)

    def depth(self, P):
        """0 at the trunk … 1 at the crown's surface"""
        r = np.hypot(P[:, 0] - self.axis_x(P[:, 1]), P[:, 2] - self.axis_z(P[:, 1]))
        return np.clip(r / np.maximum(self.crown_r(P[:, 1]), 0.2), 0, 1.3)

    # ---------------------------------------------------------------- levels of detail

    def finish(self, geo, up=None, gap=0.12):
        """
        volume normals and ambient occlusion from the place in the crown; `up`: see `normal_up` (this level's own);
        `gap`: see close_up()
        """
        if self.cutout is not None:
            close_up(geo, self.cutout, gap)
        P, N, UV, C, T, L = geo.arrays()
        d = self.depth(P)
        hrel = np.clip((P[:, 1] - self.y0) / max(self.y1 - self.y0, 1e-6), 0, 1)
        dark = self.spec.get('inner_dark', 0.38)
        ao = dark + (1 - dark) * np.clip((d - 0.15) / 0.75, 0, 1) ** 1.2
        ao *= 0.8 + 0.2 * hrel
        # (a tuft's foot stands in its own shade)
        ao *= 1 - self.spec.get('ground_ao', 0.0) * (1 - hrel) ** 2
        leaf = L > 0.5
        # bark: darker inside the crown, lighter on the bare trunk below it
        ao_b = np.where(P[:, 1] < self.y0, 0.95, 0.55 + 0.45 * np.clip(d, 0, 1))
        if self.canopy:
            light, way, clear = self.canopy.at(np.concatenate(geo.S))
            # (the game's shadow of a tree falls on what is under its crown, not on what is inside: the wood in there
            # would stand in full sun)
            inside = np.clip((P[:, 1] - self.y0 + 0.2) / 1.0, 0, 1)
            ao, ao_b = dark + (1 - dark) * light, (0.15 + 0.85 * light) * (1 - 0.3 * inside)
            ao *= 1 - self.spec.get('ground_ao', 0.0) * (1 - hrel) ** 2
        own = self.spec['light'](self.trunk, np.concatenate(geo.S)) if 'light' in self.spec else None
        if own:
            ao = ao_b = own[0]
        C[:, 0] = np.where(leaf, C[:, 0] * ao, C[:, 0] * ao_b)
        # the volume normal: away from a point on the axis somewhat below
        cy = P[:, 1] - 0.35 * self.crown_r(P[:, 1])
        out = P - np.stack([self.axis_x(cy), cy, self.axis_z(cy)], axis=1)
        out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-9
        if self.canopy:
            out = way * clear + out * (1 - clear) + UP * self.canopy.lift
            out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-9
        if own:
            out = own[1]
        flip = np.sign(np.sum(N * out, axis=1, keepdims=True))
        flip[flip == 0] = 1
        k = self.spec.get('volume_normal', 0.72)
        Nv = N * flip * (1 - k) + out * k
        Nv /= np.linalg.norm(Nv, axis=1, keepdims=True) + 1e-9
        # (grass takes the light as the ground under it does: its blades' own normals would make it sparkle)
        up = self.spec.get('normal_up', 0.0) if up is None else up
        if up:
            Nv = Nv * (1 - up) + UP * up
            Nv /= np.linalg.norm(Nv, axis=1, keepdims=True) + 1e-9
        N = np.where(leaf[:, None], Nv, N)
        return P, N, UV, C, T

    def limb(self, b, rep):
        """
        how a branch wears its bark (`tube`'s rep, rings): `rep`, or with the recipe's `limb_bark` as long a piece as is in
        proportion to its thickness, so that the plates and scars have the trunk's shape on it, turned back at rings
        """
        if not self.spec.get('limb_bark'):
            return rep, False
        tk = self.spec['trunk']
        return max(0.4, tk.get('rep', 2.0) * b.rad[0] / tk['radius']), True

    def stems(self, rng):
        """the branches that are drawn as stems (`timber.Stem`), by the recipe's `wood`"""
        w, out = self.spec['wood'], []
        for b in self.trunk.walk():
            if b.level in w['levels']:
                foot = timber.Foot(rng, int(round(rng.u(*w['roots']))), w['ground'], w.get('root', 0.2), w.get('flare', 0.15), w.get('under', 1.2)) if b.level == 0 and 'roots' in w else None
                rep = self.spec['trunk'].get('rep', 2.0) if b.level == 0 else w.get('rep', 1.0)
                out.append((b, timber.Stem(rng, b.pts, b.rad, w.get('oval', 0.07), w.get('flutes', 0.05), rep, foot)))
        return out

    def wood(self, g, level):
        """the stems of level of detail 0, 1 or 2, with all that grows on them; gives back the branches that are drawn with it"""
        w, rng, done = self.spec['wood'], Rng(self.seed * 13 + 5), set()
        stems = self.stems(rng)
        if 'stool' in w and level < 2:
            leave = [math.atan2(b.pts[2][2], b.pts[2][0]) for b, _ in stems]
            timber.stool(g, rng, BARK_V, w['stool'] * rng.u(0.85, 1.2), w['ground'], leave)
        for b, st in stems:
            done.add(id(b))
            thick = float(b.rad[min(2, len(b.rad) - 1)])
            aside = timber.ASIDE if b.level else 0.0
            if level == 2:
                st.foot = None
                st.skin(g, BARK_V, np.linspace(0, st.length, 5), 5 if b.level == 0 else 3, aside=aside)
                continue
            if level == 1:
                st.skin(g, BARK_V, st.rings(w.get('step1', 1.4), 0.3, 1.8), 11 if b.level == 0 else 6, aside=aside)
                continue
            for c in b.children:
                r = float(c.rad[0])
                if r < self.spec.get('twig_r', 0.006):
                    continue
                done.add(id(c))
                s, a = timber.limb(g, st, c, 8 if r > 0.07 else 7 if r > 0.045 else 5 if r > 0.02 else 4, self.limb(c, 1.0 if r > 0.04 else 0.5)[0], BARK_V, w.get('merged', False))
                if r > 0.018:
                    st.knots.append((s, a, r * 1.3, 0.34))
            low, high = w.get('scars', (0.7, 0.55 * st.length))
            for _ in range(int(round(rng.u(*w['stubs'])))):
                dead = rng.u() < w.get('dead', 0.4)
                s = rng.u(low + 0.6, high)
                r = min(rng.u(0.007, 0.013) if dead else rng.u(0.35, 0.6) * w['eye'], 0.4 * float(np.interp(s, st.s, st.r)))
                st.stub(g, BARK_V, rng, s, rng.u(0, 2 * math.pi), r, rng.u(0.4, 1.3) if dead else rng.u(0.04, 0.22))
            for _ in range(int(round(rng.u(*w['eyes'])))):
                s = low + (high - low) * rng.u() ** 1.3
                e = min(w['eye'] * rng.u(0.6, 1.3), 0.55 * float(np.interp(s, st.s, st.r)))
                st.eye(g, BARK_V, s, rng.u(0, 2 * math.pi), e, healed=w.get('healed', False))
            for _ in range(int(round(rng.u(*w['burls']))) if 'burls' in w else 0):
                st.knots.append((rng.u(low * 0.5, high), rng.u(0, 2 * math.pi), w['burl'] * rng.u(0.6, 1.4), rng.u(0.2, 0.42)))
            st.skin(g, BARK_V, st.rings(w.get('step', 0.45)), w['sides'] if 'sides' in w else 20 if thick > 0.15 else 12 if thick > 0.075 else 10 if thick > 0.05 else 8, aside=aside, ao=mottled(rng))
        return done

    def lod0(self):
        g = Geo()
        tk = self.spec['trunk']
        t = self.trunk
        drawn = self.wood(g, 0) if 'wood' in self.spec else set()
        if not tk.get('hidden') and 'wood' not in self.spec:
            roots = tk.get('collar', 0)
            tube(g, t.pts, t.rad, 28 if roots else tk.get('sides', 12), tk.get('rep', 2.0), np.ones(len(t.pts)), np.zeros(len(t.pts)), 0.0, roots, root_h=tk.get('root_h', 1.65),
                 foot=(tk.get('flare', 0.45), tk.get('flare_h', 0.5)) if roots else None)
        for b in t.walk():
            if b.level == 0 or id(b) in drawn:
                continue
            if b.rad[0] < self.spec.get('twig_r', 0.006):
                continue
            sides = 6 if b.rad[0] > 0.05 else 5 if b.rad[0] > 0.02 else 3
            rep, rings = self.limb(b, 1.0 if b.rad[0] > 0.04 else 0.5)
            tube(g, b.pts, b.rad, sides, rep, np.ones(len(b.pts)), b.sway(), b.phase, rings=rings)
        for s in self.sites:
            card(g, s.base, s.axis, s.side, s.nrm, s.length, s.width, CELLS[s.cell], 1.0, s.sway, s.phase, s.bend, self.spec['leaf'].get('card_segs', 2), mirror=s.phase > 0.5, fold=self.spec['leaf'].get('fold', 0.0))
        # (from near a tuft is seen to hang on its own twig)
        return self.finish(g, gap=0.2)

    def clumps(self, level):
        """the branches of `level` with the cards they carry: (branch, sites)"""
        by = {}
        for s in self.sites:
            a = s.branch.ancestor(level)
            if a is not None and a.level == level:
                by.setdefault(id(a), (a, []))[1].append(s)
        return list(by.values())

    @staticmethod
    def box(branch, sites, grow_by=1.0):
        """the cards' box in the branch's frame: axes (along, across, normal) and the extents along them"""
        pts = np.concatenate([s.corners() for s in sites])
        a = unit(branch.pts[-1] - branch.pts[0])
        if len(sites) > 2:
            a = unit(a + unit(pts.mean(axis=0) - branch.pts[0]))
        n = unit(branch.plane - a * np.dot(branch.plane, a))
        s = np.cross(n, a)
        q = np.stack([pts @ a, pts @ s, pts @ n], axis=1)
        lo, hi = np.percentile(q, 2, axis=0), np.percentile(q, 98, axis=0)
        if branch.level == 0:
            # a whole plant on two cards: all of it, or its outline is cut square
            lo, hi = q.min(axis=0), q.max(axis=0)
        mid = (lo + hi) / 2
        half = np.maximum((hi - lo) / 2 * grow_by, [0.15, 0.15, 0.12])
        return a, s, n, mid - half, mid + half

    def clump_cards(self, g, branch, sites, grow_by=1.0, side_card=True):
        mass = self.spec.get('clump_mass')
        a, s, n, lo, hi = self.box(branch, sites, grow_by * (mass.get('grow', 1.0) if mass else 1.0))
        if mass:
            # (`clump_mass`: the picture has no foot and no tip, so it may lie any way round in the bough's box, and two boughs
            # side by side are not two sheets side by side: each is rolled about itself)
            q = [int(branch.phase * 997 * k) % 1000 / 1000 for k in (1, 7, 13)]
            c, z = (lo + hi) / 2, (hi - lo) / 2
            roll = (q[2] - 0.5) * 2 * math.radians(mass.get('roll', 40))
            mid = a * c[0] + s * c[1] + n * c[2]
            s1, n1 = math.cos(roll) * s + math.sin(roll) * n, math.cos(roll) * n - math.sin(roll) * s
            sw = (min(1.0, branch.sway0 + 0.1), min(1.0, branch.sway0 + branch.flex))
            for k, (cell, across, half, thin) in enumerate((('top', s1, z[1], n1), ('side', n1, max(z[2], z[1] * 0.62), s1))):
                if k and not side_card:
                    break
                up = a * z[0] * (1 if q[k] < 0.5 else -1)
                off = thin * (half * 0.25 * (q[1 - k] - 0.5))
                quad(g, [mid + off - up - across * half, mid + off - up + across * half, mid + off + up + across * half, mid + off + up - across * half], CELLS[cell], 1.0,
                     sw, branch.phase, mirror=q[k] * 2 % 1 < 0.5, trim=self.spec.get('clump_trim', 0))
            return
        P = lambda u, v, w: a * u + s * v + n * w
        sw = (min(1.0, branch.sway0 + 0.1), min(1.0, branch.sway0 + branch.flex))
        if branch.level == 0:
            sw = (0.0, self.spec.get('clump_sway', 0.0))
        mid = (lo + hi) / 2
        # (`clump_mirror`: every other bough wears the sprite the other way round)
        turned = bool(self.spec.get('clump_mirror')) and branch.phase > 0.5
        trim = self.spec.get('clump_trim', 0)
        # from above: the cell's bottom is the bough's base
        quad(g, [P(lo[0], lo[1], mid[2]), P(lo[0], hi[1], mid[2]), P(hi[0], hi[1], mid[2]), P(hi[0], lo[1], mid[2])], CELLS['top'], 1.0, sw, branch.phase, mirror=turned, trim=trim)
        if side_card:
            quad(g, [P(lo[0], mid[1], lo[2]), P(lo[0], mid[1], hi[2]), P(hi[0], mid[1], hi[2]), P(hi[0], mid[1], lo[2])], CELLS['side'], 1.0, sw, branch.phase, mirror=turned, trim=trim)
        # (`clump_end`: a bough that comes towards the eye shows neither of those two but its hanging end, or one sees the
        # bare trunk through the middle of the crown: the same picture hung up by its foot, this share of the bough long)
        end = self.spec.get('clump_end', 0)
        if end:
            long, wide = (hi[0] - lo[0]) * end, s * ((hi[1] - lo[1]) * 0.42)
            foot = P(lo[0] + (hi[0] - lo[0]) * 0.6, mid[1], mid[2]) + UP * (long * 0.45)
            tip = foot + unit(a * np.array([1, 0, 1]) * 0.35 - UP) * long
            quad(g, [foot - wide, foot + wide, tip + wide, tip - wide], CELLS['top'], 1.0, sw, branch.phase, mirror=branch.phase > 0.5, trim=trim)

    def lod1(self):
        g = Geo()
        sp, t = self.spec, self.trunk
        tk = sp['trunk']
        idx = sorted(set(list(range(0, len(t.pts), 2)) + [len(t.pts) - 1]))
        drawn = self.wood(g, 1) if 'wood' in sp else set()
        if not tk.get('hidden') and 'wood' not in sp:
            tube(g, t.pts[idx], t.rad[idx], 7, tk.get('rep', 2.0), np.ones(len(idx)), np.zeros(len(idx)), 0.0, tk.get('collar', 0), root_h=tk.get('root_h', 1.65))
        for b in t.walk():
            if b.level == 0 or id(b) in drawn or b.rad[0] < sp.get('lod1_branch_r', 0.035):
                continue
            k = max(1, (len(b.pts) - 1) // 3)
            idx = sorted(set(list(range(0, len(b.pts), k)) + [len(b.pts) - 1]))
            rep, rings = self.limb(b, 1.0)
            tube(g, b.pts[idx], b.rad[idx], 4, rep, np.ones(len(idx)), b.sway()[idx], b.phase, rings=rings)
        for br, sites in self.clumps(sp['clump1']):
            self.clump_cards(g, br, sites, sp.get('lod1_grow', 1.0))
        # a share of the twig cards stays: the outline keeps its ragged edge
        # (`laid` cards bring what stands for them from here on)
        for s in self.sites:
            if getattr(s, 'far', None):
                s = s.far
                card(g, s.base, s.axis, s.side, s.nrm, s.length, s.width, CELLS[s.cell], 1.0, s.sway, s.phase, s.bend, 1)
        every = sp.get('lod1_twigs', 5)
        for i, s in enumerate(self.sites):
            if every and i % every == 0:
                card(g, s.base, s.axis, s.side, s.nrm, s.length * 1.25, s.width * 1.25, CELLS[s.cell], 1.0, s.sway, s.phase, s.bend, 1)
        return self.finish(g)

    def lod2(self):
        g = Geo()
        sp, t = self.spec, self.trunk
        idx = np.linspace(0, len(t.pts) - 1, 5).round().astype(int)
        drawn = self.wood(g, 2) if 'wood' in sp else set()
        if not sp['trunk'].get('hidden') and 'wood' not in sp:
            tube(g, t.pts[idx], t.rad[idx] * 1.1, 5, sp['trunk'].get('rep', 2.0), np.ones(5), np.zeros(5), 0.0, sp['trunk'].get('collar', 0), root_h=sp['trunk'].get('root_h', 1.65))
        # (`lod2_branch_r`: a tree that parts into limbs low down keeps them, or its crown hangs in the air over a stump)
        for b in t.walk():
            if b.level and id(b) not in drawn and b.rad[0] >= sp.get('lod2_branch_r', math.inf):
                idx = [0, len(b.pts) // 2, len(b.pts) - 1]
                rep, rings = self.limb(b, 1.0)
                tube(g, b.pts[idx], b.rad[idx] * 1.15, 3, rep, np.ones(3), b.sway()[idx], b.phase, rings=rings)
        cl = self.clumps(sp['clump2'])
        every = sp.get('lod2_every', 1)
        # by height, so that what is left out is spread over the crown
        cl.sort(key=lambda c: c[0].pts[0][1])
        for i, (br, sites) in enumerate(cl):
            if i % every == 0:
                self.clump_cards(g, br, sites, sp.get('lod2_grow', 1.3))
        # (`lod2_up`: a clipped bush is two crossed cards from here on; by their own normals one of them would be black)
        return self.finish(g, sp.get('lod2_up'))


# ------------------------------------------------------------------------------------------------ Blender side

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def to_object(name, arrays, material=None, frame='game', normals=True):
    """a mesh object from (P, N, UV, C, T); `frame` 'game' turns the game's axes into Blender's, 'raw' keeps them"""
    P, N, UV, C, T = arrays
    if frame == 'game':
        P = np.stack([P[:, 0], -P[:, 2], P[:, 1]], axis=1)
        N = np.stack([N[:, 0], -N[:, 2], N[:, 1]], axis=1)
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], T.tolist())
    me.update()
    loops = np.zeros(len(me.loops), dtype=np.int32)
    me.loops.foreach_get('vertex_index', loops)
    uv = me.uv_layers.new(name='UVMap')
    uvl = np.stack([UV[loops, 0], 1 - UV[loops, 1]], axis=1).astype(np.float32)
    uv.data.foreach_set('uv', uvl.ravel())
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    col.data.foreach_set('color', C.astype(np.float32).ravel())
    me.color_attributes.active_color = col
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
    if normals:
        me.normals_split_custom_set_from_vertices(N.tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if material:
        me.materials.append(material)
    ob['tris'] = len(T)
    return ob


def save_png(path, img):
    """float RGBA (rows top to bottom) → 8-bit PNG, values as they are"""
    h, w = img.shape[:2]
    im = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'STRAIGHT'
    im.pixels.foreach_set(np.clip(img[::-1], 0, 1).astype(np.float32).ravel())
    im.filepath_raw = path
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)
    return path


def load_png(path):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'STRAIGHT'
    w, h = im.size
    a = np.zeros(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1].copy()


def bleed(img, steps=24):
    """spread the colour of covered texels into the empty ones around (rgb only): no dark fringe in the mips"""
    rgb, a = img[..., :3].copy(), img[..., 3]
    known = a > 0.02
    for _ in range(steps):
        if known.all():
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(a.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            k = np.roll(known, (dy, dx), (0, 1))
            acc += np.roll(rgb, (dy, dx), (0, 1)) * k[..., None]
            cnt += k
        new = (~known) & (cnt > 0)
        rgb[new] = acc[new] / cnt[new][:, None]
        known = known | new
    if not known.all() and known.any():
        rgb[~known] = rgb[known].mean(axis=0)
    out = img.copy()
    out[..., :3] = rgb
    return out


def _nodes(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    return m, nt, nt.nodes.new('ShaderNodeOutputMaterial')


def bake_material(kind, image=None, frame='top', ao_dist=0.0, alpha_image=None, relief=None):
    """
    Emission-only materials for the bakes. kind: 'albedo' (the colour attribute, or `image` × the attribute's
    occlusion), 'normal' (the shading normal in the picture's frame: 'top' = camera looking down −Z and normals
    turned to face it, 'front' = camera looking along +Y, normals as they are), 'mask' (thickness: the attribute's
    alpha, or the image's). `alpha_image` (default `image`) cuts the cards out. `relief`: the normal map the cards wear:
    a bough's picture has the turn of each leaf in it, or from twenty metres on its cards are lit as sheets of paper.
    """
    m, nt, out = _nodes(f'bake_{kind}')
    N, Lk = nt.nodes.new, nt.links.new
    em = N('ShaderNodeEmission')
    tex = None
    if image is not None:
        tex = N('ShaderNodeTexImage')
        tex.image = image
    attr = N('ShaderNodeAttribute')
    attr.attribute_name = 'Color'
    if kind == 'albedo':
        if tex is not None:
            sep = N('ShaderNodeSeparateColor')
            Lk(attr.outputs['Color'], sep.inputs['Color'])
            mul = N('ShaderNodeVectorMath')
            mul.operation = 'SCALE'
            Lk(tex.outputs['Color'], mul.inputs[0])
            Lk(sep.outputs['Red'], mul.inputs['Scale'])
            Lk(mul.outputs['Vector'], em.inputs['Color'])
        elif ao_dist > 0:
            ao = N('ShaderNodeAmbientOcclusion')
            ao.inputs['Distance'].default_value = ao_dist
            ao.samples = 8
            Lk(attr.outputs['Color'], ao.inputs['Color'])
            Lk(ao.outputs['Color'], em.inputs['Color'])
        else:
            Lk(attr.outputs['Color'], em.inputs['Color'])
    elif kind == 'normal':
        geo = N('ShaderNodeNewGeometry')
        sep = N('ShaderNodeSeparateXYZ')
        turned = geo.outputs['Normal']
        if relief is not None:
            rtex = N('ShaderNodeTexImage')
            rtex.image = relief
            nmap = N('ShaderNodeNormalMap')
            nmap.uv_map = 'UVMap'
            Lk(rtex.outputs['Color'], nmap.inputs['Color'])
            turned = nmap.outputs['Normal']
        Lk(turned, sep.inputs[0])
        comb = N('ShaderNodeCombineXYZ')
        if frame == 'top':
            # (Cycles hands out the normal already turned towards the viewer on a back face: what a sprite wants)
            Lk(sep.outputs['X'], comb.inputs['X'])
            Lk(sep.outputs['Y'], comb.inputs['Y'])
            Lk(sep.outputs['Z'], comb.inputs['Z'])
            vec = comb.outputs[0]
        else:
            neg = N('ShaderNodeMath')
            neg.operation = 'MULTIPLY'
            Lk(sep.outputs['Y'], neg.inputs[0])
            neg.inputs[1].default_value = -1.0
            Lk(sep.outputs['X'], comb.inputs['X'])
            Lk(sep.outputs['Z'], comb.inputs['Y'])
            Lk(neg.outputs[0], comb.inputs['Z'])
            # the crown's volume normal as it is, also where a card is seen from behind: undo Cycles' turn
            flip = N('ShaderNodeMath')
            flip.operation = 'MULTIPLY_ADD'
            Lk(geo.outputs['Backfacing'], flip.inputs[0])
            flip.inputs[1].default_value = -2.0
            flip.inputs[2].default_value = 1.0
            sc = N('ShaderNodeVectorMath')
            sc.operation = 'SCALE'
            Lk(comb.outputs[0], sc.inputs[0])
            Lk(flip.outputs[0], sc.inputs['Scale'])
            vec = sc.outputs['Vector']
        enc = N('ShaderNodeVectorMath')
        enc.operation = 'MULTIPLY_ADD'
        Lk(vec, enc.inputs[0])
        enc.inputs[1].default_value = (0.5, 0.5, 0.5)
        enc.inputs[2].default_value = (0.5, 0.5, 0.5)
        Lk(enc.outputs['Vector'], em.inputs['Color'])
    else:
        if tex is not None:
            Lk(tex.outputs['Alpha'], em.inputs['Color'])
        else:
            Lk(attr.outputs['Alpha'], em.inputs['Color'])
    cut = alpha_image or image
    if cut is not None:
        ctex = tex
        if cut is not image:
            ctex = N('ShaderNodeTexImage')
            ctex.image = cut
        gt = N('ShaderNodeMath')
        gt.operation = 'GREATER_THAN'
        Lk(ctex.outputs['Alpha'], gt.inputs[0])
        gt.inputs[1].default_value = 0.5
        mix = N('ShaderNodeMixShader')
        tr = N('ShaderNodeBsdfTransparent')
        Lk(gt.outputs[0], mix.inputs['Fac'])
        Lk(tr.outputs[0], mix.inputs[1])
        Lk(em.outputs[0], mix.inputs[2])
        Lk(mix.outputs[0], out.inputs['Surface'])
    else:
        Lk(em.outputs[0], out.inputs['Surface'])
    return m


def setup_cycles(w, h, samples=16, raw=False):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.max_bounces = 0
    sc.cycles.transparent_max_bounces = 64
    sc.cycles.seed = 1
    sc.cycles.filter_width = 1.2
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 8
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.view_settings.view_transform = 'Raw' if raw else 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0
    sc.view_settings.gamma = 1
    try:
        sc.render.image_settings.media_type = 'IMAGE'
    except Exception:
        pass
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    sc.render.dither_intensity = 0
    if sc.world is None:
        sc.world = bpy.data.worlds.new('w')
    return sc


def ortho_camera(loc, look, up_axis, scale):
    """an orthographic camera at `loc` looking along `look` (Blender axes), `scale` = the frame's larger side"""
    from mathutils import Vector
    cd = bpy.data.cameras.new('cam')
    cd.type = 'ORTHO'
    cd.ortho_scale = scale
    cd.clip_start, cd.clip_end = 0.01, 500
    cam = bpy.data.objects.new('cam', cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_euler = Vector(look).to_track_quat('-Z', up_axis).to_euler()
    bpy.context.scene.camera = cam
    return cam


def render_passes(objs, kinds, mats, prefix, w, h, samples=16):
    """render the scene once per pass with every object wearing that pass' material → {kind: float RGBA}"""
    out = {}
    for kind in kinds:
        for o in objs:
            o.data.materials.clear()
            o.data.materials.append(mats[kind])
        sc = setup_cycles(w, h, samples, raw=kind != 'albedo')
        sc.render.filepath = f'{prefix}_{kind}.png'
        bpy.ops.render.render(write_still=True)
        out[kind] = load_png(f'{prefix}_{kind}.png')
    return out


PX = 0.01   # bake scene: world units per pixel


def place_in_cell(ob, cell, width, length):
    """scale and move an object lying in the XY plane (base at the origin, growing along +Y) into its cell"""
    k = min(cell.w * PX * 0.94 / width, cell.h * PX * 0.96 / length)
    ob.scale = (k, k, k)
    cx = (cell.x + cell.w / 2) * PX
    by = (SPR_H - (cell.y + cell.h)) * PX + (cell.h * PX - length * k) / 2
    ob.location = (cx, by, 0)
    return k


def sprite_camera():
    return ortho_camera((TEX * PX / 2, SPR_H * PX / 2, 50), (0, 0, -1), 'Y', TEX * PX)


def compose(passes, alpha_gain=1.0):
    """the sprite region's colour (+ cutout) and normal (+ thickness) pictures from the passes"""
    alb, nrm, msk = passes['albedo'], passes['normal'], passes['mask']
    a = np.clip(alb[..., 3] * alpha_gain, 0, 1)
    col = bleed(np.dstack([alb[..., :3], a]))
    n = bleed(np.dstack([nrm[..., :3], a]))
    # where nothing is: a flat normal further out than the bleed reached
    empty = (a <= 0.02) & (np.abs(n[..., :3] - 0.5).sum(axis=2) < 1e-3)
    n[empty, :3] = (0.5, 0.5, 1.0)
    n[..., 3] = msk[..., 0] * (a > 0.02)
    return col, n


def lin2srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def fft_noise(shape, alpha, rng, stretch=(1.0, 1.0)):
    """periodic noise with a 1/f^alpha spectrum; `stretch` > 1 draws the features out along that axis (y, x)"""
    h, w = shape
    fy = np.fft.fftfreq(h)[:, None] * h / 256 * stretch[0]
    fx = np.fft.fftfreq(w)[None, :] * w / 256 * stretch[1]
    f = np.sqrt(fy * fy + fx * fx)
    f[0, 0] = 1
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((h, w))) / f ** alpha).real
    a -= a.mean()
    return a / (a.std() + 1e-9)


def bark_band(height_fn, colour_fn, seed, strength=2.0):
    """
    The bark band: (colour RGBA, normal RGBA with thickness 0), BARK_H rows. `height_fn(rng, h, w)` gives a periodic
    height field (0…1) of the band's inner rows; x runs along the trunk, y around it; `colour_fn(rng, height)` its
    linear colour.
    """
    rng = np.random.default_rng(seed)
    hi = BARK_H - 2 * PAD
    hgt = height_fn(rng, hi, TEX)
    col = colour_fn(rng, hgt)
    dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * strength * 4
    dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * strength * 4
    n = np.dstack([-dx, dy, np.ones_like(dx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    nrm = np.dstack([n * 0.5 + 0.5, np.zeros_like(dx)])
    col = np.dstack([lin2srgb(col), np.ones_like(dx)])
    wrap = lambda a: np.concatenate([a[-PAD:], a, a[:PAD]], axis=0)
    return wrap(col), wrap(nrm)


# ------------------------------------------------------------------------------------------------ the pipeline

def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = {'out': None, 'render': None}
    i = 0
    while i < len(argv):
        if argv[i] in ('--out', '--render'):
            opt[argv[i][2:]] = argv[i + 1]
            i += 2
        else:
            i += 1
    return opt


def bake_twigs(species, tmp):
    """stage 1: the modelled twigs into their cells"""
    clear_scene()
    objs = []
    for name, twig in species['twigs'].items():
        arrays, width, length = twig(Rng(species['seed'] + len(objs)))
        ob = to_object(name, arrays, frame='raw')
        ob['k'] = place_in_cell(ob, CELLS[name], width, length)
        objs.append(ob)
    sprite_camera()
    k = objs[0]['k']
    mats = {'albedo': bake_material('albedo', ao_dist=species.get('twig_ao', 0.03) * k), 'normal': bake_material('normal'), 'mask': bake_material('mask')}
    return render_passes(objs, ['albedo', 'normal', 'mask'], mats, os.path.join(tmp, 's1'), TEX, SPR_H, 24)


def clump_local(tree, branch, sites):
    """a bough with its cards in its own box frame, laid out flat for the two sprite views"""
    a, s, n, lo, hi = tree.box(branch, sites)
    g = Geo()
    for b in branch.walk():
        if b.level == 0 and tree.spec['trunk'].get('hidden'):
            continue
        if b.rad[0] >= tree.spec.get('twig_r', 0.006):
            tube(g, b.pts, b.rad, 5, 1.0, np.ones(len(b.pts)), b.sway(), b.phase)
    for st in sites:
        card(g, st.base, st.axis, st.side, st.nrm, st.length, st.width, CELLS[st.cell], 1.0, st.sway, st.phase, st.bend, 2)
    # (the cards' own normals, not the crown's volume normals: the sprite's normal map is relative to its card)
    N = g.arrays()[1]
    P, _, UV, C, T = tree.finish(g)
    if tree.canopy or 'light' in tree.spec:
        # (the card is shaded by its place in the crown again: only what differs within the bough goes into its sprite)
        leaf = np.concatenate(g.L) > 0.5
        C[:, 0] /= C[leaf, 0].mean()
    mid = (lo + hi) / 2
    q = np.stack([P @ a, P @ s, P @ n], axis=1)
    # picture x = across (top view) or the normal (side view), picture y = along the bough from its base: as the
    # cards of clump_cards() are laid out (bottom-left corner at lo, u growing with the second axis)
    top = (np.stack([q[:, 1] - mid[1], q[:, 0] - lo[0], q[:, 2] - mid[2]], axis=1), np.stack([N @ s, N @ a, N @ n], axis=1), UV, C, T)
    side = (np.stack([q[:, 2] - mid[2], q[:, 0] - lo[0], -(q[:, 1] - mid[1])], axis=1), np.stack([N @ n, N @ a, -(N @ s)], axis=1), UV, C, T)
    return top, side, hi - lo


def fullest(tree, clumps):
    """the bough of a usual size that fills both of its cards best: a gappy one would thin out the whole crown from afar"""
    boxes = [tree.box(b, st) for b, st in clumps]
    ext = np.array([hi - lo for *_, lo, hi in boxes])
    usual = np.median(ext, axis=0)
    best, pick = -math.inf, 0
    for i, (_, sites) in enumerate(clumps):
        a, s, n, lo, hi = boxes[i]
        score = -0.6 * np.abs(np.log(ext[i] / usual)).sum()
        for across, k in ((s, 1), (n, 2)):
            u, v = np.meshgrid(np.linspace(lo[0], hi[0], 40), np.linspace(lo[k], hi[k], 24), indexing='ij')
            full = np.zeros(u.shape, bool)
            for st in sites:
                # the twig on its card, seen along the third axis
                m = np.array([[st.axis @ a * st.length, st.side @ a * st.width], [st.axis @ across * st.length, st.side @ across * st.width]])
                det = np.linalg.det(m)
                if abs(det) < 1e-4:
                    continue
                du, dv = u - st.base @ a, v - st.base @ across
                along, off = (m[1, 1] * du - m[0, 1] * dv) / det, (m[0, 0] * dv - m[1, 0] * du) / det
                full |= (along > 0.08) & (along < 0.95) & (np.abs(off) < 0.38)
            score += full.mean()
        if score > best:
            best, pick = score, i
    return clumps[pick]


def mass_local(tree, clumps, cell, seed, size):
    """
    `clump_mass`: a bough's picture that is a mass of leaves instead of a bough. The picture of one bough, worn by all of them, has a
    foot, a stem and a tip, and a crown of two hundred stood full of upright feathers from thirty metres on; in a photograph
    a broadleaf at that distance is a fine grain of leaves in soft heaps, with holes and a ragged rim, and no twig is made
    out. So the same twig cards, at their own size, are thrown together: each points away from the heap's middle and faces
    its own way, those behind stand in the shade of those in front.
      fill: how much of the picture's area the cards would cover side by side; holes: how many gaps; ragged: how far the rim comes in
    """
    m, rng = tree.spec['clump_mass'], Rng(seed)
    w, h = size
    cards = [s for _, st in clumps for s in st]
    long = float(np.median([s.length for s in cards]))
    wide = long * float(np.median([s.width / s.length for s in cards]))
    k = [(rng.u(0, 6.28), rng.u(0.5, 1)) for _ in range(5)]
    rim = lambda t: 1 - m.get('ragged', 0.3) * (0.5 + 0.5 * sum(b * math.sin((i + 2) * t + a) for i, (a, b) in enumerate(k)) / 2.4)
    holes = [(rng.u(-0.6, 0.6), rng.u(-0.65, 0.65), rng.u(0.13, 0.24)) for _ in range(m.get('holes', 4))]
    g, n, tries = Geo(), 0, 0
    want = int(m.get('fill', 1.9) * w * h * 0.7 / (long * wide * 0.45))
    while n < want and tries < want * 40:
        tries += 1
        u, v = rng.u(-1, 1), rng.u(-1, 1)
        r = math.hypot(u, v)
        if r > rim(math.atan2(v, u)) or any(math.hypot(u - x, v - y) < q for x, y, q in holes):
            continue
        deep = rng.u(-1, 1)
        at = np.array([u * max(0.05, w / 2 - long * 0.3), h / 2 + v * max(0.05, h / 2 - long * 0.3), deep * min(w, h) * 0.3])
        axis = unit(np.array([u + rng.n(0.55), v + rng.n(0.55) + 0.12, rng.n(0.35)]))
        nrm = unit(np.array([rng.n(0.55), rng.n(0.55), 1.0]))
        nrm = unit(nrm - axis * np.dot(nrm, axis))
        s = unit(np.cross(nrm, axis))
        size_ = long * rng.u(0.75, 1.15)
        cellname = 'twig0' if rng.u() < 0.6 else 'twig1'
        shade = (0.5 + 0.5 * (deep * 0.5 + 0.5)) * (0.82 + 0.18 * min(1, r * 1.2)) * (1 + rng.n(0.06))
        card(g, at - axis * size_ * 0.5, axis, s, nrm, size_, size_ * wide / long, CELLS[cellname], shade, (0, 0), rng.u(), 0.15, 2, mirror=rng.u() < 0.5, fold=0.4)
        n += 1
    P, N, UV, C, T, _ = g.arrays()
    C[:, 0] /= C[:, 0].mean()
    print(f'MASS {cell}: {n} cards of {long:.2f} m on {w:.2f} x {h:.2f} m')
    return P, N, UV, C, T


def bake_boughs(species, tree, leaf_png, leaf_n_png, tmp):
    """stage 2: one bough of the tree, with the twig sprites on its cards, into the two bough cells"""
    clear_scene()
    cl = tree.clumps(species['recipe']['clump1'])
    if species['recipe'].get('clump_mass'):
        ext = np.median(np.array([hi - lo for *_, lo, hi in (tree.box(b, st) for b, st in cl)]), axis=0)
        for i, (name, w) in enumerate((('top', ext[1]), ('side', max(ext[2], ext[1] * 0.62)))):
            c = CELLS[name]
            ob = to_object(name, mass_local(tree, cl, name, species['seed'] * 7 + i, (float(w), float(ext[0]))), frame='raw')
            kx, ky = c.w * PX / w, c.h * PX / ext[0]
            ob.scale = (kx, ky, min(kx, ky))
            ob.location = ((c.x + c.w / 2) * PX, (SPR_H - (c.y + c.h)) * PX, 0)
        return shoot_boughs([o for o in bpy.context.scene.objects if o.type == 'MESH'], leaf_png, leaf_n_png, tmp)
    # a bough of middling size, well furnished
    cl.sort(key=lambda c: len(c[1]))
    br, sites = fullest(tree, cl) if species['recipe'].get('clump_pick') == 'full' else cl[int(len(cl) * 0.7)]
    top, side, ext = clump_local(tree, br, sites)
    o1 = to_object('top', top, frame='raw')
    o2 = to_object('side', side, frame='raw')
    # each view fills its cell (the cards that wear it are stretched the same way)
    for ob, cell, w in ((o1, CELLS['top'], ext[1]), (o2, CELLS['side'], ext[2])):
        kx, ky = cell.w * PX / w, cell.h * PX / ext[0]
        ob.scale = (kx, ky, min(kx, ky))
        ob.location = ((cell.x + cell.w / 2) * PX, (SPR_H - (cell.y + cell.h)) * PX, 0)
    return shoot_boughs([o1, o2], leaf_png, leaf_n_png, tmp)


def shoot_boughs(objs, leaf_png, leaf_n_png, tmp):
    """the passes of the two bough pictures"""
    sprite_camera()
    img = bpy.data.images.load(leaf_png)
    imgn = bpy.data.images.load(leaf_n_png)
    imgn.colorspace_settings.name = 'Non-Color'
    mats = {'albedo': bake_material('albedo', image=img), 'normal': bake_material('normal', image=img, relief=imgn), 'mask': bake_material('mask', image=imgn, alpha_image=img)}
    return render_passes(objs, ['albedo', 'normal', 'mask'], mats, os.path.join(tmp, 's2'), TEX, SPR_H, 16)


def bake_impostor(lod0, tree, cw, ch, leaf_png, tmp, tag):
    """eight views around the tree, side by side: colour + cutout and the normals in each view's frame"""
    clear_scene()
    R, top = tree.radius * 1.04, tree.top * 1.02 + 0.3
    half = max(R, (top + 0.3) / 2 * cw / ch)
    span_w, span_h = 2 * half, 2 * half * ch / cw
    objs = []
    base = to_object('t', lod0)
    for k in range(8):
        ob = base
        if k:
            ob = bpy.data.objects.new(f't{k}', base.data)
            bpy.context.scene.collection.objects.link(ob)
        # the view from the azimuth k × 45° (game: from +Z round to +X): the tree turned the other way
        ob.rotation_euler = (0, 0, -k * math.pi / 4)
        ob.location = (k * span_w, 0, 0)
        objs.append(ob)
    W = 8 * span_w
    # (Blender −Y is the game's +Z: the camera stands there and looks back)
    ortho_camera((W / 2 - span_w / 2, -100, -0.3 + span_h / 2), (0, 1, 0), 'Z', W)
    img = bpy.data.images.load(leaf_png)
    mats = {'albedo': bake_material('albedo', image=img), 'normal': bake_material('normal', image=img, frame='front')}
    p = render_passes([base], ['albedo', 'normal'], mats, os.path.join(tmp, f'imp{tag}'), 8 * cw, ch, 12)
    a = p['albedo'][..., 3]
    col = bleed(np.dstack([p['albedo'][..., :3], a]), 12)
    nrm = bleed(np.dstack([p['normal'][..., :3], a]), 12)
    return col, nrm, half, span_h


def quad_object(name, half, height, uv_rect):
    """the impostor's card: as wide and tall as a view's frame, uv = the first view's cell"""
    u0, v0, u1, v1 = uv_rect
    P = np.array([[-half, -0.3, 0], [half, -0.3, 0], [half, height - 0.3, 0], [-half, height - 0.3, 0]])
    N = np.tile([0, 0, 1.0], (4, 1))
    UV = np.array([[u0, v1], [u1, v1], [u1, v0], [u0, v0]])
    C = np.ones((4, 4))
    return to_object(name, (P, N, UV, C, np.array([[0, 1, 2], [0, 2, 3]])))


def export_glb(path, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
              export_materials='EXPORT', export_extras=False, export_cameras=False, export_lights=False,
              export_normals=True, export_texcoords=True, export_tangents=False)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    if 'export_vertex_color' in props:
        kw['export_vertex_color'] = 'ACTIVE'
        if 'export_active_vertex_color_when_no_material' in props:
            kw['export_active_vertex_color_when_no_material'] = True
    elif 'export_colors' in props:
        kw['export_colors'] = True
    bpy.ops.export_scene.gltf(**kw)


def named_material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m


def veil(img, species):
    """
    `veil` (a species' field; 0.008 = 2 of 255): the least alpha of its textures. WebP keeps no colour where the alpha
    is 0, and the bark's thickness mask is 0: the relief of the whole bark band was lost in the encoder, stripes along
    the trunk stood in its place. Nothing else sees a veil this thin.
    """
    if species.get('veil'):
        img = img.copy()
        img[..., 3] = np.maximum(img[..., 3], species['veil'])
    return img


def run(species):
    """the whole build of a species (see the module's header)"""
    opt = parse_args()
    sid = species['id']
    out = opt['out']
    if not out:
        raise SystemExit('usage: blender --background --factory-startup --python <species>.py -- --out <file.glb> [--render <dir>]')
    tmp = os.path.dirname(os.path.abspath(out))
    stem = os.path.join(tmp, sid)
    trees = [Tree(species['recipe'], species['seed'] * 100 + k) for k in range(species['variants'])]

    # 1. twigs → the sprite region
    col, nrm = compose(bake_twigs(species, tmp), species.get('alpha_gain', 1.5))
    if 'bark_height' in species:
        bark_c, bark_n = bark_band(species['bark_height'], species['bark_colour'], species['seed'], species.get('bark_relief', 2.0))
    else:
        # An opaque band touches the bottom edge of both bough cards. Leave
        # it clear on a stemless plant so filtering cannot grow a line there.
        bark_c = np.zeros((BARK_H, TEX, 4))
        bark_n = np.broadcast_to([0.5, 0.5, 1.0, 0.0], bark_c.shape)
    full = lambda spr, bark: veil(np.concatenate([spr, bark], axis=0), species)
    s1, s1n = save_png(stem + '_s1.png', full(col, bark_c)), save_png(stem + '_s1n.png', full(nrm, bark_n))

    # 2. a bough with those twigs → the bough cells
    col2, nrm2 = compose(bake_boughs(species, trees[0], s1, s1n, tmp), 1.0)
    for name in ('top', 'side'):
        c = CELLS[name]
        col[c.y:c.y + c.h, c.x:c.x + c.w] = col2[c.y:c.y + c.h, c.x:c.x + c.w]
        nrm[c.y:c.y + c.h, c.x:c.x + c.w] = nrm2[c.y:c.y + c.h, c.x:c.x + c.w]
    leaf_png, leaf_n_png = save_png(stem + '_leaf.png', full(col, bark_c)), save_png(stem + '_leaf_n.png', full(nrm, bark_n))

    # 3. the meshes and the impostors
    if 'lone' in species['recipe']['leaf']:
        for t in trees:
            t.cutout = col[..., 3]
            if 'afloat' in t.spec['leaf']:
                drop_floating(t, t.cutout, t.spec['leaf']['afloat'])
    lods = [(t.lod0(), t.lod1(), t.lod2()) for t in trees]
    rows_c, rows_n, frames = [], [], []
    imp_png = None
    if species.get('impostor'):
        cw, ch = species['impostor']
        for k, t in enumerate(trees):
            c, n, half, span_h = bake_impostor(lods[k][0], t, cw, ch, leaf_png, tmp, k)
            rows_c.append(c), rows_n.append(n), frames.append((half, span_h))
        imp_png = save_png(stem + '_imp.png', veil(np.concatenate(rows_c, axis=0), species))
        save_png(stem + '_imp_n.png', veil(np.concatenate(rows_n, axis=0), species))

    # 4. the GLB
    clear_scene()
    fol, imp = named_material('foliage'), named_material('impostor')
    objs = []
    nv = len(trees)
    for k in range(nv):
        for l in range(3):
            ob = to_object(f'v{k}_lod{l}', lods[k][l], fol)
            objs.append(ob)
            print(f'TRIS {sid} v{k} lod{l}: {ob["tris"]}')
        if frames:
            half, span_h = frames[k]
            objs.append(quad_object(f'v{k}_imp', half, span_h, (0.0, k / nv, 1 / 8, (k + 1) / nv)))
            objs[-1].data.materials.append(imp)
    export_glb(out, objs)
    print(f'NATURE {sid}: {nv} variants, {os.path.getsize(out) / 1024:.0f} KiB raw')
    if opt['render']:
        render_sheet(species, opt['render'], trees, lods, leaf_png, imp_png, frames)


def render_sheet(species, out_dir, trees, lods, leaf_png, imp_png, frames):
    """the species' sheet: every variant's levels of detail side by side in daylight, with their triangle counts"""
    from mathutils import Vector
    os.makedirs(out_dir, exist_ok=True)
    sid = species['id']
    clear_scene()
    sc = bpy.context.scene

    def shown(name, png):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        p = nt.nodes['Principled BSDF']
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(png)
        attr = nt.nodes.new('ShaderNodeAttribute')
        attr.attribute_name = 'Color'
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(attr.outputs['Color'], sep.inputs['Color'])
        mul = nt.nodes.new('ShaderNodeVectorMath')
        mul.operation = 'SCALE'
        nt.links.new(tex.outputs['Color'], mul.inputs[0])
        nt.links.new(sep.outputs['Red'], mul.inputs['Scale'])
        nt.links.new(mul.outputs['Vector'], p.inputs['Base Color'])
        gt = nt.nodes.new('ShaderNodeMath')
        gt.operation = 'GREATER_THAN'
        nt.links.new(tex.outputs['Alpha'], gt.inputs[0])
        # (the game lowers the cutout with the distance, as the mips thin the twigs out: the sheet stands far off)
        gt.inputs[1].default_value = 0.3
        p.inputs['Roughness'].default_value = 0.7
        # leaves let light through: without it every card seen from below is black in a path tracer
        out = nt.nodes['Material Output']
        tr = nt.nodes.new('ShaderNodeBsdfTranslucent')
        nt.links.new(mul.outputs['Vector'], tr.inputs['Color'])
        cut = nt.nodes.new('ShaderNodeBsdfTransparent')
        lit = nt.nodes.new('ShaderNodeMixShader')
        lit.inputs['Fac'].default_value = 0.45
        nt.links.new(p.outputs[0], lit.inputs[1])
        nt.links.new(tr.outputs[0], lit.inputs[2])
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(gt.outputs[0], mix.inputs['Fac'])
        nt.links.new(cut.outputs[0], mix.inputs[1])
        nt.links.new(lit.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
        return m

    fol, imp = shown('foliage', leaf_png), shown('impostor', imp_png) if imp_png else None
    font = bpy.data.materials.new('label')
    font.use_nodes = True
    font.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.9, 0.9, 0.9, 1)
    x = 0.0
    nv = len(trees)
    for k, t in enumerate(trees):
        step = t.radius * 2 + min(1.5, t.radius)
        for l in range(4 if imp else 3):
            if l < 3:
                # (Cycles shades a card black where its volume normal looks away: the sheet shows the plain geometry)
                ob = to_object(f'v{k}_lod{l}', lods[k][l], fol, normals=False)
                label = f'v{k} lod{l}: {ob["tris"]} tris'
            else:
                half, span_h = frames[k]
                ob = quad_object(f'v{k}_imp', half, span_h, (0.0, k / nv, 1 / 8, (k + 1) / nv))
                ob.data.materials.append(imp)
                label = f'v{k} impostor'
            ob.location = (x + step / 2, 0, 0)
            cu = bpy.data.curves.new('txt', 'FONT')
            cu.body = label
            cu.size = max(0.05, t.top * 0.04)
            cu.align_x = 'CENTER'
            tx = bpy.data.objects.new('txt', cu)
            tx.location = (x + step / 2, -t.radius - max(0.25, min(1.4, t.radius)), 0.02)
            tx.data.materials.append(font)
            sc.collection.objects.link(tx)
            x += step
    width = x
    top = max(t.top for t in trees)
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=width * 3)
    me = bpy.data.meshes.new('ground')
    bm.to_mesh(me)
    g = bpy.data.objects.new('ground', me)
    sc.collection.objects.link(g)
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.16, 0.15, 0.13, 1)
    me.materials.append(gm)
    world = bpy.data.worlds.new('sky')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.7, 0.78, 0.9, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.2
    sun.data.angle = math.radians(3)
    sun.rotation_euler = (math.radians(55), 0, math.radians(35))
    sc.collection.objects.link(sun)
    # (a row of small plants is a low strip)
    W = 3200
    Hh = int(min(1400, max(360, W * top * 1.45 / max(width, 1e-6))))
    lens, sensor = 60, 36
    half_w = math.atan(sensor / 2 / lens)
    dist = max(width * 0.52 / math.tan(half_w), (top * 0.66) / (math.tan(half_w) * Hh / W))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = lens
    cam.data.clip_end = 4000
    eye = Vector((width / 2, -dist, top * 0.62))
    cam.location = eye
    cam.rotation_euler = (Vector((width / 2, 0, top * 0.42)) - eye).to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 64
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 4
    sc.cycles.transparent_max_bounces = 48
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 8
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, Hh, 100
    try:
        sc.render.image_settings.media_type = 'IMAGE'
    except Exception:
        pass
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = os.path.join(out_dir, f'{sid}_sheet.png')
    bpy.ops.render.render(write_still=True)
    # the textures next to it
    import shutil
    for f in (leaf_png, leaf_png.replace('_leaf', '_leaf_n')) + ((imp_png, imp_png.replace('_imp', '_imp_n')) if imp_png else ()):
        shutil.copy(f, os.path.join(out_dir, os.path.basename(f)))
    print('SHEET', sc.render.filepath)
