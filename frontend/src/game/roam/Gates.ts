import * as THREE from 'three';
import type { RoamRoute } from '../../api/roam';
import type { RouteLine } from './route';

/**
 * A battle's marks in the town: the start and the finish as the courses have them (a dark banner over the road, a
 * chequered line on it) and a slim lit gate at the next checkpoint and, dimmer, at the one after it. They are the
 * game's own, not the town's: nothing collides with them. Two gates and two banners are made once and moved from place
 * to place (`group` is compiled before anybody drives: a battle builds no shader).
 */

/** the road at a place of the route: its middle, half its width, its surface */
export interface RoadAt {
  x: number;
  z: number;
  half: number;
  /** its height where it does not lie on the land (a bridge's: the marks stood under it) */
  y: number | null;
}

const BEAM = 5.5, POST = 0.16;
const DARK = '#10141c';
/** the lit edge: the next gate, the one after it */
const EDGE = '#8fe6ff', EDGE_FAR = '#2f6d86';
const FONT = '"Saira Variable", "Zen Kaku Gothic New", sans-serif', JP = '"Zen Kaku Gothic New", sans-serif';
/** pieces of the line on the road: it follows the ground across it */
const BITS = 14;

type Paint = (g: CanvasRenderingContext2D, w: number, h: number) => void;

class Board {
  readonly mesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshBasicMaterial;

  constructor(w: number, h: number, private readonly px: number, private readonly py: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = px;
    this.canvas.height = py;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.material = new THREE.MeshBasicMaterial({ map: this.texture });
    // (written on both faces: whoever comes from the other side reads it too)
    const front = new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(0, 0, -0.09), back = new THREE.PlaneGeometry(w, h).translate(0, 0, 0.09);
    this.mesh = new THREE.Mesh(merge([front, back]), this.material);
  }
  draw(paint: Paint) {
    const g = this.canvas.getContext('2d')!;
    g.save();
    paint(g, this.px, this.py);
    g.restore();
    this.texture.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}

function merge(parts: THREE.BufferGeometry[]) {
  const out = new THREE.BufferGeometry(), index: number[] = [];
  let at = 0;
  for (const name of ['position', 'normal', 'uv']) out.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((p) => Array.from(p.attributes[name].array)), name === 'uv' ? 2 : 3));
  for (const p of parts) {
    for (const i of p.index!.array) index.push(i + at);
    at += p.attributes.position.count;
    p.dispose();
  }
  out.setIndex(index);
  return out;
}

/** two posts and what they carry, over a road of any width */
class Portal {
  readonly group = new THREE.Group();
  private readonly posts: THREE.Mesh[];
  private readonly edges: THREE.Mesh[];
  private readonly beam: THREE.Mesh;

  constructor(unit: THREE.BufferGeometry, dark: THREE.Material, readonly lit: THREE.Material, private readonly beamH: number, readonly board: Board | null) {
    this.posts = [0, 1].map(() => new THREE.Mesh(unit, dark));
    this.edges = [0, 1, 2].map(() => new THREE.Mesh(unit, lit));
    this.beam = new THREE.Mesh(unit, dark);
    this.group.add(...this.posts, ...this.edges, this.beam);
    if (board) this.group.add(board.mesh);
  }

  /** `half`: from the road's middle to a post; `y` of the road at the left post, the middle and the right one */
  stand(x: number, z: number, heading: number, half: number, y: [number, number, number]) {
    const g = this.group, base = y[1];
    g.position.set(x, base, z);
    g.rotation.y = heading;
    // (+x is the left of whoever comes along the route)
    this.posts.forEach((p, i) => {
      const foot = (i ? y[2] : y[0]) - base - 0.15, top = BEAM + this.beamH, u = i ? -half : half;
      p.scale.set(POST, top - foot, POST);
      p.position.set(u, (top + foot) / 2, 0);
      // a lit edge up the side one comes from
      this.edges[i].scale.set(0.05, 2.4, 0.02);
      this.edges[i].position.set(u, foot + 1.6, -POST / 2 - 0.02);
    });
    this.beam.scale.set(2 * half + POST, this.beamH, 0.16);
    this.beam.position.set(0, BEAM + this.beamH / 2, 0);
    this.edges[2].scale.set(2 * half - 0.1, 0.07, 0.2);
    this.edges[2].position.set(0, BEAM - 0.035, 0);
    if (this.board) this.board.mesh.position.set(0, BEAM + this.beamH / 2, 0);
  }
}

/** a chequered line across the road, laid on the ground */
class Line {
  readonly mesh: THREE.Mesh;
  private readonly at: THREE.BufferAttribute;
  constructor(material: THREE.Material, private readonly depth: number) {
    const g = new THREE.PlaneGeometry(1, 1, BITS, 1);
    this.at = g.attributes.position as THREE.BufferAttribute;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -8.5;
  }
  lay(x: number, z: number, heading: number, half: number, surface: (x: number, z: number) => number) {
    const sin = Math.sin(heading), cos = Math.cos(heading), p = this.at, uv = this.mesh.geometry.attributes.uv as THREE.BufferAttribute;
    for (let j = 0; j <= 1; j++) for (let i = 0; i <= BITS; i++) {
      const u = half - (2 * half * i) / BITS, v = (0.5 - j) * this.depth, wx = x + cos * u + sin * v, wz = z - sin * u + cos * v, k = j * (BITS + 1) + i;
      p.setXYZ(k, wx, surface(wx, wz) + 0.035, wz);
      uv.setXY(k, ((i / BITS) * 2 * half) / (this.depth / 2), j);
    }
    p.needsUpdate = uv.needsUpdate = true;
  }
}

export class Gates {
  readonly group = new THREE.Group();
  private readonly unit = new THREE.BoxGeometry(1, 1, 1);
  private readonly dark = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.55, metalness: 0.3 });
  private readonly lit = [new THREE.MeshBasicMaterial({ color: EDGE }), new THREE.MeshBasicMaterial({ color: EDGE_FAR }), new THREE.MeshBasicMaterial({ color: '#f4f6fa' })];
  private readonly chequer: THREE.CanvasTexture;
  private readonly paint: THREE.MeshBasicMaterial;
  private readonly gates: Portal[];
  private readonly start: Portal;
  private readonly finish: Portal;
  private readonly lines: [Line, Line];
  private readonly boards: Board[];
  private route: { line: RouteLine; route: RoamRoute } | null = null;
  private shown = '';
  private laidAt = -1;

  constructor(private readonly surface: (x: number, z: number, y: number | null) => number, private readonly road: (x: number, z: number, heading: number) => RoadAt) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e9ebee';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#14171c';
    g.fillRect(0, 0, 32, 32);
    g.fillRect(32, 32, 32, 32);
    this.chequer = new THREE.CanvasTexture(c);
    this.chequer.colorSpace = THREE.SRGBColorSpace;
    this.chequer.wrapS = this.chequer.wrapT = THREE.RepeatWrapping;
    this.chequer.anisotropy = 8;
    this.paint = new THREE.MeshBasicMaterial({ map: this.chequer, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.boards = [new Board(2.1, 0.46, 256, 56), new Board(2.1, 0.46, 256, 56), new Board(9.4, 1.42, 1024, 155), new Board(9.4, 1.42, 1024, 155)];
    this.gates = [0, 1].map((i) => new Portal(this.unit, this.dark, this.lit[i], 0.5, this.boards[i]));
    this.start = new Portal(this.unit, this.dark, this.lit[2], 1.5, this.boards[2]);
    this.finish = new Portal(this.unit, this.dark, this.lit[2], 1.5, this.boards[3]);
    this.lines = [new Line(this.paint, 0.9), new Line(this.paint, 1.4)];
    this.group.name = 'battle-marks';
    this.group.add(...this.gates.map((p) => p.group), this.start.group, this.finish.group, ...this.lines.map((l) => l.mesh));
    for (const b of this.boards) b.draw((g2, w, h) => (g2.fillRect(0, 0, w, h), undefined));
    this.hide();
  }

  private parts() {
    return [...this.gates.map((p) => p.group), this.start.group, this.finish.group, ...this.lines.map((l) => l.mesh)];
  }
  private hide() {
    for (const o of this.parts()) o.visible = false;
    this.shown = '';
  }
  /** everything in view, for the compile; `false`: as it was */
  bare(all: boolean) {
    if (all) for (const o of this.parts()) o.visible = true;
    else this.hide();
  }

  /** by night they glow, by day they are lit boards */
  light(night: number) {
    const on = 0.9 + 1.7 * night;
    this.lit[0].color.set(EDGE).multiplyScalar(on);
    this.lit[1].color.set(EDGE_FAR).multiplyScalar(on);
    this.lit[2].color.set('#f4f6fa').multiplyScalar(on);
    for (const b of this.boards) b.material.color.setScalar(night ? 1.15 : 0.95);
    // (paint on the road is lit by the lamps and the sky, about as the lane lines are)
    this.paint.color.setScalar(night ? 0.34 : 0.8);
  }

  /** A battle's marks (null: none). `to`: where it goes, as the finish says it. */
  set(route: RoamRoute | null, line: RouteLine | null, to = '') {
    this.hide();
    this.route = route && line ? { route, line } : null;
    if (!this.route) return;
    const km = `${(route!.length_m / 1000).toFixed(1)} km`;
    this.boards[2].draw((g, w, h) => banner(g, w, h, 'START', '市街スプリント', km));
    this.boards[3].draw((g, w, h) => banner(g, w, h, 'FINISH', to || '市街スプリント', km));
  }

  /** Per frame: `passed` checkpoints so far, `s` metres come, `now` s (the places are measured again now and then: the ground comes with its tile). */
  update(passed: number, s: number, now: number) {
    const r = this.route;
    if (!r) return;
    const cps = r.route.checkpoints, key = `${passed}|${s < 160}`, again = now - this.laidAt > 0.7;
    if (key === this.shown && !again) return;
    const fresh = key !== this.shown;
    this.shown = key;
    this.laidAt = now;
    this.gates.forEach((p, i) => {
      const k = passed + i, on = k < cps.length;
      p.group.visible = on;
      if (!on) return;
      this.stand(p, r.line, cps[k]);
      if (fresh) this.boards[i].draw((g, w, h) => plate(g, w, h, `${k + 1}`, `${cps.length}`));
    });
    this.start.group.visible = this.lines[0].mesh.visible = s < 160;
    if (s < 160) {
      const [x, z, heading] = r.route.start;
      this.stand(this.start, r.line, 0, { x, z, heading });
      this.lay(this.lines[0], x, z, heading);
    }
    // (the finish from the last checkpoint but one on: it is seen from far, and never over a road one still has to take)
    const near = passed >= cps.length - 1;
    this.finish.group.visible = this.lines[1].mesh.visible = near;
    if (near) {
      const p = r.line.sample(r.line.length);
      this.stand(this.finish, r.line, r.line.length);
      this.lay(this.lines[1], p.x, p.z, p.heading);
    }
  }

  private stand(p: Portal, line: RouteLine, s: number, at = line.sample(s)) {
    const w = this.road(at.x, at.z, at.heading), half = w.half + 0.9, cos = Math.cos(at.heading), sin = Math.sin(at.heading), mid = this.surface(w.x, w.z, w.y);
    // (beside a bridge there is only what lies under it)
    const y = (u: number) => {
      const own = this.surface(w.x + cos * u, w.z - sin * u, w.y);
      return w.y !== null && Math.abs(own - mid) > 1.5 ? mid : own;
    };
    p.stand(w.x, w.z, at.heading, half, [y(half), mid, y(-half)]);
  }
  private lay(l: Line, x: number, z: number, heading: number) {
    const w = this.road(x, z, heading);
    l.lay(w.x, w.z, heading, w.half, (px, pz) => this.surface(px, pz, w.y));
  }

  dispose() {
    this.group.removeFromParent();
    this.unit.dispose();
    this.dark.dispose();
    for (const m of this.lit) m.dispose();
    this.paint.dispose();
    this.chequer.dispose();
    for (const b of this.boards) b.dispose();
    for (const l of this.lines) l.mesh.geometry.dispose();
  }
}

/** the courses' gantry (`render/tougeStructures.ts` `drawGantry`), with the sprint's own words */
function banner(g: CanvasRenderingContext2D, w: number, h: number, tag: 'START' | 'FINISH', jp: string, sub: string) {
  g.fillStyle = DARK;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#26b8d8';
  g.fillRect(0, 0, w, 11);
  for (let i = 0; i * 20 < w; i++) for (const j of [0, 1]) {
    g.fillStyle = (i + j) % 2 ? '#12151a' : '#eceef2';
    g.fillRect(i * 20, h - 22 + j * 11, 20, 11);
  }
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#f4f6fa';
  g.font = `700 34px ${JP}`;
  g.fillText(jp, 46, 56, 330);
  g.fillStyle = '#a8b8d0';
  g.font = `600 22px ${FONT}`;
  g.fillText(sub, 46, 98);
  g.textAlign = 'center';
  g.fillStyle = tag === 'START' ? '#ffffff' : '#ffe478';
  g.font = `800 74px ${FONT}`;
  g.fillText(tag, w * 0.56, 74);
  g.textAlign = 'right';
  g.fillStyle = '#cdd8e8';
  g.font = `600 20px ${FONT}`;
  g.fillText('TOUGE NOCTURNE', w - 46, 74);
}

function plate(g: CanvasRenderingContext2D, w: number, h: number, n: string, of: string) {
  g.fillStyle = DARK;
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  g.fillStyle = '#f4f6fa';
  g.font = `800 42px ${FONT}`;
  g.fillText(n, w * 0.52, h / 2 + 2);
  g.textAlign = 'left';
  g.fillStyle = '#8fa6bd';
  g.font = `600 26px ${FONT}`;
  g.fillText(` / ${of}`, w * 0.53, h / 2 + 4);
}
