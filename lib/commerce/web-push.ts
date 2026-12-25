import crypto from "node:crypto";
import {
  checkEndpointRateLimit,
  computeUserAgentHash,
  getAdminSessionSecret,
  resolveEffectiveRolePermissions,
} from "./auth";
import { commerceDb } from "./db";
import type { CommerceDatabaseState } from "./seed";
import type {
  AdminPushAlertPreferences,
  AdminPushBatchTestItemResult,
  AdminPushBatchTestReport,
  AdminPushDelivery,
  AdminPushPayloadSnapshot,
  AdminPushSubscription,
  Order,
  UserRole,
} from "./types";

export interface VapidCredentials {
  publicKey: string;
  privateKey: string;
  subject: string;
  source: "ENVIRONMENT" | "ENCRYPTED_NEON_BACKUP" | "GENERATED_BACKUP";
}

export interface WebPushSendTransportResult {
  ok: boolean;
  status: number;
  error?: string;
  retryAfterSeconds?: number;
  timedOut?: boolean;
}

export type WebPushTransportInterceptor = (input: {
  endpoint: string;
  headers: Record<string, string>;
  body: Buffer;
  delivery: AdminPushDelivery;
}) => Promise<WebPushSendTransportResult>;

let testPushTransportInterceptor: WebPushTransportInterceptor | null = null;

export function setWebPushTestTransportInterceptor(
  fn: WebPushTransportInterceptor | null,
): void {
  testPushTransportInterceptor = fn;
}

const RECOGNIZED_PUSH_HOST_SUFFIXES = [
  ".push.apple.com",
  "fcm.googleapis.com",
  ".fcm.googleapis.com",
  "android.googleapis.com",
  ".push.services.mozilla.com",
  ".notify.windows.com",
] as const;

function isPrivateOrForbiddenHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (
    !h ||
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.endsWith(".localhost") ||
    h.includes(":") // block IPv6 literals
  ) {
    return true;
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    return true; // block raw IPv4 literals completely
  }
  return false;
}

export function validateRecognizedPushEndpoint(rawEndpoint: string): {
  valid: boolean;
  origin?: string;
  maskedHost?: string;
  reason?: string;
} {
  const clean = (rawEndpoint ?? "").trim();
  if (!clean || clean.length > 2048) {
    return { valid: false, reason: "Endpoint Web Push vacío o excede longitud máxima." };
  }
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return { valid: false, reason: "URL de endpoint Web Push malformada." };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, reason: "Web Push exige estrictamente HTTPS." };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: "No se permiten credenciales embebidas en endpoint Web Push." };
  }
  if (parsed.port && parsed.port !== "443") {
    return { valid: false, reason: "Puerto no permitido para servicio Web Push." };
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrForbiddenHost(host)) {
    return { valid: false, reason: "Host privado, local o IP literal bloqueado (SSRF)." };
  }

  const isRecognized = RECOGNIZED_PUSH_HOST_SUFFIXES.some((suffix) =>
    suffix.startsWith(".") ? host.endsWith(suffix) : host === suffix,
  );
  if (!isRecognized) {
    return {
      valid: false,
      reason: `Dominio push '${host}' no pertenece a los servicios oficiales autorizados (Apple APNs Web Push, Google FCM, Mozilla Autopush, WNS).`,
    };
  }

  return {
    valid: true,
    origin: `${parsed.protocol}//${parsed.host}`,
    maskedHost: host,
  };
}

export function validateSubscriptionKeys(p256dh: string, auth: string): {
  valid: boolean;
  uaPublic?: Buffer;
  authSecret?: Buffer;
  reason?: string;
} {
  try {
    const pubBuf = Buffer.from((p256dh ?? "").trim(), "base64url");
    const authBuf = Buffer.from((auth ?? "").trim(), "base64url");
    if (pubBuf.length !== 65 || pubBuf[0] !== 0x04) {
      return {
        valid: false,
        reason: "Clave pública p256dh inválida (se requiere punto P-256 sin comprimir de 65 bytes).",
      };
    }
    if (authBuf.length < 16) {
      return {
        valid: false,
        reason: "Secreto auth Web Push inválido (mínimo 16 bytes requeridos por RFC 8291).",
      };
    }
    return { valid: true, uaPublic: pubBuf, authSecret: authBuf };
  } catch {
    return { valid: false, reason: "Error decodificando claves p256dh/auth de la suscripción." };
  }
}

export function generateVapidKeyPair(): {
  publicKey: string;
  privateKey: string;
} {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const pubRaw = ecdh.getPublicKey(); // 65 bytes (0x04 || X || Y)
  let privRaw = ecdh.getPrivateKey();
  if (privRaw.length < 32) {
    const padded = Buffer.alloc(32);
    privRaw.copy(padded, 32 - privRaw.length);
    privRaw = padded;
  } else if (privRaw.length > 32) {
    privRaw = privRaw.subarray(privRaw.length - 32);
  }
  return {
    publicKey: pubRaw.toString("base64url"),
    privateKey: privRaw.toString("base64url"),
  };
}

function getExternalVapidWrappingKey(): Buffer {
  const externalSecret = (
    process.env.VAPID_KEYSTORE_SECRET ??
    process.env.TOTP_ENCRYPTION_KEY ??
    process.env.ADMIN_SESSION_SECRET ??
    getAdminSessionSecret()
  ).trim();
  return crypto
    .createHash("sha256")
    .update(`sambapet-vapid-keystore-aes256gcm-v1:${externalSecret}`)
    .digest();
}

export function encryptVapidPrivateKeyForBackup(privateKeyBase64Url: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getExternalVapidWrappingKey(), iv);
  const enc = Buffer.concat([cipher.update(privateKeyBase64Url.trim(), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `vapid:v1:${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

export function decryptVapidPrivateKeyFromBackup(encryptedBlob: string): string | null {
  const raw = (encryptedBlob ?? "").trim();
  if (!raw.startsWith("vapid:v1:")) return null;
  const parts = raw.split(":");
  const ivHex = parts[2];
  const tagHex = parts[3];
  const cipherHex = parts[4];
  if (!ivHex || !tagHex || !cipherHex) return null;
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getExternalVapidWrappingKey(),
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, "hex")),
      decipher.final(),
    ]);
    return dec.toString("utf8").trim() || null;
  } catch {
    return null;
  }
}

function resolveDefaultVapidSubject(): string {
  const raw = (process.env.VAPID_SUBJECT ?? "").trim();
  if (raw && (raw.startsWith("mailto:") || raw.startsWith("https://"))) {
    return raw;
  }
  return "mailto:notificaciones@sambapet.co";
}

/**
 * Ensures every server instance uses the exact same VAPID identity across restarts
 * and deployments without regenerating keys on cold starts.
 */
export async function ensureAdminVapidCredentials(): Promise<VapidCredentials> {
  const envPub = (
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ??
    process.env.VAPID_PUBLIC_KEY ??
    ""
  ).trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY ?? "").trim();
  const subject = resolveDefaultVapidSubject();

  if (envPub && envPriv) {
    return {
      publicKey: envPub,
      privateKey: envPriv,
      subject,
      source: "ENVIRONMENT",
    };
  }

  await commerceDb.ensureHydrated();
  const existingBackup = commerceDb.read((db) => db.adminVapidBackup ?? null);
  if (existingBackup?.publicKey && existingBackup?.encryptedPrivateKey) {
    const decPriv = decryptVapidPrivateKeyFromBackup(existingBackup.encryptedPrivateKey);
    if (decPriv) {
      return {
        publicKey: existingBackup.publicKey,
        privateKey: decPriv,
        subject: existingBackup.subject || subject,
        source: "ENCRYPTED_NEON_BACKUP",
      };
    }
  }

  return commerceDb.withTransaction((db) => {
    if (db.adminVapidBackup?.publicKey && db.adminVapidBackup?.encryptedPrivateKey) {
      const decPriv = decryptVapidPrivateKeyFromBackup(db.adminVapidBackup.encryptedPrivateKey);
      if (decPriv) {
        return {
          publicKey: db.adminVapidBackup.publicKey,
          privateKey: decPriv,
          subject: db.adminVapidBackup.subject || subject,
          source: "ENCRYPTED_NEON_BACKUP" as const,
        };
      }
    }
    const generated = generateVapidKeyPair();
    db.adminVapidBackup = {
      publicKey: generated.publicKey,
      encryptedPrivateKey: encryptVapidPrivateKeyForBackup(generated.privateKey),
      subject,
      keyVersion: "v1",
      createdAt: new Date().toISOString(),
    };
    return {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
      source: "GENERATED_BACKUP" as const,
    };
  });
}

export async function getPublicVapidKeyOnly(): Promise<string> {
  const creds = await ensureAdminVapidCredentials();
  return creds.publicKey;
}

/**
 * RFC 8292 VAPID ES256 JWT generation with IEEE P1363 64-byte signature (`r || s`).
 */
export function buildVapidAuthorizationHeader(input: {
  audienceOrigin: string;
  subject: string;
  publicKeyBase64Url: string;
  privateKeyBase64Url: string;
  nowEpochSeconds?: number;
}): { authorization: string; jwt: string } {
  const pubBuf = Buffer.from(input.publicKeyBase64Url, "base64url");
  const privBuf = Buffer.from(input.privateKeyBase64Url, "base64url");
  if (pubBuf.length !== 65 || pubBuf[0] !== 0x04 || privBuf.length !== 32) {
    throw new Error("Llaves VAPID ES256 inválidas para P-256.");
  }

  const x = pubBuf.subarray(1, 33).toString("base64url");
  const y = pubBuf.subarray(33, 65).toString("base64url");
  const d = privBuf.toString("base64url");

  const privateKeyObj = crypto.createPrivateKey({
    key: { kty: "EC", crv: "P-256", x, y, d },
    format: "jwk",
  });

  const nowSec = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  const headerB64 = Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" }), "utf8").toString(
    "base64url",
  );
  const payloadB64 = Buffer.from(
    JSON.stringify({
      aud: input.audienceOrigin,
      exp: nowSec + 12 * 3600,
      sub: input.subject,
    }),
    "utf8",
  ).toString("base64url");

  const signingInput = `${headerB64}.${payloadB64}`;
  const sigB64 = crypto
    .sign("sha256", Buffer.from(signingInput, "utf8"), {
      key: privateKeyObj,
      dsaEncoding: "ieee-p1363",
    })
    .toString("base64url");

  const jwt = `${signingInput}.${sigB64}`;
  return {
    jwt,
    authorization: `vapid t=${jwt}, k=${input.publicKeyBase64Url}`,
  };
}

export function verifyVapidJwtForTest(jwt: string, publicKeyBase64Url: string): boolean {
  const parts = jwt.split(".");
  if (parts.length !== 3) return false;
  const pubBuf = Buffer.from(publicKeyBase64Url, "base64url");
  if (pubBuf.length !== 65 || pubBuf[0] !== 0x04) return false;
  const x = pubBuf.subarray(1, 33).toString("base64url");
  const y = pubBuf.subarray(33, 65).toString("base64url");
  const publicKeyObj = crypto.createPublicKey({
    key: { kty: "EC", crv: "P-256", x, y },
    format: "jwk",
  });
  return crypto.verify(
    "sha256",
    Buffer.from(`${parts[0]}.${parts[1]}`, "utf8"),
    { key: publicKeyObj, dsaEncoding: "ieee-p1363" },
    Buffer.from(parts[2]!, "base64url"),
  );
}

/**
 * RFC 8291 (`aes128gcm`) Web Push Payload Encryption using ECDH P-256 + HKDF-SHA-256 + AES-128-GCM.
 */
export function encryptWebPushPayloadAes128Gcm(input: {
  plaintextJson: string;
  p256dhBase64Url: string;
  authBase64Url: string;
}): { body: Buffer; salt: Buffer; serverPublicKey: Buffer } {
  const keyCheck = validateSubscriptionKeys(input.p256dhBase64Url, input.authBase64Url);
  if (!keyCheck.valid || !keyCheck.uaPublic || !keyCheck.authSecret) {
    throw new Error(keyCheck.reason ?? "Claves de suscripción Web Push inválidas.");
  }

  const uaPublic = keyCheck.uaPublic;
  const authSecret = keyCheck.authSecret;

  const asEcdh = crypto.createECDH("prime256v1");
  asEcdh.generateKeys();
  const asPublic = asEcdh.getPublicKey(); // 65 bytes
  const sharedSecret = asEcdh.computeSecret(uaPublic); // 32 bytes
  const salt = crypto.randomBytes(16);

  // RFC 8291 Section 3.4: IKM = HKDF(salt=auth_secret, ikm=ecdh_secret, info="WebPush: info\0" || ua_public || as_public, L=32)
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(
    crypto.hkdfSync("sha256", sharedSecret, authSecret, keyInfo, 32),
  );

  // RFC 8188: CEK (16 bytes) and Nonce (12 bytes)
  const cekInfo = Buffer.from("Content-Encoding: aes128gcm\0", "utf8");
  const nonceInfo = Buffer.from("Content-Encoding: nonce\0", "utf8");
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, cekInfo, 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, nonceInfo, 12));

  // Single final record with 0x02 delimiter
  const paddedPlaintext = Buffer.concat([
    Buffer.from(input.plaintextJson, "utf8"),
    Buffer.from([0x02]),
  ]);

  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(paddedPlaintext),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  // RFC 8188 header: salt(16) || rs(4 uint32BE = 4096) || idlen(1 = 65) || keyid(65 = asPublic)
  const header = Buffer.alloc(21 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  asPublic.copy(header, 21);

  return {
    body: Buffer.concat([header, ciphertext]),
    salt,
    serverPublicKey: asPublic,
  };
}

/**
 * Round-trip RFC 8291 (`aes128gcm`) receiver decryption helper for automated verification tests.
 */
export function decryptWebPushPayloadAes128GcmForTest(input: {
  encryptedBody: Buffer;
  subscriberEcdh: crypto.ECDH;
  authSecret: Buffer;
}): string {
  const buf = input.encryptedBody;
  const salt = buf.subarray(0, 16);
  const idLen = buf.readUInt8(20);
  const asPublic = buf.subarray(21, 21 + idLen);
  const ciphertextWithTag = buf.subarray(21 + idLen);

  const uaPublic = input.subscriberEcdh.getPublicKey();
  const sharedSecret = input.subscriberEcdh.computeSecret(asPublic);
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(
    crypto.hkdfSync("sha256", sharedSecret, input.authSecret, keyInfo, 32),
  );
  const cek = Buffer.from(
    crypto.hkdfSync(
      "sha256",
      ikm,
      salt,
      Buffer.from("Content-Encoding: aes128gcm\0", "utf8"),
      16,
    ),
  );
  const nonce = Buffer.from(
    crypto.hkdfSync(
      "sha256",
      ikm,
      salt,
      Buffer.from("Content-Encoding: nonce\0", "utf8"),
      12,
    ),
  );

  const tag = ciphertextWithTag.subarray(ciphertextWithTag.length - 16);
  const ciphertext = ciphertextWithTag.subarray(0, ciphertextWithTag.length - 16);
  const decipher = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(tag);
  const padded = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const delimIdx = padded.lastIndexOf(0x02);
  if (delimIdx === -1) {
    throw new Error("Delimitador de registro RFC 8188 (0x02) no encontrado.");
  }
  return padded.subarray(0, delimIdx).toString("utf8");
}

function getPushEnvironmentTag(): string {
  if (process.env.VERCEL_ENV === "preview") return "preview";
  if (process.env.NODE_ENV === "production") return "production";
  return "development";
}

function summarizeFoodItemsForPush(order: Order): string {
  const first = order.items[0];
  if (!first) return "1 alimento Samba Pet";
  const foodTitle = first.productTitle.replace(/·\s*Samba Pet/gi, "").trim();
  const presentation = first.stockUnitLabelSnapshot || first.variantTitle;
  const baseLine = `${first.quantity} × ${foodTitle} (${presentation})`;
  if (order.items.length > 1) {
    return `${baseLine} + ${order.items.length - 1} más`;
  }
  return baseLine;
}

/**
 * Builds the privacy-safe notification payload for a confirmed sale or COD shipping advance.
 * Strictly omits buyer name, email, phone, address, document, keys, and tokens.
 */
export function buildOrderPushPayloadSnapshot(input: {
  order: Order;
  eventType: "CONFIRMED_SALE" | "COD_SHIPPING_ADVANCE";
  provider: "WOMPI" | "MERCADO_PAGO";
  paymentMethodType?: string;
  receivedAmountCop: number;
  hideAmounts: boolean;
}): AdminPushPayloadSnapshot {
  const providerLabel = input.provider === "MERCADO_PAGO" ? "Mercado Pago" : "Wompi";
  const cleanMethod = (input.paymentMethodType ?? "")
    .replace(/Pago 100% Online|Samba Pet|\(Envío Gratis\)|Bancolombia/gi, "")
    .trim();
  const methodSuffix =
    cleanMethod && cleanMethod.toUpperCase() !== providerLabel.toUpperCase() && cleanMethod.length <= 24
      ? ` · ${cleanMethod}`
      : "";

  const isCodAdvance = input.eventType === "COD_SHIPPING_ADVANCE";
  const title = isCodAdvance
    ? "Samba Pet Admin · Anticipo de envío recibido"
    : "Samba Pet Admin · Nueva venta confirmada";

  const body = input.hideAmounts
    ? isCodAdvance
      ? `Productos pendientes de recaudo · ${input.order.orderNumber}\nVer pedido`
      : "Abre el pedido para consultar los detalles."
    : isCodAdvance
      ? `${summarizeFoodItemsForPush(input.order)}\n$${Math.round(input.receivedAmountCop).toLocaleString("es-CO")} COP de envío · ${providerLabel}${methodSuffix}\nProductos pendientes de recaudo · ${input.order.orderNumber} · Ver pedido`
      : `${summarizeFoodItemsForPush(input.order)}\n$${Math.round(input.receivedAmountCop).toLocaleString("es-CO")} COP · ${providerLabel}${methodSuffix} · ${input.order.orderNumber}\nVer pedido`;

  return {
    title,
    body,
    tag: `spet-${input.order.id}-${input.eventType.toLowerCase()}`,
    targetUrl: `/admin/orders/${encodeURIComponent(input.order.id)}`,
    icon: "/brand/icon-512.png",
    badge: "/brand/apple-icon.png",
    orderId: input.order.id,
    orderNumber: input.order.orderNumber,
  };
}

export function computePushEndpointDigest(rawEndpoint: string): string {
  return crypto
    .createHash("sha256")
    .update((rawEndpoint ?? "").trim())
    .digest("hex")
    .slice(0, 14);
}

export function parseRetryAfterHeaderSeconds(
  rawHeader: string | null | undefined,
  nowMs = Date.now(),
): number | undefined {
  const clean = (rawHeader ?? "").trim();
  if (!clean) return undefined;
  const asInt = Number(clean);
  if (Number.isFinite(asInt) && asInt > 0) {
    return Math.min(3600, Math.max(5, Math.round(asInt)));
  }
  const parsedDateMs = Date.parse(clean);
  if (Number.isFinite(parsedDateMs) && parsedDateMs > nowMs) {
    return Math.min(3600, Math.max(5, Math.round((parsedDateMs - nowMs) / 1000)));
  }
  return undefined;
}

function formatBogotaTimestamp(nowMs = Date.now()): string {
  try {
    return new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString();
  }
}

/**
 * Enqueues durable push delivery records inside the SAME database transaction that confirms payment.
 * Enforces `UNIQUE (dedupeKey)` per store, environment, order, eventType, and subscription/device.
 * Never enqueues on pending/declined orders or unaccepted quotes.
 */
export function enqueueConfirmedOrderPushAlertsInTx(
  db: CommerceDatabaseState,
  input: {
    order: Order;
    eventType: "CONFIRMED_SALE" | "COD_SHIPPING_ADVANCE";
    provider: "WOMPI" | "MERCADO_PAGO";
    paymentMethodType?: string;
    receivedAmountCop: number;
  },
): AdminPushDelivery[] {
  if (!Array.isArray(db.adminPushSubscriptions)) db.adminPushSubscriptions = [];
  if (!Array.isArray(db.adminPushDeliveries)) db.adminPushDeliveries = [];

  const envTag = getPushEnvironmentTag();
  const createdDeliveries: AdminPushDelivery[] = [];
  const nowIso = new Date().toISOString();

  // Order warehouse IDs for warehouse-scoped RBAC checks
  const orderWarehouseIds = new Set(
    (input.order.allocations ?? []).map((a) => a.warehouseId).filter(Boolean),
  );

  for (const sub of db.adminPushSubscriptions) {
    if (!sub.active || sub.storeId !== "samba_pet" || sub.environment !== envTag) {
      continue;
    }

    const staff = (db.staffAccounts ?? []).find((s) => s.id === sub.staffId);
    if (!staff || !staff.active) {
      continue;
    }

    // Check RBAC role permissions & warehouse scope
    const eff = resolveEffectiveRolePermissions(
      {
        userId: staff.id,
        role: staff.role,
        baseRole: staff.role,
        customRoleId: staff.customRoleId ?? null,
        assignedWarehouseId: staff.assignedWarehouseId ?? null,
      },
      db.customRoles,
    );
    const canViewOrders =
      eff.isExecutive ||
      Boolean(eff.modulePermissions.orders?.includes("view")) ||
      Boolean(eff.modulePermissions.shipping?.includes("view")) ||
      Boolean(eff.modulePermissions.notifications?.includes("view"));
    if (!canViewOrders) continue;

    if (eff.allowedWarehouseIds.length > 0 && orderWarehouseIds.size > 0) {
      const hasMatchingWh = Array.from(orderWarehouseIds).some((whId) =>
        eff.allowedWarehouseIds.includes(whId),
      );
      if (!hasMatchingWh) continue;
    }

    // Check user alert preferences
    if (input.eventType === "CONFIRMED_SALE" && !sub.preferences.confirmedSales) {
      continue;
    }
    if (input.eventType === "COD_SHIPPING_ADVANCE" && !sub.preferences.codShippingAdvances) {
      continue;
    }

    const dedupeKey = `samba_pet:${envTag}:${input.order.id}:${input.eventType}:${sub.id}`;
    if (db.adminPushDeliveries.some((d) => d.dedupeKey === dedupeKey)) {
      continue;
    }

    const hideAmounts = Boolean(sub.preferences.hideAmounts || !eff.canViewProfitAndMargin && !eff.isExecutive && staff.role === "WAREHOUSE_OPERATOR");
    const snapshot = buildOrderPushPayloadSnapshot({
      order: input.order,
      eventType: input.eventType,
      provider: input.provider,
      paymentMethodType: input.paymentMethodType,
      receivedAmountCop: input.receivedAmountCop,
      hideAmounts,
    });

    const endpointCheck = validateRecognizedPushEndpoint(sub.endpoint);
    const delivery: AdminPushDelivery = {
      id: `pdel-${crypto.randomUUID().slice(0, 10)}`,
      dedupeKey,
      storeId: "samba_pet",
      environment: envTag,
      subscriptionId: sub.id,
      staffId: sub.staffId,
      deviceLabel: sub.deviceLabel,
      orderId: input.order.id,
      orderNumber: input.order.orderNumber,
      eventType: input.eventType,
      provider: input.provider,
      status: "PENDING",
      attempts: 0,
      nextRetryAt: null,
      httpStatus: null,
      maskedEndpointHost: endpointCheck.maskedHost ?? "unknown-push-host",
      titlePreview: snapshot.title,
      hideAmountsApplied: hideAmounts,
      payloadSnapshot: snapshot,
      lastErrorMasked: null,
      createdAt: nowIso,
      sentAt: null,
      openedAt: null,
    };

    db.adminPushDeliveries.unshift(delivery);
    createdDeliveries.push(delivery);
  }

  return createdDeliveries;
}

/**
 * Dispatches pending or due-for-retry Web Push alerts AFTER transaction commit.
 * - Atomically claims deliveries (`claimedBy` / `claimedUntil`) so two concurrent workers never send the same alert twice.
 * - Dispatches across multiple connected installations with bounded concurrency (`4`), isolating errors per device.
 * - Re-verifies staff active status, permissions, warehouse scope, and preferences immediately prior to sending.
 * - Retires ONLY the affected subscription on 404/410; flags VAPID config issue without revoking on 401/403;
 *   respects `Retry-After` on 429/5xx; treats timeout as uncertain result (`transportUncertain: true`).
 */
export async function dispatchPendingAdminPushAlerts(options?: {
  nowMs?: number;
  maxBatch?: number;
  concurrency?: number;
  workerId?: string;
}): Promise<{
  processed: number;
  accepted: number;
  failed: number;
  pendingRetry: number;
  revokedSkipped: number;
  alreadyClaimedSkipped: number;
}> {
  const nowMs = options?.nowMs ?? Date.now();
  const maxBatch = Math.max(1, options?.maxBatch ?? 30);
  const concurrency = Math.max(1, Math.min(8, options?.concurrency ?? 4));
  const workerId = options?.workerId ?? `push-worker-${crypto.randomUUID().slice(0, 8)}`;
  const claimLeaseExpiresIso = new Date(nowMs + 25_000).toISOString();

  const vapid = await ensureAdminVapidCredentials();

  // Step 1: Atomically claim due deliveries under transaction lock so no second worker claims them
  const { claimedItems, alreadyClaimedSkipped } = await commerceDb.withTransaction((db) => {
    let skippedClaimed = 0;
    const eligibleToClaim: AdminPushDelivery[] = [];

    for (const d of db.adminPushDeliveries ?? []) {
      if (eligibleToClaim.length >= maxBatch) break;
      if (
        d.status !== "PENDING" &&
        d.status !== "PENDING_RETRY" &&
        d.status !== "FAILED"
      ) {
        continue;
      }
      if (d.attempts >= 4) continue;
      if (d.nextRetryAt && Date.parse(d.nextRetryAt) > nowMs) continue;

      if (
        d.claimedUntil &&
        Date.parse(d.claimedUntil) > nowMs &&
        d.claimedBy &&
        d.claimedBy !== workerId
      ) {
        skippedClaimed += 1;
        continue;
      }

      d.claimedBy = workerId;
      d.claimedUntil = claimLeaseExpiresIso;
      eligibleToClaim.push({ ...d });
    }

    const items = eligibleToClaim.map((del) => {
      const sub = (db.adminPushSubscriptions ?? []).find((s) => s.id === del.subscriptionId);
      const staff = sub
        ? (db.staffAccounts ?? []).find((st) => st.id === sub.staffId)
        : undefined;
      const order = del.orderId
        ? (db.orders ?? []).find((o) => o.id === del.orderId)
        : undefined;
      return {
        delivery: del,
        subscription: sub ? { ...sub } : null,
        staffActive: Boolean(staff?.active),
        staffRole: staff?.role ?? null,
        staffCustomRoleId: staff?.customRoleId ?? null,
        staffWarehouseId: staff?.assignedWarehouseId ?? null,
        orderWarehouseIds: order
          ? Array.from(new Set((order.allocations ?? []).map((a) => a.warehouseId).filter(Boolean)))
          : [],
        customRoles: db.customRoles ? [...db.customRoles] : undefined,
      };
    });

    return { claimedItems: items, alreadyClaimedSkipped: skippedClaimed };
  });

  if (claimedItems.length === 0) {
    return {
      processed: 0,
      accepted: 0,
      failed: 0,
      pendingRetry: 0,
      revokedSkipped: 0,
      alreadyClaimedSkipped,
    };
  }

  let processed = 0;
  let accepted = 0;
  let failed = 0;
  let pendingRetry = 0;
  let revokedSkipped = 0;

  const processSingleClaimedItem = async (item: (typeof claimedItems)[number]) => {
    processed += 1;
    const sub = item.subscription;
    const envTag = getPushEnvironmentTag();

    // Re-check permissions, store/environment isolation, warehouse scope, and active subscription immediately before sending
    let revokeSkipReason: string | null = null;
    if (!sub || !sub.active) {
      revokeSkipReason = "Suscripción revocada o inactiva.";
    } else if (sub.storeId !== "samba_pet" || sub.environment !== envTag) {
      revokeSkipReason = "Destino fuera del comercio o entorno activo.";
    } else if (!item.staffActive || !item.staffRole) {
      revokeSkipReason = "Cuenta de usuario suspendida o inactiva.";
    } else {
      const eff = resolveEffectiveRolePermissions(
        {
          userId: sub.staffId,
          role: item.staffRole,
          baseRole: item.staffRole,
          customRoleId: item.staffCustomRoleId,
          assignedWarehouseId: item.staffWarehouseId,
        },
        item.customRoles,
      );
      if (
        item.delivery.eventType !== "TEST_ALERT" &&
        !eff.isExecutive &&
        !eff.modulePermissions.orders?.includes("view") &&
        !eff.modulePermissions.shipping?.includes("view") &&
        !eff.modulePermissions.notifications?.includes("view")
      ) {
        revokeSkipReason = "Permiso de pedidos revocado antes del envío.";
      } else if (
        item.delivery.eventType !== "TEST_ALERT" &&
        eff.allowedWarehouseIds.length > 0 &&
        item.orderWarehouseIds.length > 0 &&
        !item.orderWarehouseIds.some((wh) => eff.allowedWarehouseIds.includes(wh))
      ) {
        revokeSkipReason = "Pedido asignado a otra bodega fuera del alcance del equipo.";
      } else if (
        item.delivery.eventType === "CONFIRMED_SALE" &&
        !sub.preferences.confirmedSales
      ) {
        revokeSkipReason = "Preferencia de ventas confirmadas desactivada.";
      } else if (
        item.delivery.eventType === "COD_SHIPPING_ADVANCE" &&
        !sub.preferences.codShippingAdvances
      ) {
        revokeSkipReason = "Preferencia de anticipos contraentrega desactivada.";
      }
    }

    if (revokeSkipReason || !sub) {
      revokedSkipped += 1;
      await commerceDb.withTransaction((db) => {
        const d = (db.adminPushDeliveries ?? []).find((x) => x.id === item.delivery.id);
        if (d) {
          d.status = "REVOKED_SKIPPED";
          d.lastErrorMasked = revokeSkipReason;
          d.nextRetryAt = null;
          d.claimedBy = null;
          d.claimedUntil = null;
        }
      });
      return;
    }

    const endpointCheck = validateRecognizedPushEndpoint(sub.endpoint);
    if (!endpointCheck.valid || !endpointCheck.origin) {
      failed += 1;
      await commerceDb.withTransaction((db) => {
        const d = (db.adminPushDeliveries ?? []).find((x) => x.id === item.delivery.id);
        if (d) {
          d.status = "FAILED";
          d.attempts = 4;
          d.lastErrorMasked = endpointCheck.reason ?? "Endpoint inválido.";
          d.nextRetryAt = null;
          d.claimedBy = null;
          d.claimedUntil = null;
        }
      });
      return;
    }

    let sendRes: WebPushSendTransportResult;
    try {
      const snapshot = item.delivery.payloadSnapshot ?? {
        title: item.delivery.titlePreview,
        body: "Abre el pedido para consultar los detalles.",
        tag: `spet-${item.delivery.id}`,
        targetUrl: item.delivery.orderId
          ? `/admin/orders/${encodeURIComponent(item.delivery.orderId)}`
          : "/admin",
        icon: "/brand/icon-512.png",
        badge: "/brand/apple-icon.png",
        orderId: item.delivery.orderId,
        orderNumber: item.delivery.orderNumber,
      };
      const effectivePayload =
        sub.preferences.hideAmounts &&
        !item.delivery.hideAmountsApplied &&
        item.delivery.eventType !== "TEST_ALERT"
          ? {
              ...snapshot,
              body:
                item.delivery.eventType === "COD_SHIPPING_ADVANCE" && item.delivery.orderNumber
                  ? `Productos pendientes de recaudo · ${item.delivery.orderNumber}\nVer pedido`
                  : "Abre el pedido para consultar los detalles.",
            }
          : snapshot;

      const encrypted = encryptWebPushPayloadAes128Gcm({
        plaintextJson: JSON.stringify(effectivePayload),
        p256dhBase64Url: sub.p256dh,
        authBase64Url: sub.auth,
      });

      const vapidAuth = buildVapidAuthorizationHeader({
        audienceOrigin: endpointCheck.origin,
        subject: vapid.subject,
        publicKeyBase64Url: vapid.publicKey,
        privateKeyBase64Url: vapid.privateKey,
      });

      const safeTopic = effectivePayload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
      const headers: Record<string, string> = {
        Authorization: vapidAuth.authorization,
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        "Content-Length": String(encrypted.body.length),
        TTL: "86400",
        Urgency: "high",
        ...(safeTopic ? { Topic: safeTopic } : {}),
      };

      if (testPushTransportInterceptor) {
        sendRes = await testPushTransportInterceptor({
          endpoint: sub.endpoint,
          headers,
          body: encrypted.body,
          delivery: item.delivery,
        });
      } else if (process.env.NODE_TEST_CONTEXT) {
        sendRes = { ok: true, status: 201 };
      } else {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        try {
          const resp = await fetch(sub.endpoint, {
            method: "POST",
            headers,
            body: new Uint8Array(encrypted.body),
            redirect: "error",
            signal: controller.signal,
          });
          const retryAfterSec = parseRetryAfterHeaderSeconds(
            resp.headers.get("retry-after"),
            nowMs,
          );
          sendRes = {
            ok: resp.status >= 200 && resp.status < 300,
            status: resp.status,
            retryAfterSeconds: retryAfterSec,
            error: resp.ok ? undefined : `Push HTTP ${resp.status}`,
          };
        } catch (fetchErr) {
          const msg = fetchErr instanceof Error ? fetchErr.message : String(fetchErr ?? "");
          const isTimeout =
            (fetchErr as { name?: string })?.name === "AbortError" ||
            /abort|timed?\s*out|ETIMEDOUT/i.test(msg);
          sendRes = {
            ok: false,
            status: 0,
            timedOut: isTimeout,
            error: isTimeout
              ? "Timeout con proveedor push (resultado incierto; posible duplicación de transporte)"
              : msg.slice(0, 140),
          };
        } finally {
          clearTimeout(timer);
        }
      }
    } catch (err) {
      const rawErr = err instanceof Error ? err.message : "Error de red Web Push";
      const isTimeout = /abort|timed?\s*out|ETIMEDOUT/i.test(rawErr);
      sendRes = {
        ok: false,
        status: 0,
        timedOut: isTimeout,
        error: rawErr.slice(0, 140),
      };
    }

    await commerceDb.withTransaction((db) => {
      const d = (db.adminPushDeliveries ?? []).find((x) => x.id === item.delivery.id);
      if (!d) return;
      d.attempts += 1;
      d.httpStatus = sendRes.status || null;
      d.claimedBy = null;
      d.claimedUntil = null;

      if (sendRes.ok) {
        accepted += 1;
        d.status = "ACCEPTED_BY_PUSH_SERVICE";
        d.sentAt = new Date(nowMs).toISOString();
        d.nextRetryAt = null;
        d.lastErrorMasked = null;
        d.transportUncertain = false;
        return;
      }

      if (sendRes.timedOut) {
        d.transportUncertain = true;
      }

      // 404 or 410 confirmed by push provider -> retire ONLY this specific subscription
      if (sendRes.status === 404 || sendRes.status === 410) {
        failed += 1;
        d.status = "FAILED";
        d.attempts = 4;
        d.nextRetryAt = null;
        d.lastErrorMasked =
          sendRes.error ??
          `Suscripción no vigente confirmada por proveedor push (HTTP ${sendRes.status}).`;
        const targetSub = (db.adminPushSubscriptions ?? []).find((s) => s.id === sub.id);
        if (targetSub) {
          targetSub.active = false;
          targetSub.revokedAt = new Date(nowMs).toISOString();
          targetSub.revokedReason = `Endpoint retirado automáticamente por servicio push (HTTP ${sendRes.status}).`;
          targetSub.updatedAt = targetSub.revokedAt;
        }
        return;
      }

      // 401 or 403 -> VAPID credentials / audience configuration issue: NEVER revoke user's subscription!
      if (sendRes.status === 401 || sendRes.status === 403) {
        failed += 1;
        d.status = "FAILED";
        d.attempts = 4;
        d.nextRetryAt = null;
        d.lastErrorMasked = `HTTP ${sendRes.status}: Rechazo de autenticación VAPID en proveedor push. Verifica claves VAPID antes de revocar la suscripción.`;
        return;
      }

      // 429, 5xx, or network/timeout -> progressive backoff respecting Retry-After up to 4 attempts
      if (
        d.attempts < 4 &&
        (sendRes.status === 0 || sendRes.status === 429 || sendRes.status >= 500)
      ) {
        pendingRetry += 1;
        const backoffMs =
          typeof sendRes.retryAfterSeconds === "number" && sendRes.retryAfterSeconds > 0
            ? sendRes.retryAfterSeconds * 1000
            : Math.pow(3, d.attempts - 1) * 30_000; // 30s, 90s, 270s
        d.status = "PENDING_RETRY";
        d.nextRetryAt = new Date(nowMs + backoffMs).toISOString();
        d.lastErrorMasked =
          sendRes.error ??
          (sendRes.status === 429
            ? `HTTP 429 Too Many Requests (reintento en ${Math.round(backoffMs / 1000)}s)`
            : `Fallo temporal HTTP ${sendRes.status} (reintento programado)`);
      } else {
        failed += 1;
        d.status = "FAILED";
        d.nextRetryAt = null;
        d.lastErrorMasked = sendRes.error ?? `HTTP ${sendRes.status}`;
      }
    });
  };

  // Bounded concurrency worker pool (`concurrency` workers processing `claimedItems` in parallel)
  let cursor = 0;
  const workers: Array<Promise<void>> = [];
  const workerCount = Math.min(concurrency, claimedItems.length);
  for (let w = 0; w < workerCount; w++) {
    workers.push(
      (async () => {
        while (cursor < claimedItems.length) {
          const idx = cursor++;
          const current = claimedItems[idx];
          if (current) {
            await processSingleClaimedItem(current);
          }
        }
      })(),
    );
  }
  await Promise.all(workers);

  return {
    processed,
    accepted,
    failed,
    pendingRetry,
    revokedSkipped,
    alreadyClaimedSkipped,
  };
}

/**
 * Registers or renews an authenticated admin user's Web Push subscription on a specific installation.
 * Deduplicates strictly by `(storeId, environment, endpoint)` or `(storeId, environment, staffId, installationId)`.
 * NEVER overwrites another phone or browser installation of the same user!
 */
export async function upsertAdminPushSubscription(input: {
  staffId: string;
  staffEmail: string;
  staffRole: AdminPushSubscription["staffRole"];
  installationId?: string;
  assignedWarehouseId?: string | null;
  deviceLabel: string;
  userAgent: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  preferences?: Partial<AdminPushAlertPreferences>;
}): Promise<AdminPushSubscription> {
  const endpointCheck = validateRecognizedPushEndpoint(input.endpoint);
  if (!endpointCheck.valid) {
    throw new Error(endpointCheck.reason ?? "Endpoint Web Push no válido.");
  }
  const keyCheck = validateSubscriptionKeys(input.p256dh, input.auth);
  if (!keyCheck.valid) {
    throw new Error(keyCheck.reason ?? "Claves de suscripción Web Push no válidas.");
  }

  const envTag = getPushEnvironmentTag();
  const cleanEndpoint = input.endpoint.trim();
  const endpointDigest = computePushEndpointDigest(cleanEndpoint);
  const cleanInstallationId = (input.installationId ?? "").trim().slice(0, 80) || undefined;
  const uaFingerprint = computeUserAgentHash(input.userAgent) || "device";
  const cleanLabel = (input.deviceLabel ?? "").trim().slice(0, 60) || "Celular Samba Pet Admin";
  const deviceFingerprint = `${uaFingerprint}:${cleanInstallationId ?? endpointDigest}`;

  return commerceDb.withTransaction((db, outbox) => {
    if (!Array.isArray(db.adminPushSubscriptions)) db.adminPushSubscriptions = [];
    const nowIso = new Date().toISOString();
    const staffRecord = (db.staffAccounts ?? []).find((st) => st.id === input.staffId);
    const effectiveWhId =
      input.assignedWarehouseId !== undefined
        ? input.assignedWarehouseId
        : (staffRecord?.assignedWarehouseId ?? null);

    // Match ONLY the exact same endpoint OR the exact same installationId for this user
    const existing = db.adminPushSubscriptions.find(
      (s) =>
        s.storeId === "samba_pet" &&
        s.environment === envTag &&
        (s.endpoint === cleanEndpoint ||
          (Boolean(cleanInstallationId) &&
            s.staffId === input.staffId &&
            s.installationId === cleanInstallationId)),
    );

    const defaultPrefs: AdminPushAlertPreferences = {
      confirmedSales: true,
      codShippingAdvances: true,
      paymentIncidents: true,
      hideAmounts: false,
    };

    if (existing) {
      existing.staffId = input.staffId;
      existing.staffEmail = input.staffEmail;
      existing.staffRole = input.staffRole;
      existing.installationId = cleanInstallationId ?? existing.installationId;
      existing.assignedWarehouseId = effectiveWhId;
      existing.endpointDigest = endpointDigest;
      existing.endpoint = cleanEndpoint;
      existing.p256dh = input.p256dh.trim();
      existing.auth = input.auth.trim();
      existing.deviceLabel = cleanLabel;
      existing.deviceFingerprint = deviceFingerprint;
      existing.userAgentSummary = (input.userAgent ?? "").slice(0, 90);
      existing.active = true;
      existing.revokedAt = null;
      existing.revokedReason = null;
      existing.preferences = {
        ...existing.preferences,
        ...(input.preferences ?? {}),
      };
      existing.updatedAt = nowIso;

      outbox.audit({
        actorEmail: input.staffEmail,
        actorRole: input.staffRole,
        action: "ADMIN_PUSH_SUBSCRIPTION_UPDATED",
        entityType: "AdminPushSubscription",
        entityId: existing.id,
        summary: `Suscripción Web Push renovada/actualizada en '${cleanLabel}' (${endpointCheck.maskedHost}).`,
      });
      return existing;
    }

    const created: AdminPushSubscription = {
      id: `psub-${crypto.randomUUID().slice(0, 10)}`,
      storeId: "samba_pet",
      environment: envTag,
      staffId: input.staffId,
      staffEmail: input.staffEmail,
      staffRole: input.staffRole,
      installationId: cleanInstallationId,
      assignedWarehouseId: effectiveWhId,
      endpointDigest,
      deviceLabel: cleanLabel,
      deviceFingerprint,
      userAgentSummary: (input.userAgent ?? "").slice(0, 90),
      endpoint: cleanEndpoint,
      p256dh: input.p256dh.trim(),
      auth: input.auth.trim(),
      active: true,
      revokedAt: null,
      revokedReason: null,
      preferences: {
        ...defaultPrefs,
        ...(input.preferences ?? {}),
      },
      createdAt: nowIso,
      updatedAt: nowIso,
      lastTestedAt: null,
    };

    db.adminPushSubscriptions.unshift(created);
    outbox.audit({
      actorEmail: input.staffEmail,
      actorRole: input.staffRole,
      action: "ADMIN_PUSH_SUBSCRIPTION_CREATED",
      entityType: "AdminPushSubscription",
      entityId: created.id,
      summary: `Nueva instalación Web Push registrada '${cleanLabel}' (${endpointCheck.maskedHost}) para alertas de venta Samba Pet.`,
    });
    return created;
  });
}

export async function revokeAdminPushSubscriptionsForStaffInTx(
  db: CommerceDatabaseState,
  staffId: string,
  reason: string,
): Promise<number> {
  let count = 0;
  const nowIso = new Date().toISOString();
  for (const sub of db.adminPushSubscriptions ?? []) {
    if (sub.staffId === staffId && sub.active) {
      sub.active = false;
      sub.revokedAt = nowIso;
      sub.revokedReason = reason;
      sub.updatedAt = nowIso;
      count += 1;
    }
  }
  return count;
}

/**
 * Computes eligible active installations and permitted omission reasons for "Probar en todos (N)" / "Probar en mis equipos (N)"
 * without leaking foreign users' devices to personal-scoped roles.
 */
export function inspectAdminPushTestTargets(
  db: CommerceDatabaseState,
  actor: {
    staffId: string;
    staffRole: UserRole;
    customRoleId?: string | null;
    assignedWarehouseId?: string | null;
    filterWarehouseId?: string | null;
  },
): {
  scope: "ALL_AUTHORIZED" | "OWN_DEVICES";
  buttonLabel: string;
  eligible: AdminPushSubscription[];
  omittedCount: number;
  omittedSummary: string[];
  visibleOmittedItems: Array<{
    subscriptionId: string;
    deviceLabel: string;
    staffEmail: string;
    reason: string;
  }>;
} {
  const envTag = getPushEnvironmentTag();
  const actorEff = resolveEffectiveRolePermissions(
    {
      userId: actor.staffId,
      role: actor.staffRole,
      baseRole: actor.staffRole,
      customRoleId: actor.customRoleId ?? null,
      assignedWarehouseId: actor.assignedWarehouseId ?? null,
    },
    db.customRoles,
  );
  const canBroadcastAll = actorEff.isExecutive;
  const scope = canBroadcastAll ? "ALL_AUTHORIZED" : "OWN_DEVICES";

  const eligible: AdminPushSubscription[] = [];
  const visibleOmittedItems: Array<{
    subscriptionId: string;
    deviceLabel: string;
    staffEmail: string;
    reason: string;
  }> = [];

  let revokedCount = 0;
  let envOrStoreMismatchCount = 0;
  let suspendedStaffCount = 0;
  let warehouseExcludedCount = 0;
  let permissionExcludedCount = 0;

  for (const sub of db.adminPushSubscriptions ?? []) {
    // Personal scope never inspects or leaks devices of other accounts
    if (!canBroadcastAll && sub.staffId !== actor.staffId) {
      continue;
    }

    if ((sub.storeId as string) !== "samba_pet" || sub.environment !== envTag) {
      envOrStoreMismatchCount += 1;
      visibleOmittedItems.push({
        subscriptionId: sub.id,
        deviceLabel: sub.deviceLabel,
        staffEmail: sub.staffEmail,
        reason: `Omitido: registrado en otro comercio o entorno (${sub.environment}).`,
      });
      continue;
    }

    if (!sub.active) {
      revokedCount += 1;
      visibleOmittedItems.push({
        subscriptionId: sub.id,
        deviceLabel: sub.deviceLabel,
        staffEmail: sub.staffEmail,
        reason: sub.revokedReason || "Omitido: suscripción desactivada o revocada.",
      });
      continue;
    }

    const ownerStaff = (db.staffAccounts ?? []).find((st) => st.id === sub.staffId);
    if (!ownerStaff || !ownerStaff.active) {
      suspendedStaffCount += 1;
      visibleOmittedItems.push({
        subscriptionId: sub.id,
        deviceLabel: sub.deviceLabel,
        staffEmail: sub.staffEmail,
        reason: "Omitido: cuenta de personal suspendida o inactiva.",
      });
      continue;
    }

    const targetEff = resolveEffectiveRolePermissions(
      {
        userId: ownerStaff.id,
        role: ownerStaff.role,
        baseRole: ownerStaff.role,
        customRoleId: ownerStaff.customRoleId ?? null,
        assignedWarehouseId: ownerStaff.assignedWarehouseId ?? null,
      },
      db.customRoles,
    );
    const canReceiveAdminAlerts =
      targetEff.isExecutive ||
      Boolean(targetEff.modulePermissions.orders?.includes("view")) ||
      Boolean(targetEff.modulePermissions.notifications?.includes("view"));

    if (!canReceiveAdminAlerts) {
      permissionExcludedCount += 1;
      visibleOmittedItems.push({
        subscriptionId: sub.id,
        deviceLabel: sub.deviceLabel,
        staffEmail: sub.staffEmail,
        reason: "Omitido: el rol del usuario ya no tiene permiso de notificaciones/pedidos.",
      });
      continue;
    }

    const reqWh = (actor.filterWarehouseId ?? "").trim();
    if (
      reqWh &&
      targetEff.allowedWarehouseIds.length > 0 &&
      !targetEff.allowedWarehouseIds.includes(reqWh)
    ) {
      warehouseExcludedCount += 1;
      visibleOmittedItems.push({
        subscriptionId: sub.id,
        deviceLabel: sub.deviceLabel,
        staffEmail: sub.staffEmail,
        reason: `Omitido: equipo asignado a otra bodega distinta de '${reqWh}'.`,
      });
      continue;
    }

    eligible.push(sub);
  }

  const omittedSummary: string[] = [];
  if (revokedCount > 0) {
    omittedSummary.push(`${revokedCount} instalación(es) revocada(s) o desactivada(s)`);
  }
  if (suspendedStaffCount > 0) {
    omittedSummary.push(`${suspendedStaffCount} cuenta(s) suspendida(s)`);
  }
  if (envOrStoreMismatchCount > 0) {
    omittedSummary.push(`${envOrStoreMismatchCount} de otro entorno o comercio`);
  }
  if (warehouseExcludedCount > 0) {
    omittedSummary.push(`${warehouseExcludedCount} fuera de la bodega seleccionada`);
  }
  if (permissionExcludedCount > 0) {
    omittedSummary.push(`${permissionExcludedCount} sin permiso vigente`);
  }

  const omittedCount =
    revokedCount +
    suspendedStaffCount +
    envOrStoreMismatchCount +
    warehouseExcludedCount +
    permissionExcludedCount;

  const buttonLabel =
    scope === "ALL_AUTHORIZED"
      ? `Probar en todos (${eligible.length})`
      : `Probar en mis equipos (${eligible.length})`;

  return {
    scope,
    buttonLabel,
    eligible,
    omittedCount,
    omittedSummary,
    visibleOmittedItems,
  };
}

function mapDeliveryToBatchItemOutcome(
  del: AdminPushDelivery,
  staffEmail: string,
): AdminPushBatchTestItemResult {
  if (del.status === "ACCEPTED_BY_PUSH_SERVICE" || del.status === "OPENED") {
    return {
      subscriptionId: del.subscriptionId,
      deliveryId: del.id,
      dedupeKey: del.dedupeKey,
      deviceLabel: del.deviceLabel,
      staffEmail,
      outcome: "ACCEPTED_BY_PROVIDER",
      outcomeLabel:
        del.status === "OPENED"
          ? "Abierto en el dispositivo"
          : "Aceptado por el proveedor",
      httpStatus: del.httpStatus,
      reason: null,
    };
  }
  if (del.transportUncertain) {
    return {
      subscriptionId: del.subscriptionId,
      deliveryId: del.id,
      dedupeKey: del.dedupeKey,
      deviceLabel: del.deviceLabel,
      staffEmail,
      outcome: "UNCERTAIN_TIMEOUT",
      outcomeLabel:
        del.status === "PENDING_RETRY"
          ? "Resultado incierto (timeout · pendiente de reintento)"
          : "Resultado incierto (timeout)",
      httpStatus: del.httpStatus,
      reason: del.lastErrorMasked,
    };
  }
  if (del.status === "PENDING_RETRY") {
    return {
      subscriptionId: del.subscriptionId,
      deliveryId: del.id,
      dedupeKey: del.dedupeKey,
      deviceLabel: del.deviceLabel,
      staffEmail,
      outcome: "PENDING_RETRY",
      outcomeLabel: "Pendiente de reintento",
      httpStatus: del.httpStatus,
      reason: del.lastErrorMasked,
    };
  }
  if (del.status === "PENDING") {
    return {
      subscriptionId: del.subscriptionId,
      deliveryId: del.id,
      dedupeKey: del.dedupeKey,
      deviceLabel: del.deviceLabel,
      staffEmail,
      outcome: "QUEUED",
      outcomeLabel: "En cola",
      httpStatus: del.httpStatus,
      reason: null,
    };
  }
  if (del.status === "REVOKED_SKIPPED") {
    return {
      subscriptionId: del.subscriptionId,
      deliveryId: del.id,
      dedupeKey: del.dedupeKey,
      deviceLabel: del.deviceLabel,
      staffEmail,
      outcome: "OMITTED",
      outcomeLabel: "Omitido con motivo",
      httpStatus: del.httpStatus,
      reason: del.lastErrorMasked,
    };
  }
  return {
    subscriptionId: del.subscriptionId,
    deliveryId: del.id,
    dedupeKey: del.dedupeKey,
    deviceLabel: del.deviceLabel,
    staffEmail,
    outcome: "FAILED",
    outcomeLabel: "Fallido",
    httpStatus: del.httpStatus,
    reason: del.lastErrorMasked,
  };
}

/**
 * Broadcasts a zero-commercial-effect test push ("Probar en todos (N)" / "Probar en mis equipos (N)")
 * to ALL eligible active installations simultaneously.
 * - Works even if the sender's current computer has NO local push subscription!
 * - Preserves `batchId` and `dedupeKey`s on retry / accidental double-tap with the same `testRequestId`,
 *   while creating a distinct new batch on a second intentional test.
 */
export async function sendBatchTestAdminPushAlerts(input: {
  actorStaffId: string;
  actorEmail: string;
  actorRole: UserRole;
  actorCustomRoleId?: string | null;
  actorWarehouseId?: string | null;
  testRequestId?: string;
  filterWarehouseId?: string | null;
  nowMs?: number;
}): Promise<AdminPushBatchTestReport> {
  const nowMs = input.nowMs ?? Date.now();
  const cleanReqId =
    (input.testRequestId ?? "")
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, "")
      .slice(0, 64) || `treq-${nowMs}-${crypto.randomUUID().slice(0, 8)}`;
  const batchId = `batch-${cleanReqId}`;
  const envTag = getPushEnvironmentTag();

  // Rate-limit new intentional test batches (idempotent retries of an existing batchId bypass rate-limit)
  const isRetryOfExistingBatch = commerceDb.read((db) =>
    (db.adminPushDeliveries ?? []).some((d) => d.batchId === batchId),
  );
  if (!isRetryOfExistingBatch) {
    const rate = checkEndpointRateLimit(`admin-push-batch-test:${input.actorStaffId}`, 20, 60_000);
    if (!rate.allowed) {
      throw new Error(
        `Límite de frecuencia de pruebas push alcanzado. Intenta nuevamente en ${rate.retryAfterSeconds}s.`,
      );
    }
  }

  const enqueuedMeta = await commerceDb.withTransaction((db, outbox) => {
    if (!Array.isArray(db.adminPushDeliveries)) db.adminPushDeliveries = [];
    const inspection = inspectAdminPushTestTargets(db, {
      staffId: input.actorStaffId,
      staffRole: input.actorRole,
      customRoleId: input.actorCustomRoleId ?? null,
      assignedWarehouseId: input.actorWarehouseId ?? null,
      filterWarehouseId: input.filterWarehouseId ?? null,
    });

    const nowIso = new Date(nowMs).toISOString();
    const deliveryIdsBySubId = new Map<string, { deliveryId: string; staffEmail: string }>();

    for (const sub of inspection.eligible) {
      const dedupeKey = `samba_pet:${envTag}:test_batch:${cleanReqId}:${sub.id}`;
      const existingDel = db.adminPushDeliveries.find((d) => d.dedupeKey === dedupeKey);
      if (existingDel) {
        deliveryIdsBySubId.set(sub.id, {
          deliveryId: existingDel.id,
          staffEmail: sub.staffEmail,
        });
        continue;
      }

      sub.lastTestedAt = nowIso;
      sub.updatedAt = nowIso;

      const endpointCheck = validateRecognizedPushEndpoint(sub.endpoint);
      const snapshot: AdminPushPayloadSnapshot = {
        title: "PRUEBA · Samba Pet Admin",
        body: "Venta simulada de alimento para perros · Sin cobro",
        tag: `spet-test-${cleanReqId}-${sub.id}`,
        targetUrl: "/admin?section=notifications",
        icon: "/brand/icon-512.png",
        badge: "/brand/apple-icon.png",
        orderId: null,
        orderNumber: null,
      };

      const del: AdminPushDelivery = {
        id: `pdel-test-${crypto.randomUUID().slice(0, 8)}`,
        dedupeKey,
        batchId,
        storeId: "samba_pet",
        environment: sub.environment,
        subscriptionId: sub.id,
        staffId: sub.staffId,
        deviceLabel: sub.deviceLabel,
        orderId: null,
        orderNumber: null,
        eventType: "TEST_ALERT",
        provider: "SYSTEM",
        status: "PENDING",
        attempts: 0,
        nextRetryAt: null,
        claimedBy: null,
        claimedUntil: null,
        transportUncertain: false,
        httpStatus: null,
        maskedEndpointHost: endpointCheck.maskedHost ?? "push-service",
        titlePreview: snapshot.title,
        hideAmountsApplied: sub.preferences.hideAmounts,
        payloadSnapshot: snapshot,
        lastErrorMasked: null,
        createdAt: nowIso,
        sentAt: null,
        openedAt: null,
      };

      db.adminPushDeliveries.unshift(del);
      deliveryIdsBySubId.set(sub.id, {
        deliveryId: del.id,
        staffEmail: sub.staffEmail,
      });
    }

    if (!isRetryOfExistingBatch) {
      outbox.audit({
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        action: "ADMIN_PUSH_BATCH_TEST_SENT",
        entityType: "AdminPushBatchTest",
        entityId: batchId,
        summary: `Prueba colectiva Web Push (${batchId}) solicitada por ${input.actorEmail}: ${inspection.eligible.length} equipo(s) elegible(s), ${inspection.omittedCount} omitido(s). Sin efectos comerciales.`,
      });
    }

    return {
      scope: inspection.scope,
      buttonLabel: inspection.buttonLabel,
      omittedCount: inspection.omittedCount,
      omittedSummary: inspection.omittedSummary,
      visibleOmittedItems: inspection.visibleOmittedItems,
      entries: Array.from(deliveryIdsBySubId.entries()).map(([subId, info]) => ({
        subId,
        ...info,
      })),
    };
  });

  if (enqueuedMeta.entries.length > 0) {
    await dispatchPendingAdminPushAlerts({ nowMs, maxBatch: Math.max(25, enqueuedMeta.entries.length + 5) });
  }

  return commerceDb.read((db) => {
    const results: AdminPushBatchTestItemResult[] = [];
    for (const entry of enqueuedMeta.entries) {
      const d = (db.adminPushDeliveries ?? []).find((x) => x.id === entry.deliveryId);
      if (d) {
        results.push(mapDeliveryToBatchItemOutcome(d, entry.staffEmail));
      }
    }
    for (const omitted of enqueuedMeta.visibleOmittedItems) {
      results.push({
        subscriptionId: omitted.subscriptionId,
        deliveryId: null,
        dedupeKey: null,
        deviceLabel: omitted.deviceLabel,
        staffEmail: omitted.staffEmail,
        outcome: "OMITTED",
        outcomeLabel: "Omitido con motivo",
        httpStatus: null,
        reason: omitted.reason,
      });
    }

    const acceptedCount = results.filter((r) => r.outcome === "ACCEPTED_BY_PROVIDER").length;
    const pendingRetryCount = results.filter(
      (r) => r.outcome === "PENDING_RETRY" || r.outcome === "UNCERTAIN_TIMEOUT",
    ).length;
    const failedCount = results.filter((r) => r.outcome === "FAILED").length;

    return {
      ok: enqueuedMeta.entries.length > 0 && failedCount < enqueuedMeta.entries.length,
      batchId,
      testRequestId: cleanReqId,
      testedAtIso: new Date(nowMs).toISOString(),
      testedAtBogota: formatBogotaTimestamp(nowMs),
      scope: enqueuedMeta.scope,
      buttonLabel: enqueuedMeta.buttonLabel,
      selectedCount: enqueuedMeta.entries.length,
      acceptedCount,
      pendingRetryCount,
      failedCount,
      omittedCount: enqueuedMeta.omittedCount,
      omittedSummary: enqueuedMeta.omittedSummary,
      results,
      emptyGuidance:
        enqueuedMeta.entries.length === 0
          ? "No hay equipos activos elegibles en este momento. Abre Samba Pet Admin desde el ícono instalado en tu iPhone (iOS 16.4+) o Android y pulsa «Activar en este dispositivo»."
          : null,
    };
  });
}

/**
 * Per-row single-installation test ("Probar solo en este equipo").
 * Strictly validates the target `subscriptionId` without mixing with the caller's browser fingerprint,
 * and NEVER substitutes another subscription if the target was revoked or expired.
 */
export async function sendTestAdminPushAlert(input: {
  subscriptionId: string;
  actorStaffId: string;
  actorEmail?: string;
  actorRole?: UserRole;
  isExecutive: boolean;
  testRequestId?: string;
  nowMs?: number;
}): Promise<{
  ok: boolean;
  batchId: string;
  status: AdminPushDelivery["status"];
  outcomeLabel: string;
  httpStatus: number | null;
  deviceLabel?: string;
  error?: string;
}> {
  const nowMs = input.nowMs ?? Date.now();
  const cleanReqId =
    (input.testRequestId ?? "")
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, "")
      .slice(0, 64) || `single-${nowMs}-${crypto.randomUUID().slice(0, 8)}`;
  const batchId = `batch-${cleanReqId}`;
  const envTag = getPushEnvironmentTag();

  const txOutcome = await commerceDb.withTransaction((db, outbox) => {
    const sub = (db.adminPushSubscriptions ?? []).find((s) => s.id === input.subscriptionId);
    if (!sub) {
      return {
        earlyReturn: true as const,
        deviceLabel: undefined,
        status: "FAILED" as const,
        error: "El identificador de equipo seleccionado no existe.",
      };
    }
    if (!input.isExecutive && sub.staffId !== input.actorStaffId) {
      throw new Error("No autorizado para enviar pruebas a dispositivos de otro usuario.");
    }
    if ((sub.storeId as string) !== "samba_pet" || sub.environment !== envTag) {
      return {
        earlyReturn: true as const,
        deviceLabel: sub.deviceLabel,
        status: "REVOKED_SKIPPED" as const,
        error: `Esta instalación pertenece a otro entorno (${sub.environment}) y no se sustituyó por otro equipo.`,
      };
    }
    if (!sub.active) {
      return {
        earlyReturn: true as const,
        deviceLabel: sub.deviceLabel,
        status: "REVOKED_SKIPPED" as const,
        error:
          sub.revokedReason ||
          `La suscripción de '${sub.deviceLabel}' fue revocada o caducó. Reactívala desde ese mismo equipo.`,
      };
    }

    const dedupeKey = `samba_pet:${sub.environment}:test_single:${cleanReqId}:${sub.id}`;
    if (!Array.isArray(db.adminPushDeliveries)) db.adminPushDeliveries = [];
    const existing = db.adminPushDeliveries.find((d) => d.dedupeKey === dedupeKey);
    if (existing) {
      return {
        earlyReturn: false as const,
        deliveryId: existing.id,
        deviceLabel: sub.deviceLabel,
      };
    }

    const nowIso = new Date(nowMs).toISOString();
    sub.lastTestedAt = nowIso;
    sub.updatedAt = nowIso;

    const endpointCheck = validateRecognizedPushEndpoint(sub.endpoint);
    const snapshot: AdminPushPayloadSnapshot = {
      title: "PRUEBA · Samba Pet Admin",
      body: "Venta simulada de alimento para perros · Sin cobro",
      tag: `spet-test-${cleanReqId}-${sub.id}`,
      targetUrl: "/admin?section=notifications",
      icon: "/brand/icon-512.png",
      badge: "/brand/apple-icon.png",
      orderId: null,
      orderNumber: null,
    };

    const del: AdminPushDelivery = {
      id: `pdel-test-${crypto.randomUUID().slice(0, 8)}`,
      dedupeKey,
      batchId,
      storeId: "samba_pet",
      environment: sub.environment,
      subscriptionId: sub.id,
      staffId: sub.staffId,
      deviceLabel: sub.deviceLabel,
      orderId: null,
      orderNumber: null,
      eventType: "TEST_ALERT",
      provider: "SYSTEM",
      status: "PENDING",
      attempts: 0,
      nextRetryAt: null,
      claimedBy: null,
      claimedUntil: null,
      transportUncertain: false,
      httpStatus: null,
      maskedEndpointHost: endpointCheck.maskedHost ?? "push-service",
      titlePreview: snapshot.title,
      hideAmountsApplied: sub.preferences.hideAmounts,
      payloadSnapshot: snapshot,
      lastErrorMasked: null,
      createdAt: nowIso,
      sentAt: null,
      openedAt: null,
    };
    db.adminPushDeliveries.unshift(del);

    outbox.audit({
      actorEmail: input.actorEmail ?? sub.staffEmail,
      actorRole: input.actorRole ?? sub.staffRole,
      action: "ADMIN_PUSH_SINGLE_TEST_SENT",
      entityType: "AdminPushSubscription",
      entityId: sub.id,
      summary: `Prueba individual Web Push (${batchId}) enviada solo a '${sub.deviceLabel}'. Sin efectos comerciales.`,
    });

    return {
      earlyReturn: false as const,
      deliveryId: del.id,
      deviceLabel: sub.deviceLabel,
    };
  });

  if (txOutcome.earlyReturn) {
    return {
      ok: false,
      batchId,
      status: txOutcome.status,
      outcomeLabel: txOutcome.status === "REVOKED_SKIPPED" ? "Omitido con motivo" : "Fallido",
      httpStatus: null,
      deviceLabel: txOutcome.deviceLabel,
      error: txOutcome.error,
    };
  }

  await dispatchPendingAdminPushAlerts({ nowMs });
  return commerceDb.read((db) => {
    const updated = (db.adminPushDeliveries ?? []).find((d) => d.id === txOutcome.deliveryId);
    const mapped = updated
      ? mapDeliveryToBatchItemOutcome(updated, input.actorEmail ?? "")
      : null;
    return {
      ok: updated?.status === "ACCEPTED_BY_PUSH_SERVICE",
      batchId,
      status: updated?.status ?? "FAILED",
      outcomeLabel: mapped?.outcomeLabel ?? "Fallido",
      httpStatus: updated?.httpStatus ?? null,
      deviceLabel: txOutcome.deviceLabel,
      error: updated?.lastErrorMasked ?? undefined,
    };
  });
}
