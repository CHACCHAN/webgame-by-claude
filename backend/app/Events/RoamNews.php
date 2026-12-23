<?php

namespace App\Events;

use Illuminate\Broadcasting\PresenceChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

/** Something that happened in a street scene of the free mode, for everyone in it (App\Services\RoamStreet lists them). */
class RoamNews implements ShouldBroadcastNow
{
    /** @param array<string, mixed> $data */
    public function __construct(private string $channel, public string $name, public array $data) {}

    public function broadcastOn(): PresenceChannel
    {
        return new PresenceChannel($this->channel);
    }

    public function broadcastAs(): string
    {
        return $this->name;
    }

    public function broadcastWith(): array
    {
        return $this->data;
    }
}
