"""Finish swatches and the two flanks. The game lights the dark windows
of *_side, so every rubber seal and opaque division is a separate strip.
Source for lettering: the game's own Tobu textures and number outlines.
"""
import os

import numpy as np

import train_kit as K
import body_n1000 as BD
import tobu30000_body as T30

COATS = {
    # Body colours in sRGB. Metallic paint has much less metal in it
    # than the polished stainless sides of the 30000.
    'enamel': ('c7c7c6', .31, .28),
    'front': ('a5072d', .22, .06),
    'claret': ('9c1035', .25, .09),
    'warm': ('e1dfd5', .42, .20),
    'orange': ('ff760c', .26, .065),
    'indigo': ('2d3095', .235, .075),
    'silver': ('dde1e3', .26, .71),
    'metal': ('abadb1', .26, .84),

    'seal': ('18191d', .48, .03),
    'ink': ('0b1013', .16, .06),
    'grille': ('222a2e', .39, .32),
    'rub': ('393735', .77, .02),
    'wall': ('b8b9ad', .57, .02),
    'door': ('929083', .55, .04),
    'blind': ('322e28', .74, .02),
    'desk': ('515c59', .49, .16),

    'dash': ('181f23', .24, .18),
    'gauge': ('9eaa9c', .3, .2),
    'teal': ('2d6e6c', .26, .23),
    'warning': ('c1a24a', .43, .32),
    'label': ('efede5', .32, .08),
    'alert': ('bd1f36', .34, .07),
    'bowl': ('afb3bb', .17, .98),
    'saddle': ('484d51', .42, .68),

    'lampblack': ('1b1c21', .12, .13),
    'dim': ('371416', .185, .16),
    'pad': ('67625c', .49, .58),
    'primer': ('979692', .47, .59),
    'pilot': ('9b9d9c', .36, .39),
    'inner': ('5c6060', .46, .32),
    'case': ('6f6f6a', .40, .52),
    'lock': ('7e837e', .3, .48),
}
EXTENT = -9.92, 9.92, .89, 3.4


def coat(name):
    i = tuple(COATS).index(name)
    return ((i % 8+.5)/16, (i//8+.5)/16)


def panel_uv(key, pts):
    if key == 'pilot':
        return [(.527+abs(x)*.302, .042+y*.392) for x, y, _ in pts]
    if key == 'enamel':
        return [(.5+x*.335, .527+(y-.88)*.158) for x, y, _ in pts]
    return [coat(key)]*len(pts)


def label(x0, y0, x1, y1):
    return x0/1024, (512-y1)/1024, x1/1024, (512-y0)/1024


def side_uv(z, y, cab):
    a, b, lo, hi = EXTENT
    v = (y-lo)/(hi-lo)
    return ((z-a)/(b-a), v if cab is None else (v+(0. if cab else 1.))*.5)


def panel(shape, cab):
    cv = T30.Canvas(EXTENT, 4096, 528, metal=.82 if shape.old else .65)
    c = (.773, .778, .79) if shape.old else (.818, .837, .853)
    cv.fill(c, .31)
    V = cv.V[:, 0:1].astype(np.float32)
    cv.rough += .011*np.sin(V*566)*np.sin(V*143)
    if shape.old:
        cv.paint(cv.cover(3.028-V)*.25, (.84, .84, .85), .27)
        for h in shape.beads:
            cv.paint(cv.cover(abs(V-(h-.008))-.002)*.55, (.44, .45, .46), .34)
        cv.paint(cv.cover(abs(V-1.752)-.091), (.634, .056, .203), .32, .075)
    else:
        if shape.tj:
            cv.paint(cv.cover(abs(V-1.78)-.06), (.176, .188, .585), .26, .12)
        for a, b in shape.blocks(cab):
            U = cv.U[:1, :]
            cv.paint(cv.cover(np.maximum(np.maximum(a-U, U-b), np.maximum(1.90-V, V-2.92))),
                     (1., .463, .047), .255, .04)

    # Draw in small windows of the atlas to bound the memory footprint
    # and to keep the handrails, lights and gaskets independent of the map.
    for a, b, lo, hi, kind in shape.openings(cab):
        sl = np.s_[:, round((a-cv.u0-.057)/cv.px):round((b-cv.u0+.057)/cv.px)]
        patch = T30.Canvas((a, b, cv.v0, cv.v1), cv.U[sl].shape[1], cv.h)
        U, Y = cv.U[sl], cv.V[sl]
        patch.px = cv.px
        patch.rgb, patch.rough, patch.metal = cv.rgb[sl], cv.rough[sl], cv.metal[sl]
        centre = (a+b)*.5
        if kind in ('bay', 'end'):
            panes = [(a, b, lo, hi, .097)]
        else:
            outer = T30._rr(U, Y, a, b, lo, hi, .052)
            patch.paint(patch.cover(outer-.036), (.80, .81, .823), .255, .85)
            patch.paint(patch.cover(outer), tuple(x+.027 for x in c), .294, .71)
            if shape.old:
                patch.paint(patch.cover(np.maximum(outer, abs(Y-1.752)-.091)), (.634, .056, .203), .32, .075)
            if shape.tj:
                patch.paint(patch.cover(np.maximum(outer, abs(Y-1.78)-.06)), (.176, .188, .585), .26, .12)
            panes = list(shape.panes(centre)) if kind == 'door' else []
            # Metal insert at the foot of each leaf and the finger pulls.
            patch.paint(patch.cover(np.maximum(outer, Y-lo-.033)), (.665, .677, .681), .38, .8)
            if kind == 'door':
                patch.paint(patch.cover(np.maximum(abs(abs(U-centre)-.061)-.009, abs(Y-lo-.16)-.047)),
                            (.258, .25, .271), .31, .69)
        for p in panes:
            sd = T30._rr(U, Y, *p)
            T30._window_glass(patch, sd+.002, U, Y, (.082, .103, .113) if shape.old else (.058, .09, .096))
        cv.rgb[sl], cv.rough[sl], cv.metal[sl] = patch.rgb, patch.rough, patch.metal
    return cv


def maps(m, shape, directory):
    p = shape.p
    glass = m.add(p+'cab_glass', '#192625' if shape.old else '#0f2527', roughness=.084)
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .385 if shape.old else .59
    glass.surface_render_method = 'BLENDED'
    glass.use_backface_culling = True
    cab = panel(shape, True)
    if shape.old:
        mid = panel(shape, False)
        for field in ('rgb', 'metal', 'rough'):
            setattr(cab, field, np.concatenate([getattr(side, field) for side in (cab, mid)]))
        cab.h *= 2
        del mid
    img, mr = cab.image(p+'side', os.path.join(directory, 'side.png'))
    del cab
    m.mats[p+'side'] = BD.textured_material(p+'side', img, mr)
    cv = T30.Canvas((0., 1., 0., 1.), 1024, 1024 if shape.old else 512)
    for i, (colour, rough, metal) in enumerate(COATS.values()):
        x, y = i % 8*64, i//8*64
        sl = np.s_[y:y+64, x:x+64]
        cv.rgb[sl] = [int(colour[k:k+2], 16)/255 for k in (0, 2, 4)]
        cv.rough[sl], cv.metal[sl] = rough, metal
    labels = T30._load('labels.png')
    cv.rgb[256:512, :512] = BD._pixels(labels)[:, :, :3]
    cv.rough[256:512, :512] = .37
    cv.metal[256:512, :512] = .25
    # Uneven silver above the coupler. Short mottling close to the rails,
    # narrower streaks where rain crosses the cab and its service hatch.
    for key, width, start, amp in [('pilot', 512, 0, .096 if shape.old else .048), ('enamel', 1024, 512, .033 if shape.old else .0)]:
        if not amp:
            continue
        colour, rough, metal = COATS[key]
        mask = np.s_[start:start+512, -width:]
        fine = K._tile_noise(512, width, 296, 179, 5)
        scale = K._tile_noise(512, width, 90, 67, 108)
        run = K._tile_noise(512, width, 163, 9, 71)
        grain = (fine-.5)*.81+(scale-.5)*.61+(run-.5)*.33
        dust = np.clip(1.-np.arange(512)[:, None]/161., 0., 1.)**2
        for i in range(3):
            tint = int(colour[2*i:2*i+2], 16)/255
            cv.rgb[mask][:, :, i] = tint+amp*(grain-dust*(.67+i*.058))
        cv.rough[mask] = np.clip(rough+amp*(dust-grain*.45), .05, 1.)
        cv.metal[mask] = metal
    img, mr = cv.image(p+'face', os.path.join(directory, 'face.png'))
    m.mats[p+'face'] = BD.textured_material(p+'face', img, mr)
