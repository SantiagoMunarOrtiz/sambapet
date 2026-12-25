import crypto from "node:crypto";
import type { Order, PaymentLifecycleStatus, WompiEnvironmentMode } from "./types";

export interface PaymentSessionResult {
  provider: "WOMPI" | "MERCADO_PAGO" | "EPAYCO" | "MANUAL_TRANSFER";
  mode: "LIVE_EXTERNAL_GATEWAY" | "INTERACTIVE_GATEWAY";
  environment: WompiEnvironmentMode;
  redirectUrl: string;
  reference: string;
  integritySignature: string;
  amountInCents: number;
  currency: "COP";
  publicKey?: string;
  preferenceId?: string;
  sandboxInitPoint?: string;
  mobileDeepLinkReturnUrl?: string;
}

export interface WompiWebhookTransactionData {
  id: string;
  amount_in_cents: number;
  reference: string;
  customer_email?: string;
  currency: string;
  payment_method_type?: string;
  status: "APPROVED" | "DECLINED" | "VOIDED" | "ERROR" | "PENDING" | "EXPIRED";
  status_message?: string | null;
  finalized_at?: string | null;
  merchant?: {
    id?: number | string;
    name?: string;
    legal_name?: string;
    legal_id?: string;
    legal_id_type?: string;
  };
}

export interface WompiOfficialEventPayload {
  event: string;
  data: {
    transaction: WompiWebhookTransactionData;
  };
  environment?: "test" | "prod";
  signature: {
    properties: string[];
    checksum: string;
  };
  timestamp: number;
  sent_at?: string;
}

export interface WompiConfigurationAudit {
  environment: WompiEnvironmentMode;
  apiBaseUrl: "https://production.wompi.co/v1" | "https://sandbox.wompi.co/v1";
  checkoutUrl: "https://checkout.wompi.co/p/";
  widgetScriptUrl: "https://checkout.wompi.co/widget.js";
  hasPublicKey: boolean;
  hasPrivateKey: boolean;
  hasIntegritySecret: boolean;
  hasEventsSecret: boolean;
  publicKeyPrefix: string | null;
  isolationValid: boolean;
  isolationError: string | null;
  livePaymentsAuthorized: boolean;
  readyForLiveProduction: boolean;
  readyForOfficialSandbox: boolean;
}

export interface WompiMerchantAccountInfo {
  ok: boolean;
  environment: WompiEnvironmentMode;
  merchantId: string | null;
  name: string | null;
  legalName: string | null;
  legalId: string | null;
  email: string | null;
  acceptedCurrencies: string[];
  acceptedPaymentMethods: string[];
  acceptanceToken: string | null;
  acceptancePermalink: string | null;
  error: string | null;
}

const DEFAULT_TEST_INTEGRITY_SECRET = "test_integrity_samba_pet_colombia_2026";
const DEFAULT_TEST_EVENTS_SECRET = "test_events_samba_pet_colombia_2026";

export function getWompiIntegritySecret(): string {
  const secret = process.env.WOMPI_INTEGRITY_SECRET?.trim();
  if (secret) return secret;
  return DEFAULT_TEST_INTEGRITY_SECRET;
}

export function getWompiEventsSecret(): string {
  const secret = process.env.WOMPI_EVENTS_SECRET?.trim();
  if (secret) return secret;
  return DEFAULT_TEST_EVENTS_SECRET;
}

/**
 * Audits the current Wompi environment configuration and enforces strict
 * Sandbox vs. Production credential isolation.
 */
export function inspectWompiConfiguration(options?: {
  envOverride?: string;
  publicKeyOverride?: string;
  privateKeyOverride?: string;
  integritySecretOverride?: string;
  eventsSecretOverride?: string;
  runtimeLiveAuthorized?: boolean;
}): WompiConfigurationAudit {
  const isVercelPreview =
    process.env.VERCEL_ENV === "preview" &&
    !options?.envOverride &&
    !options?.publicKeyOverride;

  const rawEnv = (
    options?.envOverride ??
    (isVercelPreview ? "sandbox" : process.env.WOMPI_ENVIRONMENT) ??
    ""
  )
    .trim()
    .toLowerCase();

  const rawPubKey = (
    options?.publicKeyOverride ??
    process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY ??
    process.env.WOMPI_PUBLIC_KEY ??
    ""
  ).trim();
  const rawPrvKey = (options?.privateKeyOverride ?? process.env.WOMPI_PRIVATE_KEY ?? "").trim();
  const rawIntSecret = (
    options?.integritySecretOverride ??
    process.env.WOMPI_INTEGRITY_SECRET ??
    ""
  ).trim();
  const rawEvtSecret = (
    options?.eventsSecretOverride ??
    process.env.WOMPI_EVENTS_SECRET ??
    ""
  ).trim();

  // CRIT-05: In Vercel Preview deployments, never inherit live production keys (pub_prod_ / prv_prod_ / prod_)
  const pubKey = isVercelPreview && rawPubKey.startsWith("pub_prod_") ? "" : rawPubKey;
  const prvKey = isVercelPreview && rawPrvKey.startsWith("prv_prod_") ? "" : rawPrvKey;
  const intSecret = isVercelPreview && rawIntSecret.startsWith("prod_") ? "" : rawIntSecret;
  const evtSecret = isVercelPreview && rawEvtSecret.startsWith("prod_") ? "" : rawEvtSecret;

  const environment: WompiEnvironmentMode =
    rawEnv === "production" || rawEnv === "prod" || (!rawEnv && pubKey.startsWith("pub_prod_"))
      ? "PRODUCTION"
      : "SANDBOX";

  const apiBaseUrl =
    environment === "PRODUCTION"
      ? "https://production.wompi.co/v1"
      : "https://sandbox.wompi.co/v1";

  let isolationValid = true;
  let isolationError: string | null = null;

  if (environment === "PRODUCTION") {
    if (
      pubKey.startsWith("pub_test_") ||
      prvKey.startsWith("prv_test_") ||
      intSecret.startsWith("test_") ||
      evtSecret.startsWith("test_")
    ) {
      isolationValid = false;
      isolationError =
        "Violación de aislamiento Wompi: No se permiten llaves de Sandbox (pub_test_ / prv_test_ / test_) cuando WOMPI_ENVIRONMENT=production.";
    } else if (
      (pubKey && !pubKey.startsWith("pub_prod_")) ||
      (prvKey && !prvKey.startsWith("prv_prod_")) ||
      (intSecret && !intSecret.startsWith("prod_integrity_")) ||
      (evtSecret && !evtSecret.startsWith("prod_events_"))
    ) {
      isolationValid = false;
      isolationError =
        "Formato de credenciales Wompi Producción inválido: deben iniciar con pub_prod_, prv_prod_, prod_integrity_ y prod_events_.";
    }
  } else {
    // SANDBOX mode: strictly forbid production keys to prevent accidental real-money charges
    if (
      pubKey.startsWith("pub_prod_") ||
      prvKey.startsWith("prv_prod_") ||
      intSecret.startsWith("prod_") ||
      evtSecret.startsWith("prod_")
    ) {
      isolationValid = false;
      isolationError =
        "Violación de aislamiento Wompi: Se detectaron llaves de PRODUCCIÓN (pub_prod_ / prv_prod_ / prod_) mientras el entorno está en SANDBOX. Cambia WOMPI_ENVIRONMENT=production o usa llaves de prueba.";
    }
  }

  const hasPublicKey = Boolean(pubKey);
  const hasPrivateKey = Boolean(prvKey);
  const hasIntegritySecret = Boolean(intSecret);
  const hasEventsSecret = Boolean(evtSecret);

  const livePaymentsAuthorized =
    !isVercelPreview &&
    (Boolean(options?.runtimeLiveAuthorized) ||
      process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED === "true");

  const readyForLiveProduction =
    environment === "PRODUCTION" &&
    isolationValid &&
    hasPublicKey &&
    hasIntegritySecret &&
    hasEventsSecret &&
    livePaymentsAuthorized;

  const readyForOfficialSandbox =
    environment === "SANDBOX" &&
    isolationValid &&
    hasPublicKey &&
    hasIntegritySecret;

  return {
    environment,
    apiBaseUrl,
    checkoutUrl: "https://checkout.wompi.co/p/",
    widgetScriptUrl: "https://checkout.wompi.co/widget.js",
    hasPublicKey,
    hasPrivateKey,
    hasIntegritySecret,
    hasEventsSecret,
    publicKeyPrefix: pubKey ? `${pubKey.slice(0, 13)}...` : null,
    isolationValid,
    isolationError,
    livePaymentsAuthorized,
    readyForLiveProduction,
    readyForOfficialSandbox,
  };
}

/**
 * Queries the official Wompi REST API (`GET /v1/merchants/{publicKey}`) to verify
 * the merchant's account, accepted payment methods in Colombia, and presigned acceptance token.
 */
export async function fetchWompiMerchantAccount(options?: {
  publicKey?: string;
  environment?: WompiEnvironmentMode;
}): Promise<WompiMerchantAccountInfo> {
  const cfg = inspectWompiConfiguration({
    publicKeyOverride: options?.publicKey,
    envOverride: options?.environment,
  });

  const pubKey = (
    options?.publicKey ??
    process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY ??
    process.env.WOMPI_PUBLIC_KEY ??
    ""
  ).trim();

  if (!pubKey) {
    return {
      ok: false,
      environment: cfg.environment,
      merchantId: null,
      name: null,
      legalName: null,
      legalId: null,
      email: null,
      acceptedCurrencies: ["COP"],
      acceptedPaymentMethods: [],
      acceptanceToken: null,
      acceptancePermalink: null,
      error: "Falta configurar WOMPI_PUBLIC_KEY (pub_prod_... o pub_test_...).",
    };
  }

  if (!cfg.isolationValid) {
    return {
      ok: false,
      environment: cfg.environment,
      merchantId: null,
      name: null,
      legalName: null,
      legalId: null,
      email: null,
      acceptedCurrencies: ["COP"],
      acceptedPaymentMethods: [],
      acceptanceToken: null,
      acceptancePermalink: null,
      error: cfg.isolationError,
    };
  }

  try {
    const res = await fetch(`${cfg.apiBaseUrl}/merchants/${encodeURIComponent(pubKey)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        ok: false,
        environment: cfg.environment,
        merchantId: null,
        name: null,
        legalName: null,
        legalId: null,
        email: null,
        acceptedCurrencies: ["COP"],
        acceptedPaymentMethods: [],
        acceptanceToken: null,
        acceptancePermalink: null,
        error: `Wompi API HTTP ${res.status} al consultar comercio.`,
      };
    }

    const body = (await res.json()) as {
      data?: {
        id?: number | string;
        name?: string;
        legal_name?: string;
        legal_id?: string;
        legal_id_type?: string;
        email?: string;
        accepted_currencies?: string[];
        accepted_payment_methods?: string[];
        presigned_acceptance?: {
          acceptance_token?: string;
          permalink?: string;
        };
      };
    };

    const m = body.data;
    return {
      ok: true,
      environment: cfg.environment,
      merchantId: m?.id !== undefined ? String(m.id) : null,
      name: m?.name ?? null,
      legalName: m?.legal_name ?? null,
      legalId: m?.legal_id ? `${m.legal_id_type ?? "NIT"} ${m.legal_id}` : null,
      email: m?.email ?? null,
      acceptedCurrencies: m?.accepted_currencies ?? ["COP"],
      acceptedPaymentMethods: m?.accepted_payment_methods ?? [],
      acceptanceToken: m?.presigned_acceptance?.acceptance_token ?? null,
      acceptancePermalink: m?.presigned_acceptance?.permalink ?? null,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      environment: cfg.environment,
      merchantId: null,
      name: null,
      legalName: null,
      legalId: null,
      email: null,
      acceptedCurrencies: ["COP"],
      acceptedPaymentMethods: [],
      acceptanceToken: null,
      acceptancePermalink: null,
      error: err instanceof Error ? err.message : "Error de red conectando con Wompi API.",
    };
  }
}

/**
 * Authoritatively verifies a transaction directly against Wompi's REST API:
 *   GET https://production.wompi.co/v1/transactions/{transactionId}
 * or
 *   GET https://sandbox.wompi.co/v1/transactions/{transactionId}
 */
export async function fetchWompiTransactionById(
  transactionId: string,
  options?: { environment?: WompiEnvironmentMode },
): Promise<{
  ok: boolean;
  environment: WompiEnvironmentMode;
  transaction: WompiWebhookTransactionData | null;
  error: string | null;
}> {
  const cfg = inspectWompiConfiguration({ envOverride: options?.environment });
  const cleanId = transactionId.trim();
  if (!cleanId) {
    return {
      ok: false,
      environment: cfg.environment,
      transaction: null,
      error: "ID de transacción Wompi vacío.",
    };
  }

  const prvKey = process.env.WOMPI_PRIVATE_KEY?.trim();
  const pubKey = (
    process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY ?? process.env.WOMPI_PUBLIC_KEY
  )?.trim();
  const authHeader = prvKey
    ? `Bearer ${prvKey}`
    : pubKey
      ? `Bearer ${pubKey}`
      : undefined;

  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (authHeader) headers.Authorization = authHeader;

    const res = await fetchWithGatewayRetry(
      `${cfg.apiBaseUrl}/transactions/${encodeURIComponent(cleanId)}`,
      {
        method: "GET",
        headers,
        cache: "no-store",
      },
    );

    if (!res.ok) {
      return {
        ok: false,
        environment: cfg.environment,
        transaction: null,
        error: `Wompi API HTTP ${res.status} al verificar transacción ${cleanId}.`,
      };
    }

    const json = (await res.json()) as { data?: WompiWebhookTransactionData };
    if (!json.data || !json.data.id) {
      return {
        ok: false,
        environment: cfg.environment,
        transaction: null,
        error: "Respuesta de Wompi API no contiene datos de transacción válidos.",
      };
    }

    return {
      ok: true,
      environment: cfg.environment,
      transaction: json.data,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      environment: cfg.environment,
      transaction: null,
      error:
        err instanceof Error
          ? err.message
          : "Error de red al consultar transacción en Wompi API.",
    };
  }
}

/**
 * Queries Wompi's official REST API by merchant payment reference:
 *   GET https://production.wompi.co/v1/transactions?reference={reference}
 * Requires `WOMPI_PRIVATE_KEY` (`prv_prod_...` or `prv_test_...`).
 */
export async function fetchWompiTransactionsByReference(
  reference: string,
  options?: { environment?: WompiEnvironmentMode },
): Promise<{
  ok: boolean;
  environment: WompiEnvironmentMode;
  transaction: WompiWebhookTransactionData | null;
  error: string | null;
}> {
  const cfg = inspectWompiConfiguration({ envOverride: options?.environment });
  const prvKey = process.env.WOMPI_PRIVATE_KEY?.trim();
  if (!prvKey) {
    return {
      ok: false,
      environment: cfg.environment,
      transaction: null,
      error: "Se requiere WOMPI_PRIVATE_KEY para consultar transacciones por referencia en Wompi API.",
    };
  }

  try {
    const res = await fetchWithGatewayRetry(
      `${cfg.apiBaseUrl}/transactions?reference=${encodeURIComponent(reference.trim())}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${prvKey}`,
        },
        cache: "no-store",
      },
    );

    if (!res.ok) {
      return {
        ok: false,
        environment: cfg.environment,
        transaction: null,
        error: `Wompi API HTTP ${res.status} al buscar referencia ${reference}.`,
      };
    }

    const json = (await res.json()) as { data?: WompiWebhookTransactionData[] };
    const latest = Array.isArray(json.data) && json.data.length > 0 ? json.data[0] : null;
    if (!latest) {
      return {
        ok: false,
        environment: cfg.environment,
        transaction: null,
        error: `No se encontraron transacciones en Wompi para la referencia ${reference}.`,
      };
    }

    return {
      ok: true,
      environment: cfg.environment,
      transaction: latest,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      environment: cfg.environment,
      transaction: null,
      error: err instanceof Error ? err.message : "Error de red con Wompi API.",
    };
  }
}

/**
 * Authoritatively verifies a Mercado Pago payment directly against Mercado Pago's REST API:
 *   GET https://api.mercadopago.com/v1/payments/{paymentId}
 */
export async function fetchMercadoPagoPaymentById(paymentId: string): Promise<{
  ok: boolean;
  status: "APPROVED" | "DECLINED" | "PENDING" | "EXPIRED";
  externalId: string | null;
  externalReference: string | null;
  amountCop: number | null;
  currency: string | null;
  paymentMethodType: string | null;
  dateCreated?: string | null;
  dateApproved?: string | null;
  metadata?: Record<string, unknown> | null;
  error: string | null;
}> {
  const mpAccessToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  const cleanId = paymentId.trim();
  if (!mpAccessToken || !cleanId) {
    return {
      ok: false,
      status: "PENDING",
      externalId: null,
      externalReference: null,
      amountCop: null,
      currency: null,
      paymentMethodType: null,
      error: "Falta MERCADOPAGO_ACCESS_TOKEN o paymentId.",
    };
  }

  try {
    const res = await fetchWithGatewayRetry(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(cleanId)}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${mpAccessToken}`,
        },
        cache: "no-store",
      },
    );

    if (!res.ok) {
      return {
        ok: false,
        status: "PENDING",
        externalId: null,
        externalReference: null,
        amountCop: null,
        currency: null,
        paymentMethodType: null,
        error: `Mercado Pago API HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      id?: number | string;
      status?: string;
      date_created?: string;
      date_approved?: string;
      external_reference?: string;
      transaction_amount?: number;
      shipping_amount?: number;
      transaction_details?: {
        total_paid_amount?: number;
      };
      currency_id?: string;
      payment_type_id?: string;
      metadata?: Record<string, unknown>;
    };

    const rawStatus = (data.status ?? "pending").toLowerCase();
    const mappedStatus =
      rawStatus === "approved"
        ? "APPROVED"
        : rawStatus === "rejected"
          ? "DECLINED"
          : rawStatus === "cancelled"
            ? "EXPIRED"
            : "PENDING";

    const totalPaidCop =
      typeof data.transaction_details?.total_paid_amount === "number" &&
      data.transaction_details.total_paid_amount > 0
        ? data.transaction_details.total_paid_amount
        : typeof data.transaction_amount === "number"
          ? data.transaction_amount + (data.shipping_amount ?? 0)
          : null;

    return {
      ok: true,
      status: mappedStatus,
      externalId: data.id !== undefined ? String(data.id) : cleanId,
      externalReference: data.external_reference ?? null,
      amountCop: totalPaidCop,
      currency: data.currency_id ?? "COP",
      paymentMethodType: data.payment_type_id ?? "MERCADO_PAGO",
      dateCreated: data.date_created ?? null,
      dateApproved: data.date_approved ?? null,
      metadata: data.metadata ?? null,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      status: "PENDING",
      externalId: null,
      externalReference: null,
      amountCop: null,
      currency: null,
      paymentMethodType: null,
      error: err instanceof Error ? err.message : "Error de red con Mercado Pago API.",
    };
  }
}

/**
 * Resilient HTTP fetch wrapper for payment gateway APIs (Wompi & Mercado Pago)
 * with progressive backoff on HTTP 429 (Too Many Requests) and transient 5xx / network errors.
 */
export async function fetchWithGatewayRetry(
  url: string,
  init: RequestInit,
  options?: { maxAttempts?: number; timeoutMs?: number },
): Promise<Response> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  const timeoutMs = Math.max(1000, options?.timeoutMs ?? 4500);
  let lastErr: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...init,
        signal: init.signal ?? controller.signal,
      });
      clearTimeout(timer);

      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
        const retryAfterSec = Number(res.headers.get("retry-after") ?? "");
        const delayMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(2000, retryAfterSec * 1000)
            : attempt * 180;
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 180));
        continue;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Error de red consultando pasarela.");
}

/**
 * Generates a cryptographically unpredictable transaction reference with dynamic Colombia year.
 * Format: <PREFIX>-<AAAA>-<12-HEX-CHARS>
 */
export function generateUnpredictablePaymentReference(
  provider: "WOMPI" | "MERCADO_PAGO" | "MANUAL_TRANSFER" | "CASH_ON_DELIVERY" = "WOMPI",
  nowMs = Date.now(),
): string {
  const prefix =
    provider === "WOMPI"
      ? "WMP"
      : provider === "MERCADO_PAGO"
        ? "MP"
        : provider === "CASH_ON_DELIVERY"
          ? "COD"
          : "MAN";
  const colombiaYear = new Date(nowMs - 5 * 3600 * 1000).getUTCFullYear();
  const randomHex = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `${prefix}-${colombiaYear}-${randomHex}`;
}

/**
 * Computes the official Wompi Colombia SHA-256 Integrity Signature:
 * Without expirationTime:
 *   SHA256("<Referencia><MontoEnCentavos><Moneda><SecretoIntegridad>")
 * With expirationTime:
 *   SHA256("<Referencia><MontoEnCentavos><Moneda><FechaExpiracion><SecretoIntegridad>")
 */
export function computeWompiIntegritySignature(
  reference: string,
  amountInCents: number,
  currency = "COP",
  integritySecret?: string,
  expirationTime?: string,
): string {
  const secret = integritySecret || getWompiIntegritySecret();
  const concatenated = expirationTime
    ? `${reference}${amountInCents}${currency}${expirationTime}${secret}`
    : `${reference}${amountInCents}${currency}${secret}`;
  return crypto.createHash("sha256").update(concatenated, "utf8").digest("hex");
}

function resolveDotPath(obj: Record<string, unknown>, path: string): string {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current && typeof current === "object" && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return "";
    }
  }
  return current === null || current === undefined ? "" : String(current);
}

/**
 * Computes the official Wompi Event Checksum (SHA-256):
 * SHA256(concat(values of signature.properties from data) + timestamp + eventsSecret)
 */
export function computeWompiEventChecksum(
  input: {
    data: Record<string, unknown>;
    properties: string[];
    timestamp: number;
  },
  eventsSecret?: string,
): string {
  const secret = eventsSecret || getWompiEventsSecret();
  const propValues = input.properties
    .map((prop) => resolveDotPath(input.data, prop))
    .join("");
  const concatenated = `${propValues}${input.timestamp}${secret}`;
  return crypto.createHash("sha256").update(concatenated, "utf8").digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (!cleanA || !cleanB || cleanA.length !== cleanB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(cleanA, "utf8"), Buffer.from(cleanB, "utf8"));
  } catch {
    return false;
  }
}

/**
 * Verifies an incoming Wompi webhook signature using constant-time comparison.
 * - Case 1 (Official Wompi Event): Requires `signature.properties` to include at minimum
 *   `transaction.id`, `transaction.status`, and `transaction.amount_in_cents`, signed with `WOMPI_EVENTS_SECRET`.
 * - Case 2 (Direct HMAC-SHA256 webhook): Verifies HMAC-SHA256 of the raw body using `WOMPI_EVENTS_SECRET`.
 * - NEVER accepts `computeWompiIntegritySignature` (`WOMPI_INTEGRITY_SECRET`), because the integrity
 *   signature is disclosed to the buyer's browser during checkout and does not cover `status` (SEC-01A).
 */
export function verifyWompiWebhookSignature(input: {
  rawBody: string;
  parsedPayload: Record<string, unknown>;
  headerChecksum?: string | null;
  eventsSecret?: string;
  maxAgeSeconds?: number;
}): { valid: boolean; reason?: string } {
  const explicitEventsSecret = (
    input.eventsSecret ??
    process.env.WOMPI_EVENTS_SECRET ??
    ""
  ).trim();
  const cfg = inspectWompiConfiguration();
  if (cfg.environment === "PRODUCTION" && !explicitEventsSecret) {
    return {
      valid: false,
      reason:
        "Seguridad Wompi Producción (FINDING-01): Falta configurar WOMPI_EVENTS_SECRET en entorno de producción.",
    };
  }
  const secret = explicitEventsSecret || getWompiEventsSecret();
  const payload = input.parsedPayload;

  // Case 1: Official Wompi Event payload with `data`, `signature.properties`, `timestamp`
  if (
    payload.data &&
    typeof payload.data === "object" &&
    payload.signature &&
    typeof payload.signature === "object" &&
    typeof payload.timestamp === "number"
  ) {
    const maxAgeSec =
      input.maxAgeSeconds ??
      (process.env.WOMPI_WEBHOOK_MAX_AGE_SECONDS
        ? Number(process.env.WOMPI_WEBHOOK_MAX_AGE_SECONDS)
        : 0);
    if (maxAgeSec > 0) {
      const eventTimeMs =
        payload.timestamp > 1e12 ? payload.timestamp : payload.timestamp * 1000;
      const ageSeconds = Math.abs(Date.now() - eventTimeMs) / 1000;
      if (ageSeconds > maxAgeSec) {
        return {
          valid: false,
          reason: `Webhook Wompi rechazado por antigüedad de timestamp (${Math.round(ageSeconds)}s > ${maxAgeSec}s).`,
        };
      }
    }
    const sigObj = payload.signature as { properties?: unknown; checksum?: unknown };
    const properties = Array.isArray(sigObj.properties)
      ? sigObj.properties.filter((p): p is string => typeof p === "string")
      : [];

    const requiredSignedProperties = [
      "transaction.id",
      "transaction.status",
      "transaction.amount_in_cents",
    ];
    const hasAllRequiredProperties = requiredSignedProperties.every((reqProp) =>
      properties.includes(reqProp),
    );
    if (!hasAllRequiredProperties) {
      return {
        valid: false,
        reason:
          "Webhook Wompi rechazado (SEC-01B): signature.properties debe cubrir obligatoriamente transaction.id, transaction.status y transaction.amount_in_cents.",
      };
    }

    const providedChecksum =
      (input.headerChecksum?.trim() || (typeof sigObj.checksum === "string" ? sigObj.checksum : "")) ??
      "";

    if (!providedChecksum) {
      return { valid: false, reason: "Falta checksum de firma en evento Wompi." };
    }

    const expectedChecksum = computeWompiEventChecksum(
      {
        data: payload.data as Record<string, unknown>,
        properties,
        timestamp: payload.timestamp,
      },
      secret,
    );

    if (!timingSafeHexEqual(providedChecksum, expectedChecksum)) {
      return {
        valid: false,
        reason: "Firma criptográfica de evento Wompi (SHA-256 properties+timestamp) inválida.",
      };
    }

    return { valid: true };
  }

  // Case 2: Direct webhook payload signed with explicit HMAC-SHA256 over rawBody using WOMPI_EVENTS_SECRET
  const providedSig =
    input.headerChecksum?.trim() ||
    (typeof payload.signature === "string" ? payload.signature.trim() : "");

  if (!providedSig) {
    return {
      valid: false,
      reason: "Webhook rechazado: falta cabecera x-event-checksum o firma criptográfica.",
    };
  }

  const expectedHmac = crypto
    .createHmac("sha256", secret)
    .update(input.rawBody, "utf8")
    .digest("hex");

  if (timingSafeHexEqual(providedSig, expectedHmac)) {
    return { valid: true };
  }

  return {
    valid: false,
    reason:
      "Firma criptográfica de webhook Wompi inválida (la firma pública de integridad de checkout no es válida para autenticar webhooks).",
  };
}

/**
 * Validates that the payment webhook/reconciliation parameters match the authoritative server-side order.
 * - Requires a finite positive `amountInCents` matching the expected installment (`amountDueNowCop` for
 *   unpaid `COD_SHIPPING_PREPAID` freight advances, or `order.total` for full payment).
 * - A missing `amountInCents` (`null` or `undefined`) is rejected so incomplete confirmations remain pending.
 * - Enforces environment (`PRODUCTION` vs `SANDBOX`) and merchant ID matching when configured.
 */
export function validateAuthoritativeOrderPayment(input: {
  order: Order;
  amountInCents?: number | null;
  currency?: string | null;
  reference?: string | null;
  merchantId?: string | null;
  providerEnvironment?: "PRODUCTION" | "SANDBOX" | "prod" | "test" | null;
}): { valid: boolean; error?: string } {
  const isShippingAdvanceMode =
    input.order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
    (input.order.amountDueNowCop ?? 0) > 0 &&
    (input.order.remainingBalanceOnDeliveryCop ?? 0) > 0;
  const freightAdvanceCop = input.order.amountDueNowCop ?? input.order.shippingCost;
  const freightAdvanceInCents = Math.round(freightAdvanceCop * 100);
  // CRIT-02: Allow idempotent re-verification of the freight advance ($15,000 COP) when already partially_paid
  const isRepeatedShippingAdvanceNotification =
    isShippingAdvanceMode &&
    input.order.paymentStatus === "partially_paid" &&
    typeof input.amountInCents === "number" &&
    Math.round(input.amountInCents) === freightAdvanceInCents;

  const isShippingAdvanceOnly =
    (isShippingAdvanceMode && input.order.paymentStatus !== "partially_paid") ||
    isRepeatedShippingAdvanceNotification;

  const expectedCop = isShippingAdvanceOnly ? freightAdvanceCop : input.order.total;
  const expectedAmountInCents = Math.round(expectedCop * 100);
  const expectedCurrency = input.order.currencyCode || "COP";

  if (
    input.currency !== undefined &&
    input.currency !== null &&
    input.currency.trim().toUpperCase() !== expectedCurrency
  ) {
    return {
      valid: false,
      error: `Moneda de transacción inválida: se esperaba ${expectedCurrency} pero se recibió ${input.currency}.`,
    };
  }

  if (
    input.amountInCents === undefined ||
    input.amountInCents === null ||
    typeof input.amountInCents !== "number" ||
    !Number.isFinite(input.amountInCents) ||
    input.amountInCents <= 0
  ) {
    return {
      valid: false,
      error: `Confirmación de pago incompleta: falta el monto autoritativo de la transacción (se esperaba ${expectedAmountInCents} centavos = $${expectedCop} COP). El pago permanece pendiente de conciliación.`,
    };
  }

  if (Math.round(input.amountInCents) !== expectedAmountInCents) {
    return {
      valid: false,
      error: `Monto de transacción no coincide con la cuota esperada del pedido: se esperaba ${expectedAmountInCents} centavos ($${expectedCop} COP) pero se recibió ${input.amountInCents} centavos.`,
    };
  }

  if (
    input.reference &&
    input.order.paymentTransactionRef &&
    input.reference.trim() !== input.order.paymentTransactionRef.trim()
  ) {
    return {
      valid: false,
      error: `La referencia de transacción (${input.reference}) no coincide con la referencia del pedido (${input.order.paymentTransactionRef}).`,
    };
  }

  const expectedMerchantId = process.env.WOMPI_MERCHANT_ID?.trim();
  if (
    expectedMerchantId &&
    input.merchantId &&
    input.merchantId.trim() !== expectedMerchantId
  ) {
    return {
      valid: false,
      error: `La transacción pertenece a otro comercio Wompi (${input.merchantId} != ${expectedMerchantId}).`,
    };
  }

  if (input.providerEnvironment) {
    const cfg = inspectWompiConfiguration();
    const normalizedProviderEnv =
      input.providerEnvironment === "prod" || input.providerEnvironment === "PRODUCTION"
        ? "PRODUCTION"
        : "SANDBOX";
    if (cfg.environment === "PRODUCTION" && normalizedProviderEnv !== "PRODUCTION") {
      return {
        valid: false,
        error:
          "Violación de aislamiento de entorno: No se aceptan transacciones de prueba (SANDBOX/test) cuando la tienda opera en modo PRODUCCIÓN.",
      };
    }
    if (cfg.environment === "SANDBOX" && normalizedProviderEnv === "PRODUCTION") {
      return {
        valid: false,
        error:
          "Violación de aislamiento de entorno: No se aceptan transacciones reales (PRODUCTION/prod) cuando la tienda opera en modo SANDBOX.",
      };
    }
  }

  return { valid: true };
}

/**
 * Maps a raw Wompi status to our normalized PaymentLifecycleStatus.
 */
export function normalizeWompiStatus(
  rawStatus?: string | null,
): PaymentLifecycleStatus {
  const s = (rawStatus ?? "PENDING").trim().toUpperCase();
  if (s === "APPROVED" || s === "PAID") return "APPROVED";
  if (s === "DECLINED" || s === "ERROR" || s === "FAILED" || s === "REJECTED") return "DECLINED";
  if (s === "VOIDED") return "VOIDED";
  if (s === "CHARGEBACK" || s === "CHARGED_BACK") return "CHARGEBACK";
  if (s === "EXPIRED" || s === "CANCELLED") return "EXPIRED";
  if (s === "REFUNDED") return "REFUNDED";
  if (s === "PARTIALLY_REFUNDED") return "PARTIALLY_REFUNDED";
  return "PENDING";
}

/**
 * Builds an official, cryptographically signed Wompi `transaction.updated` webhook event payload.
 */
export function buildSignedWompiEventPayload(input: {
  transactionId?: string;
  reference: string;
  amountInCents: number;
  currency?: string;
  status: "APPROVED" | "DECLINED" | "VOIDED" | "ERROR" | "PENDING" | "EXPIRED";
  paymentMethodType?: string;
  customerEmail?: string;
  timestamp?: number;
  eventsSecret?: string;
  environment?: "test" | "prod";
}): WompiOfficialEventPayload {
  const timestamp = input.timestamp ?? Math.floor(Date.now() / 1000);
  const transaction: WompiWebhookTransactionData = {
    id: input.transactionId ?? `wmp-tx-${crypto.randomUUID().slice(0, 12)}`,
    amount_in_cents: Math.round(input.amountInCents),
    reference: input.reference,
    customer_email: input.customerEmail ?? "cliente@sambapet.co",
    currency: input.currency ?? "COP",
    payment_method_type: input.paymentMethodType ?? "PSE",
    status: input.status,
    finalized_at: new Date(timestamp * 1000).toISOString(),
  };
  const properties = [
    "transaction.id",
    "transaction.status",
    "transaction.amount_in_cents",
  ];
  const data = { transaction };
  const checksum = computeWompiEventChecksum(
    {
      data: data as unknown as Record<string, unknown>,
      properties,
      timestamp,
    },
    input.eventsSecret,
  );

  return {
    event: "transaction.updated",
    data,
    environment: input.environment ?? "test",
    signature: {
      properties,
      checksum,
    },
    timestamp,
    sent_at: new Date(timestamp * 1000).toISOString(),
  };
}

/**
 * Creates a payment checkout session with Wompi Colombia (`checkout.wompi.co/p/`),
 * enforcing strict Sandbox/Production isolation and explicit merchant authorization
 * before initiating live production payments.
 */
export async function createPaymentGatewaySession(
  order: Order,
  siteBaseUrl: string,
  options?: {
    runtimeLiveAuthorized?: boolean;
    /**
     * Optional mobile deep-link return URL (e.g. "sambapet://checkout/return")
     * for Flutter Custom Tabs (`flutter_custom_tabs`), Android Custom Tabs, and iOS SFSafariViewController.
     */
    mobileDeepLinkBaseUrl?: string;
  },
): Promise<PaymentSessionResult> {
  const isShippingAdvanceOnly =
    order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
    (order.amountDueNowCop ?? 0) > 0;
  const payableCop = isShippingAdvanceOnly ? order.amountDueNowCop! : order.total;
  const amountInCents = Math.round(payableCop * 100);
  const reference = order.paymentTransactionRef;
  const cfg = inspectWompiConfiguration({
    runtimeLiveAuthorized: options?.runtimeLiveAuthorized,
  });

  if (!cfg.isolationValid) {
    throw new Error(cfg.isolationError ?? "Configuración de llaves Wompi inválida.");
  }

  // Enforce explicit merchant authorization and real production keys when in PRODUCTION
  const isWompiGateway =
    order.paymentProvider === "WOMPI" ||
    (order.paymentProvider === "CASH_ON_DELIVERY" && isShippingAdvanceOnly);
  if (isWompiGateway && cfg.environment === "PRODUCTION") {
    if (!cfg.livePaymentsAuthorized) {
      throw new Error(
        "Seguridad de Producción Wompi: Los cobros reales en pesos colombianos (COP) requieren autorización explícita del comercio (activa la autorización en Panel Administrativo -> Monitoreo Pagos Wompi o configura WOMPI_LIVE_PAYMENTS_AUTHORIZED=true).",
      );
    }
    if (!cfg.hasPublicKey || !cfg.hasIntegritySecret) {
      throw new Error(
        "Faltan las credenciales de Producción de Wompi (WOMPI_PUBLIC_KEY pub_prod_... y WOMPI_INTEGRITY_SECRET prod_integrity_...). En modo PRODUCCIÓN nunca se utilizan pagos simulados.",
      );
    }
  }

  const integritySignature = computeWompiIntegritySignature(reference, amountInCents, "COP");
  const cleanBaseUrl = siteBaseUrl.replace(/\/$/, "");
  const returnUrl = `${cleanBaseUrl}/rastrear?orden=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`;
  const mobileDeepLink = options?.mobileDeepLinkBaseUrl?.trim()
    ? `${options.mobileDeepLinkBaseUrl.trim().replace(/\?$/, "")}?orden=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`
    : undefined;

  // 1. WOMPI BANCOLOMBIA OFFICIAL WEB CHECKOUT (PRODUCTION OR SANDBOX, including COD_SHIPPING_PREPAID freight advance)
  // CRIT-05: In Vercel Preview deployments (VERCEL_ENV === "preview"), never redirect to live production Wompi or Mercado Pago
  const isPreviewSandboxForced = process.env.VERCEL_ENV === "preview";
  if (isWompiGateway && !isPreviewSandboxForced) {
    const wompiPubKey = (
      process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY ?? process.env.WOMPI_PUBLIC_KEY
    )?.trim();
    const wompiIntegrity = process.env.WOMPI_INTEGRITY_SECRET?.trim();

    if (wompiPubKey && wompiIntegrity) {
      const [docType, docNum] = order.customerDocument.split(" ");
      const sig = computeWompiIntegritySignature(
        reference,
        amountInCents,
        "COP",
        wompiIntegrity,
      );
      const params = new URLSearchParams({
        "public-key": wompiPubKey,
        currency: "COP",
        "amount-in-cents": String(amountInCents),
        reference,
        "signature:integrity": sig,
        "redirect-url": returnUrl,
        "customer-data:email": order.customerEmail,
        "customer-data:full-name": order.customerName,
        "customer-data:phone-number": order.customerPhone.replace(/\D+/g, ""),
        "customer-data:legal-id": docNum ?? order.customerDocument,
        "customer-data:legal-id-type": docType ?? "CC",
      });

      return {
        provider: "WOMPI",
        mode: "LIVE_EXTERNAL_GATEWAY",
        environment: cfg.environment,
        redirectUrl: `https://checkout.wompi.co/p/?${params.toString()}`,
        reference,
        integritySignature: sig,
        amountInCents,
        currency: "COP",
        publicKey: wompiPubKey,
      };
    }
  }

  // 2. MERCADO PAGO / MERCADO LIBRE REAL CHECKOUT PRO API (WEB & MOBILE / FLUTTER CUSTOM TABS)
  if (order.paymentProvider === "MERCADO_PAGO" && !isPreviewSandboxForced) {
    const mpAccessToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
    if (mpAccessToken) {
      try {
        const isPublicHttps =
          cleanBaseUrl.startsWith("https://") && !cleanBaseUrl.includes("localhost");
        const hasMobileCustomScheme =
          Boolean(mobileDeepLink) && !mobileDeepLink!.startsWith("http://localhost");

        const targetSuccessUrl = mobileDeepLink
          ? `${mobileDeepLink}&mp_status=approved`
          : returnUrl;
        const targetPendingUrl = mobileDeepLink
          ? `${mobileDeepLink}&mp_status=pending`
          : returnUrl;
        const targetFailureUrl = mobileDeepLink
          ? `${mobileDeepLink}&mp_status=failure`
          : `${cleanBaseUrl}/checkout`;

        const normalizeTitleForCompare = (val: string) =>
          (val ?? "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/\s+/g, " ")
            .trim();

        const buildCleanMpItemTitle = (prodTitle: string, varTitle?: string | null) => {
          const cleanProd = (prodTitle ?? "Producto Samba Pet").trim();
          const cleanVar = (varTitle ?? "").trim();
          if (!cleanVar) return cleanProd;
          const normProd = normalizeTitleForCompare(cleanProd);
          const normVar = normalizeTitleForCompare(cleanVar);
          if (
            !normVar ||
            normVar === "unidad individual" ||
            normVar === "presentacion estandar" ||
            normVar === "default title" ||
            normProd.includes(normVar)
          ) {
            return cleanProd;
          }
          if (normVar.startsWith(normProd)) {
            const suffix = cleanVar.slice(cleanProd.length).replace(/^[\s\-—·:]+/, "").trim();
            return suffix ? `${cleanProd} — ${suffix}` : cleanProd;
          }
          return `${cleanProd} — ${cleanVar}`;
        };

        const preferencePayload: Record<string, unknown> = {
          external_reference: order.id,
          statement_descriptor: "SAMBA PET SAS",
          metadata: {
            merchant_legal_name: "SAMBA PET S.A.S.",
            merchant_nit: "901.782.450-3",
            order_id: order.id,
            order_number: order.orderNumber,
            tracking_token: order.trackingToken,
            payment_transaction_ref: order.paymentTransactionRef,
            customer_name: order.customerName,
            customer_email: order.customerEmail,
            customer_phone: order.customerPhone,
            customer_document: order.customerDocument,
            city: order.shippingAddress.city,
            department: order.shippingAddress.department,
            address_line1: order.shippingAddress.addressLine1,
            subtotal_cop: order.subtotal,
            discount_cop: order.discountTotal,
            shipping_cost_cop: order.shippingCost,
            total_cop: order.total,
            amount_due_now_cop: payableCop,
            remaining_balance_cop: order.remainingBalanceOnDeliveryCop ?? 0,
            cod_payment_mode: order.codControl?.codPaymentMode ?? "FULL_PREPAID",
            carrier_code: order.codControl?.preferredCarrierCode ?? "COORDINADORA",
            primary_sku: order.items[0]?.sku ?? "SNK-001-UND",
            primary_title: order.items[0]?.productTitle ?? "Producto Samba Pet",
            primary_variant_title: order.items[0]?.variantTitle ?? "Unidad Individual",
            primary_quantity: order.items[0]?.quantity ?? 1,
            primary_unit_price_cop: order.items[0]
              ? Math.max(
                  1,
                  Math.round(
                    (order.items[0].lineTotal - (order.items[0].discountSnapshot ?? 0)) /
                      Math.max(1, order.items[0].quantity),
                  ),
                )
              : order.subtotal,
          },
          items: isShippingAdvanceOnly
            ? [
                {
                  id: `SHIP-${order.orderNumber}`,
                  title: `Anticipo de Envío Contra Entrega SAMBA PET S.A.S. — Pedido ${order.orderNumber}`,
                  quantity: 1,
                  currency_id: "COP",
                  unit_price: payableCop,
                },
              ]
            : order.items.map((item) => {
                const netUnitCop = Math.max(
                  1,
                  Math.round(
                    (item.lineTotal - (item.discountSnapshot ?? 0)) /
                      Math.max(1, item.quantity),
                  ),
                );
                return {
                  id: item.sku,
                  title: buildCleanMpItemTitle(item.productTitle, item.variantTitle),
                  quantity: item.quantity,
                  currency_id: "COP",
                  unit_price: netUnitCop,
                };
              }),
          shipments: {
            cost: isShippingAdvanceOnly ? 0 : order.shippingCost,
            mode: "not_specified",
          },
          payer: {
            name: order.customerName,
          },
          back_urls: {
            success: targetSuccessUrl,
            pending: targetPendingUrl,
            failure: targetFailureUrl,
          },
        };

        // Mercado Pago enables automatic redirection back to mobile deep links (e.g. sambapet://checkout/return)
        // and public HTTPS URLs via auto_return = "approved"
        if (isPublicHttps || hasMobileCustomScheme) {
          preferencePayload.auto_return = "approved";
        }
        if (isPublicHttps) {
          preferencePayload.notification_url = `${cleanBaseUrl}/api/v1/webhooks/payments`;
        }

        const res = await fetch("https://api.mercadopago.com/checkout/preferences", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${mpAccessToken}`,
            "Content-Type": "application/json",
            "X-Idempotency-Key": order.id,
          },
          body: JSON.stringify(preferencePayload),
        });

        if (res.ok) {
          const pref = (await res.json()) as {
            id?: string;
            init_point?: string;
            sandbox_init_point?: string;
          };
          const targetUrl = pref.init_point ?? pref.sandbox_init_point;
          if (targetUrl) {
            return {
              provider: "MERCADO_PAGO",
              mode: "LIVE_EXTERNAL_GATEWAY",
              environment: cfg.environment,
              redirectUrl: targetUrl,
              reference,
              integritySignature,
              amountInCents,
              currency: "COP",
              preferenceId: pref.id,
              sandboxInitPoint: pref.sandbox_init_point,
              mobileDeepLinkReturnUrl: mobileDeepLink ?? returnUrl,
            };
          }
        }
      } catch {
        // Fallback only in sandbox
      }
    }
  }

  // 3. Sandbox Gateway (/checkout/pasarela) — strictly disabled in PRODUCTION
  const gatewayParams = new URLSearchParams({
    orderId: order.id,
    orderNumber: order.orderNumber,
    provider: isWompiGateway ? "WOMPI" : order.paymentProvider,
    env: cfg.environment,
    amount: String(payableCop),
    reference,
    sig: integritySignature,
    token: order.trackingToken,
  });

  return {
    provider: isWompiGateway
      ? "WOMPI"
      : order.paymentProvider === "MERCADO_PAGO"
        ? "MERCADO_PAGO"
        : "MANUAL_TRANSFER",
    mode: "INTERACTIVE_GATEWAY",
    environment: "SANDBOX",
    redirectUrl: `/checkout/pasarela?${gatewayParams.toString()}`,
    reference,
    integritySignature,
    amountInCents,
    currency: "COP",
  };
}
