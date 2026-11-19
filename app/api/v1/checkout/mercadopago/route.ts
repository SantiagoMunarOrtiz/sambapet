import { NextResponse, type NextRequest } from "next/server";
import { commerceDb } from "@/lib/commerce/db";
import {
  createCheckoutOrder,
  lookupPublicOrderTracking,
  syncPendingMercadoPagoOrdersFromApi,
  verifyAndSyncTransactionFromMercadoPagoApi,
} from "@/lib/commerce/engine";
import { createPaymentGatewaySession } from "@/lib/commerce/payments";
import { site } from "@/lib/utils/site";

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
 *
 * POST /api/v1/checkout/mercadopago
 *   Creates (or uses an existing) Order + Mercado Pago Checkout Pro Preference with optional
 *   `mobileDeepLinkBaseUrl` (e.g. "quavite://checkout/return") and `auto_return: "approved"`,
 *   returning `preferenceId`, `initPoint`, `sandboxInitPoint`, and `deepLinkReturnUrl`.
 *
 * GET /api/v1/checkout/mercadopago?orderNumber=ORD-2026-000001&token=...&payment_id=...
 *   Verifies the Mercado Pago payment via `GET https://api.mercadopago.com/v1/payments/{id}`
 *   and returns the authoritative order & payment status to the mobile client.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      orderId?: string;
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

    const siteBaseUrl = resolveBaseUrlFromRequest(req) || site.url;

    let order = body.orderId
      ? commerceDb.read((db) => db.orders.find((o) => o.id === body.orderId))
      : undefined;

    if (!order) {
      if (!body.customer || !body.items || body.items.length === 0) {
        return NextResponse.json(
          {
            ok: false,
            error: "Se requiere orderId o los datos de customer e items para iniciar Mercado Pago Mobile.",
          },
          { status: 400 },
        );
      }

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
        carrierCode: body.carrierCode ?? "COORDINADORA",
        shippingCostCop: body.shippingCostCop ?? 12500,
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
