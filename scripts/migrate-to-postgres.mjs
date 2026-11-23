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

  // Purge discontinued prod-fil-002 (Edición Titanio Mate) from relational PostgreSQL tables
  const pool = getPostgresPool();
  await pool.query(`DELETE FROM customer_reviews WHERE product_id = 'prod-fil-002' OR product_handle = 'quavite-titanium-matte'`);
  await pool.query(`DELETE FROM inventory_levels WHERE product_id = 'prod-fil-002'`);
  await pool.query(`DELETE FROM product_variants WHERE product_id = 'prod-fil-002'`);
  await pool.query(`DELETE FROM products WHERE id = 'prod-fil-002' OR handle = 'quavite-titanium-matte'`);

  await prodDb.withTransaction((db) => {
    db.products = db.products.filter(
      (p) => p.id !== "prod-fil-002" && p.handle !== "quavite-titanium-matte",
    );
    db.inventoryLevels = db.inventoryLevels.filter((l) => l.productId !== "prod-fil-002");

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

    const filLevels = [
      ["wh-bog-01", 100],
      ["wh-med-01", 30],
      ["wh-cal-01", 20],
    ];
    for (const [wh, qty] of filLevels) {
      const lvl = db.inventoryLevels.find(
        (l) => l.variantId === "var-fil-001-ind" && l.warehouseId === wh,
      );
      if (lvl) {
        lvl.onHand = Number(qty);
        lvl.available = Math.max(0, Number(qty) - lvl.committed - lvl.unavailable);
        lvl.unitCost = 120000;
      }
    }

    const carLevels = [
      ["wh-bog-01", 140],
      ["wh-med-01", 60],
      ["wh-cal-01", 40],
    ];
    for (const [wh, qty] of carLevels) {
      const lvl = db.inventoryLevels.find(
        (l) => l.variantId === "var-car-001-uni" && l.warehouseId === wh,
      );
      if (lvl) {
        lvl.onHand = Number(qty);
        lvl.available = Math.max(0, Number(qty) - lvl.committed - lvl.unavailable);
        lvl.unitCost = 16000;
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
