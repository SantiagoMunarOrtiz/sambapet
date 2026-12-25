import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import {
  submitB2BInquiryAction,
  convertWholesaleQuoteToOrderAction,
} from "../app/actions/contact";
import { GET as getAdminManifestRoute } from "../app/admin/manifest.webmanifest/route";
import { GET as getAdminServiceWorkerRoute } from "../app/admin/sw.js/route";
import {
  GET as getAutomationCronRoute,
} from "../app/api/v1/automation/run/route";
import {
  POST as postPaymentsWebhookRoute,
  verifyMercadoPagoSignature,
} from "../app/api/v1/webhooks/payments/route";
import appPublicManifest from "../app/manifest";
import nextConfig from "@/next.config";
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
  computeUserAgentHash,
  decryptTotpSecretWithDiagnostics,
  encryptTotpSecretAtRest,
  generateMfaRecoveryCodes,
  generateTotpCode,
  resolveEffectiveRolePermissions,
  SAMBA_PET_OWNER_EMAILS,
  signMfaChallengeToken,
  signSessionToken,
  validateActiveStaffSession,
  verifyAdminLoginCredentials,
  verifyMfaChallengeToken,
  verifySessionToken,
} from "../lib/commerce/auth";
import {
  runSafeProductionReconciliationWorkflows,
} from "../lib/commerce/automation";
import {
  COLOMBIAN_DEPARTMENTS_CATALOG,
  quoteColombianShipping,
} from "../lib/commerce/carriers";
import {
  commerceDb,
  nextSequenceRef,
  TransactionalCommerceDB,
} from "../lib/commerce/db";
import {
  fetchPostgresStateSync,
  resetPostgresCircuitBreaker,
  tripPostgresCircuitBreaker,
} from "../lib/commerce/postgres";
import {
  buildAbandonedCartRecoveryEmailTemplate,
  sendOrderConfirmationEmail,
  signCartRecoveryToken,
  verifyCartRecoveryTokenSignature,
} from "../lib/commerce/email";
import {
  adjustInventoryStock,
  CheckoutIdempotencyConflictError,
  computeEnterpriseAnalytics,
  createCatalogProduct,
  createCheckoutOrder,
  createReturnRequest,
  createShipmentForOrder,
  deleteCatalogProduct,
  deleteOrderRecord,
  deleteStaffAccount,
  evaluateDiscountCode,
  expireStaleReservations,
  filterAdminSnapshotForSession,
  getOrderCompleteTraceability,
  getPublishedReviewsAndSummary,
  getVariantAvailableStock,
  isRetiredOrBlockedPresentation,
  lookupPublicOrderTracking,
  mapEnterpriseProductToStorefrontProduct,
  prepareOrConfirmStaffTotpEnrollment,
  processAuthoritativePaymentTransition,
  processReturnInspection,
  recordStorefrontTelemetryEvent,
  registerShipmentTrackingEvent,
  setMerchantLivePaymentsAuthorization,
  STOREFRONT_COLLECTIONS,
  submitAuthenticCustomerReview,
  toggleStaffAccountActive,
  updateShipmentTrackingGuide,
  upsertStaffAccount,
  validateCartLinesSharedComponentStock,
  VIDECOL_TRANSFER_CHANNELS,
} from "../lib/commerce/engine";
import {
  buildSignedWompiEventPayload,
  computeWompiIntegritySignature,
  createPaymentGatewaySession,
  fetchWithGatewayRetry,
  inspectWompiConfiguration,
  verifyWompiWebhookSignature,
} from "../lib/commerce/payments";
import { generateLocalQrSvgDataUri } from "../lib/commerce/qr-svg";
import {
  buildVapidAuthorizationHeader,
  decryptWebPushPayloadAes128GcmForTest,
  dispatchPendingAdminPushAlerts,
  encryptWebPushPayloadAes128Gcm,
  ensureAdminVapidCredentials,
  generateVapidKeyPair,
  inspectAdminPushTestTargets,
  sendBatchTestAdminPushAlerts,
  sendTestAdminPushAlert,
  setWebPushTestTransportInterceptor,
  upsertAdminPushSubscription,
  validateRecognizedPushEndpoint,
  verifyVapidJwtForTest,
} from "../lib/commerce/web-push";
import { getProductRatingSummary } from "../lib/reviews/data";
import {
  calculateSambaPetBonusPrice,
  computeBogotaMidnightCutoffMs,
  computeInventoryRowAccounting,
  describePresentationCtaLabel,
  getSambaPetPromoCycleState,
  matchesCanineProductSearch,
  resolveFoodFinderMatches,
  SAMBA_PET_ROTATING_CAMPAIGNS,
  SAMBA_PROMO_ACTIVE_SECONDS,
  SAMBA_PROMO_ANCHOR_UTC_MS,
  SAMBA_PROMO_TOTAL_CYCLE_SECONDS,
} from "../lib/utils/index";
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
        firstName: "Camila",
        lastName: "Restrepo",
        email: "tutor.verificado@sambapet.co",
        phone: "3155894782",
        documentType: "CC",
        documentNumber: "1020304050",
        addressLine1: "Carrera 15 # 93-40",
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
      customerDisplayName: "Camila Restrepo",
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

  await t.test("9. Audit of 3 Corporate OWNER Accounts Separately (admin@sambapet.co, gerencia@sambapet.co, operaciones@sambapet.co) with Identical Permissions & Admin Regression", async () => {
    await commerceDb.resetToSeed();
    const staffAccounts = commerceDb.read((db) => db.staffAccounts ?? []);

    const expectedOwners = [
      { id: "usr-super-admin", email: "admin@sambapet.co" },
      { id: "usr-owner-liz", email: "gerencia@sambapet.co" },
      { id: "usr-owner-jennifer", email: "operaciones@sambapet.co" },
    ];

    assert.deepEqual(
      [...SAMBA_PET_OWNER_EMAILS],
      ["admin@sambapet.co", "gerencia@sambapet.co", "operaciones@sambapet.co"],
    );

    const permissionsSnapshots: string[] = [];

    for (const ownerSpec of expectedOwners) {
      const dbAccount = staffAccounts.find(
        (s) => s.email.toLowerCase() === ownerSpec.email,
      );
      if (!dbAccount) {
        throw new Error(`Staff account for ${ownerSpec.email} must exist in database`);
      }
      assert.equal(dbAccount.id, ownerSpec.id);
      assert.equal(dbAccount.role, "OWNER", `${ownerSpec.email} must have role OWNER`);
      assert.equal(dbAccount.active, true, `${ownerSpec.email} must be active`);
      assert.equal(dbAccount.assignedWarehouseId, null);
      assert.equal(dbAccount.customRoleId, null);

      // 1. Authenticate owner separately via Master Security PIN
      const defaultPass = process.env.ADMIN_MASTER_PASSWORD?.trim() || "SambaPetAdmin2026!";
      const defaultPin = process.env.ADMIN_SECURITY_PIN?.trim() || "202600";
      const session = verifyAdminLoginCredentials({
        email: ownerSpec.email,
        password: defaultPass,
        securityPin: defaultPin,
        staffAccounts,
      });
      if (!session) {
        throw new Error(`Login must succeed for OWNER ${ownerSpec.email}`);
      }
      assert.equal(session.userId, ownerSpec.id);
      assert.equal(session.email, ownerSpec.email);
      assert.equal(session.role, "OWNER");
      assert.equal(session.baseRole, "OWNER");

      // 2. Sign & verify token + validateActiveStaffSession with User-Agent uaHash binding
      const sampleUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Safari/604.1";
      const boundSession = { ...session, uaHash: computeUserAgentHash(sampleUa) };
      const signed = signSessionToken(boundSession);
      const verified = verifySessionToken(signed);
      if (!verified) {
        throw new Error("Signed session token must verify");
      }
      const activeValidated = validateActiveStaffSession(verified, staffAccounts, [], sampleUa);
      if (!activeValidated) {
        throw new Error("Active staff session must validate with matching uaHash");
      }
      assert.equal(activeValidated.role, "OWNER");
      assert.equal(
        validateActiveStaffSession(verified, staffAccounts, [], "Spoofed-Different-User-Agent/1.0"),
        null,
        "Mismatched User-Agent must be rejected by uaHash binding",
      );
      assert.equal(
        validateActiveStaffSession(verified, staffAccounts, [], ""),
        null,
        "Stripped empty User-Agent must be rejected when session has uaHash",
      );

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
      assert.equal(Object.keys(effectiveAccess.modulePermissions).length, 17);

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
      "admin@sambapet.co and liz@gmail.com must have 100% identical OWNER permissions",
    );
    assert.equal(
      permissionsSnapshots[0],
      permissionsSnapshots[2],
      "admin@sambapet.co and jennifer@gmail.com must have 100% identical OWNER permissions",
    );
  });

  await t.test("10. Permanent Deletion of Test Stock & Paid Test Orders Without Mercado Pago Resurrection", async () => {
    const testProd = await createCatalogProduct({
      prefix: "ECO",
      sku: "TEST-MP-1500",
      title: "Snack de Prueba Pasarela Samba Pet",
      description: "Producto de prueba pasarela de pagos",
      businessLine: "ECOLOGICAL_PRODUCTS",
      category: "Snacks y Galletas",
      presentationTitle: "Unidad Individual",
      sellingPrice: 1500,
      purchaseCost: 500,
      initialStock: 10,
      initialWarehouseId: "wh-bog-01",
      actorEmail: "admin@sambapet.co",
    });

    const createdTestOrder = await createCheckoutOrder({
      customer: {
        firstName: "Prueba",
        lastName: "Pasarela",
        email: "qa@sambapet.co",
        phone: "+573155894782",
        documentType: "CC",
        documentNumber: "1020304055",
        addressLine1: "Calle 85 # 15-20",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: testProd.variants[0]!.id, quantity: 1 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "MERCADO_PAGO",
      paymentMethodLabel: "Pago 100% Online Mercado Pago · Samba Pet (Envío Gratis)",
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
      actorEmail: "admin@sambapet.co",
      actorRole: "OWNER",
    });
    assert.equal(deletedProd.deletedId, testProd.id);
    assert.equal(Boolean(deletedProd.archivedInstead), false);
    assert.equal(
      commerceDb.read((db) => db.inventoryLevels.some((l) => l.productId === testProd.id)),
      false,
      "Test product inventory levels must be permanently removed",
    );

    // 2) Deleting the paid test order directly works in 1 click and records an anti-resurrection tombstone
    const deletedOrd = await deleteOrderRecord({
      orderId: createdTestOrder.id,
      actorEmail: "admin@sambapet.co",
      actorRole: "OWNER",
    });
    assert.equal(deletedOrd.deletedId, createdTestOrder.id);
    const { orderExists, hasTombstoneWithExtRef } = commerceDb.read((db) => ({
      orderExists: db.orders.some((o) => o.id === createdTestOrder.id),
      hasTombstoneWithExtRef: (db.auditLogs ?? []).some(
        (a) =>
          a.action === "ORDER_DELETED" &&
          a.entityId === createdTestOrder.id &&
          a.summary.includes(createdTestOrder.orderNumber) &&
          a.summary.includes("MP-2026-3896838326D5"),
      ),
    }));
    assert.equal(orderExists, false, "Test order must be permanently removed");
    assert.equal(
      hasTombstoneWithExtRef,
      true,
      "ORDER_DELETED audit tombstone must persist orderId, orderNumber, and external MP reference so Mercado Pago search never reconstructs it",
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
      seqSource.includes("DESKTOP_SOURCE = paddedFrames(\"/sequence/desktop\", 216)"),
      "ImageSequence must preserve the full 216-frame DESKTOP_SOURCE on Desktop",
    );
    assert.ok(
      seqSource.includes("measureStageDimensions"),
      "ImageSequence must cache stage dimensions without synchronous getBoundingClientRect reflows inside renderFrame()",
    );
    assert.ok(
      seqSource.includes("img.decode"),
      "ImageSequence must pre-decode frames off the main thread via img.decode()",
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

  await t.test("12. Zero-Trust Individual MFA (Microsoft Authenticator + SPET- Recovery Re-Enrollment + Shared PIN Blocked on Enrolled Accounts + TOTP Anti-Replay)", async () => {
    await commerceDb.resetToSeed();
    const defaultPass = process.env.ADMIN_MASTER_PASSWORD?.trim() || "SambaPetAdmin2026!";
    const defaultPin = process.env.ADMIN_SECURITY_PIN?.trim() || "202600";

    // 1. Recovery codes must follow SPET-XXXXX-XXXXX format (8 personal single-use codes)
    const sampleRec = generateMfaRecoveryCodes(8);
    assert.equal(sampleRec.plainCodes.length, 8);
    for (const code of sampleRec.plainCodes) {
      assert.match(code, /^SPET-[A-Z0-9]{5}-[A-Z0-9]{5}$/);
    }

    // 2. Unauthenticated TOTP enrollment from login page is blocked
    await assert.rejects(
      () =>
        prepareOrConfirmStaffTotpEnrollment({
          staffId: "usr-super-admin",
          email: "admin@sambapet.co",
          mode: "PREPARE",
          allowRotationByAuthenticatedSession: false,
          actorUserId: "usr-super-admin",
          actorEmail: "admin@sambapet.co",
          actorRole: "OWNER",
        }),
      /Zero-Trust/,
    );

    // 3. Authenticated OWNER prepares pendingTotpSecret (issuer Samba Pet) & confirms atomic activation with 8 SPET- recovery codes
    const prep = await prepareOrConfirmStaffTotpEnrollment({
      staffId: "usr-super-admin",
      email: "admin@sambapet.co",
      mode: "PREPARE",
      allowRotationByAuthenticatedSession: true,
      actorUserId: "usr-super-admin",
      actorEmail: "admin@sambapet.co",
      actorRole: "OWNER",
    });
    if (prep.mode !== "PREPARE") {
      throw new Error("Expected PREPARE mode response");
    }
    assert.ok(prep.otpauthUri.includes("issuer=Samba%20Pet"));

    const liveCodeStep1 = generateTotpCode(prep.secret, Date.now());
    const conf = await prepareOrConfirmStaffTotpEnrollment({
      staffId: "usr-super-admin",
      email: "admin@sambapet.co",
      mode: "CONFIRM",
      proposedSecret: prep.secret,
      providedTotpCode: liveCodeStep1,
      allowRotationByAuthenticatedSession: true,
      actorUserId: "usr-super-admin",
      actorEmail: "admin@sambapet.co",
      actorRole: "OWNER",
    });
    if (conf.mode !== "CONFIRM") {
      throw new Error("Expected CONFIRM mode response");
    }
    assert.equal(conf.recoveryCodesPlainOneTime.length, 8);
    assert.match(conf.recoveryCodesPlainOneTime[0]!, /^SPET-[A-Z0-9]{5}-[A-Z0-9]{5}$/);

    const staffAfterEnroll = commerceDb.read((db) => db.staffAccounts ?? []);

    // 4. Shared ADMIN_SECURITY_PIN MUST NEVER grant panel access once an individual TOTP factor is active!
    const pinBypassAttempt = verifyAdminLoginCredentials({
      email: "admin@sambapet.co",
      password: defaultPass,
      securityPin: defaultPin,
      staffAccounts: staffAfterEnroll,
    });
    assert.equal(
      pinBypassAttempt,
      null,
      "Shared PIN must never grant panel access or bypass an enrolled TOTP factor",
    );

    // 5. Single-use SPET-XXXXX-XXXXX recovery code authenticates strictly into restricted re-enrollment mode
    const recSession = verifyAdminLoginCredentials({
      email: "admin@sambapet.co",
      password: defaultPass,
      securityPin: conf.recoveryCodesPlainOneTime[0]!,
      staffAccounts: staffAfterEnroll,
    });
    if (!recSession) {
      throw new Error("SPET-XXXXX-XXXXX recovery code must verify for restricted re-enrollment");
    }
    assert.ok(recSession.consumedRecoveryHash, "Consumed recovery hash must be flagged for atomic deletion");
    assert.equal(
      recSession.recoveryReenrollOnly,
      true,
      "Recovery code must lead strictly to restricted TOTP re-enrollment rather than full panel access",
    );

    // 6. Next 30s window TOTP code authenticates cleanly, while replaying the exact same step is blocked
    const futureMs = Date.now() + 31_000;
    const nextWindowTotp = generateTotpCode(prep.secret, futureMs);
    const totpSession = verifyAdminLoginCredentials({
      email: "admin@sambapet.co",
      password: defaultPass,
      securityPin: nextWindowTotp,
      staffAccounts: staffAfterEnroll,
      timestampMs: futureMs,
    });
    if (!totpSession) {
      throw new Error("Valid next-window TOTP code must authenticate");
    }
    assert.ok(totpSession.matchedTotpStep !== undefined);
    assert.equal(Boolean(totpSession.recoveryReenrollOnly), false);

    const replayAttempt = verifyAdminLoginCredentials({
      email: "admin@sambapet.co",
      password: defaultPass,
      securityPin: liveCodeStep1,
      staffAccounts: staffAfterEnroll,
    });
    assert.equal(replayAttempt, null, "Replayed TOTP code within the same 30s step must be rejected");

    // 7. Authenticated OWNER with recent verification can reset TOTP when explicitly authorized
    const resetRes = await prepareOrConfirmStaffTotpEnrollment({
      staffId: "usr-super-admin",
      email: "admin@sambapet.co",
      mode: "RESET",
      allowRotationByAuthenticatedSession: true,
      actorUserId: "usr-super-admin",
      actorEmail: "admin@sambapet.co",
      actorRole: "OWNER",
    });
    assert.equal(resetRes.mode, "RESET");
    assert.equal(resetRes.totpConfirmed, false);
  });

  await t.test("13. Deterministic 8-Day Promotional Cycle (7d Active / 1d Pause), Rotating -5% Campaigns & Graceful Wholesale Ignore", async () => {
    await commerceDb.resetToSeed();

    // 1. Verify all 5 rotating -5% Samba Pet campaigns across consecutive 8-day cycles
    const expectedCodes = [
      "NAVIDADPET5",
      "ANIONUEVOPET5",
      "PELUDOS5",
      "PREMIOS5",
      "SAMBAPET5",
    ];
    assert.deepEqual(
      SAMBA_PET_ROTATING_CAMPAIGNS.map((c) => c.code),
      expectedCodes,
    );

    for (let idx = 0; idx < expectedCodes.length; idx++) {
      const activeTs =
        SAMBA_PROMO_ANCHOR_UTC_MS +
        idx * SAMBA_PROMO_TOTAL_CYCLE_SECONDS * 1000 +
        3600 * 1000;
      const activeState = getSambaPetPromoCycleState(activeTs);
      assert.equal(activeState.isActive, true);
      assert.equal(activeState.isPaused, false);
      assert.equal(activeState.campaign.code, expectedCodes[idx]);
      assert.ok(activeState.remainingActiveSeconds > 0);

      // Day 8 (elapsed >= 604,800s): 1-day pause where promo banner hides automatically
      const pauseTs =
        SAMBA_PROMO_ANCHOR_UTC_MS +
        idx * SAMBA_PROMO_TOTAL_CYCLE_SECONDS * 1000 +
        (SAMBA_PROMO_ACTIVE_SECONDS + 1800) * 1000;
      const pauseState = getSambaPetPromoCycleState(pauseTs);
      assert.equal(pauseState.isActive, false);
      assert.equal(pauseState.isPaused, true);
      assert.equal(pauseState.remainingActiveSeconds, 0);
    }

    // 2. Verify exact-peso parity between calculateSambaPetBonusPrice and server evaluateDiscountCode
    const activeWindowMs = SAMBA_PROMO_ANCHOR_UTC_MS + 2 * 86_400 * 1000;
    const uiBonus = calculateSambaPetBonusPrice({
      basePriceCop: 24900,
      sku: "SNK-001-UND",
      unitsPerPack: 1,
      couponCode: "NAVIDADPET5",
      nowMs: activeWindowMs,
    });
    assert.equal(uiBonus.eligible, true);
    assert.equal(uiBonus.discountAmountCop, 1245);
    assert.equal(uiBonus.finalPriceCop, 23655);

    const serverEval = commerceDb.read((db) =>
      evaluateDiscountCode(
        db,
        "NAVIDADPET5",
        24900,
        1,
        false,
        [{ variantId: "var-fil-001-ind", sku: "SNK-001-UND", quantity: 1, lineTotal: 24900 }],
        activeWindowMs,
      ),
    );
    assert.equal(serverEval.error, null);
    assert.equal(serverEval.discountAmountCop, uiBonus.discountAmountCop);

    // 3. During 1-day pause, UI and server both return 0 discount
    const pauseWindowMs =
      SAMBA_PROMO_ANCHOR_UTC_MS + (SAMBA_PROMO_ACTIVE_SECONDS + 600) * 1000;
    const pausedUi = calculateSambaPetBonusPrice({
      basePriceCop: 24900,
      sku: "SNK-001-UND",
      unitsPerPack: 1,
      couponCode: "NAVIDADPET5",
      nowMs: pauseWindowMs,
    });
    assert.equal(pausedUi.eligible, false);
    assert.equal(pausedUi.finalPriceCop, 24900);

    // 4. Wholesale (NIT / Caja Mayorista) order ignores retail session coupon gracefully with 0 discount and zero 500 error
    const wholesaleWithSessionCoupon = await createCheckoutOrder({
      customer: {
        firstName: "Clínica",
        lastName: "Canina",
        email: "b2b@clinicacanina.co",
        phone: "3109998877",
        documentType: "NIT",
        documentNumber: "901888777-1",
        companyName: "Clínica Canina SAS",
        addressLine1: "Calle 100 # 19-50",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-snk-001-caja12", quantity: 1 }],
      discountCode: "NAVIDADPET5",
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Wompi Sandbox",
    });
    assert.equal(wholesaleWithSessionCoupon.discountTotal, 0);
    assert.equal(wholesaleWithSessionCoupon.total, 249000);
  });

  await t.test("14. 32 Colombian Departments + Custom Municipalities, Canine Synonym Search, <5ms PG Circuit-Breaker & Zero Water-Filter/VIDECOL Leaks", async () => {
    // 1. All 32 Colombian departments + Bogotá D.C. (33 entries) including Ubaté, Leticia, and Urrao
    const deptKeys = Object.keys(COLOMBIAN_DEPARTMENTS_CATALOG);
    assert.equal(deptKeys.length, 33, "Must cover all 32 Colombian departments + Bogotá D.C.");
    assert.ok(COLOMBIAN_DEPARTMENTS_CATALOG.Cundinamarca?.includes("Ubaté"));
    assert.ok(COLOMBIAN_DEPARTMENTS_CATALOG.Amazonas?.includes("Leticia"));
    assert.ok(COLOMBIAN_DEPARTMENTS_CATALOG.Antioquia?.includes("Urrao"));

    const bogotaQuote = quoteColombianShipping({
      originCity: "Bogotá D.C.",
      destinationCity: "Bogotá D.C.",
      destinationDepartment: "Cundinamarca",
      weightGrams: 500,
      declaredValueCop: 24900,
    });
    const ubateQuote = quoteColombianShipping({
      originCity: "Bogotá D.C.",
      destinationCity: "Ubaté",
      destinationDepartment: "Cundinamarca",
      weightGrams: 500,
      declaredValueCop: 24900,
    });
    const leticiaQuote = quoteColombianShipping({
      originCity: "Bogotá D.C.",
      destinationCity: "Leticia",
      destinationDepartment: "Amazonas",
      weightGrams: 500,
      declaredValueCop: 24900,
    });
    const customMunQuote = quoteColombianShipping({
      originCity: "Bogotá D.C.",
      destinationCity: "Guatapé (Municipio Personalizado)",
      destinationDepartment: "Antioquia",
      weightGrams: 500,
      declaredValueCop: 24900,
    });
    assert.ok(bogotaQuote[0]!.shippingCostCop > 9000);
    assert.ok(ubateQuote[0]!.shippingCostCop > bogotaQuote[0]!.shippingCostCop);
    assert.ok(leticiaQuote[0]!.shippingCostCop > ubateQuote[0]!.shippingCostCop);
    assert.equal(customMunQuote[0]!.shippingCostCop, ubateQuote[0]!.shippingCostCop);

    // 2. Accent-tolerant canine search with connector filtering & bidirectional synonyms
    const liverCookieBlob =
      "Galletas de Hígado Horneadas para Perros Samba Pet Caja Mayorista x 12 Bolsas";
    const puppyFoodBlob =
      "Alimento Seco Horneado Cachorros y Razas Pequeñas Croqueta 9mm";
    const chickenFeetBlob =
      "Empaque Doypack Patas de Pollo Deshidratadas ricas en colágeno natural";
    const chewableEarBlob =
      "Orejas Deshidratadas 100% Naturales Libre de Carnaza";

    assert.equal(matchesCanineProductSearch("higado", liverCookieBlob), true);
    assert.equal(matchesCanineProductSearch("hígado", liverCookieBlob), true);
    assert.equal(matchesCanineProductSearch("premio con higado para perros", liverCookieBlob), true);
    assert.equal(matchesCanineProductSearch("snack mayorista", liverCookieBlob), true);
    assert.equal(matchesCanineProductSearch("comida para perro pequeño", puppyFoodBlob), true);
    assert.equal(matchesCanineProductSearch("croqueta de cachorro", puppyFoodBlob), true);
    assert.equal(matchesCanineProductSearch("colageno", chickenFeetBlob), true);
    assert.equal(matchesCanineProductSearch("patas", chickenFeetBlob), true);
    assert.equal(matchesCanineProductSearch("masticable", chewableEarBlob), true);
    assert.equal(matchesCanineProductSearch("oreja", chewableEarBlob), true);

    // 3. < 5 ms PostgreSQL circuit-breaker
    tripPostgresCircuitBreaker("Neon compute time quota exceeded", 30_000);
    const t0 = performance.now();
    const fastFallback = fetchPostgresStateSync("samba_pet_prod");
    await commerceDb.ensureHydrated();
    const elapsedMs = performance.now() - t0;
    assert.equal(fastFallback.ok, false);
    assert.equal(fastFallback.error, "PG_CIRCUIT_BREAKER_OPEN");
    assert.ok(elapsedMs < 5, `Circuit-breaker fallback must complete in < 5ms (took ${elapsedMs.toFixed(2)}ms)`);
    resetPostgresCircuitBreaker();

    // 4. Static AppSec & Brand Isolation assertions across UI and configuration
    const loginGateSrc = fs.readFileSync(
      path.resolve(process.cwd(), "components/admin/AdminLoginGate.tsx"),
      "utf8",
    );
    assert.equal(loginGateSrc.includes("generateLocalQrSvgDataUri"), false, "AdminLoginGate must never render a public QR code");
    assert.equal(loginGateSrc.includes("placeholder="), false, "AdminLoginGate must never render shaded email or password placeholders");
    assert.equal(loginGateSrc.includes("@gmail.com"), false, "AdminLoginGate must never expose personal Gmail addresses");
    assert.ok(loginGateSrc.includes("proposedSecret: undefined"));
    assert.ok(loginGateSrc.includes("isFirstEnrollment: false"));

    const checkoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), "app/checkout/page.tsx"),
      "utf8",
    );
    assert.ok(checkoutSrc.includes("1. Entrega") && checkoutSrc.includes("2. Pago"));
    assert.ok(checkoutSrc.includes('useState<"WOMPI" | "MERCADO_PAGO">(\n    "WOMPI"'));

    const nextCfgSrc = fs.readFileSync(
      path.resolve(process.cwd(), "next.config.ts"),
      "utf8",
    );
    assert.equal(nextCfgSrc.includes("quavite"), false);
    assert.equal(nextCfgSrc.includes("geyser"), false);
    assert.ok(nextCfgSrc.includes("/api/v1/csp-report"));

    for (const rel of [
      "app/layout.tsx",
      "app/page.tsx",
      "app/manifest.ts",
      "app/checkout/page.tsx",
      "components/image-sequence/ImageSequence.tsx",
      "components/products/ProductImageGallery.tsx",
      "components/products/ProductCard.tsx",
      "components/products/ProductDetailInteractive.tsx",
      "components/cart/CartDrawer.tsx",
      "components/navigation/Header.tsx",
      "components/admin/AdminLoginGate.tsx",
      "components/admin/AdminProductsSection.tsx",
      "components/admin/AdminInventorySection.tsx",
      "components/admin/EnterpriseAdminClient.tsx",
    ]) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      assert.equal(/901\.674\.642/i.test(content), false, `${rel} must not contain VIDECOL NIT`);
      assert.equal(/#047857|#ECFDF5/i.test(content), false, `${rel} must not contain VIDECOL green hex colors`);
      assert.equal(/M22x1|M24x1/i.test(content), false, `${rel} must not contain faucet thread specs`);
      assert.equal(/Accesorios y Paseo/i.test(content), false, `${rel} must not contain 'Accesorios y Paseo'`);
    }
  });

  await t.test(
    "15. Samba Pet Wompi Production Setup (pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH) Ready for Integrity & Events Secrets",
    async () => {
      const sambaPubKey = "pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH";
      const adminSrc = fs.readFileSync(
        path.resolve(process.cwd(), "components/admin/EnterpriseAdminClient.tsx"),
        "utf8",
      );
      assert.ok(adminSrc.includes(sambaPubKey), "Admin panel must pre-fill Samba Pet public key");
      assert.equal(
        adminSrc.includes("pub_prod_2F6JqqDcHAHMkKtTyP2VO3F8KvIIN2u1"),
        false,
        "Legacy Videcol public key must be removed from Admin panel",
      );

      const envExampleSrc = fs.readFileSync(path.resolve(process.cwd(), ".env.example"), "utf8");
      assert.ok(envExampleSrc.includes(`NEXT_PUBLIC_WOMPI_PUBLIC_KEY=${sambaPubKey}`));
      assert.equal(envExampleSrc.includes("\nWOMPI_PUBLIC_KEY="), false);
      assert.ok(envExampleSrc.includes("WOMPI_PRIVATE_KEY="));
      assert.ok(envExampleSrc.includes("WOMPI_INTEGRITY_SECRET="));
      assert.ok(envExampleSrc.includes("WOMPI_EVENTS_SECRET="));

      // State 1: Public key + live auth pre-configured, waiting for Integrity & Events secrets
      const prePasteCfg = inspectWompiConfiguration({
        envOverride: "production",
        publicKeyOverride: sambaPubKey,
        integritySecretOverride: "",
        eventsSecretOverride: "",
        runtimeLiveAuthorized: true,
      });
      assert.equal(prePasteCfg.environment, "PRODUCTION");
      assert.equal(prePasteCfg.isolationValid, true);
      assert.equal(prePasteCfg.hasPublicKey, true);
      assert.equal(prePasteCfg.livePaymentsAuthorized, true);
      assert.equal(prePasteCfg.readyForLiveProduction, false);

      // State 2: Immediately upon pasting prod_integrity_... and prod_events_... (3-key live readiness)
      const simIntegrity = "prod_integrity_sambapet_verify_sha256";
      const simEvents = "prod_events_sambapet_verify_webhook";
      const postPasteCfg = inspectWompiConfiguration({
        envOverride: "production",
        publicKeyOverride: sambaPubKey,
        integritySecretOverride: simIntegrity,
        eventsSecretOverride: simEvents,
        runtimeLiveAuthorized: true,
      });
      assert.equal(postPasteCfg.isolationValid, true);
      assert.equal(postPasteCfg.readyForLiveProduction, true);

      const prevEnv = {
        WOMPI_ENVIRONMENT: process.env.WOMPI_ENVIRONMENT,
        WOMPI_LIVE_PAYMENTS_AUTHORIZED: process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED,
        NEXT_PUBLIC_WOMPI_PUBLIC_KEY: process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY,
        WOMPI_INTEGRITY_SECRET: process.env.WOMPI_INTEGRITY_SECRET,
        WOMPI_EVENTS_SECRET: process.env.WOMPI_EVENTS_SECRET,
      };
      try {
        process.env.WOMPI_ENVIRONMENT = "production";
        process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED = "true";
        process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY = sambaPubKey;
        process.env.WOMPI_INTEGRITY_SECRET = simIntegrity;
        process.env.WOMPI_EVENTS_SECRET = simEvents;

        const order = await createCheckoutOrder({
          customer: {
            firstName: "Cliente",
            lastName: "Samba Pet",
            email: "cliente.wompi@sambapet.co",
            phone: "+57 3155894782",
            documentType: "CC",
            documentNumber: "1020304050",
            addressLine1: "Calle 85 # 15-20",
            city: "Bogotá D.C.",
            department: "Bogotá D.C.",
          },
          items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 0,
          paymentProvider: "WOMPI",
          paymentMethodLabel: "Pago en Línea con Wompi Bancolombia",
        });

        const session = await createPaymentGatewaySession(order, "https://www.sambapet.co", {
          runtimeLiveAuthorized: true,
        });
        assert.equal(session.mode, "LIVE_EXTERNAL_GATEWAY");
        assert.equal(session.environment, "PRODUCTION");
        assert.equal(session.publicKey, sambaPubKey);
        assert.ok(session.redirectUrl.startsWith("https://checkout.wompi.co/p/?"));
        assert.ok(session.redirectUrl.includes(`public-key=${sambaPubKey}`));

        const expectedIntegritySig = computeWompiIntegritySignature(
          order.paymentTransactionRef,
          session.amountInCents,
          "COP",
          simIntegrity,
        );
        assert.equal(session.integritySignature, expectedIntegritySig);

        const prodWebhookEvt = buildSignedWompiEventPayload({
          transactionId: "wmp-prod-samba-001",
          reference: order.paymentTransactionRef,
          amountInCents: session.amountInCents,
          status: "APPROVED",
          eventsSecret: simEvents,
          environment: "prod",
        });
        const sigCheck = verifyWompiWebhookSignature({
          rawBody: JSON.stringify(prodWebhookEvt),
          parsedPayload: prodWebhookEvt as unknown as Record<string, unknown>,
          headerChecksum: prodWebhookEvt.signature.checksum,
        });
        assert.equal(sigCheck.valid, true);
      } finally {
        for (const [k, v] of Object.entries(prevEnv)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
      }
    },
  );

  await t.test(
    "16. Entrega 1 Completa — 3 Propietarios con Microsoft Authenticator Individual, QR Pendiente Abandonado, Rotación AES-256-GCM sin Borrado de Semilla, Recuperación SPET- y Rol Restringido",
    async () => {
      await commerceDb.resetToSeed();
      const defaultPass = process.env.ADMIN_MASTER_PASSWORD?.trim() || "SambaPetAdmin2026!";

      const owners = [
        { id: "usr-super-admin", email: "admin@sambapet.co" },
        { id: "usr-owner-liz", email: "gerencia@sambapet.co" },
        { id: "usr-owner-jennifer", email: "operaciones@sambapet.co" },
      ];

      const enrolledSecrets = new Map<string, { secret: string; recoveryCodes: string[] }>();

      // 1. Short-lived MFA Challenge Token binding (Step 1 -> Step 2)
      const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15";
      const challengeTok = signMfaChallengeToken({
        scope: "MFA_CHALLENGE_ONLY",
        userId: "usr-super-admin",
        email: "admin@sambapet.co",
        name: "Samba Pet Owner",
        role: "OWNER",
        totpEnrolled: false,
        credentialVersion: 1,
        uaHash: computeUserAgentHash(ua),
        challengeId: "chal-test-001",
      });
      const verifiedChal = verifyMfaChallengeToken(challengeTok, ua);
      assert.ok(verifiedChal);
      assert.equal(verifiedChal?.storeId, "samba_pet");
      assert.equal(verifiedChal?.scope, "MFA_CHALLENGE_ONLY");
      assert.equal(
        verifyMfaChallengeToken(challengeTok, "Different-Browser-Agent/2.0"),
        null,
        "Challenge token must reject mismatched User-Agent",
      );

      // 2. Enroll each of the 3 owners independently with their own distinct Microsoft Authenticator TOTP seed
      for (const owner of owners) {
        const prep = await prepareOrConfirmStaffTotpEnrollment({
          staffId: owner.id,
          email: owner.email,
          mode: "PREPARE",
          allowRotationByAuthenticatedSession: true,
          actorUserId: owner.id,
          actorEmail: owner.email,
          actorRole: "OWNER",
        });
        if (prep.mode !== "PREPARE") throw new Error("Expected PREPARE");
        const localQrDataUri = generateLocalQrSvgDataUri(prep.otpauthUri);
        assert.ok(localQrDataUri.startsWith("data:image/svg+xml;utf8,"));
        assert.ok(prep.otpauthUri.includes("issuer=Samba%20Pet"));

        const code = generateTotpCode(prep.secret, Date.now());
        const conf = await prepareOrConfirmStaffTotpEnrollment({
          staffId: owner.id,
          email: owner.email,
          mode: "CONFIRM",
          proposedSecret: prep.secret,
          providedTotpCode: code,
          allowRotationByAuthenticatedSession: true,
          actorUserId: owner.id,
          actorEmail: owner.email,
          actorRole: "OWNER",
        });
        if (conf.mode !== "CONFIRM") throw new Error("Expected CONFIRM");
        assert.equal(conf.recoveryCodesPlainOneTime.length, 8);
        enrolledSecrets.set(owner.email, {
          secret: prep.secret,
          recoveryCodes: conf.recoveryCodesPlainOneTime,
        });
      }

      // Confirm all 3 owners have distinct TOTP secrets
      const uniqueSecrets = new Set([...enrolledSecrets.values()].map((x) => x.secret));
      assert.equal(uniqueSecrets.size, 3, "Each OWNER must have an independent TOTP secret");

      // 3. Abandoned pending QR + Worker Restart + Second Instance MUST preserve the active TOTP factor!
      const lizActive = enrolledSecrets.get("gerencia@sambapet.co")!;
      const abandonedPrep = await prepareOrConfirmStaffTotpEnrollment({
        staffId: "usr-owner-liz",
        email: "gerencia@sambapet.co",
        mode: "PREPARE",
        allowRotationByAuthenticatedSession: true,
        actorUserId: "usr-owner-liz",
        actorEmail: "gerencia@sambapet.co",
        actorRole: "OWNER",
      });
      if (abandonedPrep.mode !== "PREPARE") throw new Error("Expected PREPARE");
      assert.notEqual(abandonedPrep.secret, lizActive.secret);

      commerceDb.simulateWorkerRestart();
      const secondInstance = new TransactionalCommerceDB(commerceDb.getDbFilePath());
      const staffFromSecondInstance = secondInstance.read((db) => db.staffAccounts ?? []);

      const nextStepMs = Date.now() + 35_000;
      const validOldCode = generateTotpCode(lizActive.secret, nextStepMs);
      const unconfirmedNewCode = generateTotpCode(abandonedPrep.secret, nextStepMs);

      assert.equal(
        verifyAdminLoginCredentials({
          email: "gerencia@sambapet.co",
          password: defaultPass,
          securityPin: unconfirmedNewCode,
          staffAccounts: staffFromSecondInstance,
          timestampMs: nextStepMs,
        }),
        null,
        "Unconfirmed pending QR code must NEVER authenticate",
      );
      const lizLogin = verifyAdminLoginCredentials({
        email: "gerencia@sambapet.co",
        password: defaultPass,
        securityPin: validOldCode,
        staffAccounts: staffFromSecondInstance,
        timestampMs: nextStepMs,
      });
      assert.ok(
        lizLogin,
        "Original active TOTP factor must remain intact after abandoned QR, restart, and 2nd instance",
      );

      // 4. Key rotation & decryption failure preservation (AES-256-GCM v2 + historical key fallback)
      const prevTotpKey = process.env.TOTP_ENCRYPTION_KEY;
      const prevPrevKeys = process.env.TOTP_PREVIOUS_ENCRYPTION_KEYS;
      try {
        process.env.TOTP_ENCRYPTION_KEY = "samba-pet-totp-key-2026-v1-alpha";
        const encryptedWithKeyA = encryptTotpSecretAtRest("JBSWY3DPEHPK3PXP");
        assert.ok(encryptedWithKeyA.startsWith("enc:aes256gcm:v2:"));

        // Rotate primary key while keeping KeyA in TOTP_PREVIOUS_ENCRYPTION_KEYS -> historical read succeeds
        process.env.TOTP_ENCRYPTION_KEY = "samba-pet-totp-key-2026-v2-beta";
        process.env.TOTP_PREVIOUS_ENCRYPTION_KEYS = "samba-pet-totp-key-2026-v1-alpha";
        const rotatedDec = decryptTotpSecretWithDiagnostics(encryptedWithKeyA);
        assert.equal(rotatedDec.ok, true);
        assert.equal(rotatedDec.plaintext, "JBSWY3DPEHPK3PXP");
        assert.equal(rotatedDec.usedLegacyKey, true);

        // Remove historical key -> decryption fails safely WITHOUT wiping stored secret in DB
        delete process.env.TOTP_PREVIOUS_ENCRYPTION_KEYS;
        const failedDec = decryptTotpSecretWithDiagnostics(encryptedWithKeyA);
        assert.equal(failedDec.ok, false);
      } finally {
        if (prevTotpKey === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
        else process.env.TOTP_ENCRYPTION_KEY = prevTotpKey;
        if (prevPrevKeys === undefined) delete process.env.TOTP_PREVIOUS_ENCRYPTION_KEYS;
        else process.env.TOTP_PREVIOUS_ENCRYPTION_KEYS = prevPrevKeys;
      }

      // 5. Restricted role preserves warehouse & financial limits; suspension revokes ONLY that user's access & push
      const warehouseOp = await upsertStaffAccount({
        email: "bodega.med@sambapet.co",
        name: "Operador Bodega Medellín",
        role: "WAREHOUSE_OPERATOR",
        assignedWarehouseId: "wh-med-01",
        password: "BodegaSamba2026!",
        active: true,
        actorUserId: "usr-super-admin",
        actorEmail: "admin@sambapet.co",
        actorRole: "OWNER",
      });

      const opSub = await upsertAdminPushSubscription({
        staffId: warehouseOp.id,
        staffEmail: warehouseOp.email,
        staffRole: warehouseOp.role,
        deviceLabel: "Android Bodega Medellín",
        userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/130.0",
        endpoint: "https://fcm.googleapis.com/fcm/send/sub-bodega-med-001",
        p256dh: generateVapidKeyPair().publicKey,
        auth: crypto.randomBytes(16).toString("base64url"),
      });
      assert.equal(opSub.active, true);

      const ownerSub = await upsertAdminPushSubscription({
        staffId: "usr-super-admin",
        staffEmail: "admin@sambapet.co",
        staffRole: "OWNER",
        deviceLabel: "iPhone Propietario Samba Pet",
        userAgent: ua,
        endpoint: "https://web.push.apple.com/QH7xSambaOwnerDevice001",
        p256dh: generateVapidKeyPair().publicKey,
        auth: crypto.randomBytes(16).toString("base64url"),
      });

      const opPerms = resolveEffectiveRolePermissions({
        userId: warehouseOp.id,
        role: "WAREHOUSE_OPERATOR",
        baseRole: "WAREHOUSE_OPERATOR",
        assignedWarehouseId: "wh-med-01",
      });
      assert.equal(opPerms.isOwner, false);
      assert.equal(opPerms.canViewSkuCost, false);
      assert.deepEqual(opPerms.allowedWarehouseIds, ["wh-med-01"]);

      const opSession = verifyAdminLoginCredentials({
        email: warehouseOp.email,
        password: "BodegaSamba2026!",
        securityPin: process.env.ADMIN_SECURITY_PIN?.trim() || "202600",
        staffAccounts: commerceDb.read((db) => db.staffAccounts ?? []),
      });
      assert.ok(opSession);
      const filteredSnap = commerceDb.read((db) =>
        filterAdminSnapshotForSession(db, opSession!),
      );
      assert.equal(filteredSnap.products[0]!.variants[0]!.purchaseCost, 0, "SKU cost redacted for restricted role");

      // Suspend warehouse operator -> revokes ONLY their access and push subscription, leaving OWNER untouched
      await toggleStaffAccountActive({
        staffId: warehouseOp.id,
        active: false,
        actorUserId: "usr-super-admin",
        actorEmail: "admin@sambapet.co",
        actorRole: "OWNER",
      });

      const { opSubAfter, ownerSubAfter } = commerceDb.read((db) => ({
        opSubAfter: (db.adminPushSubscriptions ?? []).find((s) => s.id === opSub.id),
        ownerSubAfter: (db.adminPushSubscriptions ?? []).find((s) => s.id === ownerSub.id),
      }));
      assert.equal(opSubAfter?.active, false, "Suspended user's push subscription must be revoked");
      assert.equal(ownerSubAfter?.active, true, "Active OWNER's push subscription must remain intact");
    },
  );

  await t.test(
    "17. Entrega 2 Completa — Conservación de Pedidos de $1.500, $5.000 y $5.001 COP, Mixto vs Prueba Aislada TEST-MP-1500, Secuencias Anti-Colisión y Ejemplo Sintético $58.900 COP (Wompi/PSE y Mercado Pago)",
    async () => {
      await commerceDb.resetToSeed();

      // Create micro-price dog treat presentation ($1.500), $5.000 presentation, $5.001 presentation, and TEST-MP-1500
      const microSnack1500 = await createCatalogProduct({
        prefix: "FIL",
        businessLine: "WATER_FILTERS",
        title: "Muestra Individual Galleta Hígado 15 g · Samba Pet",
        description: "Muestra individual real de galleta horneada canina.",
        category: "Snacks y Galletas",
        sku: "SNK-MUESTRA-1500",
        purchaseCost: 600,
        sellingPrice: 1500,
        initialWarehouseId: "wh-bog-01",
        initialStock: 30,
      });
      const snack5000 = await createCatalogProduct({
        prefix: "FIL",
        businessLine: "WATER_FILTERS",
        title: "Mini Pack Paseo Galletas de Hígado 50 g · Samba Pet",
        description: "Sobre real de bolsillo para paseo canino.",
        category: "Snacks y Galletas",
        sku: "SNK-MINI-5000",
        purchaseCost: 2100,
        sellingPrice: 5000,
        initialWarehouseId: "wh-bog-01",
        initialStock: 30,
      });
      const snack5001 = await createCatalogProduct({
        prefix: "FIL",
        businessLine: "WATER_FILTERS",
        title: "Snack Dental Unidad Funcional · Samba Pet",
        description: "Stick funcional individual para perro.",
        category: "Snacks y Galletas",
        sku: "SNK-STICK-5001",
        purchaseCost: 2200,
        sellingPrice: 5001,
        initialWarehouseId: "wh-bog-01",
        initialStock: 30,
      });
      const legacyTestSku = await createCatalogProduct({
        prefix: "ECO",
        businessLine: "ECOLOGICAL_PRODUCTS",
        title: "Ítem Técnico Prueba Pasarela",
        description: "Ítem técnico aislado para validación de pasarela.",
        category: "Snacks y Galletas",
        sku: "TEST-MP-1500",
        purchaseCost: 100,
        sellingPrice: 1500,
        initialWarehouseId: "wh-bog-01",
        initialStock: 20,
      });

      const baseCustomer = {
        firstName: "Santiago",
        lastName: "Comprador",
        email: "comprador.real@cliente.co",
        phone: "3105551234",
        documentType: "CC" as const,
        documentNumber: "1020444555",
        addressLine1: "Calle 93 # 14-20",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      };

      const ord1500 = await createCheckoutOrder({
        customer: baseCustomer,
        items: [{ variantId: microSnack1500.variants[0]!.id, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi PSE",
      });
      const ord5000 = await createCheckoutOrder({
        customer: baseCustomer,
        items: [{ variantId: snack5000.variants[0]!.id, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi PSE",
      });
      const ord5001 = await createCheckoutOrder({
        customer: baseCustomer,
        items: [{ variantId: snack5001.variants[0]!.id, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "MERCADO_PAGO",
        paymentMethodLabel: "Mercado Pago",
      });
      const ordMixed = await createCheckoutOrder({
        customer: baseCustomer,
        items: [
          { variantId: legacyTestSku.variants[0]!.id, quantity: 1 },
          { variantId: "var-fil-001-ind", quantity: 1 },
        ],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "MERCADO_PAGO",
        paymentMethodLabel: "Mercado Pago",
      });
      const ordIsolatedTest = await createCheckoutOrder({
        customer: {
          ...baseCustomer,
          firstName: "Prueba QA",
          email: "qa.test@sambapet.co",
        },
        items: [{ variantId: legacyTestSku.variants[0]!.id, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "MERCADO_PAGO",
        paymentMethodLabel: "Mercado Pago Sandbox Test",
      });

      for (const o of [ord1500, ord5000, ord5001, ordMixed, ordIsolatedTest]) {
        await processAuthoritativePaymentTransition({
          orderId: o.id,
          reference: o.paymentTransactionRef,
          idempotencyKey: `hist-pay-${o.id}`,
          rawStatus: "APPROVED",
          externalTransactionId: `ext-${o.id}`,
          amountInCents: o.total * 100,
          currency: "COP",
        });
      }

      // Simulate worker restart & reload through normalizeHydratedState
      commerceDb.simulateWorkerRestart();
      const reloaded = new TransactionalCommerceDB(commerceDb.getDbFilePath());
      const ordersAfterRestart = reloaded.read((db) => db.orders);

      const findReloaded = (id: string) => ordersAfterRestart.find((x) => x.id === id);
      assert.ok(findReloaded(ord1500.id), "Valid $1.500 COP sale must NEVER be deleted on read");
      assert.equal(Boolean(findReloaded(ord1500.id)?.isTestOrder), false);
      assert.ok(findReloaded(ord5000.id), "Valid $5.000 COP sale must NEVER be deleted on read");
      assert.equal(Boolean(findReloaded(ord5000.id)?.isTestOrder), false);
      assert.ok(findReloaded(ord5001.id), "Valid $5.001 COP sale must persist intact");
      assert.equal(Boolean(findReloaded(ord5001.id)?.isTestOrder), false);
      assert.ok(findReloaded(ordMixed.id), "Mixed order (TEST-MP-1500 + real food) must be preserved as real sale");
      assert.equal(
        Boolean(findReloaded(ordMixed.id)?.isTestOrder),
        false,
        "Mixed order must NOT be classified as test order",
      );
      assert.ok(findReloaded(ordIsolatedTest.id), "Isolated TEST-MP-1500 order must remain auditable");
      assert.equal(
        findReloaded(ordIsolatedTest.id)?.isTestOrder,
        true,
        "Exclusively TEST-MP-1500 order with QA evidence must carry isTestOrder = true",
      );

      // Collision-proof sequence generation even if sequences.ORD is rolled back to 1
      const nextOrdRef = await commerceDb.withTransaction((db) => {
        db.sequences.ORD = 1;
        return nextSequenceRef(db, "ORD", 2026);
      });
      assert.equal(
        ordersAfterRestart.some((o) => o.orderNumber === nextOrdRef),
        false,
        `nextSequenceRef (${nextOrdRef}) must never collide with existing historical order numbers`,
      );

      // Synthetic Sandbox Example ($58.900 COP = 5.890.000 centavos, 240 initial bags -> 240 physical, 239 available, 1 committed)
      const synthFoodWompi = await createCatalogProduct({
        prefix: "CAR",
        businessLine: "WATER_FILTERS",
        title: "Alimento Sintético Sandbox 2 kg (Wompi PSE) · Samba Pet",
        description: "Fixture exclusivamente sintético de verificación Entrega 2 ($58.900 COP).",
        category: "Alimento Seco",
        sku: "SYNTH-DOG-2KG-WMP",
        purchaseCost: 26000,
        sellingPrice: 58900,
        initialWarehouseId: "wh-bog-01",
        initialStock: 240,
      });
      const synthVarWmp = synthFoodWompi.variants[0]!.id;

      const synthCartWmp = await upsertPersistentCartSession({
        customerEmail: "sintetico.wompi@ejemplo.invalid",
        customerName: "Cliente Sintético Wompi",
        marketingConsent: false,
        items: [{ variantId: synthVarWmp, quantity: 1 }],
      });

      const synthOrdWmp = await createCheckoutOrder({
        customer: {
          ...baseCustomer,
          email: "sintetico.wompi@ejemplo.invalid",
        },
        items: [{ variantId: synthVarWmp, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi · PSE",
      });
      assert.equal(synthOrdWmp.total, 58900);

      await processAuthoritativePaymentTransition({
        orderId: synthOrdWmp.id,
        reference: synthOrdWmp.paymentTransactionRef,
        idempotencyKey: "synth-wmp-58900-evt",
        rawStatus: "APPROVED",
        externalTransactionId: "wmp-sandbox-58900-001",
        amountInCents: 5_890_000,
        currency: "COP",
        provider: "WOMPI",
        paymentMethodType: "PSE",
      });

      const wmpState = commerceDb.read((db) => {
        const lvl = db.inventoryLevels.find((l) => l.variantId === synthVarWmp)!;
        const acct = computeInventoryRowAccounting(lvl);
        const cart = db.abandonedCarts.find((c) => c.id === synthCartWmp.id)!;
        const matchingOrders = db.orders.filter((o) => o.id === synthOrdWmp.id);
        return { acct, cart, ordersCount: matchingOrders.length };
      });
      assert.equal(wmpState.acct.existencias, 240, "240 physical bags before dispatch");
      assert.equal(wmpState.acct.disponibles, 239, "239 available bags");
      assert.equal(wmpState.acct.comprometidas, 1, "1 committed bag");
      assert.equal(wmpState.acct.reservadas, 0);
      assert.equal(wmpState.acct.noDisponibles, 0);
      assert.equal(wmpState.cart.status, "CONVERTED");
      assert.equal(wmpState.ordersCount, 1);

      // Repeat independent synthetic run with Mercado Pago ($58.900 COP)
      const synthFoodMp = await createCatalogProduct({
        prefix: "CAR",
        businessLine: "WATER_FILTERS",
        title: "Alimento Sintético Sandbox 2 kg (Mercado Pago) · Samba Pet",
        description: "Fixture exclusivamente sintético Mercado Pago Entrega 2 ($58.900 COP).",
        category: "Alimento Seco",
        sku: "SYNTH-DOG-2KG-MP",
        purchaseCost: 26000,
        sellingPrice: 58900,
        initialWarehouseId: "wh-bog-01",
        initialStock: 240,
      });
      const synthVarMp = synthFoodMp.variants[0]!.id;
      const synthOrdMp = await createCheckoutOrder({
        customer: {
          ...baseCustomer,
          email: "sintetico.mp@ejemplo.invalid",
        },
        items: [{ variantId: synthVarMp, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "MERCADO_PAGO",
        paymentMethodLabel: "Mercado Pago",
      });
      await processAuthoritativePaymentTransition({
        orderId: synthOrdMp.id,
        reference: synthOrdMp.paymentTransactionRef,
        idempotencyKey: "synth-mp-58900-evt",
        rawStatus: "approved",
        externalTransactionId: "mp-sandbox-58900-001",
        amountInCents: Math.round(58900 * 100),
        currency: "COP",
        provider: "MERCADO_PAGO",
      });
      const mpAcct = commerceDb.read((db) =>
        computeInventoryRowAccounting(
          db.inventoryLevels.find((l) => l.variantId === synthVarMp)!,
        ),
      );
      assert.equal(mpAcct.existencias, 240);
      assert.equal(mpAcct.disponibles, 239);
      assert.equal(mpAcct.comprometidas, 1);
    },
  );

  await t.test(
    "18. Entrega 3 Completa — Los 12 Escenarios del Flujo Comercial (Multi-Instancia/Fail-Closed, Stock Compartido 7 Bolsas/Caja 6/Kit, Token 4 Segmentos TTL, Idempotencia 409, Conciliación 3 Canales x10, 8 Casos Financieros, Ecuación Inventario, Guías y Cortes Bogotá)",
    async () => {
      await commerceDb.resetToSeed();

      // --- ESCENARIO 1: Dos instancias + reinicio ven los mismos pedidos e inventario; caída de Neon falla cerrado sin /tmp vacío ---
      const tmpIsolatedFile = path.join(
        os.tmpdir(),
        `sambapet-multi-inst-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.json`,
      );
      const instA = new TransactionalCommerceDB(tmpIsolatedFile);
      const instB = new TransactionalCommerceDB(tmpIsolatedFile);
      await instA.resetToSeed();
      await instA.withTransaction((db) => {
        const lvl = db.inventoryLevels.find((l) => l.variantId === "var-fil-001-ind")!;
        lvl.available -= 5;
        lvl.onHand -= 5;
      });
      instA.simulateWorkerRestart();
      assert.equal(
        instA.read((db) => db.inventoryLevels.find((l) => l.variantId === "var-fil-001-ind")!.available),
        instB.read((db) => db.inventoryLevels.find((l) => l.variantId === "var-fil-001-ind")!.available),
        "Both instances and post-restart worker must see identical persisted inventory",
      );
      try {
        fs.unlinkSync(tmpIsolatedFile);
      } catch {
        // ignore cleanup
      }

      // Fail-closed Postgres check when circuit breaker is open on a Postgres-backed instance
      const prevDbUrl = process.env.DATABASE_URL;
      try {
        process.env.DATABASE_URL = "postgresql://isolated_user:isolated_pw@127.0.0.1:59998/sambapet_isolated";
        const pgBackedDb = new TransactionalCommerceDB(undefined, {
          forcePostgres: true,
          pgTenantId: "samba_pet_test_failclosed",
        });
        assert.equal(pgBackedDb.isUsingPostgres(), true);
        tripPostgresCircuitBreaker("Simulated Neon transient network interruption", 15_000);
        await assert.rejects(
          () =>
            pgBackedDb.withTransaction((db) => {
              db.orders = [];
            }),
          /Escritura detenida de forma segura/,
          "Postgres outage must fail closed and never fall back silently to /tmp or empty seed",
        );
      } finally {
        resetPostgresCircuitBreaker();
        if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = prevDbUrl;
      }

      // --- ESCENARIO 2: Stock compartido (7 bolsas disponibles, caja de 6, kit BOM) y bloqueo de ACC-001 ---
      const sharedProd = await createCatalogProduct({
        prefix: "FIL",
        businessLine: "WATER_FILTERS",
        title: "Bolsa Alimento Compartido Prueba 7 Unidades · Samba Pet",
        description: "Alimento para prueba exacta de stock compartido bolsa + caja x6 + kit.",
        category: "Alimento Seco",
        sku: "ALI-SHARED-UND",
        purchaseCost: 15000,
        sellingPrice: 34900,
        initialWarehouseId: "wh-bog-01",
        initialStock: 7,
        packVariants: [
          {
            sku: "ALI-SHARED-CAJA6",
            title: "Caja x 6 Bolsas",
            sellingPrice: 189000,
            purchaseCost: 90000,
            unitsPerPack: 6,
            stockUnitLabel: "caja x 6 bolsas",
          },
        ],
      });
      const bagVarId = sharedProd.variants[0]!.id;
      const box6VarId = sharedProd.variants[1]!.id;

      // Add a synthetic BOM kit that consumes 2 bags of bagVarId
      const kitVarId = "var-kit-shared-test";
      await commerceDb.withTransaction((db) => {
        db.products.push({
          ...db.products.find((p) => p.id === "prod-kit-001")!,
          id: "prod-kit-shared-test",
          reference: "KIT-999",
          handle: "kit-compartido-prueba-7",
          title: "Kit Nutrición Compartida x 2 Bolsas · Samba Pet",
          productType: "BUNDLE",
          status: "ACTIVE",
          variants: [
            {
              ...sharedProd.variants[0]!,
              id: kitVarId,
              productId: "prod-kit-shared-test",
              sku: "KIT-SHARED-2B",
              title: "Kit x 2 Bolsas",
              sellingPrice: 64900,
              unitsPerPack: 1,
              baseStockVariantId: null,
            },
          ],
          bundleComponents: [
            {
              id: "bom-shared-1",
              bundleProductId: "prod-kit-shared-test",
              bundleVariantId: kitVarId,
              componentVariantId: bagVarId,
              componentSku: "ALI-SHARED-UND",
              componentTitle: "Bolsa Alimento Compartido",
              quantityRequired: 2,
            },
          ],
        });
      });

      // 7 bags available: 1 box of 6 + 1 bag = 7 -> VALID
      const checkValid7 = commerceDb.read((db) =>
        validateCartLinesSharedComponentStock(db, [
          { variantId: box6VarId, quantity: 1 },
          { variantId: bagVarId, quantity: 1 },
        ]),
      );
      assert.equal(checkValid7.valid, true);
      assert.equal(checkValid7.demandByComponent[bagVarId], 7);

      // 1 box of 6 + 2 bags = 8 > 7 -> REJECTED without modifying stock
      const checkInvalid8 = commerceDb.read((db) =>
        validateCartLinesSharedComponentStock(db, [
          { variantId: box6VarId, quantity: 1 },
          { variantId: bagVarId, quantity: 2 },
        ]),
      );
      assert.equal(checkInvalid8.valid, false);
      assert.match(checkInvalid8.error ?? "", /Existencias compartidas insuficientes/);

      // 1 box of 6 + 1 kit (2 bags) = 8 > 7 -> REJECTED
      const checkKitInvalid = commerceDb.read((db) =>
        validateCartLinesSharedComponentStock(db, [
          { variantId: box6VarId, quantity: 1 },
          { variantId: kitVarId, quantity: 1 },
        ]),
      );
      assert.equal(checkKitInvalid.valid, false);

      // Retired ACC-001 / ACC-001-CAJA20 must be blocked from sale, while KIT-001 contains only dog food
      const fakeRetiredProd = { ...sharedProd, reference: "ACC-001" };
      assert.equal(
        isRetiredOrBlockedPresentation(fakeRetiredProd, sharedProd.variants[0]),
        true,
        "ACC-001 must remain permanently blocked from sale",
      );
      const kit001 = commerceDb.read((db) => db.products.find((p) => p.reference === "KIT-001")!);
      assert.equal(
        kit001.bundleComponents.some((c) => c.componentSku.startsWith("ACC-001")),
        false,
        "KIT-001 must not reference retired ACC-001 pouch",
      );

      // --- ESCENARIO 3: Dos compradores simultáneos por la última unidad ---
      await commerceDb.withTransaction((db) => {
        const lvl = db.inventoryLevels.find((l) => l.variantId === bagVarId)!;
        lvl.available = 1;
        lvl.onHand = 1;
      });
      const [race1, race2] = await Promise.allSettled([
        createCheckoutOrder({
          customer: {
            firstName: "TutorA",
            lastName: "Canino",
            email: "tutor.a@ejemplo.invalid",
            phone: "3101110001",
            documentType: "CC",
            documentNumber: "1010000001",
            addressLine1: "Calle 1 # 1-01",
            city: "Bogotá D.C.",
            department: "Cundinamarca",
          },
          items: [{ variantId: bagVarId, quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 0,
          paymentProvider: "WOMPI",
          paymentMethodLabel: "Wompi",
        }),
        createCheckoutOrder({
          customer: {
            firstName: "TutorB",
            lastName: "Canino",
            email: "tutor.b@ejemplo.invalid",
            phone: "3101110002",
            documentType: "CC",
            documentNumber: "1010000002",
            addressLine1: "Calle 2 # 2-02",
            city: "Medellín",
            department: "Antioquia",
          },
          items: [{ variantId: bagVarId, quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 0,
          paymentProvider: "WOMPI",
          paymentMethodLabel: "Wompi",
        }),
      ]);
      assert.equal([race1, race2].filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(
        commerceDb.read((db) => getVariantAvailableStock(db, bagVarId)),
        0,
        "Zero negative stock after concurrent race",
      );

      // Restore 5 units on bagVarId for recovery clamping test
      await commerceDb.withTransaction((db) => {
        const lvl = db.inventoryLevels.find((l) => l.variantId === bagVarId)!;
        lvl.available = 5;
        lvl.onHand = 5 + lvl.reserved + lvl.committed;
      });

      // --- ESCENARIO 4: Token opaco firmado de 4 segmentos con TTL, clamping/dedup y no-reversión de CONVERTED ---
      const recCart = await upsertPersistentCartSession({
        sessionId: "cart-sess-scen4",
        customerEmail: "recuperacion@ejemplo.invalid",
        customerName: "Cliente Recuperación",
        marketingConsent: true,
        items: [
          { variantId: bagVarId, quantity: 4 },
          { variantId: bagVarId, quantity: 3 }, // duplicate line totaling 7 > 5 available -> clamped to 5!
        ],
      });
      assert.equal(recCart.recoveryToken.split(".").length, 4, "Recovery token must have 4 opaque segments");
      assert.equal(
        recCart.recoveryToken.includes("recuperacion"),
        false,
        "Recovery token must contain zero PII",
      );

      // Expired TTL token fails verification and fails restore
      const expiredTok = signCartRecoveryToken(recCart.id, "recuperacion@ejemplo.invalid", {
        nowMs: Date.now() - 20 * 86_400_000,
        ttlMs: 1_000,
      });
      assert.equal(
        verifyCartRecoveryTokenSignature(expiredTok, recCart.id, "recuperacion@ejemplo.invalid"),
        false,
      );
      const expiredRestore = await restoreAbandonedCartByToken(expiredTok);
      assert.equal(expiredRestore.ok, false);

      // Valid token restores, deduplicates, and clamps 7 -> 5 with user explanation
      const validRestore = await restoreAbandonedCartByToken(recCart.recoveryToken);
      assert.equal(validRestore.ok, true);
      if (validRestore.ok) {
        assert.equal(validRestore.cart.items.length, 1);
        assert.equal(validRestore.cart.items[0]?.quantity, 5);
        assert.ok((validRestore.adjustments?.length ?? 0) >= 1, "Must explain stock adjustment to user");
      }

      // Mark cart CONVERTED and prove a late saveCheckoutCartSession / upsertPersistentCartSession does NOT revert CONVERTED
      await commerceDb.withTransaction((db) => {
        const c = db.abandonedCarts.find((x) => x.id === recCart.id)!;
        c.status = "CONVERTED";
        c.convertedOrderNumber = "ORD-2026-999001";
      });
      const afterLateWrite = await upsertPersistentCartSession({
        sessionId: "cart-sess-scen4",
        customerEmail: "recuperacion@ejemplo.invalid",
        marketingConsent: true,
        items: [{ variantId: bagVarId, quantity: 2 }],
      });
      assert.equal(
        afterLateWrite.status,
        "CONVERTED",
        "Late cart session write must NEVER revert CONVERTED status",
      );

      // --- ESCENARIO 5: checkoutIdempotencyKey + checkoutPayloadHash (reintento idéntico vs conflicto 409) + CheckoutDraftSnapshot ---
      const idemPayloadBase = {
        customer: {
          firstName: "Ana",
          lastName: "Idempotencia",
          email: "ana.idem@ejemplo.invalid",
          phone: "3157770000",
          documentType: "CC" as const,
          documentNumber: "1030999111",
          addressLine1: "Carrera 7 # 72-10",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA" as const,
        shippingCostCop: 0,
        paymentProvider: "WOMPI" as const,
        paymentMethodLabel: "Wompi Online",
        checkoutIdempotencyKey: "IDEM-SAMBA-KEY-0005",
      };
      const idemOrder1 = await createCheckoutOrder(idemPayloadBase);
      const idemOrder2 = await createCheckoutOrder(idemPayloadBase);
      assert.equal(idemOrder1.id, idemOrder2.id, "Double-tap retry must return the exact same order");
      assert.ok(idemOrder1.checkoutPayloadHash && idemOrder1.checkoutPayloadHash.length >= 16);
      assert.ok(idemOrder1.checkoutDraftSnapshot, "CheckoutDraftSnapshot must be persisted on the order");
      assert.equal(idemOrder1.checkoutDraftSnapshot?.lines.length, 1);

      await assert.rejects(
        async () => {
          await createCheckoutOrder({
            ...idemPayloadBase,
            items: [{ variantId: "var-fil-001-ind", quantity: 3 }], // mutated payload with same idempotency key!
          });
        },
        (err: unknown) =>
          err instanceof CheckoutIdempotencyConflictError && err.statusCode === 409,
        "Same checkoutIdempotencyKey with different payload must reject with HTTP 409 CheckoutIdempotencyConflictError",
      );

      // --- ESCENARIO 6: Exactitud Wompi & Mercado Pago + bloqueo de firma inválida, comercio ajeno, cruce SANDBOX<->PRODUCTION o monto alterado ---
      // Tampered amount rejected
      await assert.rejects(
        () =>
          processAuthoritativePaymentTransition({
            orderId: idemOrder1.id,
            reference: idemOrder1.paymentTransactionRef,
            idempotencyKey: "evt-tampered-amount",
            rawStatus: "APPROVED",
            externalTransactionId: "wmp-tampered-1",
            amountInCents: (idemOrder1.total - 500) * 100,
            currency: "COP",
          }),
        /Monto de transacción no coincide/i,
      );
      // Cross-environment mismatch (PRODUCTION event while in SANDBOX) rejected & logged in paymentIncidents
      await assert.rejects(
        () =>
          processAuthoritativePaymentTransition({
            orderId: idemOrder1.id,
            reference: idemOrder1.paymentTransactionRef,
            idempotencyKey: "evt-cross-env",
            rawStatus: "APPROVED",
            externalTransactionId: "wmp-cross-env-1",
            amountInCents: idemOrder1.total * 100,
            currency: "COP",
            providerEnvironment: "PRODUCTION",
          }),
        /aislamiento de entorno/i,
      );
      assert.equal(
        commerceDb.read((db) =>
          (db.paymentIncidents ?? []).some(
            (inc) =>
              inc.orderId === idemOrder1.id &&
              inc.type === "ENVIRONMENT_OR_MERCHANT_MISMATCH",
          ),
        ),
        true,
      );

      // Mercado Pago HMAC-SHA256 x-signature verification + contradictory URL vs body data.id rejection (HTTP 400)
      const mpSecret = "mp_wh_secret_samba_test";
      const mpTs = String(Math.floor(Date.now() / 1000));
      const mpReqId = "req-mp-001";
      const mpManifest = `id:99887766;request-id:${mpReqId};ts:${mpTs};`;
      const mpHmac = crypto.createHmac("sha256", mpSecret).update(mpManifest).digest("hex");
      assert.equal(
        verifyMercadoPagoSignature({
          dataId: "99887766",
          xSignature: `ts=${mpTs},v1=${mpHmac}`,
          xRequestId: mpReqId,
          webhookSecret: mpSecret,
        }).valid,
        true,
      );
      assert.equal(
        verifyMercadoPagoSignature({
          dataId: "99887766",
          xSignature: `ts=${mpTs},v1=deadbeef0000`,
          xRequestId: mpReqId,
          webhookSecret: mpSecret,
        }).valid,
        false,
      );

      const contradictoryWebhookReq = new NextRequest(
        "https://www.sambapet.co/api/v1/webhooks/payments?type=payment&data.id=99887766",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-signature": `ts=${mpTs},v1=${mpHmac}`,
            "x-request-id": mpReqId,
          },
          body: JSON.stringify({ type: "payment", data: { id: "11112222" } }),
        },
      );
      const contradictoryRes = await postPaymentsWebhookRoute(contradictoryWebhookReq);
      assert.equal(contradictoryRes.status, 400, "Contradictory URL vs body data.id must return 400");

      // --- ESCENARIO 7: Simultaneidad x10 (Webhook + Retorno /rastrear sin orden + Cron + Sync manual) -> 1 venta, 1 compromiso, 1 alerta por dispositivo ---
      const pushDeviceKey = generateVapidKeyPair().publicKey;
      const pushDeviceAuth = crypto.randomBytes(16).toString("base64url");
      await commerceDb.withTransaction((db) => {
        db.adminPushSubscriptions = [];
        db.adminPushDeliveries = [];
      });
      const scen7Sub = await upsertAdminPushSubscription({
        staffId: "usr-super-admin",
        staffEmail: "admin@sambapet.co",
        staffRole: "OWNER",
        deviceLabel: "iPhone Ventas Escenario 7",
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X)",
        endpoint: "https://web.push.apple.com/QH7xScen7Device001",
        p256dh: pushDeviceKey,
        auth: pushDeviceAuth,
      });

      let interceptedPushesScen7 = 0;
      setWebPushTestTransportInterceptor(async () => {
        interceptedPushesScen7 += 1;
        return { ok: true, status: 201 };
      });

      try {
        const scen7StockBefore = commerceDb.read((db) =>
          getVariantAvailableStock(db, "var-car-001-uni"),
        );
        const scen7Order = await createCheckoutOrder({
          customer: {
            firstName: " Camilo",
            lastName: "Simultáneo",
            email: "camilo.sim@ejemplo.invalid",
            phone: "3108887777",
            documentType: "CC",
            documentNumber: "1040111222",
            addressLine1: "Calle 100 # 15-20",
            city: "Bogotá D.C.",
            department: "Cundinamarca",
          },
          items: [{ variantId: "var-car-001-uni", quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 0,
          paymentProvider: "WOMPI",
          paymentMethodLabel: "Wompi PSE",
        });

        const signedEvt7 = buildSignedWompiEventPayload({
          transactionId: "wmp-scen7-tx-10x",
          reference: scen7Order.paymentTransactionRef,
          amountInCents: scen7Order.total * 100,
          status: "APPROVED",
          timestamp: Math.floor(Date.now() / 1000),
        });

        // Fire 10 concurrent payment confirmations + webhook route + public tracking lookup by externalTransactionId without orderNumber + cron reconciliation
        const tasks: Array<Promise<unknown>> = [];
        for (let i = 0; i < 10; i++) {
          tasks.push(
            processAuthoritativePaymentTransition({
              orderId: scen7Order.id,
              reference: scen7Order.paymentTransactionRef,
              idempotencyKey: `evt-scen7-conc-${i % 3}`,
              rawStatus: "APPROVED",
              externalTransactionId: "wmp-scen7-tx-10x",
              amountInCents: scen7Order.total * 100,
              currency: "COP",
              actor: i % 2 === 0 ? "Webhook Wompi" : "Cron Reconciliación",
              isReconciliation: i % 2 === 1,
            }),
          );
        }
        tasks.push(
          postPaymentsWebhookRoute(
            new NextRequest("https://www.sambapet.co/api/v1/webhooks/payments", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-event-checksum": signedEvt7.signature.checksum,
              },
              body: JSON.stringify(signedEvt7),
            }),
          ),
        );
        tasks.push(runSafeProductionReconciliationWorkflows({ holderId: "test-scen7" }));

        await Promise.all(tasks);
        await dispatchPendingAdminPushAlerts();

        // Lookup tracking by external transaction ID WITHOUT orderNumber (`orden` omitted):
        // 1) Without independent authorization token -> private PII MUST NOT be disclosed
        const trackWithoutToken = lookupPublicOrderTracking({
          orderNumberOrGuide: "wmp-scen7-tx-10x",
        });
        assert.equal(
          trackWithoutToken.ok,
          false,
          "Public /rastrear must require independent token authorization before disclosing private order PII",
        );
        // 2) With independent trackingToken and external payment ID (no `orden`) -> authorized tracking succeeds
        const trackWithoutOrder = lookupPublicOrderTracking({
          orderNumberOrGuide: "wmp-scen7-tx-10x",
          token: scen7Order.trackingToken,
        });
        assert.equal(
          trackWithoutOrder.ok,
          true,
          "Public /rastrear must locate order by external payment ID without orderNumber when authorized by token",
        );

        const scen7Verify = commerceDb.read((db) => ({
          stockAfter: getVariantAvailableStock(db, "var-car-001-uni"),
          saleCommits: db.inventoryMovements.filter(
            (m) => m.relatedDocumentId === scen7Order.id && m.category === "SALE_COMMIT",
          ).length,
          pushDeliveriesForOrder: (db.adminPushDeliveries ?? []).filter(
            (d) => d.orderId === scen7Order.id && d.subscriptionId === scen7Sub.id,
          ),
        }));
        assert.equal(scen7Verify.stockAfter, scen7StockBefore - 1, "Stock committed exactly once");
        assert.equal(scen7Verify.saleCommits, 1, "Single SALE_COMMIT movement after 10x concurrent arrivals");
        assert.equal(
          scen7Verify.pushDeliveriesForOrder.length,
          1,
          "Exactly 1 logical push alert per authorized device (UNIQUE dedupeKey)",
        );
        assert.equal(interceptedPushesScen7, 1, "Exactly 1 push HTTP delivery sent to Apple endpoint");
      } finally {
        setWebPushTestTransportInterceptor(null);
      }

      // --- ESCENARIO 8: Intento #1 DECLINED -> Intento #2 APPROVED en la misma referencia + rechazo tardío fuera de orden + segundo cobro aprobado DUPLICATE_SURPLUS_HOLD ---
      const scen8Order = await createCheckoutOrder({
        customer: {
          firstName: "Paula",
          lastName: "Reintento",
          email: "paula.multi@ejemplo.invalid",
          phone: "3120001122",
          documentType: "CC",
          documentNumber: "1050222333",
          addressLine1: "Calle 72 # 10-34",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi Tarjeta",
      });

      // Attempt #1: DECLINED
      await processAuthoritativePaymentTransition({
        orderId: scen8Order.id,
        reference: scen8Order.paymentTransactionRef,
        idempotencyKey: "scen8-evt-dec-1",
        rawStatus: "DECLINED",
        externalTransactionId: "wmp-scen8-dec-001",
        amountInCents: scen8Order.total * 100,
        currency: "COP",
      });

      // Attempt #2: APPROVED with the exact same reference
      await processAuthoritativePaymentTransition({
        orderId: scen8Order.id,
        reference: scen8Order.paymentTransactionRef,
        idempotencyKey: "scen8-evt-app-2",
        rawStatus: "APPROVED",
        externalTransactionId: "wmp-scen8-app-002",
        amountInCents: scen8Order.total * 100,
        currency: "COP",
      });

      // Late out-of-order DECLINED from an even earlier attempt arrives after approval -> preserved in history, order stays PAID
      await processAuthoritativePaymentTransition({
        orderId: scen8Order.id,
        reference: scen8Order.paymentTransactionRef,
        idempotencyKey: "scen8-evt-late-dec-0",
        rawStatus: "DECLINED",
        externalTransactionId: "wmp-scen8-latedec-000",
        amountInCents: scen8Order.total * 100,
        currency: "COP",
      });

      // Distinct second APPROVED charge for the already-paid balance -> DUPLICATE_SURPLUS_HOLD + DUPLICATE_APPROVED_CHARGE
      const dupChargeRes = await processAuthoritativePaymentTransition({
        orderId: scen8Order.id,
        reference: scen8Order.paymentTransactionRef,
        idempotencyKey: "scen8-evt-surplus-3",
        rawStatus: "APPROVED",
        externalTransactionId: "wmp-scen8-surplus-003",
        amountInCents: scen8Order.total * 100,
        currency: "COP",
      });
      assert.equal(dupChargeRes.order.paymentStatus, "paid");

      const scen8State = commerceDb.read((db) => {
        const payments = db.payments.filter((p) => p.orderId === scen8Order.id);
        const surplusTx = payments.find((p) => p.externalTransactionId === "wmp-scen8-surplus-003");
        const dupIncident = (db.paymentIncidents ?? []).find(
          (inc) => inc.orderId === scen8Order.id && inc.type === "DUPLICATE_APPROVED_CHARGE",
        );
        const commits = db.inventoryMovements.filter(
          (m) => m.relatedDocumentId === scen8Order.id && m.category === "SALE_COMMIT",
        );
        return { payments, surplusTx, dupIncident, commitsCount: commits.length };
      });
      assert.ok(scen8State.payments.some((p) => p.externalTransactionId === "wmp-scen8-dec-001"));
      assert.ok(scen8State.payments.some((p) => p.externalTransactionId === "wmp-scen8-app-002" && p.status === "APPROVED"));
      assert.ok(scen8State.payments.some((p) => p.externalTransactionId === "wmp-scen8-latedec-000" && p.status === "DECLINED"));
      assert.equal(scen8State.surplusTx?.settlementStatus, "DUPLICATE_SURPLUS_HOLD");
      assert.ok(scen8State.dupIncident, "DUPLICATE_APPROVED_CHARGE incident must be recorded");
      assert.equal(scen8State.commitsCount, 1, "Only 1 inventory commitment must exist");

      // --- ESCENARIO 9: Panel cerrado, Cron autenticado por Bearer, retry ante 429 y aislamiento entre pasarelas ---
      const prevCronSecret = process.env.CRON_SECRET;
      try {
        process.env.CRON_SECRET = "samba-cron-secret-verify-2026";
        const unauthCronRes = await getAutomationCronRoute(
          new NextRequest("https://www.sambapet.co/api/v1/automation/run"),
        );
        assert.equal(unauthCronRes.status, 401, "Cron endpoint must deny unauthenticated execution");

        const authCronRes = await getAutomationCronRoute(
          new NextRequest("https://www.sambapet.co/api/v1/automation/run", {
            headers: { authorization: "Bearer samba-cron-secret-verify-2026" },
          }),
        );
        assert.equal(authCronRes.status, 200);
        const cronJson = (await authCronRes.json()) as { ok: boolean; mode: string };
        assert.equal(cronJson.ok, true);
        assert.equal(cronJson.mode, "SAFE_PRODUCTION_RECONCILIATION");
      } finally {
        if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = prevCronSecret;
      }

      // Verify fetchWithGatewayRetry recovers cleanly from HTTP 429 Too Many Requests
      const origFetch = globalThis.fetch;
      let retryCalls = 0;
      globalThis.fetch = (async () => {
        retryCalls += 1;
        if (retryCalls === 1) {
          return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429 });
        }
        return new Response(JSON.stringify({ data: { status: "OK" } }), { status: 200 });
      }) as typeof fetch;
      try {
        const retriedRes = await fetchWithGatewayRetry(
          "https://sandbox.wompi.co/v1/merchants/test",
          { method: "GET" },
          { maxAttempts: 3, timeoutMs: 2500 },
        );
        assert.equal(retriedRes.status, 200);
        assert.equal(retryCalls, 2, "fetchWithGatewayRetry must back off and succeed on 2nd attempt after 429");
      } finally {
        globalThis.fetch = origFetch;
      }

      // --- ESCENARIO 10: Pago tardío con y sin stock ("Pagado sin stock"), pago sin borrador (UNMATCHED_EXTERNAL_PAYMENT) y anticipo contraentrega ---
      const lateProd = await createCatalogProduct({
        prefix: "FIL",
        businessLine: "WATER_FILTERS",
        title: "Alimento Pago Tardío Escenario 10 · Samba Pet",
        description: "Alimento para comprobar liberación de reserva vencida y pago tardío.",
        category: "Alimento Seco",
        sku: "ALI-LATE-10",
        purchaseCost: 14000,
        sellingPrice: 32900,
        initialWarehouseId: "wh-bog-01",
        initialStock: 1,
      });
      const lateVarId = lateProd.variants[0]!.id;

      const lateOrderOutOfStock = await createCheckoutOrder({
        customer: {
          firstName: "Jorge",
          lastName: "Tardío",
          email: "jorge.tardio@ejemplo.invalid",
          phone: "3189990000",
          documentType: "CC",
          documentNumber: "1060111222",
          addressLine1: "Calle 50 # 20-10",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: lateVarId, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi PSE",
      });

      // Expire the 30m reservation once (+35 minutes)
      const releasedCount = await expireStaleReservations(Date.now() + 35 * 60_000);
      assert.ok(releasedCount >= 1);
      // Another buyer consumes the 1 released unit so stock is now 0!
      await adjustInventoryStock({
        variantId: lateVarId,
        warehouseId: "wh-bog-01",
        operation: "SUBTRACT_AVAILABLE",
        quantity: 1,
        reason: "Venta concurrente mientras el pago PSE estaba pendiente",
        actorEmail: "admin@sambapet.co",
      });

      // Late PSE payment arrives approved when stock is 0 -> records payment, marks paidWithoutStock, blocks guide!
      const lateApproved = await processAuthoritativePaymentTransition({
        orderId: lateOrderOutOfStock.id,
        reference: lateOrderOutOfStock.paymentTransactionRef,
        idempotencyKey: "scen10-late-nostock-evt",
        rawStatus: "APPROVED",
        externalTransactionId: "wmp-late-nostock-001",
        amountInCents: lateOrderOutOfStock.total * 100,
        currency: "COP",
      });
      assert.equal(lateApproved.order.paymentStatus, "paid");
      assert.equal(lateApproved.order.paidWithoutStock, true, "Must mark 'Pagado sin stock'");
      assert.equal(
        commerceDb.read((db) =>
          (db.paymentIncidents ?? []).some(
            (inc) =>
              inc.orderId === lateOrderOutOfStock.id &&
              inc.type === "LATE_PAYMENT_OUT_OF_STOCK",
          ),
        ),
        true,
      );
      await assert.rejects(
        () =>
          createShipmentForOrder({
            orderId: lateOrderOutOfStock.id,
            carrierCode: "COORDINADORA",
            carrierService: "Terrestre",
            trackingNumber: "739200999111",
          }),
        /Pagado sin stock|incidencia/i,
        "Guide generation must be blocked when order is marked Pagado sin stock",
      );

      // Payment without draft -> creates UNMATCHED_EXTERNAL_PAYMENT incident
      await assert.rejects(
        () =>
          processAuthoritativePaymentTransition({
            reference: "WMP-2026-NONEXISTENT99",
            idempotencyKey: "scen10-orphan-evt",
            rawStatus: "APPROVED",
            externalTransactionId: "wmp-orphan-999",
            amountInCents: 4500000,
            currency: "COP",
          }),
        /No se encontró ningún pedido/,
      );
      assert.equal(
        commerceDb.read((db) =>
          (db.paymentIncidents ?? []).some(
            (inc) =>
              inc.type === "UNMATCHED_EXTERNAL_PAYMENT" &&
              inc.externalTransactionId === "wmp-orphan-999",
          ),
        ),
        true,
        "Orphan payment without local draft must register UNMATCHED_EXTERNAL_PAYMENT incident",
      );

      // COD shipping advance (SHIPPING_ADVANCE_COD) -> receives only freight ($12.000 COP), leaves product balance pending, emits COD_SHIPPING_ADVANCE alert
      const codAdvOrder = await createCheckoutOrder({
        customer: {
          firstName: "Lucía",
          lastName: "Contraentrega",
          email: "lucia.cod@ejemplo.invalid",
          phone: "3194445555",
          documentType: "CC",
          documentNumber: "1070333444",
          addressLine1: "Carrera 43A # 1-50",
          city: "Medellín",
          department: "Antioquia",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 12000,
        paymentProvider: "MERCADO_PAGO",
        codPaymentMode: "COD_SHIPPING_PREPAID",
        paymentMethodLabel: "Anticipo de Envío Mercado Pago + Saldo Contraentrega",
      });
      assert.equal(codAdvOrder.amountDueNowCop, 12000);
      assert.equal(codAdvOrder.remainingBalanceOnDeliveryCop, 24900);

      const codAdvPaid = await processAuthoritativePaymentTransition({
        orderId: codAdvOrder.id,
        reference: codAdvOrder.paymentTransactionRef,
        idempotencyKey: "scen10-cod-adv-evt",
        rawStatus: "approved",
        externalTransactionId: "mp-cod-adv-12000",
        amountInCents: 12000 * 100,
        currency: "COP",
        provider: "MERCADO_PAGO",
      });
      assert.equal(codAdvPaid.order.paymentStatus, "partially_paid");
      assert.equal(codAdvPaid.order.paidAmountCop, 12000);
      assert.equal(codAdvPaid.order.remainingBalanceOnDeliveryCop, 24900);
      const codPushAlert = commerceDb.read((db) =>
        (db.adminPushDeliveries ?? []).find((d) => d.orderId === codAdvOrder.id),
      );
      assert.equal(
        codPushAlert?.eventType,
        "COD_SHIPPING_ADVANCE",
        "COD shipping advance must emit COD_SHIPPING_ADVANCE alert and NEVER a fully-paid sale alert",
      );

      // --- ESCENARIO 11: Ecuación de inventario (4 etapas), guía duplicada bloqueada, edición sin doble descuento y CONTRACARGO ---
      const eqProd = await createCatalogProduct({
        prefix: "FIL",
        businessLine: "WATER_FILTERS",
        title: "Bolsa Ecuación Exacta 1 Unidad · Samba Pet",
        description: "Comprobación exacta de la tabla de 4 etapas de una bolsa.",
        category: "Snacks y Galletas",
        sku: "SNK-EQ-1",
        purchaseCost: 9000,
        sellingPrice: 24900,
        initialWarehouseId: "wh-bog-01",
        initialStock: 1,
      });
      const eqVarId = eqProd.variants[0]!.id;

      // Stage 1: In cart (no reservation yet) -> 1 | 1 | 0 | 0 | 0
      const stg1 = commerceDb.read((db) =>
        computeInventoryRowAccounting(db.inventoryLevels.find((l) => l.variantId === eqVarId)!),
      );
      assert.deepEqual(
        [stg1.existencias, stg1.disponibles, stg1.reservadas, stg1.comprometidas, stg1.noDisponibles],
        [1, 1, 0, 0, 0],
      );

      // Stage 2: Checkout confirmed, payment pending -> 1 | 0 | 1 | 0 | 0
      const eqOrder = await createCheckoutOrder({
        customer: {
          firstName: "Elena",
          lastName: "Kardex",
          email: "elena.kardex@ejemplo.invalid",
          phone: "3112223333",
          documentType: "CC",
          documentNumber: "1080111222",
          addressLine1: "Calle 80 # 11-20",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: eqVarId, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi",
      });
      const stg2 = commerceDb.read((db) =>
        computeInventoryRowAccounting(db.inventoryLevels.find((l) => l.variantId === eqVarId)!),
      );
      assert.deepEqual(
        [stg2.existencias, stg2.disponibles, stg2.reservadas, stg2.comprometidas, stg2.noDisponibles],
        [1, 0, 1, 0, 0],
      );

      // Stage 3: Payment confirmed -> 1 | 0 | 0 | 1 | 0
      await processAuthoritativePaymentTransition({
        orderId: eqOrder.id,
        reference: eqOrder.paymentTransactionRef,
        idempotencyKey: "scen11-eq-pay",
        rawStatus: "APPROVED",
        externalTransactionId: "wmp-eq-001",
        amountInCents: eqOrder.total * 100,
        currency: "COP",
      });
      const stg3 = commerceDb.read((db) =>
        computeInventoryRowAccounting(db.inventoryLevels.find((l) => l.variantId === eqVarId)!),
      );
      assert.deepEqual(
        [stg3.existencias, stg3.disponibles, stg3.reservadas, stg3.comprometidas, stg3.noDisponibles],
        [1, 0, 0, 1, 0],
      );

      // Stage 4: Shipment dispatched -> 0 | 0 | 0 | 0 | 0
      const eqShipment = await createShipmentForOrder({
        orderId: eqOrder.id,
        carrierCode: "COORDINADORA",
        carrierService: "Terrestre",
        trackingNumber: "739200555001",
      });
      const stg4 = commerceDb.read((db) =>
        computeInventoryRowAccounting(db.inventoryLevels.find((l) => l.variantId === eqVarId)!),
      );
      assert.deepEqual(
        [stg4.existencias, stg4.disponibles, stg4.reservadas, stg4.comprometidas, stg4.noDisponibles],
        [0, 0, 0, 0, 0],
      );

      // Duplicate guide across incompatible orders must be blocked
      await assert.rejects(
        () =>
          createShipmentForOrder({
            orderId: scen8Order.id,
            carrierCode: "COORDINADORA",
            carrierService: "Terrestre",
            trackingNumber: "739200555001",
          }),
        /ya está asignada al pedido|Conflicto de guía/i,
      );

      // Editing guide updates trackingNumber without deducting stock a second time
      const editedShp = await updateShipmentTrackingGuide({
        shipmentId: eqShipment.id,
        trackingNumber: "739200555009",
        carrierCode: "COORDINADORA",
      });
      assert.equal(editedShp.trackingNumber, "739200555009");
      const dispatchMovs = commerceDb.read((db) =>
        db.inventoryMovements.filter(
          (m) => m.relatedDocumentId === eqOrder.id && m.category === "FULFILLMENT_DEDUCTION",
        ),
      );
      assert.equal(dispatchMovs.length, 1, "Editing guide must NOT deduct stock again");

      // Chargeback reported on scen8Order records CHARGEBACK lifecycle and paymentIncident
      const cbRes = await processAuthoritativePaymentTransition({
        orderId: scen8Order.id,
        reference: scen8Order.paymentTransactionRef,
        idempotencyKey: "scen11-cb-evt",
        rawStatus: "CHARGEBACK",
        externalTransactionId: "wmp-scen8-app-002",
        amountInCents: scen8Order.total * 100,
        currency: "COP",
      });
      assert.equal(cbRes.paymentLifecycleStatus, "CHARGEBACK");
      assert.equal(cbRes.order.paymentStatus, "disputed");

      // --- ESCENARIO 12: Cotización B2B sin aceptar (0 reserva, 0 venta, 0 alerta) y cortes a medianoche de America/Bogota ---
      const b2bStockBefore = commerceDb.read((db) =>
        getVariantAvailableStock(db, "var-fil-001-ind"),
      );
      const pushCountBeforeQuote = commerceDb.read((db) => (db.adminPushDeliveries ?? []).length);
      const ordersCountBeforeQuote = commerceDb.read((db) => db.orders.length);

      const unacceptedQuote = await submitB2BInquiryAction({
        name: "Distribuidora Canina Cali",
        company: "Pet Cali SAS",
        email: "cotizacion.sin.aceptar@ejemplo.invalid",
        phone: "3170009988",
        country: "Cali, Valle del Cauca",
        productType: "Galletas de Hígado",
        volume: "3 Cajas",
        message: "Solo solicitud de cotización inicial sin aceptar aún.",
        quoteSelections: [
          { variantId: "var-snk-001-caja12", sku: "SNK-001-CAJA12", quantity: 3 },
        ],
      });
      assert.equal(unacceptedQuote.ok, true);
      assert.equal(
        commerceDb.read((db) => getVariantAvailableStock(db, "var-fil-001-ind")),
        b2bStockBefore,
        "Unaccepted B2B quote must reserve 0 units",
      );
      assert.equal(
        commerceDb.read((db) => db.orders.length),
        ordersCountBeforeQuote,
        "Unaccepted B2B quote must create 0 orders",
      );
      assert.equal(
        commerceDb.read((db) => (db.adminPushDeliveries ?? []).length),
        pushCountBeforeQuote,
        "Unaccepted B2B quote must enqueue 0 sale push alerts",
      );

      // America/Bogota (UTC-5) midnight cuts: 2026-12-24T23:30:00-05:00 == 2026-12-25T04:30:00.000Z
      // In UTC it is already Dec 25, 04:30Z, so Bogotá TODAY midnight MUST be 2026-12-24T00:00:00-05:00 == 2026-12-24T05:00:00.000Z!
      const sampleBogotaLateNightUtcMs = Date.parse("2026-12-25T04:30:00.000Z");
      const todayCut = computeBogotaMidnightCutoffMs("TODAY", sampleBogotaLateNightUtcMs);
      const sevenDayCut = computeBogotaMidnightCutoffMs("LAST_7_DAYS", sampleBogotaLateNightUtcMs);
      const thirtyDayCut = computeBogotaMidnightCutoffMs("LAST_30_DAYS", sampleBogotaLateNightUtcMs);
      const allCut = computeBogotaMidnightCutoffMs("ALL", sampleBogotaLateNightUtcMs);

      assert.equal(todayCut, Date.parse("2026-12-24T05:00:00.000Z"));
      assert.equal(sevenDayCut, Date.parse("2026-12-18T05:00:00.000Z"));
      assert.equal(thirtyDayCut, Date.parse("2026-11-25T05:00:00.000Z"));
      assert.equal(allCut, 0);
    },
  );

  await t.test(
    "19. Entrega 4 Completa — PWA Instalable 'Samba Pet Admin' (/admin/manifest.webmanifest & /admin/sw.js), Alcance /admin, Cero Caché Privada, CSP worker-src/manifest-src y Aislamiento de Tienda Pública",
    async () => {
      // 1. Admin Web App Manifest verification
      const manifestRes = await getAdminManifestRoute();
      assert.equal(manifestRes.status, 200);
      assert.ok(
        manifestRes.headers.get("content-type")?.includes("application/manifest+json"),
      );
      const adminManifest = (await manifestRes.json()) as {
        id: string;
        name: string;
        start_url: string;
        scope: string;
        display: string;
        icons: Array<{ src: string; sizes: string }>;
      };
      assert.equal(adminManifest.name, "Samba Pet Admin");
      assert.equal(adminManifest.start_url, "/admin");
      assert.equal(adminManifest.scope, "/admin");
      assert.equal(adminManifest.display, "standalone");
      assert.ok(adminManifest.id.startsWith("/admin"));
      assert.ok(adminManifest.icons.some((i) => i.src === "/brand/apple-icon.png"));
      assert.ok(adminManifest.icons.some((i) => i.src === "/brand/icon-512.png"));

      // 2. Public storefront manifest remains completely separate at "/"
      const publicManifest = appPublicManifest();
      assert.equal(publicManifest.start_url, "/");
      assert.notEqual(publicManifest.name, "Samba Pet Admin");

      // 3. Admin Service Worker verification (/admin/sw.js)
      const swRes = await getAdminServiceWorkerRoute();
      assert.equal(swRes.status, 200);
      assert.equal(swRes.headers.get("Service-Worker-Allowed"), "/admin");
      assert.ok(swRes.headers.get("Cache-Control")?.includes("no-store"));
      const swCode = await swRes.text();
      assert.ok(swCode.includes("caches.keys()"), "Service Worker must purge caches on activate");
      assert.equal(swCode.includes("caches.open"), false, "Service Worker must NEVER cache private pages or data");
      assert.equal(swCode.includes("cache.put"), false, "Service Worker must NEVER write responses to CacheStorage");
      assert.ok(
        swCode.includes('url.pathname === "/admin" || url.pathname.startsWith("/admin/")'),
        "Service Worker must strictly scope fetch handling to /admin routes only",
      );
      assert.ok(
        swCode.includes("el contenido de una notificación nunca autoriza un despacho"),
        "Offline fallback must inform operator that a notification never authorizes dispatch",
      );
      assert.ok(swCode.includes('self.addEventListener("push"'));
      assert.ok(swCode.includes('self.addEventListener("notificationclick"'));

      // 4. CSP directives worker-src 'self' and manifest-src 'self' in next.config.ts
      const headerRules = await nextConfig.headers!();
      const globalHeaders = headerRules.find((r) => r.source === "/:path*")!.headers;
      const enforcedCsp = globalHeaders.find((h) => h.key === "Content-Security-Policy")!.value;
      assert.ok(enforcedCsp.includes("worker-src 'self'"));
      assert.ok(enforcedCsp.includes("manifest-src 'self'"));
    },
  );

  await t.test(
    "20. Entrega 5 Completa — Web Push RFC 8291 (aes128gcm) + RFC 8292 (VAPID ES256) para Wompi y Mercado Pago, Dos Dispositivos, Modo Privado 'Ocultar importes', Cero PII, Retiro 410 y Reintento Exponencial 503",
    async () => {
      await commerceDb.resetToSeed();

      // 1. Stable VAPID identity across restarts (AES-256-GCM encrypted backup)
      const vapid1 = await ensureAdminVapidCredentials();
      commerceDb.simulateWorkerRestart();
      const vapid2 = await ensureAdminVapidCredentials();
      assert.equal(vapid1.publicKey, vapid2.publicKey, "VAPID identity must persist across worker restarts");
      assert.equal(vapid1.privateKey, vapid2.privateKey);

      // 2. RFC 8292 VAPID ES256 IEEE P1363 JWT verification
      const vapidHeader = buildVapidAuthorizationHeader({
        audienceOrigin: "https://web.push.apple.com",
        subject: "mailto:notificaciones@sambapet.co",
        publicKeyBase64Url: vapid1.publicKey,
        privateKeyBase64Url: vapid1.privateKey,
      });
      assert.ok(vapidHeader.authorization.startsWith("vapid t="));
      assert.equal(verifyVapidJwtForTest(vapidHeader.jwt, vapid1.publicKey), true);

      // 3. SSRF & recognized push service allowlist validation
      assert.equal(
        validateRecognizedPushEndpoint("https://web.push.apple.com/QH7xValidAppleToken").valid,
        true,
      );
      assert.equal(
        validateRecognizedPushEndpoint("https://fcm.googleapis.com/fcm/send/ValidFcmToken").valid,
        true,
      );
      assert.equal(
        validateRecognizedPushEndpoint("http://web.push.apple.com/InsecureHttp").valid,
        false,
        "Non-HTTPS endpoint must be rejected",
      );
      assert.equal(
        validateRecognizedPushEndpoint("https://127.0.0.1/ssrf").valid,
        false,
        "Loopback IPv4 literal must be blocked",
      );
      assert.equal(
        validateRecognizedPushEndpoint("https://169.254.169.254/latest/meta-data").valid,
        false,
        "Cloud metadata IP must be blocked",
      );
      assert.equal(
        validateRecognizedPushEndpoint("https://attacker.example.com/push").valid,
        false,
        "Unrecognized domain must be rejected",
      );

      // 4. Register 2 real ECDH P-256 subscriber keypairs (iPhone 1 standard + iPhone 2 private hideAmounts: true)
      const iphone1Ecdh = crypto.createECDH("prime256v1");
      iphone1Ecdh.generateKeys();
      const iphone1Auth = crypto.randomBytes(16);

      const iphone2Ecdh = crypto.createECDH("prime256v1");
      iphone2Ecdh.generateKeys();
      const iphone2Auth = crypto.randomBytes(16);

      const sub1 = await upsertAdminPushSubscription({
        staffId: "usr-super-admin",
        staffEmail: "admin@sambapet.co",
        staffRole: "OWNER",
        deviceLabel: "iPhone 16 Pro · Gerencia",
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) Version/18.3 Mobile/15E148 Safari/604.1",
        endpoint: "https://web.push.apple.com/QH7xIphone1StandardMode",
        p256dh: iphone1Ecdh.getPublicKey().toString("base64url"),
        auth: iphone1Auth.toString("base64url"),
        preferences: { hideAmounts: false },
      });

      // Re-enabling on the exact same iPhone updates existing subscription instead of duplicating
      const sub1Reactivated = await upsertAdminPushSubscription({
        staffId: "usr-super-admin",
        staffEmail: "admin@sambapet.co",
        staffRole: "OWNER",
        deviceLabel: "iPhone 16 Pro · Gerencia",
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) Version/18.3 Mobile/15E148 Safari/604.1",
        endpoint: "https://web.push.apple.com/QH7xIphone1StandardMode",
        p256dh: iphone1Ecdh.getPublicKey().toString("base64url"),
        auth: iphone1Auth.toString("base64url"),
        preferences: { hideAmounts: false },
      });
      assert.equal(sub1.id, sub1Reactivated.id, "Re-activating same iPhone must not create duplicate subscription");

      const sub2Private = await upsertAdminPushSubscription({
        staffId: "usr-owner-liz",
        staffEmail: "gerencia@sambapet.co",
        staffRole: "OWNER",
        deviceLabel: "Android Ventas · Modo Privado",
        userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131.0.0.0 Mobile Safari/537.36",
        endpoint: "https://fcm.googleapis.com/fcm/send/Pixel9PrivateMode",
        p256dh: iphone2Ecdh.getPublicKey().toString("base64url"),
        auth: iphone2Auth.toString("base64url"),
        preferences: { hideAmounts: true },
      });
      assert.ok(sub2Private.id !== sub1.id);

      // Direct RFC 8291 round-trip test
      const samplePlain = JSON.stringify({ title: "Samba Pet Admin", body: "Prueba cifrada RFC 8291" });
      const encryptedSample = encryptWebPushPayloadAes128Gcm({
        plaintextJson: samplePlain,
        p256dhBase64Url: iphone1Ecdh.getPublicKey().toString("base64url"),
        authBase64Url: iphone1Auth.toString("base64url"),
      });
      const decryptedSample = decryptWebPushPayloadAes128GcmForTest({
        encryptedBody: encryptedSample.body,
        subscriberEcdh: iphone1Ecdh,
        authSecret: iphone1Auth,
      });
      assert.equal(decryptedSample, samplePlain);

      // 5. Capture & decrypt live Web Push payloads across both Wompi and Mercado Pago confirmed sales
      const capturedDeliveries: Array<{
        endpoint: string;
        headers: Record<string, string>;
        decryptedJson: { title: string; body: string; targetUrl: string; tag: string };
      }> = [];

      setWebPushTestTransportInterceptor(async ({ endpoint, headers, body }) => {
        const isDevice1 = endpoint.includes("Iphone1StandardMode");
        const plain = decryptWebPushPayloadAes128GcmForTest({
          encryptedBody: body,
          subscriberEcdh: isDevice1 ? iphone1Ecdh : iphone2Ecdh,
          authSecret: isDevice1 ? iphone1Auth : iphone2Auth,
        });
        capturedDeliveries.push({
          endpoint,
          headers,
          decryptedJson: JSON.parse(plain) as {
            title: string;
            body: string;
            targetUrl: string;
            tag: string;
          },
        });
        return { ok: true, status: 201 };
      });

      try {
        // Test button alert
        const testAlertRes = await sendTestAdminPushAlert({
          subscriptionId: sub1.id,
          actorStaffId: "usr-super-admin",
          isExecutive: true,
        });
        assert.equal(testAlertRes.ok, true);
        assert.equal(capturedDeliveries.length, 1);

        // Pending & Declined order MUST emit ZERO "Nueva venta confirmada" alerts
        capturedDeliveries.length = 0;
        const declinedOrd = await createCheckoutOrder({
          customer: {
            firstName: "NombreSecretoPII",
            lastName: "ApellidoSecretoPII",
            email: "pii.secreto@ejemplo.invalid",
            phone: "3159876543",
            documentType: "CC",
            documentNumber: "1099888777",
            addressLine1: "Dirección Secreta # 99-88 Apto 501",
            city: "Bogotá D.C.",
            department: "Cundinamarca",
          },
          items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 0,
          paymentProvider: "WOMPI",
          paymentMethodLabel: "Wompi PSE",
        });
        await processAuthoritativePaymentTransition({
          orderId: declinedOrd.id,
          reference: declinedOrd.paymentTransactionRef,
          idempotencyKey: "push-declined-no-alert",
          rawStatus: "DECLINED",
          externalTransactionId: "wmp-dec-no-push",
          amountInCents: declinedOrd.total * 100,
          currency: "COP",
        });
        await dispatchPendingAdminPushAlerts();
        assert.equal(
          capturedDeliveries.length,
          0,
          "Pending and DECLINED payments must NEVER send 'Nueva venta confirmada'",
        );

        // Confirmed Wompi Sale -> delivers to BOTH devices (device 1 with amount, device 2 private without amount, ZERO buyer PII!)
        const wompiSaleOrd = await createCheckoutOrder({
          customer: {
            firstName: "MarianaPrivada",
            lastName: "GomezPrivada",
            email: "mariana.pii@ejemplo.invalid",
            phone: "3141239876",
            documentType: "CC",
            documentNumber: "1022334455",
            addressLine1: "Calle Privada 127 # 19-40",
            city: "Bogotá D.C.",
            department: "Cundinamarca",
          },
          items: [{ variantId: "var-fil-001-ind", quantity: 2 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 0,
          paymentProvider: "WOMPI",
          paymentMethodLabel: "Wompi · PSE",
        });
        await processAuthoritativePaymentTransition({
          orderId: wompiSaleOrd.id,
          reference: wompiSaleOrd.paymentTransactionRef,
          idempotencyKey: "push-wompi-sale-001",
          rawStatus: "APPROVED",
          externalTransactionId: "wmp-push-sale-001",
          amountInCents: wompiSaleOrd.total * 100,
          currency: "COP",
          provider: "WOMPI",
          paymentMethodType: "PSE",
        });
        await dispatchPendingAdminPushAlerts();
        assert.equal(capturedDeliveries.length, 2, "1 Wompi alert per authorized device (2 devices)");

        const dev1Msg = capturedDeliveries.find((d) => d.endpoint.includes("Iphone1StandardMode"))!;
        const dev2Msg = capturedDeliveries.find((d) => d.endpoint.includes("Pixel9PrivateMode"))!;

        assert.equal(dev1Msg.headers.TTL, "86400");
        assert.equal(dev1Msg.headers.Urgency, "high");
        assert.equal(dev1Msg.headers["Content-Encoding"], "aes128gcm");
        assert.equal(dev1Msg.decryptedJson.title, "Samba Pet Admin · Nueva venta confirmada");
        assert.ok(dev1Msg.decryptedJson.body.includes("Wompi"));
        assert.ok(dev1Msg.decryptedJson.body.includes("COP"));
        assert.equal(dev1Msg.decryptedJson.targetUrl, `/admin/orders/${wompiSaleOrd.id}`);

        // Zero PII assertion on decrypted payload
        const combinedSerialized = JSON.stringify(capturedDeliveries);
        assert.equal(combinedSerialized.includes("MarianaPrivada"), false, "Push must NOT leak buyer name");
        assert.equal(combinedSerialized.includes("3141239876"), false, "Push must NOT leak buyer phone");
        assert.equal(combinedSerialized.includes("Calle Privada"), false, "Push must NOT leak buyer address");
        assert.equal(combinedSerialized.includes("1022334455"), false, "Push must NOT leak buyer document");
        assert.equal(combinedSerialized.includes(wompiSaleOrd.trackingToken), false, "Push must NOT leak tracking token");

        // Private mode assertion on device 2 (hideAmounts: true)
        assert.equal(dev2Msg.decryptedJson.title, "Samba Pet Admin · Nueva venta confirmada");
        assert.equal(dev2Msg.decryptedJson.body, "Abre el pedido para consultar los detalles.");
        assert.equal(dev2Msg.decryptedJson.body.includes("49.800"), false);

        // Confirmed Mercado Pago Sale + Fault tolerance: Device 1 returns 503 (schedules backoff retry), Device 2 returns 410 (retires endpoint), payment NEVER rolls back!
        setWebPushTestTransportInterceptor(async ({ endpoint }) => {
          if (endpoint.includes("Pixel9PrivateMode")) {
            return { ok: false, status: 410, error: "410 Gone (uninstalled)" };
          }
          return { ok: false, status: 503, error: "503 Service Unavailable" };
        });

        const mpSaleOrd = await createCheckoutOrder({
          customer: {
            firstName: "Roberto",
            lastName: "MercadoPago",
            email: "roberto.mp@ejemplo.invalid",
            phone: "3162223344",
            documentType: "CC",
            documentNumber: "1033445566",
            addressLine1: "Carrera 15 # 100-20",
            city: "Bogotá D.C.",
            department: "Cundinamarca",
          },
          items: [{ variantId: "var-car-001-uni", quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 0,
          paymentProvider: "MERCADO_PAGO",
          paymentMethodLabel: "Mercado Pago",
        });
        const mpTransition = await processAuthoritativePaymentTransition({
          orderId: mpSaleOrd.id,
          reference: mpSaleOrd.paymentTransactionRef,
          idempotencyKey: "push-mp-sale-fault-001",
          rawStatus: "approved",
          externalTransactionId: "mp-push-sale-001",
          amountInCents: mpSaleOrd.total * 100,
          currency: "COP",
          provider: "MERCADO_PAGO",
        });
        await dispatchPendingAdminPushAlerts();

        assert.equal(
          mpTransition.order.paymentStatus,
          "paid",
          "Push service failure must NEVER roll back confirmed Mercado Pago payment",
        );

        const faultCheck = commerceDb.read((db) => {
          const retiredSub2 = (db.adminPushSubscriptions ?? []).find((s) => s.id === sub2Private.id)!;
          const retryDel1 = (db.adminPushDeliveries ?? []).find(
            (d) => d.orderId === mpSaleOrd.id && d.subscriptionId === sub1.id,
          )!;
          return { retiredSub2, retryDel1 };
        });
        assert.equal(faultCheck.retiredSub2.active, false, "HTTP 410 must automatically retire dead push endpoint");
        assert.ok(faultCheck.retryDel1.nextRetryAt, "HTTP 503 must schedule exponential backoff nextRetryAt");
      } finally {
        setWebPushTestTransportInterceptor(null);
      }
    },
  );

  await t.test(
    "21. Simplificación de Compra en 5 Segundos — Selector 2 Pasos (0, 1 y Varias Coincidencias), Textos CTA por Presentación, Equivalencia 2 Cajas × 6 Bolsas × 2 kg = 24 kg, Reseñas Vacías sin Inventar y Solicitud Mayorista Idempotente ante Doble Toque",
    async () => {
      await commerceDb.resetToSeed();

      // 1. Selector "Encuentra su alimento": 0, 1 y varias coincidencias sobre el catálogo real
      const finderCatalog = [
        {
          handle: "alimento-seco-horneado-perros-samba-pet",
          category: "Alimento Seco",
          lifeStages: ["ADULT_MEDIUM_LARGE", "ALL_STAGES"] as ("PUPPY_SMALL" | "ADULT_MEDIUM_LARGE" | "ALL_STAGES")[],
          foodGoals: ["DAILY_FOOD", "BOTH"] as ("DAILY_FOOD" | "TREATS" | "COMBO_KIT" | "BOTH")[],
        },
        {
          handle: "pouch-dispensador-hermetico-paseo-samba-pet",
          category: "Alimento Seco",
          lifeStages: ["PUPPY_SMALL", "ALL_STAGES"] as ("PUPPY_SMALL" | "ADULT_MEDIUM_LARGE" | "ALL_STAGES")[],
          foodGoals: ["DAILY_FOOD", "BOTH"] as ("DAILY_FOOD" | "TREATS" | "COMBO_KIT" | "BOTH")[],
        },
        {
          handle: "galletas-de-higado-samba-pet",
          category: "Snacks y Galletas",
          lifeStages: ["PUPPY_SMALL", "ADULT_MEDIUM_LARGE", "ALL_STAGES"] as ("PUPPY_SMALL" | "ADULT_MEDIUM_LARGE" | "ALL_STAGES")[],
          foodGoals: ["TREATS", "BOTH"] as ("DAILY_FOOD" | "TREATS" | "COMBO_KIT" | "BOTH")[],
        },
        {
          handle: "kit-entrenamiento-y-nutricion-perros-samba-pet",
          category: "Snacks y Galletas",
          lifeStages: ["ADULT_MEDIUM_LARGE"] as ("PUPPY_SMALL" | "ADULT_MEDIUM_LARGE" | "ALL_STAGES")[],
          foodGoals: ["COMBO_KIT", "BOTH"] as ("DAILY_FOOD" | "TREATS" | "COMBO_KIT" | "BOTH")[],
        },
      ];

      const zeroMatches = resolveFoodFinderMatches(finderCatalog, "PUPPY_SMALL", "COMBO_KIT");
      assert.equal(zeroMatches.length, 0, "Selector must resolve 0 matches cleanly when no combo applies to puppy kibble");

      const singleMatch = resolveFoodFinderMatches(finderCatalog, "PUPPY_SMALL", "DAILY_FOOD");
      assert.equal(singleMatch.length, 1, "Selector must resolve 1 exact match");
      assert.equal(singleMatch[0]?.handle, "pouch-dispensador-hermetico-paseo-samba-pet");

      const multiMatches = resolveFoodFinderMatches(finderCatalog, "ALL_STAGES", "DAILY_FOOD");
      assert.equal(multiMatches.length, 2, "Selector must resolve multiple matches for comparison");

      // 2. Action-descriptive CTAs per presentation type
      assert.equal(describePresentationCtaLabel({ unitsPerPack: 1 }), "Agregar bolsa al carrito");
      assert.equal(
        describePresentationCtaLabel({ unitsPerPack: 12, variantTitle: "Caja Mayorista x 12 Bolsas" }),
        "Agregar caja al carrito",
      );
      assert.equal(describePresentationCtaLabel({ isBundle: true }), "Agregar al carrito");
      assert.equal(describePresentationCtaLabel({ isReorder: true }), "Volver a comprar");
      assert.equal(describePresentationCtaLabel({ requiresWholesaleQuote: true }), "Solicitar cotización");
      assert.equal(describePresentationCtaLabel({ opensOptionsOnly: true }), "Elegir presentación");

      // 3. Synthetic equivalence test: 2 boxes of 6 bags (each bag 2 kg) = 12 physical bags = 24 kg net weight & price per kilo
      const boxSynthProd = await createCatalogProduct({
        prefix: "CAR",
        businessLine: "WATER_FILTERS",
        title: "Alimento Prueba Equivalencia 2 kg · Samba Pet",
        description: "Prueba sintética: bolsa de 2 kg y caja de 6 bolsas (12 kg por caja).",
        category: "Alimento Seco",
        sku: "ALI-TEST-2KG",
        purchaseCost: 26000,
        sellingPrice: 58900,
        initialWarehouseId: "wh-bog-01",
        initialStock: 20,
        packVariants: [
          {
            sku: "ALI-TEST-CAJA6X2KG",
            title: "Caja x 6 Bolsas de 2 kg (12 kg)",
            sellingPrice: 318000,
            purchaseCost: 156000,
            unitsPerPack: 6,
            stockUnitLabel: "caja x 6 bolsas (12 kg)",
          },
        ],
      });
      const commercialQtyBoxes = 2;
      const boxVariant = boxSynthProd.variants[1]!;
      const singleBagWeightKg = 2;
      const physicalBags = commercialQtyBoxes * (boxVariant.unitsPerPack ?? 1);
      const totalNetKilos = physicalBags * singleBagWeightKg;
      const boxNetKilos = (boxVariant.unitsPerPack ?? 1) * singleBagWeightKg;
      const pricePerKiloBox = Math.round(boxVariant.sellingPrice / boxNetKilos);

      assert.equal(physicalBags, 12, "2 boxes of 6 bags = 12 physical bags");
      assert.equal(totalNetKilos, 24, "12 bags × 2 kg = 24 kg total net weight");
      assert.equal(pricePerKiloBox, 26500, "$318.000 COP / 12 kg = $26.500 COP/kg");

      // Zero reviews on newly created product -> 0 count, 0 rating (UI renders 'Aún no hay reseñas de este producto')
      const emptyRevSummary = getProductRatingSummary(boxSynthProd.handle, null);
      assert.equal(emptyRevSummary.count, 0);
      assert.equal(emptyRevSummary.rating, 0);

      // 4. Double-tap wholesale inquiry creates ONLY 1 request, shows 'Solicitud recibida', 0 orders, 0 reservations, 0 push alerts
      const ordersBeforeB2b = commerceDb.read((db) => db.orders.length);
      const reservationsBeforeB2b = commerceDb.read((db) => db.reservations.length);
      const pushBeforeB2b = commerceDb.read((db) => (db.adminPushDeliveries ?? []).length);

      const b2bPayload = {
        name: "Veterinaria El Parque",
        company: "Clínica Canina El Parque SAS",
        email: "doble.toque@veterinaria.invalid",
        phone: "3154443322",
        country: "Bogotá D.C.",
        productType: "Portafolio Completo de Alimentos para Perros Samba Pet",
        volume: "2 Cajas Mayoristas",
        message: "Prueba de doble toque simultáneo desde celular.",
        quoteSelections: [
          { variantId: "var-snk-001-caja12", sku: "SNK-001-CAJA12", quantity: 2 },
        ],
        idempotencyKey: "B2B-DOUBLE-TAP-KEY-001",
      };

      const [tap1, tap2] = await Promise.all([
        submitB2BInquiryAction(b2bPayload),
        submitB2BInquiryAction(b2bPayload),
      ]);
      assert.equal(tap1.ok, true);
      assert.equal(tap2.ok, true);
      assert.equal(tap1.inquiryId, tap2.inquiryId, "Double tap must preserve a single inquiryId");
      assert.equal(
        [tap1.deduplicated, tap2.deduplicated].includes(true),
        true,
        "Second tap must be flagged deduplicated",
      );
      assert.ok(tap1.message.includes("Solicitud recibida"));

      const b2bAuditEntries = commerceDb.read((db) =>
        (db.auditLogs ?? []).filter(
          (a) => a.action === "B2B_VOLUME_QUOTATION_RECEIVED" && a.entityId === tap1.inquiryId,
        ),
      );
      assert.equal(b2bAuditEntries.length, 1, "Exactly 1 B2B inquiry audit record must exist");
      assert.equal(commerceDb.read((db) => db.orders.length), ordersBeforeB2b, "0 orders created");
      assert.equal(
        commerceDb.read((db) => db.reservations.length),
        reservationsBeforeB2b,
        "0 stock reservations created",
      );
      assert.equal(
        commerceDb.read((db) => (db.adminPushDeliveries ?? []).length),
        pushBeforeB2b,
        "0 payment push notifications created",
      );
    },
  );

  await t.test(
    "22. Reparto Multi-Equipo Web Push 100% — 'Probar en todos (3)' con 2 Instalaciones de la Misma Cuenta, Emisor sin Suscripción Local, Exclusiones, Respuestas 201/410/429 (Retry-After) + 401 sin Revocar, 6 Claves en 2 Lotes + Reintento, Convergencia Wompi/MP, Venta + Anticipo sin Sustitución y Lease entre Trabajadores",
    async () => {
      await commerceDb.resetToSeed();

      const makeSubKeys = () => {
        const ecdh = crypto.createECDH("prime256v1");
        ecdh.generateKeys();
        return {
          ecdh,
          p256dh: ecdh.getPublicKey().toString("base64url"),
          authBuf: crypto.randomBytes(16),
        };
      };

      const kIphoneSales = makeSubKeys();
      const kDesktopSales = makeSubKeys();
      const kAndroidWarehouse = makeSubKeys();
      const kExcludedForeignEnv = makeSubKeys();

      // 1. Register 3 authorized active installations — TWO belonging to the SAME account (admin@sambapet.co) with identical default label!
      const subIphone1 = await upsertAdminPushSubscription({
        staffId: "usr-super-admin",
        staffEmail: "admin@sambapet.co",
        staffRole: "OWNER",
        installationId: "inst-owner-iphone-01",
        deviceLabel: "iPhone de ventas",
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) Safari/604.1",
        endpoint: "https://web.push.apple.com/QH7xMultiOwnerIphone01",
        p256dh: kIphoneSales.p256dh,
        auth: kIphoneSales.authBuf.toString("base64url"),
      });

      const subDesktop2SameOwner = await upsertAdminPushSubscription({
        staffId: "usr-super-admin",
        staffEmail: "admin@sambapet.co",
        staffRole: "OWNER",
        installationId: "inst-owner-desktop-02",
        deviceLabel: "Escritorio comercial",
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) Chrome/131.0.0.0",
        endpoint: "https://fcm.googleapis.com/fcm/send/MultiOwnerDesktop02",
        p256dh: kDesktopSales.p256dh,
        auth: kDesktopSales.authBuf.toString("base64url"),
      });
      assert.notEqual(
        subIphone1.id,
        subDesktop2SameOwner.id,
        "Activating a second installation on the same account must NEVER overwrite the first installation",
      );

      // Renewing subIphone1 updates ONLY subIphone1 without touching subDesktop2SameOwner
      const subIphone1Renewed = await upsertAdminPushSubscription({
        staffId: "usr-super-admin",
        staffEmail: "admin@sambapet.co",
        staffRole: "OWNER",
        installationId: "inst-owner-iphone-01",
        deviceLabel: "iPhone de ventas",
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) Safari/604.1",
        endpoint: "https://web.push.apple.com/QH7xMultiOwnerIphone01Renewed",
        p256dh: kIphoneSales.p256dh,
        auth: kIphoneSales.authBuf.toString("base64url"),
      });
      assert.equal(subIphone1Renewed.id, subIphone1.id);
      assert.equal(
        commerceDb.read((db) => (db.adminPushSubscriptions ?? []).filter((s) => s.active).length),
        2,
      );

      // Third authorized installation on a separate warehouse-scoped account (wh-med-01)
      const medOperator = await upsertStaffAccount({
        email: "bodega.medellin@sambapet.co",
        name: "Bodega Medellín",
        role: "WAREHOUSE_OPERATOR",
        assignedWarehouseId: "wh-med-01",
        password: "BodegaSamba2026!",
        active: true,
        actorUserId: "usr-super-admin",
        actorEmail: "admin@sambapet.co",
        actorRole: "OWNER",
      });

      const subAndroid3 = await upsertAdminPushSubscription({
        staffId: medOperator.id,
        staffEmail: medOperator.email,
        staffRole: medOperator.role,
        installationId: "inst-bodega-android-03",
        assignedWarehouseId: "wh-med-01",
        deviceLabel: "Android de bodega",
        userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome/131.0.0.0 Mobile",
        endpoint: "https://fcm.googleapis.com/fcm/send/MultiWarehouseAndroid03",
        p256dh: kAndroidWarehouse.p256dh,
        auth: kAndroidWarehouse.authBuf.toString("base64url"),
      });

      // Inject 1 subscription from another environment ("staging-foreign") to verify omission summary
      await commerceDb.withTransaction((db) => {
        db.adminPushSubscriptions!.push({
          ...subAndroid3,
          id: "psub-foreign-env-99",
          environment: "staging-foreign",
          deviceLabel: "Equipo otro entorno",
          endpoint: "https://fcm.googleapis.com/fcm/send/ForeignEnv99",
          p256dh: kExcludedForeignEnv.p256dh,
          auth: kExcludedForeignEnv.authBuf.toString("base64url"),
        });
      });

      // 2. Verify "Probar en todos (3)" vs personal scope "Probar en mis equipos (1)"
      const execInspection = commerceDb.read((db) =>
        inspectAdminPushTestTargets(db, {
          staffId: "usr-owner-liz", // NOTE: gerencia@sambapet.co has ZERO local push subscription!
          staffRole: "OWNER",
        }),
      );
      assert.equal(execInspection.scope, "ALL_AUTHORIZED");
      assert.equal(execInspection.buttonLabel, "Probar en todos (3)");
      assert.equal(execInspection.eligible.length, 3);
      assert.equal(execInspection.omittedCount, 1);

      const personalInspection = commerceDb.read((db) =>
        inspectAdminPushTestTargets(db, {
          staffId: medOperator.id,
          staffRole: "WAREHOUSE_OPERATOR",
          assignedWarehouseId: "wh-med-01",
        }),
      );
      assert.equal(personalInspection.scope, "OWN_DEVICES");
      assert.equal(personalInspection.buttonLabel, "Probar en mis equipos (1)");
      assert.equal(personalInspection.eligible.length, 1);

      // Warehouse filter check: filtering batch test by wh-bog-01 excludes wh-med-01 operator
      const bogOnlyInspection = commerceDb.read((db) =>
        inspectAdminPushTestTargets(db, {
          staffId: "usr-owner-liz",
          staffRole: "OWNER",
          filterWarehouseId: "wh-bog-01",
        }),
      );
      assert.equal(bogOnlyInspection.eligible.length, 2, "wh-med-01 device excluded when filtering for wh-bog-01");

      // 3. Sender WITHOUT local subscription (`gerencia@sambapet.co`) triggers TWO intentional batch tests + ONE retry
      const sentEndpointsLog: string[] = [];
      setWebPushTestTransportInterceptor(async ({ endpoint, body }) => {
        sentEndpointsLog.push(endpoint);
        // Verify decrypted test payload carries exact zero-commercial-effect text
        if (endpoint.includes("Iphone01Renewed")) {
          const dec = JSON.parse(
            decryptWebPushPayloadAes128GcmForTest({
              encryptedBody: body,
              subscriberEcdh: kIphoneSales.ecdh,
              authSecret: kIphoneSales.authBuf,
            }),
          ) as { title: string; body: string; targetUrl: string };
          assert.equal(dec.title, "PRUEBA · Samba Pet Admin");
          assert.equal(dec.body, "Venta simulada de alimento para perros · Sin cobro");
          assert.equal(dec.targetUrl, "/admin?section=notifications");
        }
        return { ok: true, status: 201 };
      });

      try {
        const ordersBeforeTests = commerceDb.read((db) => db.orders.length);

        // Intentional Batch #1 (`treq-lote-uno`)
        const batch1 = await sendBatchTestAdminPushAlerts({
          actorStaffId: "usr-owner-liz",
          actorEmail: "gerencia@sambapet.co",
          actorRole: "OWNER",
          testRequestId: "treq-lote-uno",
        });
        assert.equal(batch1.selectedCount, 3);
        assert.equal(batch1.acceptedCount, 3);
        assert.equal(sentEndpointsLog.length, 3);

        // Verify sender (`usr-owner-liz`) still has 0 local subscriptions (did NOT activate sender's device!)
        assert.equal(
          commerceDb.read((db) =>
            (db.adminPushSubscriptions ?? []).some((s) => s.staffId === "usr-owner-liz"),
          ),
          false,
          "General test from sender without local subscription must NOT register sender's machine",
        );

        // Accidental double-tap / retry with SAME `treq-lote-uno` -> preserves batchId and original 3 dedupeKeys!
        const batch1Retry = await sendBatchTestAdminPushAlerts({
          actorStaffId: "usr-owner-liz",
          actorEmail: "gerencia@sambapet.co",
          actorRole: "OWNER",
          testRequestId: "treq-lote-uno",
        });
        assert.equal(batch1Retry.batchId, batch1.batchId);
        assert.equal(sentEndpointsLog.length, 3, "Retry of already-accepted batch must not re-send");

        // Intentional Batch #2 (`treq-lote-dos`) -> creates 3 NEW deliveries = 6 distinct test dedupeKeys total!
        const batch2 = await sendBatchTestAdminPushAlerts({
          actorStaffId: "usr-owner-liz",
          actorEmail: "gerencia@sambapet.co",
          actorRole: "OWNER",
          testRequestId: "treq-lote-dos",
        });
        assert.notEqual(batch2.batchId, batch1.batchId);
        assert.equal(batch2.acceptedCount, 3);

        const distinctTestDedupeKeys = commerceDb.read((db) => {
          const testDels = (db.adminPushDeliveries ?? []).filter(
            (d) =>
              d.batchId === batch1.batchId ||
              d.batchId === batch2.batchId,
          );
          return new Set(testDels.map((d) => d.dedupeKey));
        });
        assert.equal(
          distinctTestDedupeKeys.size,
          6,
          "2 intentional tests + 1 retry across 3 devices must produce exactly 6 distinct delivery keys",
        );
        assert.equal(
          commerceDb.read((db) => db.orders.length),
          ordersBeforeTests,
          "Test batches must have zero commercial side-effects",
        );

        // Per-row single test ("Probar solo en este equipo") sends ONLY 1 delivery
        sentEndpointsLog.length = 0;
        const singleRowRes = await sendTestAdminPushAlert({
          subscriptionId: subIphone1.id,
          actorStaffId: "usr-owner-liz",
          actorEmail: "gerencia@sambapet.co",
          actorRole: "OWNER",
          isExecutive: true,
          testRequestId: "single-row-iphone-1",
        });
        assert.equal(singleRowRes.ok, true);
        assert.equal(sentEndpointsLog.length, 1, "Per-row test must send strictly 1 delivery");

        // 4. Three simulated responses in one batch: 201 (iPhone), 410 (Desktop -> retired), 429 with Retry-After: 45s (Android -> pending retry)
        const baseNowMs = Date.now();
        setWebPushTestTransportInterceptor(async ({ endpoint }) => {
          if (endpoint.includes("Iphone01Renewed")) {
            return { ok: true, status: 201 };
          }
          if (endpoint.includes("MultiOwnerDesktop02")) {
            return { ok: false, status: 410, error: "410 Gone" };
          }
          return {
            ok: false,
            status: 429,
            retryAfterSeconds: 45,
            error: "429 Rate Limited",
          };
        });

        const mixedBatch = await sendBatchTestAdminPushAlerts({
          actorStaffId: "usr-super-admin",
          actorEmail: "admin@sambapet.co",
          actorRole: "OWNER",
          testRequestId: "treq-mixed-201-410-429",
          nowMs: baseNowMs,
        });
        assert.equal(mixedBatch.selectedCount, 3);
        assert.equal(mixedBatch.acceptedCount, 1, "1 accepted (201)");
        assert.equal(mixedBatch.pendingRetryCount, 1, "1 pending retry (429)");
        assert.equal(mixedBatch.failedCount, 1, "1 failed & retired (410)");

        // Testing the now-revoked 410 row individually must explain the revocation WITHOUT picking another device!
        const revokedSingleAttempt = await sendTestAdminPushAlert({
          subscriptionId: subDesktop2SameOwner.id,
          actorStaffId: "usr-super-admin",
          isExecutive: true,
        });
        assert.equal(revokedSingleAttempt.ok, false);
        assert.equal(revokedSingleAttempt.status, "REVOKED_SKIPPED");
        assert.match(revokedSingleAttempt.error ?? "", /retirado|revocada/i);

        // Verify Retry-After: 45s was honored on Android delivery
        const androidRetryDel = commerceDb.read((db) =>
          (db.adminPushDeliveries ?? []).find(
            (d) => d.batchId === mixedBatch.batchId && d.subscriptionId === subAndroid3.id,
          )!,
        );
        assert.equal(androidRetryDel.status, "PENDING_RETRY");
        assert.ok(
          Math.abs(Date.parse(androidRetryDel.nextRetryAt!) - (baseNowMs + 45_000)) <= 1500,
          "Retry-After: 45s must set nextRetryAt ~45s ahead",
        );

        // Verify HTTP 401/403 does NOT revoke an active subscription (flags VAPID config check instead)
        setWebPushTestTransportInterceptor(async () => ({
          ok: false,
          status: 401,
          error: "401 Unauthorized VAPID",
        }));
        const auth401Attempt = await sendTestAdminPushAlert({
          subscriptionId: subIphone1.id,
          actorStaffId: "usr-super-admin",
          isExecutive: true,
          testRequestId: "single-401-check",
        });
        assert.equal(auth401Attempt.ok, false);
        assert.equal(
          commerceDb.read(
            (db) => (db.adminPushSubscriptions ?? []).find((s) => s.id === subIphone1.id)!.active,
          ),
          true,
          "HTTP 401 must NEVER revoke an active user subscription",
        );

        // Re-activate Desktop 2 so all 3 installations are active for sales convergence tests
        await upsertAdminPushSubscription({
          staffId: "usr-super-admin",
          staffEmail: "admin@sambapet.co",
          staffRole: "OWNER",
          installationId: "inst-owner-desktop-02",
          deviceLabel: "Escritorio comercial",
          userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) Chrome/131.0.0.0",
          endpoint: "https://fcm.googleapis.com/fcm/send/MultiOwnerDesktop02Reactivated",
          p256dh: kDesktopSales.p256dh,
          auth: kDesktopSales.authBuf.toString("base64url"),
        });

        // 5. Confirmed sales convergence (Webhook + Return + Cron) across ALL 3 devices for Wompi AND Mercado Pago,
        //    plus consecutive Full Sale + COD Shipping Advance without replacing tags!
        const deliveredPayloads: Array<{ endpoint: string; tag: string; title: string; body: string }> = [];
        setWebPushTestTransportInterceptor(async ({ endpoint, body }) => {
          const keyPair = endpoint.includes("Iphone01")
            ? kIphoneSales
            : endpoint.includes("Desktop02")
              ? kDesktopSales
              : kAndroidWarehouse;
          const parsed = JSON.parse(
            decryptWebPushPayloadAes128GcmForTest({
              encryptedBody: body,
              subscriberEcdh: keyPair.ecdh,
              authSecret: keyPair.authBuf,
            }),
          ) as { title: string; body: string; tag: string };
          deliveredPayloads.push({
            endpoint,
            tag: parsed.tag,
            title: parsed.title,
            body: parsed.body,
          });
          return { ok: true, status: 201 };
        });

        // Note: medOperator is scoped to wh-med-01; let's add stock in wh-med-01 or test an owner-global + medellin order,
        // OR add a second sales account without warehouse restriction so all 3 installations are eligible for Bogotá orders!
        const globalSellerSub = await upsertAdminPushSubscription({
          staffId: "usr-owner-jennifer",
          staffEmail: "operaciones@sambapet.co",
          staffRole: "OWNER",
          installationId: "inst-jennifer-iphone-04",
          deviceLabel: "iPhone Operaciones",
          userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) Safari/604.1",
          endpoint: "https://web.push.apple.com/QH7xJenniferOps04",
          p256dh: kAndroidWarehouse.p256dh,
          auth: kAndroidWarehouse.authBuf.toString("base64url"),
        });
        assert.ok(globalSellerSub.active);

        const custBase = {
          firstName: "comprador",
          lastName: "multiequipo",
          email: "multiequipo@ejemplo.invalid",
          phone: "3102223344",
          documentType: "CC" as const,
          documentNumber: "1020555666",
          addressLine1: "Calle 90 # 12-30",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        };

        // Order A: Full prepaid Wompi sale processed concurrently by webhook + reconciliation + cron
        const ordWompiMulti = await createCheckoutOrder({
          customer: custBase,
          items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 0,
          paymentProvider: "WOMPI",
          paymentMethodLabel: "Wompi",
        });

        deliveredPayloads.length = 0;
        await Promise.all([
          processAuthoritativePaymentTransition({
            orderId: ordWompiMulti.id,
            reference: ordWompiMulti.paymentTransactionRef,
            idempotencyKey: "wmp-multi-conv-1",
            rawStatus: "APPROVED",
            externalTransactionId: "wmp-multi-ext-1",
            amountInCents: ordWompiMulti.total * 100,
            currency: "COP",
            provider: "WOMPI",
          }),
          processAuthoritativePaymentTransition({
            orderId: ordWompiMulti.id,
            reference: ordWompiMulti.paymentTransactionRef,
            idempotencyKey: "wmp-multi-conv-2",
            rawStatus: "APPROVED",
            externalTransactionId: "wmp-multi-ext-1",
            amountInCents: ordWompiMulti.total * 100,
            currency: "COP",
            provider: "WOMPI",
            isReconciliation: true,
          }),
          runSafeProductionReconciliationWorkflows({ holderId: "conv-wmp" }),
        ]);
        await dispatchPendingAdminPushAlerts();

        const wompiAlertsForOrd = deliveredPayloads.filter((p) =>
          p.tag.includes(ordWompiMulti.id),
        );
        assert.equal(
          wompiAlertsForOrd.length,
          3,
          "All 3 eligible Bogotá/global installations (2 on admin@ + 1 on operaciones@) must receive 1 Wompi sale alert each, while wh-med-01 operator is excluded",
        );

        // Order B: Consecutive Mercado Pago COD shipping advance -> distinct tag, 'Anticipo de envío recibido' + 'Productos pendientes de recaudo'
        const ordMpAdvance = await createCheckoutOrder({
          customer: custBase,
          items: [{ variantId: "var-snk-001-pack3", quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 12000,
          paymentProvider: "MERCADO_PAGO",
          codPaymentMode: "COD_SHIPPING_PREPAID",
          paymentMethodLabel: "Mercado Pago Anticipo",
        });

        await processAuthoritativePaymentTransition({
          orderId: ordMpAdvance.id,
          reference: ordMpAdvance.paymentTransactionRef,
          idempotencyKey: "mp-adv-multi-1",
          rawStatus: "approved",
          externalTransactionId: "mp-adv-ext-1",
          amountInCents: 12000 * 100,
          currency: "COP",
          provider: "MERCADO_PAGO",
        });
        await dispatchPendingAdminPushAlerts();

        const mpAdvAlerts = deliveredPayloads.filter((p) => p.tag.includes(ordMpAdvance.id));
        assert.equal(mpAdvAlerts.length, 3, "All 3 eligible installations receive the Mercado Pago advance alert");
        assert.notEqual(
          mpAdvAlerts[0]?.tag,
          wompiAlertsForOrd[0]?.tag,
          "Consecutive orders must have distinct tags so alerts never replace each other",
        );
        assert.equal(mpAdvAlerts[0]?.title, "Samba Pet Admin · Anticipo de envío recibido");
        assert.ok(mpAdvAlerts[0]?.body.includes("Productos pendientes de recaudo"));

        // 6. Closed panel + Worker restart + Pre-send revocation + Simultaneous dual-worker claim lease!
        let concurrentTransportCalls = 0;
        setWebPushTestTransportInterceptor(async () => {
          concurrentTransportCalls += 1;
          await new Promise((r) => setTimeout(r, 25));
          return { ok: true, status: 201 };
        });

        // Enqueue 3 pending deliveries directly inside a transaction (simulating crash right after payment commit before post-commit dispatch)
        const pendingTestTag = `crash-recovery-${Date.now()}`;
        await commerceDb.withTransaction((db) => {
          for (const s of [subIphone1, subDesktop2SameOwner, globalSellerSub]) {
            db.adminPushDeliveries!.unshift({
              id: `pdel-rec-${s.id}`,
              dedupeKey: `samba_pet:${s.environment}:crash:${pendingTestTag}:${s.id}`,
              storeId: "samba_pet",
              environment: s.environment,
              subscriptionId: s.id,
              staffId: s.staffId,
              deviceLabel: s.deviceLabel,
              orderId: ordWompiMulti.id,
              orderNumber: ordWompiMulti.orderNumber,
              eventType: "CONFIRMED_SALE",
              provider: "WOMPI",
              status: "PENDING",
              attempts: 0,
              nextRetryAt: null,
              httpStatus: null,
              maskedEndpointHost: "web.push.apple.com",
              titlePreview: "Samba Pet Admin · Nueva venta confirmada",
              hideAmountsApplied: false,
              lastErrorMasked: null,
              createdAt: new Date().toISOString(),
              sentAt: null,
              openedAt: null,
            });
          }
          // Revoke subDesktop2SameOwner BEFORE workers dispatch!
          const targetToRevoke = db.adminPushSubscriptions!.find(
            (x) => x.id === subDesktop2SameOwner.id,
          )!;
          targetToRevoke.active = false;
          targetToRevoke.revokedReason = "Revocado antes del despacho en segundo plano.";
        });

        // Simulate worker restart with /admin completely closed, then fire TWO concurrent workers!
        commerceDb.simulateWorkerRestart();
        concurrentTransportCalls = 0;
        const [w1, w2] = await Promise.all([
          dispatchPendingAdminPushAlerts({ workerId: "worker-alpha" }),
          dispatchPendingAdminPushAlerts({ workerId: "worker-beta" }),
        ]);

        assert.equal(
          concurrentTransportCalls,
          2,
          "Dual concurrent workers must dispatch ONLY the 2 still-active subscriptions once each (skipping the 1 revoked before send and never double-sending via claim lease)",
        );
        assert.equal(w1.revokedSkipped + w2.revokedSkipped >= 1, true);
      } finally {
        setWebPushTestTransportInterceptor(null);
      }
    },
  );

  // Cleanly reset local sandbox state at the end of the suite
  await commerceDb.resetToSeed();
});

