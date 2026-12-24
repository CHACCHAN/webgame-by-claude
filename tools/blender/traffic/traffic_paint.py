"""
The painter of the town's own vehicles: python3 traffic_paint.py <vehicle> <work dir>
Lays a vehicle's texture (`<vehicle>.py`, `paint(art)`) from the pictures its script rendered in Blender and from what is
drawn here, all in the metres of the vehicle's charts (`traffic_shape.py`), and writes <work dir>/texture.png.

The texture: the colours of everything that is not painted sheet metal, and in its alpha
  - on paint: how much of the place is paint (the rest of it is black: the game adds the vehicle's colour times this);
  - on glass and on what is matt: 1 - how much of it glows (a lit window, a display);
  - on lamps: how bright it burns there.
Everything is drawn three times as fine and shrunk at the end.
"""
import importlib
import os
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from traffic_shape import *  # noqa: E402,F403
from traffic_shape import dense  # noqa: E402

SS, PAD = 3, 3
FONTS = '/usr/share/fonts/opentype/noto/NotoSansCJK-{}.ttc'


def lin(c):
    """'#rrggbb' or a grey (0 … 1, as light) → three numbers as light"""
    if isinstance(c, str):
        v = np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    return np.broadcast_to(np.asarray(c, float), (3,)).copy()


def to_srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def load(path):
    """a picture as light, (h, w, 4), its colours not multiplied by its alpha"""
    q = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if q is None:
        raise SystemExit(f'no {path}')
    q = q.astype(np.float32) / (65535 if q.dtype == np.uint16 else 255)
    if q.shape[2] == 3:
        q = np.dstack([q, np.ones(q.shape[:2], np.float32)])
    q = q[..., [2, 1, 0, 3]]
    q[..., :3] = np.where(q[..., :3] <= 0.04045, q[..., :3] / 12.92, ((q[..., :3] + 0.055) / 1.055) ** 2.4)
    return q


class Art:
    def __init__(self, design, work):
        self.d, self.work = design, work
        w, h = design.size
        self.rgb, self.a = np.zeros((h * SS, w * SS, 3), np.float32), np.ones((h * SS, w * SS), np.float32)
        self._place = {}

    def pen(self, sheet):
        return Pen(self, self.d.sheets[sheet])

    def picture(self, name):
        return load(os.path.join(self.work, name + '.png'))

    def charts(self):
        """[(pen, chart, which of `Design.corner`'s two polygons, the sides it is drawn for)]: for what runs round a corner of the body"""
        return [(self.pen(n), n, int(n != 'over'), (1, -1) if n == 'over' else (1,)) for n in ('over', 'side', 'left', 'right') if n in self.d.sheets]

    def body(self, chart, a, b):
        """where places of a chart lie on the vehicle (from a grid: 1 cm along, 2 cm across)"""
        if chart not in self._place:
            B = self.d.body
            if chart == 'over':
                u, v = np.arange(0, 1.45, 0.02), np.arange(0, B.length + 0.01, 0.01)
                g = B.over(*np.meshgrid(u, np.minimum(v, B.length), indexing='ij'))
            else:
                ends = B.seam(np.linspace(0, B.length, 400))
                u, v = np.arange(ends[:, 2].min() - 0.05, ends[:, 2].max() + 0.05, 0.02), np.arange(0.0, ends[:, 1].max() + 0.05, 0.02)
                g = B.side(*np.meshgrid(u, v, indexing='ij'))
            self._place[chart] = u, v, g.astype(np.float32)
        u, v, g = self._place[chart]
        a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
        k = np.abs(a) if chart == 'over' else a
        x, y = ((b - v[0]) / (v[1] - v[0])).astype(np.float32), ((k - u[0]) / (u[1] - u[0])).astype(np.float32)
        q = cv2.remap(g, x, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        if chart == 'over':
            q[..., 0] *= np.where(a < 0, -1, 1)
        return q

    def facing(self, chart):
        """for `Pen.picture`: a chart's places as they are seen from the front or the back (x, y), from the side (z, y)"""
        def to(a, b):
            q = self.body(chart, a, b)
            return (q[..., 0], q[..., 1]) if chart == 'over' else (q[..., 2], q[..., 1])
        return to

    def round_corner(self, chart, end):
        """… and in a picture that runs round a corner of the body: m along from the edge (Design.corner), and the height"""
        B = self.d.body
        lo, hi = (0.0, B.s_top) if end == 'front' else (B.s_top, B.length)
        q = B.seam(np.linspace(lo, hi, 300))
        q = q[np.argsort(q[:, 1])]

        def to(a, b):
            p = self.body(chart, a, b)
            if chart == 'over':
                return np.abs(p[..., 0]) - np.interp(p[..., 1], q[:, 1], q[:, 0]), p[..., 1]
            return (np.interp(p[..., 1], q[:, 1], q[:, 2]) - p[..., 2]) * (1 if end == 'front' else -1), p[..., 1]
        return to

    def ground(self, k, high, **patches):
        """
        What lies low is a little darker (the road throws less light back than the sky gives): by the height, on every chart
        alike. patches: the sheets of what is stuck on the side once more, with the height of their b = 0.
        """
        for name, s in self.d.sheets.items():
            kind = 'over' if name == 'over' else 'side' if name in ('side', 'left', 'right') else None
            if kind is None and name.rstrip('0123456789') not in patches:
                continue
            rows, cols = [slice(round(o) * SS, round(o + n) * SS) for o, n in ((s.y, s.h), (s.x, s.w))]
            x, y = np.meshgrid((np.arange(cols.start, cols.stop) + 0.5) / SS, (np.arange(rows.start, rows.stop) + 0.5) / SS)
            a, b = s.at(x, y)
            up = np.clip((self.body(kind, a, b)[..., 1] if kind else b + patches[name.rstrip('0123456789')]) / high, 0, 1)
            m = 1 - k * (1 - up * up * (3 - 2 * up))
            self.rgb[rows, cols] *= m[..., None].astype(np.float32)
            self.a[rows, cols] *= m.astype(np.float32)

    def save(self):
        d = self.d
        w, h = d.size
        rgb, a = cv2.resize(self.rgb, (w, h), interpolation=cv2.INTER_AREA), cv2.resize(self.a, (w, h), interpolation=cv2.INTER_AREA)
        # what lies beside the sheets takes the colour of the nearest one (for the smaller sizes of the texture)
        free = np.ones((h, w), np.uint8)
        for s in d.sheets.values():
            free[max(0, round(s.y) - 1):round(s.y + s.h) + 1, max(0, round(s.x) - 1):round(s.x + s.w) + 1] = 0
        if free.any():
            _, label = cv2.distanceTransformWithLabels(free, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
            ys, xs = np.where(free == 0)
            to = np.zeros(label.max() + 1, int)
            to[label[ys, xs]] = np.arange(len(ys))
            k = to[label]
            rgb, a = rgb[ys[k], xs[k]], a[ys[k], xs[k]]
        out = np.dstack([to_srgb(rgb), np.clip(a, 0, 1)])
        cv2.imwrite(os.path.join(self.work, 'texture.png'), np.round(out[..., [2, 1, 0, 3]] * 255).astype(np.uint8))


class Pen:
    """draws in one sheet, in its metres"""

    def __init__(self, art, sheet):
        self.art, self.s = art, sheet
        self.fine = SS * sheet.w / abs(sheet.a[-1, 0] - sheet.a[0, 0]), SS * sheet.h / abs(sheet.b[-1, 0] - sheet.b[0, 0])

    # ---- masks: a part of the texture (rows, columns) and how much of each texel is meant
    def _px(self, pts):
        p = np.asarray(pts, float)
        x, y = self.s.px(p[:, 0], p[:, 1])
        return np.stack([x * SS, y * SS], 1)

    def _room(self, q, more):
        s, H, W = self.s, *self.art.a.shape
        x0, y0 = max(0, (round(s.x) - PAD) * SS, int(q[:, 0].min() - more)), max(0, (round(s.y) - PAD) * SS, int(q[:, 1].min() - more))
        x1, y1 = min(W, (round(s.x + s.w) + PAD) * SS, int(q[:, 0].max() + more) + 2), min(H, (round(s.y + s.h) + PAD) * SS, int(q[:, 1].max() + more) + 2)
        return (slice(y0, y1), slice(x0, x1)) if x1 > x0 and y1 > y0 else None

    def _soft(self, m, soft):
        if soft > 0:
            sx, sy = max(0.01, soft * self.fine[0]), max(0.01, soft * self.fine[1])
            m = cv2.GaussianBlur(m, (0, 0), sigmaX=sx, sigmaY=sy)
        return m

    def mask(self, polys, soft=0.0):
        qs = [self._px(p) for p in polys]
        room = self._room(np.concatenate(qs), 3 * soft * max(self.fine) + 3)
        if room is None:
            return None
        m = np.zeros((room[0].stop - room[0].start, room[1].stop - room[1].start), np.uint8)
        for q in qs:
            one = np.zeros_like(m)
            cv2.fillPoly(one, [np.round((q - [room[1].start, room[0].start]) * 16 - 8).astype(np.int32)], 255, cv2.LINE_AA, 4)
            m = np.maximum(m, one)
        return room, self._soft(m.astype(np.float32) / 255, soft)

    def ribbon(self, pts, width, closed=False):
        """a line as polygons: a piece for every stretch and a dot at every bend"""
        p, out = np.asarray(pts, float), []
        if closed:
            p = np.concatenate([p, p[:1]])
        for a, b in zip(p[:-1], p[1:]):
            d = b - a
            l = np.hypot(*d)
            if l < 1e-6:
                continue
            n = np.array([-d[1], d[0]]) / l * width / 2
            out.append(np.array([a + n, b + n, b - n, a - n]))
        t = np.linspace(0, 2 * np.pi, 13)[:-1]
        for q in (p if closed else p[1:-1]):
            out.append(q + np.stack([np.cos(t), np.sin(t)], 1) * width / 2)
        return out

    # ---- laying on
    def lay(self, got, colour, a, k=1.0):
        if got is None:
            return self
        (rows, cols), m = got
        m = m * k
        rgb, al = self.art.rgb[rows, cols], self.art.a[rows, cols]
        rgb *= (1 - m)[..., None]
        rgb += m[..., None] * (colour if np.ndim(colour) == 3 else np.asarray(lin(colour), np.float32))
        al *= 1 - m
        al += m * a
        return self

    def fill(self, poly, colour, a=0.0, soft=0.0, k=1.0):
        return self.lay(self.mask([poly], soft), colour, a, k)

    def line(self, pts, width, colour, a=0.0, k=1.0, soft=0.0, closed=False):
        return self.lay(self.mask(self.ribbon(pts, width, closed), soft), colour, a, k)

    def paint(self, poly=None, k=1.0):
        """back to paint (k < 1: darker paint)"""
        s = self.s
        if poly is None:
            poly = np.stack(s.at(np.array([s.x, s.x + s.w, s.x + s.w, s.x]), np.array([s.y, s.y, s.y + s.h, s.y + s.h])), 1)
        return self.fill(poly, 0.0, k)

    def burn(self, poly, a, soft=0.0, k=1.0):
        """only the alpha: how much of a lens burns there, or what glows"""
        got = self.mask([poly], soft)
        if got is not None:
            (rows, cols), m = got
            al = self.art.a[rows, cols]
            al *= 1 - m * k
            al += m * k * a
        return self

    def shade(self, got, k):
        """darker, whatever is there"""
        if got is not None:
            (rows, cols), m = got
            self.art.rgb[rows, cols] *= (1 - m * k)[..., None]
            self.art.a[rows, cols] *= 1 - m * k
        return self

    def shadow(self, poly, k, soft):
        return self.shade(self.mask([poly], soft), k)

    def gap(self, pts, width=0.0042, closed=False, k=0.92):
        """the joint between two panels: a dark line, and the paint beside it a little darker"""
        self.shade(self.mask(self.ribbon(pts, width * 4, closed), 0.006), 0.16)
        return self.line(pts, width, 0.004, 0.0, k, 0.0006, closed)

    def picture(self, q, box, poly=None, to=None, gain=1.0, a=None, soft=0.0, k=1.0):
        """
        A picture (as light, `load`): box = (a at its left edge, b at its lower edge, a at its right, b at its upper one),
        in the sheet's metres or, with to(a, b), in those of the plane it shows. a: what the alpha gets there (a number, or
        'light' = as bright as the picture is).
        """
        a0, b0, a1, b1 = box
        if poly is None:
            if to:
                raise ValueError('where?')
            poly = np.array([(a0, b0), (a1, b0), (a1, b1), (a0, b1)])
        got = self.mask([poly], soft)
        if got is None:
            return self
        (rows, cols), m = got
        x, y = np.meshgrid((np.arange(cols.start, cols.stop) + 0.5) / SS, (np.arange(rows.start, rows.stop) + 0.5) / SS)
        u, v = self.s.at(x, y)
        if to:
            u, v = to(u, v)
        h, w = q.shape[:2]
        # (shrunk first where the texture is coarser than the picture)
        fine = min(self.fine)
        f = fine / min(w / abs(a1 - a0), h / abs(b1 - b0))
        if f < 0.7:
            pre = q.copy()
            pre[..., :3] *= pre[..., 3:]
            pre = cv2.resize(pre, (max(4, round(w * f)), max(4, round(h * f))), interpolation=cv2.INTER_AREA)
        else:
            pre = q * np.dstack([q[..., 3:]] * 3 + [np.ones_like(q[..., 3:])])
        h, w = pre.shape[:2]
        px, py = ((u - a0) / (a1 - a0) * w - 0.5).astype(np.float32), ((b1 - v) / (b1 - b0) * h - 0.5).astype(np.float32)
        got = cv2.remap(pre, px, py, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        cover = got[..., 3] * m * k
        rgb, al = self.art.rgb[rows, cols], self.art.a[rows, cols]
        rgb *= (1 - cover)[..., None]
        rgb += got[..., :3] * gain * (m * k)[..., None]
        if a is not None:
            v = got[..., :3].max(-1) * gain if isinstance(a, str) else a
            al *= 1 - cover
            al += cover * v
        return self

    # ---- lettering
    def text(self, s, at, high, colour, font='Bold', a=0.0, anchor='mm', wide=1.0, turn=0.0, k=1.0, soft=0.0, gap=0.0, flip=False, a1=None):
        """
        `high` = m a full-width letter is high; at = the middle (anchor as PIL's); wide: its width against its height;
        flip: written the other way round (on a sheet that runs from right to left)
        """
        px = 96
        f = ImageFont.truetype(FONTS.format(font), px)
        sizes = [f.getlength(c) for c in s]
        w = sum(sizes) + gap * px * (len(s) - 1)
        im = Image.new('L', (int(w) + 2 * px, 2 * px), 0)
        dr, x = ImageDraw.Draw(im), float(px)
        for c, l in zip(s, sizes):
            dr.text((x, px), c, 255, f, 'lm')
            x += l + gap * px
        q = np.asarray(im, np.float32) / 255
        m = high / px / 0.92
        W, H = im.width * m * wide, im.height * m
        dx = {'l': W / 2 - px * m * wide, 'm': 0, 'r': -W / 2 + px * m * wide}[anchor[0]]
        c = np.array(at, float) + [dx * (-1 if flip else 1), 0]
        q = np.dstack([np.ones_like(q)] * 3 + [q]) * np.append(lin(colour), 1).astype(np.float32)
        sx = -1 if flip else 1
        if abs(turn) < 1e-6:
            return self.picture(q, (c[0] - sx * W / 2, c[1] - H / 2, c[0] + sx * W / 2, c[1] + H / 2), a=a, k=k, soft=soft)
        co, si = np.cos(turn), np.sin(turn)
        poly = [(c[0] + x * co - y * si, c[1] + x * si + y * co) for x, y in ((-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2))]
        return self.picture(q, (-W / 2 * sx, -H / 2, W / 2 * sx, H / 2), np.array(poly), to=lambda u, v: ((u - c[0]) * co + (v - c[1]) * si, (v - c[1]) * co - (u - c[0]) * si), a=a, k=k, soft=soft)


def swatches(art, **more):
    """the plain places of the texture that parts take their colour from"""
    for n, c in {**dict(dark=0.012, rubber='#1a1a1b', chrome=0.45, mirror=(0.10, 0.12, 0.15), grey=0.10, white=0.72), **more}.items():
        if n in art.d.sheets:
            art.pen(n).fill(rect(-1, -1, 2, 2), c)
    art.pen('body').paint(rect(-1, -1, 2, 2))


def pane(pen, poly, picture=None, frame=None, to=None, gain=0.09, rim=0.012, seal=0.012, glass=(0.011, 0.013, 0.015), soft=0.0, lit=0.0):
    """
    A window: the rubber round it (`seal` m outside), dark glass, what one sees through it, the black rim printed on it
    (`rim` m inside). `gain`: a cabin gets a tenth of the light outside; more of it and the panes stand grey in the sun. lit: how
    much of its own light the cabin has by night (the corners must say NIGHT).
    """
    if seal:
        pen.line(poly, 2 * seal, 0.0035, 0.0, closed=True)
    pen.fill(poly, glass, 1.0)
    if picture is not None:
        pen.picture(picture, frame, poly, to, gain=gain, a=1.0 - lit)
    if rim:
        got = both(pen.mask(pen.ribbon(poly, 2 * rim, True), soft), pen.mask([poly]))
        pen.lay(got, 0.0045, 1.0)
    return pen


def both(a, b):
    """where two masks of a pen overlap"""
    if a is None or b is None:
        return None
    (r0, c0), m0 = a
    (r1, c1), m1 = b
    r, c = slice(max(r0.start, r1.start), min(r0.stop, r1.stop)), slice(max(c0.start, c1.start), min(c0.stop, c1.stop))
    if r.stop <= r.start or c.stop <= c.start:
        return None
    return (r, c), m0[r.start - r0.start:r.stop - r0.start, c.start - c0.start:c.stop - c0.start] * m1[r.start - r1.start:r.stop - r1.start, c.start - c1.start:c.stop - c1.start]


# ---------------------------------------------------------------------------------------- what most vehicles have

def trims(art, names, colour=0.013):
    """bumpers, sills and the like of black or grey plastic"""
    for pen, chart, _, _ in art.charts():
        for n in names:
            for r in art.d.outline_of(n, chart):
                pen.fill(r, colour), pen.line(r, 0.006, 0.004, closed=True)


def side_windows(pen, names, picture=None, frame=None, posts=(), seal=0.012, top=None, gain=0.09, lit=0.0):
    """the windows of the side and the cabin behind them (no picture: the glass is painted already); posts: black ones between the panes; top: from this height up the roof shades them"""
    for n in names:
        for r in pen.art.d.outline_of(n):
            if picture is not None:
                pane(pen, r, picture, frame, rim=0.0, seal=seal, gain=gain, lit=lit)
            if top:
                pen.shade(both(pen.mask([rect(-9, top, 9, top + 0.5)], 0.04), pen.mask([r])), 0.35)
            for post in posts:
                pen.lay(both(pen.mask([post]), pen.mask([r])), 0.006, 1.0)
            pen.line(r, 0.012 if picture is not None else 2 * seal, 0.004, 1.0, closed=True)


def sealed(pen, outline):
    """a dark joint round a lamp, wide enough that no texel of paint reaches into it: what says 'paint' beside it says 'burns' within"""
    pen.line(outline, 0.013, 0.006, 0.0, closed=True)


def head_lamps(art, picture, box, burns, gain=1.15, name='head'):
    """
    The lamps in front: the picture of what is in them runs round the corner (`Art.round_corner`: box in m along from the edge
    and in heights), and what burns there: [(polygon in the same metres, how bright, how soft its edge)]; the indicator's part of
    them (the regions 'signal') burns all over.
    """
    for pen, chart, k, sides in art.charts():
        to = art.round_corner(chart, 'front')
        for r in art.d.outline_of(name, chart):
            sealed(pen, r), pen.fill(r, 0.03), pen.picture(picture, box, r, to, gain=gain, a=0.04), pen.line(r, 0.007, 0.006, 0.0, closed=True)
        for poly, a, soft in burns:
            p = art.d.corner([(*c[:2], c[2] if len(c) > 2 else 0) for c in poly], 'front')[k]
            for m in sides if p is not None else ():
                pen.burn(p * ([m, 1] if k == 0 else [1, 1]), a, soft)
        for r in art.d.outline_of('signal', chart):
            pen.burn(r, 0.9, 0.004)


def tail_lamps(art, glass, a, bits, turn=((0.30, 0.085, 0.008), 1.0), name='tail'):
    """behind: a ground of red glass (its colour, how bright it burns), what shows in it [(x0, y0, x1, y1, colour, burns[, radius, soft])] in m along from the edge and heights, the indicator's own part `turn`"""
    for pen, chart, k, sides in art.charts():
        for r in art.d.outline_of(name, chart):
            sealed(pen, r), pen.fill(r, glass, a)
        for x0, y0, x1, y1, colour, burn, *more in bits:
            r, soft = [*more, *(0.006, 0.002)[len(more):]]
            p = art.d.corner([(x0, y0, r), (x1, y0, r), (x1, y1, r), (x0, y1, r)], 'rear')[k]
            for m in sides if p is not None else ():
                for q in art.d.outline_of(name, chart):
                    pen.lay(both(pen.mask([p * ([m, 1] if k == 0 else [1, 1])], soft), pen.mask([q])), colour, burn)
        for r in art.d.outline_of('turn', chart):
            pen.fill(r, *turn), pen.line(r, 0.004, (0.10, 0.02, 0.004), 0.3, closed=True)
        for r in art.d.outline_of(name, chart):
            pen.line(r, 0.009, 0.007, 0.0, closed=True)


def small_lamps(art):
    """the third brake light, the reflectors, the indicators at the sides"""
    for name, colour, a in (('stop', (0.13, 0.004, 0.005), 1.0), ('reflector', (0.23, 0.008, 0.008), 0.0), ('blinker', (0.36, 0.12, 0.012), 0.9)):
        for pen, chart, _, _ in art.charts():
            for r in art.d.outline_of(name, chart):
                sealed(pen, r), pen.fill(r, colour, a), pen.line(r, 0.004, 0.007, 0.0, closed=True)


def dots(pen, s, colour, box, rows=21, size=22, font='Medium', a=0.0, off=None, lines=None):
    """letters of light points in a box (x0, y0, x1, y1), `rows` of them high; off: how much a dark point shows"""
    x0, y0, x1, y1 = box
    w = (y1 - y0) / rows
    n = int(round((x1 - x0) / w))
    im = Image.new('L', (n, rows), 0)
    dr = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONTS.format(font), size)
    dr.text((n / 2, rows / 2 - 0.5), s, 255, f, 'mm')
    q = np.asarray(im, np.float32) / 255
    for j in range(rows):
        for i in range(n):
            if q[j, i] > 0.45:
                pen.fill(disc(x0 + (i + 0.5) * w, y1 - (j + 0.5) * w, 0.46 * w, 8), colour, a)
            elif off is not None:
                pen.fill(disc(x0 + (i + 0.5) * w, y1 - (j + 0.5) * w, 0.40 * w, 6), off, 1.0)


def number_plate(pen, region, cls, kana, number, ground='#e9ebe6', ink='#0c6b3a', w=0.33, h=0.165):
    """a Japanese number plate: region and class above, kana and number below ('12-34', '・・ 52')"""
    x, y = 0.0, 0.0
    box = round_poly([(x - w / 2, y - h / 2, 0.01), (x + w / 2, y - h / 2, 0.01), (x + w / 2, y + h / 2, 0.01), (x - w / 2, y + h / 2, 0.01)], 3)
    pen.fill(box, ground)
    k = w / 0.33
    pen.line(round_poly([(x - w / 2 + 0.006, y - h / 2 + 0.006, 0.008), (x + w / 2 - 0.006, y - h / 2 + 0.006, 0.008), (x + w / 2 - 0.006, y + h / 2 - 0.006, 0.008), (x - w / 2 + 0.006, y + h / 2 - 0.006, 0.008)], 3), 0.003, ink, closed=True, k=0.5)
    pen.text(region, (x - 0.034 * k, y + 0.052 * k), 0.040 * k, ink, 'Medium', gap=0.25)
    pen.text(cls, (x + 0.040 * k, y + 0.052 * k), 0.046 * k, ink, 'Medium')
    pen.text(kana, (x - 0.135 * k, y - 0.026 * k), 0.036 * k, ink, 'Medium')
    for c, at in zip(number, (-0.086, -0.036, 0.008, 0.052, 0.102)):
        pen.text(c, (x + (at + 0.016) * k, y - 0.024 * k), 0.094 * k, ink, 'Medium', wide=0.82)
    for m in (-1, 1):
        t = np.linspace(0, 2 * np.pi, 13)[:-1]
        pen.fill(np.stack([x + m * 0.105 * k + 0.006 * np.cos(t), y + 0.062 * k + 0.006 * np.sin(t)], 1), 0.25)


if __name__ == '__main__':
    name, work = sys.argv[1:3]
    v = importlib.import_module(name)
    art = Art(v.design(), work)
    v.paint(art)
    art.save()
