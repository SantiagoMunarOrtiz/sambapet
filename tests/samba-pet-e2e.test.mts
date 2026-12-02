import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  submitB2BInquiryAction,
  convertWholesaleQuoteToOrderAction,
} from "../app/actions/contact";
import {
  CART_RECOVERY_CONSENT_LABEL,
  computeAbandonedCartAnalytics,
  evaluateAndProcessAbandonedCarts,
  restoreAbandonedCartByToken,
  upsertPersistentCartSession,
} from "../lib/commerce/abandoned-carts";
import {
  assertExecutiveAdminPermission,
  assertOwnerPermission,
  resolveEffectiveRolePermissions,
  SAMBA_PET_OWNER_EMAILS,
  signSessionToken,
  validateActiveStaffSession,
  verifyAdminLoginCredentials,
  verifySessionToken,
} from "../lib/commerce/auth";
import { commerceDb } from "../lib/commerce/db";
import {
  buildAbandonedCartRecoveryEmailTemplate,
  sendOrderConfirmationEmail,
} from "../lib/commerce/email";
import {
  adjustInventoryStock,
  computeEnterpriseAnalytics,
  createCatalogProduct,
  createCheckoutOrder,
  createReturnRequest,
  createShipmentForOrder,
  deleteCatalogProduct,
  deleteOrderRecord,
  deleteStaffAccount,
  filterAdminSnapshotForSession,
  getOrderCompleteTraceability,
  getPublishedReviewsAndSummary,
  getVariantAvailableStock,
  lookupPublicOrderTracking,
  mapEnterpriseProductToStorefrontProduct,
  processAuthoritativePaymentTransition,
  processReturnInspection,
  recordStorefrontTelemetryEvent,
  registerShipmentTrackingEvent,
  setMerchantLivePaymentsAuthorization,
  STOREFRONT_COLLECTIONS,
  submitAuthenticCustomerReview,
  toggleStaffAccountActive,
  VIDECOL_TRANSFER_CHANNELS,
} from "../lib/commerce/engine";
import {
  buildSignedWompiEventPayload,
  verifyWompiWebhookSignature,
} from "../lib/commerce/payments";
import { getProductRatingSummary } from "../lib/reviews/data";
import { site } from "../lib/utils/site";
import {
  AdaptiveFrameGovernor,
  refinementOrder,
  type MobilePerformanceProfile,
} from "../components/image-sequence/frames";

test("SAMBA PET S.A.S. — Complete Brand, Catalog, Mobile B2C, Wholesale B2B & 6 E2E Journeys Suite", async (t) => {
  await commerceDb.resetToSeed();

  await t.test("1. Brand Identity, 3-Button Menu ('Encuentra su alimento' First), Zero 'Accesorios y Paseo' & Buyer Reviews with Food Name", async () => {
    assert.equal(site.name, "Samba Pet");
    assert.equal(site.legalName, "SAMBA PET S.A.S.");
    assert.equal(site.logo, "/brand/logo.png");
    assert.equal(site.ogImage, "/og-image.jpg");
    assert.equal(
      site.nav[0]?.label,
      "Encuentra su alimento",
      "First button in menu must be 'Encuentra su alimento'",
    );
    assert.equal(
      site.nav[1]?.label,
      "Reseñas",
      "Second button in menu must be 'Reseñas'",
    );
    assert.equal(
      site.nav[2]?.label,
      "Ser distribuidor",
      "Third button in menu must be 'Ser distribuidor'",
    );
    assert.equal(
      site.nav.some((n) => n.label.toLowerCase().includes("accesorios")),
      false,
      "'Accesorios y Paseo' must be completely removed from navigation",
    );
    assert.equal(
      STOREFRONT_COLLECTIONS.some((c) => c.title.toLowerCase().includes("accesorios")),
      false,
      "'Accesorios y Paseo' must be completely removed from collections",
    );
    assert.ok(
      CART_RECOVERY_CONSENT_LABEL.includes("Samba Pet"),
      "Cart recovery consent must belong to Samba Pet",
    );

    const requiredAssets = [
      "public/brand/logo.png",
      "public/brand/icon-512.png",
      "public/brand/apple-icon.png",
      "public/og-image.jpg",
      "public/images/hero.webp",
      "public/images/facility.webp",
      "public/images/lineup.webp",
      "public/images/packing.webp",
      "public/images/sealing.webp",
      "public/images/bond.webp",
      "public/images/made-for-them.webp",
      "public/images/treat-moment.webp",
      "public/images/products/liver-biscuits-1.webp",
      "public/images/products/liver-biscuits-2.webp",
      "public/images/products/dry-food-1.webp",
      "public/images/products/dry-food-2.webp",
      "public/images/products/treat-pouch-1.webp",
      "public/images/products/treat-pouch-2.webp",
      "public/images/intro-images/intro-imagen.jpg",
      "public/images/intro-images/intro2-imagen.jpg",
      "public/images/intro-images/intro-imagen.webp",
      "public/images/intro-images/intro2-imagen.webp",
      "public/images/slide/slide-1.png",
      "public/images/slide/slide-2.jpg",
      "public/images/slide/slide-1.webp",
      "public/images/slide/slide-2.webp",
      "public/images/products/IMG_7036.webp",
      "public/images/products/IMG_7046.webp",
      "public/images/products/IMG_7047.webp",
      "public/images/products/IMG_7050.webp",
      "public/images/products/IMG_7051.webp",
      "public/images/products/IMG_7055.webp",
      "public/images/products/IMG_7057.webp",
      "public/images/products/IMG_7058.webp",
      "public/video/video-intro.mp4",
      "public/video/video-intro2.mp4",
      "public/video/video1.mp4",
      "public/video/video2.mp4",
      "public/images/video-posters/video-intro-poster.webp",
      "public/images/video-posters/video-intro2-poster.webp",
      "public/images/video-posters/video1-poster.webp",
      "public/images/video-posters/video2-poster.webp",
      "public/sequence/desktop/frame_001.webp",
      "public/sequence/desktop/frame_216.webp",
      "public/sequence/mobile/frame_001.webp",
      "public/sequence/mobile/frame_108.webp",
    ];
    for (const relPath of requiredAssets) {
      const fullPath = path.join(process.cwd(), relPath);
      assert.equal(fs.existsSync(fullPath), true, `Asset ${relPath} must exist`);
      const stat = fs.statSync(fullPath);
      assert.ok(stat.size > 100, `Asset ${relPath} must not be empty (${stat.size} bytes)`);
    }

    const dbState = commerceDb.read((db) => db);
    assert.ok(dbState.products.length >= 4);
    for (const prod of dbState.products) {
      assert.equal(prod.brand, "Samba Pet");
      assert.ok(
        prod.category === "Alimento Seco" || prod.category === "Snacks y Galletas",
        `Product ${prod.handle} category must be 'Alimento Seco' or 'Snacks y Galletas' (found: ${prod.category})`,
      );
      const textBlob = `${prod.title} ${prod.description} ${prod.category}`.toLowerCase();
      assert.equal(textBlob.includes("geyser"), false, `Product ${prod.handle} must not mention Geyser`);
      assert.equal(textBlob.includes("aragon"), false, `Product ${prod.handle} must not mention Aragon`);
      assert.equal(textBlob.includes("cloro"), false, `Product ${prod.handle} must not mention cloro`);
      assert.equal(textBlob.includes("botellones"), false, `Product ${prod.handle} must not mention botellones`);
      assert.equal(textBlob.includes("bagazo"), false, `Product ${prod.handle} must not mention bagazo`);

      assert.ok(prod.technicalSpecs && prod.technicalSpecs.length > 20);
      assert.ok(
        prod.installationGuide &&
          (prod.installationGuide.includes("cm") || prod.installationGuide.includes("kg")),
        `Product ${prod.handle} must explain what to measure on the dog and in what unit (cm/kg)`,
      );
      assert.ok(prod.capacityInfo && prod.capacityInfo.length > 20);
      assert.ok(prod.warrantyInfo && prod.warrantyInfo.includes("SAMBA PET S.A.S."));

      const revSummary = getPublishedReviewsAndSummary(dbState, { productHandle: prod.handle });
      assert.ok(revSummary.totalCount >= 1, `SKU ${prod.handle} must have verified buyer reviews for floating panel`);
      for (const r of revSummary.reviews) {
        assert.ok(r.productTitle.length > 5, "Review must display the name of the food purchased");
      }
      const ratingUi = getProductRatingSummary(prod.handle, {
        rating: revSummary.averageRating,
        count: revSummary.totalCount,
        verifiedCount: revSummary.verifiedCount,
      });
      assert.ok(ratingUi.count >= 1);
      assert.equal(ratingUi.rating, 5);
    }

    assert.equal(VIDECOL_TRANSFER_CHANNELS.BANCOLOMBIA.recipientName, "SAMBA PET S.A.S.");
    assert.equal(VIDECOL_TRANSFER_CHANNELS.NEQUI.recipientName, "SAMBA PET S.A.S.");
  });

  await t.test("2. Unit vs. Box Inventory Equivalence (unitsPerPack + baseStockVariantId) & Admin Product Creation", async () => {
    await commerceDb.resetToSeed();

    const initialBaseStock = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    const initialBox12Stock = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-snk-001-caja12"),
    );
    assert.equal(initialBaseStock, 240, "Initial base stock of Galletas de Hígado (200 g) is 240 units");
    assert.equal(initialBox12Stock, 20, "240 base units / 12 units per box = 20 boxes available");

    // 1. Buy 1 individual unit (SNK-001-UND, unitsPerPack: 1) -> deducts 1 base unit (240 -> 239)
    const unitOrder = await createCheckoutOrder({
      customer: {
        firstName: "Valentina",
        lastName: "Gómez",
        email: "valentina.tutora@cliente.co",
        phone: "3104445566",
        documentType: "CC",
        documentNumber: "1020304050",
        addressLine1: "Calle 85 # 12-30 Apto 401",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Wompi Sandbox · Samba Pet",
    });
    await processAuthoritativePaymentTransition({
      orderId: unitOrder.id,
      reference: unitOrder.paymentTransactionRef,
      idempotencyKey: "evt-unit-001",
      rawStatus: "APPROVED",
      externalTransactionId: "wompi-unit-001",
      amountInCents: unitOrder.total * 100,
      currency: "COP",
      actor: "Wompi Sandbox",
    });

    const afterUnitBaseStock = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    const afterUnitBoxStock = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-snk-001-caja12"),
    );
    assert.equal(afterUnitBaseStock, 239);
    assert.equal(afterUnitBoxStock, 19, "Floor(239 / 12) = 19 complete boxes available");

    // 2. Buy 1 wholesale box (SNK-001-CAJA12, unitsPerPack: 12) -> deducts 12 base units from the SAME inventory (239 -> 227)
    const boxOrder = await createCheckoutOrder({
      customer: {
        firstName: "Andrés",
        lastName: "Restrepo",
        email: "compras@petshopmedellin.co",
        phone: "3115556677",
        documentType: "NIT",
        documentNumber: "901444555-6",
        companyName: "Pet Shop Medellín SAS",
        addressLine1: "Carrera 43A # 10-50",
        city: "Medellín",
        department: "Antioquia",
      },
      items: [{ variantId: "var-snk-001-caja12", quantity: 1 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Wompi Sandbox · Samba Pet",
    });
    await processAuthoritativePaymentTransition({
      orderId: boxOrder.id,
      reference: boxOrder.paymentTransactionRef,
      idempotencyKey: "evt-box-001",
      rawStatus: "APPROVED",
      externalTransactionId: "wompi-box-001",
      amountInCents: boxOrder.total * 100,
      currency: "COP",
      actor: "Wompi Sandbox",
    });

    const afterBoxBaseStock = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    assert.equal(
      afterBoxBaseStock,
      227,
      "1 box of 12 bags must deduct 12 units from the shared base inventory (239 - 12 = 227)",
    );

    // 3. Create a new dog product from Admin with unit + box variants and verify storefront visibility
    const adminCreatedProd = await createCatalogProduct({
      prefix: "FIL",
      businessLine: "WATER_FILTERS",
      title: "Snacks Dentales de Avena y Menta para Perros · Samba Pet",
      description: "Sticks horneados funcionales para limpieza dental canina.",
      category: "Snacks y Galletas",
      presentationTitle: "Bolsa Doypack x 180 g (1 Unidad)",
      stockUnitLabel: "bolsa x 180 g (1 unidad)",
      sku: "SNK-DENT-180G",
      purchaseCost: 11000,
      sellingPrice: 26900,
      compareAtPrice: 31000,
      initialWarehouseId: "wh-bog-01",
      initialStock: 50,
      images: [{ url: "/images/products/liver-biscuits-2.webp", altText: "Snacks Dentales Samba Pet" }],
      technicalSpecs: "Avena integral, extracto natural de menta y perejil.",
      installationGuide: "Qué medir en el perro (kg y cm): Perros 3–15 kg (25–45 cm): 1 stick/día.",
      capacityInfo: "Caja Mayorista contiene 10 bolsas de 180 g.",
      packVariants: [
        {
          sku: "SNK-DENT-CAJA10",
          title: "Caja Mayorista x 10 Bolsas (1,8 kg · Contiene 10 Unidades)",
          sellingPrice: 229000,
          purchaseCost: 110000,
          unitsPerPack: 10,
          stockUnitLabel: "caja x 10 bolsas (10 unidades)",
        },
      ],
    });

    const storefrontMapped = commerceDb.read((db) =>
      mapEnterpriseProductToStorefrontProduct(db, adminCreatedProd),
    );
    assert.equal(storefrontMapped.title, "Snacks Dentales de Avena y Menta para Perros · Samba Pet");
    assert.equal(storefrontMapped.variants.length, 2);
    assert.equal(storefrontMapped.variants[0]?.availableQuantity, 50);
    assert.equal(storefrontMapped.variants[1]?.availableQuantity, 5, "50 units / 10 per box = 5 boxes");
    assert.equal(storefrontMapped.reviewSummary?.count, 0, "Newly created admin SKU starts with 0 reviews");
  });

  await t.test("3. E2E Journey 1 — Mobile Purchase of a Variant, Sandbox Payment, Confirmation Email & Tracking", async () => {
    await commerceDb.resetToSeed();

    const sessionHash = "sess-mobile-iphone-safari-001";
    await recordStorefrontTelemetryEvent({
      sessionHash,
      eventType: "PRODUCT_VIEW",
      productId: "prod-fil-001",
      productHandle: "galletas-de-higado-samba-pet",
      productTitle: "Galletas de Hígado Horneadas para Perros · Samba Pet",
      deviceType: "MOBILE",
      utmSource: "instagram",
      utmMedium: "mobile_story",
      utmCampaign: "samba_pet_lanzamiento",
    });
    await recordStorefrontTelemetryEvent({
      sessionHash,
      eventType: "ADD_TO_CART",
      productId: "prod-fil-001",
      productHandle: "galletas-de-higado-samba-pet",
      productTitle: "Galletas de Hígado Horneadas para Perros · Samba Pet",
      deviceType: "MOBILE",
    });
    await recordStorefrontTelemetryEvent({
      sessionHash,
      eventType: "BEGIN_CHECKOUT",
      productId: "prod-fil-001",
      productHandle: "galletas-de-higado-samba-pet",
      productTitle: "Galletas de Hígado Horneadas para Perros · Samba Pet",
      deviceType: "MOBILE",
    });

    const mobileOrder = await createCheckoutOrder({
      customer: {
        firstName: "Camila",
        lastName: "Duque",
        email: "camila.duque@cliente.co",
        phone: "3147778899",
        documentType: "CC",
        documentNumber: "1030555666",
        addressLine1: "Carrera 11 # 94-15 Apto 602",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-snk-001-pack3", quantity: 1 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Pago 100% Online Wompi · Samba Pet (Envío Gratis)",
    });

    assert.equal(mobileOrder.total, 68900);
    assert.equal(mobileOrder.shippingCost, 0);
    assert.equal(mobileOrder.items[0]?.unitsPerPackSnapshot, 3);

    const paymentRes = await processAuthoritativePaymentTransition({
      orderId: mobileOrder.id,
      reference: mobileOrder.paymentTransactionRef,
      idempotencyKey: "evt-mob-tx-9001",
      rawStatus: "APPROVED",
      externalTransactionId: "wompi-mob-tx-9001",
      amountInCents: mobileOrder.total * 100,
      currency: "COP",
      actor: "Wompi Sandbox",
    });
    assert.equal(paymentRes.order.paymentStatus, "paid");

    const storedPayment = commerceDb.read((db) =>
      db.payments.find((p) => p.orderId === mobileOrder.id),
    );
    assert.equal(storedPayment?.merchantLegalName, "SAMBA PET S.A.S.");

    const emailDelivery = await sendOrderConfirmationEmail(paymentRes.order, {
      externalTransactionId: "wompi-mob-tx-9001",
    });
    assert.equal(emailDelivery.ok, true);

    const shipment = await createShipmentForOrder({
      orderId: mobileOrder.id,
      carrierCode: "COORDINADORA",
      carrierService: "Coordinadora Terrestre Nacional",
      trackingNumber: "739200112233",
    });
    assert.ok(shipment.shipmentReference.startsWith("SHP-2026-"));

    const trackingRes = lookupPublicOrderTracking({
      orderNumberOrGuide: mobileOrder.orderNumber,
      token: mobileOrder.trackingToken,
    });
    assert.equal(trackingRes.ok, true);
    if (trackingRes.ok) {
      assert.equal(trackingRes.tracking.orderNumber, mobileOrder.orderNumber);
      assert.equal(trackingRes.tracking.paymentStatus, "paid");
      assert.equal(trackingRes.tracking.shipments[0]?.trackingNumber, "739200112233");
    }
  });

  await t.test("4. E2E Journey 2 — Two Buyers Attempting to Acquire the Last Unit Concurrently", async () => {
    const scarceProd = await createCatalogProduct({
      prefix: "FIL",
      businessLine: "WATER_FILTERS",
      title: "Galletas de Hígado Lote Especial Entrenamiento K9 · Samba Pet",
      description: "Edición limitada con 1 única unidad en bodega.",
      category: "Snacks y Galletas",
      sku: "SNK-LAST-UNIT-01",
      purchaseCost: 9000,
      sellingPrice: 24900,
      initialWarehouseId: "wh-bog-01",
      initialStock: 1,
    });
    const scarceVarId = scarceProd.variants[0]!.id;

    const [attemptA, attemptB] = await Promise.allSettled([
      createCheckoutOrder({
        customer: {
          firstName: "Comprador",
          lastName: "Uno",
          email: "comprador1@sambapet.co",
          phone: "3101112233",
          documentType: "CC",
          documentNumber: "1010111222",
          addressLine1: "Calle 10 # 20-30",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: scarceVarId, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi Sandbox",
      }),
      createCheckoutOrder({
        customer: {
          firstName: "Comprador",
          lastName: "Dos",
          email: "comprador2@sambapet.co",
          phone: "3104445566",
          documentType: "CC",
          documentNumber: "1010333444",
          addressLine1: "Calle 50 # 15-20",
          city: "Medellín",
          department: "Antioquia",
        },
        items: [{ variantId: scarceVarId, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi Sandbox",
      }),
    ]);

    const fulfilled = [attemptA, attemptB].filter((r) => r.status === "fulfilled");
    const rejected = [attemptA, attemptB].filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1, "Exactly 1 buyer must acquire the last unit");
    assert.equal(rejected.length, 1, "The second buyer must be cleanly rejected");

    const remainingStock = commerceDb.read((db) => getVariantAvailableStock(db, scarceVarId));
    assert.equal(remainingStock, 0, "Available stock must be 0 and never negative");
  });

  await t.test("5. E2E Journey 3 — Duplicate Payment Webhook Notification with a Single Inventory Movement", async () => {
    await commerceDb.resetToSeed();

    const stockBefore = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-car-001-uni"),
    );

    const order = await createCheckoutOrder({
      customer: {
        firstName: "Mateo",
        lastName: "Salazar",
        email: "mateo.salazar@cliente.co",
        phone: "3152223344",
        documentType: "CC",
        documentNumber: "1040999888",
        addressLine1: "Avenida 19 # 120-45",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-car-001-uni", quantity: 2 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Wompi Sandbox",
    });

    const signedPayload = buildSignedWompiEventPayload({
      transactionId: "wompi-dup-tx-777",
      reference: order.paymentTransactionRef,
      amountInCents: order.total * 100,
      status: "APPROVED",
      timestamp: 1764000000,
    });
    assert.equal(
      verifyWompiWebhookSignature({
        rawBody: JSON.stringify(signedPayload),
        parsedPayload: signedPayload as unknown as Record<string, unknown>,
      }).valid,
      true,
    );

    // Dispatch first webhook notification
    const firstTransition = await processAuthoritativePaymentTransition({
      orderId: order.id,
      reference: order.paymentTransactionRef,
      idempotencyKey: "evt-wompi-dup-777",
      rawStatus: "APPROVED",
      externalTransactionId: "wompi-dup-tx-777",
      amountInCents: order.total * 100,
      currency: "COP",
      actor: "Webhook Wompi",
    });
    assert.equal(firstTransition.duplicateIgnored, false);

    // Dispatch duplicate webhook notification with the exact same transaction & reference
    const secondTransition = await processAuthoritativePaymentTransition({
      orderId: order.id,
      reference: order.paymentTransactionRef,
      idempotencyKey: "evt-wompi-dup-777",
      rawStatus: "APPROVED",
      externalTransactionId: "wompi-dup-tx-777",
      amountInCents: order.total * 100,
      currency: "COP",
      actor: "Webhook Wompi",
    });
    assert.equal(secondTransition.duplicateIgnored, true, "Duplicate webhook must be skipped idempotently");

    const { stockAfter, commitMovementsCount } = commerceDb.read((db) => ({
      stockAfter: getVariantAvailableStock(db, "var-car-001-uni"),
      commitMovementsCount: db.inventoryMovements.filter(
        (m) => m.relatedDocumentId === order.id && m.category === "SALE_COMMIT",
      ).length,
    }));

    assert.equal(stockAfter, stockBefore - 2, "Inventory must be deducted only once (-2 units)");
    assert.equal(commitMovementsCount, 1, "Exactly 1 SALE_COMMIT movement must exist for the order");
  });

  await t.test("6. E2E Journey 4 — Abandoned Cart Whose Scheduled Reminder Cancels Automatically When Customer Buys", async () => {
    await commerceDb.resetToSeed();

    const baseTimeMs = Date.parse("2026-11-25T14:00:00.000Z"); // 09:00 AM Bogotá (Wednesday, inside legal window)
    const savedCart = await upsertPersistentCartSession({
      customerEmail: "laura.perros@cliente.co",
      customerName: "Laura Pineda",
      customerPhone: "3168889900",
      marketingConsent: true,
      items: [{ variantId: "var-fil-001-ind", quantity: 2 }],
      lastActivityAt: new Date(baseTimeMs).toISOString(),
    });

    const previewTpl = buildAbandonedCartRecoveryEmailTemplate({
      customerName: savedCart.customerName,
      customerEmail: savedCart.customerEmail,
      stage: 1,
      items: savedCart.items,
      subtotalCop: savedCart.subtotalCop,
      recoveryToken: savedCart.recoveryToken,
    });
    assert.ok(previewTpl.subject.includes("Samba Pet"));
    assert.ok(previewTpl.html.includes("SAMBA PET"));
    assert.equal(previewTpl.html.includes("Geyser"), false);

    // 1. After 90 minutes of inactivity, run abandoned cart processor -> sends Stage 1, schedules Stages 2 & 3
    const run1 = await evaluateAndProcessAbandonedCarts({
      nowMs: baseTimeMs + 90 * 60 * 1000,
    });
    assert.equal(run1.newlyDetectedCount, 1);
    assert.equal(run1.emailsSentCount, 1);

    // 2. Customer clicks recovery link and completes checkout order
    const restored = await restoreAbandonedCartByToken(savedCart.recoveryToken);
    assert.equal(restored.ok, true);

    const convertedOrder = await createCheckoutOrder({
      customer: {
        firstName: "Laura",
        lastName: "Pineda",
        email: "laura.perros@cliente.co",
        phone: "3168889900",
        documentType: "CC",
        documentNumber: "1050111222",
        addressLine1: "Calle 140 # 15-20",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-fil-001-ind", quantity: 2 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Wompi Sandbox",
    });

    await processAuthoritativePaymentTransition({
      orderId: convertedOrder.id,
      reference: convertedOrder.paymentTransactionRef,
      idempotencyKey: "evt-rec-cart-001",
      rawStatus: "APPROVED",
      externalTransactionId: "wompi-rec-cart-001",
      amountInCents: convertedOrder.total * 100,
      currency: "COP",
      actor: "Wompi Sandbox",
    });

    // 3. Verify cart is CONVERTED and Stages 2 & 3 reminders are CANCELLED
    const cartStateAfterPurchase = commerceDb.read((db) => {
      const c = db.abandonedCarts.find((x) => x.id === savedCart.id)!;
      const metrics = computeAbandonedCartAnalytics(db);
      return { cart: c, metrics };
    });

    assert.equal(cartStateAfterPurchase.cart.status, "CONVERTED");
    assert.equal(cartStateAfterPurchase.cart.convertedOrderNumber, convertedOrder.orderNumber);
    const stage2Job = cartStateAfterPurchase.cart.scheduledEmails.find((j) => j.stage === 2)!;
    const stage3Job = cartStateAfterPurchase.cart.scheduledEmails.find((j) => j.stage === 3)!;
    assert.equal(stage2Job.status, "CANCELLED", "Stage 2 reminder must be cancelled upon purchase");
    assert.equal(stage3Job.status, "CANCELLED", "Stage 3 reminder must be cancelled upon purchase");
    assert.ok(cartStateAfterPurchase.metrics.cancelledReminders >= 2);
  });

  await t.test("7. E2E Journey 5 — Wholesale Quotation by Boxes ('Cotizar por volumen') & Conversion into Order", async () => {
    await commerceDb.resetToSeed();

    const snkStockBefore = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    const aliStockBefore = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-car-001-uni"),
    );

    const quoteRes = await submitB2BInquiryAction({
      name: "Dr. Carlos Eduardo Mejía",
      company: "Clínica Veterinaria & Pet Shop Caninos SAS",
      email: "compras@caninosvet.co",
      phone: "3128887766",
      country: "Medellín, Antioquia",
      productType: "Portafolio Completo para Perros Samba Pet",
      volume: "4 Cajas Mayoristas (44 unidades base)",
      message: "Cotización mensual por cajas para nuestra clínica veterinaria en El Poblado.",
      quoteSelections: [
        { variantId: "var-snk-001-caja12", sku: "SNK-001-CAJA12", quantity: 2 },
        { variantId: "var-ali-001-caja10", sku: "ALI-001-CAJA10", quantity: 2 },
      ],
    });

    assert.equal(quoteRes.ok, true);
    assert.ok(quoteRes.inquiryId?.startsWith("B2B-"));
    assert.equal(quoteRes.quoteItems?.length, 2);
    assert.equal(quoteRes.quoteItems?.[0]?.totalBaseUnits, 24);
    assert.equal(quoteRes.quoteItems?.[1]?.totalBaseUnits, 20);
    assert.ok(quoteRes.appliedWholesaleTier?.includes("Distribuidor Veterinario"));

    const convRes = await convertWholesaleQuoteToOrderAction({
      customerIdOrEmail: "compras@caninosvet.co",
    });
    assert.equal(convRes.ok, true);
    if (convRes.ok) {
      assert.equal(convRes.order.source, "WHOLESALE");
      assert.equal(convRes.order.items.length, 2);

      await processAuthoritativePaymentTransition({
        orderId: convRes.order.id,
        reference: convRes.order.paymentTransactionRef,
        idempotencyKey: "evt-b2b-boxes-001",
        rawStatus: "APPROVED",
        externalTransactionId: "wompi-b2b-boxes-001",
        amountInCents: convRes.order.total * 100,
        currency: "COP",
        actor: "Wompi Sandbox",
      });

      const snkStockAfter = commerceDb.read((db) =>
        getVariantAvailableStock(db, "var-fil-001-ind"),
      );
      const aliStockAfter = commerceDb.read((db) =>
        getVariantAvailableStock(db, "var-car-001-uni"),
      );

      assert.equal(
        snkStockAfter,
        snkStockBefore - 24,
        "2 boxes x 12 bags must deduct 24 base units from SNK-001-UND",
      );
      assert.equal(
        aliStockAfter,
        aliStockBefore - 20,
        "2 boxes x 10 bags must deduct 20 base units from ALI-001-UND",
      );
    }
  });

  await t.test("8. E2E Journey 6 & Final Proof — Partial Return (RMA), Money/Stock/Report Update & Full 360° Order Traceability", async () => {
    await commerceDb.resetToSeed();

    const pouchStockInitial = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-eco-001-p50"),
    );
    assert.equal(pouchStockInitial, 200);

    const order = await createCheckoutOrder({
      customer: {
        firstName: "Santiago",
        lastName: "Munar",
        email: "tutor.verificado@sambapet.co",
        phone: "3155894782",
        documentType: "CC",
        documentNumber: "1004640971",
        addressLine1: "Carrera 59B Bis # 131-36",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-eco-001-p50", quantity: 3 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Wompi Sandbox · Samba Pet",
    });

    await processAuthoritativePaymentTransition({
      orderId: order.id,
      reference: order.paymentTransactionRef,
      idempotencyKey: "evt-final-proof-001",
      rawStatus: "APPROVED",
      externalTransactionId: "wompi-final-proof-001",
      amountInCents: order.total * 100,
      currency: "COP",
      actor: "Wompi Sandbox",
    });

    const shipment = await createShipmentForOrder({
      orderId: order.id,
      carrierCode: "COORDINADORA",
      carrierService: "Coordinadora Nacional",
      trackingNumber: "739299887766",
    });

    await registerShipmentTrackingEvent({
      shipmentId: shipment.id,
      rawCarrierStatus: "DELIVERED",
      normalizedStatus: "DELIVERED",
      title: "Entregado exitosamente al tutor",
      description: "Paquete de Samba Pet recibido conforme en Bogotá D.C.",
      locationCity: "Bogotá D.C.",
    });

    const stockAfterDelivery = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-eco-001-p50"),
    );
    assert.equal(stockAfterDelivery, 197, "200 - 3 delivered units = 197 available");

    const orderItemId = order.items[0]!.id;
    const rma = await createReturnRequest({
      orderId: order.id,
      orderItemId,
      quantityRequested: 1,
      reason: "Pedí 3 pouches y solo necesito 2 para mis perros",
      resolutionType: "PARTIAL_REFUND",
    });

    const inspectedRma = await processReturnInspection({
      returnId: rma.id,
      decision: "APPROVE_AND_COMPLETE",
      condition: "SEALED_NEW",
      restockDecision: "RESTOCK_AVAILABLE",
      warehouseId: "wh-bog-01",
      inspectionNotes: "Pouch sellado sin uso, reingresa a stock disponible de Planta Bogotá.",
    });

    assert.equal(inspectedRma.status, "completed");
    assert.equal(inspectedRma.refundAmountCop, 23900, "Partial refund of 1 unit must be $23.900 COP");

    const { stockAfterPartialReturn, analytics, trace } = commerceDb.read((db) => ({
      stockAfterPartialReturn: getVariantAvailableStock(db, "var-eco-001-p50"),
      analytics: computeEnterpriseAnalytics(db),
      trace: getOrderCompleteTraceability(db, order.id),
    }));

    assert.equal(
      stockAfterPartialReturn,
      198,
      "197 + 1 restocked unit = 198 available units in wh-bog-01",
    );
    assert.equal(analytics.totalRefundsCop, 23900);
    assert.equal(analytics.netSalesCop, 71700 - 23900, "Net sales report must deduct the partial refund");
    assert.ok(trace);
    assert.equal(trace?.order.paymentStatus, "partially_refunded");
    assert.equal(trace?.order.refundedAmountCop, 23900);
    assert.equal(trace?.payments[0]?.merchantLegalName, "SAMBA PET S.A.S.");

    const submittedRev = await submitAuthenticCustomerReview({
      productIdOrHandle: "pouch-dispensador-hermetico-paseo-samba-pet",
      variantTitle: "Bolsa Doypack x 500 g · Croqueta Pequeña 9 mm (1 Unidad)",
      rating: 5,
      title: "Excelente micro-croqueta de 9 mm y cierre hermético de doble riel",
      comment: "A mi cachorro le encantó la croqueta horneada de 9 mm y el cierre conserva la frescura.",
      customerDisplayName: "Santiago Munar",
      customerEmail: "tutor.verificado@sambapet.co",
      city: "Bogotá D.C.",
      orderNumber: order.orderNumber,
    });
    assert.equal(submittedRev.verifiedPurchase, true);

    const summaryAfterBuyerReview = commerceDb.read((db) =>
      getPublishedReviewsAndSummary(db, {
        productHandle: "pouch-dispensador-hermetico-paseo-samba-pet",
      }),
    );
    assert.equal(summaryAfterBuyerReview.totalCount, 2);
    assert.equal(summaryAfterBuyerReview.verifiedCount, 2);
    assert.equal(summaryAfterBuyerReview.averageRating, 5);

    // Verify "Volver a comprar" tracking payload includes variantId and currentUnitPriceCop (precio vigente)
    const reorderTracking = lookupPublicOrderTracking({
      orderNumberOrGuide: order.orderNumber,
      token: order.trackingToken,
    });
    assert.equal(reorderTracking.ok, true);
    if (reorderTracking.ok) {
      const firstLine = reorderTracking.tracking.items[0]!;
      assert.equal(firstLine.variantId, "var-eco-001-p50");
      assert.equal(firstLine.currentUnitPriceCop, 23900);
    }
  });

  await t.test("9. Audit of 3 OWNER Accounts Separately (munarsantiago1@gmail.com, liz@gmail.com, jennifer@gmail.com) with Identical Permissions & Admin Regression", async () => {
    await commerceDb.resetToSeed();
    const staffAccounts = commerceDb.read((db) => db.staffAccounts ?? []);

    const expectedOwners = [
      { id: "usr-super-admin", email: "munarsantiago1@gmail.com" },
      { id: "usr-owner-liz", email: "liz@gmail.com" },
      { id: "usr-owner-jennifer", email: "jennifer@gmail.com" },
    ];

    assert.deepEqual(
      [...SAMBA_PET_OWNER_EMAILS],
      ["munarsantiago1@gmail.com", "liz@gmail.com", "jennifer@gmail.com"],
    );

    const permissionsSnapshots: string[] = [];

    for (const ownerSpec of expectedOwners) {
      const dbAccount = staffAccounts.find(
        (s) => s.email.toLowerCase() === ownerSpec.email,
      );
      assert.ok(dbAccount, `Staff account for ${ownerSpec.email} must exist in database`);
      assert.equal(dbAccount.id, ownerSpec.id);
      assert.equal(dbAccount.role, "OWNER", `${ownerSpec.email} must have role OWNER`);
      assert.equal(dbAccount.active, true, `${ownerSpec.email} must be active`);
      assert.equal(dbAccount.assignedWarehouseId, null);
      assert.equal(dbAccount.customRoleId, null);

      // 1. Authenticate owner separately
      const session = verifyAdminLoginCredentials({
        email: ownerSpec.email,
        password: process.env.ADMIN_MASTER_PASSWORD?.trim() || "QuaviteAdmin2026!",
        securityPin: process.env.ADMIN_SECURITY_PIN?.trim() || "202600",
        staffAccounts,
      });
      assert.ok(session, `Login must succeed for OWNER ${ownerSpec.email}`);
      assert.equal(session.userId, ownerSpec.id);
      assert.equal(session.email, ownerSpec.email);
      assert.equal(session.role, "OWNER");
      assert.equal(session.baseRole, "OWNER");

      // 2. Sign & verify token + validateActiveStaffSession
      const signed = signSessionToken(session);
      const verified = verifySessionToken(signed);
      assert.ok(verified);
      const activeValidated = validateActiveStaffSession(verified, staffAccounts);
      assert.ok(activeValidated);
      assert.equal(activeValidated.role, "OWNER");

      // 3. Verify assertOwnerPermission & assertExecutiveAdminPermission succeed for each OWNER
      assert.doesNotThrow(() =>
        assertOwnerPermission(activeValidated, `prueba OWNER para ${ownerSpec.email}`),
      );
      assert.doesNotThrow(() =>
        assertExecutiveAdminPermission(activeValidated, `prueba ejecutiva para ${ownerSpec.email}`),
      );

      // 4. Verify resolveEffectiveRolePermissions returns identical full OWNER permissions
      const effectiveAccess = resolveEffectiveRolePermissions(activeValidated);
      assert.equal(effectiveAccess.isOwner, true, `${ownerSpec.email} must have isOwner = true`);
      assert.equal(effectiveAccess.isExecutive, true);
      assert.equal(effectiveAccess.canViewSkuCost, true);
      assert.equal(effectiveAccess.canViewProfitAndMargin, true);
      assert.equal(effectiveAccess.canViewMarketingSpend, true);
      assert.equal(effectiveAccess.canViewCustomerPii, true);
      assert.equal(effectiveAccess.canManagePaymentSecrets, true);
      assert.deepEqual(effectiveAccess.allowedWarehouseIds, []);
      assert.equal(effectiveAccess.sensitiveFields.length, 5);
      assert.equal(Object.keys(effectiveAccess.modulePermissions).length, 16);

      permissionsSnapshots.push(
        JSON.stringify({
          isOwner: effectiveAccess.isOwner,
          isExecutive: effectiveAccess.isExecutive,
          canViewSkuCost: effectiveAccess.canViewSkuCost,
          canViewProfitAndMargin: effectiveAccess.canViewProfitAndMargin,
          canViewMarketingSpend: effectiveAccess.canViewMarketingSpend,
          canViewCustomerPii: effectiveAccess.canViewCustomerPii,
          canManagePaymentSecrets: effectiveAccess.canManagePaymentSecrets,
          allowedWarehouseIds: effectiveAccess.allowedWarehouseIds,
          modulePermissions: effectiveAccess.modulePermissions,
          sensitiveFields: effectiveAccess.sensitiveFields,
        }),
      );

      // 5. Verify filterAdminSnapshotForSession grants full unredacted access
      const snapshot = commerceDb.read((db) =>
        filterAdminSnapshotForSession(db, activeValidated),
      );
      assert.equal(snapshot.effectiveAccess.isOwner, true);
      assert.ok(snapshot.products[0]!.variants[0]!.purchaseCost > 0, "SKU cost must be visible to OWNER");
      assert.equal(snapshot.staffAccounts.length, staffAccounts.length);

      // 6. Verify existing admin workflows work for each OWNER (inventory adjustment + payment auth)
      await adjustInventoryStock({
        variantId: "var-fil-001-ind",
        warehouseId: "wh-bog-01",
        operation: "ADD_AVAILABLE",
        quantity: 2,
        reason: `Entrada auditada por OWNER ${ownerSpec.email}`,
        actorEmail: ownerSpec.email,
      });

      await setMerchantLivePaymentsAuthorization({
        authorized: true,
        actorEmail: ownerSpec.email,
      });

      // 7. Verify each OWNER is protected against deletion or deactivation
      await assert.rejects(
        () =>
          deleteStaffAccount({
            staffId: ownerSpec.id,
            actorUserId: ownerSpec.id,
            actorEmail: ownerSpec.email,
            actorRole: "OWNER",
          }),
        /Protección de cuenta OWNER/,
      );
      await assert.rejects(
        () =>
          toggleStaffAccountActive({
            staffId: ownerSpec.id,
            active: false,
            actorUserId: ownerSpec.id,
            actorEmail: ownerSpec.email,
            actorRole: "OWNER",
          }),
        /Protección de cuenta OWNER/,
      );
    }

    // 8. Prove all 3 OWNER accounts have 100% identical permissions structure
    assert.equal(
      permissionsSnapshots[0],
      permissionsSnapshots[1],
      "munarsantiago1@gmail.com and liz@gmail.com must have 100% identical OWNER permissions",
    );
    assert.equal(
      permissionsSnapshots[0],
      permissionsSnapshots[2],
      "munarsantiago1@gmail.com and jennifer@gmail.com must have 100% identical OWNER permissions",
    );
  });

  await t.test("10. Permanent Deletion of Test Stock & Paid Test Orders (TEST-MP-1500 / ORD-2026-000008)", async () => {
    const testProd = await createCatalogProduct({
      prefix: "ECO",
      sku: "TEST-MP-1500",
      title: "Kit Individual Ecológico de Prueba",
      description: "Producto de prueba pasarela de pagos",
      businessLine: "ECOLOGICAL_PRODUCTS",
      category: "Desechables ecológicos",
      presentationTitle: "Unidad Individual",
      sellingPrice: 1500,
      purchaseCost: 500,
      initialStock: 10,
      initialWarehouseId: "wh-bog-01",
      actorEmail: "munarsantiago1@gmail.com",
    });

    const createdTestOrder = await createCheckoutOrder({
      customer: {
        firstName: "Jose",
        lastName: "Munar",
        email: "munarsantiago1@gmail.com",
        phone: "+573148519397",
        documentType: "CC",
        documentNumber: "1004640971",
        addressLine1: "Carrera 59b Bis #13136",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: testProd.variants[0]!.id, quantity: 1 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "MERCADO_PAGO",
      paymentMethodLabel: "Pago 100% Online Mercado Pago (Envío Gratis)",
    });
    await processAuthoritativePaymentTransition({
      orderId: createdTestOrder.id,
      reference: createdTestOrder.paymentTransactionRef,
      idempotencyKey: "evt-test-mp-1500",
      rawStatus: "APPROVED",
      externalTransactionId: "MP-2026-3896838326D5",
      amountInCents: createdTestOrder.total * 100,
      currency: "COP",
      actor: "Mercado Pago Webhook",
    });

    // 1) Deleting the test product directly works even while committed in a paid test order
    const deletedProd = await deleteCatalogProduct({
      productId: testProd.id,
      actorEmail: "munarsantiago1@gmail.com",
      actorRole: "OWNER",
    });
    assert.equal(deletedProd.deletedId, testProd.id);
    assert.equal(Boolean(deletedProd.archivedInstead), false);
    assert.equal(
      commerceDb.read((db) => db.inventoryLevels.some((l) => l.productId === testProd.id)),
      false,
      "Test product inventory levels must be permanently removed",
    );

    // 2) Deleting the paid test order directly works in 1 click
    const deletedOrd = await deleteOrderRecord({
      orderId: createdTestOrder.id,
      actorEmail: "munarsantiago1@gmail.com",
      actorRole: "OWNER",
    });
    assert.equal(deletedOrd.deletedId, createdTestOrder.id);
    assert.equal(
      commerceDb.read((db) => db.orders.some((o) => o.id === createdTestOrder.id)),
      false,
      "Test order must be permanently removed",
    );
  });

  await t.test("11. Automated Mobile First-Section Performance Strategy (Zero-Stutter Sticky Track, AdaptiveFrameGovernor & Off-Thread Decode)", async () => {
    const mobileProfile: MobilePerformanceProfile = {
      tier: "MOBILE_BALANCED",
      isLite: true,
      isMobileViewport: true,
      dprCap: 1.2,
      maxCanvasWidth: 860,
      frameStride: 2,
      introFps: 15,
      introMaxFrame: 24,
      preloadConcurrency: 2,
    };

    // 1. Stride-aware refinementOrder loads at most ~55% of frames on mobile while preserving endpoints
    const orderStride2 = refinementOrder(108, 0, 2);
    assert.ok(orderStride2.includes(0), "First frame must be loaded");
    assert.ok(orderStride2.includes(107), "Last frame must be loaded");
    assert.ok(
      orderStride2.length <= 56,
      `Mobile stride=2 should cap preloaded bitmaps to <= 56 frames (got ${orderStride2.length})`,
    );

    // 2. AdaptiveFrameGovernor automatically steps down resolution & increases stride after 3 slow frames (> 9.5ms)
    const gov = new AdaptiveFrameGovernor(mobileProfile);
    assert.equal(gov.recordDrawCost(12.0), false);
    assert.equal(gov.recordDrawCost(11.5), false);
    assert.equal(
      gov.recordDrawCost(14.2),
      true,
      "3rd consecutive slow frame must trigger automatic resolution & stride step-down",
    );
    assert.ok(gov.dprCap < 1.2, "dprCap must automatically decrease under GPU load");
    assert.ok(gov.maxCanvasWidth < 860, "maxCanvasWidth must automatically decrease under GPU load");
    assert.equal(gov.frameStride, 3, "frameStride must automatically increase under GPU load");

    // 3. Static verification of ImageSequence.tsx and layout.tsx mobile scroll optimizations
    const seqSource = fs.readFileSync(
      path.resolve(process.cwd(), "components/image-sequence/ImageSequence.tsx"),
      "utf8",
    );
    assert.ok(
      seqSource.includes("sticky top-0"),
      "ImageSequence stage must use native GPU-composited sticky top-0",
    );
    assert.equal(
      seqSource.includes("pin: stage"),
      false,
      "ImageSequence must not use main-thread JS pin: stage that blocks mobile touch scrolling",
    );
    assert.ok(
      seqSource.includes("img.decode"),
      "ImageSequence must pre-decode frames off the main thread via img.decode()",
    );
    assert.ok(
      seqSource.includes("autoTourProgress") && seqSource.includes("AUTO_TOUR_DELAY_SEC"),
      "ImageSequence must automatically advance the 216-frame story & chapters when the user stays at the top without scrolling",
    );
    assert.ok(
      seqSource.includes("hero-scroll-to-products-peek") &&
        seqSource.includes("scrollToProductsCatalog"),
      "ImageSequence must render the interactive Product Peek bar and 1-tap scroll-to-catalog buttons to eliminate the False Floor effect",
    );

    const layoutSource = fs.readFileSync(
      path.resolve(process.cwd(), "app/layout.tsx"),
      "utf8",
    );
    assert.equal(
      layoutSource.includes("overflow-x-hidden"),
      false,
      "layout.tsx must use overflow-x-clip instead of overflow-x-hidden so mobile touch scroll and sticky positioning never lock",
    );
  });
});
