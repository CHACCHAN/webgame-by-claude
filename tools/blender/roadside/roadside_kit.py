"""
Shared by the roadside parts. In prop_kit's game frame z runs along the road, x is outwards (negative towards
traffic), y up from the edge. The game bends them along the road and replaces materials by name. See
render/roadsideModels.ts for the metric UVs reconstructed after meshopt and structureMaterials.ts for the finishes.
"""
import math
import os
import sys

import bmesh

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'props'))

import prop_kit as K  # noqa: E402


def mats():
    return dict(
        galvanised=K.material('galvanised', '#d4d5d2', metallic=0.12, roughness=0.44),
        bare=K.material('bare', '#a8afaf', metallic=0.78, roughness=0.41),
        grating=K.material('grating', '#585c5e', metallic=0.72, roughness=0.55),
        post_white=K.material('post_white', '#e0e0db', roughness=0.48),
        reflector=K.material('reflector', '#ff9a20', roughness=0.25),
        rust=K.material('rust', '#704e38', metallic=0.24, roughness=0.83),
        pit=K.material('pit', '#050505', roughness=1.0),
        net=K.material('net', '#727775', metallic=0.45, roughness=0.6),
        rope=K.material('rope', '#4c4e4d', metallic=0.5, roughness=0.65),
    )


def sheet(m, mat, rows, flip=False):
    """Bent sheet. The face points along the row advance crossed with the section advance. Roadside metal is
    double sided in the game. Share the crease vertices for curvature and spend the triangles on the folded edges."""
    bm = bmesh.new()
    prev = None
    for row in rows:
        ring = [bm.verts.new(p) for p in row]
        if prev:
            for j in range(len(ring) - 1):
                bm.faces.new((prev[j], ring[j], ring[j + 1], prev[j + 1]))
        prev = ring
    m.add(bm, mat, closed=False, flip=flip)


# Folded returns at both lips, rounded shoulders between the flat lands the bolts sit on.
# 350 mm tall, the two crests stand 50 mm forward. The span and the terminal share their joining section.
_HALF = [(-0.012, 0.018), (-0.015, 0.027), (-0.047, 0.065), (-0.05, 0.075), (-0.05, 0.119),
         (-0.047, 0.129), (-0.008, 0.169), (0.005, 0.175), (0.017, 0.171)]
W_BEAM = [(x, -y) for x, y in reversed(_HALF)] + _HALF
BEAM_Y = 0.6
BEAM_X = -0.06


def bolt(m, mat, x, y, z, r=0.014, h=0.008):
    """Galvanised coach bolt with a low domed head, facing the traffic."""
    with m.at(K.move(x, y, z) @ K.rot_z(math.pi / 2)):
        m.lathe(mat, [(r, 0), (0, h)], seg=8, caps=(False, False))


def support(m, mt, z):
    """114 mm post, pressed-on zinc cap and a folded channel spacer with the centre fastener."""
    bare = mt['bare']
    m.lathe(mt['galvanised'], [(0.057, -0.25), (0.057, 0.745)], seg=10, cx=0.057, cz=z, caps=(False, False))
    m.lathe(bare, [(0.061, 0.735), (0.061, 0.755), (0.052, 0.767), (0, 0.775)],
            seg=10, cx=0.057, cz=z, caps=(False, False))
    # The open channel sits over the post. The flanges meet the pipe on either side.
    sheet(m, bare, [[(x, y, z + dz) for x, dz in [(0.021, -0.044), (-0.07, -0.044),
                                                 (-0.07, 0.044), (0.021, 0.044)]] for y in (0.514, 0.686)], flip=True)
    bolt(m, bare, BEAM_X - 0.012, BEAM_Y, z, r=0.019, h=0.012)
