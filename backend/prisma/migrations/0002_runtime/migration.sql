BEGIN;

-- CreateTable
CREATE TABLE "runtime_entries" (
    "key" VARCHAR(128) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "payload" JSONB,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "runtime_entries_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "runtime_entries_expires_at_idx" ON "runtime_entries"("expires_at");

COMMIT;
