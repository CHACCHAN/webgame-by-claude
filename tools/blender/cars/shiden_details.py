"""
The FD3S's smaller parts: the intake's duct with its body-colour struts and fog lamps, number plates, the late
Type RS rear wing, door mirrors, wipers and washer nozzles, door handles, shut lines, a basic cabin, the exhaust.

cut(shell): material splits on the shell (black front lip, rear valance, dark underside) — before the shell is
built.
"""
import math

import bmesh
import numpy as np

import shiden_body as BODY
import shiden_shape as SH
from shiden_surf import B, Mesh, lay_on, ribbon, smooth_outline, patch


def cut(shell):
    # black lip under the front bumper, black valance under the rear one
    shell.split([(-0.62, -0.2), (0.62, -0.2), (0.62, 0.200), (0.0, 0.203), (-0.62, 0.200)],
                'z', 1, lambda f, c, n: c[2] > 1.72 and n[2] > 0.2 and n[1] < 0.7, mat='trim')
    # (photo s14: body colour down to y 0.26 behind the plate, the black rising to 0.32 under the reflectors)
    valance = shell.split([(-0.70, -0.2), (0.70, -0.2), (0.70, 0.325), (0.55, 0.300), (0.40, 0.275),
                           (0.0, 0.262), (-0.40, 0.275), (-0.55, 0.300), (-0.70, 0.325)], 'z', -1,
                          lambda f, c, n: c[2] < -1.85 and n[2] < -0.2 and n[1] < 0.7, mat='trim')
    # The long edge under the number plate must stop at the first bend.
    # Snapping past it puts the following edge back through the paint.
    for f in valance:
        for e in f.edges:
            a, b = sorted(e.verts, key=lambda v: abs(v.co.x))
            if abs(a.co.x) < 1e-6 and abs(a.co.z - 0.262) < 1e-6 and abs(b.co.x) > 0.40:
                hit = shell.hit((math.copysign(0.40, b.co.x), 0.275, -3), (0, 0, 1))
                b.co = B(*hit[0])
    # the air outlets behind the front wheels: the shell is opened, a recess is built into it
    for s in (1, -1):
        shell.opening(outlet_outline(0.0), 'x', s, lambda f, c, n, s=s: c[0] * s > 0.7 and n[0] * s > 0.5)
    # the underside
    idx = shell.mesh.slot('trim')
    for f in shell.bm.faces:
        c = f.calc_center_median()
        if c.z < 0.24 and f.normal.z < -0.85:
            f.material_index = idx


# ---------------------------------------------------------------- helpers


def box(m, c, size, mat, smooth=False):
    """axis-aligned box (game frame) centred at c"""
    cx, cy, cz = c
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    P = lambda i, j, k: (cx + i * hx, cy + j * hy, cz + k * hz)
    for ax in range(3):
        for sgn in (-1, 1):
            q = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                v = [0, 0, 0]
                v[ax] = sgn
                v[(ax + 1) % 3] = a
                v[(ax + 2) % 3] = b
                q.append(P(*v))
            out = [0, 0, 0]
            out[ax] = sgn
            m.face(q, mat, smooth=smooth, out=tuple(out))


def loft(m, sections, mat, closed=True, caps=True, smooth=True):
    """quads between consecutive closed sections (lists of 3-D points of equal length); outward = away from the
    section's centroid"""
    S = [np.asarray(s, float) for s in sections]
    n = len(S[0])
    for a, b in zip(S[:-1], S[1:]):
        ca, cb = a.mean(axis=0), b.mean(axis=0)
        for k in range(n if closed else n - 1):
            k2 = (k + 1) % n
            q = [a[k], a[k2], b[k2], b[k]]
            mid = np.mean(q, axis=0)
            out = mid - (ca + cb) / 2
            m.face([tuple(p) for p in q], mat, smooth=smooth, out=tuple(out))
    if caps:
        for s, other in ((S[0], S[1]), (S[-1], S[-2])):
            c = s.mean(axis=0)
            out = c - other.mean(axis=0)
            for k in range(n):
                m.face([tuple(c), tuple(s[k]), tuple(s[(k + 1) % n])], mat, smooth=False, out=tuple(out))


def tube_z(m, c, r, z0, z1, mat, n=16, inner=None, mat_in='trim'):
    """a tube along z (exhaust tip): outer wall, rolled lip, inner wall, a dark plug inside"""
    cx, cy = c
    ring = lambda rr, z: [(cx + rr * math.cos(2 * math.pi * i / n), cy + rr * math.sin(2 * math.pi * i / n), z)
                          for i in range(n)]
    ri = inner or r * 0.86
    # The old dark end cap at z1 - 50 mm was in front of the rim. Keep the tailpipe anchor
    # at that extremity and roll the lip inwards to a soot-black bore.
    mouth = z1 - 0.050
    secs = [ring(r, z0), ring(r, z1), ring(ri + 0.0006, mouth + 0.003), ring(ri, mouth),
            ring(ri - 0.003, mouth), ring(ri - 0.003, mouth + 0.014)]
    for j in range(len(secs) - 1):
        a, b = secs[j], secs[j + 1]
        for k in range(n):
            k2 = (k + 1) % n
            mid = np.mean([a[k], b[k2]], axis=0)
            rad = (mid[0] - cx, mid[1] - cy, 0.0)
            out = rad if j < 2 else ((0, 0, -1) if j < 4 else (-rad[0], -rad[1], 0))
            m.face([a[k], a[k2], b[k2], b[k]], mat if j < 4 else mat_in, out=out)
    m.face(secs[-1], mat_in, smooth=False, out=(0, 0, -1))


# ---------------------------------------------------------------- the intake


def intake(m, shell):
    """the duct behind the central mouth: the bumper rolls in round its edge (body colour: the bright lip along the
    bottom in photos r01 / s08), black walls run back to a ribbed core, a black bar crosses it low down"""
    P = np.array(BODY.intake_outline())
    n = len(P)
    c2 = P.mean(axis=0)
    tangent = np.roll(P, -1, axis=0) - np.roll(P, 1, axis=0)
    inward = np.column_stack((-tangent[:, 1], tangent[:, 0])) / np.linalg.norm(tangent, axis=1, keepdims=True)
    zf = np.array(lay_on(shell, P, 'z', 1))[:, 2]

    def ring(inset, depth):
        return np.column_stack((P + inward * inset, zf - depth))

    rings = [ring(-0.003, 0.004), ring(-0.002, -0.0008), ring(0.001, -0.0005),
             ring(0.003, 0.006), ring(0.005, 0.016)]
    depth = 0.20
    zb = min(SH.front_face_z(x, y) + 0.004 for x, y in P) - depth
    cy = float(c2[1])
    back = [(p[0] * 0.97, p[1] - (cy - p[1]) * 0.10, zb) for p in rings[-1]]
    m.grid(np.stack(rings, axis=1), 'paint', closed_u=True)
    # The liner and paint are quantised separately. Turn the liner under
    # the lip. The long diagonal of a single back face buckles in the fit.
    front = ring(0.004, 0.013)
    for k in range(n):
        m.face([front[k - 1], front[k], back[k], back[k - 1]], 'trim', out=(*inward[k], 0))
        m.face([back[k - 1], back[k], (0, cy, zb)], 'trim', smooth=False, out=(0, 0, 1))
    # a mesh-like back: thin dark horizontal ribs
    ys = [p[1] for p in back]
    for j in range(4):
        y = min(ys) + (max(ys) - min(ys)) * (j + 0.5) / 4
        box(m, (0.0, y, zb + 0.014), (0.62, 0.006, 0.042), 'gloss_black')
    # the bar across the mouth (photo r01: 4 cm under the plate's foot), set back from the face
    box(m, (0.0, 0.262, SH.front_face_z(0.0, 0.262) - 0.06), (0.64, 0.014, 0.02), 'brake')


# ---------------------------------------------------------------- plates


def plate(m, centre, front):
    """a 330 × 165 mm plate (texture across it) on a black backing, following the bumper face"""
    W, H = 0.33, 0.165
    cx, cy = centre
    nu, nv = 4, 2
    sgn = 1 if front else -1
    zf = (lambda x, y: SH.front_face_z(x, y) + 0.012) if front else (lambda x, y: SH.rear_face_z(x, y) - 0.010)
    grid = np.zeros((nu + 1, nv + 1, 3))
    uv = np.zeros((nu + 1, nv + 1, 2))
    for i in range(nu + 1):
        for j in range(nv + 1):
            x = cx - W / 2 + W * i / nu
            y = cy - H / 2 + H * j / nv
            grid[i, j] = (x, y, zf(x, y))
            uv[i, j] = ((i / nu) if front else (1 - i / nu), j / nv)
    if front:
        grid = grid[::-1]
        uv = uv[::-1]
    m.grid(grid, 'plate', smooth=False, uv=uv)
    # backing / edge: a frame strip round it, stepping back to the bumper
    ring = [grid[i, 0] for i in range(nu + 1)] + [grid[nu, j] for j in range(1, nv + 1)] + \
           [grid[i, nv] for i in range(nu - 1, -1, -1)] + [grid[0, j] for j in range(nv - 1, 0, -1)]
    n = len(ring)
    c = np.mean(ring, axis=0)
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        a2 = a - np.array((0, 0, sgn * 0.016))
        b2 = b - np.array((0, 0, sgn * 0.016))
        mid = (a + b) / 2
        m.face([tuple(a), tuple(b), tuple(b2), tuple(a2)], 'trim', smooth=False, out=tuple(mid - c))


# ---------------------------------------------------------------- the rear wing


WING_LE, WING_Y, WING_CHORD, WING_AOA = -1.85, 0.925, 0.20, math.radians(6)
WING_SPAN = 0.580          # half span of the blade (its ends sit on the stays' tops)
# the stays (photo s14 close up, s13): seen from behind each is an L — the blade's end turns down into a broad upright
# at the outside, which bends round into a thick foot running inwards along the deck's crest to x 0.36; both are
# long fore and aft (rounded slabs), the foot reaching further forward than the blade
STAY_PATH = [(0.584, None), (0.597, 0.075), (0.585, 0.042), (0.540, 0.031), (0.450, 0.029), (0.360, 0.024)]
#             (|x|, centre height over the deck; None = under the blade)
STAY_T = (0.032, 0.030, 0.022)               # half thickness: upright, foot, tip
STAY_Z = ((-2.000, -1.850), (-1.955, -1.770))  # fore-aft extent: under the blade .. along the foot
STAY_DECK_Z = -1.94                          # behind this the tail rolls down: the foot stands on the deck's crest


def wing_y(x):
    """the blade's leading-edge height across the span: flat, a faint arch in the middle (bundle: the blade's top
    rear edge at y 0.95–0.96, z −2.05, ending at x ±0.6 in the pods)"""
    return WING_Y + 0.008 * (1 - min(1.0, abs(x) / WING_SPAN) ** 2)


def wing(m, shell):
    """late Type RS wing: a low inverted-airfoil blade between two swept pods that rise from the deck at the ends of
    the lamp band (photos r03 / r11 / r19)"""
    chord, thick = WING_CHORD, 0.024
    nsec = 14
    upper = []
    lower = []
    for i in range(nsec):
        u = (1 - math.cos(math.pi * i / nsec)) / 2
        upper.append((u, thick * 1.76 * (math.sqrt(u) - u)))
        v = 1 - u
        lower.append((v, -thick * 1.2 * (math.sqrt(v) - v)))
    loop = upper + lower

    def section(x):
        return [(x, wing_y(x) + t + u * chord * math.tan(WING_AOA), WING_LE - u * chord) for u, t in loop]

    xs = list(np.linspace(-WING_SPAN, WING_SPAN, 15))
    S = [np.asarray(section(x)) for x in xs]
    n = len(loop)
    for a, b in zip(S[:-1], S[1:]):
        for k in range(n):
            k2 = (k + 1) % n
            q = [a[k], a[k2], b[k2], b[k]]
            out = np.mean(q, axis=0) - (a.mean(axis=0) + b.mean(axis=0)) / 2
            out[0] = 0
            f = m.face([tuple(p) for p in q], 'paint', out=tuple(out))
            if k in (nsec - 1, nsec):
                # Don't average the top and bottom normals through the knife edge.
                for e in f.edges:
                    if all(abs(v.co.y + WING_LE - chord) < 1e-6 for v in e.verts):
                        e.smooth = False
    for sec in (S[0], S[-1]):
        # Pair matching chord stations. A fan across the whole thin foil can turn
        # inside out when the body fit bends the blade tip.
        for i in range(nsec):
            cap = [sec[i], sec[i + 1]]
            if i + 1 < nsec:
                cap.append(sec[-i - 1])
            if i > 0:
                cap.append(sec[-i])
            m.face([tuple(p) for p in cap], 'paint', smooth=False, out=(np.sign(sec[0][0]), 0, 0))

    # Seat the top of each upright just inside the mean line.
    y_blade = lambda z: wing_y(WING_SPAN) + min(1.0, max(0.0, (WING_LE - z) / chord)) * chord * math.tan(WING_AOA) - 0.001
    nu = 16

    def deck(x, z):
        h = shell.hit((x, 3.0, max(z, STAY_DECK_Z)), (0, -1, 0))
        return h[0][1] if h is not None else 0.82

    def rail(points):
        # Clamped Catmull-Rom curve, no wrap from the last point to the first.
        a, b = points[0], points[-1]
        controls = [a + 0.3 * (a - points[1]), *points, b + 0.3 * (b - points[-2])]
        return np.array(smooth_outline(controls, 4, False)[4:-4] + [b])

    zmid = sum(STAY_Z[0]) / 2
    for s in (1, -1):
        # A normal offset through this tight return doubles back through the
        # upright. Sweep the two sides independently around the same elbow.
        top, upright, bend, heel, foot, tip = [
            np.array((x, y_blade(zmid) if hgt is None else deck(s * x, zmid) + hgt)) for x, hgt in STAY_PATH]
        a, b, c = STAY_T
        outer = rail([top + (a, 0), upright + (b, 0), bend - (0, b), heel - (0.6 * b, 0.8 * b),
                      foot - (0, b + 0.004), tip - (0, c + 0.008)])
        inner = rail([top - (a, 0), top - (a, 0.018), top - (a + 0.006, 0.026),
                      heel + (-0.008, 0.038), foot + (0, b), tip + (0, c)])
        secs = []
        for k, (p, q) in enumerate(zip(inner, outer)):
            u = k / (len(inner) - 1)
            g = min(1.0, u / 0.45)
            g = g * g * (3 - 2 * g)
            za = STAY_Z[0][0] + (STAY_Z[1][0] - STAY_Z[0][0]) * g
            zb = STAY_Z[0][1] + (STAY_Z[1][1] - STAY_Z[0][1]) * g
            zc, L = (za + zb) / 2, (zb - za) / 2
            if u > 0.8:
                L *= math.sqrt(max(0.15, 1 - ((u - 0.8) / 0.2) ** 4))
            sec = []
            for j in range(nu):
                th = 2 * math.pi * j / nu
                ca, sa = math.cos(th), math.sin(th)
                t = (1 + math.copysign(abs(sa) ** 0.7, sa)) / 2
                z = zc + L * math.copysign(abs(ca) ** 0.7, ca)
                tilt = (y_blade(z) - y_blade(zmid)) * (1 - g)
                x, y = (1 - t) * p + t * q
                sec.append((s * x, y + tilt, z))
            secs.append(np.array(sec))
        # Roll the end of the foot into its seat. The old planar cap stood
        # clear of the deck and left a flat spot facing the rear window.
        end = secs.pop()
        start = secs[-1]
        centre = end.mean(axis=0)
        centre[1] -= 0.012
        for a in np.linspace(0, math.pi / 2, 6)[1:-1]:
            ring = centre + (start - centre) * math.cos(a)
            ring[:, 0] = start[:, 0] + (centre[0] - start[:, 0]) * math.sin(a)
            secs.append(ring)
        loft(m, secs, 'paint', caps=False)
        for row, c, normal, smooth in [(secs[0], secs[0].mean(axis=0), (0, 1, 0), False),
                                       (secs[-1], centre, (-s, 0, 0), True)]:
            for i in range(nu):
                m.face([row[i - 1], row[i], c], 'paint', smooth=smooth, out=normal)


# ---------------------------------------------------------------- mirrors, wipers, handles


# door mirror head in the final (photo-fitted) shape: centre |x|, y, z and radii; measured on head-on, side and 3/4
# photos (fitdata/shiden: the head's outline drawn from the solved cameras). The FFD moves the body afterwards, so the
# head is placed where the deformation brings it onto these numbers.
MIRROR = {'x': 0.915, 'y': 0.86, 'z': 0.12, 'rx': 0.097, 'ry': 0.075, 'rz': 0.08}


def mirrors(m, shell):
    """aero mirrors: an egg-shaped head (long round nose, short back holding the glass) on a slim neck that rises
    from the door's front top corner to the head's inner underside, all body colour"""
    import shiden_ffd as FFD
    M = MIRROR
    rx, ry, rz = M['rx'], M['ry'], M['rz']
    for s in (1, -1):
        tgt = np.array((s * M['x'], M['y'], M['z']))
        hc = tgt.copy()
        for _ in range(3):
            hc = tgt - (FFD.deform_game(hc[None])[0] - hc)
        nu, nv = 16, 9
        rings = []
        for j in range(1, nv):
            phi = math.pi * j / nv                     # 0 at the nose (+z), π at the back
            # Keep both widest sections; flatten only the last three
            # rings to give the recessed glass a broad face.
            span = math.sin(phi) if j <= (nv + 1) // 2 else 0.82 + 0.18 * math.sin(phi)
            ring = []
            for i in range(nu):
                th = 2 * math.pi * i / nu
                x = rx * span * math.cos(th)
                y = ry * span * math.sin(th) * (0.85 if math.sin(th) > 0 else 1.0)
                z = rz * math.cos(phi) * (1.25 if phi < math.pi / 2 else 0.35)
                ring.append(tuple(hc + (s * x, y, z)))
            rings.append(ring)
        nose = tuple(hc + (0, 0, rz * 1.25))
        for j in range(len(rings) - 1):
            for i in range(nu):
                i2 = (i + 1) % nu
                q = [rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i]]
                m.face(q, 'paint', out=tuple(np.mean(q, axis=0) - hc))
        for i in range(nu):
            m.face([nose, rings[0][i], rings[0][(i + 1) % nu]], 'paint', out=(0, 0, 1))
        last = rings[-1]
        glass = [tuple(hc + (np.array(p) - hc) * 0.9 + (0, 0, 0.004)) for p in last]
        for i in range(nu):
            i2 = (i + 1) % nu
            m.face([last[i], last[i2], glass[i2], glass[i]], 'paint', smooth=False, out=(0, 0, -1))
        m.face(glass, 'chrome', smooth=False, out=(0, 0, -1))
        # neck: from the door skin up and out into the head's inner underside, flared at the door
        top = hc + (-s * rx * 0.42, -ry * 0.55, 0.020)
        base = np.array(shell.hit((s * 2.0, hc[1] - ry - 0.05, hc[2] + 0.012), (-s, 0, 0))[0])
        mid = base + (s * 0.012, 0.03, 0.0)
        ctrl = [base - (s * 0.004, 0, 0), mid, top - (s * 0.006, 0.012, 0), top + (s * 0.004, 0.012, 0)]
        secs = []
        for k, p in enumerate(ctrl):
            a = ctrl[min(k + 1, 3)] - ctrl[max(k - 1, 0)]
            t = a / np.linalg.norm(a)
            wz = np.array((0.0, 0.0, 1.0))
            wb = np.cross(t, wz); wb /= np.linalg.norm(wb)
            w = (0.040, 0.030, 0.028, 0.030)[k]
            h = (0.022, 0.015, 0.014, 0.016)[k]
            secs.append([tuple(p - wz * w - wb * h), tuple(p + wz * w - wb * h), tuple(p + wz * w + wb * h),
                         tuple(p - wz * w + wb * h)])
        loft(m, secs, 'paint', caps=False)


# the air outlet behind each front wheel (photo s12, picked on the solved camera, (z, y)): a scoop pressed into the
# wing, a rounded parallelogram leaning back, with a dark slot in its upper front part
OUTLET = [(0.762, 0.489), (0.679, 0.495), (0.665, 0.488), (0.634, 0.417), (0.599, 0.346), (0.583, 0.294),
          (0.691, 0.285), (0.795, 0.306), (0.791, 0.399)]
OUTLET_SLOT = [(0.738, 0.472), (0.680, 0.479), (0.661, 0.438), (0.662, 0.369), (0.682, 0.333), (0.727, 0.349),
               (0.747, 0.397)]


def outlet_outline(grow):
    return [tuple(p) for p in _grow(smooth_outline(OUTLET, 4), grow)]


def _grow(poly, d):
    """offset a convex-ish closed 2-D outline outwards by d (inwards if negative), along the vertex normals"""
    P = np.asarray(poly, float)
    n = len(P)
    c = P.mean(axis=0)
    out = []
    for k in range(n):
        t = P[(k + 1) % n] - P[k - 1]
        nn = np.array((t[1], -t[0])) / max(np.linalg.norm(t), 1e-9)
        if np.dot(nn, P[k] - c) < 0:
            nn = -nn
        out.append(P[k] + nn * d)
    return np.array(out)


def _ray_poly(c, d, poly):
    """distance from c along the unit 2-D direction d to the outline (the farthest crossing)"""
    best = None
    n = len(poly)
    for k in range(n):
        a, b = np.asarray(poly[k]), np.asarray(poly[(k + 1) % n])
        e = b - a
        den = d[0] * (-e[1]) + d[1] * e[0]
        if abs(den) < 1e-12:
            continue
        w = a - c
        t = (w[0] * (-e[1]) + w[1] * e[0]) / den
        u = (d[0] * w[1] - d[1] * w[0]) / den
        if t > 0 and -1e-9 <= u <= 1 + 1e-9:
            best = t if best is None else max(best, t)
    return best


def air_outlet(m, shell):
    """the scoop: a dish from the wing's surface down into the slot (body colour, its edge crisp), the slot's black
    walls going on into the wing, and the side badge ahead of it"""
    outer = outlet_outline(0.003)
    slot = smooth_outline(OUTLET_SLOT, 4)
    cs = np.mean(np.asarray(slot), axis=0)
    N = len(outer)
    D1, D2 = 0.030, 0.075
    ts = (0.0, 0.10, 0.25, 0.45, 0.70, 1.0)
    for s in (1, -1):
        def at(z, y, depth):
            h = shell.hit((s * 3.0, y, z), (-s, 0, 0))
            x = h[0][0] if h is not None else s * 0.86
            return (x - s * depth, y, z)
        rings = [[] for _ in ts]
        deep, last = [], []
        for p in outer:
            d = p - cs
            rs = _ray_poly(cs, d, slot)
            for i, t in enumerate(ts):
                r = 1 + (rs - 1) * t
                depth = 0.0007 if t == 0 else D1 * (1 - (1 - t) ** 2)
                z, y = cs + d * r
                rings[i].append(at(z, y, depth))
            z, y = cs + d * rs * 1.035
            last.append(at(z, y, D1 + 0.001))
            z, y = cs + d * rs * 0.9
            deep.append(at(z, y, D2))
        for i in range(len(ts) - 1):
            for k in range(N):
                k2 = (k + 1) % N
                m.face([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], 'paint', out=(s, 0, 0))
        back = np.mean(deep, axis=0)
        for k in range(N):
            k2 = (k + 1) % N
            q = [last[k], last[k2], deep[k2], deep[k]]
            mid = np.mean(q, axis=0)
            m.face(q, 'trim', out=(0.0, cs[1] - mid[1], cs[0] - mid[2]))
            m.face([deep[k], deep[k2], back], 'trim', smooth=False, out=(s, 0, 0))
        # the badge on the wing ahead of the scoop (s12): a chrome-rimmed black shield, a small rotor in it
        shield = smooth_outline([(0.632, 0.601), (0.600, 0.604), (0.566, 0.600), (0.572, 0.576), (0.600, 0.548),
                                 (0.627, 0.576)], 4)
        patch(m, shell, shield, 'x', s, 'chrome', lift=0.0015, rings=2)
        patch(m, shell, [tuple(p) for p in _grow(shield, -0.0035)], 'x', s, 'gloss_black', lift=0.0025, rings=2)
        rotor = [(0.599 + 0.010 * math.cos(a + math.pi / 2), 0.582 + 0.010 * math.sin(a + math.pi / 2))
                 for a in (2 * math.pi * i / 3 for i in range(3))]
        rotor = smooth_outline(rotor, 4)
        patch(m, shell, rotor, 'x', s, 'chrome', lift=0.0035, rings=1)


def wipers(m, shell):
    """two arms parked along the bottom of the windscreen (towards the left side on this RHD car)"""
    # Keep the pivots fixed. The first tip clears the other arm where their
    # spans overlap on the screen.
    for x0, x1, zoff, sweep in ((-0.42, 0.20, 0.0, 0.010), (0.10, 0.62, 0.025, 0.020)):
        pts = []
        for t in np.linspace(0, 1, 9):
            x = x0 + (x1 - x0) * t
            z = 0.52 - 0.153 * (x / 0.688) ** 2 - 0.05 - zoff - sweep * t
            h = shell.hit((x, 3.0, z), (0, -1, 0))
            pts.append(np.array(h[0]) + (0, 0.016, 0))
        # A continuous top and a narrow wiping edge following the glass. Share the
        # section at each bend instead of leaving cracks between the short strips.
        sections = []
        for i, p in enumerate(pts):
            d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
            w = np.cross(d, (0, 1, 0))
            w = w / np.linalg.norm(w) * 0.007
            sections.append([p - w, p + w, p - (0, 0.013, 0)])
        loft(m, sections, 'trim', smooth=False)
        # the pivot cap
        p = pts[0]
        box(m, (p[0], p[1] - 0.004, p[2] - 0.01), (0.03, 0.02, 0.03), 'trim')
    # washer nozzles on the bonnet's rear edge
    for s in (1, -1):
        h = shell.hit((s * 0.26, 3.0, 0.66), (0, -1, 0))
        box(m, (s * 0.26, h[0][1] + 0.004, 0.66), (0.018, 0.012, 0.026), 'trim')


def handles(m, shell):
    for s in (1, -1):
        pts = []
        for z, y in ((-0.56, 0.770), (-0.66, 0.775), (-0.66, 0.800), (-0.56, 0.795)):
            h = shell.hit((s * 2.0, y, z), (-s, 0, 0))
            pts.append(np.array(h[0]) + (s * 0.002, 0, 0))
        m.face([tuple(p) for p in pts], 'trim', smooth=False, out=(s, 0, 0))


# ---------------------------------------------------------------- shut lines


def _shut_map(paint):
    """A neutral panel shadow. Reuse a single rounded corner on both doors, a leg for longer
    curves, and the spare quadrant for the round fuel flap. (0, 0) is white for unmarked parts."""
    from car_common import new_image
    t = np.arange(256) + 0.5  # a millimetre per texel
    u, v = np.meshgrid(t - 128, t - 164)
    r = np.abs(np.hypot(np.minimum(u - 18, 0), np.minimum(v - 18, 0)) - 18)
    # Leave room around the 3/4-scale circle for the ends of the sill charts.
    circle = np.abs(np.hypot(u + 60, v + 96) / 0.75 - 56)
    d = np.minimum(r, circle)
    depth = 0.67 * np.exp(-(d / 1.75) ** 4) + 0.17 * np.exp(-(d / 3.20) ** 2)
    fade = np.clip((76 - np.maximum(u, v)) * 0.125, 0, 1)
    nt = paint.node_tree
    image = nt.nodes.new('ShaderNodeTexImage')
    # Car paint uses this image name to identify the panel shadow through GLTFLoader.
    image.image = new_image('panel_seams', np.repeat((1 - depth * fade)[..., None], 3, -1))
    base = nt.nodes['Principled BSDF'].inputs['Base Color']
    multiply = nt.nodes.new('ShaderNodeMix')
    multiply.name = 'Panel shadow'
    multiply.data_type = 'RGBA'
    multiply.blend_type = 'MULTIPLY'
    multiply.inputs[0].default_value = 1
    multiply.inputs[6].default_value = base.default_value
    nt.links.new(image.outputs['Color'], multiply.inputs[7])
    nt.links.new(multiply.outputs[2], base)


def _shut_uv(X, Y, Z, hatch):
    """The two coordinates measure the distance into the panel from adjacent edges. Straight
    runs stay at constant V so grazing angles along the gap do not pick a coarse mip."""
    a = abs(X)

    def leg(d, end):
        return d, max(0.036, 0.072 - end)

    if a > 0.713 and -0.89 < Z < 0.441 and 0.205 < Y < 0.90:
        def door(x, y, z):
            if Z > -0.18:
                gap = 0.37 + 0.010 * (y - 0.30) / 0.52 - z
                # Stop under the window seal before the side turns towards the windscreen.
                end = min(0.838 - y, x - 0.724)
            else:
                h = y - 0.295
                gap = z + 0.73 + 0.224 * h - 0.10 * h * h
                end = 0.865 - y
            if Y > 0.49:
                return leg(gap, end)
            sill = 0.290 + 0.005 * ((z + 0.18) / 0.55) ** 2
            return min(0.055, gap), min(0.055, y - sill)
        return door
    if 0.36 < Z < 1.57 and 0.582 < a < 0.778 and Y > 0.595:
        def bonnet(x, y, z):
            side = 0.712 - 0.033 * (z - 1.25) ** 2
            side -= 0.014 * math.exp(-((z - 0.40) / 0.073) ** 2)
            return leg(side - x, min(z - 0.388, 1.54 - z))
        return bonnet
    if Z > 1.68 and Y > 0.48 and a < 0.535:
        def nose(x, y, z):
            # Run back from the nose crease to meet the lids before the sharp roll at their tips.
            d = BODY.nose_edge_z(x) - 0.018 - z
            return leg(d / math.hypot(1, 1.54 * x), 0.47 - x)
        return nose
    # The wing runs from the lid well to the wheel opening.
    if 1.425 < Z < 1.80 and a > 0.63 and 0.42 < Y < 0.69:
        return lambda x, y, z: leg(y - 0.60 - 0.29 * (z - 1.70) + 1.06 * (z - 1.70) ** 2,
                                   min(z - 1.479, 1.767 - z))
    if -1.80 < Z < -0.73 and a < 0.675 and Y > 0.79:
        return hatch
    # The long faces below the garnish need the full width of the map on both sides of U = 128.
    if Z < -1.93 and 0.607 < Y < 0.745 and a < 0.53:
        return lambda x, y, z: leg((y - 0.676) * 1.51, 0.455 - x)
    return None


def shut_lines(body, paint):
    from shiden_surf import G, inside, nearest_on
    _shut_map(paint)
    # Use the fitted glass outline, offset to the edge of the hatch. Work before the final deformation.
    outline = BODY.hatch_outline(-0.035)
    cache = {}

    def hatch(x, y, z):
        key = x, z
        if key not in cache:
            d = math.dist(key, nearest_on(outline, key))
            cache[key] = (d * (1.12 if inside(outline, x, z) else -1.12), 0.036)
        return cache[key]

    def flap(d):
        return max(0.002, min(0.154, 0.068 + 0.75 * d)) / 0.256

    # Body-colour parts including the movable lids all use the same map and an unmarked default.
    for obj in body.children_recursive:
        if obj.type != 'MESH' or paint.name not in obj.data.materials:
            continue
        mesh = obj.data
        layer = mesh.uv_layers.active or mesh.uv_layers.new(name='UVMap', do_init=False)
        for f in mesh.polygons:
            if mesh.materials[f.material_index] != paint:
                continue
            for i in f.loop_indices:
                layer.data[i].uv = (0, 0)
            if obj.name != 'body_shell':
                continue
            X, Y, Z = G(f.center)
            if X > 0.755 and abs(Z + 1.574) < 0.09 and abs(Y - 0.606) < 0.092:
                for i in f.loop_indices:
                    _, y, z = G(mesh.vertices[mesh.loops[i].vertex_index].co)
                    layer.data[i].uv = (flap(z + 1.574), flap(y - 0.606))
                continue
            chart = _shut_uv(X, Y, Z, hatch)
            if chart is None:
                continue
            coords = []
            for i in f.loop_indices:
                x, y, z = G(mesh.vertices[mesh.loops[i].vertex_index].co)
                coords.append(chart(abs(x), y, z))
            us, vs = zip(*coords)
            if max(us) < -0.015 or max(vs) < -0.015 or min(min(us), min(vs)) > 0.031:
                continue
            for i, (u, v) in zip(f.loop_indices, coords):
                layer.data[i].uv = ((0.128 + max(-0.125, min(0.125, u))) / 0.256,
                                    (0.164 + max(-0.11, min(0.084, v))) / 0.256)
        mesh.update()


# ---------------------------------------------------------------- the cabin


def cabin(m, shell):
    """Cabin side of the window reveals. The painted skin is one-sided in game.
    Meet the existing frit from inside, before the same final body deformation."""
    def strip(a, b, mat, out):
        for p, q, u, v in zip(a, a[1:], b, b[1:]):
            m.face([p, q, v, u], mat, smooth=False, out=out)

    # Match the stations of the adjoining panels before the non-linear fit.
    # Straight chords meeting a subdivided edge leave gaps in the finished car.
    cowl = (0, 0.22, 0.45, 0.69)

    def dash_section(w, y, z, base):
        return [(x, 0.60, base) for x in (-0.75, 0, 0.75)] + [
            (x, y, z) for x in (w, 0.45, 0.22, 0, -0.22, -0.45, -w)]

    dash = [dash_section(0.69, 0.786, 0.42, 0.45), dash_section(0.75, 0.84, 0.14, 0.10)]
    # The cowl and footwell meet the front of the dash. Only its cabin side needs a cap.
    loft(m, dash, 'c_dash', smooth=False, caps=False)
    centre = np.mean(dash[1], axis=0)
    for i, p in enumerate(dash[1]):
        m.face([dash[1][i - 1], p, centre], 'c_dash', smooth=False, out=(0, 0, -1))
    m.slot('interior')  # Preserve the trim atlas order ahead of the console and carpet.
    box(m, (0.0, 0.36, -0.15), (0.24, 0.20, 0.95), 'c_plastic')
    for s in (1, -1):
        inward = (-s, 0, 0)

        def at(x, y, z):
            return (s * x, y, z)

        # Footwell, door card and the step over the leading edge of the wheel tub.
        floor = [at(0, 0.24, z) for z in (0.42, -0.81)]
        foot = [at(0.755, 0.24, z) for z in (0.42, -0.81)]
        step = [at(0.71, 0.687, -0.93), at(0.72, 0.50, -0.81), foot[1]]
        strip(floor, foot, 'c_carpet', (0, 1, 0))
        strip([floor[0], foot[0]], [at(0, 0.60, 0.45), at(0.75, 0.60, 0.45)], 'c_carpet', (0, 0, -1))
        strip([at(0, y, z) for _, y, z in step], step, 'c_carpet', (0, 0, 1))
        shelf = [step[0], at(0.688, 0.688, -1.08), at(0.67, 0.689, -1.32),
                 at(0.648, 0.69, -1.53), at(0.63, 0.69, -1.71)]
        spine = [at(0, y, z) for _, y, z in shelf[:-1]]
        strip(spine, shelf[:-1], 'c_carpet', (0, 1, 0))
        rear = [shelf[-1]] + [at(x, 0.69, -1.71) for x in (0.40, 0.20, 0)]
        for p, q in zip([shelf[-2]] + rear, rear):
            m.face([spine[-1], p, q], 'c_carpet', smooth=False, out=(0, 1, 0))
        belt = [at(0.69, 0.786, 0.42), at(0.70, 0.805, 0.30), at(0.715, 0.819, 0.10),
                at(0.716, 0.82, 0.0), at(0.718, 0.82, -0.25), at(0.72, 0.82, -0.48),
                at(0.715, 0.823, -0.68), at(0.71, 0.825, -0.81)]
        m.face(foot + [step[1], belt[0]], 'interior', smooth=False, out=inward)
        for a, b in zip(belt, belt[1:]):
            m.face([step[1], b, a], 'interior', smooth=False, out=inward)
        m.face([step[1], step[0], belt[-1]], 'interior', smooth=False, out=inward)

        # Sample the existing seal outlines at their corners and bends.
        def reveal(curve, inset, stations, side=False):
            axis, sign = ('x', s) if side else ('y', 1)
            plan = curve(inset) if side else [(s * x, z) for x, z in curve(inset)]
            lip = lay_on(shell, [plan[i] for i in stations], axis, sign, -0.015)
            # The inner frame uses fewer stations than the seal. Each half of the
            # screen and hatch starts at the centreline and walks the same rim.
            heel, stops = shell.seals[curve, sign]
            if not side and s < 0:
                heel = heel[(2 * stops[stations[0]] - np.arange(len(heel))) % len(heel)]
            heel = np.vstack((heel, heel[0]))

            def face(p, q, r):
                m.face([q, p, r] if (s > 0) == side else [p, q, r], 'trim')

            for i, (start, end) in enumerate(zip(stations, stations[1:])):
                rim = heel[stops[start]:stops[end or len(plan)] + 1]
                mid = len(rim) // 2
                for k, (p, q) in enumerate(zip(rim, rim[1:])):
                    face(p, q, lip[i if k < mid else i + 1])
                face(lip[i + 1], lip[i], rim[mid])
            return dict(zip(stations, lip))

        # Follow the turn at the bottom of the A-pillar. A chord straight from 0 to 5
        # crosses the curved door glass just above the mirror.
        door = reveal(BODY.side_window_outline, 0.013,
                      (0, 2, 5, 9, 13, 18, 24, 30, 36, 42, 48, 54, 60, 63, 66, 69, 72, 75, 78, 0), True)
        screen = reveal(BODY.windscreen_outline, 0.016, (6, 8, 10, 12, 13, 14, 16, 18, 20, 23, 26))
        hatch = reveal(BODY.hatch_outline, 0.031, (0, 6, 12, 16, 18, 24, 30, 35, 38, 41, 45))
        strip([door[i] for i in (0, 78, 75, 72, 69, 66, 63, 60)], belt, 'interior', (0, 1, 0))
        strip([screen[i] for i in (6, 8, 10, 12)], [at(x, 0.786, 0.42) for x in cowl],
              'c_dash', (0, 0, -1))
        m.face([door[0], screen[12], belt[0]], 'c_dash', smooth=False, out=inward)
        # Close the narrow return behind the foot of the A-pillar.
        m.face([belt[0], foot[0], at(0.75, 0.60, 0.45)], 'c_dash', smooth=False, out=inward)
        # A-pillar, rail and header.
        strip([screen[i] for i in (12, 13, 14, 16, 18, 20)], [door[i] for i in (0, 2, 5, 9, 13, 18)],
              'c_lining', inward)
        bow = [screen[20], door[18], door[24], door[30], door[36], door[42], hatch[12]]
        middle = [screen[26], at(0, 1.109, -0.033), at(0, 1.14, -0.25), at(0, 1.14, -0.49),
                  at(0, 1.10, -0.69), at(0, 1.076, -0.79), hatch[0]]
        strip(bow[:-1], middle[:-1], 'c_lining', (0, -1, 0))
        m.face([screen[20], screen[23], screen[26]], 'c_lining', smooth=False, out=(0, -1, 0))
        end = [hatch[0], middle[-2], bow[-2], hatch[12]]
        for p, q in zip(end, end[1:]):
            m.face([p, q, hatch[6]], 'c_lining', smooth=False, out=(0, -1, 0))
        # Broad sail panel. Continue the luggage shelf up to the lower hatch seal.
        shoulder = [belt[-1], at(0.70, 0.833, -1.08), at(0.68, 0.824, -1.32),
                    at(0.63, 0.81, -1.53), at(0.60, 0.80, -1.71)]
        strip([door[i] for i in (42, 48, 54, 60)], [hatch[12], hatch[16], hatch[18], shoulder[1]],
              'c_lining', inward)
        m.face([door[60], shoulder[1], belt[-1]], 'interior', smooth=False, out=inward)
        strip([hatch[i] for i in (18, 24, 30, 35)], shoulder[1:], 'c_lining', inward)
        strip(shoulder, shelf, 'interior', inward)
        ledge = [at(x, 0.80, -1.71) for x in (0.60, 0.40, 0.20, 0)]
        strip([hatch[i] for i in (35, 38, 41, 45)], ledge, 'interior', (0, 0, 1))
        strip(ledge, rear, 'interior', (0, 0, 1))


def furnish(mesh):
    """the furniture, from car_common (a hayate_kit Mesh): two deep buckets in black leather with red middles, the
    three-spoke wheel on the right (the driver sits at −x), the instruments' hood with its big middle dial, lever,
    hand brake, mirror, the doors' arm rests"""
    import car_common as CC
    for x in (-0.37, 0.37):
        CC.seat(mesh, x, 0.24, -0.74, width=0.48, length=0.50, h=0.15, back=0.52, recline=20.0, headrest='bucket',
                bolster=1.3, cloth='c_leather', insert='c_red')
    # The horn pad ends in a ring of radius 1 mm, 29 mm up the column.
    # Its 28 edges are shorter than one trim quantisation step. Close it at the pole.
    centre, tilt = (-0.37, 0.76, -0.01), 25.0
    CC.steering_wheel(mesh, centre, tilt=tilt, R=0.178, spoke='c_leather')
    t = math.radians(tilt)
    pole = B(*centre) + B(0, math.sin(t), -math.cos(t)) * 0.029
    ring = [v for v in mesh.bm.verts if (v.co - pole).length < 0.002]
    if len(ring) > 1:
        bmesh.ops.pointmerge(mesh.bm, verts=ring, merge_co=pole)
    CC.binnacle(mesh, -0.37, 0.838, 0.13, width=0.40, height=0.075, depth=0.20, drop=0.028,
                dials=((-0.125, 0.040), (0.0, 0.056), (0.125, 0.040)))
    CC.gear_lever(mesh, 0.0, 0.46, -0.10, knob='c_leather')
    CC.hand_brake(mesh, 0.06, 0.46, -0.55)
    CC.inside_mirror(mesh, 1.015, 0.077)
    for s in (1, -1):
        CC.arm_rest(mesh, s * 0.745, 0.58, -0.60, -0.05, s)


# ---------------------------------------------------------------- exhaust


EXHAUST_X = -0.517          # the middle of the twin tips
EXHAUST_GAP = 0.039        # each tip's distance from it
EXHAUST_Y = 0.290
EXHAUST_Z = SH.rear_face_z(EXHAUST_X, EXHAUST_Y) - 0.025            # the tips' mouths
EXHAUST_TIP = (EXHAUST_X, EXHAUST_Y, EXHAUST_Z + 0.30)                # where the tips start (car_common.underbody)


def exhaust(mats, body, counts):
    """twin round tips under the bumper's right-hand side (photo s14: 75 mm across, outboard under the reflector)"""
    m = Mesh('exhaust_tip')
    for x in (EXHAUST_X + EXHAUST_GAP, EXHAUST_X - EXHAUST_GAP):
        tube_z(m, (x, EXHAUST_Y), 0.037, EXHAUST_Z + 0.30, EXHAUST_Z, 'chrome', n=24)
    counts['exhaust'] = m.tris()
    m.build(body, mats, weld=1e-6)


# ---------------------------------------------------------------- badges (own shapes; the only font is Noto Sans CJK)


FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'


def lettering(m, shell, text, x0, x1, yc, h, lift=0.003):
    """chrome letters laid on the tail: the text's box stretched from x0 to x1 (reading as seen from behind), h tall"""
    import bpy
    font = bpy.data.fonts.load(FONT, check_existing=True)
    cu = bpy.data.curves.new('badge_text', 'FONT')
    cu.body = text
    cu.font = font
    cu.resolution_u = 3
    ob = bpy.data.objects.new('badge_text', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    me.calc_loop_triangles()
    V = np.array([(v.co.x, v.co.y) for v in me.vertices])
    T = [tuple(t.vertices) for t in me.loop_triangles]
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    g0, g1 = V.min(axis=0), V.max(axis=0)
    pts2 = [(x0 + (x1 - x0) * (gx - g0[0]) / (g1[0] - g0[0]), yc - h / 2 + h * (gy - g0[1]) / (g1[1] - g0[1]))
            for gx, gy in V]
    P = lay_on(shell, pts2, 'z', -1, lift)
    for a, b, c in T:
        if P[a] is None or P[b] is None or P[c] is None:
            continue
        m.face([tuple(P[a]), tuple(P[b]), tuple(P[c])], 'chrome', smooth=False, out=(0, 0, -1))


def emblem(m, shell, cx, cy, rx, ry, side):
    """the maker's badge as our own shape: a chrome oval ring, dark inside, a chrome wing (a broad V with an inner
    tulip) across it; side +1 on the nose, −1 on the tail"""
    ell = lambda a, b, n=28: [(cx + a * math.cos(2 * math.pi * i / n), cy + b * math.sin(2 * math.pi * i / n))
                              for i in range(n)]
    patch(m, shell, ell(rx, ry), 'z', side, 'chrome', lift=0.002, rings=2)
    patch(m, shell, ell(rx - 0.0045, ry - 0.0045), 'z', side, 'gloss_black', lift=0.003, rings=2)
    w = min(rx, ry) * 0.11
    for poly in ([(-0.84, 0.22), (-0.52, 0.06), (-0.20, -0.36), (0.0, -0.74), (0.20, -0.36), (0.52, 0.06),
                  (0.84, 0.22)],
                 [(-0.30, 0.46), (-0.12, -0.20), (0.0, -0.74), (0.12, -0.20), (0.30, 0.46)]):
        pts = [(cx + u * rx, cy + v * ry) for u, v in poly]
        ribbon(m, shell, pts, 'z', side, 'chrome', width=w, lift=0.004, closed=False, step=0.004)


def badges(m, shell):
    """front: the maker's badge on the nose over the plate (r01); tail (s14): the badge in the middle of the
    garnish, RX-7 on its left, mazda on its right, the hatch lock under the badge"""
    emblem(m, shell, 0.0, 0.546, 0.038, 0.022, 1)
    emblem(m, shell, 0.0, 0.721, 0.040, 0.030, -1)
    lettering(m, shell, 'RX-7', 0.352, 0.236, 0.701, 0.020)
    lettering(m, shell, 'mazda', -0.226, -0.350, 0.704, 0.022)
    lock = [(0.0 + 0.011 * math.cos(2 * math.pi * i / 16), 0.668 + 0.011 * math.sin(2 * math.pi * i / 16))
            for i in range(16)]
    patch(m, shell, lock, 'z', -1, 'chrome', lift=0.002, rings=1)
    patch(m, shell, [(-0.0015, 0.661), (0.0015, 0.661), (0.0015, 0.675), (-0.0015, 0.675)], 'z', -1, 'trim',
          lift=0.003, rings=1)


def front_lip(m, shell):
    """the Type RS's black lip spoiler: a blade standing 7 cm proud of the bumper's lower edge, arch to arch, its top
    sloping down to a sharp front edge"""
    y_bot, y_in, y_edge = 0.168, 0.200, 0.180
    inner, outer = [], []
    for a in np.linspace(-1.0, 1.0, 33):
        ang = a * 1.25
        d = np.array((math.sin(ang), 0.0, math.cos(ang)))
        o = np.array((0.0, 0.21, 1.30)) + d * 3.0
        h = shell.hit(tuple(o), tuple(-d))
        if h is None or h[0][2] < SH.ZF + 0.30:
            continue
        p = np.array(h[0])
        nrm = np.array((h[1][0], 0.0, h[1][2]))
        nrm /= max(np.linalg.norm(nrm), 1e-6)
        k = 1.0 - 0.45 * abs(a) ** 3          # shallower towards the arches
        inner.append(p - nrm * 0.012)
        outer.append(p + nrm * 0.07 * k)
    up = lambda p, y: (p[0], y, p[2])
    for a, b, c, d in zip(inner[:-1], inner[1:], outer[:-1], outer[1:]):
        m.face([up(a, y_in), up(b, y_in), up(d, y_edge), up(c, y_edge)], 'trim', smooth=False, out=(0, 1, 0))
        m.face([up(a, y_bot), up(b, y_bot), up(d, y_bot), up(c, y_bot)], 'trim', smooth=False, out=(0, -1, 0))
        mid = (c + d) / 2 - (a + b) / 2
        m.face([up(a, y_bot), up(b, y_bot), up(b, y_in), up(a, y_in)], 'trim', smooth=False, out=tuple(-mid))
        m.face([up(c, y_bot), up(d, y_bot), up(d, y_edge), up(c, y_edge)], 'trim', smooth=False, out=tuple(mid))
    for p, q in ((inner[0], outer[0]), (inner[-1], outer[-1])):
        m.face([up(p, y_bot), up(q, y_bot), up(q, y_edge), up(p, y_in)], 'trim', smooth=False,
               out=(-1 if p[0] < 0 else 1, 0, 0))


def build(body, shell, mats, counts):
    m = Mesh('details')
    front_lip(m, shell)
    intake(m, shell)
    plate(m, (0.0, 0.398), True)      # front: top 0.48 (photos r01, s08), its foot over the mouth
    plate(m, (0.0, 0.378), False)     # rear: s14
    wing(m, shell)
    badges(m, shell)
    mirrors(m, shell)
    air_outlet(m, shell)
    wipers(m, shell)
    handles(m, shell)
    counts['details'] = m.tris()
    m.build(body, mats, weld=1e-6)
    import car_common as CC
    import hayate_kit as HK
    for n in ('c_dash', 'c_plastic', 'c_carpet', 'c_lining'):
        CC.material_for(mats, n)
    c = Mesh('cabin')
    cabin(c, shell)
    fur = HK.Mesh('furniture')
    furnish(fur)
    counts['cabin'] = c.tris() + fur.tris()
    c.build(body, mats, weld=1e-6)
    CC.build(fur, body, mats)
    exhaust(mats, body, counts)
