"""
The AE86 GT-APEX (late) wheel: 14 x 5.5J alloy with eight flat spokes tapering towards the polished lip and
triangular openings between them, a black centre with four lug nuts; 185/60R14 tyre (outer radius scaled to the
game's wheelRadius 0.30), ventilated disc and a single-piston caliper (tyre and brakes: car_common).

Built for the LEFT wheels (outer face +x) round the wheel centre (local origin); the right wheels are mirrored.
Measured on Commons "1986 Toyota Sprinter Trueno 3-door GT APEX.jpg" (Toyota museum car, stock wheels).
"""
import math

import hayate_kit as K
import car_common as CC

R_OUT = 0.30            # tyre outer radius
R_RIM = 0.1778          # 14 in bead seat
R_FLANGE = 0.192        # rim flange (lip) outer radius
TYRE_W = 0.185
RIM_W = 0.140           # 5.5 in
FACE_X = 0.050          # the spoke face at the hub (offset outward from the tyre centre plane)
N_SPOKES = 8


def rim(mesh):
    """Turned bright lip, satin alloy face and recessed charcoal centre on the stock eight-spoke wheel."""
    # Carry the rim all the way to the bead. The shadowed return behind the spokes is unpolished.
    lip = [(0.078, R_FLANGE), (0.085, R_FLANGE + 0.001), (0.087, 0.190), (0.087, 0.186),
           (0.084, 0.183), (0.078, 0.181), (0.066, 0.177), (0.060, 0.173)]
    mesh.lathe(lip, 64, mats='rim_cut')
    mesh.lathe([lip[-1], (0.045, 0.169), (-0.040, 0.170), (-0.072, 0.176), (-0.074, 0.187)], 48, mats='rim_pocket')

    # Half width of each opening (angle from the gap's centre) at stations from the hub to the lip.
    # The opening rounds off before it reaches the rim. Each edge has a rolled shoulder leading into
    # the dark cast web. The outermost two stations turn up to meet the lip.
    stations = [(0.057, 0.045), (0.081, 0.045), (0.088, 0.081), (0.118, 0.155),
                (0.156, 0.215), (0.162, 0.205), (0.166, 0.171), (0.171, 0.171), (0.177, 0.171)]
    first, last = 1, 6  # stations at the two ends of the opening
    sector = 2 * math.pi / N_SPOKES
    for k in range(N_SPOKES):
        a0 = k * sector
        rows = []
        for r, gap in stations:
            hw = sector / 2 - gap
            edge = hw - 0.0035 / r
            ang = [0, edge * 0.68, edge, hw, sector / 2, sector - hw, sector - edge, sector - edge * 0.68, sector]
            x = FACE_X + 0.012 * ((0.158 - r) / 0.101) ** 2 + 0.016 * K.smoothstep(0.161, 0.179, r)
            crown = K.smoothstep(0.070, 0.088, r) * (1 - K.smoothstep(0.159, 0.177, r))
            drop = (0, 0.001, 0.002, 0.005, 0.005, 0.005, 0.002, 0.001, 0)
            rows.append([(x - d * crown, r * math.cos(a0 + a), r * math.sin(a0 + a)) for a, d in zip(ang, drop)])

        def face(i, j):
            return None if 3 <= i < 5 and first <= j < last else 'rim'

        mesh.grid(rows, face, flip=True)
        opening = rows[first:last + 1]
        loop = [row[3] for row in opening] + [rows[last][4]] + [row[5] for row in reversed(opening)] + [rows[first][4]]
        back = [(x - 0.022, y, z) for x, y, z in loop]
        mesh.grid([loop, back], 'rim_pocket', close_u=True)

    mesh.lathe([(0.062, 0.057), (0.064, 0.054), (0.064, 0.051), (0.059, 0.048)], 32, mats='rim_cut')
    mesh.lathe([(0.059, 0.048), (0.054, 0.045), (0.054, 0.021), (0.060, 0.019)], 32, mats='rim_pocket')
    mesh.lathe([(0.060, 0.019), (0.063, 0.017), (0.063, 0.015)], 20, mats='rim_cut')
    mesh.lathe([(0.063, 0.015), (0.064, 0.013), (0.065, 0.0)], 20, mats='rim_pocket')
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        c = (0.0, 0.034 * math.cos(a), 0.034 * math.sin(a))
        mesh.lathe([(0.053, 0.013), (0.056, 0.012), (0.056, 0.0095)], 10, centre=c, mats='rim')
        mesh.lathe([(0.053, 0.010), (0.066, 0.010), (0.068, 0.008), (0.068, 0.0)], 6, centre=c,
                   mats='rim_cut', smooth=False)


def wheel_meshes(front=True, side=1):
    """(spinning parts, caliper, the tyre's layout for its texture) as Meshes for the wheel on `side` (1 = left)"""
    spin = K.Mesh('spin')
    # Allow 2 mm each side for the rolled flange under the tyre's protective bead.
    info = CC.tyre(spin, R_OUT, R_RIM, TYRE_W, RIM_W + 0.004, grooves=3)
    rim(spin)
    # ventilated front discs (241 mm; shown a little larger, as the old model had them), solid rear ones
    rd = 0.122 if front else 0.129
    CC.brake_disc(spin, rd, -0.007, thick=0.020 if front else 0.011, r_hat=0.072, hat=0.030, vented=front, seg=44)
    cal = K.Mesh('caliper')
    CC.caliper(cal, rd, -0.007, thick=0.020 if front else 0.011, kind='floating', angle=-62.0, colour='cal_iron')
    if side < 0:
        # the turning parts turned half round (the tyre's lettering stays readable), the caliper mirrored (it stays
        # behind the axle)
        spin, cal = CC.turned(spin), cal.mirrored()
    return spin, cal, info
