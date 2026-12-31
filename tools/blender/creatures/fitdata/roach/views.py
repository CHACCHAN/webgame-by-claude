"""Load before either version's roach.py to give it the same close shots in real millimetres."""
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(sys.argv[sys.argv.index('--') - 1]).resolve().parent))
import roach_stage

roach_stage.VIEWS.update({
    # Frontal specimen with a narrow strip of pronotum above the ocelli.
    'anterior': ((2.3, 9.6, 37), (0, 3.25, -1.5), 121),
    # View of the near rear leg corresponding to the oblique photograph.
    'oblique': ((52, 30, -40.6), (11.3, 3.7, -26.4), 68),
    'plan': ((0, 420, -19), (0, 0, -19), 186),
    'face': ((0, 17, 19), (0, 3.4, -1.5), 99),
    'shield': ((3, 60, -5.4), (0, 5, -5.4), 135),
    'cover': ((-3, 66, -28), (0, 5, -19), 94),
    'knee': ((40, 7, -23), (10, 3, -24), 73),
    'feet': ((42, 10, -39), (12, 1, -38), 61),
    # The three directions in the machine order. Estimated views, no camera solve.
    'ledger_side': ((118, 8, 1), (0, 2.5, -16), 81),
    'ledger_front': ((-19, 23, 45), (0, 3.7, -5), 63),
    'ledger_top': ((-175, 240, -120), (0, 3, -19), 184),
    'lateral': ((175, 11, -18), (0, 4, -18), 108),
})
