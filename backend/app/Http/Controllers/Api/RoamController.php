<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Player;
use App\Models\RoamMember;
use App\Services\RoamStreet;
use App\Support\RoamRoute;
use App\Support\Vehicles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\In;

/**
 * The free mode: driving about a city with others. What a request may say is checked here; the rules of a street
 * scene and what it tells its members are App\Services\RoamStreet's. The vehicles' states go from game to game as
 * client events on the scene's presence channel (Laravel Reverb), as in the rooms. Every answer but `index` and
 * `leave` is the whole scene as the player sees it.
 */
class RoamController extends Controller
{
    /** as the rooms': any well-formed paint; the game that draws it knows which ones a vehicle offers */
    private const COLOR_RULE = ['sometimes', 'nullable', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'];

    public function index(): JsonResponse
    {
        return response()->json(RoamStreet::driving());
    }

    public function join(Request $request): JsonResponse
    {
        $data = $request->validate([
            'city' => ['required', 'string', Rule::in(array_keys(config('game.roam.cities')))],
            'car_id' => ['required', 'string', self::vehicle()],
            'color' => self::COLOR_RULE,
            'code' => ['sometimes', 'nullable', 'string', 'max:8'],
            'time_of_day' => ['sometimes', 'string', Rule::in(config('game.times_of_day'))],
            'accepts' => ['sometimes', 'boolean'],
        ], self::messages());
        $code = trim($data['code'] ?? '');
        $seen = RoamStreet::join($this->player($request), $data['city'], $code === '' ? null : $code, [
            'car_id' => $data['car_id'],
            'color' => self::color($data),
            'time_of_day' => $data['time_of_day'] ?? 'night',
            'accepts' => $data['accepts'] ?? true,
        ]);

        return self::scene($request, $seen + ['limits' => [
            'max_players' => (int) config('game.roam.max_players'),
            'max_asked' => (int) config('game.roam.max_asked'),
            'beat_ms' => (int) config('game.roam.beat_ms'),
            'ask_ms' => (int) config('game.roam.ask_ms'),
            'route' => config('game.roam.route'),
        ]]);
    }

    /** The member's own state: vehicle, paint, sky, and whether battle requests are welcome. */
    public function update(Request $request, string $code): JsonResponse
    {
        $data = $request->validate([
            'car_id' => ['sometimes', 'string', self::vehicle()],
            'color' => self::COLOR_RULE,
            'time_of_day' => ['sometimes', 'string', Rule::in(config('game.times_of_day'))],
            'accepts' => ['sometimes', 'boolean'],
        ], self::messages());
        if (array_key_exists('color', $data)) {
            $data['color'] = self::color($data);
        }

        return $this->change($request, $code, fn (RoamStreet $s, RoamMember $me) => $s->alter($me, $data));
    }

    /** "Still here", with the place to 10 m; the answer brings whatever the socket has lost. */
    public function beat(Request $request, string $code): JsonResponse
    {
        $data = $request->validate([
            'x' => ['sometimes', 'nullable', 'integer', 'between:-100000,100000'],
            'z' => ['sometimes', 'nullable', 'integer', 'between:-100000,100000'],
        ]);

        return $this->change($request, $code, fn (RoamStreet $s, RoamMember $me) => $s->beat($me, $data['x'] ?? null, $data['z'] ?? null));
    }

    /** Also the last word of a page that is being closed (a `fetch` with `keepalive`). */
    public function leave(Request $request, string $code): JsonResponse
    {
        return response()->json(RoamStreet::change($code, $this->player($request), fn (RoamStreet $s, RoamMember $me) => $s->leave($me)));
    }

    /**
     * Asks up to three others for a battle: `sprint` along a route through the city (App\Support\RoamRoute), under
     * the asker's sky for all, or `course` on one of the game's courses in a room of the online battles.
     */
    public function challenge(Request $request, string $code): JsonResponse
    {
        $data = $request->validate([
            'to' => ['required', 'array', 'list', 'min:1', 'max:'.config('game.roam.max_asked')],
            'to.*' => ['integer', 'distinct'],
            'kind' => ['required', 'string', 'in:sprint,course'],
            'time_of_day' => ['sometimes', 'string', Rule::in(config('game.times_of_day'))],
            'track_id' => ['required_if:kind,course', 'string', Rule::in(array_keys(config('game.tracks')))],
        ], self::messages());

        return $this->change($request, $code, function (RoamStreet $s, RoamMember $me) use ($request, $data) {
            $sprint = $data['kind'] === 'sprint';
            $s->ask(
                $me,
                array_map(intval(...), $data['to']),
                $data['time_of_day'] ?? $me->time_of_day,
                $sprint ? RoamRoute::from($request->input('route'), config('game.roam.cities.'.$me->world->city)) : null,
                $sprint ? null : $data['track_id'],
            );
        });
    }

    public function answer(Request $request, string $code, int $id): JsonResponse
    {
        $data = $request->validate(['accept' => ['required', 'boolean']]);

        return $this->change($request, $code, fn (RoamStreet $s, RoamMember $me) => $s->answer($me, $id, (bool) $data['accept']));
    }

    public function withdraw(Request $request, string $code, int $id): JsonResponse
    {
        return $this->change($request, $code, fn (RoamStreet $s, RoamMember $me) => $s->withdraw($me, $id));
    }

    public function finish(Request $request, string $code, int $id): JsonResponse
    {
        $data = $request->validate(['time_ms' => ['required', 'integer', 'min:1', 'max:86400000']]);

        return $this->change($request, $code, fn (RoamStreet $s, RoamMember $me) => $s->finish($me, $id, (int) $data['time_ms']));
    }

    public function retire(Request $request, string $code, int $id): JsonResponse
    {
        return $this->change($request, $code, fn (RoamStreet $s, RoamMember $me) => $s->retire($me, $id));
    }

    private function change(Request $request, string $code, \Closure $do): JsonResponse
    {
        return self::scene($request, RoamStreet::change($code, $this->player($request), $do));
    }

    /**
     * The answer, with the time it leaves (all games of a battle start by this clock) and how much of the wait for it
     * was this server's work: what remains is the way here and back, half of which is what a game does not know
     * (frontend game/roam/serverClock.ts).
     *
     * @param  array<string, mixed>  $seen
     */
    private static function scene(Request $request, array $seen): JsonResponse
    {
        $since = (float) $request->server('REQUEST_TIME_FLOAT', microtime(true));

        return response()->json($seen + [
            'server_time_ms' => now()->getTimestampMs(),
            'server_took_ms' => max(0, (int) round((microtime(true) - $since) * 1000)),
        ]);
    }

    private function player(Request $request): Player
    {
        return $request->attributes->get('player');
    }

    /** What may be driven in a city: not the fighters. */
    private static function vehicle(): In
    {
        return Rule::in(Vehicles::inCity());
    }

    /** @return array<string, string> */
    private static function messages(): array
    {
        return ['car_id.in' => 'この乗り物では街を走れません', 'city.in' => 'この街はまだありません', 'track_id.required_if' => 'コースを指定してください'];
    }

    /** @param array<string, mixed> $data */
    private static function color(array $data): ?string
    {
        return isset($data['color']) ? strtolower($data['color']) : null;
    }
}
