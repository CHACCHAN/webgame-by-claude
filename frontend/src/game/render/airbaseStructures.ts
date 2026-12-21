import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import { EDWARDS_FIELD, EDWARDS_ROUTE, edwardsFrame, edwardsHeight } from '../track/courseDesign';
import { rng } from '../util/math';
import { buildAirbaseScrub, scrubPlants } from './airbaseScrub';
import type { ShadeCaster } from './farShade';
import { LED, SODIUM, type Lamp, type SceneryQuality } from './TrackScenery';

/**
 * The buildings, flight-line equipment, airfield signs and lights and the desert's scrub of Edwards AFB
 * (`render/airbaseScenery.ts`). Every static piece is merged into a small fixed set of vertex-coloured or
 * atlas-textured meshes so draw calls stay tiny on both WebGPU and WebGL 2.
 *
 * Placements, outside the driving corridors:
 * - Apron: hangars behind `b1 + 8`, parked GSE / sunshades in the parked-jet bay (`b >= lane + 58`, clear of `gridWidth = 80`)
 * - Taxiways: signs / lights at `|lat| >= 14.5 m` (paved half-width 11.5 m), facilities >= 65 m clear
 * - Runway 04R/22L: distance remaining signs 18 m and PAPI 15 m from the edge (FAA), arresting gear huts at 19 m
 * - Lakebed Runway 36: the finish's four floodlight masts only (the game's marker), at `|lat| = HALF + 14`
 *
 * Realism first (owner 12-03): nothing but frangible aids within 305 m of the runway's centre line (UFC 3-260-01), no
 * showpieces or event props. Taken out that day: the solar farm, boulders and Joshua trees inside the clear area, the
 * jersey barriers walling the ramp off, the tower's name banner and the rotating radar on its roof, a pole line without
 * wires, the segmented circles (fields without a tower), parked trucks' flashing lights; before that the blast
 * deflectors, hush house, radomes, relay tower, the shuttle gantry, the lakebed's cones and the finish's timing towers.
 */

export interface AirbaseLight {
  x: number;
  y: number;
  z: number;
  color: readonly [number, number, number];
  size: number;
  anim: number;
}

export interface StructureEnv {
  track: Track;
  quality: SceneryQuality;
  place: (a: number, b: number, up?: number) => THREE.Vector3;
  ground: (x: number, z: number) => number;
  heading: number;
  lane: number;
  iRunway: number;
  iLake: number;
  strips: [number, number][];
  fin: THREE.Vector3;
  finDir: { dx: number; dz: number };
  lamps: Lamp[];
  lights: AirbaseLight[];
  roofLamps: THREE.Vector3[];
  mastLamps: THREE.Vector3[];
  casters: ShadeCaster[];
}

export interface StructureResult {
  group: THREE.Group;
  nightEmissive: THREE.MeshStandardMaterial[];
  update: (time: number) => void;
}

const WHITE = [2.1, 2.0, 1.75] as const;
const AMBER = [2.2, 1.25, 0.25] as const;
const RED = [2.4, 0.22, 0.14] as const;
const BLUE = [0.22, 0.42, 2.4] as const;
const GREEN = [0.25, 2.1, 0.55] as const;

// place() follows the original survey. The drawn triangles beside the strips
// (pavementBed) can be 10 cm lower. Drive the feet through them, keeping the tops fixed.
const EMBED = 0.15;

function post(width: number, top: number) {
  return new THREE.BoxGeometry(width, top + EMBED, width).translate(0, (top - EMBED) / 2, 0);
}

function edgeHousing(top: number, base: number, height: number) {
  const radius = base + (base - top) * EMBED / height;
  const g = new THREE.CylinderGeometry(top, radius, height + EMBED, 6).translate(0, (height - EMBED) / 2, 0);
  // CylinderGeometry groups the sides, top and bottom. The bottom is underground.
  g.setIndex(Array.from(g.index!.array.subarray(0, g.groups[2].start)));
  g.clearGroups();
  return g;
}

function colored(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  // drop UVs on untextured vertex-colored buckets so mergeGeometries never complains about mismatched attributes
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Shallow folds in the metal siding catch the low sun. Broad panels, with a flat normal on each fold. */
function siding(width: number, height: number, detail: number) {
  const count = detail ? 2 * Math.round(width / 2.3) : 1;
  const g = new THREE.PlaneGeometry(width, height, count, 1);
  if (!detail) return g;
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, (i % (count + 1)) % 2 ? 0.038 : 0);
  const folded = g.toNonIndexed();
  folded.computeVertexNormals();
  return folded;
}

/** After rotation the upper half of the cylinder lies between π/2 and 3π/2. A whole cylinder
 * also shows a dark half-disc over the wall and through the tops of the pilasters. */
function vault(radius: number, rise: number, width: number) {
  return new THREE.CylinderGeometry(radius, radius, width, 16, 1, false, Math.PI / 2, Math.PI)
    .rotateX(Math.PI / 2).scale(1, rise / radius, 1);
}

/**
 * Procedural CanvasTexture atlas (1024×1024, 4×8 grid of crisp airfield signs):
 * - Rows 0–3 (16 cells): Runway Distance Remaining signs `14` down to `1` + `04R` + `22L`
 * - Row 4: Mandatory hold-short (`04R-22L`), Taxiway (`A`, `B`, `C`)
 * - Row 5: Hangar numbers (`1200`, `1400`, `1600`, `1800`)
 * - Row 6: Hangar numbers (`1820`, `1870`)
 * - Row 7: `ARFF STATION 1`, `CAUTION JET BLAST`, `CONTROL`
 */
const ATLAS_COLS = 4, ATLAS_ROWS = 8;
type SignCell = [number, number];

function buildSignAtlas(): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const W = 1024, H = 1024;
  const cw = W / ATLAS_COLS, ch = H / ATLAS_ROWS;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const ec = document.createElement('canvas');
  ec.width = W;
  ec.height = H;
  const eg = ec.getContext('2d')!;
  g.fillStyle = '#181b20';
  g.fillRect(0, 0, W, H);
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, W, H);

  const cell = (col: number, row: number, bg: string, fg: string, text: string, opts: { font?: string; border?: string; glow?: number; sub?: string } = {}) => {
    const x = col * cw, y = row * ch;
    g.fillStyle = bg;
    g.fillRect(x + 2, y + 2, cw - 4, ch - 4);
    if (opts.border) {
      g.strokeStyle = opts.border;
      g.lineWidth = 6;
      g.strokeRect(x + 7, y + 7, cw - 14, ch - 14);
    }
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = opts.font ?? '700 72px "Saira", sans-serif';
    if (opts.sub) {
      g.fillText(text, x + cw / 2, y + ch * 0.40, cw - 20);
      g.font = '700 22px "Saira", sans-serif';
      g.fillText(opts.sub, x + cw / 2, y + ch * 0.76, cw - 20);
    } else {
      g.fillText(text, x + cw / 2, y + ch / 2 + 2, cw - 20);
    }
    const glow = opts.glow ?? 0;
    if (glow > 0) {
      eg.save();
      eg.globalAlpha = glow;
      eg.drawImage(c, x, y, cw, ch, x, y, cw, ch);
      eg.restore();
    }
  };

  // Rows 0..3: Distance remaining 14..1 + 04R + 22L (backlit white on black)
  for (let i = 0; i < 14; i++) {
    const num = String(14 - i);
    cell(i % 4, Math.floor(i / 4), '#111316', '#f4f6f8', num, { font: '800 84px "Saira", sans-serif', border: '#2e3238', glow: 0.9 });
  }

  // Row 4: Mandatory hold-short & taxiway guidance signs (FAA backlit)
  cell(0, 4, '#b81d18', '#ffffff', '04R-22L', { font: '800 54px "Saira", sans-serif', border: '#ffffff', glow: 0.92 });
  cell(1, 4, '#141619', '#f2b818', 'A', { font: '800 84px "Saira", sans-serif', border: '#f2b818', glow: 0.88 });
  // a direction sign: each destination with its own arrow, and on the side its arrow points to
  cell(2, 4, '#e5a910', '#121417', '← A    04R →', { font: '800 40px "Saira", sans-serif', border: '#121417', glow: 0.88 });
  cell(3, 4, '#e5a910', '#121417', 'RAMP ↑', { font: '800 48px "Saira", sans-serif', border: '#121417', glow: 0.85 });

  // Rows 5..6: Hangar boards
  const hangars = ['1200', '1400', '1600', '1800', '1820', '1870'];
  hangars.forEach((n, idx) => {
    cell(idx % 4, 5 + Math.floor(idx / 4), '#223147', '#f0f3f7', n, { font: '800 68px "Saira", sans-serif', border: '#d9a42a', glow: 0.25 });
  });
  cell(1, 7, '#8f1b16', '#ffffff', 'FIRE · ARFF', { font: '800 40px "Saira", sans-serif', border: '#f2c12e', glow: 0.45, sub: 'STATION 1' });

  const mk = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
    return t;
  };
  return { map: mk(c, true), emissive: mk(ec, true) };
}

/** A single UV-mapped quad facing +X (or -X when flipX = true) in local building coordinates, mapped to one atlas cell. */
function signQuad(w: number, h: number, [col, row]: SignCell, facing: '+x' | '-x' | '+z' | '-z'): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const u0 = col / ATLAS_COLS, u1 = (col + 1) / ATLAS_COLS;
  const v1 = 1 - row / ATLAS_ROWS, v0 = 1 - (row + 1) / ATLAS_ROWS;
  const uv = g.getAttribute('uv');
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  if (facing === '+x') g.rotateY(Math.PI / 2);
  else if (facing === '-x') g.rotateY(-Math.PI / 2);
  else if (facing === '-z') g.rotateY(Math.PI);
  return g.index ? g.toNonIndexed() : g;
}

export function buildAirbaseStructures(env: StructureEnv): StructureResult {
  const { track, quality, place, ground, heading, lane, iRunway, strips, fin, finDir, lamps, lights, roofLamps, mastLamps, casters } = env;
  const group = new THREE.Group();
  group.name = 'airbase-structures';
  const fld = EDWARDS_FIELD, route = EDWARDS_ROUTE, f = edwardsFrame();
  const HALF = fld.runway.width / 2;
  const L = fld.runway.length;
  const shadows = quality.shadows;
  const detail = quality.surfaceDetail ?? 0;
  const r = rng(412);

  // Geometry buckets (merged into 6 total draw calls for all static structures & props!)
  const solid: THREE.BufferGeometry[] = [];
  const metal: THREE.BufferGeometry[] = [];
  const lit: THREE.BufferGeometry[] = [];
  const litCool: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];

  const at = (a: number, b: number, up: number) => place(a, b, up);

  /** Place geometry specified in airfield-building frame (+X = away from runway / +b, +Y = up, +Z = along runway / +a). */
  const put = (
    list: THREE.BufferGeometry[],
    geo: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    a: number,
    b: number,
    up = 0,
    yaw = 0,
  ) => {
    const p = place(a, b, up);
    const g = colored(geo, color);
    if (yaw) g.rotateY(yaw);
    g.rotateY(heading).translate(p.x, p.y, p.z);
    list.push(g);
  };

  /** Place geometry at arbitrary world (x, z) with explicit world heading `h`. */
  const putWorld = (
    list: THREE.BufferGeometry[],
    geo: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    x: number,
    z: number,
    up = 0,
    h = 0,
  ) => {
    const y = ground(x, z) + up;
    const g = colored(geo, color);
    if (h) g.rotateY(h);
    g.translate(x, y, z);
    list.push(g);
  };

  /** Place a UV-mapped sign quad in airfield coordinates. */
  const putSign = (w: number, h: number, cell: SignCell, facing: '+x' | '-x' | '+z' | '-z', a: number, b: number, up: number, yaw = 0) => {
    const p = place(a, b, up);
    const g = signQuad(w, h, cell, facing);
    if (yaw) g.rotateY(yaw);
    g.rotateY(heading).translate(p.x, p.y, p.z);
    signs.push(g);
  };

  const putSignWorld = (w: number, h: number, cell: SignCell, facing: '+x' | '-x' | '+z' | '-z', x: number, z: number, up: number, hdg: number) => {
    const y = ground(x, z) + up;
    const g = signQuad(w, h, cell, facing);
    if (hdg) g.rotateY(hdg);
    g.translate(x, y, z);
    signs.push(g);
  };

  /** Helper: build a tapered 4-leg steel lattice floodlight tower with luminaire head bank. */
  const addLatticeMast = (a: number, b: number, h: number, lampColor: THREE.Color, s: number, addLamp = true) => {
    // Concrete pedestal base
    put(solid, post(1.5, 1.2), '#8c8a84', a, b);
    // 4 steel corner legs + cross tiers
    const legGeo = new THREE.BoxGeometry(0.14, h, 0.14);
    for (const dx of [-0.42, 0.42]) {
      for (const dz of [-0.42, 0.42]) {
        put(metal, legGeo.clone().translate(dx, h / 2 + 1.0, dz), '#7c828a', a, b, 0);
      }
    }
    for (let y = 3.2; y < h; y += 3.0) {
      put(metal, new THREE.BoxGeometry(0.95, 0.1, 0.95), '#686e75', a, b, y);
    }
    // Maintenance platform + twin floodlight crossbar
    put(metal, new THREE.BoxGeometry(2.0, 0.18, 2.0), '#545a62', a, b, h + 1.0);
    put(metal, new THREE.BoxGeometry(0.32, 0.3, 0.52), '#686e75', a, b, h + 1.21);
    put(metal, new THREE.BoxGeometry(0.45, 0.25, 3.6), '#858c94', a, b, h + 1.45);
    // 4 angled floodlight heads
    for (const dz of [-1.25, -0.42, 0.42, 1.25]) {
      put(metal, new THREE.BoxGeometry(0.55, 0.45, 0.62).translate(0, h + 1.55, dz), '#3c4047', a, b, 0);
      put(lit, new THREE.BoxGeometry(0.18, 0.34, 0.50).translate(-0.28, h + 1.48, dz), '#fff7df', a, b, 0);
    }
    if (addLamp) lamps.push({ position: place(a, b, h + 1.1), color: lampColor.clone(), s });
  };

  // ============================================================================================
  // 1. FLIGHT-LINE HANGARS (6 architectural flight-test hangars: 1200, 1400, 1600, 1800, 1820, 1870)
  // ============================================================================================
  // Both rows of hangars have a barrel roof, a glazed strip under the eaves and vents in the gables.
  // All the parts go into the same two batches as the shell. The side windows reflect the sky, unlit.
  const hangarEnds = (a: number, b: number, w: number, d: number, h: number, rise: number, paint: THREE.Color) => {
    put(metal, vault(d / 2 + 0.5, rise, w + 1.4), '#666b72', a, b, h);
    for (const s of [-1, 1]) {
      const end = a + s * (w / 2);
      const yaw = s < 0 ? Math.PI : 0;
      const gable = new THREE.CircleGeometry(1, 16, 0, Math.PI).scale(d / 2, rise - 0.62, 1);
      put(solid, gable, paint.clone().multiplyScalar(0.84), end + s * 0.78, b, h, yaw);
      put(metal, new THREE.BoxGeometry(d + 0.95, 0.64, 1.16), '#444f5b', end + s * 0.38, b, h - 0.1);
      put(solid, siding(d, h - 2, detail), paint, end + s * 0.09, b, h / 2 + 0.7, yaw);
      put(solid, new THREE.BoxGeometry(d + 0.24, 2.1, 0.52), '#898377', end, b, 0.72);
      // Five structural bays across the end wall. Leave the first one clear below for a service door.
      const bay = (d - 2) / 5;
      for (let j = 0; j <= 5; j++) {
        const x = b + (j - 2.5) * bay;
        put(solid, new THREE.BoxGeometry(0.68, h, 0.88), '#a29e94', end + s * 0.28, x, h / 2);
        if (j === 5) break;
        const centre = x + bay / 2;
        put(metal, new THREE.PlaneGeometry(bay - 1, 2.7), '#3c4f5e', end + s * 0.26, centre, h - 3.3, yaw);
        if (detail) {
          put(solid, new THREE.PlaneGeometry(0.24, 2.7), '#aaa9a3', end + s * 0.36, centre, h - 3.3, yaw);
          put(metal, new THREE.PlaneGeometry(bay - 0.6, 0.25), '#73797d', end + s * 0.38, centre, h - 4.7, yaw);
        }
      }
      const door = b - bay * 2;
      put(metal, new THREE.PlaneGeometry(5, 4.6), '#515964', end + s * 0.37, door, 2.3, yaw);
      put(metal, new THREE.BoxGeometry(5.7, 0.42, 1.1), '#363d46', end + s * 0.56, door, 4.75);
      for (const dx of [-5.4, 5.4]) {
        put(metal, new THREE.PlaneGeometry(7.5, 2.6), '#404956', end + s * 0.94, b + dx, h + 3, yaw);
        if (detail) for (const y of [2.5, 3.5])
          put(solid, new THREE.PlaneGeometry(7.5, 0.2), '#9a9993', end + s * 1.04, b + dx, h + y, yaw);
      }
    }
  };

  const HW = 96, HD = 62, HH = 19;
  const hangarB = fld.apron.b1 + 8 + HD / 2;
  const hangarCells: SignCell[] = [[0, 5], [1, 5], [2, 5], [3, 5], [0, 6], [1, 6]];

  for (let k = 0; k < 6; k++) {
    const a = fld.apron.a0 + 82 + k * 125;
    const tone = 0.48 + r() * 0.06;
    const wallCol = new THREE.Color(tone * 1.07, tone * 1.01, tone * 0.91);
    const trimCol = '#2a3b52';
    const open = k === 1 || k === 4;
    const front = hangarB - HD / 2;

    // Main hangar bay walls (side walls + rear wall; front recessed when open!)
    if (open) {
      // Recessed glowing interior hangar hall with visible ceiling girders & floor safety stripes
      put(solid, new THREE.BoxGeometry(HD - 10, HH, HW), wallCol, a, hangarB + 5, HH / 2);
      // Left & right front return piers
      for (const s of [-1, 1]) {
        put(solid, new THREE.BoxGeometry(10.5, HH, 8), wallCol, a + s * (HW / 2 - 4), hangarB - HD / 2 + 5.2, HH / 2);
      }
      // Header fascia beam above the giant open bay
      put(solid, new THREE.BoxGeometry(11, 3.8, HW), wallCol, a, hangarB - HD / 2 + 5.2, HH - 1.9);
      // Shadowed interior, with daylight through the transom and a lit gantry above the workstands.
      put(solid, new THREE.BoxGeometry(0.6, HH - 4.2, HW - 17), '#55565a', a, front + 9.8, (HH - 4.2) / 2);
      put(lit, new THREE.PlaneGeometry(HW - 19, 1.65), '#ffdfad', a, front + 9.4, 12.6, -Math.PI / 2);
      for (let tz = -34; tz <= 34; tz += 17) {
        put(metal, new THREE.BoxGeometry(0.7, 15, 0.55), '#393d44', a + tz, front + 9.1, 7.5);
        put(lit, new THREE.BoxGeometry(8.5, 0.35, 1.4), '#fff3d6', a + tz, hangarB - HD / 2 + 5.2, HH - 3.95);
        put(metal, new THREE.BoxGeometry(9.2, 0.7, 0.45), '#383d44', a + tz, hangarB - HD / 2 + 5.2, HH - 3.5);
      }
      // Interior yellow maintenance workstands & fuselage tail-dock silhouette inside the open bay
      for (const mz of [-22, 22]) {
        put(metal, new THREE.BoxGeometry(4.5, 6.2, 7.5), '#d9a416', a + mz, hangarB - HD / 2 + 6.5, 3.1);
        put(metal, new THREE.BoxGeometry(5.2, 0.4, 8.2), '#3d424b', a + mz, hangarB - HD / 2 + 6.5, 6.3);
      }
      put(solid, new THREE.BoxGeometry(8.5, 4.4, 18.0), '#565d68', a, hangarB - HD / 2 + 6.5, 2.6);
      put(metal, new THREE.BoxGeometry(2.0, 5.5, 0.35), '#424852', a + 6, hangarB - HD / 2 + 6.5, 6.2);
      // Stacked sliding door leaves tucked into left/right pockets
      for (const s of [-1, 1]) {
        put(metal, new THREE.BoxGeometry(2.2, HH - 4.0, 9.5), '#464b54', a + s * (HW / 2 - 4.5), hangarB - HD / 2 - 0.5, (HH - 4.0) / 2);
      }
    } else {
      // Closed hangar shell + recessed multi-leaf corrugated blast doors with vertical seams & transom windows
      put(solid, new THREE.BoxGeometry(HD, HH, HW), wallCol, a, hangarB, HH / 2);
      put(metal, new THREE.BoxGeometry(0.9, HH - 4.2, HW * 0.84), '#3d424b', a, hangarB - HD / 2 - 0.35, (HH - 4.2) / 2);
      // Steel sliding leaves with dark kick plates and mullions continuing across the glazing.
      for (let j = 0; j < 8; j++) {
        put(metal, siding(9.8, 11.3, detail), j % 3 === 1 ? '#757f89' : '#6d7885', a + (j - 3.5) * 10, front - 0.9, 6.55, -Math.PI / 2);
        if (j) put(metal, new THREE.BoxGeometry(0.64, HH - 4.2, 0.35), '#333941', a + (j - 4) * 10, front - 0.93, (HH - 4.2) / 2);
      }
      // Upper clerestory translucent glass strip across doors (glows warmly at night!)
      put(lit, new THREE.BoxGeometry(0.35, 1.7, HW * 0.80), '#ffe4b2', a, hangarB - HD / 2 - 0.85, HH - 5.4);
      // Personnel doors beside the aircraft opening. The stacked leaves of an open bay hide these.
      for (const s of [-1, 1]) {
        const pier = a + s * 44;
        put(metal, new THREE.PlaneGeometry(1.65, 2.5), '#414957', pier, front - 0.23, 1.25, -Math.PI / 2);
        put(metal, new THREE.BoxGeometry(1.35, 0.26, 2.55), '#596473', pier, front - 0.65, 2.87);
      }
    }

    // Steel overhead sliding-door rail girder + dark blue Edwards military trim stripe across front fascia
    put(metal, new THREE.BoxGeometry(1.4, 0.85, HW + 1.5), '#2f343c', a, hangarB - HD / 2 - 0.6, HH - 3.9);
    put(solid, new THREE.BoxGeometry(0.6, 1.35, HW + 0.6), trimCol, a, hangarB - HD / 2 - 0.3, HH - 1.2);
    // 2-story crew operations & engineering side annex attached to the hangar flank
    const annexSide = k % 2 === 0 ? -1 : 1;
    put(solid, new THREE.BoxGeometry(44, 7.2, 11), '#8f897d', a + annexSide * (HW / 2 + 5.5), hangarB + 4, 3.6);
    put(solid, new THREE.BoxGeometry(44.6, 0.7, 11.6), trimCol, a + annexSide * (HW / 2 + 5.5), hangarB + 4, 7.3);
    put(lit, new THREE.BoxGeometry(0.4, 1.5, 7.8), '#ffdfa8', a + annexSide * (HW / 2 + 5.5), hangarB - 18.1, 4.9);
    for (const y of [2.1, 5.3]) for (const x of [-11, -1, 9, 19]) {
      put(metal, new THREE.PlaneGeometry(8, 1.55), '#344755', a + annexSide * (HW / 2 + 11.1), hangarB + x, y, annexSide < 0 ? Math.PI : 0);
    }

    // Barrel-vaulted hangar roof with proud arched external steel ribs & central ventilation monitor
    hangarEnds(a, hangarB, HW, HD, HH, 8.2, wallCol);
    for (let rz = -42; rz <= 42; rz += 14) {
      put(metal, vault(HD / 2 + 0.84, 8.51, 0.58), '#424852', a + rz, hangarB, HH);
    }
    // Rooftop skylight/ventilation monitor & HVAC boxes
    put(metal, new THREE.BoxGeometry(5.5, 1.8, HW * 0.65), '#6a7079', a, hangarB, HH + 8.6);
    for (const hz of [-24, 24]) {
      put(metal, new THREE.BoxGeometry(4.2, 2.2, 3.8), '#8a8f96', a + hz, hangarB + 16, HH + 7.2);
    }

    // Hangar number fascia sign (`1200` .. `1870`) on a steel backing board
    put(metal, new THREE.BoxGeometry(0.45, 5.4, 12.0), '#1d2634', a, hangarB - HD / 2 - 0.65, HH + 2.6);
    putSign(11.5, 5.0, hangarCells[k], '-x', a, hangarB - HD / 2 - 0.92, HH + 2.6);
    casters.push({ x: place(a, hangarB).x, z: place(a, hangarB).z, r: HW / 2, top: place(a, hangarB).y + HH + 9 });
    for (const s of [-1, 1]) roofLamps.push(at(a + (s * HW) / 2, hangarB - HD / 2, HH + 2.2));
  }

  // ============================================================================================
  // 2. MONUMENTAL EDWARDS AIR TRAFFIC CONTROL TOWER (412th OSS)
  // ============================================================================================
  const towerA = fld.apron.a0 + 395, towerB = fld.apron.b1 + 112, TOWER = 44;
  // Multi-tier Base Operations building at tower foot
  put(solid, new THREE.BoxGeometry(30, 10, 46), '#8b867b', towerA, towerB + 14, 5.0);
  put(solid, new THREE.BoxGeometry(31, 1.1, 47), '#24364e', towerA, towerB + 14, 10.2);
  put(lit, new THREE.BoxGeometry(0.4, 2.2, 36), '#ffe0aa', towerA, towerB - 1.2, 6.4);
  put(lit, new THREE.BoxGeometry(0.4, 2.2, 36), '#ffe0aa', towerA, towerB - 1.2, 2.6);
  // Ribbed tapered tower shaft + external stairwell core + red/white aviation check bands
  put(solid, new THREE.BoxGeometry(10.5, 16, 10.5), '#9b968a', towerA, towerB, 8);
  put(solid, new THREE.BoxGeometry(8.6, TOWER - 16, 8.6), '#a8a397', towerA, towerB, 16 + (TOWER - 16) / 2);
  for (const s of [-1, 1]) {
    put(solid, new THREE.BoxGeometry(1.1, TOWER - 2, 1.6), '#76726a', towerA + s * 4.5, towerB, (TOWER - 2) / 2);
    put(solid, new THREE.BoxGeometry(1.6, TOWER - 2, 1.1), '#76726a', towerA, towerB + s * 4.5, (TOWER - 2) / 2);
  }
  // External glazed stairwell elevator shaft on the back/side
  put(glass, new THREE.BoxGeometry(2.8, TOWER - 4, 3.2), '#8ad4c0', towerA + 5.2, towerB + 1.5, (TOWER - 4) / 2);
  // Sub-cab equipment gallery & cantilevered observation catwalk with steel handrail ring
  put(solid, new THREE.CylinderGeometry(8.8, 6.8, 3.8, 8), '#6b7078', towerA, towerB, TOWER - 1.5);
  put(metal, new THREE.CylinderGeometry(10.2, 10.0, 0.55, 8), '#464b54', towerA, towerB, TOWER + 0.5);
  put(metal, new THREE.CylinderGeometry(10.1, 10.1, 1.15, 8, 1, true), '#c8ccd2', towerA, towerB, TOWER + 1.25);
  // Outward-slanted panoramic green-tinted ATC cab glass + 8 dark structural corner mullions
  put(glass, new THREE.CylinderGeometry(9.4, 7.6, 5.8, 8), '#9ef0d6', towerA, towerB, TOWER + 3.8);
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 + Math.PI / 8;
    const mx = Math.cos(ang) * 8.4, mz = Math.sin(ang) * 8.4;
    put(metal, new THREE.BoxGeometry(0.32, 6.0, 0.32).translate(mx, TOWER + 3.8, mz), '#1e2228', towerA, towerB, 0);
  }
  // Deep overhanging slanted brow roof + rooftop communications deck
  put(metal, new THREE.CylinderGeometry(10.8, 10.2, 1.1, 8), '#343840', towerA, towerB, TOWER + 7.2);
  put(solid, new THREE.CylinderGeometry(5.6, 6.2, 1.8, 8), '#8a8e94', towerA, towerB, TOWER + 8.6);
  // White geodesic weather radome on tower roof + tall antenna mast
  put(solid, new THREE.SphereGeometry(2.1, 14, 10), '#ebedf0', towerA - 2.6, towerB + 2.2, TOWER + 10.2);
  put(metal, new THREE.CylinderGeometry(0.14, 0.24, 9.5, 8), '#c5cad0', towerA + 2.8, towerB, TOWER + 14.0);
  put(metal, new THREE.BoxGeometry(3.2, 0.14, 0.14), '#c5cad0', towerA + 2.8, towerB, TOWER + 16.5);
  casters.push({ x: place(towerA, towerB).x, z: place(towerA, towerB).z, r: 9, top: place(towerA, towerB).y + TOWER + 10 });
  mastLamps.push(at(towerA + 2.8, towerB, TOWER + 18.8));
  // Military airport beacon: double white flash + green flash
  lights.push({ ...place(towerA, towerB, TOWER + 9.2), color: WHITE, size: 10, anim: 5.0 });
  lights.push({ ...place(towerA, towerB, TOWER + 9.2), color: WHITE, size: 10, anim: 5.07 });
  lights.push({ ...place(towerA, towerB, TOWER + 9.2), color: GREEN, size: 10, anim: 5.5 });

  // ============================================================================================
  // 3. FLIGHT-LINE SUNSHADES, JET BLAST DEFLECTORS & GROUND SUPPORT EQUIPMENT (GSE)
  // ============================================================================================
  // Axle positions along the vehicle's local X. Seat each tyre on its own patch of sloping
  // apron. The indexed wheel is shared until put() expands it into the wall batch.
  const wheels = (a: number, b: number, yaw: number, halfTrack: number, radius: number, ...axles: number[]) => {
    const tyre = new THREE.CylinderGeometry(radius, radius, 0.72 * radius, 8).rotateX(Math.PI / 2);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const x of axles) for (const z of [-halfTrack, halfTrack]) {
      put(solid, tyre, '#232629', a + z * c - x * s, b + x * c + z * s, radius - 0.008, yaw);
    }
  };

  // Parked jets stand at a = apron.a0 + 33 + k * 66 (k = 0..9 except 4), b = lane + 78.
  // Open-bay steel fighter sunshades over 3 of the spots + GSE beside the jets
  for (let k = 0; k < 10; k++) {
    if (k === 4) continue;
    const ja = fld.apron.a0 + 33 + k * 66;
    const jb = lane + 78;
    // Fighter Sunshade Canopy over spots 0, 1, 2 (iconic Mojave desert flight-line fighter shelters!)
    if (k <= 2) {
      const sw = 24, sd = 26, sh = 8.4;
      put(metal, new THREE.BoxGeometry(sd, 0.55, sw), '#c6c9ce', ja, jb + 1, sh);
      put(solid, new THREE.BoxGeometry(sd + 0.4, 0.75, sw + 0.4), '#2d4059', ja, jb + 1, sh + 0.35);
      for (const sx of [-10, 10]) {
        for (const sz of [-10.5, 10.5]) {
          put(metal, new THREE.BoxGeometry(0.45, sh, 0.45), '#6f757e', ja + sz, jb + 1 + sx, sh / 2);
          put(solid, new THREE.BoxGeometry(0.85, 1.0, 0.85), '#d99a14', ja + sz, jb + 1 + sx, 0.5);
        }
      }
      put(lit, new THREE.BoxGeometry(14, 0.18, 1.2), '#fff2d2', ja, jb + 1, sh - 0.32);
    }

    // Ground Support Equipment (GSE) parked neatly beside each jet (always b >= lane + 63, clear of racing lane!)
    // Yellow aircraft tow tug
    if (k % 2 === 0) {
      const ta = ja - 14.5, tb = jb - 6.5;
      put(solid, new THREE.BoxGeometry(3.8, 1.25, 1.9), '#e2a814', ta, tb, 0.75, 0.22);
      put(solid, new THREE.BoxGeometry(1.5, 0.85, 1.65), '#252930', ta - 0.3, tb + 0.2, 1.65, 0.22);
      put(metal, new THREE.BoxGeometry(3.4, 0.12, 0.12).translate(-3.5, 0, 0), '#c8ccd0', ta, tb, 0.45, 0.22);
      wheels(ta, tb, 0.22, 0.9, 0.37, -1.22, 1.22);
    }
    // Mobile GPU / Power Cart (orange & white)
    const ga = ja + 13.5, gb = jb - 4.0;
    put(solid, new THREE.BoxGeometry(2.6, 1.35, 1.45), '#df6c18', ga, gb, 0.85, -0.35);
    put(solid, new THREE.BoxGeometry(2.2, 0.32, 1.35), '#e8eaee', ga, gb, 1.62, -0.35);
    wheels(ga, gb, -0.35, 0.69, 0.24, -0.88, 0.88);
    // Boarding ladder stand beside cockpit
    put(metal, new THREE.BoxGeometry(1.1, 2.3, 2.4), '#d99a14', ja + 9.2, jb - 3.2, 1.15);
    // Red fire extinguisher
    put(solid, new THREE.CylinderGeometry(0.32, 0.32, 1.35, 8), '#c8241d', ja - 11.5, jb + 5.0, 0.67);
  }

  // Two white/yellow JP-8 Aviation Fuel Tanker Trucks + Red/White Checkered Follow-Me SUV + Apron Edge Perimeter Bollards
  for (const [fa, fb, fyaw] of [[fld.apron.a0 + 305, lane + 76, 0.15], [fld.apron.a0 + 675, lane + 84, -0.3]] as const) {
    // The tanker runs along the chassis' Z. Turn the cab, tank and axles about the same centre.
    const b = fb + 1.2;
    put(solid, new THREE.BoxGeometry(2.6, 2.7, 3.2).translate(0, 0, -5.7), '#e6e8ec', fa, b, 1.55, fyaw);
    put(glass, new THREE.BoxGeometry(2.4, 1.1, 0.2).translate(0, 0, -7.25), '#2b3c46', fa, b, 2.1, fyaw);
    put(metal, new THREE.CylinderGeometry(1.35, 1.35, 9.2, 14).rotateX(Math.PI / 2).translate(0, 0, 0.6), '#e5e7eb', fa, b, 2.1, fyaw);
    put(solid, new THREE.CylinderGeometry(1.38, 1.38, 1.2, 14).rotateX(Math.PI / 2).translate(0, 0, 0.6), '#d62822', fa, b, 2.1, fyaw);
    put(solid, new THREE.BoxGeometry(2.6, 0.9, 10.5), '#2d3138', fa, b, 0.65, fyaw);
    wheels(fa, b, fyaw - Math.PI / 2, 1.23, 0.53, -5.65, 2.45, 3.9);
  }
  // USAF Flagpole plaza & Checkered Follow-Me Truck beside the Base Operations / Control Tower entry
  const fpA = fld.apron.a0 + 395, fpB = fld.apron.b1 + 1;
  put(metal, new THREE.CylinderGeometry(0.12, 0.22, 22 + EMBED, 8), '#dcdfe4', fpA, fpB, (22 - EMBED) / 2);
  put(solid, new THREE.BoxGeometry(0.12, 2.6, 4.4), '#1c3f8a', fpA + 2.2, fpB, 20.3);
  put(solid, new THREE.BoxGeometry(0.14, 0.45, 4.4), '#c8241d', fpA + 2.2, fpB, 19.3);
  put(solid, new THREE.BoxGeometry(0.14, 0.45, 4.4), '#eef0f4', fpA + 2.2, fpB, 19.8);
  put(solid, new THREE.BoxGeometry(5.2, 1.9, 2.3), '#e6a814', fld.apron.a0 + 365, lane + 62, 1.15, 0.4);
  put(glass, new THREE.BoxGeometry(2.6, 0.85, 2.1), '#1f2e38', fld.apron.a0 + 365, lane + 62, 2.25, 0.4);
  wheels(fld.apron.a0 + 365, lane + 62, 0.4, 1.09, 0.42, -1.68, 1.68);

  // ============================================================================================
  // 4. SUPPORT CAMPUS, FUEL FARM, ARFF FIRE STATION & SOLAR POWER ARRAY
  // ============================================================================================
  // Detailed engineering offices & workshops behind the hangars (tiered roofs, AC units, window ribbons)
  for (let k = 0; k < 10; k++) {
    const w = 32 + r() * 38, d = 18 + r() * 18, h = 6.5 + r() * 7;
    const a = fld.apron.a0 - 40 + k * 92 + r() * 20, b = fld.apron.b1 + 165 + r() * 90;
    if (Math.abs(a - towerA) < 55) continue;
    const tone = 0.42 + r() * 0.12;
    put(solid, new THREE.BoxGeometry(d, h, w), new THREE.Color(tone * 1.08, tone * 1.02, tone * 0.92), a, b, h / 2);
    put(solid, new THREE.BoxGeometry(d + 0.6, 0.7, w + 0.6), '#2a384c', a, b, h + 0.2);
    put(metal, new THREE.BoxGeometry(4.5, 2.0, 6.0), '#7c828a', a, b, h + 1.2);
    put(lit, new THREE.BoxGeometry(0.35, 1.5, w * 0.78), '#ffe2b0', a, b - d / 2 - 0.15, h * 0.62);
    if (h > 9) put(lit, new THREE.BoxGeometry(0.35, 1.5, w * 0.78), '#ffe2b0', a, b - d / 2 - 0.15, h * 0.28);
  }

  // ARFF Crash / Fire Rescue Station (beside the parallel taxiway, safely 82 m clear of taxiway!)
  const arffA = 1320, arffB = fld.taxiway + 95;
  put(solid, new THREE.BoxGeometry(28, 8.8, 44), '#a89f92', arffA, arffB, 4.4);
  put(solid, new THREE.BoxGeometry(28.8, 1.4, 44.8), '#a6221c', arffA, arffB, 8.9);
  putSign(14, 3.2, [1, 7], '-x', arffA, arffB - 14.3, 7.6);
  // 4 red apparatus bay doors facing the airfield + illuminated interior strips
  for (let i = 0; i < 4; i++) {
    const ba = arffA - 15 + i * 10;
    put(metal, new THREE.BoxGeometry(0.5, 5.4, 6.8), '#9b1c17', ba, arffB - 14.1, 2.7);
    put(lit, new THREE.BoxGeometry(0.3, 0.9, 5.8), '#ffe6b5', ba, arffB - 14.35, 4.6);
  }
  // Hose drying & watch tower on fire station + red roof beacon
  put(solid, new THREE.BoxGeometry(6.5, 17, 6.5), '#9c9387', arffA + 18, arffB + 4, 8.5);
  put(glass, new THREE.BoxGeometry(6.8, 2.8, 6.8), '#9be6d2', arffA + 18, arffB + 4, 15.2);
  roofLamps.push(at(arffA + 18, arffB + 4, 17.6));
  // Two bright lime-yellow ARFF Oshkosh-style Crash Rescue Trucks parked ready on the fire apron!
  for (const offset of [-10, 8]) {
    put(solid, new THREE.BoxGeometry(9.8, 3.1, 3.2), '#c4df22', arffA + offset, arffB - 24, 1.9);
    put(glass, new THREE.BoxGeometry(1.6, 1.3, 2.8), '#1c2832', arffA + offset, arffB - 28.4, 2.5);
    put(solid, new THREE.BoxGeometry(9.2, 0.85, 3.0), '#24272d', arffA + offset, arffB - 24, 0.55);
    wheels(arffA + offset, arffB - 24, 0, 1.49, 0.58, -3.18, 1.7, 3.22);
  }
  casters.push({ x: place(arffA, arffB).x, z: place(arffA, arffB).z, r: 24, top: place(arffA, arffB).y + 17 });

  // JP-8 Aviation Fuel Farm (4 white bulk storage tanks + containment berm wall + manifold piping, west of taxiway)
  const fuelA = 780, fuelB = fld.taxiway + 125;
  put(solid, new THREE.BoxGeometry(68, 2.4, 92), '#78736a', fuelA, fuelB, 1.2);
  put(solid, new THREE.BoxGeometry(64, 2.2, 88), '#58544d', fuelA, fuelB, 1.4);
  for (const da of [-22, 22]) {
    for (const db of [-15, 15]) {
      put(metal, new THREE.CylinderGeometry(11.5, 11.5, 11.5, 20), '#e3e5e8', fuelA + da, fuelB + db, 7.0);
      put(metal, new THREE.CylinderGeometry(11.7, 11.7, 1.2, 20), '#c98e16', fuelA + da, fuelB + db, 10.6);
      put(metal, new THREE.ConeGeometry(11.6, 2.4, 20), '#cfd4da', fuelA + da, fuelB + db, 13.9);
    }
  }
  // Overhead steel transfer pipe rack & pump shed
  put(metal, new THREE.BoxGeometry(36, 0.6, 0.8), '#9aa0a8', fuelA, fuelB, 5.2);
  for (const db of [-15, 0, 15]) put(metal, new THREE.BoxGeometry(0.36, 2.6, 0.44), '#737b80', fuelA, fuelB + db, 3.7);
  put(solid, new THREE.BoxGeometry(9, 4.2, 12), '#8d887e', fuelA, fuelB - 38, 2.1);
  casters.push({ x: place(fuelA, fuelB).x, z: place(fuelA, fuelB).z, r: 36, top: place(fuelA, fuelB).y + 15 });

  // ============================================================================================
  // 5. RUNWAY 04R/22L PRECISION LANDMARKS (Distance Signs 14..1, PAPI, BAK-12, RSU, ALS, ILS)
  // ============================================================================================
  // 5a. Runway distance remaining signs every 1,000 ft (304.8 m) on both sides, 18 m from the pavement's edge (FAA AC
  // 150/5340-18: 50–75 ft), on frangible legs. The face towards 04R's traffic counts down 14…1, the back counts for 22L.
  const distanceLeg = post(0.14, 0.5);
  for (let i = 0; i < 14; i++) {
    const a = (i + 1) * 304.8;
    if (a > L - 250) continue;
    const front: SignCell = [i % 4, Math.floor(i / 4)];
    const back: SignCell = [(13 - i) % 4, Math.floor((13 - i) / 4)];
    for (const s of [-1, 1]) {
      const b = s * (HALF + 18);
      put(metal, new THREE.BoxGeometry(2.2, 1.8, 0.36), '#15181d', a, b, 1.35);
      put(metal, distanceLeg, '#8b9098', a, b - 0.8);
      put(metal, distanceLeg, '#8b9098', a, b + 0.8);
      putSign(2.0, 1.64, front, '-z', a - 0.2, b, 1.35);
      putSign(2.0, 1.64, back, '+z', a + 0.2, b, 1.35);
    }
  }

  // 5a-2. Iconic USAF Runway Supervisory Unit (RSU) + EOR Armament Check Pad & Standby Crash Truck at Runway 04R Hold-Short!
  // Positioned safely at a = 35..110, b = +112..145 (clear of both taxiway and Runway 04R, right in view at 03_taxiway_hold!)
  const rsuA = 55, rsuB = 112;
  // RSU elevated red/white checkered glass observation shack on steel legs + weather mast + standby crew SUV
  put(solid, new THREE.BoxGeometry(8.0, 0.4, 14.0), '#7a7770', rsuA, rsuB, 0.2);
  put(metal, new THREE.BoxGeometry(0.28, 4.2, 0.28), '#7a8088', rsuA - 2.2, rsuB - 2.0, 2.1);
  put(metal, new THREE.BoxGeometry(0.28, 4.2, 0.28), '#7a8088', rsuA + 2.2, rsuB - 2.0, 2.1);
  put(metal, new THREE.BoxGeometry(0.28, 4.2, 0.28), '#7a8088', rsuA - 2.2, rsuB + 2.0, 2.1);
  put(metal, new THREE.BoxGeometry(0.28, 4.2, 0.28), '#7a8088', rsuA + 2.2, rsuB + 2.0, 2.1);
  put(solid, new THREE.BoxGeometry(5.2, 3.2, 5.8), '#d63226', rsuA, rsuB, 5.8);
  put(solid, new THREE.BoxGeometry(5.3, 1.1, 5.9), '#f0f2f5', rsuA, rsuB, 4.8);
  put(glass, new THREE.BoxGeometry(5.45, 1.55, 6.05), '#92eed4', rsuA, rsuB, 6.1);
  put(metal, new THREE.BoxGeometry(6.2, 0.35, 6.6), '#2f343c', rsuA, rsuB, 7.6);
  put(metal, new THREE.CylinderGeometry(0.08, 0.14, 6.0, 6), '#c8ccd2', rsuA + 2.0, rsuB + 1.8, 10.6);
  mastLamps.push(at(rsuA + 2.0, rsuB + 1.8, 13.7));
  // Concrete EOR blast deflector + standby lime-yellow ARFF fire truck + mobile floodlight tower at 04R threshold
  put(solid, new THREE.BoxGeometry(14, 3.6, 1.2), '#8c8880', rsuA + 42, rsuB + 12, 1.8);
  put(solid, new THREE.BoxGeometry(9.2, 3.0, 3.1), '#c4df22', rsuA + 24, rsuB - 14, 1.85, -0.3);
  put(glass, new THREE.BoxGeometry(1.5, 1.2, 3.16).translate(-3.9, 0, 0), '#1d2b35', rsuA + 24, rsuB - 14, 2.4, -0.3);
  wheels(rsuA + 24, rsuB - 14, -0.3, 1.49, 0.58, -3.08, 1.55, 3.05);
  addLatticeMast(rsuA - 18, rsuB + 8, 11.5, LED, iRunway - 80, false);

  // 5b. 4-unit PAPI beside 04R's aiming point, on the left: the inner unit 15 m from the edge, 9 m apart. Seen from
  // a vehicle on the runway (far below the glide path) all four show red.
  for (let k = 0; k < 4; k++) {
    const pb = HALF + 15 + k * 9;
    put(metal, new THREE.BoxGeometry(1.4, 0.55, 0.9), '#d49a16', 325, pb, 0.65);
    put(metal, post(0.18, 0.4), '#7a8088', 325, pb);
    lights.push({ ...place(324.4, pb, 0.72), color: RED, size: 3.1, anim: 0 });
  }

  // 5c. BAK-12 Aircraft Arresting Gear Huts near both ends of Runway 04R/22L (a = 460 m & L - 460 m, b = ±64 m)
  for (const a of [460, L - 460]) {
    for (const s of [-1, 1]) {
      const b = s * (HALF + 19);
      put(solid, new THREE.BoxGeometry(5.5, 3.2, 7.2), '#d9a416', a, b, 1.6);
      put(solid, new THREE.BoxGeometry(5.7, 0.65, 7.4), '#1c1e22', a, b, 2.95);
      put(solid, new THREE.BoxGeometry(5.7, 0.5, 7.4), '#1c1e22', a, b, 0.45);
      lights.push({ ...place(a, b, 3.55), color: AMBER, size: 1.8, anim: 0 });
    }
  }

  // 5d. The approach lights' stands behind threshold 04R: one under every light bar (every 100 ft, a = -30.5..-915 m)
  for (let a = -30.5; a > -915; a -= 30.48) {
    const h = 1.6 + Math.min(3.5, Math.abs(a) * 0.003);
    put(metal, new THREE.BoxGeometry(7.2, 0.18, 0.24), '#c8ccd2', a, 0, h);
    for (const db of [-2.4, 2.4]) {
      put(metal, post(0.22, h), '#a84034', a, db);
    }
  }
  // ILS Glide Slope Mast + Equipment Shelter beside Runway 04R touchdown zone (a = 310, b = -145)
  put(solid, new THREE.BoxGeometry(6.5, 3.6, 8.0), '#dedcd5', 310, -145, 1.8);
  put(metal, new THREE.CylinderGeometry(0.28, 0.45, 14.5, 8), '#d63428', 310, -135, 7.25);
  put(metal, new THREE.CylinderGeometry(0.32, 0.32, 2.5, 8), '#f0f2f5', 310, -135, 10.0);
  put(metal, new THREE.CylinderGeometry(0.32, 0.32, 2.5, 8), '#f0f2f5', 310, -135, 4.5);
  mastLamps.push(at(310, -135, 14.8));

  // 5f. Windsocks (lit, with the red light on top) at 04R's threshold and at the lakebed finish. (The segmented circles
  // around them went on 12-03: those belong to fields without a tower.)
  const windsocks: THREE.Object3D[] = [];
  const addWindsock = (a: number, b: number) => {
    put(metal, new THREE.CylinderGeometry(0.11, 0.15, 7.5, 8), '#d4d8dc', a, b, 3.75);
    const pivot = new THREE.Group();
    pivot.position.copy(place(a, b, 7.4));
    pivot.rotation.y = heading + 0.6;
    // 5 alternating international-orange & white tapered fabric rings
    const bands = ['#ea4f14', '#f2f4f6', '#ea4f14', '#f2f4f6', '#ea4f14'];
    bands.forEach((col, i) => {
      const r0 = 0.56 - i * 0.075, r1 = 0.56 - (i + 1) * 0.075;
      const seg = new THREE.Mesh(colored(new THREE.CylinderGeometry(r1, r0, 0.82, 10, 1, true).rotateZ(-Math.PI / 2), col));
      seg.position.set(0.45 + i * 0.80, -i * 0.06, 0);
      pivot.add(seg);
    });
    windsocks.push(pivot);
    lights.push({ ...place(a, b, 8.0), color: RED, size: 1.6, anim: 0 });
  };
  addWindsock(180, HALF + 42);
  addWindsock(L - 220, -(HALF + 42));

  // 5g. Taxiway Guidance Signs (`04R-22L` red hold-short + yellow `A` signs) & Flashing Wig-Wag Runway Guard Lights!
  const legs = (p: THREE.Vector3, hdg: number, halfSpan: number, top: number) => {
    for (const x of [-halfSpan, halfSpan]) {
      putWorld(metal, post(0.11, top).translate(x, 0, 0), '#8a9098', p.x, p.z, 0, hdg);
    }
  };
  const iHold = iRunway - 125;
  for (const s of [-1, 1]) {
    const p = track.pointAt(iHold, s * (track.pave[iHold] / 2 + 4.8));
    const hdg = track.headingAt(iHold);
    // Red mandatory hold-short sign box (`04R-22L`)
    putWorld(metal, new THREE.BoxGeometry(3.8, 1.35, 0.35), '#181b20', p.x, p.z, 1.05, hdg);
    legs(p, hdg, 1.35, 0.42);
    putSignWorld(3.6, 1.2, [0, 4], '-z', p.x - Math.sin(hdg) * 0.20, p.z - Math.cos(hdg) * 0.20, 1.05, hdg);
    // Alternating amber Wig-Wag Runway Guard Light pair (`anim = 2.0 / 2.5`)!
    const wp = track.pointAt(iHold - 3, s * (track.pave[iHold] / 2 + 2.8));
    putWorld(solid, new THREE.BoxGeometry(1.2, 0.75, 0.55), '#e0a214', wp.x, wp.z, 0.55, hdg);
    legs(wp, hdg, 0.36, 0.21);
    lights.push({ x: wp.x - Math.cos(hdg) * 0.3, y: wp.y + 0.68, z: wp.z + Math.sin(hdg) * 0.3, color: AMBER, size: 3.0, anim: 2.0 });
    lights.push({ x: wp.x + Math.cos(hdg) * 0.3, y: wp.y + 0.68, z: wp.z - Math.sin(hdg) * 0.3, color: AMBER, size: 3.0, anim: 2.5 });
  }
  // Taxiway directional signs (`A`, `← A 04R →`) along taxiway bends
  for (const [idx, cell] of [[iRunway - 580, [1, 4] as SignCell], [iRunway - 1400, [2, 4] as SignCell], [iRunway - 2100, [3, 4] as SignCell]] as const) {
    if (idx < 80 || idx >= track.count) continue;
    const p = track.pointAt(idx, -(track.pave[idx] / 2 + 4.5));
    const hdg = track.headingAt(idx);
    putWorld(metal, new THREE.BoxGeometry(3.2, 1.25, 0.32), '#1a1d22', p.x, p.z, 0.95, hdg);
    legs(p, hdg, 1.1, 0.37);
    putSignWorld(3.0, 1.1, cell, '-z', p.x - Math.sin(hdg) * 0.19, p.z - Math.cos(hdg) * 0.19, 0.95, hdg);
  }
  // A fixture and its sprite share a seat. At a taxiway crossing and on
  // the lakebed overrun the lights are inset, not posts in the driving line.
  const runwayLight = edgeHousing(0.14, 0.18, 0.42);
  const taxiLight = edgeHousing(0.11, 0.15, 0.36);
  const insetLight = edgeHousing(0.16, 0.16, 0.012);
  const crossesTaxiway = (p: THREE.Vector3) => {
    for (const [from, to] of strips) {
      for (let i = from; i <= to; i++) {
        const r = track.pave[i] / 2 + 0.5;
        const dx = p.x - track.pos[i * 3], dz = p.z - track.pos[i * 3 + 2];
        if (dx * dx + dz * dz < r * r) return true;
      }
    }
    return false;
  };
  const runwayLamp = (a: number, b: number, color: AirbaseLight['color'], size: number) => {
    const p = place(a, b);
    const inset = a > L || crossesTaxiway(p);
    // addStrip flattens the junction onto the surveyed concrete plane.
    if (inset) p.y = edwardsHeight(a);
    metal.push(colored(inset ? insetLight : runwayLight, inset ? '#686866' : '#d9a416').translate(p.x, p.y, p.z));
    lights.push({ x: p.x, y: p.y + (inset ? 0.025 : 0.45), z: p.z, color, size, anim: 0 });
  };
  const taxiLamp = (p: THREE.Vector3) => {
    metal.push(colored(taxiLight, '#2a4a82').translate(p.x, p.y, p.z));
    lights.push({ x: p.x, y: p.y + 0.38, z: p.z, color: BLUE, size: 1.7, anim: 0 });
  };
  // Runway edge every 200 ft, amber over the last 2,000 ft.
  for (let a = 0; a <= L; a += 60.96) {
    for (const side of [-1, 1]) runwayLamp(a, side * (HALF + 1.5), a > L - 610 ? AMBER : WHITE, 2.3);
  }
  for (let k = -5; k <= 5; k++) {
    runwayLamp(L + 3, k * 8.2, RED, 2.6);
    runwayLamp(-3, k * 8.2, GREEN, 2.6);
  }
  // The asphalt overlaps the concrete for a clean seam. The lights stop
  // at the junction, and the apron rim has a gap for the taxiway exit.
  for (const [from, to] of strips) {
    for (let i = from + 8; i < to; i += 30) {
      for (const side of [-1, 1]) {
        const p = track.pointAt(i, side * (track.pave[i] / 2 + 1.2));
        const [a, b] = f.of(p.x, p.z);
        if ((a >= -1 && Math.abs(b) <= HALF + 1) || b >= fld.apron.b0 - 1) continue;
        p.y = ground(p.x, p.z);
        taxiLamp(p);
      }
    }
  }
  for (let a = fld.apron.a0; a <= fld.apron.a1; a += 32) {
    const p = place(a, fld.apron.b0 - 1);
    if (!crossesTaxiway(p)) taxiLamp(p);
  }

  // ============================================================================================
  // 6. NASA FLIGHT RESEARCH HANGARS
  // ============================================================================================
  // Research hangars on the north-west shore of Rogers Dry Lake (a = 4150..4480, b = +240..+460). Removed on 12-03 (owner:
  // too much decoration, the airfield should look real): the shuttle mate-demate gantry (dismantled in 2014), the backlit
  // organisation boards, the radomes / tracking dish / relay tower / hush house / test hangar within 135–185 m of the runway
  // (inside its clear zone), the blast deflectors behind every parked jet, the lakebed's cones and the finish's timing towers,
  // trailers and trucks.
  for (const [na, nb, nw] of [[4360, 340, 114], [4490, 440, 88], [4240, 420, 66]] as const) {
    put(solid, new THREE.BoxGeometry(68, 22, nw), '#d4d6d9', na, nb, 11);
    put(solid, new THREE.BoxGeometry(69, 2.8, nw + 1.2), '#14448c', na, nb, 20.8);
    hangarEnds(na, nb, nw, 68, 22, 7.57, new THREE.Color('#d4d6d9'));
    put(metal, new THREE.BoxGeometry(0.8, 17, nw * 0.8), '#434a54', na, nb - 34.2, 8.5);
    put(lit, new THREE.BoxGeometry(0.4, 2.2, nw * 0.72), '#e8f4ff', na, nb - 34.5, 17.5);
    const leaf = nw * 0.8 / 6;
    for (let j = 0; j < 6; j++) {
      put(metal, new THREE.PlaneGeometry(leaf - 0.48, 15.25), j % 2 ? '#687582' : '#626e7b', na + (j - 2.5) * leaf, nb - 34.72, 8.2, -Math.PI / 2);
    }
    casters.push({ x: place(na, nb).x, z: place(na, nb).z, r: nw / 2, top: place(na, nb).y + 29 });
    roofLamps.push(at(na, nb, 31));
  }
  // ============================================================================================
  // 7. APRON & LAKEBED FINISH FLOODLIGHT LATTICE MASTS
  // ============================================================================================
  // Replace plain sticks with full steel lattice floodlight masts along the apron!
  for (let a = fld.apron.a0 + 20; a < fld.apron.a1; a += 83) {
    const s = THREE.MathUtils.clamp(route.startA - a, 0, route.rampLen);
    addLatticeMast(a, fld.apron.b1 - 3, 12.5, SODIUM, s);
    addLatticeMast(a + 41, fld.apron.b0 - 4, 12.5, SODIUM, s);
  }

  // Floodlight masts at the lakebed finish (lamps of the lamp field)
  const finA = f.of(fin.x, fin.z);
  const sideA = f.of(fin.x + finDir.dz, fin.z - finDir.dx);
  const fwdA = f.of(fin.x + finDir.dx, fin.z + finDir.dz);
  const side = [sideA[0] - finA[0], sideA[1] - finA[1]];
  const fwd = [fwdA[0] - finA[0], fwdA[1] - finA[1]];

  // 4 lattice floodlight towers flanking the chequered lakebed finish band
  for (const k of [-1, 1]) {
    for (const along of [-10, 18]) {
      const ma = finA[0] + side[0] * k * (HALF + 14) + fwd[0] * along;
      const mb = finA[1] + side[1] * k * (HALF + 14) + fwd[1] * along;
      addLatticeMast(ma, mb, 13.5, LED, track.finishS);
    }
  }

  // ============================================================================================
  // 8. MOJAVE SCRUB beyond the runway's clear area (UFC 3-260-01: nothing but frangible aids within 1,000 ft = 305 m
  // of the centre line): creosote, and Joshua trees from 400 m. No boulders: the field lies on an alluvial flat (until
  // 12-03 trees and 1.4–5 m sandstone blocks stood from 86 m on, inside the clear area).
  // ============================================================================================
  const plants = scrubPlants(detail, { fuelA, fuelB, arffA, arffB });
  group.add(buildAirbaseScrub(plants, ground, shadows));

  // ============================================================================================
  // 9. BUILD MERGED MESHES & MATERIALS
  // ============================================================================================
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.04 });
  wallMat.name = 'airbase-buildings';
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.52 });
  metalMat.name = 'airbase-metal';
  const litMat = new THREE.MeshStandardMaterial({ color: '#1b1812', emissive: '#ffd89e', emissiveIntensity: 1.0, roughness: 0.5 });
  litMat.name = 'airbase-lit';
  const litCoolMat = new THREE.MeshStandardMaterial({ color: '#141a20', emissive: '#dff0ff', emissiveIntensity: 1.0, roughness: 0.4 });
  litCoolMat.name = 'airbase-lit-cool';
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0d1a1f', emissive: '#78d4be', emissiveIntensity: 0.55, roughness: 0.14, metalness: 0.48 });
  glassMat.name = 'airbase-tower-glass';
  const atlas = buildSignAtlas();
  const signMat = new THREE.MeshStandardMaterial({
    map: atlas.map,
    emissive: '#ffffff',
    emissiveMap: atlas.emissive,
    emissiveIntensity: 0.85,
    roughness: 0.35,
    metalness: 0.08,
  });
  signMat.name = 'airbase-signs';

  const nightEmissive = [litMat, litCoolMat, glassMat, signMat];

  const batches: [THREE.BufferGeometry[], THREE.MeshStandardMaterial, string, boolean][] = [
    [solid, wallMat, 'buildings', true],
    [metal, metalMat, 'airbase-metal', true],
    [lit, litMat, 'lit', false],
    [litCool, litCoolMat, 'lit-cool', false],
    [glass, glassMat, 'tower-glass', false],
    [signs, signMat, 'airbase-signs', false],
  ];
  for (const [list, m, name, casts] of batches) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list), m);
    mesh.name = name;
    mesh.castShadow = shadows && casts;
    mesh.receiveShadow = casts;
    group.add(mesh);
  }

  for (const ws of windsocks) {
    ws.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.material = wallMat;
        m.castShadow = shadows;
      }
    });
    group.add(ws);
  }

  return { group, nightEmissive, update: animateWindsocks(windsocks, heading) };
}

// A closure in the builder also keeps the unmerged building and light geometries alive.
function animateWindsocks(windsocks: THREE.Object3D[], heading: number): StructureResult['update'] {
  return (time) => {
    windsocks.forEach((ws, idx) => {
      ws.rotation.y = heading + 0.55 + Math.sin(time * 1.3 + idx * 1.9) * 0.14;
      ws.rotation.z = Math.sin(time * 3.4 + idx * 2.1) * 0.05;
    });
  };
}
