<?php

namespace App\Support;

use Illuminate\Validation\ValidationException;

/**
 * A sprint's route through a city as the asker's game sends it, checked and brought into the one form everybody gets:
 *
 *   start        [x, z, heading]: the start line's middle (m) and the way the grid looks (rad, 0 = +z, as the game)
 *   points       the road in whole metres from the start line to the finish, 2 to `max_points` pairs
 *   length_m     along those points (worked out here: the game's figure only has to agree)
 *   checkpoints  metres along the points, rising, between start and finish
 *   laps         1
 *
 * The server knows no streets: whether a road is there is the business of the game that draws the route. It sees to
 * it that a route lies in the city, is as long as it says and cannot be a page of anything else.
 */
final class RoamRoute
{
    /** how far the start line may lie from the first point (m) */
    private const START_OFF = 30;

    /**
     * @param  array{half_x: int, half_z: int}  $city
     * @return array{start: list<float|int>, points: list<list<int>>, length_m: int, checkpoints: list<int>, laps: int}
     */
    public static function from(mixed $raw, array $city): array
    {
        $limits = config('game.roam.route');
        $raw = is_array($raw) ? $raw : [];

        $points = $raw['points'] ?? null;
        if (! is_array($points) || ! array_is_list($points) || count($points) < 2 || count($points) > $limits['max_points']) {
            self::refuse('points', "ルートの点は2〜{$limits['max_points']}個で指定してください");
        }
        $length = 0.0;
        foreach ($points as $k => $p) {
            if (! is_array($p) || ! array_is_list($p) || count($p) !== 2 || ! is_int($p[0]) || ! is_int($p[1])) {
                self::refuse('points', 'ルートの点は整数メートルの組で指定してください');
            }
            if (abs($p[0]) > $city['half_x'] || abs($p[1]) > $city['half_z']) {
                self::refuse('points', 'ルートが街の外に出ています');
            }
            if ($k > 0) {
                $length += hypot($p[0] - $points[$k - 1][0], $p[1] - $points[$k - 1][1]);
            }
        }
        $length = (int) round($length);
        if ($length < $limits['min_m'] || $length > $limits['max_m']) {
            self::refuse('length_m', "ルートの長さは{$limits['min_m']}〜{$limits['max_m']}mにしてください");
        }
        $claimed = $raw['length_m'] ?? null;
        if (! is_int($claimed) || abs($claimed - $length) > 5 + 0.02 * $length) {
            self::refuse('length_m', 'ルートの長さが点の並びと合いません');
        }

        $start = $raw['start'] ?? null;
        if (! is_array($start) || ! array_is_list($start) || count($start) !== 3 || array_filter($start, fn ($v) => ! is_int($v) && ! is_float($v)) !== []) {
            self::refuse('start', 'スタート位置を指定してください');
        }
        if (hypot($start[0] - $points[0][0], $start[1] - $points[0][1]) > self::START_OFF || abs($start[2]) > 7) {
            self::refuse('start', 'スタート位置がルートの始点から離れています');
        }

        $checkpoints = $raw['checkpoints'] ?? [];
        if (! is_array($checkpoints) || ! array_is_list($checkpoints) || count($checkpoints) > $limits['max_checkpoints']) {
            self::refuse('checkpoints', "チェックポイントは{$limits['max_checkpoints']}個までです");
        }
        $last = 0;
        foreach ($checkpoints as $s) {
            if (! is_int($s) || $s <= $last || $s >= $length) {
                self::refuse('checkpoints', 'チェックポイントはスタートからの距離を順に並べてください');
            }
            $last = $s;
        }
        if (($raw['laps'] ?? 1) !== 1) {
            self::refuse('laps', '周回数は1だけです');
        }

        return ['start' => $start, 'points' => $points, 'length_m' => $length, 'checkpoints' => $checkpoints, 'laps' => 1];
    }

    /** The shortest time (ms) a vehicle can take for so many metres: 1.1 times its top speed all the way. */
    public static function floorMs(string $carId, int $lengthM): int
    {
        $kmh = (float) (config("game.roam.top_kmh.{$carId}") ?? max(config('game.roam.top_kmh')));

        return (int) ceil($lengthM / ($kmh * 1.1 / 3.6) * 1000);
    }

    private static function refuse(string $field, string $message): never
    {
        throw ValidationException::withMessages(["route.{$field}" => $message]);
    }
}
