# The cars' kit in short

`tools/blender/cars/{surfkit,panelkit,fitkit,skinkit,nextkit,meshkit,car_common}.py`: what one can call when a surface, its panels and parts are
made from solved lines (README §6–§8). The docstrings say more; `docs/CAR_REMODEL.md` says why. Written for the cars; the motorcycles
(`bikes/bikenext.py`) and the town's vehicles stand on the same kits, and nothing in surfkit, panelkit, fitkit knows a car.
Checked against the kits of branch `real/cars` (12-27; it is in `real/all` too); what `main` does not have yet is marked †.

Frame: the game's: metres, +x the subject's left, +y up, +z ahead, the origin on the ground between the axles. Everything is told
for the left side (x ≥ 0) and mirrored by `Soup.add(both=True)`. A part = (P, N, T[, uv]). Paint and glass are drawn from their front only:
the winding matters.

**surfkit (sk)**: curves and the surface.
`Curve(*(t, v))` natural cubic, straight on beyond its ends · `ramp(a, b, x)` · `bump(a, b, c, d, x)` · `through(pts, n | step, closed)` · `resample(P, step, closed)` ·
`rounded(pts, r | list, seg)` → an open list · `chain(*(line, edge), near)` · `meet(A, B, near=.02)` cuts both lines where they come closest ·
`smax / smin(a, b, k)`: radius k moves the surface by k/2 where both are equal · `capped(f, g, k, w)` one face cut by another with a soft start (never `np.where`) ·
`Row`, `Rows`, `Sheet(stations, table)`, `Ring(pts …)`: `.ds(x, z)`, `.point(s, d)`, `.length` · `Poly(pts).sd(u, v, far)` ·
`Body(f)`: f(x, y, z) < 0 inside, asked with |x|: `.normal(P)`, `.shoot(O, D, …)`, `.seen(u, v, axis, side, far, near)` (axis 'x' takes (z, y), 'y' (x, z), 'z' (x, y)) ·
`level(body, y | fn, centre, a0, a1, n)` · charts, which lay a surface flat: `Around(x0, y0, scale)`, `Across(y0, z0, scale)`, `Globe(c, face, scale)`, `Flat(axis, side, far, reach)`, `Squeezed(chart, a, b)`.

**panelkit (pk)**: panels out of the surface.
`Edge(gap, r, depth, seg, seam, to, flat)`, `raw(r, depth, gap, …)` (an own one for each opening's rim), `CUT` = no edge ·
`panel(body, chart, outer loop, holes=[loops], creases=[(line, (offsets)) | lines of equal count], h=.075, tol, bend, turn, lmax, limit)` → `Panel(P, N, T, d, rings, over, off)`;
a loop = [(points, Edge | CUT) …]; `rings[k]`: 0 the outer, then the holes: dict(P end of the roll, end far end of the flange, N, G, E) ·
`walls(ring, edge, inner(Q) → far points, rows, deg, bow)` → (part, far ends) · `loft(sections, closed, caps, deg)` · `polygon(P, up)` · `sweep(path, up, profile, …)` · `tube(path, r, n)` ·
`bevel_box(c, size, r)` · `slab` · `lathe` · `rot(axis, deg)` · `basis(axis, up)` · `grid_tris` · `join` · `facet(P, T, deg)` · `fit_normals(body, panel)` ·
`Soup.add(mat, part, uv, node='body', group='', mirror=False, both=False)` · `beside(body, chart, line, offsets)` rows of points along a crease ·
`shade_paint / shade_parts` how much sky a corner sees → its brightness · `seam_v(d)` the gap's picture across the joint.

**fitkit (fk)**: small parts.
`sunk(body, d)` (d < 0: further out) · `lifted`, `turned_in`, `inset(body, P, w)` · `plaque(body, chart, P, lift, r, depth)` · `band(body, chart, outer, inner, lift)` · `bead(body, P, w, h, …)` · `calm(part, body, k)` ·
`seam_strip` a joint only drawn on the paint · `shade_ring(body, P, w)` the dark round a handle or a lamp · `decal(place, w, h, box)` · `polar_plate(c, axis, r, …)` a round lens with a square uv · `tiled(u0, u1, v0, v1, cell, place, look)` ·
`turn(profile[(r, a)], origin, axis, n, like=)` a lathe with looks · `prism(outline, a, b, place, r, seg, flat)` · `letters(text, height, …)`: the capitals come out 0.355 of `height` ·
`Housing(…)` + `add_housing(…, shell=rows)` door mirrors · `around(c, t)`, `spout(rim, out, joint, up, a, b, belly, rows)`, `tube(V)`: a shape that flows from an opening round a bend to its foot, as one tube (pattern: `supra_fittings.mirrors`) ·
`wheel_face(face(r), side, r_out, n, roll, thick, relief, wells, well, rings, cut)`, `wheel_star(…)`, `window_flanks(…)` both outlines of a spoke's window, `caliper(…)` · pictures: `diamonds, prisms, punched, mesh_look, ribbed, ringed, stippled`.

**skinkit (K)**: lines from photographs on to the surface, and what every car has.
Edges `GAP DOOR FINE SILL REST ARCH HEM PANE HOLE FLUSH`, `COARSE` · `side_line / top_line / front_line / rear_line(pts, body)`, `space_line` (a solved wire), `view_line` · `upright`, `over`, `middle`, `cut(pts, lo, hi, axis)`, `nearest`, `parted`, `ring`, `eased` ·
`put(soup, mat, part, group, both, uv)` · `wound(P, N, T)` turns only the winding to given normals · `under(soup, body, q, wide, deep, mat)` a black strip below a joint · `boxed(p, lo, hi, a, b)` · `skinned(soup, part, name, mat='accent')` the lower colour of two ·
`frame_at`, `lens`, `behind`, `stroke` · `pane(soup, body, chart, line, frit, rim, low, moulding, thick, top)` a window with dark edge, seal and thickness · `settled(part)`† one smooth surface for a pane's normals ·
`wiper(…)`, `gap_backs(soup, lines, width, deep, stops, arches=(L['arch_f'], L['arch_r']))` (always give the arches, or the backs stand 11–17 mm into the wheel houses), `joint_backs`, `plate(soup, c, side, tilt, w, h)`,
`wheels(soup, rim, tyre, r_out, front, rear, spins, text, tyre_rear, rim_rear)`, `liner(…)`, `floor_piece`, `tailpipe(soup, c, a, r, length, wall)`, `lining`, `cards`, `dials`, `belts`, `cabin_face`,
`inside_mirror(soup, m, body, y, z, foot, field)`: its stalk ends before the glass; `car_common.inside_mirror` called directly once came 45 mm through it.

**nextkit (NK)**: one car as a GLB.
`Car(name, paint, wheels {fl: (x, z) …}, y, lines, parts, lamps() → (head, tail pictures), rim(atlas, mats), lift, pitch, looks, pictures(atlas), disc, plate, live, materials, lettering, pivots, extras, own=())`, then `main(CAR)` ·
standard pictures `mesh, mesh_round, lens_front, lens_clear, lens_red, lens_reflex, lens_side, lens_turn, lens_stipple` (`own` = names the car draws itself) · `prisms(colour, across, n, glow, metal, rim)`, `round_lens(ribs, mirror, bulb)`, `core()`, `lettered(…)`.
Lamps that fold: `pivots={'popup_l': a point of the axis}`, `extras={'popup_l': {'popupClosed': angle}}`; modelled raised, the lid's shade baked closed. Whatever is inside (frame, top board, lens) lies 4 mm or more under the skin when folded: one corner before it and a black spike shows, open and closed.

**meshkit**: a surface spanned between solved lines instead of a formula (U9, SU7): `Skin` (reads `fitdata/<id>/skin.npz`), `ring((line, edge), …)`, `woven`, `patch`, `fair`. The solver that made those files is lost (README §12).

**car_common (CC)**: `tyre(mesh, r_out, r_rim, width, rim_width, grooves, seg)` (r_rim = the bead's seat + ~5 mm), `tyre_material`, `disc_maps`, `brake_disc`, `underbody(…)`, `seat`, `bench`, `steering_wheel`, `gear_lever`, `hand_brake`, `arm_rest`, `shelf_speakers`, `Atlas.region / .swatch`.
**wheelhouse**: `mark(soup, first)` marks a wheel house; `cut` and `check` keep the cabin out of it and stop the build. **driver**†: `sit(soup, seat, wheel, roof)`.

Material names the game swaps or reads: `paint accent glass headlight taillight rim plate popup_lens`; rear lamps by the swatch's name (`rearOptics.ts` `classify`: `lens_reflex`, `lens_red`, `lens_clear`, `lens_inner`, `plate` …).
`frame_black` (roughness 0.74) for the black frame of the side windows: `satin_black` (0.42) shines brighter than the paint in the low sun. Meshes of `body` are named by their group only; the exhaust's group is `pipe`; twelve wheel parts exactly.
A swatch's relief goes by its name: 'seal', 'steel / exhaust', 'plastic / trim', 'grille / radiator', 'leather', 'carpet', 'cloth'; none for chrome, lamp, lens, badge, dial, metal, bolt, rim.
`raw(r, depth, gap=.0021)` for an edge that is seen from outside (the side of an open lid): `GAP` builds down to the joint's floor and looks jagged in the light.
