"""
Who stands and sits in the shops: the town's own people (`frontend/tools/city/room-people.ts` stills them, `room_people.py` paints them).

WHERE[room]: (who, x, y, which way, how often[, how much higher than he was sat]) a person; the way he faces: 0 the street, 180 the back wall,
90 the right-hand wall (as seen from the street), -90 the left. `ALWAYS` and up: he works there and is there whenever the shop is open.
"""
import json
import math
import os

import numpy as np

ALWAYS = .8
MOST = 6                    # so many of the others at most (a bit each in the game's list of rooms), and all who are always there are one more
STAFF = MOST + 1
STILL = .5                  # who is there at least this often is in the room's picture

WHERE = {
    'konbini': [('clerk_m', 2.1, 2.4, -90, .95), ('clerk_w', 2.1, 3.6, -90, .8), ('reader', -2.05, .9, -90, .5), ('looker_m', -.25, 4.6, 180, .4), ('looker_w', -1.75, 3.2, -90, .4), ('old_w', .85, 1.5, 90, .45)],
    'drugstore': [('clerk_w', 1.9, 5.1, 0, .9), ('looker_w', -.1, 3.2, -90, .6), ('looker_m', -2.05, 2.6, -90, .5), ('old_w', 1.75, 2.4, 90, .5)],
    'ramen': [('cook', -.6, 3.6, 0, .95), ('cook', 1.0, 3.65, 15, .4), ('eater_a', -.7, 2.05, 180, .7, .19), ('eater_b', .75, 2.02, 180, .6, .19), ('guest_m', 0, 2.0, 180, .35, .19)],
    'izakaya': [('cook', -.5, 4.95, 0, .95), ('staff_w', .2, 2.4, 40, .4), ('guest_m', -1.8, 1.52, 0, .6), ('guest_w', -1.8, .66, 180, .5), ('eater_b', 1.9, 2.85, 0, .5), ('eater_a', -.9, 3.72, 180, .5, .23), ('guest_m', .7, 3.75, 180, .4, .23)],
    'cafe': [('staff_w', -.3, 4.35, 0, .95), ('clerk_w', 1.1, 4.4, 20, .4), ('looker_w', -.5, 3.0, 180, .5), ('guest_w', -1.55, 1.95, -90, .5), ('guest_m', -2.5, 1.0, 90, .5), ('eater_a', 2.15, 1.4, 90, .5, .25)],
    'clothes': [('staff_w', 1.5, 3.6, 20, .8), ('looker_w', -1.95, 1.4, -90, .5), ('looker_m', 1.85, 1.2, 90, .4)],
    'books': [('clerk_m', 1.95, 5.05, 0, .8), ('reader', -2.0, 1.4, -90, .6), ('looker_m', .5, 1.5, 180, .5), ('old_w', 1.6, 3.6, -90, .4), ('looker_w', -.2, 3.9, -90, .3)],
    'salon': [('guest_w', -1.85, 2.5, -90, .8), ('staff_w', -1.15, 2.5, -90, .8), ('guest_m', 1.85, 1.0, 90, .5), ('cook', 1.15, 1.0, 90, .5)],
    'atm': [('looker_m', -.45, 3.95, 180, .5), ('old_w', .5, 3.95, 180, .4), ('reader', 2.05, 3.9, 180, .4), ('looker_w', -.2, 3.0, 180, .3)],
    'flowers': [('staff_w', -.5, 3.5, 20, .85), ('looker_w', 1.25, 1.7, -90, .5)],
    'bakery': [('clerk_w', .3, 4.6, 0, .95), ('looker_w', .95, 1.9, -90, .5), ('old_w', -1.6, 2.0, 90, .4), ('looker_m', -.9, 3.2, 180, .4)],
    'phones': [('clerk_m', 0, 5.15, 0, .9), ('guest_m', .8, 3.85, 180, .4), ('looker_m', 0, 1.6, 90, .5), ('clerk_w', -1.9, 2.0, 90, .4)],
    'arcade': [('looker_m', -1.5, 2.85, -90, .6), ('looker_w', -1.35, 3.45, -70, .5), ('reader', 1.5, 1.7, 90, .4), ('clerk_w', .3, 2.6, 0, .3)],
    'parlour': [('eater_b', -1.9, 2.75, -90, .7, .05), ('guest_m', -1.9, 3.97, -90, .5, .05), ('eater_a', 1.9, 1.53, 90, .6, .05), ('guest_w', 1.9, 2.75, 90, .4, .05), ('eater_b', .92, 2.05, -90, .5, .05), ('clerk_w', -1.0, 4.6, 0, .4)],
    'reception': [('reader', -.4, 4.35, 0, .9), ('clerk_w', .75, 4.4, 0, .5), ('looker_w', .3, 3.0, 180, .4), ('guest_m', -2.1, 1.5, 90, .4)],
    'lobby': [('clerk_m', -2.35, 2.6, 90, .85), ('reader', .6, 4.6, 180, .5), ('looker_w', -.3, 2.4, 0, .3)],
    'entry': [('looker_m', .05, 3.7, 180, .3)],
    'late': [('reader', -.75, 4.9, 180, .15)],
    'doctor': [('clerk_w', -.6, 4.8, 0, .85), ('guest_w', -2.0, 2.5, 0, .7), ('guest_m', -.75, 2.5, 0, .55), ('eater_b', -1.5, 1.4, 0, .4), ('old_w', -.25, 3.75, 180, .45), ('eater_a', 2.45, 1.75, -90, .5)],
    'inn': [('clerk_m', -.35, 4.5, 0, .85), ('clerk_w', -1.25, 4.5, 0, .35), ('guest_m', -2.4, 2.2, 90, .5), ('looker_w', -.4, 2.9, 180, .4)],
    'stone': [('looker_w', 1.75, 4.1, 180, .3), ('guest_w', -1.4, 3.3, 0, .25, .02)],
    'garden': [('guest_w', -1.0, 3.35, 0, .3)],
}

_told = {}


def _people(folder):
    if folder not in _told:
        with open(os.path.join(folder, 'people.json')) as f:
            told = json.load(f)
        faces = np.fromfile(os.path.join(folder, 'people.f32'), '<f4').reshape(-1, 4, 8)
        _told[folder] = {p['name']: (i, faces[p['first']:p['first'] + p['count']]) for i, p in enumerate(told['people'])}
    return _told[folder]


def groups(name, low=0.0):
    """everybody of a room as (group, place): `STAFF` who is always there, the others 1 … `MOST`; only those at least `low` often there"""
    k, out = 0, []
    for p in WHERE.get(name, ()):
        if p[4] >= ALWAYS:
            out.append((STAFF, p))
        else:
            k += 1
            assert k <= MOST, name
            out.append((k, p))
    return [(g, p) for g, p in out if p[4] >= low]


def chances(name):
    """how often each group is there"""
    c = [0.0] * MOST
    for g, p in groups(name):
        if g <= MOST:
            c[g - 1] = p[4]
    return c


def stand(room, folder, who):
    """puts `who` (of `groups`) into the room; what they wear are surfaces of its own (`person<n>@<group>/cloth`)"""
    for g, (name, x, y, turn, _, *up) in who:
        i, q = _people(folder)[name]
        room.tex['surfaces']['person%d' % i] = (1.0, 1.0, (1.0, 1.0, 1.0))
        a = math.radians(turn)
        X, Y, Z = q[..., 0], -q[..., 2], q[..., 1] + (up[0] if up else 0)               # his left, behind him, up
        at = np.stack([x + X * math.cos(a) - Y * math.sin(a), y + X * math.sin(a) + Y * math.cos(a), Z], axis=-1).reshape(-1, 3)
        _, first, back = np.unique(np.round(at * 5000).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        n = len(q)
        room.parts.append((at[first].astype(np.float32), back.reshape(n, 4), q[..., 6:8].astype(np.float32), np.ones((n, 3), np.float32), room.slot('person%d@%d/cloth' % (i, g)), True))


def feet(who, folder):
    """where his shade on the floor is darkest"""
    name, x, y, turn = who[:4]
    q = _people(folder)[name][1]
    low = q[..., 1].mean(axis=1) < .25
    a, X, Y = math.radians(turn), q[low][..., 0].mean(), -q[low][..., 2].mean()
    return x + X * math.cos(a) - Y * math.sin(a), y + X * math.sin(a) + Y * math.cos(a)
