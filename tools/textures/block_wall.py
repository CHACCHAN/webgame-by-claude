"""
The retaining wall of concrete blocks (間知ブロックの谷積み) as a tile for the passes' walls: colour with the height in alpha,
and the normal map, at 1024 and 512 px (`frontend/public/textures/terrain/<size>/blockwall_{c,n}.webp`). All from numbers.

    python3 tools/textures/block_wall.py [--out frontend/public/textures/terrain] [--sheet <file.jpg>]     (in the `models` container, 40 s)

How such a wall is laid (the drawing in the Okinawa concrete makers' catalogue, 0605p.pdf: blocks A of 400 × 250 mm, 35 kg; three
walls photographed in the ministry's guide to old retaining walls, mlit.go.jp/toshi/content/001469227.pdf): the face is no
square. The blocks stand on a corner at 45°, side by side, all of a course leaning the same way and those of the next course the
other way: a herring-bone. (Until 12-30 the tile was a lattice of squares, which no such wall has.) With the joint a block takes
W × L = 260 × 410 mm: W·√2 = 368 mm from block to block along the wall, L/√2 = 290 mm from course to course.

What a face is: a dressed margin of a finger's width round a rough field, cast in a mould that was taken from split stone; the
arrises have lost chips, the mortar lies back in the joint. The relief comes first, the colour follows it: soil in what lies
deep, the cement worn off what stands out, so that the light and the picture say the same.
Nothing in the picture is longer than a block: the materials deal the blocks out anew (`render/blockWall.ts`) and lay the weather
over the whole wall. Depths of field, margin and joint are estimates from the photographs (against the 400 mm of a block).
"""
import argparse
import os
import numpy as np
from PIL import Image

W, L, JOINT = 0.26, 0.41, 0.010          # m: a block with its joint, across and along; the joint
ACROSS, COURSES = 6, 4                   # blocks from side to side of the tile, pairs of courses from bottom to top
TX, TY = ACROSS * W * 2 ** 0.5, COURSES * L * 2 ** 0.5   # m: the tile (2.206 × 2.320)
N = 2048
HEIGHT_FLOOR = 96                        # `surfaceTextures.ts`
MEAN = (0.191, 0.189, 0.176)             # the tile's mean colour (linear), what the materials' tints were set against


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(rng, longest, shortest, hurst):
    """noise that repeats with the tile, mean 0 and deviation 1; wavelengths in m; `hurst`: 0.8 for broken stone, less is rougher"""
    fx, fy = np.fft.fftfreq(N, TX / N), np.fft.rfftfreq(N, TY / N)
    k = np.hypot(fx[None, :], np.fft.fftfreq(N, TY / N)[:, None])[:, : N // 2 + 1]
    amp = np.where(k > 0, np.maximum(k, 1e-6) ** -(hurst + 1), 0) * smooth(0.6 / longest, 1.2 / longest, k) * (1 - smooth(0.8 / shortest, 1.3 / shortest, k))
    f = np.fft.irfft2(amp * np.exp(2j * np.pi * rng.random(k.shape)), (N, N))
    return ((f - f.mean()) / f.std()).astype(np.float32)


def blur(a, metres):
    fx, fy = np.fft.rfftfreq(N, TX / N), np.fft.fftfreq(N, TY / N)
    g = np.exp(-2 * (np.pi * metres) ** 2 * (fx[None, :] ** 2 + fy[:, None] ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * g, (N, N)).astype(np.float32)


def cells(rng, size, jitter=0.9):
    """grains about `size` m across that repeat with the tile: distance to the nearest and to the border (m), the grain's number"""
    nx, ny = round(TX / size), round(TY / size)
    px, py = (rng.random((ny, nx)) - 0.5) * jitter + 0.5, (rng.random((ny, nx)) - 0.5) * jitter + 0.5
    who = rng.random((ny, nx, 3)).astype(np.float32)
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    gx, gy = (x + 0.5) / N * nx, (y + 0.5) / N * ny
    ix, iy = gx.astype(int), gy.astype(int)
    f1, f2, idx = np.full((N, N), 9, np.float32), np.full((N, N), 9, np.float32), np.zeros((N, N), int)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cx, cy = (ix + ox) % nx, (iy + oy) % ny
            d = np.hypot(ix + ox + px[cy, cx] - gx, iy + oy + py[cy, cx] - gy).astype(np.float32)
            near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d))
            f1, idx = np.where(near, d, f1), np.where(near, cy * nx + cx, idx)
    return f1 * size, (f2 - f1) * size, who.reshape(-1, 3)[idx]


def lay():
    """for every texel: the block's number, how far along and across it lies in its block (m from one corner)"""
    row, col = np.mgrid[0:N, 0:N]
    # (a hair aside: on a texel that lies on a joint to the last bit the sums would find no block)
    x, y = (col + 0.5) / N * TX + 1.7e-7, (1 - (row + 0.5) / N) * TY + 0.9e-7
    u, v = (x + y) / 2 ** 0.5, (x - y) / 2 ** 0.5
    # leaning to the right: u in [0, L], v in [0, W], moved on by (W, W) from block to block and by (L, -L) from pair to pair of courses
    m = np.floor((u - v + W) / (2 * L))
    k = np.floor((v + m * L) / W)
    a, b = u - k * W - m * L, v + m * L - k * W
    right = (a >= 0) & (a < L)
    # leaning to the left: u in [L, L + W], v in [W - L, W]
    m2 = np.floor((u - v - L + W) / (2 * L))
    k2 = np.floor((u - L - m2 * L) / W)
    a2, b2 = v + m2 * L - k2 * W - (W - L), u - L - m2 * L - k2 * W
    assert np.all((a2[~right] >= -1e-9) & (a2[~right] <= L + 1e-9)), 'the courses do not close'
    kk, mm = np.where(right, k, k2), np.where(right, m, m2)
    # (a pair of courses up is 0.41 m on in u and back in v: the same place across the wall)
    number = (kk % ACROSS).astype(int) + ACROSS * ((mm % COURSES).astype(int) + COURSES * (~right).astype(int))
    return number, np.where(right, a, a2), np.where(right, b, b2)


def build(seed=412):
    rng = np.random.default_rng(seed)
    number, along, across = lay()
    count = 2 * ACROSS * COURSES
    dice = rng.random((count, 12)).astype(np.float32)
    own = lambda k: dice[number, k]
    # each block takes its relief from another place, or a crack would run on over the joint
    row, col = np.mgrid[0:N, 0:N]
    sx, sy = rng.integers(0, N, count)[number], rng.integers(0, N, count)[number]
    there = lambda a: a[(row + sy) % N, (col + sx) % N]

    # ---- where the block ends: 5 mm of joint on either side, the arris worn and chipped
    edge = np.minimum(np.minimum(along, L - along), np.minimum(across, W - across)) - JOINT / 2
    second = np.sort(np.stack([np.minimum(along, L - along), np.minimum(across, W - across)]), axis=0)[1] - JOINT / 2
    corner = np.hypot(edge, second)
    worn = there(noise(rng, 0.09, 0.006, 0.5))
    chips = np.clip(there(noise(rng, 0.12, 0.01, 0.6)) - 1.35, 0, 2)
    edge = edge - 0.0012 * worn - 0.011 * chips * smooth(0.03, 0.0, edge)
    # (one block in seven has lost a corner)
    lost = (own(3) < 0.15) & ((along < L / 2) == (own(4) < 0.5)) & ((across < W / 2) == (own(5) < 0.5))
    cut = np.where(lost, 0.022 + 0.03 * own(6) + 0.004 * worn - (edge + second), -1)

    # ---- the rough field: broken stone at every size, lumps of 2 to 4 cm that stand out, pits between them
    stone = there(noise(rng, 0.22, 0.004, 0.8))
    f1, border, _ = cells(rng, 0.034)
    f1, border = there(f1), there(border)
    lump = np.clip(1 - (f1 / 0.021) ** 2, 0, 1)
    f1b, borderb, whob = cells(rng, 0.013)
    f1b, borderb, whob = there(f1b), there(borderb), whob[(row + sy) % N, (col + sx) % N]
    grit = there(noise(rng, 0.012, 0.0022, 0.35))
    field = 0.0095 + 0.0042 * stone + 0.0052 * (lump - 0.45) * (0.6 + 0.5 * there(noise(rng, 0.12, 0.03, 0.7))) \
        + 0.0021 * (np.clip(1 - (f1b / 0.0085) ** 2, 0, 1) - 0.4) * (whob[..., 0] > 0.35) + 0.0003 * grit
    # (the mould's field stands out of the margin with a slope of a finger, not of the same width all the way)
    margin = 0.011 + 0.003 * own(7) + 0.0022 * there(noise(rng, 0.14, 0.02, 0.6))
    inside = smooth(margin, margin + 0.011, edge)
    skin = 0.0004 * grit + 0.0006 * there(noise(rng, 0.05, 0.004, 0.6))
    height = skin + inside * np.maximum(field, -0.004)
    # each stands a little further out or back than the next, and not quite straight
    lie = (own(0) - 0.5) * 0.005 + (own(1) - 0.5) * 0.012 * (along / L - 0.5) + (own(2) - 0.5) * 0.010 * (across / W - 0.5)
    height = height + lie
    broken = smooth(-0.002, 0.004, cut)
    height = height - broken * np.clip(cut * 0.75 + 0.002 * grit + 0.003 * worn, 0, 0.03)
    # ---- the joint: mortar 7 to 13 mm back, rough, here and there washed out
    mortar = -0.0095 + 0.0016 * noise(rng, 0.09, 0.004, 0.5) - 0.006 * smooth(0.9, 1.7, noise(rng, 0.2, 0.03, 0.7))
    stands = smooth(-0.0012, 0.0045, edge)
    height = mortar * (1 - stands) + height * stands

    # ---- the colour follows the relief
    deep = np.clip((blur(height, 0.010) - height) / 0.0042, -1.5, 2.2)
    deeper = np.clip((blur(height, 0.028) - height) / 0.0085, -1.5, 2.0)
    soil = np.clip(0.62 * deep + 0.5 * deeper, -1.2, 2)
    c = 1 + 0.10 * (own(8) - 0.5) + 0.05 * there(noise(rng, 0.2, 0.02, 0.7)) + 0.03 * grit
    c = c * np.where(soil > 0, np.exp(-0.62 * soil), 1 - 0.20 * soil)
    # (stones of the mix show where the skin has gone from what stands out: grey, brown, a few white)
    open_ = inside * smooth(0.15, 0.75, -soil + 0.3 * there(noise(rng, 0.1, 0.01, 0.6)))
    pebble = smooth(0.0006, 0.002, borderb) * open_ * (whob[..., 1] > 0.45)
    c = c * (1 + pebble * (whob[..., 2] - 0.42) * 0.55)
    c = c * (1 + 0.10 * (1 - inside) * stands)              # the dressed margin keeps its pale skin
    c = c * (1 + 0.16 * broken * (1 - np.clip(soil, 0, 1)))  # a fresh break is paler
    c = np.where(stands < 1, c * (0.60 * (1 - stands) + stands), c)
    warm = 0.014 * there(noise(rng, 0.3, 0.02, 0.8)) + 0.035 * np.clip(soil, 0, 1.5) + pebble * (whob[..., 0] - 0.5) * 0.08 + 0.02 * (own(9) - 0.5) + 0.03 * (1 - stands)
    rgb = np.stack([c * (1 + 0.75 * warm), c * (1 + 0.12 * warm), c * (1 - 1.05 * warm)], -1).clip(0.03, None)
    rgb = rgb * (np.array(MEAN) / rgb.reshape(-1, 3).mean(0))
    return height.astype(np.float32), rgb.astype(np.float32), number


def shrink(a, size):
    k = N // size
    return a.reshape(size, k, size, k, *a.shape[2:]).mean((1, 3))


def write(out, size, height, rgb):
    # (the slopes are averaged, not taken from the averaged height: what is finer than a texel still leans)
    sx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * TX / N)
    sy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) / (2 * TY / N)
    sx, sy = shrink(np.clip(sx, -2.2, 2.2), size), shrink(np.clip(sy, -2.2, 2.2), size)
    n = np.stack([-sx, -sy, np.ones_like(sx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    os.makedirs(f'{out}/{size}', exist_ok=True)
    Image.fromarray(np.round(n * 127.5 + 127.5).astype(np.uint8)).save(f'{out}/{size}/blockwall_n.webp', quality=78, method=6)
    lin = shrink(rgb, size).clip(0, 1)
    s = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    # the joint's bottom 0, the margin 0.42, what stands out furthest 1
    h = shrink(height, size)
    a = np.interp(h, [-0.014, 0.0, 0.022], [0, 0.42, 1])
    a = HEIGHT_FLOOR + a * (255 - HEIGHT_FLOOR)
    Image.fromarray(np.round(np.dstack([s * 255, a])).astype(np.uint8), 'RGBA').save(f'{out}/{size}/blockwall_c.webp', quality=74, alpha_quality=66, method=6)
    return [os.path.getsize(f'{out}/{size}/blockwall_{x}.webp') // 1024 for x in 'cn']


def sheet(path, height, rgb):
    """two by two tiles under light from the left, from above, from the front, and the tile itself at full size"""
    k = 2
    h, c = shrink(height, N // k), shrink(rgb, N // k)
    sx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * TX / N * k)
    sy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / (2 * TY / N * k)
    n = np.stack([-sx, -sy, np.ones_like(sx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    out = []
    for d, sky in (((-0.85, 0.35, 0.4), 0.25), ((0.1, 0.9, 0.45), 0.25), ((0.1, 0.35, 0.93), 0.4)):
        d = np.array(d) / np.linalg.norm(d)
        light = np.clip(n @ d, 0, 1) * 2.4 + sky * (0.6 + 0.4 * n[..., 1])
        p = (c * light[..., None]).clip(0, 1) ** (1 / 2.2)
        out.append(p)
    full = np.concatenate([np.concatenate([out[0], out[1]], 1), np.concatenate([out[2], c.clip(0, 1) ** (1 / 2.2)], 1)], 0)
    Image.fromarray((full * 255).astype(np.uint8)).save(path, quality=92)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'frontend', 'public', 'textures', 'terrain'))
    p.add_argument('--sheet')
    o = p.parse_args()
    height, rgb, _ = build()
    print(f'tile {TX:.4f} x {TY:.4f} m, height {height.min() * 1000:.1f} .. {height.max() * 1000:.1f} mm, deviation {height.std() * 1000:.1f}')
    for size in (1024, 512):
        print(size, 'KiB colour, normal:', *write(o.out, size, height, rgb))
    if o.sheet:
        sheet(o.sheet, height, rgb)
