<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // the free mode (App\Services\RoamStreet): street scenes of a city, gone with the last one who leaves
        Schema::create('roam_worlds', function (Blueprint $table) {
            $table->id();
            $table->string('code', 8)->unique();
            $table->string('city', 40)->index();
            // counts what has happened in it, one up for every message on its channel
            $table->unsignedBigInteger('rev')->default(0);
            $table->timestamps();
        });

        // a player's seat: one in all of them
        Schema::create('roam_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('roam_world_id')->constrained()->cascadeOnDelete();
            $table->foreignId('player_id')->unique()->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('slot');
            $table->string('car_id', 20);
            $table->string('color', 7)->nullable();
            $table->string('time_of_day', 16)->default('night');
            // takes battle requests
            $table->boolean('accepts')->default(true);
            // where they were at the last report, to 10 m (null: nowhere yet)
            $table->integer('x')->nullable();
            $table->integer('z')->nullable();
            // when this sitting began (unix epoch ms): a page that finds another number here has been followed by another
            $table->unsignedBigInteger('since_ms');
            $table->timestamp('seen_at')->index();
            $table->timestamps();
            $table->unique(['roam_world_id', 'slot']);
        });

        // who asks whom for a battle; kept a little after it is over (the wait after a no, games that missed the news)
        Schema::create('roam_challenges', function (Blueprint $table) {
            $table->id();
            $table->foreignId('roam_world_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('from_player_id');
            $table->string('kind', 16); // sprint | course
            $table->string('status', 16)->default('open'); // open | accepted | refused | withdrawn | expired
            $table->json('asked'); // [{id, accept: null | bool, at: ms | null}]
            $table->string('time_of_day', 16);
            $table->json('route')->nullable(); // a sprint's
            $table->string('track_id', 40)->nullable(); // a course battle's
            $table->unsignedBigInteger('expires_at_ms');
            $table->string('room_code', 8)->nullable();
            $table->unsignedBigInteger('battle_id')->nullable();
            $table->timestamps();
        });

        Schema::create('roam_battles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('roam_world_id')->constrained()->cascadeOnDelete();
            $table->string('status', 16)->default('racing'); // racing | finished | void
            $table->unsignedInteger('seed');
            $table->string('time_of_day', 16);
            $table->json('route');
            $table->json('racers'); // in grid order: [{id, name, car_id, color, slot, finish_ms, retired, place}]
            $table->unsignedBigInteger('start_at_ms'); // unix epoch ms of the green light
            $table->unsignedBigInteger('ends_at_ms');
            $table->timestamps();
        });

        // street battles won and lost: a member's for good, a guest's as long as the guest is there
        Schema::table('players', function (Blueprint $table) {
            $table->unsignedInteger('battle_wins')->default(0);
            $table->unsignedInteger('battle_losses')->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('players', function (Blueprint $table) {
            $table->dropColumn(['battle_wins', 'battle_losses']);
        });
        Schema::dropIfExists('roam_battles');
        Schema::dropIfExists('roam_challenges');
        Schema::dropIfExists('roam_members');
        Schema::dropIfExists('roam_worlds');
    }
};
