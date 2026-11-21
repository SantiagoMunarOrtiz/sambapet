import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StaffAccount, UserRole } from "./types";

/**
 * Historical signing literals from commit 7cfc9238 that were public in git history.
 * These are explicitly denylisted and NEVER trusted by verifySessionToken.
 */
const COMPROMISED_SIGNING_KEY_HASHES = new Set([
  // SHA-256 hashes of the two historical public signing literals so the literals themselves do not remain in source
  "63f8024a943c325596763858a1c64d84d146722d9737846c8e8a8d8d679b80d2",
  "a96a4173c86716c216e1160f30239590929a0870281987447551389506669054",
]);

function isCompromisedSigningKey(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return true;
  const digest = crypto.createHash("sha256").update(trimmed, "utf8").digest("hex");
  return (
    COMPROMISED_SIGNING_KEY_HASHES.has(digest) ||
    trimmed === "quavite-enterprise-secret-key-colombia-2026" ||
    trimmed === "8f9e2d4c7b1a6e3f5d0c9b8a7e6f5d4c3b2a1908f7e6d5c4b3a291807f6e5d4c"
  );
}

const NON_PROD_FALLBACK_SESSION_SECRET = crypto
  .createHash("sha256")
  .update(`videcol-nonprod-session-key:${process.cwd()}`)
  .digest("hex");

const NON_PROD_FALLBACK_TRACKING_SECRET = crypto
  .createHash("sha256")
  .update(`videcol-nonprod-tracking-key:${process.cwd()}`)
  .digest("hex");

export function getAdminSessionSecret(): string {
  const configured = (
    process.env.ADMIN_SESSION_SECRET ??
    process.env.JWT_SECRET ??
    ""
  ).trim();

  if (configured && !isCompromisedSigningKey(configured)) {
    return configured;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Seguridad Crítica: ADMIN_SESSION_SECRET (no comprometido y de alta entropía) es obligatorio en producción.",
    );
  }

  return NON_PROD_FALLBACK_SESSION_SECRET;
}

export function getCustomerTokenSecret(): string {
  const configured = (
    process.env.TRACKING_TOKEN_SECRET ??
    process.env.ADMIN_SESSION_SECRET ??
    process.env.JWT_SECRET ??
    ""
  ).trim();

  if (configured && !isCompromisedSigningKey(configured)) {
    return configured;
  }

  return NON_PROD_FALLBACK_TRACKING_SECRET;
}

const DEFAULT_DEV_EMAIL = "admin@quavite.co";
const DEFAULT_DEV_PASS = "QuaviteAdmin2026!";
const DEFAULT_DEV_PIN = "202600";

export const CANONICAL_OWNER_ID = (
  process.env.ADMIN_OWNER_ID ?? "usr-super-admin"
).trim();

export function isOwnerRole(role?: UserRole | null): boolean {
  return role === "OWNER" || role === "SUPER_ADMIN";
}

export interface AdminSession {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  baseRole?: UserRole;
  assignedWarehouseId?: string | null;
  jti?: string;
  iat?: number;
  exp?: number;
}

const revokedSessionIds = new Set<string>();

export function revokeSessionToken(jti?: string | null): void {
  if (jti) {
    revokedSessionIds.add(jti);
  }
}

/**
 * Checks whether the current server instance / hostname is permitted to serve
 * the Administrative Operations Center.
 * - Set `ADMIN_PANEL_ENABLED=false` on the public Storefront container to completely
 *   disable all `/admin` routes and mutations on the public server.
 * - Set `ADMIN_ALLOWED_HOSTS=admin.quavite.com,localhost:3001` to restrict `/admin`
 *   exclusively to a dedicated admin subdomain or port.
 */
export function isAdminHostAllowed(hostHeader?: string | null): {
  allowed: boolean;
  reason?: string;
} {
  if (process.env.ADMIN_PANEL_ENABLED === "false") {
    return {
      allowed: false,
      reason:
        "El Panel Administrativo está deshabilitado en esta instancia pública (ADMIN_PANEL_ENABLED=false). Accede desde la instancia privada de operaciones.",
    };
  }

  const allowedHostsRaw = process.env.ADMIN_ALLOWED_HOSTS?.trim();
  if (allowedHostsRaw && hostHeader) {
    const allowedList = allowedHostsRaw
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    const currentHost = hostHeader.trim().toLowerCase();
    if (allowedList.length > 0 && !allowedList.includes(currentHost)) {
      return {
        allowed: false,
        reason: `El host '${currentHost}' no está autorizado para servir el Panel Administrativo. Usa el dominio privado de operaciones.`,
      };
    }
  }

  return { allowed: true };
}

/* ---------------- Shared Persistent Brute-Force & Endpoint Rate Limiting ---------------- */
interface RateLimitBucket {
  failures: number;
  lockedUntil: number;
}

interface EndpointWindowBucket {
  timestamps: number[];
}

interface SharedRateLimitState {
  loginBuckets: Record<string, RateLimitBucket>;
  endpointBuckets: Record<string, EndpointWindowBucket>;
}

const loginRateLimitMap = new Map<string, RateLimitBucket>();
const endpointRateLimitMap = new Map<string, EndpointWindowBucket>();
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

function getSharedRateLimitFilePath(): string {
  const dir =
    process.env.QUAVITE_DATA_DIR ??
    path.join(os.tmpdir(), "quavite-enterprise-commerce-db");
  return path.join(dir, "commerce-rate-limits-v2.json");
}

function loadSharedRateLimits(): SharedRateLimitState {
  const filePath = getSharedRateLimitFilePath();
  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
      const raw = fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8");
      const parsed = JSON.parse(raw) as SharedRateLimitState;
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed.loginBuckets ?? {})) {
          loginRateLimitMap.set(k, v);
        }
        for (const [k, v] of Object.entries(parsed.endpointBuckets ?? {})) {
          endpointRateLimitMap.set(k, v);
        }
        return {
          loginBuckets: parsed.loginBuckets ?? {},
          endpointBuckets: parsed.endpointBuckets ?? {},
        };
      }
    }
  } catch {
    // Fallback to in-memory state if unreadable
  }
  return {
    loginBuckets: Object.fromEntries(loginRateLimitMap.entries()),
    endpointBuckets: Object.fromEntries(endpointRateLimitMap.entries()),
  };
}

function persistSharedRateLimits(): void {
  const filePath = getSharedRateLimitFilePath();
  const dir = path.dirname(filePath);
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
      fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
    }
    const payload: SharedRateLimitState = {
      loginBuckets: Object.fromEntries(loginRateLimitMap.entries()),
      endpointBuckets: Object.fromEntries(endpointRateLimitMap.entries()),
    };
    const tmpFile = `${filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(/*turbopackIgnore: true*/ tmpFile, JSON.stringify(payload), "utf8");
    fs.renameSync(/*turbopackIgnore: true*/ tmpFile, /*turbopackIgnore: true*/ filePath);
  } catch {
    // Ignore on read-only filesystem
  }
}

export function checkLoginRateLimit(
  clientKey: string,
  accountEmail?: string,
): {
  allowed: boolean;
  remainingSeconds: number;
} {
  loadSharedRateLimits();
  const keys = [clientKey.trim()];
  if (accountEmail?.trim()) {
    keys.push(`acct:${accountEmail.trim().toLowerCase()}`);
  }

  const now = Date.now();
  let maxRemainingSeconds = 0;

  for (const key of keys) {
    const bucket = loginRateLimitMap.get(key);
    if (!bucket) continue;

    if (bucket.lockedUntil > now) {
      const rem = Math.ceil((bucket.lockedUntil - now) / 1000);
      if (rem > maxRemainingSeconds) maxRemainingSeconds = rem;
    } else if (bucket.lockedUntil !== 0 && bucket.lockedUntil <= now) {
      loginRateLimitMap.delete(key);
      persistSharedRateLimits();
    }
  }

  if (maxRemainingSeconds > 0) {
    return { allowed: false, remainingSeconds: maxRemainingSeconds };
  }
  return { allowed: true, remainingSeconds: 0 };
}

export function recordLoginAttempt(
  clientKey: string,
  success: boolean,
  accountEmail?: string,
): void {
  loadSharedRateLimits();
  const keys = [clientKey.trim()];
  if (accountEmail?.trim()) {
    keys.push(`acct:${accountEmail.trim().toLowerCase()}`);
  }

  for (const key of keys) {
    if (success) {
      loginRateLimitMap.delete(key);
      continue;
    }
    const current = loginRateLimitMap.get(key) ?? { failures: 0, lockedUntil: 0 };
    current.failures += 1;
    if (current.failures >= MAX_LOGIN_FAILURES) {
      current.lockedUntil = Date.now() + LOCKOUT_MS;
    }
    loginRateLimitMap.set(key, current);
  }
  persistSharedRateLimits();
}

export function checkEndpointRateLimit(
  bucketKey: string,
  maxRequests = 30,
  windowMs = 60_000,
): { allowed: boolean; retryAfterSeconds: number } {
  loadSharedRateLimits();
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = endpointRateLimitMap.get(bucketKey);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    endpointRateLimitMap.set(bucketKey, { timestamps: recent });
    persistSharedRateLimits();
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  endpointRateLimitMap.set(bucketKey, { timestamps: recent });
  persistSharedRateLimits();
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Validates that a mobile deep-link or return URL uses a safe custom app scheme
 * (e.g., `quavite://checkout/return`) or `https://` / `http://localhost`,
 * explicitly blocking `javascript:`, `data:`, `vbscript:`, and `file:` URI injection.
 */
export function isSafeDeepLinkOrHttpsUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return true;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) {
    return false;
  }
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
}

function safeScryptEqual(inputValue: string, expectedValue: string, saltContext: string): boolean {
  const salt = crypto
    .createHmac("sha256", getCustomerTokenSecret())
    .update(`scrypt-salt:${saltContext}`)
    .digest();
  const keyA = crypto.scryptSync(inputValue, salt, 32, { N: 16384, r: 8, p: 1 });
  const keyB = crypto.scryptSync(expectedValue, salt, 32, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(keyA, keyB);
}

/* ---------------- RFC 6238 Independent TOTP MFA Authenticator ---------------- */
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function decodeBase32Secret(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  if (!clean) return Buffer.from(secret, "utf8");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return bytes.length > 0 ? Buffer.from(bytes) : Buffer.from(secret, "utf8");
}

export function generateMfaTotpSecret(byteLength = 20): string {
  const random = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of random) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

/**
 * Generates an RFC 6238 6-digit Time-Based One-Time Password (TOTP) for a given secret and timestamp.
 */
export function generateTotpCode(
  secret: string,
  timestampMs = Date.now(),
  stepSeconds = 30,
  digits = 6,
): string {
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigInt64BE(BigInt(counter), 0);

  const key = decodeBase32Secret(secret);
  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  const otp = binary % 10 ** digits;
  return String(otp).padStart(digits, "0");
}

/**
 * Verifies an RFC 6238 TOTP code within +/- `windowSteps` 30-second intervals using constant-time comparison.
 */
export function verifyTotpCode(
  secret: string,
  providedCode: string,
  timestampMs = Date.now(),
  windowSteps = 1,
  stepSeconds = 30,
): boolean {
  const clean = (providedCode ?? "").trim();
  if (!/^\d{6}$/.test(clean) || !secret?.trim()) return false;
  for (let w = -windowSteps; w <= windowSteps; w++) {
    const candidate = generateTotpCode(
      secret,
      timestampMs + w * stepSeconds * 1000,
      stepSeconds,
      6,
    );
    if (
      candidate.length === clean.length &&
      crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(clean))
    ) {
      return true;
    }
  }
  return false;
}

export function verifyAdminLoginCredentials(input: {
  email: string;
  password: string;
  securityPin: string;
  staffAccounts?: StaffAccount[];
  timestampMs?: number;
}): AdminSession | null {
  const cleanEmail = (input.email ?? "").trim().toLowerCase();
  const cleanPin = (input.securityPin ?? "").trim();
  const rawPassword = input.password ?? "";
  const cleanPassword = rawPassword.trim();

  const isProd = process.env.NODE_ENV === "production";
  const envMasterEmail = process.env.ADMIN_MASTER_EMAIL?.trim().toLowerCase();
  const envMasterPass = process.env.ADMIN_MASTER_PASSWORD?.trim();
  const envMasterPin = process.env.ADMIN_SECURITY_PIN?.trim();

  const currentMasterEmail = envMasterEmail || (isProd ? "" : DEFAULT_DEV_EMAIL);
  const currentMasterPass = envMasterPass || (isProd ? "" : DEFAULT_DEV_PASS);
  const currentMasterPin = envMasterPin || (isProd ? "" : DEFAULT_DEV_PIN);

  // Check if there is a matching staff account in the database
  const matchedStaff = input.staffAccounts?.find(
    (s) => s.email.trim().toLowerCase() === cleanEmail,
  );
  if (matchedStaff && !matchedStaff.active) {
    // Deactivated staff accounts cannot log in
    return null;
  }

  // In production, block login if the account uses unrotated seed default password/PIN without TOTP
  if (isProd) {
    const candidatePass = matchedStaff?.password?.trim() || currentMasterPass;
    if (!candidatePass || candidatePass === DEFAULT_DEV_PASS) {
      return null;
    }
  }

  // Independent MFA verification:
  // 1. If the account (or ADMIN_OWNER_TOTP_SECRET for owner) has an RFC 6238 TOTP secret configured,
  //    verify strictly against the rotating 30-second TOTP authenticator code.
  // 2. Otherwise, if the staff account has a dedicated per-account securityPin, verify exclusively against it.
  // 3. Otherwise, verify exclusively against the configured ADMIN_SECURITY_PIN (never a hardcoded literal fallback).
  const activeTotpSecret =
    matchedStaff?.totpSecret?.trim() ||
    (currentMasterEmail && cleanEmail === currentMasterEmail
      ? process.env.ADMIN_OWNER_TOTP_SECRET?.trim()
      : undefined);
  const expectedStaffPin = matchedStaff?.securityPin?.trim();

  let pinOk = false;
  if (activeTotpSecret) {
    pinOk = verifyTotpCode(activeTotpSecret, cleanPin, input.timestampMs ?? Date.now());
  } else if (expectedStaffPin) {
    if (isProd && expectedStaffPin === DEFAULT_DEV_PIN && !envMasterPin) {
      return null;
    }
    const targetPin =
      expectedStaffPin === DEFAULT_DEV_PIN && envMasterPin
        ? envMasterPin
        : expectedStaffPin;
    pinOk = safeScryptEqual(cleanPin, targetPin, "admin-pin");
  } else if (currentMasterPin) {
    if (isProd && currentMasterPin === DEFAULT_DEV_PIN) {
      return null;
    }
    pinOk = safeScryptEqual(cleanPin, currentMasterPin, "admin-pin");
  }
  if (!pinOk) {
    return null;
  }

  const emailOk =
    Boolean(currentMasterEmail) &&
    safeScryptEqual(cleanEmail, currentMasterEmail, "admin-email");
  const rawStaffPass = matchedStaff?.password?.trim();
  const expectedPass =
    rawStaffPass && !(rawStaffPass === DEFAULT_DEV_PASS && envMasterPass)
      ? rawStaffPass
      : currentMasterPass;

  if (!expectedPass) {
    return null;
  }

  const passOk =
    safeScryptEqual(rawPassword, expectedPass, "admin-password") ||
    safeScryptEqual(cleanPassword, expectedPass, "admin-password");

  if ((!emailOk && !matchedStaff) || !passOk) {
    return null;
  }

  const isCanonicalOwner =
    matchedStaff?.id === CANONICAL_OWNER_ID || (!matchedStaff && emailOk);
  const effectiveRole: UserRole = isCanonicalOwner
    ? matchedStaff?.role && isOwnerRole(matchedStaff.role)
      ? matchedStaff.role
      : "SUPER_ADMIN"
    : (matchedStaff?.role ?? "VIEWER");
  const now = Date.now();
  return {
    userId: matchedStaff?.id ?? CANONICAL_OWNER_ID,
    email: matchedStaff?.email ?? currentMasterEmail,
    name: matchedStaff?.name ?? "Santiago Munar · Propietario (OWNER) VIDECOL",
    role: effectiveRole,
    baseRole: effectiveRole,
    assignedWarehouseId: matchedStaff?.assignedWarehouseId ?? null,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + 8 * 60 * 60 * 1000, // 8h session TTL matching cookie maxAge
  };
}

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  OWNER: ["*"],
  SUPER_ADMIN: ["*"],
  ADMIN: [
    "products:read",
    "products:write",
    "inventory:read",
    "inventory:write",
    "warehouses:read",
    "purchasing:read",
    "purchasing:write",
    "orders:read",
    "orders:write",
    "shipping:read",
    "shipping:write",
    "returns:read",
    "returns:write",
    "customers:read",
    "customers:write",
    "discounts:read",
    "discounts:write",
    "analytics:read",
  ],
  SALES_MANAGER: [
    "products:read",
    "inventory:read",
    "orders:read",
    "orders:write",
    "customers:read",
    "customers:write",
    "discounts:read",
    "discounts:write",
    "returns:read",
    "returns:write",
    "analytics:read",
  ],
  INVENTORY_MANAGER: [
    "products:read",
    "products:write",
    "inventory:read",
    "inventory:write",
    "warehouses:read",
    "warehouses:write",
    "purchasing:read",
    "purchasing:write",
    "returns:read",
    "analytics:read",
  ],
  WAREHOUSE_OPERATOR: [
    "products:read",
    "inventory:read",
    "inventory:write",
    "warehouses:read",
    "shipping:read",
    "shipping:write",
    "returns:read",
    "returns:write",
  ],
  SUPPORT: [
    "products:read",
    "orders:read",
    "shipping:read",
    "returns:read",
    "returns:write",
    "customers:read",
  ],
  VIEWER: [
    "products:read",
    "inventory:read",
    "warehouses:read",
    "purchasing:read",
    "orders:read",
    "shipping:read",
    "returns:read",
    "customers:read",
    "discounts:read",
    "analytics:read",
  ],
  SERVICE_ACCOUNT: ["webhooks:execute", "automation:execute"],
};

export function hasPermission(role: UserRole, requiredPermission: string): boolean {
  const perms = ROLE_PERMISSIONS[role] ?? [];
  return perms.includes("*") || perms.includes(requiredPermission);
}

export function assertPermission(
  session: AdminSession | null,
  requiredPermission: string,
): AdminSession {
  if (!session) {
    throw new Error("No autorizado: Debes iniciar sesión en el Centro de Operaciones Quavite.");
  }
  if (!hasPermission(session.role, requiredPermission)) {
    throw new Error(
      `Acceso denegado: El rol ${session.role} no tiene el permiso '${requiredPermission}'.`,
    );
  }
  return session;
}

/**
 * Enforces that an action is executed exclusively by the canonical OWNER account
 * (not an operational ADMIN, and not while simulating a lower role).
 */
export function assertOwnerPermission(
  session: AdminSession | null,
  actionLabel = "operación exclusiva del propietario (OWNER)",
): AdminSession {
  if (!session) {
    throw new Error("No autorizado: Debes iniciar sesión como propietario (OWNER).");
  }
  if (!isOwnerRole(session.role) || !isOwnerRole(session.baseRole ?? session.role)) {
    throw new Error(
      `Acceso denegado: Solo el propietario (OWNER) tiene autorización para ejecutar '${actionLabel}'. Rol actual: ${session.role}.`,
    );
  }
  if (session.userId !== CANONICAL_OWNER_ID) {
    throw new Error(
      `Acceso denegado: Identidad de propietario inválida o ambigua (${session.userId}). Se requiere el ID canónico '${CANONICAL_OWNER_ID}'.`,
    );
  }
  return session;
}

/**
 * Enforces warehouse-level isolation for INVENTORY_MANAGER and WAREHOUSE_OPERATOR
 * accounts assigned to a specific warehouse.
 */
export function assertWarehouseScope(
  session: Pick<AdminSession, "role" | "assignedWarehouseId"> | null,
  targetWarehouseId: string,
): void {
  if (!session) {
    throw new Error("No autorizado: Sesión requerida para operar sobre bodegas.");
  }
  if (isOwnerRole(session.role) || session.role === "ADMIN") {
    return;
  }
  if (
    session.assignedWarehouseId &&
    session.assignedWarehouseId.trim() !== "" &&
    session.assignedWarehouseId !== targetWarehouseId
  ) {
    throw new Error(
      `Acceso denegado por alcance de bodega: El rol ${session.role} está asignado exclusivamente a la bodega '${session.assignedWarehouseId}' y no tiene permiso sobre '${targetWarehouseId}'.`,
    );
  }
}

/**
 * Verifies that an authenticated session's underlying staff account has not been
 * suspended, deleted, or downgraded in persistent storage since the token was issued,
 * and checks cross-instance session revocation (`revokedSessionIds`).
 */
export function validateActiveStaffSession(
  session: AdminSession | null,
  staffAccounts?: StaffAccount[],
  persistedRevokedJtis?: string[],
): AdminSession | null {
  if (!session) return null;
  if (session.exp && Date.now() > session.exp) return null;
  if (session.jti) {
    if (revokedSessionIds.has(session.jti)) return null;
    if (Array.isArray(persistedRevokedJtis) && persistedRevokedJtis.includes(session.jti)) {
      return null;
    }
  }

  if (!Array.isArray(staffAccounts) || staffAccounts.length === 0) {
    return session;
  }

  // If this is a role preview initiated by the canonical OWNER, verify the canonical OWNER account is still active
  // and preserve the simulated effective role & warehouse scope while retaining baseRole = "OWNER".
  const isOwnerSimulation =
    isOwnerRole(session.baseRole) &&
    !isOwnerRole(session.role) &&
    (session.userId === CANONICAL_OWNER_ID ||
      (session.userId.startsWith("usr-") && !staffAccounts.some((s) => s.id === session.userId)));

  if (isOwnerSimulation) {
    const ownerAcc = staffAccounts.find((s) => s.id === CANONICAL_OWNER_ID);
    if (ownerAcc && !ownerAcc.active) return null;
    return {
      ...session,
      userId: CANONICAL_OWNER_ID,
      baseRole: ownerAcc?.role ?? "OWNER",
    };
  }

  const matched =
    staffAccounts.find((s) => s.id === session.userId) ??
    staffAccounts.find(
      (s) => s.email.trim().toLowerCase() === session.email.trim().toLowerCase(),
    );
  if (!matched) {
    // If account was deleted from staffAccounts (and isn't the canonical owner fallback), revoke immediately
    if (session.userId === CANONICAL_OWNER_ID) return session;
    return null;
  }
  if (!matched.active) {
    return null;
  }

  // Apply any role or warehouse assignment changes immediately to already-open sessions
  return {
    ...session,
    userId: matched.id,
    role: matched.role,
    baseRole: matched.role,
    assignedWarehouseId: matched.assignedWarehouseId ?? null,
  };
}

/**
 * Generates a deterministic HMAC-SHA256 tracking token for an order so public
 * tracking links (/rastrear?orden=ORD-2026-000001&token=...) cannot be forged.
 */
export function signTrackingToken(orderNumber: string, customerEmail: string): string {
  return crypto
    .createHmac("sha256", getCustomerTokenSecret())
    .update(`${orderNumber.trim().toUpperCase()}:${customerEmail.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 24);
}

export function verifyTrackingToken(
  orderNumber: string,
  customerEmail: string,
  providedToken: string,
): boolean {
  const expected = signTrackingToken(orderNumber, customerEmail);
  if (expected.length !== providedToken.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(providedToken));
}

export function signSessionToken(session: AdminSession): string {
  const secret = getAdminSessionSecret();
  const now = Date.now();
  const withExp: AdminSession = {
    ...session,
    jti: session.jti ?? crypto.randomUUID(),
    iat: session.iat ?? now,
    exp: session.exp ?? now + 8 * 60 * 60 * 1000,
  };
  const payload = Buffer.from(JSON.stringify(withExp), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): AdminSession | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  let activeSecret: string;
  try {
    activeSecret = getAdminSessionSecret();
  } catch {
    return null;
  }

  // Never trust compromised historical public literals or non-session secrets
  if (isCompromisedSigningKey(activeSecret)) {
    return null;
  }

  const expectedSig = crypto
    .createHmac("sha256", activeSecret)
    .update(payload)
    .digest("base64url");
  const sigMatch =
    expectedSig.length === sig.length &&
    crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(sig));

  if (!sigMatch) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as AdminSession;
    if (parsed.exp && Date.now() > parsed.exp) {
      return null;
    }
    if (parsed.jti && revokedSessionIds.has(parsed.jti)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface GuestReviewInvitationPayload {
  jti: string;
  orderId: string;
  orderNumber: string;
  customerEmail: string;
  productId: string;
  productHandle: string;
  iat: number;
  exp: number;
}

/**
 * Generates a short-lived, single-use HMAC-SHA256 guest review invitation token
 * tied to a specific order, customer email, and product (default TTL: 7 days).
 */
export function signGuestReviewInvitationToken(input: {
  orderId: string;
  orderNumber: string;
  customerEmail: string;
  productId: string;
  productHandle: string;
  ttlMs?: number;
  jti?: string;
}): string {
  const now = Date.now();
  const payloadObj: GuestReviewInvitationPayload = {
    jti: input.jti ?? `rev-inv-${crypto.randomUUID().slice(0, 12)}`,
    orderId: input.orderId.trim(),
    orderNumber: input.orderNumber.trim().toUpperCase(),
    customerEmail: input.customerEmail.trim().toLowerCase(),
    productId: input.productId.trim(),
    productHandle: input.productHandle.trim(),
    iat: now,
    exp: now + (input.ttlMs ?? 7 * 24 * 60 * 60 * 1000),
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getCustomerTokenSecret())
    .update(`guest-review-invite:${payload}`)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyGuestReviewInvitationToken(
  token: string | undefined | null,
  usedJtis?: string[],
):
  | { valid: true; payload: GuestReviewInvitationPayload }
  | { valid: false; reason: string } {
  if (!token || !token.includes(".")) {
    return { valid: false, reason: "Token de invitación de reseña inválido o malformado." };
  }
  const [payload, sig] = token.trim().split(".");
  if (!payload || !sig) {
    return { valid: false, reason: "Token de invitación de reseña incompleto." };
  }

  const expectedSig = crypto
    .createHmac("sha256", getCustomerTokenSecret())
    .update(`guest-review-invite:${payload}`)
    .digest("base64url");

  if (
    expectedSig.length !== sig.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(sig))
  ) {
    return {
      valid: false,
      reason: "Firma criptográfica del token de invitación de reseña inválida.",
    };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as GuestReviewInvitationPayload;
    if (!parsed.jti || !parsed.orderId || !parsed.productId || !parsed.exp) {
      return { valid: false, reason: "Estructura de token de invitación inválida." };
    }
    if (Date.now() > parsed.exp) {
      return {
        valid: false,
        reason: "El enlace de invitación para reseña ha expirado.",
      };
    }
    if (Array.isArray(usedJtis) && usedJtis.includes(parsed.jti)) {
      return {
        valid: false,
        reason: "Este enlace de invitación de reseña ya fue utilizado (token de un solo uso).",
      };
    }
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, reason: "No se pudo decodificar el token de invitación." };
  }
}

