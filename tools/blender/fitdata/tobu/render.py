"""Blender -t 4 -b -P render.py -- BLENDER_SOURCE_DIR SERIES OUTPUT_DIR [samples] [view ...]
Render the same cameras against either checkout, without writing a delivery file.
"""
import importlib
import json
import runpy
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

src, series, out, *opts = sys.argv[sys.argv.index('--') + 1:]
sys.argv = ['blender', '--']
ventilation = series == '50000-isesaki'
if ventilation:
    sys.argv.extend(['--variant', 'isesaki'])
sys.dont_write_bytecode = True
# The v3.9.0 files shipped the pre-d83b6a53 section for these two trains.
# Keep that same section for both pictures even when loading the old roof script.
kit = Path(__file__).resolve().parents[2]
if series in ('80000', '90000') and Path(src).resolve() != kit:
    sys.path[:0] = [str(kit / 'parts'), str(kit)]
    old_body = importlib.import_module(f'tobu{series}_body')
    old_body.ROOF = old_body.CAB_ROOF = 3.68
    if series == '80000':
        old_body.Body.CANTRAIL = float('inf')
    else:
        old_body.crossfall = lambda x, y: y

source = '50000' if ventilation else series
train = runpy.run_path(str(Path(src) / f'tobu{source}.py'))
import showcase as S
import train_kit as K

# The comparison skips the exporter's full occlusion bake. Supply
# the folded seams, the finish of the 80000 webs and the 90000 aerial paint.
# Pre-wiring the production materials would skip their normal maps.
for mesh in bpy.data.meshes:
    if any(key in mesh.attributes for key in ('crease_ao', 'panel_ao', 'panel_rgb')):
        K._write_train_ao(mesh, np.ones((len(mesh.loops), 4), np.float32))
        for material in mesh.materials:
            if material.name.endswith('_ac'):
                K._wire_train_ao(material)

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
    'reference': None,
}
cameras = json.loads(Path(__file__).with_name('cameras.json').read_text())
if ventilation:
    cameras.update(json.loads(Path(__file__).with_name('ventilator.json').read_text()))
    cameras[series] = cameras[source]
    views = dict(vent=None, hatch=None, reference=None)
elif series in ('30000', '50000'):
    views.update(overhead=None, cooler=None)
if series == '80000':
    views.update(canal=None, deck=None, end=None)
    # Second 625 x 250 crop of 106975, from (150,620) in the
    # 1320 x 880 frame. Same solved intrinsics and viewing direction.
    camera = cameras['80000-deck']
    cameras['80000-end'] = dict(camera, shift=[.5-(660-150)/625, (440-620-125)/625])
if series == '90000':
    views.update(wide=None, narrow=None)
if 'mounts' in opts[1:]:
    # Optional low inspection of the motor car's conduit and junction
    # box. This does not change the number of views in the owner sheet.
    origin = train['CARS'][1][2] - (6.56 if series == '30000' else 5.57)
    views['mounts'] = ((-2.75, 3.97, origin+.61), (-.76, 3.66, origin), 58)
for key in opts[1:] or views:
    path = str(dest / (key + '.png'))
    sc.camera.data.shift_x = sc.camera.data.shift_y = 0
    if views[key] is None:
        camera = cameras[series if key == 'reference' else series+'-'+key]
        # OpenCV camera +Y and +Z are down and ahead.
        eye = list(camera['eye'])
        r = Matrix(camera['axes'])
        anchor = -6.6 if ventilation and key != 'reference' else 0.
        if key == 'end':
            # The cab has no gangway at +Z. Frame the leading end of
            # the motor car, whose roof is clear at this end.
            anchor = train['CARS'][1][2]
            eye[2] += anchor
        if series == '90000' and key == 'reference':
            # Slide 27 sees only the cooler. Its fan is at the rear, so
            # both views look towards the cab. Keep the same local framing.
            anchor = -.98 if Path(src).resolve() == kit else 0.
            eye = [-eye[0], eye[1], anchor-eye[2]]
            r = r @ Matrix.Diagonal((-1., 1., -1.))
        cam = sc.camera
        cam.location = K.B(*eye)
        cam.rotation_euler = Matrix([K.B(*v) for v in (r[0], -r[1], -r[2])]).transposed().to_euler()
        cam.data.lens = camera['lens']
        cam.data.shift_x, cam.data.shift_y = camera['shift']
        sc.render.resolution_x, sc.render.resolution_y = camera['size']
        sc.render.filepath = path
        sc.cycles.samples = samples
        S.light_from(eye, (0, 3.7, anchor), 35)
        bpy.ops.render.render(write_still=True)
    else:
        S.render(views[key], path, size=(1920, 1080) if key == 'chase' else (1280, 720), samples=samples)
