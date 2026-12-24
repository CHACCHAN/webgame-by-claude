<?php

namespace App\Models;

use App\Support\Vehicles;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

class Room extends Model
{
    /** unambiguous characters for spoken / typed room codes */
    private const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    protected $fillable = ['code', 'host_player_id', 'track_id', 'time_of_day', 'status', 'race_no', 'start_at_ms'];

    protected function casts(): array
    {
        return ['race_no' => 'integer', 'start_at_ms' => 'integer'];
    }

    protected static function booted(): void
    {
        // a new course has to be loaded by every game again, and new conditions are for everyone to agree to again
        static::updated(function (Room $room) {
            if ($room->wasChanged('track_id')) {
                $room->members()->update(['loaded' => false, 'ready' => false]);
            } elseif ($room->wasChanged('time_of_day')) {
                $room->members()->update(['ready' => false]);
            }
        });
    }

    /**
     * A new room with its host in the first seat (from the lobby, or a course battle agreed on in the free mode). The
     * rooms nothing has happened in for long go at the same time: nobody else clears them away.
     */
    public static function open(Player $host, string $trackId, string $timeOfDay, string $carId, ?string $color): self
    {
        static::where('updated_at', '<', now()->subMinutes((int) config('game.online.room_ttl_minutes')))->delete();

        return DB::transaction(function () use ($host, $trackId, $timeOfDay, $carId, $color) {
            $room = static::create([
                'code' => static::newCode(),
                'host_player_id' => $host->id,
                'track_id' => $trackId,
                'time_of_day' => $timeOfDay,
                'status' => 'waiting',
                'race_no' => 0,
            ]);
            $room->members()->create(['player_id' => $host->id, 'car_id' => $carId, 'color' => $color, 'slot' => 0]);

            return $room;
        });
    }

    /**
     * The host's change of course and / or conditions (null: as it is): the one way a room's course changes. A
     * member whose vehicle the new course does not offer (`App\Support\Vehicles`: a fighter away from its air base)
     * gets the course's first one, without a paint (it was the other vehicle's); what a change takes back of
     * `loaded` / `ready` is this model's `updated` hook.
     */
    public function change(?string $trackId, ?string $timeOfDay): void
    {
        $trackId ??= $this->track_id;
        if ($trackId !== $this->track_id) {
            $this->members()->whereNotIn('car_id', Vehicles::on($trackId))->update(['car_id' => Vehicles::fallback($trackId), 'color' => null]);
        }
        $this->update(['track_id' => $trackId, 'time_of_day' => $timeOfDay ?? $this->time_of_day ?? 'night']);
    }

    public function members(): HasMany
    {
        return $this->hasMany(RoomPlayer::class)->orderBy('slot');
    }

    public function host(): BelongsTo
    {
        return $this->belongsTo(Player::class, 'host_player_id');
    }

    public static function newCode(): string
    {
        do {
            $code = '';
            for ($i = 0; $i < 4; $i++) {
                $code .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
            }
        } while (static::where('code', $code)->exists());

        return $code;
    }

    public function memberFor(Player $player): ?RoomPlayer
    {
        return $this->members()->where('player_id', $player->id)->first();
    }

    /** Presence channel name (without the "presence-" prefix Pusher clients add). */
    public function channelName(): string
    {
        return 'room.'.$this->code;
    }

    /** Snapshot sent to clients over HTTP and the room's presence channel. */
    public function payload(): array
    {
        $this->load('members.player');

        return [
            'code' => $this->code,
            'track_id' => $this->track_id,
            'time_of_day' => $this->time_of_day ?? 'night',
            'status' => $this->status,
            'race_no' => $this->race_no,
            'host_id' => $this->host_player_id,
            'start_at_ms' => $this->start_at_ms,
            'server_time_ms' => (int) floor(microtime(true) * 1000),
            'max_players' => (int) config('game.online.max_players'),
            'players' => $this->members->map(fn (RoomPlayer $m) => [
                'id' => $m->player_id,
                'name' => $m->player->name,
                'car_id' => $m->car_id,
                // the paint picked for it (null: the seat's colour)
                'color' => $m->color,
                'slot' => $m->slot,
                // the game shows the room's course (automatic) / the player pressed 準備完了
                'loaded' => $m->loaded,
                'ready' => $m->ready,
                'finish_ms' => $m->finish_ms,
            ])->values()->all(),
        ];
    }
}
