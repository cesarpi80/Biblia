-- CreateTable
CREATE TABLE "monthly_book" (
    "id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "book_code" TEXT NOT NULL,
    "segment_number" INTEGER NOT NULL,
    "from_chapter" INTEGER NOT NULL,
    "to_chapter" INTEGER NOT NULL,
    "verse_count" INTEGER NOT NULL,
    "active_from" DATE NOT NULL,
    "active_to" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "monthly_book_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crisis_resources" (
    "id" UUID NOT NULL,
    "country" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "url" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "crisis_resources_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "monthly_book_active_from_active_to_idx" ON "monthly_book"("active_from", "active_to");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_book_month_segment_number_key" ON "monthly_book"("month", "segment_number");

-- CreateIndex
CREATE INDEX "crisis_resources_country_idx" ON "crisis_resources"("country");
