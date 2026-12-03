-- Every timestamp comes from the database clock.
-- Prisma fills @default(now()) and @updatedAt from the app server's clock; raw-SQL writes use the
-- database clock. Mixing the two let ledger rows appear out of order when the clocks drifted.
-- Now Prisma leaves these columns to the database (dbgenerated defaults) and a trigger sets
-- "updatedAt" on every UPDATE, whoever issues it.

-- AlterTable
ALTER TABLE "Booking" ALTER COLUMN "createdAt" SET DEFAULT now(),
ALTER COLUMN "updatedAt" SET DEFAULT now();

-- AlterTable
ALTER TABLE "Concert" ALTER COLUMN "createdAt" SET DEFAULT now(),
ALTER COLUMN "updatedAt" SET DEFAULT now();

-- AlterTable
ALTER TABLE "Hold" ALTER COLUMN "createdAt" SET DEFAULT now(),
ALTER COLUMN "updatedAt" SET DEFAULT now();

-- AlterTable
ALTER TABLE "IdempotencyRecord" ALTER COLUMN "createdAt" SET DEFAULT now();

-- AlterTable
ALTER TABLE "InventoryLedger" ADD COLUMN     "sequence" BIGSERIAL NOT NULL,
ALTER COLUMN "createdAt" SET DEFAULT now();

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "createdAt" SET DEFAULT now(),
ALTER COLUMN "updatedAt" SET DEFAULT now();

-- CreateIndex
CREATE UNIQUE INDEX "InventoryLedger_sequence_key" ON "InventoryLedger"("sequence");


-- Existing ledger rows are numbered in storage order (fine: no deployed data exists yet).

-- updatedAt: database clock on every UPDATE (Prisma no longer sets it).
CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW."updatedAt" := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "User_set_updated_at" BEFORE UPDATE ON "User"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "Concert_set_updated_at" BEFORE UPDATE ON "Concert"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "Hold_set_updated_at" BEFORE UPDATE ON "Hold"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "Booking_set_updated_at" BEFORE UPDATE ON "Booking"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
