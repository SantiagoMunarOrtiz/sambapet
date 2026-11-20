import crypto from "node:crypto";
import type { StaffAccount, UserRole } from "./types";

const SECRET =
  process.env.JWT_SECRET ??
  process.env.TRACKING_TOKEN_SECRET ??
  process.env.SHOPIFY_REVALIDATION_SECRET ??
  "quavite-enterprise-secret-key-colombia-2026";

const ADMIN_MASTER_EMAIL = (process.env.ADMIN_MASTER_EMAIL ?? "admin@quavite.co")
  .trim()
  .toLowerCase();
const ADMIN_MASTER_PASSWORD = process.env.ADMIN_MASTER_PASSWORD ?? "QuaviteAdmin2026!";
const ADMIN_SECURITY_PIN = process.env.ADMIN_SECURITY_PIN ?? "202600";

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

/* ---------------- Brute-Force Rate Limiting (In-Memory per IP) ---------------- */
interface RateLimitBucket {
  failures: number;
  lockedUntil: number;
}

const loginRateLimitMap = new Map<string, RateLimitBucket>();
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

export function checkLoginRateLimit(clientKey: string): {
  allowed: boolean;
  remainingSeconds: number;
} {
  const bucket = loginRateLimitMap.get(clientKey);
  if (!bucket) return { allowed: true, remainingSeconds: 0 };

  const now = Date.now();
  if (bucket.lockedUntil > now) {
    return {
      allowed: false,
      remainingSeconds: Math.ceil((bucket.lockedUntil - now) / 1000),
    };
  }

  if (bucket.lockedUntil !== 0 && bucket.lockedUntil <= now) {
    loginRateLimitMap.delete(clientKey);
  }

  return { allowed: true, remainingSeconds: 0 };
}

export function recordLoginAttempt(clientKey: string, success: boolean): void {
  if (success) {
    loginRateLimitMap.delete(clientKey);
    return;
  }
  const current = loginRateLimitMap.get(clientKey) ?? { failures: 0, lockedUntil: 0 };
  current.failures += 1;
  if (current.failures >= MAX_LOGIN_FAILURES) {
    current.lockedUntil = Date.now() + LOCKOUT_MS;
  }
  loginRateLimitMap.set(clientKey, current);
}

/* ---------------- Sliding-Window Endpoint Rate Limiter (Anti-Abuse / Anti-Enumeration) ---------------- */
interface EndpointWindowBucket {
  timestamps: number[];
}

const endpointRateLimitMap = new Map<string, EndpointWindowBucket>();

export function checkEndpointRateLimit(
  bucketKey: string,
  maxRequests = 30,
  windowMs = 60_000,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = endpointRateLimitMap.get(bucketKey);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    endpointRateLimitMap.set(bucketKey, { timestamps: recent });
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  endpointRateLimitMap.set(bucketKey, { timestamps: recent });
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
    .createHmac("sha256", SECRET)
    .update(`scrypt-salt:${saltContext}`)
    .digest();
  const keyA = crypto.scryptSync(inputValue, salt, 32, { N: 16384, r: 8, p: 1 });
  const keyB = crypto.scryptSync(expectedValue, salt, 32, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(keyA, keyB);
}

export function verifyAdminLoginCredentials(input: {
  email: string;
  password: string;
  securityPin: string;
  staffAccounts?: StaffAccount[];
}): AdminSession | null {
  const cleanEmail = input.email.trim().toLowerCase();
  const pinOk = safeScryptEqual(input.securityPin.trim(), ADMIN_SECURITY_PIN, "admin-pin");
  if (!pinOk) {
    return null;
  }

  // Check if there is a matching staff account in the database
  const matchedStaff = input.staffAccounts?.find(
    (s) => s.email.trim().toLowerCase() === cleanEmail,
  );
  if (matchedStaff && !matchedStaff.active) {
    // Deactivated staff accounts cannot log in
    return null;
  }

  const emailOk = safeScryptEqual(cleanEmail, ADMIN_MASTER_EMAIL, "admin-email");
  const expectedPass = matchedStaff?.password?.trim() || ADMIN_MASTER_PASSWORD;
  const passOk = safeScryptEqual(input.password, expectedPass, "admin-password");

  if ((!emailOk && !matchedStaff) || !passOk) {
    return null;
  }

  const effectiveRole: UserRole = matchedStaff?.role ?? "SUPER_ADMIN";
  const now = Date.now();
  return {
    userId: matchedStaff?.id ?? "usr-super-admin",
    email: matchedStaff?.email ?? ADMIN_MASTER_EMAIL,
    name: matchedStaff?.name ?? "Santiago Munar · Director de Operaciones VIDECOL",
    role: effectiveRole,
    baseRole: effectiveRole,
    assignedWarehouseId: matchedStaff?.assignedWarehouseId ?? null,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + 8 * 60 * 60 * 1000, // 8h session TTL
  };
}

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  SUPER_ADMIN: ["*"],
  ADMIN: [
    "products:read",
    "products:write",
    "inventory:read",
    "inventory:write",
    "warehouses:read",
    "warehouses:write",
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
    "settings:read",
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
 * Generates a deterministic HMAC-SHA256 tracking token for an order so public
 * tracking links (/rastrear?orden=ORD-2026-000001&token=...) cannot be forged.
 */
export function signTrackingToken(orderNumber: string, customerEmail: string): string {
  return crypto
    .createHmac("sha256", SECRET)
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
  const now = Date.now();
  const withExp: AdminSession = {
    ...session,
    jti: session.jti ?? crypto.randomUUID(),
    iat: session.iat ?? now,
    exp: session.exp ?? now + 8 * 60 * 60 * 1000,
  };
  const payload = Buffer.from(JSON.stringify(withExp), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): AdminSession | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  if (expectedSig.length !== sig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(sig))) return null;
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
