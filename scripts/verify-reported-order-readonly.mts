import { commerceDb } from "../lib/commerce/db";
import {
  fetchMercadoPagoPaymentById,
  fetchWompiTransactionById,
  fetchWompiTransactionsByReference,
  inspectWompiConfiguration,
} from "../lib/commerce/payments";

/**
 * Strictly Read-Only Diagnostic & Reconciliation Preview Script for Samba Pet (`npm run audit:readonly-order`)
 * - Never executes database writes, never mutates orders, and never forces `paid`.
 * - Masks customer PII and credentials in output.
 * Usage:
 *   npm run audit:readonly-order -- --order=ORD-2026-000001 --reference=WMP-2026-... --wompi-id=... --mp-id=...
 */
function maskString(val?: string | null): string | null {
  const s = (val ?? "").trim();
  if (!s) return null;
  if (s.includes("@")) {
    const [u, d] = s.split("@");
    return `${(u ?? "").slice(0, 2)}***@${d ?? "***"}`;
  }
  if (s.length <= 6) return "***";
  return `${s.slice(0, 4)}***${s.slice(-3)}`;
}

function parseArg(flag: string): string {
  const prefix = `--${flag}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : "";
}

async function main() {
  const orderQuery = parseArg("order");
  const refQuery = parseArg("reference");
  const wompiId = parseArg("wompi-id");
  const mpId = parseArg("mp-id");

  if (!orderQuery && !refQuery && !wompiId && !mpId) {
    process.stdout.write(
      JSON.stringify(
        {
          ok: false,
          mode: "READ_ONLY_AUDIT",
          usage:
            "npm run audit:readonly-order -- --order=ORD-2026-XXXXXX [--reference=WMP-...] [--wompi-id=...] [--mp-id=...]",
        },
        null,
        2,
      ) + "\n",
    );
    return;
  }

  await commerceDb.ensureHydrated();
  const localReport = commerceDb.read((db) => {
    const order = db.orders.find(
      (o) =>
        (orderQuery &&
          (o.orderNumber.toUpperCase() === orderQuery.toUpperCase() || o.id === orderQuery)) ||
        (refQuery && o.paymentTransactionRef === refQuery) ||
        (wompiId && o.externalProviderRef === wompiId) ||
        (mpId && o.externalProviderRef === mpId),
    );

    const payments = (db.payments ?? []).filter(
      (p) =>
        (order && p.orderId === order.id) ||
        (refQuery && p.reference === refQuery) ||
        (wompiId && p.externalTransactionId === wompiId) ||
        (mpId && p.externalTransactionId === mpId),
    );

    const carts = order
      ? (db.abandonedCarts ?? []).filter(
          (c) =>
            c.convertedOrderId === order.id ||
            c.customerEmail.toLowerCase() === order.customerEmail.toLowerCase(),
        )
      : [];

    const movements = order
      ? (db.inventoryMovements ?? []).filter((m) => m.relatedDocumentId === order.id)
      : [];

    const incidents = (db.paymentIncidents ?? []).filter(
      (inc) =>
        (order && inc.orderId === order.id) ||
        (refQuery && inc.reference === refQuery) ||
        (wompiId && inc.externalTransactionId === wompiId) ||
        (mpId && inc.externalTransactionId === mpId),
    );

    return {
      foundOrder: Boolean(order),
      order: order
        ? {
            id: order.id,
            orderNumber: order.orderNumber,
            status: order.status,
            paymentStatus: order.paymentStatus,
            paymentLifecycleStatus: order.paymentLifecycleStatus ?? null,
            fulfillmentStatus: order.fulfillmentStatus,
            totalCop: order.total,
            amountDueNowCop: order.amountDueNowCop ?? order.total,
            paidAmountCop: order.paidAmountCop ?? 0,
            remainingBalanceOnDeliveryCop: order.remainingBalanceOnDeliveryCop ?? 0,
            currencyCode: order.currencyCode,
            paymentProvider: order.paymentProvider,
            paymentTransactionRef: order.paymentTransactionRef,
            externalProviderRef: maskString(order.externalProviderRef),
            customerEmailMasked: maskString(order.customerEmail),
            isTestOrder: Boolean(order.isTestOrder),
            paidWithoutStock: Boolean(order.paidWithoutStock),
            allocations: order.allocations,
            adminClassification:
              order.paymentStatus === "paid" || order.paymentStatus === "partially_paid"
                ? "VISIBLE_CONFIRMED_ORDER_IN_ADMIN"
                : "PENDING_GATEWAY_ATTEMPT",
          }
        : null,
      paymentsCount: payments.length,
      payments: payments.map((p) => ({
        id: p.id,
        provider: p.provider,
        environment: p.environment ?? null,
        reference: p.reference,
        externalTransactionIdMasked: maskString(p.externalTransactionId),
        amountCop: p.amountCop,
        status: p.status,
        surplusHoldCop: p.surplusHoldCop ?? 0,
      })),
      carts: carts.map((c) => ({
        id: c.id,
        status: c.status,
        convertedOrderNumber: c.convertedOrderNumber,
      })),
      movementsCount: movements.length,
      movements: movements.map((m) => ({
        category: m.category,
        sku: m.sku,
        warehouseId: m.warehouseId,
        quantityDelta: m.quantityDelta,
      })),
      incidents,
    };
  });

  let gatewayVerification: Record<string, unknown> = { skipped: true };
  if (wompiId) {
    const res = await fetchWompiTransactionById(wompiId);
    gatewayVerification = {
      provider: "WOMPI",
      environment: res.environment,
      ok: res.ok,
      status: res.transaction?.status ?? null,
      amountInCents: res.transaction?.amount_in_cents ?? null,
      currency: res.transaction?.currency ?? null,
      reference: res.transaction?.reference ?? null,
      merchantId: res.transaction?.merchant?.id ?? null,
      error: res.error,
    };
  } else if (refQuery && inspectWompiConfiguration().hasPrivateKey) {
    const res = await fetchWompiTransactionsByReference(refQuery);
    gatewayVerification = {
      provider: "WOMPI",
      environment: res.environment,
      ok: res.ok,
      status: res.transaction?.status ?? null,
      amountInCents: res.transaction?.amount_in_cents ?? null,
      currency: res.transaction?.currency ?? null,
      reference: res.transaction?.reference ?? null,
      error: res.error,
    };
  } else if (mpId) {
    const res = await fetchMercadoPagoPaymentById(mpId);
    gatewayVerification = {
      provider: "MERCADO_PAGO",
      ok: res.ok,
      status: res.status,
      amountCop: res.amountCop,
      currency: res.currency,
      externalReference: res.externalReference,
      error: res.error,
    };
  }

  process.stdout.write(
    JSON.stringify(
      {
        ok: true,
        mode: "READ_ONLY_ZERO_WRITES",
        checkedAt: new Date().toISOString(),
        localReport,
        gatewayVerification,
        repairPreview: localReport.foundOrder
          ? "No se ejecutó ninguna escritura. Para conciliar un pago aprobado oficial, usa 'Sincronizar Wompi / MP' en /admin con evidencia autoritativa del proveedor."
          : "Pedido no localizado en estado local. Si existe pago oficial aprobado sin borrador, se registrará como UNMATCHED_EXTERNAL_PAYMENT con despacho bloqueado.",
      },
      null,
      2,
    ) + "\n",
  );
}

void main();
