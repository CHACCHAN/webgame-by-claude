"""Longitudinal folds and cross-car pressings on a roof, in the train's frame.
Use the actual faceted section for the contact edge. No extra mesh nodes.
"""
import roof_n1000 as R


def strip(mm, mat, section, z0, z1, inside, caps=False):
    """Sweep an open (x, y) section. The unmodelled chord is let into the sheet."""
    a, b = [[mm.v((x, y, z)) for x, y in section] for z in (z0, z1)]
    ref = (*inside, (z0 + z1) / 2)
    for i in range(1, len(a)):
        mm.face([a[i - 1], a[i], b[i], b[i - 1]], mat, ref=ref)
    if caps:
        mm.face(a, mat, ref=ref)
        mm.face(b, mat, ref=ref)


def band(mm, mat, half, height, section, steps=22):
    """A folded strap across the width, specified as (z, offset from curved sheet)."""
    prev = None
    for z, rise in section:
        xs = [half * (2 * i / steps - 1) for i in range(steps + 1)]
        row = [mm.v((x, height(x) + rise, z)) for x in xs]
        if prev is not None:
            for i in range(steps):
                mm.face([prev[i], prev[i + 1], row[i + 1], row[i]], mat,
                        ref=(xs[i], height(xs[i]) - .1, (section[0][0] + section[-1][0]) / 2))
        prev = row


def end_beads(mm, mat, z, sign, rows):
    """Stamped beads on the flat end plate. The ends of each die run out shallow."""
    for y, width in rows:
        prev = None
        for x, dz, h in ((-width, .001, .003), (.033 - width, .012, .010),
                         (width - .033, .012, .010), (width, .001, .003)):
            row = [mm.v((x, y + h * t, z + sign * d)) for t, d in ((-1, -.003), (-.28, dz), (.28, dz), (1, -.003))]
            if prev is not None:
                for i in range(3):
                    mm.face([prev[i], prev[i + 1], row[i + 1], row[i]], mat,
                            ref=(x, y, z - sign * .003))
            prev = row


def gutter(mm, mat, sx, x, z0, z1):
    """Turned-up outer edge with a small open drainage channel inside it."""
    y = R.roof_profile_y(x)
    section = [(sx * (x + dx), y + dy) for dx, dy in
               ((-.023, -.004), (-.012, .014), (.009, .006), (.012, .021),
                (.021, .022), (.024, -.013), (.009, -.025))]
    strip(mm, mat, section, z0, z1, (sx * (x + .011), y - .008), caps=True)
