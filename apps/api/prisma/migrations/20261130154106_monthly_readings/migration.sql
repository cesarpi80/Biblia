/*
  Warnings:

  - You are about to drop the column `book_code` on the `monthly_book` table. All the data in the column will be lost.
  - You are about to drop the column `from_chapter` on the `monthly_book` table. All the data in the column will be lost.
  - You are about to drop the column `to_chapter` on the `monthly_book` table. All the data in the column will be lost.

*/
-- Plans from the whole-book splitter have no daily readings; they are dropped and
-- the super admin chooses the month's books again (no production data yet).
DELETE FROM "monthly_book";

-- AlterTable
ALTER TABLE "monthly_book" DROP COLUMN "book_code",
DROP COLUMN "from_chapter",
DROP COLUMN "to_chapter";

-- CreateTable
CREATE TABLE "monthly_plans" (
    "id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "books" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "monthly_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_book_days" (
    "id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "day_number" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "segment_number" INTEGER NOT NULL,
    "chapters" TEXT[],
    "verse_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "monthly_book_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_summaries" (
    "id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "blocks" JSONB NOT NULL,
    "status" "SeriesStatus" NOT NULL DEFAULT 'draft',
    "author_id" UUID,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "monthly_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passage_word_counts" (
    "id" UUID NOT NULL,
    "passage_id" UUID NOT NULL,
    "bible_version_id" UUID NOT NULL,
    "word_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "passage_word_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_monthly_readings" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "day_number" INTEGER NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_monthly_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_badges" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "ref" TEXT NOT NULL DEFAULT '',
    "earned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_badges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "monthly_plans_month_key" ON "monthly_plans"("month");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_book_days_month_day_number_key" ON "monthly_book_days"("month", "day_number");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_summaries_month_key" ON "monthly_summaries"("month");

-- CreateIndex
CREATE UNIQUE INDEX "passage_word_counts_passage_id_bible_version_id_key" ON "passage_word_counts"("passage_id", "bible_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_monthly_readings_user_id_month_day_number_key" ON "user_monthly_readings"("user_id", "month", "day_number");

-- CreateIndex
CREATE UNIQUE INDEX "user_badges_user_id_code_ref_key" ON "user_badges"("user_id", "code", "ref");

-- AddForeignKey
ALTER TABLE "monthly_book" ADD CONSTRAINT "monthly_book_month_fkey" FOREIGN KEY ("month") REFERENCES "monthly_plans"("month") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_book_days" ADD CONSTRAINT "monthly_book_days_month_fkey" FOREIGN KEY ("month") REFERENCES "monthly_plans"("month") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_summaries" ADD CONSTRAINT "monthly_summaries_month_fkey" FOREIGN KEY ("month") REFERENCES "monthly_plans"("month") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_summaries" ADD CONSTRAINT "monthly_summaries_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passage_word_counts" ADD CONSTRAINT "passage_word_counts_passage_id_fkey" FOREIGN KEY ("passage_id") REFERENCES "passages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passage_word_counts" ADD CONSTRAINT "passage_word_counts_bible_version_id_fkey" FOREIGN KEY ("bible_version_id") REFERENCES "bible_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_monthly_readings" ADD CONSTRAINT "user_monthly_readings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_monthly_readings" ADD CONSTRAINT "user_monthly_readings_month_fkey" FOREIGN KEY ("month") REFERENCES "monthly_plans"("month") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
