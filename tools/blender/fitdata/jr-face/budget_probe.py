"""Development probe. No export or baking, compare coverage in car-local space."""
from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
base = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(base), str(base / 'parts')]
args = sys.argv[sys.argv.index('--')+1:]
variant = args[args.index('--variant')+1]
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
