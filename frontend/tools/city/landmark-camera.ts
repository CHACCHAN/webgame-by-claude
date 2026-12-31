// Fit an upright pinhole camera on a level street, then reproject
// through the camera matrix saved by city-look for either backend.
import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';

type View = [string, (number | string)[], (number | string)[], { fov: number }];
type Control = { X: number; Y: number; Z: number; u: number; v: number };
type Wall = { bx: number; bz: number; nx: number; nz: number; rx: number; rz: number; zero: number };

export function photoPose(label: string, w: number, h: number, controls: Control[], seed: number[],
  eye: number, views: View[], maxDrift: number, clear?: (x: number, z: number) => boolean) {
  const rad = Math.PI / 180;
  function project({ X, Z, Y }: typeof controls[number], [x, z, yaw, pitch, f]: number[]) {
    const a = yaw * rad, b = pitch * rad, d = Math.sin(a) * (X - x) + Math.cos(a) * (Z - z);
    const s = f / (d * Math.cos(b) + (Y - eye) * Math.sin(b));
    return [w / 2 + s * (Math.sin(a) * (Z - z) - Math.cos(a) * (X - x)),
      h / 2 - s * ((Y - eye) * Math.cos(b) - d * Math.sin(b))];
  }

  function rms(camera: number[], marks = controls) {
    return Math.sqrt(marks.reduce((sum, p) => {
      const [u, v] = project(p, camera);
      return sum + (u - p.u) ** 2 + (v - p.v) ** 2;
    }, 0) / marks.length);
  }

  // Fit metres, yaw, pitch and the focal length together.
  function fit(marks = controls) {
    const scale = [2, 2, 2, 2, 30];
    const loss = (p: number[]) => clear && !clear(p[0], p[1]) ? Infinity : rms(p, marks);
    const simplex = [seed, ...scale.map((_, i) => seed.map((v, j) => i === j ? v + scale[i] : v))];
    for (let k = 0; k < 480; k++) {
      simplex.sort((a, b) => loss(a) - loss(b));
      const centre = seed.map((_, j) => simplex.slice(0, 5).reduce((sum, v) => sum + v[j] / 5, 0));
      const step = (gain: number) => centre.map((x, i) => x + gain * (x - simplex[5][i]));
      const p = step(1), l = loss(p);
      if (l < loss(simplex[0])) {
        const q = step(2);
        simplex[5] = loss(q) < l ? q : p;
      } else if (l < loss(simplex[4])) simplex[5] = p;
      else {
        const q = step(l < loss(simplex[5]) ? .5 : -.5);
        if (loss(q) < loss(simplex[5])) simplex[5] = q;
        else for (let i = 1; i <= 5; i++) simplex[i] = simplex[i].map((v, j) => .5 * (v + simplex[0][j]));
      }
    }
    return simplex[0];
  }

  const camera = fit();
  const [x, z, yaw, pitch, f] = camera;
  const positions = controls.map((p) => project(p, camera).map(Math.round));
  const other = controls.map((_, i) => fit(controls.filter((_, j) => j !== i)));
  const drift = Math.max(...other.map(([u, v]) => Math.hypot(x - u, z - v)));
  const fov = Math.atan(w * 9 / (32 * f)) * 360 / Math.PI;
  const aim = [x + 60 * Math.sin(rad * yaw), eye + 60 * Math.tan(rad * pitch), z + 60 * Math.cos(rad * yaw)];
  console.log({ label, camera, rms: rms(camera), positions, drift, fov, aim });

  const view = views.find((v) => v[0] === label);
  ok(view, label);
  ok(Math.abs(fov - view[3].fov) < .001);
  for (const [i, value] of [x, eye, z, ...aim].entries()) ok(Math.abs(value - +view[i < 3 ? 1 : 2][i % 3]) < .001);
  ok(rms(camera) < .019 * w && drift < maxDrift);

  // If a browser capture is given, reproject into the source image
  // with its actual world matrix. A 16:9 crop changes the vertical
  // bounds but keeps the optical centre and horizontal span.
  for (const log of process.argv.slice(2)) {
    const rows = readFileSync(log, 'utf8').trim().split('\n');
    for (const hour of ['dawn', 'night']) {
      const row = rows.find((line) => line.startsWith(hour + ' ' + label + ' '));
      ok(row, log + ' missing ' + label);
      const q: { view: number[]; size: number[]; fov: number } = JSON.parse(row.slice(row.indexOf('{')));
      const m = q.view, focal = w * q.size[1] / q.size[0] / (2 * Math.tan(q.fov * rad / 2));
      let sum = 0, shifted = 0;
      for (const p of controls) {
        const dot = (i: number) => (p.X - m[12]) * m[i] + (p.Y - m[13]) * m[i + 1] + (p.Z - m[14]) * m[i + 2];
        const size = focal / -dot(8), u = w / 2 + dot(0) * size, v = h / 2 - dot(4) * size;
        const [fitX, fitY] = project(p, camera);
        shifted = Math.max(shifted, Math.hypot(fitX - u, fitY - v));
        sum += (u - p.u) ** 2 + (v - p.v) ** 2;
      }
      const residual = Math.sqrt(sum / controls.length);
      console.log({ log, hour, label, residual, shifted });
      ok(Math.abs(residual - rms(camera)) < .02 && shifted < .12);
    }
  }
  // Ray from an observed pixel back to a known vertical plane. Return
  // the distance along the facade and the height above the survey base.
  return (wall: Wall, u: number, v: number, depth = 0) => {
    const a = yaw * rad, b = pitch * rad;
    const r = (u - w / 2) / f, t = (h / 2 - v) / f;
    const front = Math.cos(b) - t * Math.sin(b), up = Math.sin(b) + t * Math.cos(b);
    const dx = front * Math.sin(a) - r * Math.cos(a), dz = front * Math.cos(a) + r * Math.sin(a);
    const ox = x - wall.bx, oz = z - wall.bz;
    const s = (depth - ox * wall.nx - oz * wall.nz) / (dx * wall.nx + dz * wall.nz);
    ok(s > 0 && Number.isFinite(s));
    return [(ox + s * dx) * wall.rx + (oz + s * dz) * wall.rz, eye + s * up - wall.zero];
  };
}
