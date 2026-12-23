<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * A battle along a route through the city. `racers` in the order of the grid, as they were when it was agreed on
 * (their names and vehicles stay readable after somebody has left): {id, name, car_id, color, slot, finish_ms,
 * retired, place}; `place` once it is over, null for who did not come home.
 */
class RoamBattle extends Model
{
    public const RACING = 'racing';

    public const FINISHED = 'finished';

    /** it never came to a race (too few left before the green light), or nobody came home: it counts for nobody */
    public const VOID = 'void';

    protected $fillable = ['roam_world_id', 'status', 'seed', 'time_of_day', 'route', 'racers', 'start_at_ms', 'ends_at_ms'];

    protected $attributes = ['status' => self::RACING];

    protected function casts(): array
    {
        return ['seed' => 'integer', 'route' => 'array', 'racers' => 'array', 'start_at_ms' => 'integer', 'ends_at_ms' => 'integer'];
    }

    public function isRacing(): bool
    {
        return $this->status === self::RACING;
    }

    /** @return array<string, mixed>|null */
    public function racer(int $playerId): ?array
    {
        foreach ($this->racers as $r) {
            if ($r['id'] === $playerId) {
                return $r;
            }
        }

        return null;
    }

    /** @param array<string, mixed> $with */
    public function setRacer(int $playerId, array $with): void
    {
        $this->racers = array_map(fn (array $r) => $r['id'] === $playerId ? $with + $r : $r, $this->racers);
    }

    /** @return list<array<string, mixed>> who is neither home nor out */
    public function underWay(): array
    {
        return array_values(array_filter($this->racers, fn (array $r) => $r['finish_ms'] === null && ! $r['retired']));
    }

    /** @return array<string, mixed> */
    public function payload(): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status,
            'seed' => $this->seed,
            'time_of_day' => $this->time_of_day,
            'route' => $this->route,
            'racers' => $this->racers,
            'start_at_ms' => $this->start_at_ms,
            'ends_at_ms' => $this->ends_at_ms,
        ];
    }
}
