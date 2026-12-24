# Meters: every vehicle's own instruments and controls

Each of the 32 vehicles has an instrument cluster drawn after the real one's, with the things its driver works beside
it (wheel and pedals, a bike's lean and grips, a train's master controller, a tank's two stations, a fighter's
throttles), and on a touch screen the controls themselves take that form. All of it is our own drawing (SVG, a few
canvases): no photograph, no maker's mark. This file says how a cluster is made, which real instrument each one
follows, what was not found and is therefore estimated or invented, and how to photograph and measure them.

Pictures: `docs/visuals/meters-{cars,evs,bikes,trains,tanks,jets,roach}.jpg` (every vehicle on the grid, at mid-range and
near its limit by night, and once by day) and `meters-touch.jpg` (the touch controls).

## 1. How a cluster is made

| Where (`frontend/src/ui/`) | What |
|---|---|
| `hud/meters/VehicleCluster.tsx` | the one component the HUD mounts: `<VehicleCluster game vehicleId touch />`. It fills `.hud-br` |
| `hud/meters/parts.ts` | which drawing belongs to which vehicle (a chunk per kind, `preloadCluster(id)` before a race) and the one animation frame that moves them all (`useLoop`) |
| `hud/meters/kit.tsx` | the parts: `Board`, `Region`, `Face`, `Layer`, `Moving`, `Carriage`, `Needle`, `Bar`, `Reveal`, `Tape`, `Drums`, `Figure`, `Segments`, `Trace`, `Glow`, `Lamp`, `Letter`, `Numerals`, `Graduation` … |
| `hud/meters/stage.ts` | the canvases the moving parts are drawn on (below) |
| `hud/meters/dials.ts`, `scale.ts` | where each figure stands on its dial, measured on the photographs; angles, notches, 7-segment figures. No DOM; tested |
| `hud/meters/levers.ts` | what a finger does on a pedal or a lever. No DOM; tested |
| `hud/meters/<kind>/*.tsx` | the drawings: a file per vehicle or family, and `hands.tsx`, the kind's touch controls |
| `hud/beat.ts` | `readingBeat`: the frames in which figures, lamps and the race clock may change |
| `hud/TouchControls.tsx`, `controls.ts` | the touch screen's buttons and levers; the rows of the key guide, per kind |
| `theme/instruments.css` | the instruments' palette: `.m-<id>` and `.m-<id>.lit`. The only file besides `tokens.css` that may hold literal colours (`palette.test.ts`) |
| `theme/meters.css` | how the parts lie on each other |

**What it may read.** `game.hud`, and of that only `VehicleHud` (`kit.tsx`): speed, revs, redline, gear, boost,
afterburner, gun, and `drive`, the snapshot `game/race/driveHud.ts` fills once a frame from the simulation (pedals,
wheel, lean, slip, notch, thrust, height, lamps …). Nothing of a race: no clock, course or grid. So the same component
stands in every mode. A cluster needs nothing but a parent `.hud` (absolute, inset 0).

**Units.** A board has units of its own; one unit is one CSS pixel at 1080p. Cars, bikes and the cockroach are
440 × 236, the electric cars 440 × 196…230, tanks 500 × 210, trains 620 × 172, fighters 620 × 184. Between a phone's
controls every vehicle has a second layout of the same instruments, 228 × 118.

**What stands still is painted once** (`Face`, one SVG). What moves is a small layer of its own and is moved by a
transform alone, and only when its rounded value has changed. No React state changes while driving.

**Two rates.** What moves (needles, levers, bars) runs in every frame, on screens above 60 Hz in every second or third
(`EVERY`, 10.5 ms). What is read (figures, lamps, counters) changes on `readingBeat`, 30 times a second and in the same
frames as the race clock: a changed figure makes the browser paint, and one costs as much as ten. Every second frame
the page is not touched at all.

**Nothing may be turned by CSS in a race.** Chrome takes a changed rotation for a change of the page's layers and sorts
every one of them again in that frame, with or without `will-change` (a shift or a change of size is cheap). Seven
turning parts cost 0.5 ms a frame that way. So 1.5 s after a board has come up, `stage.ts` makes a picture of each
moving part, once, hides the part and moves the picture on a canvas with the same transform (0.08 ms); a `Carriage` goes
with everything that stands on it. A drawing need not know of it: write `Moving`, `Needle` and `Carriage` as if they
were CSS. What the stage does not take: a part with lettering in it (a picture has not the page's typefaces; letters that
must turn are drawn as strokes, as the F-15's pitch ladder's), bars and tapes (they shift). If a picture cannot be made the
part simply stays SVG. `tools/meters.cjs` fails when a board that needs canvases has none. The pictures are made anew
when the window changes its size and when the lamps go on or off: look at the instruments after that too.

**Coming alive.** The lamps' check (1.3 s) and the needles' sweep to the end and back run when a cluster appears and
whenever the vehicle is held on a grid; with UI アニメーション off there is no sweep.

**What runs by itself** (a curve over time, the cockroach's legs) goes by `drive.time`, which stands in the pause and
begins at nought with every start (`curve`, `ground` in `scale.ts`), not by the page's clock.

**Another vehicle:** its scales in `dials.ts` (measure the angles on a photograph taken from the front, clockwise from
12 o'clock), a set of colours `.m-<id>` with its `.lit`, a drawing in its kind's folder with a board for `touch`, both
entries in the kind's `index.tsx` and `hands.tsx`, and a row here. `parts.test.ts` fails for a vehicle without its own,
`palette.test.ts` for a colour outside the palette, `tools/meters.cjs` for a colour the set does not have.

## 2. Rules

- **Only what the simulation knows moves.** A gauge the real cluster has and the game has no value for stands still at a
  plausible place (`Still`), and is listed below. Nothing that looks live is made up.
- A speedometer whose scale ends at 180 stays so: the needle lies against its stop, the figures give the true speed.
- The game's own limits win over the painted ones where the two differ: the paint keeps the real red zone, a lamp or a
  mark of ours shows the game's.
- Speed, gear and revs (notch, N2, power) are readable at a glance; where the real thing has no large figure one of ours
  is added, and named as ours below.
- On a train the brake key's full stroke is the emergency rate, so the lever stands in the notch that belongs to what is
  asked (`notchOf`), and a locked wheel (Space) is 非常. In reverse the game's two keys swap their roles; the pedals are
  drawn as the vehicle obeys them.

## 3. What each vehicle follows

"Measured" = the angles of the figures and the colours are taken from the photographs named. Everything else in a row is
named as an estimate, as ours, or as standing still.

### Cars

| Vehicle | Follows | Estimated, ours, or standing still |
|---|---|---|
| 疾風 `hayate` (AE86) | the analogue panel, measured: [1](https://minkara.carview.co.jp/userid/2375769/car/1875419/3163491/note.aspx) [2](https://minkara.carview.co.jp/userid/2641957/car/2209774/4126699/note.aspx) [3](https://minkara.carview.co.jp/userid/1188261/car/3223605/7155217/note.aspx) [4](https://www.webcartop.jp/2026/03/1837683/) | The figures below are in the green of the digital panel it could be had with ([5](https://minkara.carview.co.jp/userid/337069/car/237110/410940/note.aspx)). FUEL, OIL and TEMP stand still |
| `s15` (S15 spec-R) | three silver faces, boost on the pillar, measured: [1](https://minkara.carview.co.jp/userid/836083/car/704947/1303416/note.aspx) [2](https://minkara.carview.co.jp/userid/2080204/car/1582410/6378841/note.aspx) [3](https://minkara.carview.co.jp/userid/2460000/car/1987570/4049287/note.aspx) [4](https://motor-fan.jp/?p=136069) [5](https://kuruma-news.jp/post/548014) | The boost gauge's scale (±1 × 100 kPa) and its maximum 0.78 are estimated. Fuel and water stand still. The LCD's clock counts the time on the road |
| 紫電 `shiden` (FD3S) | the large rev counter in the middle, three small gauges left, measured: [1](https://minkara.carview.co.jp/userid/3436601/car/3253042/7421454/note.aspx) [2](https://minkara.carview.co.jp/userid/3275605/car/3867274/8797715/note.aspx) [3](https://minkara.carview.co.jp/userid/2620248/car/2184168/4018388/note.aspx) | Fuel, oil pressure and water stand still |
| `supra` (JZA80) | layout and faces: [1](https://minkara.carview.co.jp/userid/637710/car/543570/2908711/note.aspx) [2](https://minkara.carview.co.jp/userid/637710/car/543570/3621757/note.aspx) (that car has TRD faces) | The stock 180 km/h face, the red from 6800, green lighting and the boost's maximum 0.8 kg/cm² are estimated. WATER and FUEL stand still |
| 雷神 `raijin` (GDB) | red-lit dials, REV lamp, measured: [1](https://web.motormagazine.co.jp/_ct/17275796) [2](https://cartune.co.jp/notes/T5A4W57qsr) [3](https://minkara.carview.co.jp/userid/1854908/blog/32906869/) | The painted red zone 8000–9000 is kept although the game's engine ends at 7200: the REV lamp, which the driver sets on the real one, lights at 95 % of the game's limit. The boost gauge is an option part, its maximum 1.2 estimated. The shift gate has five gears as the game's gearbox does (a real STI has six). Fuel, water and the DCCD column stand still |
| `r34` (BNR34) | the rev counter squeezed below 3000, measured: [1](https://qestjapan.com/itempage/r34/qj-r4200a.html) [2](https://minkara.carview.co.jp/userid/1434741/car/1048972/2138287/note.aspx) [3](https://minkara.carview.co.jp/userid/524419/car/667066/5970577/note.aspx); the multi-function display: [4](https://minkara.carview.co.jp/userid/2480819/car/2014892/4486942/note.aspx) [5](https://minkara.carview.co.jp/userid/471830/car/419806/981669/note.aspx) [6](https://flatout.main.jp/driving/parts/bnr34mfd/) | Amber lighting and the boost's maximum 1.0 are estimated. The display shows boost and throttle; its three temperatures read `---`. Oil pressure, water and fuel stand still |
| `cybertruck` | the centre screen after the [owner's manual](https://www.tesla.com/ownersmanual/cybertruck/en_kr/Owners_Manual.pdf) | Whether the power line also has a half for regeneration was not confirmed. The energy card's graph shows what the simulation's motors give; the climate figure 21.0 stands still |
| `u9` (仰望 U9) | the free-standing screen and the tall console: paultan.org (2024-02-26), [completecar.ie](https://www.completecar.ie/yangwang-u9-review.html) | The console's page of the four motors is ours: it shows the simulation's split between the axles and the g-ball |
| `su7` (SU7 Max) | the head-up display, the low screen, the round wheel buttons: [arenaev.com](https://www.arenaev.com/xiaomi_su7_interior_revealed-news-3133.php) | That the left bracket is the brakes and the right one the power is our reading of the picture |

Odometers start at invented figures and count what is driven. Where reverse stands on the S15's, BNR34's and JZA80's
gates is from memory. Pedals: studs only on the BNR34 (Nissan sold such a set for it), rubber ribs on the others.

### Motorcycles

| Vehicle | Follows | Estimated, ours, or standing still |
|---|---|---|
| `nsr250r` (MC21) | three round instruments on foam, the rev counter from six o'clock, measured: [1](https://minkara.carview.co.jp/userid/2205230/car/2926556/6204421/note.aspx) [2](https://hidesstyle.thebase.in/items/18451739) | The paint's red zone 12–14 is kept; the game's limit is 11 500. The red figures are the shift indicator riders fitted, placed by us. TEMP stands still. OIL, TURN and SIDE STAND light only at the lamps' check |
| `ninjah2` (2015) | one rev counter whose numerals light as the needle passes, measured: [mcnews.com.au](https://www.mcnews.com.au/2015-kawasaki-ninja-h2/) | The supercharger's pressure is worked out from throttle and revs. KTRC lights with wheelspin, KQS while a gear goes in, KEBC with a closed throttle; the KTRC level 1 stands. The other lamps light only at the check. The LCD's figures have seven segments, the real one's fourteen |
| `hayabusa` (1999) | four dials, the speedometer to 340, measured: [1](https://young-machine.com/2022/01/14/260353/) [2](https://www.autoby.jp/_ct/17668305/p2) [3](https://young-machine.com/2021/05/14/191011/) | That figures and LCDs are lit yellow, and the large readout under the dials, are ours. The clock counts the time on the road. Fuel and water stand still |

The neutral lamps light only at the lamps' check: the game keeps first gear in on the grid.

All three: the handlebar's two ends (the clutch lever comes in while the gearbox changes, the brake lever and the grip
as they are asked for), the rear brake's pedal, and the machine leaning as far as the simulation leans it.

### Trains

The cabs follow the photographs in the Japanese Wikipedia's articles (Wikimedia Commons) and the articles' text.

| Vehicle | Follows | Notches | Estimated, ours, or standing still |
|---|---|---|---|
| `jr209` | JRE Kuha209-2123 Cab.jpg, JRE Kuha209-1001 Cab.jpg | P5 B8 EB | the monitor in amber |
| `e231` | JR-EastE231-cab001.jpg | P5 B8 EB | the speedometer to 160 |
| `e233` | JRE Kuha-E233-8015 Cab.jpg, Series-E233-2000 Cab.jpg, JRE E233-3000 Cockpit01.jpg, E233系7000番台の運転席.jpg | P5 B8 EB | what the monitor's page shows |
| `e235` | E235系運転席.jpg, [tetsudo.com](https://www.tetsudo.com/report/557/) | P5 B8 EB | the cars' temperatures stand still |
| `keikyu1000` | Keikyu 1001 cabin.JPG, KeikyuN1000 Msc1464 Controler.jpg | P5 B5 EB | |
| `tobu30000` | Tobu Series30000-34401 Cab.jpg | P4 B7 非常 (estimated) | the monitor |
| `tobu50000` | Tobu-Series50000 51001 Cab.jpg, Tobu50070-cab.jpg | P4 B7 非常 | |
| `tobu80000` | Tobu Series80000-81501 Cab.jpg | P4 B7 非常 (estimated) | the ammeter: the simulation's effort × 1200 A, an invented factor |
| `tobu90000` | [tetsudo.com](https://www.tetsudo.com/report/558/) | P4 B7 非常 | |
| `e5` | the speedometer with the digital ATC's limit round it | P13 B7 非常 | the cab's layout and its two handles are from memory: no usable photograph was found |
| `l0` | the passengers' display ("km / km/h", the violet guideway): [mynavi](https://news.mynavi.jp/article/20221023-linear), [traicy](https://www.traicy.com/posts/20261001383439/) | 10 up, 7 down (ours) | there is no driver: the control room's screens are ours. Wheels or levitation follow the simulation's 150 km/h |

Every desk has the reverser 前 切 後 (the simulation's reverse gear moves it; on the E5's and the Keikyu's its place is
ours); in the L0's control room the word 後進 lights instead.

For all: the brake cylinder's pressure follows the brake that is asked for (400 kPa at full service); the main
reservoir stands at 830 kPa, the control voltage at 100 V, the line at 1.5 kV; the green lamp or arc of the cab signal
is the train's own top speed; the clock counts the time on the road; ‰ (from the body's pitch) and the word 力行 /
制動 are additions of ours; three cars are drawn because the game's trains have three; the lamps' words are chosen
from what such cabs have.

### Tanks

| Vehicle | Follows | Estimated, ours, or standing still |
|---|---|---|
| `type10` (10式) | ivory housings, the driver's monitor with five black keys a side, the T-bar with accelerator and brake on it, the commander's display: [1](https://ameblo.jp/type60mbt/entry-12614043988.html) [2](https://rikuzi-chousadan.com/soubihin/sensya/type10.html) | what the screens show; the words 前 / N / 後 on the selector |
| `type16` (16式) | the driver at the front right with an ordinary steering wheel: [motor-fan.jp](https://motor-fan.jp/?p=23798) | no photograph of its instruments was found: the faces are a lorry's, the red from 2100 rpm estimated. Oil, temperature and battery lamps are never lit; 安全 is lit while no round is in |
| `leopard2a5` | the cream driver's place, the yoke, the grey switch panel, the black box with twelve strokes: Leo2 driver's post.jpg (Commons), [an English description](https://www.scribd.com/document/345212317/Leopard-2-En) | that the twelve strokes show the turret's bearing is our reading. The two round dials' scales are estimated. The voltmeter stands still. MOTOR lights below 500 rpm, BREMSE with the parking brake or on the grid; KE is always lit |
| `m1a2` (SEPv3) | the white T-bar with two twist grips, the selector's slot, the strip of lamps: Commons' interior photographs, [howstuffworks](https://science.howstuffworks.com/m1-tank5.htm) | what the two displays show. MASTER CAUTION = a track slips or the parking brake is on; G/T DRIVE lights only at the check |
| `t14` | a crew among displays: [bronetechnikamira.ru](https://bronetechnikamira.ru/novosti/armata-zaglyanem-vnutr), lenta.ru (2025-02-13) | the pages, the ring of 32 rounds (its count is the simulation's), the speed dial to 90 |

Bearing, elevation, loading and rounds are the gun's in the simulation; the gun is drawn 1.1–1.6 times steeper than it
is, to be seen at all. In the free mode there is no gunnery: the racks are empty.

### Fighters

| Vehicle | Follows | Estimated, ours, or standing still |
|---|---|---|
| `f15j`, `f15c` | the dials (airspeed in knots with its Mach window, RPM, nozzle position), measured on Commons' F-15 Eagle Cockpit.jpg; the J's older panel from F-15J cockpit.jpg; the head-up display from F-15D Eagle Cockpit.jpg and [two](https://redflagsim.com/Docs/aircraft/f15c/hud-operation.html) [descriptions](http://park17.wakwak.com/~huq/LOMAC11/309sTraining/doc/0301.html) of its symbols | the large km/h figure, the throttle quadrant's drawing, the words BURNER, SPD BK, BRAKE, SKID, the yellow index at the rotation speed. The nozzles' opening is worked out from revs and afterburner. FTIT, fuel flow, oil, hydraulics and fuel are left out |
| `su47` | no picture of its panel was found, so the family's, the Su-27's, measured on Commons' Cockpit of Sukhoi Su-27.jpg (three pictures) and Su27 kabina.jpg; a [central stick on the first aircraft](https://ru.wikipedia.org/wiki/Су-47) | one of the two needles of the rev counter is drawn. Both gas temperatures stand at about 560 °C; НАВ and the brightness knob stand. The words МАКСИМАЛ / ФОРСАЖ and the Mach number on the head-up display are ours. Night colours are estimated |

Both engines share one state in the simulation, so both sides' needles stand alike. The gear is always down in a race.
The stick stands still: on the ground an aircraft is steered with the pedals.

### The cockroach

All invented: a kitchen scale weighs its speed (marks: a slipper 60, 新幹線 320, 旅客機 900, 音速 1215), the gas ring is its
throttle, a slipper its brake, a kitchen timer has the figures. The legs run slower than its real ones would.

## 4. Touch controls

`hud/TouchControls.tsx` puts the vehicle's own controls where the common buttons were; nothing is smaller than 44 px.

- **Pedals and grips:** a press is all the way, as on a key; the finger sliding up eases off (`eased`).
- **Levers** (a train's master controller, a fighter's throttle) stay where they are left, over a pause too; with every
  start (`drive.start`) they and the reverser are at rest. A finger on the grip takes it along; beside it, the lever
  comes to the finger. On every train away from the driver is the brake and towards the driver the power.
- **A train's reverser** (over the steering pad) goes through `VehicleInput.way` and is locked above 1.5 km/h; the horn's
  pedal is beside it. There is no handbrake button: 非常 is on the lever.
- **A fighter's** brake takes its throttle to idle.
- **A tank** has 照準 and 射撃 and the aiming area only while its gun is live (`hud.gun`).

The route picture on a train's pad, the reverser's plate, the L0's slider, the fighters' quadrant, the Su-47's brake
lever on the stick and the tanks' parking handles are our own drawings.

The key guide at the start of a race and the controls screen (a tab per kind) read `ui/controls.ts`.

## 5. What it costs

The overlay's share of the main thread per frame (its own script, style, layout, paint and layers; ms of thread time):
the build with the one common meter against the vehicles' own, each in a page of its own at the same moment (WebGPU,
quality medium, night, autopilot), 2026-12-24:

| 1920 × 1080 | common | own | 844 × 390, touch | common | own |
|---|---|---|---|---|---|
| `ninjah2` | 1.14 | 0.87 | `ninjah2` ¹ | 1.32 | 1.01 |
| `hayabusa` | 1.17 | 0.74 | `hayate` | 1.03 | 0.62 |
| `l0` | 0.98 | 0.53 | `e233` | 0.99 | 0.61 |
| `t14` | 0.83 | 0.49 | `type10` ¹ | 0.82 | 0.39 |
| `roach` | 1.22 | 1.10 | `roach` ¹ | 1.30 | 0.98 |
| `f15j` | 1.17 | 0.94 | `f15j` | 1.14 | 0.83 |
| `su47` | 1.19 | 0.65 | | | |

¹ with the carriages on the canvas too (b478d5a); the others are from the build before that (4cf643b).

Read the pairs, not the figures: the machine was busy (load 16–35), and the same old build gave 0.44 and 0.82 ms for
`type10` in two runs. The script alone, cluster and overlay together, took 0.11 (`type10`) to 0.45 ms (`roach`); what was
aimed at, 0.3 ms for all of it, is therefore not reached by every vehicle. Not measured: the builds after b478d5a (one
smaller grip and merges of main), a quiet machine, and the GPU's side. To measure, at a load under ~15 (`uptime`):
`node tools/meters-cost.cjs [ids]` (one build with its cluster, without it and without the overlay; `LAYOUT=phone`).

## 6. Photographs and measurements

```
API_PROXY=http://127.0.0.1:9 npx vite preview --host 127.0.0.1 --port 4181     # in frontend/, on a build
node tools/meters.cjs <out> [ids]              # every cluster in the game, on the GPU: window and two phones
TOD=night,dawn:mid EACH=1 LAYOUTS=window SHEETS=../docs/visuals node tools/meters.cjs <out>    # the sheets of docs/visuals
LAYOUTS=phone STAGES=idle,mid,top,brake SHEETS=../docs/visuals node tools/meters.cjs <out> hayate,r34,ninjah2,e233,keikyu1000,e5,l0,type10,m1a2,f15j,su47,roach    # meters-touch.jpg
COURSE=shinjuku STAGES=idle,mid node tools/meters.cjs <out>                      # the same in the free mode's town
node tools/meters-cost.cjs [ids]               # what a cluster costs the main thread, with and without it
npx vite --port 5181  →  /tools/meters/bench.html?ids=r34&stage=mid&lit=1        # one cluster on a bench, fed by hand
```

`meters.cjs` also tries every pedal, every place of every lever and the steering with real touches, and fails on: an
error in the console, a cluster or its canvases that do not come, lettering outside its box, parts of the overlay on each
other or off the screen, a control under 44 px or one that does not do what it is for, a colour the vehicle's set does
not have. What it cannot see (a wrong figure, an ugly one) is for eyes: look at the sheets at full size.
