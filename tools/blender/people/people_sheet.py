"""
The people's sheets (`people.py --sheet <folder>`): some of the outfits, before and behind, the heads from near, and a cycle
of the walk; from the shapes and the atlas the game gets, bent as its shader does it. What they wear in the game is put
together by `frontend/src/game/city/people/looks.ts`; these are a dozen of the same kind.
"""
import os

import bpy

import people_kit as K

BLACK, BROWN, GREY = '#1d1917', '#3a281e', '#8d8984'
_SKIN = {'m': ('#bd947a', '#b08569', '#c7a087'), 'w': ('#c7a087', '#cfab93', '#bd947a')}
#: haircuts that lie over the ears (`looks.ts` says the same)
_UNDER = ('messy', 'bob', 'medium', 'long', 'perm', 'beanie')
_RED = {'#bd947a': '#b57d68', '#b08569': '#aa715a', '#c7a087': '#bd8773', '#cfab93': '#c3907d'}


def _person(sex, n, top, bottom, shoes, cut, hair=BLACK, head='young', hat='#23262d', pose=None, **more):
    skin = _SKIN[sex][n % 3]
    name = lambda q: (f'{sex}:{q[0]}', *q[1:])
    look = dict(sex=sex, head=(f'{sex}:{head}' + ('-under' if cut in _UNDER else ''), skin, hair, '#a0655a' if sex == 'm' else '#ad5a58', .5), hair=(f'{sex}:{cut}', hair, hair, hat, .46), top=name(top), bottom=name(bottom), shoes=name(shoes),
                hand_l=(f'{sex}:{more.pop("left", "rest")}', skin, skin, _RED[skin], .5), hand_r=(f'{sex}:{more.pop("right", "rest")}', skin, skin, _RED[skin], .5))
    look.update({k: name(v) for k, v in more.items()})
    return look, pose


def outfits():
    suit, slacks, jeans = '#2b303a', ('slacks', '#2b303a', '#17120f', '#17120f', .8), lambda c: ('jeans', c, '#2a2019', '#8a6a3a', .9)
    leather, trainers = ('leather', '#141211', '#0d0c0b', '#0d0c0b', .36), ('sneaker', '#dcdad4', '#dedbd3', '#c8c4ba', .68)
    one = lambda n, c, r=.88: (n, c, c, c, r)
    m, w = (lambda *a, **k: _person('m', *a, **k)), (lambda *a, **k: _person('w', *a, **k))
    return [
        m(0, ('suit', suit, '#e3e5e7', '#5a2430', .84), slacks, leather, 'parted', right='grip', bag=('briefcase', '#1b1a1c', '#141315', '#8f8c86', .5), pose=dict(clip='walk', frame=2, right='carry')),
        w(0, ('jacket', '#30323c', '#e6e2da', '#e6e2da', .84), ('bare', '#c29a80', '#c29a80', '#c29a80', .7), ('pump', '#17151a', '#0f0e10', '#c29a80', .36), 'tied', skirt=one('tight', '#30323c'), bag=('tote', '#1b1b1d', '#1b1b1d', '#8f8c86', .7), right='grip', pose=dict(clip='walk', frame=17, right='carry')),
        m(1, ('hoodie', '#6d7478', '#d8d8d4', '#d8d8d4', .92), jeans('#33415a'), trainers, 'messy', BROWN, left='grip', thing=('telephone', '#141416', '#8fb4e8', '#141416', .3), bag=('pack', '#23262b', '#23262b', '#8d8d8d', .7), pose=dict(clip='stroll', frame=20, left='phone', gaze='phone')),
        w(1, ('knit', '#b8a58c', '#b8a58c', '#b8a58c', .93), ('bare', '#cfab93', '#cfab93', '#cfab93', .6), ('boot', '#2b2320', '#191412', '#191412', .4), 'long', BROWN, skirt=one('long', '#5a5f4c'), bag=one('shoulder', '#5b4334', .5), pose=dict(clip='stroll', frame=3)),
        m(2, ('shirt', '#dfe4ea', '#dfe4ea', '#24324f', .84), ('slacks', '#4a4e55', '#17120f', '#17120f', .84), leather, 'short', head='grown', bag=one('shoulder', '#1a1a1c', .6), pose=dict(clip='brisk', frame=10)),
        w(2, ('blouse', '#e8e6e1', '#e8e6e1', '#e8e6e1', .74), one('flow', '#6c6258'), ('pump', '#8a7058', '#2b231c', '#bd947a', .4), 'bob', face=one('glasses', '#3a2a20', .4), pose=dict(clip='walk', frame=25)),
        m(3, ('rider', '#23272d', '#4d6f6d', '#c9ccd0', .66), jeans('#2a2c31'), ('sneaker', '#2b2b2d', '#dedbd3', '#b9b5aa', .7), 'cap', bag=('cube', '#26292c', '#26292c', '#b9bcc0', .7), pose=dict(clip='walk', frame=18)),
        w(3, ('cardigan', '#7a8a9a', '#efece6', '#efece6', .93), one('slim', '#22242a'), trainers, 'medium', BROWN, bag=one('shopper', '#cbb798', .62), right='grip', pose=dict(clip='brisk', frame=0, right='carry')),
        m(4, ('blouson', '#4c5140', '#4c5140', '#4c5140', .8), jeans('#232c3e'), trainers, 'short', face=one('glasses', '#17161a', .4), pose=dict(clip='walk', frame=12, left='pocket', right='pocket')),
        w(4, ('hoodie', '#d9cfc0', '#d9cfc0', '#d9cfc0', .92), ('bare', '#cfab93', '#e2e0da', '#cfab93', .6), trainers, 'bun', skirt=one('pleats', '#394257'), bag=one('pack', '#2a2320', .7), pose=dict(clip='walk', frame=6)),
        m(5, ('coat', '#4a4238', '#c8cbd0', '#2c3d3a', .86), ('slacks', '#33343a', '#17120f', '#17120f', .84), leather, 'thin', GREY, head='old', pose=dict(clip='old', frame=6)),
        w(5, ('coat', '#a08a69', '#3a3a40', '#3a3a40', .86), one('slim', '#2a2c33'), leather, 'perm', '#6d6965', head='old', face=one('mask', '#e6e8ea', .8), pose=dict(clip='old', frame=22)),
    ]


def _picture(path, eye, at, wide, size):
    s = K.stage(eye, at, 50, size, 24, ground=eye[1] < 1.38)
    c = bpy.data.cameras['cam']
    c.sensor_fit, c.sensor_width, c.lens = 'HORIZONTAL', 36, 36 * eye[2] / wide
    s.render.image_settings.quality = 88
    K.shoot(path)


def _clear():
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'ground']:
        bpy.data.objects.remove(o)


def sheet(stage, out, only=('front', 'back', 'heads', 'walk')):
    """draws people-front.jpg, people-back.jpg, people-heads.jpg, people-walk.jpg"""
    os.makedirs(out, exist_ok=True)
    who, step = outfits(), .80
    n = len(who)
    for name, yaw in (('front', .35), ('back', 3.5)):
        if name not in only:
            continue
        _clear()
        for i, (look, pose) in enumerate(who):
            stage.figure(look, at=(((n - 1) / 2 - i) * step, 0, 0), yaw=yaw, **pose)
        _picture(f'{out}/people-{name}.jpg', (0, 1.35, 9), (0, .88, 0), step * n + .2, (2000, 460))
    if 'heads' in only:
        _clear()
        for i, (look, pose) in enumerate(who):
            pose = {k: v for k, v in dict(pose, clip='stand', frame=8).items() if k != 'gaze'}
            # (the second row a step up, behind the first)
            stage.figure(look, at=((2.5 - i % 6) * .43 + .10 * (i // 6), .38 * (i // 6) + (.13 if look['sex'] == 'w' else 0), -.65 * (i // 6)), yaw=.5, **pose)
        _picture(f'{out}/people-heads.jpg', (0, 1.72, 6), (0, 1.62, 0), 2.80, (2000, 860))
    if 'walk' not in only:
        return
    # one cycle, seen from the side: a man's, a woman's
    _clear()
    for k in range(8):
        for i, (which, clip, right) in enumerate(((0, 'walk', 'carry'), (5, 'walk', None))):
            stage.figure(who[which][0], at=((7.5 - k - 8 * i) * .82, 0, 0), yaw=-1.57, clip=clip, frame=4 * k, right=right)
    _picture(f'{out}/people-walk.jpg', (0, 1.1, 12), (0, .86, 0), 16 * .82 + .2, (2000, 330))
