import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import { EDWARDS_FIELD, EDWARDS_ROUTE, edwardsFrame, edwardsHeight } from '../track/courseDesign';
import { claddingMaterial, panelCoordinates, type Finish } from './airfieldCladding';
import { apronMasts, flightLine, hangar, operations, research, sunshade, workshops } from './airfieldSites';
import { equipment, fireStation, fuelFarm, jetBays, observationPost, parkedEquipment, parkedTransform, type Parked } from './airfieldParking';
import { accessDock, airHandler, boardingStand, extinguisher, fighterShade, fuelDepot, guardSignal, hallFrame,
  observationCabin, ribbon, serviceWall, shopDoor, towerGallery, transom, type Fitting } from './airfieldFrames';
import { flagCloth, flagFace, foldFlag, windBearing, windSleeve } from './airfieldWind';
import { LIFT_SLAB } from './airbasePavement';
import { AMBER, WHITE, papiSlope, type AirbaseLight } from './airfieldLights';
import { addServiceVehicles } from './airfieldService';
import { buildAirbaseScrub, desertGrowth, scrubPlants } from './airbaseScrub';
import { cullStructure } from './groundCull';
import { mergedBounds } from './sceneryBounds';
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

export interface StructureEnv {
  track: Track;
  quality: SceneryQuality;
  place: (a: number, b: number, up?: number) => THREE.Vector3;
  ground: (x: number, z: number) => number;
  heading: number;
  lane: number;
  vehicles?: readonly Parked[];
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
  update: (time: number, eye?: THREE.Vector3) => void;
}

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
  // Reuse each primitive's indices. The same light housing is placed
  // hundreds of times. Copy only what will be transformed at each site.
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position.clone());
  g.setAttribute('normal', geo.attributes.normal.clone());
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  if (geo.index) g.setIndex(geo.index);
  else g.setIndex(new THREE.BufferAttribute(Uint16Array.from({ length: n }, (_, i) => i), 1));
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
  for (let i = 0; i < p.count; i++) p.setZ(i, (i % (count + 1)) % 2 ? 0.008 : 0);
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
 * - Row 6: Hangar numbers (`1820`, `1870`) and the flag at Base Operations
 * - Row 7: `ARFF STATION 1`, `CAUTION JET BLAST`, `CONTROL`
 */
const ATLAS_COLS = 4, ATLAS_ROWS = 8, FLAG_COL = 2, FLAG_ROW = 6;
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

  flagFace(g, cw * FLAG_COL, ch * FLAG_ROW, cw, ch);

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

  // Merge by finish. Add one batch for the large wall surfaces at medium and above.
  const solid: THREE.BufferGeometry[] = [];
  const metal: THREE.BufferGeometry[] = [];
  const lit: THREE.BufferGeometry[] = [];
  const litCool: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const signs: THREE.BufferGeometry[] = [];
  const panels: THREE.BufferGeometry[] = [];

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

  const clad = (
    finish: Finish, geo: THREE.BufferGeometry, color: THREE.ColorRepresentation,
    a: number, b: number, up: number, yaw = 0,
  ) => {
    const g = colored(geo, color);
    if (yaw) g.rotateY(yaw);
    if (detail) panelCoordinates(g, a, b, up, finish);
    const p = place(a, b, up);
    g.rotateY(heading).translate(p.x, p.y, p.z);
    const list = detail ? panels : finish === 'render' ? solid : metal;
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
  const addLatticeMast = (a: number, b: number, h: number, lampColor: THREE.Color, s: number) => {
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
    lamps.push({ position: place(a, b, h + 1.1), color: lampColor.clone(), s });
  };

  // ============================================================================================
  // 1. FLIGHT-LINE HANGARS (6 architectural flight-test hangars: 1200, 1400, 1600, 1800, 1820, 1870)
  // ============================================================================================
  // Both rows of hangars have a barrel roof, a glazed strip under the eaves and vents in the gables.
  // All the parts go into the same two batches as the shell. The side windows reflect the sky, unlit.
  const hangarEnds = (a: number, b: number, w: number, d: number, h: number, rise: number, paint: THREE.Color) => {
    clad('roof', vault(d / 2 + 0.5, rise, w + 1.4), '#666b72', a, b, h);
    for (const s of [-1, 1]) {
      const end = a + s * (w / 2);
      const yaw = s < 0 ? Math.PI : 0;
      const gable = new THREE.CircleGeometry(1, 16, 0, Math.PI).scale(d / 2, rise - 0.62, 1);
      clad('sheet', gable, paint.clone().multiplyScalar(0.84), end + s * 0.78, b, h, yaw);
      put(metal, new THREE.BoxGeometry(d + 0.95, 0.64, 1.16), '#444f5b', end + s * 0.38, b, h - 0.1);
      clad('sheet', siding(d, h - 2, detail), paint, end + s * 0.09, b, h / 2 + 0.7, yaw);
      clad('render', new THREE.BoxGeometry(d + 0.24, 2.1, 0.52), '#898377', end, b, 0.72);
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
      clad('sheet', new THREE.PlaneGeometry(5, 4.6), '#515964', end + s * 0.37, door, 2.3, yaw);
      put(metal, new THREE.BoxGeometry(5.7, 0.42, 1.1), '#363d46', end + s * 0.56, door, 4.75);
      for (const dx of [-5.4, 5.4]) {
        put(metal, new THREE.PlaneGeometry(7.5, 2.6), '#404956', end + s * 0.94, b + dx, h + 3, yaw);
        if (detail) for (const y of [2.5, 3.5])
          put(solid, new THREE.PlaneGeometry(7.5, 0.2), '#9a9993', end + s * 1.04, b + dx, h + y, yaw);
      }
    }
  };

  // Use the actual slab as the datum for exterior equipment. The surrounding
  // soil and its bilinear height are different from the grade of the concrete.
  const finishes = { metal, concrete: solid, glass, light: lit };
  function fitting(a: number, b: number, light?: { level: number; s: number }, cool = false): Fitting {
    const lift = edwardsHeight(a) + LIFT_SLAB - at(a, b, 0).y;
    return (finish, geometry, color) => {
      if (finish === 'light' && light) {
        geometry.computeBoundingBox();
        const p = geometry.boundingBox!.getCenter(new THREE.Vector3());
        const position = p.applyAxisAngle(THREE.Object3D.DEFAULT_UP, heading).add(at(a, b, lift));
        lamps.push({ position, color: LED.clone().multiplyScalar(light.level), s: light.s });
      }
      put(cool && finish === 'light' ? litCool : finishes[finish], geometry, color, a, b, lift);
    };
  }
  const fall = (fld.lake - fld.top) / L;
  function turn(put: Fitting, yaw: number): Fitting {
    return (kind, geometry, color) => put(kind, geometry.rotateY(yaw), color);
  }

  const { width: HW, depth: HD, height: HH } = hangar;
  const hangarB = hangar.front + HD / 2;
  const hangarCells: SignCell[] = [[0, 5], [1, 5], [2, 5], [3, 5], [0, 6], [1, 6]];

  for (const [k, { a, tone, open }] of flightLine.entries()) {
    const wallCol = new THREE.Color(tone * 1.07, tone * 1.01, tone * 0.91);
    const trimCol = '#2a3b52';
    const front = hangar.front;

    if (open) {
      const depth = hangar.bayDepth, back = front + depth;
      clad('sheet', new THREE.BoxGeometry(HD - depth, HH + 0.2, HW), wallCol, a, back + (HD - depth) / 2, HH / 2 - 0.1);
      for (const s of [-1, 1]) {
        clad('sheet', new THREE.BoxGeometry(depth + 0.2, HH + 0.2, 8), wallCol, a + s * (HW / 2 - 4), front + depth / 2, HH / 2 - 0.1);
      }
      clad('sheet', new THREE.BoxGeometry(depth + 0.6, 3.8, HW), wallCol, a, front + depth / 2, HH - 1.9);
      clad('sheet', new THREE.BoxGeometry(0.6, HH - 4.0, HW - 16), '#5d6268', a, back, (HH - 4.4) / 2);
      transom(fitting(a, back - 0.29), 76.5, 12.6, 1.65, 18, k, detail);
      hallFrame(fitting(a, front, undefined, true), depth, detail);
      for (const s of [-1, 1]) {
        const dock = a + s * 26;
        accessDock(fitting(dock, front + 12), fall, detail);
        // Each source represents one bank of high-bay lamps. The emitter
        // sits just below the diffuser, clear of its shadow.
        const z = a + s * 17;
        const station = THREE.MathUtils.clamp(route.startA - z, 0, route.rampLen);
        lamps.push({ position: place(z, front + 15.7, 13.24), color: LED.clone().multiplyScalar(0.44), s: station });
      }

      // Stacked sliding door leaves tucked into left/right pockets
      for (const s of [-1, 1]) {
        clad('sheet', new THREE.BoxGeometry(2.2, HH - 4.0, 9.5), '#464b54', a + s * (HW / 2 - 4.5), hangarB - HD / 2 - 0.5, (HH - 4.0) / 2);
      }
    } else {
      // Closed hangar shell + recessed multi-leaf corrugated blast doors with vertical seams & transom windows
      clad('sheet', new THREE.BoxGeometry(HD, HH + 0.4, HW), wallCol, a, hangarB, HH / 2 - 0.2);
      put(metal, new THREE.BoxGeometry(0.9, HH - 4.2, HW * 0.84), '#3d424b', a, hangarB - HD / 2 - 0.35, (HH - 4.2) / 2);
      // Steel sliding leaves with dark kick plates and mullions continuing across the glazing.
      for (let j = 0; j < 8; j++) {
        clad('sheet', siding(9.8, 11.3, detail), j % 3 === 1 ? '#757f89' : '#6d7885', a + (j - 3.5) * 10, front - 0.9, 6.55, -Math.PI / 2);
        if (j) put(metal, new THREE.BoxGeometry(0.64, HH - 4.2, 0.35), '#333941', a + (j - 4) * 10, front - 0.93, (HH - 4.2) / 2);
      }
      transom(fitting(a, front - 0.99), 79.6, HH - 5.44, 1.72, 24, k, detail);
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
    clad('render', new THREE.BoxGeometry(44, 7.5, 11), '#8f897d', a + annexSide * (HW / 2 + 5.5), hangarB + 4, 3.45);
    put(solid, new THREE.BoxGeometry(44.6, 0.7, 11.6), trimCol, a + annexSide * (HW / 2 + 5.5), hangarB + 4, 7.3);
    const annex = fitting(a + annexSide * (HW / 2 + 5.5), hangarB - 18);
    ribbon(annex, 7.8, 4.9, 1.5, k, detail);
    shopDoor(annex, detail);
    for (const y of [2.1, 5.3]) for (const x of [-11, -1, 9, 19]) {
      put(metal, new THREE.PlaneGeometry(8, 1.55), '#344755', a + annexSide * (HW / 2 + 11.1), hangarB + x, y, annexSide * Math.PI / 2);
    }

    // Barrel-vaulted hangar roof with proud arched external steel ribs & central ventilation monitor
    hangarEnds(a, hangarB, HW, HD, HH, 8.2, wallCol);
    serviceWall(turn(fitting(a, hangarB + HD / 2), Math.PI), HW, HH, detail, true);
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
  const { a: towerA, b: towerB } = operations, TOWER = 44;
  // Multi-tier Base Operations building at tower foot
  clad('render', new THREE.BoxGeometry(30, 10.3, 46), '#8b867b', towerA, towerB + 14, 4.85);
  put(solid, new THREE.BoxGeometry(31, 1.1, 47), '#24364e', towerA, towerB + 14, 10.2);
  for (const s of [-1, 1]) {
    const upper = fitting(towerA + 14 * s, towerB - 1);
    ribbon(upper, 14, 6.8, 1.89, 6 + s, detail);
    ribbon(fitting(towerA + 17 * s, towerB - 1), 8, 2.58, 1.74, 9 + s, detail);
    shopDoor(fitting(towerA + 10 * s, towerB - 1), detail);
    const flank = turn(fitting(towerA + 23 * s, towerB + 14), s * Math.PI / 2);
    for (const y of [2.58, 6.8]) ribbon(flank, 24, y, 1.7, 11 + s + Math.floor(y), detail);
  }
  // Tapered shaft with four structural ribs
  clad('render', new THREE.BoxGeometry(10.5, 16, 10.5), '#9b968a', towerA, towerB, 8);
  clad('render', new THREE.BoxGeometry(8.6, TOWER - 16, 8.6), '#a8a397', towerA, towerB, 16 + (TOWER - 16) / 2);
  for (const s of [-1, 1]) {
    put(solid, new THREE.BoxGeometry(1.1, TOWER - 2, 1.6), '#76726a', towerA + s * 4.5, towerB, (TOWER - 2) / 2);
    put(solid, new THREE.BoxGeometry(1.6, TOWER - 2, 1.1), '#76726a', towerA, towerB + s * 4.5, (TOWER - 2) / 2);
  }
  // Sub-cab equipment gallery & cantilevered observation catwalk with steel handrail ring
  put(solid, new THREE.CylinderGeometry(8.8, 6.8, 3.8, 8), '#6b7078', towerA, towerB, TOWER - 1.5);
  put(metal, new THREE.CylinderGeometry(10.2, 10.0, 0.55, 8), '#464b54', towerA, towerB, TOWER + 0.5);
  towerGallery((finish, g, c) => put(finishes[finish], g, c, towerA, towerB), TOWER, detail);
  put(glass, new THREE.CylinderGeometry(9.4, 7.6, 5.8, 8), '#9ef0d6', towerA, towerB, TOWER + 3.8);
  // Deep overhanging slanted brow roof + rooftop communications deck
  put(metal, new THREE.CylinderGeometry(10.8, 10.2, 1.1, 8), '#343840', towerA, towerB, TOWER + 7.2);
  put(solid, new THREE.CylinderGeometry(5.6, 6.2, 1.8, 8), '#8a8e94', towerA, towerB, TOWER + 8.6);
  // White geodesic weather radome on tower roof + tall antenna mast
  put(solid, new THREE.SphereGeometry(2.1, 14, 10), '#ebedf0', towerA - 2.6, towerB + 2.2, TOWER + 10.2);
  put(metal, new THREE.CylinderGeometry(0.14, 0.24, 9.5, 8), '#c5cad0', towerA + 2.8, towerB, TOWER + 14.0);
  put(metal, new THREE.BoxGeometry(3.2, 0.14, 0.14), '#c5cad0', towerA + 2.8, towerB, TOWER + 16.5);
  casters.push({ x: place(towerA, towerB).x, z: place(towerA, towerB).z, r: 9, top: place(towerA, towerB).y + TOWER + 10 });
  mastLamps.push(at(towerA + 2.8, towerB, TOWER + 18.8));
  // Double white flash, then green half a turn later. Sit above the
  // equipment room, away from the radome. Leave a gap between the whites.
  const beaconB = towerB - 4.62;
  put(metal, new THREE.CylinderGeometry(0.26, 0.53, 2.63, 10), '#565d66', towerA, beaconB, TOWER + 10.74);
  put(metal, new THREE.CylinderGeometry(0.72, 0.72, 0.32, 12), '#373f48', towerA, beaconB, TOWER + 12.16);
  put(metal, new THREE.CylinderGeometry(0.39, 0.41, 0.45, 12), '#abc2bc', towerA, beaconB, TOWER + 12.54);
  for (const anim of [5, 5.13, 5.5]) {
    lights.push({ ...place(towerA, beaconB, TOWER + 12.98), color: anim === 5.5 ? GREEN : WHITE, size: 10, anim });
  }

  // ============================================================================================
  // 3. FLIGHT-LINE SUNSHADES, JET BLAST DEFLECTORS & GROUND SUPPORT EQUIPMENT (GSE)
  // ============================================================================================
  // Each tyre, shell and shadow refers to the same footprint and grade.
  // The tanker's long axis used to be local Z. All five now face -X.
  const positions = env.vehicles ?? parkedEquipment(lane);
  const simple = quality.surfaceDetail ? addServiceVehicles(group, positions, LIFT_SLAB, shadows) : positions;
  for (const vehicle of simple) {
    const { type } = vehicle;
    const root = parkedTransform(vehicle, LIFT_SLAB);
    const part = (bucket: THREE.BufferGeometry[], shape: THREE.BufferGeometry, colour: string,
      x = 0, y = 0, z = 0) => {
      bucket.push(colored(shape, colour).translate(x, y, z).applyMatrix4(root));
    };
    if (type === 'Rescue') {
      part(solid, new THREE.BoxGeometry(9.8, 3.1, 3.2), '#c4df22', 0, 1.9);
      part(glass, new THREE.BoxGeometry(1.6, 1.3, 3.16), '#1c2832', -4.4, 2.5);
      part(solid, new THREE.BoxGeometry(9.2, 0.85, 3.0), '#24272d', 0, 0.55);
    } else if (type === 'Tanker') {
      part(solid, new THREE.BoxGeometry(3.2, 2.7, 2.6), '#e6e8ec', -5.7, 1.55);
      part(glass, new THREE.BoxGeometry(0.2, 1.1, 2.4), '#2b3c46', -7.25, 2.1);
      part(metal, new THREE.CylinderGeometry(1.35, 1.35, 9.2, 14).rotateZ(Math.PI / 2), '#e5e7eb', 0.6, 2.1);
      part(solid, new THREE.CylinderGeometry(1.38, 1.38, 1.2, 14).rotateZ(Math.PI / 2), '#d62822', 0.6, 2.1);
      part(solid, new THREE.BoxGeometry(10.5, 0.9, 2.6), '#2d3138', 0, 0.65);
    } else if (type === 'Tug') {
      part(solid, new THREE.BoxGeometry(3.8, 1.25, 1.9), '#e2a814', 0, 0.75);
      part(glass, new THREE.BoxGeometry(1.5, 0.85, 1.65), '#252930', -0.3, 1.65);
      part(metal, new THREE.BoxGeometry(3.4, 0.12, 0.12), '#c8ccd0', -3.5, 0.45);
    } else if (type === 'Cart') {
      part(solid, new THREE.BoxGeometry(2.6, 1.35, 1.45), '#df6c18', 0, 0.85);
      part(solid, new THREE.BoxGeometry(2.2, 0.32, 1.35), '#e8eaee', 0, 1.62);
    } else {
      part(solid, new THREE.BoxGeometry(5.2, 1.9, 2.3), '#e6a814', 0, 1.15);
      part(glass, new THREE.BoxGeometry(2.6, 0.85, 2.1), '#1f2e38', 0, 2.25);
    }
    const { track: halfTrack, radius, axles } = equipment[type];
    const tyre = new THREE.CylinderGeometry(radius, radius, 0.72 * radius, 8).rotateX(Math.PI / 2);
    for (const x of axles) for (const z of [-halfTrack, halfTrack]) part(solid, tyre, '#232629', x, radius, z);
  }


  // Parked jets stand at a = apron.a0 + 33 + k * 66 (k = 0..9 except 4), b = lane + 78.
  for (const k of jetBays) {
    const a = fld.apron.a0 + 33 + k * 66;
    const b = lane + 78;
    if (k < sunshade.bays) fighterShade(fitting(a, lane + sunshade.offset, { level: 50 / 255, s: route.rampLen }), fall, detail);
    boardingStand(fitting(a + 9.2, b - 3.2), detail);
    extinguisher(fitting(a - 11.5, b + 5), detail);
  }

  // Flagpole plaza beside Base Operations.
  const fpA = fld.apron.a0 + 395, fpB = fld.apron.b1 + 1;
  put(metal, new THREE.CylinderGeometry(0.12, 0.22, 22 + EMBED, 8), '#dcdfe4', fpA, fpB, (22 - EMBED) / 2);
  for (const up of [19.11, 21.49]) {
    put(metal, new THREE.CylinderGeometry(0.171, 0.171, 0.11, 12), '#9a9383', fpA, fpB, up);
  }
  put(metal, new THREE.SphereGeometry(0.175, 12, 8), '#c3b79d', fpA, fpB, 22.04);

  // ============================================================================================
  // 4. SUPPORT CAMPUS, FUEL FARM & FIRE STATION
  // ============================================================================================
  // Detailed engineering offices & workshops behind the hangars (tiered roofs, AC units, window ribbons)
  for (const [i, { a, b, w, d, h, tone }] of workshops.entries()) {
    const front = b - d / 2;
    clad('render', new THREE.BoxGeometry(d, h + 0.2, w), new THREE.Color(tone * 1.08, tone * 1.02, tone * 0.92), a, b, h / 2 - 0.1);
    clad('render', new THREE.BoxGeometry(d + 0.14, 0.79, w + 0.14), '#857d74', a, b, 0.2);
    put(solid, new THREE.BoxGeometry(d + 0.6, 0.7, w + 0.6), '#2a384c', a, b, h + 0.2);
    put(solid, new THREE.BoxGeometry(d - 0.3, 0.08, w - 0.3), '#626668', a, b, h + 0.57);
    const door = fitting(a, front);
    shopDoor(door, detail);
    const width = w / 2 - 6.4;
    for (const s of [-1, 1]) {
      const side = fitting(a + s * (3.2 + width / 2), front);
      ribbon(side, width, 2.58, 1.74, 3 * i + 2 + s, detail);
      if (h > 9) ribbon(side, width, h - 3.2, 1.56, i + 6 + s, detail);
      const flank = turn(fitting(a + w / 2 * s, b), s * Math.PI / 2);
      ribbon(flank, d * 0.69, 2.58, 1.74, 5 + i + s, detail);
      if (h > 9) ribbon(flank, d * 0.69, h - 3.2, 1.56, i + 2 + s, detail);
    }
    airHandler(fitting(a + (i % 3 - 1) * 5, b), h + 0.61, detail);
  }

  // The fire station backs onto the desert, with four sectional bay doors
  // facing the service driveway. Bury the slab below the grade at both ends.
  const { a: arffA, b: arffB } = fireStation;
  const face = arffB - 14;
  const bay = (a: number, out: number, up: number, width: number, depth: number, height: number,
    colour: string, list = metal) => put(list, new THREE.BoxGeometry(depth, height, width), colour, arffA + a, face - out, up);
  bay(0, -14, 4.3, 44, 28, 8.9, '#ada698', solid);
  bay(0, -14, 0.38, 44.24, 28.24, 1.08, '#75746e', solid);
  bay(0, -14, 8.51, 44.92, 28.92, 0.28, '#4b443f');
  bay(0, -14, 9.08, 45.12, 29.12, 0.91, '#9b2e27');
  bay(0, -14, 9.55, 45.22, 29.22, 0.12, '#bdb5a6');
  bay(0, -14, 9.59, 44.74, 28.74, 0.09, '#6a6a63');
  // Mount the enamel sign between the door hoods and the fascia.
  bay(0, 0.21, 7.04, 14.36, 0.55, 2.48, '#554f49');
  putSign(14, 2.2, [1, 7], '-x', arffA, face - 0.515, 7.04);
  for (const a of [-15, -5, 5, 15]) {
    bay(a, 0.126, 2.7, 7.32, 0.23, 5.48, '#292727');
    bay(a, 0.233, 2.69, 6.95, 0.11, 5.25, '#a02924');
    bay(a, 0.395, 5.56, 7.6, 0.94, 0.17, '#68635d');
    bay(a, 0.639, 5.438, 5.24, 0.23, 0.074, '#fff4df', lit);
    lamps.push({ position: at(arffA + a, face - 0.639, 5.438), color: LED.clone().multiplyScalar(28 / 255), s: 1469 - a });
    bay(a, 0.314, 3.608, 6.52, 0.072, 0.716, '#242529');
    for (let j = 0; j < 6; j++) {
      const x = a + (j - 2.5) * 1.07;
      bay(x, 0.342, 3.608, 0.966, 0.07, 0.56, '#d5e5de', lit);
    }
    if (detail) for (let j = 1; j <= 8; j++) {
      if (j === 6) continue;
      const fold = new THREE.PlaneGeometry(6.9, 0.053).rotateX(-0.39).rotateY(-Math.PI / 2);
      put(metal, fold, '#7e2822', arffA + a, face - 0.299, j * 0.59);
    }
    for (const side of [-1, 1]) {
      const x = a + side * 3.67;
      bay(x, 0.265, 2.7, 0.22, 0.57, 5.58, '#86827b');
      if (detail) {
        put(metal, new THREE.CylinderGeometry(0.104, 0.12, 1.47, 8), '#e3a710', arffA + x, face - 0.946, 0.668);
        put(metal, new THREE.CylinderGeometry(0.107, 0.11, 0.132, 8), '#cfccc0', arffA + x, face - 0.946, 1.161);
      }
    }
  }
  for (const side of [-1, 1]) {
    // Ribs above the blockwork, eave gutters, a man door and downpipe.
    clad('sheet', siding(27.9, 7.44, detail), '#c2bbae', arffA + side * 22.04, arffB, 4.67, side < 0 ? Math.PI : 0);
    bay(side * 20.36, 0.14, 1.12, 1.48, 0.35, 2.42, '#353939');
    bay(side * 20.36, 0.29, 1.13, 1.18, 0.12, 2.23, '#716f70');
    bay(side * 20.36, 0.36, 1.61, 0.82, 0.06, 0.75, '#42636e', glass);
    bay(side * 20.36, 0.374, 2.37, 1.92, 1.34, 0.13, '#5a5550');
    bay(side * 21.672, 0.16, 4.15, 0.21, 0.32, 8.6, '#726e6b');
    bay(side * 12.6, -0.13, 7.16, 9.23, 0.32, 0.84, '#3b4042');
    for (let j = 0; j < 6; j++) bay(side * (8.84 + 1.5 * j), 0.026, 7.16, 1.34, 0.05, 0.64, '#86a1a5', glass);
    bay(side * 9.4, -13, 10.06, 3.6, 6.6, 0.91, '#8d9090');
    bay(side * 9.4, -13, 10.53, 3.72, 6.72, 0.13, '#bfc1ba');
  }
  // The hose-drying tower rises through the roof. Recess the windows between piers.
  bay(18, -18, 12.05, 6.5, 6.5, 5.22, '#9c9387', solid);
  bay(18, -18, 14.44, 6.8, 6.8, 0.31, '#716f69');
  bay(18, -18, 15.6, 6.36, 6.36, 2.14, '#71a5a6', glass);
  for (const sign of [-1, 1]) for (const x of [-3.16, -1.59, 0, 1.59, 3.16]) {
    bay(18 + x, -18 + sign * 3.18, 15.6, 0.14, 0.24, 2.16, '#3f4a4f');
    if (Math.abs(x) < 3) bay(18 + sign * 3.18, -18 + x, 15.6, 0.24, 0.14, 2.16, '#3f4a4f');
  }
  bay(18, -18, 16.76, 7.26, 7.26, 0.54, '#912e25');
  roofLamps.push(at(arffA + 18, arffB + 4, 17.6));

  casters.push({ x: place(arffA, arffB).x, z: place(arffA, arffB).z, r: 24, top: place(arffA, arffB).y + 17 });

  const { a: fuelA, b: fuelB } = fuelFarm;
  fuelDepot(fitting(fuelA, fuelB, { level: 10 / 255, s: 2009 }), detail);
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

  // The observation hut and its access stairs are on the apron side of the
  // parallel taxiway. Keep a clear view across 04R's approach.
  const { a: rsuA, b: rsuB } = observationPost;
  observationCabin(fitting(rsuA, rsuB), detail);
  const [mx, mz] = f.at(rsuA + 1.8, rsuB + 2);
  mastLamps.push(new THREE.Vector3(mx, edwardsHeight(rsuA) + LIFT_SLAB + 13.65, mz));
  // Preserve a range in each merged batch for the lamp-depth bake.
  // Everything after the hut is either away from the apron or part of
  // the lattice masts themselves. Their point source sits inside the legs.
  const lampEnd = (list: THREE.BufferGeometry[]) => list.reduce((n, g) => n + g.index!.count, 0);
  const solidEnd = lampEnd(solid), metalEnd = lampEnd(metal);
  addLatticeMast(rsuA - 18, rsuB + 8, 11.5, LED, 2669);

  // 5b. 4-unit PAPI beside 04R's aiming point, on the left: the inner unit 15 m from the edge, 9 m apart. Seen from
  // below the glide path all four show red. The inner one changes last.
  const axis = [-f.ax, -f.az] as const;
  // Keep the full row on the approach side of sign 14 at 304.8 m. Its
  // 2.25 m face intercepted the first projector on a three-degree descent.
  const papi = 295;
  for (let k = 0; k < 4; k++) {
    const pb = HALF + 15 + k * 9;
    put(metal, new THREE.BoxGeometry(1.4, 0.55, 0.9), '#d49a16', papi, pb, 0.65);
    for (const s of [-1, 1]) put(metal, post(0.13, 0.4), '#7a8088', papi, pb + 0.51 * s);
    put(metal, new THREE.BoxGeometry(1.32, 0.38, 0.11), '#2d3033', papi - 0.5, pb, 0.7);
    if (detail) {
      put(metal, new THREE.BoxGeometry(1.44, 0.038, 1.12), '#dcddd7', papi - 0.078, pb, 0.938);
      for (const db of [-0.4, 0, 0.4]) {
        put(metal, new THREE.CylinderGeometry(0.115, 0.12, 0.03, 10).rotateX(Math.PI / 2), '#655f54', papi - 0.56, pb + db, 0.72);
      }
    }
    lights.push({ ...place(papi - 0.62, pb, 0.72), color: RED, axis, split: papiSlope(k), size: 3.1, anim: 0 });
  }

  // Seat each warning lens on the roof or pole. Keep the glow above the
  // glass so a sprite cannot fail the depth test against its own mount.
  const warningLamp = (a: number, b: number, seat: number, top: number, amber = false) => {
    const height = top - seat - 0.15;
    put(metal, new THREE.CylinderGeometry(0.094, 0.144, height + 0.02, 10), '#525658', a, b, seat + height / 2 - 0.01);
    put(metal, new THREE.CylinderGeometry(0.075, 0.092, 0.122, 10), amber ? '#e5a027' : '#b82923', a, b, top - 0.093);
  };

  // 5c. BAK-12 Aircraft Arresting Gear Huts near both ends of Runway 04R/22L (a = 460 m & L - 460 m, b = ±64 m)
  for (const a of [460, L - 460]) {
    for (const s of [-1, 1]) {
      const b = s * (HALF + 19);
      put(solid, new THREE.BoxGeometry(5.5, 3.2, 7.2), '#d9a416', a, b, 1.6);
      put(solid, new THREE.BoxGeometry(5.7, 0.65, 7.4), '#1c1e22', a, b, 2.95);
      put(solid, new THREE.BoxGeometry(5.7, 0.5, 7.4), '#1c1e22', a, b, 0.45);
      warningLamp(a, b, 3.275, 3.55, true);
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
  warningLamp(310, -135, 14.5, 14.8);
  mastLamps.push(at(310, -135, 14.8));

  // 5f. Windsocks (lit, with the red light on top) at 04R's threshold and at the lakebed finish. (The segmented circles
  // around them went on 12-03: those belong to fields without a tower.)
  const windsocks: THREE.Vector3[] = [];
  const addWindsock = (a: number, b: number) => {
    put(metal, new THREE.CylinderGeometry(0.11, 0.15, 7.5 + EMBED, 12), '#d4d8dc', a, b, (7.5 - EMBED) / 2);
    put(metal, new THREE.CylinderGeometry(0.155, 0.155, 0.198, 12), '#626b73', a, b, 7.4);
    warningLamp(a, b, 7.5, 8);
    windsocks.push(place(a, b, 7.4));
    lights.push({ ...place(a, b, 8.0), color: RED, size: 1.6, anim: 0 });
  };
  addWindsock(180, HALF + 42);
  addWindsock(L - 220, -(HALF + 42));

  // 5g. The alternating guard lights sit inboard of the hold signs, in the
  // same transverse line. Staggering them hid the lettering on approach.
  const legs = (p: THREE.Vector3, hdg: number, halfSpan: number, top: number) => {
    for (const x of [-halfSpan, halfSpan]) {
      putWorld(metal, post(0.11, top).translate(x, 0, 0), '#8a9098', p.x, p.z, 0, hdg);
    }
  };
  const iHold = iRunway - 125;
  for (const s of [-1, 1]) {
    const edge = track.pave[iHold] / 2;
    const p = track.pointAt(iHold, s * (edge + 7.7));
    const hdg = track.headingAt(iHold);
    // Red mandatory hold-short sign box (`04R-22L`)
    putWorld(metal, new THREE.BoxGeometry(3.8, 1.35, 0.35), '#181b20', p.x, p.z, 1.05, hdg);
    legs(p, hdg, 1.35, 0.42);
    putSignWorld(3.6, 1.2, [0, 4], '-z', p.x - Math.sin(hdg) * 0.20, p.z - Math.cos(hdg) * 0.20, 1.05, hdg);
    const wp = track.pointAt(iHold, s * (edge + 3.7));
    wp.y = ground(wp.x, wp.z);
    const approach = track.pointAt(iHold - 50);
    const bearing = Math.atan2(wp.x - approach.x, wp.z - approach.z);
    const aim = new THREE.Matrix4().makeRotationY(bearing).setPosition(wp);
    const seats = guardSignal((_, g, color) => metal.push(colored(g.applyMatrix4(aim), color)));
    seats.forEach((seat, i) => {
      const { x, y, z } = seat.applyMatrix4(aim);
      lights.push({ x, y, z, color: [8, 3.45, 0.22], axis: [-Math.sin(bearing), -Math.cos(bearing)], size: 3.6, anim: 2 + i * 0.5 });
    });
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
  const runwayLamp = (a: number, b: number, color: AirbaseLight['color'], reverse: AirbaseLight['color'], size: number) => {
    const p = place(a, b);
    const inset = a > L || crossesTaxiway(p);
    // addStrip flattens the junction onto the surveyed concrete plane.
    if (inset) p.y = edwardsHeight(a);
    metal.push(colored(inset ? insetLight : runwayLight, inset ? '#686866' : '#d9a416').translate(p.x, p.y, p.z));
    lights.push({ x: p.x, y: p.y + (inset ? 0.025 : 0.45), z: p.z, color, axis, reverse, size, anim: 0 });
  };
  const taxiLamp = (p: THREE.Vector3) => {
    metal.push(colored(taxiLight, '#2a4a82').translate(p.x, p.y, p.z));
    lights.push({ x: p.x, y: p.y + 0.38, z: p.z, color: BLUE, size: 1.7, anim: 0 });
  };
  // Runway edge every 200 ft, amber over the last 2,000 ft.
  for (let a = 0; a <= L; a += 60.96) {
    for (const side of [-1, 1]) runwayLamp(a, side * (HALF + 1.5), a > L - 609.6 ? AMBER : WHITE, a < 609.6 ? AMBER : WHITE, 2.3);
  }
  // Both ends show red to a departing aircraft and green on approach (FAA AIM 2-1-4).
  for (let k = -5; k <= 5; k++) {
    runwayLamp(L + 3, k * 8.2, RED, GREEN, 2.6);
    runwayLamp(-3, k * 8.2, GREEN, RED, 2.6);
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
  for (const { a: na, b: nb, w: nw } of research) {
    clad('sheet', new THREE.BoxGeometry(68, 22.4, nw), '#d4d6d9', na, nb, 10.8);
    put(solid, new THREE.BoxGeometry(69, 2.8, nw + 1.2), '#14448c', na, nb, 20.8);
    hangarEnds(na, nb, nw, 68, 22, 7.57, new THREE.Color('#d4d6d9'));
    clad('sheet', new THREE.BoxGeometry(0.8, 17, nw * 0.8), '#434a54', na, nb - 34.2, 8.5);
    transom(fitting(na, nb - 34.83, undefined, true), nw * 0.8, 17.9, 1.93, 18, na, detail);
    serviceWall(turn(fitting(na, nb + 34), Math.PI), nw, 22, detail, false);
    const leaf = nw * 0.8 / 6;
    for (let j = 0; j < 6; j++) {
      clad('sheet', new THREE.PlaneGeometry(leaf - 0.48, 15.25), j % 2 ? '#687582' : '#626e7b', na + (j - 2.5) * leaf, nb - 34.72, 8.2, -Math.PI / 2);
    }
    casters.push({ x: place(na, nb).x, z: place(na, nb).z, r: nw / 2, top: place(na, nb).y + 29 });
    roofLamps.push(at(na, nb, 31));
  }
  // ============================================================================================
  // 7. APRON & LAKEBED FINISH FLOODLIGHT LATTICE MASTS
  // ============================================================================================
  // Keep the full width of each bay and both service drives clear.
  for (const a of apronMasts) {
    const s = THREE.MathUtils.clamp(route.startA - a, 0, route.rampLen);
    addLatticeMast(a, fld.apron.b1 - 3, 12.5, SODIUM, s);
  }
  for (let a = fld.apron.a0 + 20; a < fld.apron.a1; a += 83) {
    const s = THREE.MathUtils.clamp(route.startA - a, 0, route.rampLen);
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
  // (quality ultra: the scrub as thick as it grows there, and dry weeds along the taxiway; one more mesh in all)
  const growth = detail >= 3 ? desertGrowth({ fuelA, fuelB, arffA, arffB }) : null;
  group.add(buildAirbaseScrub(growth ? plants.map((p) => (p.kind === 'joshua' ? p : { ...p, kind: 'bush' as const })).concat(growth.near) : plants, ground, shadows));
  if (growth) group.add(buildAirbaseScrub(growth.low, ground, false));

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

  const batches: [THREE.BufferGeometry[], THREE.Material, string, boolean][] = [
    [solid, wallMat, 'buildings', true],
    [metal, metalMat, 'airbase-metal', true],
    [lit, litMat, 'lit', false],
    [litCool, litCoolMat, 'lit-cool', false],
    [glass, glassMat, 'tower-glass', false],
    [signs, signMat, 'airbase-signs', false],
  ];
  if (panels.length) batches.push([panels, claddingMaterial(heading), 'airbase-cladding', true]);
  for (const [list, m, name, casts] of batches) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list), m);
    if (list === panels) mesh.userData.lampCasterEnd = mesh.geometry.index!.count;
    if (list === solid || list === metal) mesh.userData.lampCasterEnd = list === solid ? solidEnd : metalEnd;
    mesh.name = name;
    mesh.castShadow = shadows && casts;
    mesh.receiveShadow = casts;
    if (casts) cullStructure(mesh);
    else mergedBounds(mesh, list);
    group.add(mesh);
  }

  const sleeve = windSleeve();
  const swivels = windsocks.map(position => {
    const mesh = new THREE.Mesh(sleeve, wallMat);
    mesh.name = 'windsock';
    mesh.position.copy(position);
    mesh.castShadow = shadows;
    group.add(mesh);
    return mesh;
  });
  const flag = new THREE.Mesh(flagCloth(FLAG_COL / ATLAS_COLS, 1 - (FLAG_ROW + 1) / ATLAS_ROWS,
    1 / ATLAS_COLS, 1 / ATLAS_ROWS), signMat);
  flag.name = 'operations-flag';
  flag.position.copy(place(fpA, fpB, 20.3));
  group.add(flag);
  return { group, nightEmissive, update: animateWind(swivels, flag, heading) };
}

// Keep the moving parts, never the builder's temporary geometries.
function animateWind(windsocks: THREE.Mesh[], flag: THREE.Mesh, heading: number): StructureResult['update'] {
  let folded = -Infinity;
  return (time, eye) => {
    windsocks.forEach((ws, idx) => {
      ws.rotation.y = windBearing(heading, time, idx * 1.9);
      ws.rotation.z = Math.sin(time * 3.4 + idx * 2.1) * 0.05;
    });
    flag.rotation.y = windBearing(heading, time);
    // No geometry upload while paused, or beyond the useful viewing range.
    if (time !== folded && (!eye || eye.distanceToSquared(flag.position) < 550 ** 2)) {
      foldFlag(flag.geometry, time);
      folded = time;
    }
  };
}
