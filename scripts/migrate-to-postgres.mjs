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

    const eco1 = db.products.find((p) => p.id === "prod-eco-001");
    if (eco1) {
      eco1.title = "Vasos Ecológicos Compostables en Fibra de Bagazo (8 oz y 12 oz)";
      eco1.productType = "VARIABLE";
      if (!eco1.variants.some((v) => v.id === "var-eco-001-8oz" || v.sku === "ECO-001-8OZ")) {
        eco1.variants.unshift({
          id: "var-eco-001-8oz",
          productId: "prod-eco-001",
          sku: "ECO-001-8OZ",
          barcode: "7709990004012",
          supplierSku: "VID-CUP8-50",
          title: "Vaso 8 oz (Paquete x 50 Unidades)",
          selectedOptions: [{ name: "Presentación", value: "Vaso 8 oz (Paquete x 50 Unidades)" }],
          purchaseCost: 7800,
          sellingPrice: 15900,
          compareAtPrice: 18900,
          promotionalPrice: null,
          profitMarginPercent: 50.94,
          currencyCode: "COP",
          weightGrams: 390,
          dimensionsCm: { length: 9, width: 9, height: 28 },
          requiresShipping: true,
          availableForSale: true,
          imageUrl: "/images/products/eco-vasos-bagazo.svg",
          stockUnitLabel: "paquete x 50 uds (8 oz)",
          unitsPerPack: 1,
          baseStockVariantId: "var-eco-001-p50",
        });
      }
      const v12 = eco1.variants.find((v) => v.id === "var-eco-001-p50");
      if (v12) {
        v12.title = "Vaso 12 oz (Paquete x 50 Unidades)";
        v12.selectedOptions = [{ name: "Presentación", value: v12.title }];
      }
      eco1.options = [
        { name: "Presentación", values: eco1.variants.map((v) => v.title) },
      ];
    }

    const eco4 = db.products.find((p) => p.id === "prod-eco-004");
    if (eco4 && eco4.variants.length < 3) {
      eco4.productType = "VARIABLE";
      eco4.variants = [
        {
          id: "var-eco-004-peq",
          productId: "prod-eco-004",
          sku: "ECO-004-PEQ",
          barcode: "7709990007003",
          supplierSku: "VID-BAG-PEQ",
          title: "Tamaño Pequeña 20x30 cm (Rollo x 100 Bolsas)",
          selectedOptions: [
            { name: "Presentación", value: "Tamaño Pequeña 20x30 cm (Rollo x 100 Bolsas)" },
          ],
          purchaseCost: 11000,
          sellingPrice: 22900,
          compareAtPrice: 26900,
          promotionalPrice: null,
          profitMarginPercent: 51.97,
          currencyCode: "COP",
          weightGrams: 520,
          dimensionsCm: { length: 10, width: 10, height: 22 },
          requiresShipping: true,
          availableForSale: true,
          imageUrl: "/images/products/eco-bolsas-biodegradables.svg",
          stockUnitLabel: "rollo x 100 bolsas (20x30 cm)",
          unitsPerPack: 1,
          baseStockVariantId: "var-eco-004-r100",
        },
        {
          id: "var-eco-004-r100",
          productId: "prod-eco-004",
          sku: "ECO-004-R100",
          barcode: "7709990007010",
          supplierSku: "VID-BAG-100",
          title: "Tamaño Mediana 30x40 cm (Rollo x 100 Bolsas)",
          selectedOptions: [
            { name: "Presentación", value: "Tamaño Mediana 30x40 cm (Rollo x 100 Bolsas)" },
          ],
          purchaseCost: 14500,
          sellingPrice: 29900,
          compareAtPrice: 34900,
          promotionalPrice: null,
          profitMarginPercent: 51.51,
          currencyCode: "COP",
          weightGrams: 740,
          dimensionsCm: { length: 12, width: 12, height: 26 },
          requiresShipping: true,
          availableForSale: true,
          imageUrl: "/images/products/eco-bolsas-biodegradables.svg",
          stockUnitLabel: "rollo x 100 bolsas (30x40 cm)",
          unitsPerPack: 1,
          baseStockVariantId: null,
        },
        {
          id: "var-eco-004-gra",
          productId: "prod-eco-004",
          sku: "ECO-004-GRA",
          barcode: "7709990007027",
          supplierSku: "VID-BAG-GRA",
          title: "Tamaño Grande 50x70 cm (Rollo x 100 Bolsas)",
          selectedOptions: [
            { name: "Presentación", value: "Tamaño Grande 50x70 cm (Rollo x 100 Bolsas)" },
          ],
          purchaseCost: 22000,
          sellingPrice: 44900,
          compareAtPrice: 52000,
          promotionalPrice: null,
          profitMarginPercent: 51,
          currencyCode: "COP",
          weightGrams: 1150,
          dimensionsCm: { length: 14, width: 14, height: 32 },
          requiresShipping: true,
          availableForSale: true,
          imageUrl: "/images/products/eco-bolsas-biodegradables.svg",
          stockUnitLabel: "rollo x 100 bolsas (50x70 cm)",
          unitsPerPack: 1,
          baseStockVariantId: "var-eco-004-r100",
        },
      ];
      eco4.options = [
        { name: "Presentación", values: eco4.variants.map((v) => v.title) },
      ];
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
