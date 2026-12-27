"""Blender -t 4 -b -P render.py -- BLENDER_SOURCE_DIR SERIES OUTPUT_DIR [samples] [view ...]
Camera sign and translation follow the side photographs. The close-up uses
the hood's own frame in each revision, the other views are fixed on the car.
"""
import json
import runpy
import sys
from pathlib import Path

import bpy
from mathutils import Matrix

src, name, out, *opts = sys.argv[sys.argv.index('--') + 1:]
series, _, variant = name.partition('-')
sys.argv = ['blender', '--'] + (['--variant', variant] if variant else [])
sys.dont_write_bytecode = True
if name == 'e231-kinkou':
    # e231.py exits the interpreter after dispatching this one body.
    sys.path[:0] = [src, str(Path(src) / 'parts')]
    import e231_kinkou_build as kb
    kb.build([])
    train = vars(kb)
else:
    train = runpy.run_path(str(Path(src) / (series+'.py')))
import showcase as S
import train_kit as K

S.scene()
sc = bpy.context.scene
sc.render.threads_mode = 'FIXED'
sc.render.threads = 4
sc.cycles.max_bounces = 3
sc.cycles.use_adaptive_sampling = False
samples = int(opts[0]) if opts else 8
dest = Path(out) / name
dest.mkdir(parents=True, exist_ok=True)
views = {
    'hood': None,
    'reference': None,
    'roof': train.get('VIEWS_E231', {}).get('roof', S.VIEWS['roof']),
    'chase': ((0, 7.5, train['BOGIE_Z']-15), (0, 3.68, 1.), 30),
    'detail': ((3.3, 6.35, 3.7), (0, 3.77, -.34), 42),
    'joint': ((3.2, 6.2, -10.9), (0, 3.6, -10), 43),
}
cameras = json.loads(Path(__file__).with_name('cameras.json').read_text())
moved = hasattr(train['RF'], 'roof_set')
# These inspection views are opt-in. Keep the same six primary frames.
extra = {
    'cab': ((2.1, 5.25, 12.65), (0, 3.66, 7.3), 38),
    'motor': ((2.72, 6.74, -16.1), (0, 3.75, -19.23), 43),
    'rear': ((-2.1, 5.25, -52.65), (0, 3.66, -47.3), 38),
    'access': ((2.55, 6.55, -24.1), (0, 3.76, -20.42), 39),
}
for key in opts[1:]:
    if key in extra:
        views[key] = extra[key]
    if key == 'keiyo' and name == 'e233-keiyo':
        views[key] = None
    if key == 'casing' and name in ('e231-sobu', 'e233-saikyo'):
        views[key] = None
for key in opts[1:] or views:
    path = str(dest / (key+'.png'))
    cam = sc.camera
    cam.data.shift_x = cam.data.shift_y = 0
    if views[key] is None:
        close = key == 'hood'
        camera = cameras[series+'-hood' if close else series]
        if key == 'casing':
            camera = json.loads(Path(__file__).with_name('casings.json').read_text())[name]
            anchor = (-20.+(.44 if moved else 0.)) if name == 'e231-sobu' else 0.
            flip = False
        elif key == 'keiyo':
            camera = json.loads(Path(__file__).with_name('keiyo.json').read_text())
            anchor, flip = 0., False
        elif close:
            # 233-0 shows the motor car, with its low box and leads
            # immediately in front of the blank end of the hood.
            anchor = -20. if series == 'e233' else 0.
            if moved:
                anchor += {'e231': -.46, 'jr209': -.40, 'e233': .81}[series]
            if variant:
                raise ValueError('the matched camera is for the base train')
            flip = True
        else:
            # E233 reference: car1 from behind. 209: cab facing away (car2).
            anchor = {'e231': 0., 'jr209': -40., 'e233': -20.}[series]
            flip = series == 'e233'
        eye = camera['eye'].copy()
        r = Matrix(camera['axes'])
        if flip:
            eye[0], eye[2] = -eye[0], -eye[2]
            r = r @ Matrix.Diagonal((-1., 1., -1.))
        eye[2] += anchor
        cam.location = K.B(*eye)
        cam.rotation_euler = Matrix([K.B(*v) for v in (r[0], -r[1], -r[2])]).transposed().to_euler()
        cam.data.sensor_fit = 'HORIZONTAL'
        cam.data.lens = camera['f']*cam.data.sensor_width/camera['size'][0]
        sc.render.resolution_x, sc.render.resolution_y = camera['size']
        crop = camera.get('crop')
        if close and series == 'e233':
            crop = (555, 80, 900, 572)
        if key == 'casing' and name == 'e233-saikyo':
            crop = (2044, 801, 1240, 406)
        if crop:
            # Keep the native pixels of the specified crop.
            x, y, w, h = crop
            width, height = camera['size']
            sc.render.resolution_x, sc.render.resolution_y = w, h
            cam.data.lens *= width/w
            cam.data.shift_x = (x+w/2-width/2)/w
            cam.data.shift_y = (height/2-y-h/2)/w
        sc.render.filepath = path
        sc.cycles.samples = samples
        S.light_from(eye, (0, 3.7, anchor), 35)
        bpy.ops.render.render(write_still=True)
    else:
        cam.data.sensor_fit = 'AUTO'
        S.render(views[key], path, size=(1920, 1080) if key == 'chase' else (1280, 720), samples=samples)
