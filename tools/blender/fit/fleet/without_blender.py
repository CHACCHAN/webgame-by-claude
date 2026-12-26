"""stands in for Blender's modules, whose names the town vehicles' kits only mention when they are read in, and finds the kits"""
import os
import sys
from pathlib import Path
from unittest.mock import MagicMock

for _m in ('bpy', 'bmesh', 'mathutils', 'mathutils.bvhtree', 'mathutils.geometry', 'mathutils.kdtree'):
    sys.modules[_m] = MagicMock()
sys.dont_write_bytecode = True

FLEET = Path(os.environ.get('FLEET') or Path(__file__).resolve().parents[2] / 'fleet')      # tools/blender/fleet, or another tree's
if not (FLEET / 'fleet_kit.py').exists():
    sys.exit(f'{FLEET} has no fleet_kit.py (the town vehicles came with branch real/traffic): FLEET=<tree>/tools/blender/fleet')
sys.path[:0] = [str(FLEET), str(FLEET.parent / 'cars')]
