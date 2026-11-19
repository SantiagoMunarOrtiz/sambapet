# Automatic Inventory Synchronization & Ledger Workflow

## 1. Accounting Equation & Multi-Warehouse Architecture

Every stock record (`InventoryLevel`) across Quavite's 3 Colombian warehouses (`BOG-01`, `MED-01`, `CAL-01`) strictly satisfies the accounting invariant enforced by [`recomputeAndValidateInventoryLevel()`](lib/commerce/engine.ts:31):

$$\text{onHand} = \text{available} + \text{committed} + \text{unavailable}$$

$$\text{unavailable} = \text{reserved} + \text{damaged} + \text{qualityControl} + \text{safetyStock}$$

Negative `available` or `onHand` balances are rejected inside the ACID transaction before commit.

---

## 2. End-to-End Stock Lifecycle During Checkout & Fulfillment

1. **Pre-Checkout Validation & Concurrency Control**:
   - [`createCheckoutOrder()`](lib/commerce/engine.ts:1098) runs inside `commerceDb.withTransaction()`, serializing concurrent checkout requests so simultaneous buyers of the last available unit never oversell.
   - Bill-of-Materials (BOM) bundles (such as `Pack Familiar` = `1x FIL-001-IND + 2x CAR-001-UNI`) are automatically expanded into their physical component SKUs via [`expandVariantToPhysicalComponents()`](lib/commerce/engine.ts:68).
2. **Checkout Reservation (`SALE_RESERVATION`)**:
   - Deducts the exact required quantity from `available` and adds it to `reserved` (`onHand` remains unchanged; available stock immediately reflects the deduction, e.g., **150 → 149** for 1 unit, **149 → 146** for 3 units).
   - Creates a 30-minute TTL `InventoryReservation` and an immutable `InventoryMovement` (`MOV-2026-XXXXXX`) referencing the `orderNumber`.
3. **Approved Payment (`SALE_COMMIT`)**:
   - [`confirmOrderPaymentInternal()`](lib/commerce/engine.ts:1428) moves the allocated quantity from `reserved` to `committed` exactly once (protected by idempotency keys).
   - If a delayed payment arrives after the 30-minute reservation expired, the engine re-verifies current `available` stock before committing.
4. **Declined, Expired, or Cancelled Payment (`RESERVATION_RELEASE`)**:
   - [`cancelOrderAndReleaseStock()`](lib/commerce/engine.ts:1579) and [`expireStaleReservations()`](lib/commerce/engine.ts:1787) return the reserved units back to `available` and record a `RESERVATION_RELEASE` movement.
5. **Physical Shipment Dispatch (`FULFILLMENT_DEDUCTION`)**:
   - [`createShipmentForOrder()`](lib/commerce/engine.ts:1795) deducts `committed` stock as the package leaves the warehouse, reducing physical `onHand` and recording `FULFILLMENT_DEDUCTION`.
6. **Returns & Sanitary Quarantine (`RETURN_RESTOCK` / `RETURN_DAMAGED`)**:
   - [`processReturnInspection()`](lib/commerce/engine.ts:2268) enforces Quavite's sanitary rule: `DAMAGED` or `USED_CARTRIDGE` items can never be restocked into `available`; they are routed to `damaged` (`QUARANTINE_DAMAGED`). Only `SEALED_NEW` items approved by quality control return to `available`.
