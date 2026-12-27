BEGIN;

-- CreateTable
CREATE TABLE "players" (
    "id" BIGSERIAL NOT NULL,
    "name" VARCHAR(16) NOT NULL,
    "token_hash" VARCHAR(64),
    "is_bot" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),
    "oidc_sub" VARCHAR(191),
    "token_expires_at" TIMESTAMP(0),
    "save" TEXT,
    "save_rev" INTEGER NOT NULL DEFAULT 0,
    "battle_wins" INTEGER NOT NULL DEFAULT 0,
    "battle_losses" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_sessions" (
    "id" BIGSERIAL NOT NULL,
    "player_id" BIGINT NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMP(0) NOT NULL,
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),

    CONSTRAINT "player_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "runs" (
    "id" BIGSERIAL NOT NULL,
    "player_id" BIGINT NOT NULL,
    "track_id" VARCHAR(40) NOT NULL,
    "car_id" VARCHAR(40) NOT NULL,
    "mode" VARCHAR(20) NOT NULL,
    "time_ms" INTEGER NOT NULL,
    "sector_ms" JSON NOT NULL,
    "rival_level" VARCHAR(20),
    "rival_won" BOOLEAN,
    "client_version" VARCHAR(20),
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),

    CONSTRAINT "runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ghosts" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT NOT NULL,
    "format" SMALLINT NOT NULL,
    "interval_ms" SMALLINT NOT NULL,
    "frame_count" INTEGER NOT NULL,
    "data" TEXT NOT NULL,
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),

    CONSTRAINT "ghosts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" BIGSERIAL NOT NULL,
    "code" VARCHAR(8) NOT NULL,
    "host_player_id" BIGINT NOT NULL,
    "track_id" VARCHAR(40) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'waiting',
    "race_no" INTEGER NOT NULL DEFAULT 0,
    "start_at_ms" BIGINT,
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),
    "time_of_day" VARCHAR(8) NOT NULL DEFAULT 'night',

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_players" (
    "id" BIGSERIAL NOT NULL,
    "room_id" BIGINT NOT NULL,
    "player_id" BIGINT NOT NULL,
    "car_id" VARCHAR(20) NOT NULL,
    "slot" SMALLINT NOT NULL,
    "finish_ms" INTEGER,
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "loaded" BOOLEAN NOT NULL DEFAULT false,
    "color" VARCHAR(7),

    CONSTRAINT "room_players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roam_members" (
    "id" BIGSERIAL NOT NULL,
    "roam_world_id" BIGINT NOT NULL,
    "player_id" BIGINT NOT NULL,
    "slot" SMALLINT NOT NULL,
    "car_id" VARCHAR(20) NOT NULL,
    "color" VARCHAR(7),
    "time_of_day" VARCHAR(16) NOT NULL DEFAULT 'night',
    "accepts" BOOLEAN NOT NULL DEFAULT true,
    "x" INTEGER,
    "z" INTEGER,
    "since_ms" BIGINT NOT NULL,
    "seen_at" TIMESTAMP(0) NOT NULL,
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),

    CONSTRAINT "roam_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roam_worlds" (
    "id" BIGSERIAL NOT NULL,
    "code" VARCHAR(8) NOT NULL,
    "city" VARCHAR(40) NOT NULL,
    "rev" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),

    CONSTRAINT "roam_worlds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roam_battles" (
    "id" BIGSERIAL NOT NULL,
    "roam_world_id" BIGINT NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'racing',
    "seed" INTEGER NOT NULL,
    "time_of_day" VARCHAR(16) NOT NULL,
    "route" JSON NOT NULL,
    "racers" JSON NOT NULL,
    "start_at_ms" BIGINT NOT NULL,
    "ends_at_ms" BIGINT NOT NULL,
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),

    CONSTRAINT "roam_battles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roam_challenges" (
    "id" BIGSERIAL NOT NULL,
    "roam_world_id" BIGINT NOT NULL,
    "from_player_id" BIGINT NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'open',
    "asked" JSON NOT NULL,
    "time_of_day" VARCHAR(16) NOT NULL,
    "route" JSON,
    "track_id" VARCHAR(40),
    "expires_at_ms" BIGINT NOT NULL,
    "room_code" VARCHAR(8),
    "battle_id" BIGINT,
    "created_at" TIMESTAMP(0),
    "updated_at" TIMESTAMP(0),

    CONSTRAINT "roam_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "players_token_hash_unique" ON "players"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "players_oidc_sub_unique" ON "players"("oidc_sub");

-- CreateIndex
CREATE UNIQUE INDEX "player_sessions_token_hash_unique" ON "player_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "player_sessions_expires_at_index" ON "player_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "runs_player_id_track_id_index" ON "runs"("player_id", "track_id");

-- CreateIndex
CREATE INDEX "runs_track_id_time_ms_index" ON "runs"("track_id", "time_ms");

-- CreateIndex
CREATE UNIQUE INDEX "ghosts_run_id_unique" ON "ghosts"("run_id");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_code_unique" ON "rooms"("code");

-- CreateIndex
CREATE UNIQUE INDEX "room_players_room_id_player_id_unique" ON "room_players"("room_id", "player_id");

-- CreateIndex
CREATE UNIQUE INDEX "room_players_room_id_slot_unique" ON "room_players"("room_id", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "roam_members_player_id_unique" ON "roam_members"("player_id");

-- CreateIndex
CREATE INDEX "roam_members_seen_at_index" ON "roam_members"("seen_at");

-- CreateIndex
CREATE UNIQUE INDEX "roam_members_roam_world_id_slot_unique" ON "roam_members"("roam_world_id", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "roam_worlds_code_unique" ON "roam_worlds"("code");

-- CreateIndex
CREATE INDEX "roam_worlds_city_index" ON "roam_worlds"("city");

-- AddForeignKey
ALTER TABLE "player_sessions" ADD CONSTRAINT "player_sessions_player_id_foreign" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "runs" ADD CONSTRAINT "runs_player_id_foreign" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ghosts" ADD CONSTRAINT "ghosts_run_id_foreign" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_host_player_id_foreign" FOREIGN KEY ("host_player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "room_players" ADD CONSTRAINT "room_players_player_id_foreign" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "room_players" ADD CONSTRAINT "room_players_room_id_foreign" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "roam_members" ADD CONSTRAINT "roam_members_player_id_foreign" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "roam_members" ADD CONSTRAINT "roam_members_roam_world_id_foreign" FOREIGN KEY ("roam_world_id") REFERENCES "roam_worlds"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "roam_battles" ADD CONSTRAINT "roam_battles_roam_world_id_foreign" FOREIGN KEY ("roam_world_id") REFERENCES "roam_worlds"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "roam_challenges" ADD CONSTRAINT "roam_challenges_roam_world_id_foreign" FOREIGN KEY ("roam_world_id") REFERENCES "roam_worlds"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

COMMIT;
