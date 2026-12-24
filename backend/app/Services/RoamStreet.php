<?php

namespace App\Services;

use App\Events\RoamNews;
use App\Models\Player;
use App\Models\RoamBattle;
use App\Models\RoamChallenge;
use App\Models\RoamMember;
use App\Models\RoamWorld;
use App\Models\Room;
use App\Support\RoamRoute;
use Closure;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use PDOException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

/**
 * One street scene of the free mode ("world") while its row is locked: who drives in it, who asks whom for a battle,
 * which battles are on. Every request comes through `change` or `join`: the world's row is locked, first happens what
 * time alone has brought about (`settle`: there is no scheduler, whoever asks next does it), then the request, and
 * once it is written the news goes out on the world's presence channel (App\Events\RoamNews):
 *
 *   roam.member     {rev, member}       came in, or is different now (vehicle, paint, sky, takes requests, wins)
 *   roam.left       {rev, id}           left, or was not heard of any more
 *   roam.challenge  {rev, challenge}    a request, whenever something about it changes; `status` says what became of
 *                                       it: open | accepted | refused | withdrawn | expired
 *   roam.battle     {rev, battle}       a battle, likewise: racing (from the last yes on; `start_at_ms` is the green
 *                                       light) | finished (with everybody's `place`) | void
 *
 * `rev` counts a world's news, one up each time, and every answer over HTTP carries the rev it was read at: a game
 * that sees a number left out has missed something and asks for the whole (`beat`), and an answer older than the news
 * already heard is known to be old. Each piece of news is the whole of one thing, so hearing it twice does no harm.
 *
 * While a world's row is held nothing else of it moves, and only one world is held at a time (a player who changes
 * from one to another leaves the first before), so two requests cannot wait for each other.
 */
final class RoamStreet
{
    /** what is over stays in the answers of those it concerned for this long (a game that missed the news) … */
    private const TOLD_FOR_MS = 60_000;

    /** … and in the database for this long */
    private const KEPT_MS = 10 * 60_000;

    /** so often somebody can ask the same player within `cooldown_ms` without an answer (another goal, a slip) */
    private const TRIES = 3;

    /** a game's clock and the server's agree at least this well (ms): a time cannot be longer than what has passed */
    private const CLOCK_SLACK_MS = 2_000;

    /** @var list<array{0: string, 1: array<string, mixed>}> */
    private array $news = [];

    private readonly int $now;

    private function __construct(private readonly RoamWorld $world)
    {
        $this->now = now()->getTimestampMs();
    }

    // ------------------------------------------------------------------ the ways in

    /**
     * A member's request against their world. `$do` checks before it changes anything: what it refuses with
     * (`abort`, a validation error) is passed on once what `settle` found is written and told.
     *
     * @param  Closure(self, RoamMember): (array<string, mixed>|void)  $do
     * @return array<string, mixed> what `$do` gives back, or the world as the member sees it now
     */
    public static function change(string $code, Player $player, Closure $do): array
    {
        return self::hold(strtoupper($code), $player->id, function (?self $street) use ($player, $do) {
            $me = $street?->world->members()->with('player')->where('player_id', $player->id)->first();
            if (! $me) {
                // whose seat is gone comes in again by itself, but not while another page of theirs has one (410): the
                // two would take it from each other for ever, and only here is it known which of the two it is
                abort_if(RoamMember::where('player_id', $player->id)->exists(), 410, 'いまは別の街にいます');
                abort_unless($street, 404, 'この街はもうありません');
                abort(403, 'この街にはもう席がありません');
            }
            $me->update(['seen_at' => now()]);

            return $do($street, $me) ?? $street->seenBy($player->id);
        });
    }

    /**
     * Seats a player: in the world of the given code, else where they still have a seat in that city (a reload),
     * else in the fullest world with a free one, else in a new one. A seat elsewhere is given up. Coming in is
     * always a new sitting: a battle or a request of the one before is over for them.
     *
     * @param  array{car_id: string, color: ?string, time_of_day: string, accepts: bool}  $as
     * @return array<string, mixed>
     */
    public static function join(Player $player, string $city, ?string $code, array $as): array
    {
        try {
            // one at a time, so that two who come at once do not each open a world of their own
            return Cache::lock('roam-join', 20)->block(5, function () use ($player, $city, $code, $as) {
                self::sweep($city);
                for ($try = 0; ; $try++) {
                    $world = self::pick($player, $city, $code);
                    self::giveUpSeat($player, $world);
                    $world ??= RoamWorld::create(['code' => RoamWorld::newCode(), 'city' => $city]);
                    $seen = self::hold($world->code, $player->id, fn (?self $street) => $street?->seat($player, $as));
                    // (null: its last member left between the look and the lock)
                    if ($seen || $try >= 2) {
                        abort_unless($seen, 503, '混み合っています。もう一度お試しください');

                        return $seen;
                    }
                }
            });
        } catch (LockTimeoutException) {
            abort(503, '混み合っています。もう一度お試しください');
        }
    }

    /**
     * How many are driving, for the menu (kept ten seconds).
     *
     * @return array{players: int, cities: list<array{id: string, name: string, players: int, worlds: int}>}
     */
    public static function driving(): array
    {
        return Cache::remember('roam-driving', 10, function () {
            $in = RoamMember::query()->join('roam_worlds', 'roam_worlds.id', '=', 'roam_members.roam_world_id')
                ->where('seen_at', '>=', self::silentSince())
                ->groupBy('city')->selectRaw('city, count(*) as players, count(distinct roam_world_id) as worlds')
                ->get()->keyBy('city');
            $cities = collect(config('game.roam.cities'))->map(fn (array $c, string $id) => [
                'id' => $id, 'name' => $c['name'],
                'players' => (int) ($in[$id]->players ?? 0), 'worlds' => (int) ($in[$id]->worlds ?? 0),
            ])->values()->all();

            return ['players' => array_sum(array_column($cities, 'players')), 'cities' => $cities];
        });
    }

    // ------------------------------------------------------------------ a member's requests (within `change`)

    /** @param array{car_id?: string, color?: ?string, time_of_day?: string, accepts?: bool} $with */
    public function alter(RoamMember $me, array $with): void
    {
        if (isset($with['car_id']) && $with['car_id'] !== $me->car_id) {
            $with += ['color' => null]; // (the paint was the other vehicle's)
        }
        $me->fill($with);
        abort_if($me->isDirty(['car_id', 'color']) && $this->battleOn($me->player_id), 409, '対戦中は乗り物を変えられません');
        if ($me->isDirty()) {
            $me->save();
            $this->news('roam.member', ['member' => $me->payload()]);
        }
    }

    public function beat(RoamMember $me, ?int $x, ?int $z): void
    {
        if ($x !== null && $z !== null) {
            $me->update(['x' => 10 * (int) round($x / 10), 'z' => 10 * (int) round($z / 10)]);
        }
    }

    /** @return array{left: true} */
    public function leave(RoamMember $me): array
    {
        $this->unseat($me);

        return ['left' => true];
    }

    /**
     * Asks others for a battle: along `$route` through the city, or on the course `$trackId`.
     *
     * @param  list<int>  $to
     * @param  array<string, mixed>|null  $route
     */
    public function ask(RoamMember $me, array $to, string $timeOfDay, ?array $route, ?string $trackId): void
    {
        abort_if(in_array($me->player_id, $to, true), 422, '自分に対戦は申し込めません');
        abort_if($this->battleOn($me->player_id), 409, '対戦中は申し込めません');
        $open = $this->open();
        abort_if($open->contains('from_player_id', $me->player_id), 409, 'すでに対戦を申し込んでいます');
        abort_if($open->contains(fn (RoamChallenge $c) => $c->holds($me->player_id)), 409, '届いている対戦依頼に先に返事をしてください');
        $members = $this->members();
        foreach ($to as $id) {
            $them = $members->get($id);
            abort_unless($them, 409, 'その相手はもうこの街にいません');
            $name = $them->player->name;
            abort_unless($them->accepts, 409, "{$name} は対戦依頼を受け付けていません");
            abort_if($this->battleOn($id), 409, "{$name} は対戦中です");
            abort_if($open->contains(fn (RoamChallenge $c) => $c->holds($id)), 409, "{$name} は別の対戦依頼に対応しています");
            [$wait, $why] = $this->waitFor($me->player_id, $id);
            abort_if($wait > 0, 409, "{$name} には{$why}。あと{$wait}秒で申し込めます");
        }

        $c = $this->world->challenges()->create([
            'from_player_id' => $me->player_id,
            'kind' => $route ? 'sprint' : 'course',
            'asked' => array_map(fn (int $id) => ['id' => $id, 'accept' => null, 'at' => null], $to),
            'time_of_day' => $timeOfDay,
            'route' => $route,
            'track_id' => $trackId,
            'expires_at_ms' => $this->now + (int) config('game.roam.ask_ms'),
        ]);
        $this->tellOf($c);
    }

    public function answer(RoamMember $me, int $challengeId, bool $accept): void
    {
        $c = $this->world->challenges()->find($challengeId);
        abort_unless($c && $c->asks($me->player_id), 404, 'この対戦依頼は見つかりません');
        abort_unless($c->isOpen(), 409, 'この対戦依頼はもう終わっています');
        abort_unless(in_array($me->player_id, $c->who(null), true), 409, 'もう返事をしています');
        $c->note($me->player_id, $accept, $this->now);
        $this->decide($c);
    }

    public function withdraw(RoamMember $me, int $challengeId): void
    {
        $c = $this->world->challenges()->find($challengeId);
        abort_unless($c && $c->from_player_id === $me->player_id, 404, 'この対戦依頼は見つかりません');
        abort_unless($c->isOpen(), 409, 'この対戦依頼はもう終わっています');
        $this->end($c, 'withdrawn');
    }

    /** A racer is home. Sent twice, the first time counts. */
    public function finish(RoamMember $me, int $battleId, int $timeMs): void
    {
        [$b, $r] = $this->battleOf($me, $battleId);
        if ($r['finish_ms'] !== null) {
            return;
        }
        abort_if(! $b->isRacing() || $r['retired'], 409, 'この対戦はもう終わっています');
        if ($timeMs < RoamRoute::floorMs($r['car_id'], $b->route['length_m']) || $timeMs > $this->now - $b->start_at_ms + self::CLOCK_SLACK_MS) {
            throw ValidationException::withMessages(['time_ms' => 'このタイムは受け付けられません']);
        }
        if (! array_filter(array_column($b->racers, 'finish_ms'))) {
            // the first one home: the others have half as long again to come in
            $b->ends_at_ms = min($b->ends_at_ms, $this->now + max((int) config('game.roam.close_ms'), intdiv($timeMs, 2)));
        }
        $b->setRacer($me->player_id, ['finish_ms' => $timeMs]);
        $this->carryOn($b);
    }

    public function retire(RoamMember $me, int $battleId): void
    {
        [$b, $r] = $this->battleOf($me, $battleId);
        if ($b->isRacing() && $r['finish_ms'] === null && ! $r['retired']) {
            $this->out($b, $me->player_id);
        }
    }

    // ------------------------------------------------------------------ seats

    /** The world a player goes to (null: a new one). Refuses a code that leads nowhere or to a full world. */
    private static function pick(Player $player, string $city, ?string $code): ?RoamWorld
    {
        $seat = RoamMember::with('world')->where('player_id', $player->id)->first()?->world;
        $max = (int) config('game.roam.max_players');
        if ($code === null) {
            return $seat?->city === $city ? $seat : RoamWorld::where('city', $city)->withCount('members')->get()
                ->filter(fn (RoamWorld $w) => $w->members_count < $max)->sortByDesc('members_count')->first();
        }
        $world = RoamWorld::where('code', strtoupper($code))->first();
        abort_unless($world, 404, 'この街は見つかりません。コードを確認してください');
        abort_if(! $world->is($seat) && $world->members()->count() >= $max, 409, "この街は満員です（最大{$max}人）");

        return $world;
    }

    /** A seat in another world than the one the player goes to is free from now on. */
    private static function giveUpSeat(Player $player, ?RoamWorld $for): void
    {
        $old = RoamMember::with('world')->where('player_id', $player->id)->first()?->world;
        if ($old && ! $old->is($for)) {
            self::hold($old->code, $player->id, function (?self $street) use ($player) {
                if ($me = $street?->world->members()->where('player_id', $player->id)->first()) {
                    $street->unseat($me);
                }
            });
        }
    }

    /**
     * @param  array{car_id: string, color: ?string, time_of_day: string, accepts: bool}  $as
     * @return array<string, mixed>
     */
    private function seat(Player $player, array $as): array
    {
        $members = $this->members();
        $as += ['since_ms' => $this->now, 'seen_at' => now()];
        if ($me = $members->get($player->id)) {
            $this->dropOut($player->id);
            $me->update($as + ['x' => null, 'z' => null]);
        } else {
            $slot = 0;
            while ($members->contains('slot', $slot)) {
                $slot++;
            }
            $me = $this->world->members()->create($as + ['player_id' => $player->id, 'slot' => $slot]);
        }
        $this->news('roam.member', ['member' => $me->payload()]);

        return $this->seenBy($player->id);
    }

    /** The last one out takes the world along. */
    private function unseat(RoamMember $me): void
    {
        $me->delete();
        $this->dropOut($me->player_id);
        if ($this->world->members()->doesntExist()) {
            $this->world->delete();
            $this->news = [];

            return;
        }
        $this->news('roam.left', ['id' => $me->player_id]);
    }

    /** Whatever a player was in the middle of goes on without them. */
    private function dropOut(int $playerId): void
    {
        foreach ($this->open() as $c) {
            if ($c->from_player_id === $playerId) {
                $this->end($c, 'withdrawn');
            } elseif ($c->holds($playerId)) {
                $c->note($playerId, false, null);
                $this->decide($c);
            }
        }
        if ($b = $this->battleOn($playerId)) {
            $this->out($b, $playerId);
        }
    }

    // ------------------------------------------------------------------ requests

    /** A request once everybody has answered or its time is up (`$late`): those who said yes race. Until then it waits. */
    private function decide(RoamChallenge $c, bool $late = false): void
    {
        $silent = $c->who(null);
        if ($silent && ! $late) {
            $this->tellOf($c);

            return;
        }
        // (only with those who have a seat: a guest's row goes some days after their pass and takes the seat along,
        // without a word to this class)
        $here = $this->members();
        $yes = $here->has($c->from_player_id) ? array_values(array_filter($c->who(true), $here->has(...))) : [];
        if (! $yes) {
            $this->end($c, $silent ? 'expired' : 'refused');

            return;
        }
        $battle = null;
        if ($c->kind === 'course') {
            // from here on it is a room of the online battles, with the one who asked as its host; the others come in
            // by its code like anybody
            $host = $this->members()->get($c->from_player_id);
            $c->room_code = Room::open($host->player, $c->track_id, $c->time_of_day, $host->car_id, $host->color)->code;
        } else {
            $battle = $this->line([$c->from_player_id, ...$yes], $c);
            $c->battle_id = $battle->id;
        }
        $c->status = 'accepted';
        $this->tellOf($c);
        if ($battle) {
            $this->news('roam.battle', ['battle' => $battle->payload()]);
        }
    }

    private function end(RoamChallenge $c, string $status): void
    {
        $c->status = $status;
        $this->tellOf($c);
    }

    private function tellOf(RoamChallenge $c): void
    {
        $c->save();
        $this->news('roam.challenge', ['challenge' => $c->payload()]);
    }

    /**
     * How long a player has to leave another one in peace, and why: after a no, and after `TRIES` requests in a row that
     * were over before there was an answer. (Without that, asking and taking it back put a card on the other's screen
     * every second, gone before they could say no, and nobody else could ask them meanwhile.)
     *
     * @return array{int, string} seconds (0 or less: none), and what the player is told
     */
    private function waitFor(int $from, int $to): array
    {
        $rest = (int) config('game.roam.cooldown_ms');
        $lately = $this->world->challenges()->where('from_player_id', $from)
            ->where('updated_at', '>=', Carbon::createFromTimestampMs($this->now - $rest))->get();
        $no = $lately->flatMap(fn (RoamChallenge $c) => $c->asked)
            ->filter(fn (array $a) => $a['id'] === $to && $a['accept'] === false)->max('at');
        $vain = $lately->filter(fn (RoamChallenge $c) => in_array($to, $c->who(null), true))->values();
        $first = $vain->get($vain->count() - self::TRIES)?->updated_at->getTimestampMs();
        $left = fn (?int $since) => $since === null ? 0 : (int) ceil(($since + $rest - $this->now) / 1000);

        return $left($no) > 0 ? [$left($no), '断られたばかりです'] : [$left($first), '続けて申し込んでいます'];
    }

    // ------------------------------------------------------------------ battles

    /**
     * The grid is drawn by lot: whoever asked has chosen the route already.
     *
     * @param  list<int>  $ids
     */
    private function line(array $ids, RoamChallenge $c): RoamBattle
    {
        $members = $this->members();
        $start = $this->now + (int) config('game.roam.start_delay_ms');

        return $this->world->battles()->create([
            'seed' => random_int(1, 2 ** 31 - 1),
            'time_of_day' => $c->time_of_day,
            'route' => $c->route,
            'racers' => collect($ids)->shuffle()->map(fn (int $id) => $members->get($id))->map(fn (RoamMember $m) => [
                'id' => $m->player_id, 'name' => $m->player->name, 'car_id' => $m->car_id, 'color' => $m->color, 'slot' => $m->slot,
                'finish_ms' => null, 'retired' => false, 'place' => null,
            ])->values()->all(),
            'start_at_ms' => $start,
            'ends_at_ms' => $start + 60_000 + intdiv($c->route['length_m'] * 1000, (int) config('game.roam.slowest_mps')),
        ]);
    }

    /** Somebody gives up, or has gone. Before the green light it is as if they had not said yes. */
    private function out(RoamBattle $b, int $playerId): void
    {
        if ($this->now < $b->start_at_ms) {
            $b->racers = array_values(array_filter($b->racers, fn (array $r) => $r['id'] !== $playerId));
        } else {
            $b->setRacer($playerId, ['retired' => true]);
        }
        $this->carryOn($b);
    }

    /** After something happened in a battle: it is over once nobody is under way, or only one with nobody home. */
    private function carryOn(RoamBattle $b): void
    {
        $left = $b->underWay();
        if (! $left || (count($left) === 1 && ! array_filter(array_column($b->racers, 'finish_ms')))) {
            $this->close($b);

            return;
        }
        $b->save();
        $this->news('roam.battle', ['battle' => $b->payload()]);
    }

    /**
     * The result. The quickest wins; with nobody home the one who did not give up; everybody else who raced has lost.
     * With nobody to win (too few left before the start, nobody home in time) it counts for nobody.
     */
    private function close(RoamBattle $b): void
    {
        $times = array_filter(array_column($b->racers, 'finish_ms'));
        $left = $b->underWay();
        $racers = $b->racers;
        foreach ($racers as &$r) {
            if ($r['finish_ms'] !== null) {
                $r['place'] = 1 + count(array_filter($times, fn (int $ms) => $ms < $r['finish_ms']));
            } elseif (! $times && count($left) === 1 && $r['id'] === $left[0]['id'] && count($racers) > 1) {
                $r['place'] = 1;
            } elseif ($this->now >= $b->start_at_ms) {
                $r['retired'] = true; // (out of time, if not given up)
            }
        }
        unset($r);
        $b->racers = $racers;
        $won = array_column(array_filter($racers, fn (array $r) => $r['place'] === 1), 'id');
        $b->status = $won ? RoamBattle::FINISHED : RoamBattle::VOID;
        $b->save();
        if ($won) {
            Player::whereKey($won)->increment('battle_wins');
            Player::whereKey(array_diff(array_column($racers, 'id'), $won))->increment('battle_losses');
        }
        $this->news('roam.battle', ['battle' => $b->payload()]);
        if ($won) {
            foreach ($this->members()->whereIn('player_id', array_column($racers, 'id')) as $m) {
                $this->news('roam.member', ['member' => $m->payload()]);
            }
        }
    }

    /** @return array{0: RoamBattle, 1: array<string, mixed>} */
    private function battleOf(RoamMember $me, int $battleId): array
    {
        $b = $this->world->battles()->find($battleId);
        $r = $b?->racer($me->player_id);
        abort_unless($r, 404, 'この対戦は見つかりません');

        return [$b, $r];
    }

    /** The battle a player is under way in. */
    private function battleOn(int $playerId): ?RoamBattle
    {
        return $this->world->battles()->where('status', RoamBattle::RACING)->get()
            ->first(fn (RoamBattle $b) => in_array($playerId, array_column($b->underWay(), 'id'), true));
    }

    // ------------------------------------------------------------------ the world

    /** What time alone has changed: who is not heard of has gone, requests and battles have run out. */
    private function settle(int $keep): void
    {
        $silent = $this->world->members()->where('seen_at', '<', self::silentSince())->where('player_id', '!=', $keep)->get();
        foreach ($silent as $m) {
            $this->unseat($m);
            if (! $this->world->exists) {
                return;
            }
        }
        foreach ($this->open() as $c) {
            if ($c->expires_at_ms <= $this->now) {
                $this->decide($c, true);
            }
        }
        foreach ($this->world->battles()->where('status', RoamBattle::RACING)->where('ends_at_ms', '<=', $this->now)->get() as $b) {
            $this->close($b);
        }
        $old = Carbon::createFromTimestampMs($this->now - self::KEPT_MS);
        $this->world->challenges()->where('status', '!=', RoamChallenge::OPEN)->where('updated_at', '<', $old)->delete();
        $this->world->battles()->where('status', '!=', RoamBattle::RACING)->where('updated_at', '<', $old)->delete();
    }

    /** Settles the worlds of a city that hold somebody who is not heard of any more (their games may all be gone). */
    private static function sweep(string $city): void
    {
        $codes = RoamWorld::where('city', $city)->whereHas('members', fn ($q) => $q->where('seen_at', '<', self::silentSince()))->pluck('code');
        foreach ($codes as $code) {
            self::hold($code, 0, fn () => null);
        }
    }

    /**
     * Locks a world's row, settles it, runs `$do` with it (null: no such world) and tells the news once all is
     * written. A refusal of `$do` comes after that: what `settle` did stays.
     */
    private static function hold(string $code, int $keep, Closure $do): mixed
    {
        [$street, $out, $refusal] = DB::transaction(function () use ($code, $keep, $do) {
            $world = RoamWorld::where('code', $code)->lockForUpdate()->first();
            $street = $world ? new self($world) : null;
            try {
                $street?->settle($keep);
            } catch (PDOException $e) {
                throw $e;
            } catch (\Throwable $e) {
                // (everybody who comes in settles what others left behind: one scene that cannot be settled would keep
                // them all out of the town. It is closed; who drives in it gets a seat in another)
                report($e);
                $world->delete();
                $street = null;
            }
            $out = $refusal = null;
            try {
                $out = $do($street?->world->exists ? $street : null);
            } catch (HttpExceptionInterface|ValidationException $e) {
                $refusal = $e;
            }
            if ($world?->exists) {
                $world->save(); // (the rev, counted up by `news`)
            }

            return [$street, $out, $refusal];
        }, 5);
        foreach ($street?->news ?? [] as [$name, $data]) {
            try {
                broadcast(new RoamNews($street->world->channelName(), $name, $data));
            } catch (\Throwable $e) {
                report($e); // the answers still carry the state, and every game asks for it again (`beat`)
                break;
            }
        }
        if ($refusal) {
            throw $refusal;
        }

        return $out;
    }

    /** @param array<string, mixed> $data */
    private function news(string $name, array $data): void
    {
        $this->world->rev++;
        $this->news[] = [$name, ['rev' => $this->world->rev] + $data];
    }

    /**
     * The world as one member sees it: everybody in it, what is on, and for a while what is over of their own.
     *
     * @return array<string, mixed>
     */
    private function seenBy(int $playerId): array
    {
        $recent = Carbon::createFromTimestampMs($this->now - self::TOLD_FOR_MS);
        // (what is over for longer is not even read: a few who ask and take it back without end would leave hundreds of
        // rows behind, and every request of everybody here reads them with the world's row held)
        $on = fn (string $status) => fn ($q) => $q->where('status', $status)->orWhere('updated_at', '>=', $recent);

        return [
            'code' => $this->world->code,
            'city' => $this->world->city,
            'channel' => 'presence-'.$this->world->channelName(),
            'rev' => $this->world->rev,
            'me' => $playerId,
            'members' => $this->members()->map(fn (RoamMember $m) => $m->payload())->values()->all(),
            'challenges' => $this->world->challenges()->where($on(RoamChallenge::OPEN))->get()
                ->filter(fn (RoamChallenge $c) => $c->isOpen() || ($c->concerns($playerId) && $c->updated_at >= $recent))
                ->map(fn (RoamChallenge $c) => $c->payload($playerId))->values()->all(),
            'battles' => $this->world->battles()->where($on(RoamBattle::RACING))->get()
                ->filter(fn (RoamBattle $b) => $b->isRacing() || ($b->racer($playerId) && $b->updated_at >= $recent))
                ->map(fn (RoamBattle $b) => $b->payload())->values()->all(),
        ];
    }

    /** @return Collection<int, RoamMember> by player id, in the order of their seats */
    private function members(): Collection
    {
        return $this->world->members()->with('player')->get()->keyBy('player_id');
    }

    /** @return Collection<int, RoamChallenge> */
    private function open(): Collection
    {
        return $this->world->challenges()->where('status', RoamChallenge::OPEN)->get();
    }

    private static function silentSince(): Carbon
    {
        return now()->subMilliseconds((int) config('game.roam.silent_ms'));
    }
}
