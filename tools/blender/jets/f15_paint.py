"""
The F-15's surface: one atlas for the whole aircraft, painted texel by texel from where the texel lies on the airframe
(jet_atlas.py). Camouflage as soft-edged fields in space, panel lines and markings drawn into sheets (side, top,
underside, fin: plain numpy, no font file, no image) and read by projection, bare metal, tyres, cockpit, the steady
lamps' glow. Numbers and codes are invented; no unit's emblem is copied (the tail band and the fin badge are the game's).
"""
import math
import os

import numpy as np

import jet_atlas as JA
import jet_kit as K
import f15_shape as S


def lin(h):
    return np.array(K.srgb(h)[:3], np.float32)


# ---------------------------------------------------------------- lettering: block capitals on a 4 x 6 grid

_O = [(1, 0), (3, 0), (4, 1), (4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0)]
_P = [(0, 0), (0, 6), (3, 6), (4, 5), (4, 3.8), (3, 2.8), (0, 2.8)]
GLYPHS = {
    '0': [_O], 'O': [_O],
    '1': [[(1, 5), (2, 6), (2, 0)], [(1, 0), (3, 0)]],
    '2': [[(0, 5), (1, 6), (3, 6), (4, 5), (4, 4), (0, 0), (4, 0)]],
    '3': [[(0, 5), (1, 6), (3, 6), (4, 5), (4, 4), (3, 3), (4, 2), (4, 1), (3, 0), (1, 0), (0, 1)], [(2, 3), (3, 3)]],
    '4': [[(3, 0), (3, 6), (0, 2), (4, 2)]],
    '5': [[(4, 6), (0, 6), (0, 3.4), (3, 3.4), (4, 2.4), (4, 1), (3, 0), (1, 0), (0, 1)]],
    '6': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0), (3, 0), (4, 1), (4, 2.4), (3, 3.4), (0, 3.4)]],
    '7': [[(0, 6), (4, 6), (1.5, 0)]],
    '8': [[(1, 3), (0, 4), (0, 5), (1, 6), (3, 6), (4, 5), (4, 4), (3, 3), (1, 3), (0, 2), (0, 1), (1, 0), (3, 0), (4, 1), (4, 2), (3, 3)]],
    '9': [[(0, 1), (1, 0), (3, 0), (4, 1), (4, 5), (3, 6), (1, 6), (0, 5), (0, 3.6), (1, 2.6), (4, 2.6)]],
    'A': [[(0, 0), (0, 4.5), (1.5, 6), (2.5, 6), (4, 4.5), (4, 0)], [(0, 2.4), (4, 2.4)]],
    'B': [[(0, 0), (0, 6), (3, 6), (4, 5), (4, 4), (3, 3), (0, 3)], [(3, 3), (4, 2), (4, 1), (3, 0), (0, 0)]],
    'C': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0), (3, 0), (4, 1)]],
    'D': [[(0, 0), (0, 6), (3, 6), (4, 5), (4, 1), (3, 0), (0, 0)]],
    'E': [[(4, 6), (0, 6), (0, 0), (4, 0)], [(0, 3), (3, 3)]],
    'F': [[(4, 6), (0, 6), (0, 0)], [(0, 3), (3, 3)]],
    'G': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0), (3, 0), (4, 1), (4, 2.8), (2.2, 2.8)]],
    'H': [[(0, 0), (0, 6)], [(4, 0), (4, 6)], [(0, 3), (4, 3)]],
    'I': [[(2, 0), (2, 6)]],
    'J': [[(4, 6), (4, 1), (3, 0), (1, 0), (0, 1), (0, 2)]],
    'K': [[(0, 0), (0, 6)], [(4, 6), (0, 2.6)], [(1.4, 3.6), (4, 0)]],
    'L': [[(0, 6), (0, 0), (4, 0)]],
    'M': [[(0, 0), (0, 6), (2, 3), (4, 6), (4, 0)]],
    'N': [[(0, 0), (0, 6), (4, 0), (4, 6)]],
    'P': [_P],
    'R': [_P, [(2, 2.8), (4, 0)]],
    'S': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 4), (1, 3), (3, 3), (4, 2), (4, 1), (3, 0), (1, 0), (0, 1)]],
    'T': [[(0, 6), (4, 6)], [(2, 6), (2, 0)]],
    'U': [[(0, 6), (0, 1), (1, 0), (3, 0), (4, 1), (4, 6)]],
    'V': [[(0, 6), (2, 0), (4, 6)]],
    'W': [[(0, 6), (1, 0), (2, 3.5), (3, 0), (4, 6)]],
    'X': [[(0, 0), (4, 6)], [(0, 6), (4, 0)]],
    'Y': [[(0, 6), (2, 3), (4, 6)], [(2, 3), (2, 0)]],
    'Z': [[(0, 6), (4, 6), (0, 0), (4, 0)]],
    '-': [[(0.8, 3), (3.2, 3)]],
    ' ': [],
}


# ---------------------------------------------------------------- a sheet: lines and marks over one projection

class Sheet:
    """a picture over a plane of the aircraft (u, v in metres): `line` (grooves), `dot` (rivets/bleed holes),
    `tone` (per-panel tint shift), marks (`rgb` over `a`), `emit`"""

    def __init__(self, u0, u1, v0, v1, ppm=300.0):
        self.u0, self.v0, self.ppm = u0, v0, ppm
        self.w, self.h = int(math.ceil((u1 - u0) * ppm)), int(math.ceil((v1 - v0) * ppm))
        self.line = np.zeros((self.h, self.w), np.float32)
        self.dot = np.zeros((self.h, self.w), np.float32)
        self.tone = np.zeros((self.h, self.w), np.float32)
        self.rgb = np.zeros((self.h, self.w, 3), np.float32)
        self.a = np.zeros((self.h, self.w), np.float32)
        self.emit = None

    def _box(self, pts, pad):
        p = np.array(pts, float)
        x0 = max(0, int(math.floor((p[:, 0].min() - pad - self.u0) * self.ppm)))
        x1 = min(self.w, int(math.ceil((p[:, 0].max() + pad - self.u0) * self.ppm)) + 1)
        y0 = max(0, int(math.floor((p[:, 1].min() - pad - self.v0) * self.ppm)))
        y1 = min(self.h, int(math.ceil((p[:, 1].max() + pad - self.v0) * self.ppm)) + 1)
        if x1 <= x0 or y1 <= y0:
            return None
        U, V = np.meshgrid(self.u0 + (np.arange(x0, x1) + 0.5) / self.ppm, self.v0 + (np.arange(y0, y1) + 0.5) / self.ppm)
        return (slice(y0, y1), slice(x0, x1)), U.astype(np.float32), V.astype(np.float32)

    @staticmethod
    def _dist(U, V, pts, closed=False):
        d = np.full(U.shape, 1e9, np.float32)
        n = len(pts)
        for i in range(n if closed else n - 1):
            ax, ay = pts[i]
            bx, by = pts[(i + 1) % n]
            ex, ey = bx - ax, by - ay
            L2 = ex * ex + ey * ey
            if L2 < 1e-12:
                t = np.zeros_like(U)
            else:
                t = np.clip(((U - ax) * ex + (V - ay) * ey) / L2, 0, 1)
            d = np.minimum(d, np.hypot(U - (ax + t * ex), V - (ay + t * ey)))
        return d

    def _over(self, sl, cov, colour, emit=None):
        if colour is not None:
            c = np.asarray(colour, np.float32)
            self.rgb[sl] = self.rgb[sl] * (1 - cov[..., None]) + c * cov[..., None]
            self.a[sl] = self.a[sl] + cov * (1 - self.a[sl])
        if emit is not None:
            if self.emit is None:
                self.emit = np.zeros((self.h, self.w, 3), np.float32)
            self.emit[sl] = np.maximum(self.emit[sl], np.asarray(emit, np.float32) * cov[..., None])

    def groove(self, pts, width=0.0085, depth=1.0, closed=False):
        b = self._box(pts, width)
        if b is None:
            return
        sl, U, V = b
        cov = np.clip((width / 2 - self._dist(U, V, pts, closed)) * self.ppm + 0.5, 0, 1) * depth
        self.line[sl] = np.maximum(self.line[sl], cov)

    def rect(self, u0, v0, u1, v1, r=0.03, **kw):
        pts = []
        for cx, cy, a0 in ((u1 - r, v1 - r, 0), (u0 + r, v1 - r, 90), (u0 + r, v0 + r, 180), (u1 - r, v0 + r, 270)):
            for k in range(4):
                a = math.radians(a0 + 30 * k)
                pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        self.groove(pts, closed=True, **kw)

    def rivets(self, pts, pitch=0.055, radius=0.0042, depth=0.65, closed=False):
        """row of flush countersunk fasteners / rivets along a polyline"""
        n = len(pts)
        for i in range(n if closed else n - 1):
            ax, ay = pts[i]
            bx, by = pts[(i + 1) % n]
            L = math.hypot(bx - ax, by - ay)
            if L < 1e-6:
                continue
            m = max(1, int(L / pitch))
            pad = radius + 2.0 / self.ppm
            b = self._box([(ax, ay), (bx, by)], pad)
            if b is None:
                continue
            sl, U, V = b
            ex, ey = (bx - ax) / L, (by - ay) / L
            s = (U - ax) * ex + (V - ay) * ey
            perp = np.abs(-(U - ax) * ey + (V - ay) * ex)
            step = L / m
            k = np.clip(np.round(s / step), 0, m)
            d = np.hypot(s - k * step, perp)
            cov = np.clip((radius - d) * self.ppm + 0.5, 0, 1) * depth
            self.dot[sl] = np.maximum(self.dot[sl], cov)

    def holes(self, u0, v0, u1, v1, nu, nv, radius=0.0055, depth=1.0, dark=0.55):
        """perforated boundary-layer bleed holes or avionics vent grid"""
        pad = radius + 2.0 / self.ppm
        b = self._box([(u0, v0), (u1, v1)], pad)
        if b is None:
            return
        sl, U, V = b
        du = (u1 - u0) / max(1, nu - 1) if nu > 1 else 1.0
        dv = (v1 - v0) / max(1, nv - 1) if nv > 1 else 1.0
        ku = np.clip(np.round((U - u0) / du), 0, nu - 1)
        kv = np.clip(np.round((V - v0) / dv), 0, nv - 1)
        d = np.hypot(U - (u0 + ku * du), V - (v0 + kv * dv))
        cov = np.clip((radius - d) * self.ppm + 0.5, 0, 1)
        self.dot[sl] = np.maximum(self.dot[sl], cov * depth)
        if dark > 0:
            self._over(sl, cov * dark, lin('#0c0e11'))

    def louver_grid(self, u0, v0, u1, v1, n, along='v', slat_w=0.014, depth=1.4):
        """recessed louvered cooling / bleed-air vent grille with dark slits and crisp relief"""
        self.rect(u0, v0, u1, v1, r=0.02, width=0.008, depth=0.85)
        for k in range(n):
            t = (k + 0.5) / n
            if along == 'v':
                v = v0 + (v1 - v0) * t
                p0, p1 = (u0 + 0.025, v), (u1 - 0.025, v)
            else:
                u = u0 + (u1 - u0) * t
                p0, p1 = (u, v0 + 0.025), (u, v1 - 0.025)
            self.groove([p0, p1], width=slat_w, depth=depth)
            self.stroke([p0, p1], slat_w * 0.72, lin('#0e1114'), alpha=0.82)

    def panel_tone(self, u0, v0, u1, v1, delta):
        """subtle per-panel tonal shift (repainted access doors / oil-canning) bounded sharply on panel seams"""
        if abs(delta) < 1e-5:
            return
        b = self._box([(u0, v0), (u1, v1)], 2.0 / self.ppm)
        if b is None:
            return
        sl, U, V = b
        m = np.clip((U - u0) * self.ppm + 0.5, 0, 1) * np.clip((u1 - U) * self.ppm + 0.5, 0, 1)
        m *= np.clip((V - v0) * self.ppm + 0.5, 0, 1) * np.clip((v1 - V) * self.ppm + 0.5, 0, 1)
        self.tone[sl] = self.tone[sl] * (1 - m) + delta * m

    def hatch(self, u0, v0, u1, v1, r=0.035, width=0.0085, depth=1.0, rivets=0.055, inset=0.024, tone=0.0):
        """an access door: optional panel tone shift, rounded groove perimeter, and flush fastener ring"""
        if tone:
            self.panel_tone(u0, v0, u1, v1, tone)
        self.rect(u0, v0, u1, v1, r=r, width=width, depth=depth)
        if rivets and (u1 - u0) > 2.5 * inset and (v1 - v0) > 2.5 * inset:
            a, b, c, d = u0 + inset, v0 + inset, u1 - inset, v1 - inset
            self.rivets([(a, b), (c, b), (c, d), (a, d)], pitch=rivets, closed=True)

    def streak(self, u0, v0, length, width, colour, alpha=0.25, dir_u=1.0, dir_v=0.0):
        """soft tapered aft-flowing hydraulic / oil / soot trail"""
        L = math.hypot(dir_u, dir_v)
        if L < 1e-9 or length <= 0:
            return
        ex, ey = dir_u / L, dir_v / L
        u1, v1 = u0 + ex * length, v0 + ey * length
        b = self._box([(u0, v0), (u1, v1)], width * 1.4)
        if b is None:
            return
        sl, U, V = b
        s = (U - u0) * ex + (V - v0) * ey
        t = s / length
        perp = np.abs(-(U - u0) * ey + (V - v0) * ex)
        # widens slightly downstream and feathers smoothly along its length
        w = width * (0.42 + 0.75 * np.clip(t, 0, 1))
        along = np.clip(t / 0.06, 0, 1) * np.clip(1.0 - t, 0, 1) ** 1.6
        across = np.exp(-0.5 * (perp / np.maximum(w * 0.45, 1e-5)) ** 2)
        cov = np.clip(along * across * alpha, 0, 1)
        self._over(sl, cov, colour)

    def stroke(self, pts, width, colour, alpha=1.0, emit=None, closed=False):
        b = self._box(pts, width)
        if b is None:
            return
        sl, U, V = b
        cov = np.clip((width / 2 - self._dist(U, V, pts, closed)) * self.ppm + 0.5, 0, 1) * alpha
        self._over(sl, cov, colour, emit)

    def fill(self, pts, colour, alpha=1.0, emit=None):
        b = self._box(pts, 2 / self.ppm)
        if b is None:
            return
        sl, U, V = b
        inside = np.zeros(U.shape, bool)
        n = len(pts)
        for i in range(n):
            ax, ay = pts[i]
            bx, by = pts[(i + 1) % n]
            if abs(by - ay) < 1e-12:
                continue
            cond = (ay > V) != (by > V)
            inside ^= cond & (U < ax + (V - ay) * (bx - ax) / (by - ay))
        d = self._dist(U, V, pts, True)
        cov = np.clip(np.where(inside, d, -d) * self.ppm + 0.5, 0, 1) * alpha
        self._over(sl, cov, colour, emit)

    def disc(self, c, r, colour, alpha=1.0, emit=None, inner=0.0):
        b = self._box([(c[0] - r, c[1] - r), (c[0] + r, c[1] + r)], 2 / self.ppm)
        if b is None:
            return
        sl, U, V = b
        d = np.hypot(U - c[0], V - c[1])
        cov = np.clip((r - d) * self.ppm + 0.5, 0, 1) * np.clip((d - inner) * self.ppm + 0.5, 0, 1) * alpha
        self._over(sl, cov, colour, emit)

    def text(self, s, centre, height, colour, direction=1, weight=0.15, alpha=1.0, track=1.3, up=(0.0, 1.0)):
        """block capitals centred on `centre`; `direction`: +1 = written towards +u, -1 = towards -u"""
        unit = height / 6
        adv = 4 + track
        total = (len(s) * adv - track) * unit
        rx, ry = direction * up[1], -direction * up[0]            # the writing direction, at right angles to `up`
        for i, ch in enumerate(s):
            ox = -total / 2 + i * adv * unit
            for poly in GLYPHS[ch]:
                pts = [(centre[0] + rx * (ox + px * unit) + up[0] * (py - 3) * unit, centre[1] + ry * (ox + px * unit) + up[1] * (py - 3) * unit)
                       for px, py in poly]
                self.stroke(pts, weight * height, colour, alpha)

    def sample(self, u, v):
        x = (u - self.u0) * self.ppm - 0.5
        y = (v - self.v0) * self.ppm - 0.5
        ok = (x >= 0) & (x <= self.w - 1) & (y >= 0) & (y <= self.h - 1)
        x0 = np.clip(np.floor(x), 0, self.w - 2).astype(np.int32)
        y0 = np.clip(np.floor(y), 0, self.h - 2).astype(np.int32)
        fx = np.clip(x - x0, 0, 1).astype(np.float32)
        fy = np.clip(y - y0, 0, 1).astype(np.float32)

        def bil(a):
            if a.ndim == 3:
                gx, gy = fx[:, None], fy[:, None]
            else:
                gx, gy = fx, fy
            return ((a[y0, x0] * (1 - gx) + a[y0, x0 + 1] * gx) * (1 - gy) + (a[y0 + 1, x0] * (1 - gx) + a[y0 + 1, x0 + 1] * gx) * gy) * (ok[:, None] if a.ndim == 3 else ok)

        return bil(self.line), bil(self.dot), bil(self.tone), bil(self.rgb), bil(self.a), (bil(self.emit) if self.emit is not None else None)


# ---------------------------------------------------------------- noise

def _hash(i, j, k, seed):
    h = i.astype(np.uint32) * np.uint32(374761393) + j.astype(np.uint32) * np.uint32(668265263) + k.astype(np.uint32) * np.uint32(2246822519)
    h = h + np.uint32((seed * 3266489917) & 0xFFFFFFFF)
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
    h = h ^ (h >> np.uint32(16))
    return (h & np.uint32(0xFFFFFF)).astype(np.float32) / np.float32(0xFFFFFF)


def noise(x, y, z, seed=1):
    """Value noise on the painted texels, in batches to bound the eight-corner scratch arrays."""
    out = np.empty_like(x, dtype=np.float32)
    batch = 65536
    for start in range(0, len(x), batch):
        sl = slice(start, start + batch)
        out[sl] = _noise(x[sl], y[sl], z[sl], seed)
    return out


def _noise(x, y, z, seed):
    with np.errstate(over='ignore'):
        xi, yi, zi = np.floor(x), np.floor(y), np.floor(z)
        fx, fy, fz = x - xi, y - yi, z - zi
        fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
        i, j, k = xi.astype(np.int64), yi.astype(np.int64), zi.astype(np.int64)
        out = np.zeros(x.shape, np.float32)
        for di in (0, 1):
            for dj in (0, 1):
                for dk in (0, 1):
                    w = (fx if di else 1 - fx) * (fy if dj else 1 - fy) * (fz if dk else 1 - fz)
                    out += w.astype(np.float32) * _hash(i + di, j + dj, k + dk, seed)
    return out


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the two aircraft

SCHEMES = {
    # the F-15C: two medium greys in large soft fields, markings in dark grey only
    'c': {
        'light': '#8d969d', 'dark': '#6d7781', 'radome': '#7c858c', 'mark': '#4a5259', 'stencil': '#555d64', 'warn': '#555d64',
        'suit': '#5e6650', 'helmet': '#c5c8c6', 'glove': '#3d3e33',
        'blobs': [((0, 3.0, 4.6), (1.25, 0.95, 2.3)), ((0, 2.9, 10.4), (2.7, 0.8, 2.3)), ((4.9, 2.3, 13.2), (1.7, 0.5, 1.5)), ((0, 2.7, 15.0), (1.5, 0.5, 1.2)),
                  ((3.4, 2.1, 18.3), (1.2, 0.4, 1.0)), ((1.72, 4.3, 17.25), (0.45, 1.25, 1.5)), ((1.4, 2.3, 6.5), (0.6, 0.55, 1.0))],
    },
    # the F-15J: two light greys, the darker one on the upper surfaces; markings in full colour
    'j': {
        'light': '#a1abb4', 'dark': '#84919c', 'radome': '#8f979d', 'mark': '#1d2126', 'stencil': '#2a2f35', 'warn': '#a8252c',
        'suit': '#4f5a44', 'helmet': '#e2e4e2', 'glove': '#d8d8d2',
        'blobs': [((0, 3.1, 3.9), (1.1, 0.8, 2.6)), ((0, 2.95, 10.0), (1.6, 0.8, 3.4)), ((3.0, 2.35, 12.3), (1.9, 0.5, 2.1)), ((0, 2.7, 15.4), (1.9, 0.5, 1.6)),
                  ((2.9, 2.1, 17.8), (1.1, 0.4, 1.1)), ((1.72, 3.6, 17.0), (0.45, 1.0, 1.4))],
    },
}
NUMBERS = {
    # invented: no aircraft carries these
    ('f15c', ''): {'code': 'TG', 'fy': '96', 'serial': '500'},
    ('f15c', 'd'): {'code': 'TG', 'fy': '96', 'serial': '510'},
    ('f15j', ''): {'serial': '62-8999', 'nose': '999'},
    ('f15j', 'dj'): {'serial': '62-8100', 'nose': '100'},
}
RED, WHITE, YELLOW, BLACK = '#b3202a', '#e8e8e4', '#d8b21c', '#15171a'
STRIP = (0.16, 0.20, 0.11)                     # the formation strips' glow (pale yellow-green), as a share of full
BAND = '#1c2550'                               # the game's tail band


def star_bar(sh, c, r, colour, up=(0.0, 1.0)):
    """the star with its two bars, as a stencil in one colour"""
    ux, uy = up
    rx, ry = uy, -ux
    pts = []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5
        q = r if k % 2 == 0 else r * 0.382
        px, py = q * math.cos(a), q * math.sin(a)
        pts.append((c[0] + rx * px + ux * py, c[1] + ry * px + uy * py))
    sh.fill(pts, colour)
    sh.disc(c, r * 1.12, colour, inner=r * 1.05)
    for s in (1, -1):
        q = [(s * r * 1.22, -0.26 * r), (s * r * 2.5, -0.26 * r), (s * r * 2.5, 0.3 * r), (s * r * 1.22, 0.3 * r)]
        sh.fill([(c[0] + rx * px + ux * py, c[1] + ry * px + uy * py) for px, py in q], colour)


def roundel(sh, c, r):
    sh.disc(c, r * 1.07, lin(WHITE))
    sh.disc(c, r, lin(RED))


def badge(sh, c, r):
    """the game's own fin badge: a pale moon over a mountain pass"""
    sh.disc(c, r, lin('#1c2550'))
    sh.disc((c[0], c[1] + 0.18 * r), r * 0.62, lin('#e8dfb8'))
    sh.disc((c[0] + 0.22 * r, c[1] + 0.3 * r), r * 0.52, lin('#1c2550'))
    zig = [(-0.8, -0.55), (-0.3, -0.2), (0.05, -0.5), (0.4, -0.1), (0.8, -0.45)]
    sh.stroke([(c[0] + px * r, c[1] + py * r) for px, py in zig], 0.11 * r, lin('#e8e8e4'))
    sh.disc(c, r * 1.06, lin('#e8e8e4'), inner=r * 0.98)


def strip(sh, u0, v0, u1, v1):
    """a formation light strip: a pale panel that glows at night"""
    sh.fill([(u0, v0), (u1, v0), (u1, v1), (u0, v1)], lin('#c9cfa4'))
    # Allow for the 1024 px map's filter footprint. Keep the panel width
    # and concentrate the same amount of light towards the centre.
    width = 0.85
    inset = (v1 - v0) * (1 - width) * 0.5
    lo, hi = v0 + inset, v1 - inset
    sh.fill([(u0, lo), (u1, lo), (u1, hi), (u0, hi)], None, emit=tuple(c / width for c in STRIP))
    sh.rect(u0 - 0.012, v0 - 0.012, u1 + 0.012, v1 + 0.012, r=0.01, width=0.008, depth=0.7)


def fus_sheet(side, sc, num, aircraft):
    """the forward fuselage and the spine, seen from the left (side = 1) or the right (-1): (d, y)"""
    sh = Sheet(-0.1, 14.4, 1.3, 3.6)
    # subtle panel-by-panel tonal patchwork along fuselage bays (oil-canning / repainted skins)
    for d0, d1, y0, y1, dt in (
        (2.6, 3.56, 1.93, 2.62, 0.045), (3.56, 4.56, 1.93, 2.62, -0.055), (4.56, 5.6, 1.93, 2.62, 0.035),
        (5.6, 6.6, 1.93, 2.62, -0.04), (6.6, 7.52, 1.93, 2.62, 0.05),
        (3.56, 5.6, 2.62, 3.12, -0.035), (5.6, 7.52, 2.62, 3.12, 0.04),
        (8.3, 10.4, 2.7, 3.36, -0.045), (10.4, 12.8, 2.6, 3.06, 0.045),
    ):
        sh.panel_tone(d0, y0, d1, y1, dt * (1 if side > 0 else -0.8))
    # dielectric radar-nose hinge seam (double ring + latches) and metallic static-discharge lightning diverter strips
    sh.groove([(2.60, 1.60), (2.60, 2.90)], width=0.013, depth=1.2)
    sh.groove([(2.54, 1.62), (2.54, 2.88)], width=0.006, depth=0.75)
    sh.rivets([(2.64, 1.68), (2.64, 2.84)], pitch=0.05)
    for y_st in (1.92, 2.16, 2.40, 2.62):
        # strips follow nose ogive convergence towards tip
        y_fwd = 1.96 + (y_st - 2.245) * 0.34
        sh.stroke([(0.68, y_fwd), (2.56, y_st)], 0.010, lin('#a4abb2'), alpha=0.68)
        sh.groove([(0.68, y_fwd), (2.56, y_st)], width=0.005, depth=0.4)
    # primary structural fuselage frames with flush rivet rows
    for d, y0, y1 in ((3.05, 1.62, 3.0), (3.56, 1.62, 3.13), (4.56, 1.62, 3.12), (5.6, 1.62, 3.12), (6.6, 1.62, 3.1), (7.52, 1.55, 3.45),
                      (8.3, 2.7, 3.36), (9.3, 2.7, 3.16), (10.4, 2.7, 3.06), (11.6, 2.7, 2.95), (12.8, 2.6, 2.8)):
        sh.groove([(d, y0), (d, y1)])
        sh.rivets([(d + 0.022, y0 + 0.04), (d + 0.022, y1 - 0.04)], pitch=0.055)
    sh.groove([(2.6, 2.62), (7.5, 2.62)])
    sh.rivets([(2.66, 2.645), (7.48, 2.645)], pitch=0.055)
    sh.groove([(2.6, 1.93), (7.9, 1.93)])
    sh.rivets([(2.66, 1.955), (7.85, 1.955)], pitch=0.055)
    # avionics bay access hatches with Camloc fasteners, subtle tone contrast, and aft moisture/hydraulic streaks
    for k, (d0, d1, dt) in enumerate(((2.74, 3.46, 0.065), (3.66, 4.46, -0.06), (4.66, 5.5, 0.05), (5.7, 6.5, -0.055))):
        sh.hatch(d0, 2.0, d1, 2.55, r=0.045, rivets=0.055, tone=dt)
        sh.streak(d1 - 0.02, 2.02, 0.55 + 0.12 * (k % 2), 0.045, lin('#2b2f33'), alpha=0.20)
    sh.hatch(3.2, 1.74, 3.42, 1.86, r=0.02, width=0.007, rivets=0.04, inset=0.016, tone=-0.04)
    sh.hatch(6.75, 2.0, 7.4, 2.5, r=0.04, rivets=0.055, tone=0.06)
    sh.streak(7.38, 2.02, 0.65, 0.05, lin('#292d30'), alpha=0.22)
    # port-side retractable boarding ladder bay outline & step recess
    if side > 0:
        sh.hatch(3.68, 1.66, 4.44, 1.89, r=0.025, width=0.009, rivets=0.05, inset=0.018, tone=-0.06)
    # pitot / AoA probe mounting plates & static pressure port rings
    sh.hatch(2.87, 2.06, 3.03, 2.20, r=0.02, width=0.006, rivets=0.035, inset=0.014)
    sh.hatch(3.34, 2.24, 3.50, 2.38, r=0.02, width=0.006, rivets=0.035, inset=0.014)
    for d_p, y_p in ((3.85, 2.18), (4.02, 2.18)):
        sh.disc((d_p, y_p), 0.016, lin(sc['warn']), inner=0.011, alpha=0.75)
        sh.holes(d_p, y_p, d_p, y_p, 1, 1, radius=0.0045, depth=0.8)
    # avionics cooling louvre vent below cockpit sill
    sh.louver_grid(5.95, 1.72, 6.45, 1.88, 7, along='u', slat_w=0.012, depth=1.2)
    sh.streak(6.46, 1.80, 0.72, 0.09, lin('#25282b'), alpha=0.24)
    sh.groove([(8.3, 3.0), (12.0, 2.84)])
    sh.rivets([(8.35, 3.02), (11.95, 2.86)], pitch=0.06)
    strip(sh, 3.9, 2.0, 4.85, 2.06)
    # the ejection seat's warning triangle and the rescue arrow under the canopy
    warn = lin(sc['warn'])
    sh.stroke([(4.72, 2.9), (4.96, 2.9), (4.84, 2.7)], 0.018, warn, closed=True)
    if aircraft == 'f15j':
        sh.fill([(5.87, 2.74), (5.37, 2.74), (5.37, 2.69), (5.25, 2.79), (5.37, 2.89), (5.37, 2.84), (5.87, 2.84)], lin(YELLOW))
        sh.text('RESCUE', (5.56, 2.79), 0.055, lin(BLACK), direction=side, weight=0.18)
        sh.text(num['nose'], (3.28, 2.3), 0.3, lin(sc['mark']), direction=side, weight=0.17)
    else:
        sh.stroke([(5.25, 2.74), (5.87, 2.74), (5.87, 2.84), (5.25, 2.84)], 0.011, lin(sc['stencil']), closed=True)
        sh.text('RESCUE', (5.56, 2.79), 0.055, lin(sc['stencil']), direction=side, weight=0.18)
    return sh


def nac_sheet(side, sc, num, aircraft):
    """intake cowl, nacelle, shoulder and shelf of one side, seen from outside: (d, y)"""
    sh = Sheet(5.0, 18.2, 1.3, 2.9)
    # subtle per-panel tonal variation across nacelle frames
    for k, (d0, d1) in enumerate(((7.95, 9.0), (9.0, 10.2), (10.2, 11.4), (11.4, 12.6), (12.6, 13.8), (13.8, 14.95))):
        sh.panel_tone(d0, 1.80, d1, 2.25, (0.05 if k % 2 == 0 else -0.05) * (1 if side > 0 else -0.85))
        sh.panel_tone(d0, 2.25, d1, 2.76, (-0.04 if k % 2 == 0 else 0.045))
    # cowl: the line under its roof, the joint to the nacelle, the ramp's pivot, and splitter-plate bleed holes
    tip, top = S.IN_TIP, S.IN_TOP
    k = (top[1] - tip[1]) / (top[0] - tip[0])
    sh.groove([(tip[0] + 0.5, tip[1] + 0.5 * k - 0.11), (top[0], top[1] - 0.11)])
    sh.rivets([(tip[0] + 0.55, tip[1] + 0.55 * k - 0.085), (top[0] - 0.05, top[1] - 0.085)], pitch=0.055)
    sh.groove([(7.95, 1.42), (7.95, 2.78)], width=0.011)
    sh.rivets([(7.98, 1.46), (7.98, 2.74)], pitch=0.055)
    sh.groove([(7.0, 1.9), (7.0, 2.62)])
    # variable-ramp / boundary-layer splitter bleed perforation matrix on the intake cowl
    sh.holes(5.95, 2.02, 6.82, 2.40, 18, 9, radius=0.0055, depth=0.9, dark=0.45)
    sh.holes(7.12, 1.98, 7.72, 2.48, 12, 10, radius=0.0055, depth=0.9, dark=0.45)
    for d in (9.0, 10.2, 11.4, 12.6, 13.8, 14.95, 16.05):
        sh.groove([(d, 1.42), (d, 2.76)])
        sh.rivets([(d + 0.024, 1.46), (d + 0.024, 2.72)], pitch=0.06)
    sh.groove([(8.0, 2.25), (16.9, 2.25)])
    sh.rivets([(8.05, 2.275), (16.85, 2.275)], pitch=0.06)
    sh.groove([(8.0, 1.8), (16.9, 1.8)])
    sh.rivets([(8.05, 1.825), (16.85, 1.825)], pitch=0.06)
    # engine bay & accessory hatches with fasteners, panel tone shifts, and aft hydraulic/fuel drain trails
    for idx, (d0, d1, y0, y1, dt) in enumerate((
        (8.25, 8.85, 1.86, 2.19, 0.06), (9.15, 10.05, 1.5, 1.74, -0.055), (10.35, 11.25, 1.86, 2.19, -0.05),
        (12.75, 13.65, 1.5, 1.74, 0.06), (13.95, 14.8, 1.86, 2.19, -0.06),
    )):
        sh.hatch(d0, y0, d1, y1, r=0.035, rivets=0.055, tone=dt)
        sh.streak(d1 - 0.02, y0 + 0.03, 0.85 + 0.15 * (idx % 2), 0.055, lin('#26292c'), alpha=0.24)
    # ECS / JFS heat-exchanger louver grille on lower mid nacelle
    sh.louver_grid(11.55, 1.52, 12.42, 1.74, 10, along='u', slat_w=0.013, depth=1.3)
    sh.streak(12.44, 1.63, 1.1, 0.11, lin('#1f2224'), alpha=0.28)
    # M61A1 20mm Vulcan cannon muzzle port, titanium blast plate & cordite soot plume (RIGHT wing root only!)
    if side < 0:
        sh.hatch(8.18, 2.48, 8.85, 2.74, r=0.025, width=0.009, rivets=0.045, inset=0.018)
        sh.fill([(8.20, 2.50), (8.83, 2.50), (8.83, 2.72), (8.20, 2.72)], lin('#524f4b'), alpha=0.55)
        sh.disc((8.34, 2.61), 0.055, lin('#090a0c'), alpha=0.95)
        sh.groove([(8.28, 2.61), (8.42, 2.61)], width=0.06, depth=1.8)
        # multi-layered cordite soot plume trailing aft along airflow
        sh.streak(8.34, 2.61, 2.85, 0.24, lin('#161513'), alpha=0.52)
        sh.streak(8.36, 2.61, 1.75, 0.14, lin('#0c0b0a'), alpha=0.62)
        sh.streak(8.42, 2.58, 3.20, 0.30, lin('#2e2a25'), alpha=0.26)
    warn = lin(sc['warn'])
    # the intake's danger mark: a slanted bar and the word
    sh.stroke([(6.2, 2.32), (6.62, 2.44)], 0.032, warn)
    sh.text('DANGER', (6.45, 2.28), 0.06, warn, direction=side, weight=0.18)
    if aircraft == 'f15j':
        roundel(sh, (7.2, 2.24), 0.27)
    else:
        star_bar(sh, (9.6, 2.02), 0.14, lin(sc['mark']))
    return sh


def wing_lines(sh):
    for s in (1, -1):
        le = lambda u: 6.85 + u
        # subtle wing torsion-box panel tonal variation
        sh.panel_tone(min(s * 2.05, s * 2.95), 9.6, max(s * 2.05, s * 2.95), 13.85, 0.04 * s)
        sh.panel_tone(min(s * 2.95, s * 4.00), 10.6, max(s * 2.95, s * 4.00), 13.85, -0.045 * s)
        sh.panel_tone(min(s * 4.00, s * 5.05), 11.7, max(s * 4.00, s * 5.05), 14.20, 0.035 * s)
        # control-surface hinge grooves (flaps & ailerons)
        sh.groove([(s * 2.05, 13.85), (s * 4.0, 13.85)], width=0.014, depth=1.2)
        sh.groove([(s * 4.0, 13.85), (s * 4.0, 14.62)], width=0.014, depth=1.2)
        sh.groove([(s * 2.07, 13.85), (s * 2.07, 14.62)], width=0.014, depth=1.2)
        sh.groove([(s * 4.0, 14.2), (s * 5.9, 14.66)], width=0.014, depth=1.2)
        sh.groove([(s * 5.9, 14.66), (s * 5.9, 15.12)], width=0.014, depth=1.2)
        # main & rear wing spars + flush fastener rows
        sh.groove([(s * 2.05, le(2.05) + 0.62), (s * 6.25, le(6.25) + 0.62)])
        sh.rivets([(s * 2.08, le(2.08) + 0.65), (s * 6.20, le(6.20) + 0.65)], pitch=0.065)
        sh.groove([(s * 2.05, le(2.05) + 2.3), (s * 4.75, le(4.75) + 2.3)])
        sh.rivets([(s * 2.08, le(2.08) + 2.33), (s * 4.70, le(4.70) + 2.33)], pitch=0.065)
        for u, d1 in ((2.05, 13.85), (2.95, 13.85), (4.0, 13.85), (5.05, 14.45)):
            sh.groove([(s * u, le(u)), (s * u, d1)])
            sh.rivets([(s * (u + 0.025), le(u) + 0.12), (s * (u + 0.025), d1 - 0.06)], pitch=0.065)
        sh.groove([(s * 5.95, le(5.95)), (s * 5.95, 14.7)], width=0.0085)
        # wing fuel-cell / actuator access hatches + subtle aft hydraulic trails
        for u_h, d_h in ((2.48, 12.2), (3.48, 12.9), (4.52, 13.55)):
            sh.hatch(min(s * (u_h - 0.16), s * (u_h + 0.16)), d_h - 0.20,
                     max(s * (u_h - 0.16), s * (u_h + 0.16)), d_h + 0.20, r=0.03, rivets=0.055, tone=-0.04)
            sh.streak(s * u_h, d_h + 0.20, 0.72, 0.065, lin('#25292d'), alpha=0.22, dir_u=0.0, dir_v=1.0)
        # flap / aileron actuator hinge streaks
        for u_a, d_a in ((2.55, 13.86), (3.45, 13.86), (4.75, 14.38)):
            sh.streak(s * u_a, d_a, 0.55, 0.05, lin('#202326'), alpha=0.26, dir_u=0.0, dir_v=1.0)
        # tailplane: a line behind the leading edge, the pivot's plate with fasteners
        sh.groove([(s * 2.0, 16.45), (s * 2.72, 17.27)])
        sh.groove([(s * 2.76, 16.98), (s * 4.25, 18.6)])
        sh.rivets([(s * 2.80, 17.02), (s * 4.20, 18.55)], pitch=0.065)
        sh.groove([(s * 2.74, 16.92), (s * 2.9, 18.9)], width=0.0085)
        b = []
        for k in range(16):
            a = 2 * math.pi * k / 16
            b.append((s * 2.25 + 0.2 * math.cos(a), 17.55 + 0.2 * math.sin(a)))
        sh.groove(b, closed=True, width=0.0085)
        sh.rivets(b, pitch=0.055, closed=True)


def top_sheet(top, sc, num, aircraft):
    """seen from above (or from below): (x, d)"""
    sh = Sheet(-6.7, 6.7, -0.1, 19.6, ppm=240.0)
    # dielectric radome seam ring & top/bottom static-discharge lightning strips
    sh.groove([(-0.62, 2.60), (0.62, 2.60)], width=0.012, depth=1.2)
    sh.groove([(-0.60, 2.54), (0.60, 2.54)], width=0.006, depth=0.75)
    sh.rivets([(-0.56, 2.64), (0.56, 2.64)], pitch=0.05)
    for x_st in (-0.36, 0.0, 0.36):
        sh.stroke([(x_st * 0.28, 0.65), (x_st, 2.56)], 0.010, lin('#a4abb2'), alpha=0.68)
        sh.groove([(x_st * 0.28, 0.65), (x_st, 2.56)], width=0.005, depth=0.4)
    for d, w in ((3.05, 0.66), (3.56, 0.7), (4.56, 0.74), (5.6, 0.76), (6.6, 0.76), (7.52, 0.76)):
        sh.groove([(-w, d), (w, d)])
        sh.rivets([(-w + 0.04, d + 0.025), (w - 0.04, d + 0.025)], pitch=0.055)
    wing_lines(sh)
    if top:
        # dorsal deck panel-by-panel tonal patchwork
        for k, (d0, d1) in enumerate(((9.5, 10.6), (10.6, 11.7), (11.7, 12.8), (12.8, 13.9), (13.9, 14.95))):
            for s in (1, -1):
                sh.panel_tone(min(s * 0.6, s * 1.35), d0, max(s * 0.6, s * 1.35), d1, 0.045 if (k + (s > 0)) % 2 == 0 else -0.045)
                sh.panel_tone(min(s * 1.35, s * 2.02), d0, max(s * 1.35, s * 2.02), d1, -0.04 if (k + (s > 0)) % 2 == 0 else 0.04)
        # the speed brake on the spine (with panel tone shift, hinge bay & fasteners)
        sh.panel_tone(-0.46, 8.25, 0.46, 11.80, -0.05)
        sb_pts = [(-0.42, 8.25), (0.42, 8.25), (0.5, 11.0), (0.2, 11.85), (-0.2, 11.85), (-0.5, 11.0)]
        sh.groove(sb_pts, closed=True, width=0.014, depth=1.25)
        sh.rivets([(-0.38, 8.30), (0.38, 8.30), (0.45, 10.95), (0.18, 11.78), (-0.18, 11.78), (-0.45, 10.95)], pitch=0.065, closed=True)
        sh.streak(0.0, 11.86, 0.95, 0.14, lin('#25282c'), alpha=0.22, dir_u=0.0, dir_v=1.0)
        for d in (9.5, 10.6, 11.7, 12.8, 13.9, 14.95, 16.05):
            for s in (1, -1):
                sh.groove([(s * 0.6, d), (s * 2.02, d)])
                sh.rivets([(s * 0.65, d + 0.025), (s * 1.98, d + 0.025)], pitch=0.065)
        # aerial refueling receptacle slipway door on port wing root (x = +1.15, d = 7.75..8.65)
        sh.hatch(0.94, 7.78, 1.32, 8.64, r=0.03, width=0.011, rivets=0.05, inset=0.022, tone=-0.06)
        sh.stroke([(1.13, 7.86), (1.13, 8.54)], 0.018, lin(sc['stencil']), alpha=0.8)
        sh.stroke([(1.00, 8.05), (1.26, 8.05)], 0.014, lin(sc['stencil']), alpha=0.8)
        # M61A1 Vulcan gun-port upper blast trough & soot trail on RIGHT wing root (x = -1.95, d = 8.15..11.2)
        sh.fill([(-2.06, 8.18), (-1.84, 8.18), (-1.84, 8.62), (-2.06, 8.62)], lin('#4a4844'), alpha=0.50)
        sh.disc((-1.95, 8.32), 0.052, lin('#090a0c'), alpha=0.92)
        sh.streak(-1.95, 8.34, 2.75, 0.22, lin('#181715'), alpha=0.48, dir_u=0.0, dir_v=1.0)
        sh.streak(-1.95, 8.36, 1.55, 0.12, lin('#0c0b0a'), alpha=0.58, dir_u=0.0, dir_v=1.0)
        for s in (1, -1):
            sh.groove([(s * 1.35, 8.0), (s * 1.35, 16.9)])
            sh.rivets([(s * 1.375, 8.05), (s * 1.375, 16.85)], pitch=0.065)
            sh.hatch(min(s * 0.85, s * 1.25), 12.95, max(s * 0.85, s * 1.25), 13.75, r=0.04, rivets=0.055, tone=0.055)
            sh.streak(s * 1.05, 13.76, 0.90, 0.09, lin('#25282c'), alpha=0.22, dir_u=0.0, dir_v=1.0)
            # fine bleed-air louver grille on the cowl's roof
            sh.louver_grid(min(s * 0.86, s * 1.40), 6.42, max(s * 0.86, s * 1.40), 7.10, 8, along='v', slat_w=0.015, depth=1.45)
            sh.streak(s * 1.13, 7.12, 0.80, 0.16, lin('#282b2e'), alpha=0.20, dir_u=0.0, dir_v=1.0)
            for x, d in ((3.0, 14.3), (5.0, 14.75), (2.5, 18.75)):
                sh.text('NO STEP', (s * x, d), 0.06, lin(sc['stencil']), direction=1, weight=0.17, up=(0.0, -1.0))
            strip(sh, min(s * 5.5, s * 6.05), 13.96, max(s * 5.5, s * 6.05), 14.02)
    else:
        sh.groove([(0, 8.0), (0, 16.5)])
        sh.rivets([(0.025, 8.05), (0.025, 16.45)], pitch=0.065)
        sh.hatch(-0.28, 5.85, 0.28, 7.1, r=0.04, width=0.014, rivets=0.06, tone=-0.04)
        sh.groove([(0, 5.85), (0, 7.1)], width=0.014)
        sh.streak(0.0, 7.12, 1.35, 0.16, lin('#1f2225'), alpha=0.26, dir_u=0.0, dir_v=1.0)
        for s in (1, -1):
            sh.hatch(min(s * 0.78, s * 1.5), 10.8, max(s * 0.78, s * 1.5), 12.4, r=0.05, width=0.014, rivets=0.065, tone=0.04)
            sh.streak(s * 1.14, 12.42, 1.45, 0.18, lin('#1e2124'), alpha=0.28, dir_u=0.0, dir_v=1.0)
            sh.hatch(min(s * 0.3, s * 1.15), 12.75, max(s * 0.3, s * 1.15), 16.5, r=0.06, rivets=0.07, tone=-0.045)
            sh.groove([(s * 0.3, 14.6), (s * 1.15, 14.6)])
            sh.streak(s * 0.72, 14.62, 1.25, 0.14, lin('#1b1d20'), alpha=0.30, dir_u=0.0, dir_v=1.0)
        for d in (8.5, 9.6, 10.7, 12.55):
            sh.groove([(-1.9, d), (1.9, d)])
            sh.rivets([(-1.85, d + 0.025), (1.85, d + 0.025)], pitch=0.07)
        for s in (1, -1):
            strip(sh, min(s * 5.5, s * 6.05), 13.96, max(s * 5.5, s * 6.05), 14.02)
    if aircraft == 'f15j':
        for s in (1, -1):
            roundel(sh, (s * 4.35, 12.95), 0.42)
    else:
        star_bar(sh, ((4.4 if top else -4.4), 12.95), 0.3, lin(sc['mark']), up=(0.0, -1.0))
    return sh


def fin_sheet(side, sc, num, aircraft):
    """a fin's outer face, seen from the left (1) or the right (-1): (d, y); `marks` are for the outer faces only"""
    sh = Sheet(15.0, 18.7, 2.2, 5.8)
    le, te = S.fin_le, S.fin_te
    hinge = lambda y: 17.32 + (y - 2.62) * 0.2
    # subtle per-panel tonal variation on vertical tail skins
    sh.panel_tone(15.6, 2.5, 17.35, 3.2, 0.04)
    sh.panel_tone(16.0, 3.2, 17.55, 3.9, -0.045)
    sh.panel_tone(16.4, 3.9, 17.85, 5.27, 0.035)
    sh.groove([(hinge(2.62), 2.62), (hinge(4.62), 4.62)], width=0.014, depth=1.2)
    sh.groove([(hinge(4.62), 4.62), (te(4.62), 4.62)], width=0.014, depth=1.2)
    sh.groove([(hinge(2.62), 2.62), (te(2.62), 2.62)], width=0.014, depth=1.2)
    sh.groove([(le(2.5) + 0.3, 2.5), (le(5.3) + 0.3, 5.3)])
    sh.rivets([(le(2.55) + 0.325, 2.55), (le(5.25) + 0.325, 5.25)], pitch=0.06)
    sh.groove([(le(5.27), 5.27), (te(5.27), 5.27)])
    sh.rivets([(le(5.24) + 0.04, 5.245), (te(5.24) - 0.04, 5.245)], pitch=0.055)
    sh.groove([(le(3.9) + 0.3, 3.9), (hinge(3.9), 3.9)])
    sh.rivets([(le(3.9) + 0.34, 3.925), (hinge(3.9) - 0.04, 3.925)], pitch=0.06)
    sh.groove([(le(3.2) + 0.3, 3.2), (hinge(3.2), 3.2)])
    sh.rivets([(le(3.2) + 0.34, 3.225), (hinge(3.2) - 0.04, 3.225)], pitch=0.06)
    # rudder actuator access hatches + subtle hydraulic streak
    sh.hatch(16.95, 2.75, 17.26, 3.12, r=0.025, rivets=0.045, inset=0.018, tone=-0.05)
    sh.hatch(17.16, 3.45, 17.44, 3.78, r=0.025, rivets=0.045, inset=0.018, tone=0.05)
    sh.streak(17.28, 2.92, 0.72, 0.065, lin('#25282c'), alpha=0.22)
    sh.streak(17.46, 3.60, 0.68, 0.06, lin('#25282c'), alpha=0.20)
    # fin root bolt strip
    sh.rivets([(le(2.55) + 0.08, 2.55), (te(2.55) - 0.08, 2.55)], pitch=0.055)
    strip(sh, 17.0, 4.8, 17.55, 4.86)
    mark = lin(sc['mark'])
    if aircraft == 'f15j':
        badge(sh, (17.05, 4.25), 0.3)
        sh.text(num['serial'], (16.75, 3.0), 0.15, mark, direction=side, weight=0.16)
    else:
        # the game's band under the tip, the invented code and number
        y0, y1 = 5.03, 5.21
        sh.fill([(le(y0), y0), (te(y0), y0), (te(y1), y1), (le(y1), y1)], lin(BAND))
        sh.stroke([(le(y0), y0), (te(y0), y0)], 0.012, lin('#35c8d8'))
        sh.stroke([(le(y1), y1), (te(y1), y1)], 0.012, lin('#35c8d8'))
        sh.text('NOCTURNE', ((le(5.12) + te(5.12)) / 2, 5.12), 0.085, lin(WHITE), direction=side, weight=0.17)
        sh.text(num['code'], (17.0, 4.08), 0.6, mark, direction=side, weight=0.17)
        sh.text(num['serial'], (16.98, 3.12), 0.3, mark, direction=side, weight=0.17)
        sh.text('AF', (16.98 - side * 0.62, 3.2), 0.1, mark, direction=side, weight=0.17)
        sh.text(num['fy'], (16.98 - side * 0.62, 3.04), 0.1, mark, direction=side, weight=0.17)
    return sh


def panel_sheet():
    """the instrument panel's face: (x, y), 0 at the panel's middle and the tub's floor"""
    sh = Sheet(-0.4, 0.4, 0.0, 0.7, ppm=1000.0)
    grey, dark_bezel, glass = lin('#3b3f43'), lin('#1d2024'), lin('#0b0e10')
    hud_g = (0.08, 0.42, 0.16)
    for idx, (cx, cy, w, h) in enumerate(((0.0, 0.43, 0.13, 0.12), (-0.17, 0.4, 0.1, 0.1), (0.17, 0.4, 0.1, 0.1))):
        sh.fill([(cx - w / 2 - 0.010, cy - h / 2 - 0.010), (cx + w / 2 + 0.010, cy - h / 2 - 0.010),
                 (cx + w / 2 + 0.010, cy + h / 2 + 0.010), (cx - w / 2 - 0.010, cy + h / 2 + 0.010)], dark_bezel)
        sh.fill([(cx - w / 2, cy - h / 2), (cx + w / 2, cy - h / 2), (cx + w / 2, cy + h / 2), (cx - w / 2, cy + h / 2)],
                lin('#0d2616'), emit=(0.04, 0.18, 0.07))
        # OSB pushbuttons along top & bottom bezels
        for b in range(5):
            bx = cx - w * 0.40 + w * 0.20 * b
            for by in (cy - h / 2 - 0.0055, cy + h / 2 + 0.0055):
                sh.fill([(bx - 0.004, by - 0.0025), (bx + 0.004, by - 0.0025), (bx + 0.004, by + 0.0025), (bx - 0.004, by + 0.0025)], grey)
        # tactical MFD symbology (radar arc / attitude horizon / HSI ring)
        if idx == 0:
            sh.stroke([(cx - w * 0.35, cy), (cx + w * 0.35, cy)], 0.0025, lin('#36d86e'), emit=hud_g)
            sh.stroke([(cx, cy - h * 0.32), (cx, cy + h * 0.32)], 0.002, lin('#36d86e'), emit=hud_g)
            sh.disc((cx, cy), w * 0.28, lin('#36d86e'), inner=w * 0.25, emit=hud_g)
        else:
            sh.disc((cx, cy - h * 0.15), w * 0.32, lin('#36d86e'), inner=w * 0.29, emit=hud_g)
            sh.stroke([(cx - w * 0.28, cy + h * 0.15), (cx + w * 0.28, cy + h * 0.15)], 0.0025, lin('#36d86e'), emit=hud_g)
    for k in range(10):
        cx, cy = -0.27 + 0.06 * (k % 5) * 2.25, 0.27 - 0.075 * (k // 5)
        sh.disc((cx, cy), 0.031, grey)
        sh.disc((cx, cy), 0.026, glass)
        for tk in range(8):
            ta = tk * math.pi / 4
            sh.stroke([(cx + 0.019 * math.cos(ta), cy + 0.019 * math.sin(ta)),
                       (cx + 0.024 * math.cos(ta), cy + 0.024 * math.sin(ta))], 0.0018, lin('#a8aca6'))
        a = 0.7 + 1.9 * k
        sh.stroke([(cx, cy), (cx + 0.021 * math.cos(a), cy + 0.021 * math.sin(a))], 0.0028, lin('#e2e2da'))
    # master caution / annunciator warning strip along top
    for k in range(8):
        amber = (0.35, 0.22, 0.03) if k in (1, 5) else None
        col = lin('#c89228') if amber else lin('#8a8d86')
        sh.fill([(-0.3 + 0.08 * k, 0.5), (-0.26 + 0.08 * k, 0.5), (-0.26 + 0.08 * k, 0.522), (-0.3 + 0.08 * k, 0.522)], col, emit=amber)
    return sh


DENSITY = {'duct': 0.6, 'ductend': 0.5, 'tub': 0.6, 'nozzle_in': 0.6, 'glass': 0.04, 'beacon': 0.15, 'taxilight': 0.15, 'tyre': 0.7, 'strut': 0.75,
           'hub': 0.8, 'brake': 0.5, 'door': 0.8, 'steel': 0.6, 'chrome': 0.5, 'seat': 0.7, 'cushion': 0.7, 'suit': 0.8, 'harness': 0.6, 'glove': 0.6,
           'mask': 0.7, 'handle': 0.7, 'coaming': 0.6, 'lip': 0.8, 'frame': 0.8, 'panel': 1.2, 'hud': 0.7}

# zone → (colour, roughness, metalness) for what is not camouflage
PLAIN = {
    'lip': ('#5d666e', 0.5, 0.0), 'frame': ('#4a5158', 0.5, 0.0), 'duct': ('#d6d9d6', 0.45, 0.0), 'ductend': ('#1a1c1e', 0.6, 0.3),
    'tub': ('#3b3e41', 0.8, 0.0), 'coaming': ('#141618', 0.9, 0.0), 'panel': ('#1b1d20', 0.7, 0.0), 'seat': ('#2b2e30', 0.7, 0.0),
    'cushion': ('#4f5744', 0.9, 0.0), 'handle': ('#d8b21c', 0.6, 0.0), 'harness': ('#8c8d84', 0.85, 0.0), 'visor': ('#111315', 0.1, 0.4),
    'mask': ('#383b38', 0.7, 0.0), 'hud': ('#1c4230', 0.08, 0.35), 'steel': ('#9a9c9c', 0.35, 0.8), 'strut': ('#dfe1de', 0.4, 0.0),
    'chrome': ('#c8cacb', 0.15, 1.0), 'tyre': ('#1a1b1c', 0.88, 0.0), 'hub': ('#d9dbd8', 0.45, 0.0), 'brake': ('#46484a', 0.55, 0.6),
    'nozzle': ('#6a625a', 0.45, 0.8), 'nozzle_in': ('#9a958c', 0.6, 0.2), 'metal': ('#8a837a', 0.42, 0.75),
}
CAMO = ('fus', 'nac', 'deck', 'cowl', 'wing', 'stab', 'fin', 'door')
METAL_FROM = 14.95                 # aft of this the engine bays' skin is bare titanium


def paint(objs, mats, aircraft, variant, seats, cfg, size=4096, keep=(), workdir='.'):
    sc = SCHEMES[cfg['scheme']]
    num = NUMBERS[(aircraft, variant)]
    os.makedirs(workdir, exist_ok=True)
    ppm = JA.unwrap(objs, density=lambda ob, name: DENSITY.get(name, 1.0), angle=50.0)
    tris = JA.triangles(objs, skip=keep)
    R = JA.raster(tris, size, pad=max(6, size // 400))
    # high-ray sky-occlusion bake (768 grid at 4096 with 32 cosine-weighted hemisphere rays)
    ao_size = 768 if size >= 4096 else max(256, size // 4)
    Rl = JA.raster(tris, ao_size, pad=4)
    ao = JA.occlusion(JA.triangles(objs, skip=('glass',)), Rl, reach=1.6, rays=32, floor=None)
    ao = JA.blur(JA.resize(ao, size), max(1, round(size / 2048)))

    fill = R['fill']
    iy, ix = np.nonzero(fill)
    pos, nrm = R['pos'][iy, ix], R['nrm'][iy, ix]
    X, Y, D = pos[:, 0], pos[:, 1], S.ZN - pos[:, 2]
    NX, NY, NZ = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    zid = R['zone'][iy, ix]
    zones = R['zones']
    oid = R['obj'][iy, ix]
    del R, Rl, tris
    onames = [o.name for o in objs]
    n = len(X)

    def Z(*names):
        m = np.zeros(n, bool)
        for nm in names:
            if nm in zones:
                m |= zid == zones.index(nm)
        return m

    base = np.zeros((n, 3), np.float32)
    rough = np.full(n, 0.6, np.float32)
    metal = np.zeros(n, np.float32)
    height = np.zeros(n, np.float32)
    emit = np.zeros((n, 3), np.float32)
    for name, (c, r, m) in PLAIN.items():
        k = Z(name)
        base[k] = lin(c)
        rough[k] = r
        metal[k] = m
    for name, key in (('suit', 'suit'), ('helmet', 'helmet'), ('glove', 'glove')):
        k = Z(name)
        base[k] = lin(sc[key])
        rough[k] = 0.4 if name == 'helmet' else 0.9
    # subtle green HUD glow on the combiner pane
    k = Z('hud')
    emit[k] = (0.04, 0.16, 0.08)

    # ---- camouflage: soft fields in space, none on the undersides
    camo = Z(*CAMO)
    f = np.full(n, -1.0, np.float32)
    for (cx, cy, cd), (rx, ry, rd) in sc['blobs']:
        f = np.maximum(f, 1 - ((np.abs(X) - cx) / rx) ** 2 - ((Y - cy) / ry) ** 2 - ((D - cd) / rd) ** 2)
    f += 0.5 * (noise(X * 1.3, Y * 1.3, D * 1.3, 7) - 0.5) + 0.12 * (noise(X * 6, Y * 6, D * 6, 8) - 0.5)
    dark = sstep(-0.06, 0.06, f) * sstep(-0.45, -0.15, NY)
    light, darkc = lin(sc['light']), lin(sc['dark'])
    base[camo] = light + (darkc - light) * dark[camo, None]
    rough[camo] = 0.56
    k = Z('radome')
    base[k] = lin(sc['radome'])
    rough[k] = 0.48
    # gear doors: the inside is white
    k = Z('door')
    inner = k & (((np.abs(X) > 0.5) & (NX * np.sign(X) < 0.3)) | ((np.abs(X) <= 0.5) & (NZ < 0.3) & (np.abs(NX) < 0.8)))
    base[inner] = lin('#dfe1de')

    # ---- sheets: lines, rivets, panel tones and marks by projection
    line = np.zeros(n, np.float32)
    dot = np.zeros(n, np.float32)
    tone = np.zeros(n, np.float32)
    body_f = Z('fus', 'radome', 'frame')
    body_n = Z('nac', 'deck', 'cowl', 'lip', 'metal')
    body = body_f | body_n
    flat = np.abs(NY) >= np.abs(NX)
    lift = Z('wing', 'stab')
    fin = Z('fin')
    jobs = []
    for top in (True, False):
        m = ((body & flat) | lift) & ((NY >= 0) == top) & (np.abs(NZ) < 0.75)
        jobs.append((lambda t=top: top_sheet(t, sc, num, aircraft), m, 'x', 'top' if top else 'bot', None))
    # Mark both outside faces. The old offset from the fin centre
    # selected both faces on the left and neither on the right.
    outer = NX * X > 0
    for side in (1, -1):
        sm = (NX >= 0) == (side > 0)
        jobs.append((lambda s=side: fus_sheet(s, sc, num, aircraft), body_f & ~flat & sm & (np.abs(NZ) < 0.75), 'd', 'fus' + 'LR'[side < 0], None))
        jobs.append((lambda s=side: nac_sheet(s, sc, num, aircraft), body_n & ~flat & sm & (np.abs(NZ) < 0.75) & (np.abs(X) > 1.2), 'd', 'nac' + 'LR'[side < 0], None))
        jobs.append((lambda s=side: fin_sheet(s, sc, num, aircraft), fin & sm & (np.abs(NX) > 0.5), 'd', 'fin' + 'LR'[side < 0], outer))
    for make, m, kind, name, marks in jobs:
        if not m.any():
            continue
        sh = make()
        u, v = (X[m], D[m]) if kind == 'x' else (D[m], Y[m])
        ln, dt, tn, rgb, a, em = sh.sample(u, v)
        if marks is not None:
            a = a * marks[m]
            rgb = rgb * marks[m][:, None]
            if em is not None:
                em = em * marks[m][:, None]
        line[m] = np.maximum(line[m], ln)
        dot[m] = np.maximum(dot[m], dt)
        tone[m] = np.where(np.abs(tn) > np.abs(tone[m]), tn, tone[m])
        base[m] = base[m] * (1 - a[:, None]) + rgb
        if em is not None:
            emit[m] = np.maximum(emit[m], em)
        dbg = np.zeros((sh.h, sh.w, 3), np.float32) + 0.35
        dbg = dbg * (1 - sh.a[..., None]) + sh.rgb
        dbg *= (1 - 0.8 * sh.line[..., None])
        JA.save(dbg, os.path.join(workdir, f'sheet_{name}.png'), True)
        del sh

    del jobs, f, dark, body_f, body_n, body, flat, lift, fin, outer

    # ---- bare titanium aft: engine bays' skin with panel seams, brushed grain and heat-bluing temper sheen
    bare = Z('metal') | (Z('nac', 'deck') & (D > METAL_FROM))
    th = np.arctan2(Y - S.ENG_Y, np.abs(X) - S.ENG_X)
    # titanium sheet seams & rivets around the engine bay circumference
    ti_d = np.abs(((D - METAL_FROM) / 0.48) % 1.0 - 0.5) * 2
    ti_t = np.abs((th / 0.48) % 1.0 - 0.5) * 2
    ti_seam = np.maximum(sstep(0.955, 0.99, ti_d), sstep(0.955, 0.99, ti_t)) * bare
    line = np.maximum(line, ti_seam * 0.85)
    cell = _hash(np.floor(D / 0.48).astype(np.int64), np.floor(th / 0.48).astype(np.int64), (X > 0).astype(np.int64), 5)
    grain = noise(X * 26, Y * 26, D * 0.9, 21)
    heat_n = noise(X * 3.5, Y * 3.5, D * 2.2, 23)
    # progression toward afterburner bay: raw titanium → gold-straw → bronze-violet → temper-blue → dark soot
    ht = np.clip((D - 15.05) / 2.25 + 0.14 * (heat_n - 0.5) + 0.08 * (cell - 0.5), 0.0, 1.0)
    ti_raw = np.stack([0.62 + 0.08 * cell, 0.60 + 0.07 * cell, 0.58 + 0.05 * (1 - cell)], 1).astype(np.float32)
    ti_lin = (ti_raw ** 2.2) * (0.86 + 0.24 * grain[:, None]) * 1.12
    straw = lin('#947644')[None, :]
    violet = lin('#5a4868')[None, :]
    blue = lin('#394d72')[None, :]
    soot_c = lin('#211e1b')[None, :]
    w_st = np.exp(-((ht - 0.38) / 0.18) ** 2)[:, None]
    w_vi = np.exp(-((ht - 0.62) / 0.14) ** 2)[:, None]
    w_bl = np.exp(-((ht - 0.78) / 0.13) ** 2)[:, None]
    w_so = sstep(0.80, 1.0, ht)[:, None]
    ti_col = ti_lin + (straw - ti_lin) * (0.48 * w_st)
    ti_col = ti_col + (violet - ti_col) * (0.42 * w_vi)
    ti_col = ti_col + (blue - ti_col) * (0.46 * w_bl)
    ti_col = ti_col + (soot_c - ti_col) * (0.52 * w_so)
    base[bare] = ti_col[bare]
    rough[bare] = 0.28 + 0.18 * grain[bare] + 0.18 * w_so[bare, 0] + 0.06 * (cell[bare] - 0.5)
    metal[bare] = 0.86 - 0.25 * w_so[bare, 0]

    del ti_col, ti_lin, ti_raw, cell, grain, heat_n, ht, w_st, w_vi, w_bl, w_so, ti_d, ti_t, ti_seam

    # One aft formation strip per side on the shelf behind the wing.
    # Projecting it through the nacelle sheet also lit both sides of each pylon.
    k = Z('deck') & (np.abs(X) > 1.90) & (D > METAL_FROM)
    sh = Sheet(14.9, 16.0, 2.0, 2.3)
    strip(sh, 15.0, 2.12, 15.9, 2.18)
    ln, _, _, rgb, a, em = sh.sample(D[k], Y[k])
    line[k] = np.maximum(line[k] * (1 - a), ln)
    base[k] = base[k] * (1 - a[:, None]) + rgb
    rough[k] += (0.56 - rough[k]) * a
    metal[k] *= 1 - a
    emit[k] = em

    # ---- weathering of the paint: panel-by-panel tonal shifts, airflow streaks, leading-edge wear, grime in lines
    painted = (camo | Z('radome')) & ~bare
    # subtle leading-edge paint erosion / chipping on wings, stabilators, fins, and intake lips
    ax = np.abs(X)
    le_w = Z('wing') & (ax > 2.0) & (np.abs(D - (6.85 + ax)) < 0.09)
    le_s = Z('stab') & (ax > 2.0) & (np.abs(D - (16.07 + (ax - 1.98) * 1.11)) < 0.08)
    le_f = Z('fin') & (Y > S.FIN_BASE) & (np.abs(D - (15.25 + (Y - 2.48) * (17.45 - 15.25) / 3.0)) < 0.08)
    le_lip = Z('lip') & (D < 5.75)
    le_mask = (le_w | le_s | le_f | le_lip) & (NZ > 0.15)
    chip = sstep(0.46, 0.78, noise(X * 28, Y * 28, D * 28, 31) * 0.7 + noise(X * 7, Y * 7, D * 7, 32) * 0.3)
    wear = le_mask * chip * 0.55
    bare_al = lin('#aeb4b8')[None, :]
    base[painted] *= (1.0 + tone[painted, None])
    rough[painted] += -0.35 * tone[painted]
    base = base + (bare_al - base) * wear[:, None]
    rough = rough + (0.38 - rough) * wear
    metal = np.maximum(metal, 0.45 * wear)

    w = 1 - 0.075 * (noise(X * 2.2, Y * 2.2, D * 2.2, 11) - 0.5) - 0.11 * (noise(X * 18, Y * 18, D * 1.1, 12) - 0.5)
    w -= 0.055 * sstep(0.2, -0.6, NY) * noise(X * 5, Y * 5, D * 0.6, 13)
    base[painted] *= w[painted, None]
    rough[painted] += 0.075 * (noise(X * 10, Y * 10, D * 10, 14)[painted] - 0.5)
    grime_r = max(2, min(4, round(size / 1024)))
    grime = JA.blur(_scatter(np.clip(line, 0, 1), iy, ix, size), grime_r)[iy, ix]
    base *= (1 - 0.19 * np.clip(grime * 2.8, 0, 1) * (painted | bare))[:, None]
    base *= (1 - 0.56 * np.clip(line, 0, 1))[:, None]
    base *= (1 - 0.32 * np.clip(dot, 0, 1))[:, None]
    rough += 0.16 * np.clip(line, 0, 1) + 0.08 * np.clip(dot, 0, 1)
    # oil-canning micro-undulation between fuselage frames and wing ribs + panel/rivet height relief
    oilcan = 0.00025 * (noise(X * 3.8, Y * 3.8, D * 2.6, 37) - 0.5) * (painted | bare)
    height += oilcan - 0.0032 * line - 0.0012 * dot

    # ---- nozzles: 15 divergent petals, actuator shadows, titanium temper-colour sheen, ceramic inner tiles
    k = Z('nozzle')
    seam = np.abs(((th / (2 * math.pi) * 15) % 1.0) - 0.5) * 2          # 1 on a petal seam
    sub_seam = np.abs(((th / (2 * math.pi) * 30) % 1.0) - 0.5) * 2      # secondary seal strip edge
    t = np.clip((D - S.NOZ_D0) / (S.NOZ_D1 - S.NOZ_D0), 0, 1)
    nz_n = noise(th * 8, D * 12, X * 0 + 3, 41)
    c = lin('#6d655c')[None, :] * (1 - 0.25 * t[:, None]) * (0.86 + 0.28 * nz_n[:, None])
    # gold-straw → violet-blue heat temper band across the divergent flaps
    nt_st = np.exp(-((t - 0.34) / 0.16) ** 2)[:, None]
    nt_bl = np.exp(-((t - 0.64) / 0.15) ** 2)[:, None]
    nt_so = sstep(0.76, 1.0, t)[:, None]
    c = c + (lin('#8f7040')[None, :] - c) * (0.45 * nt_st)
    c = c + (lin('#3b496b')[None, :] - c) * (0.48 * nt_bl)
    c = c + (lin('#1d1a18')[None, :] - c) * (0.60 * nt_so)
    p_groove = sstep(0.86, 0.97, seam)
    p_sub = sstep(0.92, 0.985, sub_seam) * 0.45
    c = c * (1 - 0.62 * p_groove[:, None]) * (1 - 0.25 * p_sub[:, None]) * (1 - 0.35 * sstep(0.035, 0.0, np.abs(t - 0.45))[:, None])
    base[k] = c[k]
    rough[k] = 0.34 + 0.16 * nz_n[k] + 0.24 * nt_so[k, 0]
    metal[k] = 0.86 - 0.30 * nt_so[k, 0]
    height[k] -= 0.0045 * p_groove[k] + 0.0015 * p_sub[k]
    k = Z('nozzle_in')
    soot = noise(th * 12, D * 1.8, X * 0 + 9, 42)
    tile = sstep(0.88, 0.97, np.abs(((D * 14) % 1.0) - 0.5) * 2)
    c = lin('#a39e94')[None, :] * (0.50 + 0.55 * soot[:, None]) * (0.24 + 0.76 * sstep(S.NOZ_D0 - 0.3, S.NOZ_D1, D))[:, None]
    c = c * (1 - 0.52 * sstep(0.90, 0.98, seam)[:, None]) * (1 - 0.28 * tile[:, None])
    base[k] = c[k]
    height[k] -= 0.0025 * sstep(0.90, 0.98, seam)[k] + 0.0012 * tile[k]

    # The flame holder now shows against the recessed back of the liner.
    base[k & (D < S.NOZ_D0 - 0.48)] *= 0.12
    base[k & (D > S.NOZ_D0 - 0.46) & (D < S.NOZ_D0 - 0.38)] *= 2.1

    del c, nz_n, seam, sub_seam, t, nt_st, nt_bl, nt_so, p_groove, p_sub, soot, tile

    # ---- intake: the white duct greying towards the engine's face (a ring of blades)
    k = Z('duct')
    base[k] *= (0.45 + 0.55 * sstep(9.0, 6.8, D))[k, None]
    k = Z('ductend')
    cx, cy = (S.IN_XO + S.IN_XI) / 2, 1.865
    rr = np.hypot(np.abs(X) - cx, Y - cy)
    ang = np.arctan2(Y - cy, np.abs(X) - cx)
    blades = 0.5 + 0.5 * np.sin(ang * 26 + rr * 9)
    c = (0.03 + 0.09 * blades) * (rr > 0.1) + 0.12 * (rr <= 0.1)
    base[k] = np.repeat(c[:, None], 3, 1)[k]
    metal[k] = 0.6

    # ---- wheels: tread grooves, sidewall ribs, brake dust, the wheel's holes
    for names, (yc, zc, r, hole) in ((('spin_l_m', 'spin_r_m'), (S.R_MAIN, -S.WB / 2, S.R_MAIN, 0.036)), (('steer_nose_m',), (S.R_NOSE, S.WB / 2, S.R_NOSE, 0.02))):
        ob = np.zeros(n, bool)
        for nm in names:
            ob |= oid == onames.index(nm)
        rr = np.hypot(Y - yc, pos[:, 2] - zc)
        ang = np.arctan2(Y - yc, pos[:, 2] - zc)
        k = ob & Z('tyre')
        xw = np.abs(np.abs(X) - (S.TRACK / 2 if len(names) == 2 else 0.0))
        groove = (rr > r - 0.03) * (sstep(0.006, 0.002, np.abs(xw - 0.035)) + sstep(0.006, 0.002, np.abs(xw - 0.075)) + (sstep(0.006, 0.002, xw) if len(names) == 1 else 0))
        side_rib = (rr < r - 0.04) & (rr > r - 0.14)
        rib_h = side_rib * (0.5 + 0.5 * np.sin(rr * 110)) * 0.0008
        base[k] *= (1 - 0.52 * groove[k, None]) * (0.88 + 0.22 * noise(ang[k] * 24, rr[k] * 48, X[k] * 36, 51)[:, None])
        height[k] += rib_h[k] - 0.0035 * groove[k]
        base[k & (rr < r - 0.03) & (rr > r - 0.05)] *= 1.25
        k = ob & Z('hub')
        r_rim = 0.235 if len(names) == 2 else 0.14
        hr = 0.6 * r_rim
        a8 = (ang / (2 * math.pi) * 8) % 1.0 - 0.5
        hd = np.hypot(rr - hr, a8 * 2 * math.pi / 8 * hr)
        holes = sstep(hole + 0.004, hole - 0.004, hd)
        dust = sstep(r_rim * 0.45, r_rim * 0.95, rr) * 0.22
        base[k] *= (1 - 0.85 * holes[k, None]) * (1 - dust[k, None])
        base[k & (rr < 0.05)] = lin('#8a8d8e')
        metal[k & (rr < 0.05)] = 0.8
    k = Z('strut', 'door') & ~camo
    base[k] *= (0.92 + 0.12 * noise(X[k] * 32, Y[k] * 32, D[k] * 32, 52)[:, None])

    # ---- cockpit: the panel's face, the handles' stripes, the helmet
    k = Z('panel') & (NZ < -0.7) & (np.abs(D - (S.tub_range(seats)[0] + 0.09)) < 0.02)
    if k.any():
        sh = panel_sheet()
        ln, dt_p, tn_p, rgb, a, em = sh.sample(X[k], Y[k] - S.TUB_FLOOR)
        base[k] = base[k] * (1 - a[:, None]) + rgb
        if em is not None:
            emit[k] = np.maximum(emit[k], em)
    k = Z('handle')
    stripe = ((pos[:, 2] * 38 + Y * 38) % 1.0) < 0.5
    base[k & stripe] = lin(BLACK)
    k = Z('helmet')
    if aircraft == 'f15j':
        base[k & (np.abs(X) < 0.022) & (NY > 0.1)] = lin('#1c2550')
    k = Z('cushion', 'suit')
    base[k] *= (0.85 + 0.3 * noise(X[k] * 60, Y[k] * 60, D[k] * 60, 61)[:, None])

    # ---- lamps: position lights on the wing tips, the tail light, in their lenses
    tipl = Z('wing') & (np.abs(X) > 6.4) & (D < 13.66)
    for sgn, col, e in ((1, '#c8242c', (1.0, 0.08, 0.05)), (-1, '#1fae5c', (0.05, 1.0, 0.3))):
        k = tipl & (np.sign(X) == sgn)
        base[k] = lin(col)
        emit[k] = e
        rough[k] = 0.2
    k = Z('fin') & (D > 18.36) & (Y > 5.4) & (X > 0)
    base[k] = lin('#e6e6e0')
    emit[k] = (0.9, 0.9, 0.85)
    rough[k] = 0.2

    # ---- into the atlas
    aof = ao[iy, ix]
    base *= (0.72 + 0.28 * aof)[:, None]

    def full(a, fillv):
        out = np.full((size, size) + a.shape[1:], fillv, np.float32)
        out[iy, ix] = a
        return out

    def smaller(a, fillv, edge):
        # Average complete blocks first, still in linear space. The 4096
        # bake goes through 2048 for the ORM and directly to 1024 for the
        # thin formation lights. Keep colour and normal detail at full size.
        img = full(a, fillv)
        block = size // edge
        if block > 1 and size % block == 0:
            n = size // block
            img = img.reshape(n, block, n, block, 3).mean(axis=(1, 3))
        return JA.resize(img, min(edge, size))

    files = {}
    files['base'] = JA.save(full(np.clip(base, 0, 1), 0.3), os.path.join(workdir, 'base.png'), True)
    orm = np.stack([aof, np.clip(rough, 0.05, 1), np.clip(metal, 0, 1)], 1)
    files['orm'] = JA.save(smaller(orm, 1.0, 1536), os.path.join(workdir, 'orm.png'), False)
    hmap = full(height, 0.0)
    nmap = JA.normal_from_height(JA.blur(hmap, 1), 1.0 / (ppm * size), strength=2.6)
    nmap[~fill] = (0.5, 0.5, 1.0)
    files['normal'] = JA.save(nmap, os.path.join(workdir, 'normal.png'), False)
    files['emit'] = JA.save(smaller(emit, 0.0, 1024), os.path.join(workdir, 'emit.png'), True)
    mat = JA.material('airframe', files, emission=1.0)
    JA.apply(objs, mat, keep=keep)
    print(f'PAINT {aircraft}{"-" + variant if variant else ""}: {n} texels, {ppm * size:.0f} px/m')
    return mat


def _scatter(values, iy, ix, size):
    out = np.zeros((size, size), np.float32)
    out[iy, ix] = values
    return out
