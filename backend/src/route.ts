import { z } from 'zod'
import { game } from '../config/game'
import { invalid } from './http'

const { route, top_kmh } = game.roam
export const layout = z.object({
  points: z.array(z.tuple([z.int(), z.int()])).min(2).max(route.max_points),
  start: z.tuple([z.number(), z.number(), z.number()]),
  length_m: z.int(),
  checkpoints: z.array(z.int()).max(route.max_checkpoints).default([]),
  laps: z.literal(1).default(1),
})
export type Route = z.infer<typeof layout>

export function routeFrom(data: unknown, city: { half_x: number, half_z: number }): Route {
  const parsed = layout.safeParse(data)
  if (!parsed.success) {
    const field = parsed.error.issues[0].path[0] ?? 'points'
    invalid('route.' + String(field), 'ルートの指定を確認してください')
  }
  const { start, points, checkpoints, length_m } = parsed.data
  let distance = 0
  for (const [i, [x, z]] of points.entries()) {
    if (Math.abs(x) > city.half_x || Math.abs(z) > city.half_z) invalid('route.points', 'ルートが街の外に出ています')
    if (i) distance += Math.hypot(x - points[i - 1][0], z - points[i - 1][1])
  }
  const length = Math.round(distance)
  if (length < route.min_m || length > route.max_m) {
    invalid('route.length_m', 'ルートの長さは' + route.min_m + '〜' + route.max_m + 'mにしてください')
  }
  if (Math.abs(length - length_m) > 5 + 0.02 * length) invalid('route.length_m', 'ルートの長さが点の並びと合いません')
  if (Math.hypot(start[0] - points[0][0], start[1] - points[0][1]) > 30 || Math.abs(start[2]) > 7) {
    invalid('route.start', 'スタート位置がルートの始点から離れています')
  }
  if (checkpoints.some((p, i) => p <= (checkpoints[i - 1] ?? 0) || p >= length)) {
    invalid('route.checkpoints', 'チェックポイントはスタートからの距離を順に並べてください')
  }
  return { start, points, length_m: length, checkpoints, laps: 1 }
}

/** No faster than the whole route at 110% of the vehicle's top speed. */
export function floorMs(car: string, length: number) {
  const speed = Object.hasOwn(top_kmh, car) ? top_kmh[car as keyof typeof top_kmh] : Math.max(...Object.values(top_kmh))
  return Math.ceil(length / (speed * 1.1 / 3.6) * 1000)
}
