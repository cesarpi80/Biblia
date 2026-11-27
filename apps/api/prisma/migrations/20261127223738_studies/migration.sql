-- CreateEnum
CREATE TYPE "SeriesScope" AS ENUM ('global', 'church');

-- CreateEnum
CREATE TYPE "SeriesStatus" AS ENUM ('draft', 'published');

-- CreateEnum
CREATE TYPE "BlockType" AS ENUM ('hook', 'passage', 'insight', 'reveal', 'choice', 'journal', 'compare', 'action', 'prayer', 'memory', 'connect');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "reminder_time" TEXT,
ADD COLUMN     "time_zone" TEXT NOT NULL DEFAULT 'UTC';

-- CreateTable
CREATE TABLE "topics" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name_es" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_sensitive" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "series" (
    "id" UUID NOT NULL,
    "topic_id" UUID NOT NULL,
    "track" "Track" NOT NULL,
    "scope" "SeriesScope" NOT NULL,
    "church_id" UUID,
    "title_es" TEXT NOT NULL DEFAULT '',
    "title_en" TEXT NOT NULL DEFAULT '',
    "summary_es" TEXT NOT NULL DEFAULT '',
    "summary_en" TEXT NOT NULL DEFAULT '',
    "days_count" INTEGER NOT NULL DEFAULT 0,
    "status" "SeriesStatus" NOT NULL DEFAULT 'draft',
    "author_id" UUID,
    "complete_es" BOOLEAN NOT NULL DEFAULT false,
    "complete_en" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMPTZ(3),
    "first_published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "series_days" (
    "id" UUID NOT NULL,
    "series_id" UUID NOT NULL,
    "day_number" INTEGER NOT NULL,
    "title_es" TEXT NOT NULL DEFAULT '',
    "title_en" TEXT NOT NULL DEFAULT '',
    "minutes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "series_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "day_blocks" (
    "id" UUID NOT NULL,
    "day_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "type" "BlockType" NOT NULL,
    "content_es" JSONB,
    "content_en" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "day_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "block_passages" (
    "id" UUID NOT NULL,
    "block_id" UUID NOT NULL,
    "passage_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "block_passages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_series_progress" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "series_id" UUID NOT NULL,
    "current_day" INTEGER NOT NULL DEFAULT 1,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_series_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_day_completions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "day_id" UUID NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_day_completions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_block_answers" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "block_id" UUID NOT NULL,
    "answer" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_block_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "topics_slug_key" ON "topics"("slug");

-- CreateIndex
CREATE INDEX "series_status_scope_church_id_idx" ON "series"("status", "scope", "church_id");

-- CreateIndex
CREATE INDEX "series_topic_id_track_idx" ON "series"("topic_id", "track");

-- CreateIndex
CREATE INDEX "series_church_id_first_published_at_idx" ON "series"("church_id", "first_published_at");

-- CreateIndex
CREATE UNIQUE INDEX "series_days_series_id_day_number_key" ON "series_days"("series_id", "day_number");

-- CreateIndex
CREATE INDEX "day_blocks_day_id_sort_order_idx" ON "day_blocks"("day_id", "sort_order");

-- CreateIndex
CREATE INDEX "block_passages_passage_id_idx" ON "block_passages"("passage_id");

-- CreateIndex
CREATE UNIQUE INDEX "block_passages_block_id_sort_order_key" ON "block_passages"("block_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "user_series_progress_user_id_series_id_key" ON "user_series_progress"("user_id", "series_id");

-- CreateIndex
CREATE INDEX "user_day_completions_user_id_completed_at_idx" ON "user_day_completions"("user_id", "completed_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_day_completions_user_id_day_id_key" ON "user_day_completions"("user_id", "day_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_block_answers_user_id_block_id_key" ON "user_block_answers"("user_id", "block_id");

-- AddForeignKey
ALTER TABLE "series" ADD CONSTRAINT "series_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "series" ADD CONSTRAINT "series_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "series" ADD CONSTRAINT "series_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "series_days" ADD CONSTRAINT "series_days_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "day_blocks" ADD CONSTRAINT "day_blocks_day_id_fkey" FOREIGN KEY ("day_id") REFERENCES "series_days"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "block_passages" ADD CONSTRAINT "block_passages_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "day_blocks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "block_passages" ADD CONSTRAINT "block_passages_passage_id_fkey" FOREIGN KEY ("passage_id") REFERENCES "passages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_series_progress" ADD CONSTRAINT "user_series_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_series_progress" ADD CONSTRAINT "user_series_progress_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_day_completions" ADD CONSTRAINT "user_day_completions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_day_completions" ADD CONSTRAINT "user_day_completions_day_id_fkey" FOREIGN KEY ("day_id") REFERENCES "series_days"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_block_answers" ADD CONSTRAINT "user_block_answers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_block_answers" ADD CONSTRAINT "user_block_answers_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "day_blocks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
