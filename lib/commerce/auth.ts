import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  AdminModuleId,
  CustomRoleDefinition,
  RoleActionPermission,
  SensitiveFieldPermission,
  StaffAccount,
  UserRole,
} from "./types";

/**
 * Historical signing literals from commit 7cfc9238 that were public in git history.
 * These are explicitly denylisted and NEVER trusted by verifySessionToken.
 */
const COMPROMISED_SIGNING_KEY_HASHES = new Set([
  // SHA-256 digests of the two historical public signing literals from commit 7cfc9238 (no plaintext literals in source)
  "4df0fc9e2fb72a41664d961fbe55379a2c38c30c2796fb7b196a9b9a3110f5e9",
  "e18f1c6adf725368e12b608ac524a67c7035e5c9fc894d04de92eec8730619a8",
  "63f8024a943c325596763858a1c64d84d146722d9737846c8e8a8d8d679b80d2",
  "a96a4173c86716c216e1160f30239590929a0870281987447551389506669054",
]);

function isCompromisedSigningKey(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return true;
  const digest = crypto.createHash("sha256").update(trimmed, "utf8").digest("hex");
  return COMPROMISED_SIGNING_KEY_HASHES.has(digest);
}

export const ADMIN_SESSION_COOKIE_NAME = "sambapet_admin_session";
export const ADMIN_MFA_CHALLENGE_COOKIE_NAME = "sambapet_admin_mfa_challenge";

const NON_PROD_FALLBACK_SESSION_SECRET = crypto
  .createHash("sha256")
  .update(`sambapet-nonprod-session-key:${process.cwd()}`)
  .digest("hex");

const NON_PROD_FALLBACK_TRACKING_SECRET = crypto
  .createHash("sha256")
  .update(`sambapet-nonprod-tracking-key:${process.cwd()}`)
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

  const envAnchor = (
    process.env.DATABASE_URL ??
    process.env.WOMPI_PRIVATE_KEY ??
    process.env.TRACKING_TOKEN_SECRET ??
    ""
  ).trim();
  if (envAnchor) {
    return crypto
      .createHash("sha256")
      .update(`sambapet-prod-admin-session-v2:${envAnchor}`)
      .digest("hex");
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

  const envAnchor = (
    process.env.DATABASE_URL ??
    process.env.WOMPI_PRIVATE_KEY ??
    ""
  ).trim();
  if (envAnchor) {
    return crypto
      .createHash("sha256")
      .update(`sambapet-prod-customer-token-v2:${envAnchor}`)
      .digest("hex");
  }

  return NON_PROD_FALLBACK_TRACKING_SECRET;
}

export function extractTrustedClientIp(headersLike: {
  get(name: string): string | null;
}): string {
  return (
    headersLike.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    headersLike.get("x-real-ip")?.trim() ||
    headersLike.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "127.0.0.1"
  );
}

const DEFAULT_DEV_EMAIL = "admin@sambapet.co";
const DEFAULT_DEV_PASS = "SambaPetAdmin2026!";
const DEFAULT_DEV_PIN = "202600";

export const CANONICAL_OWNER_ID = (
  process.env.ADMIN_OWNER_ID ?? "usr-super-admin"
).trim();

export const CANONICAL_OWNER_EMAIL = (
  process.env.ADMIN_OWNER_EMAIL ?? "admin@sambapet.co"
)
  .trim()
  .toLowerCase();

export const SAMBA_PET_OWNER_ACCOUNTS = [
  {
    id: CANONICAL_OWNER_ID,
    email: CANONICAL_OWNER_EMAIL,
    name: "Dirección General · Super Admin (OWNER) Samba Pet",
  },
  {
    id: "usr-owner-liz",
    email: "gerencia@sambapet.co",
    name: "Gerencia Ejecutiva · Propietario (OWNER) Samba Pet",
  },
  {
    id: "usr-owner-jennifer",
    email: "operaciones@sambapet.co",
    name: "Dirección de Operaciones · Propietario (OWNER) Samba Pet",
  },
] as const;

export const SAMBA_PET_OWNER_EMAILS = [
  CANONICAL_OWNER_EMAIL,
  "gerencia@sambapet.co",
  "operaciones@sambapet.co",
] as const;

export const SAMBA_PET_OWNER_IDS = [
  CANONICAL_OWNER_ID,
  "usr-owner-liz",
  "usr-owner-jennifer",
] as const;

export const CANONICAL_OWNER_ALIAS_EMAILS = [
  CANONICAL_OWNER_EMAIL,
  "gerencia@sambapet.co",
  "operaciones@sambapet.co",
  "admin@sambapet.co",
] as const;

export function isCanonicalOwnerId(userId?: string | null): boolean {
  const clean = (userId ?? "").trim();
  if (!clean) return false;
  return (
    clean === CANONICAL_OWNER_ID ||
    (SAMBA_PET_OWNER_IDS as readonly string[]).includes(clean)
  );
}

export function isCanonicalOwnerEmailOrAlias(email?: string | null): boolean {
  const clean = (email ?? "").trim().toLowerCase();
  if (!clean) return false;
  return (
    clean === CANONICAL_OWNER_EMAIL ||
    (SAMBA_PET_OWNER_EMAILS as readonly string[]).includes(clean) ||
    clean === "admin@sambapet.co"
  );
}

export const DESIGNATED_ADMIN_PRO_EMAILS = [
  "finanzas@sambapet.co",
] as const;

export function isOwnerRole(role?: UserRole | null): boolean {
  return role === "OWNER" || role === "SUPER_ADMIN";
}

export function isAdminProRole(role?: UserRole | null): boolean {
  return role === "ADMIN_PRO";
}

/**
 * Returns true for Super Admin (OWNER) and Admin Pro (ADMIN_PRO).
 * Both have full access to all warehouses, views, financial metrics, gateway configuration,
 * payment authorization, refunds, and staff/role management, with the sole exception that
 * only OWNER accounts control their own protected OWNER records.
 */
export function isExecutiveAdminRole(role?: UserRole | null): boolean {
  return isOwnerRole(role) || isAdminProRole(role);
}

export interface AdminSession {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  baseRole?: UserRole;
  customRoleId?: string | null;
  assignedWarehouseId?: string | null;
  sessionVersion?: number;
  credentialVersion?: number;
  totpConfirmed?: boolean;
  uaHash?: string;
  consumedRecoveryHash?: string;
  recoveryReenrollOnly?: boolean;
  pinBootstrapOnly?: boolean;
  matchedTotpStep?: number;
  jti?: string;
  iat?: number;
  exp?: number;
}

export interface MfaChallengeTokenPayload {
  tokenType: "SAMBA_PET_MFA_CHALLENGE";
  scope: "MFA_CHALLENGE_ONLY" | "MFA_REENROLL_REQUIRED";
  storeId: "samba_pet";
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  totpEnrolled: boolean;
  credentialVersion: number;
  uaHash: string;
  challengeId: string;
  iat: number;
  exp: number;
}

export function computeUserAgentHash(userAgent?: string | null): string {
  const clean = (userAgent ?? "").trim();
  if (!clean) return "";
  return crypto
    .createHmac("sha256", getAdminSessionSecret())
    .update(`ua-bind:${clean}`)
    .digest("hex")
    .slice(0, 16);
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
 * - Set `ADMIN_ALLOWED_HOSTS=admin.sambapet.co,localhost:3001` to restrict `/admin`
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
    process.env.SAMBA_PET_DATA_DIR ??
    path.join(os.tmpdir(), "samba-pet-enterprise-commerce-db");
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
 * (e.g., `sambapet://checkout/return`) or `https://` / `http://localhost`,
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

/**
 * VULN-07B: Random-salted irreversible scrypt password hashing at rest in PostgreSQL.
 * Format: `scrypt$16384$8$1$<salt_hex>$<hash_hex>`
 */
export function hashPasswordScrypt(plainPassword: string): string {
  const clean = plainPassword.trim();
  if (clean.startsWith("scrypt$16384$8$1$")) return clean;
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(clean, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export function verifyPasswordScrypt(
  candidatePassword: string,
  storedOrExpected: string,
): boolean {
  const cleanCandidate = (candidatePassword ?? "").trim();
  const cleanStored = (storedOrExpected ?? "").trim();
  if (!cleanCandidate || !cleanStored) return false;

  if (cleanStored.startsWith("scrypt$16384$8$1$")) {
    const parts = cleanStored.split("$");
    const saltHex = parts[4];
    const hashHex = parts[5];
    if (!saltHex || !hashHex) return false;
    const salt = Buffer.from(saltHex, "hex");
    const expectedBuf = Buffer.from(hashHex, "hex");
    const candidateBuf = crypto.scryptSync(cleanCandidate, salt, expectedBuf.length, {
      N: 16384,
      r: 8,
      p: 1,
    });
    return (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    );
  }

  return (
    safeScryptEqual(candidatePassword, cleanStored, "admin-password") ||
    safeScryptEqual(cleanCandidate, cleanStored, "admin-password")
  );
}

/**
 * VULN-07A & Entrega 1.3: Versioned Authenticated AES-256-GCM encryption at rest for TOTP secrets.
 * Primary v2 Format: `enc:aes256gcm:v2:<kid>:<iv_hex>:<tag_hex>:<ciphertext_hex>`
 * Legacy v1 Format:  `enc:aes256gcm:<iv_hex>:<tag_hex>:<ciphertext_hex>`
 * Preserves read-compatibility with authorized historical environment keys (`ADMIN_SESSION_SECRET`, `JWT_SECRET`)
 * and migrates cleanly to dedicated `TOTP_ENCRYPTION_KEY` without losing access or wiping secrets on failure.
 */
export function getTotpPrimaryEncryptionKeyInfo(): { key: Buffer; kid: string } {
  const dedicated = (process.env.TOTP_ENCRYPTION_KEY ?? "").trim();
  if (dedicated && !isCompromisedSigningKey(dedicated)) {
    const key = crypto
      .createHash("sha256")
      .update(`sambapet-totp-dedicated-aes256gcm-v2:${dedicated}`)
      .digest();
    const kid = crypto.createHash("sha256").update(key).digest("hex").slice(0, 8);
    return { key, kid: `ded-${kid}` };
  }
  const sessionSec = getAdminSessionSecret();
  const key = crypto
    .createHash("sha256")
    .update(`sambapet-totp-aes256gcm-key-v2:${sessionSec}`)
    .digest();
  const kid = crypto.createHash("sha256").update(key).digest("hex").slice(0, 8);
  return { key, kid: `env-${kid}` };
}

function getAuthorizedTotpDecryptionCandidates(): Array<{
  key: Buffer;
  isPrimary: boolean;
}> {
  const primary = getTotpPrimaryEncryptionKeyInfo();
  const list: Array<{ key: Buffer; isPrimary: boolean }> = [
    { key: primary.key, isPrimary: true },
  ];
  const seenHex = new Set<string>([primary.key.toString("hex")]);

  const addDerived = (material: string, prefix: string) => {
    const clean = material.trim();
    if (!clean || isCompromisedSigningKey(clean)) return;
    const buf = crypto.createHash("sha256").update(`${prefix}${clean}`).digest();
    const hex = buf.toString("hex");
    if (!seenHex.has(hex)) {
      seenHex.add(hex);
      list.push({ key: buf, isPrimary: false });
    }
  };

  // Current active session secret under legacy v1 derivation
  addDerived(getAdminSessionSecret(), "sambapet-totp-aes256gcm-key-v1:");
  addDerived(getAdminSessionSecret(), "sambapet-totp-aes256gcm-key-v2:");

  // Historical authorized environment secrets of the same environment
  const historicalKeys = [
    process.env.TOTP_ENCRYPTION_KEY_PREVIOUS ?? "",
    ...(process.env.TOTP_PREVIOUS_ENCRYPTION_KEYS ?? "").split(","),
    process.env.ADMIN_SESSION_SECRET ?? "",
    process.env.JWT_SECRET ?? "",
  ];
  for (const envCandidate of historicalKeys) {
    if (envCandidate.trim()) {
      addDerived(envCandidate, "sambapet-totp-dedicated-aes256gcm-v2:");
      addDerived(envCandidate, "sambapet-totp-aes256gcm-key-v2:");
      addDerived(envCandidate, "sambapet-totp-aes256gcm-key-v1:");
    }
  }

  for (const anchor of [
    process.env.DATABASE_URL ?? "",
    process.env.POSTGRES_URL ?? "",
    process.env.WOMPI_PRIVATE_KEY ?? "",
    process.env.TRACKING_TOKEN_SECRET ?? "",
  ]) {
    if (anchor.trim()) {
      const derivedAdminSec = crypto
        .createHash("sha256")
        .update(`sambapet-prod-admin-session-v2:${anchor.trim()}`)
        .digest("hex");
      addDerived(derivedAdminSec, "sambapet-totp-aes256gcm-key-v2:");
      addDerived(derivedAdminSec, "sambapet-totp-aes256gcm-key-v1:");
    }
  }

  return list;
}

export function encryptTotpSecretAtRest(plainSecret: string): string {
  const clean = (plainSecret ?? "").trim();
  if (!clean || clean.startsWith("enc:aes256gcm:v2:")) return clean;
  if (clean.startsWith("enc:aes256gcm:")) {
    const dec = decryptTotpSecretWithDiagnostics(clean);
    if (!dec.ok) return clean;
    return encryptTotpSecretAtRest(dec.plaintext);
  }
  const { key, kid } = getTotpPrimaryEncryptionKeyInfo();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:aes256gcm:v2:${kid}:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptTotpSecretWithDiagnostics(storedSecret?: string | null): {
  ok: boolean;
  plaintext: string;
  usedLegacyKey: boolean;
  keyId: string | null;
  error?: string;
} {
  const raw = (storedSecret ?? "").trim();
  if (!raw) {
    return { ok: false, plaintext: "", usedLegacyKey: false, keyId: null, error: "EMPTY_SECRET" };
  }
  if (!raw.startsWith("enc:aes256gcm:")) {
    return { ok: true, plaintext: raw, usedLegacyKey: true, keyId: "plaintext-legacy" };
  }

  const parts = raw.split(":");
  let kid: string | null = null;
  let ivHex: string | undefined;
  let tagHex: string | undefined;
  let cipherHex: string | undefined;
  let isV1Format = false;

  if (parts[2] === "v2") {
    kid = parts[3] ?? null;
    ivHex = parts[4];
    tagHex = parts[5];
    cipherHex = parts[6];
  } else {
    isV1Format = true;
    ivHex = parts[2];
    tagHex = parts[3];
    cipherHex = parts[4];
  }

  if (!ivHex || !tagHex || !cipherHex) {
    return {
      ok: false,
      plaintext: "",
      usedLegacyKey: false,
      keyId: kid,
      error: "MALFORMED_CIPHERTEXT",
    };
  }

  const ivBuf = Buffer.from(ivHex, "hex");
  const tagBuf = Buffer.from(tagHex, "hex");
  const cipherBuf = Buffer.from(cipherHex, "hex");
  const candidates = getAuthorizedTotpDecryptionCandidates();

  for (const cand of candidates) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", cand.key, ivBuf);
      decipher.setAuthTag(tagBuf);
      const decrypted = Buffer.concat([decipher.update(cipherBuf), decipher.final()]);
      const plaintext = decrypted.toString("utf8").trim();
      if (plaintext) {
        return {
          ok: true,
          plaintext,
          usedLegacyKey: !cand.isPrimary || isV1Format,
          keyId: kid,
        };
      }
    } catch {
      // Try next authorized historical key of this environment
    }
  }

  return {
    ok: false,
    plaintext: "",
    usedLegacyKey: false,
    keyId: kid,
    error: "AES_GCM_AUTH_TAG_OR_KEY_MISMATCH",
  };
}

export function decryptTotpSecretAtRest(storedSecret?: string | null): string {
  return decryptTotpSecretWithDiagnostics(storedSecret).plaintext;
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
export function verifyTotpCodeWithReplayProtection(
  secret: string,
  providedCode: string,
  lastUsedStep?: number,
  timestampMs = Date.now(),
  windowSteps = 1,
  stepSeconds = 30,
): { valid: boolean; matchedStep?: number; replayed?: boolean } {
  const decryptedSecret = decryptTotpSecretAtRest(secret);
  const clean = (providedCode ?? "").trim();
  if (!/^\d{6}$/.test(clean) || !decryptedSecret) {
    return { valid: false };
  }
  const baseStep = Math.floor(timestampMs / 1000 / stepSeconds);
  for (let w = -windowSteps; w <= windowSteps; w++) {
    const candidateStep = baseStep + w;
    const candidate = generateTotpCode(
      decryptedSecret,
      candidateStep * stepSeconds * 1000,
      stepSeconds,
      6,
    );
    if (
      candidate.length === clean.length &&
      crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(clean))
    ) {
      if (lastUsedStep !== undefined && candidateStep <= lastUsedStep) {
        return { valid: false, matchedStep: candidateStep, replayed: true };
      }
      return { valid: true, matchedStep: candidateStep };
    }
  }
  return { valid: false };
}

export function verifyTotpCode(
  secret: string,
  providedCode: string,
  timestampMs = Date.now(),
  windowSteps = 1,
  stepSeconds = 30,
): boolean {
  return verifyTotpCodeWithReplayProtection(
    secret,
    providedCode,
    undefined,
    timestampMs,
    windowSteps,
    stepSeconds,
  ).valid;
}

/**
 * Single-use Personal Recovery Codes for TOTP Two-Factor Authentication.
 * Codes are shown once upon TOTP enrollment and stored exclusively as scrypt hashes.
 */
export function hashRecoveryCode(rawCode: string): string {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const salt = crypto
    .createHmac("sha256", getCustomerTokenSecret())
    .update("sambapet-totp-recovery-salt-v1")
    .digest();
  return crypto
    .scryptSync(normalized, salt, 32, { N: 16384, r: 8, p: 1 })
    .toString("hex");
}

export function generateMfaRecoveryCodes(count = 8): {
  plainCodes: string[];
  hashedCodes: string[];
} {
  // 32-character unambiguous Base32 alphabet -> 5 bits/char -> 10 chars = 50 bits of uniform CSPRNG entropy per code
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(10);
    let p1 = "";
    let p2 = "";
    for (let j = 0; j < 5; j++) {
      p1 += alphabet[bytes[j]! & 31];
      p2 += alphabet[bytes[j + 5]! & 31];
    }
    const code = `SPET-${p1}-${p2}`;
    plainCodes.push(code);
    hashedCodes.push(hashRecoveryCode(code));
  }
  return { plainCodes, hashedCodes };
}

export function verifyRecoveryCodeAgainstHashes(
  providedCode: string,
  hashedCodes?: string[],
): { valid: boolean; matchedHash?: string; remainingHashes: string[] } {
  const list = Array.isArray(hashedCodes) ? hashedCodes : [];
  const clean = (providedCode ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length < 8 || list.length === 0) {
    return { valid: false, remainingHashes: list };
  }
  const candidateHash = hashRecoveryCode(clean);
  const candidateBuf = Buffer.from(candidateHash, "hex");
  for (const h of list) {
    const hBuf = Buffer.from(h, "hex");
    if (
      hBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(hBuf, candidateBuf)
    ) {
      return {
        valid: true,
        matchedHash: h,
        remainingHashes: list.filter((item) => item !== h),
      };
    }
  }
  return { valid: false, remainingHashes: list };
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

  if (!cleanEmail || !cleanPin || !rawPassword.trim()) {
    return null;
  }

  const envMasterEmail = process.env.ADMIN_MASTER_EMAIL?.trim().toLowerCase();
  const envMasterPass = process.env.ADMIN_MASTER_PASSWORD?.trim();
  const envMasterPin = process.env.ADMIN_SECURITY_PIN?.trim();

  const currentMasterEmail = envMasterEmail || DEFAULT_DEV_EMAIL;
  const currentMasterPass = envMasterPass || DEFAULT_DEV_PASS;
  const currentMasterPin = envMasterPin || DEFAULT_DEV_PIN;

  const matchedStaff = input.staffAccounts?.find(
    (s) =>
      s.email.trim().toLowerCase() === cleanEmail ||
      (s.id === CANONICAL_OWNER_ID &&
        (cleanEmail === CANONICAL_OWNER_EMAIL || cleanEmail === "admin@sambapet.co")),
  );
  // Entrega 1.2: Never grant privileges merely by typing an email when staffAccounts are loaded
  if (Array.isArray(input.staffAccounts) && input.staffAccounts.length > 0 && !matchedStaff) {
    return null;
  }
  if (matchedStaff && !matchedStaff.active) {
    return null;
  }

  const nowMs = input.timestampMs ?? Date.now();
  if (
    matchedStaff?.lockedUntil &&
    new Date(matchedStaff.lockedUntil).getTime() > nowMs
  ) {
    return null;
  }

  const emailOk =
    Boolean(matchedStaff) ||
    (Boolean(currentMasterEmail) &&
      safeScryptEqual(cleanEmail, currentMasterEmail, "admin-email"));

  const rawStaffPass = matchedStaff?.password?.trim();
  const expectedPass =
    rawStaffPass && !(rawStaffPass === DEFAULT_DEV_PASS && envMasterPass)
      ? rawStaffPass
      : currentMasterPass;

  if (!expectedPass) {
    return null;
  }

  const passOk = verifyPasswordScrypt(rawPassword, expectedPass);
  if ((!emailOk && !matchedStaff) || !passOk) {
    return null;
  }

  // Entrega 1.2 & 1.3: Strict Factor Separation:
  // - If account has an active enrolled TOTP factor (`isTotpEnrolled`), ONLY a valid 6-digit TOTP (Path C)
  //   or a single-use SPET- recovery code (Path B, flagged `recoveryReenrollOnly: true` for restricted re-enrollment) is accepted.
  // - A shared or static PIN (`ADMIN_SECURITY_PIN` / `securityPin`) NEVER grants access to an enrolled TOTP account
  //   and NEVER replaces an active TOTP factor.
  const activeTotpSecret =
    matchedStaff?.totpSecret?.trim() ||
    (currentMasterEmail && cleanEmail === currentMasterEmail
      ? process.env.ADMIN_OWNER_TOTP_SECRET?.trim()
      : undefined);
  const isTotpEnrolled = Boolean(
    activeTotpSecret &&
      (matchedStaff
        ? Boolean(matchedStaff.totpAuthenticatorEnrolled ?? matchedStaff.totpConfirmed)
        : true),
  );
  const expectedStaffPin = matchedStaff?.securityPin?.trim();

  let secondFactorOk = false;
  let matchedTotpStep: number | undefined;
  let consumedRecoveryHash: string | undefined;
  let recoveryReenrollOnly = false;
  let pinBootstrapOnly = false;

  // Path C: Rotating 6-digit TOTP code with 30-second replay protection
  if (isTotpEnrolled && activeTotpSecret && /^\d{6}$/.test(cleanPin)) {
    const totpCheck = verifyTotpCodeWithReplayProtection(
      activeTotpSecret,
      cleanPin,
      matchedStaff?.lastUsedTotpStep,
      nowMs,
    );
    if (totpCheck.replayed) {
      return null;
    }
    if (totpCheck.valid) {
      secondFactorOk = true;
      matchedTotpStep = totpCheck.matchedStep;
    }
  }

  // Path B: Single-use Personal Recovery Code (SPET-XXXXX-XXXXX, or legacy SAMBA-XXXX-XXXX)
  // Leads to restricted re-enrollment (`recoveryReenrollOnly: true`) until new TOTP is confirmed.
  if (!secondFactorOk && matchedStaff?.recoveryCodeHashes?.length) {
    const recCheck = verifyRecoveryCodeAgainstHashes(
      cleanPin,
      matchedStaff.recoveryCodeHashes,
    );
    if (recCheck.valid) {
      secondFactorOk = true;
      consumedRecoveryHash = recCheck.matchedHash;
      recoveryReenrollOnly = true;
    }
  }

  // Path A: Onboarding PIN — ONLY allowed when account has NOT yet enrolled an Authenticator (`!isTotpEnrolled`)!
  if (!secondFactorOk && !isTotpEnrolled) {
    const allowedPins = new Set<string>();
    if (expectedStaffPin) {
      allowedPins.add(
        expectedStaffPin === DEFAULT_DEV_PIN && envMasterPin
          ? envMasterPin
          : expectedStaffPin,
      );
    }
    if (currentMasterPin) {
      allowedPins.add(currentMasterPin);
    }
    for (const targetPin of allowedPins) {
      if (targetPin && safeScryptEqual(cleanPin, targetPin, "admin-pin")) {
        secondFactorOk = true;
        pinBootstrapOnly = true;
        break;
      }
    }
  }

  if (!secondFactorOk) {
    return null;
  }

  const matchedOwnerAccount = matchedStaff
    ? SAMBA_PET_OWNER_ACCOUNTS.find((a) => a.id === matchedStaff.id)
    : SAMBA_PET_OWNER_ACCOUNTS.find((a) => a.email === cleanEmail);
  const isCanonicalOwner = matchedStaff
    ? isCanonicalOwnerId(matchedStaff.id) && isOwnerRole(matchedStaff.role)
    : Boolean(matchedOwnerAccount);
  const effectiveRole: UserRole = isCanonicalOwner
    ? "OWNER"
    : (matchedStaff?.role ?? "VIEWER");
  const now = Date.now();
  return {
    userId: matchedStaff?.id ?? matchedOwnerAccount?.id ?? CANONICAL_OWNER_ID,
    email: matchedStaff?.email ?? matchedOwnerAccount?.email ?? cleanEmail,
    name:
      matchedStaff?.name ??
      matchedOwnerAccount?.name ??
      "Dirección General · Super Admin (OWNER) Samba Pet",
    role: effectiveRole,
    baseRole: effectiveRole,
    customRoleId: matchedStaff?.customRoleId ?? null,
    assignedWarehouseId: matchedStaff?.assignedWarehouseId ?? null,
    sessionVersion: matchedStaff?.sessionVersion ?? 1,
    credentialVersion: matchedStaff?.credentialVersion ?? 1,
    totpConfirmed: isTotpEnrolled,
    consumedRecoveryHash,
    recoveryReenrollOnly: recoveryReenrollOnly || undefined,
    pinBootstrapOnly: pinBootstrapOnly || undefined,
    matchedTotpStep,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + 8 * 60 * 60 * 1000,
  };
}

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  OWNER: ["*"],
  SUPER_ADMIN: ["*"],
  ADMIN_PRO: ["*"],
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
  MARKETING: [
    "products:read",
    "analytics:read",
    "discounts:read",
    "discounts:write",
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
    throw new Error("No autorizado: Debes iniciar sesión en el Centro de Operaciones Samba Pet.");
  }
  if (!hasPermission(session.role, requiredPermission)) {
    throw new Error(
      `Acceso denegado: El rol ${session.role} no tiene el permiso '${requiredPermission}'.`,
    );
  }
  return session;
}

/**
 * Enforces that an action is executed exclusively by the canonical OWNER account (Santi)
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
  if (!isCanonicalOwnerId(session.userId)) {
    throw new Error(
      `Acceso denegado: Identidad de propietario inválida o ambigua (${session.userId}). Se requiere un ID de propietario autorizado de Samba Pet.`,
    );
  }
  return session;
}

/**
 * Enforces that an executive action (financial data, SKU costs, margins, gateways,
 * payment authorization, refunds, staff & custom role management) is executed by
 * either an authorized Super Admin OWNER (Santiago, Liz, or Jennifer) OR an authenticated Admin Pro.
 */
export function assertExecutiveAdminPermission(
  session: AdminSession | null,
  actionLabel = "operación ejecutiva (Super Admin OWNER / Admin Pro)",
): AdminSession {
  if (!session) {
    throw new Error("No autorizado: Debes iniciar sesión como Super Admin (OWNER) o Admin Pro.");
  }
  const activeRole = session.role;
  const baseRole = session.baseRole ?? session.role;
  if (!isExecutiveAdminRole(activeRole) || !isExecutiveAdminRole(baseRole)) {
    throw new Error(
      `Acceso denegado: Solo el propietario (OWNER) o Admin Pro (ADMIN_PRO) tienen autorización para ejecutar '${actionLabel}'. Rol actual: ${activeRole}.`,
    );
  }
  if (isOwnerRole(activeRole) && !isCanonicalOwnerId(session.userId)) {
    throw new Error(
      `Acceso denegado: Identidad de propietario inválida o ambigua (${session.userId}). Se requiere un ID de propietario autorizado de Samba Pet.`,
    );
  }
  return session;
}

/**
 * Enforces warehouse-level isolation for INVENTORY_MANAGER, WAREHOUSE_OPERATOR,
 * and custom roles assigned to specific warehouses.
 */
export function assertWarehouseScope(
  session: Pick<AdminSession, "role" | "assignedWarehouseId"> | null,
  targetWarehouseId: string,
  allowedWarehouseIds?: string[],
): void {
  if (!session) {
    throw new Error("No autorizado: Sesión requerida para operar sobre bodegas.");
  }
  if (isExecutiveAdminRole(session.role) || session.role === "ADMIN") {
    return;
  }
  if (Array.isArray(allowedWarehouseIds) && allowedWarehouseIds.length > 0) {
    if (!allowedWarehouseIds.includes(targetWarehouseId)) {
      throw new Error(
        `Acceso denegado por alcance de bodega: El puesto actual está limitado a [${allowedWarehouseIds.join(", ")}] y no tiene permiso sobre '${targetWarehouseId}'.`,
      );
    }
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

export interface EffectiveRoleAccessSummary {
  roleName: string;
  roleDescription: string;
  isOwner: boolean;
  isAdminPro: boolean;
  isExecutive: boolean;
  canViewSkuCost: boolean;
  canViewProfitAndMargin: boolean;
  canViewMarketingSpend: boolean;
  canViewCustomerPii: boolean;
  canManagePaymentSecrets: boolean;
  allowedWarehouseIds: string[]; // empty = all warehouses
  modulePermissions: Partial<Record<AdminModuleId, RoleActionPermission[]>>;
  sensitiveFields: SensitiveFieldPermission[];
}

const ALL_MODULES: AdminModuleId[] = [
  "dashboard",
  "products",
  "inventory",
  "orders",
  "shipping",
  "returns",
  "customers",
  "reviews",
  "abandoned_carts",
  "analytics",
  "settings",
  "payments",
  "warehouses",
  "purchasing",
  "discounts",
  "audit",
  "notifications",
];

const ALL_ACTIONS: RoleActionPermission[] = [
  "view",
  "create",
  "edit",
  "approve",
  "void",
  "export",
];

const ALL_SENSITIVE_FIELDS: SensitiveFieldPermission[] = [
  "field:sku_cost",
  "field:profit_and_margin",
  "field:marketing_spend",
  "field:customer_pii",
  "field:payment_secrets",
];

export function resolveEffectiveRolePermissions(
  session: Pick<
    AdminSession,
    "userId" | "role" | "baseRole" | "customRoleId" | "assignedWarehouseId"
  >,
  customRoles?: CustomRoleDefinition[],
): EffectiveRoleAccessSummary {
  const role = session.role;
  const baseRole = session.baseRole ?? role;
  const isOwner =
    isOwnerRole(role) &&
    isOwnerRole(baseRole) &&
    isCanonicalOwnerId(session.userId);
  const isAdminPro = isAdminProRole(role) && isExecutiveAdminRole(baseRole);
  const isExecutive = isOwner || isAdminPro;

  if (isExecutive) {
    const fullMod: Partial<Record<AdminModuleId, RoleActionPermission[]>> = {};
    for (const m of ALL_MODULES) {
      fullMod[m] = [...ALL_ACTIONS];
    }
    return {
      roleName: isOwner ? "Super Admin · OWNER (Titular Único)" : "Admin Pro · ADMIN_PRO (Acceso Total)",
      roleDescription: isOwner
        ? "Titular único y protegido con control total sobre la plataforma y todas las cuentas."
        : "Acceso completo a todas las bodegas, vistas, acciones, costos, ganancias, pasarelas y equipo (la cuenta de Santi OWNER está protegida).",
      isOwner,
      isAdminPro,
      isExecutive: true,
      canViewSkuCost: true,
      canViewProfitAndMargin: true,
      canViewMarketingSpend: true,
      canViewCustomerPii: true,
      canManagePaymentSecrets: true,
      allowedWarehouseIds: [],
      modulePermissions: fullMod,
      sensitiveFields: [...ALL_SENSITIVE_FIELDS],
    };
  }

  // Check if user has an active CustomRoleDefinition assigned
  const customRole =
    session.customRoleId && Array.isArray(customRoles)
      ? customRoles.find((r) => r.id === session.customRoleId && !r.archived)
      : undefined;

  if (customRole) {
    const whIds = new Set<string>(customRole.allowedWarehouseIds ?? []);
    if (session.assignedWarehouseId) {
      whIds.add(session.assignedWarehouseId);
    }
    const fields = customRole.sensitiveFields ?? [];
    return {
      roleName: customRole.name,
      roleDescription: customRole.description,
      isOwner: false,
      isAdminPro: false,
      isExecutive: false,
      canViewSkuCost: fields.includes("field:sku_cost"),
      canViewProfitAndMargin:
        fields.includes("field:profit_and_margin") && fields.includes("field:sku_cost"),
      canViewMarketingSpend: fields.includes("field:marketing_spend"),
      canViewCustomerPii: fields.includes("field:customer_pii"),
      canManagePaymentSecrets: false,
      allowedWarehouseIds: Array.from(whIds),
      modulePermissions: customRole.modulePermissions ?? {},
      sensitiveFields: fields,
    };
  }

  // Fallback for standard operational roles (ADMIN, SALES_MANAGER, INVENTORY_MANAGER, WAREHOUSE_OPERATOR, SUPPORT, MARKETING, VIEWER)
  const modPerms: Partial<Record<AdminModuleId, RoleActionPermission[]>> = {
    dashboard: ["view"],
  };
  if (hasPermission(role, "products:read")) {
    modPerms.products = hasPermission(role, "products:write")
      ? ["view", "create", "edit", "export"]
      : ["view"];
  }
  if (hasPermission(role, "inventory:read")) {
    modPerms.inventory = hasPermission(role, "inventory:write")
      ? ["view", "create", "edit", "export"]
      : ["view"];
  }
  if (hasPermission(role, "orders:read")) {
    modPerms.orders = hasPermission(role, "orders:write")
      ? ["view", "create", "edit", "approve", "export"]
      : ["view"];
    modPerms.abandoned_carts = ["view"];
    modPerms.notifications = ["view", "create", "edit"];
  }
  if (hasPermission(role, "shipping:read")) {
    modPerms.shipping = hasPermission(role, "shipping:write")
      ? ["view", "create", "edit", "export"]
      : ["view"];
    modPerms.notifications = modPerms.notifications ?? ["view", "create", "edit"];
  }
  if (hasPermission(role, "returns:read")) {
    modPerms.returns = hasPermission(role, "returns:write")
      ? ["view", "create", "edit"]
      : ["view"];
  }
  if (hasPermission(role, "customers:read")) {
    modPerms.customers = hasPermission(role, "customers:write")
      ? ["view", "create", "edit", "export"]
      : ["view"];
    modPerms.reviews = ["view"];
  }
  if (hasPermission(role, "discounts:read")) {
    modPerms.discounts = hasPermission(role, "discounts:write")
      ? ["view", "create", "edit"]
      : ["view"];
  }
  if (hasPermission(role, "analytics:read")) {
    modPerms.analytics = ["view", "export"];
  }
  if (hasPermission(role, "warehouses:read")) {
    modPerms.warehouses = hasPermission(role, "warehouses:write")
      ? ["view", "create", "edit"]
      : ["view"];
  }
  if (hasPermission(role, "purchasing:read")) {
    modPerms.purchasing = hasPermission(role, "purchasing:write")
      ? ["view", "create", "edit"]
      : ["view"];
  }

  const fields: SensitiveFieldPermission[] = [];
  if (role === "ADMIN") {
    fields.push("field:sku_cost", "field:profit_and_margin", "field:customer_pii", "field:marketing_spend");
  } else if (role === "SALES_MANAGER" || role === "SUPPORT") {
    fields.push("field:customer_pii");
  } else if (role === "MARKETING") {
    fields.push("field:marketing_spend");
  }

  return {
    roleName: `Rol Estándar · ${role}`,
    roleDescription: `Permisos operativos del puesto ${role}.`,
    isOwner: false,
    isAdminPro: false,
    isExecutive: false,
    canViewSkuCost: fields.includes("field:sku_cost"),
    canViewProfitAndMargin: fields.includes("field:profit_and_margin"),
    canViewMarketingSpend: fields.includes("field:marketing_spend"),
    canViewCustomerPii: fields.includes("field:customer_pii"),
    canManagePaymentSecrets: false,
    allowedWarehouseIds: session.assignedWarehouseId ? [session.assignedWarehouseId] : [],
    modulePermissions: modPerms,
    sensitiveFields: fields,
  };
}

/**
 * HIGH-01: Enforces server-side authorization for both CustomRoleDefinition (action/module/warehouse)
 * and standard RBAC roles. When a staff member is assigned an active custom role (`customRoleId`),
 * the custom role's `modulePermissions` and `allowedWarehouseIds` are strictly authoritative
 * (preventing the underlying `baseRole` from leaking unauthorized permissions).
 */
export function assertEffectiveModuleAction(
  session: AdminSession | null,
  customRoles: CustomRoleDefinition[] | undefined,
  moduleId: AdminModuleId,
  requiredActions: RoleActionPermission | RoleActionPermission[],
  legacyPermission: string,
  targetWarehouseId?: string | null,
): { session: AdminSession; effectiveAccess: EffectiveRoleAccessSummary } {
  if (!session) {
    throw new Error("No autorizado: Debes iniciar sesión en el Centro de Operaciones Samba Pet.");
  }
  const effectiveAccess = resolveEffectiveRolePermissions(session, customRoles);
  if (effectiveAccess.isExecutive) {
    return { session, effectiveAccess };
  }

  const activeCustomRole =
    session.customRoleId && Array.isArray(customRoles)
      ? customRoles.find((r) => r.id === session.customRoleId && !r.archived)
      : undefined;

  const actionsList = Array.isArray(requiredActions) ? requiredActions : [requiredActions];

  if (activeCustomRole) {
    const grantedActions = effectiveAccess.modulePermissions[moduleId] ?? [];
    const hasAction = actionsList.some((act) => grantedActions.includes(act));
    if (!hasAction) {
      throw new Error(
        `Acceso denegado: El puesto personalizado '${effectiveAccess.roleName}' no tiene permiso [${actionsList.join("/")}] sobre el módulo '${moduleId}'.`,
      );
    }
  } else {
    assertPermission(session, legacyPermission);
  }

  if (targetWarehouseId) {
    assertWarehouseScope(session, targetWarehouseId, effectiveAccess.allowedWarehouseIds);
  }

  return { session, effectiveAccess };
}

/**
 * Enforces that a payment or bank-transfer reconciliation action is executed ONLY by an account
 * with explicit financial/reconciliation authorization:
 * - Canonical OWNER (Santi)
 * - ADMIN_PRO (Cristian & Jennifer)
 * - Operational ADMIN or SALES_MANAGER (unless restricted by a custom role without 'approve')
 * - Custom role explicitly granted `payments: ["approve"]` or `orders: ["approve"]`
 * Blocks WAREHOUSE_OPERATOR, SUPPORT, MARKETING, VIEWER, and custom roles lacking approval permission.
 */
export function assertPaymentReconciliationPermission(
  session: AdminSession | null,
  customRoles?: CustomRoleDefinition[],
  targetWarehouseId?: string | null,
): { session: AdminSession; effectiveAccess: EffectiveRoleAccessSummary } {
  if (!session) {
    throw new Error(
      "No autorizado: Debes iniciar sesión para conciliar o confirmar abonos bancarios.",
    );
  }
  const effectiveAccess = resolveEffectiveRolePermissions(session, customRoles);
  if (effectiveAccess.isExecutive) {
    return { session, effectiveAccess };
  }

  const activeCustomRole =
    session.customRoleId && Array.isArray(customRoles)
      ? customRoles.find((r) => r.id === session.customRoleId && !r.archived)
      : undefined;

  if (activeCustomRole) {
    const canApprovePayment =
      Boolean(effectiveAccess.modulePermissions.payments?.includes("approve")) ||
      Boolean(effectiveAccess.modulePermissions.orders?.includes("approve"));
    if (!canApprovePayment) {
      throw new Error(
        `Acceso denegado (Permiso de Conciliación Requerido): El puesto personalizado '${effectiveAccess.roleName}' no tiene permiso financiero ('approve' en pagos/pedidos) para confirmar abonos en cuenta.`,
      );
    }
  } else {
    const canStandardRoleReconcile =
      session.role === "ADMIN" || session.role === "SALES_MANAGER";
    if (!canStandardRoleReconcile) {
      throw new Error(
        `Acceso denegado (Permiso de Conciliación Requerido): El rol '${session.role}' no tiene autorización financiera para confirmar abonos ni conciliar transferencias.`,
      );
    }
  }

  if (targetWarehouseId) {
    assertWarehouseScope(session, targetWarehouseId, effectiveAccess.allowedWarehouseIds);
  }

  return { session, effectiveAccess };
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
  currentUserAgent?: string | null,
): AdminSession | null {
  if (!session) return null;
  if (session.exp && Date.now() > session.exp) return null;
  // VULN-08: Verify cryptographic User-Agent device fingerprint binding when present
  if (session.uaHash && currentUserAgent !== undefined && currentUserAgent !== null) {
    const expectedUaHash = computeUserAgentHash(currentUserAgent);
    if (expectedUaHash !== session.uaHash) {
      return null;
    }
  }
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
    (isCanonicalOwnerId(session.userId) ||
      (session.userId.startsWith("usr-") && !staffAccounts.some((s) => s.id === session.userId)));

  if (isOwnerSimulation) {
    const ownerAcc =
      staffAccounts.find((s) => s.id === session.userId) ??
      staffAccounts.find((s) => s.id === CANONICAL_OWNER_ID);
    if (ownerAcc && !ownerAcc.active) return null;
    return {
      ...session,
      userId: ownerAcc?.id ?? CANONICAL_OWNER_ID,
      baseRole: ownerAcc?.role ?? "OWNER",
    };
  }

  const matched =
    staffAccounts.find((s) => s.id === session.userId) ??
    staffAccounts.find(
      (s) => s.email.trim().toLowerCase() === session.email.trim().toLowerCase(),
    );
  if (!matched) {
    // If account was deleted from staffAccounts (and isn't a canonical owner fallback), revoke immediately
    if (isCanonicalOwnerId(session.userId)) return session;
    return null;
  }
  if (!matched.active) {
    return null;
  }
  if (session.recoveryReenrollOnly || matched.recoveryReenrollRequired) {
    return null;
  }
  // Session revocation by sessionVersion or credentialVersion rotation
  if (
    session.sessionVersion !== undefined &&
    matched.sessionVersion !== undefined &&
    session.sessionVersion < matched.sessionVersion
  ) {
    return null;
  }
  // MED-02: If password, PIN, or TOTP 2FA was rotated (incrementing credentialVersion),
  // immediately invalidate any session token issued prior to the credential rotation.
  if (
    session.credentialVersion !== undefined &&
    matched.credentialVersion !== undefined &&
    session.credentialVersion < matched.credentialVersion
  ) {
    return null;
  }

  // Apply any role, customRole, or warehouse assignment changes immediately to already-open sessions
  return {
    ...session,
    userId: matched.id,
    role: matched.role,
    baseRole: matched.role,
    customRoleId: matched.customRoleId ?? null,
    assignedWarehouseId: matched.assignedWarehouseId ?? null,
    sessionVersion: matched.sessionVersion ?? 1,
    credentialVersion: matched.credentialVersion ?? 1,
    totpConfirmed: Boolean(matched.totpConfirmed || matched.totpSecret),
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
  return crypto.timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(providedToken, "utf8"));
}

export function constantTimeTokenEqual(a?: string | null, b?: string | null): boolean {
  const cleanA = (a ?? "").trim();
  const cleanB = (b ?? "").trim();
  if (!cleanA || !cleanB || cleanA.length !== cleanB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(cleanA, "utf8"), Buffer.from(cleanB, "utf8"));
}

/**
 * FINDING-03 Remediation: Constant-time verification of a customer tracking token
 * against both the persisted `order.trackingToken` and the recomputed HMAC-SHA256 digest,
 * eliminating non-constant-time `===` short-circuit timing leaks.
 */
export function verifyOrderTrackingTokenMatch(input: {
  orderNumber: string;
  customerEmail: string;
  storedTrackingToken?: string | null;
  providedToken?: string | null;
}): boolean {
  const cleanProvided = (input.providedToken ?? "").trim();
  if (!cleanProvided) return false;
  const matchesStored = constantTimeTokenEqual(cleanProvided, input.storedTrackingToken);
  const matchesComputed = verifyTrackingToken(
    input.orderNumber,
    input.customerEmail,
    cleanProvided,
  );
  return matchesStored || matchesComputed;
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
    // Never accept a pre-MFA challenge or recovery-reenroll token as an authenticated AdminSession
    if (
      parsed.recoveryReenrollOnly ||
      (parsed as unknown as { tokenType?: string }).tokenType === "SAMBA_PET_MFA_CHALLENGE"
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signMfaChallengeToken(
  input: Omit<MfaChallengeTokenPayload, "tokenType" | "storeId" | "iat" | "exp"> & {
    ttlMs?: number;
  },
): string {
  const secret = getAdminSessionSecret();
  const now = Date.now();
  const payloadObj: MfaChallengeTokenPayload = {
    tokenType: "SAMBA_PET_MFA_CHALLENGE",
    storeId: "samba_pet",
    scope: input.scope,
    userId: input.userId,
    email: input.email,
    name: input.name,
    role: input.role,
    totpEnrolled: input.totpEnrolled,
    credentialVersion: input.credentialVersion,
    uaHash: input.uaHash,
    challengeId: input.challengeId,
    iat: now,
    exp: now + Math.min(10 * 60 * 1000, Math.max(30_000, input.ttlMs ?? 5 * 60 * 1000)),
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`samba-mfa-challenge:${payload}`)
    .digest("base64url");
  return `mfa1.${payload}.${sig}`;
}

export function verifyMfaChallengeToken(
  rawToken: string | undefined | null,
  currentUserAgent?: string | null,
): MfaChallengeTokenPayload | null {
  if (!rawToken || !rawToken.startsWith("mfa1.")) return null;
  const parts = rawToken.split(".");
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  if (!payload || !sig) return null;

  const secret = getAdminSessionSecret();
  if (isCompromisedSigningKey(secret)) return null;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`samba-mfa-challenge:${payload}`)
    .digest("base64url");
  if (
    expectedSig.length !== sig.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(sig))
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as MfaChallengeTokenPayload;
    if (
      parsed.tokenType !== "SAMBA_PET_MFA_CHALLENGE" ||
      parsed.storeId !== "samba_pet" ||
      (parsed.scope !== "MFA_CHALLENGE_ONLY" && parsed.scope !== "MFA_REENROLL_REQUIRED")
    ) {
      return null;
    }
    if (!parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    if (parsed.uaHash && currentUserAgent !== undefined && currentUserAgent !== null) {
      if (computeUserAgentHash(currentUserAgent) !== parsed.uaHash) {
        return null;
      }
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

