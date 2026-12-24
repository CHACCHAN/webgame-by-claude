"""
The rider of a remodelled bike: leathers (rider_form.py the body in its posture, rider_suit.py folds and design, rider_net.py the
net and its pictures), helmet, gloves, boots and armour (rider_gear.py) in the node `rider`. One figure for the three bikes: the
posture (`rider_form.Pose`), the way of the bar and the colours are the bike's.

Materials of his own: `rider_suit` (2048 × 1024: colour, normal, ORM; the sky's share is in the occlusion), `rider_helmet` (512 ×
1024, both halves read the same picture), `rider_visor`; everything small goes into the bike's atlas.
"""
import os

import numpy as np

import rider_gear as RG
from rider_form import Figure
from rider_net import H, PAD, W, Suit, raster, spread
from rider_suit import Cut, Folds


class Rider:
    """suit = (main, light, accent), helmet = (ground, sweep, border); tris: the leathers' triangles; cache: the folder of the parts kept between builds, the pictures with them"""

    live = {'rider_suit', 'rider_helmet', 'rider_visor'}

    def __init__(self, pose, bar, suit, helmet, tris=20500, step=0.0078, seed=7, plain=None):
        self.pose, self.bar, self.suit_colours, self.helmet_colours, self.tris, self.step, self.seed = pose, bar, suit, helmet, tris, step, seed
        self.small = plain or {}
        self._fig = self.maps = self.cache = None

    @property
    def fig(self):
        self._fig = self._fig or Figure(self.pose)
        return self._fig

    def parts(self):
        g = lambda f, *a: lambda soup: f(soup, self.fig, *a)
        return {'rider_helmet': g(RG.helmet), 'rider_gloves': g(RG.gloves, self.bar), 'rider_boots': g(RG.boots), 'rider_shells': g(RG.shells), 'rider_suit': self.leathers}

    def looks(self):
        main, light, accent = self.suit_colours
        return {'helmet_dark': ('#0e0f11', 0.55, 0.0), 'mesh_dark': ('#050506', 0.85, 0.0), 'strap': ('#101114', 0.75, 0.0), 'collar': ('#0f1013', 0.80, 0.0),
                'rider_plate': ('#26282c', 0.38, 0.25), 'rider_light': (light, 0.42, 0.0), 'slider': ('#17181a', 0.50, 0.0), 'slider_light': (light, 0.46, 0.0),
                'glove': (main, 0.62, 0.0), 'glove_palm': ('#141416', 0.80, 0.0), 'glove_strap': ('#0f1012', 0.66, 0.0), 'glove_light': (light, 0.55, 0.0),
                'boot': (main, 0.52, 0.0), 'boot_flex': ('#121316', 0.72, 0.0), 'boot_light': (light, 0.50, 0.0), 'boot_plate': (light, 0.42, 0.0), 'boot_sole': ('#0c0c0d', 0.85, 0.0), **self.small}

    # ------------------------------------------------------------------ the leathers
    def suit(self):
        return Suit(self.fig, Folds(self.fig), Cut(*self.suit_colours))

    def leathers(self, soup):
        s = self.suit()
        P, N, T = s.net(self.step, RG.covered(self.fig, self.bar))
        n = len(T)
        P, T = thinned(P, T, self.tris / max(n, 1))
        P, N, NS = s.settle(P)
        print('SUIT', n, '->', len(T))
        for c in s.charted(P, N, NS, T):
            soup.items.append(dict(mat='rider_suit', node='rider', group='rider_suit', P=c['P'], N=c['N'], T=c['T'], uv=c['uv'], NS=c['NS'], chart=np.array([('trunk', 'leg', 'arm').index(c['part']), c['side']])))
        maps = s.bake(self.charts(soup.items))
        self.maps = {k: (np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8) for k, m in zip(('base', 'nrm', 'orm'), maps)}
        if self.cache:
            np.savez(os.path.join(self.cache, 'rider_suit_maps'), **self.maps)

    def charts(self, items):
        return [dict(P=i['P'], N=i['N'], NS=i['NS'], T=i['T'], uv=i['uv'], part=('trunk', 'leg', 'arm')[int(i['chart'][0])], side=int(i['chart'][1])) for i in items if i['mat'] == 'rider_suit']

    # ------------------------------------------------------------------ materials
    def materials(self, m, material):
        import bikenext as B
        import car_common as CC
        d = self.maps or np.load(os.path.join(self.cache, 'rider_suit_maps.npz'))
        self.orm = d['orm'].astype(np.float32) / 255
        base, nrm = (CC.new_image('rider_suit_' + k, d[k].astype(np.float32) / 255, k == 'base') for k in ('base', 'nrm'))
        self.orm_image = CC.new_image('rider_suit_orm', self.orm, False)
        m['rider_suit'] = B.image_material('rider_suit', base, self.orm_image, nrm)
        m['rider_helmet'] = B.image_material('rider_helmet', CC.new_image('rider_helmet_base', RG.helmet_picture(*self.helmet_colours)), rough=0.30, coat=1.0)
        m['rider_visor'] = material('rider_visor', '#0b0c0f', 0.13)

    def shaded(self, soup, bvh):
        """the share of the sky the bike and he himself leave the leathers, into the occlusion of their picture"""
        import panelkit as pk
        k = np.ones((H, W), np.float32)
        on = np.zeros((H, W), bool)
        for i in soup.items:
            if i['mat'] != 'rider_suit':
                continue
            s = pk.sky_share(bvh, pk.B(i['P']), pk.B(i['NS']), 32, 0.55, 0.006)
            y, x, t, b = raster(i['uv'], i['T'])
            k[y, x] = (np.clip(0.10 + 0.90 * s ** 0.9, 0, 1)[i['T'][t]] * b).sum(1)
            on[y, x] = True
        k = k[..., None]
        spread(k, on, PAD)
        a = np.ones((H, W, 4), np.float32)
        a[..., :3] = self.orm
        a[..., :1] *= k
        self.orm_image.pixels.foreach_set(a.ravel())
        self.orm_image.update()
        self.orm_image.pack()


def thinned(P, T, share):
    """Blender's collapse of a net to a share of its triangles"""
    import bpy
    me = bpy.data.meshes.new('net')
    me.from_pydata(P.tolist(), [], T.tolist())
    o = bpy.data.objects.new('net', me)
    bpy.context.scene.collection.objects.link(o)
    d = o.modifiers.new('thin', 'DECIMATE')
    d.ratio = min(share, 1.0)
    d.use_collapse_triangulate = True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    e.calc_loop_triangles()
    q = np.empty(len(e.vertices) * 3, np.float32)
    e.vertices.foreach_get('co', q)
    t = np.empty(len(e.loop_triangles) * 3, np.int32)
    e.loop_triangles.foreach_get('vertices', t)
    q, t = q.reshape(-1, 3).astype(float), t.reshape(-1, 3).astype(int)
    bpy.data.objects.remove(o)
    return q, t
