import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  decryptTotpSecretWithDiagnostics,
  encryptTotpSecretAtRest,
} from "./auth";
import { eventBus } from "./events";
import {
  ensureEnvLocalLoaded,
  ensurePostgresMigrationsApplied,
  fetchPostgresStateSync,
  getPostgresPool,
  isPostgresCircuitOpen,
  isPostgresConfigured,
  sanitizeDatabaseError,
  syncRelationalTablesInTx,
  tripPostgresCircuitBreaker,
} from "./postgres";
import {
  createInitialSeedState,
  DEFAULT_CUSTOM_ROLES,
  DEFAULT_STAFF_ACCOUNTS,
  RESTORED_PUBLISHED_REVIEWS,
  type CommerceDatabaseState,
} from "./seed";
import type { AuditLogEntry, RealtimeEventName, SystemNotification, UserRole } from "./types";
import crypto from "node:crypto";

// Store outside the Next.js project tree in an isolated Samba Pet directory so Turbopack's
// file watcher never triggers hot-reload loops and VIDECOL data is never mixed.
const DATA_DIR =
  process.env.QUAVITE_DATA_DIR ?? path.join(os.tmpdir(), "samba-pet-enterprise-commerce-db");

interface PendingEvent {
  event: RealtimeEventName;
  data: unknown;
}

export interface StorageAdapterInspection {
  adapter: "SHARED_TRANSACTIONAL_VOLUME" | "POSTGRES_CONFIGURED" | "EPHEMERAL_LOCAL_TMPDIR";
  dataDir: string;
  dbFile: string;
  lockFile: string;
  isSharedAcrossInstances: boolean;
  isVercelServerless: boolean;
  productionReady: boolean;
  warning: string | null;
}

export function inspectStorageAdapter(customDataDir?: string): StorageAdapterInspection {
  ensureEnvLocalLoaded();
  const effectiveDir = customDataDir ?? process.env.QUAVITE_DATA_DIR ?? DATA_DIR;
  const hasExplicitSharedDir = Boolean(process.env.QUAVITE_DATA_DIR?.trim());
  const hasValidPostgres = isPostgresConfigured() && process.env.SAMBA_PET_USE_POSTGRES !== "false";
  const isVercel = process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);

  if (hasValidPostgres && process.env.QUAVITE_FORCE_EPHEMERAL_CHECK !== "1") {
    return {
      adapter: "POSTGRES_CONFIGURED",
      dataDir: effectiveDir,
      dbFile: path.join(effectiveDir, "samba-pet-store-prod-v1.json"),
      lockFile: path.join(effectiveDir, "samba-pet-store-prod-v1.json.lock"),
      isSharedAcrossInstances: true,
      isVercelServerless: isVercel,
      productionReady: true,
      warning: null,
    };
  }

  if (hasExplicitSharedDir && !isVercel) {
    return {
      adapter: "SHARED_TRANSACTIONAL_VOLUME",
      dataDir: effectiveDir,
      dbFile: path.join(effectiveDir, "samba-pet-store-prod-v1.json"),
      lockFile: path.join(effectiveDir, "samba-pet-store-prod-v1.json.lock"),
      isSharedAcrossInstances: true,
      isVercelServerless: false,
      productionReady: true,
      warning: null,
    };
  }

  return {
    adapter: "EPHEMERAL_LOCAL_TMPDIR",
    dataDir: effectiveDir,
    dbFile: path.join(effectiveDir, "samba-pet-store-prod-v1.json"),
    lockFile: path.join(effectiveDir, "samba-pet-store-prod-v1.json.lock"),
    isSharedAcrossInstances: hasExplicitSharedDir && !isVercel,
    isVercelServerless: isVercel,
    productionReady: !isVercel && process.env.NODE_ENV !== "production",
    warning:
      "Almacenamiento basado en sistema de archivos local (/tmp). En despliegues serverless multi-instancia (Vercel), cada función tiene un /tmp aislado y efímero; se requiere PostgreSQL compartido (DATABASE_URL) antes de habilitar pagos reales en producción.",
  };
}

export function getWaterFilterFirstPriorityScore(p: {
  id?: string;
  reference?: string;
  handle?: string;
  title?: string;
  businessLine?: string;
  category?: string;
  productType?: string;
}): number {
  const id = (p.id ?? "").toLowerCase();
  const ref = (p.reference ?? "").toUpperCase();
  const handle = (p.handle ?? "").toLowerCase();
  const title = (p.title ?? "").toLowerCase();

  // 1. Flagship Galletas de Hígado Horneadas Samba Pet -> #1 (Score 0)
  if (
    id === "prod-fil-001" ||
    ref === "SNK-001" ||
    handle === "galletas-de-higado-samba-pet" ||
    title.includes("galletas de hígado")
  ) {
    return 0;
  }

  // 2. Alimento Seco Balanceado Horneado Samba Pet -> #2 (Score 1)
  if (
    id === "prod-car-001" ||
    ref === "ALI-001" ||
    handle === "alimento-seco-horneado-perros-samba-pet" ||
    title.includes("alimento seco")
  ) {
    return 1;
  }

  // 3. Pouch Dispensador Hermético de Paseo -> #3 (Score 2)
  if (
    id === "prod-eco-001" ||
    ref === "ACC-001" ||
    handle === "pouch-dispensador-hermetico-paseo-samba-pet" ||
    title.includes("pouch dispensador")
  ) {
    return 2;
  }

  // 4. Kit Integral Paseo y Nutrición Canina -> #4 (Score 3)
  if (
    id === "prod-kit-001" ||
    ref === "KIT-001" ||
    handle === "kit-entrenamiento-y-nutricion-perros-samba-pet"
  ) {
    return 3;
  }

  return 4;
}

export function sortProductsWaterFilterFirst<
  T extends {
    id?: string;
    reference?: string;
    handle?: string;
    title?: string;
    businessLine?: string;
    category?: string;
    productType?: string;
  },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const scoreA = getWaterFilterFirstPriorityScore(a);
    const scoreB = getWaterFilterFirstPriorityScore(b);
    return scoreA - scoreB;
  });
}

function isLegacyVidecolProduct(p: {
  handle?: string;
  title?: string;
  category?: string;
}): boolean {
  const h = (p.handle ?? "").toLowerCase();
  const t = (p.title ?? "").toLowerCase();
  const c = (p.category ?? "").toLowerCase();
  return (
    h === "quavite-chrome-pro" ||
    h === "cartucho-aragon-multietapa" ||
    h.includes("bagazo") ||
    h.includes("fecula-maiz") ||
    h.includes("cpla") ||
    t.includes("geyser") ||
    t.includes("aragon") ||
    t.includes("bagazo") ||
    t.includes("fécula de maíz") ||
    c.includes("accesorios y paseo")
  );
}

function normalizeHydratedState(parsed: CommerceDatabaseState): CommerceDatabaseState {
  const seedRef = createInitialSeedState();

  // If state contains legacy VIDECOL water filter or bagazo products, reset catalog to Samba Pet seed
  if (
    !Array.isArray(parsed.products) ||
    parsed.products.length === 0 ||
    parsed.products.some((p) => isLegacyVidecolProduct(p))
  ) {
    parsed.products = JSON.parse(JSON.stringify(seedRef.products));
    parsed.inventoryLevels = JSON.parse(JSON.stringify(seedRef.inventoryLevels));
    parsed.warehouses = JSON.parse(JSON.stringify(seedRef.warehouses));
    parsed.suppliers = JSON.parse(JSON.stringify(seedRef.suppliers));
    parsed.discounts = JSON.parse(JSON.stringify(seedRef.discounts));
  }

  parsed.payments = Array.isArray(parsed.payments) ? parsed.payments : [];
  parsed.webhookEvents = Array.isArray(parsed.webhookEvents) ? parsed.webhookEvents : [];
  parsed.abandonedCarts = Array.isArray(parsed.abandonedCarts) ? parsed.abandonedCarts : [];
  parsed.unsubscribedEmails = Array.isArray(parsed.unsubscribedEmails)
    ? parsed.unsubscribedEmails
    : [];
  parsed.abandonedCartConfig = parsed.abandonedCartConfig ?? {
    inactivityThresholdMinutes: 30,
    firstReminderHours: 1,
    secondReminderHours: 24,
    finalReminderHours: 72,
    maxRetries: 3,
  };
  parsed.wompiRuntimeAuth = parsed.wompiRuntimeAuth ?? {
    livePaymentsExplicitlyAuthorized:
      process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED === "true",
    authorizedByEmail: null,
    authorizedAt: null,
  };
  if (
    process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED === "true" &&
    !parsed.wompiRuntimeAuth.authorizedByEmail
  ) {
    parsed.wompiRuntimeAuth.livePaymentsExplicitlyAuthorized = true;
  }

  parsed.reviews = Array.isArray(parsed.reviews)
    ? parsed.reviews.filter(
        (r) =>
          !r.id.startsWith("rev-0") &&
          !r.id.startsWith("rev-eco-") &&
          !r.productTitle?.toLowerCase().includes("geyser") &&
          !r.productTitle?.toLowerCase().includes("bagazo"),
      )
    : RESTORED_PUBLISHED_REVIEWS.map((r) => ({ ...r }));

  for (const seedRev of RESTORED_PUBLISHED_REVIEWS) {
    if (!parsed.reviews.some((r) => r.id === seedRev.id)) {
      parsed.reviews.push({ ...seedRev });
    }
  }

  parsed.staffAccounts =
    Array.isArray(parsed.staffAccounts) && parsed.staffAccounts.length > 0
      ? parsed.staffAccounts
      : DEFAULT_STAFF_ACCOUNTS.map((s) => ({ ...s }));

  for (const seedStaff of DEFAULT_STAFF_ACCOUNTS) {
    const existingStaff = parsed.staffAccounts.find(
      (s) =>
        s.id === seedStaff.id ||
        s.email.toLowerCase() === seedStaff.email.toLowerCase() ||
        (seedStaff.id === "usr-super-admin" &&
          s.email.toLowerCase() === "admin@sambapet.co"),
    );
    if (!existingStaff) {
      parsed.staffAccounts.push({ ...seedStaff });
    } else if (
      seedStaff.id === "usr-super-admin" ||
      seedStaff.id === "usr-owner-liz" ||
      seedStaff.id === "usr-owner-jennifer"
    ) {
      existingStaff.id = seedStaff.id;
      existingStaff.email = seedStaff.email;
      existingStaff.name = seedStaff.name;
      existingStaff.role = "OWNER";
      existingStaff.active = true;
      existingStaff.assignedWarehouseId = null;
      existingStaff.customRoleId = null;
      existingStaff.sessionVersion = existingStaff.sessionVersion ?? 1;
    } else if (seedStaff.id === "usr-admin-pro-cristian") {
      existingStaff.id = seedStaff.id;
      existingStaff.email = seedStaff.email;
      existingStaff.name = seedStaff.name;
      existingStaff.role = "ADMIN_PRO";
      existingStaff.active = true;
      existingStaff.assignedWarehouseId = null;
      existingStaff.customRoleId = null;
      existingStaff.sessionVersion = existingStaff.sessionVersion ?? 1;
    } else {
      existingStaff.sessionVersion = existingStaff.sessionVersion ?? 1;
    }
  }

  // Entrega 1.1 & 1.3: Never wipe active TOTP secrets or disable MFA on decryption failures.
  // Migrate readable legacy v1 ciphertexts seamlessly; expire stale pendingTotpSecret challenges cleanly.
  for (const staff of parsed.staffAccounts) {
    if (staff.totpSecret) {
      const diag = decryptTotpSecretWithDiagnostics(staff.totpSecret);
      if (diag.ok) {
        staff.totpDecryptionIncidentAt = null;
        staff.totpAuthenticatorEnrolled =
          staff.totpAuthenticatorEnrolled ?? Boolean(staff.totpConfirmed ?? true);
        staff.totpConfirmed = staff.totpAuthenticatorEnrolled;
        if (diag.usedLegacyKey) {
          staff.totpSecret = encryptTotpSecretAtRest(diag.plaintext);
        }
      } else {
        // Preserve encrypted secret intact and record incident timestamp — NEVER disable MFA!
        staff.totpAuthenticatorEnrolled =
          staff.totpAuthenticatorEnrolled ?? Boolean(staff.totpConfirmed ?? true);
        staff.totpConfirmed = staff.totpAuthenticatorEnrolled;
        staff.totpDecryptionIncidentAt =
          staff.totpDecryptionIncidentAt ?? new Date().toISOString();
      }
    } else {
      staff.totpAuthenticatorEnrolled = false;
      staff.totpConfirmed = false;
    }

    if (
      staff.pendingTotpExpiresAt &&
      Date.parse(staff.pendingTotpExpiresAt) <= Date.now()
    ) {
      staff.pendingTotpSecret = undefined;
      staff.pendingTotpExpiresAt = null;
      staff.pendingTotpChallengeId = null;
    }

    if (
      staff.lockedUntil &&
      new Date(staff.lockedUntil).getTime() <= Date.now()
    ) {
      staff.lockedUntil = null;
      staff.failedLoginAttempts = 0;
    }
  }

  parsed.customRoles =
    Array.isArray(parsed.customRoles) && parsed.customRoles.length > 0
      ? parsed.customRoles
      : DEFAULT_CUSTOM_ROLES.map((cr) => ({ ...cr }));
  for (const seedRole of DEFAULT_CUSTOM_ROLES) {
    if (!parsed.customRoles.some((r) => r.id === seedRole.id)) {
      parsed.customRoles.push({ ...seedRole });
    }
  }

  parsed.telemetryEvents = Array.isArray(parsed.telemetryEvents)
    ? parsed.telemetryEvents
    : [];
  parsed.includeDemoReviewsInStorefront =
    parsed.includeDemoReviewsInStorefront ?? false;
  parsed.codSettings = parsed.codSettings ?? {
    preferredCodCarrier: "COORDINADORA",
    coordinadoraApiConfigured: Boolean(process.env.COORDINADORA_API_KEY?.trim()),
    automatedMessagingConfigured: Boolean(
      process.env.WHATSAPP_CLOUD_API_TOKEN?.trim() || process.env.TWILIO_AUTH_TOKEN?.trim(),
    ),
    requireOrderConfirmationBeforeDispatch: true,
    allowShippingPrepaymentOption: true,
    allowFullCodWithoutAdvance: true,
    defaultRequireShippingAdvanceForCod: false,
    cancellationAndAdvanceRefundPolicy:
      "Si el pedido se cancela antes del despacho físico con guía activa, cualquier anticipo de envío se reembolsa al 100%. Si el paquete es despachado y rechazado injustificadamente en destino, el anticipo cubre el flete de salida según términos informados en el checkout de Samba Pet.",
  };

  parsed.sequences = { ...seedRef.sequences, ...parsed.sequences };
  for (const p of parsed.products) {
    const seedProd = seedRef.products.find((sp) => sp.id === p.id || sp.handle === p.handle);
    if (seedProd) {
      p.images = JSON.parse(JSON.stringify(seedProd.images));
      for (const v of p.variants) {
        const seedVar = seedProd.variants.find((sv) => sv.id === v.id || sv.sku === v.sku);
        if (seedVar?.imageUrl) {
          v.imageUrl = seedVar.imageUrl;
        } else if (seedProd.images[0]?.url) {
          v.imageUrl = seedProd.images[0].url;
        }
      }
    }
    if (!p.businessLine) {
      p.businessLine = p.reference?.startsWith("ACC")
        ? "ECOLOGICAL_PRODUCTS"
        : "WATER_FILTERS";
    }
    if (!p.cardConfig) {
      p.cardConfig = {
        backgroundColor: "#FFF8F0",
        imageScale: 1,
        imagePositionX: 50,
        imagePositionY: 50,
        objectFit: "cover",
      };
    }
  }

  // Entrega 2: NEVER delete or hide any order on read (no <= $5.000 COP rule, no orderNumber rule,
  // no automatic deletion from ORDER_DELETED audit logs). Classify `isTestOrder = true` ONLY when an order
  // consists EXCLUSIVELY of legacy SKU `TEST-MP-1500` AND carries explicit test evidence.
  if (Array.isArray(parsed.orders)) {
    for (const ord of parsed.orders) {
      const items = ord.items ?? [];
      const exclusivelyTestMp1500 =
        items.length > 0 &&
        items.every(
          (it) =>
            (it.sku ?? "").trim().toUpperCase() === "TEST-MP-1500" ||
            it.productId === "prod-test-1500",
        );
      const hasExplicitTestEvidence =
        Boolean(ord.isTestOrder && exclusivelyTestMp1500) ||
        (ord.tags ?? []).some((t) =>
          ["TEST_ORDER", "TEST_EVIDENCE", "SYNTHETIC_TEST"].includes(t.toUpperCase()),
        ) ||
        /\b(test|prueba)\b/i.test(`${ord.notes ?? ""} ${ord.internalNotes ?? ""} ${ord.customerEmail ?? ""}`);
      ord.isTestOrder = Boolean(exclusivelyTestMp1500 && hasExplicitTestEvidence);
    }
  }

  parsed.checkoutDrafts = parsed.checkoutDrafts ?? {};
  parsed.paymentIncidents = Array.isArray(parsed.paymentIncidents)
    ? parsed.paymentIncidents
    : [];
  parsed.adminPushSubscriptions = Array.isArray(parsed.adminPushSubscriptions)
    ? parsed.adminPushSubscriptions
    : [];
  parsed.adminPushDeliveries = Array.isArray(parsed.adminPushDeliveries)
    ? parsed.adminPushDeliveries
    : [];
  parsed.distributedLeases = parsed.distributedLeases ?? {};
  parsed.gatewaySyncTelemetry = parsed.gatewaySyncTelemetry ?? {
    WOMPI: {
      provider: "WOMPI",
      lastSuccessAt: null,
      lastAttemptAt: null,
      lastCursorIso: null,
      pendingCount: 0,
      incidentsCount: 0,
      lastError: null,
      supportsReferenceSearch: Boolean(process.env.WOMPI_PRIVATE_KEY?.trim()),
    },
    MERCADO_PAGO: {
      provider: "MERCADO_PAGO",
      lastSuccessAt: null,
      lastAttemptAt: null,
      lastCursorIso: null,
      pendingCount: 0,
      incidentsCount: 0,
      lastError: null,
      supportsReferenceSearch: Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN?.trim()),
    },
  };

  parsed.products = sortProductsWaterFilterFirst(parsed.products);

  for (const seedLvl of seedRef.inventoryLevels) {
    const productStillExists = parsed.products.some(
      (p) =>
        p.id === seedLvl.productId &&
        p.variants.some((v) => v.id === seedLvl.variantId),
    );
    if (
      productStillExists &&
      !parsed.inventoryLevels.some(
        (l) => l.variantId === seedLvl.variantId && l.warehouseId === seedLvl.warehouseId,
      )
    ) {
      parsed.inventoryLevels.push(seedLvl);
    }
  }

  for (const mov of parsed.inventoryMovements ?? []) {
    if (!mov.businessLine) {
      const prod = parsed.products.find((p) => p.id === mov.productId);
      mov.businessLine = prod?.businessLine ?? "WATER_FILTERS";
      mov.productTitle = mov.productTitle ?? prod?.title;
    }
  }
  for (const ord of parsed.orders ?? []) {
    for (const item of ord.items ?? []) {
      if (!item.businessLineSnapshot) {
        const prod = parsed.products.find((p) => p.id === item.productId);
        item.businessLineSnapshot = prod?.businessLine ?? "WATER_FILTERS";
        item.categorySnapshot = item.categorySnapshot ?? prod?.category ?? "Snacks y Galletas";
        item.presentationSnapshot = item.presentationSnapshot ?? item.variantTitle;
      }
    }
  }
  parsed.discounts = Array.isArray(parsed.discounts) ? parsed.discounts : [];
  for (const seedDisc of seedRef.discounts) {
    const existingDisc = parsed.discounts.find(
      (d) => d.code.toUpperCase() === seedDisc.code.toUpperCase(),
    );
    const wasDiscDeleted = (parsed.auditLogs ?? []).some(
      (a) => a.action === "DISCOUNT_DELETED" && a.entityId === seedDisc.id,
    );
    if (!existingDisc && !wasDiscDeleted) {
      parsed.discounts.unshift({ ...seedDisc });
    }
  }
  return parsed;
}

export class TransactionalCommerceDB {
  private state: CommerceDatabaseState | null = null;
  private lastDiskMtimeMs = 0;
  private lastPgSyncAtMs = 0;
  private pgCircuitOpenUntilMs = 0;
  private hydratingPromise: Promise<CommerceDatabaseState> | null = null;
  private lockPromise: Promise<void> = Promise.resolve();
  private readonly dataDir: string;
  private readonly dbFile: string;
  private readonly lockFile: string;
  private readonly lockTimeoutMs: number;
  private readonly staleLockThresholdMs: number;
  private readonly usePostgres: boolean;
  private readonly pgTenantId: string;
  private readonly syncRelationalTables: boolean;

  constructor(
    customDbFile?: string,
    options?: {
      lockTimeoutMs?: number;
      staleLockThresholdMs?: number;
      forcePostgres?: boolean;
      pgTenantId?: string;
      syncRelationalTables?: boolean;
    },
  ) {
    ensureEnvLocalLoaded();
    if (customDbFile) {
      this.dbFile = customDbFile;
      this.dataDir = path.dirname(customDbFile);
    } else {
      this.dataDir = process.env.QUAVITE_DATA_DIR ?? DATA_DIR;
      this.dbFile = path.join(this.dataDir, "samba-pet-store-prod-v1.json");
    }
    this.lockFile = `${this.dbFile}.lock`;
    this.lockTimeoutMs =
      options?.lockTimeoutMs ??
      Number(process.env.QUAVITE_DB_LOCK_TIMEOUT_MS ?? 5000);
    this.staleLockThresholdMs =
      options?.staleLockThresholdMs ??
      Number(process.env.QUAVITE_DB_STALE_LOCK_MS ?? 15000);

    const isUnitTestProcess =
      Boolean(process.env.NODE_TEST_CONTEXT) ||
      Boolean(customDbFile) ||
      Boolean(process.env.QUAVITE_DATA_DIR?.trim());
    this.usePostgres =
      options?.forcePostgres === true
        ? isPostgresConfigured()
        : !isUnitTestProcess &&
          process.env.SAMBA_PET_USE_POSTGRES !== "false" &&
          isPostgresConfigured();

    const defaultTenantId =
      process.env.VERCEL_ENV === "preview" ? "samba_pet_preview" : "samba_pet_prod";
    this.pgTenantId = options?.pgTenantId ?? defaultTenantId;
    this.syncRelationalTables =
      options?.syncRelationalTables ?? this.usePostgres;
  }

  getPgTenantId(): string {
    return this.pgTenantId;
  }

  getLockFilePath(): string {
    return this.lockFile;
  }

  getDbFilePath(): string {
    return this.dbFile;
  }

  private async acquireCrossProcessLock(): Promise<() => void> {
    try {
      if (!fs.existsSync(/*turbopackIgnore: true*/ this.dataDir)) {
        fs.mkdirSync(/*turbopackIgnore: true*/ this.dataDir, { recursive: true });
      }
    } catch {
      // Ignore if read-only
    }

    const start = Date.now();
    while (true) {
      try {
        const fd = fs.openSync(/*turbopackIgnore: true*/ this.lockFile, "wx");
        fs.writeFileSync(fd, `${process.pid}:${Date.now()}`, "utf8");
        fs.closeSync(fd);
        return () => {
          try {
            fs.unlinkSync(/*turbopackIgnore: true*/ this.lockFile);
          } catch {
            // Ignore unlink error
          }
        };
      } catch {
        try {
          const stat = fs.statSync(/*turbopackIgnore: true*/ this.lockFile);
          if (Date.now() - stat.mtimeMs > this.staleLockThresholdMs) {
            fs.unlinkSync(/*turbopackIgnore: true*/ this.lockFile);
            continue;
          }
        } catch {
          // Lock was just released
        }
        if (Date.now() - start >= this.lockTimeoutMs) {
          throw new Error(
            `DB_LOCK_TIMEOUT: No se pudo adquirir el bloqueo transaccional exclusivo (${this.lockFile}) tras ${this.lockTimeoutMs}ms. Escritura abortada para proteger la integridad de los datos.`,
          );
        }
        await new Promise((r) => setTimeout(r, 4));
      }
    }
  }

  simulateWorkerRestart(): void {
    this.state = null;
    this.lastDiskMtimeMs = 0;
    this.lastPgSyncAtMs = 0;
  }

  isUsingPostgres(): boolean {
    return this.usePostgres;
  }

  async seedAndSyncProductionPostgres(): Promise<{
    migrationVersion: string;
    wasEmpty: boolean;
    version: number;
    productsCount: number;
    ordersCount: number;
  }> {
    const mig = await ensurePostgresMigrationsApplied();
    const pool = getPostgresPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const existing = await client.query(
        `SELECT version, state_json FROM commerce_state_store WHERE id = $1 FOR UPDATE`,
        [this.pgTenantId],
      );

      let stateToPersist: CommerceDatabaseState;
      let nextVersion = 1;
      let wasEmpty = false;

      if (existing.rows.length > 0 && existing.rows[0]?.state_json) {
        stateToPersist = normalizeHydratedState(
          existing.rows[0].state_json as CommerceDatabaseState,
        );
        nextVersion = Number(existing.rows[0].version || 1);
      } else {
        wasEmpty = true;
        let localExisting: CommerceDatabaseState | null = null;
        try {
          if (fs.existsSync(/*turbopackIgnore: true*/ this.dbFile)) {
            const raw = fs.readFileSync(/*turbopackIgnore: true*/ this.dbFile, "utf8");
            const parsed = JSON.parse(raw) as CommerceDatabaseState;
            if (parsed && Array.isArray(parsed.products)) {
              localExisting = normalizeHydratedState(parsed);
            }
          }
        } catch {
          // Ignore unreadable local cache
        }
        stateToPersist = localExisting ?? normalizeHydratedState(createInitialSeedState());
        stateToPersist.activeAdminSessionToken = null;
      }

      if (this.syncRelationalTables) {
        await syncRelationalTablesInTx(client, stateToPersist);
      }

      await client.query(
        `INSERT INTO commerce_state_store (id, version, state_json, updated_at)
         VALUES ($1, $2, $3::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET
           version = EXCLUDED.version,
           state_json = EXCLUDED.state_json,
           updated_at = NOW()`,
        [this.pgTenantId, nextVersion, JSON.stringify(stateToPersist)],
      );

      await client.query("COMMIT");
      this.state = stateToPersist;
      this.lastPgSyncAtMs = Date.now();
      this.persist(stateToPersist);

      return {
        migrationVersion: mig.version,
        wasEmpty,
        version: nextVersion,
        productsCount: stateToPersist.products.length,
        ordersCount: stateToPersist.orders.length,
      };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw new Error(
        `Error sincronizando PostgreSQL (${this.pgTenantId}): ${sanitizeDatabaseError(err)}`,
      );
    } finally {
      client.release();
    }
  }

  exportBackupSnapshot(): CommerceDatabaseState {
    const current = this.load(true);
    return JSON.parse(JSON.stringify(current)) as CommerceDatabaseState;
  }

  async restoreBackupSnapshot(
    snapshot: CommerceDatabaseState,
    options?: {
      postBackupState?: CommerceDatabaseState;
      reconcilePostBackupMovements?: boolean;
    },
  ): Promise<{
    restoredOrdersCount: number;
    reconciledPostBackupOrdersCount: number;
    reconciledMovementsCount: number;
    preservedRevokedSessionsCount: number;
    preservedDeactivatedStaffIds: string[];
    preservedIdempotencyKeysCount: number;
  }> {
    return this.withTransaction((db, outbox) => {
      const postState: CommerceDatabaseState = JSON.parse(
        JSON.stringify(options?.postBackupState ?? db),
      ) as CommerceDatabaseState;
      const cloned = JSON.parse(JSON.stringify(snapshot)) as CommerceDatabaseState;

      const snapAuditIds = new Set((cloned.auditLogs ?? []).map((a) => a.id));
      const postAuditEntries = (postState.auditLogs ?? []).filter(
        (a) => !snapAuditIds.has(a.id),
      );
      const hasPostBackupActivity =
        Boolean(options?.postBackupState) ||
        postAuditEntries.length > 0 ||
        (postState.revokedSessionIds ?? []).length > (cloned.revokedSessionIds ?? []).length ||
        (postState.processedIdempotencyKeys ?? []).length >
          (cloned.processedIdempotencyKeys ?? []).length ||
        (postState.orders ?? []).length > (cloned.orders ?? []).length ||
        (postState.inventoryMovements ?? []).length >
          (cloned.inventoryMovements ?? []).length;

      const mergedRevokedJtis = Array.from(
        new Set([
          ...(cloned.revokedSessionIds ?? []),
          ...(postState.revokedSessionIds ?? []),
        ]),
      );
      cloned.revokedSessionIds = mergedRevokedJtis;

      cloned.processedIdempotencyKeys = Array.from(
        new Set([
          ...(cloned.processedIdempotencyKeys ?? []),
          ...(postState.processedIdempotencyKeys ?? []),
        ]),
      );
      cloned.usedReviewInvitationTokens = Array.from(
        new Set([
          ...(cloned.usedReviewInvitationTokens ?? []),
          ...(postState.usedReviewInvitationTokens ?? []),
        ]),
      );
      cloned.unsubscribedEmails = Array.from(
        new Set([
          ...(cloned.unsubscribedEmails ?? []),
          ...(postState.unsubscribedEmails ?? []),
        ]),
      );

      const deletedStaffIdsAfterBackup = new Set(
        postAuditEntries
          .filter((a) => a.action === "STAFF_ACCOUNT_DELETED")
          .map((a) => a.entityId),
      );
      const deactivatedStaffIdsAfterBackup = new Set(
        postAuditEntries
          .filter((a) => a.action === "STAFF_ACCOUNT_DEACTIVATED")
          .map((a) => a.entityId),
      );
      const preservedDeactivatedStaffIds: string[] = [];

      if (hasPostBackupActivity && Array.isArray(cloned.staffAccounts)) {
        cloned.staffAccounts = cloned.staffAccounts.filter((snapStaff) => {
          if (snapStaff.id === "usr-super-admin") return true;
          if (deletedStaffIdsAfterBackup.has(snapStaff.id)) {
            preservedDeactivatedStaffIds.push(snapStaff.id);
            return false;
          }
          return true;
        });

        for (const snapStaff of cloned.staffAccounts) {
          const postStaff = (postState.staffAccounts ?? []).find(
            (s) =>
              s.id === snapStaff.id ||
              s.email.toLowerCase() === snapStaff.email.toLowerCase(),
          );
          if (
            deactivatedStaffIdsAfterBackup.has(snapStaff.id) ||
            (postStaff && !postStaff.active)
          ) {
            snapStaff.active = false;
            preservedDeactivatedStaffIds.push(snapStaff.id);
          }
          if (postStaff) {
            const postSessVer = postStaff.sessionVersion ?? 1;
            const snapSessVer = snapStaff.sessionVersion ?? 1;
            if (postSessVer > snapSessVer) {
              snapStaff.sessionVersion = postSessVer;
            }
            const postCredVer = postStaff.credentialVersion ?? 1;
            const snapCredVer = snapStaff.credentialVersion ?? 1;
            if (postCredVer > snapCredVer) {
              snapStaff.credentialVersion = postCredVer;
              if (postStaff.password) snapStaff.password = postStaff.password;
              if (postStaff.totpSecret) snapStaff.totpSecret = postStaff.totpSecret;
              if (postStaff.recoveryCodeHashes) {
                snapStaff.recoveryCodeHashes = postStaff.recoveryCodeHashes;
              }
            }
            if (
              postStaff.lastUsedTotpStep !== undefined &&
              (snapStaff.lastUsedTotpStep === undefined ||
                postStaff.lastUsedTotpStep > snapStaff.lastUsedTotpStep)
            ) {
              snapStaff.lastUsedTotpStep = postStaff.lastUsedTotpStep;
            }
            if (postStaff.lockedUntil) {
              snapStaff.lockedUntil = postStaff.lockedUntil;
              snapStaff.failedLoginAttempts = postStaff.failedLoginAttempts;
            }
            if (
              snapStaff.id !== "usr-super-admin" &&
              postStaff.role !== snapStaff.role
            ) {
              snapStaff.role = postStaff.role;
              snapStaff.customRoleId = postStaff.customRoleId;
              snapStaff.assignedWarehouseId = postStaff.assignedWarehouseId;
            }
          }
        }
      }

      for (const snapCart of cloned.abandonedCarts ?? []) {
        const postCart = (postState.abandonedCarts ?? []).find((c) => c.id === snapCart.id);
        if (!postCart) continue;
        if (postCart.status === "CONVERTED" || postCart.status === "UNSUBSCRIBED") {
          snapCart.status = postCart.status;
          snapCart.unsubscribed = postCart.unsubscribed;
          snapCart.convertedOrderId = postCart.convertedOrderId;
          snapCart.convertedOrderNumber = postCart.convertedOrderNumber;
        }
        snapCart.remindersSent = Array.from(
          new Set([...(snapCart.remindersSent ?? []), ...(postCart.remindersSent ?? [])]),
        );
        for (const postJob of postCart.scheduledEmails ?? []) {
          const snapJob = (snapCart.scheduledEmails ?? []).find(
            (j) => j.id === postJob.id || j.stage === postJob.stage,
          );
          if (!snapJob) {
            snapCart.scheduledEmails.push(postJob);
          } else if (postJob.status === "DELIVERED" || postJob.status === "CANCELLED") {
            snapJob.status = postJob.status;
            snapJob.sentAt = postJob.sentAt ?? snapJob.sentAt;
            snapJob.deliveredAt = postJob.deliveredAt ?? snapJob.deliveredAt;
          }
        }
      }

      let reconciledPostBackupOrdersCount = 0;
      let reconciledMovementsCount = 0;
      const shouldReconcileDeltas =
        hasPostBackupActivity && (options?.reconcilePostBackupMovements ?? true);

      if (shouldReconcileDeltas) {
        const snapOrderIds = new Set((cloned.orders ?? []).map((o) => o.id));
        for (let i = 0; i < (cloned.orders ?? []).length; i++) {
          const snapOrd = cloned.orders[i]!;
          const postOrd = (postState.orders ?? []).find((o) => o.id === snapOrd.id);
          if (postOrd && postOrd.updatedAt > snapOrd.updatedAt) {
            cloned.orders[i] = postOrd;
          }
        }
        const postNewOrders = (postState.orders ?? []).filter(
          (o) => !snapOrderIds.has(o.id),
        );
        if (postNewOrders.length > 0) {
          cloned.orders = [...postNewOrders, ...(cloned.orders ?? [])];
          reconciledPostBackupOrdersCount = postNewOrders.length;
        }

        const snapPayIds = new Set((cloned.payments ?? []).map((p) => p.id));
        for (let i = 0; i < (cloned.payments ?? []).length; i++) {
          const snapPay = cloned.payments[i]!;
          const postPay = (postState.payments ?? []).find((p) => p.id === snapPay.id);
          if (postPay && postPay.updatedAt > snapPay.updatedAt) {
            cloned.payments[i] = postPay;
          }
        }
        const postNewPayments = (postState.payments ?? []).filter(
          (p) => !snapPayIds.has(p.id),
        );
        if (postNewPayments.length > 0) {
          cloned.payments = [...postNewPayments, ...(cloned.payments ?? [])];
        }

        const snapShipIds = new Set((cloned.shipments ?? []).map((s) => s.id));
        for (let i = 0; i < (cloned.shipments ?? []).length; i++) {
          const snapShp = cloned.shipments[i]!;
          const postShp = (postState.shipments ?? []).find((s) => s.id === snapShp.id);
          if (postShp && postShp.updatedAt > snapShp.updatedAt) {
            cloned.shipments[i] = postShp;
          }
        }
        const postNewShipments = (postState.shipments ?? []).filter(
          (s) => !snapShipIds.has(s.id),
        );
        if (postNewShipments.length > 0) {
          cloned.shipments = [...postNewShipments, ...(cloned.shipments ?? [])];
        }

        const snapMovIds = new Set((cloned.inventoryMovements ?? []).map((m) => m.id));
        const postNewMovements = (postState.inventoryMovements ?? []).filter(
          (m) => !snapMovIds.has(m.id),
        );
        if (postNewMovements.length > 0) {
          cloned.inventoryMovements = [
            ...postNewMovements,
            ...(cloned.inventoryMovements ?? []),
          ];
          reconciledMovementsCount = postNewMovements.length;
          const touchedVariantWh = new Set(
            postNewMovements.map((m) => `${m.variantId}::${m.warehouseId}`),
          );
          for (const key of touchedVariantWh) {
            const [vId, wId] = key.split("::");
            const postLvl = (postState.inventoryLevels ?? []).find(
              (l) => l.variantId === vId && l.warehouseId === wId,
            );
            const snapLvlIdx = (cloned.inventoryLevels ?? []).findIndex(
              (l) => l.variantId === vId && l.warehouseId === wId,
            );
            if (postLvl && snapLvlIdx !== -1) {
              cloned.inventoryLevels[snapLvlIdx] = postLvl;
            }
          }
        }

        const snapNotifKeys = new Set(
          (cloned.notifications ?? []).map((n) => n.idempotencyKey),
        );
        const postNewNotifs = (postState.notifications ?? []).filter(
          (n) => !snapNotifKeys.has(n.idempotencyKey),
        );
        if (postNewNotifs.length > 0) {
          cloned.notifications = [...postNewNotifs, ...(cloned.notifications ?? [])];
        }
        if (postAuditEntries.length > 0) {
          cloned.auditLogs = [...postAuditEntries, ...(cloned.auditLogs ?? [])];
        }

        for (const [seqKey, postVal] of Object.entries(postState.sequences ?? {})) {
          const snapVal = cloned.sequences?.[seqKey] ?? 0;
          if (postVal > snapVal) {
            cloned.sequences[seqKey] = postVal;
          }
        }
      }

      for (const key of Object.keys(db) as Array<keyof CommerceDatabaseState>) {
        delete db[key];
      }
      Object.assign(db, cloned);

      outbox.audit({
        actorEmail: "system-recovery@sambapet.co",
        actorRole: "OWNER",
        action: "BACKUP_RESTORED_AND_RECONCILED",
        entityType: "CommerceDatabaseState",
        entityId: this.pgTenantId,
        summary: `Respaldo restaurado y reconciliado: ${db.orders.length} pedidos (${reconciledPostBackupOrdersCount} post-copia), ${reconciledMovementsCount} movimientos post-copia, ${mergedRevokedJtis.length} sesiones revocadas preservadas, ${preservedDeactivatedStaffIds.length} cuentas retiradas mantenidas inactivas.`,
      });

      return {
        restoredOrdersCount: db.orders.length,
        reconciledPostBackupOrdersCount,
        reconciledMovementsCount,
        preservedRevokedSessionsCount: mergedRevokedJtis.length,
        preservedDeactivatedStaffIds,
        preservedIdempotencyKeysCount: db.processedIdempotencyKeys.length,
      };
    });
  }

  private load(forceDiskReload = false): CommerceDatabaseState {
    if (this.usePostgres) {
      if (isPostgresCircuitOpen() || Date.now() < this.pgCircuitOpenUntilMs) {
        if (this.state) return this.state;
        throw new Error(
          "Base de datos Neon PostgreSQL temporalmente inaccesible (cortacircuitos activo). No se realizó caída silenciosa a /tmp para proteger la integridad de los datos.",
        );
      }
      const cacheFresh =
        this.state !== null &&
        !forceDiskReload &&
        Date.now() - this.lastPgSyncAtMs < 5000;
      if (cacheFresh && this.state) {
        return this.state;
      }

      const pgRes = fetchPostgresStateSync(this.pgTenantId);
      if (pgRes.ok && pgRes.found && pgRes.state && Array.isArray(pgRes.state.products)) {
        const normalized = normalizeHydratedState(pgRes.state);
        this.state = normalized;
        this.lastPgSyncAtMs = Date.now();
        return this.state;
      }
      if (pgRes.ok && !pgRes.found) {
        const initial = normalizeHydratedState(createInitialSeedState());
        this.state = initial;
        this.lastPgSyncAtMs = Date.now();
        return this.state;
      }
      this.pgCircuitOpenUntilMs = Date.now() + 60_000;
      tripPostgresCircuitBreaker(pgRes.error ?? "PG_LOAD_FAILED");
      if (this.state) {
        return this.state;
      }
      throw new Error(
        `Error conectando con Neon PostgreSQL: ${sanitizeDatabaseError(pgRes.error ?? "PG_LOAD_FAILED")}`,
      );
    }

    if (this.state && !forceDiskReload) {
      let diskChanged = false;
      try {
        if (fs.existsSync(/*turbopackIgnore: true*/ this.dbFile)) {
          const stat = fs.statSync(/*turbopackIgnore: true*/ this.dbFile);
          if (stat.mtimeMs > this.lastDiskMtimeMs + 0.5) {
            diskChanged = true;
          }
        }
      } catch {
        // Ignore stat error
      }
      if (!diskChanged) {
        return this.state;
      }
    }

    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ this.dbFile)) {
        const raw = fs.readFileSync(/*turbopackIgnore: true*/ this.dbFile, "utf8");
        const parsed = JSON.parse(raw) as CommerceDatabaseState;
        if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.inventoryLevels)) {
          const normalized = normalizeHydratedState(parsed);
          this.state = normalized;
          this.lastPgSyncAtMs = Date.now();
          this.persist(normalized);
          return this.state;
        }
      }
    } catch {
      // Fallback to initial seed state if corrupted or unreadable
    }

    const seeded = normalizeHydratedState(createInitialSeedState());
    this.state = seeded;
    this.lastPgSyncAtMs = Date.now();
    this.persist(seeded);
    return this.state;
  }

  private persist(state: CommerceDatabaseState): void {
    try {
      if (!fs.existsSync(/*turbopackIgnore: true*/ this.dataDir)) {
        fs.mkdirSync(/*turbopackIgnore: true*/ this.dataDir, { recursive: true });
      }
      const tmpFile = `${this.dbFile}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
      fs.writeFileSync(/*turbopackIgnore: true*/ tmpFile, JSON.stringify(state, null, 2), "utf8");
      fs.renameSync(/*turbopackIgnore: true*/ tmpFile, /*turbopackIgnore: true*/ this.dbFile);
      try {
        this.lastDiskMtimeMs = fs.statSync(/*turbopackIgnore: true*/ this.dbFile).mtimeMs;
      } catch {
        this.lastDiskMtimeMs = Date.now();
      }
    } catch {
      // In read-only serverless environments, in-memory state remains authoritative for the instance
    }
  }

  async ensureHydrated(forceReload = false): Promise<CommerceDatabaseState> {
    if (
      !this.usePostgres ||
      isPostgresCircuitOpen() ||
      Date.now() < this.pgCircuitOpenUntilMs
    ) {
      if (this.state && !forceReload) {
        return this.state;
      }
      return this.load(forceReload);
    }
    const ageMs = Date.now() - this.lastPgSyncAtMs;
    const cacheFresh =
      this.state !== null &&
      (forceReload ? ageMs < 600 : ageMs < 8000);
    if (cacheFresh && this.state) {
      return this.state;
    }
    if (this.hydratingPromise) {
      return this.hydratingPromise;
    }
    this.hydratingPromise = (async () => {
      try {
        const pool = getPostgresPool();
        const res = await pool.query(
          `SELECT version, state_json FROM commerce_state_store WHERE id = $1 LIMIT 1`,
          [this.pgTenantId],
        );
        if (res.rows.length > 0 && res.rows[0]?.state_json) {
          const normalized = normalizeHydratedState(
            res.rows[0].state_json as CommerceDatabaseState,
          );
          this.state = normalized;
          this.lastPgSyncAtMs = Date.now();
          this.persist(normalized);
          return this.state;
        }
      } catch (err) {
        this.pgCircuitOpenUntilMs = Date.now() + 60_000;
        tripPostgresCircuitBreaker(
          err instanceof Error ? err.message : "PG_HYDRATE_FAILED",
        );
      } finally {
        this.hydratingPromise = null;
      }
      return this.state ?? this.load(false);
    })();
    return this.hydratingPromise;
  }

  read<T>(reader: (db: CommerceDatabaseState) => T): T {
    const db = this.load();
    return reader(db);
  }

  async withTransaction<T>(
    mutator: (
      db: CommerceDatabaseState,
      outbox: {
        emit: (event: RealtimeEventName, data: unknown) => void;
        notify: (input: {
          idempotencyKey: string;
          channel?: "IN_APP" | "EMAIL" | "WHATSAPP" | "SMS";
          recipient: string;
          eventTrigger: RealtimeEventName;
          title: string;
          body: string;
        }) => void;
        audit: (input: {
          actorEmail: string;
          actorRole: UserRole;
          action: string;
          entityType: string;
          entityId: string;
          summary: string;
        }) => void;
      },
    ) => Promise<T> | T,
  ): Promise<T> {
    let releaseLock!: () => void;
    const prevLock = this.lockPromise;
    this.lockPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    await prevLock;
    let releaseCrossProcessLock: (() => void) | undefined;

    try {
      if (this.usePostgres) {
        if (isPostgresCircuitOpen() || Date.now() < this.pgCircuitOpenUntilMs) {
          throw new Error(
            "Escritura detenida de forma segura: Neon PostgreSQL temporalmente no disponible. Ninguna venta ni inventario fue sobrescrito en /tmp.",
          );
        }

        const isTransientPgErr = (err: unknown): boolean => {
          const code = (err as { code?: string })?.code ?? "";
          const msg = err instanceof Error ? err.message : String(err ?? "");
          return (
            ["40001", "40P01", "53300", "57P01", "08006", "08003", "08001"].includes(code) ||
            /Connection terminated|ECONNRESET|ETIMEDOUT|EPIPE|deadlock|could not serialize|timeout/i.test(
              msg,
            )
          );
        };

        const maxAttempts = 3;
        let lastPgErr: unknown = null;
        let uncertainCommit = false;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          if (attempt > 1) {
            await new Promise((r) => setTimeout(r, attempt === 2 ? 110 : 280));
          }

          let pgClient: import("pg").PoolClient | null = null;
          try {
            await ensurePostgresMigrationsApplied();
            const pool = getPostgresPool();
            pgClient = await pool.connect();
          } catch (connErr) {
            lastPgErr = connErr;
            if (attempt < maxAttempts && isTransientPgErr(connErr)) {
              continue;
            }
            this.pgCircuitOpenUntilMs = Date.now() + 60_000;
            tripPostgresCircuitBreaker(sanitizeDatabaseError(connErr));
            throw new Error(
              `Escritura detenida de forma segura (Neon PostgreSQL no disponible): ${sanitizeDatabaseError(connErr)}`,
            );
          }

          const client = pgClient;
          let inCommitPhase = false;
          try {
            await client.query("BEGIN");
            const lockedRow = await client.query(
              `SELECT version, state_json FROM commerce_state_store WHERE id = $1 FOR UPDATE`,
              [this.pgTenantId],
            );

            let current: CommerceDatabaseState;
            let currentVersion = 0;
            if (lockedRow.rows.length > 0 && lockedRow.rows[0]?.state_json) {
              currentVersion = Number(lockedRow.rows[0].version || 1);
              current = normalizeHydratedState(
                lockedRow.rows[0].state_json as CommerceDatabaseState,
              );
            } else {
              current = normalizeHydratedState(createInitialSeedState());
            }

            // If previous attempt failed during COMMIT, mutator's own idempotency checks on `current`
            // (`processedIdempotencyKeys`, `checkoutIdempotencyKey`) prevent duplicate side-effects.
            if (uncertainCommit) {
              this.state = current;
            }

            const workingCopy = JSON.parse(
              JSON.stringify(current),
            ) as CommerceDatabaseState;
            const pendingEvents: PendingEvent[] = [];

            const outbox = {
              emit: (event: RealtimeEventName, data: unknown) => {
                pendingEvents.push({ event, data });
              },
              notify: (input: {
                idempotencyKey: string;
                channel?: "IN_APP" | "EMAIL" | "WHATSAPP" | "SMS";
                recipient: string;
                eventTrigger: RealtimeEventName;
                title: string;
                body: string;
              }) => {
                if (
                  workingCopy.notifications.some(
                    (n) => n.idempotencyKey === input.idempotencyKey,
                  )
                ) {
                  return;
                }
                const notif: SystemNotification = {
                  id: `notif-${crypto.randomUUID().slice(0, 8)}`,
                  idempotencyKey: input.idempotencyKey,
                  channel: input.channel ?? "IN_APP",
                  recipient: input.recipient,
                  eventTrigger: input.eventTrigger,
                  title: input.title,
                  body: input.body,
                  read: false,
                  createdAt: new Date().toISOString(),
                };
                workingCopy.notifications.unshift(notif);
              },
              audit: (input: {
                actorEmail: string;
                actorRole: UserRole;
                action: string;
                entityType: string;
                entityId: string;
                summary: string;
              }) => {
                const entry: AuditLogEntry = {
                  id: `aud-${crypto.randomUUID().slice(0, 8)}`,
                  actorEmail: input.actorEmail,
                  actorRole: input.actorRole,
                  action: input.action,
                  entityType: input.entityType,
                  entityId: input.entityId,
                  summary: input.summary,
                  createdAt: new Date().toISOString(),
                };
                workingCopy.auditLogs.unshift(entry);
              },
            };

            const result = await mutator(workingCopy, outbox);

            if (pendingEvents.length > 0) {
              if (!Array.isArray(workingCopy.outboxEvents)) {
                workingCopy.outboxEvents = [];
              }
              const nowIso = new Date().toISOString();
              for (const evt of pendingEvents) {
                workingCopy.outboxEvents.unshift({
                  id: `evt-${crypto.randomUUID().slice(0, 8)}`,
                  event: evt.event,
                  data: evt.data,
                  createdAt: nowIso,
                });
              }
              if (workingCopy.outboxEvents.length > 200) {
                workingCopy.outboxEvents.length = 200;
              }
            }

            const nextVersion = currentVersion + 1;
            await client.query(
              `INSERT INTO commerce_state_store (id, version, state_json, updated_at)
               VALUES ($1, $2, $3::jsonb, NOW())
               ON CONFLICT (id) DO UPDATE SET
                 version = EXCLUDED.version,
                 state_json = EXCLUDED.state_json,
                 updated_at = NOW()`,
              [this.pgTenantId, nextVersion, JSON.stringify(workingCopy)],
            );

            if (this.syncRelationalTables) {
              await client.query("SAVEPOINT rel_sync");
              try {
                await syncRelationalTablesInTx(client, workingCopy);
                await client.query("RELEASE SAVEPOINT rel_sync");
              } catch {
                await client.query("ROLLBACK TO SAVEPOINT rel_sync").catch(() => undefined);
              }
            }

            inCommitPhase = true;
            await client.query("COMMIT");

            this.state = workingCopy;
            this.lastPgSyncAtMs = Date.now();

            for (const evt of pendingEvents) {
              eventBus.publish(evt.event, evt.data);
            }

            return result;
          } catch (err) {
            lastPgErr = err;
            if (inCommitPhase) {
              uncertainCommit = true;
            }
            await client.query("ROLLBACK").catch(() => undefined);
            if (attempt < maxAttempts && isTransientPgErr(err)) {
              continue;
            }
            const msg = err instanceof Error ? err.message : String(err);
            if (
              /exceeded the quota|compute time quota|disabled|Connection terminated|ECONN|ETIMEDOUT|ENOTFOUND/i.test(
                msg,
              )
            ) {
              this.pgCircuitOpenUntilMs = Date.now() + 60_000;
              tripPostgresCircuitBreaker(msg);
              throw new Error(
                `Escritura detenida de forma segura (fallo transitorio/red en Neon PostgreSQL): ${sanitizeDatabaseError(err)}`,
              );
            }
            throw err;
          } finally {
            client.release();
          }
        }

        throw lastPgErr instanceof Error
          ? lastPgErr
          : new Error("Fallo en transacción PostgreSQL tras 3 intentos.");
      }

      releaseCrossProcessLock = await this.acquireCrossProcessLock();
      const current = this.load(true);
      const workingCopy = JSON.parse(JSON.stringify(current)) as CommerceDatabaseState;
      const pendingEvents: PendingEvent[] = [];

      const outbox = {
        emit: (event: RealtimeEventName, data: unknown) => {
          pendingEvents.push({ event, data });
        },
        notify: (input: {
          idempotencyKey: string;
          channel?: "IN_APP" | "EMAIL" | "WHATSAPP" | "SMS";
          recipient: string;
          eventTrigger: RealtimeEventName;
          title: string;
          body: string;
        }) => {
          if (workingCopy.notifications.some((n) => n.idempotencyKey === input.idempotencyKey)) {
            return;
          }
          const notif: SystemNotification = {
            id: `notif-${crypto.randomUUID().slice(0, 8)}`,
            idempotencyKey: input.idempotencyKey,
            channel: input.channel ?? "IN_APP",
            recipient: input.recipient,
            eventTrigger: input.eventTrigger,
            title: input.title,
            body: input.body,
            read: false,
            createdAt: new Date().toISOString(),
          };
          workingCopy.notifications.unshift(notif);
        },
        audit: (input: {
          actorEmail: string;
          actorRole: UserRole;
          action: string;
          entityType: string;
          entityId: string;
          summary: string;
        }) => {
          const entry: AuditLogEntry = {
            id: `aud-${crypto.randomUUID().slice(0, 8)}`,
            actorEmail: input.actorEmail,
            actorRole: input.actorRole,
            action: input.action,
            entityType: input.entityType,
            entityId: input.entityId,
            summary: input.summary,
            createdAt: new Date().toISOString(),
          };
          workingCopy.auditLogs.unshift(entry);
        },
      };

      const result = await mutator(workingCopy, outbox);

      if (pendingEvents.length > 0) {
        if (!Array.isArray(workingCopy.outboxEvents)) {
          workingCopy.outboxEvents = [];
        }
        const nowIso = new Date().toISOString();
        for (const evt of pendingEvents) {
          workingCopy.outboxEvents.unshift({
            id: `evt-${crypto.randomUUID().slice(0, 8)}`,
            event: evt.event,
            data: evt.data,
            createdAt: nowIso,
          });
        }
        if (workingCopy.outboxEvents.length > 200) {
          workingCopy.outboxEvents.length = 200;
        }
      }

      this.state = workingCopy;
      this.persist(workingCopy);

      for (const evt of pendingEvents) {
        eventBus.publish(evt.event, evt.data);
      }

      return result;
    } finally {
      if (releaseCrossProcessLock) {
        releaseCrossProcessLock();
      }
      releaseLock();
    }
  }

  async resetToSeed(): Promise<void> {
    if (
      this.usePostgres &&
      (this.pgTenantId === "samba_pet_prod" || this.pgTenantId === "singleton") &&
      process.env.NODE_ENV === "production"
    ) {
      throw new Error(
        "Protección de Datos en Producción: resetToSeed() está estrictamente bloqueado contra la base de datos PostgreSQL de producción.",
      );
    }
    await this.withTransaction((db) => {
      const fresh = createInitialSeedState();
      Object.assign(db, fresh);
      db.activeAdminSessionToken = null;
    });
  }
}

const globalForDb = globalThis as unknown as {
  __sambaPetCommerceDb?: TransactionalCommerceDB;
};

export const commerceDb =
  globalForDb.__sambaPetCommerceDb ??
  (globalForDb.__sambaPetCommerceDb = new TransactionalCommerceDB());

export function getColombiaEffectiveYear(nowMs = Date.now()): number {
  const bogotaDate = new Date(nowMs - 5 * 3600 * 1000);
  return bogotaDate.getUTCFullYear();
}

export function nextSequenceRef(
  db: CommerceDatabaseState,
  prefix: "ORD" | "SHP" | "MOV" | "PO" | "TRF" | "RMA",
  year = getColombiaEffectiveYear(),
): string {
  const existingRefs = new Set<string>();
  let maxObservedSeq = db.sequences[prefix] ?? 0;

  const scanRef = (ref?: string | null) => {
    if (!ref) return;
    const upper = ref.trim().toUpperCase();
    existingRefs.add(upper);
    const m = upper.match(new RegExp(`^${prefix}-\\d{4}-(\\d+)$`));
    if (m && m[1]) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxObservedSeq) {
        maxObservedSeq = n;
      }
    }
  };

  if (prefix === "ORD") {
    for (const o of db.orders ?? []) scanRef(o.orderNumber);
    for (const a of db.auditLogs ?? []) {
      const matches = a.summary?.match(/ORD-\d{4}-\d+/gi) ?? [];
      for (const m of matches) scanRef(m);
    }
  } else if (prefix === "SHP") {
    for (const s of db.shipments ?? []) scanRef(s.shipmentReference);
  } else if (prefix === "MOV") {
    for (const mv of db.inventoryMovements ?? []) scanRef(mv.transactionReference);
  } else if (prefix === "PO") {
    for (const po of db.purchaseOrders ?? []) scanRef(po.reference);
  } else if (prefix === "TRF") {
    for (const tr of db.stockTransfers ?? []) scanRef(tr.reference);
  } else if (prefix === "RMA") {
    for (const rm of db.returns ?? []) scanRef(rm.rmaReference);
  }

  let nextVal = maxObservedSeq + 1;
  let candidate = `${prefix}-${year}-${String(nextVal).padStart(6, "0")}`;
  while (existingRefs.has(candidate.toUpperCase())) {
    nextVal += 1;
    candidate = `${prefix}-${year}-${String(nextVal).padStart(6, "0")}`;
  }
  db.sequences[prefix] = nextVal;
  return candidate;
}

export function nextCatalogRef(
  db: CommerceDatabaseState,
  prefix: "FIL" | "CAR" | "KIT" | "ECO",
): string {
  const nextVal = (db.sequences[prefix] ?? 0) + 1;
  db.sequences[prefix] = nextVal;
  return `${prefix}-${String(nextVal).padStart(3, "0")}`;
}
