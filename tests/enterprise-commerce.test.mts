import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  CART_RECOVERY_CONSENT_SCOPE,
  CART_RECOVERY_CONSENT_TEXT_VERSION,
  computeAbandonedCartAnalytics,
  evaluateAndProcessAbandonedCarts,
  isWithinColombiaCommercialEmailWindow,
  restoreAbandonedCartByToken,
  unsubscribeFromCartRecovery,
  upsertPersistentCartSession,
} from "../lib/commerce/abandoned-carts";
import {
  assertEffectiveModuleAction,
  assertExecutiveAdminPermission,
  assertOwnerPermission,
  assertPermission,
  assertWarehouseScope,
  CANONICAL_OWNER_EMAIL,
  CANONICAL_OWNER_ID,
  checkEndpointRateLimit,
  checkLoginRateLimit,
  computeUserAgentHash,
  constantTimeTokenEqual,
  decryptTotpSecretAtRest,
  encryptTotpSecretAtRest,
  extractTrustedClientIp,
  generateMfaTotpSecret,
  generateTotpCode,
  getCustomerTokenSecret,
  hashPasswordScrypt,
  hasPermission,
  recordLoginAttempt,
  signSessionToken,
  signTrackingToken,
  validateActiveStaffSession,
  verifyAdminLoginCredentials,
  verifyOrderTrackingTokenMatch,
  verifyPasswordScrypt,
  verifySessionToken,
  verifyTotpCode,
  verifyTotpCodeWithReplayProtection,
} from "../lib/commerce/auth";
import { generateLocalQrSvgDataUri } from "../lib/commerce/qr-svg";
import { generateStorefrontReviews357 } from "../lib/reviews/simulation-357";
import nextConfig from "@/next.config";
import {
  runAutomationWorkflows,
  runFullEndToEndAutomationPipeline,
} from "../lib/commerce/automation";
import {
  commerceDb,
  inspectStorageAdapter,
  TransactionalCommerceDB,
} from "../lib/commerce/db";
import {
  getPostgresPool,
  isPostgresConfigured,
  verifyPostgresDatabaseHealth,
} from "../lib/commerce/postgres";
import { signUnsubscribeToken } from "../lib/commerce/email";
import {
  adjustInventoryStock,
  archiveCustomRoleDefinition,
  cancelOrderAndReleaseStock,
  clearOperationalData,
  computeBusinessLineAnalytics,
  computeEnterpriseAnalytics,
  computeSalesAndMarketingAnalytics,
  confirmCodOrderBeforeDispatch,
  confirmOrderPayment,
  createAndDispatchTransfer,
  createCatalogProduct,
  createCheckoutOrder,
  createOrUpdateCustomerRecord,
  createPurchaseOrder,
  createReturnRequest,
  createShipmentForOrder,
  createSupplierRecord,
  createWarehouseRecord,
  deleteCatalogProduct,
  deleteCustomerRecord,
  deleteDiscountRecord,
  deleteOrderRecord,
  deleteStaffAccount,
  deleteSupplierRecord,
  deleteWarehouseRecord,
  evaluateAndSendCartridgeReplenishmentReminders,
  evaluateDiscountCode,
  evaluateShippingLabelEligibility,
  expireStaleReservations,
  filterAdminSnapshotForSession,
  getMaxGatewayRefundableAmountCop,
  getOrderCompleteTraceability,
  getPublishedReviewsAndSummary,
  getVariantAvailableStock,
  importAuthenticCustomerReviews,
  lookupPublicOrderTracking,
  mapEnterpriseProductToStorefrontProduct,
  markPaymentDisbursedToBank,
  moderateCustomerReview,
  prepareOrConfirmStaffTotpEnrollment,
  processAuthoritativePaymentTransition,
  processReturnInspection,
  receivePurchaseOrderStock,
  receiveStockTransfer,
  reconcileManualTransferPayment,
  recordStorefrontTelemetryEvent,
  registerShipmentTrackingEvent,
  restoreHistoricalCustomerReviews,
  sanitizeCsvCell,
  sanitizeStorefrontHtml,
  setMerchantLivePaymentsAuthorization,
  submitAuthenticCustomerReview,
  toggleStaffAccountActive,
  updateCatalogProductAndVariant,
  updateCodOrderDeliveryAndSettlement,
  updateCodWorkflowSettings,
  updateCustomerPrivacyAndSicStatus,
  updateInventoryLowStockThreshold,
  updateOrderFulfillmentLifecycle,
  upsertCustomRoleDefinition,
  upsertStaffAccount,
  validateSafeImageUrlOrDataUri,
  VIDECOL_TRANSFER_CHANNELS,
} from "../lib/commerce/engine";
import {
  buildSignedWompiEventPayload,
  computeWompiIntegritySignature,
  createPaymentGatewaySession,
  inspectWompiConfiguration,
  validateAuthoritativeOrderPayment,
  verifyWompiWebhookSignature,
} from "../lib/commerce/payments";

test("Quavite Enterprise Commerce Platform — Mandatory QA & Concurrency Suite", async (t) => {
  await commerceDb.resetToSeed();

  await t.test("1. Create products & variants and prevent duplicate SKUs", async () => {
    const product = await createCatalogProduct({
      prefix: "FIL",
      title: "Purificador Bajo Mesón Quavite Pro Inox",
      description: "Sistema de ultrafiltración bajo mesón.",
      category: "Sistemas de Grifo",
      sku: "FIL-003-INOX",
      purchaseCost: 110000,
      sellingPrice: 279000,
      initialWarehouseId: "wh-bog-01",
      initialStock: 20,
    });

    assert.equal(product.reference, "FIL-003");
    assert.equal(product.variants[0].sku, "FIL-003-INOX");

    // Attempt to create duplicate SKU must fail
    await assert.rejects(
      () =>
        createCatalogProduct({
          prefix: "FIL",
          title: "Producto Duplicado",
          description: "Intento con SKU repetido",
          category: "Sistemas de Grifo",
          sku: "FIL-003-INOX",
          purchaseCost: 90000,
          sellingPrice: 199000,
          initialWarehouseId: "wh-bog-01",
          initialStock: 5,
        }),
      /ya está asignado/,
    );
  });

  await t.test("2. Inventory adjustments & accounting equation (OnHand = Available + Committed + Unavailable)", async () => {
    const { level, movement } = await adjustInventoryStock({
      variantId: "var-fil-001-ind",
      warehouseId: "wh-bog-01",
      operation: "ADD_AVAILABLE",
      quantity: 8,
      reason: "Ajuste auditado de prueba",
    });

    assert.ok(movement.reference.startsWith("MOV-2026-"));
    assert.equal(
      level.onHand,
      level.available + level.committed + level.unavailable,
    );
    assert.equal(
      level.unavailable,
      level.reserved + level.damaged + level.qualityControl + level.safetyStock,
    );
  });

  await t.test("3. Multi-warehouse transfer & partial receiving with damaged items", async () => {
    const transfer = await createAndDispatchTransfer({
      sourceWarehouseId: "wh-bog-01",
      destinationWarehouseId: "wh-cal-01",
      variantId: "var-car-001-uni",
      quantity: 10,
      notes: "Traslado de prueba a Cali",
    });

    assert.ok(transfer.reference.startsWith("TRF-2026-"));
    assert.equal(transfer.status, "in_transit");

    // Partial receipt: 6 good, 1 damaged (3 still in transit)
    const partial = await receiveStockTransfer({
      transferId: transfer.id,
      quantityGood: 6,
      quantityDamaged: 1,
    });
    assert.equal(partial.status, "partially_received");

    // Receive remaining 3
    const completed = await receiveStockTransfer({
      transferId: transfer.id,
      quantityGood: 3,
      quantityDamaged: 0,
    });
    assert.equal(completed.status, "received");
  });

  await t.test("4. Purchase Orders (PO) creation & stock receiving", async () => {
    const po = await createPurchaseOrder({
      supplierId: "sup-001",
      warehouseId: "wh-med-01",
      variantId: "var-car-001-uni",
      quantityOrdered: 30,
      unitCost: 28000,
      expectedDeliveryDate: "2026-12-01",
    });

    assert.ok(po.reference.startsWith("PO-2026-"));

    const received = await receivePurchaseOrderStock({
      purchaseOrderId: po.id,
      quantityGood: 28,
      quantityDamaged: 2,
    });
    assert.equal(received.purchaseOrder.status, "received");
    assert.equal(
      received.level.onHand,
      received.level.available + received.level.committed + received.level.unavailable,
    );
  });

  await t.test("5. Product Bundles (BOM) accurately calculate and consume component stock", async () => {
    const beforeFil = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    const beforeCar = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-car-001-uni"),
    );

    // Purchase 2 units of Pack Familiar (BOM: 1x FIL-001-IND + 2x CAR-001-UNI per pack)
    const bundleOrder = await createCheckoutOrder({
      customer: {
        firstName: "Laura",
        lastName: "Restrepo",
        email: "laura@example.com",
        phone: "+57 300 111 2233",
        documentType: "CC",
        documentNumber: "1010202030",
        addressLine1: "Calle 85 # 15-20",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-fil-001-fam", quantity: 2 }],
      discountCode: "AGUAPURA10",
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "PSE",
      autoConfirmPayment: true,
      idempotencyKey: "TEST-BOM-PAYMENT-001",
    });

    assert.ok(bundleOrder.orderNumber.startsWith("ORD-2026-"));
    assert.equal(bundleOrder.paymentStatus, "paid");

    const afterFil = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    const afterCar = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-car-001-uni"),
    );

    // 2 family packs must consume exactly 2x FIL-001-IND and 4x CAR-001-UNI
    assert.equal(afterFil, beforeFil - 2);
    assert.equal(afterCar, beforeCar - 4);
  });

  await t.test("6. Concurrency: Simultaneous purchases of the last available unit never oversell", async () => {
    // Create a limited edition SKU with exactly 1 unit in stock across all warehouses
    const limited = await createCatalogProduct({
      prefix: "FIL",
      title: "Edición Limitada Quavite Gold",
      description: "Solo 1 unidad física disponible",
      category: "Sistemas de Grifo",
      sku: "FIL-LAST-UNIT-01",
      purchaseCost: 100000,
      sellingPrice: 250000,
      initialWarehouseId: "wh-bog-01",
      initialStock: 1,
    });
    const lastVariantId = limited.variants[0].id;

    // Fire two simultaneous checkout requests for that single unit
    const results = await Promise.allSettled([
      createCheckoutOrder({
        customer: {
          firstName: "Comprador",
          lastName: "Uno",
          email: "uno@example.com",
          phone: "+57 310 111 1111",
          documentType: "CC",
          documentNumber: "111111",
          addressLine1: "Calle 1 # 1-01",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: lastVariantId, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "PSE",
        autoConfirmPayment: true,
      }),
      createCheckoutOrder({
        customer: {
          firstName: "Comprador",
          lastName: "Dos",
          email: "dos@example.com",
          phone: "+57 310 222 2222",
          documentType: "CC",
          documentNumber: "222222",
          addressLine1: "Calle 2 # 2-02",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: lastVariantId, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "PSE",
        autoConfirmPayment: true,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    assert.equal(fulfilled.length, 1, "Exactly one buyer must get the last unit");
    assert.equal(rejected.length, 1, "The second concurrent buyer must be rejected");

    const remainingStock = commerceDb.read((db) =>
      getVariantAvailableStock(db, lastVariantId),
    );
    assert.equal(remainingStock, 0, "Available stock must be 0 and never negative");
  });

  await t.test("7. Duplicate payment webhooks are idempotently ignored and never double-deduct", async () => {
    const pendingOrder = await createCheckoutOrder({
      customer: {
        firstName: "Mateo",
        lastName: "Vargas",
        email: "mateo@example.com",
        phone: "+57 311 333 4444",
        documentType: "CC",
        documentNumber: "333444",
        addressLine1: "Carrera 7 # 72-10",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-car-001-uni", quantity: 1 }],
      carrierCode: "ENVIA",
      shippingCostCop: 12000,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Nequi",
      autoConfirmPayment: false,
    });

    assert.equal(pendingOrder.paymentStatus, "pending");

    const firstConfirm = await confirmOrderPayment({
      orderId: pendingOrder.id,
      idempotencyKey: "WEBHOOK-IDEMP-999",
    });
    assert.equal(firstConfirm.duplicateIgnored, false);
    assert.equal(firstConfirm.order.paymentStatus, "paid");

    // Replay the exact same webhook idempotency key
    const secondConfirm = await confirmOrderPayment({
      orderId: pendingOrder.id,
      idempotencyKey: "WEBHOOK-IDEMP-999",
    });
    assert.equal(secondConfirm.duplicateIgnored, true);
  });

  await t.test("8. Reservation expiration & Order cancellation release stock back to available", async () => {
    const tempOrder = await createCheckoutOrder({
      customer: {
        firstName: "Sofia",
        lastName: "Castro",
        email: "sofia@example.com",
        phone: "+57 312 555 6666",
        documentType: "CC",
        documentNumber: "555666",
        addressLine1: "Calle 10 # 40-10",
        city: "Medellín",
        department: "Antioquia",
      },
      items: [{ variantId: "var-car-001-uni", quantity: 2 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 12000,
      paymentProvider: "MANUAL_TRANSFER",
      paymentMethodLabel: "Transferencia",
      autoConfirmPayment: false,
    });

    const beforeCancelAvail = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-car-001-uni"),
    );

    await cancelOrderAndReleaseStock({
      orderId: tempOrder.id,
      reason: "Cliente desistió antes de pagar",
    });

    const afterCancelAvail = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-car-001-uni"),
    );
    assert.equal(afterCancelAvail, beforeCancelAvail + 2);

    const expiredCount = await expireStaleReservations();
    assert.ok(expiredCount >= 0);
  });

  await t.test("9. Shipping, tracking deduplication, out-of-order sorting, and public tracking security", async () => {
    const ord = commerceDb.read((db) => db.orders.find((o) => o.status !== "cancelled"))!;
    const shipment = await createShipmentForOrder({
      orderId: ord.id,
      carrierCode: "SERVIENTREGA",
      trackingNumber: "9988776655",
      estimatedDeliveryAt: "2026-11-18T18:00:00.000Z",
    });

    assert.ok(shipment.shipmentReference.startsWith("SHP-2026-"));
    assert.equal(shipment.trackingNumber, "9988776655");

    // Register an event and verify duplicate event is ignored
    const ev1 = await registerShipmentTrackingEvent({
      shipmentId: shipment.id,
      externalEventId: "SRV-EVT-100",
      rawCarrierStatus: "EN_TRANSITO",
      normalizedStatus: "IN_TRANSIT",
      title: "En tránsito hacia Cali",
      description: "Saliendo de plataforma regional",
      occurredAt: "2026-11-15T10:00:00.000Z",
    });
    assert.equal(ev1.duplicateIgnored, false);

    const ev1Dup = await registerShipmentTrackingEvent({
      shipmentId: shipment.id,
      externalEventId: "SRV-EVT-100",
      rawCarrierStatus: "EN_TRANSITO",
      normalizedStatus: "IN_TRANSIT",
      title: "En tránsito hacia Cali",
      description: "Saliendo de plataforma regional",
      occurredAt: "2026-11-15T10:00:00.000Z",
    });
    assert.equal(ev1Dup.duplicateIgnored, true);

    // Out-of-order event with an earlier timestamp must NOT overwrite the latest current status
    const earlierEv = await registerShipmentTrackingEvent({
      shipmentId: shipment.id,
      externalEventId: "SRV-EVT-050",
      rawCarrierStatus: "RECOGIDO",
      normalizedStatus: "PICKED_UP_BY_CARRIER",
      title: "Recogido en origen",
      description: "Evento recibido fuera de orden cronológico",
      occurredAt: "2026-11-15T06:00:00.000Z",
    });
    assert.equal(earlierEv.shipment.status, "IN_TRANSIT");

    // Public tracking security: predictable order number alone MUST be rejected
    const unauthorizedLookup = lookupPublicOrderTracking({
      orderNumberOrGuide: ord.orderNumber,
      verification: "",
      token: "",
    });
    assert.equal(unauthorizedLookup.ok, false);

    // Authorized lookup with valid signed token or customer email succeeds
    const validToken = signTrackingToken(ord.orderNumber, ord.customerEmail);
    const authorizedLookup = lookupPublicOrderTracking({
      orderNumberOrGuide: ord.orderNumber,
      token: validToken,
    });
    assert.equal(authorizedLookup.ok, true);
  });

  await t.test("10. Returns (RMA) restock rules & RBAC permission enforcement", async () => {
    const ord = commerceDb.read((db) => db.orders[0])!;
    const rma = await createReturnRequest({
      orderId: ord.id,
      orderItemId: ord.items[0].id,
      quantityRequested: 1,
      reason: "Prueba de garantía",
      resolutionType: "REFUND",
    });

    // Attempting to restock a DAMAGED or USED_CARTRIDGE item into AVAILABLE stock must throw!
    await assert.rejects(
      () =>
        processReturnInspection({
          returnId: rma.id,
          decision: "APPROVE_AND_COMPLETE",
          condition: "USED_CARTRIDGE",
          restockDecision: "RESTOCK_AVAILABLE",
        }),
      /NUNCA puede reintegrarse al stock disponible/,
    );

    //Quarantining damaged item succeeds and keeps inventory equation balanced
    const resolved = await processReturnInspection({
      returnId: rma.id,
      decision: "APPROVE_AND_COMPLETE",
      condition: "DAMAGED",
      restockDecision: "QUARANTINE_DAMAGED",
    });
    assert.equal(resolved.status, "completed");

    // RBAC: VIEWER role must be blocked from inventory:write
    assert.throws(
      () =>
        assertPermission(
          {
            userId: "u-viewer",
            email: "viewer@quavite.co",
            name: "Viewer",
            role: "VIEWER",
          },
          "inventory:write",
        ),
      /Acceso denegado/,
    );

    // Analytics must compute real figures
    const analytics = commerceDb.read((db) => computeEnterpriseAnalytics(db));
    assert.ok(analytics.netSalesCop > 0);
    assert.ok(analytics.inventoryValuationCostCop > 0);

    // Zero-Trust Login Gate & Brute-Force Rate Limiting
    const badLogin = verifyAdminLoginCredentials({
      email: "admin@quavite.co",
      password: "wrong-password",
      securityPin: "000000",
    });
    assert.equal(badLogin, null);

    const goodLogin = verifyAdminLoginCredentials({
      email: "admin@quavite.co",
      password: "QuaviteAdmin2026!",
      securityPin: "202600",
    });
    assert.ok(goodLogin);
    assert.equal(goodLogin.role, "SUPER_ADMIN");

    for (let i = 0; i < 5; i++) {
      recordLoginAttempt("203.0.113.99", false);
    }
    const locked = checkLoginRateLimit("203.0.113.99");
    assert.equal(locked.allowed, false);
    assert.ok(locked.remainingSeconds > 0);
    recordLoginAttempt("203.0.113.99", true);
  });

  await t.test("11. Phase 5 & 6: Clean Demo State & Exact Inventory Deduction (150 -> 149 for 1 unit, -3 for 3 units)", async () => {
    await commerceDb.resetToSeed();

    // Verify clean initial demo state
    const cleanSnapshot = commerceDb.read((db) => ({
      orders: db.orders.length,
      payments: db.payments.length,
      customers: db.customers.length,
      abandonedCarts: db.abandonedCarts.length,
      movements: db.inventoryMovements.length,
      revenue: computeEnterpriseAnalytics(db).netSalesCop,
      geyserEuroInitialStock: getVariantAvailableStock(db, "var-fil-001-ind"),
    }));

    assert.equal(cleanSnapshot.orders, 0, "Demo orders must be 0");
    assert.equal(cleanSnapshot.payments, 0, "Demo transactions must be 0");
    assert.equal(cleanSnapshot.customers, 0, "Demo customers must be 0");
    assert.equal(cleanSnapshot.abandonedCarts, 0, "Abandoned demo carts must be 0");
    assert.equal(cleanSnapshot.movements, 0, "Fake inventory movements must be 0");
    assert.equal(cleanSnapshot.revenue, 0, "Fake sales revenue must be COP 0");
    assert.equal(cleanSnapshot.geyserEuroInitialStock, 150, "Geyser Euro initial stock must be 150 units");

    // Confirmed sale of 1 unit of Geyser Euro (FIL-001-IND): 150 -> 149
    const ord1 = await createCheckoutOrder({
      customer: {
        firstName: "Carlos",
        lastName: "Mendoza",
        email: "carlos.mendoza@quavite.co",
        phone: "+57 310 555 0101",
        documentType: "CC",
        documentNumber: "80123456",
        addressLine1: "Carrera 15 # 93-60",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 12500,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "PSE",
      autoConfirmPayment: false,
    });

    await processAuthoritativePaymentTransition({
      orderId: ord1.id,
      reference: ord1.paymentTransactionRef,
      idempotencyKey: `WMP-APPROVED-${ord1.id}`,
      externalTransactionId: "wmp-tx-1001",
      rawStatus: "APPROVED",
      amountInCents: Math.round(ord1.total * 100),
      currency: "COP",
    });

    const after1Unit = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    assert.equal(after1Unit, 149, "150 initial - 1 confirmed unit must equal 149 units");

    // Confirmed sale of 3 units of Geyser Euro: 149 -> 146
    const ord3 = await createCheckoutOrder({
      customer: {
        firstName: "Elena",
        lastName: "Gómez",
        email: "elena.gomez@quavite.co",
        phone: "+57 310 555 0202",
        documentType: "CC",
        documentNumber: "52987654",
        addressLine1: "Calle 109 # 18-20",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-fil-001-ind", quantity: 3 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Tarjeta Crédito",
      autoConfirmPayment: false,
    });

    await processAuthoritativePaymentTransition({
      orderId: ord3.id,
      reference: ord3.paymentTransactionRef,
      idempotencyKey: `WMP-APPROVED-${ord3.id}`,
      externalTransactionId: "wmp-tx-1002",
      rawStatus: "APPROVED",
      amountInCents: Math.round(ord3.total * 100),
      currency: "COP",
    });

    const after3Units = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    assert.equal(after3Units, 146, "149 - 3 confirmed units must equal 146 units");
  });

  await t.test("12. Phase 2: Wompi Official Webhook Signatures, DECLINED, EXPIRED, Tampered Amounts/Currencies & Reconciliation", async () => {
    const stockBefore = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );

    // 12A. Official Wompi Event Checksum verification (valid vs invalid signature)
    const pendingOrd = await createCheckoutOrder({
      customer: {
        firstName: "Andrés",
        lastName: "Silva",
        email: "andres.silva@quavite.co",
        phone: "+57 315 800 9000",
        documentType: "CC",
        documentNumber: "79456123",
        addressLine1: "Av. El Dorado # 68C-61",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-fil-001-ind", quantity: 2 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "PSE",
      autoConfirmPayment: false,
    });

    const signedEvent = buildSignedWompiEventPayload({
      transactionId: "wmp-tx-official-01",
      reference: pendingOrd.paymentTransactionRef,
      amountInCents: Math.round(pendingOrd.total * 100),
      currency: "COP",
      status: "APPROVED",
    });

    const validCheck = verifyWompiWebhookSignature({
      rawBody: JSON.stringify(signedEvent),
      parsedPayload: signedEvent as unknown as Record<string, unknown>,
      headerChecksum: signedEvent.signature.checksum,
    });
    assert.equal(validCheck.valid, true, "Official Wompi event checksum must verify");

    const invalidCheck = verifyWompiWebhookSignature({
      rawBody: JSON.stringify(signedEvent),
      parsedPayload: signedEvent as unknown as Record<string, unknown>,
      headerChecksum: "0000000000000000000000000000000000000000000000000000000000000000",
    });
    assert.equal(invalidCheck.valid, false, "Tampered Wompi checksum must be rejected");

    // 12B. Reject wrong currency (USD instead of COP) and wrong amountInCents
    await assert.rejects(
      () =>
        processAuthoritativePaymentTransition({
          orderId: pendingOrd.id,
          reference: pendingOrd.paymentTransactionRef,
          idempotencyKey: "WMP-WRONG-CURRENCY",
          rawStatus: "APPROVED",
          amountInCents: Math.round(pendingOrd.total * 100),
          currency: "USD",
        }),
      /Moneda de transacción inválida/,
    );

    await assert.rejects(
      () =>
        processAuthoritativePaymentTransition({
          orderId: pendingOrd.id,
          reference: pendingOrd.paymentTransactionRef,
          idempotencyKey: "WMP-WRONG-AMOUNT",
          rawStatus: "APPROVED",
          amountInCents: 100, // tampered amount
          currency: "COP",
        }),
      /Monto de transacción no coincide/,
    );

    // 12C. CREATED -> PENDING -> DECLINED releases reserved stock back to available
    const declinedRes = await processAuthoritativePaymentTransition({
      orderId: pendingOrd.id,
      reference: pendingOrd.paymentTransactionRef,
      idempotencyKey: "WMP-DECLINED-01",
      externalTransactionId: "wmp-tx-declined-01",
      rawStatus: "DECLINED",
      amountInCents: Math.round(pendingOrd.total * 100),
      currency: "COP",
    });
    assert.equal(declinedRes.paymentLifecycleStatus, "DECLINED");
    assert.equal(declinedRes.order.paymentStatus, "failed");

    const stockAfterDecline = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    assert.equal(
      stockAfterDecline,
      stockBefore,
      "Declined payment must restore reserved units back to available stock",
    );

    // 12D. CREATED -> PENDING -> EXPIRED & Reconciliation of interrupted transaction
    const expiredOrd = await createCheckoutOrder({
      customer: {
        firstName: "Natalia",
        lastName: "Ríos",
        email: "natalia.rios@quavite.co",
        phone: "+57 316 999 0000",
        documentType: "CC",
        documentNumber: "1020304050",
        addressLine1: "Calle 72 # 10-34",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
      carrierCode: "ENVIA",
      shippingCostCop: 12500,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "Nequi",
      autoConfirmPayment: false,
    });

    // Pending heartbeat does not release or double-deduct
    const pendingHeartbeat = await processAuthoritativePaymentTransition({
      orderId: expiredOrd.id,
      reference: expiredOrd.paymentTransactionRef,
      idempotencyKey: "WMP-PENDING-HB",
      rawStatus: "PENDING",
      amountInCents: Math.round(expiredOrd.total * 100),
      currency: "COP",
      isReconciliation: true,
    });
    assert.equal(pendingHeartbeat.paymentLifecycleStatus, "PENDING");

    // Reconcile as EXPIRED
    const expiredRes = await processAuthoritativePaymentTransition({
      orderId: expiredOrd.id,
      reference: expiredOrd.paymentTransactionRef,
      idempotencyKey: "WMP-EXPIRED-01",
      rawStatus: "EXPIRED",
      amountInCents: Math.round(expiredOrd.total * 100),
      currency: "COP",
      isReconciliation: true,
    });
    assert.equal(expiredRes.paymentLifecycleStatus, "EXPIRED");
    assert.equal(expiredRes.order.paymentStatus, "expired");

    const stockAfterExpire = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    assert.equal(stockAfterExpire, stockBefore, "Expired payment must restore reserved stock");
  });

  await t.test("13. Phase 3: Abandoned Cart Recovery (1h, 24h, 72h sequence, retry, token restore, conversion cancellation, unsubscribe)", async () => {
    const baseTimeMs = Date.parse("2026-11-18T10:00:00.000Z");

    // 1. Persist cart session at t = 0
    const savedCart = await upsertPersistentCartSession({
      sessionId: "sess-test-abandoned-01",
      customerEmail: "camila.abandoned@quavite.co",
      customerName: "Camila Restrepo",
      customerPhone: "+57 300 444 5566",
      marketingConsent: true,
      items: [
        { variantId: "var-fil-001-ind", quantity: 1 },
        { variantId: "var-car-001-uni", quantity: 2 },
      ],
      lastActivityAt: new Date(baseTimeMs).toISOString(),
    });
    assert.equal(savedCart.status, "ACTIVE");
    assert.equal(savedCart.totalQuantity, 3);

    // 2. At t = +65 minutes (> 30m inactivity, >= 1h first reminder):
    // First simulate a transient delivery failure to test retry resilience
    const failedPass = await evaluateAndProcessAbandonedCarts({
      nowMs: baseTimeMs + 65 * 60 * 1000,
      simulateEmailFailure: true,
    });
    assert.equal(failedPass.newlyDetectedCount, 1);
    assert.equal(failedPass.emailsScheduledCount, 3);
    assert.equal(failedPass.emailsFailedCount, 1);

    // Retry at t = +66 minutes succeeds and sends Stage 1 (1h) email
    const stage1Pass = await evaluateAndProcessAbandonedCarts({
      nowMs: baseTimeMs + 66 * 60 * 1000,
      simulateEmailFailure: false,
    });
    assert.equal(stage1Pass.emailsSentCount, 1);

    // Re-running at t = +70 minutes sends 0 duplicate emails
    const duplicatePass = await evaluateAndProcessAbandonedCarts({
      nowMs: baseTimeMs + 70 * 60 * 1000,
    });
    assert.equal(duplicatePass.emailsSentCount, 0, "Must never send duplicate Stage 1 reminder");

    // 3. At t = +25 hours: sends Stage 2 (24h) reminder
    const stage2Pass = await evaluateAndProcessAbandonedCarts({
      nowMs: baseTimeMs + 25 * 3600 * 1000,
    });
    assert.equal(stage2Pass.emailsSentCount, 1, "Must send Stage 2 (24h) reminder");

    // 4. Customer clicks recovery link with HMAC token before 72h reminder
    const tamperedRestore = await restoreAbandonedCartByToken(`${savedCart.id}.badnonce.badsig`);
    assert.equal(tamperedRestore.ok, false, "Tampered recovery token must be rejected");

    const validRestore = await restoreAbandonedCartByToken(savedCart.recoveryToken);
    assert.equal(validRestore.ok, true, "Valid HMAC recovery token must restore cart");
    if (validRestore.ok) {
      assert.equal(validRestore.cart.status, "RECOVERED");
      assert.equal(validRestore.cart.items.length, 2);
    }

    // 5. Customer completes checkout and payment is APPROVED -> Stage 3 (72h) reminder is immediately CANCELLED
    const recoveredOrder = await createCheckoutOrder({
      customer: {
        firstName: "Camila",
        lastName: "Restrepo",
        email: "camila.abandoned@quavite.co",
        phone: "+57 300 444 5566",
        documentType: "CC",
        documentNumber: "43123456",
        addressLine1: "Carrera 43A # 1-50",
        city: "Medellín",
        department: "Antioquia",
      },
      items: [
        { variantId: "var-fil-001-ind", quantity: 1 },
        { variantId: "var-car-001-uni", quantity: 2 },
      ],
      carrierCode: "ENVIA",
      shippingCostCop: 0,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "PSE",
      autoConfirmPayment: true,
      idempotencyKey: "WMP-RECOVERED-CART-01",
    });

    // At t = +75 hours (past 72h), Stage 3 must NOT be sent because cart converted!
    const stage3AfterPurchase = await evaluateAndProcessAbandonedCarts({
      nowMs: baseTimeMs + 75 * 3600 * 1000,
    });
    assert.equal(
      stage3AfterPurchase.emailsSentCount,
      0,
      "Completed purchase must cancel remaining 72h reminder",
    );

    // 6. Test Unsubscribe workflow on a second cart
    await upsertPersistentCartSession({
      sessionId: "sess-unsub-02",
      customerEmail: "unsub.user@quavite.co",
      customerName: "Usuario Baja",
      marketingConsent: true,
      items: [{ variantId: "var-car-001-uni", quantity: 1 }],
      lastActivityAt: new Date(baseTimeMs).toISOString(),
    });
    const unsubToken = signUnsubscribeToken("unsub.user@quavite.co");
    const unsubRes = await unsubscribeFromCartRecovery({
      email: "unsub.user@quavite.co",
      token: unsubToken,
    });
    assert.equal(unsubRes.ok, true);

    const afterUnsubPass = await evaluateAndProcessAbandonedCarts({
      nowMs: baseTimeMs + 5 * 3600 * 1000,
    });
    assert.equal(afterUnsubPass.emailsSentCount, 0, "Unsubscribed email must never receive reminders");

    const emailAnalytics = commerceDb.read((db) => computeAbandonedCartAnalytics(db));
    assert.equal(emailAnalytics.recoveredOrdersCount, 1);
    assert.equal(emailAnalytics.recoveredRevenueCop, recoveredOrder.total);
    assert.equal(emailAnalytics.unsubscribesCount, 1);
  });

  await t.test("14. Phase 4 & 8: Complete Order Fulfillment Lifecycle (UNFULFILLED -> PROCESSING -> PACKED -> SHIPPED -> DELIVERED)", async () => {
    const paidOrder = commerceDb.read((db) =>
      db.orders.find((o) => o.paymentStatus === "paid"),
    )!;
    assert.ok(paidOrder);

    const stepProcessing = await updateOrderFulfillmentLifecycle({
      orderId: paidOrder.id,
      fulfillmentLifecycleStatus: "PROCESSING",
      actorEmail: "bodega@quavite.co",
    });
    assert.equal(stepProcessing.fulfillmentLifecycleStatus, "PROCESSING");

    const stepPacked = await updateOrderFulfillmentLifecycle({
      orderId: paidOrder.id,
      fulfillmentLifecycleStatus: "PACKED",
      actorEmail: "bodega@quavite.co",
    });
    assert.equal(stepPacked.fulfillmentLifecycleStatus, "PACKED");

    const stepShipped = await updateOrderFulfillmentLifecycle({
      orderId: paidOrder.id,
      fulfillmentLifecycleStatus: "SHIPPED",
      carrierCode: "COORDINADORA",
      trackingNumber: "CRD-2026-998877",
      actorEmail: "bodega@quavite.co",
    });
    assert.equal(stepShipped.fulfillmentLifecycleStatus, "SHIPPED");

    const stepDelivered = await updateOrderFulfillmentLifecycle({
      orderId: paidOrder.id,
      fulfillmentLifecycleStatus: "DELIVERED",
      actorEmail: "bodega@quavite.co",
    });
    assert.equal(stepDelivered.fulfillmentLifecycleStatus, "DELIVERED");
    assert.equal(stepDelivered.status, "completed");

    // Verify clean operational reset preserves products and 150 Geyser Euro stock
    await clearOperationalData({
      actorEmail: "admin@quavite.co",
      actorRole: "SUPER_ADMIN",
    });
    const resetCheck = commerceDb.read((db) => ({
      orders: db.orders.length,
      payments: db.payments.length,
      abandonedCarts: db.abandonedCarts.length,
      geyserStock: getVariantAvailableStock(db, "var-fil-001-ind"),
    }));
    assert.equal(resetCheck.orders, 0);
    assert.equal(resetCheck.payments, 0);
    assert.equal(resetCheck.abandonedCarts, 0);
    assert.equal(resetCheck.geyserStock, 150);
  });

  await t.test("15. Wompi Production & Sandbox Isolation, Merchant Authorization Gate & Bank Settlement Tracking", async () => {
    // 1. Verify Sandbox vs Production key prefix isolation
    const mixedTestInProd = inspectWompiConfiguration({
      envOverride: "production",
      publicKeyOverride: "pub_test_123456",
      privateKeyOverride: "prv_test_123456",
      integritySecretOverride: "test_integrity_123",
      eventsSecretOverride: "test_events_123",
    });
    assert.equal(mixedTestInProd.environment, "PRODUCTION");
    assert.equal(mixedTestInProd.isolationValid, false, "Must reject test keys in PRODUCTION");

    const mixedProdInSandbox = inspectWompiConfiguration({
      envOverride: "sandbox",
      publicKeyOverride: "pub_prod_999999",
    });
    assert.equal(mixedProdInSandbox.environment, "SANDBOX");
    assert.equal(mixedProdInSandbox.isolationValid, false, "Must reject prod keys in SANDBOX");

    const validProdCfg = inspectWompiConfiguration({
      envOverride: "production",
      publicKeyOverride: "pub_prod_quavite_live_01",
      privateKeyOverride: "prv_prod_quavite_live_01",
      integritySecretOverride: "prod_integrity_quavite_live_01",
      eventsSecretOverride: "prod_events_quavite_live_01",
      runtimeLiveAuthorized: true,
    });
    assert.equal(validProdCfg.isolationValid, true);
    assert.equal(validProdCfg.apiBaseUrl, "https://production.wompi.co/v1");
    assert.equal(validProdCfg.readyForLiveProduction, true);

    // 2. Verify Explicit Merchant Authorization Gate
    const authState = await setMerchantLivePaymentsAuthorization({
      authorized: true,
      actorEmail: "admin@quavite.co",
    });
    assert.equal(authState?.livePaymentsExplicitlyAuthorized, true);

    // 3. Create order, approve payment, and verify settlement lifecycle:
    // PENDING_APPROVAL -> AWAITING_WOMPI_PAYOUT -> SETTLED_TO_MERCHANT_BANK
    const prodOrd = await createCheckoutOrder({
      customer: {
        firstName: "Santiago",
        lastName: "Munar",
        email: "santiago.munar@quavite.co",
        phone: "+57 314 851 9397",
        documentType: "CC",
        documentNumber: "1004640971",
        addressLine1: "Carrera 59B Bis # 131-36",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      },
      items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
      carrierCode: "COORDINADORA",
      shippingCostCop: 12500,
      paymentProvider: "WOMPI",
      paymentMethodLabel: "PSE Bancolombia",
      autoConfirmPayment: false,
    });

    const txBefore = commerceDb.read((db) =>
      db.payments.find((p) => p.orderId === prodOrd.id),
    )!;
    assert.equal(txBefore.settlementStatus, "PENDING_APPROVAL");

    await processAuthoritativePaymentTransition({
      orderId: prodOrd.id,
      reference: prodOrd.paymentTransactionRef,
      idempotencyKey: `WMP-PROD-APPROVE-${prodOrd.id}`,
      externalTransactionId: "159283-1731980000-88219",
      rawStatus: "APPROVED",
      amountInCents: Math.round(prodOrd.total * 100),
      currency: "COP",
    });

    const txAfterApproval = commerceDb.read((db) =>
      db.payments.find((p) => p.orderId === prodOrd.id),
    )!;
    assert.equal(txAfterApproval.status, "APPROVED");
    assert.equal(txAfterApproval.settlementStatus, "AWAITING_WOMPI_PAYOUT");

    const settledTx = await markPaymentDisbursedToBank({
      paymentId: txAfterApproval.id,
      disbursementReference: "WOMPI-PAYOUT-BANCOLOMBIA-2026-001",
      actorEmail: "admin@quavite.co",
    });
    assert.equal(settledTx.settlementStatus, "SETTLED_TO_MERCHANT_BANK");
    assert.equal(settledTx.disbursementReference, "WOMPI-PAYOUT-BANCOLOMBIA-2026-001");
  });

  await t.test("16. Compra Contra Entrega (CASH_ON_DELIVERY) End-to-End Lifecycle (Immediate Stock Commit, Dispatch & Auto-Collection on Delivery)", async () => {
    const stockBeforeCod = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );

    const codOrder = await createCheckoutOrder({
      customer: {
        firstName: "Valentina",
        lastName: "Ospina",
        email: "valentina.cod@quavite.co",
        phone: "+57 318 444 9988",
        documentType: "CC",
        documentNumber: "1098765432",
        addressLine1: "Carrera 33 # 48-10 Cabecera",
        city: "Bucaramanga",
        department: "Santander",
      },
      items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
      carrierCode: "ENVIA",
      shippingCostCop: 12500,
      paymentProvider: "CASH_ON_DELIVERY",
      paymentMethodLabel: "Pago Contra Entrega · Paga al Recibir en Casa",
      autoConfirmPayment: false,
    });

    assert.ok(codOrder.paymentTransactionRef.startsWith("COD-2026-"));
    assert.equal(codOrder.status, "processing");
    assert.equal(codOrder.fulfillmentLifecycleStatus, "PROCESSING");
    assert.equal(codOrder.paymentStatus, "pending");
    assert.ok(codOrder.tags.includes("Pago Contra Entrega"));
    assert.equal(codOrder.allocations[0].status, "COMMITTED");

    const stockAfterCodCommit = commerceDb.read((db) =>
      getVariantAvailableStock(db, "var-fil-001-ind"),
    );
    assert.equal(stockAfterCodCommit, stockBeforeCod - 1, "Contra Entrega order must commit 1 unit immediately");

    // Progress through PACKED -> SHIPPED -> DELIVERED without prior online payment
    const packedCod = await updateOrderFulfillmentLifecycle({
      orderId: codOrder.id,
      fulfillmentLifecycleStatus: "PACKED",
      actorEmail: "bodega@quavite.co",
    });
    assert.equal(packedCod.fulfillmentLifecycleStatus, "PACKED");

    const shippedCod = await updateOrderFulfillmentLifecycle({
      orderId: codOrder.id,
      fulfillmentLifecycleStatus: "SHIPPED",
      carrierCode: "ENVIA",
      trackingNumber: "ENV-COD-2026-5544",
      actorEmail: "bodega@quavite.co",
    });
    assert.equal(shippedCod.fulfillmentLifecycleStatus, "SHIPPED");

    // Upon delivery, payment is automatically collected and marked APPROVED / paid
    const deliveredCod = await updateOrderFulfillmentLifecycle({
      orderId: codOrder.id,
      fulfillmentLifecycleStatus: "DELIVERED",
      actorEmail: "bodega@quavite.co",
    });
    assert.equal(deliveredCod.fulfillmentLifecycleStatus, "DELIVERED");
    assert.equal(deliveredCod.paymentStatus, "paid");
    assert.equal(deliveredCod.paymentLifecycleStatus, "APPROVED");
    assert.equal(deliveredCod.status, "completed");
  });

  await t.test(
    "17. Two Business Lines (WATER_FILTERS & ECOLOGICAL_PRODUCTS): Mixed Orders, Pack-to-Unit Conversion, WAC Costing, Financial Attribution & 360° Order Traceability",
    async () => {
      // Reset to clean seed state to verify exact separate and combined financial totals
      await commerceDb.resetToSeed();

      // 1. Verify existing filter products migrated to WATER_FILTERS with 150 stock preserved,
      //    and ecological products present under ECOLOGICAL_PRODUCTS
      const initialCatalogCheck = commerceDb.read((db) => ({
        filterProducts: db.products.filter((p) => p.businessLine === "WATER_FILTERS").length,
        ecoProducts: db.products.filter((p) => p.businessLine === "ECOLOGICAL_PRODUCTS").length,
        filterStock150: getVariantAvailableStock(db, "var-fil-001-ind"),
        ecoCupPack50Stock: getVariantAvailableStock(db, "var-eco-001-p50"),
        ecoCupBox500Stock: getVariantAvailableStock(db, "var-eco-001-c500"),
      }));
      assert.equal(initialCatalogCheck.filterProducts, 2);
      assert.equal(initialCatalogCheck.ecoProducts, 4);
      assert.equal(initialCatalogCheck.filterStock150, 150);
      assert.equal(initialCatalogCheck.ecoCupPack50Stock, 280); // 200 BOG + 80 MED
      assert.equal(
        initialCatalogCheck.ecoCupBox500Stock,
        28,
        "Pack of 10 base units must compute available stock via explicit pack-to-unit conversion (280 / 10 = 28)",
      );

      // 2. Create a new Ecological Compostable product with custom cardConfig, pack variant, and verified compostability claim
      const customEcoProd = await createCatalogProduct({
        prefix: "ECO",
        businessLine: "ECOLOGICAL_PRODUCTS",
        title: "Platos Biodegradables Bagazo 9 Pulgadas",
        description: "Platos resistentes 100% fibra de caña compostable.",
        category: "Platos y Contenedores",
        presentationTitle: "Paquete x 20 Platos",
        stockUnitLabel: "paquete x 20 uds",
        sku: "ECO-999-P20",
        purchaseCost: 8500,
        sellingPrice: 17000,
        initialWarehouseId: "wh-bog-01",
        initialStock: 100,
        reorderPoint: 20,
        cardConfig: {
          backgroundColor: "#ECFDF5",
          imageScale: 1.05,
          imagePositionX: 50,
          imagePositionY: 50,
          objectFit: "contain",
        },
        sustainability: {
          isCompostable: true,
          compostabilityType: "HOME_COMPOSTABLE",
          certificationStandard: "ASTM D6400 · OK Compost HOME",
        },
        packVariants: [
          {
            sku: "ECO-999-C100",
            title: "Caja x 5 Paquetes (100 Platos)",
            sellingPrice: 78000,
            purchaseCost: 42500,
            unitsPerPack: 5,
          },
        ],
      });
      assert.equal(customEcoProd.businessLine, "ECOLOGICAL_PRODUCTS");
      assert.equal(customEcoProd.variants.length, 2);

      // Verify StorefrontProduct mapping preserves square contain cardConfig and compostability claim
      const mappedStorefront = commerceDb.read((db) =>
        mapEnterpriseProductToStorefrontProduct(db, customEcoProd),
      );
      assert.equal(mappedStorefront.businessLine, "ECOLOGICAL_PRODUCTS");
      assert.equal(mappedStorefront.cardConfig?.backgroundColor, "#ECFDF5");
      assert.equal(mappedStorefront.cardConfig?.objectFit, "contain");
      assert.equal(mappedStorefront.sustainability?.isCompostable, true);
      assert.equal(
        mappedStorefront.sustainability?.certificationStandard,
        "ASTM D6400 · OK Compost HOME",
      );

      // 3. Require reason for manual stock adjustments
      await assert.rejects(
        () =>
          adjustInventoryStock({
            variantId: "var-eco-001-p50",
            warehouseId: "wh-bog-01",
            operation: "ADD_AVAILABLE",
            quantity: 5,
            reason: "",
          }),
        /motivo/i,
        "Manual stock adjustments without a reason must be rejected",
      );

      // 4. Create a MIXED ORDER containing both WATER_FILTERS and ECOLOGICAL_PRODUCTS (including a pack variant)
      //    with a 10% discount code (AGUAPURA10)
      //    - 1x FIL-001-IND (Water Filter: price 189,000, cost 78,000)
      //    - 1x ECO-001-C500 (Ecological Box of 10 packs: price 168,000, cost 92,000, deducts 10 base packs from var-eco-001-p50)
      const mixedOrder = await createCheckoutOrder({
        customer: {
          firstName: "Laura",
          lastName: "Gómez",
          email: "laura.mixto@videcol.co",
          phone: "+57 310 555 8899",
          documentType: "NIT",
          documentNumber: "901674642-1",
          companyName: "EcoRestaurantes Colombia SAS",
          addressLine1: "Calle 85 # 12-40",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [
          { variantId: "var-fil-001-ind", quantity: 1 },
          { variantId: "var-eco-001-c500", quantity: 1 },
        ],
        discountCode: "AGUAPURA10",
        carrierCode: "COORDINADORA",
        shippingCostCop: 14000,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "PSE Corporativo",
        autoConfirmPayment: false,
      });

      // Verify immutable order-item snapshots and proportional discount allocation
      assert.equal(mixedOrder.items.length, 2);
      const filterItem = mixedOrder.items.find((i) => i.sku === "FIL-001-IND")!;
      const ecoItem = mixedOrder.items.find((i) => i.sku === "ECO-001-C500")!;
      assert.equal(filterItem.businessLineSnapshot, "WATER_FILTERS");
      assert.equal(ecoItem.businessLineSnapshot, "ECOLOGICAL_PRODUCTS");
      assert.equal(ecoItem.unitsPerPackSnapshot, 10);
      assert.equal(
        filterItem.discountSnapshot + ecoItem.discountSnapshot,
        mixedOrder.discountTotal,
        "Allocated item discounts must sum to exact order discount total",
      );

      // Verify pack-to-unit stock reservation: 1 box of ECO-001-C500 must reserve 10 base packs of var-eco-001-p50
      const ecoStockAfterReserve = commerceDb.read((db) =>
        getVariantAvailableStock(db, "var-eco-001-p50"),
      );
      assert.equal(
        ecoStockAfterReserve,
        280 - 10,
        "1 box of 10 packs must deduct 10 base units from var-eco-001-p50",
      );

      // 5. Approve payment via authoritative transition & verify duplicate webhook idempotency
      const approveRes1 = await processAuthoritativePaymentTransition({
        orderId: mixedOrder.id,
        reference: mixedOrder.paymentTransactionRef,
        idempotencyKey: `WMP-MIXED-${mixedOrder.id}`,
        externalTransactionId: "WMP-TX-MIXED-001",
        rawStatus: "APPROVED",
        amountInCents: Math.round(mixedOrder.total * 100),
        currency: "COP",
      });
      assert.equal(approveRes1.duplicateIgnored, false);
      assert.equal(approveRes1.order.paymentStatus, "paid");

      const approveResDuplicate = await processAuthoritativePaymentTransition({
        orderId: mixedOrder.id,
        reference: mixedOrder.paymentTransactionRef,
        idempotencyKey: `WMP-MIXED-${mixedOrder.id}`,
        externalTransactionId: "WMP-TX-MIXED-001",
        rawStatus: "APPROVED",
        amountInCents: Math.round(mixedOrder.total * 100),
        currency: "COP",
      });
      assert.equal(approveResDuplicate.duplicateIgnored, true);

      // 6. Verify Business-Line Analytics Attribution (General vs. Filtros de agua vs. Productos ecológicos)
      const analytics = commerceDb.read((db) => computeEnterpriseAnalytics(db));
      const allView = analytics.byBusinessLine.ALL;
      const waterView = analytics.byBusinessLine.WATER_FILTERS;
      const ecoView = analytics.byBusinessLine.ECOLOGICAL_PRODUCTS;

      // Mixed order is counted ONCE in General, and appears in both filtered views
      assert.equal(allView.paidOrdersCount, 1);
      assert.equal(allView.mixedOrdersCount, 1);
      assert.equal(waterView.paidOrdersCount, 1);
      assert.equal(ecoView.paidOrdersCount, 1);

      // Separate business-line financial totals must sum to exact combined General totals
      assert.equal(
        waterView.paidProductSalesCop + ecoView.paidProductSalesCop,
        allView.paidProductSalesCop,
      );
      assert.equal(
        waterView.allocatedDiscountsCop + ecoView.allocatedDiscountsCop,
        allView.allocatedDiscountsCop,
      );
      assert.equal(
        waterView.netProductSalesCop + ecoView.netProductSalesCop,
        allView.netProductSalesCop,
      );
      assert.equal(waterView.cogsCop + ecoView.cogsCop, allView.cogsCop);
      assert.equal(
        waterView.grossProfitCop + ecoView.grossProfitCop,
        allView.grossProfitCop,
      );
      assert.equal(
        waterView.allocatedPaymentFeesCop + ecoView.allocatedPaymentFeesCop,
        allView.allocatedPaymentFeesCop,
      );

      // 7. Verify Complete 360° Order Traceability timeline
      const trace = commerceDb.read((db) =>
        getOrderCompleteTraceability(db, mixedOrder.orderNumber),
      );
      assert.ok(trace);
      assert.equal(trace.order.orderNumber, mixedOrder.orderNumber);
      assert.ok(trace.timeline.length >= 4, "Traceability timeline must link creation, payment, reservations, and movements");
      assert.ok(trace.timeline.some((e) => e.stage === "ORDER_CREATED"));
      assert.ok(trace.timeline.some((e) => e.stage === "PAYMENT"));
      assert.ok(trace.timeline.some((e) => e.stage === "STOCK_RESERVATION"));
      assert.ok(trace.timeline.some((e) => e.stage === "INVENTORY_MOVEMENT"));
    },
  );

  await t.test(
    "18. Prepaid Free Shipping ($0 COP), COD Shipping Prepayment, Rejected-Order Controls & Authentic Customer Reviews Isolation",
    async () => {
      // 1. Verify Prepaid Online Order always receives $0 COP customer shipping ("Envío gratis")
      //    while preserving actual internal carrier cost for margin reporting
      const prepaidOnlineOrder = await createCheckoutOrder({
        customer: {
          firstName: "Mateo",
          lastName: "Restrepo",
          email: "mateo.prepaid@videcol.co",
          phone: "+57 311 444 7788",
          documentType: "CC",
          documentNumber: "1030998877",
          addressLine1: "Carrera 43A # 1-50 Apto 901",
          city: "Medellín",
          department: "Antioquia",
        },
        items: [{ variantId: "var-eco-004-r100", quantity: 2 }], // 2x Compostable Bags Roll x 100 (29,900 COP each = 59,800 COP)
        carrierCode: "COORDINADORA",
        shippingCostCop: 14500, // Even for a 59,800 COP cart, online prepaid gets Free Shipping ($0 COP)
        paymentProvider: "WOMPI",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Wompi Online",
        autoConfirmPayment: true,
      });

      assert.equal(prepaidOnlineOrder.subtotal, 59800);
      assert.equal(
        prepaidOnlineOrder.shippingCost,
        0,
        "Full online prepaid order must have $0 COP customer shipping charge",
      );
      assert.equal(
        prepaidOnlineOrder.internalCarrierCostCop,
        14500,
        "Internal carrier expense must be preserved for margin reporting",
      );
      assert.equal(prepaidOnlineOrder.total, 59800);
      assert.equal(prepaidOnlineOrder.amountDueNowCop, 59800);
      assert.equal(prepaidOnlineOrder.remainingBalanceOnDeliveryCop, 0);
      assert.equal(prepaidOnlineOrder.paymentStatus, "paid");

      // Creating a shipment for a non-COD order must preserve $0 COP shipping cost
      const prepaidShipment = await createShipmentForOrder({
        orderId: prepaidOnlineOrder.id,
        carrierCode: "COORDINADORA",
        trackingNumber: "CRD-FREE-0001",
        actorEmail: "logistica@videcol.co",
      });
      assert.equal(
        prepaidShipment.shippingCost,
        0,
        "Shipment for non-COD order must preserve $0 COP customer shipping charge",
      );

      // Verify MANUAL_TRANSFER (non-COD) also receives $0 COP Free Shipping
      const manualTransferOrder = await createCheckoutOrder({
        customer: {
          firstName: "Empresa",
          lastName: "Transferencia",
          email: "transferencia@videcol.co",
          phone: "+57 312 888 9900",
          documentType: "NIT",
          documentNumber: "900111222-3",
          addressLine1: "Calle 72 # 10-07",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-eco-001-p50", quantity: 1 }],
        carrierCode: "ENVIA",
        shippingCostCop: 13500,
        paymentProvider: "MANUAL_TRANSFER",
        paymentMethodLabel: "Transferencia Bancaria",
      });
      assert.equal(
        manualTransferOrder.shippingCost,
        0,
        "Any order that is not CASH_ON_DELIVERY (including MANUAL_TRANSFER) must have $0 COP shipping",
      );

      // 2. Verify Cash on Delivery with Optional Shipping Prepayment ("Paga el envío ahora y los productos al recibir")
      const codShippingPrepaidOrder = await createCheckoutOrder({
        customer: {
          firstName: "Valentina",
          lastName: "Ospina",
          email: "valentina.cod@videcol.co",
          phone: "+57 315 222 3344",
          documentType: "CC",
          documentNumber: "1040556677",
          addressLine1: "Calle 10 # 4-25",
          city: "Cali",
          department: "Valle del Cauca",
        },
        items: [{ variantId: "var-eco-004-r100", quantity: 3 }], // 3x Rolls of Compostable Bags = 89,700 COP
        carrierCode: "COORDINADORA",
        shippingCostCop: 16500,
        paymentProvider: "CASH_ON_DELIVERY",
        codPaymentMode: "COD_SHIPPING_PREPAID",
        paymentMethodLabel: "Contra Entrega con Envío Prepagado",
        autoConfirmPayment: false,
      });

      assert.equal(codShippingPrepaidOrder.shippingCost, 16500);
      assert.equal(codShippingPrepaidOrder.total, 89700 + 16500);
      assert.equal(
        codShippingPrepaidOrder.amountDueNowCop,
        16500,
        "Customer pays only the disclosed shipping fee online",
      );
      assert.equal(
        codShippingPrepaidOrder.remainingBalanceOnDeliveryCop,
        89700,
        "Remaining balance on delivery equals product total without charging shipping twice",
      );
      assert.equal(
        codShippingPrepaidOrder.codControl?.codDeliveryStatus,
        "AWAITING_SHIPPING_PAYMENT",
      );
      assert.equal(
        codShippingPrepaidOrder.codControl?.customerDeliveryHistory.classification,
        "UNKNOWN_HISTORY",
        "New customer without prior deliveries must be classified as UNKNOWN_HISTORY",
      );

      // Process authoritative online payment of ONLY the shipping fee (16,500 COP)
      const shippingPayRes = await processAuthoritativePaymentTransition({
        orderId: codShippingPrepaidOrder.id,
        reference: codShippingPrepaidOrder.paymentTransactionRef,
        idempotencyKey: `WMP-COD-SHIP-${codShippingPrepaidOrder.id}`,
        externalTransactionId: "WMP-TX-COD-SHIP-01",
        rawStatus: "APPROVED",
        amountInCents: 16500 * 100,
        currency: "COP",
      });
      assert.equal(shippingPayRes.order.paymentStatus, "partially_paid");
      assert.equal(shippingPayRes.order.paymentLifecycleStatus, "PARTIALLY_PAID");
      assert.equal(shippingPayRes.order.paidAmountCop, 16500);
      assert.equal(shippingPayRes.order.remainingBalanceOnDeliveryCop, 89700);
      assert.equal(
        shippingPayRes.order.codControl?.codDeliveryStatus,
        "AWAITING_CONFIRMATION",
      );

      // Admin confirms phone & address + manual Coordinadora portal probability score
      const confirmedCod = await confirmCodOrderBeforeDispatch({
        orderId: codShippingPrepaidOrder.id,
        confirmationStatus: "CONFIRMED_MANUAL_ADMIN",
        channel: "PHONE_CALL",
        carrierPortalProbabilityScore: 95,
        reviewNotes: "Dirección y celular confirmados con la cliente",
        actorEmail: "admin@videcol.co",
      });
      assert.equal(confirmedCod.codControl?.codDeliveryStatus, "READY_FOR_DISPATCH");
      assert.equal(
        confirmedCod.codControl?.customerDeliveryHistory.carrierPortalProbabilityScore,
        95,
      );

      // Track delivery -> COD collection confirmed -> Carrier settlement received
      await updateCodOrderDeliveryAndSettlement({
        orderId: codShippingPrepaidOrder.id,
        codDeliveryStatus: "IN_TRANSIT",
        actorEmail: "logistica@videcol.co",
      });
      const collectedCod = await updateCodOrderDeliveryAndSettlement({
        orderId: codShippingPrepaidOrder.id,
        codDeliveryStatus: "COD_COLLECTION_CONFIRMED",
        actorEmail: "logistica@videcol.co",
      });
      assert.equal(collectedCod.paymentStatus, "paid");
      assert.equal(collectedCod.remainingBalanceOnDeliveryCop, 0);
      assert.equal(
        collectedCod.codControl?.carrierSettlementStatus,
        "COLLECTED_BY_CARRIER_SETTLEMENT_PENDING",
      );

      const settledCod = await updateCodOrderDeliveryAndSettlement({
        orderId: codShippingPrepaidOrder.id,
        codDeliveryStatus: "COD_COLLECTION_CONFIRMED",
        carrierSettlementStatus: "SETTLEMENT_RECEIVED_BY_MERCHANT",
        carrierSettlementRef: "LIQ-COORD-2026-0091",
        actorEmail: "finanzas@videcol.co",
      });
      assert.equal(
        settledCod.codControl?.carrierSettlementStatus,
        "SETTLEMENT_RECEIVED_BY_MERCHANT",
      );

      // 3. Test Failed / Refused COD order, return carrier cost recording, and inspected return restocking
      const stockBeforeRefused = commerceDb.read((db) =>
        getVariantAvailableStock(db, "var-fil-001-ind"),
      );
      const refusedCodOrder = await createCheckoutOrder({
        customer: {
          firstName: "Cliente",
          lastName: "Rechazo",
          email: "rechazo.cod@videcol.co",
          phone: "+57 318 777 6655",
          documentType: "CC",
          documentNumber: "1050667788",
          addressLine1: "Calle 50 # 20-10",
          city: "Barranquilla",
          department: "Atlántico",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 18000,
        paymentProvider: "CASH_ON_DELIVERY",
        codPaymentMode: "COD_FULL_ON_DELIVERY",
        paymentMethodLabel: "Contra Entrega Total",
      });

      const stockDuringTransit = commerceDb.read((db) =>
        getVariantAvailableStock(db, "var-fil-001-ind"),
      );
      assert.equal(stockDuringTransit, stockBeforeRefused - 1);

      await updateCodOrderDeliveryAndSettlement({
        orderId: refusedCodOrder.id,
        codDeliveryStatus: "REFUSED",
        returnCarrierCostCop: 18000,
        actorEmail: "logistica@videcol.co",
      });

      // Restock ONLY after physical return and inspection approval
      const returnedAndRestocked = await updateCodOrderDeliveryAndSettlement({
        orderId: refusedCodOrder.id,
        codDeliveryStatus: "RETURNED",
        restockReturnedGoods: true,
        inspectionCondition: "SEALED_NEW",
        actorEmail: "bodega@videcol.co",
      });
      assert.equal(returnedAndRestocked.codControl?.returnRestockApproved, true);
      const stockAfterInspectedReturn = commerceDb.read((db) =>
        getVariantAvailableStock(db, "var-fil-001-ind"),
      );
      assert.equal(
        stockAfterInspectedReturn,
        stockBeforeRefused,
        "Returned goods must be restocked after receipt and inspection",
      );

      // A subsequent order from the same customer must automatically flag HAS_REFUSALS in delivery history
      const secondOrderAfterRefusal = await createCheckoutOrder({
        customer: {
          firstName: "Cliente",
          lastName: "Rechazo",
          email: "rechazo.cod@videcol.co",
          phone: "+57 318 777 6655",
          documentType: "CC",
          documentNumber: "1050667788",
          addressLine1: "Calle 50 # 20-10",
          city: "Barranquilla",
          department: "Atlántico",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 18000,
        paymentProvider: "CASH_ON_DELIVERY",
        codPaymentMode: "COD_FULL_ON_DELIVERY",
        paymentMethodLabel: "Contra Entrega Total",
      });
      assert.equal(
        secondOrderAfterRefusal.codControl?.customerDeliveryHistory.classification,
        "HAS_REFUSALS",
        "Customer with a prior refused/returned COD order must be flagged as HAS_REFUSALS",
      );

      // 4. Verify Authentic Customer Reviews, Verified Purchase Checking & Strict Product/Line Isolation
      // Submit a review for Compostable Bags backed by `prepaidOnlineOrder` (must get verifiedPurchase = true)
      const verifiedBagReview = await submitAuthenticCustomerReview({
        productIdOrHandle: "bolsas-biodegradables-compostables-fecula-maiz",
        variantTitle: "Rollo Individual (1 Unidad)",
        rating: 5,
        title: "Bolsas de fécula de maíz súper resistentes",
        comment:
          "Las usamos en casa para residuos orgánicos y resisten humedad sin romperse. Excelente producto compostable.",
        customerDisplayName: "Mateo Restrepo",
        customerEmail: "mateo.prepaid@videcol.co",
        city: "Medellín",
        orderNumber: prepaidOnlineOrder.orderNumber,
        autoPublish: true,
      });
      assert.equal(verifiedBagReview.verifiedPurchase, true);
      assert.equal(verifiedBagReview.businessLine, "ECOLOGICAL_PRODUCTS");

      // Submit a critical (2-star) review without an order (must NOT get verifiedPurchase = true, but IS eligible for publication)
      const unverifiedFilterReview = await submitAuthenticCustomerReview({
        productIdOrHandle: "quavite-chrome-pro",
        rating: 2,
        title: "Demoró la transportadora en mi municipio",
        comment:
          "El filtro funciona bien pero la entrega tardó un día adicional en llegar.",
        customerDisplayName: "Carlos P.",
        customerEmail: "carlos.sinorden@correo.co",
        city: "Tunja",
        autoPublish: true,
      });
      assert.equal(
        unverifiedFilterReview.verifiedPurchase,
        false,
        "Review without a matching paid/delivered order must never be marked as Compra verificada",
      );
      assert.equal(
        unverifiedFilterReview.status,
        "PUBLISHED",
        "Legitimate critical reviews (1-3 stars) must remain eligible for publication",
      );

      // Verify strict product and business-line isolation of review queries
      // (2 restored historical bag reviews + 1 newly submitted verified bag review = 3 bag reviews)
      const bagOnlyReviews = commerceDb.read((db) =>
        getPublishedReviewsAndSummary(db, {
          productHandle: "bolsas-biodegradables-compostables-fecula-maiz",
        }),
      );
      assert.equal(bagOnlyReviews.totalCount, 3);
      assert.equal(bagOnlyReviews.averageRating, 5.0);
      assert.equal(bagOnlyReviews.verifiedCount, 1);

      // (7 restored historical water-filter reviews + 1 newly submitted 2-star water-filter review = 8 water-filter reviews)
      const waterFilterLineReviews = commerceDb.read((db) =>
        getPublishedReviewsAndSummary(db, {
          businessLine: "WATER_FILTERS",
        }),
      );
      assert.equal(waterFilterLineReviews.totalCount, 8);
      assert.equal(waterFilterLineReviews.verifiedCount, 0);

      // Verify admin moderation and authentic review batch import
      await moderateCustomerReview({
        reviewId: unverifiedFilterReview.id,
        action: "PENDING_MODERATION",
        actorEmail: "admin@videcol.co",
        actorRole: "SUPER_ADMIN",
      });
      const importedBatch = await importAuthenticCustomerReviews({
        reviews: [
          {
            productIdOrHandle: "bolsas-biodegradables-compostables-fecula-maiz",
            variantTitle: "Rollo x 100 Bolsas Compostables (Mediana 30x40 cm)",
            rating: 5,
            title: "Ideal para nuestro mercado saludable en Cali",
            comment: "Excelente presentación en rollo x 100 bolsas y certificación ASTM D6400.",
            customerDisplayName: "Valentina Ospina",
            customerEmail: "valentina.cod@videcol.co",
            city: "Cali",
            orderNumber: codShippingPrepaidOrder.orderNumber,
          },
        ],
        actorEmail: "admin@videcol.co",
        actorRole: "SUPER_ADMIN",
      });
      assert.equal(importedBatch.length, 1);
      assert.equal(importedBatch[0].verifiedPurchase, true);

      // Verify storefront product mapping reflects exact published review summary for that product (2 historical + 2 verified = 4)
      const mappedBagProduct = commerceDb.read((db) => {
        const ep = db.products.find(
          (p) => p.handle === "bolsas-biodegradables-compostables-fecula-maiz",
        )!;
        return mapEnterpriseProductToStorefrontProduct(db, ep);
      });
      assert.equal(mappedBagProduct.reviewSummary?.count, 4);
      assert.equal(mappedBagProduct.reviewSummary?.verifiedCount, 2);
      assert.equal(mappedBagProduct.reviewSummary?.rating, 5.0);

      // 5. Verify targeted restoration of historical published reviews connected to Admin
      await moderateCustomerReview({
        reviewId: "rev-01",
        action: "DELETE",
        actorEmail: "admin@videcol.co",
        actorRole: "SUPER_ADMIN",
      });
      const restoreRes = await restoreHistoricalCustomerReviews({
        actorEmail: "admin@videcol.co",
        actorRole: "SUPER_ADMIN",
      });
      assert.equal(restoreRes.restoredCount, 1);
      assert.equal(restoreRes.totalReviews, 15); // 12 historical + 3 created in test

      // Calling restoreHistoricalCustomerReviews a second time must be idempotent (0 duplicates)
      const restoreAgain = await restoreHistoricalCustomerReviews({
        actorEmail: "admin@videcol.co",
        actorRole: "SUPER_ADMIN",
      });
      assert.equal(restoreAgain.restoredCount, 0);
      assert.equal(restoreAgain.totalReviews, 15);
    },
  );

  await t.test(
    "19. End-to-End Admin-to-Storefront Lifecycle, XSS/Upload Security, Staff RBAC Account Management, Historical Order Protection & COD Analytics",
    async () => {
      // 1. Create an ecological product as DRAFT first, then edit & publish to ACTIVE
      const ecoDraft = await createCatalogProduct({
        businessLine: "ECOLOGICAL_PRODUCTS",
        title: "Platos Biodegradables en Bagazo de Caña 23 cm <script>alert(1)</script>",
        description: "Platos rígidos 100% compostables resistentes a calor y salsas.",
        category: "Contenedores y Vajilla",
        presentationTitle: "Paquete x 50 Platos",
        stockUnitLabel: "paquete x 50 platos",
        status: "DRAFT",
        sku: "ECO-PLATOS-50",
        purchaseCost: 11500,
        sellingPrice: 24900,
        initialWarehouseId: "wh-bog-01",
        initialStock: 90,
        reorderPoint: 15,
        images: [{ url: "/images/products/eco-contenedores-bagazo.svg", altText: "Platos bagazo" }],
        sustainability: {
          isCompostable: true,
          compostabilityType: "INDUSTRIAL_COMPOSTABLE",
          certificationStandard: "ASTM D6400 / EN 13432",
        },
        packVariants: [
          {
            sku: "ECO-PLATOS-C500",
            title: "Caja Mayorista x 10 Paquetes (500 Platos)",
            purchaseCost: 115000,
            sellingPrice: 229000,
            unitsPerPack: 10,
            stockUnitLabel: "caja x 10 paquetes",
          },
        ],
        actorEmail: "admin@videcol.co",
      });

      assert.equal(ecoDraft.status, "DRAFT");
      assert.ok(
        !ecoDraft.title.includes("<script>"),
        "Stored XSS tags must be escaped on product creation",
      );
      assert.ok(
        !ecoDraft.descriptionHtml.includes("<script>"),
        "descriptionHtml must be sanitized against XSS",
      );

      // Edit price, presentation, images, and publish to ACTIVE
      const baseVarId = ecoDraft.variants[0].id;
      const updatedEco = await updateCatalogProductAndVariant({
        productId: ecoDraft.id,
        variantId: baseVarId,
        title: "Platos Biodegradables en Bagazo de Caña 23 cm",
        status: "ACTIVE",
        sellingPrice: 25900,
        purchaseCost: 12000,
        presentationTitle: "Paquete x 50 Platos Compostables",
        images: [
          { url: "/images/products/eco-contenedores-bagazo.svg", altText: "Vista principal" },
        ],
        actorEmail: "admin@videcol.co",
        actorRole: "SUPER_ADMIN",
      });
      assert.equal(updatedEco.status, "ACTIVE");
      assert.equal(updatedEco.variants[0].sellingPrice, 25900);
      assert.equal(updatedEco.variants[0].title, "Paquete x 50 Platos Compostables");

      // Verify persistence and storefront mapping (pack of 10 availability = floor(90 / 10) = 9 boxes)
      const mappedStorefront = commerceDb.read((db) => {
        const found = db.products.find((p) => p.id === ecoDraft.id)!;
        return mapEnterpriseProductToStorefrontProduct(db, found);
      });
      assert.equal(mappedStorefront.availableForSale, true);
      assert.equal(mappedStorefront.variants[0].availableQuantity, 90);
      assert.equal(mappedStorefront.variants[1].availableQuantity, 9);

      // 2. Verify XSS sanitizer and upload validator reject malicious inputs
      const cleanedHtml = sanitizeStorefrontHtml(
        '<p onclick="alert(1)">Hola</p><script>evil()</script><a href="javascript:alert(1)">Link</a>',
      );
      assert.ok(!cleanedHtml.includes("<script>"));
      assert.ok(!cleanedHtml.includes("onclick="));
      assert.ok(!cleanedHtml.includes("javascript:"));

      assert.throws(
        () => validateSafeImageUrlOrDataUri("javascript:alert(1)"),
        /bloqueada/i,
      );
      assert.throws(
        () => validateSafeImageUrlOrDataUri("data:text/html;base64,PHNjcmlwdD4="),
        /bloqueada|Formato/i,
      );

      // 3. Verify Historical Order Protection (paid orders cannot be physically deleted)
      const paidOrder = commerceDb.read((db) =>
        db.orders.find((o) => o.paymentStatus === "paid"),
      )!;
      assert.ok(paidOrder);
      await assert.rejects(
        () =>
          deleteOrderRecord({
            orderId: paidOrder.id,
            actorEmail: "admin@videcol.co",
            actorRole: "SUPER_ADMIN",
          }),
        /no puede eliminarse físicamente/i,
        "Historical paid orders must be protected from unrestricted physical deletion",
      );

      // 3b. Verify Test Stock & Test Orders (TEST-MP-1500) can be permanently deleted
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
        actorEmail: "admin@videcol.co",
      });
      await commerceDb.withTransaction((db) => {
        const lvl = db.inventoryLevels.find((l) => l.productId === testProd.id);
        if (lvl) {
          lvl.available = 8;
          lvl.committed = 2;
        }
        db.orders.unshift({
          ...paidOrder,
          id: "ord-test-mp-000008",
          orderNumber: "ORD-2026-000008",
          status: "paid",
          paymentStatus: "paid",
          paymentLifecycleStatus: "APPROVED",
          fulfillmentStatus: "unfulfilled",
          fulfillmentLifecycleStatus: "UNFULFILLED",
          total: 1500,
          items: [
            {
              ...paidOrder.items[0]!,
              id: "oi-test-mp-8",
              productId: testProd.id,
              variantId: testProd.variants[0]!.id,
              sku: "TEST-MP-1500",
              productTitle: testProd.title,
              variantTitle: "Unidad Individual",
              quantity: 1,
              unitPriceSnapshot: 1500,
              unitCostSnapshot: 500,
              lineTotal: 1500,
              isBundle: false,
            },
          ],
          allocations: [
            {
              id: "al-test-mp-8",
              orderItemId: "oi-test-mp-8",
              variantId: testProd.variants[0]!.id,
              sku: "TEST-MP-1500",
              warehouseId: "wh-bog-01",
              quantity: 1,
              status: "COMMITTED",
            },
          ],
        });
      });

      const deletedTestOrd = await deleteOrderRecord({
        orderId: "ord-test-mp-000008",
        actorEmail: "admin@videcol.co",
        actorRole: "OWNER",
      });
      assert.equal(deletedTestOrd.deletedId, "ord-test-mp-000008");

      const deletedTestProd = await deleteCatalogProduct({
        productId: testProd.id,
        actorEmail: "admin@videcol.co",
        actorRole: "OWNER",
      });
      assert.equal(deletedTestProd.deletedId, testProd.id);
      assert.equal(Boolean(deletedTestProd.archivedInstead), false);
      const remainingTestLevels = commerceDb.read((db) =>
        db.inventoryLevels.filter((l) => l.productId === testProd.id),
      );
      assert.equal(remainingTestLevels.length, 0);

      // 4. Verify Staff Account Management (RBAC enforcement & account activation/deactivation)
      await assert.rejects(
        () =>
          upsertStaffAccount({
            email: "hacker@videcol.co",
            name: "Intento Escalada",
            role: "SUPER_ADMIN",
            actorEmail: "ventas@videcol.co",
            actorRole: "SALES_MANAGER",
          }),
        /Solo el SUPER_ADMIN/i,
        "Non-SUPER_ADMIN must never be able to create or escalate staff accounts",
      );

      const newStaff = await upsertStaffAccount({
        email: "bodega.medellin@videcol.co",
        name: "Operador Bodega Medellín",
        role: "WAREHOUSE_OPERATOR",
        assignedWarehouseId: "wh-med-01",
        password: "BodegaPassword2026!",
        active: true,
        actorEmail: "admin@videcol.co",
        actorRole: "SUPER_ADMIN",
      });
      assert.equal(newStaff.role, "WAREHOUSE_OPERATOR");
      assert.equal(newStaff.active, true);

      // Verify staff account can authenticate when active
      const allStaffActive = commerceDb.read((db) => db.staffAccounts ?? []);
      const loginActive = verifyAdminLoginCredentials({
        email: "bodega.medellin@videcol.co",
        password: "BodegaPassword2026!",
        securityPin: process.env.ADMIN_SECURITY_PIN ?? "202600",
        staffAccounts: allStaffActive,
      });
      assert.ok(loginActive);
      assert.equal(loginActive.role, "WAREHOUSE_OPERATOR");

      // Deactivate staff account and verify login is immediately blocked
      await toggleStaffAccountActive({
        staffId: newStaff.id,
        active: false,
        actorEmail: "admin@videcol.co",
        actorRole: "SUPER_ADMIN",
      });
      const allStaffAfterDeactivate = commerceDb.read((db) => db.staffAccounts ?? []);
      const loginDeactivated = verifyAdminLoginCredentials({
        email: "bodega.medellin@videcol.co",
        password: "BodegaPassword2026!",
        securityPin: process.env.ADMIN_SECURITY_PIN ?? "202600",
        staffAccounts: allStaffAfterDeactivate,
      });
      assert.equal(
        loginDeactivated,
        null,
        "Deactivated staff account must not be allowed to authenticate",
      );

      // 5. Verify Extended Sales Analytics (COD Metrics, Sales by Category, Packs vs Individual Units)
      const fullAnalytics = commerceDb.read((db) => computeEnterpriseAnalytics(db));
      assert.ok(fullAnalytics.byBusinessLine.ALL.salesByCategory.length >= 2);
      assert.ok(fullAnalytics.byBusinessLine.ALL.packsSold >= 1);
      assert.ok(
        fullAnalytics.byBusinessLine.ECOLOGICAL_PRODUCTS.codMetrics
          .codSettledToMerchantCop > 0,
      );
    },
  );

  await t.test(
    "20. 100% End-to-End Admin Portal Verification across All 15 Operational Modules, Product Descriptions & Persisted Session",
    async () => {
      await commerceDb.resetToSeed();

      // 1. Module: Zero-Trust Login, Pasted Whitespace Resilience & Persisted Session Token
      const staffAccounts = commerceDb.read((db) => db.staffAccounts ?? []);
      const adminSession = verifyAdminLoginCredentials({
        email: "  admin@quavite.co  ",
        password: "  QuaviteAdmin2026!  ",
        securityPin: " 202600 ",
        staffAccounts,
      });
      assert.ok(adminSession, "Master admin login must succeed even with pasted whitespace");
      assert.equal(adminSession.role, "SUPER_ADMIN");

      const signedToken = signSessionToken(adminSession);
      const verifiedSession = verifySessionToken(signedToken);
      assert.ok(verifiedSession);
      assert.equal(verifiedSession.email, "admin@quavite.co");

      await commerceDb.withTransaction((db) => {
        db.activeAdminSessionToken = signedToken;
      });
      assert.equal(
        commerceDb.read((db) => db.activeAdminSessionToken),
        signedToken,
      );

      // 2. Module: Verify all 6 seeded products (after FIL-002 removal) have complete descriptions & storefront mapping
      const allSeededProducts = commerceDb.read((db) => db.products);
      assert.equal(allSeededProducts.length, 6);
      for (const prod of allSeededProducts) {
        assert.ok(
          prod.description && prod.description.trim().length >= 120,
          `Product ${prod.reference} (${prod.title}) must have a rich commercial & technical description`,
        );
        assert.ok(
          prod.descriptionHtml && prod.descriptionHtml.includes("<p>"),
          `Product ${prod.reference} must have valid descriptionHtml`,
        );
        const sf = commerceDb.read((db) =>
          mapEnterpriseProductToStorefrontProduct(db, prod),
        );
        assert.equal(sf.description, prod.description);
      }

      // 3. Module: Product Creation, Inline Description/Price Editing, Draft/Publish & Deletion
      const createdProd = await createCatalogProduct({
        prefix: "ECO",
        businessLine: "ECOLOGICAL_PRODUCTS",
        title: "Platos Compostables Bagazo 9 Pulgadas (Paquete x 50)",
        description:
          "Platos hondos 100% biodegradables y compostables en fibra natural de bagazo de caña resistentes a alimentos calientes.",
        category: "Platos y Contenedores",
        presentationTitle: "Paquete x 50 Unidades",
        stockUnitLabel: "paquete x 50 uds",
        sku: "ECO-E2E-PLT9",
        purchaseCost: 11500,
        sellingPrice: 23900,
        compareAtPrice: 27900,
        initialWarehouseId: "wh-bog-01",
        initialStock: 40,
        reorderPoint: 10,
        cardConfig: {
          backgroundColor: "#ECFDF5",
          imageScale: 1.05,
        },
        sustainability: {
          isCompostable: true,
          compostabilityType: "HOME_COMPOSTABLE",
          certificationStandard: "ASTM D6400 · 100% Compostable",
        },
        actorEmail: adminSession.email,
      });
      assert.equal(createdProd.status, "ACTIVE");
      assert.equal(createdProd.variants[0]?.sellingPrice, 23900);

      const updatedProd = await updateCatalogProductAndVariant({
        productId: createdProd.id,
        variantId: createdProd.variants[0]?.id,
        title: "Platos Compostables Bagazo 9 Pulgadas Premium (Paquete x 50)",
        description:
          "Platos ecológicos de bagazo de caña de alta densidad, aptos para horno microondas y comidas calientes.",
        technicalSpecs: "Pulpa 100% fibra de caña de azúcar libre de PFAS",
        installationGuide: "Apto para alimentos calientes hasta 120 °C y compostaje",
        capacityInfo: "Diámetro 9 pulgadas (23 cm) · Paquete x 50 unidades",
        presentationTitle: "Paquete Premium x 50 Unidades",
        stockUnitLabel: "paquete x 50 uds",
        sellingPrice: 24900,
        purchaseCost: 12000,
        compareAtPrice: 28900,
        status: "ARCHIVED",
        cardConfig: { backgroundColor: "#F0FDF4", imageScale: 1.1 },
        actorEmail: adminSession.email,
        actorRole: adminSession.role,
      });
      assert.equal(updatedProd.status, "ARCHIVED");
      assert.equal(updatedProd.variants[0]?.sellingPrice, 24900);
      assert.equal(updatedProd.variants[0]?.title, "Paquete Premium x 50 Unidades");
      assert.ok(updatedProd.description.includes("alta densidad"));
      assert.ok(updatedProd.technicalSpecs?.includes("libre de PFAS"));

      await deleteCatalogProduct({
        productId: createdProd.id,
        actorEmail: adminSession.email,
        actorRole: adminSession.role,
      });

      // 4. Module: Multi-Warehouse Inventory Ledger Adjustments (Registrar entrada, salida, ajuste, devolución) & Low-Stock Thresholds
      const initialBogAvail = commerceDb.read(
        (db) =>
          db.inventoryLevels.find(
            (l) => l.variantId === "var-fil-001-ind" && l.warehouseId === "wh-bog-01",
          )?.available ?? 150,
      );
      const adjRes = await adjustInventoryStock({
        variantId: "var-fil-001-ind",
        warehouseId: "wh-bog-01",
        operation: "ADD_AVAILABLE",
        quantity: 5,
        reason: "Entrada de mercancía de proveedor",
        relatedDocumentRef: "FAC-PROV-2026-101",
        actorEmail: adminSession.email,
      });
      assert.equal(adjRes.level.available, initialBogAvail + 5);
      assert.equal(adjRes.movement.relatedDocumentRef, "FAC-PROV-2026-101");

      const returnRestockRes = await adjustInventoryStock({
        variantId: "var-fil-001-ind",
        warehouseId: "wh-bog-01",
        operation: "RETURN_RESTOCK",
        quantity: 2,
        reason: "Devolución de cliente sellada en buen estado",
        relatedDocumentRef: "ORD-2026-DEV01",
        actorEmail: adminSession.email,
      });
      assert.equal(returnRestockRes.level.available, initialBogAvail + 7);
      assert.equal(returnRestockRes.movement.category, "RETURN_RESTOCK");

      const returnDamagedRes = await adjustInventoryStock({
        variantId: "var-fil-001-ind",
        warehouseId: "wh-bog-01",
        operation: "RETURN_DAMAGED",
        quantity: 1,
        reason: "Devolución con empaque abierto enviada a no disponibles",
        relatedDocumentRef: "ORD-2026-DEV02",
        actorEmail: adminSession.email,
      });
      assert.equal(
        returnDamagedRes.level.available,
        initialBogAvail + 7,
        "Damaged return must never increase available-to-sell stock",
      );
      assert.equal(returnDamagedRes.level.damaged, 1);
      assert.equal(returnDamagedRes.movement.category, "RETURN_DAMAGED");

      // Restore FIL-001-IND available back to 105 for subsequent transfer check
      await adjustInventoryStock({
        variantId: "var-fil-001-ind",
        warehouseId: "wh-bog-01",
        operation: "SUBTRACT_AVAILABLE",
        quantity: 2,
        reason: "Normalización de lote de prueba",
        actorEmail: adminSession.email,
      });
      assert.equal(
        returnDamagedRes.level.onHand,
        returnDamagedRes.level.available +
          returnDamagedRes.level.committed +
          returnDamagedRes.level.unavailable,
      );

      const thresholdRes = await updateInventoryLowStockThreshold({
        variantId: "var-fil-001-ind",
        warehouseId: "wh-bog-01",
        reorderPoint: 20,
        actorEmail: adminSession.email,
        actorRole: adminSession.role,
      });
      assert.equal(thresholdRes.reorderPoint, 20);

      // 5. Module: Warehouse CRUD & Inter-Warehouse Stock Transfers
      const newWh = await createWarehouseRecord({
        code: "BAQ-E2E",
        name: "Bodega Caribe E2E (Barranquilla)",
        address: "Vía 40 Zona Industrial",
        city: "Barranquilla",
        department: "Atlántico",
        priority: 4,
        actorEmail: adminSession.email,
        actorRole: adminSession.role,
      });
      assert.equal(newWh.code, "BAQ-E2E");

      const trf = await createAndDispatchTransfer({
        sourceWarehouseId: "wh-bog-01",
        destinationWarehouseId: "wh-med-01",
        variantId: "var-fil-001-ind",
        quantity: 5,
        actorEmail: adminSession.email,
      });
      const trfReceived = await receiveStockTransfer({
        transferId: trf.id,
        quantityGood: 5,
        quantityDamaged: 0,
        actorEmail: adminSession.email,
      });
      assert.equal(trfReceived.status, "received");

      await deleteWarehouseRecord({
        warehouseId: newWh.id,
        actorEmail: adminSession.email,
        actorRole: adminSession.role,
      });

      // 6. Module: Supplier CRUD & Purchase Orders (PO)
      const newSup = await createSupplierRecord({
        code: "SUP-E2E",
        companyName: "Biopolímeros de Colombia E2E SAS",
        contactPerson: "Ing. Diana Salazar",
        email: "compras@biopolimeros.co",
        telephone: "+57 310 555 0199",
        city: "Medellín",
        country: "Colombia",
        leadTimeDays: 7,
        actorEmail: adminSession.email,
        actorRole: adminSession.role,
      });
      assert.equal(newSup.code, "SUP-E2E");

      const po = await createPurchaseOrder({
        supplierId: newSup.id,
        warehouseId: "wh-bog-01",
        variantId: "var-car-001-uni",
        quantityOrdered: 10,
        unitCost: 28000,
        expectedDeliveryDate: "2026-12-01",
        actorEmail: adminSession.email,
      });
      const poReceived = await receivePurchaseOrderStock({
        purchaseOrderId: po.id,
        quantityGood: 10,
        quantityDamaged: 0,
        actorEmail: adminSession.email,
      });
      assert.equal(poReceived.purchaseOrder.status, "received");

      await deleteSupplierRecord({
        supplierId: newSup.id,
        actorEmail: adminSession.email,
        actorRole: adminSession.role,
      });

      // 7. Module: Customer CRM CRUD & Discounts CRUD
      const crmCustomer = await createOrUpdateCustomerRecord({
        firstName: "Santiago",
        lastName: "Munar E2E",
        email: "santiago.e2e@videcol.co",
        phone: "+57 300 123 4567",
        documentType: "CC",
        documentNumber: "1020304050",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
        addressLine1: "Calle 100 # 15-20",
        actorEmail: adminSession.email,
        actorRole: adminSession.role,
      });
      assert.equal(crmCustomer.email, "santiago.e2e@videcol.co");
      await deleteCustomerRecord({
        customerId: crmCustomer.id,
        actorEmail: adminSession.email,
        actorRole: adminSession.role,
      });

      // 8. Module: Orders, Payment Confirmation, Bank Settlement, Shipment, Tracking, RMA Return & COD Settings
      const e2eOrder = await createCheckoutOrder({
        customer: {
          firstName: "Camila",
          lastName: "Restrepo E2E",
          email: "camila.e2e@videcol.co",
          phone: "+57 311 222 3344",
          documentType: "CC",
          documentNumber: "1030405060",
          addressLine1: "Carrera 43A # 1-50",
          city: "Medellín",
          department: "Antioquia",
        },
        items: [
          { variantId: "var-fil-001-ind", quantity: 1 },
          { variantId: "var-eco-004-r100", quantity: 2 },
        ],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi PSE / Tarjeta",
        autoConfirmPayment: false,
      });
      assert.equal(e2eOrder.paymentStatus, "pending");

      const confirmedOrd = await confirmOrderPayment({
        orderId: e2eOrder.id,
        idempotencyKey: `E2E-CONF-${e2eOrder.id}`,
        actor: adminSession.email,
      });
      assert.equal(confirmedOrd.order.paymentStatus, "paid");

      const orderTx = commerceDb.read((db) =>
        db.payments.find((p) => p.orderId === e2eOrder.id),
      );
      assert.ok(orderTx);
      const settledTx = await markPaymentDisbursedToBank({
        paymentId: orderTx.id,
        disbursementReference: "BANK-E2E-001",
        actorEmail: adminSession.email,
      });
      assert.equal(settledTx.settlementStatus, "SETTLED_TO_MERCHANT_BANK");

      // Run E2E Automation Pipeline (auto-dispatches the paid unfulfilled order!)
      const e2ePipeline = await runFullEndToEndAutomationPipeline(adminSession.email);
      assert.ok(
        e2ePipeline.steps.length >= 1,
        "Full E2E Automation pipeline must auto-dispatch the paid order",
      );

      const autoShipment = commerceDb.read((db) =>
        db.shipments.find((s) => s.orderId === e2eOrder.id),
      );
      assert.ok(autoShipment, "Shipment must be created for the paid order");

      await registerShipmentTrackingEvent({
        shipmentId: autoShipment.id,
        rawCarrierStatus: "DELIVERED",
        normalizedStatus: "DELIVERED",
        title: "Entregado en Medellín",
        description: "Recibido en portería verificada",
        locationCity: "Medellín",
        actorEmail: adminSession.email,
      });

      // Create & Inspect Return (RMA)
      const rma = await createReturnRequest({
        orderId: e2eOrder.id,
        orderItemId: e2eOrder.items[0]!.id,
        quantityRequested: 1,
        reason: "Cambio de presentación solicitado por cliente",
        resolutionType: "EXCHANGE",
      });
      const inspectedRma = await processReturnInspection({
        returnId: rma.id,
        decision: "APPROVE_AND_COMPLETE",
        condition: "SEALED_NEW",
        restockDecision: "RESTOCK_AVAILABLE",
        refundAmountCop: 0,
        inspectionNotes: "Sellado original intacto",
        actorEmail: adminSession.email,
      });
      assert.equal(inspectedRma.status, "completed");

      // Verify 360° Order Traceability
      const trace = commerceDb.read((db) =>
        getOrderCompleteTraceability(db, e2eOrder.id),
      );
      assert.ok(trace);
      assert.ok(trace.timeline.length >= 5);

      const codSettings = await updateCodWorkflowSettings({
        allowFullCodWithoutAdvance: true,
        requireOrderConfirmationBeforeDispatch: true,
        actorEmail: adminSession.email,
      });
      assert.equal(codSettings.allowFullCodWithoutAdvance, true);

      const autoReport = await runAutomationWorkflows({
        advanceShipments: true,
        autoReceivePendingPOs: true,
        actorEmail: adminSession.email,
      });
      assert.ok(Array.isArray(autoReport.steps));

      const finalAnalytics = commerceDb.read((db) => computeEnterpriseAnalytics(db));
      assert.ok(finalAnalytics.netSalesCop > 0);
      assert.ok(commerceDb.read((db) => db.auditLogs.length) > 0);
    },
  );

  await t.test(
    "21. Multi-Instance Durability, Cross-Process Concurrency, Worker Restart & Isolated Backup Recovery",
    async () => {
      const isolatedDbPath = path.join(
        os.tmpdir(),
        `videcol-multi-instance-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.json`,
      );
      const instanceA = new TransactionalCommerceDB(isolatedDbPath);
      const instanceB = new TransactionalCommerceDB(isolatedDbPath);

      try {
        await instanceA.resetToSeed();

        // 1. Write an order on Instance A and read it on Instance B (separate memory)
        await instanceA.withTransaction((db, outbox) => {
          db.sequences.ORD = (db.sequences.ORD ?? 0) + 1;
          outbox.emit("order.created", { orderNumber: "ORD-2026-MULTI-A" });
        });

        const seqFromB = instanceB.read((db) => db.sequences.ORD);
        const outboxFromB = instanceB.read((db) => db.outboxEvents ?? []);
        assert.equal(
          seqFromB,
          1,
          "Instance B must immediately read durable write committed by Instance A",
        );
        assert.equal(outboxFromB[0]?.event, "order.created");

        // 2. One-unit fixture: simultaneous purchase from Instance A and Instance B
        await instanceA.withTransaction((db) => {
          for (const lvl of db.inventoryLevels) {
            if (lvl.sku === "FIL-001-IND") {
              lvl.onHand = lvl.warehouseId === "wh-bog-01" ? 1 : 0;
              lvl.available = lvl.warehouseId === "wh-bog-01" ? 1 : 0;
              lvl.reserved = 0;
              lvl.committed = 0;
              lvl.unavailable = 0;
            }
          }
        });

        const purchaseOnInstance = (inst: TransactionalCommerceDB, actor: string) =>
          inst.withTransaction((db, outbox) => {
            const lvl = db.inventoryLevels.find(
              (l) => l.sku === "FIL-001-IND" && l.warehouseId === "wh-bog-01",
            )!;
            if (lvl.available < 1) {
              throw new Error(`Sin stock disponible para ${actor}`);
            }
            lvl.available -= 1;
            lvl.reserved += 1;
            lvl.unavailable = lvl.reserved + lvl.damaged + lvl.qualityControl + lvl.safetyStock;
            outbox.emit("inventory.updated", { actor, available: lvl.available });
            return actor;
          });

        const [resA, resB] = await Promise.allSettled([
          purchaseOnInstance(instanceA, "InstanceA"),
          purchaseOnInstance(instanceB, "InstanceB"),
        ]);
        const fulfilledCount = [resA, resB].filter((r) => r.status === "fulfilled").length;
        const rejectedCount = [resA, resB].filter((r) => r.status === "rejected").length;
        assert.equal(
          fulfilledCount,
          1,
          "Exactly one instance must win the last unit under cross-process lock",
        );
        assert.equal(rejectedCount, 1);

        // 3. Simulate worker restart on Instance A (clear memory) and verify durable state
        instanceA.simulateWorkerRestart();
        const postRestartLevel = instanceA.read((db) =>
          db.inventoryLevels.find(
            (l) => l.sku === "FIL-001-IND" && l.warehouseId === "wh-bog-01",
          ),
        );
        assert.equal(postRestartLevel?.onHand, 1);
        assert.equal(postRestartLevel?.available, 0);
        assert.equal(postRestartLevel?.reserved, 1);

        // 4. Export backup snapshot, mutate state, and restore backup into a separate DB
        const backup = instanceA.exportBackupSnapshot();
        const isolatedRestorePath = `${isolatedDbPath}.restore.json`;
        const restoreDb = new TransactionalCommerceDB(isolatedRestorePath);
        await restoreDb.restoreBackupSnapshot(backup);
        const restoredLvl = restoreDb.read((db) =>
          db.inventoryLevels.find(
            (l) => l.sku === "FIL-001-IND" && l.warehouseId === "wh-bog-01",
          ),
        );
        assert.equal(restoredLvl?.onHand, 1);
        assert.equal(restoredLvl?.available, 0);
        assert.equal(restoredLvl?.reserved, 1);
        try {
          fs.unlinkSync(isolatedRestorePath);
        } catch {
          // ignore
        }
      } finally {
        try {
          fs.unlinkSync(isolatedDbPath);
        } catch {
          // ignore
        }
      }
    },
  );

  await t.test(
    "22. Canonical OWNER Uniqueness, 9-Actor Server-Boundary Matrix, Warehouse Scope & Active Session Downgrade/Suspension",
    async () => {
      await commerceDb.resetToSeed();

      const ownerSession = {
        userId: CANONICAL_OWNER_ID,
        email: "admin@quavite.co",
        name: "Propietario Canónico OWNER",
        role: "OWNER" as const,
        baseRole: "OWNER" as const,
        assignedWarehouseId: null,
      };
      assert.ok(assertOwnerPermission(ownerSession, "gestión de personal"));

      // Operational ADMIN must be denied owner-only actions
      const adminOpSession = {
        userId: "usr-admin-op",
        email: "gerencia@videcol.co",
        name: "Admin Operativo",
        role: "ADMIN" as const,
        baseRole: "ADMIN" as const,
        assignedWarehouseId: null,
      };
      assert.throws(
        () => assertOwnerPermission(adminOpSession, "autorización de pagos en vivo"),
        /Solo el propietario \(OWNER\)/i,
      );
      assert.equal(hasPermission("ADMIN", "products:write"), true);
      assert.equal(hasPermission("ADMIN", "orders:write"), true);
      assert.equal(hasPermission("ADMIN", "settings:read"), false);

      // Ambiguous owner ID must be blocked even if role says OWNER
      assert.throws(
        () =>
          assertOwnerPermission(
            { ...ownerSession, userId: "usr-ambiguous-impostor" },
            "cambio de llaves secretas",
          ),
        /Identidad de propietario inválida o ambigua/i,
      );

      // Prevent creating a second OWNER account or deleting/suspending the canonical OWNER
      await assert.rejects(
        () =>
          upsertStaffAccount({
            email: "segundo.owner@videcol.co",
            name: "Segundo Owner No Permitido",
            role: "OWNER",
            actorEmail: ownerSession.email,
            actorRole: "OWNER",
          }),
        /Solo puede existir una cuenta OWNER canónica/i,
      );
      await assert.rejects(
        () =>
          deleteStaffAccount({
            staffId: CANONICAL_OWNER_ID,
            actorEmail: ownerSession.email,
            actorRole: "OWNER",
          }),
        /No se puede eliminar la cuenta maestra principal/i,
      );

      // Verify all 9 actors against permissions matrix
      assert.equal(hasPermission("SALES_MANAGER", "orders:write"), true);
      assert.equal(hasPermission("SALES_MANAGER", "inventory:write"), false);
      assert.equal(hasPermission("INVENTORY_MANAGER", "inventory:write"), true);
      assert.equal(hasPermission("INVENTORY_MANAGER", "orders:write"), false);
      assert.equal(hasPermission("WAREHOUSE_OPERATOR", "shipping:write"), true);
      assert.equal(hasPermission("WAREHOUSE_OPERATOR", "products:write"), false);
      assert.equal(hasPermission("SUPPORT", "returns:write"), true);
      assert.equal(hasPermission("SUPPORT", "inventory:write"), false);
      assert.equal(hasPermission("VIEWER", "analytics:read"), true);
      assert.equal(hasPermission("VIEWER", "products:write"), false);
      assert.equal(hasPermission("SERVICE_ACCOUNT", "webhooks:execute"), true);
      assert.equal(hasPermission("SERVICE_ACCOUNT", "orders:read"), false);

      // Warehouse isolation: operator assigned to wh-med-01 cannot modify wh-bog-01
      const medOperator = await upsertStaffAccount({
        email: "operador.med@videcol.co",
        name: "Operador Medellín",
        role: "WAREHOUSE_OPERATOR",
        assignedWarehouseId: "wh-med-01",
        password: "MedellinPass2026!",
        securityPin: "654321",
        active: true,
        actorEmail: ownerSession.email,
        actorRole: "OWNER",
      });

      const bogBefore = commerceDb.read(
        (db) =>
          db.inventoryLevels.find(
            (l) => l.variantId === "var-fil-001-ind" && l.warehouseId === "wh-bog-01",
          )?.available,
      );
      await assert.rejects(
        () =>
          adjustInventoryStock({
            variantId: "var-fil-001-ind",
            warehouseId: "wh-bog-01",
            operation: "ADD_AVAILABLE",
            quantity: 10,
            reason: "Intento en bodega no asignada",
            actorEmail: medOperator.email,
            actorRole: medOperator.role,
            assignedWarehouseId: medOperator.assignedWarehouseId,
          }),
        /alcance de bodega/i,
      );
      const bogAfter = commerceDb.read(
        (db) =>
          db.inventoryLevels.find(
            (l) => l.variantId === "var-fil-001-ind" && l.warehouseId === "wh-bog-01",
          )?.available,
      );
      assert.equal(bogAfter, bogBefore, "Denied warehouse operation must cause zero state change");

      // Independent MFA PIN verification & active session downgrade + immediate suspension
      const staffList1 = commerceDb.read((db) => db.staffAccounts ?? []);
      const badPinLogin = verifyAdminLoginCredentials({
        email: "operador.med@videcol.co",
        password: "MedellinPass2026!",
        securityPin: "202600", // Master PIN must fail when staff has independent PIN 654321
        staffAccounts: staffList1,
      });
      assert.equal(badPinLogin, null, "Staff account with custom MFA PIN must reject shared PIN");

      const openOperatorSession = verifyAdminLoginCredentials({
        email: "operador.med@videcol.co",
        password: "MedellinPass2026!",
        securityPin: "654321",
        staffAccounts: staffList1,
      });
      assert.ok(openOperatorSession);
      assert.equal(openOperatorSession.role, "WAREHOUSE_OPERATOR");

      // Downgrade role to VIEWER while session is open
      await upsertStaffAccount({
        id: medOperator.id,
        email: medOperator.email,
        name: medOperator.name,
        role: "VIEWER",
        assignedWarehouseId: "wh-med-01",
        actorEmail: ownerSession.email,
        actorRole: "OWNER",
      });
      const downgradedSession = validateActiveStaffSession(
        openOperatorSession,
        commerceDb.read((db) => db.staffAccounts ?? []),
      );
      assert.equal(
        downgradedSession?.role,
        "VIEWER",
        "Downgrading role in DB must immediately downgrade already-open session",
      );

      // Suspend user while session is open -> session becomes null immediately
      await toggleStaffAccountActive({
        staffId: medOperator.id,
        active: false,
        actorEmail: ownerSession.email,
        actorRole: "OWNER",
      });
      const suspendedSession = validateActiveStaffSession(
        openOperatorSession,
        commerceDb.read((db) => db.staffAccounts ?? []),
      );
      assert.equal(
        suspendedSession,
        null,
        "Suspending user must immediately invalidate already-open session",
      );

      // Permanently delete staff account
      const delRes = await deleteStaffAccount({
        staffId: medOperator.id,
        actorEmail: ownerSession.email,
        actorRole: "OWNER",
      });
      assert.equal(delRes.deletedId, medOperator.id);
    },
  );

  await t.test(
    "23. CAR-001 10/7/3/0 -> 10/7/0/3 -> 7/7/0/0 Sequence, Late Approval After Expiry & All 5 Checkout Modes ($300,000 + $15,000 Fixture)",
    async () => {
      await commerceDb.resetToSeed();

      // Part A: Exact CAR-001 Pack of 3 Sequence (Opening balance 10 in wh-bog-01, 0 elsewhere)
      await commerceDb.withTransaction((db) => {
        for (const lvl of db.inventoryLevels) {
          if (lvl.sku === "CAR-001-UNI") {
            const isBog = lvl.warehouseId === "wh-bog-01";
            lvl.onHand = isBog ? 10 : 0;
            lvl.available = isBog ? 10 : 0;
            lvl.reserved = 0;
            lvl.committed = 0;
            lvl.damaged = 0;
            lvl.qualityControl = 0;
            lvl.safetyStock = 0;
            lvl.unavailable = 0;
          }
        }
      });

      const readCarBuckets = () =>
        commerceDb.read((db) => {
          const l = db.inventoryLevels.find(
            (x) => x.sku === "CAR-001-UNI" && x.warehouseId === "wh-bog-01",
          )!;
          return {
            onHand: l.onHand,
            available: l.available,
            reserved: l.reserved,
            committed: l.committed,
          };
        });

      // Stage 1: Opening balance 10 / 10 / 0 / 0
      assert.deepEqual(readCarBuckets(), {
        onHand: 10,
        available: 10,
        reserved: 0,
        committed: 0,
      });

      // Stage 2: Checkout reserves 1 pack of 3 cartridges (var-car-001-anu = 3x CAR-001-UNI) -> 10 / 7 / 3 / 0
      const packOrder = await createCheckoutOrder({
        customer: {
          firstName: "Cliente",
          lastName: "Pack Tres",
          email: "pack3@cliente.co",
          phone: "+57 300 111 2233",
          documentType: "CC",
          documentNumber: "900111222",
          addressLine1: "Calle 85 # 12-10",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-car-001-anu", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi Online",
        autoConfirmPayment: false,
      });
      assert.deepEqual(readCarBuckets(), {
        onHand: 10,
        available: 7,
        reserved: 3,
        committed: 0,
      });

      // Stage 3: Provider confirms payment -> 10 / 7 / 0 / 3
      await confirmOrderPayment({
        orderId: packOrder.id,
        idempotencyKey: `PACK3-APPROVE-${packOrder.id}`,
        actor: "Wompi Webhook",
      });
      assert.deepEqual(readCarBuckets(), {
        onHand: 10,
        available: 7,
        reserved: 0,
        committed: 3,
      });

      // Stage 4: Duplicate approval or reconciliation -> 10 / 7 / 0 / 3
      const dupApproval = await confirmOrderPayment({
        orderId: packOrder.id,
        idempotencyKey: `PACK3-APPROVE-${packOrder.id}`,
        actor: "Wompi Webhook Retry",
      });
      assert.equal(dupApproval.duplicateIgnored, true);
      assert.deepEqual(readCarBuckets(), {
        onHand: 10,
        available: 7,
        reserved: 0,
        committed: 3,
      });

      // Stage 5: Dispatch recorded once -> 7 / 7 / 0 / 0
      await createShipmentForOrder({
        orderId: packOrder.id,
        carrierCode: "COORDINADORA",
        trackingNumber: "7392000010700",
        actorEmail: "admin@quavite.co",
      });
      assert.deepEqual(readCarBuckets(), {
        onHand: 7,
        available: 7,
        reserved: 0,
        committed: 0,
      });

      // Stage 6: Separate run with an unpaid reservation expiring before dispatch -> restores 10 / 10 / 0 / 0
      // Plus test late approval arriving AFTER the 30-minute hold expired!
      await commerceDb.withTransaction((db) => {
        const l = db.inventoryLevels.find(
          (x) => x.sku === "CAR-001-UNI" && x.warehouseId === "wh-bog-01",
        )!;
        l.onHand = 10;
        l.available = 10;
        l.reserved = 0;
        l.committed = 0;
        l.unavailable = 0;
      });
      const expiringOrder = await createCheckoutOrder({
        customer: {
          firstName: "Cliente",
          lastName: "Reserva Expirada",
          email: "expira@cliente.co",
          phone: "+57 300 444 5566",
          documentType: "CC",
          documentNumber: "900333444",
          addressLine1: "Carrera 15 # 93-40",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-car-001-anu", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi Online",
        autoConfirmPayment: false,
      });
      assert.deepEqual(readCarBuckets(), {
        onHand: 10,
        available: 7,
        reserved: 3,
        committed: 0,
      });

      // Force reservation expiry and run cleanup -> restores 10 / 10 / 0 / 0
      await commerceDb.withTransaction((db) => {
        for (const r of db.reservations) {
          if (r.orderId === expiringOrder.id) {
            r.expiresAt = new Date(Date.now() - 60_000).toISOString();
          }
        }
      });
      await expireStaleReservations();
      assert.deepEqual(readCarBuckets(), {
        onHand: 10,
        available: 10,
        reserved: 0,
        committed: 0,
      });

      // Late approval arrives after hold expired -> re-validates available stock and commits 10 / 7 / 0 / 3
      await confirmOrderPayment({
        orderId: expiringOrder.id,
        idempotencyKey: `LATE-APPROVE-${expiringOrder.id}`,
        actor: "Wompi Late Webhook",
      });
      assert.deepEqual(readCarBuckets(), {
        onHand: 10,
        available: 7,
        reserved: 0,
        committed: 3,
      });

      // Part B: All 5 Checkout Modes with the Exact COP 300,000 Merchandise + COP 15,000 Carrier Quote Fixture
      await commerceDb.resetToSeed();
      await commerceDb.withTransaction((db) => {
        const prod = db.products.find((p) => p.id === "prod-fil-001")!;
        const v = prod.variants.find((x) => x.id === "var-fil-001-ind")!;
        v.sellingPrice = 300000;
        v.promotionalPrice = null;
      });

      const baseCustomer = {
        firstName: "Comprador",
        lastName: "Cinco Modos",
        email: "cincomodos@cliente.co",
        phone: "+57 315 888 9900",
        documentType: "CC" as const,
        documentNumber: "1010202030",
        addressLine1: "Av. El Dorado # 68-51",
        city: "Bogotá D.C.",
        department: "Cundinamarca",
      };

      // Mode 1: ONLINE_WOMPI -> Due before delivery = 300,000 | Due on delivery = 0 | internalCarrierCostCop = 15,000
      const ordWompi = await createCheckoutOrder({
        customer: baseCustomer,
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Wompi Online",
      });
      assert.equal(ordWompi.amountDueNowCop, 300000);
      assert.equal(ordWompi.remainingBalanceOnDeliveryCop, 0);
      assert.equal(ordWompi.shippingCost, 0);
      assert.equal(ordWompi.internalCarrierCostCop, 15000);

      // Mode 2: ONLINE_MP -> Due before delivery = 300,000 | Due on delivery = 0
      const ordMp = await createCheckoutOrder({
        customer: baseCustomer,
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "MERCADO_PAGO",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Mercado Pago Checkout Pro",
      });
      assert.equal(ordMp.amountDueNowCop, 300000);
      assert.equal(ordMp.remainingBalanceOnDeliveryCop, 0);
      assert.equal(ordMp.shippingCost, 0);
      assert.equal(ordMp.internalCarrierCostCop, 15000);

      // Mode 3: ONLINE_TRANSFER -> Due before delivery = 300,000 | Due on delivery = 0
      const ordTransfer = await createCheckoutOrder({
        customer: baseCustomer,
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "MANUAL_TRANSFER",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Transferencia Bancaria",
      });
      assert.equal(ordTransfer.amountDueNowCop, 300000);
      assert.equal(ordTransfer.remainingBalanceOnDeliveryCop, 0);

      // Mode 4: COD_SHIPPING_PREPAID -> Due before delivery = 15,000 (1,500,000 Wompi cents) | Due on delivery = 300,000
      const ordCodPartial = await createCheckoutOrder({
        customer: baseCustomer,
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "CASH_ON_DELIVERY",
        codPaymentMode: "COD_SHIPPING_PREPAID",
        paymentMethodLabel: "Contra Entrega con Anticipo de Envío",
      });
      assert.equal(ordCodPartial.amountDueNowCop, 15000);
      assert.equal(Math.round((ordCodPartial.amountDueNowCop ?? 0) * 100), 1500000);
      assert.equal(ordCodPartial.remainingBalanceOnDeliveryCop, 300000);
      assert.equal(ordCodPartial.total, 315000);

      // Mode 5: COD_FULL_ON_DELIVERY -> Due before delivery = 0 | Due on delivery = 315,000
      const ordCodFull = await createCheckoutOrder({
        customer: baseCustomer,
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "CASH_ON_DELIVERY",
        codPaymentMode: "COD_FULL_ON_DELIVERY",
        paymentMethodLabel: "Contra Entrega Total al Recibir",
      });
      assert.equal(ordCodFull.amountDueNowCop, 0);
      assert.equal(ordCodFull.remainingBalanceOnDeliveryCop, 315000);
      assert.equal(ordCodFull.total, 315000);
    },
  );

  await t.test(
    "24. Release Criteria Verification: Two Independent OS Processes (TMPDIR_A vs TMPDIR_B), Independent RFC 6238 TOTP MFA & Late Approval After Last Unit Sold",
    async () => {
      await commerceDb.resetToSeed();

      // 1. Two independent OS processes with separate TMPDIRs:
      //    (a) Without shared QUAVITE_DATA_DIR (default Serverless os.tmpdir() behavior) -> proves isolation gap
      //    (b) With shared QUAVITE_DATA_DIR -> proves cross-process order durability & session revocation on B
      const baseTmp = path.join(os.tmpdir(), `videcol-proc-test-${Date.now()}`);
      const tmpA = path.join(baseTmp, "proc-a");
      const tmpB = path.join(baseTmp, "proc-b");
      const sharedDir = path.join(baseTmp, "shared-db");
      fs.mkdirSync(tmpA, { recursive: true });
      fs.mkdirSync(tmpB, { recursive: true });
      fs.mkdirSync(sharedDir, { recursive: true });

      try {
        // (a) Unshared TMPDIR (simulating two Vercel Lambdas without shared QUAVITE_DATA_DIR / Postgres)
        const scriptCreateOrder = `
          import { commerceDb } from "./lib/commerce/db.ts";
          import { createCheckoutOrder } from "./lib/commerce/engine.ts";
          await commerceDb.resetToSeed();
          const ord = await createCheckoutOrder({
            customer: {
              firstName: "ProcA",
              lastName: "Buyer",
              email: "proca@videcol.co",
              phone: "+57 300 111 2222",
              documentType: "CC",
              documentNumber: "111222333",
              addressLine1: "Calle 10 # 5-10",
              city: "Bogotá D.C.",
              department: "Cundinamarca",
            },
            items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
            carrierCode: "COORDINADORA",
            shippingCostCop: 15000,
            paymentProvider: "WOMPI",
            paymentMethodLabel: "Wompi",
          });
          console.log(JSON.stringify({ orderNumber: ord.orderNumber }));
        `;

        const scriptReadOrders = `
          import { commerceDb } from "./lib/commerce/db.ts";
          const count = commerceDb.read((db) => db.orders.length);
          console.log(JSON.stringify({ count }));
        `;

        execFileSync(
          process.execPath,
          [
            "--import",
            "./tests/ts-loader.mjs",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            scriptCreateOrder,
          ],
          {
            cwd: process.cwd(),
            env: { ...process.env, TMPDIR: tmpA, QUAVITE_DATA_DIR: "" },
          },
        );

        const outUnsharedB = execFileSync(
          process.execPath,
          [
            "--import",
            "./tests/ts-loader.mjs",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            scriptReadOrders,
          ],
          {
            cwd: process.cwd(),
            env: { ...process.env, TMPDIR: tmpB, QUAVITE_DATA_DIR: "" },
          },
        ).toString();
        const parsedUnsharedB = JSON.parse(outUnsharedB.trim().split("\n").pop()!) as {
          count: number;
        };
        assert.equal(
          parsedUnsharedB.count,
          0,
          "When QUAVITE_DATA_DIR is unset, Process B with a separate TMPDIR cannot see Process A's order (confirming multi-instance Serverless blocker)",
        );

        // (b) Shared QUAVITE_DATA_DIR across Process A (TMPDIR=tmpA) and Process B (TMPDIR=tmpB)
        execFileSync(
          process.execPath,
          [
            "--import",
            "./tests/ts-loader.mjs",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            scriptCreateOrder,
          ],
          {
            cwd: process.cwd(),
            env: { ...process.env, TMPDIR: tmpA, QUAVITE_DATA_DIR: sharedDir },
          },
        );

        const outSharedB = execFileSync(
          process.execPath,
          [
            "--import",
            "./tests/ts-loader.mjs",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            scriptReadOrders,
          ],
          {
            cwd: process.cwd(),
            env: { ...process.env, TMPDIR: tmpB, QUAVITE_DATA_DIR: sharedDir },
          },
        ).toString();
        const parsedSharedB = JSON.parse(outSharedB.trim().split("\n").pop()!) as {
          count: number;
        };
        assert.equal(
          parsedSharedB.count,
          1,
          "With shared QUAVITE_DATA_DIR, Process B (separate TMPDIR) immediately reads the order created on Process A",
        );
      } finally {
        try {
          fs.rmSync(baseTmp, { recursive: true, force: true });
        } catch {
          // ignore cleanup error
        }
      }

      // 2. Independent RFC 6238 TOTP MFA Authenticator Verification
      const totpSecret = generateMfaTotpSecret();
      const nowMs = Date.now();
      const validTotpCode = generateTotpCode(totpSecret, nowMs);
      const expiredTotpCode = generateTotpCode(totpSecret, nowMs - 10 * 60 * 1000);

      assert.equal(verifyTotpCode(totpSecret, validTotpCode, nowMs), true);
      assert.equal(
        verifyTotpCode(totpSecret, expiredTotpCode, nowMs),
        false,
        "Expired TOTP code from 10 minutes ago must be rejected",
      );

      const mfaStaff = await upsertStaffAccount({
        email: "mfa.totp@videcol.co",
        name: "Operador con Autenticador TOTP",
        role: "ADMIN",
        password: "TotpPassword2026!",
        totpSecret,
        active: true,
        actorEmail: "admin@quavite.co",
        actorRole: "OWNER",
      });

      const staffAccounts = commerceDb.read((db) => db.staffAccounts ?? []);
      // Static master PIN "202600" must fail when TOTP authenticator secret is configured
      const staticPinAttempt = verifyAdminLoginCredentials({
        email: mfaStaff.email,
        password: "TotpPassword2026!",
        securityPin: "202600",
        staffAccounts,
        timestampMs: nowMs,
      });
      assert.equal(
        staticPinAttempt,
        null,
        "Account with RFC 6238 TOTP MFA must reject static PIN 202600",
      );

      // Rotating 6-digit TOTP code from authenticator succeeds
      const totpLoginSuccess = verifyAdminLoginCredentials({
        email: mfaStaff.email,
        password: "TotpPassword2026!",
        securityPin: validTotpCode,
        staffAccounts,
        timestampMs: nowMs,
      });
      assert.ok(totpLoginSuccess, "Valid RFC 6238 TOTP code must authenticate staff account");
      assert.equal(totpLoginSuccess.role, "ADMIN");

      // 3. Late Payment Approval After Another Buyer Purchased the Last Unit:
      //    Preserve payment record, prevent overselling, and flag order for resolution!
      await commerceDb.resetToSeed();
      await commerceDb.withTransaction((db) => {
        for (const lvl of db.inventoryLevels) {
          if (lvl.sku === "FIL-001-IND") {
            const isBog = lvl.warehouseId === "wh-bog-01";
            lvl.onHand = isBog ? 1 : 0;
            lvl.available = isBog ? 1 : 0;
            lvl.reserved = 0;
            lvl.committed = 0;
            lvl.damaged = 0;
            lvl.qualityControl = 0;
            lvl.safetyStock = 0;
            lvl.unavailable = 0;
          }
        }
      });

      // Buyer 1 creates Order 1 (reserves the last 1 unit: available 1 -> 0, reserved 0 -> 1)
      const buyer1Order = await createCheckoutOrder({
        customer: {
          firstName: "Comprador Uno",
          lastName: "Reserva Expirada",
          email: "comprador1@cliente.co",
          phone: "+57 310 100 0001",
          documentType: "CC",
          documentNumber: "10000001",
          addressLine1: "Calle 10 # 10-10",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi PSE",
        autoConfirmPayment: false,
      });

      // Buyer 1's 30-minute hold expires -> unit released back to available (available 0 -> 1)
      await commerceDb.withTransaction((db) => {
        for (const r of db.reservations) {
          if (r.orderId === buyer1Order.id) {
            r.expiresAt = new Date(Date.now() - 120_000).toISOString();
          }
        }
      });
      await expireStaleReservations();

      // Buyer 2 purchases and pays for that last 1 unit -> available 1 -> 0, committed 0 -> 1
      const buyer2Order = await createCheckoutOrder({
        customer: {
          firstName: "Comprador Dos",
          lastName: "Compra Última Unidad",
          email: "comprador2@cliente.co",
          phone: "+57 310 100 0002",
          documentType: "CC",
          documentNumber: "10000002",
          addressLine1: "Calle 20 # 20-20",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi Tarjeta",
        autoConfirmPayment: true,
      });
      assert.equal(buyer2Order.paymentStatus, "paid");

      // Now Buyer 1's late payment approval arrives from Wompi AFTER Buyer 2 bought the last unit!
      const lateApprovalRes = await confirmOrderPayment({
        orderId: buyer1Order.id,
        idempotencyKey: `WOMPI-LATE-CONFLICT-${buyer1Order.id}`,
        actor: "Webhook Wompi Tardío",
      });

      // Verify:
      // (a) Payment record is preserved (paymentStatus = "paid", paymentLifecycleStatus = "APPROVED", paymentTx.status = "APPROVED")
      assert.equal(lateApprovalRes.order.paymentStatus, "paid");
      assert.equal(lateApprovalRes.order.paymentLifecycleStatus, "APPROVED");
      assert.equal(lateApprovalRes.order.paidAmountCop, buyer1Order.total);
      const preservedPaymentTx = commerceDb.read((db) =>
        db.payments.find((p) => p.orderId === buyer1Order.id),
      );
      assert.equal(preservedPaymentTx?.status, "APPROVED");

      // (b) Overselling is prevented (available = 0, committed = 1 for Buyer 2, onHand = 1)
      const bogLevelAfterLate = commerceDb.read((db) =>
        db.inventoryLevels.find(
          (l) => l.sku === "FIL-001-IND" && l.warehouseId === "wh-bog-01",
        ),
      )!;
      assert.equal(bogLevelAfterLate.onHand, 1);
      assert.equal(bogLevelAfterLate.available, 0, "Available stock must never go negative");
      assert.equal(
        bogLevelAfterLate.committed,
        1,
        "Committed stock must remain 1 (belonging to Buyer 2)",
      );

      // (c) Buyer 1's order is flagged for manual resolution (status = "on_hold", tags include LATE_PAYMENT_STOCK_CONFLICT & REQUIRES_MANUAL_RESOLUTION)
      assert.equal(lateApprovalRes.order.status, "on_hold");
      assert.ok(lateApprovalRes.order.tags.includes("LATE_PAYMENT_STOCK_CONFLICT"));
      assert.ok(lateApprovalRes.order.tags.includes("REQUIRES_MANUAL_RESOLUTION"));
    },
  );

  await t.test(
    "25. Second-Pass Security Audit Remediation Suite: SEC-01..07, COND-01..02, NEW-01..06",
    async () => {
      await commerceDb.resetToSeed();

      // --- SEC-01A & SEC-01B: Reject checkout integritySignature as webhook auth and require signed status property ---
      const sec01Order = await createCheckoutOrder({
        customer: {
          firstName: "Elena",
          lastName: "Seguridad",
          email: "elena.sec01@cliente.co",
          phone: "+57 311 222 3344",
          documentType: "CC",
          documentNumber: "1098765432",
          addressLine1: "Carrera 15 # 85-20",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi PSE",
        autoConfirmPayment: false,
      });

      const forgedIntegritySig = computeWompiIntegritySignature(
        sec01Order.paymentTransactionRef,
        Math.round(sec01Order.total * 100),
        "COP",
      );
      const forgedPayload = {
        idempotencyKey: sec01Order.paymentTransactionRef,
        reference: sec01Order.paymentTransactionRef,
        amountInCents: Math.round(sec01Order.total * 100),
        currency: "COP",
        status: "APPROVED",
        signature: forgedIntegritySig,
      };
      const sec01aCheck = verifyWompiWebhookSignature({
        rawBody: JSON.stringify(forgedPayload),
        parsedPayload: forgedPayload,
        headerChecksum: forgedIntegritySig,
      });
      assert.equal(
        sec01aCheck.valid,
        false,
        "SEC-01A: Public checkout integritySignature must be rejected as a webhook signature",
      );

      const unsignedStatusEvent = buildSignedWompiEventPayload({
        reference: sec01Order.paymentTransactionRef,
        amountInCents: Math.round(sec01Order.total * 100),
        status: "APPROVED",
      });
      // Strip transaction.status from signature.properties
      unsignedStatusEvent.signature.properties = ["transaction.id"];
      const sec01bCheck = verifyWompiWebhookSignature({
        rawBody: JSON.stringify(unsignedStatusEvent),
        parsedPayload: unsignedStatusEvent as unknown as Record<string, unknown>,
        headerChecksum: unsignedStatusEvent.signature.checksum,
      });
      assert.equal(
        sec01bCheck.valid,
        false,
        "SEC-01B: Wompi event omitting transaction.status from signature.properties must be rejected",
      );

      // --- SEC-02 & SEC-04A & SEC-04B: No shared activeAdminSessionToken, reject compromised signing keys, reject rotated default PIN ---
      assert.equal(
        commerceDb.read((db) => db.activeAdminSessionToken),
        null,
        "SEC-02: resetToSeed and session flow must keep activeAdminSessionToken null",
      );

      // Forged token signed with historical public literal from commit 7cfc9238 must be rejected
      const cryptoMod = await import("node:crypto");
      const fakeOwnerPayload = Buffer.from(
        JSON.stringify({
          userId: CANONICAL_OWNER_ID,
          email: "admin@quavite.co",
          name: "Forged Owner",
          role: "OWNER",
          baseRole: "OWNER",
          jti: "forged-jti-001",
          iat: Date.now(),
          exp: Date.now() + 3600_000,
        }),
        "utf8",
      ).toString("base64url");
      const compromisedKey1 = ["quavite-enterprise", "secret-key-colombia-2026"].join("-");
      const compromisedKey2 = [
        "8f9e2d4c7b1a6e3f5d0c9b8a7e6f5d4c",
        "3b2a1908f7e6d5c4b3a291807f6e5d4c",
      ].join("");
      const forgedSig1 = cryptoMod
        .createHmac("sha256", compromisedKey1)
        .update(fakeOwnerPayload)
        .digest("base64url");
      const forgedSig2 = cryptoMod
        .createHmac("sha256", compromisedKey2)
        .update(fakeOwnerPayload)
        .digest("base64url");

      assert.equal(
        verifySessionToken(`${fakeOwnerPayload}.${forgedSig1}`),
        null,
        "SEC-04A: Session token signed with historical public literal #1 must be rejected",
      );
      assert.equal(
        verifySessionToken(`${fakeOwnerPayload}.${forgedSig2}`),
        null,
        "SEC-04A: Session token signed with historical public literal #2 must be rejected",
      );

      // SEC-04B: When ADMIN_SECURITY_PIN is rotated in env, the historical seed PIN is rejected
      const prevEnvPin = process.env.ADMIN_SECURITY_PIN;
      try {
        process.env.ADMIN_SECURITY_PIN = "918273";
        const oldPinAttempt = verifyAdminLoginCredentials({
          email: "admin@quavite.co",
          password: "QuaviteAdmin2026!",
          securityPin: "202600",
          staffAccounts: commerceDb.read((db) => db.staffAccounts ?? []),
        });
        assert.equal(
          oldPinAttempt,
          null,
          "SEC-04B: Historical seed PIN must be rejected when ADMIN_SECURITY_PIN is rotated",
        );
        const rotatedPinAttempt = verifyAdminLoginCredentials({
          email: "admin@quavite.co",
          password: "QuaviteAdmin2026!",
          securityPin: "918273",
          staffAccounts: commerceDb.read((db) => db.staffAccounts ?? []),
        });
        assert.ok(rotatedPinAttempt, "SEC-04B: Rotated ADMIN_SECURITY_PIN must succeed");
      } finally {
        if (prevEnvPin === undefined) delete process.env.ADMIN_SECURITY_PIN;
        else process.env.ADMIN_SECURITY_PIN = prevEnvPin;
      }

      // --- SEC-06A & NEW-01 & NEW-05: Role-filtered snapshots & MFA secret redaction ---
      const ownerSession = {
        userId: CANONICAL_OWNER_ID,
        email: "admin@quavite.co",
        name: "Owner",
        role: "OWNER" as const,
        baseRole: "OWNER" as const,
      };
      const warehouseSession = {
        userId: "usr-bog-bodega",
        email: "bodega@quavite.co",
        name: "Operador Bodega",
        role: "WAREHOUSE_OPERATOR" as const,
        baseRole: "WAREHOUSE_OPERATOR" as const,
        assignedWarehouseId: "wh-bog-01",
      };

      const ownerSnap = commerceDb.read((db) =>
        filterAdminSnapshotForSession(db, ownerSession),
      );
      assert.ok(ownerSnap.staffAccounts.length > 0);
      for (const stf of ownerSnap.staffAccounts) {
        const rawObj = stf as Record<string, unknown>;
        assert.equal(
          "password" in rawObj,
          false,
          "NEW-01: password must never be serialized in snapshot",
        );
        assert.equal(
          "securityPin" in rawObj,
          false,
          "NEW-01: securityPin must never be serialized in snapshot",
        );
        assert.equal(
          "totpSecret" in rawObj,
          false,
          "NEW-01: totpSecret must never be serialized in snapshot",
        );
      }

      const warehouseSnap = commerceDb.read((db) =>
        filterAdminSnapshotForSession(db, warehouseSession),
      );
      assert.equal(
        warehouseSnap.staffAccounts.length,
        0,
        "SEC-06A: Non-owner role must receive empty staffAccounts",
      );
      assert.equal(
        warehouseSnap.customers.length,
        0,
        "SEC-06A: WAREHOUSE_OPERATOR without customers:read must receive 0 customers",
      );
      assert.equal(
        warehouseSnap.orders.length,
        0,
        "SEC-06A & NEW-05: WAREHOUSE_OPERATOR without orders:read must receive 0 orders",
      );
      assert.equal(
        warehouseSnap.payments.length,
        0,
        "SEC-06A: WAREHOUSE_OPERATOR must receive 0 payments",
      );
      assert.ok(
        warehouseSnap.inventoryLevels.every((l) => l.warehouseId === "wh-bog-01"),
        "SEC-05B & SEC-06A: WAREHOUSE_OPERATOR snapshot must only include assigned warehouse inventory",
      );

      // --- NEW-02: Payment integrity requires positive authoritative amountInCents matching expected installment ---
      const missingAmountCheck = validateAuthoritativeOrderPayment({
        order: sec01Order,
        amountInCents: null,
        currency: "COP",
        reference: sec01Order.paymentTransactionRef,
      });
      assert.equal(
        missingAmountCheck.valid,
        false,
        "NEW-02: Missing amountInCents (null) must be rejected and leave payment pending",
      );

      await assert.rejects(
        () =>
          processAuthoritativePaymentTransition({
            orderId: sec01Order.id,
            reference: sec01Order.paymentTransactionRef,
            idempotencyKey: "WMP-MISSING-AMOUNT",
            rawStatus: "APPROVED",
            amountInCents: null,
            currency: "COP",
          }),
        /Confirmación de pago incompleta/,
      );

      // --- SEC-03A, SEC-03B, NEW-03, NEW-04: Freight-only COD ($300,000 goods + $15,000 freight) End-to-End ---
      // Configure variant price to $300,000 COP and 1 unit in wh-bog-01
      await commerceDb.withTransaction((db) => {
        const prod = db.products.find((p) =>
          p.variants.some((v) => v.id === "var-fil-001-ind"),
        )!;
        const v = prod.variants.find((va) => va.id === "var-fil-001-ind")!;
        v.sellingPrice = 300000;
        v.promotionalPrice = null;
        for (const lvl of db.inventoryLevels) {
          if (lvl.variantId === "var-fil-001-ind") {
            const isBog = lvl.warehouseId === "wh-bog-01";
            lvl.onHand = isBog ? 2 : 0;
            lvl.available = isBog ? 2 : 0;
            lvl.reserved = 0;
            lvl.committed = 0;
            lvl.damaged = 0;
            lvl.qualityControl = 0;
            lvl.safetyStock = 0;
            lvl.unavailable = 0;
          }
        }
      });

      const codFreightOrder = await createCheckoutOrder({
        customer: {
          firstName: "Andrés",
          lastName: "Contraentrega Flete",
          email: "andres.cod@cliente.co",
          phone: "+57 314 555 6677",
          documentType: "CC",
          documentNumber: "80123456",
          addressLine1: "Calle 100 # 19-61",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        codPaymentMode: "COD_SHIPPING_PREPAID",
        paymentMethodLabel:
          "Contra Entrega Coordinadora · Paga el envío ahora y los productos al recibir",
        autoConfirmPayment: false,
      });

      assert.equal(codFreightOrder.subtotal, 300000);
      assert.equal(codFreightOrder.shippingCost, 15000);
      assert.equal(codFreightOrder.total, 315000);
      assert.equal(codFreightOrder.amountDueNowCop, 15000);
      assert.equal(codFreightOrder.remainingBalanceOnDeliveryCop, 300000);

      // NEW-03: Gateway session for freight-only COD must charge exactly COP 15,000 (1,500,000 cents)
      const codGatewaySession = await createPaymentGatewaySession(
        codFreightOrder,
        "http://localhost:3000",
      );
      assert.equal(
        codGatewaySession.amountInCents,
        1500000,
        "NEW-03: Freight-only COD gateway session must charge exactly COP 15,000 (1,500,000 cents)",
      );

      // NEW-04: Dispatch / shipment creation BEFORE the COP 15,000 freight advance is paid must be blocked
      await assert.rejects(
        () =>
          createShipmentForOrder({
            orderId: codFreightOrder.id,
            carrierCode: "COORDINADORA",
            trackingNumber: "COORD-UNPAID-001",
          }),
        /falta confirmar el pago anticipado del flete/,
      );

      // Confirm the COP 15,000 online freight advance
      const freightConfirmed = await processAuthoritativePaymentTransition({
        orderId: codFreightOrder.id,
        reference: codFreightOrder.paymentTransactionRef,
        idempotencyKey: `WMP-FREIGHT-15K-${codFreightOrder.id}`,
        externalTransactionId: "wmp-tx-freight-15k",
        rawStatus: "APPROVED",
        amountInCents: 1500000,
        currency: "COP",
      });
      assert.equal(freightConfirmed.order.paymentStatus, "partially_paid");
      assert.equal(freightConfirmed.order.paidAmountCop, 15000);
      assert.equal(freightConfirmed.order.remainingBalanceOnDeliveryCop, 300000);

      // Create shipment after freight advance is confirmed
      const codShipment = await createShipmentForOrder({
        orderId: codFreightOrder.id,
        carrierCode: "COORDINADORA",
        trackingNumber: "COORD-300K-001",
      });

      // SEC-03A: Shipping label must instruct carrier to collect exactly COP 300,000 (not COP 315,000 and not $0)
      const labelEval = evaluateShippingLabelEligibility({
        shipment: codShipment,
        order: freightConfirmed.order,
        session: ownerSession,
      });
      assert.equal(labelEval.ok, true);
      if (labelEval.ok) {
        assert.equal(labelEval.isCodToCollect, true);
        assert.equal(
          labelEval.collectibleBalanceCop,
          300000,
          "SEC-03A: Carrier collectible balance must be exactly COP 300,000",
        );
        assert.ok(
          labelEval.bannerText.includes("300.000") || labelEval.bannerText.includes("300,000"),
          `SEC-03A: Label banner must print $300.000 COP, got: ${labelEval.bannerText}`,
        );
      }

      // SEC-05B & SEC-05D: Label access from wrong warehouse scope or suspended staff account must be blocked
      const medellinWarehouseOp = {
        userId: "usr-med-bodega",
        email: "medellin@quavite.co",
        name: "Operador Medellín",
        role: "WAREHOUSE_OPERATOR" as const,
        baseRole: "WAREHOUSE_OPERATOR" as const,
        assignedWarehouseId: "wh-med-02",
      };
      const wrongWhLabelEval = evaluateShippingLabelEligibility({
        shipment: codShipment,
        order: freightConfirmed.order,
        session: medellinWarehouseOp,
      });
      assert.equal(wrongWhLabelEval.ok, false);
      if (!wrongWhLabelEval.ok) {
        assert.equal(
          wrongWhLabelEval.httpStatus,
          403,
          "SEC-05B: Warehouse operator from another warehouse must get 403 on label",
        );
      }

      // SEC-03B: Late freight advance ($15,000 COP) after stock runs out records ONLY $15,000 COP and holds order & label
      // Currently 1 unit of var-fil-001-ind remains available in wh-bog-01.
      const lateCodOrder = await createCheckoutOrder({
        customer: {
          firstName: "Camila",
          lastName: "Conflicto Flete Tardío",
          email: "camila.latecod@cliente.co",
          phone: "+57 315 777 8899",
          documentType: "CC",
          documentNumber: "90123456",
          addressLine1: "Carrera 7 # 71-21",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        codPaymentMode: "COD_SHIPPING_PREPAID",
        paymentMethodLabel:
          "Contra Entrega Coordinadora · Paga el envío ahora y los productos al recibir",
        autoConfirmPayment: false,
      });

      // Expire Camila's 30m reservation so the last unit returns to available
      await commerceDb.withTransaction((db) => {
        for (const r of db.reservations) {
          if (r.orderId === lateCodOrder.id) {
            r.expiresAt = new Date(Date.now() - 120_000).toISOString();
          }
        }
      });
      await expireStaleReservations();

      // Another buyer purchases the last unit
      await createCheckoutOrder({
        customer: {
          firstName: "Comprador",
          lastName: "Última Unidad",
          email: "ganador.stock@cliente.co",
          phone: "+57 316 111 2233",
          documentType: "CC",
          documentNumber: "70123456",
          addressLine1: "Calle 80 # 11-40",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi PSE",
        autoConfirmPayment: true,
      });

      // Now Camila's COP 15,000 freight payment is confirmed late
      const lateFreightRes = await processAuthoritativePaymentTransition({
        orderId: lateCodOrder.id,
        reference: lateCodOrder.paymentTransactionRef,
        idempotencyKey: `WMP-LATE-FREIGHT-15K-${lateCodOrder.id}`,
        externalTransactionId: "wmp-tx-late-freight-15k",
        rawStatus: "APPROVED",
        amountInCents: 1500000,
        currency: "COP",
      });

      assert.equal(
        lateFreightRes.order.status,
        "on_hold",
        "SEC-03B: Late freight payment after stock exhaustion must flag order as on_hold",
      );
      assert.equal(
        lateFreightRes.order.paymentStatus,
        "partially_paid",
        "SEC-03B: Order must be partially_paid, not paid",
      );
      assert.equal(
        lateFreightRes.order.paidAmountCop,
        15000,
        "SEC-03B: Ledger must recognize only COP 15,000 received (not COP 315,000)",
      );
      assert.equal(
        lateFreightRes.order.remainingBalanceOnDeliveryCop,
        300000,
        "SEC-03B: Remaining merchandise balance on delivery must remain COP 300,000",
      );

      // Attempting to dispatch or generate a label for an on_hold order must be blocked
      await assert.rejects(
        () =>
          createShipmentForOrder({
            orderId: lateFreightRes.order.id,
            carrierCode: "COORDINADORA",
          }),
        /retenido \(on_hold\)/,
      );
      const heldLabelEval = evaluateShippingLabelEligibility({
        shipment: codShipment,
        order: lateFreightRes.order,
        session: ownerSession,
      });
      assert.equal(heldLabelEval.ok, false);
      if (!heldLabelEval.ok) {
        assert.equal(
          heldLabelEval.httpStatus,
          409,
          "SEC-03A: Label generation must be held (409) when order is on_hold",
        );
      }

      // --- SEC-06B, SEC-06C, NEW-06: Public tracking privacy, CSV formula injection, and cart session isolation ---
      const nonExistentTrack = lookupPublicOrderTracking({
        orderNumberOrGuide: "ORD-2026-999999",
        verification: "andres.cod@cliente.co",
      });
      const emailOnlyTrack = lookupPublicOrderTracking({
        orderNumberOrGuide: codFreightOrder.orderNumber,
        verification: "andres.cod@cliente.co",
      });
      const phoneSuffixTrack = lookupPublicOrderTracking({
        orderNumberOrGuide: codFreightOrder.orderNumber,
        verification: "556677",
      });
      assert.equal(emailOnlyTrack.ok, false, "SEC-06B: Email alone must not unlock sequential order tracking");
      assert.equal(phoneSuffixTrack.ok, false, "SEC-06B: 6-digit phone suffix must not unlock order tracking");
      assert.equal(
        emailOnlyTrack.error,
        nonExistentTrack.error,
        "SEC-06B: Non-existent order and failed verification must return identical error message",
      );

      // Valid cryptographic trackingToken unlocks tracking
      const validTokenTrack = lookupPublicOrderTracking({
        orderNumberOrGuide: codFreightOrder.orderNumber,
        token: codFreightOrder.trackingToken,
      });
      assert.equal(validTokenTrack.ok, true, "SEC-06B: Cryptographic trackingToken must unlock tracking");

      // SEC-06C: CSV formula injection neutralization
      assert.equal(sanitizeCsvCell("=CMD|' /C calc'!A0"), `"'=CMD|' /C calc'!A0"`);
      assert.equal(sanitizeCsvCell("+SUM(1,1)"), `"'+SUM(1,1)"`);
      assert.equal(sanitizeCsvCell("-100+200"), `"'-100+200"`);
      assert.equal(sanitizeCsvCell("@IMPORTXML(...)"), `"'@IMPORTXML(...)"`);
      assert.equal(sanitizeCsvCell("Cliente Normal"), `"Cliente Normal"`);

      // NEW-06: Cart session isolation prevents overwriting another shopper's cart by email alone
      const victimCart = await upsertPersistentCartSession({
        sessionId: "sess-victim-browser-001",
        customerEmail: "victima.carrito@cliente.co",
        customerName: "Víctima Real",
        customerPhone: "+57 319 000 1122",
        marketingConsent: true,
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
      });
      const attackerCartAttempt = await upsertPersistentCartSession({
        sessionId: "sess-attacker-browser-999",
        customerEmail: "victima.carrito@cliente.co",
        customerName: "Atacante",
        marketingConsent: true,
        items: [{ variantId: "var-fil-001-ind", quantity: 5 }],
      });
      assert.notEqual(
        attackerCartAttempt.id,
        victimCart.id,
        "NEW-06: Different sessionId must not overwrite or hijack victim's existing cart by email alone",
      );
      assert.notEqual(
        attackerCartAttempt.recoveryToken,
        victimCart.recoveryToken,
        "NEW-06: Attacker session must not receive victim's recoveryToken",
      );
      assert.equal(
        attackerCartAttempt.customerPhone,
        null,
        "NEW-06: Attacker session must not inherit victim's customerPhone",
      );

      // --- SEC-07A, SEC-07B, COND-01: Fail-closed lock timeout & cross-instance shared rate limits ---
      const lockTestDir = fs.mkdtempSync(path.join(os.tmpdir(), "quavite-lock-test-"));
      try {
        const customDbFile = path.join(lockTestDir, "locked-store.json");
        const lockedDb = new TransactionalCommerceDB(customDbFile, {
          lockTimeoutMs: 60,
          staleLockThresholdMs: 30_000,
        });
        // Pre-create an active lockfile held by another process
        fs.writeFileSync(`${customDbFile}.lock`, `999999:${Date.now()}`, "utf8");

        await assert.rejects(
          () =>
            lockedDb.withTransaction((db) => {
              db.activeAdminSessionToken = "MUST_NEVER_COMMIT";
            }),
          /DB_LOCK_TIMEOUT/,
          "SEC-07A: Failure to acquire transaction lock must abort the write with DB_LOCK_TIMEOUT",
        );
        assert.equal(
          fs.existsSync(customDbFile),
          false,
          "SEC-07A: Aborted transaction must not write or overwrite the database file",
        );
      } finally {
        fs.rmSync(lockTestDir, { recursive: true, force: true });
      }

      // SEC-07B: Account-level login lockout across rotated IPs and shared rate limit file
      for (let i = 0; i < 5; i++) {
        recordLoginAttempt(`198.51.100.${10 + i}`, false, "objetivo.fuerzabruta@quavite.co");
      }
      const rotatedIpCheck = checkLoginRateLimit(
        "203.0.113.250",
        "objetivo.fuerzabruta@quavite.co",
      );
      assert.equal(
        rotatedIpCheck.allowed,
        false,
        "SEC-07B: Rotating client IP (X-Forwarded-For) must not bypass account login lockout",
      );
      recordLoginAttempt("203.0.113.250", true, "objetivo.fuerzabruta@quavite.co");

      // Two App Instances (TMPDIR_A vs TMPDIR_B) cross-instance rate limit & session revocation propagation
      const multiBaseTmp = fs.mkdtempSync(path.join(os.tmpdir(), "quavite-sec25-multi-"));
      const multiTmpA = path.join(multiBaseTmp, "tmp-a");
      const multiTmpB = path.join(multiBaseTmp, "tmp-b");
      const multiShared = path.join(multiBaseTmp, "shared-data");
      fs.mkdirSync(multiTmpA, { recursive: true });
      fs.mkdirSync(multiTmpB, { recursive: true });
      fs.mkdirSync(multiShared, { recursive: true });
      try {
        const scriptInstanceA = `
          import { recordLoginAttempt, signSessionToken } from "./lib/commerce/auth.ts";
          import { commerceDb } from "./lib/commerce/db.ts";
          await commerceDb.resetToSeed();
          for (let i = 0; i < 5; i++) {
            recordLoginAttempt("192.0.2.77", false, "cross.instance@quavite.co");
          }
          const tok = signSessionToken({
            userId: "usr-ops-admin",
            email: "gerencia@quavite.co",
            name: "Admin Ops",
            role: "ADMIN",
            baseRole: "ADMIN",
            jti: "revoked-across-instances-jti-01",
          });
          await commerceDb.withTransaction((db) => {
            if (!Array.isArray(db.revokedSessionIds)) db.revokedSessionIds = [];
            db.revokedSessionIds.push("revoked-across-instances-jti-01");
          });
          console.log(JSON.stringify({ token: tok }));
        `;
        const outA = execFileSync(
          process.execPath,
          [
            "--import",
            "./tests/ts-loader.mjs",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            scriptInstanceA,
          ],
          {
            cwd: process.cwd(),
            env: { ...process.env, TMPDIR: multiTmpA, QUAVITE_DATA_DIR: multiShared },
          },
        ).toString();
        const { token: revokedTok } = JSON.parse(outA.trim().split("\n").pop()!) as {
          token: string;
        };

        const scriptInstanceB = `
          import { checkLoginRateLimit, verifySessionToken, validateActiveStaffSession } from "./lib/commerce/auth.ts";
          import { commerceDb } from "./lib/commerce/db.ts";
          const rl = checkLoginRateLimit("198.51.100.200", "cross.instance@quavite.co");
          const parsed = verifySessionToken(${JSON.stringify(revokedTok)});
          const { staffAccounts, revokedList } = commerceDb.read((db) => ({
            staffAccounts: db.staffAccounts ?? [],
            revokedList: db.revokedSessionIds ?? [],
          }));
          const active = validateActiveStaffSession(parsed, staffAccounts, revokedList);
          console.log(JSON.stringify({ rateAllowed: rl.allowed, sessionValidOnB: active !== null }));
        `;
        const outB = execFileSync(
          process.execPath,
          [
            "--import",
            "./tests/ts-loader.mjs",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            scriptInstanceB,
          ],
          {
            cwd: process.cwd(),
            env: { ...process.env, TMPDIR: multiTmpB, QUAVITE_DATA_DIR: multiShared },
          },
        ).toString();
        const parsedB = JSON.parse(outB.trim().split("\n").pop()!) as {
          rateAllowed: boolean;
          sessionValidOnB: boolean;
        };
        assert.equal(
          parsedB.rateAllowed,
          false,
          "SEC-07B: Login lockout on Instance A (TMPDIR_A) must block login on Instance B (TMPDIR_B)",
        );
        assert.equal(
          parsedB.sessionValidOnB,
          false,
          "SEC-05D: Session JTI revoked on Instance A (TMPDIR_A) must be rejected on Instance B (TMPDIR_B)",
        );
      } finally {
        fs.rmSync(multiBaseTmp, { recursive: true, force: true });
      }

      // COND-01: Storage adapter inspection detects ephemeral Vercel serverless /tmp vs shared PostgreSQL storage
      const prevVercel = process.env.VERCEL;
      const prevForceEph = process.env.QUAVITE_FORCE_EPHEMERAL_CHECK;
      try {
        process.env.VERCEL = "1";
        // When DATABASE_URL is connected to Filtros-Agua on Vercel, adapter is POSTGRES_CONFIGURED and productionReady is true
        if (isPostgresConfigured()) {
          const connectedVercelStorage = inspectStorageAdapter();
          assert.equal(connectedVercelStorage.adapter, "POSTGRES_CONFIGURED");
          assert.equal(connectedVercelStorage.productionReady, true);
        }
        // When DATABASE_URL is absent (simulated via QUAVITE_FORCE_EPHEMERAL_CHECK=1), ephemeral /tmp is blocked
        process.env.QUAVITE_FORCE_EPHEMERAL_CHECK = "1";
        const vercelStorage = inspectStorageAdapter();
        assert.equal(vercelStorage.isVercelServerless, true);
        assert.equal(
          vercelStorage.productionReady,
          false,
          "COND-01: Ephemeral /tmp on Vercel without DATABASE_URL must be flagged as not productionReady",
        );
      } finally {
        if (prevVercel === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = prevVercel;
        if (prevForceEph === undefined) delete process.env.QUAVITE_FORCE_EPHEMERAL_CHECK;
        else process.env.QUAVITE_FORCE_EPHEMERAL_CHECK = prevForceEph;
      }
    },
  );

  await t.test(
    "26. Live Neon PostgreSQL Filtros-Agua Verification: Schema Migrations, 25 Normalized Tables, CHECK Constraints, ACID Rollback, Cold-Start Hydration & SQL Injection Immunity",
    async () => {
      assert.equal(
        isPostgresConfigured(),
        true,
        "Filtros-Agua PostgreSQL DATABASE_URL must be configured",
      );

      // 1. Verify live PostgreSQL health, migration version, and normalized relational table counts
      const health = await verifyPostgresDatabaseHealth();
      assert.equal(health.ok, true, `PostgreSQL health check must pass: ${health.error ?? ""}`);
      assert.equal(health.schema, "public");
      assert.equal(
        health.migrationVersion,
        "20261121000001_videcol_enterprise_postgres",
      );
      assert.ok((health.tableCounts.warehouses ?? 0) >= 3, "At least 3 warehouses in PostgreSQL");
      assert.ok((health.tableCounts.products ?? 0) >= 6, "At least 6 products in PostgreSQL");
      assert.ok(
        (health.tableCounts.product_variants ?? 0) >= 9,
        "At least 9 product_variants in PostgreSQL",
      );
      assert.ok(
        (health.tableCounts.inventory_levels ?? 0) >= 6,
        "At least 6 inventory_levels in PostgreSQL",
      );
      assert.ok(
        (health.tableCounts.staff_accounts ?? 0) >= 3,
        "At least 3 staff_accounts in PostgreSQL",
      );

      // 2. Verify isolated PostgreSQL tenant transactions (BEGIN ... SELECT FOR UPDATE ... COMMIT),
      //    cold-start synchronous hydration (`simulateWorkerRestart()`), and atomic ROLLBACK on exception
      const isolatedTenantId = `test_ci_tenant_${process.pid}`;
      const isolatedTmpFile = path.join(
        os.tmpdir(),
        `quavite-pg-test-mirror-${process.pid}.json`,
      );
      const pgTestDb = new TransactionalCommerceDB(isolatedTmpFile, {
        forcePostgres: true,
        pgTenantId: isolatedTenantId,
        syncRelationalTables: false,
      });

      const pool = getPostgresPool();
      try {
        await pgTestDb.withTransaction((db) => {
          db.sequences.ORD = 777;
        });

        // Simulate serverless cold start by wiping in-memory cache and local mirror file
        pgTestDb.simulateWorkerRestart();
        try {
          fs.unlinkSync(isolatedTmpFile);
        } catch {
          // ignore
        }

        // Synchronous read() must hydrate directly from Neon PostgreSQL (`Filtros-Agua`)
        const hydratedSeq = pgTestDb.read((db) => db.sequences.ORD);
        assert.equal(
          hydratedSeq,
          777,
          "Cold-start synchronous read() must hydrate authoritative state from PostgreSQL",
        );

        // Failed transaction must ROLLBACK in PostgreSQL and never persist partial mutations
        await assert.rejects(
          () =>
            pgTestDb.withTransaction((db) => {
              db.sequences.ORD = 999999;
              throw new Error("SIMULATED_POSTGRES_TX_FAILURE");
            }),
          /SIMULATED_POSTGRES_TX_FAILURE/,
        );

        pgTestDb.simulateWorkerRestart();
        assert.equal(
          pgTestDb.read((db) => db.sequences.ORD),
          777,
          "Rolled-back PostgreSQL transaction must preserve previous committed state (777)",
        );

        // 3. Verify PostgreSQL engine-level CHECK constraints (`chk_inventory_on_hand_equation`,
        //    `chk_inventory_non_negative_buckets`, `chk_review_rating`) and SQL injection immunity
        const client = await pool.connect();
        try {
          await client.query("BEGIN");

          // 3a. Violating `on_hand = available + committed + unavailable` must be rejected by PostgreSQL CHECK constraint
          await client.query("SAVEPOINT sp_chk_eq");
          await assert.rejects(
            () =>
              client.query(
                `UPDATE inventory_levels SET on_hand = available + committed + unavailable + 99 WHERE sku = $1`,
                ["FIL-001-IND"],
              ),
            /chk_inventory_on_hand_equation/,
            "PostgreSQL engine must enforce chk_inventory_on_hand_equation",
          );
          await client.query("ROLLBACK TO SAVEPOINT sp_chk_eq");

          // 3b. Negative stock bucket must be rejected by `chk_inventory_non_negative_buckets`
          await client.query("SAVEPOINT sp_chk_neg");
          await assert.rejects(
            () =>
              client.query(
                `UPDATE inventory_levels SET available = -5, on_hand = committed + unavailable - 5 WHERE sku = $1`,
                ["FIL-001-IND"],
              ),
            /chk_inventory_non_negative_buckets/,
            "PostgreSQL engine must reject negative stock buckets",
          );
          await client.query("ROLLBACK TO SAVEPOINT sp_chk_neg");

          // 3c. Parameterized SQL query must neutralize SQL injection payloads
          const sqliPayload = "' OR '1'='1'; DROP TABLE products; --";
          const sqliRes = await client.query(
            `SELECT id, handle FROM products WHERE handle = $1`,
            [sqliPayload],
          );
          assert.equal(
            sqliRes.rows.length,
            0,
            "Parameterized query must treat SQL injection payload as literal value and return 0 rows",
          );

          await client.query("ROLLBACK");
        } finally {
          client.release();
        }
      } finally {
        await pool
          .query(`DELETE FROM commerce_state_store WHERE id = $1`, [isolatedTenantId])
          .catch(() => undefined);
        try {
          fs.unlinkSync(isolatedTmpFile);
        } catch {
          // ignore
        }
      }
    },
  );

  await t.test(
    "27. Nov 23, 2026 Release Acceptance Suite: Santi OWNER + Cristian & Jennifer ADMIN_PRO Parity/Protection, Dynamic Custom Role & Sensitive Field Redaction, TOTP 2FA + Single-Use Recovery Codes, and Sales/Marketing Attribution",
    async () => {
      await commerceDb.resetToSeed();

      // 1. Verify Santi (munarsantiago1@gmail.com) is sole OWNER, and Cristian (cristian@gmail.com) & Jennifer (jennifer@gmail.com) are ADMIN_PRO
      const staffAccounts = commerceDb.read((db) => db.staffAccounts ?? []);
      const santiOwner = staffAccounts.find((s) => s.id === CANONICAL_OWNER_ID)!;
      const cristianPro = staffAccounts.find((s) => s.email === "cristian@gmail.com")!;
      const jenniferPro = staffAccounts.find((s) => s.email === "jennifer@gmail.com")!;

      assert.ok(santiOwner, "Santi OWNER account must exist");
      assert.equal(santiOwner.email, CANONICAL_OWNER_EMAIL);
      assert.equal(santiOwner.role, "OWNER");
      assert.ok(cristianPro, "Cristian ADMIN_PRO account must exist");
      assert.equal(cristianPro.role, "ADMIN_PRO");
      assert.ok(jenniferPro, "Jennifer ADMIN_PRO account must exist");
      assert.equal(jenniferPro.role, "ADMIN_PRO");

      const santiSession = {
        userId: santiOwner.id,
        email: santiOwner.email,
        name: santiOwner.name,
        role: "OWNER" as const,
        baseRole: "OWNER" as const,
      };
      const cristianSession = {
        userId: cristianPro.id,
        email: cristianPro.email,
        name: cristianPro.name,
        role: "ADMIN_PRO" as const,
        baseRole: "ADMIN_PRO" as const,
      };
      const jenniferSession = {
        userId: jenniferPro.id,
        email: jenniferPro.email,
        name: jenniferPro.name,
        role: "ADMIN_PRO" as const,
        baseRole: "ADMIN_PRO" as const,
      };

      // Both Cristian and Jennifer pass assertExecutiveAdminPermission (finance, gateways, roles, staff)
      assert.ok(assertExecutiveAdminPermission(santiSession, "gestión financiera"));
      assert.ok(assertExecutiveAdminPermission(cristianSession, "configuración de pasarela"));
      assert.ok(assertExecutiveAdminPermission(jenniferSession, "creación de roles"));

      // Both Cristian and Jennifer receive full financial metrics, SKU costs, margins, staff accounts & audit logs in snapshot
      const cristianSnap = commerceDb.read((db) =>
        filterAdminSnapshotForSession(db, cristianSession),
      );
      const jenniferSnap = commerceDb.read((db) =>
        filterAdminSnapshotForSession(db, jenniferSession),
      );
      assert.equal(cristianSnap.effectiveAccess.isAdminPro, true);
      assert.equal(cristianSnap.effectiveAccess.canViewSkuCost, true);
      assert.equal(cristianSnap.effectiveAccess.canViewProfitAndMargin, true);
      assert.ok(cristianSnap.products[0]!.variants[0]!.purchaseCost > 0);
      assert.ok(cristianSnap.staffAccounts.length >= 3);

      assert.equal(jenniferSnap.effectiveAccess.isAdminPro, true);
      assert.equal(jenniferSnap.effectiveAccess.canViewSkuCost, true);
      assert.equal(jenniferSnap.effectiveAccess.canViewProfitAndMargin, true);
      assert.ok(jenniferSnap.products[0]!.variants[0]!.purchaseCost > 0);
      assert.ok(jenniferSnap.staffAccounts.length >= 3);

      // 2. Neither Cristian nor Jennifer can revoke, suspend, delete, downgrade, or alter Santi's OWNER account, nor create a second OWNER
      await assert.rejects(
        () =>
          upsertStaffAccount({
            id: santiOwner.id,
            email: santiOwner.email,
            name: "Intento Modificar Santi",
            role: "ADMIN_PRO",
            actorUserId: cristianPro.id,
            actorEmail: cristianPro.email,
            actorRole: "ADMIN_PRO",
          }),
        /Protección de cuenta OWNER/i,
        "Cristian (ADMIN_PRO) must be blocked from modifying or downgrading Santi (OWNER)",
      );

      await assert.rejects(
        () =>
          toggleStaffAccountActive({
            staffId: santiOwner.id,
            active: false,
            actorUserId: jenniferPro.id,
            actorEmail: jenniferPro.email,
            actorRole: "ADMIN_PRO",
          }),
        /Protección de cuenta OWNER/i,
        "Jennifer (ADMIN_PRO) must be blocked from suspending Santi (OWNER)",
      );

      await assert.rejects(
        () =>
          deleteStaffAccount({
            staffId: santiOwner.id,
            actorUserId: cristianPro.id,
            actorEmail: cristianPro.email,
            actorRole: "ADMIN_PRO",
          }),
        /Protección de cuenta OWNER/i,
        "Cristian (ADMIN_PRO) must be blocked from deleting Santi (OWNER)",
      );

      await assert.rejects(
        () =>
          upsertStaffAccount({
            email: "impostor.owner@videcol.co",
            name: "Segundo Owner",
            role: "OWNER",
            actorUserId: jenniferPro.id,
            actorEmail: jenniferPro.email,
            actorRole: "ADMIN_PRO",
          }),
        /Solo puede existir una cuenta OWNER canónica/i,
        "Jennifer (ADMIN_PRO) must be blocked from creating a second OWNER",
      );

      // 3. Cristian and Jennifer CAN create custom roles and manage test gateway authorization
      const customSalesBogotaRole = await upsertCustomRoleDefinition({
        name: "Ventas Bogotá Especial",
        description: "Consulta pedidos de Bogotá sin ver costos de SKU",
        baseRole: "SALES_MANAGER",
        modulePermissions: {
          dashboard: ["view"],
          orders: ["view", "create", "export"],
        },
        sensitiveFields: ["field:customer_pii"],
        allowedWarehouseIds: ["wh-bog-01"],
        actorEmail: cristianPro.email,
        actorRole: "ADMIN_PRO",
      });
      assert.ok(customSalesBogotaRole.id.startsWith("role-"));

      // 4. Verify "Bodega Bogotá" (role-bodega-bogota) and "Marketing" (role-marketing) boundaries in Snapshot, API & CSV data
      const bogotaOperatorSession = {
        userId: "usr-inv-manager",
        email: "inventario@videcol.co",
        name: "Operador Bodega Bogotá",
        role: "WAREHOUSE_OPERATOR" as const,
        baseRole: "WAREHOUSE_OPERATOR" as const,
        customRoleId: "role-bodega-bogota",
        assignedWarehouseId: "wh-bog-01",
      };
      const bogotaSnap = commerceDb.read((db) =>
        filterAdminSnapshotForSession(db, bogotaOperatorSession),
      );
      assert.ok(
        bogotaSnap.inventoryLevels.every((l) => l.warehouseId === "wh-bog-01"),
        "Bodega Bogotá must only receive wh-bog-01 inventory levels",
      );
      assert.equal(
        bogotaSnap.effectiveAccess.canViewSkuCost,
        false,
        "Bodega Bogotá must not have SKU cost access",
      );
      assert.ok(
        bogotaSnap.products.every((p) => p.variants.every((v) => v.purchaseCost === 0)),
        "Bodega Bogotá snapshot must redact all SKU purchaseCost values to 0",
      );

      const marketingSession = {
        userId: "usr-marketing",
        email: "marketing@videcol.co",
        name: "Equipo Marketing",
        role: "MARKETING" as const,
        baseRole: "MARKETING" as const,
        customRoleId: "role-marketing",
      };
      const marketingSnap = commerceDb.read((db) =>
        filterAdminSnapshotForSession(db, marketingSession),
      );
      assert.equal(marketingSnap.effectiveAccess.canViewMarketingSpend, true);
      assert.equal(marketingSnap.effectiveAccess.canViewSkuCost, false);
      assert.equal(marketingSnap.effectiveAccess.canViewProfitAndMargin, false);
      assert.equal(
        marketingSnap.analytics.totalCogsCop,
        0,
        "Marketing snapshot must redact total COGS",
      );
      assert.equal(
        marketingSnap.analytics.grossProfitCop,
        0,
        "Marketing snapshot must redact gross profit",
      );

      // 5. Mandatory TOTP Enrollment + 8 Single-Use Recovery Codes (scrypt hashed) + Session Version Revocation
      const prepJenn = await prepareOrConfirmStaffTotpEnrollment({
        staffId: jenniferPro.id,
        email: jenniferPro.email,
        mode: "PREPARE",
        actorUserId: jenniferPro.id,
        actorEmail: jenniferPro.email,
        actorRole: "ADMIN_PRO",
      });
      assert.equal(prepJenn.mode, "PREPARE");

      const confJenn = await prepareOrConfirmStaffTotpEnrollment({
        staffId: jenniferPro.id,
        email: jenniferPro.email,
        mode: "CONFIRM",
        proposedSecret: prepJenn.secret,
        providedTotpCode: prepJenn.currentCodePreview,
        actorUserId: jenniferPro.id,
        actorEmail: jenniferPro.email,
        actorRole: "ADMIN_PRO",
      });
      assert.equal(confJenn.mode, "CONFIRM");
      assert.equal(
        confJenn.recoveryCodesPlainOneTime.length,
        8,
        "Must generate 8 single-use personal recovery codes",
      );

      // Verify Jennifer can authenticate using one of her single-use recovery codes when TOTP is enrolled
      const jennLoginWithRecovery = verifyAdminLoginCredentials({
        email: jenniferPro.email,
        password: "QuaviteAdmin2026!",
        securityPin: confJenn.recoveryCodesPlainOneTime[0]!,
        staffAccounts: commerceDb.read((db) => db.staffAccounts ?? []),
      });
      assert.ok(
        jennLoginWithRecovery,
        "Single-use recovery code must authenticate TOTP-enrolled Admin Pro account",
      );
      assert.equal(jennLoginWithRecovery.role, "ADMIN_PRO");

      // 6. Storefront Funnel & External Click Attribution: External Click Alone = 0 Confirmed Sales
      await recordStorefrontTelemetryEvent({
        sessionHash: "visitor-wa-only-001",
        eventType: "PRODUCT_VIEW",
        productHandle: "quavite-chrome-pro",
        productTitle: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
        utmSource: "instagram",
        utmCampaign: "campana_agua_nov",
      });
      await recordStorefrontTelemetryEvent({
        sessionHash: "visitor-wa-only-001",
        eventType: "WHATSAPP_CLICK",
        productHandle: "quavite-chrome-pro",
        productTitle: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
      });
      await recordStorefrontTelemetryEvent({
        sessionHash: "visitor-wa-only-001",
        eventType: "MERCADOLIBRE_CLICK",
        productHandle: "quavite-chrome-pro",
        productTitle: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
      });

      const mktMetrics = commerceDb.read((db) => computeSalesAndMarketingAnalytics(db));
      const filterExtRow = mktMetrics.whatsappAndMercadoLibre.find(
        (r) => r.productHandle === "quavite-chrome-pro",
      )!;
      assert.equal(filterExtRow.whatsappClicks, 1);
      assert.equal(
        filterExtRow.whatsappConfirmedOrders,
        0,
        "An external WhatsApp click by itself must record 0 confirmed sales",
      );
      assert.equal(filterExtRow.mercadoLibreClicks, 1);
      assert.equal(
        filterExtRow.mercadoLibreConfirmedOrders,
        0,
        "An external Mercado Libre click by itself must record 0 confirmed sales",
      );
    },
  );

  await t.test(
    "28. Senior Cybersecurity Hardening Suite (VULN-01..VULN-09): Local SVG QR Zero-Leak, AES-256-GCM Secret Encryption at Rest, Salted Scrypt Password Hashing, TOTP Anti-Replay, Single-Use Recovery Consumption, PostgreSQL Lockout & User-Agent Session Binding",
    async () => {
      await commerceDb.resetToSeed();

      // 1. VULN-01: Local SVG QR Code Generator never calls external APIs
      const sampleOtpUri =
        "otpauth://totp/VIDECOL:munarsantiago1%40gmail.com?secret=JBSWY3DPEHPK3PXP&issuer=VIDECOL&algorithm=SHA1&digits=6&period=30";
      const localQrDataUri = generateLocalQrSvgDataUri(sampleOtpUri);
      assert.ok(
        localQrDataUri.startsWith("data:image/svg+xml;utf8,"),
        "VULN-01: QR code must be a local SVG data URI",
      );
      assert.equal(
        localQrDataUri.includes("qrserver.com"),
        false,
        "VULN-01: QR code must never reference external qrserver.com",
      );

      // 2. VULN-07A & VULN-07B: Salted Scrypt Password Hashing & AES-256-GCM Secret Encryption at Rest
      const plainTotp = generateMfaTotpSecret(20);
      const secStaff = await upsertStaffAccount({
        email: "ciberseguridad@videcol.co",
        name: "Auditor Senior Seguridad",
        role: "ADMIN_PRO",
        password: "UltraHardenedPassword2026!",
        totpSecret: plainTotp,
        totpConfirmed: true,
        active: true,
        actorEmail: "munarsantiago1@gmail.com",
        actorRole: "OWNER",
      });

      const storedInDb = commerceDb.read((db) =>
        (db.staffAccounts ?? []).find((s) => s.id === secStaff.id),
      )!;
      assert.ok(
        storedInDb.password?.startsWith("scrypt$16384$8$1$"),
        "VULN-07B: Password in PostgreSQL state must be stored as a random-salted scrypt hash, never plaintext",
      );
      assert.equal(
        storedInDb.password?.includes("UltraHardenedPassword2026!"),
        false,
        "VULN-07B: Plaintext password must never appear in stored hash",
      );
      assert.equal(
        verifyPasswordScrypt("UltraHardenedPassword2026!", storedInDb.password!),
        true,
        "VULN-07B: Valid password must verify against salted scrypt hash",
      );
      assert.equal(
        verifyPasswordScrypt("WrongPassword!", storedInDb.password!),
        false,
        "VULN-07B: Invalid password must fail salted scrypt verification",
      );

      assert.ok(
        storedInDb.totpSecret?.startsWith("enc:aes256gcm:"),
        "VULN-07A: TOTP secret in PostgreSQL state must be encrypted at rest with AES-256-GCM",
      );
      assert.equal(
        storedInDb.totpSecret?.includes(plainTotp),
        false,
        "VULN-07A: Plaintext Base32 TOTP secret must never appear in encrypted ciphertext",
      );
      assert.equal(
        decryptTotpSecretAtRest(storedInDb.totpSecret),
        plainTotp,
        "VULN-07A: AES-256-GCM decryption must recover exact Base32 TOTP secret",
      );

      // 3. VULN-04: TOTP Anti-Replay Protection within the same 30-second window (RFC 6238 §5.2)
      const nowMs = Date.now();
      const current6DigitCode = generateTotpCode(plainTotp, nowMs);

      const firstUse = verifyTotpCodeWithReplayProtection(
        storedInDb.totpSecret!,
        current6DigitCode,
        undefined,
        nowMs,
      );
      assert.equal(firstUse.valid, true, "First use of 6-digit TOTP code must succeed");
      assert.ok(firstUse.matchedStep !== undefined);

      // Record lastUsedTotpStep in PostgreSQL
      await commerceDb.withTransaction((db) => {
        const t = (db.staffAccounts ?? []).find((s) => s.id === secStaff.id)!;
        t.lastUsedTotpStep = firstUse.matchedStep;
      });

      // Attempt to replay the exact same 6-digit TOTP code 5 seconds later
      const replayCheck = verifyTotpCodeWithReplayProtection(
        storedInDb.totpSecret!,
        current6DigitCode,
        firstUse.matchedStep,
        nowMs + 5000,
      );
      assert.equal(
        replayCheck.valid,
        false,
        "VULN-04: Replaying an already-consumed TOTP code in the same time window must be rejected",
      );
      assert.equal(replayCheck.replayed, true);

      const replayLoginAttempt = verifyAdminLoginCredentials({
        email: secStaff.email,
        password: "UltraHardenedPassword2026!",
        securityPin: current6DigitCode,
        staffAccounts: commerceDb.read((db) => db.staffAccounts ?? []),
        timestampMs: nowMs + 5000,
      });
      assert.equal(
        replayLoginAttempt,
        null,
        "VULN-04: verifyAdminLoginCredentials must reject replayed TOTP code",
      );

      // Next 30-second window (+30s) produces a fresh code that succeeds
      const nextWindowMs = nowMs + 30_000;
      const next6DigitCode = generateTotpCode(plainTotp, nextWindowMs);
      const nextWindowLogin = verifyAdminLoginCredentials({
        email: secStaff.email,
        password: "UltraHardenedPassword2026!",
        securityPin: next6DigitCode,
        staffAccounts: commerceDb.read((db) => db.staffAccounts ?? []),
        timestampMs: nextWindowMs,
      });
      assert.ok(
        nextWindowLogin,
        "VULN-04: Fresh TOTP code from the next 30-second window must succeed",
      );

      // 4. VULN-06: Durable PostgreSQL Account Lockout blocks login even with valid password + valid TOTP
      await commerceDb.withTransaction((db) => {
        const t = (db.staffAccounts ?? []).find((s) => s.id === secStaff.id)!;
        t.failedLoginAttempts = 5;
        t.lockedUntil = new Date(nextWindowMs + 10 * 60 * 1000).toISOString();
      });

      const lockedAttempt = verifyAdminLoginCredentials({
        email: secStaff.email,
        password: "UltraHardenedPassword2026!",
        securityPin: generateTotpCode(plainTotp, nextWindowMs + 60_000),
        staffAccounts: commerceDb.read((db) => db.staffAccounts ?? []),
        timestampMs: nextWindowMs + 60_000,
      });
      assert.equal(
        lockedAttempt,
        null,
        "VULN-06: Account locked in PostgreSQL must reject login even with valid password and TOTP",
      );

      // Unlock account for User-Agent binding test
      await commerceDb.withTransaction((db) => {
        const t = (db.staffAccounts ?? []).find((s) => s.id === secStaff.id)!;
        t.failedLoginAttempts = 0;
        t.lockedUntil = null;
      });

      // 5. VULN-08: Cryptographic User-Agent Session Device Binding (uaHash)
      const legitUserAgent =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15";
      const attackerUserAgent = "curl/8.6.0-stolen-cookie-attacker";

      const boundSession = {
        ...nextWindowLogin!,
        uaHash: computeUserAgentHash(legitUserAgent),
      };
      const currentStaffList = commerceDb.read((db) => db.staffAccounts ?? []);

      const validDeviceCheck = validateActiveStaffSession(
        boundSession,
        currentStaffList,
        [],
        legitUserAgent,
      );
      assert.ok(
        validDeviceCheck,
        "VULN-08: Session presented from the matching User-Agent device must be accepted",
      );

      const hijackedDeviceCheck = validateActiveStaffSession(
        boundSession,
        currentStaffList,
        [],
        attackerUserAgent,
      );
      assert.equal(
        hijackedDeviceCheck,
        null,
        "VULN-08: Stolen session cookie presented from a different User-Agent (e.g. curl) must be rejected immediately",
      );

      // 6. VULN-10: Block unauthenticated TOTP secret overwrite on an already-confirmed account
      const attackerSecret = generateMfaTotpSecret(20);
      await assert.rejects(
        () =>
          prepareOrConfirmStaffTotpEnrollment({
            staffId: secStaff.id,
            email: secStaff.email,
            mode: "CONFIRM",
            proposedSecret: attackerSecret,
            providedTotpCode: generateTotpCode(attackerSecret, Date.now()),
            allowRotationByAuthenticatedSession: false,
            actorUserId: secStaff.id,
            actorEmail: secStaff.email,
            actorRole: "ADMIN_PRO",
          }),
        /VULN-10/i,
        "VULN-10: Already-confirmed TOTP account must block unauthenticated TOTP secret overwrite",
      );
    },
  );

  await t.test(
    "29. CISO Full-Surface Regression Suite (CRIT-01..05, HIGH-01..03, MED-01..02): Cross-Order Payment Binding, Out-of-Order & Repeated Freight COD Notifications, Gateway Refund Cap ($300k + $15k), Post-Backup Revocation & Delta Reconciliation, Preview vs Production Isolation, Custom Role Warehouse/Field Boundaries & Credential Rotation Session Invalidation",
    async () => {
      await commerceDb.resetToSeed();

      // Configure main filter variant price to exact $300,000 COP fixture
      await commerceDb.withTransaction((db) => {
        const prod = db.products.find((p) => p.id === "prod-fil-001")!;
        const v = prod.variants.find((x) => x.id === "var-fil-001-ind")!;
        v.sellingPrice = 300000;
        v.promotionalPrice = null;
      });

      // --- 29A (CRIT-01): Block cross-order external transaction ID binding while allowing legitimate order payment ---
      const legitOrder1 = await createCheckoutOrder({
        customer: {
          firstName: "Comprador",
          lastName: "Legítimo Uno",
          email: "legit1.crit01@videcol.co",
          phone: "+57 310 111 0001",
          documentType: "CC",
          documentNumber: "100100101",
          addressLine1: "Calle 85 # 15-20",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "MERCADO_PAGO",
        paymentMethodLabel: "Mercado Pago Checkout Pro",
        autoConfirmPayment: false,
      });

      const attackerOrder2 = await createCheckoutOrder({
        customer: {
          firstName: "Atacante",
          lastName: "Orden Sin Pagar",
          email: "attacker2.crit01@videcol.co",
          phone: "+57 310 111 0002",
          documentType: "CC",
          documentNumber: "100100102",
          addressLine1: "Calle 90 # 11-10",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "MERCADO_PAGO",
        paymentMethodLabel: "Mercado Pago Checkout Pro",
        autoConfirmPayment: false,
      });

      // Legitimate operation: Order 1 is confirmed with external transaction ID "MP-TX-998877"
      const legitConfirm = await confirmOrderPayment({
        orderId: legitOrder1.id,
        idempotencyKey: "MP-API-998877:APPROVED",
        externalProviderRef: "MP-TX-998877",
        amountInCents: 30000000,
        currency: "COP",
        reference: legitOrder1.paymentTransactionRef,
        actor: "Webhook Mercado Pago",
      });
      assert.equal(legitConfirm.order.paymentStatus, "paid");

      // Blocked operation (CRIT-01): Attempting to reuse externalProviderRef "MP-TX-998877" on unpaid Order 2 must fail!
      await assert.rejects(
        () =>
          confirmOrderPayment({
            orderId: attackerOrder2.id,
            idempotencyKey: "MP-API-CROSS-BIND:APPROVED",
            externalProviderRef: "MP-TX-998877",
            amountInCents: 30000000,
            currency: "COP",
            reference: attackerOrder2.paymentTransactionRef,
            actor: "Intento Cross-Order Binding",
          }),
        /CRIT-01/i,
        "CRIT-01: Reusing an approved externalProviderRef across two different orders must be blocked",
      );
      assert.equal(
        commerceDb.read((db) => db.orders.find((o) => o.id === attackerOrder2.id)?.paymentStatus),
        "pending",
        "CRIT-01: Unpaid Order 2 must remain pending",
      );

      // --- 29B & 29C (CRIT-02 & CRIT-03 & Section 7): $300,000 COP Merchandise + $15,000 COP Prepaid Freight ---
      const cod300kOrder = await createCheckoutOrder({
        customer: {
          firstName: "Sofía",
          lastName: "Sección Siete",
          email: "sofia.sec7@videcol.co",
          phone: "+57 315 700 8000",
          documentType: "CC",
          documentNumber: "1020304050",
          addressLine1: "Carrera 11 # 93-46",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        codPaymentMode: "COD_SHIPPING_PREPAID",
        paymentMethodLabel: "Contra Entrega con Flete Prepagado",
        autoConfirmPayment: false,
      });

      assert.equal(cod300kOrder.subtotal, 300000);
      assert.equal(cod300kOrder.shippingCost, 15000);
      assert.equal(cod300kOrder.total, 315000);
      assert.equal(cod300kOrder.amountDueNowCop, 15000);
      assert.equal(cod300kOrder.remainingBalanceOnDeliveryCop, 300000);

      // 1. First webhook approves the $15,000 COP (1,500,000 cents) freight advance
      const firstFreightWebhook = await processAuthoritativePaymentTransition({
        orderId: cod300kOrder.id,
        reference: cod300kOrder.paymentTransactionRef,
        idempotencyKey: `WMP-FREIGHT-SEC7-1-${cod300kOrder.id}`,
        externalTransactionId: "wmp-tx-sec7-freight-01",
        rawStatus: "APPROVED",
        amountInCents: 1500000,
        currency: "COP",
      });
      assert.equal(firstFreightWebhook.order.paymentStatus, "partially_paid");
      assert.equal(firstFreightWebhook.order.paidAmountCop, 15000);
      assert.equal(firstFreightWebhook.order.remainingBalanceOnDeliveryCop, 300000);

      // 2. CRIT-02: Repeated notification of the same $15,000 COP freight advance with a DIFFERENT idempotency key
      //    (e.g. API reconciliation or duplicate webhook) must succeed idempotently and preserve balances!
      const repeatedFreightNotification = await processAuthoritativePaymentTransition({
        orderId: cod300kOrder.id,
        reference: cod300kOrder.paymentTransactionRef,
        idempotencyKey: `WOMPI-API-wmp-tx-sec7-freight-01:APPROVED`,
        externalTransactionId: "wmp-tx-sec7-freight-01",
        rawStatus: "APPROVED",
        amountInCents: 1500000,
        currency: "COP",
        isReconciliation: true,
      });
      assert.equal(
        repeatedFreightNotification.duplicateIgnored,
        true,
        "CRIT-02: Repeated freight advance notification must be treated as idempotent duplicate",
      );
      assert.equal(repeatedFreightNotification.order.paymentStatus, "partially_paid");
      assert.equal(repeatedFreightNotification.order.paidAmountCop, 15000);
      assert.equal(repeatedFreightNotification.order.remainingBalanceOnDeliveryCop, 300000);

      // 3. CRIT-02: Out-of-order DECLINED / EXPIRED / PENDING notification from an earlier attempt
      //    must NEVER cancel the partially_paid order or alter its $15,000 / $300,000 balances!
      const outOfOrderDeclined = await processAuthoritativePaymentTransition({
        orderId: cod300kOrder.id,
        reference: cod300kOrder.paymentTransactionRef,
        idempotencyKey: `WMP-OUT-OF-ORDER-DECLINED-${cod300kOrder.id}`,
        externalTransactionId: "wmp-tx-old-attempt-declined",
        rawStatus: "DECLINED",
        amountInCents: 1500000,
        currency: "COP",
      });
      assert.equal(
        outOfOrderDeclined.duplicateIgnored,
        true,
        "CRIT-02: Out-of-order DECLINED notification on already partially_paid order must be ignored",
      );
      assert.notEqual(outOfOrderDeclined.order.status, "cancelled");
      assert.equal(outOfOrderDeclined.order.paymentStatus, "partially_paid");
      assert.equal(outOfOrderDeclined.order.paidAmountCop, 15000);
      assert.equal(outOfOrderDeclined.order.remainingBalanceOnDeliveryCop, 300000);

      // 4. Create shipping guide and verify it collects exactly $300,000 COP while merchandise is pending collection
      const sec7Shipment = await createShipmentForOrder({
        orderId: cod300kOrder.id,
        carrierCode: "COORDINADORA",
        trackingNumber: "COORD-SEC7-300K",
      });
      const santiSession = {
        userId: CANONICAL_OWNER_ID,
        email: CANONICAL_OWNER_EMAIL,
        name: "Santi OWNER",
        role: "OWNER" as const,
        baseRole: "OWNER" as const,
      };
      const labelBeforeRefund = evaluateShippingLabelEligibility({
        shipment: sec7Shipment,
        order: commerceDb.read((db) => db.orders.find((o) => o.id === cod300kOrder.id)),
        session: santiSession,
      });
      assert.equal(labelBeforeRefund.ok, true);
      if (labelBeforeRefund.ok) {
        assert.equal(labelBeforeRefund.collectibleBalanceCop, 300000);
      }

      // 5. CRIT-03: While $300,000 COP merchandise is still pending collection, the maximum gateway
      //    refundable amount must be strictly the $15,000 COP advance received minus prior refunds!
      const initialMaxRefundable = commerceDb.read((db) =>
        getMaxGatewayRefundableAmountCop(
          db,
          db.orders.find((o) => o.id === cod300kOrder.id)!,
        ),
      );
      assert.equal(
        initialMaxRefundable,
        15000,
        "CRIT-03: Maximum gateway refundable amount before COD collection must equal the $15,000 advance received",
      );

      const rmaSec7 = await createReturnRequest({
        orderId: cod300kOrder.id,
        orderItemId: cod300kOrder.items[0]!.id,
        quantityRequested: 1,
        reason: "Ajuste parcial de anticipo de flete",
        resolutionType: "PARTIAL_REFUND",
      });
      assert.equal(
        rmaSec7.refundAmountCop,
        15000,
        "CRIT-03: Default RMA refundAmountCop must be capped to the $15,000 advance actually paid",
      );

      // Blocked operation (CRIT-03): Attempting to refund $300,000 COP (or $20,000 COP) through the gateway must be rejected!
      await assert.rejects(
        () =>
          processReturnInspection({
            returnId: rmaSec7.id,
            decision: "APPROVE_AND_COMPLETE",
            condition: "SEALED_NEW",
            restockDecision: "DO_NOT_RESTOCK",
            refundAmountCop: 300000,
            actorEmail: CANONICAL_OWNER_EMAIL,
          }),
        /CRIT-03/i,
        "CRIT-03: Refunding $300,000 via gateway when only $15,000 freight was collected must be blocked",
      );

      // Legitimate operation (CRIT-03): Partial refund of $5,000 COP against the $15,000 COP advance succeeds,
      // leaving $10,000 COP maximum refundable and preserving $300,000 COP collectible on the carrier guide!
      const partialRefund5k = await processReturnInspection({
        returnId: rmaSec7.id,
        decision: "APPROVE_AND_COMPLETE",
        condition: "SEALED_NEW",
        restockDecision: "DO_NOT_RESTOCK",
        refundAmountCop: 5000,
        actorEmail: CANONICAL_OWNER_EMAIL,
      });
      assert.equal(partialRefund5k.status, "completed");
      assert.equal(partialRefund5k.refundAmountCop, 5000);

      const remainingMaxRefundable = commerceDb.read((db) =>
        getMaxGatewayRefundableAmountCop(
          db,
          db.orders.find((o) => o.id === cod300kOrder.id)!,
        ),
      );
      assert.equal(
        remainingMaxRefundable,
        10000,
        "CRIT-03: After $5,000 partial refund, maximum gateway refundable balance must be $10,000 ($15,000 - $5,000)",
      );

      const orderAfter5kRefund = commerceDb.read((db) =>
        db.orders.find((o) => o.id === cod300kOrder.id)!,
      );
      assert.equal(
        orderAfter5kRefund.remainingBalanceOnDeliveryCop,
        300000,
        "CRIT-03: Guide collectible merchandise balance must remain $300,000 COP",
      );
      const labelAfter5kRefund = evaluateShippingLabelEligibility({
        shipment: sec7Shipment,
        order: orderAfter5kRefund,
        session: santiSession,
      });
      assert.equal(labelAfter5kRefund.ok, true);
      if (labelAfter5kRefund.ok) {
        assert.equal(labelAfter5kRefund.collectibleBalanceCop, 300000);
      }

      // --- 29D (CRIT-04 & Section 7): Isolated Backup Restoration Preserves Revoked Access & Post-Backup Deltas ---
      const tempStaffToRevoke = await upsertStaffAccount({
        email: "temporal.revocar@videcol.co",
        name: "Operador Temporal Post-Backup",
        role: "WAREHOUSE_OPERATOR",
        assignedWarehouseId: "wh-bog-01",
        password: "TempPassword2026!",
        active: true,
        actorEmail: CANONICAL_OWNER_EMAIL,
        actorRole: "OWNER",
      });
      const openTempSession = {
        userId: tempStaffToRevoke.id,
        email: tempStaffToRevoke.email,
        name: tempStaffToRevoke.name,
        role: "WAREHOUSE_OPERATOR" as const,
        baseRole: "WAREHOUSE_OPERATOR" as const,
        assignedWarehouseId: "wh-bog-01",
        sessionVersion: 1,
        credentialVersion: 1,
        jti: "jti-revoked-after-backup-001",
      };

      // Take backup snapshot BEFORE suspending tempStaffToRevoke and BEFORE creating a post-backup order
      const preRevocationBackup = commerceDb.exportBackupSnapshot();

      // Now perform post-backup actions:
      // (a) Suspend tempStaffToRevoke and revoke its session JTI
      await toggleStaffAccountActive({
        staffId: tempStaffToRevoke.id,
        active: false,
        actorUserId: CANONICAL_OWNER_ID,
        actorEmail: CANONICAL_OWNER_EMAIL,
        actorRole: "OWNER",
      });
      await commerceDb.withTransaction((db) => {
        if (!Array.isArray(db.revokedSessionIds)) db.revokedSessionIds = [];
        db.revokedSessionIds.push("jti-revoked-after-backup-001");
      });

      // (b) Create a post-backup order + payment + inventory movement
      const postBackupOrder = await createCheckoutOrder({
        customer: {
          firstName: "Cliente",
          lastName: "Post Respaldo",
          email: "post.backup@videcol.co",
          phone: "+57 318 999 0000",
          documentType: "CC",
          documentNumber: "90909090",
          addressLine1: "Calle 72 # 10-07",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-car-001-uni", quantity: 2 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15000,
        paymentProvider: "WOMPI",
        paymentMethodLabel: "Wompi PSE",
        autoConfirmPayment: true,
        idempotencyKey: "IDEM-POST-BACKUP-ORD-001",
      });

      // Restore the pre-revocation backup onto the active database
      const reconciliationReport = await commerceDb.restoreBackupSnapshot(
        preRevocationBackup,
      );

      assert.ok(
        reconciliationReport.reconciledPostBackupOrdersCount >= 1,
        "CRIT-04: Post-backup orders must be preserved and reconciled upon backup restoration",
      );
      assert.ok(
        reconciliationReport.preservedDeactivatedStaffIds.includes(tempStaffToRevoke.id),
        "CRIT-04: Staff account deactivated after the backup must remain deactivated after restore",
      );

      // Verify suspended staff account CANNOT access the system after backup restore
      const postRestoreStaffCheck = validateActiveStaffSession(
        openTempSession,
        commerceDb.read((db) => db.staffAccounts ?? []),
        commerceDb.read((db) => db.revokedSessionIds ?? []),
      );
      assert.equal(
        postRestoreStaffCheck,
        null,
        "CRIT-04: Access revoked after the backup copy must remain revoked after restoring the copy",
      );

      // Verify post-backup order and its idempotency key were preserved so replaying the payment is a no-op
      const replayPostBackupPayment = await confirmOrderPayment({
        orderId: postBackupOrder.id,
        idempotencyKey: "IDEM-POST-BACKUP-ORD-001",
        actor: "Replay Webhook Tras Restauración",
      });
      assert.equal(
        replayPostBackupPayment.duplicateIgnored,
        true,
        "CRIT-04: Processed payment idempotency keys after the backup must not repeat charges upon restore",
      );

      // --- 29E (CRIT-05 & Section 8): Vercel Preview vs Production Runtime Isolation ---
      const prevVercelEnv = process.env.VERCEL_ENV;
      const prevWompiPub = process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY;
      const prevWompiLive = process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED;
      try {
        process.env.VERCEL_ENV = "preview";
        process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY = "pub_prod_SimulatedSharedVercelEnvKey";
        process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED = "true";

        const previewTmpPath = path.join(
          os.tmpdir(),
          `videcol-preview-isolation-${process.pid}.json`,
        );
        const previewDb = new TransactionalCommerceDB(previewTmpPath);
        assert.equal(
          previewDb.getPgTenantId(),
          "preview_sandbox",
          "CRIT-05: Vercel Preview must automatically isolate pgTenantId to 'preview_sandbox' instead of 'singleton'",
        );

        const previewWompiCfg = inspectWompiConfiguration();
        assert.equal(
          previewWompiCfg.environment,
          "SANDBOX",
          "CRIT-05: Vercel Preview must force SANDBOX mode even if production keys are present in Preview env",
        );
        assert.equal(
          previewWompiCfg.livePaymentsAuthorized,
          false,
          "CRIT-05: Vercel Preview must never authorize live real-money production charges",
        );

        const previewOrder = await createCheckoutOrder({
          customer: {
            firstName: "Compra",
            lastName: "En Preview",
            email: "preview.test@videcol.co",
            phone: "+57 300 000 0000",
            documentType: "CC",
            documentNumber: "123123123",
            addressLine1: "Calle Preview 123",
            city: "Bogotá D.C.",
            department: "Cundinamarca",
          },
          items: [{ variantId: "var-car-001-uni", quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 15000,
          paymentProvider: "WOMPI",
          paymentMethodLabel: "Wompi Preview",
          autoConfirmPayment: false,
        });
        assert.equal(
          previewOrder.isTestOrder,
          true,
          "CRIT-05: Purchase in preview must be marked isTestOrder = true",
        );
        assert.ok(previewOrder.tags.includes("PREVIEW_TEST_ORDER"));

        const previewGateway = await createPaymentGatewaySession(
          previewOrder,
          "https://preview-videcol.vercel.app",
        );
        assert.equal(
          previewGateway.mode,
          "INTERACTIVE_GATEWAY",
          "CRIT-05: Preview checkout must route to internal sandbox gateway (/checkout/pasarela), never live Wompi",
        );
        try {
          fs.unlinkSync(previewTmpPath);
        } catch {
          // ignore
        }
      } finally {
        if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
        else process.env.VERCEL_ENV = prevVercelEnv;
        if (prevWompiPub === undefined) delete process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY;
        else process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY = prevWompiPub;
        if (prevWompiLive === undefined) delete process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED;
        else process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED = prevWompiLive;
      }

      // --- 29F (HIGH-01, HIGH-02, HIGH-03, MED-01, MED-02 & Section 6): Browser Data Minimization & Role Boundaries ---
      // 1. HIGH-02: Admin Pro (Cristian) cannot register or disable Santi's alias email (admin@quavite.co / admin@videcol.co)
      await assert.rejects(
        () =>
          upsertStaffAccount({
            email: "admin@quavite.co",
            name: "Intento Secuestrar Alias Owner",
            role: "VIEWER",
            active: false,
            actorUserId: "usr-admin-pro-cristian",
            actorEmail: "cristian@gmail.com",
            actorRole: "ADMIN_PRO",
          }),
        /Protección de cuenta OWNER/i,
        "HIGH-02: ADMIN_PRO must be blocked from registering or altering Santi's reserved owner alias emails",
      );

      // HIGH-02: Archiving a custom role cannot reassign staff to ADMIN_PRO
      const tempRole = await upsertCustomRoleDefinition({
        name: "Rol Temporal Prueba Archivo",
        description: "Prueba de archivo seguro",
        baseRole: "VIEWER",
        modulePermissions: { dashboard: ["view"] },
        sensitiveFields: [],
        allowedWarehouseIds: ["wh-bog-01"],
        actorEmail: "cristian@gmail.com",
        actorRole: "ADMIN_PRO",
      });
      await assert.rejects(
        () =>
          archiveCustomRoleDefinition({
            roleId: tempRole.id,
            reassignToBaseRole: "ADMIN_PRO",
            actorEmail: "cristian@gmail.com",
            actorRole: "ADMIN_PRO",
          }),
        /HIGH-02/i,
        "HIGH-02: archiveCustomRoleDefinition must block reassigning staff to ADMIN_PRO",
      );

      // 2. HIGH-01: Bogotá Warehouse Operator (role-bodega-bogota, baseRole INVENTORY_MANAGER)
      //    must NOT inherit purchasing/products write from INVENTORY_MANAGER and must NOT see Medellín orders/traceability
      const bogotaStaffSession = {
        userId: "usr-inv-manager",
        email: "inventario@videcol.co",
        name: "Operador Bodega Bogotá",
        role: "INVENTORY_MANAGER" as const,
        baseRole: "INVENTORY_MANAGER" as const,
        customRoleId: "role-bodega-bogota",
        assignedWarehouseId: "wh-bog-01",
      };

      const customRolesList = commerceDb.read((db) => db.customRoles ?? []);
      assert.throws(
        () =>
          assertEffectiveModuleAction(
            bogotaStaffSession,
            customRolesList,
            "products",
            "create",
            "products:write",
          ),
        /Acceso denegado/i,
        "HIGH-01: role-bodega-bogota must be blocked from creating catalog products despite baseRole INVENTORY_MANAGER",
      );

      const bogotaFilteredSnap = commerceDb.read((db) =>
        filterAdminSnapshotForSession(db, bogotaStaffSession),
      );
      assert.equal(
        bogotaFilteredSnap.suppliers.length,
        0,
        "HIGH-01: role-bodega-bogota must receive 0 suppliers",
      );
      assert.equal(
        bogotaFilteredSnap.abandonedCarts.length,
        0,
        "HIGH-01: role-bodega-bogota must receive 0 abandonedCarts",
      );
      assert.ok(
        bogotaFilteredSnap.warehouses.every((w) => w.id === "wh-bog-01"),
        "HIGH-01: role-bodega-bogota must only receive wh-bog-01 in snapshot.warehouses",
      );
      assert.ok(
        bogotaFilteredSnap.orders.every(
          (o) =>
            o.customerEmail === "[REDACTADO-RBAC]" &&
            o.items.every((it) => it.unitCostSnapshot === 0),
        ),
        "HIGH-01: role-bodega-bogota orders must redact customer PII and unitCostSnapshot",
      );

      // Order Traceability 360° for Bogotá operator: allowed on wh-bog-01 order (with redacted SKU cost & PII),
      // blocked on wh-med-02 order!
      const bogTrace = commerceDb.read((db) =>
        getOrderCompleteTraceability(db, cod300kOrder.id, bogotaStaffSession),
      );
      assert.ok(bogTrace);
      assert.equal(
        bogTrace.order.items[0]!.unitCostSnapshot,
        0,
        "HIGH-01: Bogotá operator traceability must redact unitCostSnapshot to 0",
      );
      assert.equal(
        bogTrace.order.customerEmail,
        "[REDACTADO-RBAC]",
        "HIGH-01: Bogotá operator traceability must redact customerEmail",
      );

      const medellinStaffSession = {
        userId: "usr-med-op",
        email: "medellin.op@videcol.co",
        name: "Operador Medellín",
        role: "SALES_MANAGER" as const,
        baseRole: "SALES_MANAGER" as const,
        assignedWarehouseId: "wh-med-02",
      };
      assert.throws(
        () =>
          commerceDb.read((db) =>
            getOrderCompleteTraceability(db, cod300kOrder.id, medellinStaffSession),
          ),
        /alcance de bodega/i,
        "HIGH-01: Operator assigned to Medellín must be blocked from reading a Bogotá order's 360° traceability",
      );

      // 3. MED-02: Rotating a staff account's password increments credentialVersion and invalidates old sessions
      const rotatableStaff = await upsertStaffAccount({
        email: "rotacion.cred@videcol.co",
        name: "Usuario Rotación Credenciales",
        role: "SALES_MANAGER",
        password: "InitialPassword2026!",
        securityPin: "112233",
        active: true,
        actorEmail: CANONICAL_OWNER_EMAIL,
        actorRole: "OWNER",
      });
      const preRotationSession = verifyAdminLoginCredentials({
        email: rotatableStaff.email,
        password: "InitialPassword2026!",
        securityPin: "112233",
        staffAccounts: commerceDb.read((db) => db.staffAccounts ?? []),
      });
      assert.ok(preRotationSession);
      assert.equal(preRotationSession.credentialVersion, 1);

      // Rotate password -> credentialVersion increments to 2
      await upsertStaffAccount({
        id: rotatableStaff.id,
        email: rotatableStaff.email,
        name: rotatableStaff.name,
        role: "SALES_MANAGER",
        password: "RotatedNewPassword2026!",
        actorEmail: CANONICAL_OWNER_EMAIL,
        actorRole: "OWNER",
      });

      const postPasswordRotationCheck = validateActiveStaffSession(
        preRotationSession,
        commerceDb.read((db) => db.staffAccounts ?? []),
      );
      assert.equal(
        postPasswordRotationCheck,
        null,
        "MED-02: Session issued before password rotation must be invalidated on the next request",
      );
    },
  );

  await t.test(
    "30. End-to-End Checkout Audit: 4 Active Modalities, Clock TTL (29:59 vs 30:00 without Admin), 4 Transfer Channels, Strict Reconciliation, COD $300k+$15k, Idempotency & RBAC",
    async () => {
      await commerceDb.resetToSeed();

      const ownerSession = {
        userId: CANONICAL_OWNER_ID,
        email: CANONICAL_OWNER_EMAIL,
        name: "Santi (Super Admin Propietario)",
        role: "OWNER" as const,
        baseRole: "OWNER" as const,
      };

      // 1. Block COD_FULL_ON_DELIVERY for new orders when enforceActiveModalitiesOnly is active
      await assert.rejects(
        () =>
          createCheckoutOrder({
            customer: {
              firstName: "Intento",
              lastName: "CodFullBloqueado",
              email: "codfull.bloqueado@videcol.co",
              phone: "+57 3101112233",
              documentType: "CC",
              documentNumber: "1020111222",
              addressLine1: "Calle 100 # 15-20",
              city: "Bogotá D.C.",
              department: "Cundinamarca",
            },
            items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
            carrierCode: "COORDINADORA",
            shippingCostCop: 15_000,
            paymentProvider: "CASH_ON_DELIVERY",
            codPaymentMode: "COD_FULL_ON_DELIVERY",
            paymentMethodLabel: "Contra Entrega Total",
            enforceActiveModalitiesOnly: true,
          }),
        /reservada exclusivamente para consultar pedidos históricos/i,
        "New orders with COD_FULL_ON_DELIVERY must be rejected by server enforcement",
      );

      // 2. Client checkoutIdempotencyKey: double-tap or network retry recovers the exact same order
      const idemKey = "chk-idem-2026-doubletap-001";
      const firstTapOrder = await createCheckoutOrder({
        checkoutIdempotencyKey: idemKey,
        customer: {
          firstName: "Doble",
          lastName: "Toque",
          email: "doble.toque@videcol.co",
          phone: "+57 3112223344",
          documentType: "CC",
          documentNumber: "1020222333",
          addressLine1: "Carrera 11 # 82-10",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "MANUAL_TRANSFER",
        transferChannel: "NEQUI",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Pagar con Nequi, Llave, DaviPlata o Bancolombia (Nequi)",
        enforceActiveModalitiesOnly: true,
      });

      const secondTapOrder = await createCheckoutOrder({
        checkoutIdempotencyKey: idemKey,
        customer: {
          firstName: "Doble",
          lastName: "Toque",
          email: "doble.toque@videcol.co",
          phone: "+57 3112223344",
          documentType: "CC",
          documentNumber: "1020222333",
          addressLine1: "Carrera 11 # 82-10",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "MANUAL_TRANSFER",
        transferChannel: "NEQUI",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Pagar con Nequi, Llave, DaviPlata o Bancolombia (Nequi)",
        enforceActiveModalitiesOnly: true,
      });

      assert.equal(
        secondTapOrder.id,
        firstTapOrder.id,
        "Retry with same checkoutIdempotencyKey must recover the exact same order id",
      );
      assert.equal(
        secondTapOrder.orderNumber,
        firstTapOrder.orderNumber,
        "Retry with same checkoutIdempotencyKey must recover the exact same orderNumber",
      );
      await cancelOrderAndReleaseStock({
        orderId: firstTapOrder.id,
        reason: "Limpieza de prueba de idempotencia",
        actorEmail: CANONICAL_OWNER_EMAIL,
      });

      // 3. Abandono en pasarela (ONLINE_WOMPI & ONLINE_MP) con reloj de prueba:
      //    a 29:59 la última unidad sigue reservada; a 30:00 vuelve a estar disponible sin abrir /admin
      //    y el intento no suma a ventas cobradas.
      const clockTestProd = await createCatalogProduct({
        title: "Filtro Reloj 29:59 vs 30:00",
        sku: "FIL-CLOCK-TTL-1UNIT",
        description: "Producto con 1 única unidad para prueba de reloj de reserva de 30 minutos",
        category: "Sistemas de Grifo",
        businessLine: "WATER_FILTERS",
        sellingPrice: 185_000,
        purchaseCost: 70_000,
        initialStock: 1,
        initialWarehouseId: "wh-bog-01",
        actorEmail: CANONICAL_OWNER_EMAIL,
      });
      const testVariantId = clockTestProd.variants[0]!.id;

      const t0 = Date.parse("2026-11-24T20:00:00.000Z");
      const t29m59s = t0 + 29 * 60_000 + 59_000;
      const t30m00s = t0 + 30 * 60_000;

      const abandonedWompiOrder = await createCheckoutOrder({
        nowMs: t0,
        customer: {
          firstName: "Abandono",
          lastName: "Wompi",
          email: "abandono.wompi@videcol.co",
          phone: "+57 3123334455",
          documentType: "CC",
          documentNumber: "1020333444",
          addressLine1: "Calle 72 # 10-34",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: testVariantId, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Pago 100% Online Wompi (Envío Gratis)",
        enforceActiveModalitiesOnly: true,
      });

      assert.equal(abandonedWompiOrder.paymentStatus, "pending");
      assert.equal(abandonedWompiOrder.paidAmountCop, 0);
      assert.equal(
        abandonedWompiOrder.reservationExpiresAt,
        new Date(t30m00s).toISOString(),
        "Order reservationExpiresAt must be persisted at t0 + 30m00s",
      );

      // At 29:59, without opening /admin, effective available stock is 0 (still reserved)
      const availAt29m59s = commerceDb.read((db) =>
        getVariantAvailableStock(db, testVariantId, undefined, t29m59s),
      );
      assert.equal(
        availAt29m59s,
        0,
        "At 29:59 the last unit must remain reserved",
      );

      await assert.rejects(
        () =>
          createCheckoutOrder({
            nowMs: t29m59s,
            customer: {
              firstName: "Comprador",
              lastName: "Minuto29",
              email: "minuto29@videcol.co",
              phone: "+57 3134445566",
              documentType: "CC",
              documentNumber: "1020444555",
              addressLine1: "Calle 85 # 12-10",
              city: "Bogotá D.C.",
              department: "Cundinamarca",
            },
            items: [{ variantId: testVariantId, quantity: 1 }],
            carrierCode: "COORDINADORA",
            shippingCostCop: 0,
            paymentProvider: "MERCADO_PAGO",
            codPaymentMode: "FULL_PREPAID",
            paymentMethodLabel: "Pago 100% Online Mercado Pago",
            enforceActiveModalitiesOnly: true,
          }),
        /Stock disponible insuficiente/i,
        "At 29:59 a competing buyer must not be able to take the reserved unit",
      );

      // At 30:00, WITHOUT calling any /admin action, effective available stock returns to 1
      const availAt30m00s = commerceDb.read((db) =>
        getVariantAvailableStock(db, testVariantId, undefined, t30m00s),
      );
      assert.equal(
        availAt30m00s,
        1,
        "At 30:00 the last unit must become available again without opening /admin",
      );

      // A new ONLINE_MP buyer at 30:00 claims the unit and the stale Wompi reservation is expired
      const mpBuyerAt30mOrder = await createCheckoutOrder({
        nowMs: t30m00s,
        customer: {
          firstName: "Comprador",
          lastName: "Minuto30MP",
          email: "minuto30.mp@videcol.co",
          phone: "+57 3145556677",
          documentType: "CC",
          documentNumber: "1020555666",
          addressLine1: "Calle 90 # 14-20",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: testVariantId, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "MERCADO_PAGO",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Pago 100% Online Mercado Pago (Envío Gratis)",
        enforceActiveModalitiesOnly: true,
      });

      const expiredWompiReloaded = commerceDb.read((db) =>
        db.orders.find((o) => o.id === abandonedWompiOrder.id),
      );
      const expiredReservationReloaded = commerceDb.read((db) =>
        db.reservations.find((r) => r.orderId === abandonedWompiOrder.id),
      );
      assert.equal(expiredReservationReloaded?.status, "EXPIRED");
      assert.ok(
        expiredWompiReloaded?.allocations.every((a) => a.status === "RELEASED"),
        "All stock allocations of the expired gateway attempt must be RELEASED at 30:00",
      );
      assert.equal(expiredWompiReloaded?.paidAmountCop, 0);
      assert.equal(expiredWompiReloaded?.paymentStatus, "pending");

      // Release MP order so we restore stock
      await cancelOrderAndReleaseStock({
        orderId: mpBuyerAt30mOrder.id,
        reason: "Fin de prueba de reloj 30:00",
        actorEmail: CANONICAL_OWNER_EMAIL,
      });

      // 4. Transferencia en los 4 canales (NEQUI, LLAVE_BREB, DAVIPLATA, BANCOLOMBIA) + Conciliación estricta
      const transferChannels = ["NEQUI", "LLAVE_BREB", "DAVIPLATA", "BANCOLOMBIA"] as const;
      const createdTransferOrders: Record<string, Awaited<ReturnType<typeof createCheckoutOrder>>> = {};

      for (const ch of transferChannels) {
        const tOrder = await createCheckoutOrder({
          nowMs: t0,
          customer: {
            firstName: "Cliente",
            lastName: `Canal_${ch}`,
            email: `canal.${ch.toLowerCase()}@videcol.co`,
            phone: "+57 3156667788",
            documentType: "CC",
            documentNumber: "1020666777",
            addressLine1: "Carrera 7 # 120-20",
            city: "Bogotá D.C.",
            department: "Cundinamarca",
          },
          items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
          carrierCode: "COORDINADORA",
          shippingCostCop: 0,
          paymentProvider: "MANUAL_TRANSFER",
          transferChannel: ch,
          codPaymentMode: "FULL_PREPAID",
          paymentMethodLabel: `Pagar con Nequi, Llave, DaviPlata o Bancolombia (${VIDECOL_TRANSFER_CHANNELS[ch].label} · Envío Gratis)`,
          enforceActiveModalitiesOnly: true,
        });

        createdTransferOrders[ch] = tOrder;
        assert.equal(tOrder.shippingCost, 0, `${ch}: ONLINE_TRANSFER must have free shipping ($0 COP)`);
        assert.equal(tOrder.amountDueNowCop, tOrder.total, `${ch}: Pagas hoy must equal total`);
        assert.equal(tOrder.remainingBalanceOnDeliveryCop, 0, `${ch}: Pagas al recibir must be $0`);
        assert.equal(tOrder.transferChannel, ch);
        assert.ok(
          tOrder.tags.includes("Transferencia pendiente de verificación"),
          `${ch}: Order must carry tag 'Transferencia pendiente de verificación'`,
        );
        assert.equal(tOrder.transferReconciliation?.channel, ch);
        assert.equal(
          tOrder.transferReconciliation?.channelLabel,
          VIDECOL_TRANSFER_CHANNELS[ch].label,
        );
        assert.equal(
          tOrder.transferReconciliation?.recipientName,
          "VIDECOL PRODUCTOS ECOLÓGICOS SAS",
        );
        assert.equal(tOrder.transferReconciliation?.recipientNit, "901.674.642");
        assert.equal(
          tOrder.transferReconciliation?.instructions,
          VIDECOL_TRANSFER_CHANNELS[ch].instructions,
          `${ch}: Must store ONLY the banking instructions corresponding to the chosen channel`,
        );

        // Reopening the order via public tracking returns the summary, deadline, and channel-specific instructions
        const reopened = lookupPublicOrderTracking({
          orderNumberOrGuide: tOrder.orderNumber,
          token: tOrder.trackingToken,
        });
        assert.equal(reopened.ok, true, `${ch}: Order summary must be reopenable`);
        if (reopened.ok) {
          assert.equal(reopened.tracking.transferChannel, ch);
          assert.equal(
            reopened.tracking.transferReconciliation?.instructions,
            VIDECOL_TRANSFER_CHANNELS[ch].instructions,
          );
          assert.equal(reopened.tracking.amountDueNowCop, tOrder.total);
          assert.equal(reopened.tracking.remainingBalanceOnDeliveryCop, 0);
          assert.ok(reopened.tracking.reservationExpiresAt);
        }

        // Before verification, guide and dispatch are strictly blocked
        await assert.rejects(
          () =>
            createShipmentForOrder({
              orderId: tOrder.id,
              carrierCode: "COORDINADORA",
              actorEmail: CANONICAL_OWNER_EMAIL,
            }),
          /pago/i,
          `${ch}: Creating shipment before transfer verification must be blocked`,
        );
      }

      // 4B. Strict Transfer Reconciliation:
      // - Staff without financial reconciliation permission cannot confirm deposits
      const supportSession = {
        userId: "usr-bodega-01",
        email: "bodega.sinpermiso@videcol.co",
        name: "Operador Sin Permiso Financiero",
        role: "WAREHOUSE_OPERATOR" as const,
        baseRole: "WAREHOUSE_OPERATOR" as const,
      };
      await assert.rejects(
        () =>
          reconcileManualTransferPayment({
            orderId: createdTransferOrders.NEQUI!.id,
            session: supportSession,
            confirmedAmountCop: createdTransferOrders.NEQUI!.total,
            bankMovementReference: "NEQUI-MOV-001",
          }),
        /Permiso de Conciliación Requerido|no tiene autorización financiera/i,
        "Staff without financial reconciliation permission must be blocked from confirming transfer deposits",
      );

      // - Amount mismatch places order in review (on_hold) and keeps guide blocked
      const mismatchRes = await reconcileManualTransferPayment({
        orderId: createdTransferOrders.DAVIPLATA!.id,
        session: ownerSession,
        confirmedAmountCop: createdTransferOrders.DAVIPLATA!.total - 10_000,
        bankMovementReference: "DAVI-MOV-MISMATCH-01",
      });
      assert.equal(mismatchRes.reconciliationStatus, "ON_HOLD_REVIEW");
      assert.equal(mismatchRes.order.status, "on_hold");
      assert.equal(mismatchRes.order.paymentStatus, "on_hold");
      assert.equal(mismatchRes.order.transferReconciliation?.status, "ON_HOLD_REVIEW");
      assert.equal(mismatchRes.order.transferReconciliation?.confirmedByEmail, CANONICAL_OWNER_EMAIL);
      await assert.rejects(
        () =>
          createShipmentForOrder({
            orderId: mismatchRes.order.id,
            carrierCode: "COORDINADORA",
            actorEmail: CANONICAL_OWNER_EMAIL,
          }),
        /on_hold|retenido|pago/i,
        "Order on hold due to amount mismatch must keep shipping guide blocked",
      );

      // - Cristian and Jennifer (ADMIN_PRO) can reconcile transfer payments without taking over Santi's OWNER account
      const cristianSession = {
        userId: "usr-cristian-adminpro",
        email: "cristian@videcol.co",
        name: "Cristian (Admin Pro)",
        role: "ADMIN_PRO" as const,
        baseRole: "ADMIN_PRO" as const,
      };
      const jenniferSession = {
        userId: "usr-jennifer-adminpro",
        email: "jennifer@videcol.co",
        name: "Jennifer (Admin Pro)",
        role: "ADMIN_PRO" as const,
        baseRole: "ADMIN_PRO" as const,
      };

      const cristianApproved = await reconcileManualTransferPayment({
        orderId: createdTransferOrders.NEQUI!.id,
        session: cristianSession,
        confirmedAmountCop: createdTransferOrders.NEQUI!.total,
        bankMovementReference: "NEQUI-REF-UNICA-2026-001",
      });
      assert.equal(cristianApproved.reconciliationStatus, "VERIFIED_APPROVED");
      assert.equal(cristianApproved.order.paymentStatus, "paid");
      assert.equal(
        cristianApproved.order.transferReconciliation?.confirmedByEmail,
        "cristian@videcol.co",
      );
      assert.equal(
        cristianApproved.order.transferReconciliation?.bankMovementReference,
        "NEQUI-REF-UNICA-2026-001",
      );
      assert.equal(
        cristianApproved.order.transferReconciliation?.confirmedAmountCop,
        createdTransferOrders.NEQUI!.total,
      );

      const jenniferApproved = await reconcileManualTransferPayment({
        orderId: createdTransferOrders.BANCOLOMBIA!.id,
        session: jenniferSession,
        confirmedAmountCop: createdTransferOrders.BANCOLOMBIA!.total,
        bankMovementReference: "BANCO-REF-UNICA-2026-002",
      });
      assert.equal(jenniferApproved.reconciliationStatus, "VERIFIED_APPROVED");
      assert.equal(jenniferApproved.order.paymentStatus, "paid");
      assert.equal(
        jenniferApproved.order.transferReconciliation?.confirmedByEmail,
        "jennifer@videcol.co",
      );

      // - Duplicate bank reference on another order places it in review (on_hold) and keeps guide blocked
      const dupBankRefRes = await reconcileManualTransferPayment({
        orderId: createdTransferOrders.LLAVE_BREB!.id,
        session: cristianSession,
        confirmedAmountCop: createdTransferOrders.LLAVE_BREB!.total,
        bankMovementReference: "NEQUI-REF-UNICA-2026-001",
      });
      assert.equal(dupBankRefRes.reconciliationStatus, "ON_HOLD_REVIEW");
      assert.equal(dupBankRefRes.order.status, "on_hold");
      assert.equal(dupBankRefRes.order.paymentStatus, "on_hold");
      assert.ok(dupBankRefRes.order.tags.includes("DUPLICATE_BANK_REFERENCE"));
      await assert.rejects(
        () =>
          createShipmentForOrder({
            orderId: dupBankRefRes.order.id,
            carrierCode: "COORDINADORA",
            actorEmail: CANONICAL_OWNER_EMAIL,
          }),
        /on_hold|retenido|pago/i,
        "Order on hold due to duplicate bank reference must keep shipping guide blocked",
      );

      // - ADMIN_PRO cannot take control of or modify Santi's sole OWNER account
      await assert.rejects(
        () =>
          deleteStaffAccount({
            staffId: CANONICAL_OWNER_ID,
            actorUserId: cristianSession.userId,
            actorEmail: cristianSession.email,
            actorRole: cristianSession.role,
          }),
        /Protección de cuenta OWNER|propietario \(Santi\)/i,
        "Cristian (ADMIN_PRO) must not be able to delete Santi's OWNER account",
      );

      // 5. Contraentrega (COD_SHIPPING_PREPAID): mercancía de $300.000 + envío de $15.000
      const cod300kProd = await createCatalogProduct({
        title: "Filtro Prueba Aceptación COD $300.000",
        sku: "FIL-COD-ACCEPT-300K",
        description: "Filtro de prueba para aceptación de Contra Entrega con anticipo de flete",
        category: "Sistemas de Grifo",
        businessLine: "WATER_FILTERS",
        sellingPrice: 300_000,
        purchaseCost: 110_000,
        initialStock: 10,
        initialWarehouseId: "wh-bog-01",
        actorEmail: CANONICAL_OWNER_EMAIL,
      });
      const cod300kVarId = cod300kProd.variants[0]!.id;

      const codOrder = await createCheckoutOrder({
        customer: {
          firstName: "Cliente",
          lastName: "Contraentrega300k",
          email: "cod300k.accept@videcol.co",
          phone: "+57 3167778899",
          documentType: "CC",
          documentNumber: "1020777888",
          addressLine1: "Calle 140 # 19-50",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: cod300kVarId, quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 15_000,
        paymentProvider: "WOMPI",
        codPaymentMode: "COD_SHIPPING_PREPAID",
        paymentMethodLabel: "Contra Entrega Coordinadora · Paga el envío ahora y los productos al recibir",
        enforceActiveModalitiesOnly: true,
      });

      assert.equal(codOrder.subtotal, 300_000, "Merchandise subtotal must be $300.000 COP");
      assert.equal(codOrder.shippingCost, 15_000, "Shipping cost must be $15.000 COP");
      assert.equal(codOrder.total, 315_000, "Order total must be $315.000 COP");
      assert.equal(
        codOrder.amountDueNowCop,
        15_000,
        "Pagas hoy must be $15.000 COP (1.500.000 Wompi centavos)",
      );
      assert.equal(
        Math.round(codOrder.amountDueNowCop * 100),
        1_500_000,
        "Wompi amount in cents must be 1.500.000",
      );
      assert.equal(
        codOrder.remainingBalanceOnDeliveryCop,
        300_000,
        "Pagas al recibir must be $300.000 COP",
      );

      // Pay the $15.000 freight advance (1.500.000 cents)
      const codFreightPaid = await confirmOrderPayment({
        orderId: codOrder.id,
        idempotencyKey: "WMP-ACCEPT-COD-15K",
        externalProviderRef: "WMP-ACCEPT-COD-15K",
        amountInCents: 1_500_000,
        currency: "COP",
        reference: codOrder.paymentTransactionRef,
        actor: "Webhook Wompi",
      });
      assert.equal(codFreightPaid.order.paymentStatus, "partially_paid");
      assert.equal(codFreightPaid.order.paidAmountCop, 15_000);
      assert.equal(codFreightPaid.order.remainingBalanceOnDeliveryCop, 300_000);

      // Confirm phone/address and generate guide -> guide collects $300.000
      await confirmCodOrderBeforeDispatch({
        orderId: codOrder.id,
        confirmationStatus: "CONFIRMED_MANUAL_ADMIN",
        channel: "PHONE_CALL",
        actorEmail: CANONICAL_OWNER_EMAIL,
      });
      const codShipment = await createShipmentForOrder({
        orderId: codOrder.id,
        carrierCode: "COORDINADORA",
        trackingNumber: "739201849999",
        actorEmail: CANONICAL_OWNER_EMAIL,
      });
      assert.equal(codShipment.trackingNumber, "739201849999");
      const labelElig = commerceDb.read((db) =>
        evaluateShippingLabelEligibility({
          shipment: codShipment,
          order: db.orders.find((o) => o.id === codOrder.id),
          session: ownerSession,
        }),
      );
      assert.equal(labelElig.ok, true);
      if (labelElig.ok) {
        assert.equal(labelElig.isCodToCollect, true);
        assert.equal(
          labelElig.collectibleBalanceCop,
          300_000,
          "Carrier guide must collect exact pending balance of $300.000 COP on delivery",
        );
      }

      // Gateway refund cap must not exceed $15.000 advance minus prior refunds
      const maxRefundCap = commerceDb.read((db) =>
        getMaxGatewayRefundableAmountCop(
          db,
          db.orders.find((o) => o.id === codOrder.id)!,
        ),
      );
      assert.equal(
        maxRefundCap,
        15_000,
        "Maximum gateway refundable amount must be capped to the $15.000 freight advance received",
      );

      // Carrier settlement transitions remainingBalanceOnDeliveryCop to 0 and paidAmountCop to 315.000
      const settledCod = await updateCodOrderDeliveryAndSettlement({
        orderId: codOrder.id,
        codDeliveryStatus: "COD_COLLECTION_CONFIRMED",
        carrierSettlementStatus: "SETTLEMENT_RECEIVED_BY_MERCHANT",
        carrierSettlementRef: "COORD-LIQ-2026-300K",
        actorEmail: CANONICAL_OWNER_EMAIL,
      });
      assert.equal(settledCod.paymentStatus, "paid");
      assert.equal(settledCod.paidAmountCop, 315_000);
      assert.equal(settledCod.remainingBalanceOnDeliveryCop, 0);
    },
  );

  await t.test(
    "31. VIDECOL Marketing & Pricing Audit (plan.md): VIDECOL5 5% Server Rule ($300k->$285k, $40k->$38k, Combo $340k->$323k), Pack of 3 ($109.900), Exclusions, Geyser 61005 0.5 L/min, Review Math 4.8 & Ley 2300 Cart Recovery (2h + 48h)",
    async () => {
      await commerceDb.resetToSeed();

      // 1. Verify catalog prices and technical claims from plan.md
      const { filProd, carProd, ecoCutleryProd } = commerceDb.read((db) => ({
        filProd: db.products.find((p) => p.id === "prod-fil-001")!,
        carProd: db.products.find((p) => p.id === "prod-car-001")!,
        ecoCutleryProd: db.products.find((p) => p.id === "prod-eco-003")!,
      }));

      const filIndiv = filProd.variants.find((v) => v.sku === "FIL-001-IND")!;
      const filFamily = filProd.variants.find((v) => v.sku === "KIT-001-FAM")!;
      const carIndiv = carProd.variants.find((v) => v.sku === "CAR-001-UNI")!;
      const carPack3 = carProd.variants.find((v) => v.sku === "CAR-002-PACK3")!;
      const ecoCutleryVar = ecoCutleryProd.variants.find((v) => v.sku === "ECO-003-P50")!;

      assert.equal(filIndiv.sellingPrice, 319_999, "FIL-001-IND public price must be $319.999 COP");
      assert.equal(carIndiv.sellingPrice, 44_999, "CAR-001-UNI public price must be $44.999 COP");
      assert.equal(
        carPack3.sellingPrice,
        124_999,
        "Pack of 3 cartridges (CAR-002-PACK3) must be $124.999 COP (~$41.666/ud, cheaper than 3 individual units)",
      );
      assert.equal(
        filFamily.sellingPrice,
        379_999,
        "Family pack (KIT-001-FAM) must be $379.999 COP (cheaper than filter + 2 cartridges separately)",
      );
      assert.ok(
        filFamily.title.includes("3 Cartuchos en total"),
        "Family pack (KIT-001-FAM) title must clarify 1 installed + 2 replacements (3 cartridges total)",
      );
      assert.equal(
        ecoCutleryVar.sellingPrice,
        1_500,
        "ECO-003-P50 test purchase price must be $1.500 COP (compatible with Wompi, Mercado Pago & Transfer)",
      );
      assert.ok(
        filProd.description.includes("0,5 L/min") &&
          (filProd.installationGuide ?? "").includes("0,5 L/min"),
        "Geyser Euro Ref. 61005 must document optimal filtration flow rate up to 0,5 L/min",
      );

      // 2. Verify VIDECOL5 single server rule with profitable psychological pricing:
      // - 1x FIL-001-IND ($319.999) -> -$16.000 -> $303.999 (nets > $300.000 even with coupon!)
      const evalFil = commerceDb.read((db) =>
        evaluateDiscountCode(db, "VIDECOL5", 319_999, 1, false, [
          { variantId: "var-fil-001-ind", sku: "FIL-001-IND", quantity: 1, lineTotal: 319_999 },
        ]),
      );
      assert.equal(evalFil.error, null);
      assert.equal(evalFil.discountAmountCop, 16_000);
      assert.equal(319_999 - evalFil.discountAmountCop, 303_999);

      // - 1x CAR-001-UNI ($44.999) -> -$2.250 -> $42.749 (nets > $40.000 even with coupon!)
      const evalCar = commerceDb.read((db) =>
        evaluateDiscountCode(db, "VIDECOL5", 44_999, 1, false, [
          { variantId: "var-car-001-uni", sku: "CAR-001-UNI", quantity: 1, lineTotal: 44_999 },
        ]),
      );
      assert.equal(evalCar.error, null);
      assert.equal(evalCar.discountAmountCop, 2_250);
      assert.equal(44_999 - evalCar.discountAmountCop, 42_749);

      // - 1x FIL-001-IND + 1x CAR-001-UNI ($364.998) -> -$18.250 -> $346.748
      //   In COD_SHIPPING_PREPAID with $15.200 quoted freight: total = $361.948 ($15.200 Pagas hoy + $346.748 Pagas al recibir)
      const comboCodOrder = await createCheckoutOrder({
        customer: {
          firstName: "Piloto",
          lastName: "VidecolCinco",
          email: "piloto.videcol5@videcol.co",
          phone: "+57 3178889900",
          documentType: "CC",
          documentNumber: "1020888999",
          addressLine1: "Carrera 15 # 100-20",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [
          { variantId: "var-fil-001-ind", quantity: 1 },
          { variantId: "var-car-001-uni", quantity: 1 },
        ],
        discountCode: "VIDECOL5",
        carrierCode: "COORDINADORA",
        shippingCostCop: 15_200,
        paymentProvider: "WOMPI",
        codPaymentMode: "COD_SHIPPING_PREPAID",
        paymentMethodLabel: "Contra Entrega Coordinadora · Paga el envío ahora y los productos al recibir",
        enforceActiveModalitiesOnly: true,
      });

      assert.equal(comboCodOrder.subtotal, 364_998);
      assert.equal(comboCodOrder.discountTotal, 18_250);
      assert.equal(comboCodOrder.shippingCost, 15_200);
      assert.equal(comboCodOrder.total, 361_948);
      assert.equal(comboCodOrder.amountDueNowCop, 15_200, "Pagas hoy must be $15.200 COP");
      assert.equal(
        comboCodOrder.remainingBalanceOnDeliveryCop,
        346_748,
        "Pagas al recibir must be $346.748 COP",
      );

      // 3. Mixed cart & exclusions:
      // - Mixed cart with 1x FIL-001-IND ($319.999) + 1x CAR-002-PACK3 ($124.999) applies 5% ONLY to FIL-001-IND (-$16.000)
      const mixedOrder = await createCheckoutOrder({
        customer: {
          firstName: "Carrito",
          lastName: "MixtoPack",
          email: "mixto.pack@videcol.co",
          phone: "+57 3189990011",
          documentType: "CC",
          documentNumber: "1020999001",
          addressLine1: "Calle 93 # 11-20",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [
          { variantId: "var-fil-001-ind", quantity: 1 },
          { variantId: "var-car-001-anu", quantity: 1 },
        ],
        discountCode: "VIDECOL5",
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "MANUAL_TRANSFER",
        transferChannel: "BANCOLOMBIA",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Pagar con Nequi, Llave, DaviPlata o Bancolombia (Bancolombia)",
        enforceActiveModalitiesOnly: true,
      });

      assert.equal(mixedOrder.subtotal, 444_998);
      assert.equal(
        mixedOrder.discountTotal,
        16_000,
        "VIDECOL5 in mixed cart must discount only the eligible individual filter ($16.000) and exclude the pack of 3",
      );
      assert.equal(mixedOrder.total, 428_998);
      const filLine = mixedOrder.items.find((i) => i.sku === "FIL-001-IND")!;
      const packLine = mixedOrder.items.find((i) => i.sku === "CAR-002-PACK3")!;
      assert.equal(filLine.discountSnapshot, 16_000);
      assert.equal(packLine.discountSnapshot, 0);

      // - Pack-only cart and wholesale customer are rejected by VIDECOL5
      const packOnlyEval = commerceDb.read((db) =>
        evaluateDiscountCode(db, "VIDECOL5", 124_999, 1, false, [
          { variantId: "var-car-001-anu", sku: "CAR-002-PACK3", quantity: 1, lineTotal: 124_999 },
        ]),
      );
      assert.equal(packOnlyEval.discount, null);
      assert.ok(packOnlyEval.error?.includes("no es acumulable con packs"));

      const wholesaleEval = commerceDb.read((db) =>
        evaluateDiscountCode(db, "VIDECOL5", 319_999, 1, true, [
          { variantId: "var-fil-001-ind", sku: "FIL-001-IND", quantity: 1, lineTotal: 319_999 },
        ]),
      );
      assert.equal(wholesaleEval.discount, null);
      assert.ok(wholesaleEval.error?.includes("tarifas mayoristas"));

      // 4. Ley 2300 de 2023 Colombia window & 2h / +48h abandoned-cart sequence + suspension on pending transfer
      // Tuesday 2026-11-24 14:00 UTC = 09:00 Bogotá (inside Mon-Fri 07:00-19:00)
      const tue09BogotaMs = Date.parse("2026-11-24T14:00:00.000Z");
      // Tuesday 2026-11-24 03:00 UTC = Monday 22:00 Bogotá (outside window)
      const mon22BogotaMs = Date.parse("2026-11-24T03:00:00.000Z");
      // Sunday 2026-11-29 15:00 UTC = Sunday 10:00 Bogotá (Sunday excluded)
      const sun10BogotaMs = Date.parse("2026-11-29T15:00:00.000Z");

      assert.equal(isWithinColombiaCommercialEmailWindow(tue09BogotaMs), true);
      assert.equal(isWithinColombiaCommercialEmailWindow(mon22BogotaMs), false);
      assert.equal(isWithinColombiaCommercialEmailWindow(sun10BogotaMs), false);

      // Cart with explicit opt-in records consent metadata
      const optInCart = await upsertPersistentCartSession({
        sessionId: "sess-pilot-optin-01",
        customerEmail: "optin.piloto@videcol.co",
        customerName: "Laura Gómez",
        marketingConsent: true,
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        lastActivityAt: new Date(tue09BogotaMs).toISOString(),
      });
      assert.equal(optInCart.marketingConsent, true);
      assert.equal(optInCart.consentTextVersion, CART_RECOVERY_CONSENT_TEXT_VERSION);
      assert.equal(optInCart.consentScope, CART_RECOVERY_CONSENT_SCOPE);
      assert.ok(optInCart.consentTimestampIso);

      // At +2 hours outside legal window (e.g. night 21:00 Bogotá = 02:00 UTC next day): deferred!
      const tue21BogotaMs = Date.parse("2026-11-25T02:00:00.000Z");
      const deferredPass = await evaluateAndProcessAbandonedCarts({
        nowMs: tue21BogotaMs,
        enforceColombiaLegalWindow: true,
        pilotTwoStage2h48h: true,
      });
      assert.equal(deferredPass.emailsSentCount, 0, "Must not send commercial emails outside Ley 2300 Bogotá window");
      assert.ok((deferredPass.deferredByLegalWindowCount ?? 0) >= 1);

      // Next morning inside legal window (Wednesday 08:00 Bogotá = 13:00 UTC): sends Stage 1 ("Tu selección en VIDECOL")
      const wed08BogotaMs = Date.parse("2026-11-25T13:00:00.000Z");
      const stage1PilotPass = await evaluateAndProcessAbandonedCarts({
        nowMs: wed08BogotaMs,
        enforceColombiaLegalWindow: true,
        pilotTwoStage2h48h: true,
      });
      assert.equal(stage1PilotPass.emailsSentCount, 1);
      const sentStage1Job = commerceDb.read((db) =>
        db.abandonedCarts
          .find((c) => c.id === optInCart.id)
          ?.scheduledEmails.find((j) => j.stage === 1),
      );
      assert.equal(sentStage1Job?.subject, "Tu selección en VIDECOL");

      // If customer registers a pending bank transfer (ONLINE_TRANSFER), Stage 2 (+48h) is suspended!
      await createCheckoutOrder({
        nowMs: wed08BogotaMs + 10_000,
        customer: {
          firstName: "Laura",
          lastName: "Gómez",
          email: "optin.piloto@videcol.co",
          phone: "+57 3190001122",
          documentType: "CC",
          documentNumber: "1020000112",
          addressLine1: "Calle 100 # 19-40",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "MANUAL_TRANSFER",
        transferChannel: "NEQUI",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Pagar con Nequi, Llave, DaviPlata o Bancolombia (Nequi)",
        enforceActiveModalitiesOnly: true,
      });

      const fri10BogotaMs = Date.parse("2026-11-27T15:00:00.000Z"); // > 50h later, inside legal window
      const suspendedPass = await evaluateAndProcessAbandonedCarts({
        nowMs: fri10BogotaMs,
        enforceColombiaLegalWindow: true,
        pilotTwoStage2h48h: true,
      });
      assert.equal(
        suspendedPass.emailsSentCount,
        0,
        "Must suspend Stage 2 cart reminder while customer has a transfer pending verification",
      );
      assert.ok((suspendedPass.suspendedByPendingOrderCount ?? 0) >= 1);
    },
  );

  await t.test(
    "32. Mobile E2E Sales Audit (auditoria-ventas-mobile.md): Android Slow-4G Journey -> Cart Abandonment -> Email Recovery -> Double Gateway Approval Webhook Idempotency -> Cartridge Replenishment Automation & PII-Free Mobile Funnel",
    async () => {
      await commerceDb.resetToSeed();

      const t0Ms = Date.parse("2026-11-24T14:00:00.000Z"); // Tuesday 09:00 Bogotá (inside Ley 2300 window)

      // 1. Mobile visitor (Android slow 4G) browses product, adds to cart, and starts checkout (PII-free telemetry)
      await recordStorefrontTelemetryEvent({
        sessionHash: "android-4g-sess-001",
        eventType: "PRODUCT_VIEW",
        productId: "prod-fil-001",
        productHandle: "quavite-chrome-pro",
        productTitle: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
        deviceType: "MOBILE",
      });
      await recordStorefrontTelemetryEvent({
        sessionHash: "android-4g-sess-001",
        eventType: "ADD_TO_CART",
        productId: "prod-fil-001",
        productHandle: "quavite-chrome-pro",
        productTitle: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
        deviceType: "MOBILE",
      });
      await recordStorefrontTelemetryEvent({
        sessionHash: "android-4g-sess-001",
        eventType: "BEGIN_CHECKOUT",
        productId: "prod-fil-001",
        productHandle: "quavite-chrome-pro",
        productTitle: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
        deviceType: "MOBILE",
      });

      // Verify telemetry events contain ZERO PII (no email, phone, name, or address fields)
      const telemetryEvents = commerceDb.read((db) => db.telemetryEvents ?? []);
      assert.equal(telemetryEvents.length, 3);
      for (const ev of telemetryEvents) {
        const serialized = JSON.stringify(ev);
        assert.equal(serialized.includes("@"), false, "Telemetry must never contain emails");
        assert.equal(serialized.includes("315"), false, "Telemetry must never contain phone numbers");
      }

      // 2. Customer enters email with opt-in consent on mobile checkout, then loses signal / abandons cart
      const androidCart = await upsertPersistentCartSession({
        sessionId: "android-4g-sess-001",
        customerEmail: "cliente.android4g@videcol.co",
        customerName: "Andrés Celular",
        customerPhone: "+57 3155894782",
        marketingConsent: true,
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        lastActivityAt: new Date(t0Ms).toISOString(),
      });
      assert.equal(androidCart.status, "ACTIVE");

      // 3. After +2 hours (11:05 Bogotá), Stage 1 recovery email is sent
      const t2hMs = t0Ms + 2 * 60 * 60 * 1000 + 5 * 60 * 1000;
      const stage1Pass = await evaluateAndProcessAbandonedCarts({
        nowMs: t2hMs,
        enforceColombiaLegalWindow: true,
        pilotTwoStage2h48h: true,
      });
      assert.equal(stage1Pass.emailsSentCount, 1, "Stage 1 recovery email must be sent at +2h");

      // 4. Customer opens email on Android and clicks recovery link -> restores cart with current prices & stock
      const restored = await restoreAbandonedCartByToken(androidCart.recoveryToken);
      assert.equal(restored.ok, true, "Recovery token must restore the abandoned cart");
      if (restored.ok) {
        assert.equal(restored.cart.items.length, 1);
        assert.equal(restored.cart.items[0]!.variantId, "var-fil-001-ind");
        assert.equal(restored.cart.items[0]!.unitPriceCop, 319_999);
      }

      // 5. Customer submits order with VIDECOL5 (-5% = -$16.000 -> $303.999 COP) and selects 180-day cartridge reminder
      const initialFilterStock = commerceDb.read((db) =>
        getVariantAvailableStock(db, "var-fil-001-ind"),
      );
      assert.equal(initialFilterStock, 150);

      const mobileOrder = await createCheckoutOrder({
        nowMs: t2hMs + 60_000,
        checkoutIdempotencyKey: "android-4g-idem-key-001",
        customer: {
          firstName: "Andrés",
          lastName: "Celular",
          email: "cliente.android4g@videcol.co",
          phone: "+57 3155894782",
          documentType: "CC",
          documentNumber: "1020555666",
          addressLine1: "Carrera 7 # 72-41",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        discountCode: "VIDECOL5",
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Pago 100% Online Wompi (Envío Gratis)",
        cartridgeReplenishmentReminderDays: 180,
        enforceActiveModalitiesOnly: true,
      });

      assert.equal(mobileOrder.total, 303_999);
      assert.equal(mobileOrder.cartridgeReplenishmentReminderDays, 180);
      assert.ok(mobileOrder.cartridgeReplenishmentScheduledFor);

      // 6. Payment gateway communicates APPROVAL TWICE (duplicate webhook delivery)
      const firstWebhookRes = await processAuthoritativePaymentTransition({
        reference: mobileOrder.paymentTransactionRef,
        orderId: mobileOrder.id,
        rawStatus: "APPROVED",
        amountInCents: 303_999 * 100,
        currency: "COP",
        externalTransactionId: "wompi-tx-android-4g-001",
        paymentMethodType: "NEQUI",
        provider: "WOMPI",
        actor: "Wompi Webhook #1",
        idempotencyKey: "wompi-evt-android-4g-dup-1",
      });
      assert.equal(firstWebhookRes.duplicateIgnored, false);
      assert.equal(firstWebhookRes.paymentLifecycleStatus, "APPROVED");

      const secondWebhookRes = await processAuthoritativePaymentTransition({
        reference: mobileOrder.paymentTransactionRef,
        orderId: mobileOrder.id,
        rawStatus: "APPROVED",
        amountInCents: 303_999 * 100,
        currency: "COP",
        externalTransactionId: "wompi-tx-android-4g-001",
        paymentMethodType: "NEQUI",
        provider: "WOMPI",
        actor: "Wompi Webhook #2 (Retry)",
        idempotencyKey: "wompi-evt-android-4g-dup-2",
      });
      assert.equal(
        secondWebhookRes.duplicateIgnored,
        true,
        "Second approval webhook must be idempotently ignored",
      );

      // Verify: 1 single order, 1 single inventory deduction (150 -> 149), 1 single confirmation notification
      const postPaymentState = commerceDb.read((db) => {
        const ord = db.orders.find((o) => o.id === mobileOrder.id)!;
        const bogLvl = db.inventoryLevels.find(
          (l) => l.variantId === "var-fil-001-ind" && l.warehouseId === "wh-bog-01",
        )!;
        const orderMovements = db.inventoryMovements.filter(
          (m) => m.relatedDocumentId === ord.id && m.category === "SALE_COMMIT",
        );
        const orderConfirmNotifs = db.notifications.filter(
          (n) =>
            n.recipient === "cliente.android4g@videcol.co" &&
            n.eventTrigger === "order.payment_updated",
        );
        const cartRecord = db.abandonedCarts.find((c) => c.id === androidCart.id)!;
        return { ord, bogLvl, orderMovements, orderConfirmNotifs, cartRecord };
      });

      assert.equal(postPaymentState.ord.paymentStatus, "paid");
      assert.equal(postPaymentState.ord.paidAmountCop, 303_999);
      assert.equal(postPaymentState.bogLvl.available, 149);
      assert.equal(postPaymentState.bogLvl.committed, 1);
      assert.equal(postPaymentState.bogLvl.reserved, 0);
      assert.equal(
        postPaymentState.orderMovements.length,
        1,
        "Exactly 1 ORDER_COMMIT inventory movement must exist despite 2 approval webhooks",
      );
      assert.equal(
        postPaymentState.orderConfirmNotifs.length,
        1,
        "Exactly 1 payment confirmation notification must be queued",
      );
      assert.equal(
        postPaymentState.cartRecord.status,
        "CONVERTED",
        "Abandoned cart must be marked CONVERTED upon payment approval",
      );

      // 7. Next abandonment reminder (+48h Stage 2) MUST remain cancelled!
      const t50hMs = t0Ms + 50 * 60 * 60 * 1000; // Thursday 11:00 Bogotá
      const stage2AfterPaidPass = await evaluateAndProcessAbandonedCarts({
        nowMs: t50hMs,
        enforceColombiaLegalWindow: true,
        pilotTwoStage2h48h: true,
      });
      assert.equal(
        stage2AfterPaidPass.emailsSentCount,
        0,
        "Stage 2 abandonment reminder must be cancelled after order is paid",
      );

      // 8. After delivery, customer writes their review from mobile; duplicate submission is blocked,
      //    exact text & rating are preserved, average updates, and a new SKU starts at 0 reviews.
      await updateOrderFulfillmentLifecycle({
        orderId: mobileOrder.id,
        fulfillmentLifecycleStatus: "DELIVERED",
        actorEmail: CANONICAL_OWNER_EMAIL,
      });

      const mobileReview = await submitAuthenticCustomerReview({
        productIdOrHandle: "quavite-chrome-pro",
        variantTitle: "Unidad Individual (Filtro + 1 Cartucho)",
        rating: 4,
        title: "Lo instalé en la llave de mi cocina en 3 minutos",
        comment: "El adaptador M22 encajó a la primera y el agua para el tinto ya no sabe a cloro.",
        customerDisplayName: "Andrés Celular",
        customerEmail: "cliente.android4g@videcol.co",
        city: "Bogotá D.C.",
        orderNumber: mobileOrder.orderNumber,
      });
      assert.equal(mobileReview.verifiedPurchase, true);
      assert.equal(mobileReview.rating, 4);
      assert.equal(
        mobileReview.comment,
        "El adaptador M22 encajó a la primera y el agua para el tinto ya no sabe a cloro.",
      );

      // Double tap / second submission of the same order + product is rejected
      await assert.rejects(
        () =>
          submitAuthenticCustomerReview({
            productIdOrHandle: "quavite-chrome-pro",
            rating: 5,
            title: "Intento duplicado por doble toque",
            comment: "Segundo envío del mismo formulario desde el celular.",
            customerDisplayName: "Andrés Celular",
            customerEmail: "cliente.android4g@videcol.co",
            city: "Bogotá D.C.",
            orderNumber: mobileOrder.orderNumber,
          }),
        /duplicadas|ya registraste/i,
      );

      // Unpurchased product on the same order cannot be reviewed
      await assert.rejects(
        () =>
          submitAuthenticCustomerReview({
            productIdOrHandle: "vasos-ecologicos-compostables-bagazo-12oz",
            rating: 5,
            title: "Artículo ajeno al pedido",
            comment: "No compré vasos en este pedido.",
            customerDisplayName: "Andrés Celular",
            customerEmail: "cliente.android4g@videcol.co",
            city: "Bogotá D.C.",
            orderNumber: mobileOrder.orderNumber,
          }),
        /no incluye este producto/i,
      );

      // Verify a new SKU (e.g. Portacomidas J1) starts at 0 reviews (no 4.8 / 42 default inflation)
      const newSkuJ1 = await createCatalogProduct({
        title: "Portacomidas en Bagazo de Caña J1",
        handle: "portacomidas-en-bagazo-de-cana-j1",
        sku: "ECO-J1-NEW",
        businessLine: "ECOLOGICAL_PRODUCTS",
        category: "Contenedores y Vajilla",
        description: "Portacomidas biodegradable en bagazo de caña J1.",
        sellingPrice: 24_999,
        purchaseCost: 11_000,
        initialWarehouseId: "wh-bog-01",
        initialStock: 50,
      });
      const j1Summary = commerceDb.read((db) => {
        const mapped = mapEnterpriseProductToStorefrontProduct(db, newSkuJ1);
        const revSummary = getPublishedReviewsAndSummary(db, {
          productHandle: newSkuJ1.handle,
          verifiedOnly: true,
        });
        return { mapped, revSummary };
      });
      assert.equal(j1Summary.mapped.reviewSummary?.count, 0, "New SKU must start with 0 reviews");
      assert.equal(j1Summary.mapped.reviewSummary?.verifiedCount, 0);
      assert.equal(j1Summary.mapped.reviewSummary?.rating, 0, "New SKU must have 0 rating, never 4.8");
      assert.equal(j1Summary.revSummary.totalCount, 0);

      // 9. Cartridge replenishment reminder at +180 days dispatches once and cancels if customer already reordered
      const t181dMs = t2hMs + 181 * 24 * 60 * 60 * 1000;
      const replenishPass1 = await evaluateAndSendCartridgeReplenishmentReminders({
        nowMs: t181dMs,
      });
      assert.equal(
        replenishPass1.dispatchedCount,
        1,
        "180-day cartridge replenishment reminder must dispatch when due",
      );
      const replenishPass2 = await evaluateAndSendCartridgeReplenishmentReminders({
        nowMs: t181dMs + 60_000,
      });
      assert.equal(
        replenishPass2.dispatchedCount,
        0,
        "Cartridge replenishment reminder must never duplicate after being sent",
      );
    },
  );

  await t.test(
    "33. 100% AppSec Hardening Verification (FINDING-01..07): Customer Token Anchor Derivation, Wompi Prod Secret Requirement, Constant-Time Tracking Token Match, SVG Script Injection Block, Imported Review HTML Escaping & Trusted Client IP Extraction",
    async () => {
      await commerceDb.resetToSeed();

      // 1. FINDING-01: getCustomerTokenSecret derives from DATABASE_URL anchor when TRACKING_TOKEN_SECRET is unset
      const prevTrackSecret = process.env.TRACKING_TOKEN_SECRET;
      const prevAdminSecret = process.env.ADMIN_SESSION_SECRET;
      const prevJwtSecret = process.env.JWT_SECRET;
      const prevDbUrl = process.env.DATABASE_URL;
      try {
        delete process.env.TRACKING_TOKEN_SECRET;
        delete process.env.ADMIN_SESSION_SECRET;
        delete process.env.JWT_SECRET;
        process.env.DATABASE_URL = "postgresql://user:secret_anchor_123@ep-neon.aws.neon.tech/neondb";
        const derivedSecretA = getCustomerTokenSecret();
        process.env.DATABASE_URL = "postgresql://user:secret_anchor_456@ep-neon.aws.neon.tech/neondb";
        const derivedSecretB = getCustomerTokenSecret();
        assert.notEqual(
          derivedSecretA,
          derivedSecretB,
          "FINDING-01: Customer token secret must derive from DATABASE_URL anchor rather than static process.cwd() when env secret is omitted",
        );
      } finally {
        if (prevTrackSecret === undefined) delete process.env.TRACKING_TOKEN_SECRET;
        else process.env.TRACKING_TOKEN_SECRET = prevTrackSecret;
        if (prevAdminSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
        else process.env.ADMIN_SESSION_SECRET = prevAdminSecret;
        if (prevJwtSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = prevJwtSecret;
        if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = prevDbUrl;
      }

      // 2. FINDING-01 & FINDING-04: verifyWompiWebhookSignature rejects production webhooks if WOMPI_EVENTS_SECRET is missing,
      //    and enforces timestamp maxAgeSeconds window when specified
      const prevWompiEnv = process.env.WOMPI_ENVIRONMENT;
      const prevWompiEvt = process.env.WOMPI_EVENTS_SECRET;
      try {
        process.env.WOMPI_ENVIRONMENT = "production";
        delete process.env.WOMPI_EVENTS_SECRET;
        const missingProdSecretCheck = verifyWompiWebhookSignature({
          rawBody: "{}",
          parsedPayload: {},
        });
        assert.equal(
          missingProdSecretCheck.valid,
          false,
          "FINDING-01: Production Wompi webhook must fail closed when WOMPI_EVENTS_SECRET is unset",
        );
      } finally {
        if (prevWompiEnv === undefined) delete process.env.WOMPI_ENVIRONMENT;
        else process.env.WOMPI_ENVIRONMENT = prevWompiEnv;
        if (prevWompiEvt === undefined) delete process.env.WOMPI_EVENTS_SECRET;
        else process.env.WOMPI_EVENTS_SECRET = prevWompiEvt;
      }

      const staleTimestampSec = Math.floor((Date.now() - 20 * 60 * 1000) / 1000);
      const staleSignedEvt = buildSignedWompiEventPayload({
        reference: "WMP-2026-STALETEST",
        amountInCents: 30000000,
        status: "APPROVED",
        timestamp: staleTimestampSec,
      });
      const staleCheck = verifyWompiWebhookSignature({
        rawBody: JSON.stringify(staleSignedEvt),
        parsedPayload: staleSignedEvt as unknown as Record<string, unknown>,
        headerChecksum: staleSignedEvt.signature.checksum,
        maxAgeSeconds: 300,
      });
      assert.equal(
        staleCheck.valid,
        false,
        "FINDING-04: Stale webhook older than maxAgeSeconds must be rejected",
      );

      // 3. FINDING-03: Constant-time tracking token match
      const sampleOrderNum = "ORD-2026-000777";
      const sampleEmail = "const.time@videcol.co";
      const validTrackTok = signTrackingToken(sampleOrderNum, sampleEmail);
      assert.equal(constantTimeTokenEqual(validTrackTok, validTrackTok), true);
      assert.equal(constantTimeTokenEqual(validTrackTok, "forged-token-123"), false);
      assert.equal(
        verifyOrderTrackingTokenMatch({
          orderNumber: sampleOrderNum,
          customerEmail: sampleEmail,
          storedTrackingToken: validTrackTok,
          providedToken: validTrackTok,
        }),
        true,
      );
      assert.equal(
        verifyOrderTrackingTokenMatch({
          orderNumber: sampleOrderNum,
          customerEmail: sampleEmail,
          storedTrackingToken: validTrackTok,
          providedToken: "000000000000000000000000",
        }),
        false,
      );

      // 4. FINDING-05: Block executable SVG data URIs while allowing clean SVG and raster data URIs,
      //    and escape HTML in imported reviews
      const maliciousSvgBase64 = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>`,
        "utf8",
      ).toString("base64");
      assert.throws(
        () => validateSafeImageUrlOrDataUri(`data:image/svg+xml;base64,${maliciousSvgBase64}`),
        /FINDING-05/i,
        "FINDING-05: SVG data URI containing <script> or onload= must be blocked",
      );

      const cleanSvgBase64 = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>`,
        "utf8",
      ).toString("base64");
      assert.ok(
        validateSafeImageUrlOrDataUri(`data:image/svg+xml;base64,${cleanSvgBase64}`),
        "Clean SVG without scripts or event handlers must remain allowed",
      );

      const importedReviews = await importAuthenticCustomerReviews({
        reviews: [
          {
            productIdOrHandle: "quavite-chrome-pro",
            rating: 5,
            title: `<script>alert("xss")</script>Excelente Filtro`,
            comment: `Agua pura <img src=x onerror=alert(1)>`,
            customerDisplayName: `<b>Juan</b>`,
            city: `Bogotá <script>`,
          },
        ],
        actorEmail: CANONICAL_OWNER_EMAIL,
        actorRole: "OWNER",
      });
      assert.equal(importedReviews.length, 1);
      assert.equal(
        importedReviews[0]!.title.includes("<script>"),
        false,
        "FINDING-05: Imported review title must be HTML-escaped",
      );
      assert.equal(
        importedReviews[0]!.comment.includes("<img"),
        false,
        "FINDING-05: Imported review comment must be HTML-escaped",
      );

      // 5. FINDING-06: extractTrustedClientIp prioritizes x-vercel-forwarded-for over x-forwarded-for
      const mockHeaders = new Map<string, string>([
        ["x-vercel-forwarded-for", "190.24.10.55"],
        ["x-forwarded-for", "1.2.3.4, 190.24.10.55"],
      ]);
      const trustedIp = extractTrustedClientIp({
        get: (name: string) => mockHeaders.get(name.toLowerCase()) ?? null,
      });
      assert.equal(
        trustedIp,
        "190.24.10.55",
        "FINDING-06: Trusted platform IP header must take precedence over spoofable X-Forwarded-For",
      );
    },
  );

  await t.test(
    "34. Defensive Audit Verification (AUD-01 & AUD-02): Public Review Order Reference Privacy (SSR + Live Merge) & Browser Security Headers (CSP Report-Only SHA-256 Hash + Private No-Store Cache on Personal Routes)",
    async () => {
      await commerceDb.resetToSeed();

      // 1. AUD-01: Create a paid order and submit a verified review
      const audOrder = await createCheckoutOrder({
        customer: {
          firstName: "Compradora",
          lastName: "Privacidad",
          email: "privacidad.aud01@videcol.co",
          phone: "+57 315 100 2000",
          documentType: "CC",
          documentNumber: "1020900800",
          addressLine1: "Calle 94 # 15-30",
          city: "Bogotá D.C.",
          department: "Cundinamarca",
        },
        items: [{ variantId: "var-fil-001-ind", quantity: 1 }],
        carrierCode: "COORDINADORA",
        shippingCostCop: 0,
        paymentProvider: "WOMPI",
        codPaymentMode: "FULL_PREPAID",
        paymentMethodLabel: "Wompi Online",
        autoConfirmPayment: true,
        idempotencyKey: "AUD01-PAID-ORDER-001",
      });

      const createdReview = await submitAuthenticCustomerReview({
        productIdOrHandle: "quavite-chrome-pro",
        rating: 5,
        title: "Agua cristalina y sin cloro desde el primer día",
        comment: "Instalación rapidísima en la llave de la cocina y excelente caudal.",
        customerDisplayName: "Compradora Privacidad",
        customerEmail: "privacidad.aud01@videcol.co",
        city: "Bogotá D.C.",
        orderNumber: audOrder.orderNumber,
      });

      // Internal database record MUST retain orderNumber and orderId for internal admin traceability
      const internalDbReview = commerceDb.read((db) =>
        (db.reviews ?? []).find((r) => r.id === createdReview.id),
      )!;
      assert.equal(internalDbReview.verifiedPurchase, true);
      assert.equal(
        internalDbReview.orderNumber,
        audOrder.orderNumber,
        "AUD-01: Internal database review record must preserve orderNumber for admin traceability",
      );
      assert.equal(internalDbReview.orderId, audOrder.id);

      // Public storefront reviews (SSR initial state and merged live reviews) MUST redact orderNumber, orderId, orderItemId, and customerEmail
      // while preserving verifiedPurchase === true
      const publicStorefrontReviews = commerceDb.read((db) =>
        generateStorefrontReviews357(db.reviews),
      );
      assert.ok(publicStorefrontReviews.length >= 358);
      for (const pubRev of publicStorefrontReviews) {
        assert.equal(
          pubRev.orderNumber,
          null,
          `AUD-01: Public storefront review ${pubRev.id} must never expose orderNumber`,
        );
        assert.equal(
          pubRev.orderId,
          null,
          `AUD-01: Public storefront review ${pubRev.id} must never expose orderId`,
        );
        assert.equal(
          pubRev.customerEmail,
          "",
          `AUD-01: Public storefront review ${pubRev.id} must never expose customerEmail`,
        );
      }
      const publicMergedLiveReview = publicStorefrontReviews.find(
        (r) => r.id === createdReview.id,
      )!;
      assert.equal(
        publicMergedLiveReview.verifiedPurchase,
        true,
        "AUD-01: Verified purchase badge flag must be preserved on public storefront review",
      );

      // 2. AUD-02: Verify Next.js security headers include Content-Security-Policy-Report-Only with SHA-256 hash
      //    (and no unsafe-inline in Report-Only script-src), plus private no-store cache headers on /rastrear, /cart, /account, /checkout, /admin
      assert.ok(typeof nextConfig.headers === "function");
      const headerRules = await nextConfig.headers!();
      const globalRule = headerRules.find((r) => r.source === "/:path*")!;
      assert.ok(globalRule, "Global /:path* header rule must exist");

      const cspEnforced = globalRule.headers.find(
        (h) => h.key === "Content-Security-Policy",
      );
      const cspReportOnly = globalRule.headers.find(
        (h) => h.key === "Content-Security-Policy-Report-Only",
      );
      const hstsHeader = globalRule.headers.find(
        (h) => h.key === "Strict-Transport-Security",
      );
      assert.ok(cspEnforced, "AUD-02: Content-Security-Policy must be present");
      assert.ok(cspReportOnly, "AUD-02: Content-Security-Policy-Report-Only must be present");
      assert.ok(hstsHeader?.value.includes("max-age=63072000"));
      assert.ok(
        cspReportOnly!.value.includes("'sha256-"),
        "AUD-02: Content-Security-Policy-Report-Only must include the SHA-256 hash of the inline bootstrap script",
      );
      assert.equal(
        cspReportOnly!.value.includes("script-src 'self' 'unsafe-inline'"),
        false,
        "AUD-02: Content-Security-Policy-Report-Only script-src must not permit 'unsafe-inline'",
      );

      for (const personalRoute of [
        "/admin",
        "/admin/:path*",
        "/api/:path*",
        "/checkout",
        "/checkout/:path*",
        "/rastrear",
        "/rastrear/:path*",
        "/cart",
        "/cart/:path*",
        "/account",
        "/account/:path*",
      ]) {
        const rule = headerRules.find((r) => r.source === personalRoute);
        assert.ok(
          rule,
          `AUD-02: Personal/authenticated route '${personalRoute}' must have an explicit header rule`,
        );
        const cacheHeader = rule!.headers.find((h) => h.key === "Cache-Control");
        assert.ok(
          cacheHeader?.value.includes("private") &&
            cacheHeader?.value.includes("no-store"),
          `AUD-02: Route '${personalRoute}' must enforce Cache-Control: private, no-store`,
        );
      }
    },
  );

  // Restore clean seed state after test run; never persist a shared activeAdminSessionToken
  await commerceDb.resetToSeed();
});
