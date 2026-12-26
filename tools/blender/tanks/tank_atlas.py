"""Procedural tank skin for the game. All sampling (including marks) is in the
rest pose, in game metres: +X left, +Y up, +Z forward. No photo overlays.
Optional extensions: scheme['pattern']='type10' selects the two-tone finish;
paint_tank(..., markings=...) inks digits into the atlas. A marking can give
normal, right and width for orthogonal projection onto a sloped plate.
paint_tracks(..., metal_tint='#59564C') overrides the link steel swatch.
The lamps keep their shaders; the belts keep both their shaders and scrolling UVs.
"""
import os
import sys
from itertools import product
from pathlib import Path

import bpy
import numpy as np

# The shared atlas and colour conversion live alongside the jet builders.
_JETS = str(Path(__file__).resolve().parents[1] / 'jets')
if _JETS not in sys.path:
    sys.path.append(_JETS)
import jet_atlas as JA
import jet_kit as K


DEFAULT_SCHEME = dict(base='#51553a', green='#3b4a2e', brown='#6b5236', dust='#a59273',
                      dust_strength=0.18, scale=1.0, seed=10)
PLAIN = {  # sRGB, roughness, metallic
    'rubber': ('#292a27', 0.92, 0.0), 'steel': ('#646461', 0.55, 0.85),
    'recess': ('#252720', 0.94, 0.0), 'glass_dark': ('#192d30', 0.16, 0.25),
}
KEEP = ('headlight', 'taillight', 'track_l', 'track_r')


def _rgb(colour):
    return np.array(K.srgb(colour)[:3], np.float32)


def _step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _mix(a, b, weight):
    return a + (b - a) * weight[..., None]


def _save(workdir, prefix, base, orm, normal):
    os.makedirs(workdir, exist_ok=True)
    return {k: JA.save(arr, os.path.join(os.path.abspath(workdir), prefix + k + '.png'), k == 'base')
            for k, arr in [('base', base), ('orm', orm), ('normal', normal)]}


def _plate_edges(tris, paint_id):
    """Open or folded edges of painted facets, never a triangulation diagonal.
    Use geometric rather than vertex IDs: parts can have unwelded vertices.
    Distinguish convex outer corners (edge wear/bevel) from concave crevices.
    """
    points, _, _, zones, objects, _ = tris
    edges = {}
    for i in np.flatnonzero(zones == paint_id):
        a, b, c = points[i]
        n = np.cross(b - a, c - a)
        length = np.linalg.norm(n)
        if length < 1e-10:
            continue
        n /= length
        verts = [tuple(v) for v in points[i].round(5)]
        pts = (a, b, c)
        for j in range(3):
            va, vb, vc = verts[j], verts[(j + 1) % 3], verts[(j + 2) % 3]
            pa, pc = pts[j], pts[(j + 2) % 3]
            key = (objects[i], *sorted((va, vb)))
            if key not in edges:
                edges[key] = (n, pa, pc, 'open')
            else:
                first_n, first_a, _, _ = edges[key]
                if abs(first_n @ n) < 0.90:
                    # If the neighbour's opposite vertex lies behind our face plane, the fold is convex.
                    kind = 'edge' if float((pc - first_a) @ first_n) < -1e-5 else 'crevice'
                    edges[key] = (first_n, first_a, pc, kind)
                else:
                    edges[key] = (first_n, first_a, pc, 'smooth')
    out = []
    for (ob, a, b), (_, _, _, kind) in edges.items():
        if kind == 'edge':
            out.append((a, b, 'edge', 0.017, -0.0042, ob))
        elif kind == 'crevice':
            out.append((a, b, 'crevice', 0.022, -0.0026, ob))
        elif kind == 'open':
            out.append((a, b, 'open', 0.015, -0.0032, ob))
    return out


def _relief(pos, nrm, obj, paint, features):
    """Sample nearby edge/mark segments, in spatial bins rather than testing
    every texel on the hull for every bolt. Padded texels get the same profile.
    Returns (height, ink, chip, crevice, bolt_wear).
    """
    edge = np.zeros(len(pos), np.float32)
    detail = np.zeros_like(edge)
    ink = np.zeros_like(edge)
    chip = np.zeros_like(edge)
    crevice = np.zeros_like(edge)
    bolt_wear = np.zeros_like(edge)
    ids = np.flatnonzero(paint)
    if not len(ids) or not features:
        return edge, ink, chip, crevice, bolt_wear
    cell = 0.22
    ijk = np.floor(pos[ids] / cell).astype(np.int32)
    lo = ijk.min(0)
    hi = ijk.max(0)
    dims = tuple(hi - lo + 1)
    keys = np.ravel_multi_index((ijk - lo).T, dims)
    order = np.argsort(keys)
    ids = ids[order]
    bins, starts = np.unique(keys[order], return_index=True)
    buckets = dict(zip(bins, np.split(ids, starts[1:])))
    for a, b, kind, r, h, oi in features:
        a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
        if r <= 0 or kind not in ('bolt', 'seam', 'edge', 'crevice', 'open'):
            raise ValueError(f'invalid relief feature: {kind}, radius={r}')
        d = b - a
        d2 = max(float(d @ d), 1e-12)
        seg_len = float(np.sqrt(d2))
        reach = r * (1.35 if kind == 'bolt' else 1.0)
        low = np.maximum(lo, np.floor((np.minimum(a, b) - reach) / cell).astype(int))
        high = np.minimum(hi, np.floor((np.maximum(a, b) + reach) / cell).astype(int))
        for key in product(*(range(i, j + 1) for i, j in zip(low - lo, high - lo))):
            ix = buckets.get(np.ravel_multi_index(key, dims))
            if ix is None:
                continue
            if oi is not None:
                ix = ix[obj[ix] == oi]
                if not len(ix):
                    continue
            q = pos[ix] - a
            along = np.clip(np.einsum('ij,j->i', q, d) / d2, 0.0, 1.0)
            off = q - along[:, None] * d
            t = np.linalg.norm(off, axis=1) / r
            if kind == 'edge':
                m = np.maximum(1.0 - t, 0.0)
                edge[ix] = np.minimum(edge[ix], h * m * m)
                chip[ix] = np.maximum(chip[ix], m * m)
            elif kind == 'crevice':
                m = np.maximum(1.0 - t, 0.0)
                edge[ix] = np.minimum(edge[ix], h * m * m)
                crevice[ix] = np.maximum(crevice[ix], m * m)
            elif kind == 'open':
                m = np.maximum(1.0 - t, 0.0)
                edge[ix] = np.minimum(edge[ix], h * m * m)
                crevice[ix] = np.maximum(crevice[ix], 0.45 * m * m)
            elif kind == 'seam':
                # Rippled TIG/MIG weld bead (~16mm puddle pitch) + subtle heat-affected toe shadow.
                profile = 1.0 - _step(0.0, 1.0, t)
                ripple = 0.80 + 0.20 * np.sin(along * (seg_len * (2.0 * np.pi / 0.016)))
                toe = np.exp(-((t - 0.92) / 0.24) ** 2)
                detail[ix] += h * 1.25 * profile * ripple - 0.0007 * toe
                ink[ix] = np.maximum(ink[ix], 0.14 * profile + 0.18 * toe)
            else:
                # Hexagonal bolt head inside a recessed circular washer groove.
                nn = nrm[ix]
                ref = np.where(np.abs(nn[:, 1:2]) < 0.9, np.array([[0.0, 1.0, 0.0]], np.float32),
                               np.array([[1.0, 0.0, 0.0]], np.float32))
                tu = np.cross(ref, nn)
                tu /= np.maximum(np.linalg.norm(tu, axis=1, keepdims=True), 1e-6)
                tv = np.cross(nn, tu)
                ang = np.arctan2(np.einsum('ij,ij->i', off, tv), np.einsum('ij,ij->i', off, tu))
                # Six-sided hex radius modulation: crisp flat-topped bolt head + recessed washer seat.
                hex_t = t * (0.93 + 0.095 * np.cos(6.0 * ang))
                head = 1.0 - _step(0.68, 0.94, hex_t)
                washer = np.exp(-((t - 1.06) / 0.16) ** 2)
                detail[ix] += h * 1.25 * head - 0.0014 * washer
                ink[ix] = np.maximum(ink[ix], 0.28 * washer + 0.10 * 4.0 * head * (1.0 - head))
                bolt_wear[ix] = np.maximum(bolt_wear[ix], head * _step(0.45, 0.82, hex_t))
    return edge + detail, ink, chip, crevice, bolt_wear


# Rest-pose samples, not UV islands: neighbouring plates meet at the same
# phase. Staggered ovals grow/shrink along their rows instead of repeating a tile.
# For cubic smoothstep, t=.1958001 and .8041999 give 10 and 90 percent.
# This half-width gives .050 metres *between* those levels, not full support.
_T10_EDGE = .050 / (2*(.8041999-.1958001))


def _type10_bands(rng):
    # A sequence of actual band lengths, not z divided by a varying pitch
    # (which would make the phase jump or even run backwards). Keep the
    # extrema as well as the mean exactly, then shuffle the order per body.
    t = np.linspace(-1., 1., 32)
    pitch = np.linspace(.72, 1.35, len(t))
    pitch -= (pitch.mean()-1.)*(1-t*t)/np.mean(1-t*t)
    rng.shuffle(pitch)
    edges = np.r_[0., np.cumsum(2.25*pitch)]
    phases = rng.uniform(0., 2*np.pi, (len(t), 2))
    widths = rng.permutation(np.linspace(-1., 1., len(t)))
    return edges, phases, widths, rng.uniform(0., edges[-1])


def _type10_coords(pos, bands, scale):
    """Distances in pattern metres from bent band centrelines, and local duty controls."""
    edges, phases, widths, shift = bands
    x, y, z = (pos/scale).T
    y = y-1.55
    lean = .45*np.tanh(x/.65)
    u = z-.36*x-lean*y+shift
    u = np.remainder(u, edges[-1])
    i = np.minimum(np.searchsorted(edges, u, side='right')-1, len(widths)-1)
    period = edges[i+1]-edges[i]
    d = u-edges[i]-.5*period
    # Bend the centreline, not the pixel mask. Integrate a local heading
    # perturbation: sinusoidal slope components with wavelengths 1.2..2 m.
    # Mix phases per band to avoid a repeating family of parallel curves.
    v = y+.55*x
    k1, k2 = 2*np.pi/1.90, 2*np.pi/1.28
    p1, p2 = k1*v+phases[i,0], k2*v+phases[i,1]
    wave = .73*np.sin(p1)+.27*np.sin(p2)
    # Piecewise amplitude maps [-1,+1] to the slope deltas for [-18,+16]
    # around the local side heading. Use its antiderivative (the asymmetric
    # endpoints differ little, so a midpoint and half-range suffice).
    theta = np.arctan(lean)
    slope_lo = np.tan(theta-np.deg2rad(18.))-lean
    slope_hi = np.tan(theta+np.deg2rad(16.))-lean
    bias=(slope_hi+slope_lo)*.5; amp=(slope_hi-slope_lo)*.5
    primitive=-.73*np.cos(p1)/k1-.27*np.cos(p2)/k2
    d -= bias*v + amp*primitive
    # Gradient of d in world coordinates (scale cancels for metres/metre).
    dlean = .45/.65*(1-np.tanh(x/.65)**2)
    dt = dlean/(1+lean*lean)
    dlo = dt/np.cos(theta-np.deg2rad(18.))**2-dlean
    dhi = dt/np.cos(theta+np.deg2rad(16.))**2-dlean
    slope = bias+amp*wave
    dx = -.36-dlean*y-.55*slope-.5*(dlo+dhi)*v-.5*(dhi-dlo)*primitive
    dy = -lean-slope
    # Duty varies by band and gently along it. The bounded mapping in
    # _type10_mix keeps the calibrated widths inside [.28,.58] of pitch.
    vphase=2*np.pi*v/3.4+phases[i,1]
    width_key=1.45*widths[i]+.68*np.sin(vphase)
    dw=.68*(2*np.pi/3.4)*np.cos(vphase)
    return d, period, width_key, dx, dy, dw


def _type10_mix(coords, offset, scale):
    d, period, key, dx, dy, dw = coords
    f=1/(1+np.exp(-(key+offset)))
    half=.5*period*(.28+.30*f)
    deriv=.15*period*f*(1-f)*dw
    sign=np.sign(d)
    grad=np.sqrt((.55*deriv-sign*dx)**2+(deriv-sign*dy)**2+1)
    distance=(half-np.abs(d))*scale/grad
    return _step(-_T10_EDGE, _T10_EDGE, distance)


def _type10(pos, obj, painted, sc, tris, zone_ids, labels):
    """Area-calibrated hull and turret fields, with a single borrowed cheek colour on the tube."""
    fraction=float(sc.get('brown_fraction',.42)); scale=float(sc['scale'])
    if not .35<=fraction<=.55:
        raise ValueError('type10 brown_fraction must be in [.35,.55]')
    rng=np.random.default_rng(sc['seed']); fields=[_type10_bands(rng) for _ in range(2)]
    kind=np.array([2 if n=='gun_shell' else 1 if n=='turret_shell' else 0 for n in labels],np.int8)
    anchor=np.array([sc.get('cheek_anchor',(.30,1.98,2.23))]); root=_type10_coords(anchor,fields[1],scale)
    cross=sc.get('gun_crossing_z',4.18); gx,gy=sc.get('gun_oblique',(.37,.30)); axis_y=sc.get('bore_y',1.97)
    def prepare(points, owners):
        out=[]
        for k in range(3):
            idx=np.flatnonzero(owners==k)
            if not len(idx): continue
            pp=points[idx]
            if k==2:
                # Signed metre distance to ONE oblique plane, independent of sleeves.
                dist=(pp[:,2]-cross-gx*pp[:,0]-gy*(pp[:,1]-axis_y))/np.sqrt(1+gx*gx+gy*gy)
                data=_step(-_T10_EDGE,_T10_EDGE,dist)
            else:
                data=_type10_coords(pp,fields[k],scale)
            out.append((idx,k,data))
        return out

    def mix(n,groups,offset):
        values=np.empty(n,np.float32); cheek=_type10_mix(root,offset,scale)[0]
        for idx,k,data in groups:
            values[idx]=cheek+(1-2*cheek)*data if k==2 else _type10_mix(data,offset,scale)
        return values

    olive,brown=_rgb(sc['base']),_rgb(sc['brown'])
    base=np.empty((len(pos),3),np.float32); base[:]=olive
    if not painted.any(): return base
    # Uniform samples per square metre, INCLUDING the flexible painted drops.
    sel=np.isin(tris[3],zone_ids); q=tris[0][sel]; owners=kind[tris[4][sel]]
    area=.5*np.linalg.norm(np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]),axis=1)
    valid=area>0; q=q[valid]; owners=owners[valid]; cdf=np.cumsum(area[valid],dtype=np.float64)
    if not len(cdf): raise ValueError('painted texels but no painted area')
    count=131072; arng=np.random.default_rng(1979)
    tickets=(np.arange(count)+arng.random(count))*(cdf[-1]/count); ii=np.searchsorted(cdf,tickets)
    tri=q[ii]; a=np.sqrt(arng.random((count,1))); b=arng.random((count,1))
    samples=tri[:,0]*(1-a)+a*((1-b)*tri[:,1]+b*tri[:,2])
    groups=prepare(samples,owners[ii]); lo,hi=-16.,16.
    # Solve for the realised colour share after feathering, not a percentile
    # of unweighted atlas pixels. Gun-root inheritance is inside this solve.
    for _ in range(24):
        mid=(lo+hi)*.5; share=mix(count,groups,mid).mean(dtype=np.float64)
        if share<fraction: lo=mid
        else: hi=mid
    offset=(lo+hi)*.5
    share=mix(count,groups,offset).mean(dtype=np.float64)
    print(f'CAMO type10 paint_m2={cdf[-1]:.2f} brown_target={fraction:.3f} brown_area={share:.3f} edge10_90_m=.050')
    ids=np.flatnonzero(painted)
    for j in range(0,len(ids),65536):
        ix=ids[j:j+65536]; alpha=mix(len(ix),prepare(pos[ix],kind[obj[ix]]),offset)
        base[ix]=_mix(olive,brown,alpha)
    return base


def noise(p, seed=0, n=32):
    """smooth value noise 0..1 at the points p (N, 3), one lump a unit; the same for whoever asks with the same seed"""
    lattice = np.random.default_rng(seed).random((n, n, n), dtype=np.float32)
    cell = np.floor(p).astype(np.int32)
    t = p - cell
    t = (t * t * (3 - 2 * t)).astype(np.float32)
    out = np.zeros(len(p), np.float32)
    for i, j, k in product((0, 1), repeat=3):
        w = (t[:, 0] if i else 1 - t[:, 0]) * (t[:, 1] if j else 1 - t[:, 1]) * (t[:, 2] if k else 1 - t[:, 2])
        out += w * lattice[(cell[:, 0] + i) % n, (cell[:, 1] + j) % n, (cell[:, 2] + k) % n]
    return out


def weather(base, rough, pos, nrm, visibility, glass, dust, amount=1.0, low=1.0, seed=3):
    """What a year in the open does to a tank's paint, in place (base linear, rough): the paint fades unevenly and is bleached where it
    looks at the sky, rain runs down the steep plates in dusty and in dark streaks from wherever something stands proud, dust lies on
    what is level and in every corner, dried mud is thrown up over the running gear and as high as the skirts (`low` scales the mud).
    An even coat with two colours is a model kit's."""
    x, y, z = pos.T
    up = np.clip(nrm[:, 1], 0, 1)
    steep = np.clip(1.15 - 1.6 * np.abs(nrm[:, 1]), 0, 1)
    broad, middle, small = noise(pos * 0.9, seed), noise(pos * 3.1, seed + 1), noise(pos * 13.0, seed + 2)
    take = ~glass
    # faded and stained
    level = 1 + amount * (0.30 * (broad - 0.5) + 0.26 * (middle - 0.5) + 0.14 * (small - 0.5))
    base *= np.where(take, level, 1)[:, None]
    luma = base @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    pale = amount * take * (0.08 + 0.12 * up) * _step(0.30, 0.75, 0.6 * broad + 0.4 * middle)
    base[:] = _mix(base, (luma * 1.25 + 0.012)[:, None] * np.array([1.05, 1.0, 0.92], np.float32), pale)
    # rain: along the plate finely divided, down it long
    along = np.where(np.abs(nrm[:, 0]) > np.abs(nrm[:, 2]), z, x)
    down = np.column_stack([along * 26, y * 1.3, np.where(np.abs(nrm[:, 0]) > np.abs(nrm[:, 2]), 3.7, 9.2)])
    fine, wide = noise(down, seed + 3), noise(down * np.array([0.42, 0.8, 1]), seed + 4)
    runs = steep * _step(0.45, 0.70, middle * 0.5 + broad * 0.5) * take
    base[:] = _mix(base, dust, amount * 0.30 * runs * _step(0.55, 0.85, fine))
    base *= (1 - amount * 0.34 * steep * take * _step(0.56, 0.84, wide) * _step(0.35, 0.75, 1 - broad))[:, None]
    # dust on what is level, in the corners and towards the ground
    lies = take * np.clip((0.05 + 0.17 * _step(0.35, 0.8, 0.5 * middle + 0.5 * small)) * up + 0.55 * (1 - visibility) * (0.4 + 0.6 * up)
                          + 0.20 * (1 - _step(0.5, 1.3, y)) * (0.4 + 0.6 * middle), 0, 0.8)
    base[:] = _mix(base, dust, amount * 0.55 * lies)
    # mud: spots getting closer and larger towards the ground
    high = _step(1.25, 0.25, y)
    spots = _step(0.88 - 0.52 * high, 0.98 - 0.50 * high, 0.55 * small + 0.45 * noise(pos * 31.0, seed + 5) + 0.22 * middle)
    mud = np.clip(low * amount * take * high * spots, 0, 1) * 0.62
    base[:] = _mix(base, dust * np.array([0.34, 0.32, 0.30], np.float32), mud)
    rough[:] = np.where(take, np.clip(rough + (0.95 - rough) * np.clip(0.7 * lies + mud + 0.4 * pale, 0, 1) * amount, 0.05, 0.97), rough)
    return np.clip(lies * 0.6 + mud, 0, 1)


_PICTURES = Path(__file__).resolve().parents[1] / 'textures' / 'tanks'


def lettering(base, pos, nrm, take, mark):
    """Paint through a stencil: picture (../textures/tanks/<picture>.png, `mark_pictures.py`), centre, height, and which way the plate looks
    (face 'front', 'rear', 'left' = +X, 'right'); read from outside on every side. `slab`: how far from the centre along that way."""
    image = bpy.data.images.load(str(_PICTURES / (mark['picture'] + '.png')), check_existing=True)
    image.colorspace_settings.name = 'Non-Color'
    w, h = image.size
    ink = np.empty(w * h * image.channels, np.float32)
    image.pixels.foreach_get(ink)
    ink = ink.reshape(h, w, -1)[..., 0]
    axis, sign, across, turn = {'front': (2, 1, 0, 1), 'rear': (2, -1, 0, -1), 'left': (0, 1, 2, -1), 'right': (0, -1, 2, 1)}[mark['face']]
    c, tall = np.asarray(mark['center'], np.float32), float(mark['height'])
    ids = np.flatnonzero(take & (nrm[:, axis] * sign > 0.25) & (np.abs(pos[:, axis] - c[axis]) < mark.get('slab', 0.25)))
    u = turn * (pos[ids, across] - c[across]) / (tall * w / h) + 0.5
    v = (pos[ids, 1] - c[1]) / tall + 0.5
    ok = (u > 0) & (u < 1) & (v > 0) & (v < 1)
    ids, u, v = ids[ok], u[ok] * w - 0.5, v[ok] * h - 0.5
    i, j = np.clip(np.floor(u).astype(int), 0, w - 2), np.clip(np.floor(v).astype(int), 0, h - 2)
    fu, fv = np.clip(u - i, 0, 1), np.clip(v - j, 0, 1)
    a = (ink[j, i] * (1 - fu) + ink[j, i + 1] * fu) * (1 - fv) + (ink[j + 1, i] * (1 - fu) + ink[j + 1, i + 1] * fu) * fv
    if 'ground' in mark:  # (the plate the letters stand on, a third of their height wider all round)
        side, foot = 0.35 * h / w, 0.35
        on = np.flatnonzero(take & (nrm[:, axis] * sign > 0.25) & (np.abs(pos[:, axis] - c[axis]) < mark.get('slab', 0.25))
                            & (np.abs(pos[:, across] - c[across]) < tall * w / h * (0.5 + side)) & (np.abs(pos[:, 1] - c[1]) < tall * (0.5 + foot)))
        base[on] = _rgb(mark['ground'])
    if not len(ids) or a.max() < 0.5:
        raise ValueError(f'no plate under the lettering {mark["picture"]} ({len(ids)} texels)')
    base[ids] = _mix(base[ids], _rgb(mark.get('colour', '#d6d6cb')), 0.93 * a)
    print(f'LETTERING {mark["picture"]} texels={len(ids)}')


# Five-row stencil, most significant bit at the reader's left.
_DIGITS = ((7,5,5,5,7), (2,6,2,2,7), (7,1,7,4,7), (7,1,7,1,7),
           (5,5,7,1,1), (7,4,7,1,7), (7,4,7,5,7), (7,1,2,2,2),
           (7,5,7,5,7), (7,5,7,1,7))


def _stencils(base, pos, obj, labels, painted, markings):
    for mark in markings:
        if 'picture' in mark:
            continue
        face = mark['face']
        if face not in ('front', 'rear'):
            raise ValueError('stencil face must be front or rear')
        text = mark.get('text', '92-0417')
        if not text or any(c not in '0123456789-' for c in text):
            raise ValueError('stencil text accepts only digits and hyphens')
        h = float(mark['height'])
        depth = float(mark.get('depth', h))
        if not (h > 0 and depth > 0):
            raise ValueError('stencil height and depth must be positive')
        cx, cy, cz = mark['center']
        name = mark.get('object', 'hull_shell')
        take = painted & np.isin(obj, [i for i, n in enumerate(labels) if n == name])
        cell = h/5
        sign = 1 if face == 'front' else -1
        if 'normal' in mark:
            n=np.array(mark['normal'],float); n/=np.linalg.norm(n)
            right=np.array(mark.get('right',(sign,0,0)),float); right-=n*(right@n); right/=np.linalg.norm(right)
            up=np.cross(n,right); ids=np.flatnonzero(take); rel=pos[ids]-np.array((cx,cy,cz),np.float32)
            xx=rel@right; yy=rel@up; slab=np.abs(rel@n)<=mark.get('depth',.012)
            width=mark.get('width',(4*len(text)-1)*cell)
            ok=slab & (abs(xx)<=width/2) & (abs(yy)<=h/2)
            ids=ids[ok]; col=np.floor((xx[ok]/width+.5)*(4*len(text)-1)).astype(int)
            row=np.floor((.5-yy[ok]/h)*5).astype(int)
        else:
            ids = np.flatnonzero(take & (abs(pos[:, 2] - cz) <= depth) & (abs(pos[:, 1] - cy) <= h/2))
            col = np.floor(sign*(pos[ids, 0]-cx)/cell + (4*len(text)-1)/2).astype(int)
            row = np.floor((cy-pos[ids, 1])/cell + 2.5).astype(int)
        glyphs = np.array([_DIGITS[int(c)] if c != '-' else (0,0,7,0,0) for c in text])
        inside = (col >= 0) & (col < 4*len(text)-1) & (col%4 < 3) & (row >= 0) & (row < 5)
        col, row, ids = col[inside], row[inside], ids[inside]
        bits = glyphs[col//4, row] & (4 >> (col%4))
        base[ids[bits != 0]] = _rgb(mark.get('colour', '#DAD9C8'))


def _zone_style(mat, colour):
    p = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat.use_nodes else None
    rgb = p.inputs['Base Color'].default_value if p else mat.diffuse_color
    rough = p.inputs['Roughness'].default_value if p else mat.roughness
    metal = p.inputs['Metallic'].default_value if p else mat.metallic
    return (_rgb(colour) if colour is not None else np.asarray(rgb[:3], np.float32), rough, metal)


def _hull_maps(tris, raster, ao, sc, names, marks, ppm, labels=(), styles=None, markings=()):
    fill = raster['fill']
    pos = raster['pos'][fill]
    nrm = raster['nrm'][fill]
    x, y, z = pos.T
    nx, ny, nz = nrm.T
    zone = raster['zone'][fill]
    zones = tris[-1]

    def zone_id(key):
        name = names.get(key, key)
        return zones.index(name) if name in zones else -2

    # Broad swathes climbing from skirt to deck. Warp in three dimensions so
    # the colours meet at plate corners and across separately packed parts.
    s = float(sc['scale'])
    if s <= 0:
        raise ValueError('camo scale must be positive')
    obj = raster['obj'][fill]
    pid = zone_id('tank_paint')
    painted = zone == pid
    type10 = sc.get('pattern', 'legacy') == 'type10'
    mod_only = (not type10 and sc.get('base', '').lower() == '#ffffff'
                and sc.get('green', '').lower() == '#ffffff' and sc.get('brown', '').lower() == '#ffffff')
    if type10:
        drop_id=zone_id('camo_drop'); drops=zone==drop_id
        base = _type10(pos,obj,painted|drops,sc,tris,(pid,drop_id),labels)
        base[drops] *= sc.get('drop_gain',.80)
        if 'drop_camo' in sc:  # black rubber, the paint on it worn to patches
            q = pos[drops]
            worn = 1 - sc['drop_camo'] * _step(.40, .66, .6 * noise(q * 2.3, 41) + .4 * noise(q * 9., 42)) * _step(.38, .74, y[drops])
            base[drops] = _mix(base[drops], _rgb('#2a2b2a'), worn)
    else:
        phase = np.random.default_rng(sc['seed']).uniform(-np.pi, np.pi, 4)
        u, v, w = x / s, y / s, z / s
        wave = np.sin(2.25*w + 1.45*v + 0.85*u + phase[0] + 1.25*np.sin(1.5*u - 1.1*v + phase[1]))
        wave += 0.60*np.sin(2.4*u - 1.65*v + 1.2*w + phase[2]) + 0.16*np.sin(4.4*w - 3*v + phase[3])
        olive = _rgb(sc['base'])
        base = _mix(olive, _rgb(sc['green']), 1 - _step(-0.10, 0.02, wave))
        base = _mix(base, _rgb(sc['brown']), _step(-0.015, 0.115, wave))
    rough = np.full(len(x), 0.74, np.float32)
    metal = np.full(len(x), 0.06, np.float32)
    for key, (colour, r, m) in PLAIN.items():
        take = zone == zone_id(key)
        base[take], rough[take], metal[take] = _rgb(colour), r, m

    glass_mask = zone == zone_id('glass_dark')
    steel_mask = zone == zone_id('steel')
    rubber_mask = zone == zone_id('rubber')
    recess_mask = zone == zone_id('recess')
    # Anti-reflective crisp optical glass coating.
    rough[glass_mask] = 0.08
    metal[glass_mask] = 0.28

    if type10:
        discs = [i for i, n in enumerate(labels) if n.startswith('disc_')]
        base[rubber_mask] = _rgb('#34372F')
        base[rubber_mask & np.isin(obj, discs)] = _rgb('#2C2E29')
    for key, (rgb, r, m) in (styles or {}).items():
        take = zone == zone_id(key)
        if not (type10 and key=='camo_drop'):
            base[take] = rgb
        rough[take], metal[take] = r, m

    features = _plate_edges(tris, pid)
    for mark in marks:
        kind = mark['kind']
        if kind not in ('bolt', 'seam'):
            raise ValueError(f'unknown mark kind: {kind}')
        features.append((mark['a'], mark['b'], kind, mark['radius'], mark['height'], None))
    height, ink, chip_edge, crevice, bolt_wear = _relief(pos, nrm, obj, painted, features)

    # Multi-scale Rolled Homogeneous Armor (RHA) / cast steel micro-texture in world metres.
    mill_wave = (np.sin(14.0*x + 9.5*z + 6.0*y) * np.sin(11.5*z - 13.0*x + 7.5*y))
    rha_grain = (np.sin(67.0*x + 41.0*z - 29.0*y) * np.sin(59.0*z - 53.0*x + 37.0*y)
                 + 0.55 * np.sin(127.0*x - 89.0*z + 73.0*y) * np.sin(113.0*y + 97.0*z - 61.0*x))
    fine_grit = np.sin(157.0*x + 131.0*z - 109.0*y) * np.sin(149.0*z - 137.0*x + 123.0*y)
    # Apply subtle rolled-steel waviness and fine cast grain to painted armor & bare steel.
    armor_or_steel = painted | steel_mask
    height[armor_or_steel] += (0.00024 * mill_wave[armor_or_steel]
                               + 0.00013 * rha_grain[armor_or_steel]
                               + 0.00007 * fine_grit[armor_or_steel])
    rough[painted] += 0.032 * mill_wave[painted] + 0.022 * rha_grain[painted]
    rough[steel_mask] = np.clip(rough[steel_mask] + 0.08 * rha_grain[steel_mask] - 0.06, 0.30, 0.68)
    metal[steel_mask] = np.clip(metal[steel_mask] + 0.05, 0.0, 0.94)
    # Subtle micro-pebble grain on rubber tyres, skirts and mantlet boots.
    height[rubber_mask] += 0.00016 * fine_grit[rubber_mask]
    rough[rubber_mask] = np.clip(rough[rubber_mask] + 0.03 * rha_grain[rubber_mask], 0.84, 0.96)

    # Anti-slip / non-skid CARC deck grit coating on upper horizontal hull & turret roof walkways.
    disc_objs = [i for i, n in enumerate(labels) if n.startswith('disc_')]
    is_disc = np.isin(obj, disc_objs) if disc_objs else np.zeros(len(obj), bool)
    deck_zone = painted & (~is_disc) & (ny > 0.78) & (y > 1.05) & (chip_edge < 0.25) & (crevice < 0.35)
    if np.any(deck_zone):
        grit_patch = _step(-0.20, 0.30, np.sin(3.4*x[deck_zone] + 1.2*z[deck_zone]) * np.cos(2.7*z[deck_zone] - 1.5*x[deck_zone]) + 0.45)
        antislip = grit_patch * (0.65 + 0.35 * np.abs(fine_grit[deck_zone]))
        height[deck_zone] += 0.00046 * fine_grit[deck_zone] * grit_patch
        rough[deck_zone] = np.clip(rough[deck_zone] + 0.18 * grit_patch, 0.0, 0.96)
        metal[deck_zone] *= (1.0 - 0.75 * grit_patch)
        base[deck_zone] *= (1.0 - 0.065 * antislip)[:, None]

    if type10 or 'rack_mesh' in (styles or {}):
        rack = zone == zone_id('rack_mesh')
        # A continuous horizontal coordinate around axis-aligned rack corners.
        # Draw both diagonals into the opaque panel, with a raised wire profile.
        side = x[rack] + z[rack]
        up = 1.35*y[rack]
        pitch = 0.11
        wire_dist = np.minimum(abs(((side+up)/pitch + 0.5) % 1 - 0.5),
                               abs(((side-up)/pitch + 0.5) % 1 - 0.5))
        wire = 1 - _step(0.045, 0.16, wire_dist)
        base[rack] *= (0.32 + 0.95*wire)[:, None]
        height[rack] += 0.003*wire
    _stencils(base, pos, obj, labels, painted, markings)
    for mark in markings:
        if 'picture' in mark:
            lettering(base, pos, nrm, np.isin(zone, [zone_id(k) for k in mark.get('zones', ('tank_paint',))])
                      & np.isin(obj, [i for i, n in enumerate(labels) if n == mark.get('object', 'hull_shell')]), mark)

    visibility = ao[fill]
    # Deeper sky-occlusion / crevice AO so turret rings, vision blocks, sponsons & wheel dishes pop.
    crevice_ao = np.clip(np.power(np.clip(visibility, 0.0, 1.0), 1.22) * (1.0 - 0.32 * crevice) * (1.0 - 0.35 * ink), 0.10, 1.0)

    # Subtle edge-wear metallic chipping on exposed convex armor corners & hatches + bolt crowns.
    wear_noise = (0.52 + 0.32 * np.sin(23.0*x + 17.0*z - 19.0*y)
                  + 0.24 * np.sin(49.0*z - 43.0*x + 31.0*y)
                  + 0.18 * rha_grain)
    exposed_chip = np.clip(chip_edge * _step(0.42, 0.80, wear_noise) * _step(0.35, 0.75, visibility), 0.0, 1.0)
    metal_chip = np.maximum(exposed_chip * 0.85, bolt_wear * 0.70)
    chip_sel = painted & (metal_chip > 0.01)
    if np.any(chip_sel):
        w_chip = metal_chip[chip_sel]
        if mod_only:
            base[chip_sel] *= (1.0 + 0.18 * w_chip)[:, None]
        else:
            bare_steel = _rgb('#83867f')
            base[chip_sel] = _mix(base[chip_sel], bare_steel, 0.72 * w_chip)
        rough[chip_sel] = rough[chip_sel] * (1.0 - 0.52 * w_chip) + 0.34 * (0.52 * w_chip)
        metal[chip_sel] = np.clip(metal[chip_sel] + 0.68 * w_chip, 0.0, 0.86)

    # Engine-deck exhaust soot, oil grime streaks & subtle muzzle blast carbon.
    cloud = np.sin(5.3*x + 2.6*z) * np.sin(4.1*y - 3.5*z + np.sin(5*x))
    streak = 0.5 + 0.5 * np.sin(13.5*x + 1.8*np.sin(2.4*z)) * np.cos(1.7*z + 7.0*x)
    rear_deck = (~glass_mask) & (~is_disc) & (z < -1.35) & (y > 1.05) & (np.abs(x) < 1.55)
    if np.any(rear_deck):
        deck_weight = _step(-1.35, -2.55, z[rear_deck]) * (0.45 + 0.55 * np.clip(ny[rear_deck], 0.0, 1.0)
                                                            + 0.65 * np.clip(-nz[rear_deck], 0.0, 1.0))
        soot = np.clip(deck_weight * (0.35 + 0.65 * streak[rear_deck]) * (0.55 + 0.45 * (1.0 - visibility[rear_deck])), 0.0, 1.0)
        base[rear_deck] *= (1.0 - 0.30 * soot)[:, None]
        rough[rear_deck] = np.clip(rough[rear_deck] + 0.08 * soot, 0.0, 0.96)
    gun_objs = [i for i, n in enumerate(labels) if n == 'gun_shell']
    if gun_objs:
        gun_sel = np.isin(obj, gun_objs) & (~glass_mask)
        if np.any(gun_sel):
            mz = float(z[gun_sel].max())
            blast = _step(mz - 0.50, mz - 0.02, z[gun_sel]) * (0.75 + 0.25 * streak[gun_sel])
            base[gun_sel] *= (1.0 - 0.34 * blast)[:, None]
            rough[gun_sel] = np.clip(rough[gun_sel] + 0.10 * blast, 0.0, 0.96)

    # Road dust rising from lower hull + dried mud splatter along lower skirts/running gear.
    dust_str = float(sc['dust_strength'])
    ledge_dust = 0.18 * np.clip(ny, 0.0, 1.0) * (1.0 - _step(0.60, 2.35, y))
    crevice_dust = 0.22 * (1.0 - visibility) * (1.0 - _step(0.40, 2.10, y))
    dirt = np.clip(dust_str * ((1.0 - _step(0.24, 1.72, y)) * (0.78 + 0.22 * cloud) + ledge_dust + crevice_dust), 0.0, 1.0)
    splatter = _step(0.20, 0.78, 0.5 + 0.35 * cloud + 0.25 * np.sin(29.0*z + 19.0*y) * np.sin(23.0*x - 17.0*z))
    mud = np.clip(dust_str * 1.35 * (1.0 - _step(0.18, 0.80, y)) * splatter, 0.0, 0.85)
    dirt[glass_mask] = 0.0
    mud[glass_mask] = 0.0
    if type10 and np.any(drops):
        # Keep mudflaps, tyres and the stowage bag out of the skirt treatment.
        seams=np.asarray(sc.get('drop_seams',(1.,-1.))); feet=np.asarray(sc.get('drop_bottom',(.30,)))
        panel=np.clip(np.searchsorted(-seams[1:],-z[drops]),0,len(feet)-1)
        low,high=sc.get('drop_dirt',(.10,.30)); top=sc.get('drop_top',.765)
        dirt[drops]=low+(high-low)*(1-_step(feet[panel],top,y[drops]))
        mud[drops] *= 0.55

    dust_col = _rgb(sc['dust'])
    mud_col = dust_col * 0.54
    base = _mix(base, dust_col, dirt)
    base = _mix(base, mud_col, mud * 0.72)
    height += 0.00048 * mud * (0.5 + 0.5 * fine_grit)
    base *= ((1.0 + 0.032*cloud + 0.014*rha_grain) * (1.0 - ink) * (1.0 - 0.16*crevice) * (0.78 + 0.22*crevice_ao))[:, None]
    total_grime = np.clip(dirt + mud * 0.75, 0.0, 1.0)
    weathered_rough = np.clip(rough + (0.95 - rough) * total_grime, 0.06, 0.97)
    if type10: weathered_rough[drops]=rough[drops]
    if not mod_only and sc.get('weather', 1.0) > 0:
        black = base[drops].copy() if type10 and 'drop_camo' in sc else None
        settled = weather(base, weathered_rough, pos, nrm, visibility, glass_mask, dust_col, float(sc.get('weather', 1.0)), float(sc.get('mud', 1.0)), sc['seed'])
        if black is not None:  # (rubber sheds what dries on it at every bump: with the hull's dust the flaps were as tan as its paint)
            base[drops] = _mix(black, base[drops], np.full(len(black), 0.35, np.float32))
        metal = metal * (1.0 - 0.9 * settled)
    orm = np.column_stack([crevice_ao, weathered_rough, np.clip(metal * (1.0 - total_grime), 0.0, 1.0)])

    def sheet(a, background):
        out = np.full(fill.shape + a.shape[1:], background, np.float32)
        out[fill] = a
        return out

    normal = JA.normal_from_height(sheet(height, 0), 1 / (ppm * len(fill)))
    normal[~fill] = (0.5, 0.5, 1)
    return sheet(base, 0.1), sheet(orm, (1, 0.8, 0)), normal


def paint_tank(objects, mats, scheme, size, workdir, density=None, marks=None, *, markings=()):
    """Return the applied hull material. scheme overrides DEFAULT_SCHEME;
    density(object, material_name) is a relative UV density as in JA.unwrap.
    Mark a..b is a segment (a=b for a point bolt); height is signed metres.
    Build in the neutral pose, before posing/animating the exported model.

    scheme={'pattern': 'type10', 'brown_fraction': 0.42,
            'zones': {'amber_lens': None}} selects the two-colour skin.
    base/brown override its two swatches; scale multiplies the band dimensions.
    brown_fraction (.35.. .55) targets the fraction of physical painted area
    after feathering and before dust. camo_drop continues the hull mask on
    rubber; the turret has its own field. The tube inherits cheek_anchor colour
    up to a single oblique transition. Unpainted rubber uses the rubber zone. Assign rack_mesh
    to the opaque lower rack panel only (no alpha, geometry or UV overlay).
    zones maps optional material keys to None (input Principled swatch) or
    an sRGB hex override. Roughness/metallic use the input scalar defaults;
    linked textures aren't sampled. Type10 samples rack_mesh and amber_lens
    automatically when present. Existing lamp and belt shaders are kept.

    markings is independent of relief marks. Example (centres supplied by rig):
      markings=[dict(face='front', center=front_xyz, height=0.14),
                dict(face='rear', center=rear_xyz, height=0.14)]
    Height is full glyph height in metres. Both project onto tank_paint on
    object='hull_shell', in a +/- depth slab about center.z (depth defaults
    to height). Place centres on the intended plates. Optional text (digits
    and hyphens, default '92-0417') and colour (sRGB hex). Only albedo pixels
    change; the rear reads from the opposite direction. No decal meshes.
    """
    objects = [ob for ob in objects if ob.type == 'MESH' and len(ob.data.polygons)]
    names = {key: m.name for key, m in mats.mats.items()}
    keep = tuple(names.get(k, k) for k in KEEP)
    body, restore = [], []
    for ob in objects:
        me = ob.data
        keep_slots = {i for i, m in enumerate(me.materials) if m.name in keep}
        if all(p.material_index in keep_slots for p in me.polygons):
            continue  # in particular, do not unwrap the scrolling belts
        if me.users > 1:
            ob.data = me = me.copy()
        body.append(ob)
        if keep_slots and me.uv_layers.active:
            loops = [i for p in me.polygons if p.material_index in keep_slots for i in p.loop_indices]
            uv = me.uv_layers.active.data
            restore.append((me, [(i, uv[i].uv[:]) for i in loops]))
    if not body:
        raise ValueError('no hull faces to paint')
    options = scheme or {}
    pattern = options.get('pattern', 'legacy')
    if pattern not in ('type10', 'legacy'):
        raise ValueError(f'unknown camo pattern: {pattern}')
    swatches = dict(base='#485242', green='#485242', brown='#5E5545') if pattern == 'type10' else {}
    sc = {**DEFAULT_SCHEME, **swatches, **options}
    zones = dict(rack_mesh=None, amber_lens=None) if pattern == 'type10' else {}
    zones.update(sc.get('zones', {}))
    styles = {key: _zone_style(mats.mats[key], colour) for key, colour in zones.items()
              if key in mats.mats}
    bpy.context.view_layer.update()
    ppm = JA.unwrap(body, density=density, angle=52.0)
    try:
        tris = JA.triangles(body, skip=keep)
        # Sample AO on an intermediate atlas, casting against the complete vehicle,
        # including the belts. Floor is ground level in this coordinate frame.
        low = JA.raster(tris, max(1, min(640, size // 4)), pad=3)
        ao = JA.occlusion(JA.triangles(objects), low, reach=1.25, rays=28, floor=0.0)
        del low
        ao = JA.blur(JA.resize(ao, size), 1)
        raster = JA.raster(tris, size, pad=8 if size >= 4096 else 6)
        maps = _hull_maps(tris, raster, ao, sc, names, marks or (), ppm,
                          [ob.name for ob in body], styles, markings or ())
        files = _save(workdir, 'tank_', *maps)
    finally:
        # A mixed mesh can contain both atlas and scrolling faces. Its atlas
        # layer is UV0 now; put the original UVs back on only the latter faces.
        for me, saved in restore:
            uv = me.uv_layers.active.data
            for i, value in saved:
                uv[i].uv = value
    mat = JA.material('armor', files)
    # Workbench TEXTURE uses the active image node, not the Principled graph.
    mat.node_tree.nodes.active = next(n for n in mat.node_tree.nodes if getattr(n, 'image', None) == files['base'])
    mat.diffuse_color = K.srgb(sc['base'] if pattern == 'type10' else sc['green'])
    mats.mats['armor'] = mat
    JA.apply(body, mat, keep=keep)
    return mat


def _track_maps(rg, tile_links, metal_tint='#58554d'):
    if int(tile_links) != tile_links or tile_links < 1:
        raise ValueError('tile_links must be a positive integer')
    width, pitch = rg.track_width, rg.pitch
    if width <= 0 or pitch <= 0 or not 0 <= rg.pad_share <= 1 or rg.horns not in (1, 2) or rg.horn_width <= 0:
        raise ValueError('invalid track dimensions')
    size = 1024
    v, u = (np.indices((size, size), dtype=np.float32) + 0.5) / size
    # x across the shoe, y along one link, both measured from its centre.
    x = (u - 0.5) * width
    y = ((v * tile_links) % 1 - 0.5) * pitch
    ax, ay = abs(x), abs(y)
    aa = max(width, pitch * tile_links) / size

    def inside(signed_distance):
        return 1 - _step(-aa, aa, signed_distance)

    body = inside(np.maximum(ax - 0.476*width, ay - 0.438*pitch))
    # Cast steel grouser bars at fore/aft edges of each track shoe + recessed weight pockets.
    grouser = body * _step(0.30*pitch, 0.36*pitch, ay) * inside(ax - 0.44*width)
    pocket = body * inside(np.maximum(abs(ax - 0.39*width) - 0.036*width, ay - 0.22*pitch))
    # End connectors bridge the gap *between* links at the two margins, with hex retaining bolts.
    lug = inside(np.maximum(abs(ax - 0.42*width) - 0.050*width, 0.285*pitch - ay))
    pin_dx, pin_dy = ax - 0.42*width, pitch/2 - ay
    pin_r = np.hypot(pin_dx, pin_dy)
    pin_ang = np.arctan2(pin_dy, pin_dx)
    pin = inside(pin_r - 0.095*pitch)
    hex_bolt = inside(pin_r * (0.93 + 0.09 * np.cos(6.0 * pin_ang)) - 0.056*pitch)
    # Rounded rubber track pad with chamfered edge and transverse traction sipes.
    r = min(0.10*pitch, rg.pad_share*pitch*.18)
    px, py = ax - 0.33*width + r, ay - rg.pad_share*pitch/2 + r
    pad_dist = np.hypot(np.maximum(px, 0), np.maximum(py, 0)) + np.minimum(np.maximum(px, py), 0) - r
    pad = inside(pad_dist) * body if rg.pad_share else np.zeros_like(body)
    pad_bevel = np.clip(-pad_dist / max(0.018*width, aa*2.0), 0.0, 1.0) * pad
    # Crisp rubber pad sipes (dual centre groove + lateral chevron traction cuts) + perimeter recess.
    sipe_c = np.exp(-((ax / (0.018*width)) ** 2)) * inside(ay - 0.30*rg.pad_share*pitch)
    sipe_t = np.exp(-(((abs(ay) - 0.14*rg.pad_share*pitch) / (0.020*pitch)) ** 2)) * inside(ax - 0.28*width)
    sipes = np.clip(sipe_c + sipe_t, 0.0, 1.0) * pad_bevel
    pad_rim = np.exp(-((pad_dist / (0.014*width)) ** 2)) * body
    # Horn-root dirt + link-gap mud accumulation (integer V frequencies for seamless scrolling).
    horn_x = 0 if rg.horns == 1 else width * 0.442
    dirt = np.exp(-((ax - horn_x) / (rg.horn_width*0.72))**2) * _step(0.16*pitch, 0.46*pitch, ay)
    gap_mud = (1.0 - body) * 0.55 + 0.45 * pad_rim + 0.40 * pocket
    tau = 2*np.pi
    grain = np.sin(tau*(83*u + 47*v)) * np.sin(tau*(19*u - 31*v))
    fine = np.sin(tau*(173*u - 127*v)) * np.sin(tau*(139*u + 151*v))
    mottling = np.sin(tau*(7*u + 3*v) + 0.8*np.sin(tau*5*v))
    # Bright polished metal wear on grouser tips, end connector edges, and guide contact track.
    wear = np.clip((grouser * 0.85 + body * _step(0.34*pitch, 0.43*pitch, ay) * 0.65)
                   * (0.65 + 0.30*mottling) + 0.60 * hex_bolt, 0.0, 1.0)
    steel = np.maximum(body, lug)
    dirt_all = np.clip((dirt + 0.52 * gap_mud) * (0.75 + 0.25 * mottling), 0.0, 1.0)
    base = _mix(_rgb('#23221f'), _rgb(metal_tint), steel)
    base = _mix(base, _rgb('#a3a198'), np.maximum(wear, pin * 0.85))
    base = _mix(base, _rgb('#2f302e'), pad)
    base = _mix(base, _rgb('#1d1e1c'), sipes * 0.65)
    base = _mix(base, _rgb('#6d5e49'), dirt_all * (1.0 - 0.85*pad_bevel) * 0.68)
    base *= (1.0 + 0.055*grain + 0.030*fine + 0.042*mottling)[..., None]
    ao_t = np.clip(0.46 + 0.54*np.maximum(steel, pad) - 0.28*sipes - 0.22*pocket - 0.18*pad_rim, 0.20, 1.0)
    rough_t = np.clip(0.84 - 0.24*steel - 0.22*wear + 0.26*pad - 0.06*pad_bevel + 0.10*sipes + 0.10*dirt_all + 0.04*fine, 0.24, 0.97)
    metal_t = np.clip(steel * (0.78 + 0.18*wear) * (1.0 - pad) * (1.0 - 0.78*dirt_all), 0.0, 0.96)
    orm = np.stack([ao_t, rough_t, metal_t], axis=2)
    height = (0.0060*body + 0.0028*grouser - 0.0024*pocket + 0.0085*lug + 0.0022*pin + 0.0032*hex_bolt
              + 0.0125*pad_bevel - 0.0024*sipes - 0.0014*pad_rim + 0.00024*grain + 0.00014*fine)
    # One texel is not square in metres. Wrapped central differences keep
    # both tangent slopes continuous when the runtime scrolls V past 1.
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * size / (2*width)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * size / (2*pitch*tile_links)
    n = np.stack([-dx, -dy, np.ones_like(dx)], axis=2)
    return base, orm, 0.5 + 0.5*n / np.linalg.norm(n, axis=2, keepdims=True)


def _wire_track(mat, files, occlusion_group):
    nt = mat.node_tree
    p = nt.nodes['Principled BSDF']

    def tex(key):
        node = nt.nodes.new('ShaderNodeTexImage')
        node.image = files[key]
        node.extension = 'REPEAT'
        return node.outputs['Color']

    nt.links.new(tex('base'), p.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex('orm'), sep.inputs[0])
    nt.links.new(sep.outputs[1], p.inputs['Roughness'])
    nt.links.new(sep.outputs[2], p.inputs['Metallic'])
    group = nt.nodes.new('ShaderNodeGroup')
    group.node_tree = occlusion_group
    nt.links.new(sep.outputs[0], group.inputs['Occlusion'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tex('normal'), nm.inputs['Color'])
    nt.links.new(nm.outputs[0], p.inputs['Normal'])
    nt.nodes.active = next(n for n in nt.nodes if getattr(n, 'image', None) == files['base'])


def paint_tracks(mats, rg, workdir, tile_links=8, *, metal_tint='#58554d'):
    """Wire the same three 1024px images into both existing track materials.
    U spans track_width, V spans pitch * tile_links metres (= runtime trackV).
    pad_share is the rubber fraction of each pitch; widths and pitch in metres.
    metal_tint is the cast shoe's sRGB hex colour (use '#59564C' for Type10);
    rubber pads, worn edges and the scrolling UVs are unchanged.
    Returns the shared Blender images by key (base, orm, normal).
    """
    left, right = mats['track_l'], mats['track_r']
    files = _save(workdir, 'track_', *_track_maps(rg, tile_links, metal_tint))
    group = bpy.data.node_groups.get('glTF Material Output')
    if group is None:
        group = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        group.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    for mat in (left, right):
        _wire_track(mat, files, group)
    return files
