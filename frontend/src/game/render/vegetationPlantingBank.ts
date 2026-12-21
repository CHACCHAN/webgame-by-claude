/** Intersecting seams on the cut banks. Work in 3D so even a near-vertical
 * face has pockets of soil. The ground material follows these same seams
 * and breaks their edges up with the local stone and moss textures. */
export const BANK_SEAMS = [
  [0.042, 0.012, -0.027],
  [0.018, 0.072, 0.023],
] as const;

export function soilPocket(x: number, y: number, z: number) {
  let soil = 0;
  for (const [a, b, c] of BANK_SEAMS) {
    const t = a * x + b * y + c * z;
    soil += Math.abs(t - Math.floor(t) - 0.5);
  }
  return soil;
}
