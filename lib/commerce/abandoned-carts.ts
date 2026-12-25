import crypto from "node:crypto";
import { commerceDb } from "./db";
import {
  buildAbandonedCartRecoveryEmailTemplate,
  sendTransactionalEmail,
  signCartRecoveryToken,
  verifyCartRecoveryTokenSignature,
  verifyUnsubscribeToken,
} from "./email";
import {
  expandVariantToPhysicalComponents,
  getVariantAvailableStock,
  isRetiredOrBlockedPresentation,
} from "./engine";
import type { CommerceDatabaseState } from "./seed";
import type {
  AbandonedCart,
  AbandonedCartConfig,
  AbandonedCartItem,
  RecoveryEmailRecord,
  RecoveryReminderStage,
} from "./types";

export const CART_RECOVERY_CONSENT_TEXT_VERSION = "SAMBA-PET-CART-OPTIN-2026-11-25";
export const CART_RECOVERY_CONSENT_SCOPE = "CART_RECOVERY_EMAIL";
export const CART_RECOVERY_CONSENT_LABEL =
  "Quiero que Samba Pet me recuerde por correo los productos para mi perro que deje en mi carrito. Puedo cancelar estos recordatorios cuando quiera.";

const COLOMBIAN_PUBLIC_HOLIDAYS = new Set([
  "2026-01-01",
  "2026-01-12",
  "2026-03-23",
  "2026-04-02",
  "2026-04-03",
  "2026-05-01",
  "2026-05-18",
  "2026-06-08",
  "2026-06-15",
  "2026-06-29",
  "2026-07-20",
  "2026-08-07",
  "2026-08-17",
  "2026-10-12",
  "2026-11-02",
  "2026-11-16",
  "2026-12-08",
  "2026-12-25",
  "2027-01-01",
  "2027-01-11",
]);

/**
 * Ley 2300 de 2023 (arts. 3 y 5): Verifica si una marca de tiempo cae dentro del horario
 * legal permitido en Colombia (hora oficial de Bogotá, UTC-5):
 * - Lunes a viernes: 07:00 a 19:00
 * - Sábados: 08:00 a 15:00
 * - Domingos y festivos en Colombia: excluidos (false).
 */
export function isWithinColombiaCommercialEmailWindow(timestampMs: number): boolean {
  const bogotaMs = timestampMs - 5 * 3600 * 1000;
  const bogotaDate = new Date(bogotaMs);
  const yyyy = bogotaDate.getUTCFullYear();
  const mm = String(bogotaDate.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(bogotaDate.getUTCDate()).padStart(2, "0");
  const dateKey = `${yyyy}-${mm}-${dd}`;

  if (COLOMBIAN_PUBLIC_HOLIDAYS.has(dateKey)) {
    return false;
  }

  const dayOfWeek = bogotaDate.getUTCDay();
  const hour = bogotaDate.getUTCHours();
  const minute = bogotaDate.getUTCMinutes();
  const decimalHour = hour + minute / 60;

  if (dayOfWeek === 0) {
    return false;
  }
  if (dayOfWeek >= 1 && dayOfWeek <= 5) {
    return decimalHour >= 7 && decimalHour < 19;
  }
  if (dayOfWeek === 6) {
    return decimalHour >= 8 && decimalHour < 15;
  }
  return false;
}

export interface AbandonedCartAnalytics {
  totalTrackedCarts: number;
  abandonedCartsDetected: number;
  recoveryEmailsScheduled: number;
  emailsSent: number;
  emailsDelivered: number;
  failedDeliveries: number;
  cancelledReminders: number;
  unsubscribesCount: number;
  recoveredCartsCount: number;
  recoveredOrdersCount: number;
  recoveredRevenueCop: number;
  recoveryRatePercent: number;
}

/**
 * Persists or updates a customer or guest checkout cart in the database.
 */
export async function upsertPersistentCartSession(input: {
  sessionId?: string;
  customerId?: string | null;
  customerEmail: string;
  customerName?: string;
  customerPhone?: string | null;
  marketingConsent: boolean;
  items: Array<{ variantId: string; quantity: number }>;
  lastActivityAt?: string;
}): Promise<AbandonedCart> {
  return commerceDb.withTransaction((db) => {
    const cleanEmail = input.customerEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      throw new Error("Se requiere un correo electrónico válido para persistir la sesión de carrito.");
    }

    // Deduplicate lines by variantId before persisting
    const dedupedQtyByVariant = new Map<string, number>();
    for (const line of input.items) {
      if (!line.variantId || line.quantity <= 0) continue;
      dedupedQtyByVariant.set(
        line.variantId,
        (dedupedQtyByVariant.get(line.variantId) ?? 0) + Math.floor(line.quantity),
      );
    }

    const resolvedItems: AbandonedCartItem[] = [];
    let subtotalCop = 0;
    let totalQuantity = 0;

    for (const [variantId, qty] of dedupedQtyByVariant.entries()) {
      const product = db.products.find((p) => p.variants.some((v) => v.id === variantId));
      const variant = product?.variants.find((v) => v.id === variantId);
      if (!product || !variant) continue;
      if (isRetiredOrBlockedPresentation(product, variant)) continue;

      const unitPriceCop = variant.promotionalPrice ?? variant.sellingPrice;
      resolvedItems.push({
        variantId: variant.id,
        productId: product.id,
        sku: variant.sku,
        productTitle: product.title,
        variantTitle: variant.title,
        quantity: qty,
        unitPriceCop,
        imageUrl: variant.imageUrl ?? product.images[0]?.url ?? null,
      });
      subtotalCop += unitPriceCop * qty;
      totalQuantity += qty;
    }

    if (resolvedItems.length === 0) {
      throw new Error("El carrito no contiene productos vigentes disponibles para guardar.");
    }

    const nowIso = input.lastActivityAt ?? new Date().toISOString();
    const isUnsubscribed = db.unsubscribedEmails.includes(cleanEmail);
    const cleanSessionId = input.sessionId?.trim();

    // Entrega 3.3 #1: Update a single abandoned_carts session per cart, and NEVER let delayed/late
    // client writes revert `CONVERTED` or spawn a new abandoned cart for an already-converted session!
    const existingBySession = cleanSessionId
      ? db.abandonedCarts.find((c) => c.sessionId === cleanSessionId)
      : undefined;
    if (existingBySession && existingBySession.status === "CONVERTED") {
      return existingBySession;
    }
    const recentConvertedByEmail = !cleanSessionId
      ? db.abandonedCarts.find(
          (c) =>
            c.status === "CONVERTED" &&
            c.customerEmail.toLowerCase() === cleanEmail &&
            Date.parse(nowIso) <= Date.parse(c.updatedAt),
        )
      : undefined;
    if (recentConvertedByEmail) {
      return recentConvertedByEmail;
    }

    const existing =
      existingBySession ??
      db.abandonedCarts.find(
        (c) => c.status !== "CONVERTED" && c.customerEmail.toLowerCase() === cleanEmail,
      );

    if (existing) {
      const nextConsent = Boolean(input.marketingConsent) && !isUnsubscribed;
      existing.customerEmail = cleanEmail;
      existing.customerName = input.customerName?.trim() || existing.customerName || "Cliente Samba Pet";
      existing.customerPhone = input.customerPhone?.trim() ?? existing.customerPhone;
      if (nextConsent && !existing.marketingConsent) {
        existing.consentTimestampIso = nowIso;
      }
      existing.marketingConsent = nextConsent;
      existing.consentTextVersion = nextConsent ? CART_RECOVERY_CONSENT_TEXT_VERSION : existing.consentTextVersion ?? null;
      existing.consentScope = nextConsent ? CART_RECOVERY_CONSENT_SCOPE : existing.consentScope ?? null;
      existing.unsubscribed = isUnsubscribed || existing.unsubscribed;
      existing.items = resolvedItems;
      existing.subtotalCop = subtotalCop;
      existing.totalQuantity = totalQuantity;
      existing.lastActivityAt = nowIso;
      existing.updatedAt = new Date().toISOString();
      if (existing.unsubscribed) {
        existing.status = "UNSUBSCRIBED";
      }
      return existing;
    }

    const cartId = `acart-${crypto.randomUUID().slice(0, 8)}`;
    const sessionId = input.sessionId?.trim() || `sess-${crypto.randomUUID().slice(0, 10)}`;
    const recoveryToken = signCartRecoveryToken(cartId, cleanEmail);
    const grantedConsent = Boolean(input.marketingConsent) && !isUnsubscribed;

    const created: AbandonedCart = {
      id: cartId,
      sessionId,
      customerId: input.customerId ?? null,
      customerEmail: cleanEmail,
      customerName: input.customerName?.trim() || "Cliente Samba Pet",
      customerPhone: input.customerPhone?.trim() ?? null,
      marketingConsent: grantedConsent,
      consentTimestampIso: grantedConsent ? nowIso : null,
      consentTextVersion: grantedConsent ? CART_RECOVERY_CONSENT_TEXT_VERSION : null,
      consentScope: grantedConsent ? CART_RECOVERY_CONSENT_SCOPE : null,
      unsubscribed: isUnsubscribed,
      unsubscribedAt: isUnsubscribed ? nowIso : null,
      status: isUnsubscribed ? "UNSUBSCRIBED" : "ACTIVE",
      items: resolvedItems,
      subtotalCop,
      totalQuantity,
      recoveryToken,
      remindersSent: [],
      scheduledEmails: [],
      lastActivityAt: nowIso,
      abandonedAt: null,
      recoveredAt: null,
      convertedOrderId: null,
      convertedOrderNumber: null,
      recoveredRevenueCop: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.abandonedCarts.unshift(created);
    return created;
  });
}

/**
 * Called inside an active order/payment transaction to immediately cancel pending
 * abandoned-cart reminders and credit recovered revenue if the cart had received reminders
 * or was restored via recovery token.
 */
export function markAbandonedCartConvertedInTx(
  db: CommerceDatabaseState,
  input: {
    customerEmail: string;
    sessionId?: string | null;
    orderId: string;
    orderNumber: string;
    orderTotalCop: number;
  },
): AbandonedCart | null {
  const cleanEmail = input.customerEmail.trim().toLowerCase();
  const cart = db.abandonedCarts.find(
    (c) =>
      c.status !== "CONVERTED" &&
      (c.customerEmail.toLowerCase() === cleanEmail ||
        (input.sessionId && c.sessionId === input.sessionId)),
  );

  if (!cart) return null;

  const wasRecoveredOrReminded =
    cart.status === "RECOVERED" ||
    cart.recoveredAt !== null ||
    cart.remindersSent.length > 0;

  cart.status = "CONVERTED";
  cart.convertedOrderId = input.orderId;
  cart.convertedOrderNumber = input.orderNumber;
  if (wasRecoveredOrReminded) {
    cart.recoveredRevenueCop = input.orderTotalCop;
    if (!cart.recoveredAt) {
      cart.recoveredAt = new Date().toISOString();
    }
  }

  for (const job of cart.scheduledEmails) {
    if (job.status === "SCHEDULED" || job.status === "FAILED") {
      job.status = "CANCELLED";
    }
  }

  cart.updatedAt = new Date().toISOString();
  return cart;
}

/**
 * Restores an abandoned cart using its cryptographic HMAC recovery token.
 */
export async function restoreAbandonedCartByToken(
  recoveryToken: string,
  options?: { nowMs?: number },
): Promise<
  | {
      ok: true;
      cart: AbandonedCart;
      adjustments: string[];
    }
  | {
      ok: false;
      error: string;
    }
> {
  return commerceDb.withTransaction((db, outbox) => {
    const cleanToken = recoveryToken.trim();
    if (!cleanToken) {
      return { ok: false, error: "Token de recuperación vacío." };
    }

    const tokenParts = cleanToken.split(".");
    if (tokenParts.length !== 4) {
      return {
        ok: false,
        error: "Formato de enlace de recuperación inválido o obsoleto.",
      };
    }

    const cartIdFromToken = tokenParts[0];
    const cart = db.abandonedCarts.find(
      (c) => c.id === cartIdFromToken && c.recoveryToken === cleanToken,
    );
    if (!cart) {
      return {
        ok: false,
        error: "Enlace de recuperación inválido o expirado.",
      };
    }

    const nowMs = options?.nowMs ?? Date.now();
    const signatureValid = verifyCartRecoveryTokenSignature(
      cleanToken,
      cart.id,
      cart.customerEmail,
      { nowMs },
    );
    if (!signatureValid) {
      return {
        ok: false,
        error: "El enlace de recuperación del carrito es inválido o ha expirado.",
      };
    }

    if (cart.status === "CONVERTED") {
      return {
        ok: false,
        error: `Este carrito ya fue completado en el pedido ${cart.convertedOrderNumber ?? ""}.`,
      };
    }
    if (cart.status === "EXPIRED" || cart.status === "UNSUBSCRIBED") {
      return {
        ok: false,
        error: "Este carrito ya no está activo para recuperación.",
      };
    }

    // Deduplicate lines by variantId, exclude retired presentations, recalculate live prices,
    // and clamp quantities against SHARED physical component stock across all lines!
    const dedupedLines = new Map<string, AbandonedCartItem>();
    for (const item of cart.items) {
      if (item.quantity <= 0) continue;
      const prev = dedupedLines.get(item.variantId);
      if (prev) {
        prev.quantity += item.quantity;
      } else {
        dedupedLines.set(item.variantId, { ...item });
      }
    }

    // Build shared physical component pool across active warehouses
    const remainingPoolByCompVariant = new Map<string, number>();
    for (const lvl of db.inventoryLevels) {
      const expiredStillActiveInWh = (db.reservations ?? [])
        .filter(
          (r) =>
            r.status === "ACTIVE" &&
            r.variantId === lvl.variantId &&
            r.warehouseId === lvl.warehouseId &&
            Date.parse(r.expiresAt) <= nowMs,
        )
        .reduce((s, r) => s + r.quantity, 0);
      const effAvail = Math.max(0, lvl.available + Math.min(lvl.reserved, expiredStillActiveInWh));
      remainingPoolByCompVariant.set(
        lvl.variantId,
        (remainingPoolByCompVariant.get(lvl.variantId) ?? 0) + effAvail,
      );
    }

    const adjustments: string[] = [];
    const revalidatedItems: AbandonedCartItem[] = [];
    let revalidatedSubtotalCop = 0;
    let revalidatedQty = 0;

    for (const item of dedupedLines.values()) {
      const prod = db.products.find((p) => p.variants.some((v) => v.id === item.variantId));
      const variant = prod?.variants.find((v) => v.id === item.variantId);
      if (!prod || !variant || isRetiredOrBlockedPresentation(prod, variant)) {
        adjustments.push(
          `La presentación '${item.productTitle} (${item.variantTitle})' fue retirada del catálogo y se excluyó de tu carrito.`,
        );
        continue;
      }

      const unitComponents = expandVariantToPhysicalComponents(db, variant.id, 1);
      let maxAffordableUnits = item.quantity;
      for (const comp of unitComponents) {
        const poolRem = remainingPoolByCompVariant.get(comp.variantId) ?? 0;
        const maxByComp = Math.floor(poolRem / comp.quantityRequired);
        if (maxByComp < maxAffordableUnits) {
          maxAffordableUnits = maxByComp;
        }
      }

      if (maxAffordableUnits <= 0) {
        adjustments.push(
          `'${prod.title} (${variant.title})' se agotó temporalmente y se retiró de tu carrito.`,
        );
        continue;
      }

      if (maxAffordableUnits < item.quantity) {
        adjustments.push(
          `Ajustamos '${prod.title} (${variant.title})' de ${item.quantity} a ${maxAffordableUnits} según las existencias disponibles hoy.`,
        );
      }

      // Deduct from remaining shared component pool for subsequent lines in the same cart
      for (const comp of unitComponents) {
        const prevRem = remainingPoolByCompVariant.get(comp.variantId) ?? 0;
        remainingPoolByCompVariant.set(
          comp.variantId,
          Math.max(0, prevRem - comp.quantityRequired * maxAffordableUnits),
        );
      }

      const currentUnitPrice = variant.promotionalPrice ?? variant.sellingPrice;
      if (currentUnitPrice !== item.unitPriceCop) {
        adjustments.push(
          `Actualizamos el precio de '${prod.title} (${variant.title})' al valor vigente de $${currentUnitPrice.toLocaleString("es-CO")} COP.`,
        );
      }

      revalidatedItems.push({
        ...item,
        sku: variant.sku,
        productTitle: prod.title,
        variantTitle: variant.title,
        quantity: maxAffordableUnits,
        unitPriceCop: currentUnitPrice,
      });
      revalidatedSubtotalCop += currentUnitPrice * maxAffordableUnits;
      revalidatedQty += maxAffordableUnits;
    }

    if (revalidatedItems.length === 0) {
      return {
        ok: false,
        error:
          adjustments[0] ??
          "Los alimentos de este carrito ya no tienen existencias disponibles en este momento.",
      };
    }

    cart.items = revalidatedItems;
    cart.subtotalCop = revalidatedSubtotalCop;
    cart.totalQuantity = revalidatedQty;
    cart.status = "RECOVERED";
    cart.recoveredAt = new Date(nowMs).toISOString();
    cart.updatedAt = cart.recoveredAt;

    outbox.audit({
      actorEmail: cart.customerEmail,
      actorRole: "VIEWER",
      action: "ABANDONED_CART_RECOVERED",
      entityType: "AbandonedCart",
      entityId: cart.id,
      summary: `Carrito abandonado ${cart.id} ($${cart.subtotalCop.toLocaleString("es-CO")} COP) restaurado mediante enlace seguro de 4 segmentos.`,
    });

    return { ok: true, cart, adjustments };
  });
}

/**
 * Processes an unsubscribe request from abandoned-cart recovery emails.
 */
export async function unsubscribeFromCartRecovery(input: {
  email: string;
  token?: string;
  skipTokenCheckForAdmin?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanEmail = input.email.trim().toLowerCase();
  if (!cleanEmail) {
    return { ok: false, error: "Correo electrónico requerido." };
  }

  if (!input.skipTokenCheckForAdmin) {
    if (!input.token || !verifyUnsubscribeToken(cleanEmail, input.token)) {
      return {
        ok: false,
        error: "Token de cancelación de suscripción inválido.",
      };
    }
  }

  await commerceDb.withTransaction((db, outbox) => {
    if (!db.unsubscribedEmails.includes(cleanEmail)) {
      db.unsubscribedEmails.push(cleanEmail);
    }

    for (const cart of db.abandonedCarts) {
      if (cart.customerEmail.toLowerCase() === cleanEmail) {
        cart.unsubscribed = true;
        cart.marketingConsent = false;
        if (cart.status !== "CONVERTED") {
          cart.status = "UNSUBSCRIBED";
        }
        for (const emailJob of cart.scheduledEmails) {
          if (emailJob.status === "SCHEDULED" || emailJob.status === "FAILED") {
            emailJob.status = "CANCELLED";
          }
        }
      }
    }

    const customer = db.customers.find((c) => c.email.toLowerCase() === cleanEmail);
    if (customer) {
      customer.marketingConsent = false;
    }

    outbox.audit({
      actorEmail: cleanEmail,
      actorRole: "VIEWER",
      action: "CART_RECOVERY_UNSUBSCRIBED",
      entityType: "AbandonedCart",
      entityId: cleanEmail,
      summary: `El destinatario ${cleanEmail} canceló la suscripción a recordatorios de carrito abandonado en Samba Pet. Recordatorios pendientes cancelados.`,
    });
  });

  return { ok: true };
}

export async function updateAbandonedCartConfig(
  partial: Partial<AbandonedCartConfig>,
  actorEmail = "admin@sambapet.co",
): Promise<AbandonedCartConfig> {
  return commerceDb.withTransaction((db, outbox) => {
    db.abandonedCartConfig = {
      inactivityThresholdMinutes: Math.max(
        1,
        partial.inactivityThresholdMinutes ?? db.abandonedCartConfig.inactivityThresholdMinutes,
      ),
      firstReminderHours: Math.max(
        0.01,
        partial.firstReminderHours ?? db.abandonedCartConfig.firstReminderHours,
      ),
      secondReminderHours: Math.max(
        0.02,
        partial.secondReminderHours ?? db.abandonedCartConfig.secondReminderHours,
      ),
      finalReminderHours: Math.max(
        0.03,
        partial.finalReminderHours ?? db.abandonedCartConfig.finalReminderHours,
      ),
      maxRetries: Math.max(1, partial.maxRetries ?? db.abandonedCartConfig.maxRetries),
    };

    outbox.audit({
      actorEmail,
      actorRole: "ADMIN",
      action: "ABANDONED_CART_CONFIG_UPDATED",
      entityType: "AbandonedCartConfig",
      entityId: "config",
      summary: `Configuración de recuperación actualizada: Inactividad=${db.abandonedCartConfig.inactivityThresholdMinutes}m, Secuencia=${db.abandonedCartConfig.firstReminderHours}h/${db.abandonedCartConfig.secondReminderHours}h/${db.abandonedCartConfig.finalReminderHours}h.`,
    });

    return db.abandonedCartConfig;
  });
}

export async function evaluateAndProcessAbandonedCarts(options?: {
  nowMs?: number;
  simulateEmailFailure?: boolean;
  siteBaseUrl?: string;
  enforceColombiaLegalWindow?: boolean;
  pilotTwoStage2h48h?: boolean;
}): Promise<{
  newlyDetectedCount: number;
  emailsScheduledCount: number;
  emailsSentCount: number;
  emailsFailedCount: number;
  cancelledCount: number;
  suspendedByPendingOrderCount?: number;
  deferredByLegalWindowCount?: number;
}> {
  const nowMs = options?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const withinLegalWindow = isWithinColombiaCommercialEmailWindow(nowMs);

  let newlyDetectedCount = 0;
  let emailsScheduledCount = 0;
  let cancelledCount = 0;
  let suspendedByPendingOrderCount = 0;
  let deferredByLegalWindowCount = 0;

  const dueJobsToSend = await commerceDb.withTransaction((db) => {
    const cfg = db.abandonedCartConfig;
    const inactivityMs = cfg.inactivityThresholdMinutes * 60 * 1000;
    const dueList: Array<{
      cartId: string;
      jobId: string;
      stage: RecoveryReminderStage;
      customerName: string;
      customerEmail: string;
      items: AbandonedCartItem[];
      subtotalCop: number;
      recoveryToken: string;
      idempotencyKey: string;
    }> = [];

    for (const cart of db.abandonedCarts) {
      const cleanEmail = cart.customerEmail.toLowerCase();

      const completedOrder = db.orders.find(
        (o) =>
          o.customerEmail.toLowerCase() === cleanEmail &&
          (o.paymentStatus === "paid" || o.paymentLifecycleStatus === "APPROVED") &&
          Date.parse(o.createdAt) >= Date.parse(cart.createdAt),
      );
      if (completedOrder && cart.status !== "CONVERTED") {
        markAbandonedCartConvertedInTx(db, {
          customerEmail: cleanEmail,
          sessionId: cart.sessionId,
          orderId: completedOrder.id,
          orderNumber: completedOrder.orderNumber,
          orderTotalCop: completedOrder.total,
        });
        cancelledCount += 1;
        continue;
      }

      if (cart.status === "CONVERTED" || cart.status === "EXPIRED") {
        continue;
      }

      if (cart.unsubscribed || db.unsubscribedEmails.includes(cleanEmail)) {
        cart.unsubscribed = true;
        cart.status = "UNSUBSCRIBED";
        for (const job of cart.scheduledEmails) {
          if (job.status === "SCHEDULED" || job.status === "FAILED") {
            job.status = "CANCELLED";
            cancelledCount += 1;
          }
        }
        continue;
      }

      const hasPendingOrderOrTransfer = db.orders.some((o) => {
        if (o.customerEmail.toLowerCase() !== cleanEmail) return false;
        if (o.status === "cancelled" || o.paymentStatus === "failed" || o.paymentStatus === "expired") {
          return false;
        }
        if (Date.parse(o.createdAt) < Date.parse(cart.createdAt)) return false;

        const isPendingTransfer =
          o.paymentProvider === "MANUAL_TRANSFER" &&
          (o.paymentStatus === "pending" || o.paymentStatus === "on_hold");
        const isRegisteredCod =
          o.paymentProvider === "CASH_ON_DELIVERY" ||
          o.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID";
        const isActiveGatewayAttempt =
          o.paymentStatus === "pending" &&
          Boolean(o.reservationExpiresAt) &&
          Date.parse(o.reservationExpiresAt!) > nowMs;

        return isPendingTransfer || isRegisteredCod || isActiveGatewayAttempt;
      });

      if (hasPendingOrderOrTransfer) {
        suspendedByPendingOrderCount += 1;
        continue;
      }

      const lastActiveMs = Date.parse(cart.lastActivityAt);
      const elapsedMs = nowMs - lastActiveMs;

      if (cart.status === "ACTIVE" && elapsedMs >= inactivityMs) {
        cart.status = "ABANDONED";
        cart.abandonedAt = nowIso;
        cart.updatedAt = nowIso;
        newlyDetectedCount += 1;
      }

      const inStockItems = cart.items.filter(
        (it) => getVariantAvailableStock(db, it.variantId, undefined, nowMs) > 0,
      );
      if (inStockItems.length === 0) {
        continue;
      }
      const inStockSubtotalCop = inStockItems.reduce(
        (sum, it) => sum + it.unitPriceCop * it.quantity,
        0,
      );

      if (
        (cart.status === "ABANDONED" || cart.status === "RECOVERED") &&
        cart.marketingConsent &&
        !cart.unsubscribed
      ) {
        const stages: Array<{ stage: RecoveryReminderStage; offsetHours: number }> =
          options?.pilotTwoStage2h48h
            ? [
                { stage: 1, offsetHours: 2 },
                { stage: 2, offsetHours: 50 },
              ]
            : [
                { stage: 1, offsetHours: cfg.firstReminderHours },
                { stage: 2, offsetHours: cfg.secondReminderHours },
                { stage: 3, offsetHours: cfg.finalReminderHours },
              ];

        for (const s of stages) {
          const idempotencyKey = `cart-rec-${cart.id}-stage-${s.stage}`;
          const alreadyScheduled = cart.scheduledEmails.some(
            (e) => e.stage === s.stage || e.idempotencyKey === idempotencyKey,
          );
          if (!alreadyScheduled) {
            const scheduledFor = new Date(
              lastActiveMs + s.offsetHours * 3600 * 1000,
            ).toISOString();
            const tpl = buildAbandonedCartRecoveryEmailTemplate({
              customerName: cart.customerName,
              customerEmail: cart.customerEmail,
              stage: s.stage,
              items: inStockItems,
              subtotalCop: inStockSubtotalCop,
              recoveryToken: cart.recoveryToken,
              siteBaseUrl: options?.siteBaseUrl,
            });
            const record: RecoveryEmailRecord = {
              id: `rem-${crypto.randomUUID().slice(0, 8)}`,
              cartId: cart.id,
              stage: s.stage,
              recipientEmail: cart.customerEmail,
              subject: tpl.subject,
              status: "SCHEDULED",
              scheduledFor,
              sentAt: null,
              deliveredAt: null,
              failureReason: null,
              retryCount: 0,
              messageId: null,
              idempotencyKey,
            };
            cart.scheduledEmails.push(record);
            emailsScheduledCount += 1;
          }
        }

        for (const job of cart.scheduledEmails) {
          if (cart.remindersSent.includes(job.stage)) continue;
          const isDue = Date.parse(job.scheduledFor) <= nowMs;
          const canSend =
            job.status === "SCHEDULED" ||
            (job.status === "FAILED" && job.retryCount < cfg.maxRetries);

          if (isDue && canSend) {
            if (options?.enforceColombiaLegalWindow && !withinLegalWindow) {
              deferredByLegalWindowCount += 1;
              continue;
            }
            dueList.push({
              cartId: cart.id,
              jobId: job.id,
              stage: job.stage,
              customerName: cart.customerName,
              customerEmail: cart.customerEmail,
              items: inStockItems,
              subtotalCop: inStockSubtotalCop,
              recoveryToken: cart.recoveryToken,
              idempotencyKey: job.idempotencyKey,
            });
          }
        }
      }
    }

    return dueList;
  });

  let emailsSentCount = 0;
  let emailsFailedCount = 0;

  for (const due of dueJobsToSend) {
    const tpl = buildAbandonedCartRecoveryEmailTemplate({
      customerName: due.customerName,
      customerEmail: due.customerEmail,
      stage: due.stage,
      items: due.items,
      subtotalCop: due.subtotalCop,
      recoveryToken: due.recoveryToken,
      siteBaseUrl: options?.siteBaseUrl,
    });

    const delivery = await sendTransactionalEmail({
      to: due.customerEmail,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      idempotencyKey: due.idempotencyKey,
      category: "ABANDONED_CART_RECOVERY",
      simulateFailure: options?.simulateEmailFailure,
    });

    await commerceDb.withTransaction((db, outbox) => {
      const cart = db.abandonedCarts.find((c) => c.id === due.cartId);
      if (!cart || cart.status === "CONVERTED" || cart.unsubscribed) return;

      const job = cart.scheduledEmails.find((j) => j.id === due.jobId);
      if (!job || job.status === "SENT" || job.status === "DELIVERED") return;

      if (delivery.ok) {
        job.status = "DELIVERED";
        job.sentAt = nowIso;
        job.deliveredAt = delivery.deliveredAt ?? nowIso;
        job.messageId = delivery.messageId;
        job.failureReason = null;
        if (!cart.remindersSent.includes(due.stage)) {
          cart.remindersSent.push(due.stage);
        }
        emailsSentCount += 1;

        outbox.notify({
          idempotencyKey: due.idempotencyKey,
          channel: "EMAIL",
          recipient: due.customerEmail,
          eventTrigger: "order.created",
          title: tpl.subject,
          body: `Recordatorio #${due.stage} enviado a ${due.customerEmail} (Subtotal: $${due.subtotalCop.toLocaleString("es-CO")} COP). Link: ${tpl.recoveryUrl}`,
        });
      } else {
        job.status = "FAILED";
        job.retryCount += 1;
        job.failureReason = delivery.error ?? "Error enviando correo de recuperación.";
        emailsFailedCount += 1;
      }
      cart.updatedAt = nowIso;
    });
  }

  return {
    newlyDetectedCount,
    emailsScheduledCount,
    emailsSentCount,
    emailsFailedCount,
    cancelledCount,
    suspendedByPendingOrderCount,
    deferredByLegalWindowCount,
  };
}

export function computeAbandonedCartAnalytics(
  db: CommerceDatabaseState,
): AbandonedCartAnalytics {
  const carts = db.abandonedCarts ?? [];
  const abandonedCartsDetected = carts.filter(
    (c) =>
      c.abandonedAt !== null ||
      c.status === "ABANDONED" ||
      c.status === "RECOVERED" ||
      (c.status === "CONVERTED" && c.recoveredRevenueCop > 0),
  ).length;

  let recoveryEmailsScheduled = 0;
  let emailsSent = 0;
  let emailsDelivered = 0;
  let failedDeliveries = 0;
  let cancelledReminders = 0;

  for (const cart of carts) {
    for (const job of cart.scheduledEmails) {
      recoveryEmailsScheduled += 1;
      if (job.status === "SENT" || job.status === "DELIVERED") {
        emailsSent += 1;
      }
      if (job.status === "DELIVERED") {
        emailsDelivered += 1;
      }
      if (job.status === "FAILED") {
        failedDeliveries += 1;
      }
      if (job.status === "CANCELLED") {
        cancelledReminders += 1;
      }
    }
  }

  const recoveredCartsCount = carts.filter(
    (c) => c.status === "RECOVERED" || (c.status === "CONVERTED" && c.recoveredRevenueCop > 0),
  ).length;
  const recoveredOrdersCount = carts.filter(
    (c) => c.status === "CONVERTED" && c.recoveredRevenueCop > 0,
  ).length;
  const recoveredRevenueCop = carts.reduce((sum, c) => sum + (c.recoveredRevenueCop || 0), 0);
  const unsubscribesCount = new Set([
    ...(db.unsubscribedEmails ?? []),
    ...carts.filter((c) => c.unsubscribed).map((c) => c.customerEmail.toLowerCase()),
  ]).size;

  const recoveryRatePercent =
    abandonedCartsDetected > 0
      ? Number(((recoveredCartsCount / abandonedCartsDetected) * 100).toFixed(1))
      : 0;

  return {
    totalTrackedCarts: carts.length,
    abandonedCartsDetected,
    recoveryEmailsScheduled,
    emailsSent,
    emailsDelivered,
    failedDeliveries,
    cancelledReminders,
    unsubscribesCount,
    recoveredCartsCount,
    recoveredOrdersCount,
    recoveredRevenueCop,
    recoveryRatePercent,
  };
}
