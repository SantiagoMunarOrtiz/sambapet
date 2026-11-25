import { NextResponse, type NextRequest } from "next/server";
import {
  checkEndpointRateLimit,
  extractTrustedClientIp,
  isSafeDeepLinkOrHttpsUrl,
  verifyOrderTrackingTokenMatch,
} from "@/lib/commerce/auth";
import { quoteColombianShipping } from "@/lib/commerce/carriers";
import { commerceDb } from "@/lib/commerce/db";
import {
  createCheckoutOrder,
  lookupPublicOrderTracking,
  syncPendingMercadoPagoOrdersFromApi,
  verifyAndSyncTransactionFromMercadoPagoApi,
} from "@/lib/commerce/engine";
import { createPaymentGatewaySession } from "@/lib/commerce/payments";
import { site } from "@/lib/utils/site";

function getClientIp(req: NextRequest): string {
  return extractTrustedClientIp(req.headers);
}

function resolveBaseUrlFromRequest(req: NextRequest): string {
  const origin = req.headers.get("origin")?.trim();
  if (origin) return origin.replace(/\/$/, "");
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ??
    req.headers.get("host") ??
    "localhost:3000";
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ??
    (host.includes("localhost") || /^\d+\.\d+\.\d+\.\d+/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Official Mercado Pago Checkout Pro Mobile Integration Endpoint
 * Compatible with:
 * - Mobile Web Browsers (iOS Safari, Android Chrome, WhatsApp/Instagram In-App Browsers)
 * - Flutter Custom Tabs (`flutter_custom_tabs`), Android Custom Tabs, iOS `SFSafariViewController`
 *   (Ref: https://www.mercadopago.com.co/developers/es/docs/checkout-pro-orders/mobile-integration/flutter)
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rateCheck = checkEndpointRateLimit(`mp-checkout-post:${ip}`, 20, 60_000);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Demasiadas solicitudes de checkout. Intenta nuevamente en ${rateCheck.retryAfterSeconds} segundos.`,
      },
      { status: 429 },
    );
  }

  try {
    const body = (await req.json()) as {
      orderId?: string;
      trackingToken?: string;
      mobileDeepLinkBaseUrl?: string;
      customer?: {
        firstName: string;
        lastName: string;
        email: string;
        phone: string;
        documentType?: "CC" | "NIT" | "CE" | "Pasaporte";
        documentNumber: string;
        companyName?: string;
        addressLine1: string;
        neighborhood?: string;
        city: string;
        department: string;
        notes?: string;
      };
      items?: Array<{ variantId: string; quantity: number }>;
      discountCode?: string;
      carrierCode?: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO";
      shippingCostCop?: number;
    };

    if (!isSafeDeepLinkOrHttpsUrl(body.mobileDeepLinkBaseUrl)) {
      return NextResponse.json(
        {
          ok: false,
          error: "El parámetro mobileDeepLinkBaseUrl contiene un esquema URI no permitido.",
        },
        { status: 400 },
      );
    }

    const siteBaseUrl = resolveBaseUrlFromRequest(req) || site.url;

    let order = body.orderId
      ? commerceDb.read((db) => db.orders.find((o) => o.id === body.orderId))
      : undefined;

    if (order) {
      // Prevent IDOR: require valid cryptographic trackingToken when referencing an existing orderId
      const providedToken = (body.trackingToken ?? "").trim();
      const tokenValid = verifyOrderTrackingTokenMatch({
        orderNumber: order.orderNumber,
        customerEmail: order.customerEmail,
        storedTrackingToken: order.trackingToken,
        providedToken,
      });
      if (!tokenValid) {
        return NextResponse.json(
          {
            ok: false,
            error: "No autorizado: Se requiere un trackingToken válido para acceder al pedido existente.",
          },
          { status: 403 },
        );
      }
    } else {
      if (!body.customer || !body.items || body.items.length === 0) {
        return NextResponse.json(
          {
            ok: false,
            error: "Se requiere orderId (con trackingToken) o los datos de customer e items para iniciar Mercado Pago Mobile.",
          },
          { status: 400 },
        );
      }

      const selectedCarrier = body.carrierCode ?? "COORDINADORA";
      const { subtotalCop, totalWeightGrams } = commerceDb.read((db) => {
        let sub = 0;
        let weight = 0;
        for (const item of body.items ?? []) {
          const prod = db.products.find((p) => p.variants.some((v) => v.id === item.variantId));
          const variant = prod?.variants.find((v) => v.id === item.variantId);
          if (variant && item.quantity > 0) {
            sub += (variant.promotionalPrice ?? variant.sellingPrice) * item.quantity;
            weight += variant.weightGrams * item.quantity;
          }
        }
        return { subtotalCop: sub, totalWeightGrams: Math.max(450, weight) };
      });
      const carrierQuotes = quoteColombianShipping({
        originCity: "Bogotá D.C.",
        destinationCity: body.customer.city || "Bogotá D.C.",
        destinationDepartment: body.customer.department || "Cundinamarca",
        weightGrams: totalWeightGrams,
        declaredValueCop: subtotalCop,
      });
      const matchedQuote =
        carrierQuotes.find((q) => q.carrierCode === selectedCarrier) ?? carrierQuotes[0];
      const authoritativeShippingCop = matchedQuote ? matchedQuote.shippingCostCop : 14900;

      order = await createCheckoutOrder({
        customer: {
          firstName: body.customer.firstName,
          lastName: body.customer.lastName,
          email: body.customer.email,
          phone: body.customer.phone,
          documentType: body.customer.documentType ?? "CC",
          documentNumber: body.customer.documentNumber,
          companyName: body.customer.companyName,
          addressLine1: body.customer.addressLine1,
          neighborhood: body.customer.neighborhood,
          city: body.customer.city,
          department: body.customer.department,
          notes: body.customer.notes,
        },
        items: body.items,
        discountCode: body.discountCode,
        carrierCode: selectedCarrier,
        shippingCostCop: authoritativeShippingCop,
        paymentProvider: "MERCADO_PAGO",
        paymentMethodLabel: "Mercado Pago · Mobile Checkout Pro",
        autoConfirmPayment: false,
      });
    }

    const session = await createPaymentGatewaySession(order, siteBaseUrl, {
      mobileDeepLinkBaseUrl: body.mobileDeepLinkBaseUrl,
    });

    return NextResponse.json({
      ok: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      trackingToken: order.trackingToken,
      totalCop: order.total,
      currencyCode: "COP",
      provider: "MERCADO_PAGO",
      preferenceId: session.preferenceId ?? null,
      initPoint: session.redirectUrl,
      sandboxInitPoint: session.sandboxInitPoint ?? session.redirectUrl,
      deepLinkReturnUrl:
        session.mobileDeepLinkReturnUrl ??
        `${siteBaseUrl}/rastrear?orden=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`,
      webTrackingUrl: `${siteBaseUrl}/rastrear?orden=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Error creando sesión móvil de Mercado Pago Checkout Pro.",
      },
      { status: 400 },
    );
  }
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rateCheck = checkEndpointRateLimit(`mp-checkout-get:${ip}`, 30, 60_000);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Demasiadas consultas de seguimiento. Intenta nuevamente en ${rateCheck.retryAfterSeconds} segundos.`,
      },
      { status: 429 },
    );
  }

  const orderNumber =
    req.nextUrl.searchParams.get("orderNumber") ??
    req.nextUrl.searchParams.get("orden") ??
    "";
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const paymentId =
    req.nextUrl.searchParams.get("payment_id") ??
    req.nextUrl.searchParams.get("collection_id") ??
    "";

  await syncPendingMercadoPagoOrdersFromApi().catch(() => undefined);
  if (paymentId.trim()) {
    await verifyAndSyncTransactionFromMercadoPagoApi({
      mpPaymentId: paymentId.trim(),
      orderNumber: orderNumber.trim() || undefined,
    }).catch(() => undefined);
  }

  const lookup = lookupPublicOrderTracking({
    orderNumberOrGuide: orderNumber,
    token,
  });

  if (!lookup.ok) {
    return NextResponse.json({ ok: false, error: lookup.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    tracking: lookup.tracking,
  });
}
