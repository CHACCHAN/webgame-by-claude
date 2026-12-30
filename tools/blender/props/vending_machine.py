"""
The drinks machines at a pass' start: three of one common Japanese size (1030 wide, 738 deep, 1830 high, thirty selections; the measures and
where they come from: vending_plan.py), of three invented makers.

As they are built: a steel cabinet on four screw feet with a base plate; hung before it a thick door with rounded edges and its gasket line.
In the door the display case: three rows of samples on shelves behind panes, over each row's edge the price strips leaning back, before them
the button rail, which stands out through the pane (one has to press it). Below, a poster behind its own pane, and what takes the money: the
figures' window, the black plate with return lever and coin throat, the notes' mouth, the card reader, the lock's handle; then the
take-out port with its smoked flap, the change cup, the rating plate; the door's lower edge is cut out over the condenser's air way.
Each stands on a concrete pad that reaches 0.15 m into the ground, held by two tip-over brackets.
Origin: the middle of a machine's footprint on the ground, front to +Z. Nodes `sign_0` … `sign_2`, all at the origin: the game puts them where
they belong (render/TrackScenery.ts).

    blender -t 4 --background --factory-startup --python vending_machine.py -- --out <dir> [--render <dir>]

Out: `vending_body` (baked, prop_bake), `vending_lit` (the case and all that shines: its glow is the light of the case's own LED strips, worked
out by Cycles, times the colours, plus figures and button lamps), `vending_pane` (the panes; the game gives them its own gloss).
"""
import math
import os
import subprocess
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402

import prop_bake as PB  # noqa: E402
import prop_kit as K  # noqa: E402
import vending_plan as P  # noqa: E402

PAD = 0.04                                   # the pad's top over the ground: the plan's heights start there
W, H, D, L, R = P.W, P.H, P.D, P.L, -P.L
ZF = D / 2                                   # the door's face
ZD = ZF - 0.073                              # its back
ZB = ZF - 0.118                              # the display case's back wall
ZG = ZB + 0.040                              # where the samples stand
ZP = ZF - 0.009                              # the panes
CASE_Y = (0.70, 1.78)                        # (paint_vending.py)
ROUND = 0.013                                # the door's edges


def wall(m, mat, at, rect, parts=()):
    """a flat wall: `at(a, b)` gives its points, a to the right and b up as one looks at it; parts (a0, a1, b0, b1, material or None = a hole[, texels per metre])"""
    a0, a1, b0, b1 = rect
    cut = lambda lo, hi, k: sorted({round(v, 6) for v in (lo, hi, *(p[i] for p in parts for i in (k, k + 1) if lo < p[i] < hi))})
    A, B = cut(a0, a1, 0), cut(b0, b1, 2)
    cells = {}
    for i in range(len(A) - 1):
        for j in range(len(B) - 1):
            ca, cb = (A[i] + A[i + 1]) / 2, (B[j] + B[j + 1]) / 2
            of = next(((p[4], *p[5:]) for p in parts if p[0] < ca < p[1] and p[2] < cb < p[3]), (mat,))
            if of[0] is not None:
                cells.setdefault(of, []).append((i, j))
    for (of, *fine), list_ in cells.items():
        bm = bmesh.new()
        v = {}
        pt = lambda i, j: v.setdefault((i, j), bm.verts.new(at(A[i], B[j]))) if (i, j) not in v else v[(i, j)]
        for i, j in list_:
            bm.faces.new([pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)])
        with m.dense(fine[0] if fine else m.dense_now):
            m.add(bm, of, closed=False)
    return A, B


def reveal(m, mat, rect, z0, z1):
    """the four sides of a recess in the front, from z0 (its floor) to z1, seen from within"""
    x0, x1, y0, y1 = rect
    for a, b in (((x0, y0), (x0, y1)), ((x0, y1), (x1, y1)), ((x1, y1), (x1, y0)), ((x1, y0), (x0, y0))):
        m.quad(mat, [(a[0], a[1], z0), (a[0], a[1], z1), (b[0], b[1], z1), (b[0], b[1], z0)], flip=True)


def flat(m, mat, x0, x1, y0, y1, z):
    m.quad(mat, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)])


def slab(m, mat, outline, z0, z1, bevel, front, rim=0.7):
    """a plate of any outline [(x, y)] (counter-clockwise from the front) standing out of the door, its edge rounded"""
    cx, cy = sum(p[0] for p in outline) / len(outline), sum(p[1] for p in outline) / len(outline)
    far = max(math.hypot(x - cx, y - cy) for x, y in outline)
    ring = lambda z, s: [(cx + (x - cx) * s, cy + (y - cy) * s, z) for x, y in outline]
    k = 1 - bevel / far
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in ring(z, s)] for z, s in ((z0, 1), (z1 - bevel, 1), (z1, k))]
    n = len(outline)
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    with m.dense(m.dense_now * rim):
        m.add(bm, mat, closed=False)
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in ring(z1, k)])
    m.add(bm, front, closed=False)


def rounded(x0, x1, y0, y1, r, n=4):
    return [(x, y) for x, y in reversed([(p[0], p[1]) for p in K.rounded_rect((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, r, n)])][::-1]


def hull(circles, n=26):
    """the outline round several circles (x, y, r)"""
    pts = [(x + r * math.cos(k * math.tau / n), y + r * math.sin(k * math.tau / n)) for x, y, r in circles for k in range(n)]
    pts = sorted(set(pts))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    out = []
    for seq in (pts, pts[::-1]):
        part = []
        for p in seq:
            while len(part) >= 2 and cross(part[-2], part[-1], p) <= 1e-9:
                part.pop()
            part.append(p)
        out += part[:-1]
    return out


def turned(m, mat, x, y, profile, seg=16, cap=True):
    """a turned part on the front: [(radius, z)] outwards from the door"""
    bm = bmesh.new()
    rings = [[bm.verts.new((x + r * math.cos(k * math.tau / seg), y + r * math.sin(k * math.tau / seg), z)) for k in range(seg)] for r, z in profile]
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            bm.faces.new([a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]])
    if cap:
        bm.faces.new(rings[-1])
    m.add(bm, mat, closed=False)


def sample(m, mat, form, cx, y0, cz, col, row, seg):
    """a can or bottle: the side one sees, its label from the picture of the machine's samples"""
    prof = P.FORMS[form]
    top, half = prof[-1][1], math.radians(P.WRAP / 2)
    cell = lambda u, v: ((col + .02 + .96 * u) / P.COLUMNS, 1 - (row + .006 + .988 * (1 - v)) / 3)

    def uv(cs):
        if max(c.y for c in cs) - min(c.y for c in cs) < 1e-6:
            return [cell(.5, .985)] * len(cs)
        return [cell(.5 + math.atan2(c.x - cx, c.z - cz) / (2 * half), (c.y - PAD - y0) / top) for c in cs]

    bm = bmesh.new()
    ring = lambda r, y: [bm.verts.new((cx + r * math.sin(half * (2 * k / seg - 1)), y0 + y, cz + r * math.cos(half * (2 * k / seg - 1)))) for k in range(seg + 1)]
    rings = [ring(r, y) for r, y in prof]
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            bm.faces.new([a[i], a[i + 1], b[i + 1], b[i]])
    bm.faces.new(rings[-1])
    with m.uvmap(uv, only=mat):
        m.add(bm, mat, closed=False)


# ------------------------------------------------------------------------------------------------ one machine

def pictures(out):
    d = os.path.join(out, 'tex')
    os.makedirs(d, exist_ok=True)
    r = subprocess.run([K.host_python(), '-I', os.path.join(K.HERE, 'paint_vending.py'), d], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit('paint_vending.py failed:\n' + r.stdout + r.stderr)
    return d


LEVER = {'yogiri': '#e8780f', 'yamabiko': '#e8780f', 'oboro': '#dfe2e4'}
FRONT_UV = lambda p, n: (p.x / W + 0.5, (p.y - PAD) / H)
CASE_UV = lambda p, n: (p.x / W + 0.5, (p.y - PAD - CASE_Y[0]) / (CASE_Y[1] - CASE_Y[0]))


def common():
    s = PB.surface
    return dict(
        black=s('black', '#17181a', roughness=0.42, vary=0.04, dirt=0.35, dust=0.25, wear=0.2, wear_colour='#3a3c40'),
        chrome=s('chrome', '#b9bcbd', metallic=0.9, roughness=0.24, vary=0.05, dirt=0.4, rust=0.05),
        zinc=s('zinc', '#a3a8a8', metallic=0.7, roughness=0.45, rust=0.4, dirt=0.5, foot=0.4, foot_h=0.1),
        rubber=s('rubber', '#131415', roughness=0.8, dirt=0.3),
        pit=s('pit', '#060708', roughness=0.9, dirt=0.0, vary=0.0),
        conc=s('concrete', '#8d8c85', roughness=0.9, vary=0.14, mottle=0.45, mottle_scale=30, grain=0.9, grain_scale=160, dirt=0.7, foot=0.6, foot_h=0.05, moss=0.45),
        white=s('white', '#eef0f0', roughness=0.45, vary=0.02, dirt=0.12),
        led=s('led', '#ffffff', roughness=0.3, emit='#ffffff', dirt=0.0, vary=0.0))


def machine(k, plan, d, c):
    """→ (what is painted and lit from outside, the lit case, the panes)"""
    img = lambda tag: K.load_image(os.path.join(d, f"{plan['name']}_{tag}.png"))
    skin = dict(roughness=0.30, vary=0.03, vary_scale=0.8, rough_vary=0.05, dirt=0.4, streak=0.16, foot=0.3, foot_h=0.3)
    paint = PB.surface(f'paint_{k}', plan['body'], dust=0.4, wear=0.12, rust=0.06, grain=0.03, grain_scale=260, **skin)
    front = PB.surface(f'front_{k}', '#ffffff', image=img('door'), **skin)
    side = PB.surface(f'side_{k}', '#ffffff', image=img('side'), **skin)
    lever = PB.surface(f'lever_{k}', LEVER[plan['name']], roughness=0.35, dirt=0.3)
    case = PB.surface(f'case_{k}', '#ffffff', roughness=0.4, image=img('case'), emit_image=img('glow'), vary=0.0, dirt=0.08)
    goods = PB.surface(f'goods_{k}', '#ffffff', roughness=0.32, image=img('goods'), vary=0.0, dirt=0.06)
    black, chrome, zinc, rubber, pit, conc, white, led = (c[n] for n in ('black', 'chrome', 'zinc', 'rubber', 'pit', 'conc', 'white', 'led'))

    m, s, g = K.M(f'body_{k}'), K.M(f'lit_{k}'), K.M(f'pane_{k}')
    with m.dense(0.32):
        m.box(conc, -0.56, 0.56, -0.15, PAD, -0.43, 0.50, bevel=0.012, seg=1)
    up = K.move(0, PAD, 0)
    with m.at(up), s.at(up), g.at(up):
        # --- the feet on their screws, the tip-over brackets, the base plate, the dark under it
        with m.dense(0.5):
            for sx in (-1, 1):
                for z in (-0.31, 0.29):
                    m.cyl(zinc, (sx * 0.455, 0, z), (sx * 0.455, 0.008, z), 0.027, seg=10, caps=(False, True))
                    m.cyl(zinc, (sx * 0.455, 0.008, z), (sx * 0.455, 0.036, z), 0.008, seg=6, caps=(False, False))
                m.box(zinc, sx * 0.36 - 0.025, sx * 0.36 + 0.025, 0.0, 0.005, 0.30, 0.45)
                m.bolt(zinc, (sx * 0.36, 0.005, 0.42), (0, 1, 0), r=0.010, h=0.009, washer=0.015, stud=0.010)
            m.box(paint, L + 0.004, R - 0.004, 0.030, 0.052, -ZF + 0.01, ZF - 0.003, bevel=0.003, seg=1)
            m.quad(pit, [(L + 0.02, 0.052, ZF - 0.05), (R - 0.02, 0.052, ZF - 0.05), (R - 0.02, 0.105, ZF - 0.05), (L + 0.02, 0.105, ZF - 0.05)])
            for i in range(3):
                m.box(black, L + 0.25, R - 0.22, 0.058 + i * 0.012, 0.062 + i * 0.012, ZF - 0.05, ZF - 0.036)

        # --- the cabinet: sides with the maker's name, top, back with its louvres; the gasket's line, the hinges
        zc = ZD - 0.007
        rect, name = (0, zc + ZF, 0.052, H - 0.006), (0.075, 0.595, 0.42, 1.62)
        with m.dense(0.42), m.uvmap(lambda cs: [((q.z + ZF - name[0]) / 0.52, (q.y - PAD - name[2]) / 1.2) for q in cs], only=side):
            wall(m, paint, lambda a, b: (L, b, -ZF + a), rect, [(*name, side)])
        back = (rect[1] - name[1], rect[1] - name[0], name[2], name[3])
        with m.dense(0.42), m.uvmap(lambda cs: [((zc - q.z - back[0]) / 0.52, (q.y - PAD - name[2]) / 1.2) for q in cs], only=side):
            wall(m, paint, lambda a, b: (R, b, zc - a), rect, [(*back, side)])
        with m.dense(0.25):
            m.quad(paint, [(L, H - 0.006, zc), (R, H - 0.006, zc), (R, H - 0.006, -ZF), (L, H - 0.006, -ZF)])
            air = (-0.40, 0.40, 0.14, 0.60)
            wall(m, paint, lambda a, b: (-a, b, -ZF), (L, R, 0.052, H - 0.006), [(*air, pit)])
            for i in range(9):
                with m.at(K.move(0, 0.165 + i * 0.05, -ZF - 0.006) @ K.rot_x(math.radians(-38))):
                    m.box(paint, -0.40, 0.40, -0.0015, 0.0015, -0.016, 0.016)
            m.tube(rubber, [(0.36, 0.20, -ZF - 0.004), (0.36, 0.19, -0.40), (0.36, 0.06, -0.405), (0.36, -0.04, -0.405)], 0.008, seg=6)
        for a, b in (((L + 0.004, 0.056), (L + 0.004, H - 0.010)), ((L + 0.004, H - 0.010), (R - 0.004, H - 0.010)), ((R - 0.004, H - 0.010), (R - 0.004, 0.056))):
            m.quad(rubber, [(*a, zc), (*b, zc), (*b, ZD), (*a, ZD)], flip=True)
        for y in (0.30, 1.60):
            m.cyl(zinc, (L - 0.006, y - 0.04, ZD - 0.004), (L - 0.006, y + 0.04, ZD - 0.004), 0.007, seg=8)

        # --- the door: its shell with rounded edges, the cut at its foot, the face with the openings
        y0, (ax0, ax1, ax2, ax3, ay) = 0.062, P.ARCH
        foot = lambda dy: [(L, y0), (ax0, y0), (ax1, ay), (ax2, ay), (ax3, y0), (R, y0)] if not dy else [
            (L + dy, y0 + dy), (ax0 - dy * .4, y0 + dy), (ax1 - dy * .4, ay + dy), (ax2 + dy * .4, ay + dy), (ax3 + dy * .4, y0 + dy), (R - dy, y0 + dy)]
        rim = lambda dy: foot(dy) + [(R - dy, H - dy), (L + dy, H - dy)]
        rings = [(0, ZD)] + [(ROUND * (1 - math.cos(t * math.pi / 6)), ZF - ROUND * (1 - math.sin(t * math.pi / 6))) for t in range(4)]
        bm = bmesh.new()
        vs = [[bm.verts.new((x, y, z)) for x, y in rim(dy)] for dy, z in rings]
        for a, b in zip(vs, vs[1:]):
            for i in range(8):
                bm.faces.new([a[i], a[(i + 1) % 8], b[(i + 1) % 8], b[i]])
        with m.dense(0.8):
            m.add(bm, paint, closed=False)
        fy = 0.115
        # (in pieces, so that the atlas need not hold the window's hole; what one reads gets more texels)
        w0, w1, w2, w3 = P.WINDOW
        face = lambda *r, parts=(): wall(m, front, lambda a, b: (a, b, ZF), r, parts)
        face(L + ROUND, R - ROUND, w3, H - ROUND)
        with m.dense(0.5):
            face(L + ROUND, w0, w2, w3)
            face(w1, R - ROUND, w2, w3)
        A, _ = face(L + ROUND, R - ROUND, fy, w2, parts=[(*r, None) for r in (P.POSTER, P.PORT, P.CUP)] + [
            (P.POSTER[1], R - ROUND, 0.635, 0.86, front, 1.6), (P.CUP[0], P.CUP[1], P.CUP[2] - 0.06, P.CUP[2], front, 1.6)])
        low = foot(ROUND)
        m.quad(front, [(x, y, ZF) for x, y in low] + [(x, fy, ZF) for x in reversed(A)])

        # --- the poster behind its pane
        flat(m, front, *P.POSTER, ZF - 0.006)
        reveal(m, black, P.POSTER, ZF - 0.006, ZF)

        # --- the take-out port: a dark lip, the smoked flap hanging back, the bin behind it
        x0, x1, py0, py1 = P.PORT
        reveal(m, black, P.PORT, ZF - 0.070, ZF)
        flat(m, pit, x0, x1, py0, py1, ZF - 0.070)
        m.quad(front, [(x0 + 0.004, py0 + 0.036, ZF - 0.030), (x1 - 0.004, py0 + 0.036, ZF - 0.030), (x1 - 0.004, py1 - 0.006, ZF - 0.006), (x0 + 0.004, py1 - 0.006, ZF - 0.006)])
        m.box(black, x0, x1, py0, py0 + 0.012, ZF - 0.060, ZF + 0.006, bevel=0.004, seg=2)
        m.box(black, x0 - 0.004, x1 + 0.004, py1 - 0.003, py1 + 0.007, ZF - 0.004, ZF + 0.007, bevel=0.003, seg=1)
        for x in (x0, x1):
            m.box(black, x - 0.005, x + 0.004, py0, py1, ZF - 0.004, ZF + 0.004, bevel=0.002, seg=1)

        # --- the change cup: a round bowl in the maker's colour
        x0, x1, cy0, cy1 = P.CUP
        reveal(m, black, P.CUP, ZF - 0.045, ZF)
        flat(m, pit, x0, x1, cy0, cy1, ZF - 0.045)
        cxm = (x0 + x1) / 2
        slab(m, black, rounded(x0 - 0.006, x1 + 0.006, cy1 - 0.002, cy1 + 0.008, 0.004, 2), ZF - 0.002, ZF + 0.006, 0.003, black)
        for x in (x0, x1):
            m.box(black, x - 0.005, x + 0.002, cy0 - 0.004, cy1, ZF - 0.004, ZF + 0.004, bevel=0.002, seg=1)
        with m.dense(1.2):
            bowl = [[(cxm + sx * (x1 - x0) / 2 * 0.98, cy0 + 0.040 - 0.040 * math.cos(t), ZF - 0.040 + 0.052 * math.sin(t)) for sx in (-1, 1)] for t in (0, .55, 1.1, 1.65)]
            for a, b in zip(bowl, bowl[1:]):
                m.quad(lever, [a[0], a[1], b[1], b[0]], flip=False)
                m.quad(lever, [a[0], a[1], b[1], b[0]], flip=True)
        # its flap, hanging before the bowl's upper half
        flat(m, black, x0 + 0.003, x1 - 0.003, cy0 + 0.044, cy1 - 0.003, ZF - 0.012)

        # --- the money: black plate, lever, throat
        with m.dense(1.5):
            lx, ly, lr = P.LEVER
            cx, cy, cr = P.COIN
            slab(m, black, hull([P.LEVER, P.COIN], 24), ZF - 0.001, ZF + 0.011, 0.004, front)
            z = ZF + 0.011
            turned(m, lever, lx, ly - 0.006, [(0.0215, z - 0.001), (0.0205, z + 0.010), (0.017, z + 0.013)], 16)
            t = math.radians(212)
            ex, ey = lx + math.cos(t) * 0.048, ly - 0.006 + math.sin(t) * 0.048
            slab(m, lever, hull([(lx, ly - 0.006, 0.0125), (ex, ey, 0.0075)], 14), z + 0.002, z + 0.017, 0.003, lever)
            turned(m, chrome, cx, cy, [(0.031, z - 0.001), (0.030, z + 0.006), (0.027, z + 0.008), (0.024, z + 0.006), (0.015, z + 0.001)], 20, cap=False)
            turned(m, black, cx, cy, [(0.0155, z + 0.0006), (0.0150, z + 0.0012)], 14)
            m.box(pit, cx - 0.0022, cx + 0.0022, cy - 0.0135, cy + 0.0135, z + 0.0008, z + 0.0022)
            # the notes' mouth: a block with a lit plate over its slot
            x0, x1, ny0, ny1 = P.NOTES
            slab(m, black, rounded(x0, x1, ny0, ny1, 0.006, 3), ZF - 0.001, ZF + 0.010, 0.003, front)
            m.box(black, x0 + 0.008, x1 - 0.008, ny0 + 0.012, ny0 + 0.036, ZF + 0.009, ZF + 0.024, bevel=0.005, seg=2)
            m.box(pit, x0 + 0.014, x1 - 0.014, ny0 + 0.0225, ny0 + 0.0255, ZF + 0.0235, ZF + 0.0245)
            # the card reader
            x0, x1, ry0, ry1 = P.READER
            slab(m, black, rounded(x0, x1, ry0, ry1, 0.016, 4), ZF - 0.001, ZF + 0.026, 0.006, front)
            # the frame of the figures' window
            x0, x1, wy0, wy1 = P.LEDS
            for q in ((x0 - 0.005, x1 + 0.005, wy1, wy1 + 0.004), (x0 - 0.005, x1 + 0.005, wy0 - 0.004, wy0), (x0 - 0.005, x0, wy0, wy1), (x1, x1 + 0.005, wy0, wy1)):
                m.box(black, *q, ZF - 0.001, ZF + 0.004)
            # the lock: its plate, the sunk handle, the key
            x0, x1, ky0, ky1 = P.LOCK
            slab(m, chrome, rounded(x0, x1, ky0, ky1, 0.012, 3), ZF - 0.001, ZF + 0.005, 0.002, chrome)
            xm = (x0 + x1) / 2
            m.box(pit, xm - 0.016, xm + 0.016, ky0 + 0.012, ky1 - 0.012, ZF + 0.0045, ZF + 0.0056)
            m.box(chrome, xm - 0.011, xm + 0.011, ky0 + 0.018, ky1 - 0.016, ZF + 0.004, ZF + 0.018, bevel=0.005, seg=2)
            turned(m, zinc, xm, ky1 - 0.028, [(0.0075, ZF + 0.017), (0.0070, ZF + 0.021)], 10)
            kx, ky = P.KEY
            turned(m, chrome, kx, ky, [(0.0125, ZF - 0.001), (0.0115, ZF + 0.005)], 12)
            m.box(pit, kx - 0.001, kx + 0.001, ky - 0.006, ky + 0.006, ZF + 0.0045, ZF + 0.0056)

        # --- what shines: the case. Walls, shelves, cards, price strips, rails, buttons, samples
        x0, x1, wy0, wy1 = P.WINDOW
        half = P.RAIL[2]
        for a, b, flip in (((x0, wy0), (x0, wy1), False), ((x1, wy0), (x1, wy1), True)):
            s.quad(white, [(*a, ZB), (*b, ZB), (*b, ZF), (*a, ZF)], flip=not flip)
        s.quad(white, [(x0, wy1, ZB), (x1, wy1, ZB), (x1, wy1, ZF), (x0, wy1, ZF)], flip=False)
        s.quad(white, [(x0, wy0, ZB), (x1, wy0, ZB), (x1, wy0, ZF), (x0, wy0, ZF)], flip=True)
        ceiling = wy1
        for row, (shelf, rail) in enumerate(P.SHELVES):
            zs, zr = ZF - 0.034, ZF - 0.018
            flat(s, case, x0, x1, shelf, ceiling, ZB + 0.001)
            with s.dense(0.5):
                s.quad(white, [(x0, shelf, zs), (x1, shelf, zs), (x1, shelf, ZB), (x0, shelf, ZB)])
                if row < 2:
                    s.quad(white, [(x0, rail - half, ZB), (x1, rail - half, ZB), (x1, rail - half, zr), (x0, rail - half, zr)])
            with s.dense(1.35):
                s.quad(case, [(x0, rail + half, zr), (x1, rail + half, zr), (x1, shelf, zs), (x0, shelf, zs)])
            # the rail: half round, its ends closed
            a, b = P.RAIL[0] - 0.006, P.RAIL[1] + 0.006
            sect = [(rail - half * math.cos(t * math.pi / 6), zr + 0.022 * math.sin(t * math.pi / 6)) for t in range(7)]
            bm = bmesh.new()
            v = [[bm.verts.new((x, y, z)) for y, z in sect] for x in (a, b)]
            for i in range(6):
                bm.faces.new([v[0][i], v[1][i], v[1][i + 1], v[0][i + 1]])
            bm.faces.new(v[0])
            bm.faces.new(v[1][::-1])
            with s.dense(1.35):
                s.add(bm, case, closed=False)
                for bx in P.COLS:
                    e = [(bx + P.BUTTON[0] * math.cos(t * math.tau / 14), rail + P.BUTTON[1] * math.sin(t * math.tau / 14)) for t in range(14)]
                    slab(s, case, e, zr + 0.016, zr + 0.0255, 0.0014, case, 0.3)
            # a strip of LEDs behind the edge over the row
            with s.dense(0.3):
                s.box(led, x0 + 0.01, x1 - 0.01, ceiling - 0.007, ceiling - 0.001, ZF - 0.030, ZF - 0.021)
            with s.dense(1.1):
                for i, key in enumerate(plan['rows'][row]):
                    form = key.lstrip('+').split(' ')[0]
                    sample(s, goods, form, P.COLS[i], shelf, ZG, i, row, 8 if form == 'pet' else 9)
            flat(g, 'pane', x0, x1, rail + half, ceiling, ZP)
            flat(s, white, x0, x1, rail - half, rail + half, zr)          # (what the rail is fixed to)
            ceiling = rail - half
        # the figures' window, the reader's and the notes' little lights
        with s.dense(1.4):
            flat(s, case, *P.LEDS, ZF + 0.001)
            flat(s, case, P.READER[0] + 0.014, P.READER[0] + 0.080, P.READER[3] - 0.036, P.READER[3] - 0.014, ZF + 0.0266)
            flat(s, case, P.NOTES[0] + 0.012, P.NOTES[1] - 0.012, P.NOTES[3] - 0.040, P.NOTES[3] - 0.014, ZF + 0.0106)
    m.uv(front, FRONT_UV)
    s.uv(case, CASE_UV)
    return m, s, g


def strips(k):
    """what lights a case for the bake: along the upper edge of every row, down both sides (Blender frame, an object of its own)"""
    x0, x1, _, wy1 = P.WINDOW
    bm = bmesh.new()
    face = lambda pts: bm.faces.new([bm.verts.new(K.B(x, y + PAD, z)) for x, y, z in pts])
    top = wy1
    for shelf, rail in P.SHELVES:
        y = top - 0.0085
        face([(x0 + .01, y, ZF - .030), (x1 - .01, y, ZF - .030), (x1 - .01, y + .001, ZF - .021), (x0 + .01, y + .001, ZF - .021)])
        for x, sx in ((x0 + .002, 1), (x1 - .002, -1)):
            p = [(x, shelf + .01, ZF - .022), (x + sx * .004, shelf + .01, ZF - .014), (x + sx * .004, top - .01, ZF - .014), (x, top - .01, ZF - .022)]
            face(p)
        top = rail - P.RAIL[2]
    me = bpy.data.meshes.new('strips')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(f'strips_{k}', me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.get('strip') or bpy.data.materials.new('strip')
    mat.use_nodes = True
    p = mat.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (0, 0, 0, 1)
    p.inputs['Emission Color'].default_value = (0.93, 0.965, 1.0, 1)
    p.inputs['Emission Strength'].default_value = 30.0
    me.materials.append(mat)
    return ob


def shine(lit, leds, out, mat):
    """the light of the strips on everything in the cases, by Cycles; into the glow of the lit parts' material: light x colour + what shines itself"""
    tex, size = os.path.join(out, 'tex'), 1024
    sc = bpy.context.scene
    sc.cycles.max_bounces = 5
    sc.cycles.diffuse_bounces = 5
    sc.render.threads = 8
    img = bpy.data.images.new('light', size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    nt = mat.node_tree
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    nt.nodes.active = t
    link = next(l for l in nt.links if l.to_socket.name == 'Emission Color')
    glow_from = link.from_socket
    nt.links.remove(link)
    nt.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (0, 0, 0, 1)
    sc.cycles.samples = 512
    bpy.ops.object.select_all(action='DESELECT')
    for ob in lit:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = lit[0]
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6, margin_type='EXTEND', use_clear=True)
    light = PB._pixels(img)[..., :3]
    # brought to the size of the colours, one texel into two
    to_lin = lambda a: np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    colours = next(l for l in nt.links if l.to_socket.name == 'Base Color').from_node.image
    base, glow = to_lin(PB._pixels(colours)[..., :3]), to_lin(PB._pixels(glow_from.node.image)[..., :3])
    n = base.shape[0] // size
    big = np.repeat(np.repeat(light, n, 0), n, 1)
    for ax in (0, 1):                                                # (soft between the texels)
        big = (np.roll(big, 1, ax) + 2 * big + np.roll(big, -1, ax)) / 4
    seen = light.max(-1)
    white = np.percentile(seen[seen > 1e-3], 88)
    print(f'LIGHT the 88th of a hundred: {white:.3f}')
    e = np.clip(big / white * base * 0.82 + glow, 0, 1)
    path = os.path.join(tex, 'vending_lit_glow.png')
    K.write_png(path, PB._to_srgb(e), srgb_colour=True)
    pic = K.load_image(path)
    pic.name = 'vending_lit_glow'
    glow_from.node.image = pic
    nt.links.new(glow_from, nt.nodes['Principled BSDF'].inputs['Emission Color'])
    nt.nodes.remove(t)
    for ob in leds:
        bpy.data.objects.remove(ob)


def build(out):
    d, c = pictures(out), common()
    pane = K.material('vending_pane', '#000000', roughness=0.05)
    p = pane.node_tree.nodes['Principled BSDF']
    p.inputs['Alpha'].default_value = 0.05
    pane.surface_render_method = 'BLENDED'
    body, lit, panes = [], [], []
    only = os.environ.get('ONLY')
    for k, plan in enumerate(P.MACHINES):
        if only and str(k) not in only:
            continue
        m, s, g = machine(k, plan, d, c)
        g.slots = [pane]
        for part, to in ((m, body), (s, lit), (g, panes)):
            ob = part.build(sharp=38)
            ob.location.x = 3.0 * k                                  # apart for the bake, so that none shades another
            ob['k'] = k
            to.append(ob)
    for ob in panes:
        ob.hide_render = True                                        # (no pane takes part in the bakes)
    bpy.context.view_layer.update()
    quick = 2 if os.environ.get('QUICK') else 1
    PB.finish(body, out, 'vending_body', size=2048 // quick, orm_size=1024 // quick, normal=False, near=0.05, wide=0.35, edge=0.006, max_len=2.0, margin=0.0045)   # (the masks are blurred: islands nearer than that stain each other)
    mat = PB.finish(lit, out, 'vending_lit', size=2048, orm_size=512, normal=False, near=0.03, wide=0.12, edge=0.004, max_len=2.0, margin=0.0015, roughness_floor=0.25)
    leds = []
    for ob in lit:
        leds.append(strips(ob['k']))
        leds[-1].location.x = ob.location.x
    shine(lit, leds, out, mat)
    done = []
    for b, l, g in zip(body, lit, panes):
        g.hide_render = False
        top = bpy.data.objects.new(f"sign_{b['k']}", None)
        bpy.context.scene.collection.objects.link(top)
        top['tris'] = 0
        for ob in (b, l, g):
            ob.location.x = 0
            ob.parent = top
        done += [top, b, l, g]
    return done


SPEC = K.Spec('vending_machine.glb', build, [
    dict(name='night', eye=(-0.9, 1.45, 3.0), target=(0, 0.95, 0), lens=40, size=(540, 720), night=True),
    dict(name='front', eye=(0, 1.0, 3.4), target=(0, 0.97, 0), lens=50, size=(540, 720)),
])

if __name__ == '__main__':
    K.run(SPEC)
