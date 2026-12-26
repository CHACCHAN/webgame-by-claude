import * as THREE from 'three';
import { If, abs, cameraPosition, ceil, clamp, cos, exp, exp2, float, floor, fract, log2, max, min, mix, positionView, positionWorld, property, select, sin, smoothstep, step, texture, uint, vec2, vec3 } from 'three/tsl';
import { layerTexture } from '../render/surfaceTextures';
import { wetness } from '../render/weather';
import { roomStrength, shine, train } from './facadeKit';
import { BARS, PANE } from './glazing';
import { ALWAYS, CENTRED, DICE, DISPLAY, FULL, LEVEL, OUT, OVER, ROOM, ROOM_ROWS, TUBES, WIDEST } from './rooms/fronts';
import { roomSeen, roomShare, type NearRooms } from './rooms/RoomsView';
import { SHOP } from './signs';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The glass fronts of the shops and their shutters (the faces `Walls.pane` makes; `facade.ts` calls `paneLook` for them).
 * Frames, doors, papers and what hangs before a front are built (`glazing.ts`); here is only what lies behind the glass, the
 * glass, and the slats of a shutter.
 *
 * The room behind it stands there near the eye (quality ultra: `rooms/RoomsView.ts` has drawn it, this pixel's piece of it is read here);
 * further off, and at every other quality, the one straight view of every room (`rooms`) is laid on the walls of a box, and before it, a step behind the
 * glass, a card with what the shop has standing at its window (`DISPLAY`). All of it moves behind the glass as what it shows does: `paneSeen` tells the
 * frames' gathering over time how far off that is.
 */

export interface PaneIn {
  /** the walls' attributes: [u, v from the pavement, width of the front, height to the ceiling (m)], [FRONT.pane, seed, room, PANE], [light, the door's middle, its width, open?] (`PANE.barred`: [light, the first bar, from one to the next, −1: the door itself]) */
  wall: N;
  face: N;
  grid: N;
  /** the view ray in the wall's frame: right, up, in */
  d: N;
  /** metres a pixel along and up */
  pu: N;
  pv: N;
  /** the rooms' atlas, a shop's cell in it in pixels; the rooms that stand near the eye */
  rooms: THREE.Texture;
  wide: number;
  tall: number;
  inside?: NearRooms | null;
  /** how bright lit shops are now, and what the sky sends in by day */
  level: N;
  sky: N;
  intoRoom: (p: N, d: N, size: N) => N;
  rnd: (a: N, b?: N, c?: N) => N;
}
/** m before the eye (along the view) lies what this pixel shows through the glass; 0: the surface itself is what one sees */
export const paneSeen: N = property('float', 'paneSeen');
/** how much of this pixel is glass (an open door, a bar before the pane are not) */
export const paneGlass: N = property('float', 'paneGlass');
/** m: the box a room's picture is laid on */
const DEEP = 5.5;

/** how much of the light a pane mirrors, looked at from `facing` (1: straight on), and by how much that is more than one surface of glass does; `double`: two panes, one behind the other */
export const paneMirror = (facing: N, double: N): N => {
  const one: N = mix(0.04, 1, float(1).sub(facing).pow(5)).toVar(), more: N = select(double, float(3), float(1)), all: N = one.mul(more.add(1)).div(one.mul(more).add(1)).toVar();
  return vec2(all, all.sub(one));
};

export interface PaneOut {
  albedo: N;
  rough: N;
  metal: N;
  emit: N;
  slope: N;
}

/** what a front's number says of the light under its ceiling (`rooms/fronts.ts` `lightOf`), as a share of the room's picture's */
const lightOver = (seed: N, shop: N, x: N, y: N, rnd: PaneIn['rnd']): N => {
  const r: N = rnd(seed, DICE.level).toVar(), full: N = float(uint(ALWAYS).shiftRight(uint(shop)).bitAnd(uint(1))), k: N = mix(mix(LEVEL[0], LEVEL[1], r.mul(float(1.6).sub(r.mul(0.6)))), mix(FULL[0], FULL[1], r.mul(float(1.6).sub(r.mul(0.6)))), full);
  // (a row of them is not on: `OUT`)
  const which: N = rnd(seed, OUT.dice).toVar(), row = (k: number): N => vec3(...OUT.rows[k]), out: N = select(which.lessThan(OUT.share[0]).or(full.greaterThan(0.5)), row(0), select(which.lessThan(OUT.share[1]), row(1), select(which.lessThan(OUT.share[2]), row(2), row(3)))).toVar();
  const gone: N = smoothstep(out.z, out.z.add(OUT.over), x.mul(out.x).add(y.mul(out.y)));
  return mix(vec3(...TUBES[0]), vec3(...TUBES[1]), rnd(seed, DICE.tube)).mul(k).mul(mix(1, OUT.left, gone)).mul(OVER).add(1 - OVER);
};

export function paneLook({ wall, face, grid, d, pu, pv, rooms, wide, tall, inside: near, level, sky, intoRoom, rnd }: PaneIn, out: PaneOut): void {
  const u: N = wall.x.toVar(), v: N = wall.y.toVar(), w: N = wall.z, h: N = wall.w, seed: N = floor(face.y.add(0.5)).toVar(), shop: N = floor(face.z.add(0.5)).toVar(), made: N = floor(face.w.add(0.5)).toVar(), light: N = grid.x;
  const macro = layerTexture('macro'), facing: N = clamp(d.z, 0, 1);
  If(made.equal(PANE.shutter), () => {
    // ---- a rolling shutter: slats of 77 mm, each a shallow bow with a groove at its foot; dented where goods are set down, dirty at the foot,
    // rubbed bare round the lock
    const pitch = 0.077, f: N = fract(v.div(pitch)).toVar(), seen: N = smoothstep(0.05, 0.012, pv).toVar(), groove: N = smoothstep(0.16, 0.05, f).add(smoothstep(0.93, 1, f)).mul(seen);
    const stain: N = texture(macro, vec2(u.div(1.9), v.div(5.5)).add(seed.mul(0.31))).toVar(), blot: N = texture(macro, vec2(u, v).div(2.3).add(seed.mul(0.17))).toVar();
    const tone: N = rnd(seed, 71).toVar(), own: N = select(tone.lessThan(0.55), vec3(0.42, 0.43, 0.42), select(tone.lessThan(0.75), vec3(0.5, 0.47, 0.4), select(tone.lessThan(0.9), vec3(0.24, 0.3, 0.27), vec3(0.2, 0.26, 0.36))));
    const foot: N = exp(v.div(-0.28)).mul(blot.r.mul(1.2).add(0.3)), streak: N = smoothstep(0.45, 0.85, stain.g.mul(0.75).add(blot.b.mul(0.25)));
    // (one slat is a little cleaner or more faded than the next)
    const slat: N = floor(v.div(pitch)), worn: N = rnd(slat, seed, 72).mul(0.12).add(0.94);
    out.albedo.assign(own.mul(worn).mul(float(1).sub(groove.mul(0.55))).mul(float(1).sub(clamp(streak.mul(0.38).add(foot.mul(0.6)), 0, 0.8))).mul(blot.g.mul(0.25).add(0.86)));
    const lock: N = vec2(u.sub(w.mul(0.5)), v.sub(0.12)).length();
    out.albedo.assign(mix(out.albedo, vec3(0.08, 0.05, 0.035), smoothstep(0.55, 0.9, blot.r.mul(0.5).add(exp(v.div(-0.12)))).mul(0.6)));
    out.albedo.assign(mix(out.albedo, vec3(0.5, 0.49, 0.47), smoothstep(0.22, 0.05, lock).mul(blot.b).mul(0.5)));
    // (dents: the bow is pushed in, over several slats)
    const dent: N = sin(u.mul(7.3).add(blot.r.mul(5))).mul(smoothstep(1.1, 0.2, v)).mul(smoothstep(0.55, 0.8, blot.b)).mul(0.28);
    out.slope.assign(vec2(dent.add(stain.r.sub(0.5).mul(0.12)), (cos(f.mul(3.1416)) as N).mul(0.62).mul(seen).add(dent.mul(0.6))));
    out.rough.assign(streak.mul(0.25).add(0.46)), out.metal.assign(0.2);
  }).Else(() => {
    // ---- one room behind the front, or several side by side behind a long one
    const parts: N = max(ceil(w.div(WIDEST).sub(0.001)), 1), span: N = w.div(parts).toVar(), k: N = clamp(floor(u.div(span)), 0, parts.sub(1)).toVar();
    // (as large as it is; a front wider than the room, or higher, stretches it. A narrower one shows a part of it)
    const sx: N = min(float(ROOM[0]).div(span), 1).toVar(), sy: N = min(float(ROOM[1]).div(h.add(0.02)), 1).toVar();
    const x: N = u.sub(k.add(0.5).mul(span)).mul(sx).add(max(float(ROOM[0]).sub(span), 0).mul(rnd(seed, k.add(3), DICE.aside).sub(0.5)).mul(step(0.5, abs(shop.sub(CENTRED))))).toVar(), y: N = max(v, 0).mul(sy).toVar();
    // (every other one is the other way round. What is written in a shop could be read where it does not stand there near the eye: then only the halls are)
    const way: N = select(shop.greaterThan(near ? -1 : SHOP.reception - 0.5).and(rnd(seed, k.add(3), DICE.turned).lessThan(0.5)), float(-1), float(1)).toVar();
    const p: N = vec2(x.mul(way).add(ROOM[0] / 2), y).toVar(), r: N = vec3(d.x.mul(sx).mul(way), d.y.mul(sy), d.z).toVar();
    const at: N = intoRoom(p, r, vec3(ROOM[0], ROOM[1], DEEP)).toVar(), lod: N = max(log2(max(pu.mul(sx).div(ROOM[0]).mul(wide), pv.mul(sy).div(ROOM[1]).mul(tall))).sub(0.4), 0).toVar();
    const half: N = exp2(ceil(lod)).mul(0.5), m: N = vec2(half.div(wide), half.div(tall));
    at.assign(clamp(at, m, vec2(1, 1).sub(m)));
    const seen: N = (texture(rooms, vec2(fract(shop.div(4)).add(at.x.div(4)), float(1).sub(floor(shop.div(4)).add(step(15.5, shop).mul(4)).add(float(1).sub(at.y)).div(ROOM_ROWS)))) as N).level(lod).rgb;
    const there: N = vec3(0, 0, 0).toVar(), covered: N = float(0).toVar();
    there.assign(seen);
    // ---- what stands at the window: a card before the box, a piece of it where the front's number has one there (`rooms/fronts.ts` `pieceIs`)
    const card: N = p.add(r.xy.div(r.z).mul(DISPLAY.at)).toVar(), piece: N = clamp(floor(card.x.div(DISPLAY.wide)), 0, DISPLAY.pieces - 1).toVar(), bars_: N = step(abs(made.sub(PANE.barred)), 0.5).toVar();
    If(shop.lessThan(DISPLAY.shops - 0.5).and(card.y.lessThan(DISPLAY.card[1])).and(card.x.greaterThan(0)).and(card.x.lessThan(ROOM[0])).and(card.y.greaterThan(0)), () => {
      // (m along the front from the piece's middle to the door's)
      const off: N = piece.sub((DISPLAY.pieces - 1) / 2).mul(DISPLAY.wide).mul(way).sub(max(float(ROOM[0]).sub(span), 0).mul(rnd(seed, k.add(3), DICE.aside).sub(0.5))).div(sx).add(k.add(0.5).mul(span)).sub(grid.y).toVar();
      const free: N = max(bars_.mul(step(-0.5, grid.w)), step(grid.z.mul(0.5).add(DISPLAY.free), abs(off)).mul(float(1).sub(bars_))), is: N = free.mul(step(rnd(seed, piece.add(DICE.piece), k), DISPLAY.share)).toVar();
      const cell: N = shop.mul(2).add(step(0.5, rnd(seed, DICE.set, k))).toVar(), line: N = floor(cell.div(8)), one: N = vec2(wide / 2 / DISPLAY.card[0], tall / 2 / DISPLAY.card[1]);
      const less: N = clamp(log2(max(pu.mul(sx).mul(one.x), pv.mul(sy).mul(one.y))).sub(0.3), 0, 4).toVar(), rim: N = exp2(ceil(less)).mul(0.5), edge: N = vec2(rim.div(wide / 2), rim.div(tall / 2)).toVar();
      const spot: N = clamp(card.div(vec2(...DISPLAY.card)), edge, vec2(1, 1).sub(edge));
      const shown: N = (texture(rooms, vec2(cell.sub(line.mul(8)).add(spot.x).div(8), float(1).sub(line.add(1).sub(spot.y).mul(0.5).add(ROOM_ROWS - 2).div(ROOM_ROWS)))) as N).level(less).toVar();
      covered.assign(shown.w.mul(is)), there.assign(mix(seen, shown.rgb, covered));
    });
    // (how far behind the glass the box is there: its back, or the wall, floor or ceiling the ray meets before)
    const deep: N = min(float(DEEP).div(d.z), min(select(r.x.greaterThan(0), float(ROOM[0]).sub(p.x), p.x).div(max(abs(r.x), 1e-3)), select(r.y.greaterThan(0), float(ROOM[1]).sub(p.y), p.y).div(max(abs(r.y), 1e-3)))).max(0).toVar();
    deep.assign(mix(deep, float(DISPLAY.at).div(d.z), step(0.5, covered)));
    const inside: N = shine(there).mul(lightOver(seed, shop, p.x.add(r.x.mul(deep)).div(ROOM[0]), d.z.mul(deep).div(DEEP), rnd)).mul(level.mul(light).mul(roomStrength(shop).x).mul(1.45).add(sky.mul(0.16))).toVar();
    const eyeTo: N = (positionWorld as N).sub(cameraPosition).length().toVar(), away: N = (positionView as N).z.negate().toVar();
    paneSeen.assign(away.mul(deep.div(eyeTo).add(1)));
    if (near) {
      const room: N = roomSeen(near).toVar(), share: N = roomShare(eyeTo).mul(step(away.sub(0.05), room.w)).mul(step(room.w, away.add(12))).toVar();
      inside.assign(mix(inside, room.xyz, share)), paneSeen.assign(select(share.greaterThan(0.5), room.w, paneSeen));
    }
    // ---- the glass before it: it mirrors the street, more the flatter one looks at it; a film of dust, streaks where it was wiped.
    // Through an open door one looks straight in
    const open: N = max(grid.w, 0).mul(step(abs(u.sub(grid.y)), grid.z.mul(0.5))).toVar(), glass: N = float(1).sub(open).toVar();
    const film: N = texture(macro, vec2(u.div(1.7), v.div(2.9)).add(seed.mul(0.23))).toVar();
    const mirrored: N = paneMirror(facing, made.equal(PANE.hall)).x.mul(glass).toVar();
    out.emit.assign(inside.mul(float(1).sub(mirrored)).mul(mix(1, float(0.93).sub(film.g.mul(0.08)), glass)));
    // (dust and drops on the pane take the light of the street, most at its foot)
    out.albedo.assign(vec3(0.02, 0.021, 0.02).mul(film.r.add(0.4)).add(vec3(0.05, 0.048, 0.044).mul(exp(v.div(-0.25)).mul(film.b))).mul(glass));
    out.rough.assign(mix(0.95, mix(float(0.05), float(0.03), wetness), glass));
    // the wooden bars before it where they are no longer built: as much of the pixel as they cover, the wider the more from the side one looks
    const slant: N = clamp(d.x.div(max(d.z, 0.05)), -2, 2).toVar(), hidden: N = min(abs(slant).mul(BARS.out).add(BARS.wide), max(grid.z, 0.05)), lies: N = u.sub(grid.y).add(BARS.wide / 2).sub(slant.mul(select(slant.greaterThan(0), float(0.012), float(0.012 + BARS.out))));
    const bars: N = clamp(train(lies, pu, max(grid.z, 0.05), float(0), hidden), 0, 1).mul(bars_).mul(step(BARS.far, (positionWorld as N).xz.sub((cameraPosition as N).xz).length()))
      .mul(smoothstep(pv.mul(0.5), pv.mul(-0.5), v.sub(min(h.sub(0.16), 2.12)))).toVar();
    out.emit.mulAssign(float(1).sub(bars)), out.albedo.assign(mix(out.albedo, vec3(0.069, 0.028, 0.012), bars)), out.rough.assign(mix(out.rough, 0.7, bars));
    paneSeen.mulAssign(step(bars, 0.6)), paneGlass.assign(glass.mul(float(1).sub(bars)));
  });
}
