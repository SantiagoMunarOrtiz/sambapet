"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { checkEndpointRateLimit, extractTrustedClientIp } from "@/lib/commerce/auth";
import { commerceDb } from "@/lib/commerce/db";
import { sendB2BInquiryNotificationEmail } from "@/lib/commerce/email";
import { createCheckoutOrder } from "@/lib/commerce/engine";
import type { Order, WholesaleQuoteLineItem } from "@/lib/commerce/types";

export type B2BQuoteSelectionInput = {
  variantId?: string;
  sku?: string;
  quantity: number;
};

export type B2BFormPayload = {
  name: string;
  company: string;
  email: string;
  phone?: string;
  country: string;
  productType: string;
  volume: string;
  message: string;
  quoteSelections?: B2BQuoteSelectionInput[];
  idempotencyKey?: string;
};

export type B2BActionResult = {
  ok: boolean;
  message: string;
  inquiryId?: string;
  customerId?: string;
  emailProvider?: string;
  deduplicated?: boolean;
  quoteItems?: WholesaleQuoteLineItem[];
  estimatedSubtotalCop?: number;
  appliedWholesaleTier?: string;
  fieldErrors?: Partial<Record<keyof B2BFormPayload, string>>;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function submitB2BInquiryAction(payload: B2BFormPayload): Promise<B2BActionResult> {
  let ip = "127.0.0.1";
  try {
    const h = await headers();
    ip = extractTrustedClientIp(h);
  } catch {
    // Allow direct invocation inside server/test runner where request headers are absent
  }

  const rateCheck = checkEndpointRateLimit(`b2b-inquiry:${ip}`, 20, 60_000);
  if (!rateCheck.allowed) {
    return {
      ok: false,
      message: `Demasiadas solicitudes enviadas. Por favor intenta de nuevo en ${rateCheck.retryAfterSeconds} segundos.`,
    };
  }

  const clean: B2BFormPayload = {
    name: (payload.name ?? "").trim().slice(0, 150),
    company: (payload.company ?? "").trim().slice(0, 150),
    email: (payload.email ?? "").trim().slice(0, 200),
    phone: (payload.phone ?? "").trim().slice(0, 60),
    country: (payload.country ?? "").trim().slice(0, 120),
    productType: (payload.productType ?? "").trim().slice(0, 120),
    volume: (payload.volume ?? "").trim().slice(0, 120),
    message: (payload.message ?? "").trim().slice(0, 4000),
    quoteSelections: Array.isArray(payload.quoteSelections) ? payload.quoteSelections : undefined,
  };

  const fieldErrors: Partial<Record<keyof B2BFormPayload, string>> = {};

  if (clean.name.length < 2) fieldErrors.name = "Por favor ingresa tu nombre completo.";
  if (clean.company.length < 2) fieldErrors.company = "Por favor ingresa el nombre de tu comercio, veterinaria o empresa.";
  if (!EMAIL_RE.test(clean.email)) fieldErrors.email = "Por favor ingresa un correo electrónico válido.";
  const phoneDigits = (clean.phone ?? "").replace(/\D/g, "");
  if (phoneDigits.length < 7) {
    fieldErrors.phone = "Por favor ingresa tu número de teléfono o WhatsApp de contacto (ej. 300 123 4567).";
  }
  if (clean.country.length < 2) fieldErrors.country = "Por favor indica tu ciudad o departamento en Colombia.";
  if (!clean.productType) fieldErrors.productType = "Por favor selecciona la línea de productos.";
  if (!clean.volume) fieldErrors.volume = "Por favor selecciona el volumen aproximado.";
  if (clean.message.length < 5 && (!clean.quoteSelections || clean.quoteSelections.length === 0)) {
    fieldErrors.message = "Por favor selecciona al menos una referencia o describe tu requerimiento.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      message: "Por favor revisa los campos señalados e inténtalo nuevamente.",
      fieldErrors,
    };
  }

  const cleanIdemKey = (payload.idempotencyKey ?? "").trim().slice(0, 120);
  const normalizedQuoteSig = (clean.quoteSelections ?? [])
    .filter((s) => s && s.quantity > 0)
    .map((s) => `${(s.variantId ?? s.sku ?? "").trim().toUpperCase()}:${Math.round(s.quantity)}`)
    .sort()
    .join(",");
  const payloadFingerprint = crypto
    .createHash("sha256")
    .update(
      `b2b:${clean.email.toLowerCase()}|${clean.company.toLowerCase()}|${clean.productType}|${clean.volume}|${normalizedQuoteSig}|${clean.message}`,
    )
    .digest("hex")
    .slice(0, 24);
  const effectiveIdemMarker = cleanIdemKey
    ? `b2b-idem:${cleanIdemKey}`
    : `b2b-fp:${payloadFingerprint}`;

  let inquiryId = `B2B-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const formattedColombianPhone =
    phoneDigits.length === 10 && phoneDigits.startsWith("3")
      ? `+57 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3, 6)} ${phoneDigits.slice(6)} (Colombia)`
      : phoneDigits.length === 12 && phoneDigits.startsWith("57")
        ? `+57 ${phoneDigits.slice(2, 5)} ${phoneDigits.slice(5, 8)} ${phoneDigits.slice(8)} (Colombia)`
        : `${clean.phone} (Colombia)`;
  const effectivePhone = formattedColombianPhone;

  let savedCustomerId = "";
  let resolvedQuoteItems: WholesaleQuoteLineItem[] = [];
  let estimatedSubtotalCop = 0;
  let appliedWholesaleTier = "Tarifa Comercial Estándar";
  let wasDeduplicated = false;

  await commerceDb.withTransaction((db, outbox) => {
    if (!Array.isArray(db.processedIdempotencyKeys)) {
      db.processedIdempotencyKeys = [];
    }
    const emailLowerCheck = clean.email.toLowerCase();
    const prevCust = db.customers.find((c) => c.email.toLowerCase() === emailLowerCheck);
    const prevLead = prevCust?.leadFormDetails;
    const isRecentIdenticalDoubleTap =
      Boolean(prevLead?.submittedAt) &&
      Date.now() - Date.parse(prevLead!.submittedAt) < 60_000 &&
      (prevLead?.company ?? "").trim().toLowerCase() === clean.company.toLowerCase() &&
      (prevLead?.productType ?? "") === clean.productType;

    if (
      db.processedIdempotencyKeys.includes(effectiveIdemMarker) ||
      (!cleanIdemKey && isRecentIdenticalDoubleTap)
    ) {
      wasDeduplicated = true;
      if (prevCust && prevLead) {
        inquiryId = prevLead.inquiryId;
        savedCustomerId = prevCust.id;
        resolvedQuoteItems = prevLead.quoteItems ?? [];
        estimatedSubtotalCop = prevLead.estimatedSubtotalCop ?? 0;
        appliedWholesaleTier = prevLead.appliedWholesaleTier ?? appliedWholesaleTier;
      }
      return;
    }
    db.processedIdempotencyKeys.push(effectiveIdemMarker);

    const rawSelections = (clean.quoteSelections ?? []).filter((s) => s && s.quantity > 0);
    const matchedLines: Array<{
      variantId: string;
      sku: string;
      productTitle: string;
      variantTitle: string;
      quantity: number;
      unitsPerPack: number;
      totalBaseUnits: number;
      listUnitPriceCop: number;
    }> = [];

    for (const sel of rawSelections) {
      for (const prod of db.products) {
        const v = prod.variants.find(
          (va) =>
            (sel.variantId && va.id === sel.variantId) ||
            (sel.sku && va.sku.toUpperCase() === sel.sku.trim().toUpperCase()),
        );
        if (v) {
          const qty = Math.max(1, Math.round(sel.quantity));
          const unitsPerPack = Math.max(1, v.unitsPerPack ?? 1);
          matchedLines.push({
            variantId: v.id,
            sku: v.sku,
            productTitle: prod.title,
            variantTitle: v.title,
            quantity: qty,
            unitsPerPack,
            totalBaseUnits: qty * unitsPerPack,
            listUnitPriceCop: v.promotionalPrice ?? v.sellingPrice,
          });
          break;
        }
      }
    }

    const totalBaseUnitsAcrossQuote = matchedLines.reduce((sum, l) => sum + l.totalBaseUnits, 0);
    let tierDiscountMultiplier = 1;
    if (totalBaseUnitsAcrossQuote >= 120) {
      tierDiscountMultiplier = 0.85;
      appliedWholesaleTier = "Escala Mayorista Regional (-15% adicional · 120+ uds base)";
    } else if (totalBaseUnitsAcrossQuote >= 36) {
      tierDiscountMultiplier = 0.9;
      appliedWholesaleTier = "Escala Distribuidor Veterinario (-10% adicional · 36+ uds base)";
    } else if (totalBaseUnitsAcrossQuote >= 12) {
      tierDiscountMultiplier = 0.95;
      appliedWholesaleTier = "Escala Aliado Pet Shop (-5% adicional · 12+ uds base / 1+ caja)";
    }

    resolvedQuoteItems = matchedLines.map((line) => {
      const wholesaleUnitPriceCop = Math.round(line.listUnitPriceCop * tierDiscountMultiplier);
      const lineTotalCop = wholesaleUnitPriceCop * line.quantity;
      return {
        ...line,
        wholesaleUnitPriceCop,
        lineTotalCop,
      };
    });

    estimatedSubtotalCop = resolvedQuoteItems.reduce((sum, l) => sum + l.lineTotalCop, 0);

    const quoteSummaryText =
      resolvedQuoteItems.length > 0
        ? ` | Referencias Cotizadas (${appliedWholesaleTier}): ${resolvedQuoteItems
            .map((i) => `${i.quantity}x [${i.sku}] ${i.variantTitle} (${i.totalBaseUnits} uds base = $${i.lineTotalCop.toLocaleString("es-CO")} COP)`)
            .join("; ")} | Subtotal Estimado: $${estimatedSubtotalCop.toLocaleString("es-CO")} COP`
        : "";

    const emailLower = clean.email.toLowerCase();
    const existingCustomer = db.customers.find((c) => c.email.toLowerCase() === emailLower);
    const nameParts = clean.name.split(/\s+/);
    const firstName = nameParts[0] || clean.name;
    const lastName = nameParts.slice(1).join(" ") || clean.company;
    const inquirySummaryNote = `[${inquiryId} · ${nowIso.slice(0, 10)}] Comercio: ${clean.company} | Teléfono/WhatsApp: ${effectivePhone} | Línea: ${clean.productType} | Volumen: ${clean.volume} | Ciudad: ${clean.country}${quoteSummaryText} | Mensaje: ${clean.message}`;

    const structuredLead = {
      inquiryId,
      submittedAt: nowIso,
      name: clean.name,
      company: clean.company,
      email: clean.email,
      phone: effectivePhone,
      city: clean.country,
      productType: clean.productType,
      volume: clean.volume,
      message: clean.message || `Cotización por volumen (${resolvedQuoteItems.length} referencias seleccionadas).`,
      quoteItems: resolvedQuoteItems.length > 0 ? resolvedQuoteItems : undefined,
      estimatedSubtotalCop: estimatedSubtotalCop > 0 ? estimatedSubtotalCop : undefined,
      appliedWholesaleTier: resolvedQuoteItems.length > 0 ? appliedWholesaleTier : undefined,
      convertedOrderId: null,
      convertedOrderNumber: null,
    };

    if (existingCustomer) {
      savedCustomerId = existingCustomer.id;
      existingCustomer.companyName = clean.company;
      if (clean.phone) existingCustomer.phone = clean.phone;
      existingCustomer.isWholesale = true;
      existingCustomer.updatedAt = nowIso;
      existingCustomer.leadFormDetails = structuredLead;
      existingCustomer.customerOrigin =
        existingCustomer.totalOrders > 0 ? "COMPRADOR_Y_FORMULARIO" : "FORMULARIO_WEB";
      existingCustomer.customerTier =
        existingCustomer.tierOverride ??
        (existingCustomer.totalOrders >= 2 || existingCustomer.totalSpentCop >= 300000
          ? "PRO"
          : existingCustomer.totalOrders >= 1
            ? "NORMAL"
            : "INTERESADO");
      for (const tag of ["FORMULARIO_WEB", "COTIZACION_VOLUMEN", "MAYORISTA_SAMBA_PET"]) {
        if (!existingCustomer.tags.includes(tag)) {
          existingCustomer.tags.push(tag);
        }
      }
      existingCustomer.internalNotes = existingCustomer.internalNotes
        ? `${inquirySummaryNote}\n${existingCustomer.internalNotes}`
        : inquirySummaryNote;
    } else {
      savedCustomerId = `cust-b2b-${crypto.randomUUID().slice(0, 8)}`;
      db.customers.unshift({
        id: savedCustomerId,
        firstName,
        lastName,
        email: clean.email,
        phone: effectivePhone,
        documentType: "NIT",
        documentNumber: "901000111-2",
        companyName: clean.company,
        isWholesale: true,
        marketingConsent: true,
        whatsappConsent: true,
        tags: ["FORMULARIO_WEB", "COTIZACION_VOLUMEN", "MAYORISTA_SAMBA_PET"],
        segments: ["B2B_PET_SHOP", clean.country],
        internalNotes: inquirySummaryNote,
        totalOrders: 0,
        totalSpentCop: 0,
        customerOrigin: "FORMULARIO_WEB",
        customerTier: "INTERESADO",
        tierOverride: null,
        leadFormDetails: structuredLead,
        createdAt: nowIso,
        updatedAt: nowIso,
        addresses: [
          {
            id: `addr-b2b-${crypto.randomUUID().slice(0, 6)}`,
            label: "Sede Comercial Mayorista",
            recipient: clean.name,
            phone: effectivePhone,
            addressLine1: clean.company,
            city: clean.country,
            department: clean.country,
            country: "Colombia",
            isDefault: true,
          },
        ],
      });
    }

    outbox.notify({
      idempotencyKey: `notify-${inquiryId}`,
      channel: "EMAIL",
      recipient: process.env.CONTACT_NOTIFICATION_EMAIL ?? "admin@sambapet.co",
      eventTrigger: "order.created",
      title: `Nueva Cotización por Volumen Samba Pet (${inquiryId})`,
      body: `${clean.company} (${clean.name} · ${clean.email}) solicitó cotización por volumen (${resolvedQuoteItems.length} referencias · $${estimatedSubtotalCop.toLocaleString("es-CO")} COP).`,
    });

    outbox.audit({
      actorEmail: clean.email,
      actorRole: "SALES_MANAGER",
      action: "B2B_VOLUME_QUOTATION_RECEIVED",
      entityType: "B2BInquiry",
      entityId: inquiryId,
      summary: `Cotización por volumen recibida en Samba Pet de ${clean.company} (${clean.name} · ${clean.email}) — ${resolvedQuoteItems.length} referencias seleccionadas ($${estimatedSubtotalCop.toLocaleString("es-CO")} COP).`,
    });
  });

  if (wasDeduplicated) {
    return {
      ok: true,
      deduplicated: true,
      inquiryId,
      customerId: savedCustomerId,
      emailProvider: "DEDUPLICATED_DOUBLE_TAP",
      quoteItems: resolvedQuoteItems,
      estimatedSubtotalCop,
      appliedWholesaleTier,
      message: `Solicitud recibida (${inquiryId}). Tu cotización mayorista de ${clean.company} ya quedó registrada sin duplicados.`,
    };
  }

  const emailResult = await sendB2BInquiryNotificationEmail({
    inquiryId,
    ...clean,
    message: clean.message || `Cotización por volumen de ${resolvedQuoteItems.length} referencias.`,
    quoteItems: resolvedQuoteItems.length > 0 ? resolvedQuoteItems : undefined,
    estimatedSubtotalCop: estimatedSubtotalCop > 0 ? estimatedSubtotalCop : undefined,
    appliedWholesaleTier: resolvedQuoteItems.length > 0 ? appliedWholesaleTier : undefined,
  });

  try {
    revalidatePath("/admin");
  } catch {
    // Ignore when called outside Next.js request context (e.g. automated tests)
  }

  return {
    ok: true,
    deduplicated: false,
    inquiryId,
    customerId: savedCustomerId,
    emailProvider: emailResult.provider,
    quoteItems: resolvedQuoteItems,
    estimatedSubtotalCop,
    appliedWholesaleTier,
    message: `Solicitud recibida (${inquiryId}). Registramos tu cotización mayorista de ${clean.company} con ${
      resolvedQuoteItems.length > 0
        ? `${resolvedQuoteItems.length} referencia(s) por $${estimatedSubtotalCop.toLocaleString("es-CO")} COP (${appliedWholesaleTier})`
        : clean.volume
    } en el CRM de Samba Pet (sin generar cobro ni reserva hasta confirmación).`,
  };
}

/**
 * Converts a B2B Volume Quotation stored in a Customer CRM record into an actual
 * Wholesale Order (`source: "WHOLESALE"`), reserving the required physical base units
 * according to each box/pack variant's `unitsPerPack` and `baseStockVariantId`.
 */
export async function convertWholesaleQuoteToOrderAction(input: {
  customerIdOrEmail: string;
  carrierCode?: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO";
  paymentProvider?: "WOMPI" | "MERCADO_PAGO" | "MANUAL_TRANSFER" | "CASH_ON_DELIVERY";
  discountCode?: string;
}): Promise<{
  ok: true;
  order: Order;
  inquiryId: string;
} | {
  ok: false;
  error: string;
}> {
  const targetKey = input.customerIdOrEmail.trim().toLowerCase();
  const customer = commerceDb.read((db) =>
    db.customers.find(
      (c) => c.id.toLowerCase() === targetKey || c.email.toLowerCase() === targetKey,
    ),
  );

  if (!customer || !customer.leadFormDetails) {
    return {
      ok: false,
      error: "No se encontró una cotización por volumen asociada a este cliente en el CRM.",
    };
  }

  const lead = customer.leadFormDetails;
  const quoteItems = lead.quoteItems ?? [];
  if (quoteItems.length === 0) {
    return {
      ok: false,
      error: "La cotización no contiene referencias estructuradas para convertir en pedido.",
    };
  }

  const defaultAddr = customer.addresses[0];
  const order = await createCheckoutOrder({
    customer: {
      firstName: customer.firstName,
      lastName: customer.lastName,
      email: customer.email,
      phone: customer.phone.replace(/\D/g, "").slice(-10) || "3155894782",
      documentType: "NIT",
      documentNumber: customer.documentNumber !== "FORMULARIO-WEB" ? customer.documentNumber : "901222333-4",
      companyName: customer.companyName ?? lead.company,
      addressLine1: defaultAddr?.addressLine1 || `Sede Comercial ${lead.company}`,
      city: defaultAddr?.city || lead.city || "Bogotá D.C.",
      department: defaultAddr?.department || "Bogotá D.C. / Cundinamarca",
      notes: `Convertido desde Cotización por Volumen ${lead.inquiryId} (${lead.appliedWholesaleTier ?? "Mayorista"}).`,
    },
    items: quoteItems.map((q) => ({
      variantId: q.variantId,
      quantity: q.quantity,
    })),
    discountCode: input.discountCode ?? "MAYORISTA15",
    carrierCode: input.carrierCode ?? "COORDINADORA",
    shippingCostCop: 0,
    paymentProvider: input.paymentProvider ?? "WOMPI",
    paymentMethodLabel: "Pedido Mayorista Convertido desde Cotización por Volumen Samba Pet",
  });

  await commerceDb.withTransaction((db, outbox) => {
    const cust = db.customers.find((c) => c.id === customer.id);
    if (cust?.leadFormDetails) {
      cust.leadFormDetails.convertedOrderId = order.id;
      cust.leadFormDetails.convertedOrderNumber = order.orderNumber;
      cust.customerTier = "PRO";
    }
    const ord = db.orders.find((o) => o.id === order.id);
    if (ord) {
      ord.source = "WHOLESALE";
      ord.salesChannel = "ADMIN_MANUAL";
      if (!ord.tags.includes("COTIZACION_VOLUMEN")) {
        ord.tags.push("COTIZACION_VOLUMEN");
      }
    }
    outbox.audit({
      actorEmail: "ventas@sambapet.co",
      actorRole: "SALES_MANAGER",
      action: "B2B_QUOTATION_CONVERTED_TO_ORDER",
      entityType: "Order",
      entityId: order.id,
      summary: `Cotización por volumen ${lead.inquiryId} de ${lead.company} convertida en pedido mayorista ${order.orderNumber} ($${order.total.toLocaleString("es-CO")} COP).`,
    });
  });

  const updatedOrder = commerceDb.read((db) => db.orders.find((o) => o.id === order.id)) ?? order;

  try {
    revalidatePath("/admin");
  } catch {
    // Ignore outside request context
  }

  return {
    ok: true,
    order: updatedOrder,
    inquiryId: lead.inquiryId,
  };
}
