<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A street scene of a city in the free mode: who drives in it (App\Services\RoamStreet has the rules). */
class RoamWorld extends Model
{
    /** as the rooms' codes, but one longer: a friend's code says by itself which of the two it is */
    private const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    private const CODE_LENGTH = 5;

    protected $fillable = ['code', 'city', 'rev'];

    protected $attributes = ['rev' => 0];

    protected function casts(): array
    {
        return ['rev' => 'integer'];
    }

    public function members(): HasMany
    {
        return $this->hasMany(RoamMember::class)->orderBy('slot');
    }

    public function challenges(): HasMany
    {
        return $this->hasMany(RoamChallenge::class)->orderBy('id');
    }

    public function battles(): HasMany
    {
        return $this->hasMany(RoamBattle::class)->orderBy('id');
    }

    public static function newCode(): string
    {
        do {
            $code = '';
            for ($i = 0; $i < self::CODE_LENGTH; $i++) {
                $code .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
            }
        } while (static::where('code', $code)->exists());

        return $code;
    }

    /** Presence channel name (without the "presence-" prefix Pusher clients add). */
    public function channelName(): string
    {
        return 'roam.'.$this->code;
    }
}
