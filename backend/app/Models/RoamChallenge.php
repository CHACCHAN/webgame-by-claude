<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Somebody asks one to three others for a battle: a `sprint` along a route through the city, or a `course` battle in
 * a room of the online mode. `asked` holds who was asked and what they said ({id, accept: null | bool, at: ms}).
 */
class RoamChallenge extends Model
{
    public const OPEN = 'open';

    protected $fillable = ['roam_world_id', 'from_player_id', 'kind', 'status', 'asked', 'time_of_day', 'route', 'track_id', 'expires_at_ms', 'room_code', 'battle_id'];

    protected $attributes = ['status' => self::OPEN];

    protected function casts(): array
    {
        return ['from_player_id' => 'integer', 'asked' => 'array', 'route' => 'array', 'expires_at_ms' => 'integer', 'battle_id' => 'integer'];
    }

    public function isOpen(): bool
    {
        return $this->status === self::OPEN;
    }

    public function asks(int $playerId): bool
    {
        return in_array($playerId, array_column($this->asked, 'id'), true);
    }

    public function concerns(int $playerId): bool
    {
        return $this->from_player_id === $playerId || $this->asks($playerId);
    }

    /** waits for this player to say something: the one who asks until it is settled, the asked until they have answered */
    public function holds(int $playerId): bool
    {
        if (! $this->isOpen()) {
            return false;
        }

        return $this->from_player_id === $playerId
            || array_filter($this->asked, fn (array $a) => $a['id'] === $playerId && $a['accept'] !== false) !== [];
    }

    /** Notes what one of the asked says (`$atMs` null: they have left without a word, which is not a no). */
    public function note(int $playerId, bool $accept, ?int $atMs): void
    {
        $this->asked = array_map(
            fn (array $a) => $a['id'] === $playerId ? ['id' => $playerId, 'accept' => $accept, 'at' => $atMs] : $a,
            $this->asked,
        );
    }

    /** @return list<int> who said yes (true), no (false) or nothing yet (null) */
    public function who(?bool $accept): array
    {
        return array_values(array_column(array_filter($this->asked, fn (array $a) => $a['accept'] === $accept), 'id'));
    }

    /**
     * As the games see it. The code of the room a course battle goes on in is for those in it: `$for` is the player
     * an answer goes to, null what everybody on the channel hears.
     *
     * @return array<string, mixed>
     */
    public function payload(?int $for = null): array
    {
        return [
            'id' => $this->id,
            'from' => $this->from_player_id,
            'to' => array_map(fn (array $a) => ['id' => $a['id'], 'accept' => $a['accept']], $this->asked),
            'kind' => $this->kind,
            'status' => $this->status,
            'time_of_day' => $this->time_of_day,
            'route' => $this->route,
            'track_id' => $this->track_id,
            'expires_at_ms' => $this->expires_at_ms,
            'battle_id' => $this->battle_id,
            'room_code' => $for !== null && ($for === $this->from_player_id || in_array($for, $this->who(true), true)) ? $this->room_code : null,
        ];
    }
}
