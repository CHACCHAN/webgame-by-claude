"""Inspection of the decoded delivery models. Both passes use the same light and lens."""
import sys
from pathlib import Path

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import train_kit as K
import showcase


def render(folder, train):
    K.clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(folder / f'{train}-full.glb'), import_pack_images=True)
    showcase.scene(z0=-70, z1=55)
    bpy.context.scene.render.threads = 4
    keikyu = train == 'keikyu1000'
    bogie = 6.0 if keikyu else 6.9
    joint = -9 if keikyu else -10
    centre = 0 if keikyu else -0.8
    views = {
        'chase': ((0, 7.5, bogie - 15), (0, 3.15, 5), 37),
        'roof': ((8.5, 8.5, -5), (0, 3.4, -22), 40),
        'hood': ((3.2, 6.0, centre - 6.4), (0, 3.63, centre), 55),
        'joint': ((4.3, 5.0, joint - 3.3), (0, 3.00, joint), 50),
    }
    for name, view in views.items():
        size = (1920, 1080) if name == 'chase' else (1280, 720)
        showcase.render(view, str(folder / f'{train}-{name}.png'), size=size, samples=5, sun_offset=62)


folder, train = sys.argv[sys.argv.index('--') + 1:]
render(Path(folder).resolve(), train)
