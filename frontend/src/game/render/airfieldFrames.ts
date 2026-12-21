import * as THREE from 'three';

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
  const slope = 0.064, span = 12.2;
  const height = (x: number) => 9.38 - slope * Math.abs(x);
  for (const side of [-1, 1]) {
    const x = span * side, mid = x / 2;
    const half = cube.clone().scale(Math.hypot(span, slope * span), 0.19, 26.4)
      .rotateZ(-Math.atan(slope) * side).translate(mid, height(mid), 0);
    put('metal', half, '#344963');
    box('#959da4', x, height(x) - 0.04, 0, 0.19, 0.31, 26.46);
    for (const p of [3, 6, 9, 11.8]) box(STEEL, side * p, height(p) - 0.18, 0, 0.17, 0.19, 26.28);
    box(DARK, mid, 7.95, 0, 0.17, 0.15, 21);
    for (const z of [-5, 5]) {
      box(DARK, mid, 7.8, z, 0.54, 0.20, 4.36);
      box('#ece9dd', mid, 7.68, z, 0.42, 0.05, 4.2, 'light');
    }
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
