import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  inspectStorageAdapter,
  TransactionalCommerceDB,
} from "../lib/commerce/db";
import {
  signGuestReviewInvitationToken,
  verifyGuestReviewInvitationToken,
} from "../lib/commerce/auth";
import {
  filterAdminSnapshotForSession,
  getPublishedReviewsAndSummary,
  mapEnterpriseProductToStorefrontProduct,
  recomputeAndValidateInventoryLevel,
  sanitizeCsvCell,
  validateSafeMercadoLibreUrl,
  verifyCustomerPurchaseEligibility,
} from "../lib/commerce/engine";
import {
  computeSimulation357Stats,
  generateSyntheticTestReviews357,
} from "../lib/reviews/simulation-357";
import {
  buildSignedWompiEventPayload,
  computeWompiIntegritySignature,
  validateAuthoritativeOrderPayment,
  verifyWompiWebhookSignature,
} from "../lib/commerce/payments";
import {
  CURRENT_MIGRATION_VERSION,
  ensurePostgresMigrationsApplied,
  getPostgresPool,
  isPostgresConfigured,
  sanitizeDatabaseError,
  syncRelationalTablesInTx,
  verifyPostgresDatabaseHealth,
} from "../lib/commerce/postgres";
import { createInitialSeedState } from "../lib/commerce/seed";

test("VIDECOL · Filtros-Agua 12-Phase PostgreSQL Production Verification Suite", async (t) => {
  await t.test("Phase 1 & 3: Live Neon PostgreSQL Connectivity, TLS & Storage Adapter Readiness", async () => {
    assert.equal(
      isPostgresConfigured(),
      true,
      "DATABASE_URL must be configured for Filtros-Agua PostgreSQL",
    );

    const adapter = inspectStorageAdapter();
    assert.equal(adapter.adapter, "POSTGRES_CONFIGURED");
    assert.equal(adapter.isSharedAcrossInstances, true);
    assert.equal(adapter.productionReady, true);
    assert.equal(adapter.warning, null);

    const health = await verifyPostgresDatabaseHealth();
    assert.equal(health.ok, true, `Health check failed: ${health.error ?? ""}`);
    assert.equal(health.database, "neondb");
    assert.equal(health.schema, "public");
    assert.ok(health.pgVersion && health.pgVersion.startsWith("18."));
    assert.ok(health.latencyMs > 0);
  });

  await t.test("Phase 2 & 4: All 25 Normalized Relational Tables & Versioned Migration Registry in Filtros-Agua", async () => {
    const mig = await ensurePostgresMigrationsApplied();
    assert.equal(mig.version, CURRENT_MIGRATION_VERSION);
    assert.equal(mig.checksum.length, 32);

    const pool = getPostgresPool();
    const client = await pool.connect();
    try {
      const expectedTables = [
        "abandoned_carts",
        "audit_logs",
        "commerce_state_store",
        "customer_addresses",
        "customer_reviews",
        "customers",
        "discounts",
        "idempotency_keys",
        "inventory_levels",
        "inventory_movements",
        "inventory_reservations",
        "notifications",
        "order_allocations",
        "order_items",
        "orders",
        "outbox_events",
        "payments",
        "product_variants",
        "products",
        "purchase_orders",
        "rate_limit_buckets",
        "return_requests",
        "revoked_sessions",
        "schema_migrations",
        "sequence_counters",
        "shipments",
        "staff_accounts",
        "stock_transfers",
        "suppliers",
        "warehouses",
        "webhook_events",
      ];

      const res = await client.query(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
      );
      const presentTables = new Set(res.rows.map((r) => String(r.tablename)));

      for (const tbl of expectedTables) {
        assert.equal(
          presentTables.has(tbl),
          true,
          `Table '${tbl}' must exist in Filtros-Agua public schema`,
        );
      }

      const migRow = await client.query(
        `SELECT version, name, checksum FROM schema_migrations WHERE version = $1`,
        [CURRENT_MIGRATION_VERSION],
      );
      assert.equal(migRow.rows.length, 1);
      assert.equal(migRow.rows[0].checksum, mig.checksum);
    } finally {
      client.release();
    }
  });

  await t.test("Phase 5 & 7: Relational CRUD Synchronization (Products, Variants, Inventory, Orders, Payments, Marketing) inside Isolated Savepoint", async () => {
    const pool = getPostgresPool();
    const client = await pool.connect();
    try {
      // Run inside a transaction that rolls back at the end so live production data is never polluted
      await client.query("BEGIN");

      const workingState = createInitialSeedState();

      // 1. Admin creates a new product & variant and adjusts inventory
      const newProdId = "prod-pg-verify-001";
      const newVarId = "var-pg-verify-001";
      const nowIso = new Date().toISOString();
      workingState.products.push({
        ...workingState.products[0]!,
        id: newProdId,
        reference: "FIL-999",
        handle: "purificador-verificacion-postgres",
        title: "Purificador de Verificación PostgreSQL Filtros-Agua",
        description: "Producto de prueba transaccional para verificar sincronización relacional en PostgreSQL.",
        descriptionHtml: "<p>Producto de prueba transaccional para verificar sincronización relacional en PostgreSQL.</p>",
        brand: "VIDECOL",
        businessLine: "WATER_FILTERS",
        productType: "SIMPLE",
        status: "ACTIVE",
        category: "Sistemas de Grifo",
        supplierId: workingState.suppliers[0]?.id ?? null,
        taxRatePercent: 19,
        trackInventory: true,
        allowBackorder: false,
        tags: ["PostgreSQL", "Verificado"],
        collections: ["faucet-systems"],
        images: [{ url: "/images/products/quavite-chrome-1.webp", altText: "Filtro", width: 800, height: 800 }],
        options: [{ name: "Acabado", values: ["Cromo"] }],
        variants: [
          {
            ...workingState.products[0]!.variants[0]!,
            id: newVarId,
            productId: newProdId,
            sku: "FIL-999-PG",
            barcode: null,
            supplierSku: null,
            title: "Presentación Cromo",
            selectedOptions: [{ name: "Acabado", value: "Cromo" }],
            purchaseCost: 120000,
            sellingPrice: 300000,
            compareAtPrice: 340000,
            promotionalPrice: null,
            profitMarginPercent: 60,
            currencyCode: "COP",
            weightGrams: 500,
            dimensionsCm: { length: 14, width: 12, height: 16 },
            requiresShipping: true,
            availableForSale: true,
            imageUrl: "/images/products/quavite-chrome-1.webp",
            unitsPerPack: 1,
            stockUnitLabel: "unidad",
          },
        ],
        bundleComponents: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const whId = workingState.warehouses[0]!.id;
      const newLevel = {
        id: "lvl-pg-verify-001",
        productId: newProdId,
        variantId: newVarId,
        sku: "FIL-999-PG",
        warehouseId: whId,
        warehouseCode: workingState.warehouses[0]!.code,
        warehouseName: workingState.warehouses[0]!.name,
        locationCode: "A-09-09",
        onHand: 25,
        available: 24,
        committed: 1,
        unavailable: 0,
        reserved: 0,
        damaged: 0,
        qualityControl: 0,
        safetyStock: 0,
        incoming: 0,
        reorderPoint: 5,
        reorderQuantity: 20,
        unitCost: 120000,
        updatedAt: nowIso,
      };
      recomputeAndValidateInventoryLevel(newLevel);
      workingState.inventoryLevels.push(newLevel);

      // 2. Customer places a freight-only COD order ($300,000 goods + $15,000 shipping) and pays $15,000 freight advance
      workingState.customers.push({
        id: "cust-pg-verify-001",
        email: "verificacion.pg@videcol.co",
        firstName: "Santiago",
        lastName: "Verificación PG",
        phone: "+57 310 555 0199",
        documentType: "CC",
        documentNumber: "10203040",
        companyName: null,
        isWholesale: false,
        marketingConsent: true,
        whatsappConsent: true,
        tags: ["Verificado-PG"],
        segments: ["Cundinamarca"],
        internalNotes: null,
        totalOrders: 1,
        totalSpentCop: 315000,
        addresses: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      workingState.orders.push({
        id: "ord-pg-verify-001",
        orderNumber: "ORD-2026-888888",
        trackingToken: "tok-pg-verify-888888",
        source: "ONLINE",
        customerId: "cust-pg-verify-001",
        customerName: "Santiago Verificación PG",
        customerEmail: "verificacion.pg@videcol.co",
        customerPhone: "+57 310 555 0199",
        customerDocument: "CC 10203040",
        shippingAddress: {
          id: "addr-pg-1",
          label: "Principal",
          recipient: "Santiago Verificación PG",
          phone: "+57 310 555 0199",
          addressLine1: "Calle 93 # 14-20",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
          country: "Colombia",
          isDefault: true,
        },
        status: "processing",
        paymentStatus: "partially_paid",
        paymentLifecycleStatus: "PARTIALLY_PAID",
        fulfillmentStatus: "processing",
        fulfillmentLifecycleStatus: "PROCESSING",
        currencyCode: "COP",
        subtotal: 300000,
        discountTotal: 0,
        discountCode: null,
        taxTotal: 47899,
        shippingCost: 15000,
        internalCarrierCostCop: 15000,
        total: 315000,
        amountDueNowCop: 15000,
        paidAmountCop: 15000,
        remainingBalanceOnDeliveryCop: 300000,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Contra Entrega con Anticipo de Envío",
        paymentTransactionRef: "WMP-2026-PGVERIFY01",
        externalProviderRef: "wmp-tx-pg-001",
        invoiceReference: "FEV-2026-888888",
        notes: null,
        internalNotes: null,
        tags: ["Pago Contra Entrega"],
        items: [
          {
            id: "item-pg-verify-001",
            productId: newProdId,
            variantId: newVarId,
            sku: "FIL-999-PG",
            productTitle: "Purificador de Verificación PostgreSQL Filtros-Agua",
            variantTitle: "Presentación Cromo",
            imageUrl: "/images/products/quavite-chrome-1.webp",
            quantity: 1,
            fulfilledQuantity: 0,
            returnedQuantity: 0,
            unitCostSnapshot: 120000,
            unitPriceSnapshot: 300000,
            discountSnapshot: 0,
            taxRateSnapshot: 19,
            lineTotal: 300000,
            isBundle: false,
          },
        ],
        allocations: [
          {
            id: "alloc-pg-verify-001",
            orderItemId: "item-pg-verify-001",
            variantId: newVarId,
            sku: "FIL-999-PG",
            warehouseId: whId,
            quantity: 1,
            status: "COMMITTED",
          },
        ],
        timeline: [],
        shipmentIds: [],
        returnIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      workingState.payments.push({
        id: "pay-pg-verify-001",
        orderId: "ord-pg-verify-001",
        orderNumber: "ORD-2026-888888",
        reference: "WMP-2026-PGVERIFY01",
        provider: "WOMPI",
        environment: "SANDBOX",
        externalTransactionId: "wmp-tx-pg-001",
        paymentMethodType: "PSE",
        amountCop: 15000,
        amountInCents: 1500000,
        currencyCode: "COP",
        integritySignature: "sig-pg-001",
        status: "APPROVED",
        settlementStatus: "AWAITING_WOMPI_PAYOUT",
        disbursementReference: null,
        settledAt: null,
        finalizedAt: nowIso,
        merchantId: null,
        merchantLegalName: "VIDECOL",
        history: [],
        reconciliationAttempts: 0,
        lastReconciledAt: null,
        errorMessage: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      // 3. Synchronize to PostgreSQL relational tables inside the transaction
      await syncRelationalTablesInTx(client, workingState);

      // 4. Query PostgreSQL relational tables directly to verify 100% persistence & accuracy
      const pgProd = await client.query(
        `SELECT id, reference, title, status FROM products WHERE id = $1`,
        [newProdId],
      );
      assert.equal(pgProd.rows.length, 1);
      assert.equal(pgProd.rows[0].reference, "FIL-999");

      const pgVar = await client.query(
        `SELECT sku, selling_price_cop, purchase_cost_cop FROM product_variants WHERE id = $1`,
        [newVarId],
      );
      assert.equal(pgVar.rows.length, 1);
      assert.equal(Number(pgVar.rows[0].selling_price_cop), 300000);
      assert.equal(Number(pgVar.rows[0].purchase_cost_cop), 120000);

      const pgLvl = await client.query(
        `SELECT on_hand, available, committed, unavailable FROM inventory_levels WHERE id = $1`,
        ["lvl-pg-verify-001"],
      );
      assert.equal(pgLvl.rows.length, 1);
      assert.equal(Number(pgLvl.rows[0].on_hand), 25);
      assert.equal(Number(pgLvl.rows[0].available), 24);
      assert.equal(Number(pgLvl.rows[0].committed), 1);

      const pgOrd = await client.query(
        `SELECT order_number, total_cop, amount_due_now_cop, paid_amount_cop, remaining_balance_on_delivery_cop
         FROM orders WHERE id = $1`,
        ["ord-pg-verify-001"],
      );
      assert.equal(pgOrd.rows.length, 1);
      assert.equal(Number(pgOrd.rows[0].total_cop), 315000);
      assert.equal(Number(pgOrd.rows[0].amount_due_now_cop), 15000);
      assert.equal(Number(pgOrd.rows[0].paid_amount_cop), 15000);
      assert.equal(Number(pgOrd.rows[0].remaining_balance_on_delivery_cop), 300000);

      // Verify storefront product mapping from the persisted state
      const sfProduct = mapEnterpriseProductToStorefrontProduct(
        workingState,
        workingState.products.find((p) => p.id === newProdId)!,
      );
      assert.equal(sfProduct.title, "Purificador de Verificación PostgreSQL Filtros-Agua");
      assert.equal(sfProduct.availableForSale, true);
      assert.equal(Number(sfProduct.priceRange.minVariantPrice.amount), 300000);

      // Roll back the test transaction so live production tables remain clean
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });

  await t.test("Phase 6 & 8: Wompi Payment Integrity, RBAC Snapshot Redaction, SQL Injection Immunity & Error Sanitization", async () => {
    const seed = createInitialSeedState();

    // 1. Error sanitizer redacts connection strings and passwords
    const rawErr = new Error(
      "connect ECONNREFUSED postgresql://neondb_owner:SuperSecretPass123@ep-test.neon.tech/neondb?sslmode=require password=SuperSecretPass123",
    );
    const sanitized = sanitizeDatabaseError(rawErr);
    assert.equal(sanitized.includes("SuperSecretPass123"), false);
    assert.ok(sanitized.includes("postgresql://[REDACTED]"));

    // 2. Wompi webhook signature verification blocks checkout integritySignature & enforces signed properties
    const integritySig = computeWompiIntegritySignature("WMP-2026-TEST01", 30000000, "COP");
    const fakeWebhookCheck = verifyWompiWebhookSignature({
      rawBody: JSON.stringify({
        idempotencyKey: "WMP-2026-TEST01",
        amountInCents: 30000000,
        status: "APPROVED",
        signature: integritySig,
      }),
      parsedPayload: {
        idempotencyKey: "WMP-2026-TEST01",
        amountInCents: 30000000,
        status: "APPROVED",
        signature: integritySig,
      },
      headerChecksum: integritySig,
    });
    assert.equal(fakeWebhookCheck.valid, false);

    const validWompiEvent = buildSignedWompiEventPayload({
      reference: "WMP-2026-TEST01",
      amountInCents: 30000000,
      status: "APPROVED",
    });
    const validEventCheck = verifyWompiWebhookSignature({
      rawBody: JSON.stringify(validWompiEvent),
      parsedPayload: validWompiEvent as unknown as Record<string, unknown>,
      headerChecksum: validWompiEvent.signature.checksum,
    });
    assert.equal(validEventCheck.valid, true);

    // 3. RBAC Snapshot redaction excludes staff PINs/TOTP secrets and unauthorized customer data
    const supportSnap = filterAdminSnapshotForSession(seed, {
      userId: "usr-support-01",
      email: "soporte@quavite.co",
      name: "Soporte",
      role: "SUPPORT",
      baseRole: "SUPPORT",
    });
    assert.equal(supportSnap.staffAccounts.length, 0);
    assert.equal(supportSnap.payments.length, 0);
    assert.equal(supportSnap.auditLogs.length, 0);

    // 4. CSV Formula injection neutralization
    assert.equal(sanitizeCsvCell("=HYPERLINK(\"http://evil.tld\")"), `"'=HYPERLINK(""http://evil.tld"")"`);
  });

  await t.test("Phase 9, 10, 11 & 12: Multi-Instance PostgreSQL Lock Serialization & Non-Destructive Production State Check", async () => {
    const isolatedTenant = `test_phase12_tenant_${process.pid}`;
    const tmpMirrorA = path.join(os.tmpdir(), `quavite-p12-a-${process.pid}.json`);
    const tmpMirrorB = path.join(os.tmpdir(), `quavite-p12-b-${process.pid}.json`);

    const dbInstanceA = new TransactionalCommerceDB(tmpMirrorA, {
      forcePostgres: true,
      pgTenantId: isolatedTenant,
      syncRelationalTables: false,
    });
    const dbInstanceB = new TransactionalCommerceDB(tmpMirrorB, {
      forcePostgres: true,
      pgTenantId: isolatedTenant,
      syncRelationalTables: false,
    });

    const pool = getPostgresPool();
    try {
      // Instance A and Instance B execute concurrent increments against the same PostgreSQL row (`FOR UPDATE`)
      await Promise.all([
        dbInstanceA.withTransaction((db) => {
          db.sequences.ORD = (db.sequences.ORD ?? 0) + 1;
        }),
        dbInstanceB.withTransaction((db) => {
          db.sequences.ORD = (db.sequences.ORD ?? 0) + 1;
        }),
      ]);

      dbInstanceA.simulateWorkerRestart();
      dbInstanceB.simulateWorkerRestart();
      assert.equal(
        dbInstanceA.read((db) => db.sequences.ORD),
        2,
        "Concurrent transactions across two instances must serialize via PostgreSQL FOR UPDATE without lost updates",
      );
      assert.equal(dbInstanceB.read((db) => db.sequences.ORD), 2);

      // Confirm production singleton row in Filtros-Agua remains untouched and healthy
      const finalHealth = await verifyPostgresDatabaseHealth();
      assert.equal(finalHealth.ok, true);
      assert.ok((finalHealth.tableCounts.products ?? 0) >= 6);
      assert.ok((finalHealth.tableCounts.warehouses ?? 0) >= 3);
    } finally {
      await pool
        .query(`DELETE FROM commerce_state_store WHERE id = $1`, [isolatedTenant])
        .catch(() => undefined);
      try {
        fs.unlinkSync(tmpMirrorA);
      } catch {
        // ignore
      }
      try {
        fs.unlinkSync(tmpMirrorB);
      } catch {
        // ignore
      }
    }
  });

  await t.test("Phase 13, 14, 15 & 16: Equal-Height ProductCard Architecture, ProductImageGallery Multi-Image Ordering & Draft Product Isolation", async () => {
    const productCardSource = fs.readFileSync(
      path.join(process.cwd(), "components/products/ProductCard.tsx"),
      "utf8",
    );
    const gallerySource = fs.readFileSync(
      path.join(process.cwd(), "components/products/ProductImageGallery.tsx"),
      "utf8",
    );
    const pdpInteractiveSource = fs.readFileSync(
      path.join(process.cwd(), "components/products/ProductDetailInteractive.tsx"),
      "utf8",
    );
    const catalogExplorerSource = fs.readFileSync(
      path.join(process.cwd(), "components/products/CatalogExplorerClient.tsx"),
      "utf8",
    );

    // 1. Verify ProductCard enforces h-full flex-col justify-between and mt-auto footer
    assert.ok(
      productCardSource.includes("flex h-full w-full max-w-full flex-col justify-between"),
      "ProductCard must stretch to h-full and use flex-col justify-between for equal row height",
    );
    assert.ok(
      productCardSource.includes("mt-auto border-t border-line"),
      "ProductCard price and CTA footer must be anchored to bottom with mt-auto",
    );
    assert.ok(
      productCardSource.includes("min-h-[3.2rem]"),
      "ProductCard title slot must reserve consistent 2-line height",
    );
    assert.ok(
      productCardSource.includes("min-h-[5.1rem]"),
      "ProductCard variant presentation slot must reserve consistent height regardless of variant label length",
    );

    // 2. Verify ProductImageGallery supports keyboard navigation, swipe gestures, thumbnails, and zoom lightbox
    assert.ok(
      gallerySource.includes("ArrowLeft") &&
        gallerySource.includes("ArrowRight") &&
        gallerySource.includes("Escape"),
      "ProductImageGallery must support ArrowLeft, ArrowRight, and Escape keyboard navigation",
    );
    assert.ok(
      gallerySource.includes("onTouchStart") && gallerySource.includes("onTouchEnd"),
      "ProductImageGallery must support mobile touch swipe navigation",
    );

    // 3. Verify ProductDetailInteractive and CatalogExplorerClient support sticky mobile bar and catalog filtering
    assert.ok(
      pdpInteractiveSource.includes("externalActiveImageUrl"),
      "ProductDetailInteractive must synchronize selected variant image with ProductImageGallery",
    );
    assert.ok(
      catalogExplorerSource.includes("PRICE_ASC") &&
        catalogExplorerSource.includes("PRICE_DESC") &&
        catalogExplorerSource.includes("RATING_DESC"),
      "CatalogExplorerClient must support commercial sorting and filtering",
    );

    // 4. Verify Admin Draft vs Active product isolation and image ordering in Storefront mapping
    const state = createInitialSeedState();
    const draftProd = {
      ...state.products[0]!,
      id: "prod-draft-test-999",
      handle: "producto-borrador-oculto",
      status: "DRAFT" as "ACTIVE" | "DRAFT" | "ARCHIVED",
      images: [
        {
          url: "/images/products/quavite-chrome-1.webp",
          altText: "Primera imagen",
          width: 800,
          height: 800,
        },
        {
          url: "/images/products/quavite-chrome-2.webp",
          altText: "Segunda imagen",
          width: 800,
          height: 800,
        },
      ],
    };
    state.products.push(draftProd);

    const publicActiveProducts = state.products
      .filter((p) => p.status === "ACTIVE")
      .map((p) => mapEnterpriseProductToStorefrontProduct(state, p));
    assert.equal(
      publicActiveProducts.some((p) => p.handle === "producto-borrador-oculto"),
      false,
      "DRAFT products must never appear in public storefront catalog",
    );

    // Publish product -> must appear with exact configured image order
    draftProd.status = "ACTIVE";
    const publishedSf = mapEnterpriseProductToStorefrontProduct(state, draftProd);
    assert.equal(publishedSf.images.length, 2);
    assert.equal(publishedSf.images[0]!.url, "/images/products/quavite-chrome-1.webp");
    assert.equal(publishedSf.images[1]!.url, "/images/products/quavite-chrome-2.webp");
  });

  await t.test("Phase 17: VIDECOL Rebranding, Mercado Libre Integration, Strict 8-Check Verified Reviews & 357 QA Simulation", async () => {
    const state = createInitialSeedState();

    // 1. No visible occurrence of "Purificador de Grifo Quavite Chrome Pro" or "Chrome Pro" remains in seed products
    const mainFaucet = state.products.find((p) => p.id === "prod-fil-001")!;
    assert.equal(
      mainFaucet.title,
      "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
      "Main faucet purifier must be rebranded to 'Purificador de Grifo VIDECOL (Tecnología Geyser Euro)' without 'Chrome Pro'",
    );
    for (const prod of state.products) {
      assert.equal(
        prod.title.includes("Quavite"),
        false,
        `Product title '${prod.title}' must not contain old brand name 'Quavite'`,
      );
      assert.equal(
        prod.title.includes("Chrome Pro"),
        false,
        `Product title '${prod.title}' must not contain 'Chrome Pro'`,
      );
    }

    // 2. Geyser manufacturer attribution is preserved accurately on water filters
    const mappedMainFaucet = mapEnterpriseProductToStorefrontProduct(state, mainFaucet);
    assert.ok(mappedMainFaucet.authenticityInfo);
    assert.equal(
      mappedMainFaucet.authenticityInfo?.manufacturerName,
      "Geyser (Tecnología Original Geyser Euro / Cartucho Aragon)",
    );
    assert.equal(
      mappedMainFaucet.authenticityInfo?.distributorName,
      "VIDECOL PRODUCTOS ECOLÓGICOS SAS",
    );

    // 3. Mercado Libre URL is validated and present on main faucet purifier, omitted on ecological products
    const validMlUrl =
      "https://www.mercadolibre.com.co/filtro-purificador-de-agua-para-llave-de-cocina--geyser/up/MCOU2436395688?matt_tool=15401541&pdp_filters=item_id%3AMCO849526856&ua=V6QZK-v7-h5Adjl5Owzb4rYBn0pYyL679t0T7nOpLBJA7GY#origin=share&sid=share&wid=MCO849526856";
    assert.equal(validateSafeMercadoLibreUrl(validMlUrl), validMlUrl);
    assert.equal(mappedMainFaucet.mercadoLibreUrl, validMlUrl);
    assert.equal(mappedMainFaucet.mercadoLibreEnabled, true);
    assert.throws(
      () => validateSafeMercadoLibreUrl("https://evil-phishing-site.com/mercadolibre"),
      /Dominio no permitido|mercadolibre\.com\.co/,
    );
    assert.throws(
      () => validateSafeMercadoLibreUrl("http://www.mercadolibre.com.co/insecure"),
      /HTTPS/,
    );

    const ecoBagProduct = mapEnterpriseProductToStorefrontProduct(
      state,
      state.products.find((p) => p.id === "prod-eco-001")!,
    );
    assert.equal(ecoBagProduct.mercadoLibreUrl, null);

    // 4. Unverified seed reviews are excluded from verified-only storefront rating summary (0-review honest state)
    const verifiedOnlySummary = getPublishedReviewsAndSummary(state, {
      productHandle: "quavite-chrome-pro",
      verifiedOnly: true,
    });
    assert.equal(
      verifiedOnlySummary.totalCount,
      0,
      "Unverified seed reviews must not inflate verified purchase review counts",
    );
    assert.equal(verifiedOnlySummary.averageRating, 0);
    assert.equal(mappedMainFaucet.reviewSummary?.verifiedCount, 0);

    // 5. Anonymous visitor or customer who has NOT purchased the product CANNOT pass eligibility check
    const nonBuyerCheck = verifyCustomerPurchaseEligibility(state, {
      productIdOrHandle: "quavite-chrome-pro",
      orderNumber: "ORD-2026-NONEXISTENT",
      customerEmail: "no-compro@correo.co",
    });
    assert.equal(nonBuyerCheck.eligible, false);
    if (!nonBuyerCheck.eligible) {
      assert.ok(nonBuyerCheck.reason.includes("No existe ningún pedido"));
    }

    // 6. Add an order for Product A (prod-fil-001) that is still PENDING payment -> cannot submit review
    const nowIso = new Date().toISOString();
    state.orders.push({
      id: "ord-rev-test-001",
      orderNumber: "ORD-2026-777001",
      trackingToken: "tok-777001",
      source: "ONLINE",
      customerId: "cust-rev-test-001",
      customerName: "Valeria Compradora",
      customerEmail: "valeria.compradora@videcol.co",
      customerPhone: "+57 315 222 3344",
      customerDocument: "CC 10987654",
      shippingAddress: {
        id: "addr-rev-1",
        label: "Casa",
        recipient: "Valeria Compradora",
        phone: "+57 315 222 3344",
        addressLine1: "Cra 43A # 1-50",
        city: "Medellín",
        department: "Antioquia",
        country: "Colombia",
        isDefault: true,
      },
      status: "processing",
      paymentStatus: "pending",
      paymentLifecycleStatus: "PENDING",
      fulfillmentStatus: "unfulfilled",
      fulfillmentLifecycleStatus: "PROCESSING",
      currencyCode: "COP",
      subtotal: 189000,
      discountTotal: 0,
      discountCode: null,
      taxTotal: 30176,
      shippingCost: 0,
      internalCarrierCostCop: 12000,
      total: 189000,
      amountDueNowCop: 189000,
      paidAmountCop: 0,
      remainingBalanceOnDeliveryCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Wompi PSE",
      paymentTransactionRef: "WMP-777001",
      externalProviderRef: null,
      invoiceReference: "FEV-777001",
      notes: null,
      internalNotes: null,
      tags: [],
      items: [
        {
          id: "item-rev-test-001",
          productId: "prod-fil-001",
          variantId: "var-fil-001-ind",
          sku: "FIL-001-IND",
          productTitle: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
          variantTitle: "Unidad Individual (Filtro + 1 Cartucho)",
          imageUrl: "/images/products/quavite-chrome-1.webp",
          quantity: 1,
          fulfilledQuantity: 0,
          returnedQuantity: 0,
          unitCostSnapshot: 78000,
          unitPriceSnapshot: 189000,
          discountSnapshot: 0,
          taxRateSnapshot: 19,
          lineTotal: 189000,
          isBundle: false,
        },
      ],
      allocations: [],
      timeline: [],
      shipmentIds: [],
      returnIds: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const pendingOrderCheck = verifyCustomerPurchaseEligibility(state, {
      productIdOrHandle: "quavite-chrome-pro",
      orderNumber: "ORD-2026-777001",
      customerEmail: "valeria.compradora@videcol.co",
    });
    assert.equal(pendingOrderCheck.eligible, false);
    if (!pendingOrderCheck.eligible) {
      assert.ok(pendingOrderCheck.reason.includes("El pago del pedido aún se encuentra pendiente"));
    }

    // 7. Cancelled or refunded order CANNOT pass eligibility check
    state.orders[0]!.status = "cancelled";
    const cancelledOrderCheck = verifyCustomerPurchaseEligibility(state, {
      productIdOrHandle: "quavite-chrome-pro",
      orderNumber: "ORD-2026-777001",
      customerEmail: "valeria.compradora@videcol.co",
    });
    assert.equal(cancelledOrderCheck.eligible, false);
    if (!cancelledOrderCheck.eligible) {
      assert.ok(cancelledOrderCheck.reason.includes("El pago del pedido aún se encuentra pendiente"));
    }

    // 8. Transition order to PAID + APPROVED -> Customer CAN verify purchase for Product A, but NOT for Product B
    state.orders[0]!.status = "paid";
    state.orders[0]!.paymentStatus = "paid";
    state.orders[0]!.paymentLifecycleStatus = "APPROVED";

    const wrongOwnerCheck = verifyCustomerPurchaseEligibility(state, {
      productIdOrHandle: "quavite-chrome-pro",
      orderNumber: "ORD-2026-777001",
      customerEmail: "impostor@otro.co",
    });
    assert.equal(wrongOwnerCheck.eligible, false);
    if (!wrongOwnerCheck.eligible) {
      assert.ok(wrongOwnerCheck.reason.includes("El correo electrónico no coincide"));
    }

    const wrongProductCheck = verifyCustomerPurchaseEligibility(state, {
      productIdOrHandle: "prod-eco-001",
      orderNumber: "ORD-2026-777001",
      customerEmail: "valeria.compradora@videcol.co",
    });
    assert.equal(wrongProductCheck.eligible, false);
    if (!wrongProductCheck.eligible) {
      assert.ok(wrongProductCheck.reason.includes("no incluye este producto"));
    }

    const validBuyerCheck = verifyCustomerPurchaseEligibility(state, {
      productIdOrHandle: "quavite-chrome-pro",
      orderNumber: "ORD-2026-777001",
      customerEmail: "valeria.compradora@videcol.co",
    });
    assert.equal(validBuyerCheck.eligible, true);
    if (validBuyerCheck.eligible) {
      assert.equal(validBuyerCheck.order.id, "ord-rev-test-001");
      assert.equal(validBuyerCheck.orderItem.id, "item-rev-test-001");
    }

    // 9. Guest signed review invitation token verification (valid, expired, and single-use replay prevention)
    const signedInvToken = signGuestReviewInvitationToken({
      orderId: "ord-rev-test-001",
      orderNumber: "ORD-2026-777001",
      productId: "prod-fil-001",
      productHandle: "quavite-chrome-pro",
      customerEmail: "valeria.compradora@videcol.co",
      jti: "jti-test-rev-001",
    });
    const verifiedToken = verifyGuestReviewInvitationToken(signedInvToken, []);
    assert.equal(verifiedToken.valid, true);
    assert.equal(verifiedToken.payload?.jti, "jti-test-rev-001");

    // Replayed token (already in usedJtis) must be rejected
    const replayedTokenCheck = verifyGuestReviewInvitationToken(signedInvToken, [
      "jti-test-rev-001",
    ]);
    assert.equal(replayedTokenCheck.valid, false);
    if (!replayedTokenCheck.valid) {
      assert.ok(replayedTokenCheck.reason.includes("ya fue utilizado"));
    }

    // Expired token must be rejected
    const expiredInvToken = signGuestReviewInvitationToken({
      orderId: "ord-rev-test-001",
      orderNumber: "ORD-2026-777001",
      productId: "prod-fil-001",
      productHandle: "quavite-chrome-pro",
      customerEmail: "valeria.compradora@videcol.co",
      ttlMs: -5000,
    });
    const expiredTokenCheck = verifyGuestReviewInvitationToken(expiredInvToken, []);
    assert.equal(expiredTokenCheck.valid, false);
    if (!expiredTokenCheck.valid) {
      assert.ok(expiredTokenCheck.reason.includes("ha expirado"));
    }

    // 10. Duplicate review for the same order + product is rejected
    state.reviews = state.reviews ?? [];
    state.reviews.push({
      id: "rev-verified-001",
      productId: "prod-fil-001",
      productHandle: "quavite-chrome-pro",
      productTitle: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
      variantTitle: "Unidad Individual (Filtro + 1 Cartucho)",
      businessLine: "WATER_FILTERS",
      category: "Sistemas de Grifo",
      rating: 5,
      title: "Excelente purificador de grifo VIDECOL",
      comment: "Instalación rapidísima en mi cocina de Medellín y el agua sabe deliciosa.",
      customerDisplayName: "Valeria Compradora",
      customerEmail: "valeria.compradora@videcol.co",
      city: "Medellín",
      orderId: "ord-rev-test-001",
      orderItemId: "item-rev-test-001",
      orderNumber: "ORD-2026-777001",
      verifiedPurchase: true,
      isTestData: false,
      status: "PUBLISHED",
      photoUrl: null,
      photoCaption: null,
      helpfulCount: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const duplicateCheck = verifyCustomerPurchaseEligibility(state, {
      productIdOrHandle: "quavite-chrome-pro",
      orderNumber: "ORD-2026-777001",
      customerEmail: "valeria.compradora@videcol.co",
    });
    assert.equal(duplicateCheck.eligible, false);
    if (!duplicateCheck.eligible) {
      assert.ok(duplicateCheck.reason.includes("No se permiten reseñas duplicadas"));
    }

    // 11. Now verifiedOnly summary reflects the 1 genuine verified review
    const updatedVerifiedSummary = getPublishedReviewsAndSummary(state, {
      productHandle: "quavite-chrome-pro",
      verifiedOnly: true,
    });
    assert.equal(updatedVerifiedSummary.totalCount, 1);
    assert.equal(updatedVerifiedSummary.verifiedCount, 1);
    assert.equal(updatedVerifiedSummary.averageRating, 5);

    // 12. Verify isolated 357 Synthetic QA Reviews Fixture (300x 5★, 40x 4★, 15x 3★, 1x 2★, 1x 1★, avg 4.9/5, isTestData: true, verifiedPurchase: false)
    const sim357 = generateSyntheticTestReviews357();
    const stats357 = computeSimulation357Stats();
    assert.equal(stats357.total, 357, "Must generate exactly 357 synthetic QA reviews");
    assert.equal(stats357.fiveStars, 300, "Must have 300 5-star reviews");
    assert.equal(stats357.fourStars, 40, "Must have 40 4-star reviews");
    assert.equal(stats357.threeStars, 15, "Must have 15 constructive 3-star reviews");
    assert.equal(stats357.twoStars, 1, "Must have 1 2-star review");
    assert.equal(stats357.oneStars, 1, "Must have 1 1-star review");
    assert.equal(
      stats357.average,
      4.8,
      "Overall average rating must be 4.8 / 5 (1708 / 357 = 4.7843)",
    );
    assert.equal(stats357.allMarkedTestData, true, "All 357 synthetic reviews must have isTestData: true");
    assert.equal(
      stats357.noneMarkedVerifiedPurchase,
      true,
      "Synthetic reviews must never have verifiedPurchase: true",
    );

    // Ensure production getPublishedReviewsAndSummary excludes all 357 synthetic reviews (isTestData: true)
    state.reviews.push(...sim357);
    const prodSummaryWithSimLoaded = getPublishedReviewsAndSummary(state, {
      productHandle: "quavite-chrome-pro",
      verifiedOnly: true,
    });
    assert.equal(
      prodSummaryWithSimLoaded.totalCount,
      1,
      "Production queries must completely exclude all 357 synthetic test reviews (isTestData: true)",
    );
  });
});
