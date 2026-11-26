import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import { EDWARDS_FIELD, EDWARDS_ROUTE, edwardsFrame } from '../track/courseDesign';
import { rng } from '../util/math';
import type { ShadeCaster } from './farShade';
import { LED, SODIUM, type Lamp, type SceneryQuality } from './TrackScenery';

/**
 * Rich architectural landmarks, flight-test infrastructure, GSE, airfield signage and Mojave desert props for
 * Edwards AFB (`render/airbaseScenery.ts`). Every static piece is merged into a small fixed set of vertex-coloured
 * or atlas-textured meshes so draw calls stay tiny on both WebGPU and WebGL 2.
 *
 * All placements respect strict lateral safety margins outside the driving corridors:
 * - Apron: hangars behind `b1 + 8`, parked GSE / sunshades in the parked-jet bay (`b >= lane + 58`, clear of `gridWidth = 80`)
 * - Taxiways: signs / lights at `|lat| >= 14.5 m` (paved half-width 11.5 m), facilities >= 65 m clear
 * - Runway 04R/22L: distance-remaining boards / PAPI / lights at `|lat| >= 53 m` (paved half-width 45.72 m), huts >= 62 m
 * - Lakebed Runway 36: marker cones at `|lat| = 51 m`, finish timing towers & command trailers at `|lat| >= 64 m`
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
const GREEN = [0.25, 2.1, 0.55] as const;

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

/**
 * Procedural CanvasTexture atlas (1024×1024, 4×8 grid of crisp airfield signs):
 * - Rows 0–3 (16 cells): Runway Distance Remaining signs `14` down to `1` + `04R` + `22L`
 * - Row 4: Mandatory hold-short (`04R-22L`), Taxiway (`A`, `B`, `C`)
 * - Row 5: Hangar numbers (`1200`, `1400`, `1600`, `1800`)
 * - Row 6: Hangar numbers (`1820`, `1870`), `EDWARDS AFB · 412TH TEST WING`, `NASA ARMSTRONG`
 * - Row 7: `FLIGHT TEST CENTER`, `ARFF STATION 1`, `CAUTION JET BLAST`, `ROGERS DRY LAKE`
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
  cell(2, 3, '#b81d18', '#ffffff', '04R', { font: '800 72px "Saira", sans-serif', border: '#ffffff', glow: 0.85 });
  cell(3, 3, '#b81d18', '#ffffff', '22L', { font: '800 72px "Saira", sans-serif', border: '#ffffff', glow: 0.85 });

  // Row 4: Mandatory hold-short & taxiway guidance signs (FAA backlit)
  cell(0, 4, '#b81d18', '#ffffff', '04R-22L', { font: '800 54px "Saira", sans-serif', border: '#ffffff', glow: 0.92 });
  cell(1, 4, '#141619', '#f2b818', 'A', { font: '800 84px "Saira", sans-serif', border: '#f2b818', glow: 0.88 });
  cell(2, 4, '#e5a910', '#121417', '← A  04R →', { font: '800 40px "Saira", sans-serif', border: '#121417', glow: 0.88 });
  cell(3, 4, '#e5a910', '#121417', 'RAMP ↑', { font: '800 48px "Saira", sans-serif', border: '#121417', glow: 0.85 });

  // Rows 5..6: Hangar boards & Edwards / NASA banners
  const hangars = ['1200', '1400', '1600', '1800', '1820', '1870'];
  hangars.forEach((n, idx) => {
    cell(idx % 4, 5 + Math.floor(idx / 4), '#223147', '#f0f3f7', n, { font: '800 68px "Saira", sans-serif', border: '#d9a42a', glow: 0.25, sub: 'FLIGHT TEST' });
  });
  cell(2, 6, '#1a2a42', '#f2f5f9', 'EDWARDS AFB', { font: '800 34px "Saira", sans-serif', border: '#d8a42b', glow: 0.45, sub: '412TH TEST WING' });
  cell(3, 6, '#103b7a', '#ffffff', 'NASA', { font: '900 56px "Saira", sans-serif', border: '#d92929', glow: 0.35, sub: 'ARMSTRONG FRC' });

  // Row 7: Facilities & finish banners
  cell(0, 7, '#1d2229', '#f2f4f8', 'FINISH', { font: '800 56px "Saira", sans-serif', border: '#e5a910', glow: 0.92, sub: 'ROGERS DRY LAKE' });
  cell(1, 7, '#8f1b16', '#ffffff', 'FIRE · ARFF', { font: '800 40px "Saira", sans-serif', border: '#f2c12e', glow: 0.45, sub: 'STATION 1' });
  cell(2, 7, '#d99a14', '#141618', 'JET BLAST', { font: '800 44px "Saira", sans-serif', border: '#141618', glow: 0.25, sub: 'KEEP CLEAR' });
  cell(3, 7, '#1e2736', '#e8eef5', 'CONTROL', { font: '800 44px "Saira", sans-serif', border: '#6ea8dc', glow: 0.4, sub: 'EDWARDS TOWER' });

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
  const { track, quality, place, ground, heading, lane, iRunway, iLake, strips, fin, finDir, lamps, lights, roofLamps, mastLamps, casters } = env;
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
  const foliage: THREE.BufferGeometry[] = [];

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
    put(solid, new THREE.BoxGeometry(1.5, 1.2, 1.5), '#8c8a84', a, b, 0.6);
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
  const HW = 96, HD = 62, HH = 19;
  const hangarB = fld.apron.b1 + 8 + HD / 2;
  const hangarCells: SignCell[] = [[0, 5], [1, 5], [2, 5], [3, 5], [0, 6], [1, 6]];

  for (let k = 0; k < 6; k++) {
    const a = fld.apron.a0 + 82 + k * 125;
    const tone = 0.48 + r() * 0.06;
    const wallCol = new THREE.Color(tone * 1.07, tone * 1.01, tone * 0.91);
    const trimCol = '#2a3b52';
    const roofCol = '#585d66';
    const open = k === 1 || k === 4;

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
      // Warm illuminated interior back/side walls, overhead truss lights & interior maintenance scaffolding inside open bays!
      put(lit, new THREE.BoxGeometry(0.6, HH - 4.2, HW - 17), '#ffdfad', a, hangarB - HD / 2 + 9.8, (HH - 4.2) / 2);
      for (let tz = -34; tz <= 34; tz += 17) {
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
      // Vertical door leaf divider ribs & red/yellow bottom safety strip
      for (let dz = -36; dz <= 36; dz += 12) {
        put(metal, new THREE.BoxGeometry(1.15, HH - 4.2, 0.42), '#282c33', a + dz, hangarB - HD / 2 - 0.45, (HH - 4.2) / 2);
      }
      // Upper clerestory translucent glass strip across doors (glows warmly at night!)
      put(lit, new THREE.BoxGeometry(0.35, 1.7, HW * 0.80), '#ffe4b2', a, hangarB - HD / 2 - 0.85, HH - 5.4);
    }

    // Steel overhead sliding-door rail girder + dark blue Edwards military trim stripe across front fascia
    put(metal, new THREE.BoxGeometry(1.4, 0.85, HW + 1.5), '#2f343c', a, hangarB - HD / 2 - 0.6, HH - 3.9);
    put(solid, new THREE.BoxGeometry(0.6, 1.35, HW + 0.6), trimCol, a, hangarB - HD / 2 - 0.3, HH - 1.2);
    // Exterior structural concrete pilasters along side gables
    for (let dx = -24; dx <= 24; dx += 12) {
      for (const s of [-1, 1]) {
        put(solid, new THREE.BoxGeometry(0.85, HH, 0.9), '#9d988c', a + s * (HW / 2 + 0.3), hangarB + dx, HH / 2);
      }
    }
    // 2-story crew operations & engineering side annex attached to the hangar flank
    const annexSide = k % 2 === 0 ? -1 : 1;
    put(solid, new THREE.BoxGeometry(44, 7.2, 11), '#8f897d', a + annexSide * (HW / 2 + 5.5), hangarB + 4, 3.6);
    put(solid, new THREE.BoxGeometry(44.6, 0.7, 11.6), trimCol, a + annexSide * (HW / 2 + 5.5), hangarB + 4, 7.3);
    put(lit, new THREE.BoxGeometry(0.4, 1.5, 7.8), '#ffdfa8', a + annexSide * (HW / 2 + 5.5), hangarB - 18.1, 4.9);

    // Barrel-vaulted hangar roof with proud arched external steel ribs & central ventilation monitor
    put(metal, new THREE.CylinderGeometry(HD / 2 + 0.5, HD / 2 + 0.5, HW + 1.4, 20, 1).rotateX(Math.PI / 2).scale(1, 0.26, 1), roofCol, a, hangarB, HH);
    for (let rz = -42; rz <= 42; rz += 14) {
      put(metal, new THREE.CylinderGeometry(HD / 2 + 0.95, HD / 2 + 0.95, 0.65, 16, 1).rotateX(Math.PI / 2).scale(1, 0.265, 1), '#3a3f47', a + rz, hangarB, HH);
    }
    // Rooftop skylight/ventilation monitor & HVAC boxes
    put(metal, new THREE.BoxGeometry(5.5, 1.8, HW * 0.65), '#6a7079', a, hangarB, HH + 8.6);
    for (const hz of [-24, 24]) {
      put(metal, new THREE.BoxGeometry(4.2, 2.2, 3.8), '#8a8f96', a + hz, hangarB + 16, HH + 7.2);
    }

    // Crisp Hangar Number Fascia Sign (`1200` .. `1870`) on steel backing board + `EDWARDS AFB · 412TH TEST WING` on center hangars!
    put(metal, new THREE.BoxGeometry(0.45, 5.4, 12.0), '#1d2634', a, hangarB - HD / 2 - 0.65, HH + 2.6);
    putSign(11.5, 5.0, hangarCells[k], '-x', a, hangarB - HD / 2 - 0.92, HH + 2.6);
    if (k === 2 || k === 3) {
      put(metal, new THREE.BoxGeometry(0.35, 3.4, 24.4), '#172233', a, hangarB - HD / 2 - 0.55, HH - 1.5);
      putSign(24, 3.2, [2, 6], '-x', a, hangarB - HD / 2 - 0.78, HH - 1.5);
    }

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
  // Tower identification banner
  putSign(8.2, 3.6, [3, 7], '-x', towerA, towerB - 4.45, TOWER - 6.5);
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
  // Animated rotating ASR-9 surveillance radar dish on top of the control tower!
  const radarNodes: THREE.Object3D[] = [];
  const makeRadar = (a: number, b: number, up: number, scale = 1.0) => {
    const pivot = new THREE.Group();
    pivot.position.copy(place(a, b, up));
    const ped = new THREE.Mesh(colored(new THREE.CylinderGeometry(0.35 * scale, 0.5 * scale, 1.6 * scale, 8), '#7a8088'), undefined);
    ped.position.y = 0.8 * scale;
    const dish = new THREE.Mesh(
      colored(new THREE.BoxGeometry(4.8 * scale, 1.55 * scale, 0.45 * scale), '#e6e8ec'),
      undefined,
    );
    dish.position.y = 2.0 * scale;
    const stripe = new THREE.Mesh(
      colored(new THREE.BoxGeometry(4.86 * scale, 0.32 * scale, 0.48 * scale), '#c93026'),
      undefined,
    );
    stripe.position.y = 2.0 * scale;
    const feed = new THREE.Mesh(colored(new THREE.BoxGeometry(0.35 * scale, 0.35 * scale, 1.4 * scale), '#3a3f46'), undefined);
    feed.position.set(0, 2.0 * scale, 0.85 * scale);
    pivot.add(ped, dish, stripe, feed);
    radarNodes.push(pivot);
    return pivot;
  };
  const towerRadar = makeRadar(towerA, towerB, TOWER + 9.5, 1.15);

  casters.push({ x: place(towerA, towerB).x, z: place(towerA, towerB).z, r: 9, top: place(towerA, towerB).y + TOWER + 10 });
  mastLamps.push(at(towerA + 2.8, towerB, TOWER + 18.8));
  // Military airport beacon: double white flash + green flash
  lights.push({ ...place(towerA, towerB, TOWER + 9.2), color: WHITE, size: 10, anim: 5.0 });
  lights.push({ ...place(towerA, towerB, TOWER + 9.2), color: WHITE, size: 10, anim: 5.07 });
  lights.push({ ...place(towerA, towerB, TOWER + 9.2), color: GREEN, size: 10, anim: 5.5 });

  // ============================================================================================
  // 3. FLIGHT-LINE SUNSHADES, JET BLAST DEFLECTORS & GROUND SUPPORT EQUIPMENT (GSE)
  // ============================================================================================
  // Parked jets stand at a = apron.a0 + 33 + k * 66 (k = 0..9 except 4), b = lane + 78.
  // Place open-bay steel fighter sunshades over 3 of the spots + GSE clusters + blast deflectors safely behind/beside!
  for (let k = 0; k < 10; k++) {
    if (k === 4) continue;
    const ja = fld.apron.a0 + 33 + k * 66;
    const jb = lane + 78;
    // Steel Jet Blast Deflector (angled louvered shield) behind each parked jet!
    put(metal, new THREE.BoxGeometry(0.45, 3.6, 15.0).rotateZ(0.42), '#525861', ja, jb + 17.5, 1.55);
    put(solid, new THREE.BoxGeometry(0.55, 0.45, 15.0).rotateZ(0.42), '#d99a14', ja, jb + 17.1, 2.95);
    for (const dz of [-5.5, 0, 5.5]) {
      put(metal, new THREE.BoxGeometry(2.6, 0.22, 0.25).rotateZ(-0.55), '#3c4048', ja + dz, jb + 18.6, 1.35);
    }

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
      put(metal, new THREE.BoxGeometry(3.4, 0.12, 0.12), '#c8ccd0', ta - 2.4, tb - 1.2, 0.45, 0.22);
    }
    // Mobile GPU / Power Cart (orange & white)
    const ga = ja + 13.5, gb = jb - 4.0;
    put(solid, new THREE.BoxGeometry(2.6, 1.35, 1.45), '#df6c18', ga, gb, 0.85, -0.35);
    put(solid, new THREE.BoxGeometry(2.2, 0.32, 1.35), '#e8eaee', ga, gb, 1.62, -0.35);
    // Boarding ladder stand beside cockpit
    put(metal, new THREE.BoxGeometry(1.1, 2.3, 2.4), '#d99a14', ja + 9.2, jb - 3.2, 1.15);
    // Red fire-extinguisher wheeled cart
    put(solid, new THREE.CylinderGeometry(0.32, 0.32, 1.35, 8), '#c8241d', ja - 11.5, jb + 5.0, 0.75);
  }

  // Two white/yellow JP-8 Aviation Fuel Tanker Trucks + Red/White Checkered Follow-Me SUV + Apron Edge Perimeter Bollards
  for (const [fa, fb, fyaw] of [[fld.apron.a0 + 305, lane + 76, 0.15], [fld.apron.a0 + 675, lane + 84, -0.3]] as const) {
    put(solid, new THREE.BoxGeometry(3.2, 2.7, 2.6), '#e6e8ec', fa, fb - 4.5, 1.55, fyaw);
    put(glass, new THREE.BoxGeometry(2.4, 1.1, 0.2), '#2b3c46', fa, fb - 5.9, 2.1, fyaw);
    put(metal, new THREE.CylinderGeometry(1.35, 1.35, 9.2, 14).rotateX(Math.PI / 2), '#e5e7eb', fa, fb + 1.8, 2.1, fyaw);
    put(solid, new THREE.CylinderGeometry(1.38, 1.38, 1.2, 14).rotateX(Math.PI / 2), '#d62822', fa, fb + 1.8, 2.1, fyaw);
    put(solid, new THREE.BoxGeometry(2.6, 0.9, 10.5), '#2d3138', fa, fb + 1.2, 0.65, fyaw);
  }
  // Flightline perimeter concrete Jersey barriers & steel security fence posts along the apron's outer runway-facing edge
  for (let a = fld.apron.a0 + 180; a < fld.apron.a1 - 15; a += 18) {
    put(solid, new THREE.BoxGeometry(0.65, 1.05, 8.5), '#a29e96', a, fld.apron.b0 - 8, 0.52);
    put(solid, new THREE.BoxGeometry(0.7, 0.22, 2.2), '#d99a14', a, fld.apron.b0 - 8, 0.98);
  }
  // USAF Flagpole plaza & Checkered Follow-Me Truck beside the Base Operations / Control Tower entry
  const fpA = fld.apron.a0 + 395, fpB = fld.apron.b1 + 1;
  put(metal, new THREE.CylinderGeometry(0.12, 0.22, 22, 8), '#dcdfe4', fpA, fpB, 11);
  put(solid, new THREE.BoxGeometry(0.12, 2.6, 4.4), '#1c3f8a', fpA + 2.2, fpB, 20.3);
  put(solid, new THREE.BoxGeometry(0.14, 0.45, 4.4), '#c8241d', fpA + 2.2, fpB, 19.3);
  put(solid, new THREE.BoxGeometry(0.14, 0.45, 4.4), '#eef0f4', fpA + 2.2, fpB, 19.8);
  put(solid, new THREE.BoxGeometry(5.2, 1.9, 2.3), '#e6a814', fld.apron.a0 + 365, lane + 62, 1.15, 0.4);
  put(glass, new THREE.BoxGeometry(2.6, 0.85, 2.1), '#1f2e38', fld.apron.a0 + 365, lane + 62, 2.25, 0.4);
  lights.push({ ...place(fld.apron.a0 + 365, lane + 62, 2.9), color: AMBER, size: 2.0, anim: 2.1 });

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
    lights.push({ ...place(arffA + offset, arffB - 27, 3.7), color: RED, size: 2.2, anim: 2.0 + (offset > 0 ? 0.5 : 0) });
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
  put(solid, new THREE.BoxGeometry(9, 4.2, 12), '#8d887e', fuelA, fuelB - 38, 2.1);
  casters.push({ x: place(fuelA, fuelB).x, z: place(fuelA, fuelB).z, r: 36, top: place(fuelA, fuelB).y + 15 });

  // Edwards AFB Desert Solar PV Power Farm (tilted dark-blue photovoltaic arrays glinting in the desert!)
  const solarA = 1650, solarB = -230;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      const sa = solarA + col * 38;
      const sb = solarB - row * 24;
      put(metal, new THREE.BoxGeometry(11.0, 0.25, 32.0).rotateZ(-0.34), '#172d54', sa, sb, 2.6);
      for (const dz of [-11, 0, 11]) {
        put(metal, new THREE.BoxGeometry(0.35, 2.4, 0.35), '#8a9099', sa + dz, sb, 1.2);
      }
    }
  }

  // ============================================================================================
  // 5. RUNWAY 04R/22L PRECISION LANDMARKS (Distance Signs 14..1, PAPI, BAK-12, RSU, Hush House, Stealth Hangar, Radomes)
  // ============================================================================================
  // 5a. Illuminated Runway Distance Remaining Signs (14 down to 1, every 1,000 ft = 304.8 m, BOTH sides at b = ±53.5 m!)
  for (let i = 0; i < 14; i++) {
    const a = (i + 1) * 304.8;
    if (a > L - 250) continue;
    const cell: SignCell = [i % 4, Math.floor(i / 4)];
    for (const s of [-1, 1]) {
      const b = s * (HALF + 8.5);
      // Bold high-visibility black backlit aluminum cabinet + steel breakaway posts
      put(metal, new THREE.BoxGeometry(3.6, 3.0, 0.42), '#15181d', a, b, 2.1);
      put(metal, new THREE.BoxGeometry(0.18, 0.9, 0.18), '#8b9098', a, b - 1.1, 0.45);
      put(metal, new THREE.BoxGeometry(0.18, 0.9, 0.18), '#8b9098', a, b + 1.1, 0.45);
      putSign(3.35, 2.75, cell, '-z', a - 0.24, b, 2.1);
      putSign(3.35, 2.75, cell, '+z', a + 0.24, b, 2.1);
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
  put(glass, new THREE.BoxGeometry(1.5, 1.2, 2.6), '#1d2b35', rsuA + 28, rsuB - 15.2, 2.4, -0.3);
  lights.push({ ...place(rsuA + 24, rsuB - 14, 3.6), color: RED, size: 2.4, anim: 2.2 });
  addLatticeMast(rsuA - 18, rsuB + 8, 11.5, LED, iRunway - 80, false);

  // 5a-3. High-Speed Military Flight Test Complexes lining BOTH sides of the 4.6 km Runway 04R!
  // (1) Jet Engine Hush House / Acoustic Test Cell Facility (a = 960 m, south-east b = -135 m)
  const hhA = 960, hhB = -135;
  put(solid, new THREE.BoxGeometry(36, 11, 52), '#7f7b72', hhA, hhB, 5.5);
  put(metal, new THREE.BoxGeometry(37, 1.6, 53), '#2b3c54', hhA, hhB, 11.2);
  // Twin giant angled acoustic jet-exhaust silencer stacks with red/white warning collars!
  for (const dz of [-12, 12]) {
    put(metal, new THREE.CylinderGeometry(3.2, 4.0, 18, 12), '#5c626c', hhA + dz, hhB - 24, 9.0);
    put(solid, new THREE.CylinderGeometry(3.35, 3.45, 2.4, 12), '#d23226', hhA + dz, hhB - 24, 15.2);
    put(solid, new THREE.CylinderGeometry(3.35, 3.45, 2.2, 12), '#eef0f4', hhA + dz, hhB - 24, 12.8);
    roofLamps.push(at(hhA + dz, hhB - 24, 18.4));
  }
  put(lit, new THREE.BoxGeometry(0.4, 2.0, 32), '#ffe0a8', hhA, hhB + 18.2, 6.2);
  casters.push({ x: place(hhA, hhB).x, z: place(hhA, hhB).z, r: 28, top: place(hhA, hhB).y + 18 });

  // (2) Birk Flight Test / Modern Stealth Test Hangar Complex (a = 1880 m, north-west b = +155 m)
  const bhA = 1880, bhB = 155;
  put(solid, new THREE.BoxGeometry(54, 18, 86), '#525760', bhA, bhB, 9.0);
  put(metal, new THREE.BoxGeometry(58, 2.4, 90), '#2d333c', bhA, bhB, 18.8);
  put(metal, new THREE.BoxGeometry(0.8, 14, 66), '#343942', bhA, bhB - 27.3, 7.0);
  put(lit, new THREE.BoxGeometry(0.4, 2.0, 62), '#dceeff', bhA, bhB - 27.6, 15.4);
  putSign(18, 4.0, [2, 6], '-x', bhA, bhB - 27.9, 17.8);
  addLatticeMast(bhA - 42, bhB - 36, 13.0, LED, iRunway + 1840, false);
  addLatticeMast(bhA + 42, bhB - 36, 13.0, LED, iRunway + 1920, false);
  roofLamps.push(at(bhA - 38, bhB, 20.5));
  roofLamps.push(at(bhA + 38, bhB, 20.5));
  casters.push({ x: place(bhA, bhB).x, z: place(bhA, bhB).z, r: 44, top: place(bhA, bhB).y + 20 });

  // (3) Microwave Telemetry Relay Lattice Tower beside the mid-runway Radome & Tracking Dish complex (a = 2590, b = -148)
  const mtA = 2590, mtB = -148, mtH = 34;
  for (const dx of [-1.8, 1.8]) {
    for (const dz of [-1.8, 1.8]) {
      put(metal, new THREE.BoxGeometry(0.32, mtH, 0.32), '#d03428', mtA + dz, mtB + dx, mtH / 2);
    }
  }
  for (let y = 5; y <= mtH; y += 5.5) {
    put(metal, new THREE.BoxGeometry(3.8, 0.35, 3.8), y % 11 < 5 ? '#eef0f4' : '#d03428', mtA, mtB, y);
  }
  // Dual white microwave horn drums atop the relay tower
  put(metal, new THREE.CylinderGeometry(1.5, 1.5, 1.0, 12).rotateZ(Math.PI / 2), '#eceff2', mtA, mtB + 2.4, mtH - 4.0);
  put(metal, new THREE.CylinderGeometry(1.2, 1.2, 0.9, 12).rotateX(Math.PI / 2), '#eceff2', mtA + 2.4, mtB, mtH - 8.0);
  mastLamps.push(at(mtA, mtB, mtH + 0.8));

  // (4) Taxiway Western Utility Power Pole Line marching beside the desert boundary (gives crisp speed & depth cues!)
  for (let a = 120; a < fld.apron.a0 - 40; a += 110) {
    const pb = fld.taxiway + 72;
    put(solid, new THREE.CylinderGeometry(0.18, 0.26, 11.5, 6), '#6b553f', a, pb, 5.75);
    put(solid, new THREE.BoxGeometry(4.2, 0.22, 0.24), '#6b553f', a, pb, 10.6);
  }

  // 5b. 4-Unit PAPI (Precision Approach Path Indicator) beside 04R Aiming Point (a = 325 m, left side b = +56..+72 m)
  for (let k = 0; k < 4; k++) {
    const pb = HALF + 11 + k * 4.6;
    put(metal, new THREE.BoxGeometry(1.4, 0.55, 0.9), '#d49a16', 325, pb, 0.65);
    put(metal, new THREE.BoxGeometry(0.18, 0.4, 0.18), '#7a8088', 325, pb, 0.2);
    // 2 inner white + 2 outer red = on-glide-slope!
    lights.push({ ...place(324.4, pb, 0.72), color: k < 2 ? WHITE : RED, size: 3.1, anim: 0 });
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

  // 5d. Physical ALS Approach Lighting System Steel Truss Towers behind Threshold 04R (a = -30.5..-915 m)
  for (let a = -30.5; a > -915; a -= 60.96) {
    const h = 1.6 + Math.min(3.5, Math.abs(a) * 0.003);
    put(metal, new THREE.BoxGeometry(7.2, 0.18, 0.24), '#c8ccd2', a, 0, h);
    for (const db of [-2.4, 2.4]) {
      put(metal, new THREE.BoxGeometry(0.22, h, 0.22), '#a84034', a, db, h / 2);
    }
  }
  // ILS Glide Slope Mast + Equipment Shelter beside Runway 04R touchdown zone (a = 310, b = -145)
  put(solid, new THREE.BoxGeometry(6.5, 3.6, 8.0), '#dedcd5', 310, -145, 1.8);
  put(metal, new THREE.CylinderGeometry(0.28, 0.45, 14.5, 8), '#d63428', 310, -135, 7.25);
  put(metal, new THREE.CylinderGeometry(0.32, 0.32, 2.5, 8), '#f0f2f5', 310, -135, 10.0);
  put(metal, new THREE.CylinderGeometry(0.32, 0.32, 2.5, 8), '#f0f2f5', 310, -135, 4.5);
  mastLamps.push(at(310, -135, 14.8));

  // 5e. Mid-Runway Flight-Test Optical Tracking & Geodesic Radome Complex (classic Edwards signature along 04R!)
  const radomeSites: [number, number, number][] = [
    [1450, -165, 9.5],
    [2550, -185, 12.0],
    [3450, 175, 10.5],
    [3920, -170, 8.5],
  ];
  for (const [ra, rb, radH] of radomeSites) {
    // Octagonal concrete telemetry tower + geodesic white golf-ball radome
    put(solid, new THREE.CylinderGeometry(4.6, 5.4, radH, 8), '#9b968a', ra, rb, radH / 2);
    put(metal, new THREE.CylinderGeometry(5.6, 5.4, 0.45, 8), '#4a5058', ra, rb, radH + 0.2);
    put(solid, new THREE.SphereGeometry(5.2, 16, 12), '#eef0f4', ra, rb, radH + 3.8);
    // Support equipment shelter beside each radome
    put(solid, new THREE.BoxGeometry(10, 3.8, 14), '#8a867d', ra + 14, rb, 1.9);
    put(lit, new THREE.BoxGeometry(0.3, 1.1, 6.0), '#ffe2b0', ra + 14, rb + (rb < 0 ? 5.15 : -5.15), 2.3);
    roofLamps.push(at(ra, rb, radH + 9.2));
    casters.push({ x: place(ra, rb).x, z: place(ra, rb).z, r: 8, top: place(ra, rb).y + radH + 9 });
  }
  // Large parabolic flight-test telemetry tracking dish beside mid-runway (a = 2480, b = -180)
  put(solid, new THREE.CylinderGeometry(2.6, 3.6, 7.0, 10), '#8f8b82', 2480, -180, 3.5);
  put(metal, new THREE.CylinderGeometry(7.8, 1.4, 2.8, 18).rotateZ(0.85), '#ebedf0', 2480, -180, 10.2);
  put(metal, new THREE.CylinderGeometry(0.25, 0.25, 6.5, 6).rotateZ(0.85), '#40454c', 2480, -177, 12.8);

  // 5f. Animated Orange & White Windsocks in Segmented Circles (at 04R threshold & lakebed finish)
  const windsocks: THREE.Object3D[] = [];
  const addWindsock = (a: number, b: number) => {
    // White segmented circle panels on desert floor
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      put(solid, new THREE.BoxGeometry(1.1, 0.14, 3.2).rotateY(ang).translate(Math.cos(ang) * 9.5, 0.08, Math.sin(ang) * 9.5), '#e4e6e8', a, b, 0);
    }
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
  const iHold = iRunway - 125;
  for (const s of [-1, 1]) {
    const p = track.pointAt(iHold, s * (track.pave[iHold] / 2 + 4.8));
    const hdg = track.headingAt(iHold);
    // Red mandatory hold-short sign box (`04R-22L`)
    putWorld(metal, new THREE.BoxGeometry(3.8, 1.35, 0.35), '#181b20', p.x, p.z, 1.05, hdg);
    putWorld(metal, new THREE.BoxGeometry(0.14, 0.5, 0.14), '#8a9098', p.x, p.z, 0.25, hdg);
    putSignWorld(3.6, 1.2, [0, 4], '-z', p.x - Math.sin(hdg) * 0.20, p.z - Math.cos(hdg) * 0.20, 1.05, hdg);
    // Alternating amber Wig-Wag Runway Guard Light pair (`anim = 2.0 / 2.5`)!
    const wp = track.pointAt(iHold - 3, s * (track.pave[iHold] / 2 + 2.8));
    putWorld(solid, new THREE.BoxGeometry(1.2, 0.75, 0.55), '#e0a214', wp.x, wp.z, 0.55, hdg);
    lights.push({ x: wp.x - Math.cos(hdg) * 0.3, y: wp.y + 0.68, z: wp.z + Math.sin(hdg) * 0.3, color: AMBER, size: 3.0, anim: 2.0 });
    lights.push({ x: wp.x + Math.cos(hdg) * 0.3, y: wp.y + 0.68, z: wp.z - Math.sin(hdg) * 0.3, color: AMBER, size: 3.0, anim: 2.5 });
  }
  // Taxiway directional signs (`A`, `← A 04R →`) along taxiway bends
  for (const [idx, cell] of [[iRunway - 580, [1, 4] as SignCell], [iRunway - 1400, [2, 4] as SignCell], [iRunway - 2100, [3, 4] as SignCell]] as const) {
    if (idx < 80 || idx >= track.count) continue;
    const p = track.pointAt(idx, -(track.pave[idx] / 2 + 4.5));
    const hdg = track.headingAt(idx);
    putWorld(metal, new THREE.BoxGeometry(3.2, 1.25, 0.32), '#1a1d22', p.x, p.z, 0.95, hdg);
    putSignWorld(3.0, 1.1, cell, '-z', p.x - Math.sin(hdg) * 0.19, p.z - Math.cos(hdg) * 0.19, 0.95, hdg);
  }
  // Physical low runway & taxiway light housings (so edge lights sit on real fixtures, not bare floating dots!)
  for (let a = 0; a <= L; a += 60.96) {
    for (const s of [-1, 1]) {
      put(metal, new THREE.CylinderGeometry(0.14, 0.18, 0.42, 6), '#d9a416', a, s * (HALF + 1.5), 0.21);
    }
  }
  for (const [a0, b0] of strips) {
    for (let i = a0 + 8; i < b0; i += 30) {
      for (const s of [-1, 1]) {
        const p = track.pointAt(i, s * (track.pave[i] / 2 + 1.2));
        putWorld(metal, new THREE.CylinderGeometry(0.11, 0.15, 0.36, 6), '#2a4a82', p.x, p.z, 0.18, 0);
      }
    }
  }

  // ============================================================================================
  // 6. NASA ARMSTRONG FLIGHT RESEARCH CENTER & ICONIC SPACE SHUTTLE MATE-DEMATE GANTRY (MDD)
  // ============================================================================================
  // Prominent NASA Armstrong Flight Research Center & iconic 36 m Space Shuttle Mate-Demate Device (MDD) along the north-west
  // shore of Rogers Dry Lake (a = 4150..4480, b = +240..+460 — dramatic silhouette dead ahead as you blast off Runway 04R!)
  for (const [na, nb, nw, idx] of [[4360, 340, 114, 0], [4490, 440, 88, 1], [4240, 420, 66, 2]] as const) {
    put(solid, new THREE.BoxGeometry(68, 22, nw), '#d4d6d9', na, nb, 11);
    put(solid, new THREE.BoxGeometry(69, 2.8, nw + 1.2), '#14448c', na, nb, 20.8);
    put(metal, new THREE.CylinderGeometry(34.4, 34.4, nw + 1.4, 18, 1).rotateX(Math.PI / 2).scale(1, 0.22, 1), '#5d636d', na, nb, 22);
    put(metal, new THREE.BoxGeometry(0.8, 17, nw * 0.8), '#434a54', na, nb - 34.2, 8.5);
    put(lit, new THREE.BoxGeometry(0.4, 2.2, nw * 0.72), '#e8f4ff', na, nb - 34.5, 17.5);
    if (idx === 0) {
      put(metal, new THREE.BoxGeometry(0.4, 7.6, 23), '#10346d', na, nb - 34.8, 18.6);
      putSign(22, 7.2, [3, 6], '-x', na, nb - 35.1, 18.6);
    }
    casters.push({ x: place(na, nb).x, z: place(na, nb).z, r: nw / 2, top: place(na, nb).y + 29 });
    roofLamps.push(at(na, nb, 31));
  }
  // ICONIC SPACE SHUTTLE MATE-DEMATE DEVICE (MDD) — monumental 36 m twin-tower steel truss hoist gantry on the NASA lakebed ramp!
  const mddA = 4190, mddB = 225, mddH = 36;
  for (const side of [-1, 1]) {
    const tb = mddB + side * 20;
    for (const dx of [-3.6, 3.6]) {
      for (const dz of [-3.6, 3.6]) {
        put(metal, new THREE.BoxGeometry(0.72, mddH, 0.72), '#cfd4da', mddA + dz, tb + dx, mddH / 2);
      }
    }
    for (let y = 5; y <= mddH; y += 6.2) {
      put(metal, new THREE.BoxGeometry(7.8, 0.62, 7.8), y > 26 ? '#d9481e' : '#8d949e', mddA, tb, y);
    }
    mastLamps.push(at(mddA, tb, mddH + 1.2));
  }
  // Massive overhead Shuttle hoist bridge girder spanning 48 m between twin towers!
  put(metal, new THREE.BoxGeometry(48, 4.0, 8.8), '#e2e6eb', mddA, mddB, mddH - 2.4);
  put(solid, new THREE.BoxGeometry(48.6, 1.0, 9.2), '#d9481e', mddA, mddB, mddH - 0.1);
  put(metal, new THREE.BoxGeometry(11, 2.4, 6.6), '#e2a814', mddA, mddB, mddH - 5.2);
  addLatticeMast(mddA - 36, mddB - 32, 14.0, LED, iLake - 150, false);
  casters.push({ x: place(mddA, mddB).x, z: place(mddA, mddB).z, r: 26, top: place(mddA, mddB).y + mddH });

  // ============================================================================================
  // 7. APRON FLOODLIGHT LATTICE MASTS & ROGERS DRY LAKEBED FINISH TIMING / TELEMETRY COMPLEX
  // ============================================================================================
  // Replace plain sticks with full steel lattice floodlight masts along the apron!
  for (let a = fld.apron.a0 + 20; a < fld.apron.a1; a += 83) {
    const s = THREE.MathUtils.clamp(route.startA - a, 0, route.rampLen);
    addLatticeMast(a, fld.apron.b1 - 3, 12.5, SODIUM, s);
    addLatticeMast(a + 41, fld.apron.b0 - 4, 12.5, SODIUM, s);
  }

  // Rogers Dry Lakebed Runway 36 high-visibility orange/white edge marker cones/barrels (every 85 m at ±51 m for rich speed cues!)
  for (let i = iLake + 40; i < track.count - 30; i += 85) {
    for (const s of [-1, 1]) {
      const p = track.pointAt(i, s * (HALF + 5.2));
      putWorld(solid, new THREE.ConeGeometry(0.95, 1.85, 8), '#ec5a16', p.x, p.z, 0.92, 0);
      putWorld(solid, new THREE.CylinderGeometry(0.58, 0.72, 0.45, 8), '#f0f2f5', p.x, p.z, 1.05, 0);
    }
  }

  // Monumental Lakebed Finish Timing & Flight-Test Telemetry Complex (safely at ±64..82 m outside HALF = 45.72 m!)
  const finA = f.of(fin.x, fin.z);
  const sideA = f.of(fin.x + finDir.dz, fin.z - finDir.dx);
  const fwdA = f.of(fin.x + finDir.dx, fin.z + finDir.dz);
  const side = [sideA[0] - finA[0], sideA[1] - finA[1]];
  const fwd = [fwdA[0] - finA[0], fwdA[1] - finA[1]];
  const finHdg = Math.atan2(finDir.dx, finDir.dz);

  // 4 lattice floodlight towers flanking the chequered lakebed finish band
  for (const k of [-1, 1]) {
    for (const along of [-10, 18]) {
      const ma = finA[0] + side[0] * k * (HALF + 14) + fwd[0] * along;
      const mb = finA[1] + side[1] * k * (HALF + 14) + fwd[1] * along;
      addLatticeMast(ma, mb, 13.5, LED, track.finishS);
    }
  }

  // Twin Elevated Steel-Truss Flight-Test Timing Towers + Illuminated `FINISH · ROGERS DRY LAKE` Boards (at ±66 m!)
  for (const k of [-1, 1]) {
    const tx = fin.x + finDir.dz * k * (HALF + 21);
    const tz = fin.z - finDir.dx * k * (HALF + 21);
    // Steel truss stilts + elevated observation timing booth
    for (const ox of [-2.4, 2.4]) {
      for (const oz of [-2.4, 2.4]) {
        putWorld(metal, new THREE.BoxGeometry(0.32, 9.5, 0.32).translate(ox, 4.75, oz), '#8a9099', tx, tz, 0, finHdg);
      }
    }
    putWorld(metal, new THREE.BoxGeometry(6.8, 0.45, 6.8), '#4d535c', tx, tz, 9.5, finHdg);
    putWorld(solid, new THREE.BoxGeometry(5.8, 3.6, 5.8), '#d6d9de', tx, tz, 11.5, finHdg);
    putWorld(glass, new THREE.BoxGeometry(6.0, 1.7, 6.0), '#8fe8d0', tx, tz, 11.8, finHdg);
    // Red/white checkered aviation roof cap
    putWorld(solid, new THREE.BoxGeometry(6.4, 0.65, 6.4), '#d22d24', tx, tz, 13.6, finHdg);
    // Backlit `FINISH · ROGERS DRY LAKE` board facing oncoming racers!
    putSignWorld(12.5, 4.6, [0, 7], '-z', tx - finDir.dx * 3.15, tz - finDir.dz * 3.15, 7.2, finHdg);
    mastLamps.push(new THREE.Vector3(tx, ground(tx, tz) + 15.2, tz));
    // Mobile NASA / USAF Telemetry Command Trailer + Standby Rescue Fire Truck parked safely at ±82..94 m
    const vx = fin.x + finDir.dz * k * (HALF + 35) - finDir.dx * 10;
    const vz = fin.z - finDir.dx * k * (HALF + 35) - finDir.dz * 10;
    putWorld(solid, new THREE.BoxGeometry(3.4, 3.2, 11.5), k < 0 ? '#e8ecf2' : '#cfd3c8', vx, vz, 2.1, finHdg);
    putWorld(solid, new THREE.BoxGeometry(3.5, 0.65, 11.6), k < 0 ? '#164a96' : '#d69c18', vx, vz, 2.2, finHdg);
    putWorld(solid, new THREE.BoxGeometry(3.1, 0.75, 10.8), '#262930', vx, vz, 0.48, finHdg);
    // Roof telemetry dish & whip mast on command van
    putWorld(metal, new THREE.CylinderGeometry(1.4, 0.3, 0.7, 12).rotateX(0.55), '#eceff2', vx, vz, 4.4, finHdg);
    putWorld(metal, new THREE.CylinderGeometry(0.08, 0.12, 5.2, 6), '#c0c5cc', vx - finDir.dx * 3.5, vz - finDir.dz * 3.5, 6.2, finHdg);
    lights.push({ x: vx - finDir.dx * 3.5, y: ground(vx, vz) + 9.0, z: vz - finDir.dz * 3.5, color: RED, size: 1.9, anim: 2.0 + (k > 0 ? 0.5 : 0) });
    // Standby lime-yellow Lakebed Crash/Recovery Truck parked behind the command van!
    const rx = fin.x + finDir.dz * k * (HALF + 44) + finDir.dx * 14;
    const rz = fin.z - finDir.dx * k * (HALF + 44) + finDir.dz * 14;
    putWorld(solid, new THREE.BoxGeometry(3.2, 3.1, 9.6), '#c4df22', rx, rz, 1.9, finHdg + k * 0.25);
    putWorld(solid, new THREE.BoxGeometry(3.0, 0.85, 9.0), '#24272d', rx, rz, 0.55, finHdg + k * 0.25);
    lights.push({ x: rx, y: ground(rx, rz) + 3.7, z: rz, color: AMBER, size: 2.2, anim: 2.3 + (k > 0 ? 0.4 : 0) });
  }
  const finRadar = makeRadar(finA[0] + side[0] * (HALF + 21), finA[1] + side[1] * (HALF + 21), 13.9, 0.85);

  // ============================================================================================
  // 8. 3D MOJAVE DESERT JOSHUA TREES, CREOSOTE SCRUB & WEATHERED BOULDERS (outside airfield & playa)
  // ============================================================================================
  // Scatter authentic Mojave desert flora & sandstone boulders along the desert margins visible from the taxiway & runway!
  // Strictly kept: a < runway.length - 120 (off Rogers Dry Lake!), well clear of apron, taxiway, and runway!
  const floraCount = detail > 0 ? 280 : 140;
  const rockCount = detail > 0 ? 150 : 75;
  const nearCourse = (a: number, b: number) => {
    // Keep completely off runway (±75 m), apron, taxiway corridor, solar farm, fuel farm, test buildings, and dry lakebed
    if (a > L - 140 || a < -250) return true;
    if (Math.abs(b) < 78) return true;
    if (a > fld.apron.a0 - 90 && a < fld.apron.a1 + 90 && b > fld.apron.b0 - 80 && b < fld.apron.b1 + 290) return true;
    if (Math.abs(b - fld.taxiway) < 55 && a > -120 && a < fld.apron.a0 + 100) return true;
    if (a > -120 && a < 210 && b > -20 && b < fld.taxiway + 60) return true;
    if (a > solarA - 30 && a < solarA + 250 && b < solarB + 30 && b > solarB - 140) return true;
    if (Math.hypot(a - fuelA, b - fuelB) < 75) return true;
    if (Math.hypot(a - arffA, b - arffB) < 60) return true;
    if (Math.hypot(a - hhA, b - hhB) < 60) return true;
    if (Math.hypot(a - bhA, b - bhB) < 70) return true;
    if (Math.hypot(a - mddA, b - mddB) < 90) return true;
    if (a > 4100 && b > 140 && b < 550) return true;
    return false;
  };

  for (let i = 0; i < floraCount; i++) {
    const a = -180 + r() * (L - 50);
    const sideSign = r() < 0.5 ? -1 : 1;
    const b = sideSign * (86 + r() * 340);
    if (nearCourse(a, b)) continue;
    const isJoshua = r() < 0.42;
    if (isJoshua) {
      // Mojave Joshua Tree (Yucca brevifolia): gnarled bark trunk + 2–3 upturned branches + spiky dark-olive yucca crowns
      const th = 3.2 + r() * 3.4;
      const yaw = r() * Math.PI * 2;
      put(solid, new THREE.CylinderGeometry(0.18, 0.30, th, 6), '#6b5742', a, b, th / 2, yaw);
      // Top crown
      put(foliage, new THREE.DodecahedronGeometry(0.95 + r() * 0.35, 0).scale(1, 0.78, 1), '#3e5232', a, b, th + 0.35, yaw);
      // 2 upturned side arms
      for (let arm = 0; arm < 2; arm++) {
        const ang = yaw + arm * 2.5 + r() * 0.8;
        const armY = th * (0.48 + arm * 0.18);
        const armL = 1.1 + r() * 0.8;
        put(solid, new THREE.CylinderGeometry(0.13, 0.18, armL, 5).rotateZ(0.75).rotateY(ang).translate(Math.cos(ang) * 0.45, armY + 0.35, Math.sin(ang) * 0.45), '#68543f', a, b, 0);
        put(foliage, new THREE.DodecahedronGeometry(0.72 + r() * 0.25, 0).translate(Math.cos(ang) * 0.92, armY + 0.88, Math.sin(ang) * 0.92), '#384c2c', a, b, 0);
      }
    } else {
      // Mojave Creosote & Desert Sagebrush clump
      const rad = 0.9 + r() * 1.1;
      const shade = 0.85 + r() * 0.3;
      put(foliage, new THREE.DodecahedronGeometry(rad, 0).scale(1.25, 0.62, 1.15), new THREE.Color(0.24 * shade, 0.29 * shade, 0.17 * shade), a, b, rad * 0.32, r() * 6);
    }
  }

  for (let i = 0; i < rockCount; i++) {
    const a = -200 + r() * (L - 30);
    const sideSign = r() < 0.5 ? -1 : 1;
    const b = sideSign * (90 + r() * 380);
    if (nearCourse(a, b)) continue;
    const sx = 1.4 + r() * 3.8, sy = 0.7 + r() * 2.0, sz = 1.4 + r() * 3.6;
    const rockTone = 0.42 + r() * 0.14;
    put(solid, new THREE.DodecahedronGeometry(1, 0).scale(sx, sy, sz), new THREE.Color(rockTone * 1.15, rockTone * 0.95, rockTone * 0.74), a, b, sy * 0.38, r() * 6);
  }

  // ============================================================================================
  // 9. BUILD MERGED MESHES & MATERIALS
  // ============================================================================================
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.04 });
  wallMat.name = 'airbase-buildings';
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.52 });
  metalMat.name = 'airbase-metal';
  const foliageMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0 });
  foliageMat.name = 'airbase-flora';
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
    [foliage, foliageMat, 'airbase-flora', true],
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

  // Assign shared metal material to animated radars & solid material to windsocks
  for (const rn of radarNodes) {
    rn.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.material = metalMat;
        m.castShadow = shadows;
      }
    });
    group.add(rn);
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

  return {
    group,
    nightEmissive,
    update(time: number) {
      towerRadar.rotation.y = time * 1.15;
      finRadar.rotation.y = -time * 0.9;
      windsocks.forEach((ws, idx) => {
        ws.rotation.y = heading + 0.55 + Math.sin(time * 1.3 + idx * 1.9) * 0.14;
        ws.rotation.z = Math.sin(time * 3.4 + idx * 2.1) * 0.05;
      });
    },
  };
}
