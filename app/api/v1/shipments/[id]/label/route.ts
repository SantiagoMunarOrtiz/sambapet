import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import {
  assertWarehouseScope,
  checkEndpointRateLimit,
  extractTrustedClientIp,
  hasPermission,
  resolveEffectiveRolePermissions,
  validateActiveStaffSession,
  verifyOrderTrackingTokenMatch,
  verifySessionToken,
} from "@/lib/commerce/auth";
import { commerceDb } from "@/lib/commerce/db";

function escapeHtml(value: string | number | null | undefined): string {
  const amp = "\x26" + "amp;";
  const lt = "\x26" + "lt;";
  const gt = "\x26" + "gt;";
  const quot = "\x26" + "quot;";
  const apos = "\x26" + "#39;";
  return String(value ?? "")
    .replace(/&/g, amp)
    .replace(/</g, lt)
    .replace(/>/g, gt)
    .replace(/"/g, quot)
    .replace(/'/g, apos);
}

/**
 * Generates a printable 10x15cm Logistics Shipping Label (Rótulo de Despacho)
 * Protected against IDOR (requires authenticated active admin session with shipping:read/orders:read
 * and matching warehouse scope, or valid cryptographic tracking token) and XSS (all dynamic fields HTML-escaped).
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const clientIp = extractTrustedClientIp(req.headers);
  const rateCheck = checkEndpointRateLimit(`shipment-label:${clientIp}`, 60, 60_000);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Demasiadas solicitudes de rótulo logístico. Intenta de nuevo en ${rateCheck.retryAfterSeconds} segundos.`,
      },
      { status: 429 },
    );
  }

  const { id } = await context.params;
  const { shipment, order, staffAccounts, revokedList, customRoles } = commerceDb.read((db) => {
    const shp = db.shipments.find((s) => s.id === id);
    const ord = shp ? db.orders.find((o) => o.id === shp.orderId) : undefined;
    return {
      shipment: shp,
      order: ord,
      staffAccounts: db.staffAccounts ?? [],
      revokedList: db.revokedSessionIds ?? [],
      customRoles: db.customRoles ?? [],
    };
  });

  if (!shipment) {
    return NextResponse.json({ error: "Envío no encontrado" }, { status: 404 });
  }

  const store = await cookies();
  const parsedToken = verifySessionToken(store.get("quavite_admin_session")?.value);
  const session = validateActiveStaffSession(
    parsedToken,
    staffAccounts,
    revokedList,
    req.headers.get("user-agent"),
  );

  let warehouseScopeAllowed = true;
  let customRoleCanReadLabel = true;
  if (session) {
    const effectiveAccess = resolveEffectiveRolePermissions(session, customRoles);
    try {
      assertWarehouseScope(
        session,
        shipment.warehouseId,
        effectiveAccess.allowedWarehouseIds,
      );
    } catch {
      warehouseScopeAllowed = false;
    }
    const hasCustomRole = Boolean(
      session.customRoleId &&
        customRoles.some((r) => r.id === session.customRoleId && !r.archived),
    );
    if (hasCustomRole && !effectiveAccess.isExecutive) {
      customRoleCanReadLabel = Boolean(
        effectiveAccess.modulePermissions.shipping?.includes("view") ||
          effectiveAccess.modulePermissions.orders?.includes("view"),
      );
    }
  }

  const adminAuthorized =
    session !== null &&
    warehouseScopeAllowed &&
    customRoleCanReadLabel &&
    (hasPermission(session.role, "shipping:read") ||
      hasPermission(session.role, "orders:read") ||
      Boolean(session.customRoleId));

  const queryToken = req.nextUrl.searchParams.get("token")?.trim() ?? "";
  const tokenAuthorized =
    Boolean(queryToken) &&
    Boolean(order) &&
    verifyOrderTrackingTokenMatch({
      orderNumber: order!.orderNumber,
      customerEmail: order!.customerEmail,
      storedTrackingToken: order!.trackingToken,
      providedToken: queryToken,
    });

  if (!adminAuthorized && !tokenAuthorized) {
    const status = session && !warehouseScopeAllowed ? 403 : 401;
    return NextResponse.json(
      {
        ok: false,
        error:
          session && !warehouseScopeAllowed
            ? `Acceso denegado por alcance de bodega: tu cuenta está asignada a '${session.assignedWarehouseId}' y este envío pertenece a '${shipment.warehouseId}'.`
            : "No autorizado para acceder al rótulo logístico de este envío.",
      },
      { status },
    );
  }

  // Hold label generation if the underlying order is missing, on_hold, cancelled, or has an unknown/unverified collectible balance
  if (!order || order.status === "on_hold" || order.status === "cancelled") {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Generación de rótulo retenida para revisión: el pedido se encuentra en retención (on_hold), cancelado o sin orden válida asociada.",
      },
      { status: 409 },
    );
  }

  const codMode = order.codControl?.codPaymentMode;
  const isCodMode =
    codMode === "COD_FULL_ON_DELIVERY" ||
    codMode === "COD_SHIPPING_PREPAID" ||
    order.paymentProvider === "CASH_ON_DELIVERY";

  if (
    codMode === "COD_SHIPPING_PREPAID" &&
    (order.paidAmountCop ?? 0) < (order.amountDueNowCop ?? order.shippingCost)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Generación de rótulo retenida: falta confirmar el pago anticipado del flete antes de emitir el rótulo de despacho.",
      },
      { status: 409 },
    );
  }

  const collectibleCop = order.remainingBalanceOnDeliveryCop;
  if (
    isCodMode &&
    order.paymentStatus !== "paid" &&
    (typeof collectibleCop !== "number" ||
      !Number.isFinite(collectibleCop) ||
      collectibleCop <= 0)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Generación de rótulo retenida para revisión: el saldo contraentrega a recaudar por la transportadora es desconocido o inconsistente.",
      },
      { status: 409 },
    );
  }

  const pkg = shipment.packages[0];
  const safeRef = escapeHtml(shipment.shipmentReference);
  const safeCarrier = escapeHtml(shipment.carrierName.toUpperCase());
  const safeWarehouse = escapeHtml(shipment.warehouseName);
  const safeCustomer = escapeHtml(shipment.customerName);
  const safePhone = escapeHtml(shipment.customerPhone);
  const safeAddress = escapeHtml(shipment.destinationAddress);
  const safeCity = escapeHtml(shipment.destinationCity.toUpperCase());
  const safeDept = escapeHtml(shipment.destinationDepartment.toUpperCase());
  const safeOrderNum = escapeHtml(shipment.orderNumber);
  const safePkg = pkg
    ? `${escapeHtml(pkg.weightGrams)}g · ${escapeHtml(pkg.packageType)}`
    : "650g · CAJA";
  const safeDeclared = escapeHtml(shipment.declaredValue.toLocaleString("es-CO"));
  const safeTracking = escapeHtml(
    shipment.trackingNumber ?? "PENDIENTE ASIGNACIÓN DE TRANSPORTADORA",
  );
  const safeService = escapeHtml(shipment.carrierService);
  const isCodToCollect =
    isCodMode &&
    order.paymentStatus !== "paid" &&
    typeof collectibleCop === "number" &&
    collectibleCop > 0;
  const safeCollectible = isCodToCollect
    ? escapeHtml(Math.round(collectibleCop).toLocaleString("es-CO"))
    : "0";
  const codBannerHtml = isCodToCollect
    ? `<div class="section" style="background:#0f172a;color:#ffffff;padding:12px;border-radius:8px;margin-top:8px;text-align:center;">
         <div style="font-size:10px;letter-spacing:0.1em;font-weight:800;color:#38bdf8;">MODALIDAD RECAUDO CONTRA ENTREGA (COD)</div>
         <div style="font-size:17px;font-weight:900;margin-top:4px;">COBRAR AL DESTINATARIO: $${safeCollectible} COP</div>
       </div>`
    : `<div class="section" style="background:#f1f5f9;padding:8px 12px;border-radius:6px;margin-top:8px;text-align:center;font-size:11px;font-weight:700;">
         PAGO YA CONFIRMADO — NO COBRAR AL ENTREGAR
       </div>`;

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Rótulo de Envío ${safeRef} · Quavite</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f1f5f9; padding: 24px; color: #0f172a; }
    .label { width: 420px; margin: 0 auto; background: #fff; border: 2px solid #0f172a; border-radius: 12px; padding: 20px; box-shadow: 0 10px 25px rgba(0,0,0,0.08); }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: -0.03em; }
    .carrier { background: #0f172a; color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 700; }
    .section { border-bottom: 1px solid #cbd5e1; padding: 12px 0; font-size: 13px; line-height: 1.45; }
    .title { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; font-weight: 700; margin-bottom: 4px; }
    .big-city { font-size: 18px; font-weight: 800; margin-top: 4px; }
    .barcode-box { text-align: center; padding: 16px 0 8px; }
    .bars { font-family: monospace; font-size: 28px; letter-spacing: 3px; font-weight: 900; }
    .guide-num { font-family: monospace; font-size: 15px; font-weight: 700; margin-top: 4px; }
    .print-btn { display: block; width: 420px; margin: 16px auto 0; padding: 12px; background: #2563eb; color: #fff; font-weight: 700; border: none; border-radius: 8px; cursor: pointer; font-size: 14px; }
    @media print { body { background: #fff; padding: 0; } .print-btn { display: none; } .label { box-shadow: none; } }
  </style>
</head>
<body>
  <div class="label">
    <div class="header">
      <div>
        <div class="brand">QUAVITE COLOMBIA</div>
        <div style="font-size:11px;color:#475569;">Ingeniería de Purificación · ${safeRef}</div>
      </div>
      <div class="carrier">${safeCarrier}</div>
    </div>

    <div class="section">
      <div class="title">REMITENTE (ORIGEN)</div>
      <strong>${safeWarehouse}</strong><br/>
      Quavite Filtration S.A.S. · NIT 901.884.210-4
    </div>

    <div class="section">
      <div class="title">DESTINATARIO (ENTREGA)</div>
      <strong style="font-size:15px;">${safeCustomer}</strong><br/>
      Tel: ${safePhone}<br/>
      ${safeAddress}
      <div class="big-city">${safeCity} (${safeDept})</div>
    </div>

    <div class="section" style="display:flex;justify-content:space-between;">
      <div>
        <div class="title">PEDIDO</div>
        <strong>${safeOrderNum}</strong>
      </div>
      <div>
        <div class="title">PESO / EMPAQUE</div>
        <strong>${safePkg}</strong>
      </div>
      <div>
        <div class="title">VALOR DECLARADO</div>
        <strong>$${safeDeclared} COP</strong>
      </div>
    </div>

    ${codBannerHtml}

    <div class="section">
      <div class="title">CONTENIDO VERIFICADO</div>
      ${(pkg?.contents ?? [])
        .map(
          (c) =>
            `<div>• ${escapeHtml(c.quantity)}x [${escapeHtml(c.sku)}] ${escapeHtml(c.title)}</div>`,
        )
        .join("")}
    </div>

    <div class="barcode-box">
      <div class="bars">||| |||| || ||||| ||| |||| |||</div>
      <div class="guide-num">GUÍA: ${safeTracking}</div>
      <div style="font-size:11px;color:#64748b;margin-top:4px;">Servicio: ${safeService}</div>
    </div>
  </div>
  <button class="print-btn" onclick="window.print()">Imprimir Rótulo Logístico (10x15 cm)</button>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}
