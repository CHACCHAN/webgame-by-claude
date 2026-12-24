<?php

namespace Tests\Feature;

use App\Events\RoamNews;
use App\Models\Player;
use App\Models\RoamBattle;
use App\Models\RoamChallenge;
use App\Models\RoamMember;
use App\Models\RoamWorld;
use App\Models\Room;
use App\Support\RoamRoute;
use App\Support\Vehicles;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Sleep;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class RoamTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Event::fake([RoamNews::class]);
        $this->freezeTime();
        // (so that a player's id is never by chance that of a seat, a request or a battle)
        foreach (range(1, 7) as $n) {
            Player::registerBot("CPU {$n}");
        }
    }

    /** @return array{0: Player, 1: array<string, string>} */
    private function player(string $name): array
    {
        [$player, $token] = Player::registerGuest($name);

        return [$player, ['Authorization' => "Bearer {$token}"]];
    }

    /** @param array<string, mixed> $with */
    private function join(array $headers, array $with = []): TestResponse
    {
        return $this->postJson('/api/roam/join', $with + ['city' => 'shinjuku', 'car_id' => 'hayate'], $headers);
    }

    /**
     * So many players in one world.
     *
     * @return array{0: string, 1: list<Player>, 2: list<array<string, string>>} its code, the players, their headers
     */
    private function street(string ...$names): array
    {
        $code = null;
        $players = $headers = [];
        foreach ($names as $name) {
            [$p, $h] = $this->player($name);
            $code = $this->join($h, $code ? ['code' => $code] : [])->assertOk()->json('code');
            $players[] = $p;
            $headers[] = $h;
        }

        return [$code, $players, $headers];
    }

    /** A straight road to the east, 1000 m. @param array<string, mixed> $with */
    private function route(array $with = []): array
    {
        return $with + ['start' => [0.5, -1.25, 1.5708], 'points' => [[0, 0], [500, 0], [1000, 0]], 'length_m' => 1000, 'checkpoints' => [300, 700], 'laps' => 1];
    }

    /** @param list<int> $to */
    private function ask(string $code, array $headers, array $to, array $with = []): TestResponse
    {
        return $this->postJson("/api/roam/{$code}/challenges", $with + ['to' => $to, 'kind' => 'sprint', 'route' => $this->route(), 'time_of_day' => 'rain'], $headers);
    }

    /** @return list<array{0: string, 1: array<string, mixed>}> what was told on the channel, in order, since the last call */
    private function news(?string $name = null): array
    {
        static $read = 0;
        $all = Event::dispatched(RoamNews::class)->map(fn (array $args) => $args[0])->values();
        if ($read > $all->count()) {
            $read = 0; // (another test)
        }
        $new = $all->slice($read)->values();
        $read = $all->count();

        return $new->when($name, fn ($c) => $c->where('name', $name))->map(fn (RoamNews $n) => [$n->name, $n->data])->values()->all();
    }

    /** Two in a battle whose light is green. @return array{0: string, 1: list<Player>, 2: list<array<string, string>>, 3: int} */
    private function battle(string ...$names): array
    {
        [$code, $p, $h] = $this->street(...($names ?: ['A', 'B']));
        $this->ask($code, $h[0], array_map(fn (Player $x) => $x->id, array_slice($p, 1)))->assertOk();
        $id = RoamChallenge::sole()->id;
        foreach (array_slice($h, 1) as $one) {
            $seen = $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", ['accept' => true], $one)->assertOk();
        }
        $this->travel(config('game.roam.start_delay_ms'))->milliseconds();

        return [$code, $p, $h, $seen->json('battles.0.id')];
    }

    // ------------------------------------------------------------------ seats

    public function test_players_meet_in_the_same_world_and_everyone_is_told(): void
    {
        [$a, $ha] = $this->player('A');
        $first = $this->join($ha, ['car_id' => 'raijin', 'color' => '#1E5AA8', 'time_of_day' => 'dawn'])
            ->assertOk()
            ->assertJsonPath('city', 'shinjuku')
            ->assertJsonPath('me', $a->id)
            ->assertJsonPath('limits.max_players', 24)
            ->assertJsonPath('limits.beat_ms', 25_000)
            ->assertJsonPath('limits.route.max_points', 200)
            ->assertJsonPath('challenges', [])
            ->assertJsonPath('battles', []);
        $code = $first->json('code');
        $this->assertMatchesRegularExpression('/^[A-HJ-NP-Z2-9]{5}$/', $code);
        $this->assertSame("presence-roam.{$code}", $first->json('channel'));
        $this->assertEqualsWithDelta(now()->getTimestampMs(), $first->json('server_time_ms'), 1);
        $this->assertIsInt($first->json('server_took_ms'));
        $this->assertThat($first->json('server_took_ms'), $this->logicalAnd($this->greaterThanOrEqual(0), $this->lessThan(20_000)));
        $this->assertSame([[
            'id' => $a->id, 'name' => 'A', 'slot' => 0, 'car_id' => 'raijin', 'color' => '#1e5aa8', 'time_of_day' => 'dawn',
            'accepts' => true, 'x' => null, 'z' => null, 'since_ms' => now()->getTimestampMs(), 'wins' => 0, 'losses' => 0,
        ]], $first->json('members'));

        [$b, $hb] = $this->player('B');
        $second = $this->join($hb)->assertOk()->assertJsonPath('code', $code)->assertJsonCount(2, 'members')
            ->assertJsonPath('members.1.id', $b->id)->assertJsonPath('members.1.slot', 1)->assertJsonPath('members.1.color', null);
        $told = $this->news();
        $this->assertSame(['roam.member', 'roam.member'], array_column($told, 0));
        $this->assertSame([1, 2], array_map(fn ($n) => $n[1]['rev'], $told));
        $this->assertSame($second->json('members.1'), $told[1][1]['member']);
        $this->assertSame(2, $second->json('rev'));
        Event::assertDispatched(RoamNews::class, fn (RoamNews $n) => $n->broadcastOn()->name === "presence-roam.{$code}" && $n->broadcastAs() === 'roam.member');
    }

    public function test_the_fullest_world_with_a_free_seat_is_filled_first(): void
    {
        config(['game.roam.max_players' => 3]);
        [$one, , $h] = $this->street('A', 'B', 'C');
        [, $d] = $this->player('D');
        $two = $this->join($d)->assertOk()->assertJsonCount(1, 'members')->json('code');
        $this->assertNotSame($one, $two);
        // a seat that frees up is taken again (the lowest number), there and not in the emptier world
        $this->deleteJson("/api/roam/{$one}/me", [], $h[1])->assertOk()->assertExactJson(['left' => true]);
        [$e, $he] = $this->player('E');
        $seen = $this->join($he)->assertOk()->assertJsonPath('code', $one)->assertJsonCount(3, 'members');
        $this->assertSame(1, collect($seen->json('members'))->firstWhere('id', $e->id)['slot']);
    }

    public function test_a_friend_comes_in_by_the_code(): void
    {
        config(['game.roam.max_players' => 2]);
        [$code] = $this->street('A', 'B');
        [, $c] = $this->player('C');
        $this->join($c, ['code' => $code])->assertStatus(409)->assertJsonPath('message', 'この街は満員です（最大2人）');
        $this->join($c, ['code' => 'ZZZZZ'])->assertNotFound()->assertJsonPath('message', 'この街は見つかりません。コードを確認してください');
        $this->assertSame(2, RoamMember::count());

        [, $d] = $this->player('D');
        $other = $this->join($d)->assertOk()->json('code');
        // as somebody types it
        $this->join($c, ['code' => ' '.strtolower($other).' '])->assertOk()->assertJsonPath('code', $other)->assertJsonCount(2, 'members');
        // an empty field is no code
        [, $e] = $this->player('E');
        $this->join($e, ['code' => ''])->assertOk()->assertJsonCount(1, 'members');
    }

    public function test_a_full_world_keeps_those_who_are_in_it_and_one_who_is_refused_keeps_the_seat(): void
    {
        config(['game.roam.max_players' => 2]);
        [$code, $p, $h] = $this->street('A', 'B');
        $this->join($h[1], ['code' => $code])->assertOk()->assertJsonCount(2, 'members');
        [, $c] = $this->player('C');
        $mine = $this->join($c)->assertOk()->json('code');
        $this->join($c, ['code' => $code])->assertStatus(409);
        $this->postJson("/api/roam/{$mine}/beat", [], $c)->assertOk();
    }

    public function test_one_seat_per_player_joining_again_moves_them(): void
    {
        [$one, $p, $h] = $this->street('A', 'B');
        config(['game.roam.max_players' => 2]);
        [, $c] = $this->player('C');
        $two = $this->join($c)->json('code');
        $this->news();
        $this->join($h[0], ['code' => $two])->assertOk()->assertJsonPath('code', $two)->assertJsonCount(2, 'members');
        $this->assertSame(3, RoamMember::count());
        $told = $this->news();
        $this->assertSame(['roam.left', 'roam.member'], array_column($told, 0));
        $this->assertSame($p[0]->id, $told[0][1]['id']);
        // the page that had the seat before is told that the player has one elsewhere now …
        $this->postJson("/api/roam/{$one}/beat", [], $h[0])->assertStatus(410)->assertJsonPath('message', 'いまは別の街にいます');
        // … and, once that is given up too, that there is none
        $this->deleteJson("/api/roam/{$two}/me", [], $h[0])->assertOk();
        $this->postJson("/api/roam/{$one}/beat", [], $h[0])->assertForbidden()->assertJsonPath('message', 'この街にはもう席がありません');
        // the last one takes the world along
        $this->deleteJson("/api/roam/{$one}/me", [], $h[1])->assertOk();
        $this->assertDatabaseMissing('roam_worlds', ['code' => $one]);
        $this->postJson("/api/roam/{$one}/beat", [], $h[1])->assertNotFound()->assertJsonPath('message', 'この街はもうありません');
        $this->join($h[1], ['code' => $two])->assertOk();
        $this->postJson("/api/roam/{$one}/beat", [], $h[1])->assertStatus(410);
    }

    public function test_back_after_a_reload_it_is_the_same_seat_in_the_same_world(): void
    {
        [$one] = $this->street('A', 'B', 'C');
        config(['game.roam.max_players' => 3]);
        [$d, $hd] = $this->player('D');
        $before = $this->join($hd);
        $two = $before->json('code');
        // somebody leaves the fuller world: a new player would go there, but this one still has a seat
        RoamMember::where('slot', 0)->where('roam_world_id', RoamWorld::where('code', $one)->sole()->id)->delete();
        $this->travel(3)->seconds();
        $this->join($hd, ['car_id' => 'e231', 'color' => '#80C241', 'accepts' => false])->assertOk()->assertJsonPath('code', $two)
            ->assertJsonCount(1, 'members')->assertJsonPath('members.0.id', $d->id)->assertJsonPath('members.0.car_id', 'e231')
            ->assertJsonPath('members.0.color', '#80c241')->assertJsonPath('members.0.accepts', false)
            // a new sitting: the page that had the seat sees by this that another one has it now …
            ->assertJsonPath('members.0.since_ms', $before->json('members.0.since_ms') + 3000);
        // … which a beat does not change
        $this->travel(3)->seconds();
        $this->postJson("/api/roam/{$two}/beat", [], $hd)->assertOk()->assertJsonPath('members.0.since_ms', $before->json('members.0.since_ms') + 3000);
    }

    public function test_the_fighters_stay_out_of_the_city(): void
    {
        $this->edwards(true);
        $this->assertNotContains('f15j', Vehicles::inCity());
        $this->assertSame([], array_diff(array_keys(config('game.cars')), Vehicles::inCity(), ['f15j', 'f15c', 'su47']));
        [, $h] = $this->player('A');
        foreach (['f15j', 'f15c', 'su47', 'nothing'] as $car) {
            $this->join($h, ['car_id' => $car])->assertStatus(422)->assertJsonPath('errors.car_id.0', 'この乗り物では街を走れません');
        }
        $code = $this->join($h, ['car_id' => 'type10'])->assertOk()->json('code');
        $this->patchJson("/api/roam/{$code}/me", ['car_id' => 'su47'], $h)->assertStatus(422);
        $this->patchJson("/api/roam/{$code}/me", ['car_id' => 'l0'], $h)->assertOk()->assertJsonPath('members.0.car_id', 'l0');
        $this->join($h, ['city' => 'atlantis'])->assertStatus(422);
        $this->join($h, ['time_of_day' => 'noon'])->assertStatus(422);
        $this->join($h, ['color' => 'red'])->assertStatus(422);
    }

    public function test_only_players_with_a_pass_get_in(): void
    {
        $this->postJson('/api/roam/join', ['city' => 'shinjuku', 'car_id' => 'hayate'])->assertUnauthorized();
        [$code] = $this->street('A');
        foreach ([['patchJson', 'me'], ['deleteJson', 'me'], ['postJson', 'beat'], ['postJson', 'challenges'], ['postJson', 'battles/1/finish']] as [$how, $what]) {
            $this->{$how}("/api/roam/{$code}/{$what}")->assertUnauthorized();
        }
        // nobody acts in a world they have no seat in
        [, $b] = $this->player('B');
        $this->patchJson("/api/roam/{$code}/me", ['accepts' => false], $b)->assertForbidden();
        $this->deleteJson("/api/roam/{$code}/me", [], $b)->assertForbidden();
    }

    public function test_the_members_own_state(): void
    {
        [$code, $p, $h] = $this->street('A', 'B');
        $this->news();
        $this->patchJson("/api/roam/{$code}/me", ['car_id' => 'su7', 'color' => '#00AACC'], $h[0])->assertOk()
            ->assertJsonPath('members.0.car_id', 'su7')->assertJsonPath('members.0.color', '#00aacc');
        // another vehicle without a paint drops the old one: it was that vehicle's
        $this->patchJson("/api/roam/{$code}/me", ['car_id' => 'u9'], $h[0])->assertOk()->assertJsonPath('members.0.color', null);
        $this->patchJson("/api/roam/{$code}/me", ['accepts' => false, 'time_of_day' => 'rain'], $h[0])->assertOk()
            ->assertJsonPath('members.0.accepts', false)->assertJsonPath('members.0.time_of_day', 'rain');
        $told = $this->news('roam.member');
        $this->assertCount(3, $told);
        $this->assertSame([3, 4, 5], array_map(fn ($n) => $n[1]['rev'], $told));
        // nothing new is no news
        $this->patchJson("/api/roam/{$code}/me", ['car_id' => 'u9', 'accepts' => false], $h[0])->assertOk();
        $this->assertSame([], $this->news());
    }

    public function test_a_beat_keeps_the_seat_and_the_silent_ones_go(): void
    {
        [$code, $p, $h] = $this->street('A', 'B', 'C');
        $this->postJson("/api/roam/{$code}/beat", ['x' => -1234, 'z' => 56], $h[0])->assertOk()
            ->assertJsonPath('members.0.x', -1230)->assertJsonPath('members.0.z', 60)->assertJsonPath('members.1.x', null);
        $this->news();
        foreach ([1, 2, 3] as $n) {
            $this->travel(25)->seconds();
            $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertOk()->assertJsonCount(3, 'members');
            if ($n === 1) {
                $this->postJson("/api/roam/{$code}/beat", [], $h[1])->assertOk();
            }
        }
        $this->assertSame([], $this->news());
        $this->travel(20)->seconds();
        // B last spoke 70 s ago, C 95 s ago
        $seen = $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertOk()->assertJsonCount(2, 'members');
        $this->assertSame([['roam.left', ['rev' => 4, 'id' => $p[2]->id]]], $this->news());
        $this->assertSame(4, $seen->json('rev'));
        $this->postJson("/api/roam/{$code}/beat", [], $h[2])->assertForbidden();
        // a laptop that slept keeps its seat as long as nobody has asked meanwhile
        $this->travel(10)->minutes();
        $this->postJson("/api/roam/{$code}/beat", [], $h[1])->assertOk()->assertJsonCount(1, 'members');
    }

    public function test_a_world_of_games_that_are_all_gone_is_cleared_by_the_next_who_comes(): void
    {
        [$code] = $this->street('A', 'B');
        $this->travel(5)->minutes();
        [, $c] = $this->player('C');
        $new = $this->join($c)->assertOk()->assertJsonCount(1, 'members')->json('code');
        $this->assertNotSame($code, $new);
        $this->assertSame(1, RoamWorld::count());
    }

    public function test_a_request_of_guests_whose_rows_are_gone_does_not_shut_the_city(): void
    {
        foreach ([['sprint', false], ['course', false], ['sprint', true], ['course', true]] as [$kind, $member]) {
            // an evening ends in the middle of a request (one yes, one says nothing), and nobody comes for days
            [$code, $p, $h] = $this->street('A', 'B', 'C');
            $p[2]->forceFill(['oidc_sub' => $member ? "sub-{$kind}" : null])->save();
            $this->ask($code, $h[0], [$p[1]->id, $p[2]->id], $kind === 'course' ? ['kind' => 'course', 'route' => null, 'track_id' => 'oboro-downhill'] : [])->assertOk();
            $this->postJson("/api/roam/{$code}/challenges/".RoamChallenge::where('status', 'open')->sole()->id.'/answer', ['accept' => true], $h[1])->assertOk();
            $this->travel(4)->days();

            // the next guest who takes a name: the old ones' rows go with their passes, and so do their seats
            [, $new] = $this->player('D');
            $this->assertSame($member ? 1 : 0, RoamMember::count());
            $code = $this->join($new)->assertOk()->assertJsonCount(1, 'members')->assertJsonPath('challenges', [])->assertJsonPath('battles', [])->json('code');
            $this->assertSame(0, RoamChallenge::where('status', 'open')->count());
            $this->assertSame(0, Room::count());
            $this->deleteJson("/api/roam/{$code}/me", [], $new)->assertOk();
            $this->assertSame(0, RoamWorld::count());
        }
    }

    public function test_a_world_that_cannot_be_settled_is_closed_and_keeps_nobody_out(): void
    {
        [$code, $p, $h] = $this->street('A', 'B');
        $this->ask($code, $h[0], [$p[1]->id])->assertOk();
        // (a row no version of the game would write: it throws as soon as somebody settles the request)
        DB::table('roam_challenges')->update(['asked' => '"?"']);
        $this->travel(60)->seconds();
        [, $c] = $this->player('C');
        $new = $this->join($c)->assertOk()->assertJsonCount(1, 'members')->json('code');
        $this->assertNotSame($code, $new);
        // those who drove in it hear that it is gone, and come in again
        $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertNotFound();
        $this->join($h[0])->assertOk()->assertJsonPath('code', $new)->assertJsonCount(2, 'members');
        $this->assertSame(1, RoamWorld::count());
    }

    public function test_how_many_are_driving_is_public(): void
    {
        $this->getJson('/api/roam')->assertOk()->assertExactJson(['players' => 0, 'cities' => [['id' => 'shinjuku', 'name' => '新宿区', 'players' => 0, 'worlds' => 0]]]);
        config(['game.roam.max_players' => 2]);
        [, , $h] = $this->street('A', 'B');
        [, $c] = $this->player('C');
        $code = $this->join($c)->json('code');
        // (kept for ten seconds)
        $this->getJson('/api/roam')->assertJsonPath('players', 0);
        $this->travel(11)->seconds();
        $this->getJson('/api/roam')->assertJsonPath('players', 3)->assertJsonPath('cities.0.worlds', 2);
        $this->travel(85)->seconds();
        $this->postJson("/api/roam/{$code}/beat", [], $c)->assertOk();
        $this->getJson('/api/roam')->assertJsonPath('players', 1)->assertJsonPath('cities.0.worlds', 1);
    }

    public function test_only_one_at_a_time_is_seated(): void
    {
        // somebody else's join holds the lock and does not let go
        $lock = Cache::lock('roam-join', 60);
        $lock->get();
        [, $a] = $this->player('A');
        Sleep::fake(syncWithCarbon: true);
        $this->join($a)->assertStatus(503)->assertJsonPath('message', '混み合っています。もう一度お試しください');
        $lock->release();
        $this->join($a)->assertOk();
    }

    // ------------------------------------------------------------------ the channel

    public function test_the_channel_is_for_those_who_have_a_seat(): void
    {
        config(['broadcasting.connections.reverb.key' => 'k', 'broadcasting.connections.reverb.secret' => 's']);
        [$code, $p, $h] = $this->street('A');
        $ask = fn (string $channel, array $headers) => $this->postJson('/api/broadcasting/auth', ['socket_id' => '12.34', 'channel_name' => $channel], $headers);
        $given = $ask("presence-roam.{$code}", $h[0])->assertOk();
        $data = $given->json('channel_data');
        $this->assertSame(['user_id' => (string) $p[0]->id, 'user_info' => ['name' => 'A', 'car_id' => 'hayate', 'slot' => 0]], json_decode($data, true));
        $this->assertSame('k:'.hash_hmac('sha256', "12.34:presence-roam.{$code}:{$data}", 's'), $given->json('auth'));

        [, $b] = $this->player('B');
        $ask("presence-roam.{$code}", $b)->assertForbidden();
        $ask("presence-room.{$code}", $h[0])->assertForbidden();
        $ask('presence-roam.ZZZZZ', $h[0])->assertForbidden();
        $ask("private-roam.{$code}", $h[0])->assertForbidden();
        $this->deleteJson("/api/roam/{$code}/me", [], $h[0])->assertOk();
        $ask("presence-roam.{$code}", $h[0])->assertForbidden();
    }

    // ------------------------------------------------------------------ battle requests

    public function test_a_yes_leads_to_a_battle_with_a_grid_and_a_green_light(): void
    {
        [$code, $p, $h] = $this->street('A', 'B', 'C');
        $this->patchJson("/api/roam/{$code}/me", ['car_id' => 'r34', 'color' => '#123456'], $h[1])->assertOk();
        $this->news();
        $asked = $this->ask($code, $h[0], [$p[1]->id])->assertOk()->assertJsonCount(1, 'challenges');
        $c = $asked->json('challenges.0');
        $this->assertSame([
            'id' => $c['id'], 'from' => $p[0]->id, 'to' => [['id' => $p[1]->id, 'accept' => null]], 'kind' => 'sprint', 'status' => 'open',
            'time_of_day' => 'rain', 'route' => $this->route(), 'track_id' => null, 'expires_at_ms' => now()->getTimestampMs() + 25_000,
            'battle_id' => null, 'room_code' => null,
        ], $c);
        $this->assertSame([['roam.challenge', ['rev' => $asked->json('rev'), 'challenge' => $c]]], $this->news());
        // a game that missed the message finds it at the next beat
        $this->postJson("/api/roam/{$code}/beat", [], $h[1])->assertOk()->assertJsonPath('challenges.0', $c);

        $yes = $this->postJson("/api/roam/{$code}/challenges/{$c['id']}/answer", ['accept' => true], $h[1])->assertOk()
            ->assertJsonPath('challenges.0.status', 'accepted')->assertJsonPath('challenges.0.to.0.accept', true)->assertJsonCount(1, 'battles');
        $b = $yes->json('battles.0');
        $this->assertSame($b['id'], $yes->json('challenges.0.battle_id'));
        $this->assertSame('racing', $b['status']);
        $this->assertSame('rain', $b['time_of_day']);
        $this->assertSame($this->route(), $b['route']);
        $this->assertSame(now()->getTimestampMs() + 9_000, $b['start_at_ms']);
        $this->assertSame($b['start_at_ms'] + 60_000 + 200_000, $b['ends_at_ms']);
        $this->assertGreaterThan(0, $b['seed']);
        $this->assertEqualsCanonicalizing([$p[0]->id, $p[1]->id], array_column($b['racers'], 'id'));
        $this->assertSame(
            ['id' => $p[1]->id, 'name' => 'B', 'car_id' => 'r34', 'color' => '#123456', 'slot' => 1, 'finish_ms' => null, 'retired' => false, 'place' => null],
            collect($b['racers'])->firstWhere('id', $p[1]->id),
        );
        $told = $this->news();
        $this->assertSame(['roam.challenge', 'roam.battle'], array_column($told, 0));
        $this->assertSame($b, $told[1][1]['battle']);
        // whoever drives by sees that a battle is on, and nothing of a request that is over
        $this->postJson("/api/roam/{$code}/beat", [], $h[2])->assertOk()->assertJsonCount(1, 'battles')->assertJsonCount(0, 'challenges');
    }

    public function test_who_can_be_asked(): void
    {
        [$code, $p, $h] = $this->street('A', 'B', 'C', 'D');
        [$x] = $this->player('X');
        $ids = array_map(fn (Player $q) => $q->id, $p);
        $this->ask($code, $h[0], [])->assertStatus(422);
        $this->ask($code, $h[0], [$ids[1], $ids[1]])->assertStatus(422);
        $this->ask($code, $h[0], [$ids[1], $ids[2], $ids[3], 999])->assertStatus(422);
        $this->ask($code, $h[0], [$ids[0]])->assertStatus(422)->assertJsonPath('message', '自分に対戦は申し込めません');
        $this->ask($code, $h[0], [$x->id])->assertStatus(409)->assertJsonPath('message', 'その相手はもうこの街にいません');
        $this->patchJson("/api/roam/{$code}/me", ['accepts' => false], $h[3])->assertOk();
        $this->ask($code, $h[0], [$ids[3]])->assertStatus(409)->assertJsonPath('message', 'D は対戦依頼を受け付けていません');
        $this->assertSame(0, RoamChallenge::count());

        // one open request per asker, and whoever is being asked is left alone meanwhile
        $this->ask($code, $h[0], [$ids[1]])->assertOk();
        $this->ask($code, $h[0], [$ids[2]])->assertStatus(409)->assertJsonPath('message', 'すでに対戦を申し込んでいます');
        $this->ask($code, $h[2], [$ids[1]])->assertStatus(409)->assertJsonPath('message', 'B は別の対戦依頼に対応しています');
        $this->ask($code, $h[2], [$ids[0]])->assertStatus(409)->assertJsonPath('message', 'A は別の対戦依頼に対応しています');
        $this->ask($code, $h[1], [$ids[2]])->assertStatus(409)->assertJsonPath('message', '届いている対戦依頼に先に返事をしてください');
        // in a battle nobody asks or is asked; who does not take requests may still ask
        $this->postJson("/api/roam/{$code}/challenges/".RoamChallenge::sole()->id.'/answer', ['accept' => true], $h[1])->assertOk();
        $this->ask($code, $h[2], [$ids[1]])->assertStatus(409)->assertJsonPath('message', 'B は対戦中です');
        $this->ask($code, $h[0], [$ids[2]])->assertStatus(409)->assertJsonPath('message', '対戦中は申し込めません');
        $this->ask($code, $h[3], [$ids[2]])->assertOk();
    }

    public function test_after_a_no_the_same_player_is_left_in_peace_for_a_while(): void
    {
        [$code, $p, $h] = $this->street('A', 'B', 'C');
        $id = $this->ask($code, $h[0], [$p[1]->id])->json('challenges.0.id');
        $this->news();
        $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", ['accept' => false], $h[1])->assertOk()
            ->assertJsonPath('challenges.0.status', 'refused')->assertJsonPath('battles', []);
        $this->assertSame('refused', $this->news('roam.challenge')[0][1]['challenge']['status']);
        $this->travel(10)->seconds();
        $this->ask($code, $h[0], [$p[1]->id])->assertStatus(409)->assertJsonPath('message', 'B には断られたばかりです。あと20秒で申し込めます');
        // others may, and so may the one who said no; the asker may ask others
        $other = $this->ask($code, $h[0], [$p[2]->id])->assertOk();
        $this->deleteJson("/api/roam/{$code}/challenges/".collect($other->json('challenges'))->firstWhere('status', 'open')['id'], [], $h[0])->assertOk();
        $back = $this->ask($code, $h[1], [$p[0]->id])->assertOk();
        $this->deleteJson("/api/roam/{$code}/challenges/".collect($back->json('challenges'))->firstWhere('status', 'open')['id'], [], $h[1])->assertOk();
        $this->travel(21)->seconds();
        $this->ask($code, $h[0], [$p[1]->id])->assertOk();
    }

    public function test_who_asks_and_takes_it_back_again_and_again_leaves_the_same_player_in_peace_as_well(): void
    {
        $this->travelTo(now()->startOfSecond());
        [$code, $p, $h] = $this->street('A', 'B', 'C');
        $takeBack = fn (int $who) => $this->deleteJson("/api/roam/{$code}/challenges/".RoamChallenge::where('status', 'open')->sole()->id, [], $h[$who])->assertOk();
        // another goal, another try: that is welcome …
        for ($i = 0; $i < 3; $i++) {
            $this->ask($code, $h[0], [$p[1]->id])->assertOk();
            $takeBack(0);
            $this->travel(1)->seconds();
        }
        // … a card on the other's screen every second, gone before there can be a no, is not
        $this->ask($code, $h[0], [$p[1]->id])->assertStatus(409)->assertJsonPath('message', 'B には続けて申し込んでいます。あと27秒で申し込めます');
        $this->ask($code, $h[0], [$p[2]->id, $p[1]->id])->assertStatus(409);
        // nobody else has to wait for that, neither the others nor who was asked
        $this->ask($code, $h[0], [$p[2]->id])->assertOk();
        $takeBack(0);
        $this->ask($code, $h[2], [$p[1]->id])->assertOk();
        $takeBack(2);
        $this->ask($code, $h[1], [$p[0]->id])->assertOk();
        $takeBack(1);
        $this->travel(27)->seconds();
        $this->ask($code, $h[0], [$p[1]->id])->assertOk();
    }

    public function test_a_request_runs_out_and_can_be_taken_back(): void
    {
        [$code, $p, $h] = $this->street('A', 'B', 'C');
        $id = $this->ask($code, $h[0], [$p[1]->id])->json('challenges.0.id');
        $this->deleteJson("/api/roam/{$code}/challenges/{$id}", [], $h[1])->assertNotFound();
        $this->news();
        $this->deleteJson("/api/roam/{$code}/challenges/{$id}", [], $h[0])->assertOk()->assertJsonPath('challenges.0.status', 'withdrawn');
        $this->assertSame('withdrawn', $this->news('roam.challenge')[0][1]['challenge']['status']);
        $this->deleteJson("/api/roam/{$code}/challenges/{$id}", [], $h[0])->assertStatus(409);
        $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", ['accept' => true], $h[1])->assertStatus(409)
            ->assertJsonPath('message', 'この対戦依頼はもう終わっています');

        // no wait after a request nobody answered
        $late = $this->ask($code, $h[0], [$p[1]->id])->assertOk()->json('challenges');
        $id = end($late)['id'];
        $this->news();
        $this->travel(25)->seconds();
        // too late to say yes: the refusal comes with the news that time has run out
        $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", ['accept' => true], $h[1])->assertStatus(409);
        $told = $this->news('roam.challenge');
        $this->assertCount(1, $told);
        $this->assertSame('expired', $told[0][1]['challenge']['status']);
        $this->assertSame('expired', RoamChallenge::find($id)->status);
        $this->ask($code, $h[0], [$p[1]->id])->assertOk();
        // the answers of a third do not count
        $id = RoamChallenge::where('status', 'open')->sole()->id;
        $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", ['accept' => true], $h[2])->assertNotFound();
        $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", ['accept' => true], $h[0])->assertNotFound();
        $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", [], $h[1])->assertStatus(422);
    }

    public function test_of_several_asked_those_who_said_yes_race(): void
    {
        [$code, $p, $h] = $this->street('A', 'B', 'C', 'D');
        $id = $this->ask($code, $h[0], [$p[1]->id, $p[2]->id, $p[3]->id])->json('challenges.0.id');
        $answer = fn (int $who, bool $accept) => $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", ['accept' => $accept], $h[$who]);
        $answer(1, true)->assertOk()->assertJsonPath('challenges.0.status', 'open')->assertJsonPath('battles', []);
        $answer(1, false)->assertStatus(409)->assertJsonPath('message', 'もう返事をしています');
        $answer(2, false)->assertOk()->assertJsonPath('challenges.0.status', 'open');
        // who has said no is free for others again
        $this->ask($code, $h[2], [$p[1]->id])->assertStatus(409);
        $this->news();
        $this->travel(25)->seconds();
        // time is up: whoever speaks next (the asker's game does, at that moment) sets it going with those who said yes
        $seen = $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertOk()->assertJsonPath('challenges.0.status', 'accepted');
        $this->assertEqualsCanonicalizing([$p[0]->id, $p[1]->id], array_column($seen->json('battles.0.racers'), 'id'));
        $this->assertSame(['roam.challenge', 'roam.battle'], array_column($this->news(), 0));
    }

    public function test_leaving_answers_and_withdraws(): void
    {
        [$code, $p, $h] = $this->street('A', 'B', 'C');
        $this->ask($code, $h[0], [$p[1]->id, $p[2]->id])->assertOk();
        $id = RoamChallenge::sole()->id;
        $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", ['accept' => true], $h[2])->assertOk();
        // the last one who had not answered goes: the battle is on for the others
        $this->deleteJson("/api/roam/{$code}/me", [], $h[1])->assertOk();
        $this->assertSame('accepted', RoamChallenge::find($id)->status);
        $this->assertEqualsCanonicalizing([$p[0]->id, $p[2]->id], array_column(RoamBattle::sole()->racers, 'id'));

        [$b, $hb] = $this->player('B2');
        $this->join($hb, ['code' => $code])->assertOk();
        [$d, $hd] = $this->player('D');
        $this->join($hd, ['code' => $code])->assertOk();
        $this->ask($code, $hd, [$b->id])->assertOk();
        $this->news();
        $this->deleteJson("/api/roam/{$code}/me", [], $hd)->assertOk();
        $this->assertSame(['roam.challenge', 'roam.left'], array_column($told = $this->news(), 0));
        $this->assertSame('withdrawn', $told[0][1]['challenge']['status']);
    }

    public function test_a_course_battle_goes_on_in_a_room_of_the_online_battles(): void
    {
        [$code, $p, $h] = $this->street('A', 'B', 'C');
        $this->patchJson("/api/roam/{$code}/me", ['car_id' => 'supra', 'color' => '#ff0000'], $h[0])->assertOk();
        $this->postJson("/api/roam/{$code}/challenges", ['to' => [$p[1]->id], 'kind' => 'course'], $h[0])->assertStatus(422);
        $this->postJson("/api/roam/{$code}/challenges", ['to' => [$p[1]->id], 'kind' => 'course', 'track_id' => 'nowhere'], $h[0])->assertStatus(422);
        $id = $this->postJson("/api/roam/{$code}/challenges", ['to' => [$p[1]->id], 'kind' => 'course', 'track_id' => 'kirifuri-lakeside', 'time_of_day' => 'dawn'], $h[0])
            ->assertOk()->assertJsonPath('challenges.0.track_id', 'kirifuri-lakeside')->assertJsonPath('challenges.0.route', null)->json('challenges.0.id');
        $this->news();
        $yes = $this->postJson("/api/roam/{$code}/challenges/{$id}/answer", ['accept' => true], $h[1])->assertOk()->assertJsonPath('battles', []);
        $room = $yes->json('challenges.0.room_code');
        $this->assertMatchesRegularExpression('/^[A-Z2-9]{4}$/', $room);
        // the code is for the two, not for the street
        $this->assertNull($this->news('roam.challenge')[0][1]['challenge']['room_code']);
        $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertJsonPath('challenges.0.room_code', $room);
        $this->postJson("/api/roam/{$code}/beat", [], $h[2])->assertJsonCount(0, 'challenges');
        // an ordinary room: the asker is its host, the other comes in by the code
        $this->getJson("/api/rooms/{$room}", $h[0])->assertOk()->assertJsonPath('host_id', $p[0]->id)->assertJsonPath('track_id', 'kirifuri-lakeside')
            ->assertJsonPath('time_of_day', 'dawn')->assertJsonPath('status', 'waiting')->assertJsonPath('players.0.car_id', 'supra')->assertJsonPath('players.0.color', '#ff0000');
        $this->postJson("/api/rooms/{$room}/join", ['car_id' => 'hayate'], $h[1])->assertOk()->assertJsonCount(2, 'players');
        $this->assertSame(1, Room::count());

        // both close their games there; the next course battle clears the room away, as a new room of the menu does
        $this->travel(config('game.online.room_ttl_minutes') + 1)->minutes();
        [$code, $p, $h] = $this->street('D', 'E');
        $this->ask($code, $h[0], [$p[1]->id], ['kind' => 'course', 'route' => null, 'track_id' => 'oboro-downhill'])->assertOk();
        $this->postJson("/api/roam/{$code}/challenges/".RoamChallenge::where('status', 'open')->sole()->id.'/answer', ['accept' => true], $h[1])->assertOk();
        $this->assertSame([$p[0]->id], Room::pluck('host_player_id')->all());
    }

    public function test_a_route_has_to_be_one(): void
    {
        [$code, $p, $h] = $this->street('A', 'B');
        $far = fn (int $n, int $step) => array_map(fn (int $k) => [$k * $step, 0], range(0, $n - 1));
        $bad = [
            'points' => [
                null, 'x', [[0, 0]], $far(201, 10), [[0, 0], [500.5, 0], [1000, 0]], [[0, 0], [500], [1000, 0]], [[0, 0], ['500', 0], [1000, 0]],
                [[3500, 0], [4500, 0]], [[0, 3000], [0, 3600]], ['a' => [0, 0], 'b' => [1000, 0]],
            ],
            'length_m' => [null, '1000', 900, 1100],
            'start' => [null, [0, 0], [100, 0, 0], [0, 0, 9], [0, 0, 'north'], [0, null, 0]],
            'checkpoints' => ['x', [0], [1000], [500, 400], [300.5], range(1, 25)],
            'laps' => [0, 2, '1'],
        ];
        foreach ($bad as $field => $values) {
            foreach ($values as $v) {
                $this->ask($code, $h[0], [$p[1]->id], ['route' => $this->route([$field => $v])])
                    ->assertStatus(422)->assertJsonValidationErrorFor("route.{$field}");
            }
        }
        $this->ask($code, $h[0], [$p[1]->id], ['route' => $this->route(['points' => [[0, 0], [399, 0]], 'length_m' => 399, 'checkpoints' => []])])->assertStatus(422);
        $this->ask($code, $h[0], [$p[1]->id], ['route' => $this->route(['points' => [[-4000, 0], [4001, 0]], 'length_m' => 8001, 'checkpoints' => [], 'start' => [-4000, 0, 0]])])->assertStatus(422);
        $this->ask($code, $h[0], [$p[1]->id], ['route' => 'x'])->assertStatus(422);
        $this->assertSame(0, RoamChallenge::count());

        // the longest one there can be; the length is the points' own, checkpoints and laps may be left out
        $points = array_map(fn (int $k) => [$k % 2 ? 40 : 0, -4 * $k], range(0, 198));
        $length = 198 * hypot(40, 4);
        $sent = ['start' => [0, 0, 0], 'points' => $points, 'length_m' => (int) round($length) + 100];
        $this->ask($code, $h[0], [$p[1]->id], ['route' => $sent])->assertOk()
            ->assertJsonPath('challenges.0.route', ['start' => [0, 0, 0], 'points' => $points, 'length_m' => (int) round($length), 'checkpoints' => [], 'laps' => 1]);
        // (it has to fit into one message of the socket server: config/reverb.php takes 10 kB)
        $this->assertLessThan(8_000, strlen(json_encode(['data' => json_encode($this->news('roam.challenge')[0][1])])));
    }

    // ------------------------------------------------------------------ battles

    public function test_the_quickest_wins_and_it_is_kept(): void
    {
        [$code, $p, $h, $id] = $this->battle('A', 'B', 'C');
        [$d, $hd] = $this->player('D');
        $this->join($hd, ['code' => $code])->assertOk();
        $finish = fn (array $who, mixed $ms) => $this->postJson("/api/roam/{$code}/battles/{$id}/finish", ['time_ms' => $ms], $who);
        $finish($hd, 60_000)->assertNotFound();
        $finish($h[0], 'soon')->assertStatus(422);
        $this->travel(40)->seconds();
        // nobody is home before the time has passed (the clocks agree to a second or two), nor faster than the
        // vehicle can go: 1000 m in an AE86 at 1.1 × 173 km/h
        $finish($h[0], 42_100)->assertStatus(422)->assertJsonPath('errors.time_ms.0', 'このタイムは受け付けられません');
        $floor = RoamRoute::floorMs('hayate', 1000);
        $this->assertSame(18_918, $floor);
        $finish($h[0], $floor - 1)->assertStatus(422);
        $this->news();
        $one = $finish($h[1], 40_000)->assertOk()->assertJsonPath('battles.0.status', 'racing');
        // the others have half as long again, at least 45 s
        $this->assertSame(now()->getTimestampMs() + 45_000, $one->json('battles.0.ends_at_ms'));
        $this->assertSame(['roam.battle'], array_column($this->news(), 0));
        // sent twice: the first one counts
        $finish($h[1], 39_000)->assertOk();
        $this->assertSame([], $this->news());
        $this->travel(5)->seconds();
        $finish($h[0], 44_000)->assertOk()->assertJsonPath('battles.0.status', 'racing');
        $this->assertSame(['roam.battle'], array_column($this->news(), 0));
        // (whose clock says less has won, whoever was heard first)
        $over = $finish($h[2], 39_500)->assertOk()->assertJsonPath('battles.0.status', 'finished');
        $places = collect($over->json('battles.0.racers'))->pluck('place', 'id');
        $this->assertSame([3, 2, 1], [$places[$p[0]->id], $places[$p[1]->id], $places[$p[2]->id]]);
        $told = $this->news();
        $this->assertSame(['roam.battle', 'roam.member', 'roam.member', 'roam.member'], array_column($told, 0));
        $this->assertSame([0, 0, 1], array_map(fn (Player $q) => $q->fresh()->battle_wins, $p));
        $this->assertSame([1, 1, 0], array_map(fn (Player $q) => $q->fresh()->battle_losses, $p));
        $this->assertSame([1, 0], [$over->json('members.2.wins'), $over->json('members.2.losses')]);
        $this->getJson('/api/players/me', $h[2])->assertJsonPath('battles', ['wins' => 1, 'losses' => 0]);
        $finish($h[0], 30_000)->assertOk();
        $this->assertSame([], $this->news());
        // a game that missed the end finds it for a minute
        $this->postJson("/api/roam/{$code}/beat", [], $hd)->assertOk()->assertJsonCount(0, 'battles');
        $this->travel(59)->seconds();
        $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertJsonPath('battles.0.status', 'finished');
        $this->travel(2)->seconds();
        $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertJsonCount(0, 'battles');
    }

    public function test_who_gives_up_has_lost_and_the_last_one_need_not_finish(): void
    {
        [$code, $p, $h, $id] = $this->battle();
        $this->travel(5)->seconds();
        $over = $this->postJson("/api/roam/{$code}/battles/{$id}/retire", [], $h[0])->assertOk()->assertJsonPath('battles.0.status', 'finished');
        $racers = collect($over->json('battles.0.racers'))->keyBy('id');
        $this->assertSame([true, null], [$racers[$p[0]->id]['retired'], $racers[$p[0]->id]['place']]);
        $this->assertSame([false, 1, null], [$racers[$p[1]->id]['retired'], $racers[$p[1]->id]['place'], $racers[$p[1]->id]['finish_ms']]);
        $this->assertSame([0, 1, 1, 0], [$p[0]->fresh()->battle_wins, $p[0]->fresh()->battle_losses, $p[1]->fresh()->battle_wins, $p[1]->fresh()->battle_losses]);
        // over is over, for both
        $this->postJson("/api/roam/{$code}/battles/{$id}/finish", ['time_ms' => 1], $h[1])->assertStatus(409);
        $this->postJson("/api/roam/{$code}/battles/{$id}/retire", [], $h[1])->assertOk();
        $this->assertSame(0, $p[1]->fresh()->battle_losses);
        // and the next one can begin
        $this->ask($code, $h[1], [$p[0]->id])->assertOk();
    }

    public function test_before_the_green_light_it_counts_for_nobody(): void
    {
        [$code, $p, $h] = $this->street('A', 'B');
        $this->ask($code, $h[0], [$p[1]->id])->assertOk();
        $id = $this->postJson("/api/roam/{$code}/challenges/".RoamChallenge::sole()->id.'/answer', ['accept' => true], $h[1])->json('battles.0.id');
        $this->travel(4)->seconds();
        $this->postJson("/api/roam/{$code}/battles/{$id}/finish", ['time_ms' => 40_000], $h[0])->assertStatus(422);
        $this->news();
        $this->postJson("/api/roam/{$code}/battles/{$id}/retire", [], $h[1])->assertOk()->assertJsonCount(0, 'battles');
        $told = $this->news();
        $this->assertSame(['roam.battle'], array_column($told, 0));
        $this->assertSame('void', $told[0][1]['battle']['status']);
        $this->assertSame([$p[0]->id], array_column($told[0][1]['battle']['racers'], 'id'));
        $this->assertFalse($told[0][1]['battle']['racers'][0]['retired']);
        $this->assertSame([0, 0, 0, 0], [$p[0]->fresh()->battle_wins, $p[0]->fresh()->battle_losses, $p[1]->fresh()->battle_wins, $p[1]->fresh()->battle_losses]);
    }

    public function test_leaving_or_falling_silent_in_a_battle_is_giving_up(): void
    {
        [$code, $p, $h, $id] = $this->battle();
        $this->travel(5)->seconds();
        $this->news();
        $this->deleteJson("/api/roam/{$code}/me", [], $h[0])->assertOk();
        $this->assertSame(['roam.battle', 'roam.member', 'roam.left'], array_column($this->news(), 0));
        $this->assertSame([1, 1], [$p[0]->fresh()->battle_losses, $p[1]->fresh()->battle_wins]);

        // the same when somebody comes back in (the game that raced is gone), or is not heard of any more
        $this->join($h[0], ['code' => $code])->assertOk();
        $this->travel(31)->seconds();
        $yes = fn () => $this->postJson("/api/roam/{$code}/challenges/".RoamChallenge::where('status', 'open')->sole()->id.'/answer', ['accept' => true], $h[1])->assertOk();
        $this->ask($code, $h[0], [$p[1]->id])->assertOk();
        $yes();
        $this->travel(15)->seconds();
        $this->join($h[0])->assertOk()->assertJsonPath('code', $code);
        $this->assertSame([2, 2], [$p[0]->fresh()->battle_losses, $p[1]->fresh()->battle_wins]);
        $this->ask($code, $h[0], [$p[1]->id])->assertOk();
        $yes();
        $this->travel(80)->seconds();
        $this->postJson("/api/roam/{$code}/beat", [], $h[1])->assertOk()->assertJsonCount(2, 'members');
        $this->travel(11)->seconds();
        $this->postJson("/api/roam/{$code}/beat", [], $h[1])->assertOk()->assertJsonCount(1, 'members');
        $this->assertSame([3, 3], [$p[0]->fresh()->battle_losses, $p[1]->fresh()->battle_wins]);
    }

    public function test_a_battle_does_not_go_on_for_ever(): void
    {
        [$code, $p, $h, $id] = $this->battle();
        // both drive about and never arrive: 60 s and the route at 5 m/s
        foreach (range(1, 4) as $ignored) {
            $this->travel(60)->seconds();
            foreach ($h as $one) {
                $this->postJson("/api/roam/{$code}/beat", [], $one)->assertJsonPath('battles.0.status', 'racing');
            }
        }
        $this->travel(20)->seconds();
        $over = $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertJsonPath('battles.0.status', 'void');
        $this->assertSame([true, true], array_column($over->json('battles.0.racers'), 'retired'));
        $this->assertSame([0, 0], [$p[0]->fresh()->battle_losses, $p[1]->fresh()->battle_losses]);
    }

    public function test_the_door_stays_open_half_as_long_again_for_the_others(): void
    {
        [$code, $p, $h, $id] = $this->battle();
        foreach ([60, 60] as $s) {
            $this->travel($s)->seconds();
            foreach ($h as $one) {
                $this->postJson("/api/roam/{$code}/beat", [], $one)->assertOk();
            }
        }
        $this->postJson("/api/roam/{$code}/battles/{$id}/finish", ['time_ms' => 120_000], $h[1])->assertOk()
            ->assertJsonPath('battles.0.ends_at_ms', now()->getTimestampMs() + 60_000);
        // who is home is free again
        $this->patchJson("/api/roam/{$code}/me", ['car_id' => 'e5'], $h[1])->assertOk();
        $this->patchJson("/api/roam/{$code}/me", ['car_id' => 'e5'], $h[0])->assertStatus(409)->assertJsonPath('message', '対戦中は乗り物を変えられません');
        $this->patchJson("/api/roam/{$code}/me", ['accepts' => false], $h[0])->assertOk();
        $this->travel(60)->seconds();
        $over = $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertJsonPath('battles.0.status', 'finished');
        $racers = collect($over->json('battles.0.racers'))->keyBy('id');
        $this->assertSame([null, true], [$racers[$p[0]->id]['place'], $racers[$p[0]->id]['retired']]);
        $this->assertSame([1, 'hayate'], [$racers[$p[1]->id]['place'], $racers[$p[1]->id]['car_id']]);
        $this->assertSame([1, 1], [$p[0]->fresh()->battle_losses, $p[1]->fresh()->battle_wins]);
        // too late
        $this->postJson("/api/roam/{$code}/battles/{$id}/finish", ['time_ms' => 180_000], $h[0])->assertStatus(409);
    }

    public function test_the_floor_of_a_time_is_the_vehicles(): void
    {
        $this->assertSame(46_095, RoamRoute::floorMs('type10', 1000));
        $this->assertSame(2_668, RoamRoute::floorMs('roach', 1000));
        // one the list does not know yet: whatever the quickest can do
        $this->assertSame(2_668, RoamRoute::floorMs('newcomer', 1000));
        [$code, , $h, $id] = $this->battle();
        $this->travel(30)->seconds();
        $this->postJson("/api/roam/{$code}/battles/{$id}/finish", ['time_ms' => 18_917], $h[0])->assertStatus(422);
        $this->postJson("/api/roam/{$code}/battles/{$id}/finish", ['time_ms' => 18_918], $h[0])->assertOk();
    }

    // ------------------------------------------------------------------ the rest

    public function test_a_guests_battles_go_with_them_when_they_log_in(): void
    {
        [$guest] = $this->player('A');
        $guest->forceFill(['battle_wins' => 3, 'battle_losses' => 1])->save();
        $member = Player::forMember('sub-1', 'Member');
        $member->forceFill(['battle_wins' => 10, 'battle_losses' => 5])->save();
        $member->claim($guest);
        $this->assertSame([13, 6], [$member->fresh()->battle_wins, $member->fresh()->battle_losses]);
        $this->assertNull(Player::find($guest->id));

        // one who still has a seat stays until it is given up, without anything left to claim
        [$guest, $h] = $this->player('B');
        $this->join($h)->assertOk();
        $guest->forceFill(['battle_wins' => 1])->save();
        $member->fresh()->claim($guest->fresh());
        $member->fresh()->claim($guest->fresh());
        $this->assertSame(14, $member->fresh()->battle_wins);
        $this->assertNotNull(Player::find($guest->id));
    }

    public function test_what_is_over_is_cleared_away(): void
    {
        [$code, $p, $h, $id] = $this->battle();
        $this->travel(5)->seconds();
        $this->postJson("/api/roam/{$code}/battles/{$id}/retire", [], $h[0])->assertOk();
        $this->assertSame([1, 1], [RoamChallenge::count(), RoamBattle::count()]);
        foreach (range(1, 11) as $ignored) {
            $this->travel(1)->minutes();
            $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertOk();
        }
        $this->assertSame([0, 0], [RoamChallenge::count(), RoamBattle::count()]);
    }

    public function test_what_is_over_does_not_make_every_request_slower(): void
    {
        [$code, $p, $h] = $this->street('A', 'B');
        // somebody asks and takes it back, over and over (as often as they are let)
        for ($n = 0; $n < 30; $n++) {
            $this->ask($code, $h[0], [$p[1]->id])->assertOk();
            $this->deleteJson("/api/roam/{$code}/challenges/".RoamChallenge::max('id'), [], $h[0])->assertOk();
            $this->travel(11)->seconds();
            $this->postJson("/api/roam/{$code}/beat", [], $h[1])->assertOk();
        }
        $this->travel(60)->seconds();
        $read = 0;
        RoamChallenge::retrieved(function () use (&$read) {
            $read++;
        });
        $this->postJson("/api/roam/{$code}/beat", [], $h[1])->assertOk()->assertJsonPath('challenges', []);
        $this->ask($code, $h[0], [$p[1]->id])->assertOk()->assertJsonCount(1, 'challenges');
        $this->assertLessThan(5, $read);
        $this->assertSame(31, RoamChallenge::count());
    }

    public function test_a_game_that_asks_without_end_is_stopped_but_not_who_shares_its_address(): void
    {
        $this->freezeTime();
        [$code, , $h] = $this->street('A', 'B');
        for ($n = 1; $n < 120; $n++) {
            if ($n % 40 === 0) {
                $this->travel(10)->seconds();
            }
            $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertOk();
        }
        $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertTooManyRequests();
        $this->postJson("/api/roam/{$code}/beat", [], $h[1])->assertOk();
    }

    /** Everything about a world goes one after another, so what one house may ask for stays well below what can be done. */
    public function test_a_crowd_of_guests_from_one_address_does_not_keep_the_others_waiting(): void
    {
        $this->freezeTime();
        [$code, , $h] = $this->street('A', 'B', 'C', 'D', 'E');
        $served = 0;
        for ($n = 0; $n < 200; $n++) {
            $served += $this->postJson("/api/roam/{$code}/beat", [], $h[$n % 5])->isOk() ? 1 : 0;
        }
        $this->assertSame(60 - 5, $served);
        // another house does not notice, and this one is heard again in a moment
        [, $other] = $this->player('F');
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.2'])->join($other)->assertOk();
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])->travel(10)->seconds();
        $this->postJson("/api/roam/{$code}/beat", [], $h[0])->assertOk();
    }

    public function test_coming_in_again_and_again_has_a_limit_of_its_own(): void
    {
        $this->freezeTime();
        [, $h] = $this->player('A');
        for ($n = 0; $n < 20; $n++) {
            $code = $this->join($h)->assertOk()->json('code');
        }
        $this->join($h)->assertTooManyRequests();
        // (what goes on in the street is not touched by that)
        $this->postJson("/api/roam/{$code}/beat", [], $h)->assertOk();
        // others of the same address come in, a whole street scene at once
        $guests = fn (int $n) => count(array_filter(range(1, $n), fn (int $k) => $this->join($this->player("G{$k}")[1])->isOk()));
        $this->assertSame(4, $guests(10));
        $this->travel(10)->seconds();
        $this->assertSame(24, $guests(30));
    }
}
