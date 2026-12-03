-- AlterTable
ALTER TABLE "users" ALTER COLUMN "reminder_time" SET DEFAULT '08:00';

-- Existing accounts get the 08:00 reading reminder too; each person can change it or turn it off.
UPDATE "users" SET "reminder_time" = '08:00' WHERE "reminder_time" IS NULL;
