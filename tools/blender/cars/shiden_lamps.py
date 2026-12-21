"""
The FD3S's lamps: the pop-up headlamp pods (modelled raised, hinged on empties popup_l / popup_r that fold them
flush by their custom property popupClosed), the bumper's combination lamps (clear position lamp + amber
indicator), fog lamps in the intake's side pockets, side markers and reflectors, the rear lamp band (smoked round
lamps either side of a black garnish) and the rear bumper's reflector / reverse lamps.

cut(shell): the openings these need in the shell (the lid wells) — before the shell is built.
build(...): the parts, after.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from shiden_details import loft
from shiden_surf import B, G, Mesh, lay_on, panel, patch, smooth_outline

# ---------------------------------------------------------------- pop-up pods

POD_ANGLE = 0.68          # rad: raised → closed rotation about the hinge (+x folds the front down)
HINGE_Z = 1.505
WELL_FLOOR = 0.47


def lid_outline(s=1, inset=0.0, underside=False):
    """the lid seen from above (x, z) on side s: front edge along the bonnet's front crease, outer edge along the
    wing's crest. The fitted hinge lies just under the back of the lid."""
    # The outer end of the hinge sits deeper under the rising wing. Carry the shut line
    # further back there so the lip swings down under the bonnet. Keep the original inner
    # outline since it sets the height and aim of the housing and lens.
    rear = HINGE_Z if underside else HINGE_Z - 0.0055
    corner = HINGE_Z + (0.004 if underside else -0.0045)
    ctrl = [(0.470, 1.812), (0.560, 1.808), (0.640, 1.778), (0.692, 1.725), (0.716, 1.650), (0.718, 1.570),
            (0.705, corner), (0.600, rear), (0.495, HINGE_Z + 0.004),
            (0.458, 1.560), (0.446, 1.660), (0.450, 1.760)]
    pts = smooth_outline(ctrl, 4)
    if inset:
        c = np.mean(np.array(pts), axis=0)
        pts = [tuple(np.array(p) - (np.array(p) - c) / np.linalg.norm(np.array(p) - c) * inset) for p in pts]
    return [(s * x, z) for x, z in pts]


def cut(shell):
    for s in (1, -1):
        for outline in (combo_outline(s), fog_outline(s)):
            shell.opening(outline, 'z', 1, lambda f, c, n, s=s: c[2] > 1.6 and n[2] > 0.1 and c[0] * s > 0.3)
    for s in (1, -1):
        shell.opening(lid_outline(s), 'y', 1, lambda f, c, n, s=s: c[0] * s > 0.35 and c[1] > 0.5 and n[1] > 0.25)


def _hinge(shell, s):
    """the hinge: along x under the lid's rear edge, 8 mm below the surface"""
    h = shell.hit((s * 0.60, 3.0, HINGE_Z), (0, -1, 0))
    return np.array((s * 0.60, h[0][1] - 0.008, HINGE_Z))


def _rot_x(p, h, ang):
    """rotate game point p about the x axis through h by ang (right-handed about +x)"""
    d = np.asarray(p, float) - h
    c, s_ = math.cos(ang), math.sin(ang)
    return h + np.array((d[0], d[1] * c - d[2] * s_, d[1] * s_ + d[2] * c))


def _front_lap(z):
    """Fade out the overlapping lips of the lid and well as the nose turns into the sides."""
    return _smooth(1.742, 1.779, z)


def well(mesh, shell, s):
    """Black seal, folded sill and walls down to the floor of the lamp well."""
    rim = np.array(lay_on(shell, lid_outline(s, 0.0004), 'y', 1))
    # Roll the seal over the edge of the sheet. A seal entirely under the
    # bonnet showed daylight through the rear joint at shallow angles.
    seat = np.array(lay_on(shell, lid_outline(s, -0.0005), 'y', 1, 0.0007))
    bead = np.array(lay_on(shell, lid_outline(s, 0.0010), 'y', 1, 0.0007))
    fold, ledge, knee, floor = np.empty((4, *rim.shape))
    for i, p in enumerate(rim):
        x, _, z = p
        # Recess the back wall below the fixed skin at the high end of the hinge.
        relief = _smooth(1.548, 1.509, z) * _smooth(0.518, 0.588, abs(x))
        p = p - (0, 0.002 - 0.0014 * relief, 0)

        # At the nose the fixed ledge laps under the moving edge. Carry it
        # round the inboard corner to stop the last oblique view of the lens.
        lap = _front_lap(z)
        fold[i] = p - (0, 0.014 * lap, 0)
        # Roll the outer end of the seal down clear of the lamp's corner.
        taper = _smooth(0.562, 0.619, abs(x))
        bead[i] += np.array((0, -0.0004, 0.00023)) * lap * taper
        width = 0.015 - 0.010 * taper
        tuck = s * 0.006 * _smooth(0.492, 0.450, abs(x)) * _smooth(1.768, 1.799, z)
        ledge[i] = p + (tuck * lap, -0.0115 * lap - 0.004 * relief, -width * lap - 0.013 * relief)

        # Turn the back wall in below the pod, above the front wheel tub.
        kick = _smooth(1.620, HINGE_Z, z)
        knee[i] = ledge[i]
        knee[i, 1] += (0.59 - knee[i, 1]) * kick
        floor[i] = (x, WELL_FLOOR, z + 0.055 * max(0, (1.69 - z) / (1.69 - HINGE_Z)))

    # Keep the folds sharp and shade the vertical faces continuously around the well.
    mesh.grid(np.stack([seat, bead], axis=1), 'trim', smooth=False, closed_u=True, flip=s < 0)
    mesh.grid(np.stack([bead, fold], axis=1), 'trim', closed_u=True, flip=s < 0)
    mesh.grid(np.stack([fold, ledge], axis=1), 'trim', smooth=False, closed_u=True, flip=s < 0)
    mesh.grid(np.stack([ledge, knee, floor], axis=1), 'trim', closed_u=True, flip=s < 0)
    # A fan avoids thin triangles flipping along the straight sides on quantisation.
    centre = floor.mean(axis=0)
    for i, p in enumerate(floor):
        mesh.face([floor[i - 1], p, centre], 'trim', smooth=False, out=(0, 1, 0))


def pod(root_body, shell, mats, counts, s):
    side = 'l' if s > 0 else 'r'
    H = _hinge(shell, s)
    e = bpy.data.objects.new(f'popup_{side}', None)
    bpy.context.scene.collection.objects.link(e)
    e.location = B(*H)
    e.parent = root_body
    e['popupClosed'] = POD_ANGLE
    e.empty_display_size = 0.1

    # Closed pose. The skin follows the bonnet, with the black underside 12 mm below.
    lid = Mesh(f'popup_lid_{side}')
    top = lid_outline(s, 0.005)
    inside = lid_outline(s, 0.006, underside=True)
    bottom = np.array(lay_on(shell, inside, 'y', 1, -0.012))
    # An exact number of pitches across the lid gives both sides the same sampling.
    pitch = np.ptp(np.array(top)[:, 0]) / 12
    panel(lid, shell, top, 'y', 1, 'paint', 0.0, pitch, 0.0165)
    # Fair the turn into the nose without moving the pressed edge.
    bmesh.ops.remove_doubles(lid.bm, verts=lid.bm.verts, dist=1e-6)
    interior = [v for v in lid.bm.verts if not v.is_boundary and G(v.co)[2] > 1.60]
    bmesh.ops.smooth_vert(lid.bm, verts=interior, factor=0.22, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    # A relaxed sample near the wing can stand proud of the uncut bonnet.
    for v in interior:
        x, y, z = G(v.co)
        height = lay_on(shell, [(x, z)], 'y', 1)[0][1]
        v.co = B(x, min(y, height), z)
    panel(lid, shell, inside, 'y', 1, 'trim', -0.012, 0.038, 0.032, reverse=True)
    # Roll the lip without blending its almost vertical normal across the face.
    rim = np.array(lay_on(shell, lid_outline(s, 0.003), 'y', 1))
    shoulder = rim + 0.18 * (bottom - rim)
    # The return clears the seal as the lid first swings forward, then
    # overlaps the ledge in projection when fully shut.
    toe = shoulder.copy()
    for i, (p, b) in enumerate(zip(rim, bottom)):
        q = p + (b - p) * 0.40
        q[1] = p[1] - 0.010 - 0.004 * _smooth(0.465, 0.545, abs(p[0]))
        q[2] += 0.0014 * _smooth(0.535, 0.612, abs(p[0])) - 0.0006
        toe[i] += (q - toe[i]) * _front_lap(p[2])
    edge = np.stack([lay_on(shell, top, 'y', 1), rim, shoulder, toe, bottom], axis=1)
    lid.grid(edge, 'paint', closed_u=True, flip=(s > 0))
    # raise it: rotate by −POD_ANGLE about the hinge
    for v in lid.bm.verts:
        v.co = Vector(B(*_rot_x(G(v.co), H, -POD_ANGLE)))

    # the lamp unit under the raised lid: a black wedge whose front carries the lens, facing straight ahead
    raised = [_rot_x(p, H, -POD_ANGLE) for p in bottom]
    raised = np.array(raised)
    zf = raised[:, 2].max()
    # the lid's underside as a plane y = a + b z (least squares over its edge)
    A = np.c_[np.ones(len(raised)), raised[:, 2]]
    coef, *_ = np.linalg.lstsq(A, raised[:, 1], rcond=None)
    y_lid = lambda z: coef[0] + coef[1] * z - 0.004
    xs_front = raised[raised[:, 2] > zf - 0.06][:, 0]
    x_in, x_out = (xs_front.min(), xs_front.max()) if s > 0 else (xs_front.max(), xs_front.min())
    x_in += s * 0.012
    x_out -= s * 0.012
    z_f = zf - 0.022
    z_b = HINGE_Z + 0.03
    y_b = H[1] - 0.035

    def proud(off):
        """how far the unit's top corners would stand above the body with the pod closed"""
        worst = -1.0
        for x in (x_in, (x_in + x_out) / 2, x_out):
            for z in np.linspace(z_b, z_f + 0.012, 6):
                p = _rot_x((x, y_lid(z) - off, z), H, POD_ANGLE)
                hh = shell.hit((p[0], 3.0, p[2]), (0, -1, 0))
                if hh is not None:
                    worst = max(worst, p[1] - hh[0][1])
        return worst

    off = 0.0
    for _ in range(8):
        w = proud(off)
        if w < -0.004:
            break
        off += w + 0.005
    y_top = lambda z: y_lid(z) - off
    box = Mesh(f'popup_lamp_{side}')
    # Seat the top of the housing in the real underside, including its
    # transverse curvature. Draw the two rear corners in to clear the well.
    under = BVHTree.FromBMesh(lid.bm)
    sections = []
    for z in np.linspace(z_b, z_f, 9):
        span = [s * (a[0] + (b[0] - a[0]) * ((z - a[2]) / (b[2] - a[2])))
                for a, b in zip(raised, np.roll(raised, 1, axis=0)) if (a[2] < z) != (b[2] < z)]
        xi = max(s * x_in, min(span) + 0.009)
        xo = min(s * x_out, max(span) - 0.024)
        base = s * min(xi, s * x_in + max(0, 0.050 - (z - z_b)))
        sec = [(base, y_b, z), (x_out, y_b, z), (x_out, y_top(z) - 0.002, z)]
        for x in np.linspace(s * xo, s * xi, 4):
            hit, _, _, _ = under.ray_cast(B(x, 0, z), B(0, 1, 0))
            sec.append((x, G(hit)[1] + 0.002, z))
        sec.append((base, y_top(z), z))
        sections.append(sec)
    loft(box, sections, 'trim')
    # the lens: a slightly domed rounded rectangle on the front, texture across it
    yt, yb = y_top(z_f) - 0.010, y_b + 0.012
    xa, xb = x_in + s * 0.010, x_out - s * 0.010
    w, h = abs(xb - xa), yt - yb
    cx, cy = (xa + xb) / 2, (yt + yb) / 2
    nu, nv = 8, 4
    grid = np.zeros((nu + 1, nv + 1, 3))
    uv = np.zeros((nu + 1, nv + 1, 2))
    for i in range(nu + 1):
        for j in range(nv + 1):
            u, v = i / nu, j / nv
            dome = 0.010 * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2) + 0.002
            x = xa + (xb - xa) * u
            grid[i, j] = (x, yb + h * v, z_f + dome)
            uv[i, j] = ((u if s > 0 else 1 - u), v)
    box.grid(grid, 'popup_lens', uv=uv, flip=(s < 0))
    # Turn the lens edge into the bezel. Leave the front and UVs unchanged.
    rim = [*grid[0], *grid[1:, -1], *grid[-1, -2::-1], *grid[-2:0:-1, 0]]
    for i, p in enumerate(rim):
        q = rim[i - 1]
        box.face([q, p, (*p[:2], z_f - 0.001), (*q[:2], z_f - 0.001)], 'trim',
                 smooth=False, out=(p[0] - cx, p[1] - cy, 0))
    # make sure the lens faces forward
    box.bm.normal_update()
    for f in box.bm.faces:
        if f.material_index == box.slot('popup_lens') and G(f.normal)[2] < 0:
            f.normal_flip()

    # both into the hinge frame
    for m in (lid, box):
        for v in m.bm.verts:
            v.co = Vector(v.co) - Vector(B(*H))
        counts[m.name] = m.tris()
        m.build(e, mats, weld=1e-6, sharp=180 if m is lid else 35)

    # check: closed, nothing may stand proud of the body
    worst = -1.0
    for name in (f'popup_lid_{side}', f'popup_lamp_{side}'):
        ob = bpy.data.objects[name]
        for v in ob.data.vertices:
            p = _rot_x(np.array(G(v.co)) + H, H, POD_ANGLE)
            hh = shell.hit((p[0], 3.0, p[2]), (0, -1, 0))
            if hh is not None:
                worst = max(worst, p[1] - hh[0][1])
    print(f'POPUP {side} hinge {np.round(H, 3).tolist()} closed: highest point {worst * 1000:.1f} mm vs surface')
    return e


# ---------------------------------------------------------------- outlines in the front / rear views


def clip(poly, x0, keep_greater, s=1):
    """Sutherland–Hodgman against the line x = s·x0 (2-D polys); keep x·s > x0 if keep_greater"""
    out = []
    n = len(poly)
    f = (lambda p: p[0] * s - x0) if keep_greater else (lambda p: x0 - p[0] * s)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        fa, fb = f(a), f(b)
        if fa >= 0:
            out.append(a)
        if (fa >= 0) != (fb >= 0):
            t = fa / (fa - fb)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def shrink(poly, d):
    c = np.mean(np.array(poly), axis=0)
    return [tuple(np.array(p) - (np.array(p) - c) / max(np.linalg.norm(np.array(p) - c), 1e-9) * d) for p in poly]


def combo_outline(s):
    """the front combination lamp (photos r01, s08, back-projected onto the fitted body): a near-level lozenge, its
    round outer end a little higher, the inner end the lowest and fullest"""
    ctrl = [(0.730, 0.482), (0.712, 0.508), (0.660, 0.519), (0.600, 0.519), (0.540, 0.513), (0.495, 0.498),
            (0.465, 0.472), (0.452, 0.440), (0.474, 0.418), (0.540, 0.421), (0.625, 0.429), (0.690, 0.441),
            (0.718, 0.457)]
    return [(s * x, y) for x, y in smooth_outline(ctrl, 4)]


# the rear lamp band: one smoked strip across the tail (x from −X_END to X_END), lamps outboard of ±X_LAMP
# (lamp review 2026-11-10: s14 and r19 traced and carried back onto the body, the two views averaged — r19 sits
# ~2 cm lower than s14 throughout. The band was 2-3 cm too shallow at the bottom, its lower edge in the middle sags
# towards the lamps instead of rising, and the ends wrap round the corners to x ±0.825 instead of stopping at ±0.765)
X_END, X_LAMP = 0.825, 0.430
X_ROUND, END_Y, END_R = 0.700, 0.668, 0.028


def band_edges(x):
    """bottom and top of the rear band at x: a dark strip high up in the middle (y 0.76-0.83, its lower edge sagging
    outwards), the lamp sections deeper, down to y 0.625 from x 0.46 outwards; at the ends the top comes down in a
    wide round to END_Y and the bottom turns up in a small one"""
    ax = abs(x)

    def top_at(a):
        return 0.828 - 0.070 * (a / 0.82) ** 2
    top = top_at(ax)
    lamp = _smooth(0.355, 0.465, ax)
    mid_bot = 0.758 - 0.25 * ax * ax
    lamp_bot = 0.625 + 0.10 * max(0.0, 0.58 - ax)
    bot = mid_bot + (lamp_bot - mid_bot) * lamp
    if ax > X_ROUND:
        f = math.sqrt(max(0.0, 1 - ((ax - X_ROUND) / (X_END - X_ROUND)) ** 2))
        top = END_Y + (top_at(X_ROUND) - END_Y) * f
    if ax > X_END - END_R:
        dx = ax - (X_END - END_R)
        bot = max(bot, lamp_bot + END_R - math.sqrt(max(0.0, END_R * END_R - dx * dx)))
    return bot, top


def _smooth(a, b, t):
    t = min(1.0, max(0.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


# Optical axes and radii traced on s14 and r19. The smoked cover tapers around the corner, but
# the elements in it keep their own aspect and height. One axis for the drawing and the lens.
TAIL_CELLS = ((0.500, 0.715, 0.050, 0.046), (0.630, 0.708, 0.050, 0.046), (0.740, 0.697, 0.040, 0.036))
LENS_Y = (0.615, 0.825)
# Shear of the fitted tail panel measured at the three optical axes. Compensate it on the cover
# and in its UVs so each roundel stays round when viewed along the car.
LENS_SHEAR = 0.23


def tail_maps():
    """Two red reflectors seen through the smoke. The amber return has its own, unlit cover."""
    from car_common import new_image
    u, v = np.meshgrid(np.linspace(X_LAMP, X_END, 512), np.linspace(*LENS_Y, 256))
    dark = 0.015 + 0.010 * (v - LENS_Y[0]) / (LENS_Y[1] - LENS_Y[0])
    band = np.stack([dark, dark * 0.93, dark * 1.15], -1)

    def optic(x, y, amber):
        r, a = np.hypot(x, y), np.arctan2(y, x)
        lens = np.interp(r, [0, 0.13, 0.31, 0.40, 0.65, 0.75, 0.84, 0.95, 1.0, 1.08],
                        [0.98, 0.78, 0.27, 0.62, 0.53, 0.85, 0.48, 0.39, 0.15, 0.045])
        # Concentric Fresnel steps on the central optic and short radial prisms on the outer bowl.
        prisms = np.cos(32 * a + 1.8 * r) * np.clip((r - 0.33) * 5, 0, 1)
        lens *= 1 + 0.21 * prisms - 0.17 * y + 0.07 * np.cos(87 * r)
        lens += 0.06 * np.sin(57 * x) * np.sin(48 * y) * np.clip(1.2 - r, 0, 1)
        if amber:
            rgb = np.stack([0.86 * lens, 0.43 * lens ** 1.2, 0.08 * lens], -1)
        else:
            glow = 0.26 * np.exp(-24 * r * r) + 0.085 * np.exp(-((r - 0.75) / 0.036) ** 2)
            rgb = np.stack([lens, 0.065 * lens + glow, 0.10 * lens + 0.75 * glow], -1)
        return rgb + (0.10 * np.exp(-((r - 1.037) / 0.018) ** 2))[..., None]

    for cx, cy, rx, ry in TAIL_CELLS[:2]:
        x, y = (u - cx + LENS_SHEAR * (v - cy)) / rx, (v - cy) / ry
        band = np.where((x * x + y * y < 1.08 ** 2)[..., None], optic(x, y, False), band)
    x, y = np.meshgrid(*[np.linspace(-1.14, 1.14, 128)] * 2)
    # Low, fluted bumper reflectors and the high stop strip are static trim on this model.
    a, b = np.meshgrid(np.linspace(-1, 1, 192), np.linspace(-1, 1, 64))
    ribs = 0.08 * np.cos(73 * a) + 0.06 * np.sin(22 * b)
    edge = np.maximum(0, 1 - 0.33 * (a ** 6 + b ** 4))
    red = (0.47 - 0.09 * b + ribs + 0.06 * np.cos(10 * a)) * edge
    clear = (0.56 + ribs + 0.12 * np.cos(9 * b) + 0.25 * np.exp(-6 * (a * a + b * b))) * edge
    return {'taillight': new_image('smoked_tail', band), 'turn_lens': new_image('turn_lens', optic(x, y, True)),
            'rear_red': new_image('rear_red', np.stack([red, 0.08 * red, 0.10 * red], -1)),
            'reverse': new_image('reverse', np.stack([clear, 1.02 * clear, 1.05 * clear], -1))}


def tail_cover(m, shell, side):
    """A gently crowned cover with rolled edges and recessed rings. Keep a continuous smoke layer
    across the full lamp, including the independently coloured indicator seated on its outer end."""
    rows, uv = [], []
    start, end = X_LAMP + 0.008, X_END - 0.006
    xs = np.r_[start, np.linspace(start + 0.004, end - 0.004, 42), end]
    for x in xs:
        bot, top = band_edges(x)
        bot, top = bot + 0.006, top - 0.006
        ys = np.r_[bot, np.linspace(bot + 0.004, top - 0.004, 15), top]
        line = []
        for y in ys:
            radius = min(math.hypot((x - cx + LENS_SHEAR * (y - cy)) / rx, (y - cy) / ry)
                         for cx, cy, rx, ry in TAIL_CELLS[:2])
            depth = np.interp(radius, [0, 0.47, 0.81, 0.96, 1.08, 1.23], [0.003, 0.002, 0, 0.001, -0.001, 0])
            d = min(x - start, end - x, y - bot, top - y)
            h = 0.0024 + 0.0016 * _smooth(0, 0.005, d) + depth
            line.append(lay_on(shell, [(side * x, y)], 'z', -1, h)[0])
        rows.append(line)
        uv.append([((x - X_LAMP) / (X_END - X_LAMP), (y - LENS_Y[0]) / (LENS_Y[1] - LENS_Y[0])) for y in ys])
    m.grid(np.asarray(rows), 'taillight', uv=np.asarray(uv), flip=side > 0)

    cx, cy, rx, ry = TAIL_CELLS[2]
    rows, uv = [], []
    for a in np.linspace(0, math.tau, 32, endpoint=False):
        ca, sa = math.cos(a), math.sin(a)
        line, tex = [], []
        for r, lift in ((1.10, 0.003), (1.05, 0.006), (0.98, 0.008), (0.85, 0.007), (0.56, 0.009), (0, 0.012)):
            dy = ry * r * sa
            line.append(lay_on(shell, [(side * (cx + rx * r * ca - LENS_SHEAR * dy), cy + dy)], 'z', -1, lift)[0])
            tex.append((0.5 + ca * r / 2.28, 0.5 + sa * r / 2.28))
        rows.append(line)
        uv.append(tex)
    m.grid(np.asarray(rows), 'turn_lens', closed_u=True, uv=np.asarray(uv), flip=side > 0)


def tail_band(m, shell):
    # One black garnish. Follow the tight radii on the ends more closely than the boot's shallow arc.
    half = np.r_[np.linspace(0, X_ROUND, 27), np.linspace(X_ROUND + 0.014, X_END - 0.018, 7),
                 X_END - 0.010, X_END - 0.004, X_END - 0.001, X_END]
    xs = np.r_[-half[:0:-1], half]
    # Keep the black surround under the edges of each cover. A second skin
    # across the optics can come through the lens when traffic is simplified.
    inner, outer = X_LAMP + 0.014, X_END - 0.012
    rim = np.sort(np.r_[xs, -outer, -inner, inner, outer])
    rows = []
    for x in rim:
        bot, top = band_edges(x)
        step = min(0.011, (top - bot) / 4)
        ys = (bot, bot + step, (bot + top) / 2, top - step, top)
        rows.append(lay_on(shell, [(x, y) for y in ys], 'z', -1, 0.002))
    for x, y, a, b in zip(rim, rim[1:], rows, rows[1:]):
        under_cover = inner < abs((x + y) / 2) < outer
        for j in ((0, 3) if under_cover else range(4)):
            m.face([a[j], a[j + 1], b[j + 1], b[j]], 'gloss_black')
    for side in (1, -1):
        tail_cover(m, shell, side)
    # the high-mount stop lamp in the middle of the band (s14)
    stop = smooth_outline([(0.145, 0.795), (0.150, 0.800), (0.145, 0.805), (-0.145, 0.805), (-0.150, 0.800),
                           (-0.145, 0.795)], 3)
    patch(m, shell, stop, 'z', -1, 'rear_red', lift=0.005, rings=2, uv_box=(-0.151, 0.151, 0.794, 0.806))
    # the band's frame: a thin dark lip standing proud round the edge
    edge = [(x, band_edges(x)[1]) for x in xs] + \
           [(x, band_edges(x)[0]) for x in reversed(xs)]
    pts = lay_on(shell, edge, 'z', -1, 0.0)
    out = lay_on(shell, edge, 'z', -1, 0.007)
    n = len(pts)
    for k in range(n):
        k2 = (k + 1) % n
        q = [pts[k], pts[k2], out[k2], out[k]]
        if any(p is None for p in q):
            continue
        m.face([tuple(p) for p in q], 'trim', smooth=False, out=(0, 0, -1))


def pocket(m, shell, outline, depth, mat):
    """Set the reflectors and the bottom of the recess on the same rake. Across a
    single lamp the curved bumper recedes by more than the depth of the recess."""
    rim = np.array(lay_on(shell, outline, 'z', 1))
    c = rim.mean(axis=0)
    dx, dy, _ = np.linalg.lstsq(np.c_[rim[:, :2], np.ones(len(rim))], rim[:, 2], rcond=None)[0]

    def z_back(x, y):
        return c[2] - depth + dx * (x - c[0]) + dy * (y - c[1])

    # A continuous black border with its outer edge turned into the paint.
    normal = np.array((-dx, -dy, 1.0))
    normal /= np.linalg.norm(normal)
    across = np.cross(np.roll(rim, -1, axis=0) - np.roll(rim, 1, axis=0), normal)
    across *= np.sign(c[0]) / np.linalg.norm(across, axis=1, keepdims=True)
    inner = rim - 0.003 * across + 0.0015 * normal
    outer = rim + 0.003 * across + 0.0015 * normal
    skirt = outer + 0.005 * across - 0.010 * normal
    bk = c[:2] + (rim[:, :2] - c[:2]) * 0.95
    bk = [(x, y, z_back(x, y)) for x, y in bk]
    centre = (c[0], c[1], z_back(*c[:2]))
    for i in range(len(rim)):
        j = i - 1
        m.face([skirt[j], skirt[i], outer[i], outer[j]], 'trim', out=across[i])
        m.face([outer[j], outer[i], inner[i], inner[j]], 'trim', out=normal)
        m.face([inner[j], inner[i], bk[i], bk[j]], mat, out=-across[i])
        m.face([bk[j], bk[i], centre], mat, out=normal)
    return z_back


def reflector(m, back, cx, cy, rims, n=20):
    """One continuous profile from the housing to the centre of the lens.
    Join the rims directly, with a small seat under the separately quantised lens."""
    dirs = [(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)) for i in range(n)]

    def ring(rx, ry, lift):
        xy = [(cx + rx * x, cy + ry * y) for x, y in dirs]
        return [(x, y, back(x, y) + lift) for x, y in xy]

    # The headlight map's bowl: centre (300, 66), radius 58 px in 512 × 128.
    def tex(x, y):
        return ((300 + 58 * x) / 512, 1 - (66 + 58 * y) / 128)

    rx, ry, _, mat = rims[0]
    prev = ring(rx, ry, -0.002)
    for layer, (rx, ry, lift, face) in enumerate(rims):
        edge = ring(rx - 0.0012, ry - 0.0012, lift - 0.0008) if face == 'headlight' else ring(rx, ry, lift)
        for i in range(n):
            j = i - 1
            m.face([prev[j], prev[i], edge[i], edge[j]], mat, out=(*dirs[i], 0) if layer == 0 else (0, 0, 1))
        prev, mat = edge, face

    lit = mat == 'headlight'
    if lit:
        edge = ring(rx, ry, lift)
    centre = (cx, cy, back(cx, cy) + lift + (0.002 if lit else 0))
    for i in range(n):
        j = i - 1
        uvs = [tex(*dirs[j]), tex(*dirs[i]), tex(0, 0)] if lit else None
        m.face([edge[j], edge[i], centre], mat, uvs=uvs, out=(0, 0, 1))


def fog_outline(s):
    """the corner opening holding the fog lamp (photos r01, s08): a rounded box, its top rising inwards"""
    ctrl = [(0.430, 0.255), (0.520, 0.245), (0.650, 0.250), (0.692, 0.272), (0.716, 0.322), (0.716, 0.356),
            (0.600, 0.372), (0.432, 0.388), (0.415, 0.345)]
    return [(s * x, y) for x, y in smooth_outline(ctrl, 4)]


def ellipse(cx, cy, rx, ry, n=20):
    return [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n)) for i in range(n)]


def build(body, shell, mats, counts):
    m = Mesh('lamps')
    for s in (1, -1):
        well(m, shell, s)
        # front combination lamp: a recessed unit — dark housing, round projector in a chrome ring, a chrome
        # reflector outboard and a small amber segment at the tip
        # (lamp review 2026-11-10, s08 / s11: behind the clear lens the housing is silver chrome, not black)
        # (s08: the projector's chrome bezel ~10 cm across and the amber bulb's round ~8 cm fill the lens' height)
        back = pocket(m, shell, combo_outline(s), 0.035, 'lens_clear')
        reflector(m, back, s * 0.537, 0.467, [(0.045, 0.041, 0.004, 'chrome'), (0.029, 0.027, 0.008, 'headlight')])
        reflector(m, back, s * 0.649, 0.474, [(0.040, 0.037, 0.003, 'chrome'), (0.035, 0.032, 0.006, 'amber')])
        # fog lamp at the inner end of its corner opening
        # (a chrome-ringed reflector bowl behind clear glass; two dark slats across the opening's outer part)
        back = pocket(m, shell, fog_outline(s), 0.06, 'trim')
        reflector(m, back, s * 0.510, 0.300, [(0.049, 0.047, 0.008, 'gloss_black'),
                                              (0.044, 0.042, 0.012, 'chrome'), (0.037, 0.035, 0.016, 'headlight')])
        for y in (0.292, 0.326):
            # Continuous slats, following the same sweep and seated in the recess.
            sections = []
            for x in s * np.linspace(0.570, 0.700, 4):
                sections.append([(x, y + h, back(x, y + h) + d) for h, d in
                                 ((-0.0045, -0.003), (0.0045, -0.003), (0.0045, 0.042), (-0.0045, 0.042))])
            loft(m, sections, 'gloss_black', smooth=False)
        # side marker (amber lozenge, s12) on the front wing, side reflector (red) on the rear quarter
        marker = smooth_outline([(0.774, 0.582), (0.755, 0.597), (0.700, 0.599), (0.680, 0.582), (0.700, 0.566),
                                 (0.755, 0.567)], 4)
        patch(m, shell, marker, 'x', s, 'amber', lift=0.002, rings=2)
        patch(m, shell, ellipse(-1.697, 0.445, 0.030, 0.008), 'x', s, 'reflector', lift=0.002, rings=2)
        # bumper: red reflector / rear fog bar with the clear reverse lamp at its inner end
        # (lamp review 2026-11-10, s14 traced and carried back onto the body: 0.49-0.765 across; the top level at
        # y 0.445, the bottom rising outwards from 0.383 to 0.42, so the inner end is the tall one and the outer
        # end runs out to a point at the top)
        bar = [(s * x, y) for x, y in smooth_outline([(0.495, 0.395), (0.492, 0.420), (0.505, 0.440), (0.540, 0.446),
                                                      (0.640, 0.446), (0.740, 0.445), (0.763, 0.440), (0.760, 0.421),
                                                      (0.735, 0.404), (0.690, 0.392), (0.620, 0.385), (0.540, 0.384),
                                                      (0.508, 0.387)], 3)]
        patch(m, shell, bar, 'z', -1, 'gloss_black', lift=0.002, rings=2)
        patch(m, shell, shrink(bar, 0.004), 'z', -1, 'rear_red', lift=0.004, rings=3,
              uv_box=(s * 0.492, s * 0.764, 0.383, 0.447))
        # (s14: the clear reverse lamp is a rounded inset with red all round it, x 0.516-0.608, a chrome rim)
        rev = smooth_outline([(0.516, 0.398), (0.516, 0.419), (0.526, 0.425), (0.598, 0.425), (0.608, 0.419),
                              (0.608, 0.398), (0.598, 0.392), (0.526, 0.392)], 3)
        patch(m, shell, [(s * x, y) for x, y in shrink(rev, -0.002)], 'z', -1, 'chrome', lift=0.005, rings=2)
        patch(m, shell, [(s * x, y) for x, y in rev], 'z', -1, 'reverse', lift=0.007, rings=2,
              uv_box=(s * 0.515, s * 0.609, 0.391, 0.426))
    tail_band(m, shell)
    counts['lamps'] = m.tris()
    m.build(body, mats, weld=1e-6)
    for s in (1, -1):
        pod(body, shell, mats, counts, s)
