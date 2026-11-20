import assert from "node:assert/strict";
import test from "node:test";
import {
  computeAbandonedCartAnalytics,
  evaluateAndProcessAbandonedCarts,
  restoreAbandonedCartByToken,
  unsubscribeFromCartRecovery,
  upsertPersistentCartSession,
} from "../lib/commerce/abandoned-carts";
import {
  assertPermission,
  checkLoginRateLimit,
  recordLoginAttempt,
  signTrackingToken,
  verifyAdminLoginCredentials,
} from "../lib/commerce/auth";
import { commerceDb } from "../lib/commerce/db";
import { signUnsubscribeToken } from "../lib/commerce/email";
import {
  adjustInventoryStock,
  cancelOrderAndReleaseStock,
  clearOperationalData,
  computeBusinessLineAnalytics,
  computeEnterpriseAnalytics,
  confirmCodOrderBeforeDispatch,
  confirmOrderPayment,
  createAndDispatchTransfer,
  createCatalogProduct,
  createCheckoutOrder,
  createPurchaseOrder,
  createReturnRequest,
  createShipmentForOrder,
  deleteOrderRecord,
  expireStaleReservations,
  getOrderCompleteTraceability,
  getPublishedReviewsAndSummary,
  getVariantAvailableStock,
  importAuthenticCustomerReviews,
  lookupPublicOrderTracking,
  mapEnterpriseProductToStorefrontProduct,
  markPaymentDisbursedToBank,
  moderateCustomerReview,
  processAuthoritativePaymentTransition,
  processReturnInspection,
  receivePurchaseOrderStock,
  receiveStockTransfer,
  registerShipmentTrackingEvent,
  restoreHistoricalCustomerReviews,
  sanitizeStorefrontHtml,
  setMerchantLivePaymentsAuthorization,
  submitAuthenticCustomerReview,
  toggleStaffAccountActive,
  updateCatalogProductAndVariant,
  updateCodOrderDeliveryAndSettlement,
  updateOrderFulfillmentLifecycle,
  upsertStaffAccount,
  validateSafeImageUrlOrDataUri,
} from "../lib/commerce/engine";
import {
  buildSignedWompiEventPayload,
  computeWompiIntegritySignature,
  createPaymentGatewaySession,
  inspectWompiConfiguration,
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
      assert.equal(initialCatalogCheck.filterProducts, 3);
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
          .codConfirmedCollectionsCop > 0,
      );
      assert.ok(
        fullAnalytics.byBusinessLine.ECOLOGICAL_PRODUCTS.codMetrics
          .codSettledToMerchantCop > 0,
      );
    },
  );

  // Restore clean seed state after test run
  await commerceDb.resetToSeed();
});
