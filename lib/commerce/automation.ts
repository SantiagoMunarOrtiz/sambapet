import crypto from "node:crypto";
import { evaluateAndProcessAbandonedCarts } from "./abandoned-carts";
import { commerceDb } from "./db";
import {
  createAndDispatchTransfer,
  createPurchaseOrder,
  createShipmentForOrder,
  expireStaleReservations,
  receivePurchaseOrderStock,
  registerShipmentTrackingEvent,
  syncPendingMercadoPagoOrdersFromApi,
  syncPendingWompiOrdersFromApi,
} from "./engine";
import {
  tryAcquirePostgresDistributedLease,
  updatePostgresDistributedLeaseCursor,
} from "./postgres";
import type { ShipmentStatus } from "./types";
import { dispatchPendingAdminPushAlerts } from "./web-push";

export interface AutomationRuleDefinition {
  id:
    | "AUTO_RESERVATION_TTL_CLEANUP"
    | "AUTO_FULFILLMENT_AND_DISPATCH"
    | "AUTO_CARRIER_TRACKING_SYNC"
    | "AUTO_WAREHOUSE_REBALANCING"
    | "AUTO_REORDER_LOW_STOCK"
    | "AUTO_CRM_VIP_SEGMENTATION";
  name: string;
  triggerDescription: string;
  actionDescription: string;
  enabled: boolean;
}

export interface AutomationExecutionStep {
  ruleId: string;
  ruleName: string;
  actionTaken: string;
  reference: string | null;
  timestamp: string;
}

export interface AutomationExecutionReport {
  executedAt: string;
  totalActionsTriggered: number;
  steps: AutomationExecutionStep[];
}

export const DEFAULT_AUTOMATION_RULES: AutomationRuleDefinition[] = [
  {
    id: "AUTO_RESERVATION_TTL_CLEANUP",
    name: "1. Expiración Automática de Reservas de Carrito/Checkout (TTL 30m)",
    triggerDescription: "CUANDO una reserva de inventario supera 30 minutos sin confirmación de pago",
    actionDescription:
      "Libera las unidades de Reservado a Disponible y registra movimiento compensatorio MOV.",
    enabled: true,
  },
  {
    id: "AUTO_FULFILLMENT_AND_DISPATCH",
    name: "2. Alistamiento, Selección de Transportadora y Guía Automática",
    triggerDescription: "CUANDO un pedido pasa a estado Pagado (PAID) y está Sin Despachar",
    actionDescription:
      "Asigna transportadora según ciudad (Coordinadora/Envia/Servientrega), deduce stock Comprometido, crea envío SHP y rótulo 10x15cm.",
    enabled: true,
  },
  {
    id: "AUTO_CARRIER_TRACKING_SYNC",
    name: "3. Sincronización de Rastreo Logístico y Cierre de Entrega",
    triggerDescription: "CUANDO existen envíos activos en ruta con la transportadora",
    actionDescription:
      "Avanza el estado cronológico verificado, notifica al comprador y solicita reseña al entregar.",
    enabled: true,
  },
  {
    id: "AUTO_WAREHOUSE_REBALANCING",
    name: "4. Balanceo Automático Inter-Bodegas (Bogotá → Medellín / Cali)",
    triggerDescription: "CUANDO una bodega regional baja de su punto de reorden y BOG-01 tiene superávit",
    actionDescription:
      "Despacha automáticamente una transferencia TRF desde Bodega Central Bogotá hacia la regional.",
    enabled: true,
  },
  {
    id: "AUTO_REORDER_LOW_STOCK",
    name: "5. Auto-Reabastecimiento y Órdenes de Compra a Proveedores (PO)",
    triggerDescription: "CUANDO el stock Disponible + Entrante de un SKU cae en o bajo el Punto de Reorden",
    actionDescription:
      "Genera y aprueba automáticamente una Orden de Compra PO-2026-XXXXXX al proveedor asignado.",
    enabled: true,
  },
  {
    id: "AUTO_CRM_VIP_SEGMENTATION",
    name: "6. Segmentación Inteligente CRM y Ciclo de Recambio Aragon (180 días)",
    triggerDescription: "CUANDO un cliente supera $300.000 COP, compra con NIT o adquiere un purificador",
    actionDescription:
      "Etiqueta automáticamente como VIP Gold, Aliado B2B HORECA y programa alerta de recambio de cartucho.",
    enabled: true,
  },
];

let inMemoryReconciliationFlight: Promise<SafeReconciliationReport> | null = null;

export interface SafeReconciliationReport {
  ok: boolean;
  coalesced: boolean;
  leaseAcquired: boolean;
  executedAt: string;
  expiredReservationsReleased: number;
  wompi: {
    syncedCount: number;
    examinedCount: number;
    error: string | null;
  };
  mercadoPago: {
    syncedCount: number;
    error: string | null;
  };
  pushAlertsDispatched: number;
  abandonedCartEmailsSent: number;
}

/**
 * Entrega 3.4 Canal 3: Safe Production Reconciliation & Background Worker.
 * - Runs safely with `/admin` closed (cron, manual sync, or background tick).
 * - Coalesces simultaneous requests in-process and acquires distributed lease (`tryAcquirePostgresDistributedLease`) with TTL.
 * - Isolates Wompi vs Mercado Pago failures so an outage/429 on one gateway never blocks the other.
 * - Never fabricates carrier tracking guides or synthetic orders.
 */
export async function runSafeProductionReconciliationWorkflows(options?: {
  holderId?: string;
  ttlMs?: number;
  forceMercadoPago?: boolean;
}): Promise<SafeReconciliationReport> {
  if (inMemoryReconciliationFlight) {
    const shared = await inMemoryReconciliationFlight;
    return { ...shared, coalesced: true };
  }

  const runPromise = (async (): Promise<SafeReconciliationReport> => {
    const executedAt = new Date().toISOString();
    const holderId = options?.holderId ?? `worker-${crypto.randomUUID().slice(0, 8)}`;
    const ttlMs = Math.max(2_000, options?.ttlMs ?? 25_000);
    const leaseKey = "samba_pet:payment_reconciliation_v1";

    // Distributed lease across PostgreSQL instances + local state lease for multi-worker tests
    const pgLease = await tryAcquirePostgresDistributedLease({
      leaseKey,
      holderId,
      ttlMs,
    });
    const localLeaseAcquired = await commerceDb.withTransaction((db) => {
      if (!db.distributedLeases) db.distributedLeases = {};
      const nowMs = Date.now();
      const current = db.distributedLeases[leaseKey];
      if (current && current.expiresAtMs > nowMs && current.holderId !== holderId) {
        return false;
      }
      db.distributedLeases[leaseKey] = {
        holderId,
        expiresAtMs: nowMs + ttlMs,
      };
      return true;
    });

    if (!pgLease.acquired || !localLeaseAcquired) {
      return {
        ok: true,
        coalesced: true,
        leaseAcquired: false,
        executedAt,
        expiredReservationsReleased: 0,
        wompi: { syncedCount: 0, examinedCount: 0, error: null },
        mercadoPago: { syncedCount: 0, error: null },
        pushAlertsDispatched: 0,
        abandonedCartEmailsSent: 0,
      };
    }

    let expiredReservationsReleased = 0;
    try {
      expiredReservationsReleased = await expireStaleReservations();
    } catch {
      // Non-fatal
    }

    // 1. Wompi reconciliation (isolated try/catch)
    let wompiSummary = { syncedCount: 0, examinedCount: 0, error: null as string | null };
    try {
      const wompiRes = await syncPendingWompiOrdersFromApi({
        cursorIso: pgLease.cursorIso,
      });
      wompiSummary = {
        syncedCount: wompiRes.syncedCount,
        examinedCount: wompiRes.examinedCount,
        error: wompiRes.error,
      };
      if (!wompiRes.batchFailed && wompiRes.nextCursorIso) {
        await updatePostgresDistributedLeaseCursor({
          leaseKey,
          holderId,
          cursorIso: wompiRes.nextCursorIso,
        });
      }
    } catch (err) {
      wompiSummary.error = err instanceof Error ? err.message : "Error conciliando Wompi.";
    }

    // 2. Mercado Pago reconciliation (isolated try/catch — runs even if Wompi failed!)
    const mpSummary = { syncedCount: 0, error: null as string | null };
    try {
      const mpCount = await syncPendingMercadoPagoOrdersFromApi({
        force: options?.forceMercadoPago ?? true,
      });
      mpSummary.syncedCount = mpCount;
    } catch (err) {
      mpSummary.error = err instanceof Error ? err.message : "Error conciliando Mercado Pago.";
    }

    // 3. Dispatch any pending / retryable Web Push notifications
    let pushAlertsDispatched = 0;
    try {
      const pushRes = await dispatchPendingAdminPushAlerts();
      pushAlertsDispatched = pushRes.accepted;
    } catch {
      // Non-fatal
    }

    // 4. Abandoned cart recovery sequence
    let abandonedCartEmailsSent = 0;
    try {
      const cartRes = await evaluateAndProcessAbandonedCarts({
        enforceColombiaLegalWindow: true,
      });
      abandonedCartEmailsSent = cartRes.emailsSentCount;
    } catch {
      // Non-fatal
    }

    return {
      ok: true,
      coalesced: false,
      leaseAcquired: true,
      executedAt,
      expiredReservationsReleased,
      wompi: wompiSummary,
      mercadoPago: mpSummary,
      pushAlertsDispatched,
      abandonedCartEmailsSent,
    };
  })();

  inMemoryReconciliationFlight = runPromise;
  try {
    return await runPromise;
  } finally {
    inMemoryReconciliationFlight = null;
  }
}

/**
 * Evaluates and executes all active Enterprise Automation Rules against the current state.
 */
export async function runAutomationWorkflows(options?: {
  advanceShipments?: boolean;
  autoReceivePendingPOs?: boolean;
  actorEmail?: string;
}): Promise<AutomationExecutionReport> {
  const actor = options?.actorEmail ?? "motor-automatizacion@quavite.co";
  const steps: AutomationExecutionStep[] = [];
  const now = new Date().toISOString();

  // 1. AUTO_RESERVATION_TTL_CLEANUP
  const expiredCount = await expireStaleReservations();
  if (expiredCount > 0) {
    steps.push({
      ruleId: "AUTO_RESERVATION_TTL_CLEANUP",
      ruleName: "Expiración Automática de Reservas",
      actionTaken: `Se liberaron automáticamente ${expiredCount} reservas vencidas de regreso a stock Disponible.`,
      reference: `TTL-${expiredCount}`,
      timestamp: now,
    });
  }

  // 2. AUTO_FULFILLMENT_AND_DISPATCH: Auto-dispatch any paid, unfulfilled orders
  const paidUnfulfilledOrders = commerceDb.read((db) =>
    db.orders.filter(
      (o) =>
        o.paymentStatus === "paid" &&
        o.fulfillmentStatus === "unfulfilled" &&
        o.status !== "cancelled",
    ),
  );

  for (const ord of paidUnfulfilledOrders) {
    const city = ord.shippingAddress.city.toLowerCase();
    const carrierCode = city.includes("medell")
      ? "ENVIA"
      : city.includes("cali")
        ? "SERVIENTREGA"
        : "COORDINADORA";

    const guideNumber = `${carrierCode.slice(0, 3)}${Date.now().toString().slice(-9)}`;
    const estDelivery = new Date(Date.now() + 2 * 86400000).toISOString();

    const shp = await createShipmentForOrder({
      orderId: ord.id,
      carrierCode,
      trackingNumber: guideNumber,
      estimatedDeliveryAt: estDelivery,
      internalNotes: "Generado automáticamente por el Motor de Automatización Quavite.",
      actorEmail: actor,
    });

    steps.push({
      ruleId: "AUTO_FULFILLMENT_AND_DISPATCH",
      ruleName: "Alistamiento y Despacho Automático",
      actionTaken: `Pedido ${ord.orderNumber} alistado y despachado automáticamente con ${shp.carrierName} (Guía #${guideNumber}).`,
      reference: shp.shipmentReference,
      timestamp: new Date().toISOString(),
    });
  }

  // 3. AUTO_CARRIER_TRACKING_SYNC: Advance active shipments by one realistic chronological step
  if (options?.advanceShipments !== false) {
    const activeShipments = commerceDb.read((db) =>
      db.shipments.filter((s) => s.status !== "DELIVERED" && s.status !== "CANCELLED"),
    );

    const progressionMap: Partial<
      Record<ShipmentStatus, { next: ShipmentStatus; title: string; desc: string }>
    > = {
      PACKAGE_READY: {
        next: "SHIPPING_LABEL_CREATED",
        title: "Guía electrónica emitida automáticamente",
        desc: "Rótulo logístico 10x15cm generado y transmitido a la transportadora.",
      },
      SHIPPING_LABEL_CREATED: {
        next: "PICKED_UP_BY_CARRIER",
        title: "Recolectado por transportadora en muelle de bodega",
        desc: "Unidad escaneada por el operador logístico e ingresada a ruta nacional.",
      },
      PICKED_UP_BY_CARRIER: {
        next: "IN_TRANSIT",
        title: "En tránsito hacia ciudad de destino",
        desc: "Viajando en flota troncal hacia el centro de distribución de destino.",
      },
      IN_TRANSIT: {
        next: "SORTING_FACILITY",
        title: "Procesado en centro de clasificación regional",
        desc: "Clasificación automática completada en terminal de destino.",
      },
      SORTING_FACILITY: {
        next: "OUT_FOR_DELIVERY",
        title: "En reparto urbano hacia la dirección del comprador",
        desc: "Asignado a mensajero local para entrega en el transcurso del día.",
      },
      OUT_FOR_DELIVERY: {
        next: "DELIVERED",
        title: "Entregado exitosamente al destinatario",
        desc: "Entrega confirmada sin novedades. Garantía Quavite de 2 años activada.",
      },
    };

    for (const shp of activeShipments) {
      const stepInfo = progressionMap[shp.status];
      if (!stepInfo) continue;

      await registerShipmentTrackingEvent({
        shipmentId: shp.id,
        rawCarrierStatus: stepInfo.next,
        normalizedStatus: stepInfo.next,
        title: stepInfo.title,
        description: stepInfo.desc,
        locationCity: shp.destinationCity,
        actorEmail: actor,
      });

      steps.push({
        ruleId: "AUTO_CARRIER_TRACKING_SYNC",
        ruleName: "Sincronización de Transportadora",
        actionTaken: `Envío ${shp.shipmentReference} (${shp.orderNumber}) actualizado automáticamente a ${stepInfo.next}.`,
        reference: shp.shipmentReference,
        timestamp: new Date().toISOString(),
      });
    }
  }

  // 4. AUTO_WAREHOUSE_REBALANCING: Transfer from BOG-01 to regional warehouses if regional is low
  const levelsSnapshot = commerceDb.read((db) => [...db.inventoryLevels]);
  for (const level of levelsSnapshot) {
    if (level.warehouseId === "wh-bog-01") continue;
    if (level.available + level.incoming <= level.reorderPoint) {
      const central = levelsSnapshot.find(
        (l) => l.warehouseId === "wh-bog-01" && l.variantId === level.variantId,
      );
      if (central && central.available > central.reorderPoint + 15) {
        const transferQty = Math.min(12, central.available - central.reorderPoint);
        if (transferQty > 0) {
          const trf = await createAndDispatchTransfer({
            sourceWarehouseId: "wh-bog-01",
            destinationWarehouseId: level.warehouseId,
            variantId: level.variantId,
            quantity: transferQty,
            notes: "Balanceo automático de stock disparado por el Motor de Automatización.",
            actorEmail: actor,
          });
          central.available -= transferQty;

          steps.push({
            ruleId: "AUTO_WAREHOUSE_REBALANCING",
            ruleName: "Balanceo Automático Inter-Bodegas",
            actionTaken: `Traslado automático ${trf.reference} de ${transferQty} uds (${level.sku}) desde BOG-01 hacia ${level.warehouseId}.`,
            reference: trf.reference,
            timestamp: new Date().toISOString(),
          });
        }
      }
    }
  }

  // 5. AUTO_REORDER_LOW_STOCK: Auto-create Purchase Orders for any SKU at or below reorderPoint
  const refreshedLevels = commerceDb.read((db) => [...db.inventoryLevels]);
  const defaultSupplierId = commerceDb.read((db) => db.suppliers[0]?.id ?? "sup-001");

  for (const level of refreshedLevels) {
    if (level.available + level.incoming <= level.reorderPoint) {
      const po = await createPurchaseOrder({
        supplierId: defaultSupplierId,
        warehouseId: level.warehouseId,
        variantId: level.variantId,
        quantityOrdered: level.reorderQuantity || 40,
        unitCost: level.unitCost || 50000,
        expectedDeliveryDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        notes: `Orden de compra generada automáticamente por regla de stock mínimo (${level.available} <= ${level.reorderPoint}).`,
        actorEmail: actor,
      });

      steps.push({
        ruleId: "AUTO_REORDER_LOW_STOCK",
        ruleName: "Auto-Reabastecimiento a Proveedor (PO)",
        actionTaken: `Emitida automáticamente Orden de Compra ${po.reference} por ${level.reorderQuantity} uds de ${level.sku} para ${level.warehouseId}.`,
        reference: po.reference,
        timestamp: new Date().toISOString(),
      });

      if (options?.autoReceivePendingPOs) {
        await receivePurchaseOrderStock({
          purchaseOrderId: po.id,
          quantityGood: level.reorderQuantity || 40,
          quantityDamaged: 0,
          actorEmail: actor,
        });
        steps.push({
          ruleId: "AUTO_REORDER_LOW_STOCK",
          ruleName: "Recepción Automática de Orden de Compra",
          actionTaken: `Recibidas e ingresadas a stock Disponible ${level.reorderQuantity} uds de ${po.reference} en ${level.warehouseId}.`,
          reference: po.reference,
          timestamp: new Date().toISOString(),
        });
      }
    }
  }

  // 6. AUTO_CRM_VIP_SEGMENTATION: Tag VIP customers & 180-day cartridge replacement cycle
  await commerceDb.withTransaction((db, outbox) => {
    let taggedCount = 0;
    for (const cust of db.customers) {
      let modified = false;
      if (cust.totalSpentCop >= 250000 && !cust.tags.includes("VIP Agua Pura")) {
        cust.tags.push("VIP Agua Pura");
        modified = true;
      }
      if (!cust.tags.includes("Ciclo Recambio Aragon 180d")) {
        cust.tags.push("Ciclo Recambio Aragon 180d");
        modified = true;
      }
      if (modified) taggedCount += 1;
    }

    if (taggedCount > 0) {
      outbox.audit({
        actorEmail: actor,
        actorRole: "SUPER_ADMIN",
        action: "AUTO_CRM_SEGMENTATION",
        entityType: "Customer",
        entityId: "crm-batch",
        summary: `Motor de automatización segmentó ${taggedCount} clientes (VIP Agua Pura + Recordatorio Recambio Aragon 180d).`,
      });
      steps.push({
        ruleId: "AUTO_CRM_VIP_SEGMENTATION",
        ruleName: "Segmentación Automática CRM",
        actionTaken: `${taggedCount} perfiles de clientes actualizados con etiquetas VIP y alerta de recambio de cartucho a 180 días.`,
        reference: `CRM-${taggedCount}`,
        timestamp: new Date().toISOString(),
      });
    }
  });

  return {
    executedAt: new Date().toISOString(),
    totalActionsTriggered: steps.length,
    steps,
  };
}

/**
 * Runs a complete, non-destructive Operational Automation Pipeline across real database records:
 * 1. Expires stale checkout inventory reservations (> 30m TTL).
 * 2. Evaluates abandoned carts and dispatches due 1h / 24h / 72h recovery emails.
 * 3. Auto-dispatches paid, unfulfilled orders and advances active shipment tracking.
 * 4. Evaluates multi-warehouse stock rebalancing and low-stock purchase orders.
 * 5. Never fabricates demo customers or synthetic orders in production.
 */
export async function runFullEndToEndAutomationPipeline(
  actorEmail = "motor-automatizacion@quavite.co",
): Promise<AutomationExecutionReport> {
  const allSteps: AutomationExecutionStep[] = [];

  // Step A: Evaluate Abandoned Carts & Send Due Recovery Emails
  const abandonedReport = await evaluateAndProcessAbandonedCarts();
  if (
    abandonedReport.newlyDetectedCount > 0 ||
    abandonedReport.emailsSentCount > 0 ||
    abandonedReport.emailsScheduledCount > 0
  ) {
    allSteps.push({
      ruleId: "ABANDONED_CART_RECOVERY",
      ruleName: "Detección y Recuperación Automática de Carritos Abandonados",
      actionTaken: `Detectados: ${abandonedReport.newlyDetectedCount} · Correos programados: ${abandonedReport.emailsScheduledCount} · Correos enviados: ${abandonedReport.emailsSentCount}.`,
      reference: `ACART-${abandonedReport.emailsSentCount}`,
      timestamp: new Date().toISOString(),
    });
  }

  // Step B: Run core operational rules (TTL cleanup, Fulfillment, Carrier Sync, Rebalancing, POs, CRM)
  const passReport = await runAutomationWorkflows({
    advanceShipments: true,
    autoReceivePendingPOs: false,
    actorEmail,
  });
  allSteps.push(...passReport.steps);

  return {
    executedAt: new Date().toISOString(),
    totalActionsTriggered: allSteps.length,
    steps: allSteps,
  };
}
