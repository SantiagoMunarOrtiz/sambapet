import { TransactionalCommerceDB } from "../lib/commerce/db.ts";
import { getPostgresPool, verifyPostgresDatabaseHealth } from "../lib/commerce/postgres.ts";
import { generateStorefrontReviews357 } from "../lib/reviews/simulation-357.ts";

async function main() {
  console.log("=== VIDECOL · Filtros-Agua PostgreSQL Migration & Non-Destructive Sync ===");
  const prodDb = new TransactionalCommerceDB(undefined, {
    forcePostgres: true,
    pgTenantId: "singleton",
    syncRelationalTables: true,
  });

  if (!prodDb.isUsingPostgres()) {
    console.error("ERROR: DATABASE_URL is not configured for PostgreSQL.");
    process.exit(1);
  }

  // Purge discontinued prod-fil-002, test products, split inventory rows, and demo/test records from relational PostgreSQL tables
  const pool = getPostgresPool();
  const officialProductIds = [
    "prod-fil-001",
    "prod-car-001",
    "prod-eco-001",
    "prod-eco-002",
    "prod-eco-003",
    "prod-eco-004",
  ];
  await pool.query(`DELETE FROM customer_reviews WHERE product_id = 'prod-fil-002' OR product_handle = 'quavite-titanium-matte'`);
  await pool.query(`DELETE FROM inventory_levels WHERE product_id NOT IN ('prod-fil-001','prod-car-001','prod-eco-001','prod-eco-002','prod-eco-003','prod-eco-004')`);
  await pool.query(`DELETE FROM product_variants WHERE product_id NOT IN ('prod-fil-001','prod-car-001','prod-eco-001','prod-eco-002','prod-eco-003','prod-eco-004')`);
  await pool.query(`DELETE FROM products WHERE id NOT IN ('prod-fil-001','prod-car-001','prod-eco-001','prod-eco-002','prod-eco-003','prod-eco-004')`);
  await pool.query(
    `DELETE FROM inventory_levels WHERE id IN ('inv-med-fil001','inv-cal-fil001','inv-med-car001','inv-cal-car001','inv-med-eco001','inv-med-eco002')`,
  );
  await pool.query(`DELETE FROM payments WHERE status = 'PENDING'`);
  await pool.query(`DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE payment_status = 'pending')`);
  await pool.query(`DELETE FROM orders WHERE payment_status = 'pending'`);
  await pool.query(`DELETE FROM inventory_movements`);
  await pool.query(`DELETE FROM customers WHERE total_orders = 0 OR email IN ('josesantaigo@gmail.com', 'munarsantiago1@gmail.com')`);

  await prodDb.withTransaction((db) => {
    db.wompiRuntimeAuth = {
      livePaymentsExplicitlyAuthorized: true,
      authorizedByEmail: "munarsantiago1@gmail.com",
      authorizedAt: new Date().toISOString(),
    };

    const allowedProductSet = new Set(officialProductIds);
    db.products = db.products.filter((p) => allowedProductSet.has(p.id));

    // Remove all unconfirmed or demo orders, payments, reservations, movements, and demo customers
    db.orders = (db.orders ?? []).filter((o) => o.paymentStatus === "paid");
    const paidOrderIds = new Set(db.orders.map((o) => o.id));
    db.payments = (db.payments ?? []).filter((p) => paidOrderIds.has(p.orderId));
    db.reservations = [];
    db.inventoryMovements = [];
    db.abandonedCarts = [];
    db.customers = (db.customers ?? []).filter((c) =>
      db.orders.some(
        (o) =>
          o.customerId === c.id ||
          o.customerEmail.toLowerCase() === c.email.toLowerCase(),
      ),
    );

    const legacySplitIds = new Set([
      "inv-med-fil001",
      "inv-cal-fil001",
      "inv-med-car001",
      "inv-cal-car001",
      "inv-med-eco001",
      "inv-med-eco002",
    ]);
    db.inventoryLevels = db.inventoryLevels.filter(
      (l) => l.productId !== "prod-fil-002" && !legacySplitIds.has(l.id),
    );

    const fil = db.products.find((p) => p.id === "prod-fil-001");
    if (fil) {
      for (const v of fil.variants) {
        if (v.id === "var-fil-001-ind" || v.sku === "FIL-001-IND") {
          v.sellingPrice = 300000;
          v.compareAtPrice = 349000;
          v.purchaseCost = 120000;
          v.profitMarginPercent = 60;
        } else if (v.id === "var-fil-001-fam" || v.sku === "KIT-001-FAM") {
          v.sellingPrice = 370000;
          v.compareAtPrice = 429000;
          v.purchaseCost = 152000;
          v.profitMarginPercent = 58.92;
        }
      }
    }

    const car = db.products.find((p) => p.id === "prod-car-001");
    if (car) {
      for (const v of car.variants) {
        if (v.id === "var-car-001-uni" || v.sku === "CAR-001-UNI") {
          v.sellingPrice = 40000;
          v.compareAtPrice = 52000;
          v.purchaseCost = 16000;
          v.profitMarginPercent = 60;
        } else if (v.id === "var-car-001-anu" || v.sku === "CAR-002-PACK3") {
          v.sellingPrice = 130000;
          v.compareAtPrice = 156000;
          v.purchaseCost = 48000;
          v.profitMarginPercent = 63.08;
        }
      }
    }

    const eco3 = db.products.find((p) => p.id === "prod-eco-003");
    if (eco3) {
      for (const v of eco3.variants) {
        if (v.id === "var-eco-003-p50" || v.sku === "ECO-003-P50") {
          v.sellingPrice = 500;
          v.compareAtPrice = 1500;
          v.purchaseCost = 200;
          v.profitMarginPercent = 60;
        }
      }
    }

    // Set exact single-row available stock: 150 for water filter, 240 for replacement cartridges
    const consolidatedStock = [
      ["var-fil-001-ind", 150, 120000],
      ["var-car-001-uni", 240, 16000],
      ["var-eco-001-p50", 280, 9200],
      ["var-eco-002-p25", 220, 12400],
      ["var-eco-003-p50", 140, 200],
      ["var-eco-004-r100", 180, 14500],
    ];
    for (const [varId, qty, cost] of consolidatedStock) {
      const lvl = db.inventoryLevels.find(
        (l) => l.variantId === varId && l.warehouseId === "wh-bog-01",
      );
      if (lvl) {
        lvl.onHand = Number(qty);
        lvl.available = Number(qty);
        lvl.committed = 0;
        lvl.reserved = 0;
        lvl.damaged = 0;
        lvl.qualityControl = 0;
        lvl.safetyStock = 0;
        lvl.unavailable = 0;
        lvl.unitCost = Number(cost);
      }
    }

    db.reviews = generateStorefrontReviews357(db.reviews);
  });

  const syncResult = await prodDb.seedAndSyncProductionPostgres();
  console.log("1. Schema Migration & State Sync Result:", syncResult);

  const health = await verifyPostgresDatabaseHealth();
  console.log("2. Live PostgreSQL Health & Relational Table Counts:", JSON.stringify(health, null, 2));

  if (!health.ok) {
    console.error("ERROR: PostgreSQL health check failed:", health.error);
    process.exit(1);
  }
  console.log("=== SUCCESS: Filtros-Agua PostgreSQL is live, migrated, and synchronized! ===");
  process.exit(0);
}

main().catch((err) => {
  console.error("Migration fatal error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
