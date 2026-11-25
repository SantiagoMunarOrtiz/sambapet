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
import productionSnapshotJson from "./production-snapshot.json" with { type: "json" };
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

function loadBundledProductionSnapshot(): CommerceDatabaseState | null {
  try {
    const cloned = JSON.parse(
      JSON.stringify(productionSnapshotJson),
    ) as CommerceDatabaseState;
    if (cloned && Array.isArray(cloned.products) && cloned.products.length > 0) {
      return cloned;
    }
  } catch {
    // Ignore if unavailable
  }
  return null;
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
    } else if (
      seedStaff.id === "usr-admin-pro-cristian" ||
      seedStaff.id === "usr-admin-pro-jennifer"
    ) {
      existingStaff.role = "ADMIN_PRO";
      existingStaff.active = true;
      existingStaff.assignedWarehouseId = null;
      existingStaff.customRoleId = null;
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

  const isEmptyCatalog = parsed.products.length === 0;
  for (const seedProd of seedRef.products) {
    const existingProd = parsed.products.find(
      (p) => p.id === seedProd.id || p.handle === seedProd.handle,
    );
    const wasDeletedByAdmin = (parsed.auditLogs ?? []).some(
      (a) => a.action === "PRODUCT_DELETED" && a.entityId === seedProd.id,
    );
    if (!existingProd) {
      if (isEmptyCatalog && !wasDeletedByAdmin) {
        parsed.products.push(seedProd);
      }
    } else {
      if (
        existingProd.title.includes("Quavite") ||
        existingProd.title.includes("Chrome Pro")
      ) {
        existingProd.title = seedProd.title;
        existingProd.brand = seedProd.brand;
        existingProd.seoTitle = seedProd.seoTitle;
      }
      if (!existingProd.description || existingProd.description.includes("2 L/min")) {
        existingProd.description = seedProd.description;
        existingProd.descriptionHtml = seedProd.descriptionHtml;
      }
      existingProd.technicalSpecs =
        existingProd.technicalSpecs ?? seedProd.technicalSpecs;
      if (
        !existingProd.installationGuide ||
        existingProd.installationGuide.includes("2 L/min")
      ) {
        existingProd.installationGuide = seedProd.installationGuide;
      }
      existingProd.capacityInfo =
        existingProd.capacityInfo ?? seedProd.capacityInfo;
      existingProd.warrantyInfo =
        existingProd.warrantyInfo ?? seedProd.warrantyInfo;
      existingProd.sustainability =
        existingProd.sustainability ?? seedProd.sustainability;
      if (!Array.isArray(existingProd.images) || existingProd.images.length === 0) {
        existingProd.images = seedProd.images;
      }
      // Reconcile variant titles, psychological marketing prices (.999) and pack pricing fixes
      // Only migrate legacy un-migrated rows (leaving subsequent admin or test price edits untouched)
      for (const seedVar of seedProd.variants) {
        const existingVar = existingProd.variants.find(
          (v) => v.id === seedVar.id || v.sku === seedVar.sku,
        );
        if (!existingVar) continue;
        if (
          existingVar.sku === "FIL-001-IND" &&
          existingVar.title === "Kit Individual (Filtro + Cartucho Aragon)"
        ) {
          existingVar.sellingPrice = 319999;
          existingVar.compareAtPrice = 359999;
          existingVar.title = seedVar.title;
          existingVar.selectedOptions = seedVar.selectedOptions;
        }
        if (
          existingVar.sku === "KIT-001-FAM" &&
          existingVar.title === "Pack Familiar (Filtro + 2 Cartuchos)"
        ) {
          existingVar.sellingPrice = 379999;
          existingVar.compareAtPrice = 429999;
          existingVar.title = seedVar.title;
          existingVar.selectedOptions = seedVar.selectedOptions;
        }
        if (
          existingVar.sku === "CAR-001-UNI" &&
          existingVar.sellingPrice === 40000 &&
          existingVar.compareAtPrice === 52000
        ) {
          existingVar.sellingPrice = 44999;
          existingVar.compareAtPrice = 54999;
          existingVar.title = seedVar.title;
          existingVar.selectedOptions = seedVar.selectedOptions;
        }
        if (
          existingVar.sku === "CAR-002-PACK3" &&
          existingVar.sellingPrice === 130000
        ) {
          existingVar.sellingPrice = 124999;
          existingVar.compareAtPrice = 134997;
          existingVar.title = seedVar.title;
          existingVar.selectedOptions = seedVar.selectedOptions;
        }
      }
      existingProd.options = [
        {
          name: "Presentación",
          values: existingProd.variants.map((v) => v.title),
        },
      ];
      if (existingProd.mercadoLibreUrl === undefined && seedProd.mercadoLibreUrl) {
        existingProd.mercadoLibreUrl = seedProd.mercadoLibreUrl;
        existingProd.mercadoLibreEnabled = seedProd.mercadoLibreEnabled ?? true;
      }
    }
  }
  // Reconcile real merchant-created products, enrolled staff TOTP accounts, and the standalone $1.500 test product from productionSnapshotJson in non-test runtime
  if (!process.env.NODE_TEST_CONTEXT) {
    const prodSnap = loadBundledProductionSnapshot();
    if (prodSnap && Array.isArray(prodSnap.products)) {
      // Remove prod-eco-001 (Vasos) which was deleted by admin in production
      parsed.products = parsed.products.filter((p) => p.id !== "prod-eco-001");
      parsed.inventoryLevels = parsed.inventoryLevels.filter(
        (l) => l.productId !== "prod-eco-001",
      );

      for (const realProd of prodSnap.products) {
        const idx = parsed.products.findIndex(
          (p) => p.id === realProd.id || p.handle === realProd.handle,
        );
        const wasDeleted = (parsed.auditLogs ?? []).some(
          (a) => a.action === "PRODUCT_DELETED" && a.entityId === realProd.id,
        );
        if (idx === -1) {
          if (!wasDeleted) {
            parsed.products.push(realProd);
          }
        } else if (
          realProd.id === "prod-eco-002" ||
          realProd.id === "prod-eco-003" ||
          realProd.id === "prod-eco-004" ||
          realProd.id === "prod-01f6720d" ||
          realProd.id === "prod-2714656f" ||
          realProd.id === "prod-b59aa66f" ||
          realProd.id === "prod-test-1500"
        ) {
          // Restore merchant's real titles, uploaded photos, and variants if overwritten by seed defaults
          const current = parsed.products[idx]!;
          if (
            current.title.includes("CPLA") ||
            current.title.includes("Fécula de Maíz") ||
            current.title.includes("3 Divisiones") ||
            (realProd.id === "prod-eco-004" && current.variants.length > 1) ||
            (realProd.id === "prod-eco-003" &&
              current.variants.some((v) => v.sellingPrice === 500 || v.sellingPrice === 1500))
          ) {
            parsed.products[idx] = realProd;
          }
        }
      }
      for (const realLvl of prodSnap.inventoryLevels ?? []) {
        if (
          realLvl.productId !== "prod-eco-001" &&
          !parsed.inventoryLevels.some(
            (l) =>
              l.variantId === realLvl.variantId &&
              l.warehouseId === realLvl.warehouseId,
          )
        ) {
          parsed.inventoryLevels.push(realLvl);
        }
      }
      // Preserve enrolled TOTP secrets for staff accounts from production snapshot if missing in fallback
      for (const snapStaff of prodSnap.staffAccounts ?? []) {
        const targetStaff = (parsed.staffAccounts ?? []).find(
          (s) => s.id === snapStaff.id || s.email.toLowerCase() === snapStaff.email.toLowerCase(),
        );
        if (targetStaff && !targetStaff.totpSecret && snapStaff.totpSecret) {
          targetStaff.totpSecret = snapStaff.totpSecret;
          targetStaff.totpConfirmed = snapStaff.totpConfirmed;
          targetStaff.recoveryCodeHashes = snapStaff.recoveryCodeHashes;
          targetStaff.lastUsedTotpStep = snapStaff.lastUsedTotpStep;
        }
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
    } else if (existingDisc && seedDisc.code === "VIDECOL5") {
      existingDisc.eligibleSkus = seedDisc.eligibleSkus;
      existingDisc.excludePacksAndBundles = seedDisc.excludePacksAndBundles;
      existingDisc.excludeWholesale = seedDisc.excludeWholesale;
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
    // CRIT-05: Automatically isolate Vercel Preview deployments from the production "singleton" tenant row
    const defaultTenantId =
      process.env.VERCEL_ENV === "preview" ? "preview_sandbox" : "singleton";
    this.pgTenantId = options?.pgTenantId ?? defaultTenantId;
    this.syncRelationalTables =
      options?.syncRelationalTables ?? true;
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
   * Restores a backup snapshot atomically into this database instance while enforcing
   * CRIT-04 Disaster-Recovery Security Invariants:
   * 1. Maintains revoked/suspended/deleted staff accounts and rotated credentials/TOTP (`credentialVersion`,
   *    `sessionVersion`, `lastUsedTotpStep`, `revokedSessionIds`) that occurred after the backup was taken.
   * 2. Preserves the union of `processedIdempotencyKeys`, `usedReviewInvitationTokens`, `unsubscribedEmails`,
   *    and delivered/cancelled email jobs so webhook retries or cron runs never repeat charges, guides, or emails.
   * 3. Reconciles post-backup orders, payments, shipments, and inventory movements before resuming operations.
   */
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

      // Determine whether postState contains post-backup activity (audit logs, orders, movements, or revocations)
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

      // 1. Preserve union of revoked session JTIs
      const mergedRevokedJtis = Array.from(
        new Set([
          ...(cloned.revokedSessionIds ?? []),
          ...(postState.revokedSessionIds ?? []),
        ]),
      );
      cloned.revokedSessionIds = mergedRevokedJtis;

      // 2. Preserve union of payment idempotency keys, review invitation tokens, and unsubscribed emails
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

      // 3. Maintain revoked/deactivated/deleted staff accounts and rotated credentials after the backup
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
            // If role was downgraded after backup, keep the post-backup role & customRoleId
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

      // 4. Prevent re-sending abandoned-cart or order emails already delivered after the backup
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

      // 5. Reconcile post-backup orders, payments, shipments, notifications, and inventory movements
      let reconciledPostBackupOrdersCount = 0;
      let reconciledMovementsCount = 0;
      const shouldReconcileDeltas =
        hasPostBackupActivity && (options?.reconcilePostBackupMovements ?? true);

      if (shouldReconcileDeltas) {
        const snapOrderIds = new Set((cloned.orders ?? []).map((o) => o.id));
        // Update orders that existed in snapshot but received payment or shipment after snapshot
        for (let i = 0; i < (cloned.orders ?? []).length; i++) {
          const snapOrd = cloned.orders[i]!;
          const postOrd = (postState.orders ?? []).find((o) => o.id === snapOrd.id);
          if (postOrd && postOrd.updatedAt > snapOrd.updatedAt) {
            cloned.orders[i] = postOrd;
          }
        }
        // Prepend orders created after the backup
        const postNewOrders = (postState.orders ?? []).filter(
          (o) => !snapOrderIds.has(o.id),
        );
        if (postNewOrders.length > 0) {
          cloned.orders = [...postNewOrders, ...(cloned.orders ?? [])];
          reconciledPostBackupOrdersCount = postNewOrders.length;
        }

        // Reconcile payments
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

        // Reconcile shipments (guides) so already-issued guides are never duplicated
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

        // Reconcile inventory movements & apply post-backup inventory deltas if movements occurred after snapshot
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
          // Synchronize inventory levels for SKUs touched by post-backup movements/orders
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

        // Preserve notifications and audit logs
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

        // Advance sequence counters to the maximum between snapshot and postState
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
        actorEmail: "system-recovery@videcol.co",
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
    // 1. Authoritative PostgreSQL hydration path when PostgreSQL is active and circuit breaker is closed
    if (this.usePostgres && Date.now() >= this.pgCircuitOpenUntilMs) {
      const cacheFresh =
        this.state !== null &&
        !forceDiskReload &&
        Date.now() - this.lastPgSyncAtMs < 5000;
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
      if (!pgRes.ok) {
        this.pgCircuitOpenUntilMs = Date.now() + 60_000;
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
          this.lastPgSyncAtMs = Date.now();
          this.persist(normalized);
          return this.state;
        }
      }
    } catch {
      // Fallback to initial seed state if corrupted or unreadable
    }

    const bundledSnap =
      !process.env.NODE_TEST_CONTEXT && this.pgTenantId === "singleton"
        ? loadBundledProductionSnapshot()
        : null;
    const seeded = normalizeHydratedState(
      bundledSnap ?? createInitialSeedState(),
    );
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

  /**
   * Fast in-process async hydration from Neon PostgreSQL using the shared pg.Pool
   * with in-flight promise deduplication so parallel SSR calls share a single query.
   */
  async ensureHydrated(forceReload = false): Promise<CommerceDatabaseState> {
    if (!this.usePostgres || Date.now() < this.pgCircuitOpenUntilMs) {
      return this.state ?? this.load(forceReload);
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
          this.historicalReviewsSynced = true;
          this.state = normalized;
          this.lastPgSyncAtMs = Date.now();
          this.persist(normalized);
          return this.state;
        }
      } catch {
        // Trip circuit breaker for 60s if Neon PostgreSQL quota/connection fails so reads remain 0ms
        this.pgCircuitOpenUntilMs = Date.now() + 60_000;
      } finally {
        this.hydratingPromise = null;
      }
      return this.state ?? this.load(false);
    })();
    return this.hydratingPromise;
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
      if (this.usePostgres && Date.now() >= this.pgCircuitOpenUntilMs) {
        let pgClient: import("pg").PoolClient | null = null;
        try {
          await ensurePostgresMigrationsApplied();
          const pool = getPostgresPool();
          pgClient = await pool.connect();
        } catch {
          // Neon PostgreSQL quota exceeded or unreachable: open circuit breaker for 60s and fall back to local transaction
          this.pgCircuitOpenUntilMs = Date.now() + 60_000;
          pgClient = null;
        }
        if (pgClient) {
          const client = pgClient;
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
            const msg = err instanceof Error ? err.message : String(err);
            if (/exceeded the quota|Connection terminated|ECONN|ETIMEDOUT/i.test(msg)) {
              this.pgCircuitOpenUntilMs = Date.now() + 60_000;
            } else {
              throw err;
            }
          } finally {
            client.release();
          }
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
