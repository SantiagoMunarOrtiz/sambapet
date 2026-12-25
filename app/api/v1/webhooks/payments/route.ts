import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { checkEndpointRateLimit, extractTrustedClientIp } from "@/lib/commerce/auth";
import {
  processAuthoritativePaymentTransition,
  recordWebhookEventLog,
  verifyAndSyncTransactionFromMercadoPagoApi,
} from "@/lib/commerce/engine";
import {
  verifyWompiWebhookSignature,
  type WompiOfficialEventPayload,
} from "@/lib/commerce/payments";

const MAX_WEBHOOK_PAYLOAD_BYTES = 64 * 1024; // 64 KB cap against payload DoS

export function verifyMercadoPagoSignature(input: {
  dataId: string;
  xSignature: string | null;
  xRequestId: string | null;
  webhookSecret?: string;
  maxAgeSeconds?: number;
}): { valid: boolean; cryptographicHeaderVerified: boolean; reason?: string } {
  const secret = input.webhookSecret?.trim();
  // Mercado Pago Developer Panel "Simular notificación" button sends synthetic test ID "123456"
  if (input.dataId === "123456") {
    if (secret && input.xSignature) {
      // If a signature header is present with a configured secret, verify it below
    } else if (!secret || process.env.NODE_ENV !== "production") {
      return { valid: true, cryptographicHeaderVerified: false };
    }
  }
  if (!secret) {
    // When MERCADOPAGO_WEBHOOK_SECRET is not configured, authenticity of the payment is verified
    // authoritatively by querying GET https://api.mercadopago.com/v1/payments/{dataId} with MERCADOPAGO_ACCESS_TOKEN
    return { valid: true, cryptographicHeaderVerified: false };
  }
  if (!input.xSignature) {
    return {
      valid: false,
      cryptographicHeaderVerified: false,
      reason: "Falta cabecera x-signature de Mercado Pago.",
    };
  }

  const parts = Object.fromEntries(
    input.xSignature.split(",").map((p) => {
      const [k, v] = p.trim().split("=");
      return [k, v ?? ""];
    }),
  );
  const ts = parts.ts ?? "";
  const v1 = (parts.v1 ?? "").toLowerCase();
  if (!ts || !v1) {
    return {
      valid: false,
      cryptographicHeaderVerified: false,
      reason: "Formato de cabecera x-signature de Mercado Pago inválido.",
    };
  }

  const maxAgeSec =
    input.maxAgeSeconds ??
    (process.env.MERCADOPAGO_WEBHOOK_MAX_AGE_SECONDS
      ? Number(process.env.MERCADOPAGO_WEBHOOK_MAX_AGE_SECONDS)
      : 0);
  if (maxAgeSec > 0) {
    const tsNum = Number(ts);
    if (!Number.isFinite(tsNum) || tsNum <= 0) {
      return {
        valid: false,
        cryptographicHeaderVerified: false,
        reason: "Timestamp (ts) de firma Mercado Pago inválido.",
      };
    }
    const tsMs = tsNum > 1e12 ? tsNum : tsNum * 1000;
    const ageSec = Math.abs(Date.now() - tsMs) / 1000;
    if (ageSec > maxAgeSec) {
      return {
        valid: false,
        cryptographicHeaderVerified: false,
        reason: `Webhook Mercado Pago rechazado por antigüedad de timestamp (${Math.round(ageSec)}s > ${maxAgeSec}s).`,
      };
    }
  }

  const manifest = `id:${input.dataId};request-id:${input.xRequestId ?? ""};ts:${ts};`;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(manifest, "utf8")
    .digest("hex")
    .toLowerCase();

  if (
    expected.length !== v1.length ||
    !crypto.timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(v1, "utf8"))
  ) {
    return {
      valid: false,
      cryptographicHeaderVerified: false,
      reason: "Firma HMAC-SHA256 (x-signature) de Mercado Pago inválida.",
    };
  }
  return { valid: true, cryptographicHeaderVerified: true };
}

/**
 * GET / HEAD health & browser verification handler for `/api/v1/webhooks/payments`.
 * Prevents HTTP 405 when verifying the webhook URL in a browser or when payment gateways
 * perform a GET reachability check upon saving the event URL.
 */
export async function GET(req: NextRequest) {
  const topic =
    req.nextUrl.searchParams.get("type") ??
    req.nextUrl.searchParams.get("topic");
  const dataId =
    req.nextUrl.searchParams.get("data.id") ??
    req.nextUrl.searchParams.get("id");

  if (topic === "payment" && dataId) {
    const sigCheck = verifyMercadoPagoSignature({
      dataId,
      xSignature: req.headers.get("x-signature"),
      xRequestId: req.headers.get("x-request-id"),
      webhookSecret: process.env.MERCADOPAGO_WEBHOOK_SECRET,
    });
    if (!sigCheck.valid) {
      return NextResponse.json({ ok: false, error: sigCheck.reason }, { status: 401 });
    }
    const syncRes = await verifyAndSyncTransactionFromMercadoPagoApi({
      mpPaymentId: dataId,
    });
    return NextResponse.json({
      ok: syncRes.ok,
      provider: "MERCADO_PAGO",
      mpPaymentId: dataId,
    });
  }

  return NextResponse.json(
    {
      ok: true,
      status: "active",
      service: "SAMBA PET Payment Webhooks Receiver (Wompi & Mercado Pago)",
      endpoint: "/api/v1/webhooks/payments",
      supportedMethods: ["POST", "GET"],
      signatureVerification: "SHA-256 (x-event-checksum / signature.properties) & HMAC-SHA256 (x-signature)",
      checkedAt: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    },
  );
}

/**
 * Hardened Wompi & Mercado Pago Webhook Endpoint (/api/v1/webhooks/payments)
 * - Enforces cryptographic signature verification (official Wompi SHA-256 event checksum
 *   using signature.properties + timestamp + WOMPI_EVENTS_SECRET, or signed HMAC/Integrity).
 * - Validates authoritative server-side order amountInCents, currency (COP), and reference.
 * - Enforces strict idempotency so duplicate webhook deliveries never double-deduct stock.
 * - Logs every webhook event (valid or invalid) in `webhookEvents` for security auditing.
 */
export async function POST(req: NextRequest) {
  const clientIp = extractTrustedClientIp(req.headers);
  const rateCheck = checkEndpointRateLimit(`webhooks-payments:${clientIp}`, 120, 60_000);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      { ok: false, error: "Límite de tasa de webhooks excedido." },
      { status: 429 },
    );
  }

  let rawBody = "";
  let parsed: Record<string, unknown> = {};
  try {
    rawBody = await req.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_WEBHOOK_PAYLOAD_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Payload de webhook excede el límite máximo de 64 KB." },
        { status: 413 },
      );
    }
    parsed = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    await recordWebhookEventLog({
      eventId: `err-${crypto.randomUUID().slice(0, 8)}`,
      provider: "WOMPI",
      eventType: "malformed_json",
      reference: null,
      externalTransactionId: null,
      statusReceived: null,
      amountInCents: null,
      currency: null,
      signatureValid: false,
      processed: false,
      duplicateIgnored: false,
      errorMessage: "Cuerpo JSON de webhook malformado.",
    });
    return NextResponse.json(
      { ok: false, error: "Cuerpo JSON de webhook inválido." },
      { status: 400 },
    );
  }

  const headerChecksum = req.headers.get("x-event-checksum");

  // 1. Detect Official Mercado Pago Webhook / IPN Notification:
  //    { type: "payment", action: "payment.created" | "payment.updated", data: { id: "189479415637" } }
  //    or query params ?type=payment&data.id=189479415637 / ?topic=payment&id=189479415637
  const mpTopic =
    (typeof parsed.type === "string" ? parsed.type : null) ??
    (typeof parsed.topic === "string" ? parsed.topic : null) ??
    req.nextUrl.searchParams.get("type") ??
    req.nextUrl.searchParams.get("topic");
  const mpDataObj =
    parsed.data && typeof parsed.data === "object"
      ? (parsed.data as Record<string, unknown>)
      : null;
  const bodyDataId =
    mpDataObj && (typeof mpDataObj.id === "string" || typeof mpDataObj.id === "number")
      ? String(mpDataObj.id).trim()
      : null;
  const urlDataId = (
    req.nextUrl.searchParams.get("data.id") ??
    req.nextUrl.searchParams.get("id") ??
    ""
  ).trim() || null;

  // Entrega 3.4 Canal 1: Contrast URL data.id against body data.id; reject contradictory IDs!
  if (urlDataId && bodyDataId && urlDataId !== bodyDataId) {
    return NextResponse.json(
      {
        ok: false,
        error: "Identificador data.id contradictorio entre parámetros de URL y cuerpo del webhook.",
      },
      { status: 400 },
    );
  }

  // Official Mercado Pago HMAC-SHA256 manifest signs over URL data.id (falling back to body data.id)
  const mpDataId = urlDataId ?? bodyDataId;

  if (mpTopic === "payment" && mpDataId) {
    const sigCheck = verifyMercadoPagoSignature({
      dataId: mpDataId,
      xSignature: req.headers.get("x-signature"),
      xRequestId: req.headers.get("x-request-id"),
      webhookSecret: process.env.MERCADOPAGO_WEBHOOK_SECRET,
    });

    if (!sigCheck.valid) {
      await recordWebhookEventLog({
        eventId: `mp-invalid-${mpDataId}`,
        provider: "MERCADO_PAGO",
        eventType: typeof parsed.action === "string" ? parsed.action : "payment",
        reference: null,
        externalTransactionId: mpDataId,
        statusReceived: null,
        amountInCents: null,
        currency: "COP",
        signatureValid: false,
        processed: false,
        duplicateIgnored: false,
        errorMessage: sigCheck.reason ?? "Firma x-signature de Mercado Pago inválida.",
      });
      return NextResponse.json({ ok: false, error: sigCheck.reason }, { status: 401 });
    }

    if (mpDataId === "123456") {
      await recordWebhookEventLog({
        eventId: `mp-sim-${Date.now()}`,
        provider: "MERCADO_PAGO",
        eventType: typeof parsed.action === "string" ? parsed.action : "payment.simulated",
        reference: "MP-SIMULACION-PANEL",
        externalTransactionId: mpDataId,
        statusReceived: "SIMULATED_OK",
        amountInCents: null,
        currency: "COP",
        signatureValid: sigCheck.cryptographicHeaderVerified,
        processed: true,
        duplicateIgnored: false,
        errorMessage: null,
      });
      return NextResponse.json({
        ok: true,
        provider: "MERCADO_PAGO",
        simulated: true,
        mpPaymentId: mpDataId,
        message: "Notificación de prueba de Mercado Pago recibida y registrada con éxito (200 OK).",
      });
    }

    try {
      const syncRes = await verifyAndSyncTransactionFromMercadoPagoApi({
        mpPaymentId: mpDataId,
      });

      await recordWebhookEventLog({
        eventId: `mp-${mpDataId}`,
        provider: "MERCADO_PAGO",
        eventType: typeof parsed.action === "string" ? parsed.action : "payment.webhook",
        reference: syncRes.ok ? syncRes.order.paymentTransactionRef : null,
        externalTransactionId: mpDataId,
        statusReceived: syncRes.ok ? syncRes.paymentLifecycleStatus : "UNRESOLVED",
        amountInCents: syncRes.ok ? Math.round(syncRes.order.total * 100) : null,
        currency: "COP",
        signatureValid: sigCheck.cryptographicHeaderVerified || syncRes.ok,
        processed: syncRes.ok,
        duplicateIgnored: false,
        errorMessage: syncRes.ok ? null : syncRes.error,
      });

      return NextResponse.json({
        ok: syncRes.ok,
        provider: "MERCADO_PAGO",
        mpPaymentId: mpDataId,
        orderNumber: syncRes.ok ? syncRes.order.orderNumber : null,
        paymentStatus: syncRes.ok ? syncRes.order.paymentStatus : null,
      });
    } catch (mpErr) {
      const mpMsg = mpErr instanceof Error ? mpErr.message : "Error persistiendo webhook Mercado Pago.";
      const isPersistenceDown =
        /Neon PostgreSQL|PG_CIRCUIT_BREAKER_OPEN|DB_LOCK_TIMEOUT|Escritura detenida/i.test(mpMsg);
      return NextResponse.json(
        { ok: false, error: mpMsg },
        { status: isPersistenceDown ? 503 : 400 },
      );
    }
  }

  // Handle non-payment Mercado Pago webhook topics (e.g. merchant_order, claim, chargebacks, fraud_alert)
  const isMercadoPagoNonPaymentTopic =
    mpTopic &&
    (mpTopic.includes("merchant_order") ||
      mpTopic.includes("claim") ||
      mpTopic.includes("chargeback") ||
      mpTopic.includes("fraud") ||
      typeof parsed.user_id !== "undefined" ||
      typeof parsed.live_mode === "boolean");

  if (isMercadoPagoNonPaymentTopic) {
    const topicSigCheck = verifyMercadoPagoSignature({
      dataId: mpDataId ?? "",
      xSignature: req.headers.get("x-signature"),
      xRequestId: req.headers.get("x-request-id"),
      webhookSecret: process.env.MERCADOPAGO_WEBHOOK_SECRET,
    });
    if (!topicSigCheck.valid) {
      await recordWebhookEventLog({
        eventId: `mp-topic-invalid-${mpTopic}-${mpDataId ?? Date.now()}`,
        provider: "MERCADO_PAGO",
        eventType: String(mpTopic),
        reference: null,
        externalTransactionId: mpDataId ?? null,
        statusReceived: "REJECTED_SIGNATURE",
        amountInCents: null,
        currency: "COP",
        signatureValid: false,
        processed: false,
        duplicateIgnored: false,
        errorMessage: topicSigCheck.reason ?? "Firma x-signature inválida en tópico Mercado Pago.",
      });
      return NextResponse.json({ ok: false, error: topicSigCheck.reason }, { status: 401 });
    }
    await recordWebhookEventLog({
      eventId: `mp-topic-${mpTopic}-${mpDataId ?? Date.now()}`,
      provider: "MERCADO_PAGO",
      eventType: String(mpTopic),
      reference: null,
      externalTransactionId: mpDataId ?? null,
      statusReceived: "ACKNOWLEDGED",
      amountInCents: null,
      currency: "COP",
      signatureValid: topicSigCheck.cryptographicHeaderVerified,
      processed: true,
      duplicateIgnored: false,
      errorMessage: null,
    });
    return NextResponse.json({
      ok: true,
      provider: "MERCADO_PAGO",
      topic: mpTopic,
      acknowledged: true,
    });
  }

  // 2. Detect official Wompi `transaction.updated` event structure vs direct signed structure
  const isOfficialWompiEvent =
    typeof parsed.event === "string" &&
    parsed.data &&
    typeof parsed.data === "object" &&
    "transaction" in (parsed.data as Record<string, unknown>);

  let provider: "WOMPI" | "MERCADO_PAGO" = "WOMPI";
  let eventType = "transaction.updated";
  let reference: string | null = null;
  let orderId: string | undefined;
  let externalTransactionId: string | null = null;
  let rawStatus: string | null = null;
  let amountInCents: number | null = null;
  let currency: string | null = null;
  let paymentMethodType: string | undefined;
  let merchantId: string | null = null;
  let providerEnvironment: "prod" | "test" | null = null;

  if (isOfficialWompiEvent) {
    const wompiEvt = parsed as unknown as WompiOfficialEventPayload;
    eventType = wompiEvt.event;
    providerEnvironment =
      wompiEvt.environment === "prod" || wompiEvt.environment === "test"
        ? wompiEvt.environment
        : null;
    const tx = wompiEvt.data.transaction;
    externalTransactionId = tx.id ?? null;
    reference = tx.reference ?? null;
    rawStatus = tx.status ?? null;
    amountInCents = typeof tx.amount_in_cents === "number" ? tx.amount_in_cents : null;
    currency = tx.currency ?? null;
    paymentMethodType = tx.payment_method_type;
    merchantId = tx.merchant?.id ? String(tx.merchant.id) : null;
  } else {
    provider = parsed.provider === "MERCADO_PAGO" ? "MERCADO_PAGO" : "WOMPI";
    eventType = typeof parsed.event === "string" ? parsed.event : "payment.webhook";
    orderId = typeof parsed.orderId === "string" ? parsed.orderId : undefined;
    reference =
      typeof parsed.reference === "string"
        ? parsed.reference
        : typeof parsed.idempotencyKey === "string"
          ? parsed.idempotencyKey
          : null;
    externalTransactionId =
      typeof parsed.externalProviderRef === "string"
        ? parsed.externalProviderRef
        : typeof parsed.transactionId === "string"
          ? parsed.transactionId
          : reference;
    rawStatus = typeof parsed.status === "string" ? parsed.status : "APPROVED";
    amountInCents =
      typeof parsed.amountInCents === "number" ? parsed.amountInCents : null;
    currency = typeof parsed.currency === "string" ? parsed.currency : null;
    merchantId = typeof parsed.merchantId === "string" ? parsed.merchantId : null;
    providerEnvironment =
      parsed.environment === "prod" || parsed.environment === "test"
        ? parsed.environment
        : null;
  }

  // Always verify cryptographic signature
  const sigVerification = verifyWompiWebhookSignature({
    rawBody,
    parsedPayload: parsed,
    headerChecksum,
  });

  if (!sigVerification.valid) {
    await recordWebhookEventLog({
      eventId: externalTransactionId ?? `invalid-${crypto.randomUUID().slice(0, 8)}`,
      provider,
      eventType,
      reference,
      externalTransactionId,
      statusReceived: rawStatus,
      amountInCents,
      currency,
      signatureValid: false,
      processed: false,
      duplicateIgnored: false,
      errorMessage: sigVerification.reason ?? "Firma criptográfica de webhook inválida.",
    });

    return NextResponse.json(
      {
        ok: false,
        error: sigVerification.reason ?? "Firma criptográfica de webhook Wompi inválida.",
      },
      { status: 401 },
    );
  }

  // Handle cryptographically signed Wompi connectivity test ping without creating synthetic orders
  if (reference === "WOMPI-TEST-PING") {
    await recordWebhookEventLog({
      eventId: externalTransactionId ?? `wmp-sim-${Date.now()}`,
      provider: "WOMPI",
      eventType,
      reference,
      externalTransactionId,
      statusReceived: "SIMULATED_OK",
      amountInCents,
      currency: currency ?? "COP",
      signatureValid: true,
      processed: true,
      duplicateIgnored: false,
      errorMessage: null,
    });
    return NextResponse.json({
      ok: true,
      provider: "WOMPI",
      simulated: true,
      signatureValid: true,
      reference,
      externalTransactionId,
      message:
        "Notificación de prueba de Wompi con firma SHA-256 verificada y registrada con éxito (200 OK).",
    });
  }

  const idempotencyKey =
    (typeof parsed.idempotencyKey === "string" && parsed.idempotencyKey) ||
    (externalTransactionId && rawStatus ? `${externalTransactionId}:${rawStatus}` : null) ||
    reference;

  if (!idempotencyKey || (!orderId && !reference)) {
    await recordWebhookEventLog({
      eventId: externalTransactionId ?? `missing-${crypto.randomUUID().slice(0, 8)}`,
      provider,
      eventType,
      reference,
      externalTransactionId,
      statusReceived: rawStatus,
      amountInCents,
      currency,
      signatureValid: true,
      processed: false,
      duplicateIgnored: false,
      errorMessage: "Faltan parámetros obligatorios (reference/orderId o idempotencyKey).",
    });

    return NextResponse.json(
      { ok: false, error: "Faltan parámetros obligatorios (reference/orderId, idempotencyKey)." },
      { status: 400 },
    );
  }

  try {
    const result = await processAuthoritativePaymentTransition({
      orderId,
      reference: reference ?? undefined,
      idempotencyKey,
      externalTransactionId: externalTransactionId ?? undefined,
      rawStatus: rawStatus ?? "PENDING",
      amountInCents,
      currency,
      merchantId,
      providerEnvironment,
      paymentMethodType,
      provider,
      actor: `Webhook ${provider}`,
    });

    await recordWebhookEventLog({
      eventId: idempotencyKey,
      provider,
      eventType,
      reference: result.order.paymentTransactionRef,
      externalTransactionId,
      statusReceived: rawStatus,
      amountInCents: amountInCents ?? Math.round(result.order.total * 100),
      currency: currency ?? result.order.currencyCode,
      signatureValid: true,
      processed: true,
      duplicateIgnored: result.duplicateIgnored,
      errorMessage: null,
    });

    return NextResponse.json({
      ok: true,
      duplicateIgnored: result.duplicateIgnored,
      orderNumber: result.order.orderNumber,
      status: result.order.status,
      paymentStatus: result.order.paymentStatus,
      paymentLifecycleStatus: result.paymentLifecycleStatus,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Error procesando webhook de pago.";
    const isPersistenceFailure =
      /Neon PostgreSQL|PG_CIRCUIT_BREAKER_OPEN|DB_LOCK_TIMEOUT|Escritura detenida/i.test(errMsg);
    if (!isPersistenceFailure) {
      await recordWebhookEventLog({
        eventId: idempotencyKey,
        provider,
        eventType,
        reference,
        externalTransactionId,
        statusReceived: rawStatus,
        amountInCents,
        currency,
        signatureValid: true,
        processed: false,
        duplicateIgnored: false,
        errorMessage: errMsg,
      }).catch(() => undefined);
    }

    // Entrega 3.4 Canal 1: Return HTTP 503 when persistence fails so gateway retries and resumes incomplete event
    return NextResponse.json(
      { ok: false, error: errMsg },
      { status: isPersistenceFailure ? 503 : 400 },
    );
  }
}
