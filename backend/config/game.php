<?php

/*
| Game content metadata shared with the frontend. The authoritative lists of
| tracks and cars live here so that submitted runs can be validated.
*/

/*
| Content that is in the code but not yet open to players (the frontend's switch of the same name:
| frontend/src/game/release.ts; a vitest compares the two). An entry with 'release' => '<name>' is left out of
| `tracks` / `cars` until its name is true here, so nothing can be listed, raced or recorded on it before; the whole
| catalogue stays readable as `catalog` (tests).
*/
$release = [
    'edwards' => true,
    'tanks' => true,
    // (the free mode's street trees: nothing the server lists)
    'citytrees' => false,
    // (the free mode's traffic: nothing the server lists)
    'cityfleet' => false,
    // (the free mode's people: nothing the server lists; the desk's resources/desk/knowledge.md says that nobody walks
    // there: it changes with this)
    'citypeople' => false,
    // (the free mode's private railway line and its level crossings: nothing the server lists)
    'cityline' => false,
    // (the loose things in the free mode's streets: nothing the server lists)
    'citythings' => false,
];
$open = fn (array $list): array => array_filter($list, fn (array $e): bool => ! isset($e['release']) || $release[$e['release']]);

$tracks = [
    // min_time_ms: anything faster is physically impossible on the course. With the cockroach, the fastest vehicle
    // (twice the grip since 2026-11-10, Mach 1 at the top), a lap on the racing line at its full limits (downforce
    // grip included, no speed cap; frontend tools/sim-run.ts and the course's racing line) takes 37.5 / 30.5 / 27.6 s
    // on the passes and 27.5 s on the autobahn: the floors are ~85 % of those
    'oboro-downhill' => [
        'name' => '朧峠 ダウンヒル',
        'name_en' => 'Oboro Pass Downhill',
        'sectors' => 4,
        'min_time_ms' => 32_000,
        'max_time_ms' => 30 * 60_000,
    ],
    'kirifuri-lakeside' => [
        'name' => '霧降湖 レイクサイド',
        'name_en' => 'Kirifuri Lakeside',
        'sectors' => 4,
        'min_time_ms' => 26_000,
        'max_time_ms' => 30 * 60_000,
    ],
    'tenrou-skyline' => [
        'name' => '天狼スカイライン',
        'name_en' => 'Tenrou Skyline',
        'sectors' => 4,
        'min_time_ms' => 23_500,
        'max_time_ms' => 30 * 60_000,
    ],
    // 8.6 km of motorway from a standing start: the U9 Xtreme's AI ~64 s (503 km/h), the cockroach's AI 35.5 s; the
    // cockroach at its limits (Mach 1 for ~5 km) 27.5 s
    'autobahn' => [
        'name' => 'アウトバーン',
        'name_en' => 'Autobahn',
        'sectors' => 4,
        'min_time_ms' => 23_000,
        'max_time_ms' => 30 * 60_000,
    ],
    // 11.9 km from the ramp to the lakebed runway: nothing on wheels here passes Mach 1.2 (the Su-47 at its top),
    // and at Mach 1 all the way the distance alone takes 35 s: the floor is 85 % of that
    'edwards' => [
        'name' => 'エドワーズ空軍基地',
        'name_en' => 'Edwards AFB',
        'sectors' => 4,
        'min_time_ms' => 30_000,
        'max_time_ms' => 30 * 60_000,
        'release' => 'edwards',
    ],
];

// ids are stable (stored runs and ghosts refer to them); names follow the car models in use
$cars = [
    'hayate' => ['name' => 'SPRINTER TRUENO AE86'],
    's15' => ['name' => 'SILVIA spec-R (S15)'],
    'shiden' => ['name' => 'RX-7 (FD3S)'],
    'supra' => ['name' => 'SUPRA RZ (JZA80)'],
    'raijin' => ['name' => 'IMPREZA WRX STI'],
    'r34' => ['name' => 'SKYLINE GT-R (BNR34)'],
    // electric: the Cybertruck (Cyberbeast) and the fastest production EV (frontend vehicle/carSpecs.ts)
    'cybertruck' => ['name' => 'CYBERTRUCK'],
    'u9' => ['name' => 'YANGWANG U9 Xtreme'],
    'su7' => ['name' => 'XIAOMI SU7 Max'],
    // motorcycles (frontend vehicle/bikes.ts)
    'nsr250r' => ['name' => 'NSR250R'],
    'ninjah2' => ['name' => 'Ninja H2'],
    'hayabusa' => ['name' => 'GSX1300R 隼'],
    // tanks (frontend vehicle/tanks.ts): they run on every course; their guns are the game's own business (a hit
    // puts the vehicle hit back on the road: nothing of it reaches the server, a run counts like any other)
    'type10' => ['name' => '10式戦車', 'release' => 'tanks'],
    'type16' => ['name' => '16式機動戦闘車', 'release' => 'tanks'],
    'leopard2a5' => ['name' => 'Leopard 2A5', 'release' => 'tanks'],
    'm1a2' => ['name' => 'M1A2 SEPv3', 'release' => 'tanks'],
    't14' => ['name' => 'T-14 アルマータ', 'release' => 'tanks'],
    // joke entries: three-car trains (frontend vehicle/trains.ts)
    'jr209' => ['name' => '209系'],
    'e231' => ['name' => 'E231系'],
    'e233' => ['name' => 'E233系'],
    'e235' => ['name' => 'E235系'],
    'keikyu1000' => ['name' => '京急新1000形'],
    'tobu30000' => ['name' => '東武30000系'],
    'tobu50000' => ['name' => '東武50000系'],
    'tobu80000' => ['name' => '東武80000系'],
    'tobu90000' => ['name' => '東武90000系'],
    'e5' => ['name' => '新幹線E5系'],
    'l0' => ['name' => 'L0系'],
    // joke entry: the giant cockroach (frontend vehicle/roach.ts), the quickest on the mountain passes
    'roach' => ['name' => 'ゴキブリ'],
    // fighters, driven on the ground (frontend vehicle/jets.ts): 'courses' = the only courses they may be used on
    // (App\Support\Vehicles, the one place that asks: rooms and runs are refused elsewhere; the client's
    // `vehiclesFor` says the same, a vitest compares)
    'f15j' => ['name' => 'F-15J イーグル', 'courses' => ['edwards'], 'release' => 'edwards'],
    'f15c' => ['name' => 'F-15C イーグル', 'courses' => ['edwards'], 'release' => 'edwards'],
    'su47' => ['name' => 'Su-47 ベールクト', 'courses' => ['edwards'], 'release' => 'edwards'],
];

return [
    'version' => env('GAME_VERSION', '3.6.0'),

    'release' => $release,
    'catalog' => ['tracks' => $tracks, 'cars' => $cars],
    'tracks' => $open($tracks),

    // race conditions a room can be created with (the client's TimeOfDay)
    'times_of_day' => ['night', 'rain', 'dawn'],

    'cars' => $open($cars),

    'modes' => ['time_attack', 'rival', 'ghost'],

    // Online battle rooms
    'online' => [
        'max_players' => 5,
        'min_players_to_start' => 2,
        // the green light is this far after the host presses start (countdown on every client)
        'start_delay_ms' => 6_000,
        // rooms idle longer than this are removed when new rooms are created
        'room_ttl_minutes' => 120,
    ],

    // The free mode (App\Services\RoamStreet): players share the streets of a city, `max_players` at most in one
    // street scene (a "world", with a code friends come in by), and ask whom they meet for a battle
    'roam' => [
        // the cities, and the ground each covers: metres from its middle to the east / west and to the south / north
        'cities' => [
            'shinjuku' => ['name' => '新宿区', 'half_x' => 4096, 'half_z' => 3584],
        ],
        'max_players' => 24,
        // every game reports itself this often; who is not heard of for `silent_ms` has gone (a tab in the background
        // still gets its timers once a minute)
        'beat_ms' => 25_000,
        'silent_ms' => 90_000,
        // a battle request: how many can be asked at once, how long it stays open, and how long the asker has to wait
        // before asking the same player again after a no (or after the third request taken back before an answer)
        'max_asked' => 3,
        'ask_ms' => 25_000,
        'cooldown_ms' => 30_000,
        // from the last yes to the green light: everybody is put on the grid, then the countdown
        'start_delay_ms' => 9_000,
        // a route through the city (App\Support\RoamRoute)
        'route' => ['min_m' => 400, 'max_m' => 8_000, 'max_points' => 200, 'max_checkpoints' => 24],
        // a battle nobody finishes is over a minute after the time the route takes at this speed (m/s); once the first
        // one is home the others have half of that one's time left, at least `close_ms`
        'slowest_mps' => 5,
        'close_ms' => 45_000,
        // what each vehicle does flat out on the level (km/h): the floor of a time is the route at 1.1 times that. The
        // figures are the simulation's own (frontend vehicle/vehicleStats.json; a vitest compares them). A vehicle
        // of App\Support\Vehicles::inCity without a figure here would have no floor: the vitest wants one for each
        'top_kmh' => [
            'hayate' => 173, 's15' => 205, 'shiden' => 230, 'supra' => 224, 'raijin' => 222, 'r34' => 225,
            'cybertruck' => 210, 'u9' => 503, 'su7' => 266,
            'nsr250r' => 187, 'ninjah2' => 330, 'hayabusa' => 314,
            'type10' => 71, 'type16' => 100, 'leopard2a5' => 71, 'm1a2' => 68, 't14' => 81,
            'jr209' => 110, 'e231' => 120, 'e233' => 120, 'e235' => 120, 'keikyu1000' => 130, 'tobu30000' => 120,
            'tobu50000' => 120, 'tobu80000' => 120, 'tobu90000' => 120, 'e5' => 320, 'l0' => 501,
            'roach' => 1227,
        ],
    ],

    // Ghost recordings: max decoded payload size (bytes) and sampling bounds.
    'ghost' => [
        'max_base64_length' => 2_000_000,
        'min_interval_ms' => 16,
        'max_interval_ms' => 200,
    ],
];
