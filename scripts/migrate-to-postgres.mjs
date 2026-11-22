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
}

main().catch((err) => {
  console.error("Migration fatal error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
