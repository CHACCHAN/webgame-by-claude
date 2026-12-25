"""The surfaces of the town's walls that nobody has photographed the way the game needs them, made from their real measures:
small tiles in a grid the shader knows (it gives every tile its own tone and tilt), sprayed coats, ribbed sheets, and the
sheet of stains, runs and cracks (`grime`: numbers, no colours) that the walls' weather is made of.
    python3 tools/surfaces/walls.py [name ...]      writes tools/surfaces/walls/<name>_{c,n,r,h,a}.png (not committed)
    node tools/surface-arrays.cjs walls             packs them with the photographed ones (tools/surfaces/walls.json)
Every picture repeats. Heights are in mm, x to the right, y up; the same numbers give the same pictures."""
import os, sys
import numpy as np
from PIL import Image

N = 2048
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'walls')


def noise(seed, lo, hi, slope=0.0, ax=1.0, ay=1.0):
    """repeating noise with waves between `lo` and `hi` a picture, weighed by frequency ** -slope; (ax, ay) stretch it. Mean 0, deviation 1"""
    r = np.random.default_rng(seed)
    f = np.fft.rfft2(r.standard_normal((N, N)))
    fy = np.fft.fftfreq(N, 1 / N)[:, None] * ay
    fx = np.fft.rfftfreq(N, 1 / N)[None, :] * ax
    k = np.hypot(fx, fy)
    w = np.where((k >= lo) & (k <= hi), np.maximum(k, 1e-6) ** -slope, 0)
    v = np.fft.irfft2(f * w, s=(N, N))
    return (v - v.mean()) / (v.std() + 1e-12)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def grid():
    q = (np.arange(N) + 0.5) / N
    return np.meshgrid(q, 1 - q)  # x right, y up


def slopes(h, metres):
    """d height / d place, both in mm; rows run down, y runs up"""
    px = metres * 1000 / N
    sx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px)
    sy = -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
    return sx, sy


def save(name, colour, h, metres, rough, ao=None, high=None, more=(0, 0), strength=1.0):
    """`more`: slopes beside those of the height (a tile's tilt); `high`: what goes into the height's place"""
    os.makedirs(OUT, exist_ok=True)
    put = lambda v, part: Image.fromarray(np.clip(np.round(v * 255), 0, 255).astype(np.uint8)).save(os.path.join(OUT, f'{name}_{part}.png'))
    srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)
    if colour.ndim == 2:
        colour = np.repeat(colour[..., None], 3, 2)
    sx, sy = slopes(h, metres)
    sx, sy = (sx + more[0]) * strength, (sy + more[1]) * strength
    l = np.sqrt(sx * sx + sy * sy + 1)
    put(srgb(np.clip(colour, 0, 1)), 'c')
    put(np.stack([0.5 - sx / l / 2, 0.5 - sy / l / 2, 0.5 + 1 / l / 2], 2), 'n')
    put(np.broadcast_to(rough, h.shape), 'r')
    q = h if high is None else high
    put((q - q.min()) / (np.ptp(q) + 1e-9), 'h')
    put(np.ones_like(h) if ao is None else ao, 'a')
    print(name, 'made')


def tiles(cols, rows, metres, joint, bond, edge, seed):
    """a wall of cols x rows tiles: (share of tile, mm from a tile's edge, per tile dice (n, h, w), place in the tile -1 .. 1)"""
    x, y = grid()
    w, h = metres * 1000 / cols, metres * 1000 / rows
    row = np.floor(y * rows).astype(int) % rows
    u = x * cols + (row % 2) * bond
    col = np.floor(u).astype(int) % cols
    fx, fy = (u - np.floor(u) - 0.5) * w, (y * rows - np.floor(y * rows) - 0.5) * h
    d = np.minimum(w / 2 - joint / 2 - np.abs(fx), h / 2 - joint / 2 - np.abs(fy))
    r = np.random.default_rng(seed).standard_normal((6, rows, cols))
    return smooth(-0.35, 0.35, d), d, r[:, row, col], fx / (w / 2), fy / (h / 2)


def mosaic():
    # glazed tiles 45 x 95 mm on a pitch of 50 x 100, one over the other: 20 x 40 of them in 2 m
    m = 2.0
    on, d, r, fx, fy = tiles(20, 40, m, 5.0, 0, 1.4, 11)
    round_ = 1.3 * (1 - np.clip(d / 1.6, 0, 1)) ** 2
    glaze = noise(12, 8, 60, 0.6) * 0.05 + noise(13, 200, 700, 0.3) * 0.006
    h = np.where(d > 0, -round_ + glaze, -1.7 + noise(14, 150, 900) * 0.10)
    h = h * on + (-1.7) * (1 - on)
    tone = 1 + 0.045 * r[0] + 0.03 * noise(15, 6, 40, 0.8) + 0.03 * noise(16, 120, 700, 0.2)
    c = np.stack([tone * (1 + 0.012 * r[1]), tone, tone * (1 - 0.012 * r[1])], 2) * 0.5
    c = c * on[..., None] + 0.5 * (1 - on[..., None])
    tilt = on * 0.012
    ao = 1 - 0.55 * (1 - on) - 0.12 * np.exp(-np.clip(d, 0, 9) / 1.5) * on
    save('mosaic', c, h, m, 0.30 * on + 0.9 * (1 - on) + 0.05 * noise(17, 8, 90, 0.5) * on + 0.02 * r[2] * on, ao, on, (r[3] * tilt, r[4] * tilt))


def longs():
    # unglazed tiles 60 x 227 mm (nichogake), each row half a tile on, the face combed: 8 x 28 in 1.896 m
    m = 1.896
    on, d, r, fx, fy = tiles(8, 28, m, 8.0, 0.5, 2.0, 21)
    round_ = 1.8 * (1 - np.clip(d / 2.5, 0, 1)) ** 2
    comb = noise(22, 90, 500, 0.2, 0.06, 1.0) * 0.16 + noise(23, 100, 900, 0.3) * 0.07
    h = (np.where(d > 0, -round_ + comb, 0)) * on - 4.2 * (1 - on) + noise(24, 200, 900) * 0.12 * (1 - on)
    burnt = noise(25, 3, 24, 0.7) * 0.05 + 0.09 * r[0]
    tone = 1 + burnt + 0.05 * noise(26, 150, 900, 0.1) + 0.035 * noise(27, 60, 400, 0, 0.06, 1.0)
    c = np.stack([tone * (1 + 0.03 * r[1]), tone, tone * (1 - 0.03 * r[1])], 2) * 0.45
    c = c * on[..., None] + 0.45 * (1 - on[..., None])
    tilt = on * 0.010
    ao = 1 - 0.6 * (1 - on) - 0.15 * np.exp(-np.clip(d, 0, 12) / 2.2) * on
    save('longs', c, h, m, 0.62 * on + 0.92 * (1 - on) + 0.05 * noise(28, 20, 300, 0.2) * on, ao, on, (r[3] * tilt, r[4] * tilt))


def spray():
    # a sprayed coat of fine grit (lysin): grains of 1.5 .. 4 mm in 1 m
    m = 1.2
    g = noise(31, 180, 620, 0.4)
    h = np.maximum(g, -0.6) * 0.42 + noise(32, 40, 160, 0.4) * 0.16 + noise(33, 3, 18, 0.8) * 0.35
    c = 0.5 * (1 + 0.05 * np.clip(g, -2, 2) + 0.03 * noise(34, 2, 14, 0.8) + 0.03 * noise(35, 300, 900))
    ao = 1 - 0.34 * smooth(0.4, -1.2, g)
    save('spray', c, h, m, 0.88 + 0.03 * noise(36, 20, 200), ao, g.clip(-1.5, 2.5))


def stucco():
    # a thick sprayed coat whose drops were pressed flat with a roller: islands of 8 .. 25 mm, 1.5 mm high
    m = 1.6
    g = noise(41, 38, 120, 0.7) + 0.35 * noise(42, 120, 320, 0.5)
    top = smooth(-0.35, 0.55, g)
    h = top * 1.55 + 0.10 * noise(43, 150, 700, 0.3) + noise(44, 3, 14, 0.8) * 0.3
    c = 0.5 * (0.93 + 0.09 * top + 0.03 * noise(45, 2, 12, 0.8) + 0.02 * noise(46, 200, 900))
    ao = 1 - 0.42 * (1 - top)
    save('stucco', c, h, m, 0.82 - 0.08 * top + 0.03 * noise(47, 30, 300), ao, top)


def rib():
    # a wall of folded steel sheet: ribs every 100 mm, 13 mm deep, a lap every 600 mm: 1.2 m
    m = 1.2
    x, y = grid()
    t = (x * 12) % 1
    h = 13 * (smooth(0.10, 0.17, t) - smooth(0.55, 0.62, t))
    h += 1.2 * (smooth(0.300, 0.312, t) - smooth(0.352, 0.364, t)) * -1
    wave = noise(51, 1, 5, 0.6, 1.0, 1.0) * 0.5
    lap = np.exp(-(((x * 2) % 1 - 0.05) / 0.0016) ** 2)
    c = 0.5 * (1 + 0.02 * noise(52, 2, 20, 0.6, 1.0, 0.25) + 0.012 * noise(53, 100, 800)) * (1 - 0.55 * lap)
    valley = 1 - smooth(0.06, 0.2, t) * (1 - smooth(0.52, 0.66, t))
    save('rib', c * (1 - 0.10 * valley), h + wave, m, 0.42 + 0.05 * noise(54, 3, 30, 0.5, 1, 0.3), 1 - 0.35 * valley - 0.3 * lap, h)


def grime():
    # no picture but four numbers a texel, 4 m: [runs down the wall, hairline cracks, clouds of dirt], [spots]; the height: fine spatter
    m = 4.0
    r = np.random.default_rng(61)
    runs = np.zeros((N, N))
    yy = np.arange(N)
    for _ in range(420):
        x0, y0, length = r.uniform(0, N), r.uniform(0, N), N * (0.08 + 0.9 * r.random() ** 2.2)
        wide, dark = 1.5 + 11 * r.random() ** 3, 0.25 + 0.75 * r.random()
        wander = np.cumsum(r.standard_normal(N)) * 0.05
        wander -= np.linspace(0, wander[-1], N)
        t = ((yy - y0) % N) / length
        level = np.where(t < 1, np.minimum(1, t * 25) * (1 - t) ** 0.8, 0) * dark
        lane = np.arange(-int(4 * wide) - 1, int(4 * wide) + 2)
        cx = x0 + wander
        col = (np.round(cx).astype(int)[:, None] + lane[None, :]) % N
        off = lane[None, :] - (cx - np.round(cx))[:, None]
        shape = np.exp(-(off / wide) ** 2) * level[:, None]
        runs[yy[:, None], col] = np.maximum(runs[yy[:, None], col] * 0.75 + shape * 0.45, shape)
    runs = np.clip(runs * (1 + 0.22 * noise(62, 60, 700, 0.4, 1.0, 0.12)), 0, 1)
    cracks = np.zeros((N, N))
    ways = []
    for k in range(11):
        # (mortar cracks along what lies under it: down, across, or slanting from a window's corner; some fork)
        ways.append((r.uniform(0, N), r.uniform(0, N), r.choice([0.5, 0.5, 0.0, 0.25, 0.3, 0.72]) * np.pi + r.normal(0, 0.12), int(N * r.uniform(0.2, 0.75))))
    while ways:
        x, y, main, long = ways.pop()
        a = 0.0
        for i in range(long):
            a = a * 0.93 + r.normal(0, 0.17)
            x, y = x + np.cos(main + a), y + np.sin(main + a)
            if long > 150 and r.random() < 1.1 / long:
                ways.append((x, y, main + r.choice([-1, 1]) * r.uniform(0.5, 1.1), int(long * r.uniform(0.15, 0.4))))
            for dx in range(-2, 3):
                for dy in range(-2, 3):
                    px, py = int(x) + dx, int(y) + dy
                    e = np.hypot(px + 0.5 - x, py + 0.5 - y)
                    cracks[py % N, px % N] = max(cracks[py % N, px % N], np.exp(-(e / 0.9) ** 2) * min(1.0, (long - i) / 90))
    clouds = noise(63, 1, 90, 1.25)
    clouds = np.clip(0.5 + clouds * 0.21, 0, 1)
    spots = noise(64, 14, 200, 0.55) + 0.7 * noise(65, 2, 10, 0.6)
    spots = smooth(1.0, 2.6, spots)
    fine = noise(66, 120, 900, 0.2)
    os.makedirs(OUT, exist_ok=True)
    b = lambda v: np.clip(np.round(v * 255), 0, 255).astype(np.uint8)
    Image.fromarray(np.stack([b(runs), b(cracks), b(np.ones((N, N)))], 2)).save(os.path.join(OUT, 'grime_n.png'))
    Image.fromarray(b(clouds)).save(os.path.join(OUT, 'grime_r.png'))
    Image.fromarray(b(spots)).save(os.path.join(OUT, 'grime_a.png'))
    Image.fromarray(b(np.clip(0.5 + fine * 0.2, 0, 1))).save(os.path.join(OUT, 'grime_h.png'))
    # its colour: how the clouds' dirt is tinted (brown where earth, grey where soot), a mean of a half
    warm = noise(67, 1, 12, 1.0)
    c = 0.5 * np.stack([1 + 0.05 * warm, np.ones((N, N)), 1 - 0.07 * warm], 2)
    Image.fromarray(b(np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055))).save(os.path.join(OUT, 'grime_c.png'))
    print('grime made')


ALL = dict(mosaic=mosaic, longs=longs, spray=spray, stucco=stucco, rib=rib, grime=grime)
if __name__ == '__main__':
    for n in sys.argv[1:] or ALL:
        ALL[n]()
