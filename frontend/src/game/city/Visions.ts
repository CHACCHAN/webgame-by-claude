import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, clamp, float, floor, fract, min, mix, mod, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { FACADE } from './facade';
import { FILMS, FILM_CELL, FILM_PHASE, SIGN_CELL, type Landmarks } from './landmarks';
import { lettering, panelsOf, type Lettering } from './entranceSigns';
import { linear } from './mesh';
import { RIBBON, extent, sections, type Edge, type Screen } from './visionScreens';
import { COURSES, DISPLAY } from './cinema';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** seconds a film stands; the clock is everybody's own computer's, so all players see the same one */
const EACH = 7, ROUND = EACH * FILMS * 100;

/**
 * What the town's screens of light and the gates' signs show (`landmarks.ts` says where they are): one mesh, one
 * picture. A film moves slowly in while it stands and gives way to the next from one side to the other.
 */
export class Visions {
  readonly mesh: THREE.Mesh | null = null;
  private readonly clock = uniform(0);
  private readonly dayEnd: number = 0;
  private readonly nightEnd: number = 0;
  private readonly material: MeshStandardNodeMaterial | null = null;

  constructor(marks: Landmarks, map: THREE.Texture) {
    if (!marks.screens.length && !marks.gates.length && !marks.cinema) return;
    const pos: number[] = [], nor: number[] = [], at: number[] = [], cell: number[] = [], paper: number[] = [], ink: number[] = [], index: number[] = [];
    /** a picture w × h round (x, y, z), looking along n; `c`: 0 a film / 1 a sign, which one, its width, its height */
    const face = (x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, c: [number, number, number, number], cut?: Lettering, left = 0, right = 1, ends?: [Edge, Edge]) => {
      const o = pos.length / 3, rx = nz, rz = -nx;
      const [base, type, low, high] = cut?.paper ?? ['#000000', '#000000', 0, 1];
      const ground = linear(base), dye = linear(type);
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        pos.push(x + rx * w * (u - 0.5), y + h * (v - 0.5), z + rz * w * (u - 0.5));
        const edge = ends?.[u];
        nor.push(edge?.nx ?? nx, 0, edge?.nz ?? nz);
        cell.push(...c);
        paper.push(...ground, low), ink.push(...dye, 1 / (high - low));
        const along = u ? right : left;
        if (cut) {
          const a = cut.turn ? 1 - v : along, b = cut.turn ? along : v;
          // Resolve the atlas cell before interpolation. E.g. a cell number
          // of 3 interpolated to 2.999999 puts a letter on a different row
          // and a discontinuity in the coordinates spoils the mip level.
          const s = THREE.MathUtils.clamp((cut.left + a * cut.widthPx) / 682, 0.004, 0.996);
          const t = THREE.MathUtils.clamp((cut.bottom + b * cut.heightPx) / 128, 0.02, 0.98);
          at.push((cut.cell % 3 + s) * SIGN_CELL.w, 1 - SIGN_CELL.top - (Math.floor(cut.cell / 3) + 1 - t) * SIGN_CELL.h);
        } else at.push(along, v);
      }
      index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    // Draw each arc as upright chords. The UVs follow the full width of
    // a film, so neither the image nor the wipe starts again at a seam.
    // Interpolate the normals on the curve. A single normal per chord
    // split the sun's reflection into stripes across the lettering.
    const span = (s: Screen, start: number, end: number, left: number, right: number, width: number, cut?: Lettering) => {
      const part = (u: number) => left + (right - left) * (u - start) / (end - start);
      const y = s.y + (cut?.v ?? 0), h = cut?.height ?? s.h;
      sections(s, start, end, (a, b, u, v) => {
        const x = b.x - a.x, z = b.z - a.z, w = Math.hypot(x, z);
        face((a.x + b.x) / 2, y, (a.z + b.z) / 2, -z / w, x / w, w, h,
          [cut ? 1 : 0, cut?.cell ?? s.film, width, h], cut, part(u), part(v), [a, b]);
      });
    };
    for (const s of marks.screens) {
      if (s.mount?.kind === 'corner') {
        // The station corner has a 14.5 m programme area in an 18.96 m
        // screen. Spread the margins more gently than the central picture.
        const width = 14.5, edge = (s.w - width) / 2;
        span(s, 0, edge, 0, 0.073, width);
        span(s, edge, s.w - edge, 0.073, 0.927, width);
        span(s, s.w - edge, s.w, 0.927, 1, width);
      } else span(s, 0, s.w, 0, 1, s.w);
      if (s.mount?.kind === 'avenue' && s.mount.slot === 0) {
        // One long strip under all three screens. Our street names come
        // from the four gate signs in the very same atlas.
        const l = extent(s)[0], dark = '#0b1019';
        const word = (i: number, colour: string, min: number, max: number, left: number, widthPx: number, bottom: number, heightPx: number) => {
          const start = l + i * RIBBON.width / 4, width = RIBBON.width / 4;
          const draw = (a: number, b: number, paper: Lettering['paper']) => span(s, start + a, start + b, 0, 1, b - a, {
            cell: i, paper, turn: false, height: RIBBON.height, v: -RIBBON.drop, left, widthPx, bottom, heightPx,
          });
          draw(0, 0.65, [dark, dark, 0, 1]);
          draw(0.65, 1.08, [colour, colour, 0, 1]);
          draw(1.08, 1.27, [dark, dark, 0, 1]);
          draw(1.27, 1.39, [colour, colour, 0, 1]);
          draw(1.39, 2.02, [dark, dark, 0, 1]);
          draw(2.02, 11.95, i === 2 ? [colour, dark, min, max] : [dark, colour, min, max]);
          draw(11.95, width, [dark, dark, 0, 1]);
        };
        word(0, '#ffd88a', 0.015, 0.93, 25, 632, 10, 108);
        word(1, '#ffadb7', 0.27, 0.91, 129, 418, 15, 98);
        word(2, '#bcffdb', 0.14, 0.84, 42, 598, 11, 106);
        word(3, '#8bdbf7', 0.15, 0.85, 25, 632, 21, 86);
      }
    }
    for (const g of marks.gates) for (const p of panelsOf(g)) for (const side of [-1, 1]) {
      const nx = g.nx * side, nz = g.nz * side;
      const x = g.x + g.nz * p.u + nx * p.d, z = g.z - g.nx * p.u + nz * p.d;
      lettering(p, side, (cut) => {
        face(x, g.y + p.y + cut.v, z, nx, nz, p.w, cut.height, [1, cut.cell, p.w, cut.height], cut);
      });
    }
    // The last strips light up after dusk. One row is a line at street
    // distances. Give it a tapered cross section so a fractional pixel
    // still receives part of its light. Ink and paper agree everywhere:
    // the strips need no lettering or extra texture.
    this.dayEnd = index.length;
    if (marks.cinema) {
      const { x, z, base, w, nx, nz } = DISPLAY;
      for (const [i, [, bottom]] of COURSES.entries()) {
        if (i === 5) continue;
        const o = pos.length / 3, t = i / (COURSES.length - 1);
        // Linear emission, fitted at street scale (SHINJUKU.md). The blue
        // spreads further over the lower panels. Stop short of the next
        // course even at the closest pair, 55 cm apart.
        const up = i ? COURSES[i - 1][1] - bottom : Infinity;
        const down = i + 1 < COURSES.length ? bottom - COURSES[i + 1][1] : Infinity;
        const half = Math.min(0.27 + 0.4 * t ** 4, 0.483 * Math.min(up, down));
        const edge = [0.004 + 0.025 * t * t, 0.016 + 0.02 * t * t, 0.037 + 0.05 * t * t];
        const core = [0.005 + 0.035 * t * t, 0.104 - 0.1 * t + 0.04 * t * t, 0.345 - 0.565 * t + 0.42 * t * t];
        for (const v of [-1, 0, 1]) for (const u of [-0.5, 0.5]) {
          const color = v ? edge : core;
          pos.push(x + nz * u * w, base + bottom + v * half, z - nx * u * w);
          nor.push(nx, 0, nz);
          at.push(0.5, 0.5);
          cell.push(2, i, w, 2 * half);
          paper.push(...color, 0);
          ink.push(...color, 1);
        }
        for (const k of [o, o + 2]) index.push(k, k + 1, k + 3, k, k + 3, k + 2);
      }
    }
    this.nightEnd = index.length;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2));
    geometry.setAttribute('cell', new THREE.Float32BufferAttribute(cell, 4));
    geometry.setAttribute('paper', new THREE.Float32BufferAttribute(paper, 4));
    geometry.setAttribute('ink', new THREE.Float32BufferAttribute(ink, 4));
    geometry.setIndex(index);

    const c: N = attribute('cell', 'vec4'), q: N = uv(), sign: N = step(0.5, c.x), id: N = floor(c.y.add(0.5)).toVar();
    const turn: N = this.clock.div(EACH).add(sign.oneMinus().mul(id.mul(FILM_PHASE))).toVar(), k: N = floor(turn).add(id), f: N = fract(turn).toVar();
    // (a film keeps its shape: what of it does not fit the screen is cut off on both sides)
    const fit = (cw: number, ch: number): N => {
      const own = (cw * 2048) / (ch * 1024), shape: N = c.z.div(c.w).div(own);
      return vec2(min(shape, 1), min(float(1).div(shape), 1));
    };
    const film = (n: N, near: N): N => {
      const p: N = q.sub(0.5).mul(fit(FILM_CELL.w, FILM_CELL.h)).mul(float(1).sub(near.mul(0.07))).add(0.5), i: N = mod(n, FILMS);
      return texture(map, vec2(mod(i, 3).add(clamp(p.x, 0.004, 0.996)).mul(FILM_CELL.w), float(1).sub(floor(i.div(3)).add(float(1).sub(clamp(p.y, 0.006, 0.994))).mul(FILM_CELL.h)))).rgb;
    };
    // A sign uses a specific piece of lettering. Its UVs are already fitted
    // to the light box. In daylight its face also reflects ambient light.
    const base: N = attribute('paper', 'vec4'), type: N = attribute('ink', 'vec4');
    const mask: N = texture(map, q).g;
    const name: N = mix(base.rgb, type.rgb, clamp(mask.sub(base.a).mul(type.a), 0, 1));
    const wipe: N = smoothstep(0, 0.12, float(f).sub(0.9).mul(11.2).sub(q.x)), shown: N = mix(film(k, f), film(k.add(1), float(0)), clamp(wipe, 0, 1));
    // the screen's cabinets, a metre each: no two are equally bright; between them a hair of black
    const box: N = q.mul(c.zw).div(0.96), own: N = fract(floor(box.x).mul(0.754877).add(floor(box.y).mul(0.569840))).mul(0.05).add(0.95);
    const lit: N = mix(shown.mul(own).mul(FACADE.vision), name.mul(FACADE.sign), step(0.5, sign));
    const mat = new MeshStandardNodeMaterial();
    mat.name = 'city-visions';
    mat.colorNode = vec4(mix(vec3(0.02, 0.02, 0.022), name.mul(0.60), sign), 1);
    mat.roughnessNode = float(0.45);
    mat.metalnessNode = float(0);
    mat.emissiveNode = lit;
    this.material = mat;
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = 'city-visions';
    mesh.matrixAutoUpdate = false;
    this.mesh = mesh;
    this.update(Date.now() / 1000);
  }

  /** `time`: seconds, the same for everybody */
  update(time: number) {
    this.clock.value = time % ROUND;
    const count = FACADE.day.value ? this.dayEnd : this.nightEnd;
    if (this.mesh && this.mesh.geometry.drawRange.count !== count) this.mesh.geometry.setDrawRange(0, count);
  }
  dispose() {
    this.mesh?.geometry.dispose();
    this.material?.dispose();
  }
}
