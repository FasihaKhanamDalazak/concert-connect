-- CreateEnum
CREATE TYPE "ConcertStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Concert" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "description" TEXT,
    "artistName" TEXT NOT NULL,
    "venueName" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "imageUrl" TEXT,
    "capacity" INTEGER NOT NULL,
    "availableTickets" INTEGER NOT NULL,
    "organizerId" UUID NOT NULL,
    "status" "ConcertStatus" NOT NULL DEFAULT 'PUBLISHED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Concert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Concert_organizerId_idx" ON "Concert"("organizerId");

-- CreateIndex
CREATE INDEX "Concert_status_startsAt_idx" ON "Concert"("status", "startsAt");

-- AddForeignKey
ALTER TABLE "Concert" ADD CONSTRAINT "Concert_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express check constraints.
-- These make overselling impossible at the database level (goal G1).
ALTER TABLE "Concert" ADD CONSTRAINT "Concert_capacity_positive_check" CHECK ("capacity" > 0);
ALTER TABLE "Concert" ADD CONSTRAINT "Concert_available_range_check" CHECK ("availableTickets" >= 0 AND "availableTickets" <= "capacity");
ALTER TABLE "Concert" ADD CONSTRAINT "Concert_text_not_blank_check" CHECK (
  length(trim("title")) > 0 AND length(trim("artistName")) > 0
  AND length(trim("venueName")) > 0 AND length(trim("city")) > 0
);
