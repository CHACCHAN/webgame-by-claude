<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A player's seat in a street scene of the free mode: one in all of them. `slot` is the lowest free number of the
 * scene (0–23, the seat's colour), `accepts` whether battle requests are welcome, `x` / `z` where the last report had
 * them (to 10 m; the exact place travels between the games on the channel), `since_ms` when they last came in: the
 * same player can come in again from another page, and the one before learns by it that it is not theirs any more.
 */
class RoamMember extends Model
{
    protected $fillable = ['roam_world_id', 'player_id', 'slot', 'car_id', 'color', 'time_of_day', 'accepts', 'x', 'z', 'since_ms', 'seen_at'];

    protected $attributes = ['accepts' => true, 'x' => null, 'z' => null];

    protected function casts(): array
    {
        return ['player_id' => 'integer', 'slot' => 'integer', 'accepts' => 'boolean', 'x' => 'integer', 'z' => 'integer', 'since_ms' => 'integer', 'seen_at' => 'datetime'];
    }

    public function world(): BelongsTo
    {
        return $this->belongsTo(RoamWorld::class, 'roam_world_id');
    }

    public function player(): BelongsTo
    {
        return $this->belongsTo(Player::class);
    }

    /** @return array<string, mixed> */
    public function payload(): array
    {
        return [
            'id' => $this->player_id,
            'name' => $this->player->name,
            'slot' => $this->slot,
            'car_id' => $this->car_id,
            'color' => $this->color,
            'time_of_day' => $this->time_of_day,
            'accepts' => $this->accepts,
            'x' => $this->x,
            'z' => $this->z,
            'since_ms' => $this->since_ms,
            'wins' => $this->player->battle_wins,
            'losses' => $this->player->battle_losses,
        ];
    }
}
