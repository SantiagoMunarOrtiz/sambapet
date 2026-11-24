import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eventBus } from "./events";
import {
  ensureEnvLocalLoaded,
  ensurePostgresMigrationsApplied,
  fetchPostgresStateSync,
  getPostgresPool,
  isPostgresConfigured,
  sanitizeDatabaseError,
  syncRelationalTablesInTx,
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

// Store outside the Next.js project tree by default so Turbopack's file watcher
// never triggers hot-reload loops when transactions commit to disk.
const DATA_DIR =
  process.env.QUAVITE_DATA_DIR ?? path.join(os.tmpdir(), "quavite-enterprise-commerce-db");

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
  const hasPostgresUrl = isPostgresConfigured() && process.env.VERCEL !== "1";
  const hasExplicitPostgresEnv = Boolean(
    process.env.DATABASE_URL?.trim() &&
      !process.env.DATABASE_URL.includes("quavite:quavite_password@localhost:5432"),
  );
  const isVercel = process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);

  if (hasPostgresUrl || (isVercel && hasExplicitPostgresEnv && process.env.QUAVITE_FORCE_EPHEMERAL_CHECK !== "1")) {
    return {
      adapter: "POSTGRES_CONFIGURED",
      dataDir: effectiveDir,
      dbFile: path.join(effectiveDir, "commerce-store-prod-v2.json"),
      lockFile: path.join(effectiveDir, "commerce-store-prod-v2.json.lock"),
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
      dbFile: path.join(effectiveDir, "commerce-store-prod-v2.json"),
      lockFile: path.join(effectiveDir, "commerce-store-prod-v2.json.lock"),
      isSharedAcrossInstances: true,
      isVercelServerless: false,
      productionReady: true,
      warning: null,
    };
  }

  return {
    adapter: "EPHEMERAL_LOCAL_TMPDIR",
    dataDir: effectiveDir,
    dbFile: path.join(effectiveDir, "commerce-store-prod-v2.json"),
    lockFile: path.join(effectiveDir, "commerce-store-prod-v2.json.lock"),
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
  const category = `${p.category ?? ""} ${p.productType ?? ""}`.toLowerCase();

  // 1. Flagship Purificador de Grifo VIDECOL (Tecnología Geyser Euro) -> ALWAYS #1 (Score 0)
  if (
    id === "prod-fil-001" ||
    ref === "FIL-001" ||
    handle === "quavite-chrome-pro" ||
    handle === "purificador-grifo-videcol" ||
    (title.includes("purificador") && title.includes("grifo"))
  ) {
    return 0;
  }

  // 2. Cartucho Purificador Aragon 5 Etapas -> ALWAYS #2 (Score 1)
  if (
    id === "prod-car-001" ||
    ref === "CAR-001" ||
    handle === "cartucho-aragon-multietapa" ||
    (title.includes("cartucho") && title.includes("aragon"))
  ) {
    return 1;
  }

  // 3. Any other Water Filter / Cartridge product added in the future -> Score 2 (before Ecological products)
  if (
    p.businessLine === "WATER_FILTERS" ||
    ref.startsWith("FIL-") ||
    ref.startsWith("CAR-") ||
    title.includes("filtro") ||
    title.includes("purificador") ||
    title.includes("cartucho") ||
    category.includes("filtro") ||
    category.includes("purificador") ||
    category.includes("cartucho")
  ) {
    return 2;
  }

  // 4. All other products (Ecological disposables, etc.) -> Score 3
  return 3;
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

function normalizeHydratedState(parsed: CommerceDatabaseState): CommerceDatabaseState {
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
  parsed.reviews =
    Array.isArray(parsed.reviews) && parsed.reviews.length > 0
      ? parsed.reviews
      : RESTORED_PUBLISHED_REVIEWS.map((r) => ({ ...r }));
  parsed.staffAccounts =
    Array.isArray(parsed.staffAccounts) && parsed.staffAccounts.length > 0
      ? parsed.staffAccounts
      : DEFAULT_STAFF_ACCOUNTS.map((s) => ({ ...s }));
  // Reconcile canonical OWNER (Santi · munarsantiago1@gmail.com) and ADMIN_PRO (Cristian & Jennifer)
  for (const seedStaff of DEFAULT_STAFF_ACCOUNTS) {
    const existingStaff = parsed.staffAccounts.find(
      (s) =>
        s.id === seedStaff.id ||
        s.email.toLowerCase() === seedStaff.email.toLowerCase() ||
        (seedStaff.id === "usr-super-admin" &&
          (s.email.toLowerCase() === "admin@quavite.co" ||
            s.email.toLowerCase() === "admin@videcol.co")),
    );
    if (!existingStaff) {
      parsed.staffAccounts.push({ ...seedStaff });
    } else if (seedStaff.id === "usr-super-admin") {
      existingStaff.id = "usr-super-admin";
      if (
        existingStaff.email.toLowerCase() === "admin@quavite.co" ||
        existingStaff.email.toLowerCase() === "admin@videcol.co"
      ) {
        existingStaff.email = "munarsantiago1@gmail.com";
      }
      existingStaff.name =
        existingStaff.name && !existingStaff.name.includes("Quavite")
          ? existingStaff.name
          : seedStaff.name;
      existingStaff.role = "OWNER";
      existingStaff.active = true;
      existingStaff.sessionVersion = existingStaff.sessionVersion ?? 1;
    } else {
      existingStaff.sessionVersion = existingStaff.sessionVersion ?? 1;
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
    parsed.includeDemoReviewsInStorefront ?? true;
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
      "Si el pedido se cancela antes del despacho físico con guía activa, cualquier anticipo de envío se reembolsa al 100%. Si el paquete es despachado y rechazado injustificadamente en destino, el anticipo cubre el flete de salida según términos informados en el checkout.",
  };

  const seedRef = createInitialSeedState();
  parsed.sequences = { ...seedRef.sequences, ...parsed.sequences };
  for (const p of parsed.products) {
    if (!p.businessLine) {
      p.businessLine = p.reference?.startsWith("ECO")
        ? "ECOLOGICAL_PRODUCTS"
        : "WATER_FILTERS";
    }
    if (!p.cardConfig) {
      p.cardConfig = {
        backgroundColor:
          p.businessLine === "ECOLOGICAL_PRODUCTS" ? "#ECFDF5" : "#F4F8FB",
        imageScale: 1,
        imagePositionX: 50,
        imagePositionY: 50,
        objectFit: "contain",
      };
    }
  }
  // Remove discontinued prod-fil-002 (Edición Titanio Mate / FIL-002-TIT) from products and inventoryLevels
  const isTitaniumFilter = (p: {
    id?: string;
    reference?: string;
    handle?: string;
    title?: string;
    variants?: Array<{ sku?: string }>;
  }) =>
    p.id === "prod-fil-002" ||
    p.reference === "FIL-002" ||
    (p.handle ?? "").toLowerCase().includes("titanium") ||
    (p.handle ?? "").toLowerCase().includes("titanio") ||
    (p.title ?? "").toLowerCase().includes("titanio") ||
    (p.variants ?? []).some((v) => (v.sku ?? "").includes("FIL-002") || (v.sku ?? "").includes("KIT-002"));

  parsed.products = (parsed.products ?? []).filter((p) => !isTitaniumFilter(p));
  parsed.inventoryLevels = (parsed.inventoryLevels ?? []).filter(
    (l) =>
      l.productId !== "prod-fil-002" &&
      l.variantId !== "var-fil-002-tit" &&
      l.variantId !== "var-fil-002-pck" &&
      !(l.sku ?? "").includes("FIL-002") &&
      !(l.sku ?? "").includes("KIT-002"),
  );

  for (const seedProd of seedRef.products) {
    const existingProd = parsed.products.find(
      (p) => p.id === seedProd.id || p.handle === seedProd.handle,
    );
    if (!existingProd) {
      parsed.products.push(seedProd);
    } else {
      if (
        existingProd.title.includes("Quavite") ||
        existingProd.title.includes("Chrome Pro")
      ) {
        existingProd.title = seedProd.title;
        existingProd.brand = seedProd.brand;
        existingProd.seoTitle = seedProd.seoTitle;
      }
      if (
        !existingProd.description ||
        existingProd.description.length < seedProd.description.length
      ) {
        existingProd.description = seedProd.description;
        existingProd.descriptionHtml = seedProd.descriptionHtml;
      }
      existingProd.technicalSpecs =
        existingProd.technicalSpecs || seedProd.technicalSpecs;
      existingProd.installationGuide =
        existingProd.installationGuide || seedProd.installationGuide;
      existingProd.capacityInfo =
        existingProd.capacityInfo || seedProd.capacityInfo;
      existingProd.warrantyInfo =
        existingProd.warrantyInfo || seedProd.warrantyInfo;
      existingProd.sustainability =
        existingProd.sustainability ?? seedProd.sustainability;
      if (existingProd.id === "prod-fil-001") {
        if (existingProd.images.length < seedProd.images.length) {
          existingProd.images = seedProd.images;
        }
        existingProd.options = seedProd.options;
        for (const v of existingProd.variants) {
          if (v.id === "var-fil-001-fam" || v.sku === "KIT-001-FAM") {
            v.title = "Pack Familiar (Filtro + 2 Cartuchos)";
            v.selectedOptions = [
              { name: "Presentación", value: "Pack Familiar (Filtro + 2 Cartuchos)" },
            ];
            v.imageUrl = "/images/filtro-imagenes/producto-3.webp";
            if (v.sellingPrice === 299000 || v.sellingPrice === 340000) {
              v.sellingPrice = 370000;
              v.compareAtPrice = 429000;
              v.purchaseCost = 152000;
              v.profitMarginPercent = 58.92;
            }
          } else {
            v.imageUrl = "/images/filtro-imagenes/producto-1.webp";
            if (v.sellingPrice === 189000) {
              v.sellingPrice = 300000;
              v.compareAtPrice = 349000;
              v.purchaseCost = 120000;
              v.profitMarginPercent = 60;
            }
          }
        }
      }
      if (existingProd.id === "prod-car-001") {
        existingProd.images = seedProd.images;
        for (const v of existingProd.variants) {
          if (v.id === "var-car-001-anu" || v.sku === "CAR-002-PACK3") {
            v.imageUrl = "/images/cartucho-filtro/cartucho-2.webp";
            if (v.sellingPrice === 185000 || v.sellingPrice === 108000) {
              v.sellingPrice = 130000;
              v.compareAtPrice = 156000;
              v.purchaseCost = 48000;
              v.profitMarginPercent = 63.08;
            }
          } else {
            v.imageUrl = "/images/cartucho-filtro/cartucho.webp";
            if (v.sellingPrice === 74000) {
              v.sellingPrice = 40000;
              v.compareAtPrice = 52000;
              v.purchaseCost = 16000;
              v.profitMarginPercent = 60;
            }
          }
        }
      }
      if (existingProd.id === "prod-eco-003") {
        for (const v of existingProd.variants) {
          if (v.id === "var-eco-003-p50" || v.sku === "ECO-003-P50") {
            if (v.sellingPrice === 22500) {
              v.sellingPrice = 500;
              v.compareAtPrice = 1500;
              v.purchaseCost = 200;
              v.profitMarginPercent = 60;
            }
          }
        }
      }
      // Ensure every variant has a professional compareAtPrice ("Antes") offer if not already set
      for (const v of existingProd.variants) {
        const seedVar = seedProd.variants.find((sv) => sv.id === v.id || sv.sku === v.sku);
        if (!v.compareAtPrice || v.compareAtPrice <= v.sellingPrice) {
          v.compareAtPrice =
            seedVar?.compareAtPrice && seedVar.compareAtPrice > v.sellingPrice
              ? seedVar.compareAtPrice
              : Math.round((v.sellingPrice * 1.18) / 100) * 100;
        }
      }
      if (existingProd.mercadoLibreUrl === undefined && seedProd.mercadoLibreUrl) {
        existingProd.mercadoLibreUrl = seedProd.mercadoLibreUrl;
        existingProd.mercadoLibreEnabled = seedProd.mercadoLibreEnabled ?? true;
      }
    }
  }
  // Always keep Purificador de Grifo VIDECOL (#1) and Cartucho Aragon (#2) at the top of the catalog
  parsed.products = sortProductsWaterFilterFirst(parsed.products);
  for (const rev of parsed.reviews ?? []) {
    if (rev.productId === "prod-fil-002" || rev.productHandle === "quavite-titanium-matte") {
      rev.productId = "prod-fil-001";
      rev.productHandle = "quavite-chrome-pro";
      rev.productTitle = "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)";
    }
    if (
      rev.productTitle &&
      (rev.productTitle.includes("Quavite") || rev.productTitle.includes("Chrome Pro"))
    ) {
      const matchedProd = parsed.products.find(
        (p) => p.id === rev.productId || p.handle === rev.productHandle,
      );
      if (matchedProd) {
        rev.productTitle = matchedProd.title;
      }
    }
  }
  for (const seedLvl of seedRef.inventoryLevels) {
    if (
      !parsed.inventoryLevels.some(
        (l) => l.variantId === seedLvl.variantId && l.warehouseId === seedLvl.warehouseId,
      )
    ) {
      parsed.inventoryLevels.push(seedLvl);
    }
  }
  // Simplify inventory: remove legacy split rows (inv-med-*, inv-cal-*) when no active transfers/POs use them
  // and ensure wh-bog-01 holds the consolidated stock (150 filters, 240 cartridges)
  if ((parsed.stockTransfers ?? []).length === 0 && (parsed.purchaseOrders ?? []).length === 0) {
    const legacySplitIds = new Set([
      "inv-med-fil001",
      "inv-cal-fil001",
      "inv-med-car001",
      "inv-cal-car001",
      "inv-med-eco001",
      "inv-med-eco002",
    ]);
    const hasLegacySplit = parsed.inventoryLevels.some((l) => legacySplitIds.has(l.id));
    if (hasLegacySplit) {
      for (const variantId of [
        "var-fil-001-ind",
        "var-car-001-uni",
        "var-eco-001-p50",
        "var-eco-002-p25",
      ]) {
        const bogRow = parsed.inventoryLevels.find(
          (l) => l.variantId === variantId && l.warehouseId === "wh-bog-01",
        );
        const otherRows = parsed.inventoryLevels.filter(
          (l) => l.variantId === variantId && l.warehouseId !== "wh-bog-01" && legacySplitIds.has(l.id),
        );
        if (bogRow && otherRows.length > 0) {
          for (const o of otherRows) {
            bogRow.onHand += o.onHand;
            bogRow.available += o.available;
            bogRow.committed += o.committed;
            bogRow.reserved += o.reserved;
            bogRow.damaged += o.damaged;
            bogRow.qualityControl += o.qualityControl;
            bogRow.safetyStock += o.safetyStock;
            bogRow.unavailable =
              bogRow.reserved + bogRow.damaged + bogRow.qualityControl + bogRow.safetyStock;
          }
        }
      }
      parsed.inventoryLevels = parsed.inventoryLevels.filter((l) => !legacySplitIds.has(l.id));
    }
    const bogCar = parsed.inventoryLevels.find(
      (l) => l.variantId === "var-car-001-uni" && l.warehouseId === "wh-bog-01",
    );
    if (bogCar && bogCar.onHand === 250 && bogCar.committed === 0 && bogCar.reserved === 0) {
      bogCar.onHand = 240;
      bogCar.available = 240;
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
        item.categorySnapshot = item.categorySnapshot ?? prod?.category ?? "Sistemas de Grifo";
        item.presentationSnapshot = item.presentationSnapshot ?? item.variantTitle;
      }
    }
  }
  return parsed;
}

export class TransactionalCommerceDB {
  private state: CommerceDatabaseState | null = null;
  private lastDiskMtimeMs = 0;
  private lastPgSyncAtMs = 0;
  private historicalReviewsSynced = false;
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
      this.dbFile = path.join(this.dataDir, "commerce-store-prod-v2.json");
    }
    this.lockFile = `${this.dbFile}.lock`;
    this.lockTimeoutMs =
      options?.lockTimeoutMs ??
      Number(process.env.QUAVITE_DB_LOCK_TIMEOUT_MS ?? 5000);
    this.staleLockThresholdMs =
      options?.staleLockThresholdMs ??
      Number(process.env.QUAVITE_DB_STALE_LOCK_MS ?? 15000);

    // Use isolated local files during automated unit test runner (`NODE_TEST_CONTEXT`) or when a custom file/dir
    // is explicitly provided, unless `forcePostgres: true` is specified. In Next.js / Vercel runtime, use PostgreSQL.
    const isUnitTestProcess =
      Boolean(process.env.NODE_TEST_CONTEXT) ||
      Boolean(customDbFile) ||
      Boolean(process.env.QUAVITE_DATA_DIR?.trim());
    this.usePostgres =
      options?.forcePostgres === true
        ? isPostgresConfigured()
        : !isUnitTestProcess && isPostgresConfigured();
    this.pgTenantId = options?.pgTenantId ?? "singleton";
    this.syncRelationalTables =
      options?.syncRelationalTables ?? (this.pgTenantId === "singleton");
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
        // Only evict a lockfile if it exceeds staleLockThresholdMs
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

  /**
   * Simulates a worker restart by clearing all in-memory cached state, forcing
   * subsequent reads/writes to load solely from durable storage.
   */
  simulateWorkerRestart(): void {
    this.state = null;
    this.lastDiskMtimeMs = 0;
    this.lastPgSyncAtMs = 0;
  }

  isUsingPostgres(): boolean {
    return this.usePostgres;
  }

  /**
   * Non-destructively initializes the production PostgreSQL schema and seeds initial
   * catalog/warehouse/staff records ONLY if the database is currently empty.
   * If existing records already exist in PostgreSQL, preserves them and synchronizes
   * the 25 normalized relational tables.
   */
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
        // Check if there is an existing local state file to migrate non-destructively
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

  /**
   * Exports a complete, isolated backup snapshot of the current durable state.
   */
  exportBackupSnapshot(): CommerceDatabaseState {
    const current = this.load(true);
    return JSON.parse(JSON.stringify(current)) as CommerceDatabaseState;
  }

  /**
   * Restores a backup snapshot atomically into this database instance.
   */
  async restoreBackupSnapshot(snapshot: CommerceDatabaseState): Promise<void> {
    await this.withTransaction((db) => {
      const cloned = JSON.parse(JSON.stringify(snapshot)) as CommerceDatabaseState;
      for (const key of Object.keys(db) as Array<keyof CommerceDatabaseState>) {
        delete db[key];
      }
      Object.assign(db, cloned);
    });
  }

  private load(forceDiskReload = false): CommerceDatabaseState {
    // 1. Authoritative PostgreSQL hydration path when PostgreSQL is active
    if (this.usePostgres) {
      const cacheFresh =
        this.state !== null &&
        !forceDiskReload &&
        Date.now() - this.lastPgSyncAtMs < 2000;
      if (cacheFresh && this.state) {
        if (
          this.state.products.some(
            (p) =>
              p.id === "prod-fil-002" ||
              p.reference === "FIL-002" ||
              p.title.toLowerCase().includes("titanio"),
          )
        ) {
          this.state = normalizeHydratedState(this.state);
        }
        return this.state;
      }

      const pgRes = fetchPostgresStateSync(this.pgTenantId);
      if (pgRes.ok && pgRes.found && pgRes.state && Array.isArray(pgRes.state.products)) {
        const normalized = normalizeHydratedState(pgRes.state);
        this.historicalReviewsSynced = true;
        this.state = normalized;
        this.lastPgSyncAtMs = Date.now();
        this.persist(normalized);
        return this.state;
      }
    }

    // 2. Local disk cache / standalone file path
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
        if (
          this.state.products.some(
            (p) =>
              p.id === "prod-fil-002" ||
              p.reference === "FIL-002" ||
              p.title.toLowerCase().includes("titanio"),
          )
        ) {
          this.state = normalizeHydratedState(this.state);
          this.persist(this.state);
        }
        if (!this.historicalReviewsSynced) {
          this.historicalReviewsSynced = true;
          if (!Array.isArray(this.state.reviews) || this.state.reviews.length === 0) {
            this.state.reviews = RESTORED_PUBLISHED_REVIEWS.map((r) => ({ ...r }));
            this.persist(this.state);
          }
        }
        return this.state;
      }
    }

    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ this.dbFile)) {
        const raw = fs.readFileSync(/*turbopackIgnore: true*/ this.dbFile, "utf8");
        const parsed = JSON.parse(raw) as CommerceDatabaseState;
        if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.inventoryLevels)) {
          const normalized = normalizeHydratedState(parsed);
          this.historicalReviewsSynced = true;
          this.state = normalized;
          this.persist(normalized);
          return this.state;
        }
      }
    } catch {
      // Fallback to initial seed state if corrupted or unreadable
    }

    const seeded = createInitialSeedState();
    this.state = seeded;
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

  /**
   * Read-only snapshot access
   */
  read<T>(reader: (db: CommerceDatabaseState) => T): T {
    const db = this.load();
    return reader(db);
  }

  /**
   * Serialized ACID Transaction with automatic rollback on exception and
   * post-commit Outbox event publication.
   */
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
        await ensurePostgresMigrationsApplied();
        const pool = getPostgresPool();
        const client = await pool.connect();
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
            current = normalizeHydratedState(
              this.state ?? createInitialSeedState(),
            );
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

          if (this.syncRelationalTables) {
            await syncRelationalTablesInTx(client, workingCopy);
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

          await client.query("COMMIT");

          this.state = workingCopy;
          this.lastPgSyncAtMs = Date.now();
          this.persist(workingCopy);

          for (const evt of pendingEvents) {
            eventBus.publish(evt.event, evt.data);
          }

          return result;
        } catch (err) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw err;
        } finally {
          client.release();
        }
      }

      releaseCrossProcessLock = await this.acquireCrossProcessLock();
      const current = this.load(true);
      // Deep clone for atomic rollback guarantee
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

      // Persist durable outbox events together with the business change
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

      // Commit transaction
      this.state = workingCopy;
      this.persist(workingCopy);

      // Publish Outbox events ONLY after successful commit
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

  /**
   * Reset database to clean seed state (used by automated test suite; blocked on production singleton)
   */
  async resetToSeed(): Promise<void> {
    if (
      this.usePostgres &&
      this.pgTenantId === "singleton" &&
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
  __quaviteCommerceDb?: TransactionalCommerceDB;
};

export const commerceDb =
  globalForDb.__quaviteCommerceDb ??
  (globalForDb.__quaviteCommerceDb = new TransactionalCommerceDB());

/**
 * Generates a unique, consecutive business reference inside a transaction.
 * Never uses MAX(id) + 1.
 */
export function nextSequenceRef(
  db: CommerceDatabaseState,
  prefix: "ORD" | "SHP" | "MOV" | "PO" | "TRF" | "RMA",
  year = 2026,
): string {
  const nextVal = (db.sequences[prefix] ?? 0) + 1;
  db.sequences[prefix] = nextVal;
  return `${prefix}-${year}-${String(nextVal).padStart(6, "0")}`;
}

export function nextCatalogRef(
  db: CommerceDatabaseState,
  prefix: "FIL" | "CAR" | "KIT" | "ECO",
): string {
  const nextVal = (db.sequences[prefix] ?? 0) + 1;
  db.sequences[prefix] = nextVal;
  return `${prefix}-${String(nextVal).padStart(3, "0")}`;
}
