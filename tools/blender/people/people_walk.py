"""
How the people move. Every clip is worked out here from numbers: the joint angles of normal gait over a stride as the
textbooks print them (hip, knee and ankle in the sagittal plane, the foot's angle to the ground, the pelvis' and the
trunk's small turns: D. A. Winter, The Biomechanics and Motor Control of Human Gait; J. Perry, Gait Analysis), then the
standing foot is held to the ground: heel, sole and ball each stay where they touched while the body passes over them,
the leg is bent to fit (two links), and what that changed runs out over the swing. So whoever is moved by one stride's
length per cycle never slides. Nothing is recorded from anybody.

A clip is a matrix per bone and frame that takes the body as it was modelled (`people_body.JOINTS`) to its pose, in the
figure's own frame: standing at the origin, looking along z. The arms' and the head's matrices are relative to the
chest, so that any arm goes with any gait. No bpy here: `python3 people_walk.py` draws a check.
"""
import math

import numpy as np

FRAMES = 32
#: the arm whose hand holds a strap (solved for the strap's place): a shoulder bag's before the breast, a pack's beside the arm
STRAP = {'m': dict(flex=17.4, out=11.8, bend=133.4, inward=36, hand=15.4), 'w': dict(flex=29.6, out=4.8, bend=134.8, inward=41, hand=14.3)}
#: degrees a neck leans ahead of upright, the head level over it: nobody stands as straight as a tailor's dummy
CARRIED = {'any': 7, 'slouch': 13, 'old': 12}
STRAPS = {'m': dict(flex=-16, out=16.1, bend=146.5, inward=3.3, hand=22.3), 'w': dict(flex=-14.9, out=16.2, bend=148, inward=6.1, hand=26.5)}
#: bones moved in the figure's frame; those of an arm and of the head, relative to the chest
BODY = ['pelvis', 'spine', 'chest', 'thigh_l', 'shin_l', 'foot_l', 'toe_l', 'thigh_r', 'shin_r', 'foot_r', 'toe_r'] + [f'skirt_{i}' for i in range(8)] + [f'long_{i}' for i in range(8)]
ARM = ['upper', 'fore', 'hand', 'hang']
HEAD = ['neck', 'head']

T = np.linspace(0, 1, 21)
#: per 5 % of a stride from heel contact: the thigh to the vertical (ahead +), the knee's bend, the foot to the ground (toes up +)
NORM = {
    'thigh': [23, 22, 19, 15, 10, 5.5, 1, -4, -9, -14, -18, -19.5, -14, -4, 7, 16, 22, 25, 26, 25, 23],
    'knee': [5, 11, 16.5, 18.5, 17, 14, 10.5, 7.5, 6, 6.5, 10, 19, 34, 50, 61, 62, 53, 37, 19, 6, 5],
    'foot': [20, 9, 0, 0, 0, 0, 0, 0, -2, -6.5, -14.5, -30, -51, -62, -58, -43, -24, -6, 9, 18, 20],
}


def periodic(y):
    """a smooth periodic curve through 20 (21) even points"""
    y = np.asarray(y, float)[:20]
    c = np.fft.rfft(y) / 20
    c[9:] = 0

    def f(p):
        p = np.asarray(p, float)
        out = np.full(p.shape, c[0].real)
        for k in range(1, 9):
            out = out + 2 * (c[k].real * np.cos(2 * np.pi * k * p) - c[k].imag * np.sin(2 * np.pi * k * p))
        return out
    return f


def rx(a):
    """a turn about x: looking along z, + lets the top fall ahead (z)"""
    c, s = np.cos(a), np.sin(a)
    m = np.zeros(np.shape(a) + (3, 3))
    m[..., 0, 0] = 1
    m[..., 1, 1], m[..., 1, 2], m[..., 2, 1], m[..., 2, 2] = c, -s, s, c
    return m


def ry(a):
    """a turn about y: + to the left"""
    c, s = np.cos(a), np.sin(a)
    m = np.zeros(np.shape(a) + (3, 3))
    m[..., 1, 1] = 1
    m[..., 0, 0], m[..., 0, 2], m[..., 2, 0], m[..., 2, 2] = c, s, -s, c
    return m


def rz(a):
    """a turn about z: + lifts the left side"""
    c, s = np.cos(a), np.sin(a)
    m = np.zeros(np.shape(a) + (3, 3))
    m[..., 2, 2] = 1
    m[..., 0, 0], m[..., 0, 1], m[..., 1, 0], m[..., 1, 1] = c, -s, s, c
    return m


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1), 1e-9)[..., None]


def ik(a, t, l1, l2, pole):
    """the joint between two links from a to t, bent towards `pole`; the reach ends a hair before the leg is straight"""
    d = t - a
    L = np.clip(np.linalg.norm(d, axis=-1), abs(l1 - l2) + 1e-3, (l1 + l2) * .9995)
    u = unit(d)
    x = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    h = np.sqrt(np.maximum(l1 * l1 - x * x, 0))
    p = unit(pole - u * np.sum(pole * u, -1)[..., None])
    return a + u * x[..., None] + p * h[..., None], a + u * L[..., None]


def frame(down, ahead):
    """a turned set of axes whose −y runs along `down` and whose z looks to `ahead`"""
    y = -unit(down)
    x = unit(np.cross(y, ahead))
    return np.stack([x, y, np.cross(x, y)], -1)


def place(R, at, bind_R, bind_at):
    """the matrix (…, 3, 4) that takes a bone from how it was modelled to how it is"""
    M = R @ np.swapaxes(np.broadcast_to(bind_R, R.shape), -1, -2)
    return np.concatenate([M, (at - np.einsum('...ij,j->...i', M, bind_at))[..., None]], -1)


# how far from the body's axis the skirts hang when nobody pushes them (m; measured on the finished ones, the nearest of
# each set), by height over the ground, for the bearings 0, 45, 90, 135 and 180 degrees from straight ahead; the first set
# is hinged for skirts that end over or at the knee, the second for those that end below it
HANG = {
    .48: ((.45, .55, .65, .75, .85), ((.120, .121, .118, .114, .108), (.119, .117, .115, .113, .108), (.152, .160, .159, .165, .165), (.132, .140, .145, .151, .149), (.127, .131, .134, .136, .130))),
    .21: ((.25, .35, .45, .55, .65, .75, .85), ((.125, .119, .118, .118, .118, .115, .105), (.132, .126, .125, .124, .122, .116, .105), (.173, .173, .177, .180, .181, .180, .176), (.142, .142, .147, .154, .158, .158, .149), (.132, .131, .134, .139, .141, .140, .130))),
}


#: the way each of the hinges lets the hem go (x, z): a leg takes the cloth beside it ahead or back, hardly to the side
SWAY = np.array([unit(np.array(v)) for v in ((0, 1.0), (.36, 1), (1.0, 0), (.36, -1), (0, -1.0), (-.36, -1), (-1.0, 0), (-.36, 1))])


#: where round the waist the cloth is asked whether it clears the legs (24 places by the hinges' own bearing, `people_ink.panels`), and with which hinges each goes
_AT = np.arange(24) / 3
FINE = np.arctan2(.145 * np.sin(_AT * math.pi / 4), .10 * np.cos(_AT * math.pi / 4) - .01)
SHARE = np.maximum(1 - np.abs((_AT[:, None] - np.arange(8) + 4) % 8 - 4), 0)


def narrower(y):
    """how much of its draped width the longest skirt keeps, by height: it fell as a bell, and hangs"""
    return 1 - .17 * smooth(.86, .26, y)


class Figure:
    def __init__(self, joints, sole=.022):
        self.j = {k: np.asarray(v, float) for k, v in joints.items()}
        self.sole = sole
        self.asked = {}
        j = self.j
        self.thigh = float(np.linalg.norm(j['knee'] - j['hip']))
        self.shin = float(np.linalg.norm(j['ankle'] - j['knee']))
        self.upper = float(np.linalg.norm(j['elbow'] - j['shoulder']))
        self.fore = float(np.linalg.norm(j['wrist'] - j['elbow']))
        # from the ankle to where the shoe touches the ground: heel, ball, toe
        self.heel = np.array([0, -j['ankle'][1], j['heel'][2] - j['ankle'][2] - .004])
        self.ball = np.array([0, -j['ankle'][1], j['ball'][2] - j['ankle'][2]])
        self.tip = np.array([0, -j['ankle'][1], j['toe'][2] - j['ankle'][2] + .004])
        # where the left hand holds a handle
        d = unit(j['hand'] - j['wrist'])
        ahead = unit(np.array([0, 0, 1.0]) - d * d[2])
        out = np.cross(ahead, d)
        self.grip = j['wrist'] + (1.0 if j['top'][1] > 1.65 else .905) * (d * .100 - out * np.sign(out[0]) * .020)
        # and from there to the middle of its fist, where a shaft goes through
        self.fist = (1.0 if j['top'][1] > 1.65 else .905) * (d * -.021 - out * np.sign(out[0]) * .003)

    # ---- a leg's bones from hip, ankle and the foot's own turn

    def leg(self, side, hip, ankle, foot, toe, pole):
        j, s = self.j, np.array([side, 1, 1])
        knee, ankle = ik(hip, ankle, self.thigh, self.shin, pole)
        out = {}
        for name, a, b in (('thigh', hip, knee), ('shin', knee, ankle)):
            A, C = j['hip' if name == 'thigh' else 'knee'] * s, j['knee' if name == 'thigh' else 'ankle'] * s
            out[name] = place(frame(b - a, pole), a, frame(C - A, np.array([0, 0, 1.0])), A)
        out['foot'] = place(foot, ankle, np.eye(3), j['ankle'] * s)
        ball = ankle + np.einsum('...ij,j->...i', foot, (j['ball'] - j['ankle']) * s)
        out['toe'] = place(toe, ball, np.eye(3), j['ball'] * s)
        out['hip_at'], out['knee_at'], out['ankle_at'] = hip, knee, ankle
        out['bend'] = np.degrees(np.pi - np.arccos(np.clip(np.sum(unit(hip - knee) * unit(ankle - knee), -1), -1, 1)))
        return out

    def upright(self, pelvis_at, pelvis_R, spine_R, chest_R):
        """pelvis, spine and chest as a chain"""
        j = self.j
        P = place(pelvis_R, pelvis_at, np.eye(3), j['pelvis'])
        at = pelvis_at + np.einsum('...ij,j->...i', pelvis_R, j['spine'] - j['pelvis'])
        S = place(spine_R, at, np.eye(3), j['spine'])
        at = at + np.einsum('...ij,j->...i', spine_R, j['chest'] - j['spine'])
        return P, S, place(chest_R, at, np.eye(3), j['chest'])

    def skirt(self, P, legs, frames, loose=1.0, hem=.48):
        """
        Eight hinges round the waist, each with its panel of cloth down to `hem` m over the ground: a leg that comes nearer
        pushes the panel out at once (it never goes through), and it falls back a moment later.
        """
        j, out = self.j, []
        waist = j['spine'][1] - .03
        # (cloth hangs down from the waist, whichever way the hips tip under it)
        R0 = P[..., :3]
        level_, tip = ry(np.arctan2(R0[..., 0, 2], R0[..., 2, 2])), .3
        X = R0[..., 0] * tip + level_[..., 0] * (1 - tip)
        Y = unit(R0[..., 1] * tip + level_[..., 1] * (1 - tip))
        X = unit(X - Y * np.sum(X * Y, -1)[..., None])
        R0 = np.stack([X, Y, np.cross(X, Y)], -1)
        band = np.array([0, waist, j['pelvis'][2]])
        P = np.concatenate([R0, (np.einsum('...ij,j->...i', P[..., :3], band) + P[..., 3] - np.einsum('...ij,j->...i', R0, band))[..., None]], -1)
        heights, hang = HANG[hem]
        around = np.arange(8) * math.pi / 4
        n_ = np.stack([np.sin(around), 0 * around, np.cos(around)], -1)
        hinges = np.array([0, waist, 0]) + n_ * (.145, 0, .10)
        # where the legs are at each height
        lines = []
        for L in legs:
            hip = L['hip_at']
            q = [(hip * (1 - s) + L['knee_at'] * s if s <= 1 else L['knee_at'] * (2 - s) + L['ankle_at'] * (s - 1)) for s in np.linspace(.2, 2, 37)]
            q = np.stack(q, 1)
            lines.append(np.einsum('...ji,...nj->...ni', P[..., :3], q - P[:, None, :, 3]))
        r_ = np.interp(np.linspace(.2, 2, 37), [.3, .65, 1, 1.35, 1.7, 2], [.074, .066, .062, .060, .046, .038])
        # (from a little under the hem: that is where a stretched leg reaches out furthest; a long one lies on the calf in a fold, not in a line)
        levels, f = np.linspace(hem - (.04 if hem < .3 else .09), waist - .20, 10), np.arange(frames)
        rounds = []
        for y in levels:
            here = []
            for b in lines:
                far = np.abs(b[..., 1] - y)
                k = far.argmin(1)
                here.append(np.c_[b[f, k][:, 0], b[f, k][:, 2], np.where(far[f, k] < .06, r_[k] + .015 + .02 * (hem < .3) * (1 - smooth(.35, .5, y)), -9)])
            rounds.append(np.stack(here, 1))
        still = np.array([np.interp(np.abs(FINE), np.arange(5) * math.pi / 4, [np.interp(y, heights, h) for h in hang]) for y in levels])
        need = self.wrap(rounds, still, waist - levels).max(0)
        # what is pushed out ahead and behind is drawn in at the sides: the hem is only so long
        still = np.array([np.interp(hem, heights, hang[min(i, 8 - i)]) for i in range(8)])

        def girth(turn):
            q = (n_ * still[:, None])[:, [0, 2]] + np.tan(np.clip(turn, -1.2, 1.2))[..., None] * (waist - hem) * SWAY
            return np.sum(np.linalg.norm(q - np.roll(q, 1, -2), axis=-1), -1)
        most = {.48: 1.06, .21: 1.16}[hem]
        lo, hi = np.full(frames, -.20), np.zeros(frames)
        for _ in range(20):
            m_ = (lo + hi) / 2
            big = girth(np.maximum(need, m_[:, None])) > most
            lo, hi = np.where(big, lo, m_), np.where(big, m_, hi)
        needs = np.clip(np.maximum(need, lo[:, None]), -.25, 1.0)
        needs, turns = np.where(needs > 0, needs * loose, needs), []
        for i in range(8):
            hinge = hinges[i]
            need = needs[:, i]
            # (out at once, back with the cloth's own weight; over a few strides so that the round closes)
            y, k, track = need[0], 1 - math.exp(-1 / (.09 * frames)), []
            for q in range(4 * frames):
                y = max(need[q % frames], y + k * (need[q % frames] - y))
                track.append(y)
            turn = np.array(track[-frames:])
            c, s = np.cos(turn), np.sin(turn)
            axis = np.array([SWAY[i, 1], 0, -SWAY[i, 0]])
            # a turn about a level line through the waist that lifts the hem the way it sways
            K_ = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
            R = np.eye(3) + s[:, None, None] * (-K_) + (1 - c)[:, None, None] * (K_ @ K_)
            local = np.concatenate([R, (hinge - np.einsum('...ij,j->...i', R, hinge))[..., None]], -1)
            turns.append(turn)
            out.append(np.concatenate([P[..., :3] @ local[..., :3], (np.einsum('...ij,...j->...i', P[..., :3], local[..., 3]) + P[..., 3])[..., None]], -1))
        self.asked.setdefault(hem, []).append((levels, rounds, np.stack(turns, -1), waist))
        return out

    def wrap(self, rounds, still, below):
        """
        How far each hinge is turned at least so that no leg stands through the cloth, which goes with the two hinges beside it: levels ×
        frames × 8 (rad; − = drawn in). `rounds`: per level the legs' rounds (frames × legs × x, z, radius), `still`: how far from the axis
        the cloth hangs there by itself, for `FINE`; `below`: how far under the hinges the level is.
        """
        out = []
        for legs, hangs, H in zip(rounds, still, below):
            # (points round each leg; the cloth has to be further out than those in the same direction)
            k = np.arange(16) * math.pi / 8
            skin = (legs[:, :, None, :2] + legs[:, :, None, 2:] * np.stack([np.sin(k), np.cos(k)], -1)).reshape(len(legs), -1, 2)
            there = np.repeat(legs[..., 2] > 0, 16, axis=1)
            rest = hangs[:, None] * np.stack([np.sin(FINE), np.cos(FINE)], -1)
            # (never drawn in past the middle: turned inside out the round found no leg behind it, and every long skirt had one through it at each step)
            push = np.repeat(-np.minimum(math.tan(.25) * H, .5 * np.abs(np.sum(rest[::3] * SWAY, -1)))[None], len(legs), 0)
            for _ in range(28):
                q = rest + np.einsum('fi,ki,id->fkd', push, SHARE, SWAY)
                r = np.roll(q, -1, 1)
                e = r - q
                N = unit(np.stack([-e[..., 1], e[..., 0]], -1))
                past = lambda c: c[..., None, 1] * skin[:, None, :, 0] - c[..., None, 0] * skin[:, None, :, 1]
                faces = (past(q) >= 0) & (past(r) < 0) & (np.einsum('fkd,fld->fkl', q + r, skin) > 0) & there[:, None]
                over = np.where(faces, np.einsum('fkd,fld->fkl', N, skin) - np.sum(N * q, -1)[..., None], 0).max(-1)
                by = np.maximum(np.einsum('fkd,id->fki', N, SWAY), 0) * (SHARE + np.roll(SHARE, -1, 0)) / 2
                push = push + .6 * (over[..., None] * by / np.maximum((by * by).sum(-1), .12)[..., None]).max(1)
            out.append(np.arctan(push / H))
        return np.array(out)

    def loose(self, p, takes, hem=.48):
        """
        How much of the hinges' turns a garment takes, for the bearings 0, 45 … degrees: they are turned out as far as the closest of the skirts
        must give way to the legs, and what stands off further by itself has that room already. Given all of it a coat walked about as a bell.
        `p`: its places; `takes`: what share of a turn a height gets anyhow. Every way of walking and standing is asked.
        """
        bearing, r, out = np.arctan2(p[:, 0], p[:, 2]), np.hypot(p[:, 0], p[:, 2]), np.full(8, .15)
        beside = [np.abs(np.angle(np.exp(1j * (bearing - a)))) < .16 for a in FINE]
        for levels, rounds, turns, waist in self.asked[hem]:
            for y, legs in zip(levels, rounds):
                share, here = float(takes(np.array([y]))[0]), [b & (np.abs(p[:, 1] - y) < .022) for b in beside]
                if share < .12 or not all(h.any() for h in here):
                    continue
                need = self.wrap([legs], [np.array([np.percentile(r[h], 25) for h in here])], [waist - y])[0]
                out = np.maximum(out, np.where(turns > math.radians(3), need / np.maximum(turns, .05), 0).max(0) / share)
        # (over 1: the turn is whole further up already than what hangs there otherwise takes)
        return np.minimum(out, 2.2)

    # ---- walking

    def walk(self, stride, stance=.62, width=.085, drop=None, bob=.021, sway=.018, lean=2.5, turn=4.5, side=4.0, trunk=4.5, stoop=0.0, bent=0.0, knees=1.0, clear=.012, out=6):
        """a stride of `stride` metres in FRAMES frames; the left heel touches down at 0"""
        j, n = self.j, FRAMES
        p = np.arange(n) / n
        thigh, knee, foot = (periodic(NORM[k]) for k in ('thigh', 'knee', 'foot'))
        k = stride / 1.40 / (self.thigh + self.shin) * .807
        reach = self.thigh + self.shin
        # the pelvis: lowest just after both feet are down, over the standing leg between; it turns, tips and leans
        up = [bob, .29, 0.0, 0.0]

        def pelvis(q, d):
            y = j['pelvis'][1] - d + up[0] * np.cos(4 * np.pi * (q - up[1])) + up[2] * np.cos(8 * np.pi * q) + up[3] * np.sin(8 * np.pi * q)
            return np.stack([sway * np.cos(2 * np.pi * (q - .29)), y, j['pelvis'][2] + .006 * np.cos(4 * np.pi * (q - .06))], -1)

        def tilt(q):
            return ry(np.radians(-turn) * np.cos(2 * np.pi * (q - .02))) @ rz(np.radians(side) * np.cos(2 * np.pi * (q - .14))) @ rx(np.radians(lean * .3 + bent * .5) * np.ones_like(q))

        def pitch(q):
            a = foot(q)
            # (flat while it stands flat)
            flat = smooth(.055, .085, q % 1) * (1 - smooth(.33, .42, q % 1))
            return np.radians(a * (1 - flat)) * np.where(np.abs(a) > 0, 1, 1)

        ts, toe_out = stance, np.radians(out)
        # (how far ahead of the hip the heel touches down: found below)
        zero = [.2 * stride]

        def stand(q):
            """where the ankle must be while the foot stands: its contact goes back evenly with the ground"""
            a = pitch(q)
            R = rx(-a)
            z0 = zero[0] - self.heel[2]
            heel = np.stack([0 * q, 0 * q, z0 + self.heel[2] - stride * q], -1)
            by_heel = heel - np.einsum('...ij,j->...i', R, self.heel)
            tp = np.radians(-24) * smooth(.54, ts, q)
            tip = np.stack([0 * q, 0 * q, z0 + self.tip[2] - stride * q], -1)
            ball = tip - np.einsum('...ij,j->...i', rx(-tp), self.tip - self.ball)
            by_ball = ball - np.einsum('...ij,j->...i', R, self.ball)
            w = smooth(.14, .30, q)[..., None]
            return by_heel * (1 - w) + by_ball * w, tp

        def swing_free(q, d):
            """the ankle by the textbook's angles alone, hung from the hip"""
            a, b = np.radians(thigh(q) * k ** .9), np.radians(knee(q) * knees)
            hip = pelvis(q, d)[..., 1:] + np.array([j['hip'][1] - j['pelvis'][1], j['hip'][2] - j['pelvis'][2]])
            y = hip[..., 0] - self.thigh * np.cos(a) - self.shin * np.cos(a - b)
            z = hip[..., 1] + self.thigh * np.sin(a) + self.shin * np.sin(a - b)
            return np.stack([0 * q, y, z], -1)

        def ankle(q, d):
            q = q % 1
            on, tp = stand(np.minimum(q, ts))
            free = swing_free(q, d)
            # what the ground asked for beyond the textbook runs out from toe-off to the next heel contact
            off = stand(np.array([ts]))[0][0] - swing_free(np.array([ts]), d)[0]
            to = stand(np.array([0.0]))[0][0] - swing_free(np.array([1.0]), d)[0]
            t = np.clip((q - ts) / (1 - ts), 0, 1)
            w = (t * t * (3 - 2 * t))[..., None]
            air = free + off * (1 - w) + to * w
            # toes, ball and heel clear the ground
            R = rx(-pitch(q))
            sole = np.min([np.einsum('...ij,j->...i', R, u)[..., 1] for u in (self.tip, self.ball, self.heel)], axis=0)
            need = clear * np.sin(np.pi * np.clip(t, 0, 1))
            air[..., 1] += np.maximum(need - air[..., 1] - sole, 0) * smooth(0, .15, t) * (1 - smooth(.93, 1, t))
            standing = (q <= ts)[..., None]
            return np.where(standing, on, air), np.where(q <= ts, tp, np.radians(-24) * (1 - smooth(ts, ts + .10, q)))

        # How high the pelvis rides, how it rises and sinks, and how far ahead the heel comes down: so that the knee of the
        # standing leg bends as the textbook's does, with the foot where it must be.
        q = np.linspace(0, ts, 40)
        want, at0 = knee(q) * knees, np.stack([np.full_like(q, width / 2), 0 * q, 0 * q], -1)

        def off(v):
            zero[0], up[:] = v[0] * stride, [v[2], v[3], v[4], v[5]]
            a, _ = stand(q)
            P, R = pelvis(q, v[1]), tilt(q)
            hip = P + np.einsum('...ij,j->...i', R, j['hip'] - j['pelvis'])
            L = np.linalg.norm(a + at0 - hip, axis=-1)
            bend = np.degrees(np.arccos(np.clip((L ** 2 - self.thigh ** 2 - self.shin ** 2) / (2 * self.thigh * self.shin), -1, 1)))
            stiff = ((v[2] - bob) / .004) ** 2 + ((v[3] - .29) / .02) ** 2 + (v[4] / .003) ** 2 + (v[5] / .003) ** 2 + ((v[0] - .2) / .03) ** 2
            return float(np.mean((bend - want) ** 2)) + 1.5 * stiff + 3e4 * max(0, L.max() / reach - .9985)
        dice, best = np.random.default_rng(7), np.array([.2, .03, bob, .29, 0, 0])
        low, size = off(best), np.array([.02, .012, .004, .02, .003, .003])
        for i in range(3000):
            v = best + dice.normal(size=6) * size * (.05 + .95 * (1 - i / 3000)) * (dice.random(6) < .5)
            m = off(v)
            if m < low:
                best, low = v, m
        off(best)
        drop, self.share, self.miss, self.up = best[1], best[0], math.sqrt(low), [round(float(u), 4) for u in up]
        self.drop = drop

        P, R = pelvis(p, drop), tilt(p)
        legs = []
        for s, q in ((1, p), (-1, (p + .5) % 1)):
            a, tp = ankle(q, drop)
            at = a + np.stack([np.full(n, s * width / 2), 0 * p, 0 * p], -1)
            hip = P + np.einsum('...ij,j->...i', R, (j['hip'] * (s, 1, 1)) - j['pelvis'])
            yaw = ry(np.full(n, s * toe_out))
            F = yaw @ rx(-pitch(q))
            legs.append(self.leg(s, hip, at, F, yaw @ rx(-np.where(q <= ts, tp, np.maximum(tp, pitch(q)) * 0 + tp * 1.0 + pitch(q) * (1 - smooth(ts - .02, ts + .001, q) * 0) * smooth(ts, ts + .10, q))), unit(np.stack([np.full(n, s * .10), 0 * p, np.ones(n)], -1))))
        lean_, st = np.radians(lean), np.radians(stoop)
        chest = ry(np.radians(trunk) * np.cos(2 * np.pi * (p - .02))) @ rz(np.radians(-side * .35) * np.cos(2 * np.pi * (p - .14))) @ rx(np.full(n, lean_ + st + np.radians(bent)))
        spine = ry(np.radians(-turn * .3) * np.cos(2 * np.pi * (p - .02))) @ rz(np.radians(side * .25) * np.cos(2 * np.pi * (p - .14))) @ rx(np.full(n, lean_ * .7 + st * .4 + np.radians(bent) * .8))
        U = self.upright(P, R, spine, chest)
        return U, legs, chest

    def run(self, stride, stance=.36, bob=.040, lean=8):
        """a short trot: both feet off the ground between two steps"""
        j, n = self.j, FRAMES
        p = np.arange(n) / n
        zero, drop = .16 * stride, .058
        P = np.stack([.010 * np.cos(2 * np.pi * (p - .18)), j['pelvis'][1] - drop - bob * np.cos(4 * np.pi * (p - .16)), np.full(n, j['pelvis'][2])], -1)
        R = ry(np.radians(-7) * np.cos(2 * np.pi * (p - .02))) @ rz(np.radians(4) * np.cos(2 * np.pi * (p - .16))) @ rx(np.full(n, np.radians(lean * .6)))
        legs = []
        A = -self.j['ankle'][1]
        for s, q in ((1, p), (-1, (p + .5) % 1)):
            t = np.clip((q - stance) / (1 - stance), 0, 1)
            pitch = np.interp(q, [0, .08, .16, .24, .36, .46, .60, .76, .90, 1.0], [6, 0, 0, -10, -46, -78, -82, -40, 0, 6])
            a = np.radians(pitch)
            F = rx(-a)
            ground = np.stack([0 * q, 0 * q, zero + self.ball[2] - stride * np.minimum(q, stance)], -1)
            on = ground - np.einsum('...ij,j->...i', F, self.ball)
            e0 = np.array([0, 0, zero + self.ball[2] - stride * stance]) - (rx(-np.radians(np.array([-46.])))[0] @ self.ball)
            e1 = np.array([0, 0, zero + self.ball[2]]) - (rx(-np.radians(np.array([6.])))[0] @ self.ball)
            w = t * t * (3 - 2 * t)
            air = e0 * (1 - w)[..., None] + e1 * w[..., None]
            air[..., 1] += .30 * np.sin(np.pi * t) ** 1.0 * (1 - .55 * t)
            air[..., 2] += -.07 * np.sin(np.pi * np.clip(t * 1.7, 0, 1)) + .10 * np.sin(np.pi * np.clip((t - .45) / .55, 0, 1))
            at = np.where((q <= stance)[..., None], on, air) + np.stack([np.full(n, s * .03), 0 * p, 0 * p], -1)
            hip = P + np.einsum('...ij,j->...i', R, (j['hip'] * (s, 1, 1)) - j['pelvis'])
            legs.append(self.leg(s, hip, at, F, rx(-np.where(q < stance, 0 * a, a * smooth(stance, stance + .1, q))), np.stack([0 * p + s * .05, 0 * p, np.ones(n)], -1)))
        chest = ry(np.radians(9) * np.cos(2 * np.pi * (p - .02))) @ rx(np.full(n, np.radians(lean)))
        spine = rx(np.full(n, np.radians(lean * .8)))
        return self.upright(P, R, spine, chest), legs, chest

    # ---- standing

    def stand(self, shift=.0, hip_drop=0.0, feet=((.10, .02), (.10, -.03)), out=(9, 11), lean=0.0, sway=.006, twist=0.0, stoop=0.0, bent=0.0, stays=0.0, turned=0.0):
        """
        Standing over FRAMES frames (some eight seconds): the weight goes from one leg to the other and back (`shift` m),
        the free side's hip sinks and its knee gives; `feet`: how far out and ahead each foot stands. `stays`: 1 the weight
        is on the left leg all the time, −1 on the right one; `turned`: degrees the hips are turned to the left over the
        feet, the shoulders twice as far.
        """
        j, n = self.j, FRAMES
        p = np.arange(n) / n
        # (it stays on a leg for a while: a flattened wave)
        w = np.tanh(2.2 * np.sin(2 * np.pi * p)) / np.tanh(2.2)
        w = stays + (1 - .92 * abs(stays)) * w * (1 if not stays else .5)
        x = shift * w + sway * np.sin(2 * np.pi * (2 * p + .13))
        reach = self.thigh + self.shin
        P = np.stack([x, np.full(n, j['pelvis'][1] - .004), j['pelvis'][2] + .5 * sway * np.cos(2 * np.pi * (p + .3))], -1)
        R = ry(np.radians(turned + twist * np.sin(2 * np.pi * (p + .1)))) @ rz(np.radians(hip_drop) * w) @ rx(np.full(n, np.radians(bent * .5)))
        legs = []
        # as high as the straighter leg lets it
        for turn in range(3):
            over = np.full(n, -1.0)
            for s, (fx, fz) in ((1, feet[0]), (-1, feet[1])):
                hip = P + np.einsum('...ij,j->...i', R, (j['hip'] * (s, 1, 1)) - j['pelvis'])
                at = np.array([s * fx, j['ankle'][1], j['ankle'][2] + fz])
                flat = np.linalg.norm((at - hip)[..., [0, 2]], axis=-1)
                # (the leg that carries is straight; the free one only must not be longer than it is)
                over = np.maximum(over, (hip[..., 1] - at[1]) - np.sqrt((reach * .9975) ** 2 - flat ** 2))
            P[..., 1] -= over
        for s, (fx, fz), o in ((1, feet[0], out[0]), (-1, feet[1], out[1])):
            hip = P + np.einsum('...ij,j->...i', R, (j['hip'] * (s, 1, 1)) - j['pelvis'])
            at = np.broadcast_to(np.array([s * fx, j['ankle'][1], j['ankle'][2] + fz]), (n, 3))
            F = ry(np.full(n, np.radians(s * o)))
            legs.append(self.leg(s, hip, at, F, F, np.broadcast_to(unit(np.array([s * math.sin(math.radians(o)), 0, 1])), (n, 3))))
        chest = ry(np.radians(turned * 2 - twist * 1.4 * np.sin(2 * np.pi * (p + .16)))) @ rz(np.radians(-hip_drop * (.55 + .25 * abs(stays))) * w) @ rx(np.full(n, np.radians(lean + stoop + bent)))
        spine = ry(np.full(n, np.radians(turned * 1.4))) @ rz(np.radians(-hip_drop * .2) * w) @ rx(np.full(n, np.radians(lean * .5 + stoop * .4 + bent * .8)))
        return self.upright(P, R, spine, chest), legs, chest

    # ---- arms, relative to the chest as it was modelled

    def arm(self, side, flex, out, bend, inward=0.0, hand=0.0, roll=0.0, swing=0.0, across=0.0, fist=0):
        """
        flex: the upper arm ahead of the body; out: away from it; bend: the elbow; inward: how far the forearm is turned
        across the body; hand: the wrist's bend to the palm; roll: the hand turned about the forearm (thumb up +). Degrees,
        each a number or one per frame. The last bone hangs from the grip and stays upright (what is carried); swing: how
        far it lags behind; across: how far it is turned about the upright; fist: it is a shaft, and goes through the fist.
        """
        j, n, s = self.j, FRAMES, np.array([side, 1, 1])
        flex, out, bend, inward, hand, roll, swing = (np.radians(np.broadcast_to(np.asarray(v, float), (n,))) for v in (flex, out, bend, inward, hand, roll, swing))
        S = j['shoulder'] * s
        U = np.stack([side * np.sin(out), -np.cos(out) * np.cos(flex), np.cos(out) * np.sin(flex)], -1)
        # the way the elbow opens: ahead, turned inwards
        ahead = np.stack([-side * np.sin(inward), 0 * flex, np.cos(inward)], -1)
        ahead = unit(ahead - U * np.sum(ahead * U, -1)[..., None])
        V = U * np.cos(bend)[..., None] + ahead * np.sin(bend)[..., None]
        E = S + U * self.upper
        W = E + V * self.fore
        bs, be, bw = j['shoulder'] * s, j['elbow'] * s, j['wrist'] * s
        z = np.array([0, 0, 1.0])
        up = place(frame(U, ahead), S, frame(be - bs, z), bs)
        # (the forearm's own front: a little further round as the elbow bends)
        fa = unit(ahead * np.cos(bend)[..., None] - U * np.sin(bend)[..., None])
        side_ = np.cross(fa, V)
        ra = fa * np.cos(roll)[..., None] + side * side_ * np.sin(roll)[..., None]
        fo = place(frame(V, fa * np.cos(roll * .5)[..., None] + side * side_ * np.sin(roll * .5)[..., None]), E, frame(bw - be, z), be)
        H = frame(V, ra)
        bend_hand = rz(-side * hand)
        ha = place(H @ bend_hand, W, frame(j['hand'] * s - bw, z), bw)
        G = self.grip * s
        ho = place(ry(np.full(n, side * np.radians(across))) @ rx(swing), np.einsum('...ij,j->...i', ha[..., :3], G + fist * self.fist * s) + ha[..., 3], np.eye(3), G)
        return np.stack([up, fo, ha, ho])


def clips(joints, sex):
    """
    Everything one body can do. Returns {'body': [(name, stride m or 0, speed m/s, array bones × frames × 3 × 4)], 'arm_l', 'arm_r', 'head': the same}.
    """
    f, n = Figure(joints), FRAMES
    p = np.arange(n) / n
    m = sex == 'm'
    k = (f.thigh + f.shin) / .807
    wave = lambda at=0.0, times=1: np.cos(2 * np.pi * (times * p - at))
    body, arms, heads = [], {1: [], -1: []}, []

    def add(name, stride, speed, made, loose=1.0):
        (P, S, C), (l, r), chest = made
        rows = [P, S, C] + [l[b] for b in ('thigh', 'shin', 'foot', 'toe')] + [r[b] for b in ('thigh', 'shin', 'foot', 'toe')] + f.skirt(P, (l, r), n, loose=loose) + f.skirt(P, (l, r), n, loose=loose, hem=.21)
        body.append((name, stride, speed, np.stack(rows)))
        # the head that keeps level over a turning chest
        N, H = f.j['neck'], f.j['head']
        back = np.swapaxes(chest, -1, -2)
        half = rx(np.zeros(n))
        neck = place(back @ ry(np.radians(0) * p) @ rx(np.full(n, np.radians(CARRIED['old' if 'old' in name else 'slouch' if name == 'slouch' else 'any']))), np.broadcast_to(N, (n, 3)), np.eye(3), N)
        at = np.einsum('...ij,j->...i', neck[..., :3], H) + neck[..., 3]
        head = place(back @ rx(np.radians(1.0) * wave(.12, 2) + np.radians(2 if 'old' in name else 0)) @ half, at, np.eye(3), H)
        heads.append((name, np.stack([neck, head])))
        return l, r

    w = .085 if m else .070
    for name, stride, speed, more in (
        ('stroll', 1.10 * k, .85, dict(bob=.013, sway=.022, lean=.5, turn=3.5, trunk=3, side=3.2, stance=.645, width=w + .01)),
        ('walk', 1.40 * k, 1.30, dict(bob=.021, sway=.018, lean=1, turn=4.5 if m else 5.5, trunk=4.5, side=3.8 if m else 5.2, width=w)),
        ('brisk', 1.62 * k, 1.70, dict(bob=.028, sway=.015, lean=3, turn=6, trunk=6, side=4.2 if m else 5.6, stance=.605, width=w - .01)),
        # (high heels: short steps nearly on one line, the hips turn and tip; a broad man's: his feet apart and turned out, his weight over
        # each in turn)
        ('own', 1.22 * k, 1.20, dict(bob=.017, sway=.020, lean=.5, turn=8, trunk=4.5, side=6.6, stance=.625, width=.040, out=3, knees=1.05)) if not m else
        ('own', 1.36 * k, 1.25, dict(bob=.020, sway=.030, lean=1, turn=4, trunk=6.5, side=3.0, stance=.63, width=w + .045, out=13)),
        ('old', .92 * k, .80, dict(bob=.009, sway=.024, lean=3, turn=2.5, trunk=2, side=2.5, stance=.67, width=w + .03, stoop=9, bent=5, knees=1.15)),
    ):
        add(name, stride, speed, f.walk(stride, **more))
    add('run', 2.05 * k, 2.9, f.run(2.05 * k))
    add('stand', 0, 0, f.stand(.042 if m else .046, 4.5 if m else 6, sway=.004, twist=1.5))
    add('wait', 0, 0, f.stand(.032, 2.8, ((.115, .02), (.100, -.02)), sway=.007, twist=2.5) if m else f.stand(.028, 3.6, ((.072, .025), (.066, -.02)), sway=.007, twist=3))
    add('talk', 0, 0, f.stand(.036, 3.8, ((.11, .05), (.10, -.05)), sway=.007, twist=6, lean=1))
    # how most people wait: all their weight on one leg, the other knee loose, the foot put out ahead of it; nobody does the same for
    # long (`gait.ts` changes them over every quarter of a minute or so)
    if m:
        add('left', 0, 0, f.stand(.070, 6.6, ((.062, -.015), (.135, .095)), out=(7, 26), sway=.004, twist=1.5, stays=1, turned=-6, lean=-1))
        add('right', 0, 0, f.stand(.066, 5.6, ((.160, .035), (.064, -.02)), out=(22, 8), sway=.004, twist=2, stays=-1, turned=7))
        add('slouch', 0, 0, f.stand(.030, 2.8, ((.085, .03), (.100, -.045)), out=(8, 17), sway=.004, twist=1, stays=.6, turned=3, stoop=9, lean=1))
        add('close', 0, 0, f.stand(.016, 1.4, ((.165, .01), (.160, -.02)), out=(16, 18), sway=.008, twist=3, lean=-2))
    else:
        add('left', 0, 0, f.stand(.062, 8.2, ((.044, -.01), (.092, .078)), out=(4, 18), sway=.004, twist=1.5, stays=1, turned=-7, lean=-1))
        add('right', 0, 0, f.stand(.058, 7.2, ((.086, .060), (.044, -.01)), out=(-4, 5), sway=.004, twist=2, stays=-1, turned=8))
        add('slouch', 0, 0, f.stand(.028, 3.6, ((.060, .02), (.070, -.025)), out=(2, 6), sway=.004, twist=1, stays=.6, turned=3, stoop=8, lean=1))
        add('close', 0, 0, f.stand(.016, 1.8, ((.050, .0), (.050, .012)), out=(-3, -2), sway=.006, twist=2.5, stays=-.4))
    add('oldstand', 0, 0, f.stand(.022, 1.6, ((.10, .02), (.10, -.02)), sway=.008, twist=2, stoop=10, bent=6))

    for side in (1, -1):
        q = 0 if side > 0 else .5
        go = wave(q)
        # (the arm goes against its leg: right back when the heel of its side touches down)
        put = lambda name, **a: arms[side].append((name, f.arm(side, **a)))
        put('stroll', flex=2 - 11 * go, out=5, bend=15 - 6 * wave(q + .06), inward=8, roll=8)
        put('walk', flex=3 - (16 if m else 18) * go - 1.5 * wave(2 * q, 2), out=4.5 if m else 5.5, bend=21 - 10 * wave(q + .06), inward=10, roll=10)
        put('brisk', flex=4 - 22 * go - 2 * wave(2 * q, 2), out=5, bend=31 - 14 * wave(q + .06), inward=14, roll=12)
        put('own', **(dict(flex=3 - 14 * go, out=6.5, bend=28 - 9 * wave(q + .06), inward=6, roll=18) if not m else dict(flex=0 - 15 * go, out=9, bend=20 - 8 * wave(q + .06), inward=18, roll=4)))
        put('old', flex=-2 - 7 * go, out=8.5, bend=26 - 4 * wave(q + .06), inward=16, roll=8)
        put('run', flex=-14 - 34 * go, out=13, bend=84 - 10 * go, inward=26, roll=25)
        hang = dict(flex=2.5 + 1.2 * wave(.2 + q), out=(4.5 if m else 7) + .8 * wave(.4), bend=12 + 1.5 * wave(.1), inward=6, roll=8)
        for name in ('stand', 'wait', 'talk', 'left', 'right', 'slouch', 'close', 'oldstand'):
            put(name, **(dict(hang, flex=-8, bend=24) if name == 'oldstand' else dict(hang, flex=3.5, out=(6.5 if m else 9) + .8 * wave(.4), bend=17, inward=7) if name == 'slouch' else hang))
        # what an arm does whatever the legs do
        put('phone', flex=20 + .8 * wave(.3, 2), out=4 if m else 5, bend=93 + 1.2 * wave(.1, 2), inward=33, hand=-4, roll=58)
        # (lower and nearer; and the other hand's thumb on it)
        put('low', flex=9 + .8 * wave(.3, 2), out=6 if m else 7, bend=84 + 1.2 * wave(.1, 2), inward=40, hand=-2, roll=52)
        put('tap', flex=17 + 1.2 * wave(.35, 3), out=5, bend=96 + 1.5 * wave(.2, 4), inward=47, hand=12, roll=62)
        # (solved: the wrist at the mouth of a trousers' pocket, the hand down inside the thigh, where nobody sees it)
        put('pocket', **(dict(flex=-14.3, out=13.1, bend=61.5, inward=31.9, hand=8.8, roll=-8.9) if m else dict(flex=-16.7, out=16.3, bend=69.2, inward=34.7, hand=10.6, roll=-12.3)))
        put('strap', **STRAP[sex], roll=22)
        put('straps', **STRAPS[sex], roll=36)
        put('carry', flex=-1 - 5 * go, out=8.5, bend=7, inward=8, roll=4, swing=3.5 * wave(q + .12))
        put('umbrella', flex=13 + 1.5 * -go, out=10, bend=97 + 1.5 * wave(.1, 2), inward=22, hand=0, roll=8, fist=1, swing=-7 + 1.2 * wave(.2, 2))
        put('speak', flex=16 + 9 * wave(.1, 2) + 4 * wave(.3, 3), out=12 + 4 * wave(.5), bend=78 + 16 * wave(.25, 2) + 7 * wave(.6, 3), inward=20 + 10 * wave(.4), hand=-8, roll=34 + 18 * wave(.2, 2))
        put('fold', flex=24, out=10, bend=100, inward=82 if side > 0 else 78, hand=10, roll=60)
        # (a bag held before the legs with both hands: its broad side ahead)
        put('front', flex=11 + .8 * wave(.2), out=3.5, bend=33, inward=50, hand=16, roll=30, across=84)
        put('clasp', flex=8 + .8 * wave(.2), out=5, bend=42, inward=52, hand=14, roll=30)
    N, H = f.j['neck'], f.j['head']

    def hold(name, nod, yaw=0 * p, tip=0 * p):
        neck = place(rx(np.radians(nod) * .4 * np.ones(n)) @ ry(np.radians(yaw) * .35), np.broadcast_to(N, (n, 3)), np.eye(3), N)
        at = np.einsum('...ij,j->...i', neck[..., :3], H) + neck[..., 3]
        heads.append((name, np.stack([neck, place(ry(np.radians(yaw)) @ rx(np.radians(nod) * np.ones(n)) @ rz(np.radians(tip) * np.ones(n)), at, np.eye(3), H)])))
    hold('phone', 27 + 1.2 * wave(.2, 2), 3 * wave(.35))
    hold('low', 33 + 1.2 * wave(.2, 2), 3 * wave(.35))
    # (eyes on the ground a few steps ahead, as many go)
    hold('ground', 17 + 2 * wave(.15), 3 * wave(.4))
    hold('look', 2 + 2 * wave(.1, 2), 26 * np.tanh(1.8 * wave(.2)) + 6 * wave(.3, 3))
    hold('speak', 2 + 4 * wave(.15, 3) + 2 * wave(.4, 5), 7 * wave(.3) + 4 * wave(.1, 2), 3 * wave(.6))
    return {'body': body, 'arm_l': arms[1], 'arm_r': arms[-1], 'head': heads, 'figure': f}


def check(joints, sex):
    """how far the standing foot slides (mm), and the knee against the textbook"""
    f = Figure(joints)
    k = (f.thigh + f.shin) / .807
    out = []
    for name, stride in (('stroll', 1.10 * k), ('walk', 1.40 * k), ('brisk', 1.62 * k)):
        U, (l, r), _ = f.walk(stride)
        p = np.arange(FRAMES) / FRAMES
        flat = (p > .10) & (p < .31)
        sole = np.einsum('...ij,j->...i', l['foot'][..., :3], f.j['ball'] * (1, 0, 1)) + l['foot'][..., 3]
        slide = sole[flat][:, 2] + stride * p[flat]
        low = min(float((np.einsum('...ij,j->...i', l['foot'][..., :3], f.j[k2] * (1, 0, 1)) + l['foot'][..., 3])[:, 1].min()) for k2 in ('heel',))
        out.append((name, round(stride, 3), 'slide mm', round(1000 * float(np.ptp(slide)), 2), 'drop cm', round(100 * f.drop, 1), 'heel ahead', round(f.share, 3), 'knee off', round(f.miss, 1), f.up, 'knee', [int(round(v)) for v in l['bend'][::2]], 'heel low mm', round(low * 1000, 1)))
    return out


if __name__ == '__main__':
    import os
    import sys
    # (the joints without Blender: the same numbers)
    sys.modules['bpy'] = sys.modules.get('bpy') or type(sys)('bpy')
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'people_body.py')).read()
    ns = {'np': np}
    exec(src[src.index('#: what a shoe'):src.index('#: level slices')], ns)
    for sex in 'mw':
        for row in check(ns['JOINTS'][sex], sex):
            print(sex, *row)
