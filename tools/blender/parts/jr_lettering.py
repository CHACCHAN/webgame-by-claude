"""Paint geometry in letter heights, origin at the lower left.

TC37 / TD37 and TC103: light lettering on the waist, 21–23 by
11–13 px in the 1200 px scans. TC30 and TD1: the same joined shape
in dark grey above the driving window. The room inside the bowl and
the hook are estimates from closer cab pictures, not an official font.
"""
import numpy as np

WIDTH = 1.85


def jr_mark_sd(x, y):
    """Implicit outline, negative inside. Preserve the counters even at
    the small texture scale of the cab glass band. Works on array tiles.
    """
    # Two elliptical arcs and the upright extending into the R.
    dx = x-.47
    y0 = np.minimum(y-.29,0.)
    outer = (np.hypot(dx/.47,y0/.29)-1)*.34
    inner = (np.hypot(dx/.237,y0/.078)-1)*.115
    hook = np.maximum(np.maximum(outer,-inner),y-.577)
    stem = np.maximum(np.abs(x-.8235)-.1165,np.abs(y-.629)-.371)
    # Flat cap, radiused right end and the horizontal waist. The
    # diagonal has a square foot and reaches the waist under the bowl.
    radial = np.hypot(np.maximum(0.,x-1.482),y-.692)
    bowl = np.maximum(radial-.308,.088-radial)
    bowl = np.maximum(bowl,np.where(y>.692,.822-x,1.079+.76*(.604-y)-x))
    leg = np.maximum(np.abs(x-1.70+.786*y)-.15,np.maximum(-y,y-.604))
    return np.minimum(np.minimum(hook,stem),np.minimum(bowl,leg))
