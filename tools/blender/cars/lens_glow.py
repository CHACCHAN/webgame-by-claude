"""What burns behind the tail lamps' lenses: one picture a car, in the UV layout of its own `taillight_map`
(`<car>.lamps()` in its build script), drawn by the game as the lens' light (`emissiveMap`, `render/lampGlass.ts`).

    python3 tools/blender/cars/lens_glow.py [ids]        (numpy + PIL, no Blender) -> frontend/public/textures/lamps/<id>.webp

A lens is moulded into ribs, rings or little pillows, and each of these is a lens of its own: it shows the bulb behind
it once, small and burnt out, moved towards the side the bulb is not on, until it slips over the edge. Between those
images the red glass only glows. That is all there is to a lit lamp seen from near; from afar the images run together
into one bright place per bulb. Values are linear light, 1 = the filament's image, about 0.1 = glass that merely glows.
"""
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '../../../frontend/public/textures/lamps'))
S = 2                                                                   # samples a pixel, each way


def grid(w, h):
    """u from the left, v from the BOTTOM (as the build scripts have it), and what a picture on them is averaged to"""
    u, v = (np.arange(w * S) + 0.5) / (w * S), 1 - (np.arange(h * S) + 0.5) / (h * S)
    return np.meshgrid(u, v)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, w):
    return np.exp(-(x / w) ** 2)


def pillows(x, y, pitch, bulbs, slip=0.30, spot=0.17, soft=0.10, seam=0.45):
    """square pillows: x, y in metres on the lens; bulbs (x, y, how far it reaches, how bright)"""
    i, j = np.floor(x / pitch), np.floor(y / pitch)
    a, b = x / pitch - i - 0.5, y / pitch - j - 0.5
    cx, cy = (i + 0.5) * pitch, (j + 0.5) * pitch
    edge = 1 - seam * np.maximum(smooth(0.34, 0.5, np.abs(a)), smooth(0.34, 0.5, np.abs(b)))
    out = np.zeros_like(x)
    for bx, by, reach, power in bulbs:
        dx, dy = (cx - bx) / reach, (cy - by) / reach
        d2 = dx * dx + dy * dy
        image = bump(np.hypot(a + dx * slip, b + dy * slip), spot)
        out += power * (soft * np.exp(-d2 * 0.55) * edge + 0.95 * np.exp(-d2 * 1.5) * image + 0.22 * np.exp(-d2 * 2.2) * edge)
    return out


def rings(q, th, n, soft=0.10, hot=1.0, off=0.10, inner=0.0, rng=None):
    """a round lens cut into n fine rings before one bulb: each ring shows it as a short arc on either side of the middle"""
    k = np.floor(q * n)
    a = q * n - k - 0.5
    mid = (k + 0.5) / n
    arc = bump(a + 0.12, 0.20)
    wide = 0.30 + 0.55 * mid                                            # further out the image is a longer, fainter arc
    side = np.exp(-((np.abs(np.angle(np.exp(1j * (th - off)))) - 0.0) / (np.pi * wide)) ** 2) + np.exp(-(np.abs(np.angle(np.exp(1j * (th - off - np.pi)))) / (np.pi * wide)) ** 2)
    side = np.clip(side, 0, 1)
    edge = 1 - 0.40 * smooth(0.30, 0.5, np.abs(a))
    return (soft * (0.75 + 0.9 * bump(q, 0.45)) * edge + hot * arc * side * np.exp(-((q - inner) / 0.40) ** 2) * 0.55 + hot * bump(q - inner, 0.16)) * (1 - smooth(0.94, 1.0, q))


def r34():
    """the ring of ribs (v 0.02 rim .. 0.47 well), the well's wall, the inner lens of small six-sided cells (0.56 middle .. 0.98 rim)"""
    U, V = grid(1024, 512)
    rng = np.random.default_rng(34)
    n = 72
    i, p = np.floor(U * n).astype(int) % n, (U * n) % 1.0
    v = np.clip((V - 0.02) / 0.45, 0, 1)                                # 0 rim, 1 well
    th = 2 * np.pi * U
    lean = rng.uniform(-0.05, 0.05, n)[i]
    # two bulbs stand in the reflector: where one is near, its images lie on the ribs in rows of short arcs
    out = np.zeros_like(U)
    near = np.zeros_like(U)
    for at, wide, power in ((0.35, 0.85, 1.0), (3.75, 0.70, 0.62), (2.05, 0.45, 0.22)):
        d = np.abs(np.angle(np.exp(1j * (th - at)))) / wide
        near += power * np.exp(-d * d)
        for k, where in enumerate((0.93, 0.80, 0.67, 0.555, 0.45, 0.36)):
            bow = where + 0.10 * (p - 0.35) ** 2 * 4 + lean + 0.05 * d
            out += power * np.exp(-d * d * (1.0 + 0.5 * k)) * bump(v - bow, 0.020) * smooth(0.02, 0.25, p) * (1 - smooth(0.62, 0.95, p)) * (1.0 - 0.09 * k)
    rib = 0.30 + 0.70 * smooth(0.0, 0.55, p) * (1 - smooth(0.70, 1.0, p))                             # one flank of a rib takes the light, the other is dark
    base = (0.050 + 0.150 * np.clip(near, 0, 1)) * rib * (0.45 + 0.85 * v)
    base += 0.34 * np.clip(near, 0, 1) * bump(v - 0.97, 0.05) * rib                                    # what gathers at the well's edge
    ring = (base + 0.80 * out) * (0.25 + 0.75 * smooth(0.0, 0.07, v))
    ring = np.where(V > 0.485, 0.045, ring)
    d = np.clip((V - 0.57) / 0.40, 0, 1)
    x, y = d * np.cos(th), d * np.sin(th)
    # six-sided cells
    s = 0.090
    q1 = np.stack([(x / s) % 1.7320508 - 0.8660254, (y / s) % 1.0 - 0.5])
    q2 = np.stack([(x / s - 0.8660254) % 1.7320508 - 0.8660254, (y / s - 0.5) % 1.0 - 0.5])
    c = np.where((q1 ** 2).sum(0) < (q2 ** 2).sum(0), np.hypot(*q1), np.hypot(*q2))
    cell = 1 - 0.55 * smooth(0.30, 0.52, c)
    e = np.hypot(x + 0.12, y - 0.06)
    lens = (0.085 + 0.09 * bump(e, 0.55)) * cell + 0.75 * bump(e, 0.17) * bump(c, 0.26) + 0.10 * bump(e, 0.30)
    return np.where(V > 0.545, lens, ring)


def hayate():
    """two chambers of square pillows, the top quarter smoked; 0.20 x 0.10 m"""
    U, V = grid(512, 256)
    x, y = U * 0.200, V * 0.100
    out = pillows(x, y, 0.0062, [(0.050, 0.040, 0.034, 1.0), (0.150, 0.040, 0.034, 1.0)], soft=0.13)
    part = 1 - 0.75 * bump(U - 0.5, 0.012)                              # the wall between the chambers
    return (0.030 + out) * part * np.where(V > 0.75, 0.10, 1.0)


def s15():
    """left the dark field, in its middle the block of small square lenses, right the lens before the bulb; 0.36 x 0.09 m"""
    U, V = grid(1024, 256)
    x, y = U * 0.36, V * 0.09
    out = 0.030 + pillows(x, y, 0.0055, [(0.288, 0.0540, 0.030, 1.0)], soft=0.14)
    cells = np.zeros_like(U)
    for a in range(4):
        for b in range(3):
            cx, cy = (202 + 35 * a) / 512, 1 - (23 + 35 * b) / 128
            du, dv = (U - cx) * 512 / 12.7, (V - cy) * 128 / 12.7
            m = (1 - smooth(0.90, 1.0, np.abs(du))) * (1 - smooth(0.90, 1.0, np.abs(dv)))
            cells = np.maximum(cells, m * (0.12 + 0.85 * bump(np.hypot(du - 0.1 * (a - 1.5), dv), 0.38)))
    return np.maximum(out * (0.4 + 0.6 * smooth(0.0, 0.5, U)), cells)


def shiden():
    """two round lenses beside each other: rings before the bulb inside, little pillows round them"""
    U, V = grid(1024, 512)
    out = np.zeros_like(U)
    for k in range(2):
        x, y = (U * 2 - k) * 2 - 1, V * 2 - 1
        if k:
            x = -x
        r, th = np.hypot(x, y), np.arctan2(y, x)
        inside = rings(np.clip(r / 0.57, 0, 1.2), th, 10, soft=0.13, off=0.25)
        round_ = pillows(x * 0.055, y * 0.055, 0.0048, [(0.006, 0.0, 0.050, 0.8)], soft=0.15, spot=0.15) * (1 - smooth(0.90, 0.99, r))
        lens = np.where(r < 0.57, inside, round_) * (1 - 0.75 * bump(r - 0.575, 0.016))
        out = np.where((U * 2).astype(int) == k, np.where(r < 1, lens, 0.0), out)
    return out


def supra():
    """one round lens of pillows (two of the four on each side are this one)"""
    U, V = grid(512, 512)
    x, y = U * 2 - 1, V * 2 - 1
    r = np.hypot(x, y)
    out = pillows(x * 0.052, y * 0.052, 0.0050, [(-0.004, 0.003, 0.026, 1.0)], soft=0.15)
    rim = 0.10 * bump(r - 0.90, 0.05)                                   # the glass' edge carries light round
    return (0.040 + out + rim) * (1 - smooth(0.93, 1.0, r))


def raijin():
    """the red field with two bulbs, the round lens (the stop lamp), the clear chamber above it (dark: it is not lit red); 0.545 x 0.265 m"""
    U, V = grid(1024, 512)
    x, y = U * 0.545, V * 0.265
    field = 0.030 + pillows(x, y, 0.0068, [(0.245, 0.130, 0.040, 1.0), (0.395, 0.140, 0.034, 0.7)], soft=0.13)
    cx, cy, rb = 167 / 768 * 0.545, (1 - 270.5 / 384) * 0.265, 85.0 / 768 * 0.545
    q, th = np.hypot(x - cx, y - cy) / rb, np.arctan2(y - cy, x - cx)
    lens = rings(np.clip(q, 0, 1.2), th, 12, soft=0.12, off=0.2)
    out = np.where(q < 1, lens, field) * (1 - 0.8 * bump(q - 1, 0.03))
    clear = polygon(U, 1 - V, [(155, 171), (205, 99), (420, 43), (480, 35), (502, 40), (520, 57), (530, 81), (540, 118), (529, 136), (290, 162)], 768, 384)
    return np.where(clear, 0.0, out)


def cybertruck():
    """a bar of light over the whole width (left half: the bar, right half: the corner units with their dark parting line): one even band, its diodes hardly to be told"""
    U, V = grid(1024, 64)
    top = 1 - V
    comb = 0.93 + 0.07 * np.cos(U * 2 * np.pi * 128)
    bar = smooth(0.08, 0.20, top) * (1 - smooth(0.80, 0.92, top)) * (1 - smooth(0.492, 0.5, U))
    unit = smooth(0.522, 0.53, U) * (1 - smooth(0.972, 0.98, U)) * smooth(0.03, 0.09, top) * (1 - smooth(0.90, 0.97, top)) * (1 - 0.95 * bump(top - 0.305, 0.03))
    return 0.42 * np.where(U < 0.51, bar, unit) * comb + 0.012


def ninjah2():
    """four by nine diodes behind a lens of small pillows: every one of them to be seen"""
    U, V = grid(256, 512)
    a, b = (U * 4) % 1 - 0.5, ((1 - V) * 9) % 1 - 0.5
    d = np.hypot(a, b * 0.95)
    return 0.045 + 0.95 * bump(d, 0.15) + 0.22 * bump(d, 0.36) + 0.30 * bump(b, 0.05) * bump(a, 0.45)


def nsr250r():
    """two bulbs behind pillows; 0.20 x 0.075 m"""
    U, V = grid(1024, 384)
    return 0.030 + pillows(U * 0.200, V * 0.075, 0.0050, [(0.053, 0.037, 0.030, 1.0), (0.151, 0.037, 0.030, 1.0)], soft=0.13)


def hayabusa():
    """two bulbs behind upright ribs: each rib shows its bulb as a short upright line"""
    U, V = grid(512, 256)
    x, y, n = U * 0.17, V * 0.085, 32
    a = (U * n) % 1 - 0.5
    cx = (np.floor(U * n) + 0.5) / n * 0.17
    out = np.full_like(U, 0.030)
    for bx in (0.054, 0.119):
        dx, dy = (cx - bx) / 0.026, (y - 0.045) / 0.020
        fall = np.exp(-dx * dx)
        out += fall * (0.95 * bump(a + dx * 0.30, 0.15) * np.exp(-dy * dy * 1.6) + 0.17 * np.exp(-dy * dy * 0.6) * (1 - 0.45 * smooth(0.34, 0.5, np.abs(a))))
    return out


def polygon(u, v, points, w, h):
    """inside the outline given in pixels of the lens' picture (from its top left)"""
    x, y = u * w, v * h
    inside = np.zeros(x.shape, bool)
    for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
        cross = ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay + 1e-12) + ax)
        inside ^= cross
    return inside


LENSES = {'r34': r34, 'hayate': hayate, 's15': s15, 'shiden': shiden, 'supra': supra, 'raijin': raijin,
          'cybertruck': cybertruck, 'ninjah2': ninjah2, 'nsr250r': nsr250r, 'hayabusa': hayabusa}


def main():
    out = os.environ.get('OUT', OUT)
    os.makedirs(out, exist_ok=True)
    for name in sys.argv[1:] or LENSES:
        a = LENSES[name]()
        h, w = a.shape
        a = np.clip(a.reshape(h // S, S, w // S, S).mean((1, 3)), 0, 1)
        srgb = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - 0.055)
        img = Image.fromarray((srgb * 255 + 0.5).astype(np.uint8))
        path = os.path.join(out, name + '.webp')
        img.convert('RGB').save(path, quality=82, method=6)
        print(name, img.size, os.path.getsize(path) // 1024, 'kB, mean', round(float(a.mean()), 3))


if __name__ == '__main__':
    main()
