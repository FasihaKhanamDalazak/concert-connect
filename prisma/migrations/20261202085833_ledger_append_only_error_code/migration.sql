-- The append-only trigger raised SQLSTATE 23001 (restrict_violation). Prisma maps that code to
-- "Foreign key constraint violated" and drops the message, which hid the real cause.
-- Raise the default application error (P0001) instead, so the message reaches the caller.
CREATE OR REPLACE FUNCTION "inventory_ledger_append_only"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'InventoryLedger is append-only (% is not allowed)', TG_OP;
END;
$$ LANGUAGE plpgsql;
