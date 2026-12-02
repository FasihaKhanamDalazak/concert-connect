-- CreateEnum
CREATE TYPE "LedgerOperation" AS ENUM ('HOLD_CREATED', 'HOLD_EXPIRED', 'HOLD_CANCELLED', 'BOOKING_CONFIRMED', 'BOOKING_CANCELLED');

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "bookingId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryLedger" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "concertId" UUID NOT NULL,
    "holdId" UUID,
    "bookingId" UUID,
    "operation" "LedgerOperation" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IdempotencyRecord_bookingId_idx" ON "IdempotencyRecord"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_userId_idempotencyKey_key" ON "IdempotencyRecord"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "InventoryLedger_concertId_idx" ON "InventoryLedger"("concertId");

-- CreateIndex
CREATE INDEX "InventoryLedger_holdId_idx" ON "InventoryLedger"("holdId");

-- CreateIndex
CREATE INDEX "InventoryLedger_bookingId_idx" ON "InventoryLedger"("bookingId");

-- AddForeignKey
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLedger" ADD CONSTRAINT "InventoryLedger_concertId_fkey" FOREIGN KEY ("concertId") REFERENCES "Concert"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLedger" ADD CONSTRAINT "InventoryLedger_holdId_fkey" FOREIGN KEY ("holdId") REFERENCES "Hold"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLedger" ADD CONSTRAINT "InventoryLedger_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express check constraints or triggers.
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_key_length_check"
  CHECK (length("idempotencyKey") BETWEEN 1 AND 255);
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_hash_format_check"
  CHECK ("requestHash" ~ '^[0-9a-f]{64}$');

-- quantity is the signed change to Concert.availableTickets; each operation has a fixed sign
-- and must reference the row it describes.
ALTER TABLE "InventoryLedger" ADD CONSTRAINT "InventoryLedger_operation_shape_check" CHECK (
  ("operation" = 'HOLD_CREATED' AND "quantity" < 0 AND "holdId" IS NOT NULL)
  OR ("operation" IN ('HOLD_EXPIRED', 'HOLD_CANCELLED') AND "quantity" > 0 AND "holdId" IS NOT NULL)
  OR ("operation" = 'BOOKING_CONFIRMED' AND "quantity" = 0 AND "bookingId" IS NOT NULL)
  OR ("operation" = 'BOOKING_CANCELLED' AND "quantity" > 0 AND "bookingId" IS NOT NULL)
);

-- The ledger is an audit trail: rows may be inserted, never changed or removed.
-- (TRUNCATE is still allowed so test suites can reset the database.)
CREATE FUNCTION "inventory_ledger_append_only"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'InventoryLedger is append-only (% is not allowed)', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "InventoryLedger_append_only"
  BEFORE UPDATE OR DELETE ON "InventoryLedger"
  FOR EACH ROW EXECUTE FUNCTION "inventory_ledger_append_only"();
