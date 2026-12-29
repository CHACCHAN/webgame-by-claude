// 西新宿・北通り. The 2000 × 1500 photograph C05 is listed in
// docs/realism/sign-ring.md. Inputs are metres east and south in
// the game, with the middle coordinate the absolute elevation.
import type { V3 } from '../../src/game/city/mesh';

// C05 in cocoon-fit.py. Use its lens, horizon and roll. Refit the eye and
// bearing with the nearby circle and the tower centre held in the distance.
const rad = Math.PI / 180, a = 26.80912 * rad, tilt = 15.69 * rad, roll = 0.06 * rad;
const f = 1435.18, cx = 988.52, delta = Math.atan((cx - 1000) * Math.cos(tilt) / f);
export const eyeC05: V3 = [-1426.64456, 40.29, 809.03113];
export function projectC05([X, Y, Z]: V3): [number, number] | null {
  const x = X - eyeC05[0], y = Y - eyeC05[1], z = Z - eyeC05[2];
  const u = z * Math.cos(a) - x * Math.sin(a), v = x * Math.cos(a) + z * Math.sin(a);
  const depth = (v * Math.cos(delta) - u * Math.sin(delta)) * Math.cos(tilt) + y * Math.sin(tilt);
  if (depth <= 0) return null;
  const h = (u * Math.cos(delta) + v * Math.sin(delta)) * f / depth - (cx - 1000);
  const m = -y * f / (depth * Math.cos(tilt));
  return [cx + h * Math.cos(roll) - m * Math.sin(roll), 1133 + m * Math.cos(roll) + h * Math.sin(roll)];
}

// The sight line through a pixel at unit optical depth. The game can zoom
// into a detail by rotating about this eye and changing the field of view.
export function rayC05(x: number, y: number): V3 {
  const h = (x - cx) * Math.cos(roll) + (y - 1133) * Math.sin(roll);
  const m = (y - 1133) * Math.cos(roll) - (x - cx) * Math.sin(roll);
  const right = (h + cx - 1000) / f, up = -m * Math.cos(tilt) / f;
  const ahead = (1 - up * Math.sin(tilt)) / Math.cos(tilt);
  const u = right * Math.cos(delta) - ahead * Math.sin(delta);
  const v = ahead * Math.cos(delta) + right * Math.sin(delta);
  return [v * Math.cos(a) - u * Math.sin(a), up, u * Math.cos(a) + v * Math.sin(a)];
}
