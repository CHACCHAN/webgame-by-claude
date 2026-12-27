#!/usr/bin/env python3
"""The photographed skies of the dawn (src/game/render/skyPhoto.ts) from Poly Haven's pure skies (CC0; docs/ASSETS.md).

    python3 tools/sky-photo.py <in.hdr> <sun's elevation in the picture, degrees> <out.webp> [exposure] [quality]

In: an equirectangular .hdr (8k; https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/8k/<id>_puresky_8k.hdr). Out: the upper half,
4096 x 1024, the sun in the middle column. A row's place v (0 the horizon, 1 overhead) stands for the elevation 90 * v ** (1 / 0.7)
degrees: the camera sees the lower half of the sky most. A texel holds (t ** (1 / 2.2)), t = c / (1 + c), c = the light x `exposure`
(chosen here so that the sky's mean outside the sun's glare is 0.5): what is far brighter than the sky keeps a shade of
its own, and the disc itself is drawn by the game (sky.ts). Prints the numbers the game needs.
"""
import sys
import cv2
import numpy as np
from PIL import Image

cv2.setNumThreads(2)
W, H, BEND = 4096, 1024, 0.7
src, sun, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]
im = cv2.imread(src, cv2.IMREAD_UNCHANGED)[:, :, ::-1].astype(np.float32)
h, w = im.shape[:2]
lum = im @ np.array([0.2126, 0.7152, 0.0722], np.float32)
# the sun's column: the brightest place near its elevation, smoothed
row = int((90 - sun) / 180 * h)
band = cv2.GaussianBlur(np.minimum(lum[max(0, row - h // 60):row + h // 60], np.percentile(lum, 99.99)), (0, 0), w / 400, borderType=cv2.BORDER_REFLECT)
at = float(np.unravel_index(np.argmax(band), band.shape)[1])
# two samples a texel each way, then averaged
x = (np.arange(W * 2) + 0.5) / (W * 2)
v = 1 - (np.arange(H * 2) + 0.5) / (H * 2)
e = 90 * v ** (1 / BEND)
mx = np.repeat((((x - 0.5) * w + at) % w)[None] - 0.5, H * 2, 0).astype(np.float32)
my = np.repeat(((90 - e) / 180 * h - 0.5)[:, None], W * 2, 1).astype(np.float32)
# (a border so that the seam is interpolated across)
pad = np.concatenate([im[:, -2:], im, im[:, :2]], 1)
big = cv2.remap(pad, mx + 2, np.minimum(my, h / 2 - 1), cv2.INTER_LINEAR)
c = big.reshape(H, 2, W, 2, 3).mean((1, 3))
# the light outside 25 degrees of the sun, each row by the sky it stands for
el = np.radians(90 * (1 - (np.arange(H) + 0.5) / H) ** (1 / BEND))
az = (np.arange(W) + 0.5) / W * 2 * np.pi - np.pi
cos = np.sin(el)[:, None] * np.sin(np.radians(sun)) + np.cos(el)[:, None] * np.cos(np.radians(sun)) * np.cos(az)[None]
part = np.gradient(-np.sin(el))[:, None] * np.ones(W) * (cos < np.cos(np.radians(25)))
y = c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
mean = float((y * part).sum() / part.sum())
exposure = float(sys.argv[4]) if len(sys.argv) > 4 else 0.5 / mean
c = np.maximum(c * exposure, 0)
colour = (c * part[..., None]).sum((0, 1)) / part.sum()
t = (c / (1 + c)) ** (1 / 2.2) * 255
rng = np.random.default_rng(1)
t += rng.random(t.shape) + rng.random(t.shape) - 1
Image.fromarray(np.clip(np.round(t), 0, 255).astype(np.uint8)).save(out, quality=int(sys.argv[5]) if len(sys.argv) > 5 else 98, method=6, use_sharp_yuv=True)
print(f'{out}: sun at column {at:.0f} of {w}, exposure {exposure:.4f}, mean colour', np.round(colour, 3).tolist(), 'brightest', round(float(c.max()), 1))
