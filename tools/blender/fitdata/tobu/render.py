"""Blender -t 4 -b -P render.py -- BLENDER_SOURCE_DIR SERIES OUTPUT_DIR [samples] [view ...]
Render the same cameras against either checkout, without writing a delivery file.
"""
import runpy
import sys
from pathlib import Path

import bpy
from mathutils import Matrix

src, series, out, *opts = sys.argv[sys.argv.index('--') + 1:]
sys.argv = ['blender', '--']
train = runpy.run_path(str(Path(src) / f'tobu{series}.py'))
import showcase as S
import train_kit as K

S.scene()
sc = bpy.context.scene
sc.render.threads = 4
sc.cycles.max_bounces = 3
sc.cycles.use_adaptive_sampling = False
samples = int(opts[0]) if opts else 5
dest = Path(out) / series
dest.mkdir(parents=True, exist_ok=True)
views = {
    'roof': train['VIEWS_T'].get('roof', S.VIEWS['roof']),
    'chase': ((0, 7.5, train['BOGIE_Z'] - 15), (0, 3.68, 1.), 30),
    'detail': ((4.2, 6.25, 4.9), (0, 3.77, 0), 44),
    # Approximate directions for the inspection photos, except 31603 (see measure.py).
    'reference': {
        '30000': ((38.819, 5.455, 60.209), (0, 3.7, 0), 152.45),
        '50000': ((-9.6, 2.5, -10.8), (0, 3.55, -4.56), 57),
        '80000': ((18, 1.7, 40), (0, 3.78, 0), 370),
        '90000': ((2.24, 5.28, 3.2), (0, 3.88, .77), 32),
    }[series],
}
for key in opts[1:] or views:
    path = str(dest / (key + '.png'))
    sc.camera.data.shift_x = sc.camera.data.shift_y = 0
    if key == 'reference' and series == '30000':
        # Rows of the camera from OpenCV in game axes. Its +Y and +Z are down and ahead.
        eye = views[key][0]
        r = Matrix(((.88146704, -.07934998, -.46553136), (-.07067164, -.99684623, .03609855),
                    (-.46692760, .00108018, -.88429489)))
        cam = sc.camera
        cam.location = K.B(*eye)
        cam.rotation_euler = Matrix([K.B(*v) for v in (r[0], -r[1], -r[2])]).transposed().to_euler()
        cam.data.lens = 5590 * 36 / 1320
        cam.data.shift_x = (660 - (2653-371)*1320/2865) / 1320
        cam.data.shift_y = -236/1320
        sc.render.resolution_x, sc.render.resolution_y = 1320, 472
        sc.render.filepath = path
        sc.cycles.samples = samples
        S.light_from(eye, (0, 3.7, 0), 35)
        bpy.ops.render.render(write_still=True)
    else:
        S.render(views[key], path, size=(1920, 1080) if key == 'chase' else (1280, 720), samples=samples)
