"""
What the town's vehicles are made of: one table for all of them (the shader reads it as three arrays, `TownFleet.ts`), so that all
kinds are one material. Colours are linear, as light comes back: rubber 0.02, a white plate 0.7.
  c     the colour; `paint` 1: the vehicle's own colour instead, 2: the same with a picture on it
  r, m  roughness, how much of a metal
  g     how clear its coat mirrors the street (1: paint and glass, 0: none)
  lamp  (head, tail, brake, indicator): how bright it burns with each of these
  glow  (by night, always, a taxi's while it is free)
  see   how much of what is behind a pane it hides, seen straight on (0: no pane)
"""

L = {}


def look(name, c=(0.02, 0.02, 0.02), r=0.6, m=0.0, g=0.0, lamp=(0, 0, 0, 0), glow=(0, 0, 0), see=0.0, paint=0):
    L[name] = dict(c=tuple(c) if hasattr(c, '__len__') else (c, c, c), r=r, m=m, g=g, lamp=lamp, glow=glow, see=see, paint=paint)


look('paint', 0.0, 0.42, g=1.0, paint=1)
look('letter', 0.0, 0.42, g=1.0, paint=2)               # what is stuck on the paint: the atlas's own colours where its alpha says so
look('piano', 0.008, 0.12, g=0.9)                       # black gloss: pillars, grille bars
look('trim', 0.021, 0.92)                               # grained black plastic (rough: facing a low sun a smoother one stood beige)
look('trim_grey', 0.055, 0.7)                           # an older car's bumpers
look('rubber', 0.014, 0.75)
look('frit', 0.006, 0.35, g=0.5)                        # the black print under a pane's edge
look('chrome', 0.62, 0.12, 1.0, 1.0)
look('satin', 0.42, 0.34, 1.0, 0.35)                    # satin metal: roof rails, badges
look('tyre', 0.016, 0.94)
look('tread', 0.008, 0.9)
look('alloy', (0.50, 0.51, 0.52), 0.30, 0.9, 0.45)
look('alloy_dark', 0.05, 0.32, 0.6, 0.5)
look('cap', (0.40, 0.41, 0.42), 0.38, 0.35, 0.4)        # a painted wheel cover
look('steel', (0.30, 0.30, 0.31), 0.45, 0.5, 0.15)
look('disc', (0.33, 0.32, 0.31), 0.32, 1.0, 0.2)
look('hole', 0.004, 0.95)                               # what one cannot see into
look('under', 0.012, 0.92)
look('canvas', (0.42, 0.42, 0.41), 0.6)                 # a van's aluminium box, primer grey
look('box', (0.62, 0.63, 0.63), 0.46, g=0.13)           # a truck's white panels
look('galva', (0.36, 0.37, 0.38), 0.5, 0.7, 0.1)
look('green', (0.018, 0.105, 0.052), 0.42, g=0.8)       # the bus below its windows
look('gold', (0.62, 0.34, 0.035), 0.42, g=0.8)          # … and the line over that
look('refuse', (0.045, 0.19, 0.33), 0.45, g=0.5)        # a dust cart's body
look('warn', (0.62, 0.40, 0.015), 0.5, g=0.2)
look('pole', (0.72, 0.30, 0.02), 0.35, g=0.4)
# ---- inside
look('cabin', 0.030, 0.7)
look('cabin_grey', 0.12, 0.75)
look('lining', (0.34, 0.33, 0.31), 0.9)
look('seat', (0.036, 0.036, 0.040), 0.85)
look('seat_grey', (0.11, 0.11, 0.12), 0.9)
look('seat_blue', (0.030, 0.050, 0.13), 0.9)
look('screen', (0.01, 0.012, 0.02), 0.1, g=0.6, glow=(0.25, 0, 0))
look('screen_on', (0.10, 0.25, 0.40), 0.1, glow=(0.9, 0.15, 0))
look('cover_white', (0.70, 0.70, 0.69), 0.9)            # a taxi's seat covers
look('carton', (0.33, 0.21, 0.115), 0.9)
look('crate', (0.03, 0.09, 0.22), 0.6)
# ---- who sits in it
look('skin', (0.44, 0.255, 0.165), 0.55)
look('hair', (0.012, 0.010, 0.009), 0.55)
look('hair_grey', (0.22, 0.21, 0.20), 0.6)
look('cloth0', (0.62, 0.62, 0.60), 0.9)
look('cloth1', (0.030, 0.034, 0.050), 0.9)
look('cloth2', (0.10, 0.10, 0.11), 0.9)
look('cloth3', (0.24, 0.19, 0.13), 0.9)
look('cloth4', (0.05, 0.075, 0.12), 0.9)
look('cloth5', (0.16, 0.03, 0.03), 0.9)
look('uniform', (0.020, 0.024, 0.040), 0.85)
look('glove', (0.68, 0.68, 0.66), 0.9)
look('mask', (0.66, 0.68, 0.70), 0.9)
look('lip', (0.24, 0.085, 0.065), 0.5)
look('helmet', (0.58, 0.58, 0.57), 0.22, g=0.6)
# ---- lamps
look('lamp_dark', 0.020, 0.35, g=0.3)
look('lamp_grey', (0.18, 0.18, 0.19), 0.35, 0.4, 0.3)
look('mirror', 0.80, 0.10, 1.0, 1.0, lamp=(0.05, 0, 0, 0))            # a reflector: lit by its own bulb
look('mirror_red', (0.55, 0.05, 0.035), 0.16, 0.8, 0.7, lamp=(0, 0.50, 0.16, 0))
look('bulb', (0.55, 0.57, 0.62), 0.12, g=0.7, lamp=(1.9, 0, 0, 0))
look('drl', (0.50, 0.51, 0.53), 0.25, g=0.4, lamp=(0.9, 0, 0, 0))
look('lens', (0.10, 0.11, 0.13), 0.06, g=1.0, lamp=(1.3, 0, 0, 0))    # a projector's glass eye
# (a lamp's level: 0.35 × the second number while it runs, the second + 1.5 × the third while it brakes; no brighter: the tone mapping makes salmon of a red over 0.8)
look('red', (0.20, 0.006, 0.005), 0.12, g=0.8, lamp=(0, 0.50, 0.17, 0))
look('red_on', (0.30, 0.010, 0.008), 0.15, g=0.5, lamp=(0, 0.50, 0.36, 0))
look('red_stop', (0.20, 0.006, 0.005), 0.15, g=0.5, lamp=(0, 0, 0.85, 0))
look('amber', (0.42, 0.13, 0.010), 0.14, g=0.6, lamp=(0, 0, 0, 1.5))
look('clear', (0.34, 0.35, 0.36), 0.14, 0.5, 0.7)
look('reflex', (0.24, 0.008, 0.006), 0.25, g=0.5)                     # a reflector of red prisms
# ---- pictures out of the atlas (the colour is multiplied by it)
look('print', 1.0, 0.45)
look('print_gloss', 1.0, 0.2, g=0.35)
look('print_glow', 1.0, 0.5, glow=(1.0, 0, 0))
look('print_always', 1.0, 0.4, glow=(0, 1.0, 0))
look('plate', 1.0, 0.42, glow=(0.10, 0, 0))                          # lit by its little lamp
look('roof_lamp', 1.0, 0.35, g=0.2, glow=(0, 0, 0.9))
look('mesh', 1.0, 0.55)
# ---- panes (drawn after everything else)
look('glass', (0.012, 0.016, 0.014), 0.04, g=1.0, see=0.24)
look('glass_dark', (0.006, 0.007, 0.008), 0.04, g=1.0, see=0.80)
look('visor', (0.02, 0.02, 0.025), 0.06, g=0.8, see=0.45)
look('glass_lamp', (0.02, 0.02, 0.02), 0.04, g=1.0, see=0.06)
look('glass_red', (0.16, 0.004, 0.003), 0.05, g=1.0, see=0.45, lamp=(0, 0.17, 0.05, 0))

# ---- in a bus by night its lamps burn: what stands in it is lit (the clothes stay in their order)
look('tube', (0.80, 0.80, 0.76), 0.5, glow=(1.6, 0, 0))
look('floor_grey', (0.105, 0.11, 0.115), 0.8)
look('marker', (0.60, 0.215, 0.016), 0.2, g=0.4, glow=(2.0, 0, 0))    # a lorry's side marker lamps, on all night
for _n in ('skin', 'hair', 'hair_grey', 'cloth0', 'cloth1', 'cloth2', 'cloth3', 'cloth4', 'cloth5', 'uniform', 'glove', 'mask', 'cabin', 'cabin_grey', 'lining', 'seat_blue', 'trim', 'pole', 'floor_grey', 'satin', 'lip'):
    L[_n + '_lit'] = {**L[_n], 'glow': (0.30, 0, 0)}

# a lorry's box: sheets of painted aluminium, duller than a car's coat (a car's clear one on a white wall five metres long: a cinema screen by night)
look('panel', 0.0, 0.5, g=0.38, paint=1)
look('panel_letter', 0.0, 0.5, g=0.38, paint=2)

NAMES = list(L)
# which dice choose the picture of a corner: 0 none; the digits of a plate; the clothes of those inside …
PICKS = dict(none=0, d1=1, d2=2, d3=3, d4=4, area=5, kana=6, cls=7, dress=8, dress2=9, dress3=10, board=11, fare=12, firm=13, trade=14, haul=15, line=16, line2=17, sped=18)
