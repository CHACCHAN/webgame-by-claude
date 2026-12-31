"""
Bark for the species scripts: each function returns (height_fn, colour_fn) for nature_kit.bark_band. The band's x
runs along the trunk, y around it; heights are 0…1, colours linear.
"""
import numpy as np

import nature_kit as K
from twigs import srgb


def _mix(a, b, t):
    return a + (b - a) * t


def strips(crevice, ridge, grey, moss='#3a4a24', weathered=0.5):
    """long fibrous strips that run along the trunk and peel at their edges (cedar, cypress)"""

    def height(rng, h, w):
        s = K.fft_noise((h, w), 1.25, rng, stretch=(0.07, 5.0))
        fibre = K.fft_noise((h, w), 0.7, rng, stretch=(0.05, 10.0))
        ridged = 1 - np.abs(s) / 2.0
        return np.clip(np.clip(ridged, 0, 1) ** 1.6 * 0.75 + fibre * 0.09 + 0.1, 0, 1)

    def colour(rng, hgt):
        c0, c1, g = srgb(crevice), srgb(ridge), srgb(grey)
        weather = np.clip(K.fft_noise(hgt.shape, 1.8, rng, stretch=(1.0, 3.0)) * 0.5 + 0.3, 0, 1)[..., None]
        c = _mix(c0, c1, hgt[..., None] ** 1.3)
        c = _mix(c, g, weather * weathered * hgt[..., None])
        # a breath of green on the damp side
        m = np.clip(K.fft_noise(hgt.shape, 2.2, rng) - 0.9, 0, 1)[..., None]
        return _mix(c, srgb(moss), m * 0.5)

    return height, colour


def plates(crevice, plate, flake, grey, size=1.0):
    """plates with deep cracks between them, flaking at their faces (pine, spruce: `size` < 1 for small scales)"""

    def height(rng, h, w):
        a = K.fft_noise((h, w), 1.7, rng, stretch=(0.45 / size, 1.5 / size))
        b = K.fft_noise((h, w), 1.7, rng, stretch=(0.45 / size, 1.5 / size))
        # the cracks: where either field crosses zero
        crack = np.minimum(np.abs(a), np.abs(b))
        face = np.clip(crack * 3.2, 0, 1) ** 0.55
        flakes = K.fft_noise((h, w), 1.0, rng, stretch=(0.2, 0.6))
        return np.clip(face * 0.8 + flakes * 0.07 + 0.08, 0, 1)

    def colour(rng, hgt):
        c0, c1, c2, g = srgb(crevice), srgb(plate), srgb(flake), srgb(grey)
        patch = np.clip(K.fft_noise(hgt.shape, 2.0, rng, stretch=(0.6, 1.4)) * 0.5 + 0.5, 0, 1)[..., None]
        c = _mix(c1, c2, patch)
        weather = np.clip(K.fft_noise(hgt.shape, 1.8, rng) * 0.5 + 0.25, 0, 1)[..., None]
        c = _mix(c, g, weather * 0.45)
        return _mix(c0, c, np.clip(hgt[..., None] * 1.25, 0, 1) ** 1.5)

    return height, colour


def smooth(base, dark, lichen, moss='#55633a'):
    """smooth, thin bark with pale blotches of lichen and faint rings (beech)"""

    def height(rng, h, w):
        ripple = K.fft_noise((h, w), 1.6, rng, stretch=(3.0, 0.25))
        fine = K.fft_noise((h, w), 0.8, rng)
        return np.clip(0.6 + ripple * 0.08 + fine * 0.04, 0, 1)

    def colour(rng, hgt):
        b, d, li, m = srgb(base), srgb(dark), srgb(lichen), srgb(moss)
        shade = np.clip(K.fft_noise(hgt.shape, 2.0, rng, stretch=(1.0, 2.0)) * 0.5 + 0.5, 0, 1)[..., None]
        c = _mix(d, b, shade)
        # blotches with sharp edges
        blot = np.clip((K.fft_noise(hgt.shape, 2.4, rng) - 0.35) * 6, 0, 1)[..., None]
        c = _mix(c, li, blot * 0.75)
        green = np.clip((K.fft_noise(hgt.shape, 2.4, rng) - 0.8) * 4, 0, 1)[..., None]
        c = _mix(c, m, green * 0.6)
        return c * (0.8 + 0.2 * np.clip((hgt[..., None] - 0.45) * 4, 0, 1))

    return height, colour


def lichened(base, dark, lichen, moss='#4d5834', metres=2.0, girth=1.3, hoary=0.5):
    """
    the thin grey bark of beech, hornbeam and maple as it is on photographs of old woods: rain runs down it in dark streaks, crusts of
    lichen a finger to a hand wide lie on it in crowds with firm edges, more on some sides than on others, dark bands and short
    lenticels go round it. `metres` along the stem and `girth` round it are what the picture covers: every grain has its true size.
    `hoary`: how much of it the lichen has.
    """

    def grain(rng, shape, around, along):
        # (millimetres round the stem and along it)
        return _blobs(rng, shape[0], shape[1], around / 1000 / girth * shape[0], along / 1000 / metres * shape[1])

    def height(rng, h, w):
        fine = grain(rng, (h, w), 5, 4)
        fold = grain(rng, (h, w), 60, 9)
        lent = _dashes(rng, h, w, int(90 * girth * metres), (0.008 / girth * h, 0.022 / girth * h), (1.0, 1.7))
        return np.clip(0.55 + fold * 0.05 + fine * 0.035 + lent * 0.16, 0, 1)

    def colour(rng, hgt):
        b, d, li, m = srgb(base), srgb(dark), srgb(lichen), srgb(moss)
        s = hgt.shape
        run = grain(rng, s, 28, 260) * 0.6 + grain(rng, s, 90, 420) * 0.6
        band = np.clip(grain(rng, s, 170, 22) - 1.3, 0, 1)
        c = _mix(b, d, np.clip(run * 0.42 + 0.4 + band * 0.45, 0, 1)[..., None])
        # the crusts: where many are, the big ones have grown together
        crowd = grain(rng, s, 130, 200) * 0.75 + grain(rng, s, 1000, 900) * 0.4
        edge = 1.5 - 1.1 * hoary - 0.55 * crowd
        big, small = grain(rng, s, 20, 17), grain(rng, s, 8, 7)
        crust = np.maximum(np.clip((big * 0.8 + small * 0.45 - edge) * 4, 0, 1), np.clip((small - edge - 0.7) * 3, 0, 1) * 0.8)
        tone = 0.82 + 0.13 * grain(rng, s, 40, 40) + 0.05 * grain(rng, s, 4, 4)
        c = _mix(c, li * np.clip(tone, 0.5, 1.15)[..., None], (crust * 0.8)[..., None])
        green = np.clip((grain(rng, s, 80, 160) + small * 0.3 - 0.9) * 1.5, 0, 1)
        c = _mix(c, m, (green * 0.36)[..., None])
        return c * (0.8 + 0.35 * np.clip(hgt, 0, 1))[..., None]

    return height, colour


def birch(white='#d6d2c6', black='#1c1917', cream='#b9ae98'):
    """white paper bark with dark lenticels across the trunk and black, cracked patches"""

    def height(rng, h, w):
        # lenticels: short dashes around the trunk (the band's y)
        dash = K.fft_noise((h, w), 1.1, rng, stretch=(9.0, 0.22))
        lent = np.clip((dash - 1.35) * 3.0, 0, 1)
        rough = np.clip((K.fft_noise((h, w), 2.3, rng, stretch=(1.0, 1.6)) - 1.0) * 3.5, 0, 1)
        cracks = np.clip(1 - np.abs(K.fft_noise((h, w), 1.5, rng, stretch=(0.3, 1.2))) * 2.0, 0, 1) * rough
        peel = K.fft_noise((h, w), 1.4, rng, stretch=(4.0, 0.5)) * 0.03
        # 1 = the white paper, lower = a lenticel or the black bark; the black patches stand proud and are cracked
        return np.clip(0.75 + peel - lent * 0.45 - rough * 0.3 - cracks * 0.3, 0, 1)

    def colour(rng, hgt):
        w0, k, c = srgb(white), srgb(black), srgb(cream)
        stain = np.clip(K.fft_noise(hgt.shape, 1.8, rng, stretch=(3.0, 0.6)) * 0.5 + 0.5, 0, 1)[..., None]
        paper = _mix(w0, c, stain * 0.6)
        return _mix(k, paper, np.clip((hgt[..., None] - 0.3) / 0.4, 0, 1) ** 1.5)

    return height, colour


# ---- the town's trees. Sizes are in texels of the band, which is some 3 to 5 mm on a street tree's trunk (240 round it,
# 1024 along `rep` = 3.3 m: the mirrored turn of the bark then lies above the clear stem, not at eye level).

def _blobs(rng, h, w, around, along):
    """periodic noise of one grain size (its blur in texels around and along the trunk), mean 0, spread 1"""
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None, :]
    soft = np.exp(-2 * np.pi ** 2 * ((fy * around) ** 2 + (fx * along) ** 2))
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((h, w))) * soft).real
    a -= a.mean()
    return a / (a.std() + 1e-9)


def _dashes(rng, h, w, n, around, along):
    """`n` short dashes lying round the trunk (half lengths in texels: `around`, `along` = lowest, highest), 0…1"""
    out = np.zeros((h, w))
    for _ in range(n):
        a, b = rng.uniform(*around), rng.uniform(*along)
        cy, cx, bow = rng.uniform(0, h), rng.uniform(0, w), rng.normal(0, 0.12)
        ry, rx = int(a) + 2, int(b) + 3
        y = np.arange(-ry, ry + 1)[:, None]
        x = np.arange(-rx, rx + 1)[None, :] + bow * np.abs(y)
        d = np.sqrt((y / a) ** 2 + (x / b) ** 2)
        iy, ix = (int(cy) + np.arange(-ry, ry + 1)) % h, (int(cx) + np.arange(-rx, rx + 1)) % w
        k = np.ix_(iy, ix)
        out[k] = np.maximum(out[k], np.clip((1.15 - d) * 2.2, 0, 1) * rng.uniform(0.55, 1))
    return out


def footed(bark, dark='#2b2620', much=0.55, moss=0.0, runs=0.35):
    """
    a street tree's bark with what the street does to it: soot and splashes at the foot, where it is coarser too, and dark runs below the
    boughs, where the rain comes down. The band begins under the ground (0.6 m) and turns back above a man's reach: both its ends are dark
    """
    raw, paint = bark

    def low(rng, h, w):
        x = np.arange(w)[None, :] / w + _blobs(rng, h, w, 14, 40) * 0.035
        return np.clip(1.25 - x / 0.36, 0, 1) ** 1.3

    def height(rng, h, w):
        a = raw(rng, h, w)
        foot = low(np.random.default_rng(7), h, w)
        crust = _blobs(rng, h, w, 2.2, 5) * 0.09 + _blobs(rng, h, w, 1.0, 9) * 0.07
        return np.clip(a + (crust + 0.07) * foot, 0, 1)

    def colour(rng, hgt):
        h, w = hgt.shape
        c = paint(rng, hgt)
        foot = low(np.random.default_rng(7), h, w)
        run = np.clip(_blobs(rng, h, w, 7, 150) * 0.5 + _blobs(rng, h, w, 2.2, 90) * 0.35 - 0.25, 0, 1) * runs
        soot = np.clip(foot * much * (0.85 + 0.25 * _blobs(rng, h, w, 6, 14)) + run, 0, 0.85)[..., None]
        c = _mix(c, srgb(dark), soot)
        if moss:
            green = np.clip(foot * 1.3 + _blobs(rng, h, w, 12, 30) * 0.4 - 0.75, 0, 1)[..., None] * moss
            c = _mix(c, srgb('#4a5230'), green)
        return c

    return height, colour


def _cells(rng, h, w, rows, cols, jitter=0.36, warp=1.2, same=0.0):
    """
    upright plates: a wandering brick of `rows` around × `cols` along → (distance to the nearest crack, a number per
    plate); `same`: how much fainter the cracks across the trunk are, between two plates of one row
    """
    cy = (np.arange(rows)[:, None] + 0.5 + rng.uniform(-jitter, jitter, (rows, cols))) / rows * h
    cx = (np.arange(cols)[None, :] + 0.5 * (np.arange(rows)[:, None] % 2) + 0.25 + rng.uniform(-jitter, jitter, (rows, cols))) / cols * w
    tone = rng.uniform(0, 1, (rows, cols))
    yy = np.arange(h)[:, None] + _blobs(rng, h, w, 6, 20) * warp
    xx = np.arange(w)[None, :] + _blobs(rng, h, w, 6, 20) * warp * 3
    sy, sx = h / rows, w / cols
    iy, ix = np.floor(yy / sy).astype(int), np.floor(xx / sx).astype(int)
    far, row, own = [], [], []
    for oy in (-1, 0, 1):
        for ox in (-2, -1, 0, 1):
            r, c = (iy + oy) % rows, (ix + ox) % cols
            dy = (yy - cy[r, c] + h / 2) % h - h / 2
            dx = (xx - cx[r, c] + w / 2) % w - w / 2
            far.append(np.hypot(dy / sy, dx / sx * 0.8)), row.append(r), own.append(tone[r, c])
    far, row, own = np.stack(far), np.stack(row), np.stack(own)
    k = far.argmin(axis=0)[None]
    first = np.take_along_axis(far, k, 0)
    far += same * (row == np.take_along_axis(row, k, 0))
    np.put_along_axis(far, k, np.inf, 0)
    return far.min(axis=0) - first[0], np.take_along_axis(own, k, 0)[0]


def corky(crevice, ridge, pale):
    """corky ridges that run up the trunk, part and join again, with long lens-shaped cracks between them (ginkgo)"""

    def height(rng, h, w):
        # the cracks: where a field drawn out along the trunk crosses zero; wide ones, and finer ones on the ridges
        a = _blobs(rng, h, w, 7.0, 52) + 0.3 * _blobs(rng, h, w, 2.5, 16)
        b = _blobs(rng, h, w, 3.6, 30) + 0.35 * _blobs(rng, h, w, 1.6, 11)
        c = _blobs(rng, h, w, 1.5, 15)
        crack = np.clip(np.minimum(np.abs(a) * 1.7, np.abs(b) * 1.5 + 0.22), 0, 1) ** 0.75
        split = np.clip(np.abs(c) * 3.2, 0, 1) * 0.3 + 0.7
        return np.clip(crack * split * 0.85 + _blobs(rng, h, w, 0.8, 1.6) * 0.05 + 0.08, 0, 1)

    def colour(rng, hgt):
        h, w = hgt.shape
        c0, c1, c2 = srgb(crevice), srgb(ridge), srgb(pale)
        worn = np.clip(_blobs(rng, h, w, 9, 40) * 0.3 + _blobs(rng, h, w, 0.8, 2.5) * 0.18 + 0.4, 0, 1)[..., None]
        return _mix(c0, _mix(c1, c2, worn), np.clip(hgt[..., None] * 1.3, 0, 1) ** 1.6)

    return height, colour


def lenticels(base, dark, pale, dash, count, around, along=(1.1, 2.1), old=0.0, peel=None, peeled=0.06, streaks=False, scales=0.0):
    """
    Smooth bark with corky dashes across the trunk: cherry, zelkova (smaller). `dash` = their colour, `count` in the
    band, `around` / `along` = their half lengths; `old` = the share that is rough and split lengthwise with age;
    `peel` = the fresh bark where scales have come off (`peeled` = the share); `streaks`: its tone runs up the trunk, not round it;
    `scales` = how far the old bark has lifted in scales a coin to a palm wide, each with a dark crack under its lower rim
    """
    level = 0.55                                              # the smooth bark; a dash stands proud, cracks and fresh patches lie lower

    def height(rng, h, w):
        lent = _dashes(rng, h, w, count, around, along)
        rings = _blobs(rng, h, w, 22, 3) * 0.03 + _blobs(rng, h, w, 1.2, 0.8) * 0.025    # faint hoops, a fine grain
        rough = np.zeros((h, w))
        if old:
            aged = _blobs(rng, h, w, 22, 46)
            aged = np.clip((aged - np.quantile(aged, 1 - old)) * 2.5, 0, 1)
            # short splits along the trunk in a coarse, scaly ground
            split = np.maximum(_dashes(rng, h, w, 260, (0.8, 1.7), (7, 26)), _dashes(rng, h, w, 420, (0.6, 1.1), (3, 10)))
            split = split[(np.arange(h)[:, None] + np.rint(_blobs(rng, h, w, 5, 12) * 1.7).astype(int)) % h, np.arange(w)[None, :]]
            rough = aged * (split + 0.22 * np.clip(_blobs(rng, h, w, 1.8, 2.8), 0, 1.5))
            lent = lent * (1 - 0.6 * aged * split)
        out = level + rings + lent * 0.33 - rough * 0.4
        if peel:
            p = _blobs(rng, h, w, 8, 13) + 0.35 * _blobs(rng, h, w, 2.6, 4)
            out -= np.clip((p - np.quantile(p, 1 - peeled)) * 12, 0, 1) * 0.2
        if scales:
            gap, lift = _cells(rng, h, w, 17, 46, jitter=0.45, warp=2.6)
            where = np.clip(_blobs(rng, h, w, 20, 40) * 0.6 + 0.65, 0, 1) * scales
            out += where * (np.clip(gap * 4, 0, 1) ** 0.5 * (0.07 + 0.09 * lift) - 0.075)
        return np.clip(out, 0, 1)

    def colour(rng, hgt):
        h, w = hgt.shape
        b, k, p, l = srgb(base), srgb(dark), srgb(pale), srgb(dash)
        shade = np.clip(_blobs(rng, h, w, *((9, 90) if streaks else (26, 13))) * 0.28 + _blobs(rng, h, w, 1.1, 1.1) * 0.12 + 0.5, 0, 1)[..., None]
        grey = np.clip((_blobs(rng, h, w, *((9, 34) if streaks else (14, 24))) - 0.5) * 1.6, 0, 1)[..., None]
        c = _mix(_mix(k, b, shade), p, grey * 0.6)
        lo = hgt[..., None]
        c = _mix(c, l, np.clip((lo - level - 0.12) / 0.14, 0, 1) * 0.85)
        if peel:
            fresh = np.clip((level - 0.1 - lo) / 0.05, 0, 1) * np.clip((lo - 0.2) / 0.08, 0, 1)
            c = _mix(c, srgb(peel) * (0.8 + 0.3 * shade), fresh * 0.85)
        return _mix(k * 0.3, c, np.clip((lo - 0.06) / 0.3, 0, 1))

    return height, colour


def mottled(ground, dust, pale, olive, brown, flecks=0.2):
    """
    a street plane's stem: a tight grey-brown bark in small scales, and where scales have just come off pale flecks, a coin to a hand wide,
    in crowds. The older the bark the fewer: hardly any at the foot, on the limbs (the band's far end) as much pale skin as bark
    """

    def fields(rng, h, w):
        up = np.arange(w)[None, :] / w
        crowd = _blobs(rng, h, w, 24, 38) * 0.55 + _blobs(rng, h, w, 9, 15) * 0.4
        small = _blobs(rng, h, w, 2.4, 3.4) * 0.8 + _blobs(rng, h, w, 1.1, 1.5) * 0.3
        big = _blobs(rng, h, w, 7.5, 12) + _blobs(rng, h, w, 2.6, 4) * 0.4
        least = 1.75 - 3.2 * flecks - 0.8 * np.clip(up * 1.3 - 0.3, 0, 1)
        bare = np.maximum(np.clip((small + crowd * 0.75 - least) * 4, 0, 1), np.clip((big + crowd * 0.5 - least - 0.95) * 5, 0, 1))
        # what came off a year or two before has greened over
        aged = np.clip((_blobs(rng, h, w, 6.5, 10) + _blobs(rng, h, w, 2.2, 3.2) * 0.4 - 0.75) * 3.5, 0, 1)
        return bare, aged

    def height(rng, h, w):
        bare, aged = fields(np.random.default_rng(31), h, w)
        gap, _ = _cells(rng, h, w, 30, 74, warp=1.6)
        scale = np.clip(gap * 3.0, 0, 1) ** 0.6 * 0.12
        fold = np.clip(_blobs(rng, h, w, 34, 4.5) - 0.9, 0, 1) * 0.1
        out = 0.62 + scale + fold - aged * 0.12
        return np.clip(out * (1 - bare) + bare * 0.42 + _blobs(rng, h, w, 1.0, 1.1) * 0.02, 0, 1)

    def colour(rng, hgt):
        h, w = hgt.shape
        g, d, p, o, b = srgb(ground), srgb(dust), srgb(pale), srgb(olive), srgb(brown)
        bare, aged = fields(np.random.default_rng(31), h, w)
        t = np.clip(_blobs(rng, h, w, 10, 26) * 0.26 + _blobs(rng, h, w, 1.5, 2.0) * 0.16 + 0.5, 0, 1)[..., None]
        c = _mix(g, d, t)
        c = _mix(c, b, np.clip(_blobs(rng, h, w, 5, 8) * 0.5 - 0.45, 0, 1)[..., None] * 0.6)
        c = _mix(c, o, aged[..., None] * (0.35 + 0.35 * t))
        c = c * (0.72 + 0.28 * np.clip((hgt - 0.6) / 0.12, 0, 1))[..., None]
        skin = _mix(p, o, np.clip(_blobs(rng, h, w, 4, 6) * 0.3 + 0.3, 0, 0.8)[..., None])
        return _mix(c, skin, (bare * 0.78)[..., None])

    return height, colour


def furrowed(crevice, plate, pale, rows=46, cols=24):
    """narrow upright strips in rows, parted by long furrows and, less deep, short cracks across (camphor)"""

    def height(rng, h, w):
        gap, tone = _cells(rng, h, w, rows, cols, same=0.13)
        fine = _blobs(rng, h, w, 0.9, 3) * 0.055 + _blobs(rng, h, w, 1.6, 22) * 0.05
        return np.clip(np.clip(gap * 2.6, 0, 1) ** 0.7 * (0.51 + 0.19 * tone) + fine + 0.19, 0, 1)

    def colour(rng, hgt):
        h, w = hgt.shape
        c0, c1, c2 = srgb(crevice), srgb(plate), srgb(pale)
        worn = np.clip(_blobs(rng, h, w, 12, 28) * 0.28 + (hgt - 0.55) * 1.4 + 0.35, 0, 1)[..., None]
        return _mix(c0, _mix(c1, c2, worn), np.clip(hgt[..., None] * 1.45, 0, 1) ** 1.4)

    return height, colour


def lined(base, dark, pale):
    """dark, tight bark with rows of fine pores drawn up the trunk (evergreen oak)"""

    def height(rng, h, w):
        rows = np.clip(_blobs(rng, h, w, 1.5, 90) - 0.6, 0, 1)
        pores = np.clip(_blobs(rng, h, w, 0.9, 3) * 0.5 + 0.6, 0, 1) * rows
        return np.clip(0.55 + pores * 0.4 + _blobs(rng, h, w, 14, 3) * 0.025 + _blobs(rng, h, w, 1, 1) * 0.02, 0, 1)

    def colour(rng, hgt):
        h, w = hgt.shape
        b, d, p = srgb(base), srgb(dark), srgb(pale)
        shade = np.clip(_blobs(rng, h, w, 16, 42) * 0.28 + _blobs(rng, h, w, 1, 1.5) * 0.1 + 0.5, 0, 1)[..., None]
        lichen = np.clip((_blobs(rng, h, w, 10, 13) - 1.1) * 3, 0, 1)[..., None]
        c = _mix(_mix(d, b, shade), p, lichen * 0.4)
        return _mix(c, p, np.clip((hgt[..., None] - 0.64) * 4, 0, 1) * 0.45)

    return height, colour
