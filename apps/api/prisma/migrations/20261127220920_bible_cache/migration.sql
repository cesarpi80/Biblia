-- CreateEnum
CREATE TYPE "BibleVersionCode" AS ENUM ('RVR1960', 'KJV');

-- CreateEnum
CREATE TYPE "Testament" AS ENUM ('OT', 'NT');

-- CreateEnum
CREATE TYPE "BibleSyncKind" AS ENUM ('scheduled', 'publish', 'manual');

-- CreateEnum
CREATE TYPE "BibleSyncStatus" AS ENUM ('running', 'completed', 'completed_with_errors', 'skipped_budget', 'skipped_not_configured', 'failed');

-- CreateTable
CREATE TABLE "bible_versions" (
    "id" UUID NOT NULL,
    "code" "BibleVersionCode" NOT NULL,
    "api_bible_id" TEXT NOT NULL,
    "language" "Locale" NOT NULL,
    "copyright_text" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bible_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passages" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "testament" "Testament" NOT NULL,
    "verse_count" INTEGER NOT NULL,
    "book_code" TEXT NOT NULL,
    "start_chapter" INTEGER NOT NULL,
    "start_verse" INTEGER NOT NULL,
    "end_chapter" INTEGER NOT NULL,
    "end_verse" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "passages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passage_cache" (
    "id" UUID NOT NULL,
    "passage_id" UUID NOT NULL,
    "bible_version_id" UUID NOT NULL,
    "content" JSONB NOT NULL,
    "verse_count" INTEGER NOT NULL,
    "fums_token" TEXT,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "passage_cache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bible_api_calls" (
    "id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bible_api_calls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bible_sync_runs" (
    "id" UUID NOT NULL,
    "kind" "BibleSyncKind" NOT NULL,
    "status" "BibleSyncStatus" NOT NULL DEFAULT 'running',
    "planned_calls" INTEGER NOT NULL DEFAULT 0,
    "made_calls" INTEGER NOT NULL DEFAULT 0,
    "details" JSONB NOT NULL DEFAULT '{}',
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bible_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fums_queue" (
    "id" UUID NOT NULL,
    "fums_token" TEXT NOT NULL,
    "user_ref" TEXT NOT NULL,
    "device_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "viewed_at" TIMESTAMPTZ(3) NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "failed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fums_queue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bible_versions_code_key" ON "bible_versions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "passages_reference_key" ON "passages"("reference");

-- CreateIndex
CREATE INDEX "passage_cache_bible_version_id_fetched_at_idx" ON "passage_cache"("bible_version_id", "fetched_at");

-- CreateIndex
CREATE UNIQUE INDEX "passage_cache_passage_id_bible_version_id_key" ON "passage_cache"("passage_id", "bible_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "bible_api_calls_month_key" ON "bible_api_calls"("month");

-- CreateIndex
CREATE INDEX "bible_sync_runs_started_at_idx" ON "bible_sync_runs"("started_at");

-- CreateIndex
CREATE INDEX "fums_queue_sent_at_failed_at_viewed_at_idx" ON "fums_queue"("sent_at", "failed_at", "viewed_at");

-- AddForeignKey
ALTER TABLE "passage_cache" ADD CONSTRAINT "passage_cache_passage_id_fkey" FOREIGN KEY ("passage_id") REFERENCES "passages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passage_cache" ADD CONSTRAINT "passage_cache_bible_version_id_fkey" FOREIGN KEY ("bible_version_id") REFERENCES "bible_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
