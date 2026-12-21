import * as THREE from 'three';
import { sunshade } from './airfieldSites';

// Parts in a local, plumb frame. +X points away from the runway, +Z along 04R.
// Built directly into the field's existing metal, concrete, glass and lamp batches.
type Finish = 'metal' | 'concrete' | 'glass' | 'light';
export type Fitting = (finish: Finish, g: THREE.BufferGeometry, color: string) => void;
type Point = [x: number, y: number, z: number];

const STEEL = '#79818a', DARK = '#4e575d', SAFETY = '#d99a14', RAIL = '#e6ad35';
const Z = new THREE.Vector3(0, 0, 1);
const cube = new THREE.BoxGeometry();

function members(put: Fitting) {
  function box(color: string, x: number, y: number, z: number, w: number, h: number, d: number, finish: Finish = 'metal') {
    put(finish, cube.clone().scale(w, h, d).translate(x, y, z), color);
  }
  function beam(color: string, from: Point, to: Point, width: number, depth = width) {
    const v = new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
    const mid = v.clone().multiplyScalar(0.5).add(new THREE.Vector3(...from));
    const piece = cube.clone().scale(width, depth, v.length());
    piece.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z, v.normalize()));
    put('metal', piece.translate(mid.x, mid.y, mid.z), color);
  }
  return { box, beam };
}

type Members = ReturnType<typeof members>;

/** Local -Z faces approaching traffic. Tilt the optics and their sprite
 * seats together. The post and the adjustment yoke stay plumb. */
export function guardSignal(put: Fitting) {
  const { box } = members(put);
  const pivot = 0.69, tilt = 0.1;
  const aim = new THREE.Matrix4().makeRotationX(tilt).setPosition(0, pivot, 0);
  const head = (g: THREE.BufferGeometry, color: string) => put('metal', g.applyMatrix4(aim), color);
  box(STEEL, 0, 0.1, 0, 0.118, 0.5, 0.118);
  box(SAFETY, 0, 0.303, 0, 0.76, 0.076, 0.144);
  head(new THREE.BoxGeometry(1.05, 0.46, 0.26), SAFETY);
  head(new THREE.BoxGeometry(1.16, 0.57, 0.055).translate(0, 0, -0.139), '#16191c');
  const seats: THREE.Vector3[] = [];
  for (const x of [-0.27, 0.27]) {
    box(STEEL, x, 0.408, 0, 0.07, 0.19, 0.114);
    const ring = (r: number, depth: number) => new THREE.CylinderGeometry(r, r, depth, 20).rotateX(-Math.PI / 2);
    head(ring(0.19, 0.066).translate(x, 0, -0.194), '#313439');
    head(ring(0.154, 0.027).translate(x, 0, -0.231), '#784120');
    const hood = new THREE.CylinderGeometry(0.192, 0.192, 0.187, 12, 1, true, -Math.PI / 2, Math.PI);
    head(hood.rotateX(-Math.PI / 2).translate(x, 0, -0.29), '#212225');
    seats.push(new THREE.Vector3(x, 0, -0.269).applyMatrix4(aim));
  }
  return seats;
}

/** Open treads, two side stringers and guard rails. The tread carried at
 * the very end of a flight is flush with the next landing. */
function steps({ box, beam }: Members, x: number, width: number, z: number, y: number,
               run: number, rise: number, count: number, mobile: boolean, detail: number) {
  const pitch = run / count, step = rise / count;
  const gauge = mobile ? 0.04 : 0.055;
  const rail = mobile ? RAIL : '#c5c4bd', truss = mobile ? SAFETY : STEEL;
  const n = Math.ceil(run / 1.3);
  for (let i = 0; i < count; i++) {
    box(i % 2 ? '#757877' : '#808381', x, y + (i + 1) * step - 0.025, z + (i + 0.5) * pitch, width, 0.05, pitch * 0.9);
  }
  for (const edge of [x - width / 2, x + width / 2]) {
    beam(truss, [edge, y, z], [edge, y + rise, z + run], gauge * 1.6, 0.2);
    for (let i = 0; i <= n; i++) {
      const py = y + rise * i / n;
      box(rail, edge, py + 0.55, z + run * i / n, gauge, 1.1, gauge);
    }
    for (const h of detail ? [0.6, 1.1] : [1.1]) {
      beam(rail, [edge, y + h, z], [edge, y + h + rise, z + run], gauge);
    }
  }
}

export function observationCabin(put: Fitting, detail: number) {
  const frame = members(put), { box, beam } = frame;
  const deck = 4.2, base = 0.28;
  const red = '#bb4133', white = '#e1dfd3', trim = '#444749';
  box('#928e83', 0.35, 0.1, 0, 8.6, 0.36, 14, 'concrete');
  for (const x of [-2.2, 2.2]) {
    for (const z of [-2, 2]) {
      box('#79786f', x, base + 0.15, z, 0.7, 0.30, 0.7, 'concrete');
      box(DARK, x, base + 0.33, z, 0.47, 0.06, 0.47);
      box(STEEL, x, (base + deck) / 2, z, 0.23, deck - base, 0.23);
      beam(STEEL, [x, base + 0.45, z], [x, deck - 0.22, -z], 0.10);
      beam(DARK, [x, deck - 1.08, z], [x * 0.58, deck - 0.24, z], 0.12);
    }
    box(DARK, x, deck - 0.28, 0, 0.21, 0.26, 5.7);
  }
  box('#535b61', 0, deck - 0.09, 0, 5.55, 0.18, 6.04);
  box(white, 0, 4.75, 0, 5.4, 1.1, 5.92, 'concrete');
  // A single wrap of alternating panels below the sill, meeting on the corners.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      if (i % 2 === (side > 0 ? 1 : 0)) continue;
      box(red, side * 2.706, 4.75, (i - 2) * 1.184, 0.022, 1.09, 1.18);
      box(red, (i - 2) * 1.08, 4.75, side * 2.966, 1.075, 1.09, 0.022);
    }
  }
  box(trim, 0, 5.32, 0, 5.57, 0.1, 6.08);
  box('#b9cdd2', 0, 6.12, 0, 5.4, 1.5, 5.92, 'glass');
  for (const side of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      box(trim, side * 2.705, 6.12, i * 1.48, 0.112, 1.54, 0.088);
      box(trim, i * 1.35, 6.12, side * 2.965, 0.088, 1.54, 0.11);
    }
  }
  box(trim, 0, 6.90, 0, 5.55, 0.13, 6.03);
  box(red, 0, 7.15, 0, 5.48, 0.4, 5.99, 'concrete');
  box('#727578', 0, 7.39, 0, 6.16, 0.13, 6.61);
  box('#383e45', 0, 7.53, 0, 6.31, 0.16, 6.74);
  put('metal', new THREE.CylinderGeometry(0.07, 0.11, 6, 8).translate(2, 10.6, 1.8), '#c8ccd2');
  box(DARK, 2, 7.71, 1.8, 0.54, 0.25, 0.54);

  // Entry from the rear. Two 11-step flights share a supported mid-landing.
  const x = 3.44, w = 1.2, mid = (deck + base) * 0.5;
  steps(frame, x, w, -6.32, base, 2.86, mid - base, 11, false, detail);
  steps(frame, x, w, -2.26, mid, 2.86, deck - mid, 11, false, detail);
  box(DARK, x, mid - 0.08, -2.86, w + 0.1, 0.16, 1.2);
  box(DARK, x - 0.13, deck - 0.08, 1.6, w + 0.36, 0.16, 2);
  for (const edge of [x - w / 2, x + w / 2]) {
    for (const z of [-3.39, -2.33]) box(STEEL, edge, (mid + base) / 2, z, 0.11, mid - base, 0.11);
    for (const z of [0.67, 2.53]) box(STEEL, edge, mid, z, 0.11, deck - base, 0.11);
    for (const h of [0.6, 1.1]) box('#c5c4bd', edge, mid + h, -2.86, 0.055, 0.055, 1.2);
    box('#c5c4bd', edge, deck + 0.55, 2.56, 0.055, 1.1, 0.055);
  }
  for (const h of [0.6, 1.1]) {
    box('#c5c4bd', x + w / 2, deck + h, 1.58, 0.055, 0.055, 1.96);
    box('#c5c4bd', x, deck + h, 2.56, w, 0.055, 0.055);
  }
  box(trim, 2.751, deck + 1.12, 1.55, 0.13, 2.24, 1.15);
  box('#9b9e9b', 2.82, deck + 1.085, 1.55, 0.04, 2.17, 1.02);
  box('#a8b6b6', 2.85, deck + 1.57, 1.55, 0.025, 0.88, 0.73, 'glass');
  box(trim, 2.87, deck + 0.94, 1.91, 0.08, 0.06, 0.17);
}

/** A deep window opening with a sill, a sunshade and distinct panes. It
 * faces the paved yard (-X). Only a few rooms have the lights left on. */
export function ribbon(put: Fitting, width: number, y: number, h: number, seed: number, detail: number) {
  const { box } = members(put);
  const pitch = width / Math.max(1, Math.round(width / 2.4));
  box('#282d34', -0.06, y, 0, 0.18, h + 0.21, width + 0.12);
  for (let i = 0; i * pitch < width - 0.01; i++) {
    const hot = (i + seed * 5) % 9 < 2;
    const glass = new THREE.PlaneGeometry(pitch - 0.115, h).rotateY(-Math.PI / 2);
    const colour = ['#334351', '#283743', '#475665', '#324052'][(seed + i) % 4];
    put(hot ? 'light' : 'metal', glass.translate(-0.17, y, (i + 0.5) * pitch - width / 2), hot ? '#d0c2a8' : colour);
  }
  box('#b5b4ab', -0.18, y - h / 2 - 0.09, 0, 0.42, 0.14, width + 0.38);
  box('#545d62', -0.32, y + h / 2 + 0.09, 0, 0.69, 0.16, width + 0.44);
  if (detail) box('#9ca09e', -0.25, y + h * 0.21, 0, 0.19, 0.074, width + 0.13);
}

/** Steel entrance under a shallow projecting hood, at the local floor height. */
export function shopDoor(put: Fitting, detail: number) {
  const { box, beam } = members(put);
  box('#343c43', -0.11, 1.33, 0, 0.28, 2.82, 2.49);
  box('#9b9c95', -0.62, 0, 0, 1.34, 0.18, 2.75, 'concrete');
  box('#3c4c5c', -1.03, 2.97, 0, 2.23, 0.24, 3.51);
  box('#889399', -1.01, 3.1, 0, 2.26, 0.06, 3.54);
  for (const s of [-1, 1]) {
    box('#727e84', -0.24, 1.33, s * 0.568, 0.13, 2.53, 1.09);
    box('#243846', -0.32, 1.65, s * 0.568, 0.04, 1.54, 0.86);
    if (!detail) continue;
    box('#9a9e97', -0.32, 0.29, s * 0.568, 0.04, 0.34, 1.05);
    box('#9f9f9b', -0.37, 1.08, s * 0.16, 0.09, 0.39, 0.052);
    beam(DARK, [-0.02, 2.12, s * 1.48], [-1.62, 2.9, s * 1.48], 0.092);
  }
  box('#ead5b0', -0.92, 2.82, 0, 0.27, 0.09, 1.26, 'light');
}

/** Open air handler on a raised curb. A black shadow line separates the
 * sheet metal cap from the louvres. Keep the fan relief for aerial views. */
export function airHandler(put: Fitting, y: number, detail: number) {
  const { box } = members(put);
  box('#44484c', 0, y + 0.08, 0, 4.69, 0.44, 6.45);
  box('#91958f', 0, y + 1.15, 0, 4.4, 1.73, 6.2);
  box('#b0b1a9', 0, y + 2.04, 0, 4.53, 0.15, 6.34);
  box('#3e4950', -2.2, y + 1.2, 0, 0.07, 1.2, 5.64);
  if (!detail) return;
  for (let k = 0; k < 5; k++) box('#7d837e', -2.3, y + 0.74 + 0.23 * k, 0, 0.18, 0.078, 5.63);
  for (const z of [-1.45, 1.45]) {
    const disc = (r: number, up: number, h: number, colour: string) =>
      put('metal', new THREE.CylinderGeometry(r, r, h, 16).translate(0, y + up, z), colour);
    disc(1.21, 2.18, 0.16, '#60696c');
    disc(1.08, 2.27, 0.06, '#353a3c');
    disc(0.28, 2.31, 0.047, '#7d8789');
    for (let k = 0; k < 3; k++) {
      put('metal', cube.clone().scale(2.17, 0.035, 0.075).rotateY(k * Math.PI / 3).translate(0, y + 2.32, z), '#73797a');
    }
  }
}


/** An access dock in the existing open bays. The stair rises along the
 * length of the building to one end of the deck. Keep that entrance open. */
export function accessDock(put: Fitting, fall: number, detail: number) {
  const frame = members(put), { box, beam } = frame;
  const h = 4.2;
  box(DARK, 0, h - 0.14, 0, 3.58, 0.28, 4.68);
  box(SAFETY, 0, h + 0.06, 0.08, 3.53, 0.12, 4.44);
  box('#697079', 0, h + 0.12, 0, 3.42, 0.04, 4.56);
  for (const s of [-1, 1]) {
    const x = s * 1.64;
    for (const z of [-2.15, 2.15]) {
      const y = z * fall;
      box(DARK, x, 0.08 + y, z, 0.48, 0.16, 0.48);
      box(SAFETY, x, (h + y) / 2, z, 0.19, h - y, 0.19);
      beam(SAFETY, [x, 1.4, z], [x, h - 0.22, -z], 0.12);
      beam(SAFETY, [x, 1.5, z], [-x, h - 0.21, z], 0.11);
      box(DARK, x, 0.75, z, 0.207, 0.24, 0.207);
    }
    box(SAFETY, x, 1.23, 0, 0.16, 0.19, 4.46);
    for (const z of [-2.25, 0, 2.25]) box(RAIL, x, h + 0.68, z, 0.067, 1.11, 0.067);
    for (const y of detail ? [h + 0.66, h + 1.23] : [h + 1.23]) {
      box(RAIL, x, y, 0, 0.068, 0.067, 4.56);
      box(RAIL, s < 0 ? 0.62 : 0, y, 2.25 * s, s < 0 ? 2.05 : 3.3, 0.067, 0.067);
    }
  }
  const size = -8.1 * fall;
  steps(frame, -1.02, 1.24, -8.1, size, 5.85, h + 0.14 - size, 22, true, detail);
  for (const x of [-0.4, -1.64]) {
    box(DARK, x, 0.05 - 4.1 * fall, -4.1, 0.24, 0.101, 0.24);
    beam(SAFETY, [x, 0.08, -4.1], [x, 2.95, -4.1], 0.09);
  }
}

/** Local +X goes into the hall. Frame spans meet the two piers and
 * carry the high-bay lights just below the bottom chord. */
export function hallFrame(put: Fitting, depth: number, detail: number) {
  const { box, beam } = members(put);
  const iron = '#65696b';
  for (const x of [3, 16, depth - 2]) {
    box(iron, x, 14, 0, 0.36, 0.32, 80.2);
    box(DARK, x, 15.1, 0, 0.38, 0.29, 80.2);
    if (detail) {
      for (let j = 0; j < 32; j++) {
        const z = j * 2.5 - 40;
        const a = j % 2 ? 15 : 14.1;
        beam(iron, [x, a, z], [x, 29.1 - a, z + 2.5], 0.1);
      }
    }
  }
  for (const z of [-34, -17, 0, 17, 34]) {
    box('#50545a', 15.7, 13.69, z, 0.33, 0.35, 1.2);
    box(iron, 15.7, 13.54, z, 7.12, 0.18, 0.91);
    box('#f4f6f9', 15.7, 13.42, z, 6.9, 0.1, 0.7, 'light');
    box(iron, depth - 0.68, 7.47, z, 0.6, 15.3, 0.46);
  }
  // The back wall is a sliding partition. Its meeting rails rise
  // through the transom and tie the wall to the rear roof frame.
  for (let k = -9; k <= 9; k++) {
    const z = 4.25 * k;
    if (k % 4) box(DARK, depth - 0.47, 7.4, z, 0.17, 15.1, 0.14);
    if (detail) box('#a79d87', depth - 0.45, 1.1, z, 0.24, 0.16, 4.12);
  }
  for (const s of [-1, 1]) {
    box(DARK, depth - 1.54, 2.17, s * 5, 2.3, 4.6, 8.15);
    for (let i = 0; i < 4; i++) {
      box(iron, depth - 2.72, 2.29, s * (2 + i * 2), 0.13, 4.19, 1.94);
      box('#353942', depth - 2.81, 2.2, s * (2.68 + i * 2), 0.063, 0.52, 0.095);
    }
    box(RAIL, depth - 2.86, 4.37, s * 5, 0.13, 0.12, 8.23);
  }
}

/** Wheeled maintenance stand beside each canopy. The high end faces the aircraft. */
export function boardingStand(put: Fitting, detail: number) {
  const frame = members((kind, geo, color) => put(kind, geo.rotateY(Math.PI), color)), { box, beam } = frame;
  const w = 0.96, top = 2.3;
  box(DARK, 0, 0.16, 0, w, 0.12, 2.96);
  steps(frame, 0, w, -1.45, 0.22, 2.06, top - 0.22, 10, true, detail);
  box('#777672', 0, top - 0.05, 1.03, 1.02, 0.10, 0.84);
  for (const side of [-1, 1]) {
    const x = side * w / 2;
    for (const z of [-1.26, 1.26]) {
      const roller = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 10).rotateZ(Math.PI / 2);
      put('metal', roller.translate(x, 0.13, z), '#25282a');
    }
    box(SAFETY, x, 1.78, 1.4, 0.07, 3.24, 0.07);
    box(SAFETY, x, top, 1.03, 0.08, 0.15, 0.84);
    for (const h of [0.6, 1.1]) box(RAIL, x, top + h, 1.01, 0.04, 0.04, 0.8);
    beam(SAFETY, [x, 0.22, -0.57], [x, 1.34, 1.4], 0.06);
    box(SAFETY, x, 1.23, 0.59, 0.07, 2.14, 0.07);
    if (detail) beam(DARK, [x, 0.2, 1.4], [-x, 2.25, 1.4], 0.046);
  }
}

export function extinguisher(put: Fitting, detail: number) {
  const { box } = members(put);
  const red = '#bb3225';
  put('concrete', new THREE.CylinderGeometry(0.234, 0.234, 0.91, 12).translate(0, 0.635, 0), red);
  put('concrete', new THREE.CylinderGeometry(0.096, 0.234, 0.13, 12).translate(0, 1.155, 0), red);
  box(STEEL, 0, 0.18, 0, 0.52, 0.09, 0.52);
  box('#bc9457', 0, 1.255, 0, 0.18, 0.09, 0.13);
  box(DARK, 0, 1.32, -0.07, 0.06, 0.045, 0.29);
  for (const side of [-1, 1]) {
    const tyre = new THREE.CylinderGeometry(0.18, 0.18, 0.078, 10).rotateZ(Math.PI / 2);
    put('metal', tyre.translate(side * 0.27, 0.18, 0.06), '#252629');
  }
  if (detail) {
    box('#dad9cd', -0.236, 0.7, 0, 0.012, 0.28, 0.15);
    put('metal', new THREE.TorusGeometry(0.245, 0.034, 5, 16).translate(0, 0.72, 0.25), '#343635');
    box(DARK, 0, 1.12, 0.22, 0.04, 0.37, 0.09);
  }
}

/** Two gabled steel trusses span the original 24 m opening. Roof purlins
 * run between them. Feet follow the slab grade and the beams stay level. */
export function fighterShade(put: Fitting, fall: number, detail: number) {
  const { box, beam } = members(put);
  const slope = 0.064, { span, width } = sunshade;
  const height = (x: number) => sunshade.ridge - slope * Math.abs(x);
  for (const side of [-1, 1]) {
    const x = span * side, mid = x / 2;
    const half = cube.clone().scale(Math.hypot(span, slope * span), 0.19, width)
      .rotateZ(-Math.atan(slope) * side).translate(mid, height(mid), 0);
    put('metal', half, '#344963');
    box('#959da4', x, height(x) - 0.04, 0, 0.19, 0.31, 26.46);
    for (const p of [3, 6, 9, 11.8]) box(STEEL, side * p, height(p) - 0.18, 0, 0.17, 0.19, 26.28);
    box(DARK, mid, 7.95, 0, 0.17, 0.15, 21);
    box(DARK, mid, 7.8, 0, 0.54, 0.20, 8.6);
    box('#ece9dd', mid, 7.68, 0, 0.42, 0.05, 8.4, 'light');
  }
  box('#5c646d', 0, 9.47, 0, 0.34, 0.13, 26.43);
  for (const z of [-10.5, 10.5]) {
    const foot = fall * z;
    box(STEEL, 0, 8.10, z, 23.94, 0.23, 0.26);
    for (const side of [-1, 1]) {
      const x = 10 * side;
      box('#8e8b83', x, foot + 0.22, z, 0.84, 0.45, 0.84, 'concrete');
      box(DARK, x, foot + 0.47, z, 0.69, 0.08, 0.69);
      box(STEEL, x, 4.3 + foot / 2, z, 0.34, 7.72 - foot, 0.38);
      box(SAFETY, x, foot + 1.01, z, 0.38, 1, 0.42, 'concrete');
      beam(STEEL, [x, 6.1, z], [x * 0.78, 8, z], 0.2);
      beam(STEEL, [0, 9.19, z], [12 * side, 8.42, z], 0.18);
      const bays = detail ? 6 : 3;
      for (let i = 0; i < bays; i++) {
        const a = i * (12 / bays), b = (i + 1) * (12 / bays);
        const y = (n: number) => height(n) - 0.2;
        beam(STEEL, [a * side, i % 2 ? 8.1 : y(a), z], [b * side, i % 2 ? y(b) : 8.1, z], 0.09);
      }
    }
  }
}

/** The four existing bulk tanks and pump house. The compound is level,
 * the access lane falls slightly along +Z. Sink the footing at the far
 * end too. Open the tank floor to view between the containment walls. */
export function fuelDepot(put: Fitting, detail: number) {
  const { box, beam } = members(put);
  const course = detail ? 48 : 24;
  const concrete = '#938980', pipe = '#9c9e99', rail = '#c99525';
  box('#726e65', 0, 0.02, 0, 68, 0.55, 92, 'concrete');
  for (const s of [-1, 1]) {
    box(concrete, 33.74 * s, 0.88, 0, 0.52, 1.26, 92, 'concrete');
    box(concrete, 0, 0.88, 45.74 * s, 66.96, 1.26, 0.52, 'concrete');
  }
  for (const z of [-22, 22]) {
    for (const x of [-15, 15]) {
      // Joined courses, not nested cylinders with glints along coplanar faces.
      const section = (lo: number, hi: number, rb: number, rt: number, color: string, finish: Finish = 'metal') => {
        const shell = new THREE.CylinderGeometry(rt, rb, hi - lo, course, 1, true);
        put(finish, shell.translate(x, (lo + hi) / 2, z), color);
      };
      section(0.28, 0.67, 12.2, 12.13, '#76716a', 'concrete');
      section(0.67, 0.76, 12.13, 11.58, concrete, 'concrete');
      section(0.76, 1.14, 11.58, 11.5, '#525351');
      let seam = 1.14;
      if (detail) for (const y of [3.6, 6.06, 8.52]) {
        section(seam, y, 11.5, 11.5, '#cfccc3', 'concrete');
        section(y, y + 0.064, 11.5, 11.5, '#afaea7', 'concrete');
        seam = y + 0.064;
      }
      section(seam, 10.86, 11.5, 11.5, '#cfccc3', 'concrete');
      section(10.86, 11.44, 11.5, 11.5, '#b08b34', 'concrete');
      section(11.44, 12.69, 11.5, 11.5, '#d9d8cd', 'concrete');
      section(12.69, 12.82, 11.5, 11.68, '#716d66');
      section(12.82, 14.19, 11.68, 0.42, '#b4b6b1');
      put('metal', new THREE.CylinderGeometry(0.45, 0.5, 0.72, 12).translate(x, 14.47, z), DARK);
      put('metal', new THREE.CylinderGeometry(0.31, 0.75, 0.26, 12).translate(x, 14.94, z), '#c4c6c2');
      if (detail) {
        // A gauge pipe and its straps on the outside of the shell.
        const d = Math.sign(x);
        put('metal', new THREE.CylinderGeometry(0.095, 0.095, 11.43, 6).translate(x + d * 11.72, 6.92, z), STEEL);
        for (const y of [1.37, 6.1, 11.94]) box(DARK, x + d * 11.6, y, z, 0.52, 0.09, 0.29);
      }
    }
    // Bridge the gap between the rims. The ladder rises to an opening
    // in the inboard rail, with brackets into the two landing piers.
    const inward = -Math.sign(z);
    box(DARK, 0, 13.19, z, 9, 0.21, 1.62);
    for (const d of [-1, 1]) {
      box(STEEL, d * 3.82, 12.91, z, 0.35, 0.39, 1.4);
      const edge = z + d * 0.73;
      for (let i = -4; i <= 4; i += 2) {
        const open = d === inward && !i;
        if (!open) box(rail, i, 13.85, edge, 0.075, 1.16, 0.075);
      }
      for (const y of [13.88, 14.42]) {
        if (d === inward) {
          for (const s of [-1, 1]) box(rail, s * 2.22, y, edge, 3.7, 0.067, 0.067);
        } else box(rail, 0, y, edge, 8.1, 0.067, 0.067);
      }
      box(STEEL, d * 0.36, 6.8, z + inward * 0.94, 0.09, 13.1, 0.1);
      box(rail, d * 0.36, 13.84, z + inward * 0.92, 0.09, 1.24, 0.47);
      beam(STEEL, [d * 0.36, 8.2, z + inward * 0.94], [d * 3.68, 11.56, z + inward * 0.47], 0.14);
    }
    for (let i = 1; i <= 40; i++) box(STEEL, 0, 0.27 + i * 0.324, z + inward * 0.94, 0.72, 0.069, 0.078);
  }

  // The pipe rack crosses the containment wall into the rear of the pump
  // house. Four right-angle drops meet the tanks below the first course.
  function tube(x: number, y: number, z: number, axis: 'x' | 'y' | 'z', length: number, r: number, color: string) {
    const g = new THREE.CylinderGeometry(r, r, length, detail ? 10 : 6);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    put('metal', g.translate(x, y, z), color);
  }
  for (const x of [-31, -23, -15, -7, 0, 7, 15]) {
    for (const z of [-1.14, 1.14]) box(DARK, x, 1.86, z, 0.22, 3.22, 0.27);
    box(STEEL, x, 3.49, 0, 0.35, 0.19, 2.58);
  }
  for (const s of [-1, 1]) {
    tube(-10.75, 3.78, s * 0.54, 'x', 51.96, 0.22, pipe);
    for (const x of [-15, 15]) {
      tube(x, 3.78, s * 4.33, 'z', 7.66, 0.206, pipe);
      tube(x, 2.77, s * 8.04, 'y', 2.26, 0.211, pipe);
      tube(x, 1.76, s * 9.38, 'z', 2.87, 0.21, pipe);
      tube(x, 1.96, s * 8.04, 'y', 0.26, 0.34, '#854036');
      tube(x, 3.78, s * 6.54, 'z', 0.18, 0.31, DARK);
    }
  }

  // Set the existing pump house clear of the wall. Loading on the front
  // leaves over 20 m of open concrete between the doors and the apron edge.
  box(concrete, -40.4, 0.22, 0, 9.61, 0.59, 12.73, 'concrete');
  box('#a7a39a', -40.4, 2.37, 0, 9, 4.23, 12, 'concrete');
  box('#726c66', -40.4, 4.55, 0, 9.83, 0.33, 12.84);
  box('#aeb3af', -40.4, 4.74, 0, 9.96, 0.11, 12.98);
  box(DARK, -45.8, 3.89, 0, 2.02, 0.19, 11.05);
  box('#c1c3ba', -45.82, 3.997, 0, 2.02, 0.09, 11.05);
  for (const z of [-3.93, 0, 3.93]) {
    box(DARK, -44.93, 1.98, z, 0.15, 3, 2.91);
    box('#676f72', -45.04, 1.91, z, 0.093, 2.84, 2.67);
    if (detail) for (let i = 0; i < 9; i++) box('#909591', -45.1, 0.74 + i * 0.31, z, 0.044, 0.067, 2.61);
    box('#f6e5ce', -45.48, 3.77, z, 0.36, 0.102, 1.74, 'light');
    beam(STEEL, [-44.95, 2.71, z + 1.49], [-46.34, 3.88, z + 1.49], 0.091);
  }
  for (const z of [-5.75, -1.98, 1.98, 5.75]) {
    tube(-45.78, 0.64, z, 'y', 1.4, 0.145, SAFETY);
    tube(-45.78, 1.04, z, 'y', 0.115, 0.153, '#dbd7c8');
  }
  for (const d of [-1, 1]) {
    box(DARK, -43.45, 1.64, d * 6.02, 1.24, 2.39, 0.13);
    box('#62676a', -43.45, 1.6, d * 6.09, 1.08, 2.31, 0.08);
    box('#7f8e93', -39.18, 3.24, d * 6.02, 5.43, 0.85, 0.15, 'glass');
    for (const x of [-40.27, -39.18, -38.09]) box(STEEL, x, 3.24, d * 6.115, 0.132, 0.88, 0.079);
    for (let j = 0; j < 3; j++) box('#9b958a', -43.45, 0.065 + j * 0.085, d * (7.1 - j * 0.28), 1.51, 0.24 + j * 0.17, 0.317, 'concrete');
  }
}

/** One glazing band above the leaves. Individual mullions, glazing bars
 * and a sill break up what otherwise becomes an 80 metre strip light. */
export function transom(put: Fitting, width: number, y: number, h: number, bays: number, seed: number, detail: number) {
  const { box } = members(put);
  const pitch = width / bays;
  box('#303941', 0.09, y, 0, 0.32, h + 0.27, width + 0.27);
  for (let i = 0; i < bays; i++) {
    const enabled = (i * 7 + seed) % 11 < 6;
    const panel = new THREE.PlaneGeometry(pitch - 0.19, h).rotateY(-Math.PI / 2);
    put(enabled ? 'light' : 'metal', panel.translate(-0.095, y, (i + 0.5) * pitch - width / 2),
      enabled ? '#e8c895' : i % 2 ? '#364857' : '#4c5865');
    if (detail) box('#3f474d', -0.122, y, (i + 0.5) * pitch - width / 2, 0.115, h + 0.08, 0.093);
  }
  box('#697172', -0.13, y - h / 2 - 0.085, 0, 0.36, 0.14, width + 0.41);
  if (detail) box('#333d43', -0.138, y + h * 0.08, 0, 0.103, 0.096, width);
}

/** Back of a maintenance hangar. A downpipe runs from each end of the
 * eaves trough. The two shutters open onto the paved cross-street. */
export function serviceWall(put: Fitting, width: number, height: number, detail: number, deliveries: boolean) {
  const { box } = members(put);
  const bays = Math.round(width / 12), pitch = (width - 1.8) / bays;
  box('#817e78', -0.06, 0.43, 0, 0.28, 1.42, width, 'concrete');
  box('#3d454a', -0.29, height - 0.32, 0, 0.85, 0.69, width + 0.94);
  for (let j = 0; j <= bays; j++) {
    const z = (j - bays / 2) * pitch;
    box('#747d82', -0.18, height / 2 - 0.14, z, 0.42, height + 0.08, 0.36);
    if (j === 0 || j === bays) {
      box('#464f57', -0.48, height / 2, z, 0.22, height + 0.32, 0.24);
      if (detail) for (let y = 1.5; y < height; y += 3) box('#8e9397', -0.47, y, z, 0.31, 0.12, 0.33);
    }
    if (j === bays) continue;
    const mid = z + pitch / 2;
    box('#36434e', -0.066, height - 3.2, mid, 0.23, 2.7, pitch - 1.4);
    box('#6c7377', -0.15, height - 4.55, mid, 0.56, 0.16, pitch - 1.14);
    if (detail) {
      for (const f of [-0.25, 0, 0.25]) box('#797e81', -0.205, height - 3.2, mid + pitch * f, 0.13, 2.71, 0.156);
      box('#626a70', -0.215, height - 3.1, mid, 0.15, 0.13, pitch - 1.24);
    }
  }
  if (!deliveries) return;
  for (const s of [-1, 1]) {
    const z = s * pitch * 2.5;
    box('#293138', -0.234, 2.37, z, 0.32, 5.1, 6.62);
    box('#767d82', -0.347, 2.3, z, 0.145, 4.83, 6.18);
    box('#333d49', -0.72, 5.19, z, 1.78, 0.43, 7.85);
    if (!detail) continue;
    for (let i = 1; i < 9; i++) box('#39454f', -0.432, 0.52 * i, z, 0.063, 0.046, 6.23);
    for (const j of [-1, 0, 1]) box('#23333d', -0.47, 2.33, z + 1.85 * j, 0.08, 0.39, 1.48);
    for (const j of [-1, 1]) {
      box('#4c555c', -0.48, 2.29, z + 3.24 * j, 0.38, 4.92, 0.22);
      box(SAFETY, -1.26, 0.49, z + 3.39 * j, 0.21, 1.4, 0.21);
      box('#37383a', -1.26, 0.87, z + 3.39 * j, 0.218, 0.19, 0.218);
    }
  }
}

/** Follow the eight edges of the outward leaning control room. A
 * vertical bar at a fixed radius used to miss the glass at both ends. */
export function towerGallery(put: Fitting, top: number, detail: number) {
  const { box, beam } = members(put);
  const rim = (side: number, radius: number, y: number): Point => {
    const t = side * Math.PI / 4;
    return [Math.cos(t) * radius, top + y, Math.sin(t) * radius];
  };
  for (let i = 0; i < 8; i++) {
    beam('#20252b', rim(i, 7.6, 0.8), rim(i, 9.4, 6.85), 0.34);
    if (detail) {
      const apothem = Math.cos(Math.PI / 8);
      beam('#282e34', rim(i + 0.5, 7.6 * apothem, 0.88), rim(i + 0.5, 9.4 * apothem, 6.77), 0.156);
    }
    const radius = 9.99;
    for (const y of [1.32, 1.93]) beam('#bcc1c1', rim(i, radius, y), rim(i + 1, radius, y), 0.092);
    const count = detail ? 4 : 2;
    for (let j = 0; j < count; j++) {
      const a = rim(i, radius, 0), b = rim(i + 1, radius, 0);
      const x = a[0] + (b[0] - a[0]) * j / count, z = a[2] + (b[2] - a[2]) * j / count;
      box('#a3a9aa', x, top + 1.34, z, 0.099, 1.276, 0.099);
    }
  }
  // A glazed landing per floor, with its own spandrel. A single glowing
  // panel down the full height looked like a green navigation light.
  box('#43515a', 1.5, 24, 5.2, 2.8, 31.96, 3.2);
  for (let i = 0; i < 8; i++) {
    const y = 12.4 + i * 3.53;
    box('#344753', 1.5, y, 5.2, 2.89, 2.44, 3.29);
    box('#73787a', 1.5, y - 1.27, 5.2, 3.06, 0.19, 3.46);
    if (i === 1 || i === 4 || i === 7) box('#ffd89e', 1.5, y, 6.88, 2.56, 2.12, 0.045, 'light');
    if (detail) box('#868987', 1.5, y, 6.94, 0.102, 2.48, 0.128);
  }
  box('#626970', 1.5, 39.98, 5.2, 3.1, 0.26, 3.42);
}
