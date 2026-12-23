import type { CourseDesign, Seg } from '../track/courseDesign';

export type RoutePoint = readonly [number, number, number];

/** how long a line is on the map (m) */
export function runOf(line: readonly RoutePoint[]) {
  let s = 0;
  for (let i = 1; i < line.length; i++) s += Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]);
  return s;
}

/**
 * A stretch of the city's streets as a course: the road a `Track` follows is the line itself (`CourseDesign.line`:
 * x, y, z in m), `width` its drivable width. The segment only says how long it is.
 */
export function lineDesign(id: string, line: readonly RoutePoint[], width: number, more: Partial<CourseDesign> = {}): CourseDesign {
  const [a, b] = [line[0], line[Math.min(1, line.length - 1)]], seg: Seg = { len: runOf(line), g: 0 };
  return { id, start: { x: a[0], y: a[1], z: a[2], heading: Math.atan2(b[0] - a[0], b[2] - a[2]) }, segs: [seg], baseWidth: width, sectors: 4, bed: 0, line, ...more };
}
