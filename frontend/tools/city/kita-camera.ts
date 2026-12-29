// 西新宿・北通り. The 2000 × 1500 photograph C05 is listed in
// docs/realism/sign-ring.md. Inputs are metres east and south in
// the game, with the middle coordinate the absolute elevation.
import type { V3 } from '../../src/game/city/mesh';

// C05 in cocoon-fit.py. Use its lens, horizon and roll. Refit the eye and
// bearing with the nearby circle and the tower centre held in the distance.
const rad = Math.PI / 180, a = 26.80912 * rad, tilt = 15.69 * rad, roll = 0.06 * rad;
const f = 1435.18, cx = 988.52, delta = Math.atan((cx - 1000) * Math.cos(tilt) / f);
export function projectC05([X, Y, Z]: V3): [number, number] | null {
  const x = X + 1426.64456, y = Y - 40.29, z = Z - 809.03113;
  const u = z * Math.cos(a) - x * Math.sin(a), v = x * Math.cos(a) + z * Math.sin(a);
  const depth = (v * Math.cos(delta) - u * Math.sin(delta)) * Math.cos(tilt) + y * Math.sin(tilt);
  if (depth <= 0) return null;
  const h = (u * Math.cos(delta) + v * Math.sin(delta)) * f / depth - (cx - 1000);
  const m = -y * f / (depth * Math.cos(tilt));
  return [cx + h * Math.cos(roll) - m * Math.sin(roll), 1133 + m * Math.cos(roll) + h * Math.sin(roll)];
}
