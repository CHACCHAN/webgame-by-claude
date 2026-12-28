"""Load before either version's roach.py to give it the same close shots in real millimetres."""
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(sys.argv[sys.argv.index('--') - 1]).resolve().parent))
import roach_stage

roach_stage.VIEWS.update({
    'plan': ((0, 420, -19), (0, 0, -19), 186),
    'face': ((0, 17, 19), (0, 3.4, -1.5), 99),
    'shield': ((3, 60, -5.4), (0, 5, -5.4), 135),
    'cover': ((-3, 66, -28), (0, 5, -19), 94),
    'knee': ((40, 7, -23), (10, 3, -24), 73),
    'feet': ((42, 10, -39), (12, 1, -38), 61),
    'lateral': ((175, 11, -18), (0, 4, -18), 108),
})
