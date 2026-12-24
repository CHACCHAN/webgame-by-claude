<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // The relay needs no database, but every five seconds it looks into the cache for a word to restart (nobody here
        // gives it: the pod's entrypoint starts the relay). In the database that ended it whenever the database was away
        // for a moment, and everybody's races and the free mode with it.
        if ($this->app->runningConsoleCommand('reverb:start')) {
            config(['cache.default' => 'array']);
        }
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // limits per player, so that friends behind one router are not throttled together; per address only above what a
        // street scene full of them needs, since anybody can be many guests
        $player = fn (Request $request) => $request->attributes->get('player')?->id ?? $request->ip();
        $address = fn (Request $request) => 'address:'.$request->ip();
        // online rooms poll and update often
        RateLimiter::for('rooms', fn (Request $request) => [
            Limit::perMinute(240)->by('room:'.$player($request)), Limit::perMinute(1200)->by($address($request)),
        ]);
        // the free mode: a report every 25 s, more only while the socket is down (every 4 s) or somebody is being asked for a
        // battle. All that concerns a world goes one after another, and coming in even for all worlds together
        // (App\Services\RoamStreet), and whoever waits holds one of the 16 PHP workers: twenty requests a second of one
        // address were enough to keep everybody waiting, for any answer of the server. So the addresses are counted in
        // tens of seconds: a minute's worth at once would do the same. (A whole street scene behind one router comes in at
        // once, 24, and asks 60 times in ten seconds while none of them has a socket.)
        RateLimiter::for('roam', fn (Request $request) => [
            Limit::perMinute(120)->by('roam:'.$player($request)), Limit::perSecond(60, 10)->by($address($request)),
        ]);
        RateLimiter::for('roam-join', fn (Request $request) => [
            Limit::perMinute(20)->by('join:'.$player($request)), Limit::perSecond(24, 10)->by($address($request)),
        ]);
        // the rivals' model: one race asks every few seconds at most; per address (no player is needed to race a rival)
        RateLimiter::for('ai', fn (Request $request) => Limit::perMinute(45)->by('ai:'.$request->ip()));
        // the desk's model (config/desk.php): per address a minute and a day, and all addresses together a day (what
        // the desk may cost at the gateway whatever happens). The form is not stopped by these: it has its own count
        $busy = fn (string $message) => fn () => response()->json(['message' => $message], 429);
        RateLimiter::for('desk', fn (Request $request) => [
            Limit::perMinute((int) config('desk.chat_per_minute'))->by('desk-m:'.$request->ip())
                ->response($busy('質問が続いています。1分ほど待ってからもう一度お試しください。')),
            Limit::perDay((int) config('desk.chat_per_day'))->by('desk-d:'.$request->ip())
                ->response($busy('本日のAI窓口の利用回数に達しました。報告・要望はフォームから送れます。')),
            Limit::perDay((int) config('desk.chat_total_per_day'))->by('desk-all')
                ->response($busy('AI窓口が混み合っています。報告・要望はフォームから送れます。')),
        ]);
    }
}
