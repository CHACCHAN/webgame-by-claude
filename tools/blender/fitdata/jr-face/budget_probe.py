"""Development probe. No export or baking, compare coverage in car-local space."""
import json
from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
base = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(base), str(base / 'parts')]
args = sys.argv[sys.argv.index('--')+1:]
variant = args[args.index('--variant')+1]
if '--coverage' in args:
    # Save uncompressed triangles before and after the visibility pass.
    # Keep indices into each mesh, so this stays cheap enough to run on
    # several consists while deciding how to preserve thin exposed edges.
    import jr_budget

    output = Path(args[args.index('--coverage')+1])
    before, after = [], []

    def capture(root):
        meshes = []
        for obj in root.children:
            mesh = obj.data
            vertices = [(v.co.x,v.co.z,-v.co.y) for v in mesh.vertices]
            triangles = []
            for face in mesh.loop_triangles:
                a,b,c = face.vertices
                if min(vertices[v][1] for v in (a,b,c)) < 1.37:
                    triangles.append((a,b,c,mesh.materials[face.material_index].name))
            if triangles:
                meshes.append(dict(vertices=vertices, triangles=triangles))
        return meshes

    original = jr_budget.slim

    def compare(root):
        before.append(capture(root))
        stats = original(root)
        after.append(capture(root))
        if len(after) == 3:
            output.write_text(json.dumps([before,after],separators=(',',':')))
        return stats
    jr_budget.slim = compare

if variant == 'kinkou':
    from e231_kinkou_build import build
    build()
elif variant in ('boso','nambu'):
    import jr209
else:
    import e231

total = 0
for i in range(3):
    car = bpy.data.objects['car'+str(i)]
    tris = sum(len(obj.data.loop_triangles) for obj in car.children)
    total += tris
    print("JR-FACE", variant, i, tris, flush=True)
print('JR-FACE', variant, 'total', total, flush=True)
