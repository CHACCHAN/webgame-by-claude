"""
soft.py: a small software renderer (numpy + numba: no Blender, no graphics card, a second or two a picture). It looks at
parts, at finished models and through the photographs' cameras (cmp.py), says what a pixel shows, and finds faces that
look the wrong way.

  soft.py <id> <out.jpg> [VIEW …] [--src SPEC] [--mode paint] [--size 900x600] [--cols 2] [--skip mat,…] [--only mat,…] [--paint r,g,b]
  soft.py <id> --hit VIEW px,py [px,py …] [--src SPEC] [--size …]     what the ray through a picture's pixel meets, in order
  soft.py <id> --check [--src SPEC]      winding against normals; painted parts lying in the same place (doubled skin)

SPEC, what is drawn:  glb                the subject's model in the game          glb:<file>      any packed model
                      parts              FIT_HOME/<id>/parts (made by parts.py)  parts:<folder>
                      surf               the car's surface module by itself (before any panel exists), sampled every 8 mm
                      npz:<file>         triangles P (n,3,3), optional O, names (a tank's --dump, any script's own dump)
                      fleet:<file>:<f|r> a town vehicle's arrays (tools/blender/fleet; f fine, r rough), looks.json beside it
VIEW: front34 rear34 low34 rlow34 high side right front rear top under (framed on the model's own size), or
      ex,ey,ez,tx,ty,tz,hfov (eye, target, horizontal angle of view in degrees; metres in the game's frame)
MODE: paint   a studio with a bright band over the horizon and a softbox overhead
      bands   soft waves of light: the slightest dent bends them      zebra   hard stripes: kinks and seams
      normal  the normals as colours       part  every part its own colour       clay  one dull grey: shape only (people)
Paint and glass seen from behind are RED in every mode: such a face is turned inside out, or something lets you see through.
"""
import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import sys
from pathlib import Path

from subject import BLENDER, HERE, Subject
import cv2
import numpy as np
from numba import njit

import camera

SKIN = ('paint', 'glass', 'trim', 'headlight', 'taillight', 'grille', 'accent', 'lamp_cover', 'popup_lens')      # a car's outer materials
GLOSSY = ('paint', 'accent', 'glass', 'lamp_cover')                                  # what stripes are drawn on
COL = {'accent': (.05, .05, .05), 'badge': (.8, .8, .8), 'badge_red': (.6, .03, .05), 'badge_white': (.72, .72, .70), 'bolt': (.6, .6, .6), 'bumper_black': (.045, .046, .05),
       'c_carpet': (.05, .05, .05), 'c_cloth': (.12, .12, .13), 'c_dash': (.05, .05, .055), 'c_leather': (.05, .05, .05), 'c_lining': (.45, .45, .43), 'c_metal': (.55, .55, .55),
       'c_plastic': (.07, .07, .075), 'cal_gold': (.6, .45, .15), 'cal_grey': (.35, .36, .37), 'chrome': (.8, .8, .8), 'chrome_tip': (.7, .7, .68), 'core': (.10, .10, .105),
       'disc': (.4, .4, .4), 'frame_black': (.02, .02, .02), 'frit': (.012, .012, .012), 'glass': (.05, .06, .07), 'headlight': (.8, .82, .85), 'lamp_black': (.03, .03, .035),
       'lamp_chrome': (.85, .86, .88), 'lamp_cover': (.6, .6, .6), 'lamp_dark': (.12, .125, .135), 'lamp_flutes': (.70, .71, .72), 'lamp_frit': (.02, .02, .02), 'lamp_silver': (.6, .6, .62),
       'lamp_window': (.7, .7, .7), 'lens_amber': (.8, .35, .03), 'lens_ball': (.10, .11, .12), 'lens_blink': (.66, .62, .52), 'lens_clear': (.75, .75, .75), 'lens_corner': (.18, .09, .04),
       'lens_fog': (.62, .63, .64), 'lens_front': (.6, .6, .58), 'lens_red': (.45, .02, .03), 'lens_reflex': (.45, .02, .03), 'lens_side': (.8, .35, .03), 'lens_smoke': (.05, .04, .03),
       'lens_turn': (.8, .35, .03), 'mesh': (.03, .03, .03), 'mirror_chrome': (.8, .82, .84), 'paint': (.10, .27, .62), 'plate': (.8, .8, .78), 'popup_lens': (.75, .77, .8), 'rim': (.42, .42, .42),
       'rim_barrel': (.08, .08, .08), 'rim_black': (.02, .02, .02), 'rim_cap': (.10, .10, .10), 'rim_lip': (.62, .63, .64), 'rim_metal': (.6, .6, .6), 'rubber_seal': (.03, .03, .03),
       'satin_black': (.04, .04, .045), 'taillight': (.5, .02, .02), 'tire': (.03, .03, .03), 'trim': (.10, .10, .11)}
GLOSS = {'accent': 1.0, 'paint': 1.0, 'glass': 1.0, 'chrome': 3.0, 'chrome_tip': 2.0, 'mirror_chrome': 3.0, 'rim': .8, 'lamp_chrome': 3.0, 'lamp_cover': 1.0, 'headlight': 2.0, 'taillight': 1.0, 'badge': 2.0}


# ------------------------------------------------------------------ what is drawn: a list of (P, N, T, material, part, node)

def rolls(item):
    """does the part belong to a wheel (it does not ride on the springs)?"""
    return re.search(r'wheel|spin', item[5]) is not None


def from_glb(s, path):
    path = Path(path).resolve()
    st = path.stat()
    d = s.work / 'glb' / (path.stem + '-' + hashlib.sha1(f'{path}{st.st_size}{st.st_mtime_ns}'.encode()).hexdigest()[:10])
    if not (d / 'index.json').exists():
        subprocess.run(['node', str(HERE / 'glb.cjs'), str(path), str(d)], check=True)
    out = []
    for i in json.loads((d / 'index.json').read_text()):
        g = lambda k, t: np.fromfile(d / f"{i['n']}_{k}", t).reshape(-1, 3)
        out.append((g('P.f32', np.float32).astype(float), g('N.f32', np.float32).astype(float), g('T.u32', np.uint32).astype(np.int64), i['material'], i['node'], '/'.join(i['chain'])))
    return out


def from_parts(d):
    """parts.py's files; its place.json says how the body hangs over the wheels and where wheels and pop-up lamps turn"""
    d = Path(d)
    if not (d / 'place.json').exists():
        sys.exit(f'no parts in {d}: parts.py makes them (README §8)')
    place = json.loads((d / 'place.json').read_text())
    c, q = math.cos(place.get('pitch', 0.0)), math.sin(place.get('pitch', 0.0))
    hang = np.array([[1, 0, 0], [0, c, q], [0, -q, c]])                              # positive: the nose up
    out = []
    for f in sorted(d.glob('*.npz')):
        z, k = np.load(f), 0
        while f'{k}_P' in z:
            mat, node, _ = [str(v) for v in z[f'{k}_m']]
            P, N = z[f'{k}_P'].astype(float), z[f'{k}_N'].astype(float)
            if node == 'body':
                P, N = P @ hang.T + np.array([0, place.get('lift', 0.0), 0]), N @ hang.T
            else:
                P = P + np.array(place['wheels'][node[-2:]] if node.startswith(('wheel_', 'spin_')) else place.get('pivots', {}).get(node, (0, 0, 0)))
            out.append((P, N, z[f'{k}_T'].astype(np.int64), mat, f.stem, node))
            k += 1
    return out


def flat(P):
    """loose triangles (n, 3, 3) with one normal each"""
    P = np.asarray(P, float)
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    return P.reshape(-1, 3), np.repeat(n, 3, 0), np.arange(3 * len(P)).reshape(-1, 3)


def from_npz(path):
    z = np.load(path, allow_pickle=False)
    P, names = z['P'], [str(n) for n in z['names']] if 'names' in z else ['model']
    O = z['O'] if 'O' in z else np.zeros(len(P), int)
    return [(*flat(P[O == o]), 'clay', names[o], names[o]) for o in np.unique(O)]


def from_fleet(arg):
    path, _, level = arg.rpartition(':') if arg[-2:] in (':f', ':r') else (arg, '', 'f')
    path = Path(path)
    looks, a = json.loads((path.parent / 'looks.json').read_text()), np.load(path)
    P, N, T, U = (a[f'{level}_{k}'] for k in 'PNTU')
    T, look, node = T.astype(np.int64), U[:, 4].astype(int), U[:, 5].astype(int)
    pane = np.arange(len(T)) >= len(T) - int(a[f'{level}_panes'])
    out = []
    for q in sorted({(bool(p), look[t], node[t]) for p, t in zip(pane, T[:, 0])}):
        k = (pane == q[0]) & (look[T[:, 0]] == q[1]) & (node[T[:, 0]] == q[2])
        name, about = looks['names'][q[1]], looks['looks'][looks['names'][q[1]]]
        mat = 'pane' if q[0] else 'paint' if about['paint'] else name
        if not q[0] and not about['paint']:
            COL[mat] = tuple(about['c'][:3])
        out.append((P.astype(float), N.astype(float), T[k], mat, name, f'wheel{q[2] - 1}' if q[2] else 'body'))
    return out


def from_surface(s, step=0.008):
    """the car's skin out of its surface module, sampled from the side, the nose, the tail and above"""
    sys.path.insert(0, os.environ.get('FIT_KITS') or str(BLENDER / 'cars'))
    sys.dont_write_bytecode = True
    m = __import__(s.id + '_surface')
    body = getattr(m, 'WHOLE', None) or m.SHELL
    lo, hi = np.array(s.option('BOX', ((-0.95, 0.05, -2.45), (1.05, 1.42, 2.45))), float)
    out = []
    for axis, sign, (i, j) in (('x', 1, (2, 1)), ('z', 1, (0, 1)), ('z', -1, (0, 1)), ('y', 1, (0, 2))):
        U, V = np.meshgrid(np.arange(max(lo[i], 0.0) if i == 0 else lo[i], hi[i], step), np.arange(lo[j], hi[j], step))
        X = np.asarray(body.seen(U, V, axis, sign), float)
        ok = np.isfinite(X).all(-1)
        n = np.arange(X[..., 0].size).reshape(ok.shape)
        a, b, c, d = n[:-1, :-1], n[:-1, 1:], n[1:, 1:], n[1:, :-1]
        whole = ok[:-1, :-1] & ok[:-1, 1:] & ok[1:, 1:] & ok[1:, :-1]
        k = {'x': 0, 'y': 1, 'z': 2}[axis]
        depth = np.stack([X[:-1, :-1, k], X[:-1, 1:, k], X[1:, 1:, k], X[1:, :-1, k]])
        whole &= np.nan_to_num(depth.max(0) - depth.min(0), nan=9) < 6 * step
        T = np.concatenate([np.stack([a, b, c], -1)[whole], np.stack([a, c, d], -1)[whole]])
        P = np.nan_to_num(X.reshape(-1, 3))
        N = np.zeros_like(P)
        N[ok.ravel()] = body.normal(P[ok.ravel()])
        f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        T = np.where(((f * N[T].mean(1)).sum(1) < 0)[:, None], T[:, ::-1], T)
        out.append((P, N, T, 'paint', f'surface {axis}{sign:+d}', 'body'))
        out.append((P * [-1, 1, 1], N * [-1, 1, 1], T[:, ::-1], 'paint', f'surface {axis}{sign:+d} right', 'body'))
    return out


def scene(spec, s):
    kind, _, arg = spec.partition(':')
    if kind == 'glb':
        path = arg or s.model()
        if not path:
            sys.exit(f'the game has no model of {s.id} yet: --src glb:<file>, parts:<folder> …')
        return from_glb(s, path)
    if kind == 'parts':
        return from_parts(arg or s.work / 'parts')
    if kind == 'npz':
        return from_npz(arg)
    if kind == 'fleet':
        return from_fleet(arg)
    if kind == 'surf':
        return from_surface(s)
    sys.exit(f'--src {spec}: glb, parts, surf, npz:<file> or fleet:<file>')


# ------------------------------------------------------------------ cameras: place(P, body) → x, y, nearness (0: behind the eye)

class View:
    """from an eye towards a target"""

    def __init__(self, eye, to, W, H, hfov):
        self.C, to = np.array(eye, float), np.array(to, float)
        d = to - self.C
        d /= np.linalg.norm(d)
        r = np.cross(d, [0, 1, 0])
        r = np.array([1.0, 0, 0]) if np.linalg.norm(r) < 1e-6 else r / np.linalg.norm(r)
        self.d, self.r, self.u = d, r, np.cross(r, d)
        self.f, self.W, self.H = W / 2 / math.tan(math.radians(hfov) / 2), W, H
        self.cx, self.cy = W / 2, H / 2

    def place(self, P, body=True):
        Q = P - self.C
        t = Q @ self.d
        n = np.where(t > 0.02, 1 / np.maximum(t, 0.02), 0)
        return self.cx + self.f * (Q @ self.r) * n, self.cy - self.f * (Q @ self.u) * n, n

    def look(self, P):
        """directions from the eye to points"""
        V = P - self.C
        return V / np.linalg.norm(V, axis=-1, keepdims=True)

    def ray(self, x, y):
        D = self.d + self.r * (x - self.cx) / self.f - self.u * (y - self.cy) / self.f
        return self.C, D / np.linalg.norm(D)


class Window(View):
    """a part of a photograph: x0, y0 its corner in the photo's pixels, `zoom` pixels of the picture for one of the photo"""

    def __init__(self, photo, x0, y0, zoom, W, H):
        self.photo, self.x0, self.y0, self.zoom, self.W, self.H, self.C = photo, x0, y0, zoom, W, H, photo.eye()

    def place(self, P, body=True):
        uv, t = self.photo.place(P, body)
        return (uv[:, 0] - self.x0) * self.zoom, (uv[:, 1] - self.y0) * self.zoom, np.where(t > 0.02, 1 / np.maximum(t, 0.02), 0)

    def ray(self, x, y):
        return self.photo.ray(np.array([x / self.zoom + self.x0, y / self.zoom + self.y0]))


AXES = {'x': ((1, 0, 0), (0, 0, -1), (0, 1, 0)), '-x': ((-1, 0, 0), (0, 0, 1), (0, 1, 0)), 'z': ((0, 0, 1), (1, 0, 0), (0, 1, 0)), '-z': ((0, 0, -1), (-1, 0, 0), (0, 1, 0)),
        'y': ((0, 1, 0), (-1, 0, 0), (0, 0, 1)), '-y': ((0, -1, 0), (1, 0, 0), (0, 0, 1))}     # seen from +x …: (towards the eye, right, up)


class Ortho(View):
    """straight on, without perspective, seen from an axis; `box` = (u0, v0, u1, v1): the coordinates along right and up (side: z, y; front: x, y; top: x, z)"""

    def __init__(self, axis, box, ppm, W=None, H=None):
        self.back, self.r, self.u = (np.array(v, float) for v in AXES[axis])
        u0, v0, u1, v1 = box
        self.i, self.j = int(np.abs(self.r).argmax()), int(np.abs(self.u).argmax())
        self.flip = self.r[self.i] < 0
        self.left, self.top, self.ppm = (u1 if self.flip else u0), v1, ppm
        self.W, self.H = W or int(round((u1 - u0) * ppm)), H or int(round((v1 - v0) * ppm))

    def place(self, P, body=True):
        x = (P[:, self.i] - self.left) * (-1 if self.flip else 1) * self.ppm
        return x, (self.top - P[:, self.j]) * self.ppm, 1 + 1e-7 * (P @ self.back)

    def look(self, P):
        return np.broadcast_to(-self.back, P.shape)

    def grid(self, n):
        """(u, v) of the middles of the picture's pixels"""
        x, y = np.meshgrid((np.arange(self.W) + 0.5) / self.ppm, (np.arange(self.H) + 0.5) / self.ppm)
        return (self.left - x if self.flip else self.left + x), self.top - y


NAMED = {'front34': (.52, .13, .86, 1.45), 'rear34': (.52, .13, -.86, 1.45), 'low34': (.45, .02, .9, 1.3), 'rlow34': (.45, .02, -.9, 1.3), 'high': (.6, .5, .75, 1.4), 'side': (1, .01, 0, 8),
         'right': (-1, .01, 0, 8), 'front': (0, .01, 1, 8), 'rear': (0, .01, -1, 8), 'top': (0, 1, -.0004, 8), 'under': (0, -1, .0004, 8)}      # direction, distance in diagonals


def view(name, W, H, items=None):
    if name not in NAMED:
        v = [float(q) for q in name.replace(':', ',').split(',')]
        if len(v) != 7:
            sys.exit(f'view {name}: {" ".join(NAMED)} or ex,ey,ez,tx,ty,tz,hfov')
        return View(v[:3], v[3:6], W, H, v[6])
    lo, hi = np.min([i[0].min(0) for i in items if len(i[0])], 0), np.max([i[0].max(0) for i in items if len(i[0])], 0)
    *d, far = NAMED[name]
    mid, d = (lo + hi) / 2, np.array(d) / np.linalg.norm(d)
    cam = View(mid + d * far * np.linalg.norm(hi - lo), mid, W, H, 40)
    xy = [cam.place(i[0])[:2] for i in items if len(i[0])]
    a, b = np.min([q.min(1) for q in map(np.array, xy)], 0), np.max([q.max(1) for q in map(np.array, xy)], 0)
    k = 0.94 / max((b[0] - a[0]) / W, (b[1] - a[1]) / H)
    cam.f, cam.cx, cam.cy = cam.f * k, W / 2 - ((a[0] + b[0]) / 2 - W / 2) * k, H / 2 - ((a[1] + b[1]) / 2 - H / 2) * k
    return cam


# ------------------------------------------------------------------ drawing

@njit(cache=True)
def _raster(x, y, w, T, base, W, H, zb, ib, b1, b2, fb):
    for k in range(T.shape[0]):
        a, b, c = T[k, 0], T[k, 1], T[k, 2]
        if w[a] <= 0 or w[b] <= 0 or w[c] <= 0:
            continue
        x0, x1, x2, y0, y1, y2 = x[a], x[b], x[c], y[a], y[b], y[c]
        det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(det) < 1e-12:
            continue
        i0, i1 = max(0, int(math.ceil(min(x0, x1, x2) - .5))), min(W - 1, int(math.floor(max(x0, x1, x2) - .5)))
        j0, j1 = max(0, int(math.ceil(min(y0, y1, y2) - .5))), min(H - 1, int(math.floor(max(y0, y1, y2) - .5)))
        for j in range(j0, j1 + 1):
            py = j + .5
            for i in range(i0, i1 + 1):
                px = i + .5
                u = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / det
                v = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / det
                if u < -1e-9 or v < -1e-9 or u + v > 1 + 1e-9:
                    continue
                iw = (1 - u - v) * w[a] + u * w[b] + v * w[c]
                if iw > zb[j, i]:
                    zb[j, i], ib[j, i] = iw, base + k
                    b1[j, i], b2[j, i], fb[j, i] = u * w[b] / iw, v * w[c] / iw, det < 0


def draw(items, cam, skip=(), only=None, ss=1):
    """buffers: near (greater = nearer), who (index into items, -1 nothing), tri, P, N, front (seen from its front), hit"""
    W, H = int(cam.W * ss), int(cam.H * ss)
    near, ib, b1, b2, fb = np.zeros((H, W)), np.full((H, W), -1, np.int64), np.zeros((H, W)), np.zeros((H, W)), np.zeros((H, W), np.bool_)
    bases, base = [], 0
    for it in items:
        P, N, T, mat, part, node = it
        bases.append(base)
        if len(T) and mat not in skip and part not in skip and (only is None or mat in only or part in only):
            x, y, n = cam.place(P, not rolls(it))
            _raster(x * ss, y * ss, n, T, base, W, H, near, ib, b1, b2, fb)
        base += len(T)
    bases, hit = np.array(bases + [base]), ib >= 0
    who, tri = np.full((H, W), -1), np.full((H, W), -1)
    who[hit] = np.searchsorted(bases, ib[hit], 'right') - 1
    tri[hit] = ib[hit] - bases[who[hit]]
    Pp, Nn = np.full((H, W, 3), np.nan), np.zeros((H, W, 3))
    for k in np.unique(who[hit]):
        P, N, T, *_ = items[k]
        m = who == k
        t, a, b = T[tri[m]], b1[m][:, None], b2[m][:, None]
        Pp[m] = P[t[:, 0]] * (1 - a - b) + P[t[:, 1]] * a + P[t[:, 2]] * b
        n = N[t[:, 0]] * (1 - a - b) + N[t[:, 1]] * a + N[t[:, 2]] * b
        Nn[m] = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    return dict(near=near, who=who, tri=tri, P=Pp, N=Nn, front=fb, hit=hit, cam=cam)


def _smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def studio(D):
    """light by direction: a bright band over the horizon, a long softbox overhead, dark ground"""
    y = D[..., 1]
    sky = .30 + .55 * np.exp(-((y - .10) / .16) ** 2) + .25 * _smooth(.2, .9, y) + _smooth(.55, .60, y) * (1 - _smooth(.86, .90, y)) * .9
    k = _smooth(-.015, .015, y)
    v = (.10 + .10 * _smooth(-.8, -.1, y)) * (1 - k) + sky * k
    return np.stack([v * .98, v, v * 1.03], -1)


def shade(items, b, mode='paint', colour=None):
    H, W = b['who'].shape
    out, m = np.full((H, W, 3), .80), b['hit']
    if not m.any():
        return out
    N, V, who, front = b['N'][m], b['cam'].look(b['P'][m]), b['who'][m], b['front'][m]
    mats = [i[3] for i in items]
    N = np.where((((N * V).sum(1) > 0) & ~front)[:, None], -N, N)
    R = V - 2 * (V * N).sum(1, keepdims=True) * N
    plain = (.45, .46, .48) if not any(x in COL for x in mats) else (.12, .12, .13)
    A = np.array([(colour or {}).get(x, COL.get(x, plain)) for x in mats])[who]
    facing = np.clip(-(N * V).sum(1), 0, 1)
    if mode in ('zebra', 'bands'):
        if mode == 'zebra':
            c = np.repeat(np.where(np.sin(R[:, 1] * 38) > 0, .92, .06)[:, None], 3, 1)
        else:
            k, g = .5 + .5 * np.sin(np.arcsin(np.clip(R[:, 1], -1, 1)) * 36), .5 + .5 * np.sin(np.arctan2(R[:, 0], R[:, 2]) * 12)
            c = np.stack([.15 + .8 * k, .15 + .8 * k, .35 + .4 * k + .2 * g], 1)
        shiny = np.array([x in GLOSSY for x in mats])
        c = np.where(shiny[who][:, None] if shiny.any() else True, c, A)
    elif mode == 'normal':
        c = N * .5 + .5
    elif mode == 'part':
        c = np.random.default_rng(3).uniform(.15, .95, (len(items), 3))[who] * (.55 + .45 * facing)[:, None]
    else:
        if mode == 'clay':
            A = np.full_like(A, .55)
        G = np.full(len(A), .1) if mode == 'clay' else np.array([GLOSS.get(x, .35) for x in mats])[who]
        around = .38 + .42 * N[:, 1:2] + .20 * np.maximum(0, N @ np.array([.45, .6, .66]))[:, None]
        rim = .05 + .95 * (1 - facing) ** 5
        c = A * np.maximum(around, .05) * 1.25 + studio(R) * np.clip(rim * np.minimum(G, 1) + .12 * np.maximum(G - 1, 0), 0, 1)[:, None] * np.where(G > 1, np.maximum(A.mean(1), .3), 1)[:, None]
    wrong = ~front & np.array([x in ('paint', 'glass') for x in mats])[who]
    out[m] = np.where(wrong[:, None], (1.0, .05, .05), c)
    return out


def finish(im, ss, gamma):
    H, W = im.shape[0] // ss, im.shape[1] // ss
    im = np.clip(im.reshape(H, ss, W, ss, 3).mean((1, 3)), 0, 1)
    return ((im ** (1 / 2.2) if gamma else im) * 255).astype(np.uint8)


def picture(items, cam, ss=2, mode='paint', skip=(), only=None, colour=None):
    """RGB, 8 bits"""
    return finish(shade(items, draw(items, cam, skip, only, ss), mode, colour), ss, mode in ('paint', 'clay'))


def red_share(items, cam, skip=()):
    """how much of the drawn paint and glass is seen from behind"""
    b = draw(items, cam, skip)
    m = b['hit'] & np.array([i[3] in ('paint', 'glass') for i in items] + [False])[b['who']]
    return float((~b['front'][m]).mean()) if m.any() else 0.0


def sheet(ims, cols, gap=6, labels=None):
    rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
    out = np.full((sum(max(i.shape[0] for i in r) + gap for r in rows), max(sum(i.shape[1] + gap for i in r) for r in rows), 3), 255, np.uint8)
    y = k = 0
    for r in rows:
        x = 0
        for i in r:
            out[y:y + i.shape[0], x:x + i.shape[1]] = i
            if labels:
                cv2.putText(out, labels[k], (x + 8, y + 22), 0, .6, (255, 40, 40), 2, cv2.LINE_AA)
            x, k = x + i.shape[1] + gap, k + 1
        y += max(i.shape[0] for i in r) + gap
    return out


def save(path, im):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(path), im[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 92]):
        sys.exit(f'could not write {path}')


# ------------------------------------------------------------------ questions

def hits(items, O, D):
    """everything a ray meets, near to far: (distance, part, material, triangle, seen from its front, place, mm²)"""
    out = []
    for P, N, T, mat, part, _ in items:
        a, e1, e2 = P[T[:, 0]], P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
        h = np.cross(D, e2)
        det = (e1 * h).sum(1)
        ok = np.abs(det) > 1e-14
        inv, q = np.where(ok, 1 / np.where(ok, det, 1), 0), np.cross(O - a, e1)
        u, v, t = ((O - a) * h).sum(1) * inv, (q @ D) * inv, (e2 * q).sum(1) * inv
        for i in np.flatnonzero(ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0)):
            out.append((float(t[i]), part, mat, int(i), bool(det[i] > 0), O + D * t[i], float(np.linalg.norm(np.cross(e1[i], e2[i]))) * 5e5))
    return sorted(out, key=lambda o: o[0])


def check(items, say=print):
    """→ number of triangles wound against their normals, cm² of doubled paint"""
    from scipy.spatial import cKDTree
    wrong, skin, rng = 0, {}, np.random.default_rng(1)
    for P, N, T, mat, part, node in items:
        a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
        f = np.cross(b - a, c - a)
        area = np.linalg.norm(f, axis=1) / 2
        bad = ((f * N[T].mean(1)).sum(1) < 0) & (area > 1e-8)
        if bad.any():
            wrong += int(bad.sum())
            say(f'winding against normals: {part} {mat} {bad.sum()} of {len(T)}, {area[bad].sum() * 1e4:.1f} cm², about {np.round(P[T[bad]].mean((0, 1)), 2).tolist()}')
        if mat == 'paint' and area.sum() > 0:
            n = rng.choice(len(T), int(area.sum() / 0.002 ** 2), p=area / area.sum())
            u, v = rng.random((2, len(n)))
            u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
            q = skin.setdefault(f'{part} ({node})', [[], []])
            q[0].append(a[n] + (b - a)[n] * u[:, None] + (c - a)[n] * v[:, None])
            q[1].append(N[T[n, 0]])
    skin = {k: (np.vstack(q[0]), np.vstack(q[1])) for k, q in skin.items()}
    trees, doubled = {k: cKDTree(q[0]) for k, q in skin.items()}, 0.0
    for k, (Q, M) in skin.items():
        for j in skin:
            if j == k:
                continue
            d, ix = trees[j].query(Q, distance_upper_bound=0.0022)
            ok = np.isfinite(d)
            ok[ok] = (M[ok] * skin[j][1][ix[ok]]).sum(1) > .8
            if ok.sum() > 150:
                doubled += ok.sum() * .04
                say(f'doubled paint: {k} on {j} {ok.sum() * .04:.1f} cm², {np.round(Q[ok].min(0), 2).tolist()} … {np.round(Q[ok].max(0), 2).tolist()}')
    say(f'{wrong} triangles wound the wrong way, {doubled / 2:.1f} cm² of paint in the same place as other paint')
    return wrong, doubled / 2


def common(a):
    """the options every drawing tool shares"""
    a.add_argument('--src', default='glb', help='glb, glb:<file>, parts, parts:<folder>, surf, npz:<file>, fleet:<file>')
    a.add_argument('--mode', default='paint', choices=('paint', 'clay', 'bands', 'zebra', 'normal', 'part'))
    a.add_argument('--skip', default='pane', help='materials or parts not drawn, a,b,…')
    a.add_argument('--only', help='only these materials or parts')
    a.add_argument('--paint', help='r,g,b of the paint, 0…1')
    return a


def options(a):
    return dict(mode=a.mode, skip=tuple(a.skip.split(',')), only=a.only.split(',') if a.only else None, colour={'paint': tuple(float(q) for q in a.paint.split(','))} if a.paint else None)


if __name__ == '__main__':
    a = common(argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter))
    a.add_argument('id')
    a.add_argument('rest', nargs='*')
    a.add_argument('--size', default='900x600')
    a.add_argument('--cols', type=int, default=2)
    a.add_argument('--hit', metavar='VIEW')
    a.add_argument('--check', action='store_true')
    a = a.parse_intermixed_args()
    W, H = map(int, a.size.split('x'))
    items = scene(a.src, Subject(a.id))
    if a.check:
        check(items)
    elif a.hit:
        cam = view(a.hit, W, H, items)
        for p in a.rest:
            print('pixel', p)
            for t, part, mat, i, front, X, mm2 in hits(items, *cam.ray(*map(float, p.split(','))))[:7]:
                print(f'   {t:.4f} {part:16s} {mat:14s} triangle {i:6d} {"front" if front else "BACK "} ({X[0]:.4f}, {X[1]:.4f}, {X[2]:.4f}) {mm2:.1f} mm²')
    else:
        out, *views = a.rest
        ims, labels = [], []
        for v in views or ['front34', 'rear34', 'side', 'front', 'rear', 'top']:
            cam = view(v, W, H, items)
            ims.append(picture(items, cam, **options(a)))
            labels.append(f'{v[:28]}  red {100 * red_share(items, cam, options(a)["skip"]):.2f} %')
        im = sheet(ims, a.cols, labels=labels)
        save(out, im)
        print(out, im.shape, labels)
