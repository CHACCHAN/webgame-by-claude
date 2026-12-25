import * as THREE from 'three';
import { Break, If, Loop, abs, clamp, cos, exp, exp2, ceil, float, floor, fract, int, log2, max, min, mix, positionWorld, normalWorldGeometry, cameraPosition, reflect, select, sin, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { cityFronts } from '../render/cityLight';
import { gathering, grain } from '../render/grain';
import { layerTexture } from '../render/surfaceTextures';
import { wetness } from '../render/weather';
import { PANE } from './glazing';
import { SHOP } from './signs';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The glass fronts of the shops and their shutters (the faces `Walls.pane` makes; `facade.ts` calls `paneLook` for them).
 * Frames, doors, papers and what hangs before a front are built (`glazing.ts`); here is only what lies behind the glass, the
 * glass, and the slats of a shutter.
 *
 * The room behind it (`shops`, quality ultra: `tools/blender/city/shop_views.py`): each shop as one sees it from three places
 * FAR metres before the front (from the left, straight, from the right), the colour with k = FAR / (FAR + how deep the point
 * lies). The eye's ray, seen from one of these cameras, is a straight line in the picture and in k at once: it is followed
 * until something stands nearer than it, in the picture that was taken from nearest to where the eye is. So shelves stand
 * before the wall behind them, in their right place at any angle. Without these pictures the one straight view of every room
 * (`rooms`) is laid on the walls of a box.
 */

/** m: the cameras' distance, how far to the side of the axis the outer ones stand (× FAR), the room behind the picture, how many steps a ray takes far off and close by, where k ends */
const FAR = 6, SIDE = 1.25, ROOM = [5.6, 2.8] as const, STEPS = [11, 28] as const, LAST = 0.49;

export interface PaneIn {
  /** the walls' attributes: [u, v from the pavement, width of the front, height to the ceiling (m)], [FRONT.pane, seed, room, PANE], [light, the door's middle, its width, open?] */
  wall: N;
  face: N;
  grid: N;
  /** the view ray in the wall's frame: right, up, in */
  d: N;
  /** metres a pixel along and up */
  pu: N;
  pv: N;
  /** the rooms' atlas, a shop's cell in it in pixels; the shops from three sides, one a layer */
  rooms: THREE.Texture;
  wide: number;
  tall: number;
  shops?: THREE.Texture | null;
  /** the caller lays the street opposite on the glass (`streetMirror.ts`) */
  mirrors?: boolean;
  /** how bright lit shops are now, and what the sky sends in by day */
  level: N;
  sky: N;
  intoRoom: (p: N, d: N, size: N) => N;
  rnd: (a: N, b?: N, c?: N) => N;
}
export interface PaneOut {
  albedo: N;
  rough: N;
  metal: N;
  emit: N;
  slope: N;
}

/** a lamp in the picture (it stops at white) shines */
const shine = (c: N): N => c.mul(smoothstep(0.82, 1, max(c.x, max(c.y, c.z))).mul(2.6).add(1));

/**
 * What the ray sees of a shop's room, in the pictures from three sides: `p` = m from the room's middle and floor, `s` = the ray's
 * way sideways and up a metre in. Where the nearest picture does not show what the ray meets (it lies behind something there), the
 * next one is asked.
 */
function lookIn(shops: THREE.Texture, p: N, s: N, which: N, pu: N, pv: N): N {
  const speck: N = mix(float(0.5), grain(), gathering).toVar();
  // which camera stood nearest to this ray (where two are alike the pixels take turns)
  const from: N = p.x.div(FAR).sub(s.x).add(speck.sub(0.5).mul(0.12)).toVar(), first: N = step(SIDE / 2, from).sub(step(from, -SIDE / 2)).toVar();
  const steps: N = mix(float(STEPS[1]), float(STEPS[0]), smoothstep(0.01, 0.032, pv)).toInt().toVar(), pace: N = float(1 - LAST).div(steps.toFloat()).toVar();
  const cam: N = first.toVar(), a: N = vec2(0, 0).toVar(), b: N = vec2(0, 0).toVar(), size: N = vec2(1, 0.5).toVar(), corner: N = vec2(0, 0.5).toVar(), lod: N = float(0).toVar(), wide: N = float(1).toVar(), sway: N = vec2(0, 0).toVar();
  const place = (k: N): N => {
    const q: N = a.add(b.mul(k)).div(vec2(ROOM[0], ROOM[1])).add(vec2(0.5, 0));
    return corner.add(vec2(clamp(q.x, 0.012, 0.988), clamp(q.y, 0.006, 0.994)).mul(size)).add(sway);
  };
  const deep = (k: N): N => (texture(shops, place(k)) as N).depth(which).level(lod).a;
  // Along the ray in one camera's picture: `found` = where it meets something (k), `off` = how far that lies from the ray there: ~0, or the ray went behind it.
  // At most two cameras, one after the other: a loop, for written out twice it is twice the shader for the driver to make
  const at: N = vec2(0, 0).toVar(), across: N = float(1).toVar(), least: N = float(9).toVar();
  const k0: N = float(1).toVar(), over: N = float(0).toVar(), k: N = float(1).toVar(), best: N = float(9).toVar(), found: N = float(LAST).toVar(), off: N = float(0).toVar();
  const a0: N = float(0).toVar(), b0: N = float(0).toVar(), ha: N = float(0).toVar(), hb: N = float(0).toVar();
  Loop({ start: int(0), end: int(2), type: 'int', condition: '<', name: 'look' } as N, () => {
    const aside: N = abs(cam);
    // in the picture (m on the opening) the ray is a + b·k; the straight view fills the upper half of its layer, the other two share the lower
    a.assign((vec2(cam.mul(SIDE * FAR), ROOM[1] / 2) as N).add(s.mul(FAR))), b.assign(p.sub(a));
    size.assign(vec2(mix(float(1), float(0.5), aside), 0.5)), corner.assign(vec2(step(0.5, cam).mul(0.5), float(0.5).mul(float(1).sub(aside))));
    wide.assign(max(pu.mul(size.x).mul(1024 / ROOM[0]), pv.mul(512 / ROOM[1]))), lod.assign(max(log2(wide), 0));
    // (the depth's edges run in steps from texel to texel. Nearer than a few metres those would be seen, as saw teeth: there the picture
    // is taken a little aside in every frame, and the frames together make the edge soft)
    sway.assign(vec2(speck.sub(0.5), fract(speck.mul(5)).sub(0.5)).mul(smoothstep(1.1, 0.5, wide)).mul(gathering).mul(1.4 / 1024));
    // Where it is behind something, the place is halved between the last step before that and this one; `jump` is then how far the surface
    // leaps there. A small one is a surface: that is it. Behind an edge the ray may pass (a lamp, a rail, a table's leaf): it goes on and
    // keeps the best it has met.
    k0.assign(1), over.assign(0), k.assign(float(1).sub(speck.mul(pace))), best.assign(9), found.assign(LAST);
    Loop({ start: int(0), end: steps, type: 'int', condition: '<', name: 'stride' } as N, () => {
      const h: N = deep(k).sub(k).toVar();
      If(h.greaterThan(0), () => {
        a0.assign(k0), b0.assign(k), ha.assign(over), hb.assign(h);
        for (let j = 0; j < 2; j++) {
          const m: N = mix(a0, b0, clamp(ha.div(ha.add(hb).max(1e-5)), 0.2, 0.8)).toVar(), q: N = deep(m).sub(m).toVar();
          If(q.greaterThan(0), () => void (b0.assign(m), hb.assign(q))).Else(() => void (a0.assign(m), ha.assign(q.negate())));
        }
        const jump: N = ha.add(hb).toVar();
        If(jump.lessThan(best), () => void (best.assign(jump), found.assign(mix(a0, b0, clamp(ha.div(jump.max(1e-5)), 0, 1)))));
        If(jump.lessThan(0.03), () => void Break());
        over.assign(0);
      }).Else(() => void over.assign(h.negate()));
      k0.assign(k), k.subAssign(pace);
    });
    const miss: N = deep(found).sub(found).toVar();
    found.addAssign(clamp(miss, -0.012, 0.012).mul(0.5)), off.assign(select(best.greaterThan(8), abs(miss), best));
    If(off.lessThan(least), () => void (least.assign(off), at.assign(place(found)), across.assign(size.x)));
    If(off.lessThan(0.022), () => void Break());
    cam.assign(select(abs(first).greaterThan(0.5), float(0), select(from.greaterThan(0), float(1), float(-1))));
  });
  const dx: N = vec2(pu.mul(across).div(ROOM[0]), 0), dy: N = vec2(0, pv.mul(0.5 / ROOM[1]));
  return ((texture(shops, at) as N).depth(which) as N).grad(dx.mul(0.75), dy.mul(0.75)).rgb;
}

export function paneLook({ wall, face, grid, d, pu, pv, rooms, wide, tall, shops, mirrors, level, sky, intoRoom, rnd }: PaneIn, out: PaneOut): void {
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
    const parts: N = max(floor(w.div(7.8).add(0.55)), 1), span: N = w.div(parts).toVar(), k: N = clamp(floor(u.div(span)), 0, parts.sub(1)).toVar();
    // (as large as it is; a front wider than the room, or higher, stretches it. A narrower one shows a part of it)
    const sx: N = min(float(ROOM[0]).div(span), 1).toVar(), sy: N = min(float(ROOM[1]).div(h.add(0.02)), 1).toVar();
    const x: N = u.sub(k.add(0.5).mul(span)).mul(sx).add(max(float(ROOM[0]).sub(span), 0).mul(rnd(seed, k.add(3), 81).sub(0.5))).toVar(), y: N = max(v, 0).mul(sy).toVar();
    // (the halls of offices and hotels stand in a row at some houses: every other one is the other way round. What is written there is too small to be read)
    const way: N = select(shop.greaterThan(SHOP.reception - 0.5).and(rnd(seed, k.add(3), 83).lessThan(0.5)), float(-1), float(1)).toVar();
    const seen: N = vec3(0).toVar();
    if (shops) seen.assign(lookIn(shops, vec2(x.mul(way), y), vec2(d.x.mul(sx).mul(way), d.y.mul(sy)).div(d.z), shop.toInt(), pu.mul(sx), pv.mul(sy)));
    else {
      const at: N = intoRoom(vec2(x.mul(way).add(ROOM[0] / 2), y), vec3(d.x.mul(sx).mul(way), d.y.mul(sy), d.z), vec3(ROOM[0], ROOM[1], 5.5)).toVar(), lod: N = max(log2(max(pu.mul(sx).div(ROOM[0]).mul(wide), pv.mul(sy).div(ROOM[1]).mul(tall))).sub(0.4), 0).toVar();
      const half: N = exp2(ceil(lod)).mul(0.5), m: N = vec2(half.div(wide), half.div(tall));
      at.assign(clamp(at, m, vec2(1, 1).sub(m)));
      seen.assign((texture(rooms, vec2(fract(shop.div(4)).add(at.x.div(4)), float(1).sub(floor(shop.div(4)).add(float(1).sub(at.y)).div(8)))) as N).level(lod).rgb);
    }
    const inside: N = shine(seen).mul(level.mul(light).mul(1.45).add(sky.mul(0.16))).mul(rnd(seed, 61).mul(0.4).add(0.8)).toVar();
    // ---- the glass before it: it mirrors the street, more the flatter one looks at it; a film of dust, streaks where it was wiped.
    // Through an open door one looks straight in
    const open: N = grid.w.mul(step(abs(u.sub(grid.y)), grid.z.mul(0.5))).toVar(), glass: N = float(1).sub(open).toVar();
    const film: N = texture(macro, vec2(u.div(1.7), v.div(2.9)).add(seed.mul(0.23))).toVar();
    const f0: N = float(1).sub(facing).pow(5).toVar(), mirrored: N = mix(0.075, 1, f0).mul(glass).toVar();
    if (shops && !mirrors) {
      const n: N = (normalWorldGeometry as N).add(vec3(film.r.sub(0.5), film.g.sub(0.5), film.b.sub(0.5)).mul(0.012)).normalize();
      out.emit.assign(cityFronts(positionWorld, (reflect as N)((positionWorld as N).sub(cameraPosition).normalize(), n)).mul(mirrored));
    }
    out.emit.addAssign(inside.mul(float(1).sub(mirrored)).mul(mix(1, float(0.93).sub(film.g.mul(0.08)), glass)));
    // (dust and drops on the pane take the light of the street, most at its foot)
    out.albedo.assign(vec3(0.02, 0.021, 0.02).mul(film.r.add(0.4)).add(vec3(0.05, 0.048, 0.044).mul(exp(v.div(-0.25)).mul(film.b))).mul(glass));
    out.rough.assign(mix(0.95, mix(float(0.05), float(0.03), wetness), glass));
  });
}
