"""
The shops' rooms as one looks into them from the pavement: each room of rooms_shops.py from three places (from the left,
straight, from the right), the colour with how deep every point lies, for the glass fronts near the player
(`frontend/src/game/city/shopFront.ts`: the view ray is followed through the depth of the picture taken nearest to it, so a
shelf stands before the wall behind it, from wherever one looks).

    /opt/blender/blender -b -t 4 -P tools/blender/city/shop_views.py -- --out <dir> [--only name,name] [--samples N] [--develop] [--install]

<dir> gets the painted textures (tex/), the renders (views/*.exr) and one picture a shop (shops/<k>.png, 1024 x 1024: above
the straight view, 1024 x 512, below the views from the left and from the right, 512 x 512 each). --install writes them
to frontend/public/textures/city/shops/<k>.webp (tools/city/shops.cjs packs them).

A view is what a camera sees that stands FAR metres before the opening (w x h, plane z = 0) and SIDE x FAR beside its axis,
the picture's edges are the opening's. A point z metres in lies at C + (p - C) * k in the picture (p, C: the point's
and the camera's place in the opening's plane), k = FAR / (FAR + z): along any ray it changes in a straight line with the
place in the picture. The alpha holds k from DEEP to 1 as 0 ... 1: with 0 ... 1 for 0 ... 1 its steps were 3 to 5 cm on a
side wall, and what is written there had saw teeth. (The sixteen pictures of 12-26 were kept with those steps and made
smooth afterwards, each point within half a step; rendered again they are the same or a little finer.)
"""
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

import bpy                                                                                                      # noqa: E402
import numpy as np                                                                                              # noqa: E402

import room_kit as kit                                                                                          # noqa: E402
import interiors                                                                                                # noqa: E402

FAR, SIDE, DEEP = 6.0, 1.25, .48
VIEWS = (('mid', 0.0, 1024, 512), ('left', -SIDE, 512, 512), ('right', SIDE, 512, 512))


def camera(room, side):
    """before the opening, `side` x FAR beside its axis, the frame moved back onto the opening"""
    scene = bpy.context.scene
    for o in [o for o in scene.objects if o.type == 'CAMERA']:
        bpy.data.objects.remove(o)
    cam = bpy.data.cameras.new('view')
    o = bpy.data.objects.new('view', cam)
    o.location, o.rotation_euler = (side * FAR, -FAR, room.h / 2), (math.pi / 2, 0, 0)
    cam.sensor_fit = 'HORIZONTAL'
    cam.sensor_width, cam.lens = room.w * 5, FAR * 5
    cam.shift_x = -side * FAR / room.w
    cam.clip_start, cam.clip_end = FAR - 0.05, FAR * 6
    scene.collection.objects.link(o)
    scene.camera = o


def deep(path):
    """how far each pixel's first surface is from the camera's plane (m)"""
    import OpenImageIO as oiio
    img, k = oiio.ImageInput.open(path), 0
    while img.seek_subimage(k, 0):
        spec = img.spec()
        for i, n in enumerate(spec.channelnames):
            if n.endswith('Depth.V') or n.endswith('Depth.Z') or n.endswith('Depth.X'):
                px = np.asarray(img.read_image(k, 0, 0, spec.nchannels, 'float'), np.float32).reshape(spec.height, spec.width, spec.nchannels)[..., i]
                img.close()
                return px
        k += 1
    raise SystemExit('no depth in ' + path)


def srgb(x):
    return np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-6) ** (1 / 2.4) - .055)


def save(path, px):
    """8 bits, RGBA, rows from the top"""
    import OpenImageIO as oiio
    px = np.clip(px * 255 + .5, 0, 255).astype(np.uint8)
    o = oiio.ImageOutput.create(path)
    spec = oiio.ImageSpec(px.shape[1], px.shape[0], 4, 'uint8')
    spec.attribute('oiio:UnassociatedAlpha', 1)
    o.open(path, spec)
    o.write_image(np.ascontiguousarray(px))
    o.close()


def main():
    opt = interiors.arguments()
    out = os.path.abspath(opt['out'])
    for d in ('views', 'shops'):
        os.makedirs(os.path.join(out, d), exist_ok=True)
    tex = kit.paint(out)
    shops = [r for r in kit.ROOMS if r[1] == 'shop']
    samples = int(opt['samples']) if opt['samples'] != interiors.SAMPLES else 48
    for k, (name, kind, w, h, d, mean, build) in enumerate(shops):
        if opt['only'] and name not in opt['only'].split(','):
            continue
        t, path = time.time(), lambda v: os.path.join(out, 'views', '%s-%s.exr' % (name, v))
        if not opt['develop']:
            kit.clear()
            room = kit.Room(name, kind, w, h, d, tex)
            build(room)
            room.build()
            bpy.context.scene.view_layers[0].use_pass_z = True
            for v, side, px, py in VIEWS:
                camera(room, side)
                kit.render(room, [px, py], samples, path(v))
        # one exposure for all three: the straight view's
        done, k0 = {}, None
        for v, _, px, py in VIEWS:
            lay = kit.layers(path(v))
            if k0 is None:
                rgb, k0 = interiors.develop(lay, mean)
            else:
                rgb = interiors.picture(*lay, k0).astype(np.float32)
            done[v] = np.dstack([srgb(np.clip(rgb, 0, 1)), np.clip((FAR / np.maximum(deep(path(v)), 1e-3) - DEEP) / (1 - DEEP), 0, 1)])
        save(os.path.join(out, 'shops', '%d.png' % k), np.vstack([done['mid'], np.hstack([done['left'], done['right']])]))
        print('SHOP %2d %-10s %.0f s' % (k, name, time.time() - t), flush=True)
    with open(os.path.join(out, 'shops', 'names.txt'), 'w') as f:
        f.write('\n'.join(r[0] for r in shops))


if __name__ == '__main__':
    main()
