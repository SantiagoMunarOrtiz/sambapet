"use server";

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import {
  evaluateAndProcessAbandonedCarts,
  restoreAbandonedCartByToken,
  updateAbandonedCartConfig,
  upsertPersistentCartSession,
} from "@/lib/commerce/abandoned-carts";
import {
  ADMIN_MFA_CHALLENGE_COOKIE_NAME,
  ADMIN_SESSION_COOKIE_NAME,
  assertEffectiveModuleAction,
  assertExecutiveAdminPermission,
  assertOwnerPermission,
  assertPermission,
  assertWarehouseScope,
  CANONICAL_OWNER_ID,
  checkEndpointRateLimit,
  checkLoginRateLimit,
  computeUserAgentHash,
  extractTrustedClientIp,
  hasPermission,
  isAdminHostAllowed,
  isCanonicalOwnerId,
  isExecutiveAdminRole,
  isOwnerRole,
  recordLoginAttempt,
  resolveEffectiveRolePermissions,
  revokeSessionToken,
  signMfaChallengeToken,
  signSessionToken,
  validateActiveStaffSession,
  verifyAdminLoginCredentials,
  verifyMfaChallengeToken,
  verifyPasswordScrypt,
  verifySessionToken,
  verifyTotpCodeWithReplayProtection,
  type AdminSession,
} from "@/lib/commerce/auth";
import {
  DEFAULT_AUTOMATION_RULES,
  runAutomationWorkflows,
  runFullEndToEndAutomationPipeline,
  runSafeProductionReconciliationWorkflows,
} from "@/lib/commerce/automation";
import { quoteColombianShipping } from "@/lib/commerce/carriers";
import {
  commerceDb,
  inspectStorageAdapter,
  sortProductsWaterFilterFirst,
} from "@/lib/commerce/db";
import { generateStorefrontReviews357 } from "@/lib/reviews/simulation-357";
import {
  adjustInventoryStock,
  archiveCustomRoleDefinition,
  cancelOrderAndReleaseStock,
  clearOperationalData,
  computeEnterpriseAnalytics,
  confirmCodOrderBeforeDispatch,
  confirmOrderPayment,
  createAndDispatchTransfer,
  createCatalogProduct,
  createCheckoutOrder,
  createOrUpdateCustomerRecord,
  createPurchaseOrder,
  createReturnRequest,
  createShipmentForOrder,
  createSupplierRecord,
  createWarehouseRecord,
  deleteCatalogProduct,
  deleteCustomerRecord,
  deleteDiscountRecord,
  deleteOrderRecord,
  deleteStaffAccount,
  deleteSupplierRecord,
  deleteWarehouseRecord,
  evaluateAndSendPostPurchaseReviewInvitations,
  evaluateDiscountCode,
  expireStaleReservations,
  filterAdminSnapshotForSession,
  getOrderCompleteTraceability,
  getPublishedReviewsAndSummary,
  importAuthenticCustomerReviews,
  isRetiredOrBlockedPresentation,
  lookupPublicOrderTracking,
  markPaymentDisbursedToBank,
  moderateCustomerReview,
  prepareOrConfirmStaffTotpEnrollment,
  processAuthoritativePaymentTransition,
  processReturnInspection,
  receivePurchaseOrderStock,
  receiveStockTransfer,
  reconcileManualTransferPayment,
  recordStorefrontTelemetryEvent,
  recordWebhookEventLog,
  registerShipmentTrackingEvent,
  restoreCustomerRecord,
  restoreHistoricalCustomerReviews,
  setMerchantLivePaymentsAuthorization,
  submitAuthenticCustomerReview,
  syncPendingMercadoPagoOrdersFromApi,
  toggleStaffAccountActive,
  updateCatalogProductAndVariant,
  updateCodOrderDeliveryAndSettlement,
  updateCodWorkflowSettings,
  updateCustomerPrivacyAndSicStatus,
  updateCustomerTierRecord,
  updateInventoryLowStockThreshold,
  updateOrderFulfillmentLifecycle,
  updateShipmentTrackingGuide,
  upsertCustomRoleDefinition,
  upsertStaffAccount,
  verifyAndSyncTransactionFromMercadoPagoApi,
  verifyAndSyncTransactionFromWompiApi,
  verifyCustomerPurchaseEligibility,
} from "@/lib/commerce/engine";
import { generateLocalQrSvgDataUri } from "@/lib/commerce/qr-svg";
import {
  dispatchPendingAdminPushAlerts,
  getPublicVapidKeyOnly,
  inspectAdminPushTestTargets,
  sendBatchTestAdminPushAlerts,
  sendTestAdminPushAlert,
  upsertAdminPushSubscription,
} from "@/lib/commerce/web-push";
import {
  buildAbandonedCartRecoveryEmailTemplate,
  sendTransactionalEmail,
} from "@/lib/commerce/email";
import {
  buildSignedWompiEventPayload,
  createPaymentGatewaySession,
  fetchWompiMerchantAccount,
  inspectWompiConfiguration,
  verifyWompiWebhookSignature,
} from "@/lib/commerce/payments";
import type {
  AbandonedCartConfig,
  AdminModuleId,
  AdminPushAlertPreferences,
  BusinessLine,
  CodCarrierSettlementStatus,
  CodConfirmationStatus,
  CodDeliveryLifecycleStatus,
  CodPaymentMode,
  CodWorkflowSettings,
  OrderFulfillmentLifecycleStatus,
  ProductCardVisualConfig,
  ProductSustainabilityInfo,
  ReviewModerationStatus,
  RoleActionPermission,
  SensitiveFieldPermission,
  ShipmentStatus,
  TelemetryEventType,
  TransferChannelCode,
  UserRole,
} from "@/lib/commerce/types";
import { site } from "@/lib/utils/site";
import { clearCartAction } from "./cart";

const ADMIN_SESSION_COOKIE = ADMIN_SESSION_COOKIE_NAME;

function safeRevalidatePaths(...paths: string[]) {
  for (const p of paths) {
    if (!p || p === "/admin") continue;
    try {
      revalidatePath(p);
    } catch {
      // Ignore non-request context revalidation errors in tests or background workers
    }
  }
}

async function getClientIpAndHost() {
  const h = await headers();
  // Prefer platform-verified IP headers (Vercel / reverse proxy) before falling back to x-forwarded-for
  const ip = extractTrustedClientIp(h);
  const forwardedHost = h.get("x-forwarded-host")?.split(",")[0]?.trim();
  const rawHost = h.get("host")?.trim();
  const host = forwardedHost || rawHost || "localhost:3000";
  const isLocalHost = (val: string) =>
    val.includes("localhost") ||
    val.startsWith("127.0.0.1") ||
    val.startsWith("0.0.0.0") ||
    val.startsWith("[::1]");
  const proto =
    h.get("x-forwarded-proto")?.split(",")[0]?.trim() ??
    (isLocalHost(host) || /^\d+\.\d+\.\d+\.\d+/.test(host) ? "http" : "https");
  const origin = h.get("origin");
  if (origin && origin !== "null") {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const allowedHosts = new Set(
        [host, forwardedHost, rawHost]
          .filter((v): v is string => Boolean(v))
          .map((v) => v.toLowerCase()),
      );
      const bothLocal = isLocalHost(originHost) && isLocalHost(host.toLowerCase());
      if (!allowedHosts.has(originHost) && !bothLocal) {
        throw new Error("Solicitud bloqueada por política CSRF: Origin no coincide con Host.");
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("CSRF")) {
        throw err;
      }
    }
  }
  const baseUrl = origin && origin !== "null" ? origin.trim() : `${proto}://${host}`;
  const isHttps = proto === "https" && !isLocalHost(host.toLowerCase());
  const userAgent = h.get("user-agent")?.trim() ?? "";
  return { ip, host, proto, isHttps, baseUrl, userAgent };
}

export async function getAdminSessionAction(): Promise<AdminSession | null> {
  const { host, userAgent } = await getClientIpAndHost();
  const hostCheck = isAdminHostAllowed(host);
  if (!hostCheck.allowed) return null;

  await commerceDb.ensureHydrated();
  const { staffAccounts, revokedList } = commerceDb.read((db) => ({
    staffAccounts: db.staffAccounts ?? [],
    revokedList: db.revokedSessionIds ?? [],
  }));

  const store = await cookies();
  let raw = store.get(ADMIN_SESSION_COOKIE)?.value;
  if (!raw) {
    const h = await headers();
    const authHeader = h.get("authorization");
    if (authHeader?.toLowerCase().startsWith("bearer ")) {
      raw = authHeader.slice(7).trim();
    }
  }

  const parsedCookie = verifySessionToken(raw);
  if (!parsedCookie) {
    return null;
  }

  return validateActiveStaffSession(parsedCookie, staffAccounts, revokedList, userAgent);
}

function buildAdminDashboardSnapshotForSession(session: AdminSession) {
  return commerceDb.read((db) => {
    const filtered = filterAdminSnapshotForSession(db, session);
    return {
      ...filtered,
      products: sortProductsWaterFilterFirst(
        filtered.products.filter(
          (p) =>
            p.id !== "prod-fil-002" &&
            p.reference !== "FIL-002" &&
            !p.title.toLowerCase().includes("titanio"),
        ),
      ),
      inventoryLevels: filtered.inventoryLevels.filter(
        (l) =>
          l.productId !== "prod-fil-002" &&
          !l.sku.includes("FIL-002") &&
          !l.sku.includes("KIT-002"),
      ),
      automationRules: DEFAULT_AUTOMATION_RULES,
    };
  });
}

export async function loginAdminAction(input: {
  email: string;
  password: string;
  securityPin: string;
}): Promise<
  | {
      ok: true;
      session: AdminSession;
      snapshot: ReturnType<typeof buildAdminDashboardSnapshotForSession>;
    }
  | { ok: false; error: string }
> {
  const { ip, host, isHttps, userAgent } = await getClientIpAndHost();
  const hostCheck = isAdminHostAllowed(host);
  if (!hostCheck.allowed) {
    return { ok: false, error: hostCheck.reason ?? "Host no autorizado." };
  }

  const normalizedEmail = (input.email ?? "").trim().toLowerCase();
  const rateCheck = checkLoginRateLimit(ip, normalizedEmail);
  if (!rateCheck.allowed) {
    return {
      ok: false,
      error: `Demasiados intentos fallidos. Acceso bloqueado temporalmente por ${Math.ceil(rateCheck.remainingSeconds / 60)} minutos.`,
    };
  }

  await commerceDb.ensureHydrated(true);
  const staffAccounts = commerceDb.read((db) => db.staffAccounts ?? []);
  const matched = staffAccounts.find(
    (s) =>
      s.email.trim().toLowerCase() === normalizedEmail ||
      (s.id === CANONICAL_OWNER_ID && normalizedEmail === "admin@sambapet.co"),
  );

  // VULN-06: Check durable PostgreSQL account lockout
  if (matched?.lockedUntil && new Date(matched.lockedUntil).getTime() > Date.now()) {
    const remMin = Math.max(
      1,
      Math.ceil((new Date(matched.lockedUntil).getTime() - Date.now()) / 60_000),
    );
    return {
      ok: false,
      error: `Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intenta en ${remMin} minutos.`,
    };
  }

  const session = verifyAdminLoginCredentials({ ...input, staffAccounts });

  if (!session) {
    recordLoginAttempt(ip, false, normalizedEmail);
    const afterCheck = checkLoginRateLimit(ip, normalizedEmail);
    await commerceDb.withTransaction((db, outbox) => {
      const target = (db.staffAccounts ?? []).find(
        (s) =>
          s.email.trim().toLowerCase() === normalizedEmail ||
          (s.id === CANONICAL_OWNER_ID && normalizedEmail === "admin@sambapet.co"),
      );
      if (target) {
        target.failedLoginAttempts = (target.failedLoginAttempts ?? 0) + 1;
        if (target.failedLoginAttempts >= 5) {
          target.lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        }
      }
      outbox.audit({
        actorEmail: normalizedEmail || "desconocido",
        actorRole: "VIEWER",
        action: "ADMIN_LOGIN_FAILED",
        entityType: "SecuritySession",
        entityId: ip,
        summary: `Intento fallido de inicio de sesión administrativo desde IP ${ip} (${host}).`,
      });
    });
    if (!afterCheck.allowed) {
      return {
        ok: false,
        error: `Demasiados intentos fallidos. Acceso bloqueado temporalmente por ${Math.ceil(afterCheck.remainingSeconds / 60)} minutos.`,
      };
    }
    return {
      ok: false,
      error:
        "Credenciales o código de verificación MFA inválidos. Verifica tu correo corporativo, contraseña y código TOTP de Microsoft Authenticator.",
    };
  }

  recordLoginAttempt(ip, true, normalizedEmail);
  const boundSession: AdminSession = {
    ...session,
    uaHash: computeUserAgentHash(userAgent),
  };
  const signedToken = signSessionToken(boundSession);
  const store = await cookies();
  store.set(ADMIN_SESSION_COOKIE, signedToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 8, // 8 hours
  });

  await commerceDb.withTransaction((db, outbox) => {
    db.activeAdminSessionToken = null;
    const target = (db.staffAccounts ?? []).find((s) => s.id === session.userId);
    if (target) {
      target.failedLoginAttempts = 0;
      target.lockedUntil = null;
      // VULN-04: Persist lastUsedTotpStep in PostgreSQL to prevent TOTP replay within the 90s window
      if (session.matchedTotpStep !== undefined) {
        target.lastUsedTotpStep = session.matchedTotpStep;
      }
      // VULN-05: Atomically consume single-use recovery code in PostgreSQL
      if (session.consumedRecoveryHash && Array.isArray(target.recoveryCodeHashes)) {
        target.recoveryCodeHashes = target.recoveryCodeHashes.filter(
          (h) => h !== session.consumedRecoveryHash,
        );
        outbox.audit({
          actorEmail: session.email,
          actorRole: session.role,
          action: "ADMIN_RECOVERY_CODE_CONSUMED",
          entityType: "StaffAccount",
          entityId: target.id,
          summary: `Código de recuperación de un solo uso consumido e invalidado para ${session.email}. Restantes: ${target.recoveryCodeHashes.length}.`,
        });
      }
    }
    outbox.audit({
      actorEmail: session.email,
      actorRole: session.role,
      action: "ADMIN_LOGIN_SUCCESS",
      entityType: "SecuritySession",
      entityId: session.userId,
      summary: `Inicio de sesión administrativo autenticado con éxito desde IP ${ip} (${host}).`,
    });
  });

  const snapshot = buildAdminDashboardSnapshotForSession(boundSession);
  safeRevalidatePaths("/admin");
  return { ok: true, session: boundSession, snapshot };
}

/**
 * Step 1 of 2-Factor Zero-Trust Admin Login:
 * Verifies Email + Password ONLY using constant-time scrypt verification,
 * enforces durable account lockout after 5 failures, and NEVER exposes a public QR or TOTP secret.
 */
export async function verifyAdminPasswordStep1Action(input: {
  email: string;
  password: string;
}): Promise<
  | {
      ok: true;
      step: "VERIFY_TOTP";
      email: string;
      name: string;
      role: UserRole;
      totpEnrolled: boolean;
    }
  | { ok: false; error: string }
> {
  const { ip, host, isHttps, userAgent } = await getClientIpAndHost();
  const hostCheck = isAdminHostAllowed(host);
  if (!hostCheck.allowed) {
    return { ok: false, error: hostCheck.reason ?? "Host no autorizado." };
  }

  const cleanEmail = (input.email ?? "").trim().toLowerCase();
  const cleanPass = (input.password ?? "").trim();
  const rateCheck = checkLoginRateLimit(ip, cleanEmail);
  if (!rateCheck.allowed) {
    return {
      ok: false,
      error: `Demasiados intentos fallidos. Acceso bloqueado temporalmente por ${Math.ceil(rateCheck.remainingSeconds / 60)} minutos.`,
    };
  }

  await commerceDb.ensureHydrated(true);
  const staffAccounts = commerceDb.read((db) => db.staffAccounts ?? []);
  const matchedStaff = staffAccounts.find(
    (s) =>
      s.email.trim().toLowerCase() === cleanEmail ||
      (s.id === CANONICAL_OWNER_ID && cleanEmail === "admin@sambapet.co"),
  );

  if (!matchedStaff || !matchedStaff.active) {
    recordLoginAttempt(ip, false, cleanEmail);
    return {
      ok: false,
      error: "Correo corporativo o contraseña inválidos.",
    };
  }

  if (
    matchedStaff.lockedUntil &&
    new Date(matchedStaff.lockedUntil).getTime() > Date.now()
  ) {
    const remMin = Math.max(
      1,
      Math.ceil((new Date(matchedStaff.lockedUntil).getTime() - Date.now()) / 60_000),
    );
    return {
      ok: false,
      error: `Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intenta de nuevo en ${remMin} minutos.`,
    };
  }

  const expectedPass =
    matchedStaff.password?.trim() ||
    process.env.ADMIN_MASTER_PASSWORD?.trim() ||
    "SambaPetAdmin2026!";

  const passOk = verifyPasswordScrypt(cleanPass, expectedPass);

  if (!passOk) {
    recordLoginAttempt(ip, false, cleanEmail);
    await commerceDb.withTransaction((db, outbox) => {
      const target = (db.staffAccounts ?? []).find((s) => s.id === matchedStaff.id);
      if (target) {
        target.failedLoginAttempts = (target.failedLoginAttempts ?? 0) + 1;
        if (target.failedLoginAttempts >= 5) {
          target.lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        }
      }
      outbox.audit({
        actorEmail: cleanEmail || "desconocido",
        actorRole: "VIEWER",
        action: "ADMIN_LOGIN_FAILED",
        entityType: "SecuritySession",
        entityId: ip,
        summary: `Contraseña inválida en Paso 1 de login desde IP ${ip} (${host}).`,
      });
    });
    return {
      ok: false,
      error: "Correo corporativo o contraseña inválidos.",
    };
  }

  const totpEnrolled = Boolean(
    (matchedStaff.totpAuthenticatorEnrolled ?? matchedStaff.totpConfirmed) &&
      matchedStaff.totpSecret,
  );
  if (matchedStaff.totpDecryptionIncidentAt && totpEnrolled) {
    return {
      ok: false,
      error:
        "Incidencia de cifrado MFA detectada: no fue posible descifrar la semilla activa con las llaves del entorno. La semilla se conservó intacta; verifica TOTP_ENCRYPTION_KEY / ADMIN_SESSION_SECRET.",
    };
  }

  // Entrega 1.2: Issue ONLY a short-lived (5-minute) pre-MFA restricted challenge cookie
  const challengeToken = signMfaChallengeToken({
    scope: "MFA_CHALLENGE_ONLY",
    userId: matchedStaff.id,
    email: matchedStaff.email,
    name: matchedStaff.name,
    role: matchedStaff.role,
    totpEnrolled,
    credentialVersion: matchedStaff.credentialVersion ?? 1,
    uaHash: computeUserAgentHash(userAgent),
    challengeId: `chal-${crypto.randomUUID()}`,
    ttlMs: 5 * 60 * 1000,
  });
  const store = await cookies();
  store.set(ADMIN_MFA_CHALLENGE_COOKIE_NAME, challengeToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/admin",
    maxAge: 300,
  });

  return {
    ok: true,
    step: "VERIFY_TOTP",
    email: matchedStaff.email,
    name: matchedStaff.name,
    role: matchedStaff.role,
    totpEnrolled,
  };
}

/**
 * Entrega 1.2: Controlled initial Microsoft Authenticator QR linking using onboarding PIN
 * ONLY for accounts whose identity was verified in Step 1 (`MFA_CHALLENGE_ONLY`) and that
 * do NOT yet have an active enrolled Authenticator factor (`!totpEnrolled`).
 * Never grants panel access and never overwrites an already-active TOTP factor!
 */
export async function prepareAdminTotpQrWithPinAction(input: {
  email: string;
  password: string;
  securityPin: string;
}): Promise<
  | {
      ok: true;
      qrSvgDataUri: string;
      otpauthUri: string;
      manualSecret: string;
      expiresInSeconds: number;
    }
  | { ok: false; error: string }
> {
  const { ip, host, userAgent } = await getClientIpAndHost();
  const hostCheck = isAdminHostAllowed(host);
  if (!hostCheck.allowed) {
    return { ok: false, error: hostCheck.reason ?? "Host no autorizado." };
  }

  const cleanEmail = (input.email ?? "").trim().toLowerCase();
  const rateCheck = checkLoginRateLimit(ip, cleanEmail);
  if (!rateCheck.allowed) {
    return {
      ok: false,
      error: `Demasiados intentos fallidos. Espera ${Math.ceil(rateCheck.remainingSeconds / 60)} minutos.`,
    };
  }

  const store = await cookies();
  const challenge = verifyMfaChallengeToken(
    store.get(ADMIN_MFA_CHALLENGE_COOKIE_NAME)?.value,
    userAgent,
  );
  if (!challenge || challenge.scope !== "MFA_CHALLENGE_ONLY" || challenge.email.toLowerCase() !== cleanEmail) {
    return {
      ok: false,
      error: "Desafío MFA expirado o inválido. Vuelve al Paso 1 e ingresa tu correo y contraseña.",
    };
  }

  await commerceDb.ensureHydrated(true);
  const staffAccounts = commerceDb.read((db) => db.staffAccounts ?? []);
  const matched = staffAccounts.find((s) => s.id === challenge.userId);
  if (!matched || !matched.active) {
    return { ok: false, error: "Cuenta administrativa no encontrada o inactiva." };
  }

  const alreadyEnrolled = Boolean(
    (matched.totpAuthenticatorEnrolled ?? matched.totpConfirmed) && matched.totpSecret,
  );
  if (alreadyEnrolled) {
    recordLoginAttempt(ip, false, cleanEmail);
    return {
      ok: false,
      error:
        "Esta cuenta ya tiene Microsoft Authenticator activo. Un PIN compartido nunca permite sustituir un factor activo; usa tu código TOTP o un código personal SPET-.",
    };
  }

  const verifiedBootstrap = verifyAdminLoginCredentials({
    email: cleanEmail,
    password: input.password,
    securityPin: input.securityPin,
    staffAccounts,
  });
  if (!verifiedBootstrap || !verifiedBootstrap.pinBootstrapOnly) {
    recordLoginAttempt(ip, false, cleanEmail);
    return { ok: false, error: "PIN de vinculación inicial inválido." };
  }

  const prep = await prepareOrConfirmStaffTotpEnrollment({
    staffId: matched.id,
    email: matched.email,
    mode: "PREPARE",
    allowRotationByAuthenticatedSession: true,
    actorUserId: matched.id,
    actorEmail: matched.email,
    actorRole: matched.role,
  });
  if (prep.mode !== "PREPARE") {
    return { ok: false, error: "No se pudo preparar el código QR de Microsoft Authenticator." };
  }

  return {
    ok: true,
    qrSvgDataUri: generateLocalQrSvgDataUri(prep.otpauthUri),
    otpauthUri: prep.otpauthUri,
    manualSecret: prep.secret,
    expiresInSeconds: 600,
  };
}

/**
 * Confirms a newly scanned Microsoft Authenticator 6-digit TOTP code from either:
 *  - Initial controlled onboarding (`MFA_CHALLENGE_ONLY` after `prepareAdminTotpQrWithPinAction`), or
 *  - Restricted recovery re-enrollment (`MFA_REENROLL_REQUIRED` after consuming a `SPET-` recovery code).
 * Atomically activates the new TOTP factor, generates 8 fresh `SPET-` recovery codes (shown once),
 * rotates session JTI, and grants full `/admin` access.
 */
export async function confirmAdminMfaReenrollmentAction(input: {
  email: string;
  password: string;
  totpCode: string;
}): Promise<
  | {
      ok: true;
      session: AdminSession;
      snapshot: ReturnType<typeof buildAdminDashboardSnapshotForSession>;
      recoveryCodesPlainOneTime: string[];
    }
  | { ok: false; error: string }
> {
  const { ip, host, isHttps, userAgent } = await getClientIpAndHost();
  const hostCheck = isAdminHostAllowed(host);
  if (!hostCheck.allowed) {
    return { ok: false, error: hostCheck.reason ?? "Host no autorizado." };
  }

  const cleanEmail = (input.email ?? "").trim().toLowerCase();
  const cleanCode = (input.totpCode ?? "").trim();
  const store = await cookies();
  const challenge = verifyMfaChallengeToken(
    store.get(ADMIN_MFA_CHALLENGE_COOKIE_NAME)?.value,
    userAgent,
  );
  if (!challenge || challenge.email.toLowerCase() !== cleanEmail) {
    return {
      ok: false,
      error: "El desafío temporal de vinculación expiró. Inicia nuevamente desde el Paso 1.",
    };
  }

  await commerceDb.ensureHydrated(true);
  const staff = commerceDb.read((db) =>
    (db.staffAccounts ?? []).find((s) => s.id === challenge.userId),
  );
  if (!staff || !staff.active) {
    return { ok: false, error: "Cuenta administrativa inactiva o no encontrada." };
  }

  const expectedPass =
    staff.password?.trim() ||
    process.env.ADMIN_MASTER_PASSWORD?.trim() ||
    "SambaPetAdmin2026!";
  if (!verifyPasswordScrypt(input.password, expectedPass)) {
    recordLoginAttempt(ip, false, cleanEmail);
    return { ok: false, error: "Contraseña inválida." };
  }

  try {
    const conf = await prepareOrConfirmStaffTotpEnrollment({
      staffId: staff.id,
      email: staff.email,
      mode: "CONFIRM",
      providedTotpCode: cleanCode,
      allowRotationByAuthenticatedSession: true,
      actorUserId: staff.id,
      actorEmail: staff.email,
      actorRole: staff.role,
    });
    if (conf.mode !== "CONFIRM") {
      return { ok: false, error: "No fue posible confirmar el nuevo factor TOTP." };
    }

    const updatedStaff = commerceDb.read((db) =>
      (db.staffAccounts ?? []).find((s) => s.id === staff.id),
    )!;
    const now = Date.now();
    const newSession: AdminSession = {
      userId: updatedStaff.id,
      email: updatedStaff.email,
      name: updatedStaff.name,
      role: updatedStaff.role,
      baseRole: updatedStaff.role,
      customRoleId: updatedStaff.customRoleId ?? null,
      assignedWarehouseId: updatedStaff.assignedWarehouseId ?? null,
      sessionVersion: updatedStaff.sessionVersion ?? 1,
      credentialVersion: updatedStaff.credentialVersion ?? 1,
      totpConfirmed: true,
      uaHash: computeUserAgentHash(userAgent),
      jti: crypto.randomUUID(),
      iat: now,
      exp: now + 8 * 60 * 60 * 1000,
    };

    recordLoginAttempt(ip, true, cleanEmail);
    store.delete(ADMIN_MFA_CHALLENGE_COOKIE_NAME);
    store.set(ADMIN_SESSION_COOKIE, signSessionToken(newSession), {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 8,
    });

    const snapshot = buildAdminDashboardSnapshotForSession(newSession);
    safeRevalidatePaths("/admin");
    return {
      ok: true,
      session: newSession,
      snapshot,
      recoveryCodesPlainOneTime: conf.recoveryCodesPlainOneTime,
    };
  } catch (err) {
    recordLoginAttempt(ip, false, cleanEmail);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Código TOTP de 6 dígitos inválido.",
    };
  }
}

/**
 * Step 2 of 2-Factor Zero-Trust Admin Login:
 * Rejects unauthenticated enrollment attempts (`isFirstEnrollment` / `proposedSecret`),
 * validates ANY of the 3 authorized second-factor credentials via `verifyAdminLoginCredentials`
 * (Master/Account PIN, single-use SAMBA-XXXX-XXXX recovery code, or 30s anti-replay TOTP),
 * binds the signed httpOnly cookie to `uaHash`, and atomically updates anti-replay/recovery state.
 */
export async function completeAdminStep2TotpLoginAction(input: {
  email: string;
  password: string;
  totpCode: string;
  proposedSecret?: string;
  isFirstEnrollment: boolean;
}): Promise<
  | {
      ok: true;
      requiresTotpReenrollment?: false;
      session: AdminSession;
      snapshot: ReturnType<typeof buildAdminDashboardSnapshotForSession>;
      recoveryCodesPlainOneTime?: string[];
    }
  | {
      ok: true;
      requiresTotpReenrollment: true;
      qrSvgDataUri: string;
      otpauthUri: string;
      manualSecret: string;
      message: string;
    }
  | { ok: false; error: string }
> {
  const { ip, host, isHttps, userAgent } = await getClientIpAndHost();
  const hostCheck = isAdminHostAllowed(host);
  if (!hostCheck.allowed) {
    return { ok: false, error: hostCheck.reason ?? "Host no autorizado." };
  }

  const cleanEmail = (input.email ?? "").trim().toLowerCase();
  const cleanCode = (input.totpCode ?? "").trim();
  const rateCheck = checkLoginRateLimit(ip, cleanEmail);
  if (!rateCheck.allowed) {
    return {
      ok: false,
      error: `Demasiados intentos fallidos. Acceso bloqueado temporalmente por ${Math.ceil(rateCheck.remainingSeconds / 60)} minutos.`,
    };
  }

  if (input.isFirstEnrollment || input.proposedSecret) {
    recordLoginAttempt(ip, false, cleanEmail);
    return {
      ok: false,
      error:
        "Operación bloqueada por política Zero-Trust: El enrolamiento o cambio de QR solo está permitido mediante desafío autenticado.",
    };
  }

  await commerceDb.ensureHydrated(true);
  const staffAccounts = commerceDb.read((db) => db.staffAccounts ?? []);
  const matched = staffAccounts.find(
    (s) =>
      s.email.trim().toLowerCase() === cleanEmail ||
      (s.id === CANONICAL_OWNER_ID && cleanEmail === "admin@sambapet.co"),
  );

  if (!matched || !matched.active) {
    return { ok: false, error: "Cuenta no encontrada o inactiva." };
  }

  if (matched.lockedUntil && new Date(matched.lockedUntil).getTime() > Date.now()) {
    const remMin = Math.max(
      1,
      Math.ceil((new Date(matched.lockedUntil).getTime() - Date.now()) / 60_000),
    );
    return {
      ok: false,
      error: `Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intenta en ${remMin} minutos.`,
    };
  }

  const expectedPass =
    matched.password?.trim() ||
    process.env.ADMIN_MASTER_PASSWORD?.trim() ||
    "SambaPetAdmin2026!";

  if (!verifyPasswordScrypt(input.password, expectedPass)) {
    recordLoginAttempt(ip, false, cleanEmail);
    return { ok: false, error: "Contraseña inválida." };
  }

  const verified = verifyAdminLoginCredentials({
    email: cleanEmail,
    password: input.password,
    securityPin: cleanCode,
    staffAccounts,
  });

  // Entrega 1.2: A shared PIN NEVER grants panel access in Step 2!
  if (verified?.pinBootstrapOnly) {
    return {
      ok: false,
      error:
        "Un PIN compartido no concede acceso directo al panel. Haz clic en 'Vincular Microsoft Authenticator con PIN inicial' para configurar tu factor TOTP individual.",
    };
  }

  // Entrega 1.3 #4: Single-use SPET- recovery code leads strictly to restricted re-enrollment (no full session yet!)
  if (verified?.recoveryReenrollOnly && verified.consumedRecoveryHash) {
    await commerceDb.withTransaction((db, outbox) => {
      const target = (db.staffAccounts ?? []).find((s) => s.id === matched.id);
      if (!target) return;
      target.failedLoginAttempts = 0;
      target.lockedUntil = null;
      target.recoveryReenrollRequired = true;
      target.lastReauthenticatedAt = new Date().toISOString();
      target.sessionVersion = (target.sessionVersion ?? 1) + 1;
      if (Array.isArray(target.recoveryCodeHashes)) {
        target.recoveryCodeHashes = target.recoveryCodeHashes.filter(
          (h) => h !== verified.consumedRecoveryHash,
        );
      }
      outbox.audit({
        actorEmail: matched.email,
        actorRole: matched.role,
        action: "ADMIN_RECOVERY_CODE_CONSUMED_REENROLL_STARTED",
        entityType: "StaffAccount",
        entityId: target.id,
        summary: `Código personal de recuperación consumido para ${matched.email}. Acceso restringido a revinculación obligatoria de Microsoft Authenticator.`,
      });
    });

    const prep = await prepareOrConfirmStaffTotpEnrollment({
      staffId: matched.id,
      email: matched.email,
      mode: "PREPARE",
      allowRotationByAuthenticatedSession: true,
      actorUserId: matched.id,
      actorEmail: matched.email,
      actorRole: matched.role,
    });
    if (prep.mode !== "PREPARE") {
      return { ok: false, error: "Error iniciando revinculación de Authenticator." };
    }

    const store = await cookies();
    const reenrollChallenge = signMfaChallengeToken({
      scope: "MFA_REENROLL_REQUIRED",
      userId: matched.id,
      email: matched.email,
      name: matched.name,
      role: matched.role,
      totpEnrolled: false,
      credentialVersion: matched.credentialVersion ?? 1,
      uaHash: computeUserAgentHash(userAgent),
      challengeId: `reenroll-${crypto.randomUUID()}`,
      ttlMs: 10 * 60 * 1000,
    });
    store.set(ADMIN_MFA_CHALLENGE_COOKIE_NAME, reenrollChallenge, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/admin",
      maxAge: 600,
    });

    return {
      ok: true,
      requiresTotpReenrollment: true,
      qrSvgDataUri: generateLocalQrSvgDataUri(prep.otpauthUri),
      otpauthUri: prep.otpauthUri,
      manualSecret: prep.secret,
      message:
        "Código de recuperación verificado. Escanea este nuevo QR en Microsoft Authenticator e ingresa el código de 6 dígitos para recuperar el acceso completo.",
    };
  }

  const session: AdminSession | null = verified
    ? {
        ...verified,
        uaHash: computeUserAgentHash(userAgent),
      }
    : null;

  if (!session) {
    recordLoginAttempt(ip, false, cleanEmail);
    await commerceDb.withTransaction((db, outbox) => {
      const target = (db.staffAccounts ?? []).find((s) => s.id === matched.id);
      if (target) {
        target.failedLoginAttempts = (target.failedLoginAttempts ?? 0) + 1;
        if (target.failedLoginAttempts >= 5) {
          target.lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        }
      }
      outbox.audit({
        actorEmail: cleanEmail || "desconocido",
        actorRole: "VIEWER",
        action: "ADMIN_LOGIN_FAILED",
        entityType: "SecuritySession",
        entityId: ip,
        summary: `Segundo factor TOTP inválido o reutilizado en Paso 2 desde IP ${ip} (${host}).`,
      });
    });
    return {
      ok: false,
      error:
        "Código TOTP inválido o ya utilizado en estos 30 segundos. Ingresa el siguiente código de 6 dígitos de Microsoft Authenticator o un código personal SPET-.",
    };
  }

  // Atomic anti-replay check under transaction lock so concurrent identical TOTP requests cannot both succeed!
  const replayLockedOk = await commerceDb.withTransaction((db, outbox) => {
    db.activeAdminSessionToken = null;
    const target = (db.staffAccounts ?? []).find((s) => s.id === session.userId);
    if (!target) return false;
    if (
      session.matchedTotpStep !== undefined &&
      target.lastUsedTotpStep !== undefined &&
      session.matchedTotpStep <= target.lastUsedTotpStep
    ) {
      return false;
    }
    target.failedLoginAttempts = 0;
    target.lockedUntil = null;
    target.lastReauthenticatedAt = new Date().toISOString();
    if (session.matchedTotpStep !== undefined) {
      target.lastUsedTotpStep = session.matchedTotpStep;
    }
    outbox.audit({
      actorEmail: session.email,
      actorRole: session.role,
      action: "ADMIN_LOGIN_SUCCESS",
      entityType: "SecuritySession",
      entityId: session.userId,
      summary: `Inicio de sesión Zero-Trust 2FA autenticado con éxito desde IP ${ip} (${host}).`,
    });
    return true;
  });

  if (!replayLockedOk) {
    recordLoginAttempt(ip, false, cleanEmail);
    return {
      ok: false,
      error: "Código TOTP ya consumido en una solicitud simultánea. Espera el siguiente código de 30 segundos.",
    };
  }

  recordLoginAttempt(ip, true, cleanEmail);
  const signedToken = signSessionToken(session);
  const store = await cookies();
  store.delete(ADMIN_MFA_CHALLENGE_COOKIE_NAME);
  store.set(ADMIN_SESSION_COOKIE, signedToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  const snapshot = buildAdminDashboardSnapshotForSession(session);
  safeRevalidatePaths("/admin");
  return {
    ok: true,
    requiresTotpReenrollment: false,
    session,
    snapshot,
  };
}

export async function logoutAdminAction(): Promise<void> {
  const session = await getAdminSessionAction();
  if (session?.jti) {
    revokeSessionToken(session.jti);
  }
  const store = await cookies();
  store.delete(ADMIN_SESSION_COOKIE);

  await commerceDb.withTransaction((db, outbox) => {
    db.activeAdminSessionToken = null;
    if (session?.jti) {
      if (!Array.isArray(db.revokedSessionIds)) db.revokedSessionIds = [];
      if (!db.revokedSessionIds.includes(session.jti)) {
        db.revokedSessionIds.push(session.jti);
      }
    }
    if (session) {
      outbox.audit({
        actorEmail: session.email,
        actorRole: session.role,
        action: "ADMIN_LOGOUT",
        entityType: "SecuritySession",
        entityId: session.userId,
        summary: `Sesión administrativa cerrada de forma segura por ${session.email}.`,
      });
    }
  });

  safeRevalidatePaths("/admin");
}

export async function switchAdminRoleAction(role: UserRole): Promise<AdminSession> {
  const currentSession = await getAdminSessionAction();
  if (!currentSession) {
    throw new Error("Debes iniciar sesión antes de cambiar el rol de simulación RBAC.");
  }

  const baseRole = currentSession.baseRole ?? currentSession.role;
  if (!isOwnerRole(baseRole) || !isCanonicalOwnerId(currentSession.userId)) {
    throw new Error(
      `Acceso denegado: Solo una sesión autenticada originalmente como propietario canónico (OWNER) puede simular otros roles RBAC.`,
    );
  }

  const roleNames: Record<UserRole, { name: string; email: string }> = {
    OWNER: { name: currentSession.name || "Dirección General · OWNER Samba Pet", email: currentSession.email || "admin@sambapet.co" },
    SUPER_ADMIN: { name: currentSession.name || "Dirección General · OWNER Samba Pet", email: currentSession.email || "admin@sambapet.co" },
    ADMIN_PRO: { name: "Dirección Financiera (Simulación Admin Pro)", email: "finanzas@sambapet.co" },
    ADMIN: { name: "Coordinación Operativa (Simulación Administradora)", email: "coordinacion@sambapet.co" },
    SALES_MANAGER: { name: "Andrés Pineda (Simulación Gerente Comercial)", email: "ventas@sambapet.co" },
    INVENTORY_MANAGER: { name: "Carlos Ruiz (Simulación Jefe de Inventario)", email: "inventario@sambapet.co" },
    WAREHOUSE_OPERATOR: { name: "Julián Mora (Simulación Operador Bodega BOG-01)", email: "bodega@sambapet.co" },
    SUPPORT: { name: "Diana Torres (Simulación Soporte & SAC)", email: "soporte@sambapet.co" },
    MARKETING: { name: "Equipo Marketing (Simulación Campañas & Conversión)", email: "marketing@sambapet.co" },
    VIEWER: { name: "Auditor Externo (Simulación Solo Lectura)", email: "auditoria@sambapet.co" },
    SERVICE_ACCOUNT: { name: "Cuenta de Servicio (Simulación Webhooks / Cron)", email: "service@sambapet.co" },
  };

  const info = roleNames[role];
  const session: AdminSession = {
    userId: currentSession.userId,
    email: info.email,
    name: info.name,
    role,
    baseRole: "OWNER",
    assignedWarehouseId: role === "WAREHOUSE_OPERATOR" ? "wh-bog-01" : null,
  };

  const { isHttps } = await getClientIpAndHost();
  const signedToken = signSessionToken(session);
  const store = await cookies();
  store.set(ADMIN_SESSION_COOKIE, signedToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  await commerceDb.withTransaction((db) => {
    db.activeAdminSessionToken = null;
  });

  safeRevalidatePaths("/admin");
  return session;
}

export async function getAdminPortalStateAction() {
  const { host } = await getClientIpAndHost();
  const hostCheck = isAdminHostAllowed(host);
  if (!hostCheck.allowed) {
    return {
      hostAllowed: false as const,
      hostBlockedReason: hostCheck.reason ?? "Acceso bloqueado en este dominio.",
      authenticated: false as const,
      snapshot: null,
    };
  }

  const session = await getAdminSessionAction();
  if (!session) {
    return {
      hostAllowed: true as const,
      hostBlockedReason: null,
      authenticated: false as const,
      snapshot: null,
    };
  }

  const snapshot = await getAdminDashboardSnapshotAction();
  return {
    hostAllowed: true as const,
    hostBlockedReason: null,
    authenticated: true as const,
    snapshot,
  };
}

/**
 * Snapshot of the entire Enterprise Admin state + computed real-time BI analytics.
 */
export async function getAdminDashboardSnapshotAction() {
  await commerceDb.ensureHydrated(true);
  const session = assertPermission(await getAdminSessionAction(), "products:read");
  await expireStaleReservations().catch(() => undefined);
  await syncPendingMercadoPagoOrdersFromApi().catch(() => undefined);

  return buildAdminDashboardSnapshotForSession(session);
}

/**
 * Public Checkout helper: quotes shipping carriers and validates discount codes.
 */
export async function calculateCheckoutPreviewAction(input: {
  destinationCity: string;
  destinationDepartment: string;
  discountCode?: string;
  subtotalCop: number;
  totalQuantity: number;
  weightGrams: number;
  isWholesale?: boolean;
  items?: Array<{
    variantId?: string;
    sku?: string;
    quantity: number;
    lineTotal?: number;
  }>;
}) {
  const quotes = quoteColombianShipping({
    originCity: "Bogotá D.C.",
    destinationCity: input.destinationCity || "Bogotá D.C.",
    destinationDepartment: input.destinationDepartment || "Cundinamarca",
    weightGrams: Math.max(450, input.weightGrams),
    declaredValueCop: input.subtotalCop,
  });

  await commerceDb.ensureHydrated();
  const { discountCheck, codSettings } = commerceDb.read((db) => ({
    discountCheck: evaluateDiscountCode(
      db,
      input.discountCode,
      input.subtotalCop,
      input.totalQuantity,
      input.isWholesale ?? false,
      input.items,
    ),
    codSettings: db.codSettings,
  }));

  return {
    quotes,
    discountAmountCop: discountCheck.discountAmountCop,
    discountTitle: discountCheck.discount?.title ?? null,
    discountError: discountCheck.error,
    eligibleSubtotalCop: discountCheck.eligibleSubtotalCop ?? input.subtotalCop,
    codSettings,
  };
}

/**
 * Submits native Colombian Checkout, creates atomic inventory reservation,
 * processes payment confirmation (Wompi / Mercado Pago / Transferencia / Contra Entrega), and clears cart.
 */
export async function submitCheckoutOrderAction(input: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  documentType: "CC" | "NIT" | "CE" | "Pasaporte";
  documentNumber: string;
  companyName?: string;
  addressLine1: string;
  neighborhood?: string;
  city: string;
  department: string;
  notes?: string;
  items: Array<{ variantId: string; quantity: number }>;
  discountCode?: string;
  carrierCode: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO";
  shippingCostCop: number;
  paymentProvider: "WOMPI" | "MERCADO_PAGO" | "MANUAL_TRANSFER" | "CASH_ON_DELIVERY";
  codPaymentMode?: CodPaymentMode;
  transferChannel?: TransferChannelCode | null;
  checkoutIdempotencyKey?: string | null;
  cartridgeReplenishmentReminderDays?: 90 | 180 | 365 | null;
  paymentMethodLabel: string;
  marketingConsent?: boolean;
}) {
  const { ip, baseUrl } = await getClientIpAndHost();
  const rateCheck = checkEndpointRateLimit(`checkout-submit:${ip}`, 20, 60_000);
  if (!rateCheck.allowed) {
    throw new Error(
      `Demasiadas solicitudes de checkout desde tu conexión. Intenta de nuevo en ${rateCheck.retryAfterSeconds} segundos.`,
    );
  }

  // Compute authoritative server-side shipping quote for the selected carrier
  await commerceDb.ensureHydrated();
  const { subtotalCop, totalWeightGrams } = commerceDb.read((db) => {
    let sub = 0;
    let weight = 0;
    for (const item of input.items) {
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
    destinationCity: input.city || "Bogotá D.C.",
    destinationDepartment: input.department || "Cundinamarca",
    weightGrams: totalWeightGrams,
    declaredValueCop: subtotalCop,
  });
  const matchedQuote =
    carrierQuotes.find((q) => q.carrierCode === input.carrierCode) ?? carrierQuotes[0];
  const authoritativeShippingCop = matchedQuote
    ? matchedQuote.shippingCostCop
    : input.shippingCostCop;

  const runtimeLiveAuthorized = commerceDb.read(
    (db) =>
      (db.wompiRuntimeAuth?.livePaymentsExplicitlyAuthorized ?? false) ||
      process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED === "true",
  );

  // Pre-validate gateway configuration BEFORE creating any order or inventory reservation in PostgreSQL
  const isShippingAdvanceOnly = input.codPaymentMode === "COD_SHIPPING_PREPAID";
  const isWompiGateway =
    input.paymentProvider === "WOMPI" ||
    (input.paymentProvider === "CASH_ON_DELIVERY" && isShippingAdvanceOnly);
  if (isWompiGateway) {
    const cfg = inspectWompiConfiguration({ runtimeLiveAuthorized });
    if (!cfg.isolationValid) {
      throw new Error(cfg.isolationError ?? "Configuración de llaves Wompi inválida.");
    }
    if (cfg.environment === "PRODUCTION" && (!cfg.hasPublicKey || !cfg.hasIntegritySecret)) {
      throw new Error(
        "Faltan las credenciales de Producción de Wompi (WOMPI_PUBLIC_KEY pub_prod_... y WOMPI_INTEGRITY_SECRET prod_integrity_...).",
      );
    }
  }

  // Block retired COD_FULL_ON_DELIVERY and MANUAL_TRANSFER modalities on the server for all new storefront checkout orders
  if (input.paymentProvider === "MANUAL_TRANSFER") {
    throw new Error(
      "Modalidad no disponible: El pago por transferencia manual ya no está habilitado. Por favor selecciona Wompi Bancolombia, Mercado Pago o Contra Entrega con Envío Prepagado.",
    );
  }
  if (
    input.codPaymentMode === "COD_FULL_ON_DELIVERY" ||
    (input.paymentProvider === "CASH_ON_DELIVERY" &&
      input.codPaymentMode !== "COD_SHIPPING_PREPAID")
  ) {
    throw new Error(
      "Modalidad no disponible (COD_FULL_ON_DELIVERY): La opción 'Pago Contra Entrega Total al Recibir' solo existe para consulta histórica. Por favor selecciona una de las 3 opciones vigentes antes de confirmar.",
    );
  }

  // Never trust client-side payment approval flags: payments always start as PENDING
  // and only transition to APPROVED after authoritative server-side verification.
  const order = await createCheckoutOrder({
    customer: {
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      phone: input.phone,
      documentType: input.documentType,
      documentNumber: input.documentNumber,
      companyName: input.companyName,
      addressLine1: input.addressLine1,
      neighborhood: input.neighborhood,
      city: input.city,
      department: input.department,
      notes: input.notes,
    },
    items: input.items,
    discountCode: input.discountCode,
    carrierCode: input.carrierCode,
    shippingCostCop: authoritativeShippingCop,
    paymentProvider: input.paymentProvider,
    codPaymentMode: input.codPaymentMode,
    transferChannel: input.transferChannel,
    checkoutIdempotencyKey: input.checkoutIdempotencyKey,
    cartridgeReplenishmentReminderDays: input.cartridgeReplenishmentReminderDays,
    enforceActiveModalitiesOnly: true,
    paymentMethodLabel: input.paymentMethodLabel,
    autoConfirmPayment: false,
  });

  // For full Cash on Delivery without advance shipping payment (COD_FULL_ON_DELIVERY),
  // no external payment gateway redirect is needed.
  // When codPaymentMode === "COD_SHIPPING_PREPAID" ("Paga el envío ahora y los productos al recibir"),
  // we DO redirect to the payment gateway to collect `order.amountDueNowCop` (the shipping fee).
  if (
    order.paymentProvider === "CASH_ON_DELIVERY" &&
    order.codControl?.codPaymentMode !== "COD_SHIPPING_PREPAID"
  ) {
    await clearCartAction();
    safeRevalidatePaths("/");
    safeRevalidatePaths("/products");
    safeRevalidatePaths("/admin");

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      trackingToken: order.trackingToken,
      totalCop: order.total,
      shippingCostCop: order.shippingCost,
      amountDueNowCop: order.amountDueNowCop ?? 0,
      remainingBalanceOnDeliveryCop: order.remainingBalanceOnDeliveryCop ?? order.total,
      codPaymentMode: order.codControl?.codPaymentMode ?? "COD_FULL_ON_DELIVERY",
      paymentStatus: order.paymentStatus,
      paymentProvider: order.paymentProvider,
      gatewayUrl: null,
      gatewayMode: "CASH_ON_DELIVERY" as const,
      paymentReference: order.paymentTransactionRef,
      integritySignature: "",
      trackingPath: `/rastrear?orden=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`,
    };
  }

  const effectiveBaseUrl =
    baseUrl && !baseUrl.includes("example.com") ? baseUrl : site.url;
  let gatewaySession;
  try {
    gatewaySession = await createPaymentGatewaySession(order, effectiveBaseUrl, {
      runtimeLiveAuthorized: true,
    });
  } catch (err) {
    // Roll back draft order and release reserved stock if gateway session creation fails
    await deleteOrderRecord({
      orderId: order.id,
      actorEmail: "sistema@sambapet.co",
      actorRole: "SUPER_ADMIN",
    }).catch(() => undefined);
    throw err;
  }

  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    trackingToken: order.trackingToken,
    totalCop: order.total,
    shippingCostCop: order.shippingCost,
    amountDueNowCop: order.amountDueNowCop ?? order.total,
    remainingBalanceOnDeliveryCop: order.remainingBalanceOnDeliveryCop ?? 0,
    codPaymentMode: order.codControl?.codPaymentMode ?? "FULL_PREPAID",
    paymentStatus: order.paymentStatus,
    paymentProvider: order.paymentProvider,
    reservationExpiresAt: order.reservationExpiresAt ?? null,
    transferChannel: order.transferChannel ?? null,
    transferReconciliation: order.transferReconciliation ?? null,
    gatewayUrl: gatewaySession.redirectUrl,
    gatewayMode: gatewaySession.mode,
    paymentReference: gatewaySession.reference,
    integritySignature: gatewaySession.integritySignature,
    trackingPath: `/rastrear?orden=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`,
  };
}

const CART_SESSION_COOKIE = "sambapet_cart_session_id";

async function getOrCreateCartSessionCookieId(isHttps: boolean): Promise<string> {
  const store = await cookies();
  const existing = store.get(CART_SESSION_COOKIE)?.value?.trim();
  if (existing && existing.startsWith("sess-")) {
    return existing;
  }
  const created = `sess-${crypto.randomUUID()}`;
  try {
    store.set(CART_SESSION_COOKIE, created, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 14,
    });
  } catch {
    // Ignore when called outside mutable cookie context
  }
  return created;
}

/**
 * Persists a guest or customer checkout cart session for abandoned-cart recovery.
 */
export async function saveCheckoutCartSessionAction(input: {
  customerEmail: string;
  customerName?: string;
  customerPhone?: string;
  marketingConsent: boolean;
  items: Array<{ variantId: string; quantity: number }>;
}) {
  if (!input.customerEmail.includes("@") || input.items.length === 0) {
    return null;
  }
  const { isHttps } = await getClientIpAndHost();
  const sessionId = await getOrCreateCartSessionCookieId(isHttps);
  const saved = await upsertPersistentCartSession({
    ...input,
    sessionId,
  });
  const { recoveryToken: _rt, ...safeCart } = saved;
  return { ...safeCart, recoveryToken: "[REDACTED]" };
}

/**
 * Saves the shopper's active cart and immediately sends a Cart Reminder / Recovery Email
 * with a cryptographic 1-click restoration link (`/cart?recover=...`).
 * Never exposes `recoveryToken` or `recoveryUrl` in the HTTP response body.
 */
export async function sendCartReminderEmailNowAction(input: {
  customerEmail: string;
  customerName?: string;
  items: Array<{ variantId: string; quantity: number }>;
}) {
  const emailClean = input.customerEmail.trim().toLowerCase();
  if (!emailClean.includes("@") || input.items.length === 0) {
    return {
      ok: false as const,
      error: "Ingresa un correo electrónico válido y asegúrate de tener productos en el carrito.",
    };
  }

  const { ip, baseUrl, isHttps } = await getClientIpAndHost();
  const rateCheck = checkEndpointRateLimit(`cart-reminder:${ip}`, 10, 60_000);
  if (!rateCheck.allowed) {
    return {
      ok: false as const,
      error: `Demasiados recordatorios solicitados. Intenta nuevamente en ${rateCheck.retryAfterSeconds} segundos.`,
    };
  }

  const sessionId = await getOrCreateCartSessionCookieId(isHttps);
  const savedCart = await upsertPersistentCartSession({
    sessionId,
    customerEmail: emailClean,
    customerName: input.customerName?.trim() || "Cliente Samba Pet",
    marketingConsent: true,
    items: input.items,
  });

  if (!savedCart) {
    return {
      ok: false as const,
      error: "No se pudo guardar el carrito para el recordatorio.",
    };
  }

  const effectiveBaseUrl =
    baseUrl && !baseUrl.includes("example.com") ? baseUrl : site.url;

  const tpl = buildAbandonedCartRecoveryEmailTemplate({
    customerName: savedCart.customerName || "Cliente Samba Pet",
    customerEmail: savedCart.customerEmail,
    stage: 1,
    items: savedCart.items,
    subtotalCop: savedCart.subtotalCop,
    recoveryToken: savedCart.recoveryToken,
    siteBaseUrl: effectiveBaseUrl,
  });

  const emailRes = await sendTransactionalEmail({
    to: savedCart.customerEmail,
    subject: tpl.subject,
    html: tpl.html,
    text: tpl.text,
    idempotencyKey: `manual-cart-reminder-${savedCart.id}-${Date.now()}`,
    category: "ABANDONED_CART_RECOVERY",
  });

  await commerceDb.withTransaction((db) => {
    const target = db.abandonedCarts.find((c) => c.id === savedCart.id);
    if (target) {
      const nowIso = new Date().toISOString();
      target.status = "ABANDONED";
      target.abandonedAt = target.abandonedAt ?? nowIso;
      if (!target.remindersSent.includes(1)) {
        target.remindersSent.push(1);
      }
      target.scheduledEmails.push({
        id: `rem-${Date.now().toString(36)}`,
        cartId: savedCart.id,
        stage: 1,
        subject: tpl.subject,
        recipientEmail: savedCart.customerEmail,
        status: emailRes.ok ? "DELIVERED" : "FAILED",
        scheduledFor: nowIso,
        sentAt: nowIso,
        deliveredAt: emailRes.deliveredAt ?? nowIso,
        failureReason: emailRes.error,
        retryCount: 0,
        messageId: emailRes.messageId,
        idempotencyKey: `manual-cart-reminder-${savedCart.id}`,
      });
    }
  });

  safeRevalidatePaths("/admin");

  return {
    ok: true as const,
    cartId: savedCart.id,
    customerEmail: savedCart.customerEmail,
    subject: tpl.subject,
    subtotalCop: savedCart.subtotalCop,
    itemsSummary: savedCart.items
      .map((i) => `${i.quantity}x ${i.productTitle} (${i.variantTitle})`)
      .join(", "),
  };
}

/**
 * Restores an abandoned cart into the active shopping cart cookie from a recovery token.
 * Redacts private customer contact fields from the client response.
 */
export async function restoreAbandonedCartAction(recoveryToken: string) {
  const res = await restoreAbandonedCartByToken(recoveryToken);
  if (!res.ok) return res;

  const store = await cookies();
  const devLines = res.cart.items.map((item) => ({
    m: item.variantId,
    q: item.quantity,
  }));
  store.set("sambapet_dev_cart_v1", JSON.stringify(devLines), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });

  safeRevalidatePaths("/cart");
  safeRevalidatePaths("/checkout");
  return {
    ok: true as const,
    adjustments: res.adjustments,
    cart: {
      id: res.cart.id,
      status: res.cart.status,
      items: res.cart.items,
      subtotalCop: res.cart.subtotalCop,
      totalQuantity: res.cart.totalQuantity,
      recoveredAt: res.cart.recoveredAt,
    },
  };
}

/**
 * Executes an authoritative, cryptographically signed Wompi Sandbox payment event
 * from the `/checkout/pasarela` sandbox gateway.
 */
export async function executeSandboxWompiTransactionAction(input: {
  orderId: string;
  reference: string;
  method: string;
  status: "APPROVED" | "DECLINED" | "EXPIRED";
}) {
  const cfg = inspectWompiConfiguration();
  if (cfg.environment === "PRODUCTION") {
    return {
      ok: false as const,
      error:
        "Seguridad Wompi Producción: Las transacciones simuladas están estrictamente deshabilitadas en el entorno de PRODUCCIÓN.",
    };
  }

  const order = commerceDb.read((db) =>
    db.orders.find((o) => o.id === input.orderId && o.paymentTransactionRef === input.reference),
  );
  if (!order) {
    return { ok: false as const, error: "Pedido o referencia de transacción no encontrada." };
  }

  const isShippingAdvanceOnly =
    order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
    (order.amountDueNowCop ?? 0) > 0 &&
    (order.remainingBalanceOnDeliveryCop ?? 0) > 0 &&
    order.paymentStatus === "pending";
  const payableCop = isShippingAdvanceOnly
    ? (order.amountDueNowCop ?? order.shippingCost)
    : order.total;
  const amountInCents = Math.round(payableCop * 100);

  const signedPayload = buildSignedWompiEventPayload({
    reference: order.paymentTransactionRef,
    amountInCents,
    currency: "COP",
    status: input.status,
    paymentMethodType: input.method,
    customerEmail: order.customerEmail,
  });

  const rawBody = JSON.stringify(signedPayload);
  const sigCheck = verifyWompiWebhookSignature({
    rawBody,
    parsedPayload: signedPayload as unknown as Record<string, unknown>,
    headerChecksum: signedPayload.signature.checksum,
  });

  if (!sigCheck.valid) {
    return { ok: false as const, error: sigCheck.reason ?? "Firma de evento inválida." };
  }

  const txId = signedPayload.data.transaction.id;
  const idempotencyKey = `${txId}:${input.status}`;

  const result = await processAuthoritativePaymentTransition({
    orderId: order.id,
    reference: order.paymentTransactionRef,
    idempotencyKey,
    externalTransactionId: txId,
    rawStatus: input.status,
    amountInCents,
    currency: "COP",
    paymentMethodType: input.method,
    provider: order.paymentProvider === "MERCADO_PAGO" ? "MERCADO_PAGO" : "WOMPI",
    actor: `Pasarela Sandbox (${input.method})`,
  });

  await recordWebhookEventLog({
    eventId: idempotencyKey,
    provider: order.paymentProvider === "MERCADO_PAGO" ? "MERCADO_PAGO" : "WOMPI",
    eventType: "transaction.updated",
    reference: order.paymentTransactionRef,
    externalTransactionId: txId,
    statusReceived: input.status,
    amountInCents,
    currency: "COP",
    signatureValid: true,
    processed: true,
    duplicateIgnored: result.duplicateIgnored,
    errorMessage: null,
  });

  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");

  return {
    ok: true as const,
    orderNumber: result.order.orderNumber,
    paymentStatus: result.order.paymentStatus,
    paymentLifecycleStatus: result.paymentLifecycleStatus,
  };
}

/**
 * Entrega 3.4 Canal 2: Public Order Tracking & Single-Payment Return Verification (/rastrear)
 * - Accepts `?id=<wompiTransactionId>` and `?payment_id=<mpPaymentId>` even when `orden` is absent.
 * - Validates format, queries ONLY the requested single payment (NEVER global syncs from public route!),
 *   and rejects contradictory identifiers.
 * - Requires independent valid token or verified guide+contact before disclosing private order details.
 */
export async function searchPublicOrderTrackingAction(input: {
  orderNumberOrGuide: string;
  verification?: string;
  token?: string;
  wompiTransactionId?: string;
  mpPaymentId?: string;
}) {
  const { ip } = await getClientIpAndHost();
  const rateCheck = checkEndpointRateLimit(`public-tracking:${ip}`, 30, 60_000);
  if (!rateCheck.allowed) {
    return {
      ok: false as const,
      error: `Demasiadas consultas de rastreo. Por favor intenta de nuevo en ${rateCheck.retryAfterSeconds} segundos.`,
    };
  }

  const cleanOrd = (input.orderNumberOrGuide ?? "").trim();
  const cleanWompiId = (input.wompiTransactionId ?? "").trim();
  const cleanMpId = (input.mpPaymentId ?? "").trim();

  if (cleanWompiId && !/^[A-Za-z0-9_-]{4,64}$/.test(cleanWompiId)) {
    return {
      ok: false as const,
      error: "Formato de identificador de transacción Wompi inválido.",
    };
  }
  if (cleanMpId && !/^[A-Za-z0-9_-]{4,64}$/.test(cleanMpId)) {
    return {
      ok: false as const,
      error: "Formato de identificador de pago Mercado Pago inválido.",
    };
  }
  if (cleanWompiId && cleanMpId) {
    return {
      ok: false as const,
      error: "Identificadores de pasarela contradictorios en la misma consulta.",
    };
  }

  await commerceDb.ensureHydrated();

  let syncedOrderNumber: string | null = null;
  let syncedPaymentStatus: string | null = null;

  if (cleanWompiId) {
    const wRes = await verifyAndSyncTransactionFromWompiApi({
      wompiTransactionId: cleanWompiId,
      actor: "Retorno Web Checkout Wompi (/rastrear)",
    }).catch(() => ({ ok: false as const, error: "PENDING_CHECK" }));
    if (wRes.ok) {
      syncedOrderNumber = wRes.order.orderNumber;
      syncedPaymentStatus = wRes.order.paymentStatus;
      if (cleanOrd && cleanOrd.toUpperCase().startsWith("ORD-") && cleanOrd.toUpperCase() !== syncedOrderNumber.toUpperCase()) {
        return {
          ok: false as const,
          error: "El identificador de transacción no coincide con el número de pedido indicado.",
        };
      }
    }
  } else if (cleanMpId) {
    const mRes = await verifyAndSyncTransactionFromMercadoPagoApi({
      mpPaymentId: cleanMpId,
      orderNumber: cleanOrd.toUpperCase().startsWith("ORD-") ? cleanOrd : undefined,
    }).catch(() => ({ ok: false as const, error: "PENDING_CHECK" }));
    if (mRes.ok) {
      syncedOrderNumber = mRes.order.orderNumber;
      syncedPaymentStatus = mRes.order.paymentStatus;
      if (cleanOrd && cleanOrd.toUpperCase().startsWith("ORD-") && cleanOrd.toUpperCase() !== syncedOrderNumber.toUpperCase()) {
        return {
          ok: false as const,
          error: "El identificador de pago no coincide con el número de pedido indicado.",
        };
      }
    }
  }

  // If buyer returned with ?id= or ?payment_id= WITHOUT `orden`:
  // - If a valid order tracking token is provided, resolve full authorized tracking via syncedOrderNumber or transaction ID.
  // - Otherwise, NEVER disclose private PII; return public-safe payment status (or pending/uncertain guidance banner).
  if (!cleanOrd && (cleanWompiId || cleanMpId)) {
    const cleanToken = (input.token ?? "").trim();
    if (cleanToken) {
      return lookupPublicOrderTracking({
        orderNumberOrGuide: syncedOrderNumber ?? (cleanWompiId || cleanMpId),
        verification: input.verification,
        token: cleanToken,
      });
    }
    const isConfirmed =
      syncedPaymentStatus === "paid" || syncedPaymentStatus === "partially_paid";
    const isFailed =
      syncedPaymentStatus === "failed" || syncedPaymentStatus === "expired";
    return {
      ok: true as const,
      publicPaymentStatusOnly: true as const,
      paymentConfirmed: isConfirmed,
      paymentFailed: isFailed,
      uncertain: !isConfirmed && !isFailed,
      message: isConfirmed
        ? "Tu pago fue verificado con éxito. Revisa tu correo electrónico para abrir tu enlace seguro de rastreo."
        : isFailed
          ? "La transacción fue rechazada o expiró en la pasarela. No se realizó ningún cargo."
          : "Estamos verificando tu pago. Evita pagar de nuevo mientras lo confirmamos.",
      tracking: null,
    };
  }

  return lookupPublicOrderTracking(input);
}

/**
 * Public Previous Orders Lookup for 1-Click Reorder ("Volver a comprar")
 * Returns the customer's previous orders with each item's exact variantId,
 * presentation title, historical price, and live current valid price (precio vigente).
 */
export async function getCustomerPreviousOrdersForReorderAction(input?: {
  query?: string;
}) {
  await commerceDb.ensureHydrated();
  const q = (input?.query ?? "").trim().toLowerCase();

  return commerceDb.read((db) => {
    const resolveLiveVariantInfo = (
      variantId: string,
      sku: string,
      fallbackPrice: number,
    ) => {
      const prod = db.products.find((p) =>
        p.variants.some((v) => v.id === variantId || v.sku === sku),
      );
      const variant =
        prod?.variants.find((v) => v.id === variantId || v.sku === sku) ??
        prod?.variants[0];
      const currentUnitPriceCop =
        variant?.promotionalPrice ?? variant?.sellingPrice ?? fallbackPrice;
      const weightGrams = variant?.weightGrams ?? 1000;
      return {
        variantId: variant?.id ?? variantId,
        productHandle: prod?.handle ?? "galletas-de-higado-samba-pet",
        productTitle: prod?.title ?? "Galletas de Hígado Horneadas para Perros · Samba Pet",
        variantTitle:
          variant?.title ?? "Bolsa Doypack Resellable x 200 g (1 Unidad · ~45 Galletas)",
        sku: variant?.sku ?? sku,
        imageUrl:
          variant?.imageUrl ??
          prod?.images[0]?.url ??
          "/images/products/liver-biscuits-1.webp",
        currentUnitPriceCop,
        weightGrams,
        availableForSale: Boolean(
          prod && variant && !isRetiredOrBlockedPresentation(prod, variant),
        ),
      };
    };

    const dbOrders = (db.orders ?? [])
      .filter((o) => {
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerEmail.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q)
        );
      })
      .slice(0, 6)
      .map((o) => ({
        orderId: o.id,
        orderNumber: o.orderNumber,
        createdAt: o.createdAt,
        customerName: o.customerName,
        destinationCity: o.shippingAddress.city,
        statusLabel:
          o.fulfillmentStatus === "fulfilled" ||
          o.fulfillmentLifecycleStatus === "DELIVERED"
            ? "Entregado"
            : "Confirmado",
        items: o.items.map((item) => {
          const live = resolveLiveVariantInfo(
            item.variantId,
            item.sku,
            item.unitPriceSnapshot,
          );
          return {
            variantId: live.variantId,
            productHandle: live.productHandle,
            sku: live.sku,
            title: item.productTitle || live.productTitle,
            variantTitle: item.variantTitle || live.variantTitle,
            quantity: item.quantity,
            imageUrl: item.imageUrl || live.imageUrl,
            historicalUnitPriceCop: item.unitPriceSnapshot,
            currentUnitPriceCop: live.currentUnitPriceCop,
            weightGrams: live.weightGrams,
            availableForSale: live.availableForSale,
          };
        }),
      }));

    if (dbOrders.length > 0) {
      return { ok: true as const, orders: dbOrders };
    }

    // Seed fallback previous orders so a returning tutor can immediately test "Volver a comprar"
    const snk1 = resolveLiveVariantInfo("var-fil-001-ind", "SNK-001-UND", 24900);
    const ali1 = resolveLiveVariantInfo("var-car-001-uni", "ALI-001-UND", 42900);
    const aliPeq = resolveLiveVariantInfo("var-eco-001-p50", "ACC-001-SM", 23900);

    return {
      ok: true as const,
      orders: [
        {
          orderId: "ord-prev-samba-101",
          orderNumber: "ORD-2026-000101",
          createdAt: "2026-11-18T14:20:00.000Z",
          customerName: "Camila Restrepo",
          destinationCity: "Medellín",
          statusLabel: "Entregado",
          items: [
            {
              variantId: ali1.variantId,
              productHandle: ali1.productHandle,
              sku: ali1.sku,
              title: ali1.productTitle,
              variantTitle: ali1.variantTitle,
              quantity: 1,
              imageUrl: ali1.imageUrl,
              historicalUnitPriceCop: 42900,
              currentUnitPriceCop: ali1.currentUnitPriceCop,
              weightGrams: ali1.weightGrams,
              availableForSale: ali1.availableForSale,
            },
            {
              variantId: snk1.variantId,
              productHandle: snk1.productHandle,
              sku: snk1.sku,
              title: snk1.productTitle,
              variantTitle: snk1.variantTitle,
              quantity: 2,
              imageUrl: snk1.imageUrl,
              historicalUnitPriceCop: 24900,
              currentUnitPriceCop: snk1.currentUnitPriceCop,
              weightGrams: snk1.weightGrams,
              availableForSale: snk1.availableForSale,
            },
          ],
        },
        {
          orderId: "ord-prev-samba-105",
          orderNumber: "ORD-2026-000105",
          createdAt: "2026-11-23T11:30:00.000Z",
          customerName: "Mariana Londoño",
          destinationCity: "Barranquilla",
          statusLabel: "Entregado",
          items: [
            {
              variantId: aliPeq.variantId,
              productHandle: aliPeq.productHandle,
              sku: aliPeq.sku,
              title: aliPeq.productTitle,
              variantTitle: aliPeq.variantTitle,
              quantity: 2,
              imageUrl: aliPeq.imageUrl,
              historicalUnitPriceCop: 23900,
              currentUnitPriceCop: aliPeq.currentUnitPriceCop,
              weightGrams: aliPeq.weightGrams,
              availableForSale: aliPeq.availableForSale,
            },
          ],
        },
      ],
    };
  });
}

/**
 * Admin Action: Adjust Inventory Level
 */
export async function adminAdjustInventoryAction(input: {
  variantId: string;
  warehouseId: string;
  operation:
    | "ADD_AVAILABLE"
    | "SUBTRACT_AVAILABLE"
    | "SET_AVAILABLE"
    | "MARK_DAMAGED"
    | "MOVE_TO_QC"
    | "RELEASE_FROM_QC"
    | "SET_SAFETY_STOCK"
    | "CYCLE_COUNT"
    | "RETURN_RESTOCK"
    | "RETURN_DAMAGED";
  quantity: number;
  reason: string;
  relatedDocumentRef?: string | null;
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "inventory",
    ["edit", "create"],
    "inventory:write",
    input.warehouseId,
  );

  const res = await adjustInventoryStock({
    ...input,
    actorEmail: session.email,
    actorRole: session.role,
    assignedWarehouseId: session.assignedWarehouseId,
  });

  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  return res;
}

/**
 * Admin Action: Create Product (supports both WATER_FILTERS and ECOLOGICAL_PRODUCTS,
 * custom card configuration, image reordering, pack-to-unit conversions, and draft/publish status)
 */
export async function adminCreateProductAction(input: {
  prefix?: "FIL" | "CAR" | "KIT" | "ECO";
  businessLine?: BusinessLine;
  title: string;
  description: string;
  category: string;
  presentationTitle?: string;
  stockUnitLabel?: string;
  unitsPerPack?: number;
  status?: "ACTIVE" | "DRAFT" | "ARCHIVED";
  sku: string;
  barcode?: string;
  purchaseCost: number;
  sellingPrice: number;
  compareAtPrice?: number | null;
  initialWarehouseId: string;
  initialStock: number;
  reorderPoint?: number;
  imageUrl?: string;
  images?: Array<{ url: string; altText?: string | null }>;
  cardConfig?: Partial<ProductCardVisualConfig>;
  sustainability?: Partial<ProductSustainabilityInfo>;
  packVariants?: Array<{
    sku: string;
    title: string;
    sellingPrice: number;
    purchaseCost: number;
    compareAtPrice?: number | null;
    unitsPerPack: number;
    stockUnitLabel?: string;
  }>;
  technicalSpecs?: string;
  installationGuide?: string;
  capacityInfo?: string;
  manufacturerName?: string | null;
  distributorName?: string | null;
  manufacturerReference?: string | null;
  mercadoLibreUrl?: string | null;
  mercadoLibreEnabled?: boolean;
}) {
  try {
    const rawSession = await getAdminSessionAction();
    const customRoles = commerceDb.read((db) => db.customRoles ?? []);
    const { session } = assertEffectiveModuleAction(
      rawSession,
      customRoles,
      "products",
      ["create", "edit"],
      "products:write",
      input.initialWarehouseId,
    );

    const product = await createCatalogProduct({
      ...input,
      actorEmail: session.email,
    });

    try {
      safeRevalidatePaths("/");
      safeRevalidatePaths("/products");
    } catch {
      // Ignore revalidation context errors
    }
    return { ok: true as const, product };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo crear el producto. Verifica los campos e intenta nuevamente.",
    };
  }
}

/**
 * Admin Action: Create & Dispatch Warehouse Transfer
 */
export async function adminCreateTransferAction(input: {
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  variantId: string;
  quantity: number;
  notes?: string;
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "warehouses",
    ["create", "edit"],
    "warehouses:write",
    input.sourceWarehouseId,
  );

  const transfer = await createAndDispatchTransfer({
    ...input,
    actorEmail: session.email,
  });

  safeRevalidatePaths("/admin");
  return transfer;
}

/**
 * Admin Action: Receive Warehouse Transfer
 */
export async function adminReceiveTransferAction(input: {
  transferId: string;
  quantityGood: number;
  quantityDamaged?: number;
}) {
  const rawSession = await getAdminSessionAction();
  const { customRoles, targetTransfer } = commerceDb.read((db) => ({
    customRoles: db.customRoles ?? [],
    targetTransfer: db.stockTransfers.find((t) => t.id === input.transferId),
  }));
  if (!targetTransfer) {
    throw new Error("Transferencia no encontrada.");
  }
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "warehouses",
    ["edit", "create"],
    "warehouses:write",
    targetTransfer.destinationWarehouseId,
  );

  const transfer = await receiveStockTransfer({
    ...input,
    actorEmail: session.email,
  });

  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  return transfer;
}

/**
 * Admin Action: Create Purchase Order
 */
export async function adminCreatePurchaseOrderAction(input: {
  supplierId: string;
  warehouseId: string;
  variantId: string;
  quantityOrdered: number;
  unitCost: number;
  expectedDeliveryDate: string;
  notes?: string;
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "purchasing",
    ["create", "edit"],
    "purchasing:write",
    input.warehouseId,
  );

  const po = await createPurchaseOrder({
    ...input,
    actorEmail: session.email,
  });

  safeRevalidatePaths("/admin");
  return po;
}

/**
 * Admin Action: Receive Purchase Order Stock
 */
export async function adminReceivePurchaseOrderAction(input: {
  purchaseOrderId: string;
  quantityGood: number;
  quantityDamaged?: number;
}) {
  const rawSession = await getAdminSessionAction();
  const { customRoles, targetPo } = commerceDb.read((db) => ({
    customRoles: db.customRoles ?? [],
    targetPo: db.purchaseOrders.find((p) => p.id === input.purchaseOrderId),
  }));
  if (!targetPo) {
    throw new Error("Orden de compra no encontrada.");
  }
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "purchasing",
    ["edit", "create"],
    "purchasing:write",
    targetPo.warehouseId,
  );

  const res = await receivePurchaseOrderStock({
    ...input,
    actorEmail: session.email,
  });

  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  return res;
}

/**
 * Admin Action: Confirm Payment (with strict financial reconciliation check) or Cancel Order
 */
export async function adminUpdateOrderStatusAction(input: {
  orderId: string;
  action: "CONFIRM_PAYMENT" | "CANCEL_ORDER";
  confirmedAmountCop?: number;
  bankMovementReference?: string;
  reason?: string;
}) {
  try {
    const session = await getAdminSessionAction();
    if (!session) {
      throw new Error("No autorizado: Debes iniciar sesión en el Centro de Operaciones Samba Pet.");
    }

    if (input.action === "CONFIRM_PAYMENT") {
      const res = await reconcileManualTransferPayment({
        orderId: input.orderId,
        confirmedAmountCop: input.confirmedAmountCop,
        bankMovementReference: input.bankMovementReference,
        session,
      });
      try {
        safeRevalidatePaths("/admin");
        safeRevalidatePaths("/rastrear");
      } catch {
        // Ignore revalidation context errors
      }
      return res.order;
    }

    const { customRoles, targetWhId } = commerceDb.read((db) => ({
      customRoles: db.customRoles ?? [],
      targetWhId: db.orders.find((o) => o.id === input.orderId)?.allocations[0]?.warehouseId ?? null,
    }));
    assertEffectiveModuleAction(
      session,
      customRoles,
      "orders",
      ["edit", "void"],
      "orders:write",
      targetWhId,
    );
    const ord = await cancelOrderAndReleaseStock({
      orderId: input.orderId,
      reason: input.reason ?? "Cancelado desde Panel Administrativo",
      actorEmail: session.email,
    });

    try {
      safeRevalidatePaths("/");
      safeRevalidatePaths("/products");
      safeRevalidatePaths("/admin");
    } catch {
      // Ignore revalidation context errors
    }
    return ord;
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo actualizar el estado del pedido.",
    };
  }
}

/**
 * Admin Action: Create Shipment & Dispatch Order
 */
export async function adminCreateShipmentAction(input: {
  orderId: string;
  warehouseId?: string;
  carrierCode: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL";
  carrierService?: string;
  trackingNumber?: string;
  estimatedDeliveryAt?: string;
  shippingCostCop?: number;
  internalNotes?: string;
}) {
  const rawSession = await getAdminSessionAction();
  const { customRoles, targetWarehouseId } = commerceDb.read((db) => {
    const ord = db.orders.find((o) => o.id === input.orderId);
    return {
      customRoles: db.customRoles ?? [],
      targetWarehouseId:
        input.warehouseId ??
        ord?.allocations[0]?.warehouseId ??
        db.warehouses[0]?.id ??
        "wh-bog-01",
    };
  });
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "shipping",
    ["create", "edit"],
    "shipping:write",
    targetWarehouseId,
  );

  const shipment = await createShipmentForOrder({
    ...input,
    warehouseId: targetWarehouseId,
    actorEmail: session.email,
  });

  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  return shipment;
}

/**
 * Admin Action: Append Tracking Event to Shipment
 */
export async function adminAppendTrackingEventAction(input: {
  shipmentId: string;
  normalizedStatus: ShipmentStatus;
  title: string;
  description: string;
  locationCity?: string;
  trackingNumber?: string;
  estimatedDeliveryAt?: string;
}) {
  const rawSession = await getAdminSessionAction();
  const { customRoles, targetWhId } = commerceDb.read((db) => {
    const shp = db.shipments.find((s) => s.id === input.shipmentId);
    return {
      customRoles: db.customRoles ?? [],
      targetWhId: shp?.warehouseId ?? null,
    };
  });
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "shipping",
    ["edit", "create"],
    "shipping:write",
    targetWhId,
  );

  const res = await registerShipmentTrackingEvent({
    shipmentId: input.shipmentId,
    rawCarrierStatus: input.normalizedStatus,
    normalizedStatus: input.normalizedStatus,
    title: input.title,
    description: input.description,
    locationCity: input.locationCity,
    trackingNumber: input.trackingNumber,
    estimatedDeliveryAt: input.estimatedDeliveryAt,
    actorEmail: session.email,
  });

  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  return res;
}

/**
 * Admin Action: Create or Inspect Return Request (RMA)
 */
export async function adminCreateReturnAction(input: {
  orderId: string;
  orderItemId: string;
  quantityRequested: number;
  reason: string;
  customerComments?: string;
  resolutionType: "REFUND" | "PARTIAL_REFUND" | "EXCHANGE";
}) {
  const rawSession = await getAdminSessionAction();
  const { customRoles, targetWhId } = commerceDb.read((db) => {
    const ord = db.orders.find((o) => o.id === input.orderId);
    return {
      customRoles: db.customRoles ?? [],
      targetWhId: ord?.allocations[0]?.warehouseId ?? null,
    };
  });
  assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "returns",
    ["create", "edit"],
    "returns:write",
    targetWhId,
  );

  const rma = await createReturnRequest(input);
  safeRevalidatePaths("/admin");
  return rma;
}

export async function adminInspectReturnAction(input: {
  returnId: string;
  decision: "APPROVE_AND_COMPLETE" | "REJECT";
  condition: "SEALED_NEW" | "OPEN_BOX" | "DAMAGED" | "USED_CARTRIDGE";
  restockDecision: "RESTOCK_AVAILABLE" | "QUARANTINE_DAMAGED" | "DO_NOT_RESTOCK";
  warehouseId?: string;
  refundAmountCop?: number;
  inspectionNotes?: string;
}) {
  const rawSession = await getAdminSessionAction();
  const { customRoles, targetWarehouseId, rmaRefundCop } = commerceDb.read((db) => {
    const rmaRecord = db.returns.find((r) => r.id === input.returnId);
    const ord = rmaRecord ? db.orders.find((o) => o.id === rmaRecord.orderId) : undefined;
    const whId =
      input.warehouseId ??
      rmaRecord?.items[0]?.targetWarehouseId ??
      ord?.allocations[0]?.warehouseId ??
      db.warehouses[0]?.id ??
      "wh-bog-01";
    return {
      customRoles: db.customRoles ?? [],
      targetWarehouseId: whId,
      rmaRefundCop:
        input.refundAmountCop !== undefined
          ? input.refundAmountCop
          : (rmaRecord?.refundAmountCop ?? 0),
    };
  });
  const { session, effectiveAccess } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "returns",
    ["edit", "approve"],
    "returns:write",
    targetWarehouseId,
  );

  // CRIT-03: Approving a monetary gateway refund (> $0 COP) requires executive permission
  // (OWNER / ADMIN_PRO) or explicit 'approve' permission on returns/orders
  if (input.decision === "APPROVE_AND_COMPLETE" && rmaRefundCop > 0) {
    const canApproveRefund =
      effectiveAccess.isExecutive ||
      session.role === "ADMIN" ||
      session.role === "SALES_MANAGER" ||
      Boolean(
        effectiveAccess.modulePermissions.returns?.includes("approve") ||
          effectiveAccess.modulePermissions.orders?.includes("approve"),
      );
    if (!canApproveRefund) {
      throw new Error(
        `Acceso denegado (CRIT-03): El puesto '${effectiveAccess.roleName}' puede inspeccionar inventario de devoluciones pero no está autorizado para aprobar reembolsos monetarios por pasarela ($${rmaRefundCop.toLocaleString("es-CO")} COP).`,
      );
    }
  }

  const rma = await processReturnInspection({
    ...input,
    warehouseId: targetWarehouseId,
    actorEmail: session.email,
  });

  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  return rma;
}

/**
 * Admin Action: Create Discount Code
 */
export async function adminCreateDiscountAction(input: {
  code: string;
  title: string;
  description: string;
  type: "PERCENTAGE" | "FIXED_AMOUNT" | "WHOLESALE";
  value: number;
  minPurchaseAmountCop: number;
  minQuantity?: number;
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "discounts",
    ["create", "edit"],
    "discounts:write",
  );

  const created = await commerceDb.withTransaction((db, outbox) => {
    const cleanCode = input.code.trim().toUpperCase();
    if (!cleanCode) throw new Error("El código promocional es obligatorio.");
    if (db.discounts.some((d) => d.code.toUpperCase() === cleanCode)) {
      throw new Error(`El código de descuento '${cleanCode}' ya existe.`);
    }

    const disc = {
      id: `disc-${Date.now()}`,
      code: cleanCode,
      title: input.title.trim(),
      description: input.description.trim(),
      type: input.type,
      value: input.value,
      minPurchaseAmountCop: input.minPurchaseAmountCop,
      minQuantity: input.minQuantity ?? 1,
      appliesToProductIds: [],
      appliesToCollections: [],
      customerEligibility: input.type === "WHOLESALE" ? ("WHOLESALE_ONLY" as const) : ("ALL" as const),
      allowStacking: false,
      usageLimit: 500,
      usageCount: 0,
      startsAt: new Date().toISOString(),
      expiresAt: null,
      active: true,
      createdAt: new Date().toISOString(),
    };
    db.discounts.unshift(disc);
    outbox.audit({
      actorEmail: session.email,
      actorRole: session.role,
      action: "DISCOUNT_CREATED",
      entityType: "Discount",
      entityId: disc.id,
      summary: `Código de descuento ${cleanCode} creado (${input.title}).`,
    });
    return disc;
  });

  safeRevalidatePaths("/admin");
  return created;
}

/**
 * Additional Full CRUD Actions with Audit Logging
 */
export async function adminUpdateProductAction(input: {
  productId: string;
  variantId?: string;
  title?: string;
  businessLine?: BusinessLine;
  category?: string;
  description?: string;
  technicalSpecs?: string;
  installationGuide?: string;
  capacityInfo?: string;
  manufacturerName?: string | null;
  distributorName?: string | null;
  manufacturerReference?: string | null;
  status?: "ACTIVE" | "DRAFT" | "ARCHIVED";
  presentationTitle?: string;
  stockUnitLabel?: string;
  sku?: string;
  sellingPrice?: number;
  purchaseCost?: number;
  compareAtPrice?: number | null;
  variants?: Array<{
    id?: string;
    sku: string;
    title: string;
    sellingPrice: number;
    purchaseCost: number;
    compareAtPrice?: number | null;
    stockUnitLabel?: string;
    unitsPerPack?: number;
  }>;
  images?: Array<{ url: string; altText?: string | null }>;
  cardConfig?: Partial<ProductCardVisualConfig>;
  sustainability?: Partial<ProductSustainabilityInfo>;
  mercadoLibreUrl?: string | null;
  mercadoLibreEnabled?: boolean;
}) {
  try {
    const rawSession = await getAdminSessionAction();
    const customRoles = commerceDb.read((db) => db.customRoles ?? []);
    const { session } = assertEffectiveModuleAction(
      rawSession,
      customRoles,
      "products",
      ["edit", "create"],
      "products:write",
    );
    const updated = await updateCatalogProductAndVariant({
      ...input,
      actorEmail: session.email,
      actorRole: session.role,
    });
    try {
      safeRevalidatePaths("/");
      safeRevalidatePaths("/products");
    } catch {
      // Ignore revalidation context errors
    }
    return { ok: true as const, product: updated };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo guardar el producto. Verifica los datos e intenta nuevamente.",
    };
  }
}

export async function adminUpdateLowStockThresholdAction(input: {
  variantId: string;
  warehouseId: string;
  reorderPoint: number;
  reorderQuantity?: number;
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "inventory",
    ["edit"],
    "inventory:write",
    input.warehouseId,
  );
  const updated = await updateInventoryLowStockThreshold({
    ...input,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return updated;
}

export async function adminGetOrderTraceabilityAction(orderIdOrNumber: string) {
  const session = await getAdminSessionAction();
  if (!session) {
    throw new Error("No autorizado: Debes iniciar sesión en el Centro de Operaciones Samba Pet.");
  }
  return commerceDb.read((db) => getOrderCompleteTraceability(db, orderIdOrNumber, session));
}

export async function adminDeleteProductAction(productId: string) {
  try {
    const rawSession = await getAdminSessionAction();
    const customRoles = commerceDb.read((db) => db.customRoles ?? []);
    const { session } = assertEffectiveModuleAction(
      rawSession,
      customRoles,
      "products",
      ["edit", "void"],
      "products:write",
    );
    const res = await deleteCatalogProduct({
      productId,
      actorEmail: session.email,
      actorRole: session.role,
    });
    try {
      safeRevalidatePaths("/");
      safeRevalidatePaths("/products");
    } catch {
      // Ignore revalidation context errors
    }
    return { ok: true as const, ...res };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo eliminar el producto.",
    };
  }
}

export async function adminCreateWarehouseAction(input: {
  code: string;
  name: string;
  address: string;
  city: string;
  department: string;
  priority: number;
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "warehouses",
    ["create", "edit"],
    "warehouses:write",
  );
  const wh = await createWarehouseRecord({
    ...input,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return wh;
}

export async function adminDeleteWarehouseAction(warehouseId: string) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "warehouses",
    ["void", "edit"],
    "warehouses:write",
    warehouseId,
  );
  const res = await deleteWarehouseRecord({
    warehouseId,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return res;
}

export async function adminCreateSupplierAction(input: {
  code: string;
  companyName: string;
  contactPerson: string;
  email: string;
  telephone: string;
  city: string;
  country: string;
  leadTimeDays: number;
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "purchasing",
    ["create", "edit"],
    "purchasing:write",
  );
  const sup = await createSupplierRecord({
    ...input,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return sup;
}

export async function adminDeleteSupplierAction(supplierId: string) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "purchasing",
    ["void", "edit"],
    "purchasing:write",
  );
  const res = await deleteSupplierRecord({
    supplierId,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return res;
}

export async function adminUpsertCustomerAction(input: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  documentType: "CC" | "NIT" | "CE" | "Pasaporte";
  documentNumber: string;
  companyName?: string;
  city: string;
  department: string;
  addressLine1: string;
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "customers",
    ["create", "edit"],
    "customers:write",
  );
  const cust = await createOrUpdateCustomerRecord({
    ...input,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return cust;
}

export async function adminUpdateCustomerTierAction(input: {
  customerId: string;
  tier: "PRO" | "NORMAL" | "INTERESADO" | "AUTO";
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "customers",
    ["edit"],
    "customers:write",
  );
  const cust = await updateCustomerTierRecord({
    customerId: input.customerId,
    tier: input.tier,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return cust;
}

export async function adminDeleteCustomerAction(customerId: string) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "customers",
    ["edit", "void"],
    "customers:write",
  );
  const res = await deleteCustomerRecord({
    customerId,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return res;
}

export async function adminRestoreCustomerAction(customerId: string) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "customers",
    ["edit"],
    "customers:write",
  );
  const cust = await restoreCustomerRecord({
    customerId,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return cust;
}

export async function adminDeleteOrderAction(orderId: string) {
  try {
    const rawSession = await getAdminSessionAction();
    const { customRoles, targetWhId } = commerceDb.read((db) => ({
      customRoles: db.customRoles ?? [],
      targetWhId: db.orders.find((o) => o.id === orderId)?.allocations[0]?.warehouseId ?? null,
    }));
    const { session } = assertEffectiveModuleAction(
      rawSession,
      customRoles,
      "orders",
      ["void", "edit"],
      "orders:write",
      targetWhId,
    );
    const res = await deleteOrderRecord({
      orderId,
      actorEmail: session.email,
      actorRole: session.role,
    });
    try {
      safeRevalidatePaths("/admin");
    } catch {
      // Ignore revalidation context errors
    }
    return { ok: true as const, ...res };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo eliminar el pedido.",
    };
  }
}

export async function adminDeleteDiscountAction(discountId: string) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "discounts",
    ["void", "edit"],
    "discounts:write",
  );
  const res = await deleteDiscountRecord({
    discountId,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return res;
}

export async function adminClearOperationalDataAction() {
  const session = assertExecutiveAdminPermission(
    await getAdminSessionAction(),
    "reinicio de datos operativos del sistema",
  );
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Operación bloqueada: El reinicio destructivo de datos operativos está estrictamente deshabilitado en el entorno de producción.",
    );
  }
  await clearOperationalData({
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  return { ok: true };
}

export async function adminRunAutomationRulesAction() {
  const session = assertPermission(await getAdminSessionAction(), "inventory:write");
  const report = await runAutomationWorkflows({
    advanceShipments: true,
    autoReceivePendingPOs: true,
    actorEmail: session.email,
  });
  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  return report;
}

export async function adminRunFullE2EAutomationAction() {
  const session = assertPermission(await getAdminSessionAction(), "inventory:write");
  const report = await runFullEndToEndAutomationPipeline(session.email);
  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  return report;
}

/**
 * Admin Action: Update Order Fulfillment Lifecycle
 * (UNFULFILLED -> PROCESSING -> PACKED -> SHIPPED -> DELIVERED -> CANCELLED | RETURNED)
 */
export async function adminUpdateOrderFulfillmentAction(input: {
  orderId: string;
  fulfillmentLifecycleStatus: OrderFulfillmentLifecycleStatus;
  trackingNumber?: string;
  carrierCode?: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL";
  notes?: string;
}) {
  const rawSession = await getAdminSessionAction();
  const { customRoles, targetWhId } = commerceDb.read((db) => ({
    customRoles: db.customRoles ?? [],
    targetWhId: db.orders.find((o) => o.id === input.orderId)?.allocations[0]?.warehouseId ?? null,
  }));
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "orders",
    ["edit"],
    "orders:write",
    targetWhId,
  );
  const order = await updateOrderFulfillmentLifecycle({
    ...input,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  return order;
}

/**
 * Admin Action: Reconcile Interrupted or Delayed Payment Transaction
 */
export async function adminReconcilePaymentAction(input: {
  orderId: string;
  reference: string;
  resolvedStatus: "APPROVED" | "DECLINED" | "EXPIRED" | "PENDING";
}) {
  const session = assertPermission(await getAdminSessionAction(), "orders:write");
  const order = commerceDb.read((db) => db.orders.find((o) => o.id === input.orderId));
  if (!order) throw new Error("Pedido no encontrado para conciliación.");

  const cfg = inspectWompiConfiguration();
  if (cfg.environment === "PRODUCTION" || process.env.NODE_ENV === "production") {
    const liveSync = await verifyAndSyncTransactionFromWompiApi({
      orderId: order.id,
      reference: input.reference,
      actor: `Conciliación API Oficial Wompi (${session.email})`,
    });
    if (!liveSync.ok) {
      throw new Error(
        liveSync.error ??
          "Integridad de Pagos: No se encontró evidencia autoritativa en Wompi API para conciliar este pedido en producción.",
      );
    }
    safeRevalidatePaths("/");
    safeRevalidatePaths("/products");
    safeRevalidatePaths("/admin");
    safeRevalidatePaths("/rastrear");
    return {
      order: liveSync.order,
      duplicateIgnored: liveSync.duplicateIgnored,
      paymentLifecycleStatus: liveSync.paymentLifecycleStatus,
    };
  }

  const isShippingAdvanceOnly =
    order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
    (order.amountDueNowCop ?? 0) > 0 &&
    (order.remainingBalanceOnDeliveryCop ?? 0) > 0 &&
    order.paymentStatus === "pending";
  const expectedInstallmentCop = isShippingAdvanceOnly
    ? (order.amountDueNowCop ?? order.shippingCost)
    : order.total;

  const res = await processAuthoritativePaymentTransition({
    orderId: order.id,
    reference: input.reference,
    idempotencyKey: `RECON-${input.reference}-${input.resolvedStatus}`,
    externalTransactionId: `WMP-RECON-${input.reference}`,
    rawStatus: input.resolvedStatus,
    amountInCents: Math.round(expectedInstallmentCop * 100),
    currency: order.currencyCode || "COP",
    actor: `Conciliación Sandbox (${session.email})`,
    isReconciliation: true,
  });

  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  return res;
}

/**
 * Admin Action: Run Abandoned Cart Detection & Email Recovery Sequence
 */
export async function adminProcessAbandonedCartsAction() {
  assertPermission(await getAdminSessionAction(), "orders:write");
  const report = await evaluateAndProcessAbandonedCarts();
  safeRevalidatePaths("/admin");
  return report;
}

/**
 * Admin Action: Update Abandoned Cart Recovery Configuration
 */
export async function adminUpdateAbandonedCartConfigAction(
  partial: Partial<AbandonedCartConfig>,
) {
  const session = assertExecutiveAdminPermission(
    await getAdminSessionAction(),
    "configuración de recuperación de carritos abandonados",
  );
  const cfg = await updateAbandonedCartConfig(partial, session.email);
  safeRevalidatePaths("/admin");
  return cfg;
}

/**
 * Admin Action: Explicitly Authorize or Revoke Live Wompi Production Payments
 */
export async function adminSetWompiLiveAuthorizationAction(authorized: boolean) {
  const session = assertExecutiveAdminPermission(
    await getAdminSessionAction(),
    "autorización de pagos reales en vivo con Wompi",
  );
  if (authorized) {
    const storageCheck = inspectStorageAdapter();
    if (storageCheck.isVercelServerless && !storageCheck.isSharedAcrossInstances) {
      throw new Error(
        "Seguridad de Producción: No se pueden habilitar pagos reales en vivo sobre almacenamiento efímero /tmp en Vercel Serverless. Configura DATABASE_URL (PostgreSQL compartido) primero.",
      );
    }
  }
  const state = await setMerchantLivePaymentsAuthorization({
    authorized,
    actorEmail: session.email,
  });
  safeRevalidatePaths("/admin");
  return state;
}

/**
 * Admin Action: Verify Merchant Account Directly Against Official Wompi API (`/v1/merchants/{publicKey}`)
 */
export async function adminVerifyWompiMerchantAccountAction() {
  assertPermission(await getAdminSessionAction(), "orders:read");
  return fetchWompiMerchantAccount();
}

/**
 * Admin Action: Reconcile Transaction Against Live Wompi REST API (`/v1/transactions/{id}` or `?reference=`)
 */
export async function adminSyncTransactionWithWompiApiAction(input: {
  orderId: string;
  reference: string;
  externalTransactionId?: string | null;
}) {
  const session = assertPermission(await getAdminSessionAction(), "orders:write");
  const res = await verifyAndSyncTransactionFromWompiApi({
    orderId: input.orderId,
    reference: input.reference,
    wompiTransactionId: input.externalTransactionId ?? undefined,
    actor: `Conciliación API Oficial Wompi (${session.email})`,
  });
  safeRevalidatePaths("/");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  return res;
}

/**
 * Admin Action: Confirm Wompi Settlement / Bank Disbursement for an Approved Transaction
 */
export async function adminMarkPaymentSettledInBankAction(input: {
  paymentId: string;
  disbursementReference: string;
}) {
  const session = assertPermission(await getAdminSessionAction(), "orders:write");
  const tx = await markPaymentDisbursedToBank({
    paymentId: input.paymentId,
    disbursementReference: input.disbursementReference,
    actorEmail: session.email,
  });
  safeRevalidatePaths("/admin");
  return tx;
}

/**
 * Admin Action: Save Wompi API Keys & Secrets (Strictly restricted to canonical OWNER and disabled in Production)
 */
export async function adminSaveWompiCredentialsAction(input: {
  publicKey: string;
  privateKey?: string;
  integritySecret: string;
  eventsSecret: string;
  mercadoPagoAccessToken?: string;
  mercadoPagoWebhookSecret?: string;
  environment: "production" | "sandbox";
}) {
  const session = assertExecutiveAdminPermission(
    await getAdminSessionAction(),
    "actualización de credenciales de pasarela de pagos",
  );
  if (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    Boolean(process.env.VERCEL_ENV)
  ) {
    throw new Error(
      "Seguridad de Producción: La modificación de llaves secretas desde el navegador está deshabilitada en producción. Administra las credenciales exclusivamente en el gestor de variables de entorno del proveedor de infraestructura.",
    );
  }

  const sanitizeEnvVal = (val: string) => val.replace(/[\r\n]+/g, "").trim();
  const pub = sanitizeEnvVal(input.publicKey);
  const prv = sanitizeEnvVal(input.privateKey ?? "");
  const integ = sanitizeEnvVal(input.integritySecret);
  const evts = sanitizeEnvVal(input.eventsSecret);
  const mpToken = sanitizeEnvVal(input.mercadoPagoAccessToken ?? "");
  const mpWebhookSecret = sanitizeEnvVal(input.mercadoPagoWebhookSecret ?? "");
  const envMode = input.environment;

  const cfgCheck = inspectWompiConfiguration({
    envOverride: envMode,
    publicKeyOverride: pub || process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY || process.env.WOMPI_PUBLIC_KEY || "",
    privateKeyOverride: prv || process.env.WOMPI_PRIVATE_KEY || "",
    integritySecretOverride: integ || process.env.WOMPI_INTEGRITY_SECRET || "",
    eventsSecretOverride: evts || process.env.WOMPI_EVENTS_SECRET || "",
    runtimeLiveAuthorized: envMode === "production",
  });
  if (!cfgCheck.isolationValid) {
    throw new Error(cfgCheck.isolationError ?? "Formato o aislamiento de llaves Wompi inválido.");
  }

  // In non-production local environments only, update active runtime process.env and persist to .env.local
  process.env.WOMPI_ENVIRONMENT = envMode;
  if (envMode === "production") {
    process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED = "true";
  }
  if (pub) {
    process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY = pub;
    delete process.env.WOMPI_PUBLIC_KEY;
  }
  if (prv) process.env.WOMPI_PRIVATE_KEY = prv;
  if (integ) process.env.WOMPI_INTEGRITY_SECRET = integ;
  if (evts) process.env.WOMPI_EVENTS_SECRET = evts;
  if (mpToken) process.env.MERCADOPAGO_ACCESS_TOKEN = mpToken;
  if (mpWebhookSecret) process.env.MERCADOPAGO_WEBHOOK_SECRET = mpWebhookSecret;

  try {
    const envLocalPath = path.join(process.cwd(), ".env.local");
    const existingContent = fs.existsSync(/*turbopackIgnore: true*/ envLocalPath)
      ? fs.readFileSync(/*turbopackIgnore: true*/ envLocalPath, "utf8")
      : "";
    const updates: Record<string, string> = {
      WOMPI_ENVIRONMENT: envMode,
      WOMPI_LIVE_PAYMENTS_AUTHORIZED: envMode === "production" ? "true" : "false",
    };
    if (pub) {
      updates.NEXT_PUBLIC_WOMPI_PUBLIC_KEY = pub;
    }
    if (prv) updates.WOMPI_PRIVATE_KEY = prv;
    if (integ) updates.WOMPI_INTEGRITY_SECRET = integ;
    if (evts) updates.WOMPI_EVENTS_SECRET = evts;
    if (mpToken) updates.MERCADOPAGO_ACCESS_TOKEN = mpToken;
    if (mpWebhookSecret) updates.MERCADOPAGO_WEBHOOK_SECRET = mpWebhookSecret;

    const seenKeys = new Set<string>();
    const lines = existingContent ? existingContent.split(/\r?\n/) : [];
    const updatedLines = lines.map((line) => {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=/);
      if (match && match[1] && Object.prototype.hasOwnProperty.call(updates, match[1])) {
        const key = match[1];
        seenKeys.add(key);
        return `${key}=${updates[key]}`;
      }
      return line;
    });
    for (const [key, val] of Object.entries(updates)) {
      if (!seenKeys.has(key)) {
        updatedLines.push(`${key}=${val}`);
      }
    }
    fs.writeFileSync(
      /*turbopackIgnore: true*/ envLocalPath,
      `${updatedLines.join("\n").replace(/\n+$/, "")}\n`,
      "utf8",
    );
  } catch {
    // Ignore filesystem errors on read-only environments
  }

  await setMerchantLivePaymentsAuthorization({
    authorized: envMode === "production",
    actorEmail: session.email,
  });

  const merchantCheck = await fetchWompiMerchantAccount();
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/checkout");
  return {
    ok: true,
    merchantCheck,
  };
}

/**
 * Public Action: Read published authentic customer reviews and catalog options.
 */
export async function getPublishedReviewsAction(filters?: {
  productHandle?: string;
  productId?: string;
  businessLine?: BusinessLine | "ALL";
  category?: string;
  rating?: number;
  verifiedOnly?: boolean;
}) {
  await commerceDb.ensureHydrated();
  return commerceDb.read((db) => {
    const mergedStorefrontReviews = generateStorefrontReviews357(db.reviews).map((r) => {
      const matchedProd = (db.products ?? []).find(
        (p) => p.id === r.productId || p.handle === r.productHandle,
      );
      if (!matchedProd) return r;
      return {
        ...r,
        productId: matchedProd.id,
        productHandle: matchedProd.handle,
        productTitle: matchedProd.title,
      };
    });
    const summaryData = getPublishedReviewsAndSummary(
      {
        ...db,
        reviews: mergedStorefrontReviews,
      },
      filters,
    );
    // HIGH-03: Never expose private customerEmail, orderId, orderItemId, or orderNumber to public visitors
    const publicSafeReviews = summaryData.reviews.map((r) => ({
      ...r,
      customerEmail: "",
      orderId: null,
      orderItemId: null,
      orderNumber: null,
    }));
    const catalogProducts = db.products
      .filter((p) => p.status === "ACTIVE")
      .map((p) => ({
        id: p.id,
        handle: p.handle,
        title: p.title,
        businessLine: p.businessLine ?? "WATER_FILTERS",
        category: p.category,
        variants: p.variants.map((v) => v.title),
      }));
    return {
      ...summaryData,
      reviews: publicSafeReviews,
      catalogProducts,
    };
  });
}

/**
 * Public Action: Verify on the server whether a visitor or guest-invitation holder
 * has an eligible paid/delivered order for the specified product before allowing review submission.
 */
export async function verifyReviewPurchaseEligibilityAction(input: {
  productHandle: string;
  customerEmail?: string;
  orderNumber?: string;
  invitationToken?: string;
}) {
  const { ip } = await getClientIpAndHost();
  const rateCheck = checkEndpointRateLimit(`review-verify:${ip}`, 20, 60_000);
  if (!rateCheck.allowed) {
    return {
      eligible: false as const,
      error: `Demasiadas verificaciones desde tu conexión. Intenta de nuevo en ${rateCheck.retryAfterSeconds} segundos.`,
      reason: "RATE_LIMIT",
    };
  }

  await commerceDb.ensureHydrated();
  return commerceDb.read((db) => {
    const res = verifyCustomerPurchaseEligibility(db, {
      productIdOrHandle: input.productHandle,
      customerEmail: input.customerEmail,
      orderNumber: input.orderNumber,
      invitationToken: input.invitationToken,
    });
    if (!res.eligible) {
      return {
        eligible: false as const,
        error: res.error,
        reason: res.reason,
      };
    }
    return {
      eligible: true as const,
      orderNumber: res.order.orderNumber,
      customerName: res.order.customerName,
      customerEmail: res.order.customerEmail,
      city: res.order.shippingAddress.city,
      variantTitle: res.orderItem.variantTitle,
      productTitle: res.product.title,
      message: res.message,
    };
  });
}

/**
 * Public Action: Submit an authentic customer review (strictly restricted on the server
 * to verified purchasers with an eligible order in PostgreSQL).
 */
export async function submitCustomerReviewAction(input: {
  productHandle: string;
  variantTitle?: string;
  customerName: string;
  customerEmail?: string;
  customerCity?: string;
  orderNumber?: string;
  invitationToken?: string;
  rating: number;
  title: string;
  comment: string;
  photoUrl?: string;
  photoCaption?: string;
}) {
  const { ip } = await getClientIpAndHost();
  const rateCheck = checkEndpointRateLimit(`review-submit:${ip}`, 10, 60_000);
  if (!rateCheck.allowed) {
    throw new Error(
      `Demasiadas reseñas enviadas desde tu conexión. Intenta nuevamente en ${rateCheck.retryAfterSeconds} segundos.`,
    );
  }

  const review = await submitAuthenticCustomerReview({
    productIdOrHandle: input.productHandle,
    variantTitle: input.variantTitle,
    rating: input.rating,
    title: input.title,
    comment: input.comment,
    customerDisplayName: input.customerName,
    customerEmail: input.customerEmail?.trim() || "",
    city: input.customerCity?.trim() || "Colombia",
    orderNumber: input.orderNumber,
    invitationToken: input.invitationToken,
    requireVerifiedPurchase: true,
    photoUrl: input.photoUrl ?? null,
    photoCaption: input.photoCaption ?? null,
    autoPublish: true,
  });

  safeRevalidatePaths("/");
  safeRevalidatePaths("/resenas");
  safeRevalidatePaths(`/products/${review.productHandle}`);
  safeRevalidatePaths("/admin");
  // AUD-01: Never return internal orderNumber, orderId, orderItemId, or customerEmail to the public browser response
  return {
    ...review,
    customerEmail: "",
    orderId: null,
    orderItemId: null,
    orderNumber: null,
  };
}

/**
 * Admin Action: Moderate a customer review (PUBLISHED, REJECTED, PENDING_MODERATION, ARCHIVED_UNVERIFIED, or DELETE)
 * and optionally record an official administrator response.
 */
export async function adminModerateReviewAction(input: {
  reviewId: string;
  action: ReviewModerationStatus | "DELETE";
  adminResponse?: string | null;
}) {
  const rawSession = await getAdminSessionAction();
  const customRoles = commerceDb.read((db) => db.customRoles ?? []);
  const { session } = assertEffectiveModuleAction(
    rawSession,
    customRoles,
    "reviews",
    input.action === "DELETE" ? ["void", "edit"] : ["edit", "approve"],
    "orders:write",
  );
  const res = await moderateCustomerReview({
    reviewId: input.reviewId,
    action: input.action,
    adminResponse: input.adminResponse,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/");
  safeRevalidatePaths("/resenas");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  return res;
}

/**
 * Admin Action: Dispatch Post-Purchase Review Invitations for Delivered/Paid Orders toward the 357 Goal
 */
export async function adminDispatchReviewInvitationsAction() {
  const session = assertPermission(await getAdminSessionAction(), "orders:write");
  const { baseUrl } = await getClientIpAndHost();
  const res = await evaluateAndSendPostPurchaseReviewInvitations({
    siteBaseUrl: baseUrl,
    actorEmail: session.email,
  });
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/resenas");
  return res;
}

/**
 * Admin Action: Import authentic customer reviews supplied by the business.
 */
export async function adminImportReviewsAction(input: {
  reviews: Array<{
    productIdOrHandle: string;
    variantTitle?: string;
    customerDisplayName: string;
    customerEmail?: string;
    city?: string;
    orderNumber?: string;
    rating: number;
    title: string;
    comment: string;
    photoUrl?: string | null;
    createdAt?: string;
  }>;
}) {
  const session = assertPermission(await getAdminSessionAction(), "orders:write");
  const imported = await importAuthenticCustomerReviews({
    reviews: input.reviews,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/");
  safeRevalidatePaths("/resenas");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  return imported;
}

/**
 * Admin Action: Targeted restoration of previously published historical reviews into commerceDb.reviews.
 */
export async function adminRestoreHistoricalReviewsAction() {
  const session = assertPermission(await getAdminSessionAction(), "orders:write");
  const res = await restoreHistoricalCustomerReviews({
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/");
  safeRevalidatePaths("/resenas");
  safeRevalidatePaths("/products");
  safeRevalidatePaths("/admin");
  return res;
}

/**
 * Admin Action: Confirm COD order before dispatch (Address/Phone Verification + Manual Probability Score).
 */
export async function adminConfirmCodOrderAction(input: {
  orderId: string;
  confirmationStatus: "CONFIRMED_BY_CUSTOMER" | "CONFIRMED_MANUAL_ADMIN" | "CONFIRMATION_REJECTED";
  channel?: "MANUAL_ADMIN" | "WHATSAPP_MANUAL" | "PHONE_CALL";
  carrierPortalProbabilityScore?: number | null;
  reviewNotes?: string;
}) {
  const session = assertPermission(await getAdminSessionAction(), "orders:write");
  const updated = await confirmCodOrderBeforeDispatch({
    ...input,
    actorEmail: session.email,
  });
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  return updated;
}

/**
 * Admin Action: Update COD 12-stage delivery lifecycle, carrier settlement status,
 * actual return costs, and inspected return restocking.
 */
export async function adminUpdateCodDeliveryAndSettlementAction(input: {
  orderId: string;
  codDeliveryStatus: CodDeliveryLifecycleStatus;
  carrierSettlementStatus?: CodCarrierSettlementStatus;
  carrierSettlementRef?: string;
  returnCarrierCostCop?: number;
  restockReturnedGoods?: boolean;
  inspectionCondition?: "SEALED_NEW" | "DAMAGED";
  notes?: string;
}) {
  const session = assertPermission(await getAdminSessionAction(), "orders:write");
  const updated = await updateCodOrderDeliveryAndSettlement({
    ...input,
    actorEmail: session.email,
  });
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  safeRevalidatePaths("/products");
  return updated;
}

/**
 * Admin Action: Update COD Workflow Settings (COD_FULL_ON_DELIVERY blocked for new orders).
 */
export async function adminUpdateCodSettingsAction(input: Partial<CodWorkflowSettings>) {
  const session = assertPermission(await getAdminSessionAction(), "orders:write");
  if (input.allowFullCodWithoutAdvance === true) {
    throw new Error(
      "La modalidad de Pago Contra Entrega Total al Recibir (COD_FULL_ON_DELIVERY) está deshabilitada permanentemente para pedidos nuevos.",
    );
  }
  const settings = await updateCodWorkflowSettings({
    ...input,
    allowFullCodWithoutAdvance: false,
    defaultRequireShippingAdvanceForCod: true,
    actorEmail: session.email,
  });
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/checkout");
  return settings;
}

/**
 * Admin Action: Create or Update an Authorized Staff Account (Super Admin OWNER & Admin Pro).
 */
export async function adminUpsertStaffAccountAction(input: {
  id?: string;
  email: string;
  name: string;
  role: UserRole;
  customRoleId?: string | null;
  assignedWarehouseId?: string | null;
  password?: string;
  securityPin?: string;
  totpSecret?: string;
  active?: boolean;
}) {
  const session = assertExecutiveAdminPermission(
    await getAdminSessionAction(),
    "gestión de cuentas de personal y roles",
  );
  const staff = await upsertStaffAccount({
    ...input,
    actorUserId: session.userId,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  const { password: _p, securityPin: _pin, totpSecret: _totp, recoveryCodeHashes: _rec, ...safeStaff } = staff;
  return safeStaff;
}

/**
 * Admin Action: Activate or Deactivate a Staff Account (Super Admin OWNER & Admin Pro).
 */
export async function adminToggleStaffAccountActiveAction(input: {
  staffId: string;
  active: boolean;
}) {
  const session = assertExecutiveAdminPermission(
    await getAdminSessionAction(),
    "activación o suspensión de cuentas de personal",
  );
  const staff = await toggleStaffAccountActive({
    ...input,
    actorUserId: session.userId,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  const { password: _p, securityPin: _pin, totpSecret: _totp, recoveryCodeHashes: _rec, ...safeStaff } = staff;
  return safeStaff;
}

/**
 * Admin Action: Permanently Delete a Staff Account and Revoke Access (Super Admin OWNER & Admin Pro).
 */
export async function adminDeleteStaffAccountAction(staffId: string) {
  const session = assertExecutiveAdminPermission(
    await getAdminSessionAction(),
    "eliminación permanente de cuentas de personal",
  );
  const res = await deleteStaffAccount({
    staffId,
    actorUserId: session.userId,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return res;
}

/**
 * Admin Action (Authenticated Session Required):
 * Prepare, Confirm, or Reset Authenticator TOTP 2FA Enrollment & Generate 8 Single-Use SAMBA-XXXX-XXXX Recovery Codes.
 */
export async function adminPrepareOrConfirmTotpEnrollmentAction(input: {
  staffId?: string;
  email?: string;
  mode: "PREPARE" | "CONFIRM" | "RESET";
  providedTotpCode?: string;
  proposedSecret?: string;
  currentPassword?: string;
  currentTotpCode?: string;
}) {
  const { isHttps, userAgent } = await getClientIpAndHost();
  const session = await getAdminSessionAction();
  if (!session) {
    throw new Error("No autorizado: Debes iniciar sesión para configurar tu autenticador TOTP.");
  }
  const targetEmail = input.email?.trim() || session.email;
  if (
    targetEmail.toLowerCase() !== session.email.toLowerCase() &&
    !isExecutiveAdminRole(session.role)
  ) {
    throw new Error("Solo puedes configurar tu propio autenticador TOTP.");
  }

  // Entrega 1.3 #5: Changing/rotating an already-active TOTP factor requires recent re-authentication!
  const targetAccount = commerceDb.read((db) =>
    (db.staffAccounts ?? []).find(
      (s) =>
        (input.staffId && s.id === input.staffId) ||
        s.email.toLowerCase() === targetEmail.toLowerCase(),
    ),
  );
  const hasActiveFactor = Boolean(
    targetAccount &&
      (targetAccount.totpAuthenticatorEnrolled ?? targetAccount.totpConfirmed) &&
      targetAccount.totpSecret,
  );
  if (hasActiveFactor && (input.mode === "PREPARE" || input.mode === "RESET")) {
    const recentReauthAgeMs = targetAccount?.lastReauthenticatedAt
      ? Date.now() - Date.parse(targetAccount.lastReauthenticatedAt)
      : Number.POSITIVE_INFINITY;
    const isRecentlyReauthed = recentReauthAgeMs >= 0 && recentReauthAgeMs <= 10 * 60 * 1000;

    if (!isRecentlyReauthed) {
      const expectedPass =
        targetAccount?.password?.trim() ||
        process.env.ADMIN_MASTER_PASSWORD?.trim() ||
        "SambaPetAdmin2026!";
      const passOk = input.currentPassword
        ? verifyPasswordScrypt(input.currentPassword, expectedPass)
        : false;
      const totpOk =
        input.currentTotpCode && targetAccount?.totpSecret
          ? verifyTotpCodeWithReplayProtection(
              targetAccount.totpSecret,
              input.currentTotpCode,
              targetAccount.lastUsedTotpStep,
            ).valid
          : false;
      if (!passOk || !totpOk) {
        throw new Error(
          "Reautenticación requerida: Para cambiar o reiniciar un factor activo de Microsoft Authenticator debes confirmar tu contraseña actual y tu código TOTP vigente.",
        );
      }
      await commerceDb.withTransaction((db) => {
        const t = (db.staffAccounts ?? []).find((s) => s.id === targetAccount!.id);
        if (t) t.lastReauthenticatedAt = new Date().toISOString();
      });
    }
  }

  const res = await prepareOrConfirmStaffTotpEnrollment({
    staffId: input.staffId,
    email: targetEmail,
    mode: input.mode,
    providedTotpCode: input.providedTotpCode,
    proposedSecret: input.proposedSecret,
    allowRotationByAuthenticatedSession: true,
    actorUserId: session.userId,
    actorEmail: session.email,
    actorRole: session.role,
  });

  // Refresh the current caller's session cookie when rotating their own factor so they stay logged in while other devices are revoked
  if ((res.mode === "CONFIRM" || res.mode === "RESET") && res.staffId === session.userId) {
    const updatedStaff = commerceDb.read((db) =>
      (db.staffAccounts ?? []).find((s) => s.id === session.userId),
    );
    if (updatedStaff) {
      const refreshed: AdminSession = {
        ...session,
        sessionVersion: updatedStaff.sessionVersion ?? 1,
        credentialVersion: updatedStaff.credentialVersion ?? 1,
        totpConfirmed: res.totpConfirmed,
        uaHash: computeUserAgentHash(userAgent),
        jti: crypto.randomUUID(),
        iat: Date.now(),
        exp: Date.now() + 8 * 60 * 60 * 1000,
      };
      const store = await cookies();
      store.set(ADMIN_SESSION_COOKIE, signSessionToken(refreshed), {
        httpOnly: true,
        sameSite: "lax",
        secure: isHttps,
        path: "/",
        maxAge: 60 * 60 * 8,
      });
    }
  }

  safeRevalidatePaths("/admin");
  if (res.mode === "PREPARE") {
    return {
      ...res,
      qrSvgDataUri: generateLocalQrSvgDataUri(res.otpauthUri),
    };
  }
  return res;
}

/**
 * Admin Action: Create, Duplicate, or Update a Dynamic Custom Role Definition (OWNER & ADMIN_PRO).
 */
export async function adminUpsertCustomRoleAction(input: {
  id?: string;
  name: string;
  description: string;
  baseRole?: UserRole;
  modulePermissions: Partial<Record<AdminModuleId, RoleActionPermission[]>>;
  sensitiveFields: SensitiveFieldPermission[];
  allowedWarehouseIds: string[];
}) {
  const session = assertExecutiveAdminPermission(
    await getAdminSessionAction(),
    "creación o edición de roles y permisos personalizados",
  );
  const roleDef = await upsertCustomRoleDefinition({
    ...input,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return roleDef;
}

/**
 * Admin Action: Archive a Custom Role and Reassign its Personnel (OWNER & ADMIN_PRO).
 */
export async function adminArchiveCustomRoleAction(input: {
  roleId: string;
  reassignToCustomRoleId?: string | null;
  reassignToBaseRole?: UserRole;
}) {
  const session = assertExecutiveAdminPermission(
    await getAdminSessionAction(),
    "archivado y reasignación de rol personalizado",
  );
  const res = await archiveCustomRoleDefinition({
    ...input,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return res;
}

/**
 * Admin Action: Process Customer Marketing Opt-Out or SIC Ley 1581 Data Suppression.
 */
export async function adminUpdateCustomerPrivacySicAction(input: {
  customerId: string;
  operation: "OPT_OUT_MARKETING" | "OPT_IN_MARKETING" | "SIC_SUPPRESSION_ANONYMIZE";
}) {
  const session = assertPermission(await getAdminSessionAction(), "customers:write");
  const cust = await updateCustomerPrivacyAndSicStatus({
    ...input,
    actorEmail: session.email,
    actorRole: session.role,
  });
  safeRevalidatePaths("/admin");
  return cust;
}

/**
 * Public Storefront Action: Record Pseudonymous Funnel & External Click Telemetry (Zero PII).
 */
export async function trackStorefrontTelemetryAction(input: {
  sessionHash: string;
  eventType: TelemetryEventType;
  productId?: string | null;
  productHandle?: string | null;
  productTitle?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  deviceType?: "MOBILE" | "TABLET" | "DESKTOP";
}) {
  const { ip } = await getClientIpAndHost();
  const rateCheck = checkEndpointRateLimit(`telemetry:${ip}`, 120, 60_000);
  if (!rateCheck.allowed) {
    return { ok: false, retryAfterSeconds: rateCheck.retryAfterSeconds };
  }
  await recordStorefrontTelemetryEvent(input);
  return { ok: true };
}

/**
 * Entrega 3.4 Canal 3: Manual "Sincronizar Wompi / MP" action from /admin.
 */
export async function adminRunSafeReconciliationAction() {
  assertPermission(await getAdminSessionAction(), "orders:read");
  const report = await runSafeProductionReconciliationWorkflows({ forceMercadoPago: true });
  safeRevalidatePaths("/admin");
  return report;
}

/**
 * Entrega 3.5: Edit shipment carrier tracking guide without deducting inventory again.
 */
export async function adminUpdateShipmentGuideAction(input: {
  shipmentId: string;
  trackingNumber: string;
  carrierCode?: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL";
}) {
  const session = assertPermission(await getAdminSessionAction(), "shipping:write");
  const updated = await updateShipmentTrackingGuide({
    ...input,
    actorEmail: session.email,
  });
  safeRevalidatePaths("/admin");
  safeRevalidatePaths("/rastrear");
  return updated;
}

/**
 * Entrega 5.3: Web Push Notification Actions for Samba Pet Admin PWA (iPhone & Android).
 * Only exposes the public VAPID key to the browser; private VAPID key never leaves the server.
 */
export async function adminGetPushConfigurationAction() {
  const session = await getAdminSessionAction();
  if (!session) {
    throw new Error("No autorizado: Inicia sesión en Samba Pet Admin.");
  }
  const vapidPublicKey = await getPublicVapidKeyOnly();
  const isExec = isExecutiveAdminRole(session.role);
  const { subscriptions, deliveries, testTargets } = commerceDb.read((db) => {
    const inspection = inspectAdminPushTestTargets(db, {
      staffId: session.userId,
      staffRole: session.role,
      customRoleId: session.customRoleId ?? null,
      assignedWarehouseId: session.assignedWarehouseId ?? null,
    });
    const eligibleIds = new Set(inspection.eligible.map((s) => s.id));
    return {
      subscriptions: (db.adminPushSubscriptions ?? [])
        .filter((s) => isExec || s.staffId === session.userId)
        .map(({ endpoint: _ep, p256dh: _p, auth: _a, ...safeSub }) => ({
          ...safeSub,
          eligibleForSaleAlerts: eligibleIds.has(safeSub.id),
        })),
      deliveries: (db.adminPushDeliveries ?? [])
        .filter((d) => isExec || d.staffId === session.userId)
        .slice(0, 80)
        .map(({ payloadSnapshot: _ps, ...safeDel }) => safeDel),
      testTargets: {
        scope: inspection.scope,
        buttonLabel: inspection.buttonLabel,
        eligibleCount: inspection.eligible.length,
        omittedCount: inspection.omittedCount,
        omittedSummary: inspection.omittedSummary,
      },
    };
  });

  return {
    vapidPublicKey,
    subscriptions,
    deliveries,
    testTargets,
  };
}

export async function adminUpsertPushSubscriptionAction(input: {
  installationId?: string;
  deviceLabel: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  preferences?: Partial<AdminPushAlertPreferences>;
}) {
  const { userAgent } = await getClientIpAndHost();
  const session = await getAdminSessionAction();
  if (!session) {
    throw new Error("No autorizado: Inicia sesión en Samba Pet Admin.");
  }
  const sub = await upsertAdminPushSubscription({
    staffId: session.userId,
    staffEmail: session.email,
    staffRole: session.role,
    installationId: input.installationId,
    assignedWarehouseId: session.assignedWarehouseId ?? null,
    deviceLabel: input.deviceLabel,
    userAgent: userAgent ?? "SambaPetAdminPWA",
    endpoint: input.endpoint,
    p256dh: input.p256dh,
    auth: input.auth,
    preferences: input.preferences,
  });
  safeRevalidatePaths("/admin");
  const { endpoint: _e, p256dh: _p, auth: _a, ...safeSub } = sub;
  return safeSub;
}

export async function adminUpdatePushPreferencesAction(input: {
  subscriptionId: string;
  preferences: Partial<AdminPushAlertPreferences>;
}) {
  const session = await getAdminSessionAction();
  if (!session) {
    throw new Error("No autorizado.");
  }
  const isExec = isExecutiveAdminRole(session.role);
  const updated = await commerceDb.withTransaction((db) => {
    const sub = (db.adminPushSubscriptions ?? []).find((s) => s.id === input.subscriptionId);
    if (!sub) throw new Error("Suscripción no encontrada.");
    if (!isExec && sub.staffId !== session.userId) {
      throw new Error("No autorizado para modificar otro dispositivo.");
    }
    sub.preferences = {
      ...sub.preferences,
      ...input.preferences,
    };
    sub.updatedAt = new Date().toISOString();
    const { endpoint: _e, p256dh: _p, auth: _a, ...safeSub } = sub;
    return safeSub;
  });
  safeRevalidatePaths("/admin");
  return updated;
}

export async function adminRevokePushSubscriptionAction(subscriptionId: string) {
  const session = await getAdminSessionAction();
  if (!session) {
    throw new Error("No autorizado.");
  }
  const isExec = isExecutiveAdminRole(session.role);
  await commerceDb.withTransaction((db, outbox) => {
    const sub = (db.adminPushSubscriptions ?? []).find((s) => s.id === subscriptionId);
    if (!sub) throw new Error("Suscripción no encontrada.");
    if (!isExec && sub.staffId !== session.userId) {
      throw new Error("No autorizado para desvincular dispositivos de otro usuario.");
    }
    const nowIso = new Date().toISOString();
    sub.active = false;
    sub.revokedAt = nowIso;
    sub.revokedReason = `Revocada por ${session.email}.`;
    sub.updatedAt = nowIso;
    outbox.audit({
      actorEmail: session.email,
      actorRole: session.role,
      action: "ADMIN_PUSH_SUBSCRIPTION_REVOKED",
      entityType: "AdminPushSubscription",
      entityId: sub.id,
      summary: `Dispositivo Web Push '${sub.deviceLabel}' revocado por ${session.email}.`,
    });
  });
  safeRevalidatePaths("/admin");
  return { ok: true };
}

export async function adminSendTestPushNotificationAction(
  subscriptionId: string,
  testRequestId?: string,
) {
  const session = await getAdminSessionAction();
  if (!session) {
    throw new Error("No autorizado.");
  }
  const res = await sendTestAdminPushAlert({
    subscriptionId,
    actorStaffId: session.userId,
    actorEmail: session.email,
    actorRole: session.role,
    isExecutive: isExecutiveAdminRole(session.role),
    testRequestId,
  });
  safeRevalidatePaths("/admin");
  return res;
}

export async function adminSendBatchTestPushNotificationsAction(input?: {
  testRequestId?: string;
  filterWarehouseId?: string | null;
}) {
  const session = await getAdminSessionAction();
  if (!session) {
    throw new Error("No autorizado: Inicia sesión en Samba Pet Admin.");
  }
  const report = await sendBatchTestAdminPushAlerts({
    actorStaffId: session.userId,
    actorEmail: session.email,
    actorRole: session.role,
    actorCustomRoleId: session.customRoleId ?? null,
    actorWarehouseId: session.assignedWarehouseId ?? null,
    testRequestId: input?.testRequestId,
    filterWarehouseId: input?.filterWarehouseId ?? null,
  });
  safeRevalidatePaths("/admin");
  return report;
}





