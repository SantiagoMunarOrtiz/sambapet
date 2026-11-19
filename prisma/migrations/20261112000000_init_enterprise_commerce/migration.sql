-- ============================================================================
-- Quavite Enterprise Commerce Platform — Initial PostgreSQL Migration
-- Version: 20261112000000_init_enterprise_commerce
-- Enforces ACID inventory ledger constraints and atomic sequence generators
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Atomic Sequences for Consecutive Business References (Never use MAX(id) + 1)
CREATE SEQUENCE IF NOT EXISTS seq_product_fil START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_product_car START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_product_kit START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_inventory_movement START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_purchase_order START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_stock_transfer START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_sales_order START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_shipment START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_return_rma START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS "SequenceCounter" (
  "key" TEXT PRIMARY KEY,
  "prefix" TEXT NOT NULL,
  "current" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "Warehouse" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "department" TEXT NOT NULL,
  "country" TEXT NOT NULL DEFAULT 'Colombia',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "priority" INTEGER NOT NULL DEFAULT 1,
  "fulfillmentCapabilities" TEXT[] NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "InventoryLevel" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "inventoryItemId" UUID NOT NULL,
  "variantId" UUID NOT NULL,
  "sku" TEXT NOT NULL,
  "warehouseId" UUID NOT NULL REFERENCES "Warehouse"("id") ON DELETE CASCADE,
  "locationCode" TEXT NOT NULL DEFAULT 'A-01-01',
  "onHand" INTEGER NOT NULL DEFAULT 0,
  "available" INTEGER NOT NULL DEFAULT 0,
  "committed" INTEGER NOT NULL DEFAULT 0,
  "unavailable" INTEGER NOT NULL DEFAULT 0,
  "reserved" INTEGER NOT NULL DEFAULT 0,
  "damaged" INTEGER NOT NULL DEFAULT 0,
  "qualityControl" INTEGER NOT NULL DEFAULT 0,
  "safetyStock" INTEGER NOT NULL DEFAULT 0,
  "incoming" INTEGER NOT NULL DEFAULT 0,
  "reorderPoint" INTEGER NOT NULL DEFAULT 15,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "uq_inventory_variant_warehouse" UNIQUE ("variantId", "warehouseId"),
  CONSTRAINT "chk_inventory_on_hand_equation" CHECK ("onHand" = "available" + "committed" + "unavailable"),
  CONSTRAINT "chk_inventory_unavailable_equation" CHECK ("unavailable" = "reserved" + "damaged" + "qualityControl" + "safetyStock"),
  CONSTRAINT "chk_inventory_non_negative_buckets" CHECK (
    "onHand" >= 0 AND "committed" >= 0 AND "unavailable" >= 0 AND
    "reserved" >= 0 AND "damaged" >= 0 AND "qualityControl" >= 0 AND
    "safetyStock" >= 0 AND "incoming" >= 0
  )
);

CREATE TABLE IF NOT EXISTS "InventoryMovement" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "reference" TEXT NOT NULL UNIQUE,
  "productId" UUID NOT NULL,
  "variantId" UUID NOT NULL,
  "sku" TEXT NOT NULL,
  "warehouseId" UUID NOT NULL REFERENCES "Warehouse"("id"),
  "previousOnHand" INTEGER NOT NULL,
  "newOnHand" INTEGER NOT NULL,
  "previousAvailable" INTEGER NOT NULL,
  "newAvailable" INTEGER NOT NULL,
  "quantityDelta" INTEGER NOT NULL,
  "category" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "relatedDocumentId" TEXT,
  "relatedDocumentRef" TEXT,
  "userResponsible" TEXT NOT NULL,
  "correlationId" TEXT NOT NULL,
  "transactionReference" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent UPDATE or DELETE on immutable InventoryMovement ledger
CREATE OR REPLACE FUNCTION prevent_inventory_movement_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'InventoryMovement ledger is immutable. Use a compensating movement instead.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_inventory_movement ON "InventoryMovement";
CREATE TRIGGER trg_immutable_inventory_movement
BEFORE UPDATE OR DELETE ON "InventoryMovement"
FOR EACH ROW EXECUTE FUNCTION prevent_inventory_movement_mutation();
