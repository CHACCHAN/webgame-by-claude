"""
The rooms behind the city's windows: 40 interiors modelled from numbers, rendered with Cycles and packed into one atlas,
which the houses' shader paints onto a box behind every pane (interior mapping).

    /opt/blender/blender -b -t 8 -P tools/blender/city/interiors.py -- --out <dir> [--only name,name] [--samples N] [--develop] [--install]

<dir> gets the painted textures (tex/), the renders (exr/), the finished cells (cells/), the atlas and two sheets to look
at. --only renders these rooms and packs them with the cells that are already there, --develop takes the renders that
are there and only exposes and packs them anew, --cards does too but takes the pictures of what stands at the shops' windows (--fresh name,name: and these rooms' own), --install also copies the results to their places in the repository.
A full run takes eight to ten minutes on eight threads. The same scripts give the same pictures.

A cell is what a pinhole camera sees that stands on the axis of the opening (w x h, plane z = 0), as far before it as the
room is deep, looking straight in: the picture's edges are the opening's, the back wall fills its middle half, and a
point (x, y, z) of the room lies at 0.5 + (x / w, y / h) * d / (d + z). (Here in Blender's axes: x, z, y.)

The rooms are in rooms_shops.py, rooms_offices.py and rooms_homes.py, their furniture in room_parts.py (shops, and what
stands everywhere) and room_fittings.py (offices, homes), the mesh and the materials in room_kit.py; room_paint.py paints
packages, posters and floors, rooms_pack.py packs and draws the sheets.
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

import numpy as np                                                                                              # noqa: E402

import room_kit as kit                                                                                          # noqa: E402
import rooms_shops                                                                                              # noqa: E402,F401
import rooms_offices                                                                                            # noqa: E402,F401
import rooms_homes                                                                                              # noqa: E402,F401
import rooms_lobbies                                                                                            # noqa: E402,F401
import rooms_fronts                                                                                             # noqa: E402
import rooms_people                                                                                             # noqa: E402

CELL = {'shop': (512, 256), 'hall': (512, 256), 'office': (512, 256), 'home': (256, 256)}
CARDS = (256, 128)  # (rooms_fronts.CARD)
OVER = 2            # rendered this many times larger: the denoiser then keeps what the final pixel averages
SAMPLES = 10
PRINT = 1.3         # no brighter than this, for a surface that would show 1 as white, is the paper of a lit print
LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)


# ------------------------------------------------------------------------------------------------ the darkroom

def quick(n):
    """the next length that a Fourier transform is quick with: nothing but twos, threes and fives in it"""
    m = n
    for p in (2, 3, 5):
        while m % p == 0:
            m //= p
    return n if m == 1 else quick(n + 1)


def blurred(px, sigma):
    """gaussian blur, the picture's edge carried on"""
    if sigma < 0.3:
        return px
    pad = int(min(3 * sigma + 1, min(px.shape[:2]) - 1))
    size = [quick(n + 2 * pad) for n in px.shape[:2]]
    a = np.pad(px, ((pad, size[0] - px.shape[0] - pad), (pad, size[1] - px.shape[1] - pad), (0, 0)), mode='edge')
    fy = np.fft.fftfreq(size[0])[:, None]
    fx = np.fft.rfftfreq(size[1])[None]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))[..., None]
    out = np.fft.irfft2(np.fft.rfft2(a, axes=(0, 1)) * g, s=size, axes=(0, 1))
    return out[pad:pad + px.shape[0], pad:pad + px.shape[1]]


def shoulder(x, knee, top):
    """straight up to the knee, then bending towards `top`"""
    r = top - knee
    return np.where(x < knee, x, top - r * np.exp(-np.maximum(x - knee, 0) / r))


def picture(surfaces, lamps, cover, paper, k, scale=1.0):
    """
    linear light exposed by k. What is lit stays under 0.75, however near a lamp it hangs; what shines goes up to 1
    (the game lets everything above 0.9 glow). A little of the lamps' light is spread as a lens does.
    """
    shine = lamps * k / np.maximum(cover, 1e-3)                 # as bright as the lamp is where it fills only half a pixel
    # a lit sign or screen in a dim room is held back as a photographer does it, so that one can still read it
    shine = shine * np.minimum(1, PRINT / np.maximum(paper * k / np.maximum(cover, 1e-3), 1e-6))
    level = shine @ LUMA
    shine = shine * (np.minimum(level, 5.0) / np.maximum(level, 1e-6))[..., None]           # keeps a warm lamp warm at its rim
    spread = shine * cover
    veil = 0.010 * blurred(spread, 3.0 * scale) + 0.012 * blurred(spread, 14.0 * scale) + 0.008 * blurred(spread, 55.0 * scale)
    lit = shoulder(surfaces * k / np.maximum(1 - cover, 1e-2) + veil, 0.42, 0.75)
    return np.clip(lit * (1 - cover) + shoulder(shine + veil, 0.62, 1.02) * cover, 0, 1)


def develop(layers, mean):
    """the picture whose linear mean is `mean`, and its exposure: searched on a small copy, set right on the whole one"""
    h, w = layers[0].shape[:2]
    small = [x.reshape(h // 4, 4, w // 4, 4, -1).mean(axis=(1, 3)) for x in layers]

    def exposed(goal):
        lo, hi = 1e-3, 1e3
        for _ in range(22):
            k = (lo * hi) ** 0.5
            if picture(*small, k, 0.25).reshape(-1, 3).mean(axis=0) @ LUMA < goal:
                lo = k
            else:
                hi = k
        return k
    k = exposed(mean)
    out = picture(*layers, k)
    k = exposed(mean * mean / float(out.reshape(-1, 3).mean(axis=0) @ LUMA))
    return picture(*layers, k).astype(np.float32), k


STREET = 8                  # cd/m2: how bright a shopping street is by night, all it shows a window taken together (`rooms/fronts.ts`)


def card(make, k, folder, path, samples, q):
    """
    what the set `q` of a shop shows the street, seen straight on without any perspective: colour and how much of a pixel it covers (h, w, 4). The
    room is there and lights it, but is not to be seen. k: the exposure the room's picture has
    """
    import bpy
    kit.clear()
    room = make()
    pieces = rooms_fronts.display(room, q, folder)
    room.build()
    here = bpy.data.objects[room.name]
    here.visible_camera = False
    whole = kit.Room(room.name + ' set', room.kind, room.w, room.h, room.d, room.tex)
    whole.slots = room.slots
    for _, piece, _ in pieces:
        whole.parts += piece.parts
    whole.build()
    # (what stands before the lamps shows its dark side: the street throws a little on it)
    world = bpy.context.scene.world.node_tree
    sky, end = world.nodes.new('ShaderNodeBackground'), world.nodes.new('ShaderNodeOutputWorld')
    sky.inputs[0].default_value, sky.inputs[1].default_value = (1, .95, .88, 1), STREET * kit.UNIT
    world.links.new(sky.outputs[0], end.inputs[0])
    room.camera()
    cam, (w, h) = bpy.context.scene.camera, rooms_fronts.CARD
    cam.location, cam.data.type, cam.data.ortho_scale = (0, -4, h / 2), 'ORTHO', w
    cam.data.clip_start, cam.data.clip_end = .1, 5.2
    whole.w, whole.h = w, h
    kit.render(whole, [CARDS[0] * OVER, CARDS[1] * OVER], samples, path, bare=True)
    *shown, there = kit.layers(path, bare=True)
    out = picture(*(x / np.maximum(there, 1e-2) for x in shown), k, .5)
    small = lambda x: x.reshape(CARDS[1], OVER, CARDS[0], OVER, -1).mean(axis=(1, 3))
    there = there.clip(0, 1)
    return np.concatenate([small(out * there) / np.maximum(small(there), 1e-3), small(there)], axis=2).astype(np.float32)


# ------------------------------------------------------------------------------------------------ all of them

def arguments():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = {'out': None, 'only': None, 'samples': SAMPLES, 'install': False, 'develop': False, 'cards': False, 'fresh': ''}
    while a:
        k = a.pop(0).lstrip('-')
        if k not in out:
            raise SystemExit('unknown option --' + k)
        out[k] = True if out[k] is False else a.pop(0)
    if not out['out']:
        raise SystemExit(__doc__)
    return out


def main():
    opt = arguments()
    out = os.path.abspath(opt['out'])
    for d in ('exr', 'cells'):
        os.makedirs(os.path.join(out, d), exist_ok=True)
    start = time.time()
    tex = kit.paint(out)
    names = [r[0] for r in kit.ROOMS]
    only = opt['only'].split(',') if opt['only'] else names
    for n in only:
        if n not in names:
            raise SystemExit('no room %s; there are: %s' % (n, ' '.join(names)))
    for name, kind, w, h, d, mean, build in kit.ROOMS:
        if name not in only:
            continue
        t = time.time()
        path, made, faces = os.path.join(out, 'exr', name + '.exr'), 0.0, 0
        if not (opt['develop'] or opt['cards']) or name in opt['fresh'].split(','):
            kit.clear()
            room = kit.Room(name, kind, w, h, d, tex)
            build(room)
            if os.path.exists(os.path.join(out, 'people')):
                rooms_people.stand(room, os.path.join(out, 'people'), rooms_people.groups(name, rooms_people.STILL))
            faces = room.build()
            room.camera()
            made = time.time() - t
            kit.render(room, [c * OVER for c in CELL[kind]], int(opt['samples']), path)
        cell, k = develop(kit.layers(path), mean)
        np.save(os.path.join(out, 'cells', name + '.npy'), cell)
        for q in range(2 if name in rooms_fronts.FRONTS and not opt['develop'] else 0):
            def make():
                r = kit.Room(name, kind, w, h, d, tex)
                build(r)
                return r
            crew = os.path.join(out, 'people')
            np.save(os.path.join(out, 'cells', '%s.%d.npy' % (name, q)), card(make, k, crew if os.path.exists(crew) else None, os.path.join(out, 'exr', '%s.%d.exr' % (name, q)), int(opt['samples']) * 2, q))
        print('ROOM %-14s %4dk faces, built %4.1f s, rendered %4.1f s, white is %.0f cd/m2'
              % (name, faces // 1000, made, time.time() - t - made, 1 / (k * kit.UNIT)), flush=True)
    with open(os.path.join(out, 'plan.json'), 'w') as f:
        json.dump([dict(name=n, kind=kind, w=w, h=h, d=d) for n, kind, w, h, d, _, _ in kit.ROOMS], f)
    print(kit.host('rooms_pack.py', out, *(['--install'] if opt['install'] else []), '--view', ','.join(only)), end='')
    print('TOTAL %.0f s' % (time.time() - start), flush=True)


if __name__ == '__main__':
    main()
