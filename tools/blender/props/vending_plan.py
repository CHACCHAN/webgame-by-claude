"""
The drinks machine's measures (m), for its model (vending_machine.py) and its pictures (paint_vending.py).

Outer size: 1830 high, 1030 wide, 738 deep, thirty selections (published by Suntory for its standard machine:
https://www.suntory.co.jp/softdrink/jihanki/vending-machine/standard/). Where things sit on the door is read off a photograph taken square
from the front ("Drink dispenser Tokyo 1", Wikimedia Commons, looked at only), scaled by the 1830 mm; its machine has twelve columns
and is 1181 wide, so what lies to the right of the poster stands 150 mm further left here.

x: from the middle of the machine, to the right as one stands before it; y: from the underside of the machine's foot plate up.
"""
W, H, D = 1.03, 1.83, 0.738
L = -W / 2                                   # the left edge

# rectangles (x0, x1, y0, y1)
WINDOW = (L + 0.050, L + 0.973, 0.975, 1.758)
POSTER = (L + 0.073, L + 0.492, 0.635, 0.923)
PORT = (L + 0.096, L + 0.763, 0.347, 0.529)
CUP = (L + 0.872, L + 0.977, 0.353, 0.461)
LEDS = (L + 0.648, L + 0.765, 0.886, 0.930)
NOTES = (L + 0.674, L + 0.781, 0.750, 0.843)
READER = (L + 0.518, L + 0.656, 0.714, 0.860)
LOCK = (L + 0.947, L + 1.002, 0.753, 0.862)
KEY = (L + 0.973, 0.619)
LEVER = (L + 0.828, 0.892, 0.058)            # x, y, radius of the black plate round it
COIN = (L + 0.903, 0.917, 0.046)
BADGE = (L + 0.073, L + 0.169, 0.080, 0.152)
FOOT = 0.042                                 # the foot plate's top
ARCH = (L + 0.272, L + 0.395, L + 0.644, L + 0.790, 0.085)       # the cut in the door's lower edge

# the shelves, from the top: what the samples stand on; the rail with the buttons (its middle)
SHELVES = ((1.527, 1.484), (1.242, 1.195), (1.043, 0.994))
RAIL = (L + 0.100, L + 0.934, 0.017)         # x0, x1, half its height
PITCH, COLUMNS = 0.0744, 10
COLS = [0.002 + (i - 4.5) * PITCH for i in range(COLUMNS)]
BUTTON = (0.027, 0.0125)

# what stands behind the pane: outline (radius, height) of a sample
FORMS = {
    'pet': [(0.0275, 0), (0.0318, 0.006), (0.0322, 0.030), (0.0308, 0.034), (0.0322, 0.038), (0.0322, 0.128), (0.0302, 0.137), (0.0262, 0.154), (0.0170, 0.174),
            (0.0132, 0.181), (0.0132, 0.186), (0.0158, 0.187), (0.0158, 0.204), (0.0140, 0.206)],
    'short': [(0.0275, 0), (0.0318, 0.005), (0.0322, 0.078), (0.0298, 0.088), (0.0190, 0.102), (0.0170, 0.106), (0.0192, 0.107), (0.0192, 0.123), (0.0175, 0.125)],
    'can': [(0.0255, 0), (0.0325, 0.008), (0.0330, 0.012), (0.0330, 0.109), (0.0285, 0.118), (0.0275, 0.122)],
    'slim': [(0.0205, 0), (0.0260, 0.007), (0.0265, 0.010), (0.0265, 0.094), (0.0228, 0.102), (0.0218, 0.1045)],
    'neck': [(0.0285, 0), (0.0325, 0.005), (0.0328, 0.095), (0.0300, 0.110), (0.0205, 0.128), (0.0190, 0.133), (0.0200, 0.135), (0.0200, 0.159), (0.0180, 0.1615)],
}

# the three machines of a pass: what is in them, row by row (names from GOODS in paint_vending.py; `+` = the warm ones)
MACHINES = [
    dict(name='yogiri', body='#14275c', word='夜霧珈琲', rows=[
        ['neck black', 'neck black', 'neck latte', 'neck fine', 'can cola', 'can cider', 'can energy', 'can energy', 'short water', 'short tea'],
        ['pet tea', 'pet tea', 'pet barley', 'pet oolong', 'pet water', 'pet water', 'pet sport', 'pet cola', 'pet lemon', 'pet cider'],
        ['+slim black', '+slim black', '+slim fine', '+slim fine', '+slim gold', '+slim latte', '+slim cocoa', '+short lemon', '+slim corn', '+slim azuki']]),
    dict(name='yamabiko', body='#e9ebe8', word='山彦茶', rows=[
        ['short tea', 'short tea', 'short roast', 'short water', 'can grape', 'can orange', 'can peach', 'neck latte', 'neck black', 'neck black'],
        ['pet tea', 'pet tea', 'pet dark tea', 'pet roast', 'pet jasmine', 'pet barley', 'pet barley', 'pet water', 'pet water', 'pet peach'],
        ['+short tea', '+short roast', '+short roast', '+slim azuki', '+slim corn', '+slim latte', '+slim black', '+slim black', '+slim fine', '+slim blue']]),
    dict(name='oboro', body='#b3121b', word='朧サイダー', rows=[
        ['can cider', 'can cider', 'can cola', 'can cola', 'can grape', 'can orange', 'can lemon', 'neck fine', 'neck black', 'short water'],
        ['pet cider', 'pet cider', 'pet cola', 'pet cola', 'pet lemon', 'pet orange', 'pet grape', 'pet sport', 'pet water', 'pet tea'],
        ['slim fine', 'slim black', 'slim blue', 'slim gold', '+slim black', '+slim latte', '+slim cocoa', '+short lemon', '+short tea', '+slim corn']]),
]
CELL = (192, 448)                            # a sample's label in the picture of a machine's goods, px
WRAP = 230                                   # how much of the way round it goes, degrees, its middle to the front
